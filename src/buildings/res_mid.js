// Apartment buildings of 2 to 14 floors: mansions, apato, designer blocks, maisonettes, dormitories, court blocks.
// Every archetype is type(meta, plan, draw). plan(b, rng) makes ALL decisions (colours, sizes, `mass` = boxes) and is run by every lod and by far(), so the
// levels cannot disagree. draw() adds what stands on the boxes on lod 0 and 1; it takes its random numbers from rng.fork(tag), so parts never disturb each other.
// mass box: { x0, z0, x1, z1, y0, y1, hex, bay, floorH, m: [walls lod 0, lod 1, lod 2], ext: { f, b, l, r } metres of balconies that lods 2 and far add to the volume }.
import { fitHouse } from './farhouse.js';
import { lotLife } from './houses_walls.js';
import { M, FAR } from '../../core/matids.js';
import { BFLAG } from '../../core/constants.js';
import { mixHex, planter, hedge } from '../../core/plantkit.js';
import {
  onSide,
  at,
  hollow,
  beam,
  sweep,
  strip,
  sheet,
  outline,
  vary,
  lotBase,
  fenceLot,
  fence,
  bikeShed,
  mailboxes,
  trashCorner,
  plantBed,
  parkedCars,
  prop,
  pane,
  sash,
  windowGeo,
  door,
  rollerDoor,
  awning,
  entrance,
  planterPot,
  shopFront,
  railing,
  balcony,
  balconyStack,
  laundry,
  exteriorStair,
  galleryCorridor,
  acUnit,
  acColumn,
  meterBoxes,
  pipeRun,
  vent,
  lampWall,
  ivy,
  bands,
  fins,
  gableRoof,
  hipRoof,
  leanTo,
  stairHouse,
  waterTank,
  antenna,
  laundryFrame,
  roofClutter,
  roofSign,
  bladeSigns,
  massing,
  drawMass,
  roundedCorner,
  chamferedCorner,
  storePane,
  billboardFrame,
  onWall,
  parapet,
  shutterBox,
} from '../../core/buildkit.js';
export const family = 'res_mid';

// ================================================================================================ shared pieces
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v),
  lerp = (a, b, t) => a + (b - a) * t;
const LIGHT = [0xf4f1ea, 0xede7db, 0xe3e8ec, 0xf2e4d0, 0xe9d9c3, 0xdce6e2, 0xcfdce8, 0xd8e2ea],
  WARM = [0xe6b49c, 0xd9a793, 0xebc9ab, 0xcf9a88, 0xf0d8b6, 0xe2c0aa, 0xdba283],
  COOL = [0xa9bdcd, 0xb7c6b6, 0xc9b9aa, 0x9fb4c4, 0xc4cbd2];
const ACCENT = [0xe5522f, 0x2f7fc9, 0xf2b33c, 0x3f9a78, 0xd8688a, 0x5b6fb5, 0xef8a4a, 0x35a3a8],
  ROOF = [0xc3ccd2, 0xb5c0c8, 0xd3d8d8, 0x9dbfa2, 0xa9c4d8, 0xc3ccd2];
const steep = (b) => (b.front || 0) < -0.3,
  shops = (b) => b.zone === 'MIXED' || b.zone === 'WATERFRONT' || b.zone === 'COMMERCIAL';
/** Colours of a building. mix = weights of light, warm and grey walls. Low intensity greys and yellows the walls. */
function pal(rng, b, mix = [6, 2.4, 1.6]) {
  const g = rng.weighted([LIGHT, WARM, COOL], mix),
    h = rng.pick(g === LIGHT ? [WARM, COOL, COOL] : [LIGHT]),
    old = clamp(0.42 - b.int, 0, 0.4) * 0.7,
    w = mixHex(vary(rng, rng.pick(g)), 0xc4b9a6, old),
    w2 = mixHex(vary(rng, rng.pick(h)), 0xb9ae9c, old),
    k = rng.next();
  return {
    wall: w,
    wall2: w2,
    bal: k < 0.4 ? mixHex(w, 0xffffff, 0.35) : k < 0.72 ? 0xf4f2ec : k < 0.88 ? w : w2,
    accent: rng.pick(ACCENT),
    glass: rng.pick([0xb9d9ea, 0xcfe3ea, 0xc3dcd2, 0xb9d9ea, 0xd9d2c6]),
    frame: rng.pick([0xf4f4f0, 0xf4f4f0, 0xc3ccd4, 0x7d6e60, 0x55657e]),
    roof: vary(rng, rng.pick(ROOF), 0.04),
    door: rng.pick([0x8f6a4a, 0x6f8aa6, 0x5f8a78, 0xb5745c, 0xd9d5cb, 0x5f6f88]),
    base: mixHex(w, 0x9fa8b2, 0.45),
    tile: rng.pick([M.TILE_SMALL, M.TILE_SMALL, M.PLASTER]),
  };
}
/** Windows of an end wall: more where a street runs along it. */
const endMat = (b, s) => (b.flags & (s < 0 ? BFLAG.SIDE_L : BFLAG.SIDE_R) ? M.WIN_DOUBLE : M.WIN_SMALL);
const ends = (b, o) => ({ l: endMat(b, -1), r: endMat(b, 1), ...o });
/** Mirrors x ranges and boxes when s < 0, so that every plan is written once with its core on the right. */
const flip = (s, q) => (s > 0 ? q : { ...q, x0: -q.x1, x1: -q.x0 });
/** Draws the boxes of the plan for one lod. */
function shell(b, mb, P, lod) {
  const F = [],
    B = P.mass.map((m) => {
      const e = lod > 1 ? m.ext || {} : (lod && m.ext1) || {},
        up = lod > 1 && P.edge && m.edge !== false ? (P.cap ?? 0.8) * 0.5 : 0;
      return {
        ...m,
        x0: m.x0 - (e.l || 0),
        x1: m.x1 + (e.r || 0),
        z0: m.z0 - (e.b || 0),
        z1: m.z1 + (e.f || 0),
        y0: m.y0 > 0.01 ? m.y0 + up : lod > 1 ? -b.drop : 0,
        y1: m.y1 + up,
        mats: m.m[lod] ?? m.m[1] ?? m.m[0],
        ext: 0,
      };
    });
  if (lod > 1)
    B.forEach((q, i) => {
      const f = q.mats.f;
      if (f === M.BALCONY_RAIL || f === M.BALCONY_GLASS) {
        q.mats = { ...q.mats, f: -1 };
        F.push([q, f, f === M.BALCONY_GLASS ? mixHex(q.hex, P.c.glass, 0.65) : (P.mass[i].balHex ?? P.c.bal)]);
      }
    });
  for (const [q, id, hex] of F) mb.facade(q.x0, q.z1, q.x1, q.z1, q.y0, q.y1, id, q.bay, q.floorH, hex);
  drawMass(
    mb,
    massing(B),
    {
      roof: lod > 1 ? (P.farRoof ?? P.c.roof) : P.c.roof,
      edge: P.edge ? { ...P.edge, hex: P.edge.hex ?? P.c.wall } : false,
    },
    lod,
  );
}
const type = (meta, plan, draw) => ({
  floorH: 2.9,
  ...meta,
  build(b, mb, lod, rng) {
    const P = plan(b, rng);
    draw(b, mb, lod, rng, P);
  },
  far(b, rng) {
    const P = plan(b, rng),
      vol = (m) => (m.x1 - m.x0) * (m.z1 - m.z0) * (m.y1 - m.y0),
      L = (P.vol || P.mass)
        .filter((m) => m.y1 - m.y0 > 2)
        .sort((p, q) => vol(q) - vol(p))
        .slice(0, 3);
    return {
      color: P.fac === undefined ? mixHex(P.c.wall, P.c.bal, 0.35) : P.c.wall,
      roof: P.farRoof ?? P.c.roof,
      fac: P.fac ?? FAR.BALCONY,
      boxes: L.map((m) => {
        const e = m.ext || {},
          x0 = m.x0 - (e.l || 0),
          x1 = m.x1 + (e.r || 0),
          z0 = m.z0 - (e.b || 0),
          z1 = m.z1 + (e.f || 0);
        return [
          (x0 + x1) / 2,
          (z0 + z1) / 2,
          x1 - x0,
          z1 - z0,
          m.y0 > 0.01 ? m.y0 : 0,
          m.y1 + (P.cap ?? 0.8) + (P.rise || 0) * 0.5,
        ];
      }),
    };
  },
});
/** Lot slab with an access gate of width ew at ex, and a fence along `sides`. Returns lotBase's record. */
function site(
  b,
  mb,
  lod,
  { ex = 0, ew = 2.4, kind = 'paving', yards = [], fk, fh = 1.2, sides = 'rbl', maxDepth = 1.9, hex, gates },
) {
  const L = lotLife(b, mb, lod, {
    kind,
    hex,
    yards: yards.filter((y) => y && y.x1 - y.x0 > 0.05 && y.z1 - y.z0 > 0.05),
    front: { x0: ex - ew / 2, x1: ex + ew / 2, maxDepth },
  });
  if (fk) fenceLot(mb, b, { kind: fk, h: fh, sides, inset: 0.26, gates }, lod);
  return L;
}
/** Parts of the range x0..x1 outside of the cuts [[a, c], ...]. */
const free = (x0, x1, cuts, min = 1.2) => {
  let L = [[x0, x1]];
  for (const [a, c] of cuts)
    L = L.flatMap(([p, q]) =>
      c <= p || a >= q
        ? [[p, q]]
        : [
            [p, a - 0.1],
            [c + 0.1, q],
          ],
    );
  return L.filter(([p, q]) => q - p >= min);
};
/** Fills a strip in front of or beside a building with everyday things. kinds: bed, hedge, tree, bikes, trash, vend, pots, bench, none. */
function court(mb, x0, x1, z0, z1, lod, rng, kinds) {
  const d = z1 - z0;
  if (d < 0.55) return;
  let x = x0;
  while (x < x1 - 1) {
    let w = Math.min(x1 - x, rng.f(2.4, 5.2));
    if (x1 - x - w < 1.7) w = x1 - x;
    let k = rng.pick(kinds);
    if ((k === 'bikes' && d < 1.85) || (k === 'tree' && d < 1.3)) k = 'bed';
    const r = rng.fork(x),
      a = x + 0.08,
      c = x + w - 0.08,
      m = Math.min(z1, z0 + 2.4);
    if (k === 'bed')
      plantBed(
        mb,
        a,
        z0,
        c,
        Math.min(z1, z0 + 2.2),
        0,
        {
          trees: d > 1.2 && r.chance(0.55) ? 1 : 0,
          h: [2.4, Math.min(4.2, 1.6 + d)],
          kind: r.pick(['round', 'round', 'column', 'sakura', 'pine']),
        },
        r,
        lod,
      );
    else if (k === 'hedge') plantBed(mb, a, z0, c, Math.min(z1, z0 + 0.8), 0, { hedge: true }, r, lod);
    else if (k === 'tree') {
      plantBed(
        mb,
        a,
        z0,
        c,
        m,
        0,
        {
          trees: 1,
          h: [Math.min(3.4, 1.6 + d), Math.min(5.4, 2 + d * 1.2)],
          kind: r.pick(['round', 'sakura', 'round', 'pine']),
        },
        r,
        lod,
      );
    } else if (k === 'bikes')
      bikeShed(
        mb,
        a,
        c,
        z0 + 0.03,
        0,
        { fill: r.f(0.5, 0.95), roofed: d > 2.05, roof: r.pick([0xa9c4d8, 0xcdd6dc, 0x9dbfa2]) },
        r,
        lod,
      );
    else if (k === 'trash') {
      trashCorner(mb, a, z0, Math.min(2.4, w - 0.16), Math.min(1.1, d), 0, {}, r, lod);
    } else if (k === 'vend') {
      prop(mb, 'vending_machine', a + 0.6, 0, z0 + 0.5, 0, 1, r.i(0, 9));
      if (w > 2.2) prop(mb, 'vending_machine', a + 1.75, 0, z0 + 0.5, 0, 1, r.i(0, 9));
    } else if (k === 'bench') {
      prop(mb, 'bench', (a + c) / 2, 0, z0 + 0.45, 0);
      if (!lod) planterPot(mb, a + 0.25, 0, z0 + 0.4, 0.22, r);
    } else if (k === 'pots' && !lod)
      for (let i = 0; i < 3; i++) planterPot(mb, a + 0.3 + i * 0.6, 0, z0 + 0.3, r.f(0.13, 0.22), r);
    x += w;
  }
}
/** Yard behind a building: a row of cars where a side street gives access (cars), otherwise a garden with trees, a bicycle stand and a bench. */
function rear(mb, b, z, lod, rng, cars) {
  const X = b.w / 2 - 0.5,
    z0 = -b.d / 2 + 0.45,
    d = z - z0;
  if (d < 1.2) return;
  if (d > 7.6 && cars) {
    parkedCars(mb, -X, X, z0 + 0.1, 0, { depth: 4.9, fill: 0.7 }, rng, lod);
    return;
  }
  court(mb, -X, X, z0, Math.min(z - 0.6, z0 + 2.6), lod, rng, ['bed', 'tree', 'bikes', 'bed', 'none']);
  if (d < 6.5) return;
  const r = rng.fork('garden'),
    n = Math.max(1, Math.round(b.w / 9)),
    zm = (z0 + 2.8 + z) / 2;
  for (let i = 0; i < n; i++) {
    const x = -X + ((i + 0.5) * 2 * X) / n + r.f(-1, 1);
    if (r.chance(0.7))
      prop(
        mb,
        r.pick(['tree_zelkova', 'tree_sakura', 'tree_round_s', 'tree_round_s']),
        x,
        0,
        zm,
        r.f(0, 6),
        Math.min(0.75, d / 14),
        r.i(0, 99),
      );
    else {
      prop(mb, 'bench', x, 0, zm, 0);
      if (!lod) planterPot(mb, x + 1.3, 0, zm, 0.24, r);
    }
  }
}
/** Ground floor on columns: ceiling, columns, back wall, parked cars that reach out to the front by what the depth lacks. */
function pilotis(mb, x0, x1, z0, z1, h, lod, rng, { hex, cars = true, fill = 0.75 }) {
  mb.use(0xdfe4e6, M.PLAIN).box(x0, h, z0, x1, h, z1, 'y');
  const n = Math.max(1, Math.round((x1 - x0) / 5.4));
  mb.use(hex, M.CONCRETE);
  for (let i = 0; i <= n; i++) {
    const x = clamp(lerp(x0, x1, i / n), x0 + 0.3, x1 - 0.3);
    mb.box(x - 0.28, 0, z1 - 0.62, x + 0.28, h, z1 - 0.06, 'xXzZ');
  }
  if (!lod)
    for (let i = 0; i < n; i++)
      mb.use(0xfff0cc, M.EMISSIVE, 90).box(
        lerp(x0, x1, (i + 0.5) / n) - 0.6,
        h - 0.06,
        z1 - 2.6,
        lerp(x0, x1, (i + 0.5) / n) + 0.6,
        h - 0.06,
        z1 - 2.45,
        'y',
      );
  if (cars)
    for (let i = 0; i < n; i++) {
      const a = lerp(x0, x1, i / n) + 0.3,
        c = lerp(x0, x1, (i + 1) / n) - 0.3;
      parkedCars(mb, a, c, z0 + 0.25, 0, { w: 2.3, depth: 5, fill }, rng.fork(i), lod);
    }
}
/** Mechanical car stacker: steel frame with one pallet per level, open to +z. */
function carStacker(mb, x0, x1, z0, levels, lod, rng) {
  const n = Math.max(1, Math.floor((x1 - x0) / 2.45)),
    s = (x1 - x0) / n,
    z1 = z0 + 5.3,
    H = levels * 1.95 + 0.25;
  if (lod > 1) {
    mb.use(0xa9b7c3, M.METAL_PANEL).box(x0, -mb.lot.drop, z0, x1, (levels - 1) * 1.95 + 0.24, z1);
    return;
  }
  mb.use(0xe6e2c8, M.PLAIN);
  for (let i = 0; i <= n; i++)
    for (const z of lod ? [z1 - 0.1] : [z0 + 0.1, z1 - 0.1])
      mb.cbox(clamp(x0 + i * s, x0 + 0.07, x1 - 0.07), 0, z, 0.14, H, 0.14, 'xXzZY');
  for (let l = 0; l < levels; l++) {
    const y = 0.12 + l * 1.95;
    mb.use(l % 2 ? 0x9fb4c4 : 0xb5c0c8, M.METAL_PANEL).box(
      x0 + 0.16,
      y,
      z0 + 0.2,
      x1 - 0.16,
      y + 0.12,
      z1 - 0.2,
      l ? 'xXyYzZ' : 'xXYzZ',
    );
    for (let i = 0; i < n; i++)
      if (rng.chance(0.8))
        prop(
          mb,
          rng.pick(['car_sedan', 'car_compact', 'car_sport', 'car_compact']),
          x0 + (i + 0.5) * s,
          y + 0.12,
          (z0 + z1) / 2,
          rng.chance(0.8) ? 0 : Math.PI,
          1,
          rng.i(1, 999),
        );
  }
  if (!lod) {
    mb.use(0xe6e2c8, M.PLAIN);
    for (const x of [x0 + 0.07, x1 - 0.07]) beam(mb, [x, H - 0.2, z0 + 0.18], [x, 0.4, z1 - 0.18], 0.06, 0.08, false);
    mb.use(0xf2c33c, M.PLAIN).box(x1 - 0.28, 1.0, z1 - 0.03, x1 + 0.0, 1.5, z1 + 0.12, 'xXyYZ');
  }
}
/** Gas bottles with their hose along a wall (wall frame). */
function gasBottles(mb, x, z, n, lod) {
  if (lod) return;
  for (let i = 0; i < n; i++) {
    mb.use(0xc3cbd0, M.PLAIN).cyl(x + i * 0.4, 0.06, z + 0.24, 0.17, 1.05, 7);
    mb.use(0x7d8b9c, M.PLAIN).cyl(x + i * 0.4, 1.11, z + 0.24, 0.07, 0.14, 5);
  }
  mb.use(0x8b99a8, M.PLAIN).box(x - 0.2, 0.8, z, x + (n - 1) * 0.4 + 0.2, 0.84, z + 0.03, 'xXyYZ');
}
/** Open steel flight from (xa, ya) up to (xb, yb) between z0 and z1, rail on the z1 side (both: also on z0). */
function steelFlight(mb, xa, ya, xb, yb, z0, z1, hex, lod, both = true) {
  const s = Math.sign(xb - xa),
    n = Math.max(4, Math.round((yb - ya) / 0.19)),
    L = xb - xa;
  if (lod) {
    const q = [
      [xa, ya, z1],
      [xb, yb, z1],
      [xb, yb, z0],
      [xa, ya, z0],
    ];
    mb.use(hex, M.PLAIN);
    if (s > 0) mb.quad(...q);
    else mb.quad(q[1], q[0], q[3], q[2]);
    return;
  }
  for (let i = 0; i < n; i++) {
    const a = xa + (L * i) / n,
      c = xa + (L * (i + 1)) / n + s * 0.03,
      y = ya + ((yb - ya) * (i + 1)) / n - 0.01;
    mb.use(mixHex(hex, 0xffffff, 0.35), M.METAL_PANEL).box(
      Math.min(a, c),
      y - 0.05,
      z0 + 0.05,
      Math.max(a, c),
      y,
      z1 - 0.05,
      'xXyY',
    );
  }
  mb.use(hex, M.PLAIN);
  for (const z of [z0 + 0.03, z1 - 0.03]) {
    beam(mb, [xa, ya + 0.08, z], [xb, yb - 0.1, z], 0.05, 0.24);
    if (z > z0 + 0.1 || both) {
      beam(mb, [xa, ya + 1.0, z], [xb, yb + 0.9, z], 0.045, 0.045);
      beam(mb, [xa, ya + 0.6, z], [xb, yb + 0.5, z], 0.03, 0.03, false);
      for (let i = 0; i <= 4; i++) {
        const t = clamp(i / 4, 0.02, 0.98);
        mb.cbox(xa + L * t, lerp(ya, yb, t), z, 0.035, 0.94, 0.035, 'xXzZ');
      }
    }
  }
}
/** Round window, glass in a ring. */
function porthole(mb, x, y, z, r, hex, lod) {
  if (lod > 1) return;
  if (lod) {
    pane(mb, x - r * 0.8, y - r * 0.8, x + r * 0.8, y + r * 0.8, z + 0.1);
    return;
  }
  mb.use(hex, M.PLAIN);
  at(mb, x, y, z, 0, () => {
    mb.push().rotateX(Math.PI / 2);
    mb.cyl(0, 0, 0, r, 0.09, 12);
    mb.pop();
  });
  const k = mb.nv;
  mb.use(0x9fc6e2, M.GLASS);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * 6.2832,
      c = x + Math.cos(a) * r * 0.76,
      s = y + Math.sin(a) * r * 0.76;
    mb.v(c, s, z + 0.115, 0, 0, 1, c, s);
  }
  for (let i = 1; i < 11; i++) mb.i3(k, k + i, k + i + 1);
}
/** Row of shops as ground floor wall, 4 to 8 m each, with piers between them. */
function shopRow(mb, x0, x1, z, H, P, lod, rng, front = 1) {
  const h = lod ? H : H - 0.34;
  if (!lod) mb.use(P.c.base, M.TILE_SMALL).box(x0, h, z, x1, H, z, 'Z');
  const n = Math.max(1, Math.round((x1 - x0) / 6)),
    s = (x1 - x0) / n,
    p = n > 1 ? 0.16 : 0;
  for (let i = 0; i < n; i++) {
    const r = rng.fork(i),
      g = r.pick(['food', 'food', 'shop', 'shop', 'clinic', 'office']);
    shopFront(
      mb,
      x0 + i * s + (i ? p : 0),
      x0 + (i + 1) * s - (i < n - 1 ? p : 0),
      0,
      z,
      h,
      {
        group: g,
        kind: r.pick(
          g === 'food'
            ? ['cafe', 'restaurant', 'restaurant']
            : g === 'shop'
              ? ['glass', 'open', 'glass', 'konbini', 'old']
              : ['glass', 'closed', 'glass'],
        ),
        front,
      },
      r,
      lod,
    );
  }
  for (let i = 1; i < n; i++)
    mb.use(P.c.base, M.TILE_SMALL).box(x0 + i * s - p, 0, z - 0.3, x0 + i * s + p, h, z + 0.06, 'xXZ');
}
/** Pipes and air conditioners on the end walls of a box, only where the wall is at least 0.6 m from the lot edge. */
function endLife(mb, b, q, y0, floors, fh, lod, rng, sides = 'lr') {
  for (const s of sides)
    onSide(mb, q, s, (L) => {
      const r = rng.fork(s),
        room = s === 'l' ? b.w / 2 + q.x0 : b.w / 2 - q.x1,
        nb = Math.max(1, Math.round(L / 2.9));
      if (room < 0.5) return;
      pipeRun(mb, L - 0.3, 0.1, y0 + floors * fh, 0, { shoe: true, hex: 0xd3dade }, lod);
      if (room > 0.95 && nb > 1 && r.chance(0.75))
        acColumn(
          mb,
          (L / nb) * ((1 + r.next() * (nb - 1)) | 0),
          0,
          y0 + 0.5,
          Math.min(floors, 5),
          fh,
          { side: 1, skip: 0.3 },
          r,
          lod,
        );
    });
}
const RAIL = ['wall', 'wall', 'panel', 'glass'],
  railOf = (rng, b) => {
    const k = rng.next();
    return b.int > 0.72
      ? k < 0.6
        ? 'glass'
        : k < 0.85
          ? 'wall'
          : 'panel'
      : RAIL[Math.floor(k * (b.int < 0.35 ? 3 : 4))];
  };
const railMat = (r) => (r === 'glass' ? M.BALCONY_GLASS : M.BALCONY_RAIL);
/** Balcony storeys on the front of a box (or on another side inside onSide). */
const rows = (mb, x0, x1, z, y0, n, P, lod, rng, o = {}) =>
  n > 0 &&
  balconyStack(
    mb,
    x0,
    x1,
    z,
    y0,
    n,
    P.fh,
    {
      depth: P.bd,
      rail: P.rail,
      hex: P.rail === 'glass' ? undefined : P.c.bal,
      glass: P.c.glass,
      frame: P.c.frame,
      life: P.life,
      units: Math.max(1, Math.round((x1 - x0) / P.uw)),
      fine: P.F > 7 ? 1 : 2,
      ...o,
    },
    rng,
    lod,
  );
/** Glazed doors on a wall behind a balcony or terrace, nb per storey, real frames on the lowest `fine` storeys. */
function slideDoors(mb, x0, x1, z, y0, n, nb, P, fine = 2) {
  const u = (x1 - x0) / nb,
    w = clamp(u - 1.45, 1.1, 2.7);
  for (let i = 0; i < n; i++)
    for (let j = 0; j < nb; j++) {
      const x = x0 + (j + 0.5) * u,
        y = y0 + i * P.fh + 0.05;
      if (i < fine) windowGeo(mb, x, y, z, w, 2.15, { kind: 'sliding', hex: P.c.frame, sill: false });
      else pane(mb, x - w / 2, y, x + w / 2, y + 2.15, z + 0.03);
    }
}
/** Storeys of balconies with a bowed front, nb per storey; hexOf(storey, unit) gives the colour. Lod 0 only. */
function bowRows(mb, x0, x1, z, y0, n, nb, P, r, hexOf) {
  const w = (x1 - x0) / nb;
  for (let i = 0; i < n; i++)
    for (let u = 0; u < nb; u++) {
      const a = x0 + u * w + 0.1,
        e = x0 + (u + 1) * w - 0.1,
        m = (a + e) / 2,
        y = y0 + i * P.fh,
        k = r.next();
      balcony(mb, a, e, z, y, { depth: P.bd, rail: 'wall', curve: true, hex: hexOf(i, u), slab: 0xeceae2 });
      if (i < 1)
        windowGeo(mb, m, y + 0.03, z, Math.min(2.4, w - 0.9), 2.05, { kind: 'sliding', hex: P.c.frame, sill: false });
      else {
        const h = Math.min(1.2, w / 2 - 0.45);
        pane(mb, m - h, y + 0.05, m + h, y + 2.05, z + 0.03);
      }
      if (i < (n > 6 ? 2 : 4) && k < P.life * 0.6)
        laundry(mb, a + 0.35, e - 0.35, y + 1.95, z + 0.5, r.fork(i * 7 + u));
      else if (k > 0.85) planterPot(mb, m + 0.3, y, z + 0.7, 0.14, r.fork(i));
    }
}
const EDGES = ['plain', 'coping', 'coping', 'cornice', 'rail'];

export const archetypes = [];
const add = (...a) => archetypes.push(type(...a));

// ================================================================================================ 1 slab mansion: rows of balconies in front, access gallery behind, lift tower at one end
add(
  {
    id: 'res_mid_mansion',
    zh: '瓷砖外墙公寓',
    zones: { RES_MID: 1, MIXED: 0.5, WATERFRONT: 0.6 },
    w: [14, 40],
    d: [13.5, 40],
    floors: [4, 14],
    floorH: 2.95,
    int: [0.12, 1],
  },
  (b, rng) => {
    const X = b.w / 2,
      Z = b.d / 2,
      st = steep(b),
      c = pal(rng, b),
      v = rng.next(),
      s = rng.sign(),
      fh = b.floorH,
      F = Math.max(3, b.floors),
      rail = railOf(rng, b),
      k2 = rng.next(),
      k3 = rng.next(),
      k4 = rng.next(),
      bd = rng.f(1.2, 1.5),
      gd = 1.35,
      fy = rng.f(2, 3.4),
      dep = rng.f(10, 13),
      uw = rng.f(3.3, 4.6);
    const g = shops(b) && v < 0.5 ? 'shop' : !st && b.d >= 17 && v > 0.55 ? 'cars' : 'flats',
      f0 = g === 'shop' ? 3.7 : g === 'cars' ? 3.1 : fh,
      H = f0 + (F - 1) * fh,
      gx = clamp(0.5 + (b.w - 14) * 0.06, 0.5, 1.6),
      z1 = Z - Math.max(st ? 3.7 : bd + 0.4, fy) - Math.max(0, b.d - 22) * 0.35,
      z0 = Math.max(-Z + 0.6 + gd, z1 - dep),
      tw = clamp(b.w * 0.2, 2.8, 4);
    const x0 = -X + gx,
      x1 = X - gx,
      xm = x1 - tw,
      n = Math.max(1, Math.round((xm - x0) / uw)),
      u = (xm - x0) / n,
      cut = F >= 6 && k2 < 0.65 ? (k2 < 0.3 ? 1 : 2) : 0,
      sideCut = n > 2 && k3 < 0.6,
      H1 = H - cut * fh;
    const mt = [
        ends(b, { f: c.tile, b: M.PLASTER }),
        ends(b, { f: M.WIN_DOUBLE, b: M.GALLERY }),
        ends(b, { f: railMat(rail), b: M.GALLERY }),
      ],
      ex = { ext1: { b: gd }, ext: { f: bd, b: gd } },
      Q = { x0, x1: xm, z0, z1, hex: c.wall, bay: u, floorH: fh, m: mt, ...ex };
    const lo = flip(s, { ...Q, y0: g === 'flats' ? 0 : f0, y1: H1 }),
      up = cut
        ? flip(s, { ...Q, x0: sideCut ? x0 + u * (n > 5 ? 2 : 1) : x0, z1: sideCut ? z1 : z1 - 1.9, y0: H1, y1: H })
        : null,
      T = flip(s, {
        x0: xm,
        x1,
        z0: z0 - gd - 0.15,
        z1: z1 + 0.45,
        y0: 0,
        y1: H + 2.5,
        hex: c.wall2,
        bay: 3,
        floorH: fh,
        m: [ends(b, { f: M.WIN_SMALL, b: M.WIN_SMALL, [s > 0 ? 'l' : 'r']: M.PLASTER })],
      });
    const G =
      g === 'flats'
        ? null
        : flip(s, {
            ...Q,
            z1: g === 'cars' ? z1 - 5.6 : z1,
            y0: 0,
            y1: f0,
            floorH: f0,
            m: [
              { f: g === 'cars' ? M.PLASTER : -1, b: M.WIN_SMALL, l: M.PLASTER, r: M.PLASTER },
              { f: g === 'cars' ? M.PLASTER : -1, b: M.WIN_SMALL, l: M.PLASTER, r: M.PLASTER },
              { f: g === 'cars' ? M.PARKING_DECK : M.SHOPFRONT, b: M.WIN_SMALL, l: M.PLASTER, r: M.PLASTER },
            ],
            ext: { b: gd },
          });
    return {
      c,
      g,
      F,
      fh,
      f0,
      H,
      H1,
      cut,
      bd,
      gd,
      uw: u,
      rail,
      st,
      s,
      frame: k4 < 0.32 && !sideCut && !cut,
      stripe: k4 > 0.7,
      life: clamp(1 - b.int * 0.7, 0.3, 0.9),
      lo,
      up,
      T,
      G,
      fk: rng.pick(['block', 'metal', 'hedge', 'block', 'bars']),
      edge: { kind: rng.pick(EDGES), h: 0.9 },
      mass: [lo, up, G, T].filter(Boolean),
    };
  },
  (b, mb, lod, rng, P) => {
    const { c, g, F, fh, f0, H, H1, lo, up, T, bd, gd } = P,
      X = b.w / 2,
      Z = b.d / 2,
      R = (t) => rng.fork(t),
      ex = (T.x0 + T.x1) / 2,
      tw = T.x1 - T.x0,
      y0 = g === 'flats' ? 0 : f0,
      n1 = Math.round((H1 - y0) / fh),
      z1 = lo.z1;
    const L = site(b, mb, lod, {
      ex,
      ew: tw - 0.5,
      yards: [
        g === 'cars' && { x0: lo.x0, x1: lo.x1, z0: z1 - 5.6, z1: Z, kind: 'asphalt' },
        { x0: -X, x1: X, z0: -Z, z1: lo.z0 - gd, kind: lo.z0 + Z > 7 ? 'grass' : 'gravel' },
      ],
      fk: P.fk,
    });
    shell(b, mb, P, lod);
    entrance(
      mb,
      ex,
      0,
      T.z1,
      { kind: 'apartment', w: tw - 1.3, h: 2.35, depth: P.st ? 1.1 : 1.5, accent: c.accent, wall: c.wall2 },
      R('e'),
      lod,
    );
    rows(mb, lo.x0 + 0.08, lo.x1 - 0.08, z1, y0 + (y0 ? 0.02 : 0.24), n1, P, lod, R('b'), { cover: !up });
    if (up) rows(mb, up.x0 + 0.22, up.x1 - 0.22, up.z1, H1 + 0.06, P.cut, P, lod, R('u'), { cover: true, fine: 1 });
    if (!lod) {
      const gal = { depth: gd, rail: 'wall', hex: c.bal, doorHex: c.door, fine: 1 };
      onSide(mb, lo, 'b', (l) => {
        const a = P.s > 0 ? 0.02 : 0.06,
          e = P.s > 0 ? 0.06 : 0.02;
        galleryCorridor(
          mb,
          a,
          l - e,
          0,
          y0,
          n1,
          fh,
          { ...gal, first: y0 ? 0 : 1, roof: !up, units: Math.max(1, Math.round(l / (P.uw * 1.3))) },
          R('g'),
          0,
        );
      });
      if (up)
        onSide(mb, up, 'b', (l) =>
          galleryCorridor(
            mb,
            0.06,
            l - 0.06,
            0,
            H1,
            P.cut,
            fh,
            { ...gal, first: 0, fine: 0, units: Math.max(1, Math.round(l / (P.uw * 1.3))) },
            R('h'),
            0,
          ),
        );
    }
    if (g === 'shop') shopRow(mb, lo.x0, lo.x1, z1, f0, P, lod, R('s'));
    if (g === 'cars') pilotis(mb, lo.x0, lo.x1, z1 - 5.6, z1, f0, lod, R('p'), { hex: c.base });
    if (g === 'flats')
      for (const [a, e] of free(lo.x0, lo.x1, L.gates)) {
        const zh = z1 + bd + (P.frame ? 0.52 : 0.35);
        if (Z - zh > 0.6) {
          if (Z - zh > 2.4) court(mb, a, e, zh, Z - 0.2, lod, R('y'), ['bed', 'tree', 'hedge', 'bikes', 'bed']);
          else plantBed(mb, a, zh, e, Math.min(Z - 0.15, zh + 0.9), 0, { hedge: b.seed % 3 > 0 }, R('y'), lod);
        }
      }
    if (P.frame) {
      mb.use(c.wall2, M.PLASTER);
      const n = Math.max(1, Math.round((lo.x1 - lo.x0) / (P.uw * 2))),
        zf = z1 + bd + 0.03;
      for (let i = 0; i <= n; i++) {
        const x = clamp(lerp(lo.x0, lo.x1, i / n), lo.x0 + 0.28, lo.x1 - 0.32);
        mb.box(x - 0.26, 0, zf, x + 0.26, H + 0.1, zf + 0.42, 'xXzZ');
      }
      mb.box(lo.x0 - 0.05, H + 0.1, zf - 0.05, lo.x1 - 0.04, H + 0.6, zf + 0.5, 'xXyYzZ');
    }
    if (P.stripe && !lod)
      mb.use(c.accent, M.PLAIN).box(T.x0 + 0.3, 3.4, T.z1, T.x0 + 0.6, H + 2.2, T.z1 + 0.08, 'xXyYZ');
    endLife(mb, b, lo, y0, n1, fh, lod, R('l'), P.s > 0 ? 'l' : 'r');
    const q = up || lo;
    roofClutter(
      mb,
      q.x0,
      q.z0,
      q.x1,
      q.z1,
      H,
      R('r'),
      { density: 0.35 + (1 - b.int) * 0.35, hex: c.wall, house: false, solar: b.int > 0.6 && b.seed % 3 === 0, max: 6 },
      lod,
    );
    if (b.int < 0.6) waterTank(mb, ex, (T.z0 + T.z1) / 2, H + 2.5, { w: Math.min(2, tw - 1), h: 1.6, legs: 0.6 }, lod);
    else antenna(mb, ex, T.z0 + 2, H + 2.5, { kind: 'whip' }, lod);
    if (!lod) onSide(mb, T, P.s > 0 ? 'r' : 'l', (l) => meterBoxes(mb, l * 0.5, 1.2, 0, 3));
    rear(mb, b, lo.z0 - gd, lod, R('q'), false);
  },
);

// ================================================================================================ 2 pencil mansion: one or two rooms wide, sky-exposure steps at the top
/** Window box that stands out from a wall. */
function boxWin(mb, x0, y0, x1, y1, z, d, hex, fine, nx = 2) {
  mb.use(hex, M.PLASTER).box(x0, y0, z, x1, y1, z + d, 'xXyY');
  if (fine) sash(mb, x0, y0, x1, y1, z + d, { t: 0.1, rec: 0.16, nx, hex });
  else {
    mb.use(hex, M.PLASTER).box(x0, y0, z + d, x1, y1, z + d, 'Z');
    pane(mb, x0 + 0.1, y0 + 0.1, x1 - 0.1, y1 - 0.1, z + d + 0.03);
  }
}
add(
  {
    id: 'res_mid_pencil',
    zh: '铅笔公寓',
    zones: { RES_MID: 0.9, MIXED: 0.9, COMMERCIAL: 0.12, OLDTOWN: 0.05, WATERFRONT: 0.4 },
    w: [6, 14],
    d: [11.5, 40],
    floors: [4, 12],
    floorH: 2.9,
    int: [0, 1],
  },
  (b, rng) => {
    const X = b.w / 2,
      Z = b.d / 2,
      st = steep(b),
      c = pal(rng, b, [5, 3, 2]),
      v = rng.next(),
      s = rng.sign(),
      fh = b.floorH,
      F = Math.max(3, b.floors),
      look = rng.pick(['balcony', 'balcony', 'bay', 'fin', 'corner']),
      rail0 = railOf(rng, b),
      rail = look === 'corner' ? 'wall' : rail0,
      kk = F >= 5 ? rng.i(0, 3) : 0,
      fy = rng.f(1.3, 2.3),
      ry = rng.f(0.8, 1.7),
      step = rng.f(1, 1.5),
      bd = look === 'balcony' || look === 'corner' ? 1.05 : 0.5;
    const g = shops(b) || b.int > 0.6 ? (v < 0.6 ? 'shop' : 'hall') : v < 0.45 && !st ? 'open' : 'hall',
      f0 = g === 'shop' ? 3.6 : 3.1,
      H = f0 + (F - 1) * fh,
      H1 = H - kk * fh,
      z1 = Z - (st ? 3.4 : fy),
      z0 = Math.max(-Z + ry, z1 - 15),
      x0 = -X + 0.32,
      x1 = X - 0.32,
      cw = clamp(b.w * 0.29, 2.05, 3),
      xm = x1 - cw;
    const fm = look === 'balcony' || look === 'corner' ? railMat(rail) : look === 'bay' ? M.WIN_PUNCHED : M.WIN_DOUBLE,
      w = { hex: c.wall, bay: 3.1, floorH: fh },
      S = ends(b, {}),
      nb = Math.max(1, Math.round((xm - x0) / 3.7));
    const Mn = flip(s, {
        ...w,
        bay: (xm - x0) / nb,
        x0,
        x1: xm,
        z0,
        z1,
        y0: f0,
        y1: H1,
        m: [
          { ...S, f: c.tile, b: M.WIN_DOUBLE },
          { ...S, f: M.WIN_DOUBLE, b: M.WIN_DOUBLE },
          { ...S, f: fm, b: M.WIN_DOUBLE },
        ],
        ext: { f: bd },
      }),
      C = flip(s, {
        ...w,
        hex: c.wall2,
        x0: xm,
        x1,
        z0: z0 + 0.25,
        z1: z1 - 0.7,
        y0: 0,
        y1: H1,
        m: [{ ...S, f: M.WIN_SMALL, b: M.WIN_SMALL }],
      });
    const G = flip(s, {
      ...w,
      x0,
      x1: xm,
      z0,
      z1: g === 'open' ? z1 - 4.8 : z1,
      y0: 0,
      y1: f0,
      floorH: f0,
      hex: g === 'hall' ? c.wall2 : c.base,
      m: [
        { l: M.PLASTER, r: M.PLASTER, b: M.WIN_SMALL, f: g === 'shop' ? -1 : M.TILE_SMALL },
        { l: M.PLASTER, r: M.PLASTER, b: M.WIN_SMALL, f: g === 'shop' ? -1 : M.TILE_SMALL },
        { l: M.PLASTER, r: M.PLASTER, b: M.WIN_SMALL, f: g === 'shop' ? M.SHOPFRONT : M.WIN_SMALL },
      ],
    });
    const tops = Array.from({ length: kk }, (_, i) => ({
        ...w,
        hex: i % 2 ? c.wall : mixHex(c.wall, 0xffffff, 0.3),
        x0,
        x1,
        z0,
        z1: z1 - 0.7 - (i + 1) * step,
        y0: H1 + i * fh,
        y1: H1 + (i + 1) * fh,
        m: [{ ...S, f: M.WIN_DOUBLE, b: M.WIN_DOUBLE }],
      })),
      pz = (kk ? tops[kk - 1].z1 : z1) - 5.4,
      P1 = flip(s, {
        ...w,
        hex: c.wall2,
        x0: x1 - Math.min(3, b.w * 0.4),
        x1: x1 - 0.3,
        z0: z0 + 0.6,
        z1: clamp(pz, z0 + 3, z0 + 4.4),
        y0: H,
        y1: H + 2.5,
        m: [M.PLASTER],
      });
    return {
      c,
      g,
      look,
      F,
      fh,
      f0,
      H,
      H1,
      kk,
      bd,
      rail,
      uw: (xm - x0) / nb,
      nb,
      st,
      s,
      life: clamp(1 - b.int * 0.6, 0.35, 0.9),
      Mn,
      C,
      P1,
      tops,
      edge: { kind: rng.pick(['plain', 'coping', 'rail']), h: 0.8 },
      mass: [Mn, G, C, ...tops, P1],
      vol: [
        { ...Mn, x0: Math.min(Mn.x0, C.x0), x1: Math.max(Mn.x1, C.x1), y0: 0 },
        kk && { ...tops[kk >> 1], x0, x1, y0: H1, y1: H },
        P1,
      ].filter(Boolean),
    };
  },
  (b, mb, lod, rng, P) => {
    const { c, g, look, F, fh, f0, H, H1, Mn, C, tops } = P,
      X = b.w / 2,
      Z = b.d / 2,
      R = (t) => rng.fork(t),
      ex = (C.x0 + C.x1) / 2,
      cw = C.x1 - C.x0,
      n = Math.round((H1 - f0) / fh),
      z1 = Mn.z1,
      w = Mn.x1 - Mn.x0;
    const L = site(b, mb, lod, {
      ex,
      ew: Math.min(cw, 2.2),
      yards: [
        g === 'open' && { x0: Mn.x0, x1: Mn.x1, z0: z1 - 4.8, z1: Z, kind: 'concrete' },
        { x0: -X, x1: X, z0: -Z, z1: Mn.z0, kind: Mn.z0 + Z > 5 ? 'grass' : 'gravel' },
      ],
      maxDepth: 1.8,
    });
    shell(b, mb, P, lod);
    if (!lod) {
      door(mb, ex, 0, C.z1, 1.1, 2.15, { kind: 'glass', hex: 0x55657e, canopy: 0.65, lamp: cw > 2.2 });
    }
    if (look === 'corner' && !lod)
      bowRows(mb, Mn.x0 + 0.06, Mn.x1 - 0.06, z1, f0 + 0.08, n, P.nb, P, R('b'), () => c.bal);
    else if (look === 'balcony' || look === 'corner')
      rows(mb, Mn.x0 + (P.s > 0 ? 0.06 : 0.02), Mn.x1 - (P.s > 0 ? 0.02 : 0.06), z1, f0 + 0.08, n, P, lod, R('b'), {
        units: P.nb,
        fine: 3,
      });
    else if (look === 'bay') {
      if (!lod)
        for (let i = 0; i < n; i++)
          for (let u = 0; u < P.nb; u++) {
            const a = Mn.x0 + u * P.uw + 0.45,
              y = f0 + i * fh;
            boxWin(
              mb,
              a,
              y + 0.45,
              a + P.uw - 0.9,
              y + 2.5,
              z1,
              0.45 + 0.18 * ((i + u + b.seed) % 2),
              (i + u) % 3 ? 0xf4f1ea : c.accent,
              i < 3,
              2,
            );
            if (i < 4 && (i + u) % 2) acUnit(mb, a + 0.5, y - 0.18, z1);
          }
      else
        for (let u = 0; u < P.nb; u++)
          mb.use(0xf4f1ea, M.PLASTER).box(
            Mn.x0 + u * P.uw + 0.45,
            f0 + 0.45,
            z1,
            Mn.x0 + (u + 1) * P.uw - 0.45,
            H1 - 0.4,
            z1 + 0.45,
            'xXyY',
          );
      if (lod)
        for (let u = 0; u < P.nb; u++)
          mb.facade(
            Mn.x0 + u * P.uw + 0.45,
            z1 + 0.45,
            Mn.x0 + (u + 1) * P.uw - 0.45,
            z1 + 0.45,
            f0 + 0.45,
            H1 - 0.4,
            M.WIN_DOUBLE,
            3,
            fh,
            0xf4f1ea,
          );
    } else {
      if (!lod)
        for (let i = 0; i < n; i++)
          for (let u = 0; u < P.nb; u++) {
            const x = Mn.x0 + (u + 0.5) * P.uw,
              y = f0 + i * fh + 0.25;
            if (i < 3) {
              windowGeo(mb, x, y, z1, Math.min(2.6, P.uw - 0.7), 2.1, { kind: 'sliding', hex: c.frame, sill: false });
              railing(
                mb,
                [
                  [x - P.uw / 2 + 0.3, z1 + 0.16],
                  [x + P.uw / 2 - 0.3, z1 + 0.16],
                ],
                y,
                { kind: 'pipe', h: 0.95, hex: c.frame },
              );
            } else
              pane(mb, x - Math.min(1.3, P.uw / 2 - 0.35), y, x + Math.min(1.3, P.uw / 2 - 0.35), y + 2.1, z1 + 0.03);
          }
      at(mb, Mn.x0, 0, 0, 0, () =>
        fins(mb, w, f0 + 0.05, H1 + 0.5, z1, { dir: 'v', step: P.uw / 2, d: 0.42, t: 0.1, hex: c.wall2 }, lod),
      );
    }
    if (g === 'shop') {
      shopRow(mb, Mn.x0, Mn.x1, z1, f0, P, lod, R('s'), P.st ? 0.6 : 1);
      bladeSigns(
        mb,
        P.s > 0 ? Mn.x1 - 0.15 : Mn.x0 + 0.15,
        f0 + 0.2,
        Math.min(H1, f0 + 7),
        z1 + (look === 'balcony' || look === 'corner' ? P.bd : 0.5),
        { w: 0.7 },
        R('v'),
        lod,
      );
    } else if (g === 'open') {
      pilotis(mb, Mn.x0, Mn.x1, z1 - 4.8, z1, f0, lod, R('p'), { hex: c.base, cars: w > 4.6 });
      if (w <= 4.6) bikeShed(mb, Mn.x0 + 0.5, Mn.x1 - 0.5, z1 - 4.6, 0, { roofed: false, fill: 0.9 }, R('k'), lod);
    } else {
      if (!lod) {
        windowGeo(mb, (Mn.x0 + Mn.x1) / 2, 0.9, z1, Math.min(2.4, w - 1), 1.5, { kind: 'grid', hex: c.frame, ny: 1 });
        vent(mb, Mn.x0 + 0.4, 2.45, z1, { kind: 'grille' });
      }
      for (const [a, e] of free(Mn.x0, Mn.x1, L.gates, 1))
        if (Z - z1 > 0.75)
          plantBed(
            mb,
            a + 0.05,
            z1 + 0.08,
            e - 0.05,
            Math.min(Z - 0.15, z1 + 1.3),
            0,
            { trees: Z - z1 > 1.6 && b.seed % 2 ? 1 : 0, kind: 'column', h: [2.4, 3.2], hedge: b.seed % 3 === 0 },
            R('h'),
            lod,
          );
    }
    tops.forEach((t, i) => {
      const zf = i ? tops[i - 1].z1 : z1 - 0.7;
      if (!lod && zf - t.z1 > 0.9 && i < 2) {
        planterPot(mb, t.x0 + 0.6, t.y0, t.z1 + 0.5, 0.18, R('t' + i));
        acUnit(mb, t.x1 - 0.8, t.y0, t.z1 + 0.05, { foot: true });
      }
    });
    const q = P.kk ? tops[P.kk - 1] : { ...Mn, x0: Math.min(Mn.x0, C.x0), x1: Math.max(Mn.x1, C.x1), z1: C.z1 };
    roofClutter(
      mb,
      q.x0,
      q.z0,
      q.x1,
      q.z1,
      H,
      R('r'),
      { density: 0.45, house: false, hex: c.wall, avoid: [P.P1], max: 4, margin: 0.5 },
      lod,
    );
    if (b.seed % 2)
      waterTank(mb, (P.P1.x0 + P.P1.x1) / 2, (P.P1.z0 + P.P1.z1) / 2, H + 2.5, { w: 1.5, h: 1.3, legs: 0.5 }, lod);
    if (!lod)
      onSide(mb, Mn, 'b', (l) => {
        const y = f0;
        acColumn(mb, l * 0.5, 0, y + 0.5, Math.min(4, n), fh, {}, R('a'));
        pipeRun(mb, 0.4, 0.1, H1, 0, { n: 2, shoe: true });
        gasBottles(mb, l * 0.7, 0, 2);
      });
    if (Mn.z0 + Z > 5) rear(mb, b, Mn.z0 - 0.5, lod, R('q'), false);
    else court(mb, -X + 0.4, X - 0.4, -Z + 0.45, Mn.z0 - 0.5, lod, R('q'), ['bikes', 'bed', 'none']);
  },
);

// ================================================================================================ 3 wooden apato: two storeys, open steel stair and gallery
add(
  {
    id: 'res_mid_apato_wood',
    zh: '木造两层小公寓',
    zones: { RES_MID: 0.6, RES_LOW: 0.22, POOR: 0.15, MIXED: 0.08, OLDTOWN: 0.1, SUBURB: 0.06 },
    w: [7.5, 22],
    d: [10, 21],
    floors: [2, 2],
    floorH: 2.75,
    int: [0, 0.68],
  },
  (b, rng) => {
    const X = b.w / 2,
      Z = b.d / 2,
      st = steep(b),
      c = pal(rng, b, [6, 2, 3]),
      fh = b.floorH,
      s = rng.sign(),
      v = rng.next(),
      siding = rng.pick([M.WOOD, M.PLASTER, M.CORRUGATED, M.PLASTER]),
      rk = rng.pick(['gable', 'gable', 'hip', 'shed']),
      rc = vary(rng, rng.pick([0x5f6f88, 0x7f93a8, 0xb5614c, 0x8c5f4e, 0x6e8a78, 0x4f6a72])),
      rm = rng.pick([M.ROOF_METAL, M.ROOF_TILE, M.ROOF_SHINGLE]),
      un = rng.f(3.3, 4.6),
      steel = rng.pick([0x8b99a8, 0xb5614c, 0x5f8a78, 0x7d6e60, 0xd3dade, 0x6f8aa6]);
    // `side`: the row runs back from the street and the stair faces it; otherwise the gallery looks at the street or away from it
    const side = b.w < 13.2 || (b.d > b.w * 1.02 && v < 0.55),
      gd = 1.15,
      front = st ? 3 : 1.2,
      W = side ? b.d - front - 1.3 : b.w - 2.4,
      room = side ? b.w - 1.6 : b.d - front - 1.2,
      D = clamp(room - gd - (side ? 0.4 : 0), 4.4, 6.6),
      run = 3.05,
      L = Math.min(W - run, 21),
      ang = side ? (s * Math.PI) / 2 : v < 0.7 ? 0 : Math.PI;
    const cx = side ? -s * (X - 0.95 - D / 2) : (s * (W - run - L)) / 2,
      cz = side
        ? 0
        : ang
          ? Z - front - 0.4 - D / 2
          : Math.min(Z - front - gd - 0.3 - D / 2, -Z + 1.4 + D / 2 + Math.max(0, room - D - gd) * 0.4),
      se = side ? -s : rng.sign(),
      off = (-se * run) / 2,
      H = 2 * fh,
      n = Math.max(1, Math.round(L / un));
    const loc = (a0, a1, z0, z1) => {
        const co = Math.round(Math.cos(ang)),
          si = Math.round(Math.sin(ang)),
          p = [a0, a1].map((a) => [co * (a + off) + si * z0 + cx, -si * (a + off) + co * z0 + czz]),
          q = [a0, a1].map((a) => [co * (a + off) + si * z1 + cx, -si * (a + off) + co * z1 + czz]),
          A = [...p, ...q];
        return {
          x0: Math.min(...A.map((t) => t[0])),
          x1: Math.max(...A.map((t) => t[0])),
          z0: Math.min(...A.map((t) => t[1])),
          z1: Math.max(...A.map((t) => t[1])),
        };
      },
      czz = side ? -Z + 1 + W / 2 : cz;
    const body = {
        ...loc(-L / 2, L / 2, -D / 2, D / 2),
        y0: 0,
        y1: H,
        hex: c.wall,
        bay: L / n,
        floorH: fh,
        m: [0, 0, { f: M.WIN_DOUBLE, b: M.WIN_DOUBLE, l: M.WIN_DOUBLE, r: M.WIN_DOUBLE }],
      },
      rise = (rk === 'shed' ? 0.12 : 0.2) * (D + gd),
      ax = side ? 'z' : 'x',
      R = loc(-L / 2, L / 2, -D / 2, D / 2 + gd);
    return {
      c,
      F: 2,
      fh,
      side,
      ang,
      cx,
      cz: czz,
      off,
      se,
      L,
      D,
      gd,
      H,
      n,
      run,
      siding,
      rk,
      rc,
      rm,
      rise,
      steel,
      st,
      rail: rng.pick(['bars', 'panel', 'slats']),
      fk: rng.pick(['block', 'block', 'mesh', 'wood', 'metal']),
      life: 0.8,
      vend: rng.chance(0.25),
      two: rng.chance(0.4),
      fac: FAR.HOUSE,
      farRoof: rc,
      cap: 0,
      mass: [body],
      body,
    };
  },
  (b, mb, lod, rng, P) => {
    const { c, fh, L, D, gd, H, n, run, se, side } = P,
      X = b.w / 2,
      Z = b.d / 2,
      R = (t) => rng.fork(t),
      x0 = -L / 2,
      x1 = L / 2,
      z = D / 2,
      E = z + gd,
      u = L / n,
      ex = side ? clamp(P.cx + (P.cx > 0 ? -1 : 1) * (D / 2 + gd / 2 + 0.2), -X + 1.3, X - 1.3) : se * (X - 2.4);
    const S = site(b, mb, lod, {
      ex,
      ew: 2,
      kind: b.seed % 3 ? 'gravel' : 'concrete',
      fk: P.fk,
      fh: P.fk === 'mesh' ? 1.5 : 1.15,
      maxDepth: 1.8,
    });
    at(
      mb,
      P.cx,
      0,
      P.cz,
      P.ang,
      () =>
        mb.push().translate(P.off, 0, 0) &&
        (() => {
          const w2 = mixHex(c.wall, c.wall2, 0.5),
            lay = (y0, y1, hex, f) => {
              mb.use(hex, P.siding).box(x0, y0, -z, x1, y1, z, f);
            };
          if (lod > 1) mb.use(P.two ? w2 : c.wall, M.PLASTER).box(x0, -b.drop, -z, x1, 0, z, 'xXzZ');
          if (lod) {
            for (const f of [0, 1])
              mb.facadeBox(
                x0,
                -z,
                x1,
                z,
                f * fh,
                f * fh + fh,
                { f: M.WIN_DOUBLE, b: M.WIN_DOUBLE, l: M.WIN_SMALL, r: M.WIN_SMALL },
                u,
                fh,
                P.two && !f ? w2 : c.wall,
              );
          } else if (P.two) {
            lay(0, fh, w2, 'xXzZ');
            lay(fh, H, c.wall, 'xXzZ');
            mb.use(0xf4f1ea, M.PLAIN);
            sweep(
              mb,
              outline({ x0, z0: -z, x1, z1: z }),
              [
                [0, 0.14],
                [0.05, 0.14],
                [0.05, 0],
                [0, 0],
              ],
              { closed: true, y: fh - 0.28 },
            );
          } else lay(0, H, c.wall, 'xXzZ');
          if (!lod) mb.use(0xc4c9cc, M.CONCRETE).box(x0 - 0.05, 0, -z - 0.05, x1 + 0.05, 0.32, z, 'xXYz');
          // gallery with its own rail: open towards the stair
          mb.use(0xd3dade, M.CONCRETE).box(x0, fh - 0.14, z, x1, fh, E, 'xXyYZ');
          const e = 0.05,
            p =
              se > 0
                ? [
                    [x0 + e, z],
                    [x0 + e, E - e],
                    [x1 - 0.02, E - e],
                  ]
                : [
                    [x0 + 0.02, E - e],
                    [x1 - e, E - e],
                    [x1 - e, z],
                  ];
          if (lod) {
            mb.use(P.steel, M.PLAIN);
            sheet(mb, p, fh, fh + 1);
          } else railing(mb, p, fh, { kind: P.rail === 'bars' && L > 14 ? 'pipe' : P.rail, h: 1.05, hex: P.steel });
          galleryCorridor(
            mb,
            x0,
            x1,
            z,
            0,
            2,
            fh,
            { depth: gd, units: n, first: 9, roof: false, doorHex: c.door, fine: 2 },
            R('d'),
            lod,
          );
          mb.use(P.steel, M.PLAIN);
          for (let i = 0; i <= n; i += lod ? n : 1) {
            const x = clamp(x0 + i * u, x0 + 0.12, x1 - 0.12);
            mb.cbox(x, 0, E - 0.14, 0.09, fh - 0.14, 0.09, 'xXzZ');
            mb.cbox(x, fh, E - 0.14, 0.07, H - fh, 0.07, 'xXzZ');
          }
          steelFlight(mb, se > 0 ? x1 + run : x0 - run, 0, se > 0 ? x1 : x0, fh, z + 0.12, E - 0.04, P.steel, lod);
          // window side: sliding windows with rails, air conditioners, washing
          if (!lod)
            at(mb, 0, 0, 0, Math.PI, () => {
              const r = R('w');
              for (let i = 0; i < n; i++)
                for (const f of [0, 1]) {
                  const x = x0 + (i + 0.5) * u,
                    y = f * fh + 0.45,
                    w = Math.min(1.75, u - 1.3);
                  windowGeo(mb, x - 0.25, f ? y + 0.35 : y, z, w, f ? 1.35 : 1.7, {
                    hex: c.frame,
                    sill: false,
                    hood: f ? undefined : 'flat',
                    ...(f ? { grille: 0xd3dade, grilleH: 0.55 } : {}),
                  });
                  if (r.chance(0.7))
                    acUnit(mb, x + u / 2 - 0.42, f ? fh + 0.15 : 0.02, z, { foot: !f, pipe: f ? 0.6 : 0 });
                  if (r.chance(0.5) && (f || (!P.ang && P.cz - z + Z > 1.4)))
                    laundry(mb, x - w / 2 - 0.2, x + w / 2 - 0.2, y + (f ? 1.55 : 1.6), z + 0.42, r.fork(i * 2 + f));
                }
              pipeRun(mb, x0 + 0.15, 0.1, H, z, { shoe: true });
            });
          if (!lod)
            for (const s of [-1, 1])
              at(mb, (s * L) / 2, 0, 0, (s * Math.PI) / 2, () => {
                windowGeo(mb, 0.6, fh + 1, 0, 0.8, 0.8, { hex: c.frame });
                vent(mb, -1, H - 0.6, 0, { kind: 'grille' });
                if (s === se) {
                  mailboxes(mb, 0.2, 1, 0, n * 2 > 8 ? 8 : n * 2, {});
                  meterBoxes(mb, -1.3, 1.2, 0, Math.min(4, n));
                } else gasBottles(mb, -1.6, 0, Math.min(4, n));
              });
          const o = { hex: P.rc, mat: P.rm, over: 0.4 };
          mb.use(0xe3e6e6, M.PLAIN).box(x0, H, z, x1, H, E, 'y');
          if (P.rk === 'gable')
            gableRoof(
              mb,
              x0,
              -z,
              x1,
              E,
              H,
              P.rise,
              { ...o, gable: c.wall, gableMat: P.siding === M.CORRUGATED ? M.PLASTER : P.siding },
              lod,
            );
          else if (P.rk === 'hip') hipRoof(mb, x0, -z, x1, E, H, P.rise, o, lod);
          else leanTo(mb, x0, -z, x1, E, H, { rise: P.rise * 1.4, high: 'b', ...o, wall: c.wall }, lod);
          if (!lod && n > 2) antenna(mb, x0 + 1.2, -z + 1.0, H + P.rise * 0.45, { h: 2.2 });
          mb.pop();
        })(),
    );
    const r = R('y'),
      Q = P.body; // what is left of the lot: bicycles by the stair, a kei car, bins at the street
    if (side) {
      const s = P.cx > 0 ? -1 : 1,
        a = P.cx + s * (D / 2 + gd + 0.35),
        c0 = Math.min(a, s * (X - 0.4)),
        c1 = Math.max(a, s * (X - 0.4));
      if (c1 - c0 > 2.5 && !P.st) {
        prop(mb, 'car_kei', (c0 + c1) / 2, 0, Z - 2.6, b.seed % 2 ? 0 : Math.PI, 1, b.seed % 99);
        prop(mb, 'bicycle_parked', (c0 + c1) / 2, 0, -Z + 2.5, Math.PI, 1, 3);
      } else if (c1 - c0 > 0.7) {
        for (let i = 0; i < 3; i++) prop(mb, 'bicycle_parked', (c0 + c1) / 2, 0, -Z + 2 + i * 0.75, Math.PI / 2, 1, i);
      }
    } else {
      const [zz0, zz1] = P.ang ? [Q.z1 + 0.6, Z - 0.3] : [Q.z1 + gd + 0.4, Z - 0.3];
      if (zz1 - zz0 > 4.9 && !P.st)
        parkedCars(
          mb,
          -X + 0.5,
          X - 0.5 - (se > 0 ? 3 : 0),
          zz1 - 4.9,
          0,
          { depth: 4.8, fill: 0.55, lines: true },
          r,
          lod,
        );
      else
        for (const [a, e] of free(-X + 0.5, X - 0.5, S.gates.concat([[ex - 1, ex + 1]])))
          court(mb, a, e, zz0, zz1, lod, r, ['bikes', 'bed', 'pots', 'trash']);
      if (Q.z0 + Z > 1.9 + (P.ang ? gd : 0))
        court(mb, -X + 0.4, X - 0.4, -Z + 0.5, Q.z0 - (P.ang ? gd + 0.2 : 0.9), lod, R('z'), ['bed', 'none', 'tree']);
    }
    if (P.vend) prop(mb, 'vending_machine', -Math.sign(ex || 1) * (X - 0.75), 0, Z - 0.65, 0, 1, 2);
  },
);

// ================================================================================================ 4 light steel apartment houses: blocks of flats either side of a recessed glazed stair hall, wide eaves
add(
  {
    id: 'res_mid_apato_steel',
    zh: '轻钢集合住宅',
    zones: { RES_MID: 0.8, RES_LOW: 0.16, SUBURB: 0.12, MIXED: 0.08, HILLSIDE: 0.05 },
    w: [8, 34],
    d: [11.5, 26],
    floors: [2, 3],
    floorH: 2.9,
    int: [0.1, 1],
  },
  (b, rng) => {
    const X = b.w / 2,
      Z = b.d / 2,
      st = steep(b),
      c = pal(rng, b, [6, 2, 3]),
      fh = b.floorH,
      F = clamp(b.floors, 2, 3),
      s = rng.sign(),
      v = rng.next(),
      H = F * fh,
      gx = clamp(0.55 + (b.w - 10) * 0.05, 0.45, 1.5),
      fy = rng.f(1.9, 3),
      dep = rng.f(7.5, 9.6),
      rk = rng.pick(['hip', 'gable', 'shed', 'flat', 'cross']),
      rc = vary(rng, rng.pick([0x5f6f88, 0x7a6a78, 0x4f6a72, 0x8c5f4e, 0x7f93a8, 0x6d7488]));
    const cars = !st && b.d >= 17.5 && b.w >= 11 && v < 0.75,
      x0 = -X + gx,
      x1 = X - gx,
      z1 = Z - (cars ? 5.7 : Math.max(fy, st ? 3.7 : 0)),
      z0 = Math.max(-Z + 0.9, z1 - dep),
      hw = 2.3,
      mods = b.w < 13 ? 1 : b.w > 25 ? 2 : 1,
      half = b.w < 13,
      L = x1 - x0,
      mw = L / mods,
      B = [],
      halls = [];
    const mat = (hex) => ({
      hex,
      bay: 3.1,
      floorH: fh,
      m: [
        ends(b, { f: M.PLASTER, b: M.WIN_DOUBLE }),
        ends(b, { f: M.WIN_DOUBLE, b: M.WIN_DOUBLE }),
        ends(b, { f: M.BALCONY_RAIL, b: M.WIN_DOUBLE }),
      ],
    });
    for (let i = 0; i < mods; i++) {
      const a = x0 + i * mw,
        e = a + mw,
        uw = half ? mw - hw : (mw - hw) / 2,
        up = i % 2 ? c.wall2 : c.wall;
      if (half) {
        B.push(flip(s, { ...mat(up), x0: a, x1: a + uw, z0, z1, y0: 0, y1: H }));
        halls.push(flip(s, { x0: a + uw, x1: e }));
      } else {
        B.push(
          { ...mat(up), x0: a, x1: a + uw, z0, z1, y0: 0, y1: H },
          { ...mat(up), x0: e - uw, x1: e, z0, z1: z1 - (v < 0.4 ? 0.9 : 0.02), y0: 0, y1: H },
        );
        halls.push({ x0: a + uw, x1: e - uw });
      }
    }
    const HB = halls.map((q) => ({
        ...q,
        hex: mixHex(c.wall2, 0xffffff, 0.25),
        z0: z0 + 0.3,
        z1: z1 - 1.5,
        y0: 0,
        y1: H,
        bay: 2.4,
        floorH: fh,
        m: [
          { f: M.PLASTER, b: M.WIN_SMALL },
          { f: M.WIN_LOFT, b: M.WIN_SMALL },
        ],
      })),
      rise = rk === 'shed' ? 1.3 : rk === 'gable' ? (z1 - z0) * 0.2 : 1.6,
      R = { x0, x1, z0, z1 };
    return {
      c,
      F,
      fh,
      H,
      st,
      cars,
      z0,
      z1,
      B,
      halls: HB,
      rk,
      rc,
      rise,
      rail: rng.pick(['panel', 'slats', 'wall', 'bars', 'glass']),
      bd: 1.05,
      uw: rng.f(3, 4.2),
      life: 0.65,
      fk: rng.pick(['metal', 'block', 'hedge', 'mesh']),
      two: rng.next(),
      fac: FAR.HOUSE,
      farRoof: rk === 'flat' ? c.roof : rc,
      cap: rk === 'flat' ? 0.4 : 0,
      edge: rk === 'flat' ? { kind: 'coping', h: 0.4 } : null,
      mass: [...B, ...HB],
      R,
    };
  },
  (b, mb, lod, rng, P) => {
    const { c, F, fh, H, z0, z1, halls, rk, rc, rise } = P,
      X = b.w / 2,
      Z = b.d / 2,
      R = (t) => rng.fork(t),
      ex = (halls[0].x0 + halls[0].x1) / 2,
      x0 = P.R.x0,
      x1 = P.R.x1;
    const S = site(b, mb, lod, {
      ex,
      ew: 2,
      kind: 'paving',
      yards: [
        P.cars && { x0: -X, x1: X, z0: z1 + 0.6, z1: Z, kind: b.seed % 2 ? 'asphalt' : 'concrete' },
        { x0: -X, x1: X, z0: -Z, z1: z0, kind: 'grass' },
      ],
      fk: P.fk,
      fh: 1.1,
      maxDepth: 1.9,
    });
    shell(b, mb, P, lod);
    if (!lod)
      for (const q of P.B) {
        const k = P.two,
          hex = mixHex(c.wall2, k < 0.5 ? c.wall2 : 0xffffff, 0.2);
        if (k < 0.7) {
          const y1 = k < 0.35 ? fh : H - 0.05,
            y0 = k < 0.35 ? 0 : 0,
            w = k < 0.35 ? q.x1 - q.x0 : 0.9;
          const s = q.x0 < ex ? q.x0 : q.x1 - w;
          mb.use(k < 0.35 ? hex : c.accent === 0xe5522f ? 0xd98b66 : hex, k < 0.35 ? M.BRICK : M.WOOD).box(
            s + 0.01,
            y0,
            q.z1,
            s + w - 0.01,
            y1,
            q.z1 + 0.04,
            'xXYZ',
          );
        }
      }
    P.B.forEach((q, i) =>
      rows(mb, q.x0 + 0.35, q.x1 - 0.35, q.z1 + 0.04, fh + 0.05, F - 1, P, lod, R('b' + i), {
        gap: 0.3,
        fine: 3,
        slab: 0xeef0ee,
      }),
    );
    if (!lod)
      for (const q of P.B) {
        const n = Math.max(1, Math.round((q.x1 - q.x0 - 0.7) / P.uw)),
          w = (q.x1 - q.x0 - 0.7) / n;
        for (let i = 0; i < n; i++) {
          const x = q.x0 + 0.35 + (i + 0.5) * w;
          windowGeo(mb, x - 0.2, 0.3, q.z1 + 0.04, Math.min(1.8, w - 1.4), 1.95, { hex: c.frame });
          if (i % 2 === b.seed % 2) acUnit(mb, x + w / 2 - 0.46, 0, q.z1 + 0.05, { foot: true });
        }
      }
    for (const q of halls) {
      const x = (q.x0 + q.x1) / 2,
        w = q.x1 - q.x0;
      if (!lod) {
        door(mb, x - 0.25, 0.12, q.z1, 1.2, 2.1, { kind: 'glass', hex: 0x7d6e60 });
        mb.use(0xd8d2c6, M.TILE_SMALL).box(q.x0, 0, q.z1, q.x1, 0.12, q.z1 + 1.1, 'YZ');
        for (let f = 1; f < F; f++)
          windowGeo(mb, x, f * fh - 0.1, q.z1, w - 0.7, 1.9, { kind: 'grid', hex: 0x7d8b9c, ny: 3, sill: false });
        mailboxes(mb, x + 0.75, 1.0, q.z1, F * 2, { cols: 2 });
        lampWall(mb, x - 1, 2.0, q.z1, 'box');
        mb.use(c.accent, M.METAL_PANEL).box(q.x0 + 0.02, 2.5, q.z1, q.x1 - 0.02, 2.64, z1 + 0.35, 'yYZ');
      }
      mb.use(0xe3e6e6, M.PLAIN).box(q.x0, H, q.z1, q.x1, H, z1, 'y');
    }
    const o = { hex: rc, mat: b.seed % 2 ? M.ROOF_SHINGLE : M.ROOF_TILE, over: 0.55, gable: c.wall },
      low = P.B.find((q) => q.z1 < z1 - 0.05);
    if (low) mb.use(0xe3e6e6, M.PLAIN).box(low.x0, H, low.z1, low.x1, H, z1, 'y');
    if (rk === 'hip') hipRoof(mb, x0, z0, x1, z1, H, rise, o, lod);
    else if (rk === 'shed') leanTo(mb, x0, z0, x1, z1, H, { ...o, rise, high: 'b', wall: c.wall }, lod);
    else if (rk !== 'flat')
      gableRoof(mb, x0, z0, x1, z1, H, rise, { ...o, axis: rk === 'cross' && b.w < 14 ? 'z' : 'x' }, lod);
    if (!lod && rk !== 'flat') {
      mb.use(0xf4f2ec, M.PLAIN);
      for (const x of [x0 + 0.1, x1 - 0.1]) mb.box(x - 0.05, 0.1, z1 + 0.0, x + 0.05, H, z1 + 0.1, 'xXZ');
    }
    if (rk === 'shed' && b.int > 0.5 && !lod) solarArrayOn(mb, x0 + 1, x1 - 1, z0, z1, H, rise);
    if (P.cars) {
      for (const [a, e] of free(-X + 0.35, X - 0.35, [[ex - 0.9, ex + 0.9]], 2.4))
        parkedCars(
          mb,
          a,
          a + Math.floor((e - a) / 2.4) * 2.4,
          Z - 5.1,
          0,
          { w: 2.4, depth: 5, fill: 0.6 },
          R('c' + a),
          lod,
        );
    } else
      for (const [a, e] of free(
        -X + (P.fk === 'hedge' ? 0.66 : 0.4),
        X - (P.fk === 'hedge' ? 0.66 : 0.4),
        S.gates.concat(halls.map((q) => [q.x0 + 0.2, q.x1 - 0.2])),
      ))
        court(mb, a, e, z1 + 1.25, Z - 0.3, lod, R('y' + a), ['bed', 'hedge', 'bikes', 'bed', 'tree']);
    onSide(mb, { x0, x1, z0, z1 }, 'b', (l) => {
      if (!lod) for (let i = 0; i < 3; i++) acUnit(mb, l * (0.2 + 0.3 * i), 0, 0, { foot: true });
      gasBottles(mb, l * 0.3, 0, l < 11 ? 2 : 4, lod);
      pipeRun(mb, 0.3, 0.1, H, 0, { shoe: true }, lod);
    });
    rear(mb, b, z0, lod, R('q'), false);
  },
);
/** Solar panels lying on a shed roof that rises towards -z. */
function solarArrayOn(mb, x0, x1, z0, z1, y, rise) {
  const k = rise / (z1 - z0),
    n = Math.floor((x1 - x0) / 1.1),
    a = z1 - 1,
    e = Math.max(z0 + 0.8, a - 4.6),
    Y = (z) => y + (z1 - z) * k + 0.24;
  if (n < 2 || a - e < 1.5) return;
  mb.use(0x3a5f96, M.SOLAR).quad([x0, Y(a), a], [x0 + n * 1.1, Y(a), a], [x0 + n * 1.1, Y(e), e], [x0, Y(e), e]);
  mb.use(0xc9d2d8, M.PLAIN).quad(
    [x0, Y(a) - 0.05, a],
    [x0 + n * 1.1, Y(a) - 0.05, a],
    [x0 + n * 1.1, Y(a), a],
    [x0, Y(a), a],
  );
}

// ================================================================================================ 5 designer block in fair-faced concrete: a grid of deep loggias, tall panes, slots and blank fields
add(
  {
    id: 'res_mid_concrete',
    zh: '清水混凝土设计公寓',
    zones: { RES_MID: 0.55, MIXED: 0.35, RES_LOW: 0.05, WATERFRONT: 0.25, HILLSIDE: 0.05 },
    w: [7.5, 26],
    d: [11.5, 28],
    floors: [3, 6],
    floorH: 3.05,
    int: [0.4, 1],
  },
  (b, rng) => {
    const X = b.w / 2,
      Z = b.d / 2,
      st = steep(b),
      c = pal(rng, b),
      fh = b.floorH,
      F = clamp(b.floors, 3, 6),
      s = rng.sign(),
      v = rng.next(),
      con = vary(rng, rng.pick([0xcdd3d6, 0xc3cacf, 0xd8d8d2, 0xd3d3ca, 0xe3e4e0]), 0.03),
      gx = 0.4 + clamp((b.w - 9) * 0.06, 0, 1),
      H = F * fh,
      z1 = Z - Math.max(st ? 3.4 : 1.2, rng.f(1.2, 2.6)),
      z0 = Math.max(-Z + rng.f(0.7, 1.6), z1 - 15),
      x0 = -X + gx,
      x1 = X - gx,
      n = Math.max(2, Math.round((x1 - x0) / rng.f(3, 4.2))),
      w = (x1 - x0) / n,
      top = v < 0.55 && F > 3 ? 1 : 0,
      tn = Math.max(1, Math.floor(n * 0.6));
    // cells: 0 loggia, 1 tall pane, 2 slot, 3 blank, 4 pane over two storeys, 9 covered by 4, 5 entrance
    const cell = Array.from({ length: F }, () => []),
      e = s > 0 ? n - 1 : 0;
    for (let f = 0; f < F; f++)
      for (let i = 0; i < n; i++) {
        const k = rng.next(),
          j = rng.next();
        if (cell[f][i] !== undefined) continue;
        if (!f && i === e) {
          cell[f][i] = 5;
          continue;
        }
        if (k < 0.16 && f > 0 && f < F - 1 - top) {
          cell[f][i] = 4;
          cell[f + 1][i] = 9;
        } else cell[f][i] = k < 0.52 ? 0 : k < 0.72 ? 1 : k < 0.9 ? 2 : j < 0.5 ? 3 : 0;
      }
    const m = [
        { f: -1, b: M.WIN_DOUBLE, l: M.WIN_SMALL, r: M.WIN_SMALL },
        { f: M.CONCRETE, b: M.WIN_DOUBLE, l: M.WIN_SMALL, r: M.WIN_SMALL },
        { f: M.WIN_LOFT, b: M.WIN_DOUBLE, l: M.WIN_SMALL, r: M.WIN_SMALL },
      ],
      Q = { x0, x1, z0, z1, hex: con, bay: w, floorH: fh, m };
    const lo = { ...Q, y0: 0, y1: H - top * fh },
      up =
        top &&
        flip(s, {
          ...Q,
          x0: x1 - w * tn,
          x1: x1 - 0.02,
          z1: z1 - 1.6,
          z0: z0 + 0.4,
          y0: H - fh,
          y1: H,
          m: [{ ...m[1], f: M.CURTAIN_WARM }],
        });
    c.wall = con;
    return {
      c,
      F,
      fh,
      H,
      st,
      s,
      lo,
      up,
      top,
      n,
      w,
      cell,
      e,
      wood: rng.chance(0.5),
      fac: FAR.PUNCHED,
      cap: 0.5,
      edge: { kind: 'plain', h: 0.5, t: 0.18, mat: M.CONCRETE, hex: con },
      mass: [lo, up].filter(Boolean),
    };
  },
  (b, mb, lod, rng, P) => {
    const { c, F, fh, H, lo, up, n, w, cell } = P,
      X = b.w / 2,
      Z = b.d / 2,
      R = (t) => rng.fork(t),
      z = lo.z1,
      con = c.wall,
      y1 = lo.y1,
      ex = lo.x0 + (P.e + 0.5) * w;
    const S = site(b, mb, lod, {
      ex,
      ew: Math.min(w - 0.4, 2.4),
      kind: 'stone',
      hex: 0xd3d6d6,
      yards: [{ x0: -X, x1: X, z0: -Z, z1: lo.z0, kind: 'gravel' }],
      fk: ['metal', 'block', undefined][b.seed % 3],
      maxDepth: 1.9,
    });
    shell(b, mb, P, lod);
    for (let f = 0; f < F - P.top; f++)
      for (let i = 0; i < n; i++) {
        const k = cell[f][i],
          a = lo.x0 + i * w,
          e = a + w,
          y = f * fh;
        if (k === 9) continue;
        const Y = Math.min(y1, y + (k === 4 ? 2 : 1) * fh);
        if (lod) {
          if (k !== 3 && k !== 5)
            mb.use(0xb5d8f2, M.GLASS).box(
              a + (k === 2 ? w * 0.42 : 0.3),
              y + 0.35,
              z + 0.1,
              e - (k === 2 ? w * 0.42 : 0.3),
              Y - 0.3,
              z + 0.1,
              'Z',
            );
          continue;
        }
        mb.use(con, M.CONCRETE);
        if (k === 3) {
          mb.box(a, y, z, e, Y, z, 'Z');
          continue;
        }
        const o =
          k === 2
            ? [a + w * (i % 2 ? 0.62 : 0.2), y + 0.4, a + w * (i % 2 ? 0.8 : 0.38), Y - 0.35]
            : k === 5
              ? [a + 0.2, y, e - 0.2, Y - 0.35]
              : [a + 0.16, y + (k ? 0.45 : 0.12), e - 0.16, Y - 0.24];
        if (o[1] > y) mb.box(a, y, z, e, o[1], z, 'Z');
        mb.box(a, o[3], z, e, Y, z, 'Z');
        mb.box(a, o[1], z, o[0], o[3], z, 'Z');
        mb.box(o[2], o[1], z, e, o[3], z, 'Z');
        const dk = 0x55657e;
        if (k === 0) {
          const D = 1.35;
          hollow(mb, o[0], o[1], z - D, o[2], o[3], z, 'xXyY');
          sash(mb, o[0], o[1], o[2], o[3], z - D, { t: 0.07, nx: w > 3.4 ? 3 : 2, hex: dk });
          mb.use(0xb9d9ea, M.GLASS);
          sheet(
            mb,
            [
              [o[0], z - 0.12],
              [o[2], z - 0.12],
            ],
            o[1] + 0.05,
            o[1] + 1.05,
          );
          mb.use(0xc9d2d8, M.PLAIN).box(o[0], o[1] + 1.05, z - 0.15, o[2], o[1] + 1.1, z - 0.09, 'yYzZ');
          const r = R('c' + f * 20 + i);
          if (r.chance(0.4)) planterPot(mb, o[0] + 0.4, o[1], z - 0.5, 0.17, r);
          else if (r.chance(0.35)) laundry(mb, o[0] + 0.1, o[2] - 0.1, o[1] + 2.1, z - 0.6, r);
          if (P.wood) mb.use(0xb98a5e, M.WOOD).box(o[0], o[3] - 0.03, z - D + 0.02, o[2], o[3] - 0.03, z - 0.02, 'y');
        } else if (k === 5) {
          hollow(mb, o[0], 0, z - 2, o[2], o[3], z, 'xXY');
          mb.use(P.wood ? 0xb98a5e : con, P.wood ? M.WOOD : M.CONCRETE).box(o[0], 0, z - 2, o[2], o[3], z - 2, 'Z');
          door(mb, (o[0] + o[2]) / 2, 0, z - 2, 1.2, 2.2, { kind: 'glass', hex: dk });
          if (o[2] - o[0] > 3) mailboxes(mb, o[0] + 0.4, 1, z - 2, 6, { hex: 0x7d8b9c, cols: 2 });
          mb.use(0xfff0cc, M.EMISSIVE, 120).box(
            o[0] + 0.2,
            o[3] - 0.03,
            z - 1.1,
            o[2] - 0.2,
            o[3] - 0.03,
            z - 1.0,
            'y',
          );
        } else {
          hollow(mb, o[0], o[1], z - 0.22, o[2], o[3], z, 'xXyY');
          sash(mb, o[0], o[1], o[2], o[3], z - 0.22, { t: 0.05, nx: k === 2 ? 1 : 2, ny: k === 4 ? 4 : 1, hex: dk });
          if (f === 1 && k === 1) acUnit(mb, a + w / 2, y - 0.3, z);
        }
      }
    if (lod)
      mb.use(P.wood ? 0xb98a5e : 0x7d8b9c, M.PLAIN).box(ex - w * 0.35, 0, z + 0.1, ex + w * 0.35, 2.5, z + 0.1, 'Z');
    for (const s of 'lr')
      onSide(mb, lo, s, (l) => {
        if (l > 6) pipeRun(mb, 0.35, 0.1, y1, 0, {}, lod);
      });
    if (up) {
      const t = up;
      mb.use(0xc9d2d8, M.PLAIN);
      const zf = lo.z1 - 0.35,
        za = t.z1,
        a = t.x0 + 0.1,
        e = t.x1 - 0.1,
        h = t.y0 + 2.6;
      if (!lod) {
        for (const x of [a, e]) {
          mb.cbox(x, t.y0, zf - 0.1, 0.1, 2.6, 0.1, 'xXzZ');
        }
        mb.box(a - 0.05, h, zf - 0.17, e + 0.05, h + 0.12, zf - 0.03, 'xXyYzZ');
        for (let i = 0; i <= 6; i++) {
          const x = lerp(a, e, i / 6);
          mb.box(x - 0.04, h, za, x + 0.04, h + 0.1, zf - 0.17, 'xXyY');
        }
      } else mb.box(a, h, za, e, h + 0.12, zf, 'yYZxX');
    }
    if (P.top) {
      const q = P.s > 0 ? [lo.x0, up.x0] : [up.x1, lo.x1];
      if (q[1] - q[0] > 2.4 && !lod) {
        for (let i = 0; i < 2; i++)
          planter(
            mb,
            q[0] + 1.2 + i * 1.6 < q[1] ? q[0] + 0.9 : q[1] - 1,
            up.y0,
            lo.z1 - 1 - i * 1.4,
            1.2,
            R('pl' + i),
          );
      }
    }
    roofClutter(
      mb,
      (up || lo).x0,
      (up || lo).z0,
      (up || lo).x1,
      (up || lo).z1,
      H,
      R('r'),
      { density: 0.3, hex: con, house: !up, home: false, solar: b.seed % 3 === 0, max: 4 },
      lod,
    );
    for (const [a, e] of free(-X + 0.3, X - 0.3, S.gates.concat([[ex - w / 2, ex + w / 2]])))
      court(mb, a, e, z + 0.12, Z - 0.2, lod, R('y' + a), ['tree', 'bed', 'bed', 'none']);
    rear(mb, b, lo.z0, lod, R('q'), false);
  },
);

// ================================================================================================ 6 row of maisonettes: every house has its own front, door, garage and roof
add(
  {
    id: 'res_mid_maisonette',
    zh: '联排复式公寓',
    zones: { RES_MID: 0.55, RES_LOW: 0.12, MIXED: 0.2, WATERFRONT: 0.2, SUBURB: 0.08, HILLSIDE: 0.06 },
    w: [9.5, 36],
    d: [11.5, 26],
    floors: [3, 3],
    floorH: 2.85,
    int: [0.2, 1],
  },
  (b, rng) => {
    const X = b.w / 2,
      Z = b.d / 2,
      st = steep(b),
      c = pal(rng, b, [5, 3, 2]),
      fh = b.floorH,
      n = Math.max(2, Math.round((b.w - 0.8) / rng.f(4.3, 5.4))),
      w = (b.w - 0.8) / n,
      base = st ? 3.5 : b.d > 17 ? 5.4 : rng.f(1.6, 2.4),
      dep = rng.f(8.5, 11),
      hues = [c.wall, c.wall2, rng.pick([0xf4f1ea, 0xe8bf9c, 0xcfe0f2, 0xcfe6d6, 0xf6d9d2])],
      rk = rng.pick(['flat', 'gable', 'shed', 'mix', 'terrace']),
      rc = vary(rng, rng.pick([0x5f6f88, 0x8c5f4e, 0xb5614c, 0x4f6a72, 0x7a6a78])),
      scheme = rng.next();
    const U = Array.from({ length: n }, (_, i) => {
      const k = [rng.next(), rng.next(), rng.next(), rng.next(), rng.next()],
        F = k[0] < 0.22 ? 2 : 3,
        x0 = -b.w / 2 + 0.4 + i * w;
      return {
        i,
        k,
        F,
        x0,
        x1: x0 + w,
        z1: Z - base - (i % 2 ? 0.35 : 0) - (k[1] < 0.5 ? 0 : 0.7),
        hex: scheme < 0.45 ? hues[i % 2] : hues[Math.floor(k[2] * 3)],
        roof: rk === 'mix' ? ['flat', 'gable', 'shed', 'terrace'][Math.floor(k[3] * 4)] : rk,
        s: k[4] < 0.75 ? (scheme < 0.6 ? 1 : i % 2 ? 1 : -1) : -1,
      };
    });
    const zb = Math.max(-Z + 1.1, Z - base - dep),
      mass = U.map((u) => ({
        x0: u.x0,
        x1: u.x1,
        z0: zb,
        z1: u.z1,
        y0: 0,
        y1: (u.roof === 'terrace' && u.F > 2 ? 2 : u.F) * fh,
        hex: u.hex,
        bay: w / 2,
        floorH: fh,
        m: [
          { f: M.PLASTER, b: M.WIN_DOUBLE, l: M.WIN_SMALL, r: M.WIN_SMALL },
          { f: M.WIN_DOUBLE, b: M.WIN_DOUBLE, l: M.WIN_SMALL, r: M.WIN_SMALL },
        ],
      })),
      T = U.filter((u) => u.roof === 'terrace' && u.F > 2).map((u) => ({
        ...mass[u.i],
        x1: u.x1 - 0.02,
        z1: u.z1 - 2.6,
        y0: 2 * fh,
        y1: 3 * fh,
        hex: mixHex(u.hex, c.wall2, 0.4),
      }));
    return {
      c,
      fh,
      st,
      n,
      w,
      U,
      T,
      zb,
      rc,
      base,
      garage: base > 5 && !st,
      fac: FAR.HOUSE,
      farRoof: rk === 'flat' || rk === 'terrace' ? c.roof : rc,
      cap: 0.35,
      edge: { kind: 'plain', h: 0.35, t: 0.18 },
      mass: [...mass, ...T],
      vol: [
        { ...mass[0], x1: mass[n - 1].x1, y1: 2 * fh },
        U.some((u) => u.F > 2) && {
          ...mass[0],
          x0: U.find((u) => u.F > 2).x0,
          x1: U.findLast((u) => u.F > 2).x1,
          z1: rk === 'terrace' ? Z - base - 2.9 : mass[0].z1,
          y0: 2 * fh,
          y1: 3 * fh,
        },
      ].filter(Boolean),
      trees: rng.chance(0.6),
    };
  },
  (b, mb, lod, rng, P) => {
    const { c, fh, w, U, zb, rc } = P,
      X = b.w / 2,
      Z = b.d / 2,
      R = (t) => rng.fork(t),
      gates = [],
      st = P.st;
    lotLife(b, mb, lod, {
      kind: b.seed % 2 ? 'brick' : 'paving',
      hex: b.seed % 2 ? [0xe4cdb9, 0xd9b7a0, 0xd8d2c6][b.seed % 3] : undefined,
      yards: [{ x0: -X, x1: X, z0: -Z, z1: zb, kind: 'grass' }],
      front: st ? [U[P.n >> 1]].map((u) => ({ x0: u.x0 + 0.4, x1: u.x1 - 0.4, maxDepth: 1.9 })) : { x0: -X, x1: X },
    });
    fenceLot(mb, b, { kind: ['block', 'wood', 'metal', 'hedge'][b.seed % 4], h: 1.2, sides: 'b' }, lod);
    // roofs with an edge only on flat houses: the shell gets one box per house
    const flat = (u) => u.roof === 'flat' || u.roof === 'terrace';
    const Q = {
      ...P,
      mass: P.mass.map((m, i) => ({ ...m, edge: i < U.length && !flat(U[i]) ? false : { ...P.edge, hex: m.hex } })),
    };
    shell(b, mb, Q, lod);
    for (const u of U) {
      const r = R('u' + u.i),
        xm = (u.x0 + u.x1) / 2,
        H = u.F * fh,
        z = u.z1,
        s = u.s,
        open = u.roof === 'terrace' && u.F > 2,
        Hf = open ? 2 * fh : H,
        gar = P.garage && w > 4.4 && u.k[2] < 0.8,
        dx = s > 0 ? u.x1 - 0.95 : u.x0 + 0.95,
        go = w < 4.95 ? 1.5 : 1.75,
        gxm = s > 0 ? u.x0 + go : u.x1 - go,
        gh = w < 4.95 ? 1.18 : 1.3,
        trim = u.i % 2 ? 0xf4f1ea : c.frame;
      if (u.roof === 'gable')
        gableRoof(
          mb,
          u.x0 + 0.03,
          zb,
          u.x1 - 0.03,
          z,
          H,
          w * 0.32,
          { axis: 'z', over: 0.02, hex: rc, mat: M.ROOF_SHINGLE, gable: u.hex, ridge: !lod },
          lod,
        );
      else if (u.roof === 'shed')
        leanTo(
          mb,
          u.x0 + 0.03,
          zb,
          u.x1 - 0.03,
          z,
          H,
          { rise: 1.2, high: u.i % 2 ? 'b' : 'f', over: 0.12, hex: rc, wall: u.hex },
          lod,
        );
      if (lod) {
        mb.use(gar ? 0xd9dee2 : c.door, M.PLAIN).box(
          gar ? gxm - 1.25 : dx - 0.5,
          0,
          z + 0.1,
          gar ? gxm + 1.25 : dx + 0.5,
          2.2,
          z + 0.1,
          'Z',
        );
        continue;
      }
      door(mb, dx, 0.15, z, 0.95, 2.1, {
        hex: [0x8f6a4a, 0x6f8aa6, 0xb5614c, 0x5f8a78, 0x5f6f88][Math.floor(u.k[3] * 5)],
        canopy: 0.8,
        lamp: s < 0,
        number: Math.floor(u.k[4] * 30),
      });
      mb.use(0xd8d2c6, M.TILE_SMALL).box(dx - 0.75, 0, z, dx + 0.75, 0.15, z + 0.95, 'xXYZ');
      planterPot(mb, dx + s * 0.55, 0.15, z + 0.7, 0.13, r);
      if (gar) {
        rollerDoor(mb, gxm - gh, gxm + gh, 0, z, 2.4, {
          hex: u.i % 2 ? 0xc3ccd2 : 0xe3dccb,
          open: u.k[1] < 0.2 ? 0.8 : 0,
        });
      } else {
        windowGeo(mb, gxm, 0.75, z, clamp(2 * (w - 2.05 - go), 0.9, 1.7), 1.35, {
          kind: u.k[1] < 0.5 ? 'sliding' : 'grid',
          hex: trim,
          flowers: u.k[0] > 0.6,
        });
      }
      for (let f = 1; f < Hf / fh - 0.01; f++) {
        const y = f * fh;
        if (f === 1 && u.k[1] < 0.35) {
          boxWin(mb, gxm - gh + 0.15, y + 0.25, gxm + gh - 0.15, y + 2.45, z, 0.55, trim, true, 3);
          const e = Math.abs(dx - gxm) - gh + 0.09,
            ww = Math.min(0.7, e + 0.78);
          /* beside the bay, whatever the width of the house */ windowGeo(
            mb,
            dx + s * clamp(0, ww / 2 - e, 0.78 - ww / 2),
            y + 0.9,
            z,
            ww,
            1.2,
            { kind: 'casement', nx: 1, hex: trim },
          );
        } else if (f === 1) {
          balcony(mb, u.x0 + 0.4, u.x1 - 0.4, z, y + 0.05, {
            depth: 0.95,
            rail: ['bars', 'glass', 'wood', 'wall', 'slats'][Math.floor(u.k[4] * 5)],
            hex: u.k[4] > 0.6 && u.k[4] < 0.8 ? 0xf4f1ea : undefined,
          });
          windowGeo(mb, gxm, y + 0.1, z, Math.min(2.2, 2 * go - 1.25), 2.1, { hex: trim, sill: false });
          windowGeo(mb, dx, y + 0.9, z, 0.7, 1.2, { nx: 1, hex: trim, sill: false });
          if (u.k[3] < 0.4) laundry(mb, u.x0 + 0.7, u.x1 - 0.7, y + 2.0, z + 0.55, r);
        } else {
          windowGeo(mb, gxm, y + 0.75, z, 1.7, 1.4, { hex: trim, hood: u.k[0] > 0.5 ? 'flat' : undefined });
          windowGeo(mb, dx, y + 0.9, z, 0.8, 1.1, { nx: 1, hex: trim });
        }
      }
      if (open) {
        const y = 2 * fh;
        const zt = z - 2.6;
        windowGeo(mb, xm, y + 0.1, zt, Math.min(3, w - 1.2), 2.1, { nx: 3, hex: trim, sill: false });
        railing(
          mb,
          [
            [u.x0 + 0.1, z - 0.1],
            [u.x1 - 0.1, z - 0.1],
          ],
          y + 0.35,
          { kind: 'glass', h: 0.7 },
        );
        planterPot(mb, u.x0 + 0.6, y, z - 0.6, 0.2, r);
        acUnit(mb, u.x1 - 0.7, y, zt + 0.05, { foot: true });
      }
      if (flat(u) && !open) {
        if (u.k[0] < 0.7) {
          stairHouse(mb, xm + s * 0.5, zb + 2, H, { w: 2, d: 2.4, h: 2.2, hex: u.hex });
          laundryFrame(mb, u.x0 + 0.7, u.x1 - 0.7, z - 1.4, H, r);
        } else antenna(mb, xm, zb + 1.5, H, { h: 2 });
      } else if (!flat(u) && u.k[0] > 0.6) antenna(mb, xm, zb + 0.6, H + 0.4, { h: 3.2 });
      pipeRun(mb, u.x1 - 0.14, 0.1, Hf, z, { r: 0.04, shoe: true });
      if (!st) {
        if (gar && u.k[3] < 0.55)
          prop(
            mb,
            ['car_kei', 'car_compact', 'car_wagon'][Math.floor(u.k[0] * 3)],
            gxm,
            0,
            Math.min(Z - 2.2, z + 2.6),
            0,
            1,
            u.i * 7 + 3,
          );
        if (P.garage) {
          const a = s > 0 ? u.x1 - 0.62 : u.x0 + 0.08;
          plantBed(mb, a, z + 1.5, a + 0.54, Z - 0.15, 0, { hedge: u.k[1] > 0.5 }, r, 0);
        } else
          plantBed(
            mb,
            s > 0 ? u.x0 + 0.22 : u.x0 + 1.8,
            z + 0.08,
            s > 0 ? u.x1 - 1.8 : u.x1 - 0.32,
            Math.min(Z - 0.15, z + 1.0),
            0,
            { hedge: u.k[1] > 0.5 },
            r,
            0,
          );
      }
    }
    if (st)
      for (const u of U)
        if (u.i !== P.n >> 1)
          plantBed(
            mb,
            u.x0 + 0.15,
            Z - 0.95,
            u.x1 - 0.15,
            Z - 0.15,
            0,
            { trees: P.trees && u.i % 2 ? 1 : 0, h: [2.4, 3.2] },
            R('g' + u.i),
            lod,
          );
    onSide(mb, { x0: U[0].x0, x1: U[P.n - 1].x1, z0: zb, z1: 0 }, 'b', (l) => {
      if (!lod) for (let i = 0; i < P.n; i++) acUnit(mb, l * ((i + 0.3) / P.n), 0, 0, { foot: true });
    });
    court(mb, -X + 0.4, X - 0.4, -Z + 0.5, Math.min(zb - 0.7, -Z + 2), lod, R('q'), ['bed', 'none', 'tree', 'hedge']);
  },
);

// ================================================================================================ 7 corner mansion: rounded or cut corner above shops, balconies that run round it, turret or recessed top floor
/** Continuous balcony along a path on the wall (street on the right of the path): slab, parapet or glass, closed ends. */
function wrapBalcony(mb, path, y, d, P, lod, h = 1.1) {
  const glass = P.rail === 'glass',
    S = { y, caps: false };
  if (lod) {
    mb.use(glass ? P.c.glass : P.c.bal, glass ? M.GLASS : M.PLASTER);
    sweep(
      mb,
      path,
      [
        [0, h],
        [d, h],
        [d, -0.16],
        [0, -0.16],
      ],
      { y, caps: true },
    );
    return;
  }
  const ends = (w, faces, y0, y1, out) => {
    const n = path.length;
    onWall(mb, ...path[0], ...path[1], () => mb.box(0, y + y0, 0, w, y + y1, out, faces));
    onWall(mb, ...path[n - 2], ...path[n - 1], (L) => mb.box(L - w, y + y0, 0, L, y + y1, out, faces));
  };
  if (glass) {
    mb.use(0xe3e6e6, M.CONCRETE);
    sweep(
      mb,
      path,
      [
        [0, 0],
        [d, 0],
        [d, -0.16],
        [0, -0.16],
      ],
      S,
    );
    ends(0.05, 'xX', -0.16, 0, d);
    mb.use(P.c.glass, M.GLASS);
    sweep(
      mb,
      path,
      [
        [d - 0.07, 0.05],
        [d - 0.07, h - 0.05],
      ],
      S,
    );
    sweep(
      mb,
      path,
      [
        [d - 0.05, h - 0.05],
        [d - 0.05, 0.05],
      ],
      S,
    );
    ends(0.05, 'xX', 0.05, h - 0.05, d - 0.08);
    mb.use(0xc9d2d8, M.PLAIN);
    strip(mb, path, 0.08, y + h - 0.05, y + h, { off: d - 0.06, bottom: true });
    ends(0.07, 'xXYy', h - 0.05, h, d - 0.11);
    return;
  }
  mb.use(P.c.bal, M.PLASTER);
  sweep(
    mb,
    path,
    [
      [0, 0],
      [d - 0.12, 0],
      [d - 0.12, h],
      [d, h],
      [d, -0.16],
      [0, -0.16],
    ],
    S,
  );
  ends(0.12, 'xXY', 0, h, d - 0.12);
  ends(0.12, 'xX', -0.16, 0, d);
  {
    const n = path.length;
    onWall(mb, ...path[0], ...path[1], () => mb.box(0, y, d - 0.12, 0, y + h, d, 'x'));
    onWall(mb, ...path[n - 2], ...path[n - 1], (L) => mb.box(L, y, d - 0.12, L, y + h, d, 'X'));
  }
}
/** Edges of a corner polygon: { a, b, k } with k = f, r, b, l or c (the corner itself). */
const polyEdges = (p, q) =>
  p.map((a, i) => {
    const b = p[(i + 1) % p.length],
      on = (k, v) => Math.abs(a[k] - v) < 1e-6 && Math.abs(b[k] - v) < 1e-6;
    return { a, b, k: on(1, q.z1) ? 'f' : on(1, q.z0) ? 'b' : on(0, q.x0) ? 'l' : on(0, q.x1) ? 'r' : 'c' };
  });
const polyWalls = (mb, E, y0, y1, mats, bay, fh, hexes) => {
  for (const e of E) {
    const hex = typeof hexes === 'function' ? hexes(mats[e.k]) : hexes;
    const id = mats[e.k] ?? -1;
    if (id < 0) continue;
    if (id >= 40) mb.facade(...e.a, ...e.b, y0, y1, id, e.k === 'c' && E.length > 6 ? 9 : bay, fh, hex);
    else {
      mb.use(hex, id);
      onWall(mb, ...e.a, ...e.b, (L) => mb.box(0, y0, 0, L, y1, 0, 'Z'));
    }
  }
};
add(
  {
    id: 'res_mid_corner',
    zh: '街角店铺公寓',
    corner: 'only',
    zones: { RES_MID: 3, MIXED: 3, WATERFRONT: 2, COMMERCIAL: 0.3 },
    w: [10.5, 40],
    d: [11.5, 40],
    floors: [3, 12],
    floorH: 2.95,
    int: [0, 1],
  },
  (b, rng) => {
    const X = b.w / 2,
      Z = b.d / 2,
      st = steep(b),
      c = pal(rng, b, [5, 3.5, 1.5]),
      s0 = rng.sign(),
      l = b.flags & BFLAG.SIDE_L,
      r = b.flags & BFLAG.SIDE_R,
      s = l && !r ? -1 : r && !l ? 1 : s0,
      fh = b.floorH,
      F = Math.max(3, b.floors),
      f0 = 3.7,
      H = f0 + (F - 1) * fh,
      kind = rng.pick(['round', 'round', 'cut', 'turret']),
      look = rng.pick(['wrap', 'wrap', 'rows', 'plain']),
      rail = railOf(rng, b),
      bd = 1.2,
      side = rng.f(1.35, 1.8),
      k = rng.next(),
      rk = rng.f(0.24, 0.42);
    const z1 = Z - (st ? 3.6 : rng.f(1.35, 1.9)),
      z0 = Math.max(-Z + 1.2, z1 - 17),
      Q = flip(s, { x0: -X + 0.35, x1: X - side, z0, z1 }),
      W = Q.x1 - Q.x0,
      D = z1 - z0,
      rad = clamp(Math.min(W, D) * rk, 2.6, kind === 'cut' ? 3.6 : 5.6),
      top = F >= 5 && k < 0.5 ? 1 : 0,
      H1 = H - top * fh,
      cn = [s > 0 ? 'fr' : 'fl'],
      str = s > 0 ? 'r' : 'l',
      par = s > 0 ? 'l' : 'r';
    const plan = (grow, seg) => {
        const q = { ...Q, z1: Q.z1 + grow, ...(s > 0 ? { x1: Q.x1 + grow } : { x0: Q.x0 - grow }) };
        return {
          q,
          p: kind === 'cut' ? chamferedCorner(q, rad + grow * 0.6, cn) : roundedCorner(q, rad + grow, cn, seg),
        };
      },
      bm = look === 'plain' ? M.WIN_DOUBLE : railMat(rail),
      U = { ...flip(s, { x0: Q.x0 * s < Q.x1 * s ? Q.x0 * s + 0.02 : 0, x1: 0 }), z0: z0 + 0.3, z1: z1 - 1.9 };
    U.x0 = s > 0 ? Q.x0 + 0.02 : Q.x0 + 1.9;
    U.x1 = s > 0 ? Q.x1 - 1.9 : Q.x1 - 0.02;
    const up = top
        ? { q: U, p: kind === 'cut' ? chamferedCorner(U, rad * 0.7, cn) : roundedCorner(U, rad * 0.8, cn, 5) }
        : null,
      bay = rng.f(3, 3.9),
      hex2 = mixHex(c.wall, 0xffffff, 0.4);
    const solid = (mb, lod) => {
      const g = lod === 2 ? -b.drop : 0,
        cap = lod === 2 ? 0.4 : 0,
        n = lod === 2 ? 2 : 3,
        A = plan(0, n),
        real = lod === 1 && look === 'wrap',
        B = look === 'plain' || real ? A : plan(bd, n),
        wall = real ? M.WIN_DOUBLE : bm,
        win = real ? M.WIN_RIBBON : kind === 'cut' ? bm : look === 'plain' ? M.WIN_RIBBON : bm;
      polyWalls(
        mb,
        polyEdges(A.p, A.q),
        g,
        f0,
        { f: M.SHOPFRONT, c: M.SHOPFRONT, [str]: M.SHOPFRONT, [par]: M.PLASTER, b: M.WIN_SMALL },
        4,
        f0,
        c.base,
      );
      polyWalls(
        mb,
        polyEdges(B.p, B.q),
        f0,
        H1 + cap,
        { f: wall, c: win, [str]: wall, [par]: M.WIN_SMALL, b: M.WIN_DOUBLE },
        bay,
        fh,
        (id) => (id === M.BALCONY_RAIL ? c.bal : id === M.BALCONY_GLASS ? mixHex(c.wall, c.glass, 0.65) : c.wall),
      );
      if (real) {
        const w = s > 0 ? A.p.slice(0, -1) : [A.p[A.p.length - 1], ...A.p.slice(0, -2)];
        for (let i = 0; i < F - 1 - top; i++) wrapBalcony(mb, w, f0 + 0.03 + i * fh, bd, P, 1);
      }
      if (B !== A) {
        mb.use(c.bal, M.PLAIN).poly(B.p, f0, false);
      }
      if (lod === 2) mb.use(c.roof, M.ROOF_FLAT).poly(B.p, H1 + cap);
      else parapet(mb, B.p, H1, { ...P.edge, hex: c.wall, roof: c.roof }, 1);
      if (up) {
        polyWalls(
          mb,
          polyEdges(up.p, up.q),
          H1 + cap,
          H + cap,
          { f: M.WIN_DOUBLE, c: M.WIN_DOUBLE, [str]: M.WIN_DOUBLE, [par]: M.WIN_SMALL, b: M.WIN_DOUBLE },
          3,
          fh,
          hex2,
        );
        if (lod === 2) mb.use(c.roof, M.ROOF_FLAT).poly(up.p, H + cap);
        else parapet(mb, up.p, H, { kind: 'plain', h: 0.5, hex: hex2, roof: c.roof }, 1);
      }
      if (kind === 'turret') turret(mb, lod);
    };
    const tx = s > 0 ? Q.x1 - rad : Q.x0 + rad,
      tz = z1 - rad,
      turret = (mb, lod) => {
        const R = rad - 0.4,
          y = top ? H1 : H,
          h = top ? fh + 1.6 : 2.7,
          n = lod ? 6 : 14,
          P0 = Array.from({ length: n }, (_, i) => [
            tx + Math.cos((i / n) * 6.2832) * R,
            tz + Math.sin((i / n) * 6.2832) * R,
          ]);
        mb.prism(P0, y, y + h, { top: false, sideMat: M.WIN_RIBBON, sideHex: hex2, bay: 9, floorH: h });
        mb.use(P.cone, M.ROOF_SHINGLE).cyl(tx, y + h, tz, R + (lod ? 0 : 0.35), R * 0.95, lod ? 8 : 16, {
          r1: 0,
          capBottom: !lod,
        });
        if (!lod) mb.use(c.frame, M.PLAIN).cyl(tx, y + h + R * 0.95 - 0.1, tz, 0.05, 1.3, 5);
      };
    const P = {
      c,
      s,
      F,
      fh,
      f0,
      H,
      H1,
      top,
      st,
      kind,
      look,
      rail,
      bd,
      uw: bay,
      life: clamp(1 - b.int * 0.6, 0.35, 0.9),
      Q,
      up,
      plan,
      rad,
      bay,
      hex2,
      str,
      par,
      tx,
      tz,
      turret,
      solid,
      U,
      cone: vary(rng, rng.pick([0x5f6f88, 0x4f6a72, 0xb5614c, 0x6e8a78])),
      edge: {
        kind: [rng.pick(['coping', 'cornice', 'rail', 'cornice'])].map((q) => (top && q === 'rail' ? 'coping' : q))[0],
        h: 0.9,
      },
      mass: [
        { ...Q, y0: 0, y1: H1, ext: { f: look === 'plain' ? 0 : bd, [str]: look === 'plain' ? 0 : bd } },
        top && { ...U, y0: H1, y1: H },
      ].filter(Boolean),
    };
    if (kind === 'turret')
      P.vol = [
        ...P.mass,
        {
          x0: tx - rad * 0.7,
          x1: tx + rad * 0.7,
          z0: tz - rad * 0.7,
          z1: tz + rad * 0.7,
          y0: H,
          y1: (top ? H1 + fh + 1.6 : H + 2.7) + rad * 0.5,
        },
      ];
    return P;
  },
  (b, mb, lod, rng, P) => {
    const { c, s, F, fh, f0, H, H1, Q, up, str, par, look, kind, bd } = P,
      X = b.w / 2,
      Z = b.d / 2,
      R = (t) => rng.fork(t),
      n1 = F - 1 - P.top;
    site(b, mb, lod, {
      ex: 0,
      ew: Math.min(b.w * 0.6, 7),
      kind: ['paving', 'brick', 'stone'][b.seed % 3],
      yards: [
        {
          x0: s > 0 ? -X : -X + 1.4,
          x1: s > 0 ? X - 1.4 : X,
          z0: -Z,
          z1: Q.z0,
          kind: Q.z0 + Z > 6 ? 'asphalt' : 'gravel',
        },
      ],
      maxDepth: 1.9,
    });
    if (lod) {
      P.solid(mb, lod);
      if (kind !== 'turret')
        roofClutter(
          mb,
          Q.x0 + 1,
          Q.z0 + 1,
          Q.x1 - 1.4,
          Q.z1 - P.rad,
          P.top ? H1 : H,
          R('r'),
          { density: 0.3, house: !P.top, max: P.top ? 0 : 3 },
          lod,
        );
      return;
    }
    const A = P.plan(0, kind === 'cut' ? 1 : 8),
      E = polyEdges(A.p, A.q),
      arc = E.filter((e) => e.k === 'c'),
      path = s > 0 ? A.p.slice(0, -1) : [A.p[A.p.length - 1], ...A.p.slice(0, -2)],
      cut = (p, a, e) => {
        const q = p.slice(),
          t = (u, v, m) => {
            const L = Math.hypot(v[0] - u[0], v[1] - u[1]);
            return [u[0] + ((v[0] - u[0]) * m) / L, u[1] + ((v[1] - u[1]) * m) / L];
          },
          n = q.length;
        q[0] = t(p[0], p[1], a);
        q[n - 1] = t(p[n - 1], p[n - 2], e);
        return q;
      };
    const round = M.WIN_RIBBON,
      flat = look === 'plain' ? M.WIN_DOUBLE : c.tile;
    polyWalls(mb, E, 0, f0, { [par]: M.PLASTER, b: M.WIN_SMALL }, 3, f0, c.base);
    polyWalls(
      mb,
      E,
      f0,
      H1,
      { f: flat, [str]: flat, c: kind === 'cut' ? M.WIN_DOUBLE : round, [par]: M.WIN_SMALL, b: M.WIN_DOUBLE },
      P.bay,
      fh,
      c.wall,
    );
    // ground floor: shops on both streets, the best one at the corner, the way in to the flats far back in the side street
    const f = E.find((e) => e.k === 'f'),
      g = E.find((e) => e.k === str),
      Pf = P;
    onWall(mb, ...f.a, ...f.b, (L) => shopRow(mb, 0, L, 0, f0, Pf, 0, R('s'), 1));
    onWall(mb, ...g.a, ...g.b, (L) => {
      const w = Math.min(3.4, L),
        back = s > 0,
        x0 = back ? L - w : 0;
      mb.use(c.wall2, M.TILE_SMALL).box(x0, 0, 0, x0 + w, f0, 0, 'Z');
      entrance(
        mb,
        x0 + w / 2,
        0,
        0,
        { kind: 'apartment', w: w - 1.3, h: 2.3, depth: 1.0, accent: c.accent, wall: c.wall2, plants: false },
        R('e'),
      );
      if (L - w > 2.6) shopRow(mb, back ? 0 : w, back ? L - w : L, 0, f0, Pf, 0, R('t'), 0.9);
      else if (L - w > 0.05) {
        mb.use(c.base, M.TILE_SMALL).box(back ? 0 : w, 0, 0, back ? L - w : L, f0, 0, 'Z');
      }
    });
    if (kind === 'cut') {
      const e = arc[0];
      onWall(mb, ...e.a, ...e.b, (L) => {
        shopFront(mb, 0, L, 0, 0, f0, { group: 'food', kind: b.seed % 2 ? 'cafe' : 'glass', front: 0.9 }, R('c'));
      });
    } else {
      polyWalls(mb, arc, 0, f0, { c: M.TILE_SMALL }, 3, f0, c.base);
      const m = arc.length >> 1;
      arc.forEach((e, i) =>
        onWall(mb, ...e.a, ...e.b, (L) => {
          const y = i === m ? 0.06 : 0.55;
          storePane(mb, 0.05, y, L - 0.05, 2.75, 0.03);
          if (i === m) {
            mb.use(c.accent, M.PLAIN);
            for (const x of [0.05, L - 0.12]) mb.box(x, 0, 0, x + 0.07, 2.75, 0.07, 'xXYZ');
          }
        }),
      );
      mb.use(c.accent, M.EMISSIVE, 45);
      sweep(
        mb,
        [arc[0].a, ...arc.map((e) => e.b)],
        [
          [0, 3.5],
          [0.18, 3.5],
          [0.18, 2.85],
          [0, 2.85],
        ],
        { caps: true },
      );
      const e = arc[m],
        a = Math.atan2((e.a[0] + e.b[0]) / 2 - P.tx, (e.a[1] + e.b[1]) / 2 - P.tz);
      at(mb, P.tx, 0, P.tz, a, () => {
        const z = P.rad + 0.32;
        mb.use(0xf4f1ea, M.PLAIN).box(-1.25, 2.9, P.rad - 0.1, 1.25, 3.55, z, 'xXyYZ');
        mb.sign('h', b.seed % 40, 0, 3.225, z + 0.025, 2.3, 0.575);
      });
    }
    if (look === 'wrap') {
      const w = cut(path, s > 0 ? 0.12 : 0.5, s > 0 ? 0.5 : 0.12);
      for (let i = 0; i < n1; i++) wrapBalcony(mb, w, f0 + 0.03 + i * fh, bd, P, 0);
      const wall = [
        [f, 'f'],
        [g, 'g'],
      ];
      for (const [e, t] of wall)
        onWall(mb, ...e.a, ...e.b, (L) => {
          const n = Math.max(1, Math.round(L / P.bay)),
            r = R('w' + t);
          slideDoors(mb, 0, L, 0, f0 + 0.03, n1, n, P);
          for (let i = 0; i < Math.min(n1, 7); i++)
            for (let u = 0; u < n; u++) {
              const k = r.next(),
                x = (u + 0.5) * (L / n),
                y = f0 + 0.03 + i * fh;
              if (u && !(u % 2))
                mb.use(0xeef0ee, M.PLAIN).cbox(u * (L / n), y, (bd - 0.16) / 2, 0.05, 1.9, bd - 0.18, 'xXYZ');
              if (k < P.life * 0.5) laundry(mb, x - 1, x + 1, y + 2, bd - 0.35, r.fork(u + i * 9));
              else if (k < 0.7) acUnit(mb, x + L / n / 2 - 0.55, y, 0.06, { foot: true });
            }
        });
    } else if (look === 'rows') {
      for (const [e, t] of [
        [f, 'f'],
        [g, 'g'],
      ])
        onWall(
          mb,
          ...e.a,
          ...e.b,
          (L) => L > 2.4 && rows(mb, 0.25, L - 0.25, 0, f0 + 0.03, n1, P, 0, R('b' + t), { gap: 0.35, fine: 3 }),
        );
      for (let i = 1; i <= n1; i++) {
        mb.use(c.bal, M.PLASTER);
        sweep(
          mb,
          [arc[0].a, ...arc.map((e) => e.b)],
          [
            [0, 0.3],
            [0.16, 0.3],
            [0.16, 0],
            [0, 0],
          ],
          { y: f0 + i * fh - 0.32 },
        );
      }
    } else {
      for (let i = 0; i < n1; i++) {
        mb.use(P.hex2, M.PLASTER);
        sweep(
          mb,
          cut(path, 0.02, 0.02),
          [
            [0, 0.26],
            [0.14, 0.26],
            [0.14, 0],
            [0, 0],
          ],
          { y: f0 + i * fh - (i ? 0.1 : 0.02) },
        );
      }
      for (const [e, t] of [
        [f, 'f'],
        [g, 'g'],
      ])
        onWall(mb, ...e.a, ...e.b, (L) => {
          const n = Math.max(1, Math.round(L / P.bay)),
            r = R('w' + t);
          for (let i = 0; i < Math.min(n1, 4); i++)
            for (let u = 0; u < n; u++) {
              const k = r.next(),
                x = (u + 0.5) * (L / n),
                y = f0 + i * fh;
              if (k < 0.35)
                balcony(mb, x - 1.15, x + 1.15, 0, y + 0.36, { depth: 0.55, rail: 'bars', hex: 0x55657e, th: 0.1 });
              else if (k < 0.5) acUnit(mb, x + L / n / 2 - 0.42, y + 0.4, 0);
            }
        });
    }
    parapet(mb, A.p, H1, { ...P.edge, hex: c.wall, roof: c.roof });
    if (up) {
      const e = polyEdges(up.p, up.q);
      polyWalls(
        mb,
        e,
        H1,
        H,
        {
          f: M.WIN_DOUBLE,
          c: kind === 'cut' ? M.WIN_DOUBLE : round,
          [str]: M.WIN_DOUBLE,
          [par]: M.WIN_SMALL,
          b: M.WIN_DOUBLE,
        },
        3,
        fh,
        P.hex2,
      );
      parapet(mb, up.p, H, { kind: 'coping', h: 0.5, hex: P.hex2, roof: c.roof });
      if (kind !== 'turret') planter(mb, (Q.x0 + Q.x1) / 2, H1, Q.z1 - 0.75, 2.6, R('p'));
    }
    if (kind === 'turret') P.turret(mb, 0);
    const q = up ? P.U : Q,
      tw = P.rad * 2 + 0.6;
    roofClutter(mb, q.x0, q.z0, q.x1, q.z1 - (up ? P.rad * 0.6 : 0.4), H, R('r'), {
      density: 0.4,
      hex: c.wall,
      avoid:
        kind === 'turret' || !up
          ? [{ x0: P.tx - tw / 2, x1: P.tx + tw / 2, z0: P.tz - tw / 2, z1: P.tz + tw / 2 }]
          : [
              {
                x0: s > 0 ? q.x1 - P.rad * 0.4 : q.x0,
                x1: s > 0 ? q.x1 : q.x0 + P.rad * 0.4,
                z0: q.z1 - P.rad,
                z1: q.z1,
              },
            ],
      max: 6,
    });
    if (kind !== 'turret' && b.int > 0.35 && b.seed % 3 === 0 && !up)
      at(mb, P.tx, 0, P.tz, (s * Math.PI) / 4, () => roofSign(mb, 0, P.rad * 0.35, H, 4.4, {}, R('rs')));
    if (look !== 'wrap')
      onWall(mb, ...f.a, ...f.b, (L) =>
        bladeSigns(
          mb,
          s > 0 ? 0.12 : L - 0.12,
          f0 + 0.35,
          Math.min(H1 - 0.5, f0 + 6),
          look === 'rows' ? 0 : 0.16,
          { w: 0.7 },
          R('v'),
        ),
      );
    onSide(mb, { ...Q }, 'b', (L) => {
      acColumn(mb, L * 0.3, 0, f0 + 0.4, Math.min(5, n1), fh, {}, R('a'));
      pipeRun(mb, 0.4, 0.1, H1, 0, { n: 2, shoe: true });
      meterBoxes(mb, L * 0.6, 1.2, 0, 6);
    });
    rear(mb, { ...b, w: b.w - 3 }, Q.z0, lod, R('q'), true);
  },
);

// ================================================================================================ 8 complex of the 1970s: staggered slices with stair towers in strong colours, chequered parapets, round windows, stripes round the end wall
const SEVEN = [
  [0xe88a4a, 0xf2c35c, 0xc8705a],
  [0x5fb3ae, 0xf2c35c, 0xe88a4a],
  [0x4f8fc4, 0x9cc7ea, 0xf2b33c],
  [0x8fae6a, 0xe9c46a, 0xc8705a],
  [0xc8705a, 0xe2a77a, 0x6f8aa6],
  [0xd8688a, 0xf2a9c0, 0x5f9ec4],
];
add(
  {
    id: 'res_mid_seventies',
    zh: '七十年代彩色公寓',
    zones: { RES_MID: 0.7, MIXED: 0.4, WATERFRONT: 0.55, DANCHI: 0.05 },
    w: [14, 40],
    d: [13, 40],
    floors: [4, 11],
    floorH: 2.8,
    int: [0.05, 0.85],
  },
  (b, rng) => {
    const X = b.w / 2,
      Z = b.d / 2,
      st = steep(b),
      c = pal(rng, b, [9, 1, 1]),
      fh = b.floorH,
      F = Math.max(4, b.floors),
      hue = rng.pick(SEVEN),
      s = rng.sign(),
      tw = 2.5,
      gx = clamp(0.5 + (b.w - 14) * 0.05, 0.5, 1.6),
      n = clamp(Math.round((b.w - 2 * gx) / rng.f(6.8, 9)), 2, 5),
      nt = n > 3 ? 2 : 1,
      pw = (b.w - 2 * gx - nt * tw) / n,
      bd = 1.15,
      fy = Math.max(st ? 3.7 : bd + 0.5, rng.f(1.8, 3)),
      room = b.d - fy - 9.4,
      stag = clamp(rng.f(1.1, 1.9), 0.3, Math.max(0.3, room / Math.max(1, n - 1))),
      zig = rng.chance(0.4),
      dep = clamp(b.d - fy - stag * (zig ? 1 : n - 1) - 0.9, 7.4, 10.2),
      pat = rng.pick(['check', 'unit', 'slice', 'plain']),
      v = rng.next(),
      k = rng.next(),
      shop = shops(b) && v < 0.6 && !st,
      f0 = shop ? 3.5 : fh;
    let x = -X + gx;
    const slices = [],
      towers = [],
      order = n === 2 ? 'PTP' : n === 3 ? 'PTPP' : n === 4 ? 'PTPPTP' : 'PTPPTPP';
    let i = 0;
    for (const o of order) {
      if (o === 'P') {
        const j = zig ? i % 2 : i,
          dropF = i && rng.next() < 0.45 ? 1 + (F > 7 ? rng.i(0, 1) : 0) : 0,
          zf = Z - fy - j * stag;
        slices.push({ i, x0: x, x1: x + pw, z1: zf, z0: zf - dep, F: Math.max(3, F - dropF) });
        x += pw;
        i++;
      } else {
        towers.push({ x0: x, x1: x + tw, at: i });
        x += tw;
      }
    }
    const nb = Math.max(1, Math.round(pw / 3.6)),
      wall = c.wall,
      S = {
        hex: wall,
        bay: pw / nb,
        floorH: fh,
        m: [
          { f: M.PLASTER, b: M.WIN_DOUBLE, l: M.WIN_SMALL, r: M.WIN_SMALL },
          { f: M.WIN_DOUBLE, b: M.WIN_DOUBLE, l: M.PLASTER, r: M.PLASTER },
          { f: M.BALCONY_RAIL, b: M.WIN_DOUBLE, l: M.PLASTER, r: M.PLASTER },
        ],
        ext: { f: bd },
      };
    slices[0].end = 'l';
    slices[n - 1].end = 'r';
    const mass = [];
    for (const q of slices) {
      const H = f0 + (q.F - 1) * fh,
        side = q.end ? { [q.end]: M.PLASTER } : {};
      q.H = H;
      q.hue = hue[q.i % 3];
      if (shop)
        mass.push({
          ...S,
          ...q,
          y0: 0,
          y1: f0,
          floorH: f0,
          hex: c.base,
          ext: 0,
          m: [
            { ...S.m[0], f: -1, ...side },
            { ...S.m[1], f: -1, ...side },
            { ...S.m[2], f: M.SHOPFRONT },
          ],
        });
      mass.push({
        ...S,
        ...q,
        balHex: pat === 'plain' ? c.bal : mixHex(c.bal, q.hue, pat === 'slice' ? 0.85 : 0.4),
        y0: shop ? f0 : 0,
        y1: H,
        m: S.m.map((m) => ({ ...m, ...side })),
      });
    }
    for (const t of towers) {
      const p = slices[t.at - 1],
        q = slices[Math.min(n - 1, t.at)];
      t.z1 = Math.min(p.z1, q.z1) - 1;
      t.z0 = Math.min(p.z0, q.z0) - 0.5;
      t.H = Math.max(p.H, q.H) + 2.4;
      mass.push({
        x0: t.x0,
        x1: t.x1,
        z0: t.z0,
        z1: t.z1,
        y0: 0,
        y1: t.H,
        hex: mixHex(hue[0], 0xffffff, 0.08),
        bay: 2.4,
        floorH: fh,
        m: [
          { f: M.PLASTER, l: M.PLASTER, r: M.PLASTER, b: M.WIN_SMALL },
          { f: M.PLASTER, l: M.PLASTER, r: M.PLASTER, b: M.WIN_SMALL },
        ],
      });
    }
    if (s < 0)
      for (const q of [...mass, ...slices, ...towers]) {
        if (q.f) continue;
        const a = q.x0;
        q.x0 = -q.x1;
        q.x1 = -a;
        if (q.end) q.end = q.end === 'l' ? 'r' : 'l';
        if (q.m) q.m = q.m.map((m) => ({ ...m, l: m.r, r: m.l }));
      }
    return {
      c,
      F,
      fh,
      f0,
      shop,
      st,
      hue,
      n,
      nb,
      slices,
      towers,
      pat,
      bd,
      uw: pw / nb,
      life: F > 7 ? 0.45 : 0.75,
      rail: rng.pick(['wall', 'wall', 'panel']),
      curve: rng.chance(0.4),
      stripe: rng.chance(0.7),
      fk: rng.pick(['block', 'pipe', 'hedge', 'mesh']),
      edge: { kind: rng.pick(['plain', 'coping', 'rail']), h: 0.8 },
      dep,
      mass,
      cap: 0.7,
    };
  },
  (b, mb, lod, rng, P) => {
    const { c, fh, f0, hue, slices, towers, nb, bd } = P,
      X = b.w / 2,
      Z = b.d / 2,
      R = (t) => rng.fork(t),
      t0 = towers[0],
      ex = (t0.x0 + t0.x1) / 2,
      zb = Math.min(...towers.map((t) => t.z0), ...slices.map((q) => q.z0)),
      L = site(b, mb, lod, {
        ex,
        ew: 2.3,
        kind: ['brick', 'paving', 'setts'][b.seed % 3],
        hex: b.seed % 3 ? undefined : 0xd9b49a,
        yards: [{ x0: -X, x1: X, z0: -Z, z1: zb, kind: 'grass' }],
        fk: P.shop ? undefined : P.fk,
      });
    shell(b, mb, P, lod);
    for (const t of towers) {
      const x = (t.x0 + t.x1) / 2,
        n = Math.floor((t.H - 1.6) / fh);
      for (let i = 1; i < n; i++) porthole(mb, x, i * fh + (P.shop ? 2.0 : 1.35), t.z1, 0.62, 0xf4f1ea, lod);
      if (!lod) {
        const e = hue[1];
        mb.use(e, M.PLASTER).box(t.x0 + 0.1, 2.75, t.z1, t.x1 - 0.1, 2.98, t.z1 + 1.5, 'xXyYZ');
        door(mb, x, 0, t.z1, 1.5, 2.2, { kind: 'double', hex: 0x55657e });
        lampWall(mb, x, 2.4, t.z1, 'globe');
        waterTank(mb, x, (t.z0 + t.z1) / 2, t.H, { kind: 'round', w: 1.7, h: 1.6, legs: 0.7 });
      } else waterTank(mb, x, (t.z0 + t.z1) / 2, t.H, { w: 1.7, h: 1.6, legs: 0.7 }, 1);
    }
    for (const q of slices) {
      const r = R('b' + q.i),
        y0 = P.shop ? f0 + 0.03 : 0.24,
        n = q.F - (P.shop ? 1 : 0),
        cols = P.pat === 'slice' ? [q.hue] : P.pat === 'plain' ? [c.bal] : [c.bal, q.hue],
        o = { fine: P.F > 5 ? 1 : 2, units: nb, slab: 0xeceae2, gap: cols.length > 1 ? 0.12 : 0 },
        x0 = q.x0 + 0.3,
        x1 = q.x1 - 0.3;
      if (P.curve && !lod)
        bowRows(mb, x0, x1, q.z1, y0, n, nb, P, r, (i, u) => cols[(P.pat === 'unit' ? u : i + u) % cols.length]);
      else
        cols.forEach((hex, j) =>
          rows(mb, x0, x1, q.z1, y0, n, P, lod, r, {
            ...o,
            hex,
            skip: cols.length > 1 ? (f, u) => (P.pat === 'unit' ? u : f + u) % 2 !== j : undefined,
          }),
        );
      if (P.shop) shopRow(mb, q.x0, q.x1, q.z1, f0, { ...P, c: { ...c, base: q.hue } }, lod, R('s' + q.i));
      if (q.end)
        onSide(mb, q, q.end, (l) => {
          const o = lod ? 0.1 : 0.03,
            up = q.end === 'r',
            h = 0.75,
            top = q.H - 1.2,
            xb = l * 0.5;
          if (P.stripe)
            hue.forEach((hex, i) => {
              const y = q.H * 0.62 - i * (h + 0.12),
                xv = up ? xb + i * (h + 0.12) : xb - i * (h + 0.12) - h;
              mb.use(hex, M.PLASTER);
              if (up) {
                mb.box(0.05, y, 0, xv + h, y + h, o, lod ? 'Z' : 'xXyYZ');
                mb.box(xv, y + h, 0, xv + h, top, o, lod ? 'Z' : 'xXYZ');
              } else {
                mb.box(xv, y, 0, l - 0.05, y + h, o, lod ? 'Z' : 'xXyYZ');
                mb.box(xv, y + h, 0, xv + h, top, o, lod ? 'Z' : 'xXYZ');
              }
            });
          if (!lod) {
            const w = up ? l * 0.22 : l * 0.78;
            for (let i = 0; i < q.F; i++)
              if (Math.abs(i * fh + 1.4 - q.H * 0.62 + 0.4) > 2.2 || !P.stripe)
                windowGeo(mb, w, i * fh + 1, 0, 0.8, 1, { hex: c.frame });
          }
        });
      if (!lod)
        onSide(mb, q, 'b', (l) => {
          acColumn(mb, l * 0.5, 0, fh * 1.2, P.F > 6 ? 2 : 3, fh, { skip: 0.3 }, R('a' + q.i));
          pipeRun(mb, 0.3, 0.1, q.H, 0, { shoe: true });
        });
      if (!lod || P.F < 6)
        roofClutter(
          mb,
          q.x0,
          q.z0,
          q.x1,
          q.z1,
          q.H,
          R('r' + q.i),
          { density: 0.3, house: false, hex: c.wall, max: P.F > 8 ? 0 : P.F > 6 ? 1 : 3 },
          lod,
        );
      if (!P.shop)
        for (const [a, e] of free(q.x0, q.x1, L.gates.concat([[ex - 1.3, ex + 1.3]]))) {
          const z = q.z1 + bd + 0.4;
          if (Z - z > 0.6)
            court(mb, a + 0.05, e - 0.05, z, Math.min(Z - 0.25, z + 2.6), lod, R('y' + q.i), [
              'bed',
              'tree',
              'hedge',
              'bikes',
              'bed',
            ]);
        }
    }
    if (P.shop && !lod && P.st === false) {
      const z = Math.max(...slices.map((q) => q.z1));
      if (Z - z > 2.4) for (const q of slices) planterPot(mb, q.x0 + 0.2, 0, q.z1 + 1.3, 0.24, R('pp' + q.i));
    }
    rear(mb, b, zb, lod, R('q'), false);
  },
);

// ================================================================================================ 9 student housing: narrow rooms, coloured shutters between the windows, glass joint, common rooms and bicycles on the ground floor
add(
  {
    id: 'res_mid_student',
    zh: '学生公寓',
    zones: { RES_MID: 0.45, MIXED: 0.4, WATERFRONT: 0.3, CIVIC: 0.03 },
    w: [11.5, 38],
    d: [13, 40],
    floors: [4, 9],
    floorH: 2.85,
    int: [0.25, 1],
  },
  (b, rng) => {
    const X = b.w / 2,
      Z = b.d / 2,
      st = steep(b),
      c = pal(rng, b, [8, 1, 2]),
      fh = b.floorH,
      F = Math.max(4, b.floors),
      s = rng.sign(),
      f0 = 3.5,
      H = f0 + (F - 1) * fh,
      fy = st ? 3.6 : rng.f(1.2, 2.4),
      dep = rng.f(11, 14),
      z1 = Z - fy,
      z0 = Math.max(-Z + 1.1, z1 - dep),
      gx = clamp(0.5 + (b.w - 12) * 0.05, 0.5, 1.4),
      x0 = -X + gx,
      x1 = X - gx,
      jw = 2.3,
      W = x1 - x0 - jw,
      one = W < 12,
      xa = one ? x0 + W : x0 + W * rng.f(0.52, 0.68),
      rw = rng.f(2.6, 3.1),
      over = b.d > 15 ? 1.5 : 0.8,
      hues = rng.pick([
        [0xf2c35c, 0xef8a4a, 0xf4f1ea],
        [0x8fc6a8, 0x5fb3ae, 0xf4f1ea],
        [0x9cc7ea, 0x5b8fd0, 0xf4f1ea],
        [0xe5836a, 0xf2a9c0, 0xc3ccd4],
        [0xb98a5e, 0xd3ae82, 0x8f6a4a],
        [0xf2d95c, 0x8cc66e, 0x7fb2e0],
      ]),
      dF = rng.i(1, 2),
      seedP = rng.i(0, 99);
    const wing = (a, e, y1, hex, zf) => {
        const n = Math.max(2, Math.round((e - a) / rw));
        return {
          x0: a,
          x1: e,
          z0,
          z1: zf,
          y0: f0,
          y1,
          hex,
          bay: (e - a) / n,
          floorH: fh,
          n,
          m: [ends(b, { f: M.WIN_DOUBLE, b: M.WIN_DOUBLE }), ends(b, { f: M.WIN_DOUBLE, b: M.WIN_DOUBLE })],
        };
      },
      A = flip(s, wing(x0, xa, H, c.wall, z1)),
      B = one ? null : flip(s, wing(xa + jw, x1, H - dF * fh, c.wall2, z1 - 0.9)),
      J = flip(s, {
        x0: xa,
        x1: xa + jw,
        z0: z0 + 0.8,
        z1: z1 - 2.1,
        y0: 0,
        y1: H + 0.6,
        hex: 0xd6e8f2,
        bay: 2.3,
        floorH: fh,
        m: [{ f: M.CURTAIN_GRID, b: M.WIN_SMALL, l: M.PLASTER, r: M.PLASTER }],
      });
    const gr = (q) => ({
      ...q,
      z1: z1 - over - (q === B ? 0.9 : 0),
      y0: 0,
      y1: f0,
      floorH: f0,
      hex: c.base,
      m: [
        { f: -1, b: M.WIN_SMALL, l: M.PLASTER, r: M.PLASTER },
        { f: M.STORE_GLASS, b: M.WIN_SMALL, l: M.PLASTER, r: M.PLASTER },
      ],
    });
    return {
      c,
      F,
      fh,
      f0,
      H,
      s,
      st,
      over,
      A,
      B,
      J,
      hues,
      seedP,
      wood: rng.chance(0.5),
      terrace: rng.chance(0.6),
      edge: { kind: rng.pick(['plain', 'rail', 'coping']), h: 0.7 },
      fac: FAR.PUNCHED,
      cap: 0.6,
      mass: [gr(A), A, J, ...(B ? [gr(B), B] : [])],
    };
  },
  (b, mb, lod, rng, P) => {
    const { c, F, fh, f0, A, B, J, hues, over } = P,
      X = b.w / 2,
      Z = b.d / 2,
      R = (t) => rng.fork(t),
      ex = (J.x0 + J.x1) / 2,
      L = site(b, mb, lod, {
        ex,
        ew: 2.4,
        kind: 'paving',
        hex: 0xdcd9d2,
        yards: [{ x0: -X, x1: X, z0: -Z, z1: A.z0, kind: 'concrete' }],
        maxDepth: 1.9,
      });
    shell(b, mb, P, lod);
    [A, B].forEach((q, w) => {
      if (!q) return;
      const zg = q.z1 - over,
        n = q.n,
        u = q.bay,
        W = q.x1 - q.x0;
      mb.use(P.wood ? 0xc9a274 : 0xe3e6e6, P.wood ? M.WOOD : M.PLAIN).box(q.x0, f0, zg, q.x1, f0, q.z1, 'y');
      // shutters at the joints between rooms, in an order that never repeats
      if (lod < 2)
        for (let i = 0; i < Math.round((q.y1 - f0) / fh); i++)
          for (let j = 0; j <= n; j++) {
            const k = (i * 7 + j * 5 + ((i * j) % 3) + P.seedP) % 5,
              x = q.x0 + j * u,
              hw = 0.2 + 0.08 * (k % 3),
              a = Math.max(q.x0 + 0.02, x - hw),
              e = Math.min(q.x1 - 0.02, x + hw),
              y = f0 + i * fh;
            if (k === 4) continue;
            mb.use(hues[k % 3], P.wood ? M.WOOD : M.METAL_PANEL);
            if (lod) {
              if (j % 2 === i % 2) mb.box(a, y + 0.3, q.z1 + 0.1, e, y + fh - 0.3, q.z1 + 0.1, 'Z');
            } else mb.box(a, y + 0.28, q.z1, e, y + fh - 0.2, q.z1 + 0.07, 'xXyYZ');
          }
      if (!lod) {
        mb.use(mixHex(q.hex, 0xffffff, 0.5), M.CONCRETE);
        for (let i = 0; i < Math.round((q.y1 - f0) / fh); i++)
          mb.box(
            q.x0 + 0.02,
            f0 + i * fh + (i ? -0.09 : 0.02),
            q.z1,
            q.x1 - 0.02,
            f0 + i * fh + 0.13,
            q.z1 + 0.16,
            'xXyYZ',
          );
        const r = R('ac' + w);
        for (let i = 1; i < Math.round((q.y1 - f0) / fh); i++)
          for (let j = 0; j < n; j++) {
            const k = r.next(),
              x = q.x0 + (j + 0.5) * u,
              y = f0 + i * fh;
            if (k < 0.3) acUnit(mb, x, y + 0.2, q.z1, {});
            else if (k < 0.42) laundry(mb, x - 0.8, x + 0.8, y + 2.1, q.z1 + 0.35, r.fork(i * 20 + j));
          }
        onSide(mb, q, 'b', (l) => {
          acColumn(mb, l * 0.35, 0, f0 + 0.4, Math.min(5, F - 2), fh, {}, r);
          pipeRun(mb, 0.4, 0.1, q.y1, 0, { shoe: true });
        });
      }
      // ground floor: common room and laundry behind big panes, the other part of it for bicycles
      if (!lod) {
        const m = Math.max(1, Math.round(W / 6)),
          r = R('g' + w);
        mb.use(c.base, M.TILE_SMALL);
        for (let i = 0; i < m; i++) {
          const a = q.x0 + (W * i) / m,
            e = a + W / m,
            f = r.next();
          if (f < 0.7 || !w) {
            mb.use(c.base, M.TILE_SMALL).box(a, 0, zg, a + 0.3, f0, zg, 'Z');
            mb.box(e - 0.3, 0, zg, e, f0, zg, 'Z');
            mb.box(a + 0.3, 2.95, zg, e - 0.3, f0, zg, 'Z');
            mb.box(a + 0.3, 0, zg, e - 0.3, 0.12, zg, 'Z');
            sash(mb, a + 0.3, 0.12, e - 0.3, 2.95, zg, {
              t: 0.07,
              nx: Math.max(2, Math.round((W / m - 0.6) / 1.4)),
              ny: 1,
              hex: 0x55657e,
              glass: 'store',
            });
          } else {
            mb.use(mixHex(hues[0], 0xffffff, 0.35), M.CORRUGATED).box(a, 0, zg, e, f0, zg, 'Z');
            bikeShed(mb, a + 0.2, e - 0.2, zg + 0.04, 0, { roofed: false, fill: 0.9 }, r);
          }
        }
        for (let i = 0; i <= m; i++)
          mb.use(0xf4f2ec, M.PLASTER).cyl(
            clamp(q.x0 + (W * i) / m, q.x0 + 0.3, q.x1 - 0.3),
            0,
            q.z1 - 0.32,
            0.16,
            f0,
            9,
            { cap: false },
          );
        mb.use(0xfff0cc, M.EMISSIVE, 90);
        for (let i = 0; i < m; i++)
          mb.box(
            q.x0 + (W * (i + 0.5)) / m - 0.7,
            f0 - 0.04,
            zg + 0.35,
            q.x0 + (W * (i + 0.5)) / m + 0.7,
            f0 - 0.04,
            zg + 0.47,
            'y',
          );
      }
    });
    if (!lod) {
      mb.use(hues[0], M.METAL_PANEL).box(J.x0 + 0.04, 2.7, J.z1, J.x1 - 0.04, 2.95, J.z1 + 1.9, 'yYZ');
      storePane(mb, ex - 1, 0.05, ex + 1, 2.6, J.z1 + 0.06);
      mb.use(0x55657e, M.PLAIN);
      for (const x of [-1, 0, 1]) mb.box(ex + x - 0.04, 0.05, J.z1, ex + x + 0.04, 2.62, J.z1 + 0.11, 'xXZ');
    }
    const sx = P.s > 0 ? A.x1 - 0.55 : A.x0 + 0.55;
    if (lod < 2) mb.bladeSign('v', 56 + (b.seed % 20), sx, f0 + fh * 1.6, A.z1 + 0.62, 0.8, 3.2, 0.2, hues[0]);
    if (!lod)
      mb.use(0x7d8894, M.PLAIN).box(
        sx - 0.04,
        f0 + fh * 1.6 - 0.05,
        A.z1,
        sx + 0.04,
        f0 + fh * 1.6 + 0.05,
        A.z1 + 0.22,
        'xXyY',
      );
    const T = B || A,
      y = T.y1;
    if (P.terrace && B) {
      mb.use(0xd3ae82, M.WOOD).box(T.x0 + 0.6, y, T.z0 + 3, T.x1 - 0.6, y + 0.1, T.z1 - 0.6, 'xXYzZ');
      if (!lod) {
        const a = T.x0 + 1,
          e = T.x1 - 1,
          zz = [T.z0 + 3.5, T.z1 - 1.2];
        mb.use(0xf4f2ec, M.PLAIN);
        for (const x of [a, e]) for (const z of zz) mb.cbox(x, y + 0.1, z, 0.12, 2.3, 0.12, 'xXzZ');
        for (const z of zz) mb.box(a - 0.1, y + 2.4, z - 0.06, e + 0.1, y + 2.55, z + 0.06, 'xXyYzZ');
        for (let i = 0; i <= 7; i++) {
          const x = lerp(a, e, i / 7);
          mb.box(x - 0.04, y + 2.55, zz[0] - 0.3, x + 0.04, y + 2.67, zz[1] + 0.3, 'xXyYzZ');
        }
        prop(mb, 'bench', (a + e) / 2, y + 0.1, zz[0] + 0.8, 0);
        laundryFrame(mb, a + 0.4, e - 0.4, zz[1] - 1, y + 0.1, R('lf'));
      }
      roofClutter(mb, A.x0, A.z0, A.x1, A.z1, A.y1, R('r'), { density: 0.35, solar: b.int > 0.5, hex: c.wall }, lod);
    } else
      for (const q of [A, B])
        q &&
          roofClutter(
            mb,
            q.x0,
            q.z0,
            q.x1,
            q.z1,
            q.y1,
            R('r' + q.x0),
            { density: 0.35, solar: b.int > 0.6, hex: c.wall },
            lod,
          );
    const zy = -Z + 0.35,
      dy = A.z0 - zy;
    if (dy > 3.4)
      onSide(mb, A, 'b', (l) =>
        exteriorStair(
          mb,
          l * 0.55,
          0.1,
          0,
          Math.round((A.y1 - f0) / fh),
          fh,
          { rail: 'mesh', hex: 0x9fb4c4, w: 0.9 },
          lod,
        ),
      );
    if (dy > 1.9)
      bikeShed(mb, -X + 0.5, dy > 4.6 ? X - 0.5 : ex - 1, zy, 0, { fill: 0.85, roof: hues[1] }, R('bk'), lod);
    for (const [a, e] of free(-X + 0.3, X - 0.3, L.gates.concat([[ex - 1.3, ex + 1.3]]), 1.8)) {
      const z = A.z1 + 0.3;
      if (Z - z > 0.7) court(mb, a, e, z, Z - 0.2, lod, R('y' + a), ['bed', 'none', 'bikes', 'tree', 'bench']);
    }
  },
);

// ================================================================================================ 10 company dormitory: plain bar behind a forecourt, canteen wing, stair tower with clock, flagpole and name stone
add(
  {
    id: 'res_mid_dorm',
    zh: '单身宿舍',
    zones: { RES_MID: 0.3, MIXED: 0.15, WATERFRONT: 0.5, INDUSTRIAL: 0.12, PORT: 0.04 },
    w: [15, 40],
    d: [16, 40],
    floors: [3, 6],
    floorH: 2.9,
    int: [0, 0.85],
  },
  (b, rng) => {
    const X = b.w / 2,
      Z = b.d / 2,
      st = steep(b),
      c = pal(rng, b, [7, 2, 2]),
      fh = b.floorH,
      F = clamp(b.floors, 3, 6),
      s = rng.sign(),
      H = F * fh,
      dep = rng.f(7.2, 8.6),
      z0 = -Z + 1 + clamp((b.d - 24) * 0.25, 0, 3),
      z1 = z0 + dep,
      gx = clamp(0.6 + (b.w - 15) * 0.05, 0.6, 1.6),
      tw = 3.1,
      x0 = -X + gx,
      x1 = X - gx,
      ww = clamp((x1 - x0) * 0.42, 5.2, 10.5),
      wl = clamp(Z - (st ? 3.7 : 2.4) - z1, 2.4, 13),
      rk = F < 5 ? rng.pick(['flat', 'hip', 'gable', 'flat']) : 'flat',
      rc = vary(rng, rng.pick([0x5f6f88, 0xb5614c, 0x6e8a78, 0x7f93a8])),
      u = rng.f(2.7, 3.4),
      xm = x1 - tw,
      n = Math.max(2, Math.round((xm - x0) / u));
    const Mn = flip(s, {
        x0,
        x1: xm,
        z0,
        z1,
        y0: 0,
        y1: H,
        hex: c.wall,
        bay: (xm - x0) / n,
        floorH: fh,
        m: [ends(b, { f: M.PLASTER, b: M.WIN_DOUBLE }), ends(b, { f: M.WIN_DOUBLE, b: M.WIN_DOUBLE })],
      }),
      T = flip(s, {
        x0: xm,
        x1,
        z0: z0 - 0.35,
        z1: z1 + 0.7,
        y0: 0,
        y1: H + 2.8,
        hex: c.wall2,
        bay: 3,
        floorH: fh,
        m: [
          { f: M.PLASTER, b: M.WIN_SMALL, l: M.PLASTER, r: M.PLASTER },
          { f: M.WIN_SMALL, b: M.WIN_SMALL, l: M.PLASTER, r: M.PLASTER },
        ],
      }),
      K = flip(s, {
        x0: x0 + 0.02,
        x1: x0 + ww,
        z0: z1,
        z1: z1 + wl,
        y0: 0,
        y1: 3.4,
        hex: mixHex(c.wall, c.wall2, 0.35),
        bay: 3,
        floorH: 3.4,
        m: [
          { f: M.PLASTER, l: M.WIN_DOUBLE, r: M.WIN_DOUBLE, b: M.PLASTER },
          { f: M.WIN_DOUBLE, l: M.WIN_DOUBLE, r: M.WIN_DOUBLE },
        ],
      });
    return {
      c,
      F,
      fh,
      H,
      s,
      st,
      Mn,
      T,
      K,
      n,
      u: (xm - x0) / n,
      rk,
      rc,
      rise: dep * 0.2,
      wingRoof: rng.pick(['deck', 'gable', 'shed']),
      fk: rng.pick(['bars', 'block', 'mesh', 'hedge']),
      hoods: rng.chance(0.5),
      fac: FAR.PUNCHED,
      edge: { kind: rng.pick(['plain', 'coping', 'rail']), h: 0.8 },
      cap: 0.7,
      mass: [Mn, T, K],
      farRoof: rk === 'flat' ? c.roof : rc,
    };
  },
  (b, mb, lod, rng, P) => {
    const { c, F, fh, H, Mn, T, K, n, u, s } = P,
      X = b.w / 2,
      Z = b.d / 2,
      R = (t) => rng.fork(t),
      z = Mn.z1,
      inX = s > 0 ? [K.x1, X] : [-X, K.x0],
      ex = (T.x0 + T.x1) / 2,
      room = Z - T.z1,
      L = site(b, mb, lod, {
        ex,
        ew: 3,
        kind: 'concrete',
        yards: [
          { x0: inX[0] + (s > 0 ? 0.3 : 0), x1: inX[1] - (s > 0 ? 0 : 0.3), z0: z + 2.4, z1: Z, kind: 'asphalt' },
          { x0: -X, x1: X, z0: -Z, z1: Mn.z0, kind: 'grass' },
          { x0: s > 0 ? -X : K.x0, x1: s > 0 ? K.x1 : X, z0: K.z1 + 0.3, z1: Z, kind: 'grass' },
        ],
        fk: P.fk,
        fh: 1.4,
        sides: 'frbl',
        gates: [s > 0 ? [K.x1 + 0.6, X - 0.9] : [-X + 0.9, K.x0 - 0.6]],
      });
    shell(
      b,
      mb,
      {
        ...P,
        mass: P.mass.map((m) =>
          (m === Mn && P.rk !== 'flat') || (m === K && P.wingRoof !== 'deck')
            ? { ...m, edge: false }
            : m === K
              ? { ...m, edge: { kind: 'rail', h: 1, hex: m.hex } }
              : m,
        ),
      },
      lod,
    );
    // rooms: window, rail and air conditioner under every one of them
    if (!lod) {
      const r = R('w');
      for (let f = 0; f < F; f++)
        for (let i = 0; i < n; i++) {
          const x = Mn.x0 + (i + 0.5) * u,
            y = f * fh;
          if (!f && x > K.x0 - 1 && x < K.x1 + 1) continue;
          if (
            f === 1 &&
            (P.wingRoof !== 'deck'
              ? x > K.x0 - 1.4 && x < K.x1 + 1.4
              : Math.min(Math.abs(x - K.x0), Math.abs(x - K.x1)) < 1.4)
          )
            continue;
          const k = r.next(),
            w = Math.min(1.8, u - 0.9);
          if (f > 3) {
            mb.use(c.frame, M.PLAIN).box(x - w / 2 - 0.06, y + 0.79, z, x + w / 2 + 0.06, y + 2.31, z + 0.05, 'xXyYZ');
            pane(mb, x - w / 2, y + 0.85, x + w / 2, y + 2.25, z + 0.08);
          } else
            windowGeo(mb, x, y + 0.85, z, w, 1.4, {
              hex: c.frame,
              sill: f > 2 && !P.hoods,
              ...(f < 3 ? { grille: 0xe3e6e6, grilleH: 0.5 } : {}),
              hood: P.hoods && f < 3 ? 'flat' : undefined,
            });
          if (k < 0.7 && !(f === 1 && x > K.x0 - 0.6 && x < K.x1 + 0.6))
            acUnit(mb, x + (i % 2 ? 0.3 : -0.3), y + 0.13, z, {});
          if (k > 0.45 && k < 0.8) laundry(mb, x - w / 2, x + w / 2, y + 2.18, z + 0.4, r.fork(f * 30 + i));
        }
      bandsF(mb, Mn, P);
    }
    if (P.rk === 'hip')
      hipRoof(
        mb,
        Mn.x0 + (s > 0 ? 0 : 0.6),
        Mn.z0,
        Mn.x1 - (s > 0 ? 0.6 : 0),
        z,
        H,
        P.rise,
        { hex: P.rc, over: 0.55 },
        lod,
      );
    else if (P.rk === 'gable')
      gableRoof(
        mb,
        Mn.x0 + (s > 0 ? 0 : 0.6),
        Mn.z0,
        Mn.x1 - (s > 0 ? 0.6 : 0),
        z,
        H,
        P.rise,
        { hex: P.rc, over: 0.55, gable: c.wall },
        lod,
      );
    else roofClutter(mb, Mn.x0, Mn.z0, Mn.x1, z, H, R('r'), { density: 0.5, house: false, hex: c.wall, max: 7 }, lod);
    // stair tower: slit window, clock, tank, porch
    const zt = T.z1;
    if (!lod) {
      for (let f = 1; f < F; f++)
        windowGeo(mb, ex, f * fh - 0.6, zt, 1.3, 1.5, { kind: 'grid', hex: 0xf4f4f0, ny: 2, sill: false });
      const yc = H + 1.1;
      mb.use(0xf8f6f0, M.PLAIN);
      at(mb, ex, yc, zt, 0, () => {
        mb.push()
          .rotateX(Math.PI / 2)
          .cyl(0, 0, 0, 0.8, 0.08, 18);
        mb.pop();
        mb.use(0x3a4660, M.PLAIN);
        for (let i = 0; i < 12; i++) {
          const a = (i * Math.PI) / 6;
          mb.cbox(Math.sin(a) * 0.65, Math.cos(a) * 0.65 - 0.04, 0.11, 0.06, 0.08, 0, 'Z');
        }
        beam(mb, [0, 0, 0.13], [0.3, 0.22, 0.13], 0.07, 0.03);
        beam(mb, [0, 0, 0.17], [-0.1, 0.58, 0.17], 0.05, 0.03);
      });
    }
    entrance(
      mb,
      ex,
      0,
      zt,
      { kind: 'apartment', w: 1.8, h: 2.3, depth: 1.6, accent: c.accent, wall: c.wall2, sign: true, group: 'industry' },
      R('e'),
      lod,
    );
    waterTank(mb, ex, (T.z0 + zt) / 2, H + 2.8, { w: 1.9, h: 1.5, legs: 0.7 }, lod);
    // canteen wing
    const w = K.x1 - K.x0,
      kc = (K.x0 + K.x1) / 2;
    if (!lod) {
      const m = Math.max(1, Math.round(w / 2.8));
      for (let i = 0; i < m; i++)
        windowGeo(mb, K.x0 + ((i + 0.5) * w) / m, 0.7, K.z1, w / m - 0.6, 1.9, { kind: 'sliding', hex: c.frame });
      onSide(mb, K, s > 0 ? 'l' : 'r', (l) => {
        ductRiserSafe(mb, l * 0.6, 3.2);
        gasBottles(mb, l * 0.3, 0, 4, 0);
      });
    }
    if (P.wingRoof === 'gable')
      gableRoof(
        mb,
        K.x0,
        z,
        K.x1,
        K.z1,
        3.4,
        Math.min(1.7, w * 0.17),
        { axis: 'z', hex: P.rc, over: 0.4, gable: K.hex },
        lod,
      );
    else if (P.wingRoof === 'shed')
      leanTo(mb, K.x0, z + 0.02, K.x1, K.z1, 3.4, { rise: 0.7, high: 'b', hex: P.rc, wall: K.hex }, lod);
    else if (K.z1 - z > 4.6 && !lod) {
      laundryFrame(mb, kc - 1.6, kc + 1.6, z + 3, 3.4, R('l1'));
      planter(mb, kc, 3.4, K.z1 - 0.8, Math.min(2.4, w - 1.6), R('pl'));
    }
    // forecourt: cars, flagpole, name stone, trees
    const span = s > 0 ? [K.x1 + 0.5, T.x0 - 0.4] : [T.x1 + 0.4, K.x0 - 0.5];
    if (room > 6.4 && span[1] - span[0] > 2.6 && !P.st)
      parkedCars(mb, span[0], span[1], z + 1.3, 0, { fill: 0.6 }, R('c'), lod);
    else if (span[1] - span[0] > 1.6 && !P.st) bikeShed(mb, span[0], span[1], z + 0.5, 0, { fill: 0.7 }, R('c'), lod);
    if (!lod) {
      const fx = s > 0 ? K.x1 - 0.5 : K.x0 + 0.5,
        fz = K.z1 + 1.1;
      if (Z - fz > 0.6) {
        mb.use(0xe3e8ec, M.PLAIN).cyl(fx, 0, fz, 0.06, 8.5, 6, { r1: 0.035 });
        mb.sphere(fx, 8.56, fz, 0.09, 6, 4);
        const flag = [
          [fx + 0.05, fz],
          [fx + 0.75, fz + 0.12],
          [fx + 1.5, fz + 0.02],
        ];
        mb.use(0xf8f6f0, M.PLAIN);
        sheet(mb, flag, 7.35, 7.7);
        sheet(mb, flag, 8.0, 8.35);
        mb.use(P.s > 0 ? 0x4f8fc4 : 0x3f9a78, M.PLAIN);
        sheet(mb, flag, 7.7, 8.0);
      }
      const sw = s > 0 ? X - 0.9 - 0.8 : -X + 0.9 + 0.8;
      if (Z - K.z1 > 0.9 && !P.st) {
        mb.use(0xb9b3a6, M.STONE).box(sw - 0.75, 0, Z - 0.75, sw + 0.75, 1.25, Z - 0.5, 'xXYzZ');
        mb.sign('h', 112 + (b.seed % 16), sw, 0.75, Z - 0.475, 1.2, 0.3);
      }
    }
    if (Z - K.z1 > 1.5)
      court(
        mb,
        K.x0 + 0.2,
        K.x1 - (s > 0 ? 1.2 : 0) + (s > 0 ? 0 : -0.2),
        K.z1 + (Z - K.z1 > 3 ? 1.8 : 0.5),
        Z - 0.6,
        lod,
        R('y'),
        ['tree', 'bed', 'tree'],
      );
    if (!lod)
      onSide(mb, Mn, 'b', (l) => {
        for (const q of [0.3, 0.7]) acColumn(mb, l * q, 0, 0.8, Math.min(4, F), fh, {}, R('a' + q));
        pipeRun(mb, 0.4, 0.1, H, 0, { shoe: true });
      });
    rear(mb, b, Mn.z0 - 0.4, lod, R('q'), false);
  },
);
/** Thin sill bands under the windows of the front. */
function bandsF(mb, q, P) {
  mb.use(mixHex(q.hex, 0xffffff, 0.4), M.CONCRETE);
  for (let f = 1; f < P.F; f++)
    mb.box(q.x0 + 0.05, f * P.fh - 0.12, q.z1, q.x1 - 0.05, f * P.fh + 0.02, q.z1 + 0.05, 'xXyYZ');
}
/** Kitchen exhaust: box on the wall with a pipe up to the roof. */
function ductRiserSafe(mb, x, top) {
  mb.use(0xc3cbd0, M.METAL_PANEL).box(x - 0.3, 1.9, 0, x + 0.3, 2.4, 0.42, 'xXyYZ');
  mb.cyl(x, 2.4, 0.21, 0.15, top - 1.4, 8);
}

// ================================================================================================ 11 court block: U open to the street, galleries round a planted court
add(
  {
    id: 'res_mid_court',
    zh: 'U形庭院公寓',
    zones: { RES_MID: 0.75, MIXED: 0.45, WATERFRONT: 0.7, RES_LOW: 0.03 },
    w: [19, 40],
    d: [17, 40],
    floors: [3, 8],
    floorH: 2.95,
    int: [0.15, 1],
  },
  (b, rng) => {
    const X = b.w / 2,
      Z = b.d / 2,
      st = steep(b),
      c = pal(rng, b, [6, 3, 1]),
      fh = b.floorH,
      F = clamp(b.floors, 3, 8),
      s = rng.sign(),
      v = rng.next(),
      H = F * fh,
      gx = clamp(0.5 + (b.w - 19) * 0.04, 0.5, 1.2),
      x0 = -X + gx,
      x1 = X - gx,
      z1 = Z - (st ? 3.6 : rng.f(1.2, 2.2)),
      z0 = -Z + 0.9,
      W = x1 - x0,
      t = clamp(W * 0.31, 5.4, 8.8),
      tb = clamp((z1 - z0) * 0.36, 5.2, 8.6),
      gd = 1.25,
      lowL = v < 0.35 ? 1 : 0,
      lowR = v < 0.2 || (v > 0.5 && v < 0.75) ? 1 + (F > 5 ? 1 : 0) : 0,
      bridge = !lowL && !lowR && F > 3 && rng.chance(0.7),
      rf = F < 5 && rng.chance(0.55) ? 'tile' : 'flat',
      rc = vary(rng, rng.pick([0xb5614c, 0xc0705a, 0x5f6f88, 0x8c5f4e])),
      rail = rng.pick(['wall', 'bars', 'panel', 'glass']);
    const m0 = { hex: c.wall, bay: 3, floorH: fh },
      w = (q, hx, low, inn, out) => ({
        ...m0,
        ...q,
        hex: hx,
        z0: z0 + tb,
        z1,
        y0: 0,
        y1: H - low * fh,
        m: [
          { f: M.PLASTER, [inn]: M.PLASTER, [out]: endMat(b, out === 'l' ? -1 : 1) },
          { f: M.WIN_DOUBLE, [inn]: M.GALLERY, [out]: endMat(b, out === 'l' ? -1 : 1) },
        ],
      }),
      Lw = w({ x0, x1: x0 + t }, c.wall, lowL, 'r', 'l'),
      Rw = w({ x0: x1 - t, x1 }, rng.chance(0.4) ? c.wall2 : c.wall, lowR, 'l', 'r'),
      Bk = {
        ...m0,
        x0,
        x1,
        z0,
        z1: z0 + tb,
        y0: 0,
        y1: H,
        m: [ends(b, { f: M.PLASTER, b: M.WIN_DOUBLE }), ends(b, { f: M.GALLERY, b: M.WIN_DOUBLE })],
      },
      Br = bridge
        ? {
            ...m0,
            x0: x0 + t,
            x1: x1 - t,
            z0: z1 - 5.2,
            z1: z1 - 0.35,
            y0: H - fh,
            y1: H,
            hex: c.wall2,
            m: [{ f: M.WIN_LOFT, b: M.WIN_DOUBLE }],
          }
        : null;
    return {
      c,
      F,
      fh,
      H,
      s,
      st,
      Lw,
      Rw,
      Bk,
      Br,
      t,
      gd,
      tb,
      rail,
      rf,
      rc,
      bd: 1.1,
      uw: 3.4,
      life: 0.6,
      gatek: rng.pick(['arch', 'fence', 'open', 'arch']),
      tree: rng.pick(['round', 'sakura', 'pine', 'sakura']),
      pool: b.int > 0.5 && rng.chance(0.4),
      cap: rf === 'flat' ? 0.7 : 0.9,
      edge: rf === 'flat' ? { kind: rng.pick(['coping', 'cornice', 'plain', 'rail']), h: 0.8 } : false,
      farRoof: rf === 'flat' ? c.roof : rc,
      mass: [Bk, Lw, Rw, Br].filter(Boolean),
    };
  },
  (b, mb, lod, rng, P) => {
    const { c, F, fh, H, Lw, Rw, Bk, Br, gd } = P,
      X = b.w / 2,
      Z = b.d / 2,
      R = (t) => rng.fork(t),
      a = Lw.x1,
      e = Rw.x0,
      zb = Bk.z1,
      z1 = Lw.z1,
      mid = (a + e) / 2,
      cw = e - a,
      cd = z1 - zb;
    site(b, mb, lod, {
      ex: mid,
      ew: Math.min(3, cw - 1),
      kind: 'brick',
      hex: [0xe4cdb9, 0xe2d8c8, 0xcfd3d6][b.seed % 3],
      yards: [{ x0: -X, x1: X, z0: -Z, z1: Bk.z0, kind: 'gravel' }],
      maxDepth: 2,
    });
    shell(b, mb, P, lod);
    if (P.rf === 'tile') {
      const o = { hex: P.rc, mat: M.ROOF_TILE };
      for (const q of [Bk, Lw, Rw]) {
        const k = q === Bk;
        mb.use(P.rc, M.ROOF_TILE);
        leanTo(
          mb,
          q.x0 + 0.01,
          q.z0 + (k ? 0 : 0.02),
          q.x1 - 0.01,
          q.z1,
          q.y1,
          {
            rise: k ? P.tb * 0.18 : P.t * 0.18,
            high: k ? 'b' : q === Lw ? 'l' : 'r',
            ...o,
            over: k ? 0.02 : 0.02,
            wall: q.hex,
          },
          lod,
        );
      }
      if (Br) gableRoof(mb, a, Br.z0, e, Br.z1, H, 0.9, { ...o, over: 0.3, gable: c.wall2 }, lod);
    }
    if (Br) {
      mb.use(0xe3e6e6, M.PLASTER).box(a, Br.y0, Br.z0, e, Br.y0, Br.z1, 'y');
      if (!lod) {
        mb.use(0xfff0cc, M.EMISSIVE, 80).box(
          mid - 0.8,
          Br.y0 - 0.04,
          Br.z1 - 2.5,
          mid + 0.8,
          Br.y0 - 0.04,
          Br.z1 - 2.3,
          'y',
        );
      }
    }
    // galleries: one path round the court per storey
    const low = Math.min(Lw.y1, Rw.y1),
      n = Math.round(low / fh),
      nB = Math.round(H / fh),
      front = z1 - 0.62,
      path = [
        [a, front],
        [a, zb],
        [e, zb],
        [e, front],
      ],
      Wp = { c, rail: P.rail === 'glass' ? 'glass' : 'wall' },
      open = P.rail === 'bars' || P.rail === 'panel';
    if (!lod) {
      const gal = (i) => {
        if (!open) return wrapBalcony(mb, path, i * fh, gd, Wp, 0);
        mb.use(0xe3e6e6, M.CONCRETE);
        sweep(
          mb,
          path,
          [
            [0, 0],
            [gd, 0],
            [gd, -0.16],
            [0, -0.16],
          ],
          { y: i * fh },
        );
        const p = [
          [a + 0.02, front - 0.06],
          [a + gd - 0.07, front - 0.06],
          [a + gd - 0.07, zb + gd - 0.07],
          [e - gd + 0.07, zb + gd - 0.07],
          [e - gd + 0.07, front - 0.06],
          [e - 0.02, front - 0.06],
        ];
        railing(mb, p, i * fh, {
          kind: P.rail === 'bars' && (cd + cw > 22 || i > 1) ? 'pipe' : P.rail,
          h: 1.1,
          hex: P.rail === 'bars' ? 0x55657e : c.bal,
          step: 0.22,
        });
      };
      for (let i = 1; i < (Br ? n - 1 : n); i++) gal(i);
      for (let i = n; i < nB; i++)
        (mb.use(0xe3e6e6, M.CONCRETE).box(a + 0.01, i * fh - 0.16, zb, e - 0.01, i * fh, zb + 1.1, 'xXyYZ'),
          railing(
            mb,
            [
              [a + 0.08, zb],
              [a + 0.08, zb + 1.04],
              [e - 0.08, zb + 1.04],
              [e - 0.08, zb],
            ],
            i * fh,
            { kind: 'panel', hex: c.bal },
          ));
      const doors = (l0, l1, y1, t) => {
        const k = Math.max(1, Math.round((l1 - l0) / 4.6));
        galleryCorridor(
          mb,
          l0,
          l1,
          0,
          0,
          Math.round(y1 / fh),
          fh,
          { depth: gd, units: k, first: 99, roof: false, doorHex: c.door, fine: 1 },
          R(t),
        );
      };
      onSide(mb, { ...Lw }, 'r', (l) => doors(0.8, l - gd - 0.3, Lw.y1, 'dl'));
      onSide(mb, { ...Rw }, 'l', (l) => doors(gd + 0.3, l - 0.8, Rw.y1, 'dr'));
      if (cw - 2 * gd > 2.6) onWall(mb, a, zb, e, zb, (l) => doors(gd + 0.2, l - gd - 0.2, H, 'db'));
    }
    // street ends of the wings: balconies or tall windows
    for (const [q, t] of [
      [Lw, 'l'],
      [Rw, 'r'],
    ]) {
      rows(mb, q.x0 + 0.5, q.x1 - 0.5, z1, 0.24, Math.round(q.y1 / fh), P, lod, R('b' + t), {
        units: P.t > 7 ? 2 : 1,
        fine: 2,
        skip: (f) => f === 0,
        gap: 0.3,
        depth: Math.min(1.1, Z - z1 + 0.45),
      });
      if (!lod) {
        windowGeo(mb, (q.x0 + q.x1) / 2, 0.75, z1, Math.min(3, P.t - 2), 1.5, {
          hex: c.frame,
          grille: 0x7d8b9c,
          grilleH: 0.6,
        });
        roofClutter(
          mb,
          q.x0,
          q.z0,
          q.x1,
          q.z1,
          q.y1,
          R('r' + t),
          {
            density: P.rf === 'flat' ? 0.3 : 0,
            house: false,
            max: P.rf === 'flat' ? 3 : 0,
            hex: c.wall,
            avoid: P.rf === 'flat' ? [] : [q],
          },
          0,
        );
      }
      if (Z - z1 > 0.8)
        plantBed(
          mb,
          q.x0 + 0.1,
          z1 + 0.1,
          q.x1 - 0.2,
          Math.min(Z - 0.12, z1 + 1.1),
          0,
          { hedge: b.seed % 2 === 0 },
          R('h' + t),
          lod,
        );
    }
    if (P.rf === 'flat')
      roofClutter(
        mb,
        Bk.x0,
        Bk.z0,
        Bk.x1,
        Bk.z1,
        H,
        R('r'),
        { density: 0.4, hex: c.wall, solar: b.int > 0.6 && b.seed % 2 === 0, max: 6 },
        lod,
      );
    // court: central bed with one good tree, benches, bicycles, mail boxes, gate to the street
    const bw = Math.min(cw - 2 * gd - 2.2, 5),
      zc = zb + gd + 1.4,
      zd = z1 - 2.8;
    if (bw > 0.9 && zd - zc > 1.2) {
      const m = zd - zc > 9 ? 2 : 1,
        l = (zd - zc - (m - 1) * 1.8) / m;
      for (let i = 0; i < m; i++) {
        const p = zc + i * (l + 1.8);
        if (P.pool && !i && !lod) {
          mb.use(0xd9d4cc, M.STONE);
          strip(
            mb,
            [
              [mid - bw / 2, p + l],
              [mid + bw / 2, p + l],
              [mid + bw / 2, p],
              [mid - bw / 2, p],
            ],
            0.3,
            0,
            0.35,
            { closed: true, off: -0.15 },
          );
          mb.use(0x8ad2ee, M.WATER_STILL).box(
            mid - bw / 2 + 0.3,
            0.24,
            p + 0.3,
            mid + bw / 2 - 0.3,
            0.24,
            p + l - 0.3,
            'Y',
          );
        } else
          plantBed(
            mb,
            mid - bw / 2,
            p,
            mid + bw / 2,
            p + l,
            0,
            { trees: bw > 1.6 ? (l > 4 ? 2 : 1) : 0, kind: P.tree, h: [3.6, Math.min(6.5, H - 1)] },
            R('t' + i),
            lod,
          );
        if (!lod && m > 1 && i) prop(mb, 'bench', mid, 0, p - 0.9, 0);
      }
    }
    if (!lod) {
      onSide(mb, Lw, 'r', () => mailboxes(mb, 0.4, 1, 0, 6, { cols: 2 }));
      for (let i = 0; i < 4; i++) prop(mb, 'bicycle_parked', e - gd - 0.1, 0, z1 - 1.2 - i * 0.65, Math.PI / 2, 1, i);
    }
    if (P.gatek === 'arch' && !Br) {
      mb.use(c.wall2, M.PLASTER);
      const zz = z1 - 0.42,
        gw = Math.min(1.5, cw / 2 - 0.9),
        h = 3.1;
      for (const [p, q] of [
        [a, mid - gw],
        [mid + gw, e],
      ])
        if (q - p > 0.2) mb.box(p, lod > 1 ? -mb.lot.drop : 0, zz, q, h, zz + 0.4, p === a ? 'XzZ' : 'xzZ');
      mb.box(mid - gw, 2.5, zz, mid + gw, h, zz + 0.4, 'yzZ');
      mb.use(P.rf === 'tile' ? P.rc : 0xd3d8d8, P.rf === 'tile' ? M.ROOF_TILE : M.CONCRETE).box(
        a,
        h,
        zz - 0.1,
        e,
        h + 0.14,
        zz + 0.39,
        'yYzZ',
      );
      if (!lod) {
        lampWall(mb, mid - gw - 0.35, 2.0, zz + 0.4, 'globe');
        mb.sign('h', 60 + (b.seed % 20), mid, 2.8, zz + 0.43, 1.7, 0.425);
      }
    } else if (P.gatek === 'fence' && !lod)
      for (const [p, q] of [
        [a + 0.05, mid - 1.4],
        [mid + 1.4, e - 0.05],
      ])
        if (q - p > 0.4)
          fence(
            mb,
            [
              [p, z1 - 0.6],
              [q, z1 - 0.6],
            ],
            0,
            { kind: 'bars', h: 1.5, hex: 0x55657e },
          );
    if (!lod)
      onSide(mb, Bk, 'b', (l) => {
        for (const q of [0.25, 0.6]) acColumn(mb, l * q, 0, 0.8, Math.min(5, F), fh, {}, R('a' + q));
        pipeRun(mb, 0.5, 0.1, H, 0, { shoe: true });
      });
  },
);

// ================================================================================================ 12 terrace house: storeys step back one behind the other, planted parapets, white and bright
add(
  {
    id: 'res_mid_terrace',
    zh: '退台露台公寓',
    zones: { RES_MID: 0.5, MIXED: 0.3, WATERFRONT: 1, HILLSIDE: 0.2, RESORT: 0.05 },
    w: [11, 40],
    d: [14, 40],
    floors: [3, 9],
    floorH: 3,
    int: [0.3, 1],
  },
  (b, rng) => {
    const X = b.w / 2,
      Z = b.d / 2,
      st = steep(b),
      c = pal(rng, b, [12, 1.6, 0.5]),
      fh = b.floorH,
      F = clamp(b.floors, 3, 9),
      s = rng.sign(),
      fy = st ? 3.6 : rng.f(1.5, 2.6),
      z1 = Z - fy,
      z0 = Math.max(-Z + 0.9, z1 - 24),
      D = z1 - z0,
      tip = rng.f(6.2, 7.6),
      want = rng.f(1.7, 2.5),
      ns = clamp(Math.floor((D - tip) / 1.45) + 1, 2, Math.min(F, 7)),
      step = clamp((D - tip) / (ns - 1), 1.2, want),
      gx = clamp(0.5 + (b.w - 12) * 0.06, 0.5, 1.8),
      sx = b.w > 17 && rng.chance(0.6) ? clamp((b.w - 13) / (ns - 1), 0.4, rng.f(1.2, 3.2)) : 0,
      x0 = -X + gx,
      x1 = X - gx,
      tw = 2.6,
      xm = x1 - tw,
      wood = rng.chance(0.55),
      B = [];
    let f = 0;
    for (let i = 0; i < ns; i++) {
      const k = Math.floor((F * (ns - i - 1)) / ns),
        nf = F - k - f,
        y0 = f * fh;
      f += nf;
      const w = xm - x0 - i * sx,
        nb = Math.max(1, Math.round(w / 4));
      B.push(
        flip(s, {
          i,
          nf,
          x0: x0 + i * sx,
          x1: xm,
          z0,
          z1: z1 - i * step,
          y0,
          y1: f * fh,
          hex: i % 2 && wood ? mixHex(c.wall, 0xd3ae82, 0.35) : c.wall,
          bay: w / nb,
          nb,
          floorH: fh,
          m: [ends(b, { f: M.PLASTER, b: M.WIN_DOUBLE }), ends(b, { f: M.WIN_DOUBLE, b: M.WIN_DOUBLE })],
        }),
      );
    }
    const H = F * fh,
      T = flip(s, {
        x0: xm,
        x1,
        z0: z0 - 0.25,
        z1: Math.max(z1 - ns * step * 0.62, z0 + 6),
        y0: 0,
        y1: H + 2.3,
        hex: wood ? 0xd3ae82 : c.wall2,
        bay: 2.6,
        floorH: fh,
        m: [
          { f: wood ? M.WOOD : M.PLASTER, b: M.WIN_SMALL, l: M.PLASTER, r: M.PLASTER },
          { f: M.PLASTER, b: M.WIN_SMALL, l: M.PLASTER, r: M.PLASTER },
        ],
      });
    return {
      c,
      F,
      fh,
      H,
      s,
      st,
      B,
      T,
      step,
      wood,
      ns,
      bd: 1.0,
      uw: 4,
      life: 0.35,
      rail: rng.pick(['glass', 'wall', 'slats']),
      green: rng.f(0.35, 0.9),
      pergola: rng.chance(0.5),
      fk: rng.pick(['hedge', 'stone', 'metal', 'plaster']),
      edge: { kind: rng.pick(['plain', 'plain', 'rail']), h: 0.95, t: 0.2 },
      fac: FAR.RIBBON,
      cap: 0.6,
      mass: [...B, T],
      vol: [
        { ...B[ns >> 2], y0: 0, y1: B[ns >> 1].y0 },
        { ...B[Math.min(ns - 1, (ns * 3) >> 2)], y0: B[ns >> 1].y0, y1: H },
        T,
      ],
    };
  },
  (b, mb, lod, rng, P) => {
    const { c, F, fh, H, B, T, step, s } = P,
      X = b.w / 2,
      Z = b.d / 2,
      R = (t) => rng.fork(t),
      ex = (T.x0 + T.x1) / 2,
      z1 = B[0].z1,
      L = site(b, mb, lod, {
        ex,
        ew: 2.2,
        kind: 'stone',
        hex: 0xe2dccf,
        yards: [{ x0: -X, x1: X, z0: -Z, z1: B[0].z0, kind: B[0].z0 + Z > 5 ? 'grass' : 'gravel' }],
        fk: P.fk,
        fh: 1.1,
      });
    shell(b, mb, P, lod);
    B.forEach((q, i) => {
      const r = R('t' + i),
        W = q.x1 - q.x0,
        u = W / q.nb,
        next = B[i + 1],
        up = q.nf > 1;
      if (up)
        rows(mb, q.x0 + 0.3, q.x1 - 0.3, q.z1, q.y0 + (i ? fh : q.y0 ? 0 : fh) + 0.03, q.nf - 1, P, lod, r, {
          units: q.nb,
          fine: 3,
          gap: 0.3,
        });
      if (lod) {
        if (next && lod < 2) {
          mb.use(0x7fbf63, M.LEAVES).box(
            q.x0 + 0.5,
            q.y1,
            q.z1 - 0.95,
            lerp(q.x0, q.x1, P.green) - 0.3,
            q.y1 + 1.25,
            q.z1 - 0.4,
            'xXYzZ',
          );
        }
        return;
      }
      slideDoors(mb, q.x0, q.x1, q.z1, q.y0, 1, q.nb, P, i < 3 ? 1 : 0);
      // lowest storey of every step: wide sliding doors on the terrace, slab with a thin edge above them
      if (i && step > 1.5)
        for (let j = 0; j < q.nb; j++) {
          const x = q.x0 + (j + 0.5) * u,
            k = r.next(),
            y = q.y0;
          mb.use(0xf6f4ee, M.PLAIN);
          if (k < 0.3 && !(P.pergola && i === B.length - 1))
            awning(mb, x - u / 2 + 0.4, x + u / 2 - 0.4, y + 2.72, q.z1, {
              depth: Math.min(1.2, step - 0.5),
              drop: 0.35,
              hex: [0x8fc6a8, 0xf2d9a0, 0x9cc7ea][j % 3],
              stripes: k < 0.15,
            });
          else if (k < 0.5) {
            planterPot(mb, x + u / 2 - 0.5, y, q.z1 + 0.35, 0.2, r);
          } else if (k < 0.62 && u > 4.55) acUnit(mb, x + u / 2 - 0.52, y, q.z1 + 0.06, { foot: true });
          else if (k < 0.75 && step > 1.8) laundry(mb, x - 1, x + 1, y + 1.95, q.z1 + 0.6, r);
          if (j && step > 1.6)
            mb.use(c.wall, M.PLASTER).box(
              q.x0 + j * u - 0.06,
              y,
              q.z1,
              q.x0 + j * u + 0.06,
              y + 1.8,
              q.z1 + step - 1.3,
              'xXYZ',
            );
        }
      mb.use(mixHex(q.hex, 0xffffff, 0.55), M.CONCRETE);
      if (next || i === B.length - 1)
        mb.box(q.x0 + 0.02, q.y1 - 0.22, q.z1, q.x1 - 0.02, q.y1 - 0.02, q.z1 + 0.22, 'xXyYZ');
      if (next) {
        const n = Math.max(1, Math.floor((W - 1) / 2.4));
        for (let j = 0; j < n; j++)
          if (r.chance(P.green)) {
            const x = q.x0 + 0.5 + ((j + 0.5) * (W - 1)) / n;
            planter(mb, x, q.y1, q.z1 - 0.62, Math.min(2.1, (W - 1) / n - 0.2), r);
            if (P.edge.kind === 'plain' && r.chance(0.6))
              ivy(mb, x - 0.8, x + 0.8, q.y1 - 1.1, q.y1 + 0.93, q.z1 + 0.3, { hang: true }, r);
          }
      }
    });
    const g = B[0],
      E = B[B.length - 1];
    if (!lod)
      onSide(mb, E, 'b', (l) => {
        for (const q of [0.3, 0.65]) acColumn(mb, l * q, 0, 0.8, Math.min(5, F), fh, {}, R('a' + q));
        pipeRun(mb, 0.4, 0.1, H, 0, { shoe: true });
      });
    roofClutter(
      mb,
      E.x0,
      E.z0,
      E.x1,
      E.z1,
      H,
      R('r'),
      { density: 0.25, house: false, solar: b.int > 0.55, hex: c.wall, max: 4 },
      lod,
    );
    if (P.pergola && !lod && B.length > 2) {
      const q = B[B.length - 2],
        t = E,
        y = q.y1,
        a = Math.max(q.x0, t.x0) + 0.5,
        e = t.x1 - 0.5,
        zf = q.z1 - 1.1;
      if (zf - t.z1 > 0.7) {
        mb.use(P.wood ? 0xb98a5e : 0xf4f2ec, P.wood ? M.WOOD : M.PLAIN);
        for (const x of [a, (a + e) / 2, e]) mb.cbox(x, y, zf, 0.12, 2.5, 0.12, 'xXzZ');
        mb.box(a - 0.15, y + 2.5, zf - 0.07, e + 0.15, y + 2.64, zf + 0.07, 'xXyYzZ');
        const n = Math.round((e - a) / 0.9);
        for (let i = 0; i <= n; i++) {
          const x = lerp(a, e, i / n);
          mb.box(x - 0.04, y + 2.64, t.z1 + 0.25, x + 0.04, y + 2.76, zf + 0.3, 'xXyYzZ');
        }
      }
    }
    entrance(
      mb,
      ex,
      0,
      T.z1,
      { kind: 'apartment', w: T.x1 - T.x0 - 1.2, h: 2.3, depth: 1.4, accent: c.accent, wall: c.wall2 },
      R('e'),
      lod,
    );
    if (!lod) {
      for (let f = 1; f < F; f++)
        windowGeo(mb, ex, f * fh + 0.3, T.z1, 0.7, 1.9, { kind: 'fixed', hex: 0x55657e, sill: false });
      antenna(mb, ex, T.z0 + 1.2, H + 2.3, { kind: 'whip' });
    }
    if (z1 - T.z1 > 3) {
      const xs = [T.x0 + 0.25, T.x1 - 0.25];
      for (const [a, e] of free(xs[0], xs[1], [[ex - 0.8, ex + 0.8]], 0.4))
        plantBed(mb, a, T.z1 + 1.9, e, z1, 0, { hedge: true }, R('eh' + a), lod);
    }
    for (const [a, e] of free(g.x0, g.x1, L.gates)) {
      const z = z1 + (g.nf > 1 ? 1.15 : 0.35);
      court(mb, a, e, z, Z - 0.3, lod, R('y' + a), ['bed', 'tree', 'bed', 'hedge']);
    }
    rear(mb, b, g.z0 - 0.3, lod, R('q'), false);
  },
);

// ================================================================================================ 13 old walk-up with shops: concrete canopy, stair hall behind breeze blocks, patched windows, boards and sheds on the roof
add(
  {
    id: 'res_mid_walkup',
    zh: '下店上宅老楼',
    zones: { RES_MID: 0.5, MIXED: 0.8, WATERFRONT: 0.5, OLDTOWN: 0.12, POOR: 0.15, COMMERCIAL: 0.1 },
    w: [7.5, 40],
    d: [11, 40],
    floors: [3, 5],
    floorH: 2.85,
    int: [0, 0.62],
  },
  (b, rng) => {
    const X = b.w / 2,
      Z = b.d / 2,
      st = steep(b),
      c = pal(rng, b, [5, 2, 3]),
      fh = b.floorH,
      F = clamp(b.floors, 3, 5),
      s = rng.sign(),
      f0 = 3.5,
      H = f0 + (F - 1) * fh,
      z1 = Z - (st ? 3.5 : rng.f(1.15, 1.8)),
      z0 = Math.max(-Z + rng.f(1.2, 2.2), z1 - rng.f(9, 12)),
      x0 = -X + 0.35,
      x1 = X - 0.35,
      hw = 2.5,
      mid = b.w > 15,
      W = x1 - x0,
      xa = mid ? x0 + (W - hw) * rng.f(0.4, 0.6) : x1 - hw,
      u = rng.f(3.2, 4.4),
      wm = rng.pick([M.PLASTER, M.WALL_STAIN, M.TILE_SMALL, M.PLASTER]);
    const wing = (a, e, hex) => {
        const n = Math.max(1, Math.round((e - a) / u));
        return {
          x0: a,
          x1: e,
          z0,
          z1,
          y0: f0,
          y1: H,
          hex,
          bay: (e - a) / n,
          n,
          floorH: fh,
          m: [
            { f: wm, b: M.WIN_DOUBLE, l: M.WIN_SMALL, r: M.WIN_SMALL },
            { f: M.WIN_DOUBLE, b: M.WIN_DOUBLE, l: M.WIN_SMALL, r: M.WIN_SMALL },
          ],
        };
      },
      A = flip(s, wing(x0, xa, c.wall)),
      B = mid ? flip(s, wing(xa + hw, x1, rng.chance(0.3) ? c.wall2 : c.wall)) : null,
      S = flip(s, {
        x0: xa,
        x1: xa + hw,
        z0: z0 + 0.4,
        z1: z1 - 0.3,
        y0: 0,
        y1: H + 2.3,
        hex: mixHex(c.wall, 0xb9b4a8, 0.35),
        bay: 2.5,
        floorH: fh,
        m: [
          { f: M.WALL_STAIN, b: M.WIN_SMALL, l: M.WALL_STAIN, r: M.WALL_STAIN },
          { f: M.LOUVER, b: M.WIN_SMALL, l: M.PLASTER, r: M.PLASTER },
        ],
      }),
      gr = (q) => ({
        ...q,
        y0: 0,
        y1: f0,
        floorH: f0,
        hex: c.base,
        m: [
          { f: -1, b: M.WIN_SMALL, l: M.PLASTER, r: M.PLASTER },
          { f: -1, b: M.WIN_SMALL, l: M.PLASTER, r: M.PLASTER },
          { f: M.SHOPFRONT, b: M.WIN_SMALL, l: M.PLASTER, r: M.PLASTER },
        ],
      });
    return {
      c,
      F,
      fh,
      f0,
      H,
      s,
      st,
      A,
      B,
      S,
      wm,
      sheds: rng.f(0, 1),
      board: rng.chance(0.45),
      look: rng.pick(['rail', 'band', 'pier']),
      blk: rng.pick(['round', 'grid']),
      fac: FAR.PUNCHED,
      cap: 0.6,
      edge: { kind: rng.pick(['plain', 'plain', 'rail']), h: 0.8, mat: wm === M.TILE_SMALL ? M.PLASTER : wm },
      mass: [gr(A), A, S, ...(B ? [gr(B), B] : [])],
    };
  },
  (b, mb, lod, rng, P) => {
    const { c, F, fh, f0, H, A, B, S, look, s } = P,
      X = b.w / 2,
      Z = b.d / 2,
      R = (t) => rng.fork(t),
      ex = (S.x0 + S.x1) / 2,
      z1 = A.z1;
    site(b, mb, lod, {
      ex,
      ew: 2,
      kind: 'concrete',
      yards: [{ x0: -X, x1: X, z0: -Z, z1: A.z0, kind: A.z0 + Z > 6 ? 'grass' : 'gravel' }],
      maxDepth: 1.8,
    });
    shell(b, mb, P, lod);
    const out = Math.min(1.1, Z - z1 + 0.4);
    for (const [q, t] of [
      [A, 'a'],
      [B, 'b'],
    ]) {
      if (!q) continue;
      const W = q.x1 - q.x0,
        u = q.bay,
        r = R('w' + t);
      shopRow(mb, q.x0, q.x1, z1, f0, P, lod, R('s' + t), 0.4);
      mb.use(mixHex(c.wall, 0xc4c0b4, 0.4), M.CONCRETE).box(
        q.x0 + 0.02,
        f0 + 0.02,
        z1,
        q.x1 - 0.02,
        f0 + 0.2,
        z1 + out,
        'xXyYZ',
      );
      if (lod) continue;
      if (look === 'pier') {
        mb.use(mixHex(q.hex, 0xffffff, 0.35), M.PLASTER);
        for (let i = 0; i <= q.n; i++) {
          const x = clamp(q.x0 + i * u, q.x0 + 0.22, q.x1 - 0.22);
          mb.box(x - 0.2, f0 + 0.2, z1, x + 0.2, H, z1 + 0.24, 'xXZ');
        }
      } else if (look === 'band') {
        mb.use(mixHex(q.hex, 0xffffff, 0.35), M.PLASTER);
        for (let f = 1; f < F - 1; f++)
          mb.box(q.x0 + 0.02, f0 + f * fh - 0.12, z1, q.x1 - 0.02, f0 + f * fh + 0.08, z1 + 0.35, 'xXyYZ');
      }
      // every tenant changed something: old sashes, new windows, built-out boxes, cages, awnings
      for (let f = 0; f < F - 1; f++)
        for (let i = 0; i < q.n; i++) {
          const x = q.x0 + (i + 0.5) * u,
            y = f0 + f * fh,
            k = r.next(),
            j = r.next(),
            g = r.fork(f * 16 + i),
            w = Math.min(2.5, u - (look === 'pier' ? 1.25 : 0.9));
          if (k < 0.2 && look !== 'band')
            boxWin(
              mb,
              x - w / 2,
              y + 0.55,
              x + w / 2,
              y + 2.4,
              z1,
              0.5,
              g.pick([0xc3ccd2, 0xd9d5cb, 0x9fb4c4]),
              true,
              3,
            );
          else if (k < 0.45 && u > 3.3) {
            const v = Math.min(1.7, u - 1.75);
            windowGeo(mb, x + 0.12, y + 0.75, z1, v, 1.55, { kind: 'sash', hex: 0xf4f4f0, nx: 3 });
            shutterBox(mb, x + 0.12 - v / 2 - 0.62, y + 0.75, z1, 0.5, 1.5);
          } else {
            windowGeo(mb, x, y + 0.75, z1, w, 1.55, {
              hex: j < 0.5 ? c.frame : 0x7d6e60,
              grille: 0x7d8b9c,
              grilleH: 0.7,
              hood: j < 0.3 ? 'flat' : undefined,
            });
            if (j > 0.4 && j < 0.75) laundry(mb, x - w / 2, x + w / 2, y + 2.5, z1 + 0.5, g);
            else if (j > 0.88)
              awning(mb, x - w / 2 - 0.1, x + w / 2 + 0.1, y + 2.45, z1, {
                depth: 0.75,
                drop: 0.35,
                hex: g.pick([0x8fc6a8, 0x9cc7ea, 0xe5836a]),
                stripes: true,
              });
          }
          if (j < 0.45 && look !== 'band') acUnit(mb, x + 0.2, y + 0.13, z1, {});
        }
      const sx = t === 'a' ? (s > 0 ? q.x0 + 0.14 : q.x1 - 0.14) : s > 0 ? q.x1 - 0.14 : q.x0 + 0.14;
      bladeSigns(
        mb,
        sx,
        f0 + 0.5,
        Math.min(H - 0.3, f0 + 5.5),
        z1 + (look === 'pier' ? 0.24 : look === 'band' ? 0.36 : 0),
        { w: 0.65, group: 'old' },
        r,
      );
      onSide(mb, q, 'b', (l) => {
        acColumn(mb, l * 0.4, 0, f0 + 0.3, F - 1, fh, { skip: 0.1 }, r);
        pipeRun(mb, l * 0.85, 0.1, H, 0, { n: 2, shoe: true });
        gasBottles(mb, l * 0.15, 0, 3, 0);
      });
      roofClutter(
        mb,
        q.x0,
        q.z0,
        q.x1,
        q.z1 - 1.2,
        H,
        R('r' + t),
        { density: 0.65, house: false, hex: c.wall, max: 6 },
        0,
      );
    }
    // stair hall: door, mail boxes, wall of concrete blocks with openings on every landing
    const zs = S.z1;
    if (!lod) {
      door(mb, ex, 0, zs, 1.2, 2.15, { kind: 'metal', hex: 0x7d8b9c, lamp: true });
      mb.use(mixHex(c.wall, 0xc4c0b4, 0.4), M.CONCRETE).box(S.x0 + 0.02, 2.65, zs, S.x1 - 0.02, 2.8, zs + 0.95, 'yYZ');
      mb.sign('h', 96 + (b.seed % 16), ex, 3.1, zs + 0.03, 1.6, 0.4);
      const a = S.x0 + 0.35,
        e = S.x1 - 0.35,
        nx = 6,
        m = (e - a) / nx;
      for (let f = 1; f < F; f++) {
        const y = f0 + (f - 1) * fh + 0.35,
          ny = 6;
        mb.use(0x6f7d92, M.PLAIN).box(a, y, zs + 0.03, e, y + ny * m, zs + 0.03, 'Z');
        mb.use(0xdfdcd2, M.CONCRETE);
        for (let i = 0; i <= nx; i++)
          mb.box(a + i * m - 0.035, y - 0.035, zs + 0.03, a + i * m + 0.035, y + ny * m + 0.035, zs + 0.15, 'xXyYZ');
        for (let j = 0; j <= ny; j++)
          for (let i = 0; i < nx; i++)
            mb.box(
              a + i * m + 0.035,
              y + j * m - 0.035,
              zs + 0.03,
              a + (i + 1) * m - 0.035,
              y + j * m + 0.035,
              zs + 0.13,
              'yYZ',
            );
        if (P.blk === 'round') {
          for (let j = 0; j < ny; j++)
            for (let i = j % 2; i < nx; i += 2)
              mb.box(
                a + i * m + 0.035,
                y + j * m + 0.035,
                zs + 0.09,
                a + (i + 1) * m - 0.035,
                y + (j + 1) * m - 0.035,
                zs + 0.09,
                'Z',
              );
        }
      }
      waterTank(mb, ex, (S.z0 + zs) / 2, H + 2.3, { w: 1.7, h: 1.5, legs: 0.8, kind: b.seed % 2 ? 'round' : 'panel' });
    } else waterTank(mb, ex, (S.z0 + zs) / 2, H + 2.3, { w: 1.7, h: 1.5, legs: 0.8 }, 1);
    const Q = B && B.x1 - B.x0 > A.x1 - A.x0 ? B : A;
    if (P.board && Q.x1 - Q.x0 > 4.5)
      billboardFrame(
        mb,
        (Q.x0 + Q.x1) / 2,
        Q.z1 - 0.35,
        H,
        Math.min(8, Q.x1 - Q.x0 - 1),
        2.1,
        { legs: 1.1, group: 'old' },
        R('bb'),
        lod,
      );
    if (A.z0 + Z > 6.5) rear(mb, b, A.z0 - 0.6, lod, R('q'), false);
    else
      court(mb, -X + 0.4, X - 0.4, -Z + 0.5, Math.min(A.z0 - 0.7, -Z + 2.6), lod, R('q'), [
        'trash',
        'bikes',
        'pots',
        'none',
      ]);
  },
);

// ================================================================================================ 14 point block: two stacks of flats with corner balconies either side of a glazed core, car stacker beside it, penthouse under a floating roof
add(
  {
    id: 'res_mid_point',
    zh: '点式公寓与机械车库',
    zones: { RES_MID: 0.6, MIXED: 0.6, WATERFRONT: 0.8, COMMERCIAL: 0.06 },
    w: [13.5, 40],
    d: [14, 40],
    floors: [7, 14],
    floorH: 3,
    int: [0.25, 1],
  },
  (b, rng) => {
    const X = b.w / 2,
      Z = b.d / 2,
      st = steep(b),
      c = pal(rng, b, [6, 2.5, 2]),
      fh = b.floorH,
      F = Math.max(6, b.floors),
      s = rng.sign(),
      f0 = 4,
      H = f0 + (F - 1) * fh,
      bd = 1.35,
      sw = clamp(b.w * 0.24, 2.7, 10.2),
      tw = Math.min(b.w - sw - 2.3, 19),
      x0 = -X + 1.5,
      x1 = x0 + tw,
      fy = Math.max(st ? 3.7 : 1.5, rng.f(1.7, 3.2)) + clamp((b.d - 22) * 0.2, 0, 3),
      z1 = Z - fy,
      z0 = Math.max(-Z + 1, z1 - rng.f(12, 15)),
      kw = clamp(tw * 0.2, 1.9, 3),
      bias = rng.f(0.42, 0.58),
      xa = x0 + (tw - kw) * bias,
      xb = xa + kw,
      pent = rng.chance(0.6) ? 1 : 0,
      H1 = H - pent * fh,
      wr = rng.f(2.6, 4.2),
      core = rng.pick([c.accent, c.wall2, 0x9cc7ea, c.wall2]),
      rail = b.int > 0.5 ? rng.pick(['glass', 'glass', 'wall']) : rng.pick(['wall', 'glass']);
    const w = (a, e, o, hex) => {
        const n = Math.max(1, Math.round((e - a) / 3.6));
        return flip(s, {
          x0: a,
          x1: e,
          z0,
          z1,
          y0: f0,
          y1: H1,
          hex,
          bay: (e - a) / n,
          n,
          floorH: fh,
          m: [
            { f: c.tile, b: M.WIN_DOUBLE, l: M.WIN_DOUBLE, r: M.WIN_DOUBLE },
            { f: M.WIN_DOUBLE, b: M.WIN_DOUBLE, l: M.WIN_DOUBLE, r: M.WIN_DOUBLE },
            { f: railMat(rail), b: M.WIN_DOUBLE, l: M.WIN_DOUBLE, r: M.WIN_DOUBLE },
          ],
          ext: { f: bd },
        });
      },
      A = w(x0, xa, 'l', c.wall),
      B = w(xb, x1, 'r', c.wall),
      K = flip(s, {
        x0: xa,
        x1: xb,
        z0: z0 + 0.9,
        z1: z1 - 1.1,
        y0: 0,
        y1: H + 1.8,
        hex: core,
        bay: kw,
        floorH: fh,
        m: [{ f: M.WIN_LOFT, b: M.WIN_SMALL, l: M.METAL_PANEL, r: M.METAL_PANEL }],
      }),
      gr = (q) => ({
        ...q,
        y0: 0,
        y1: f0,
        floorH: f0,
        ext: 0,
        hex: c.base,
        m: [
          { f: -1, b: M.WIN_SMALL, l: M.STONE, r: M.STONE },
          { f: M.STORE_GLASS, b: M.WIN_SMALL, l: M.STONE, r: M.STONE },
        ],
      });
    const pn = (q, L) => ({
        ...q,
        x0: q.x0 + (L ? 1.3 : 0.01),
        x1: q.x1 - (L ? 0.01 : 1.3),
        z0: z0 + 1,
        z1: z1 - 1.7,
        y0: H1,
        y1: H,
        ext: 0,
        hex: mixHex(c.wall2, 0xffffff, 0.3),
        m: [{ f: M.CURTAIN_WARM, b: M.WIN_DOUBLE, l: M.WIN_DOUBLE, r: M.WIN_DOUBLE }],
      }),
      tops = pent ? [pn(A, s > 0), pn(B, s < 0)] : [],
      lv = b.d - fy < 7 ? 2 : rng.i(2, 4),
      strip2 = flip(s, { x0: x1 + 0.5, x1: X - 0.3 });
    return {
      c,
      F,
      fh,
      f0,
      H,
      H1,
      s,
      st,
      A,
      B,
      K,
      tops,
      pent,
      bd,
      wr,
      rail,
      uw: 3.6,
      life: 0.3,
      core,
      side: strip2,
      lv,
      fk: rng.pick(['hedge', 'metal', 'stone']),
      roofed: rng.chance(0.7),
      cap: 0.7,
      edge: { kind: rng.pick(['plain', 'coping', 'rail']), h: 0.8 },
      mass: [gr(A), gr(B), A, B, K, ...tops],
    };
  },
  (b, mb, lod, rng, P) => {
    const { c, F, fh, f0, H, H1, A, B, K, tops, bd, s, side } = P,
      X = b.w / 2,
      Z = b.d / 2,
      R = (t) => rng.fork(t),
      ex = (K.x0 + K.x1) / 2,
      z1 = A.z1,
      L = site(b, mb, lod, {
        ex,
        ew: 2.6,
        kind: 'stone',
        hex: 0xdedad0,
        yards: [
          {
            x0: Math.max(-X, side.x0 - (s < 0 ? 0.3 : 0)),
            x1: Math.min(X, side.x1 + (s > 0 ? 0.3 : 0)),
            z0: -Z,
            z1: Z,
            kind: 'asphalt',
          },
          { x0: -X, x1: X, z0: -Z, z1: A.z0, kind: 'grass' },
        ],
        fk: P.fk,
        fh: 1.1,
        sides: s > 0 ? 'bl' : 'rb',
        maxDepth: 1.9,
      });
    shell(
      b,
      mb,
      lod ? { ...P, mass: P.mass.map((m) => (m === A || m === B ? { ...m, ext1: { f: bd }, m: [0, m.m[2]] } : m)) } : P,
      lod,
    );
    const LL = s > 0 ? A : B,
      RR = s > 0 ? B : A,
      n = Math.round((H1 - f0) / fh);
    if (lod) {
      for (const q of [LL, RR]) mb.use(c.bal, M.PLAIN).box(q.x0, f0, z1, q.x1, f0, z1 + bd, 'y');
      for (const [x, e] of [
        [LL.x0, -1],
        [RR.x1, 1],
      ]) {
        const a = Math.min(x, x + e * bd),
          d = Math.max(x, x + e * bd),
          z0 = z1 - P.wr,
          w = e > 0 ? [d, z1 + bd, d, z0] : [a, z0, a, z1 + bd];
        mb.facade(a, z1 + bd, d, z1 + bd, f0, H1, M.BALCONY_RAIL, bd, fh, c.bal);
        mb.facade(...w, f0, H1, M.BALCONY_RAIL, 3, fh, c.bal);
        mb.use(c.bal, M.PLASTER).box(a, f0, z0, d, H1, z1 + bd, 'zyY');
      } /* the ends of the balconies round the corner */
    } else {
      const pl = [
          [LL.x0, z1 - P.wr],
          [LL.x0, z1],
          [LL.x1 - 0.35, z1],
        ],
        pr = [
          [RR.x0 + 0.35, z1],
          [RR.x1, z1],
          [RR.x1, z1 - P.wr],
        ],
        r = R('b');
      for (const q of [LL, RR]) slideDoors(mb, q.x0, q.x1, z1, f0 + 0.03, n, q.n, P);
      for (let i = 0; i < n; i++) {
        const y = f0 + 0.03 + i * fh;
        for (const [p, q, e] of [
          [pl, LL, 1],
          [pr, RR, -1],
        ]) {
          wrapBalcony(mb, p, y, bd, P, 0);
          if (i < 7) {
            const k = r.next(),
              x = e > 0 ? q.x0 + 0.5 : q.x1 - 0.5;
            if (k < 0.3) planterPot(mb, x - e * 0.9, y, z1 + 0.75, 0.2, r.fork(i));
            else if (k < 0.5)
              acUnit(mb, q.n > 1 ? q.x0 + q.bay : e > 0 ? q.x0 + 0.5 : q.x1 - 0.5, y, z1 + 0.06, {
                foot: true,
                w: 0.7,
              });
            else if (k < 0.68) laundry(mb, (q.x0 + q.x1) / 2 - 1, (q.x0 + q.x1) / 2 + 1, y + 2, z1 + 0.95, r.fork(i));
          }
        }
      }
      mb.use(P.core, M.METAL_PANEL);
      for (const x of [K.x0 + 0.02, K.x1 - 0.14]) mb.box(x, f0 + 0.02, K.z1, x + 0.12, H + 1.75, K.z1 + 0.5, 'XxyYZ');
    }
    // lobby floor: glazed on both sides of the door, stone piers
    if (!lod) {
      for (const q of [LL, RR]) {
        const W = q.x1 - q.x0,
          m = Math.max(1, Math.round(W / 3));
        mb.use(c.base, M.STONE).box(q.x0, 3.1, z1, q.x1, f0, z1, 'Z');
        for (let i = 0; i < m; i++) {
          const a = q.x0 + (i * W) / m,
            e = a + W / m;
          mb.use(c.base, M.STONE).box(a, 0, z1, a + 0.35, 3.1, z1, 'Z');
          mb.box(e - 0.35, 0, z1, e, 3.1, z1, 'Z');
          mb.box(a + 0.35, 0, z1, e - 0.35, 0.3, z1, 'Z');
          hollow(mb, a + 0.35, 0.3, z1 - 0.3, e - 0.35, 3.1, z1, 'xXyY');
          sash(mb, a + 0.35, 0.3, e - 0.35, 3.1, z1 - 0.3, { nx: 2, ny: 1, hex: 0x55657e, glass: 'store' });
        }
      }
    }
    entrance(
      mb,
      ex,
      0,
      K.z1,
      { kind: 'apartment', w: K.x1 - K.x0 - 1.02, h: 2.5, depth: 1.8, accent: c.accent, wall: c.wall2, plants: false },
      R('e'),
      lod,
    );
    if (!lod) {
      mb.use(0xe3e6e6, M.CONCRETE).box(K.x0 + 0.01, 3.25, K.z1, K.x1 - 0.01, 3.5, z1 + 0.9, 'xXyYZ');
    }
    // penthouse with a thin roof on posts
    if (tops.length) {
      const a = LL.x0 + 0.35,
        e = RR.x1 - 0.35,
        zf = z1 - 0.35,
        y = H;
      if (P.roofed) {
        mb.use(0xf4f2ec, M.PLASTER);
        for (const q of [
          [a, K.x0],
          [K.x1, e],
        ]) {
          mb.box(q[0], y + 0.82, A.z0 + 0.6, q[1], y + 1.02, zf, q[0] === a ? 'xyYzZ' : 'XyYzZ');
          if (!lod)
            for (const x of [q[0] + 0.25, q[1] - 0.25])
              mb.cbox(x, H1 + 0.1, zf - 0.3, 0.14, H + 0.72 - H1, 0.14, 'xXzZ');
        }
      } else
        for (const q of tops)
          roofClutter(
            mb,
            q.x0,
            q.z0,
            q.x1,
            q.z1,
            H,
            R('r' + (q.x0 > 0)),
            { density: 0.3, house: false, hex: c.wall, max: 3 },
            lod,
          );
      if (!lod)
        for (const q of tops)
          planter(mb, (q.x0 + q.x1) / 2, H1, z1 - 0.8, Math.min(2, q.x1 - q.x0 - 1), R('pl' + (q.x0 > 0)));
    } else
      for (const q of [LL, RR])
        roofClutter(
          mb,
          q.x0,
          q.z0,
          q.x1,
          q.z1,
          H,
          R('r' + (q.x0 > 0)),
          { density: 0.4, house: false, hex: c.wall, solar: b.int > 0.7, max: 4 },
          lod,
        );
    if (!lod) {
      antenna(mb, ex, (K.z0 + K.z1) / 2, H + 1.8, { kind: 'whip' });
      for (const q of [LL, RR])
        onSide(mb, q, 'b', (l) => {
          acColumn(mb, l * 0.5, 0, f0 + 0.4, 5, fh, {}, R('a' + q.x0));
          pipeRun(mb, 0.4, 0.1, H1, 0, { shoe: true });
        });
    }
    // side strip: car stacker at the back, drive in front
    const w = side.x1 - side.x0;
    if (w > 2.4) carStacker(mb, side.x0, side.x1, -Z + 0.8, P.lv, lod, R('cs'));
    if (Z - (-Z + 6.1) > 9 && w > 2.4 && !P.st)
      parkedCars(mb, side.x0, side.x1, -Z + 6.9, 0, { fill: 0.5, w: 2.45 }, R('cp'), lod);
    for (const q of [LL, RR])
      for (const [a, e] of free(q.x0 - 0.6, q.x1, [...L.gates, [K.x0, K.x1]]))
        court(mb, a, e, z1 + 0.5, Z - 0.3, lod, R('y' + q.x0 + a), ['bed', 'tree', 'bed', 'bench']);
    rear(mb, { ...b, w: b.w }, -Z, lod, R('q'), false);
  },
);
archetypes.forEach(fitHouse); // far boxes and the colours of the simpler levels follow the mesh
