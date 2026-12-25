// Toll gates, parking areas and roadside equipment of the expressways. The layer src/layers/tollgates.js draws them straight into the tile, because names,
// slopes and widths differ from place to place. Local frame: origin on the road surface, +z = direction of travel, +x = left of it, so drivers look at faces
// that point to -z (use facing()). Lane signs hang at least 4.75 m above the road, the lanes themselves stay empty from the ground up.
import { M } from '../../core/matids.js';
import { cell, canWrite, placeIndex, wordIndex } from '../../core/roadsignatlas.js';
import { print, letters, plate, board } from './signs3d.js';

const WHITE = 0xf4f3ee,
  PALE = 0xe3e9ec,
  STEEL = 0xc3ced7,
  DARK = 0x6d7b8d,
  INK = 0x3f4a62,
  YEL = 0xf4c63d,
  RED = 0xe5522f,
  TEAL = 0x4f9fb0,
  KERB = 0xdde2e5,
  WARM = 0xfff0d0,
  COOL = 0xeaf4fb,
  GO = 0x58e08a;
const FOOT = -0.45; // everything reaches this far below the road surface: slopes and cross falls never open a gap
const HANG = 4.78,
  UNDER = 5.25; // lowest edge of what hangs over a lane, underside of the roof
const lit = (mb, hex, p = 90) => mb.use(hex, M.EMISSIVE, p);
/** Runs fn in a frame whose +z looks at the approaching drivers and whose +x is their right hand. */
export const facing = (mb, x, y, z, fn) => {
  mb.push().translate(x, y, z).rotateY(Math.PI);
  fn();
  mb.pop();
};
const SHAPE = (mb, pts, z) => {
  for (let i = 2; i < pts.length; i++) mb.tri([...pts[0], z], [...pts[i - 1], z], [...pts[i], z]);
};

/** Drum in front of an island, black and yellow. z0 = where the island begins, the drum stands before it. */
function cushion(mb, lod, x, z0, r = 0.4) {
  const z = z0 - r - 0.06;
  if (lod) {
    mb.use(0xe0b84a).cyl(x, FOOT, z, r, 0.95 - FOOT, 5);
    return;
  }
  mb.use(YEL)
    .cyl(x, FOOT, z, r, 0.32 - FOOT, 14, { cap: false })
    .use(INK)
    .cyl(x, 0.32, z, r, 0.22, 14, { cap: false })
    .use(YEL)
    .cyl(x, 0.54, z, r, 0.4, 14);
  lit(mb, 0xffa93a, 150).cyl(x, 0.94, z, 0.075, 0.13, 8);
}
/** Raised kerb between x0 and x1 from z0 to z1 with a striped nose. */
function island(mb, lod, x0, x1, z0, z1) {
  mb.use(KERB, M.CONCRETE).box(x0, FOOT, z0, x1, 0.2, z1, lod ? 'xXYz' : 'xXYzZ');
  if (lod) return;
  const n = 4,
    w = (x1 - x0 - 0.06) / n;
  for (let i = 0; i < n; i++)
    mb.use(i % 2 ? INK : YEL).box(
      x0 + 0.03 + i * w,
      0.02,
      z0 - 0.03,
      x0 + 0.03 + (i + 1) * w,
      0.17,
      z0,
      (i ? '' : 'x') + (i < n - 1 ? '' : 'X') + 'yYz',
    );
}
/** Cabin of the toll keeper. side: where the traffic passes, seen from the cabin (1 = +x). y0 = floor. */
export function booth(mb, lod, x0, x1, z0, z1, y0, side, { base = y0 } = {}) {
  const y1 = y0 + 1.0,
    y2 = y0 + 2.05,
    y3 = y0 + 2.4,
    t = 0.05;
  mb.use(0xf1ede2, M.METAL_PANEL).box(x0, base, z0, x1, y1, z1, 'xXzZ');
  if (lod) {
    lit(mb, 0xcfe6f0, 70).box(x0, y1, z0, x1, y2, z1, 'xXzZ');
    mb.use(TEAL).box(x0 - 0.1, y2, z0 - 0.1, x1 + 0.1, y3, z1 + 0.1);
    return;
  }
  mb.use(TEAL).box(x0 - 0.025, y0 + 0.62, z0 - 0.025, x1 + 0.025, y0 + 0.76, z1 + 0.025, 'xXyYzZ'); // waist band
  lit(mb, 0xcfe6f0, 70).box(x0 + t, y1, z0 + t, x1 - t, y2, z1 - t, 'xXzZ');
  mb.use(KERB).box(x0 - 0.03, y1, z0 - 0.03, x1 + 0.03, y1 + 0.06, z1 + 0.03, 'xXyYzZ'); // panes behind the frame, sill
  mb.use(WHITE);
  for (const x of [x0, x1 - 0.08])
    for (const z of [z0, z1 - 0.08]) mb.box(x, y1 + 0.06, z, x + 0.08, y2, z + 0.08, 'xXzZ');
  const c = (z0 + z1) / 2;
  for (const [x, a] of [
    [x0, 0],
    [x1 - 0.06, 0],
  ])
    mb.box(x, y1 + 0.06, c - 0.04, x + 0.06, y2, c + 0.04, 'xXzZ');
  mb.use(WHITE)
    .box(x0, y2, z0, x1, y3 - 0.16, z1, 'xXzZ')
    .use(TEAL)
    .box(x0 - 0.12, y3 - 0.16, z0 - 0.16, x1 + 0.12, y3, z1 + 0.16);
  mb.use(PALE).cbox((x0 + x1) / 2, y3, c + 0.35, 0.62, 0.34, 0.5, 'xXYzZ'); // eaves, air conditioner
  const xs = side > 0 ? x1 : x0;
  mb.use(STEEL).box(
    side > 0 ? xs + 0.03 : xs - 0.2,
    y1 + 0.07,
    c - 0.62,
    side > 0 ? xs + 0.2 : xs - 0.03,
    y1 + 0.12,
    c - 0.1,
  ); // tray in front of the window
}
/** Lane sign over the carriageway: ETC, green arrow. (cx, z): middle of the lane, front plane. */
function laneSign(mb, lod, cx, z, ok = true) {
  facing(mb, cx, 0, z, () => {
    const f = board(mb, lod, -0.42, HANG, 1.75, 0.78, 0.06, 0, 0.045);
    letters(mb, 'ETC', -0.42, HANG + 0.39, 0.5, f);
    mb.use(0x46546e).box(0.52, HANG, -0.03, 1.3, HANG + 0.78, 0.06, lod ? 'xXyYz' : 'xXyYzZ');
    if (lod) {
      lit(mb, ok ? GO : RED, 170).quad(
        [0.66, HANG + 0.14, 0.18],
        [1.16, HANG + 0.14, 0.18],
        [1.16, HANG + 0.64, 0.18],
        [0.66, HANG + 0.64, 0.18],
      );
      return;
    }
    lit(mb, ok ? GO : RED, 170);
    SHAPE(
      mb,
      [
        [0.91, HANG + 0.1],
        [1.18, HANG + 0.38],
        [0.64, HANG + 0.38],
      ],
      0.085,
    );
    SHAPE(
      mb,
      [
        [0.83, HANG + 0.38],
        [0.99, HANG + 0.38],
        [0.99, HANG + 0.68],
        [0.83, HANG + 0.68],
      ],
      0.085,
    );
  });
}
/** Name board on the edge of the roof. name: { line, place, text, entry }. Characters that the atlas does not have yet are replaced by the toll pictogram. */
function nameBoard(mb, lod, cx, y, z, name, W = 5.2) {
  const H = 1.12;
  facing(mb, cx, y, z, () => {
    const f = board(mb, lod, 0, 0, W, H, 0.12, 1, 0.055);
    let x = -W / 2 + 0.62;
    const cy = H / 2,
      sh = name.line && cell.shield(name.line);
    if (sh) {
      print(mb, sh, x, cy, 0.82, 0.82, f);
      x += 0.62;
    }
    const tail = name.entry ? 1.5 : 0.95,
      free = W / 2 - x - tail - 0.08,
      pi = name.place ? placeIndex(name.place) : -1,
      w = Math.min(free, 2.5);
    if (pi >= 0) print(mb, cell.place(pi, true), x + free / 2, cy, w, w * 0.375, f);
    else if (canWrite(name.text)) {
      const s = Math.min(0.56, free / [...name.text].length / 1.02);
      letters(mb, name.text, x + free / 2, cy, s, f);
    }
    if (name.entry) print(mb, cell.word(wordIndex('入口 IN')), W / 2 - 0.84, cy, 1.4, 0.35, f);
    else print(mb, cell.sign('toll'), W / 2 - 0.58, cy, 0.8, 0.8, f);
  });
  if (!lod) {
    mb.use(DARK);
    for (const s of [-0.36, 0.36]) mb.beam([cx + s * W, y + 0.75, z - 0.02], [cx + s * W, y - 0.02, z + 0.7], 0.06);
  }
}
/** Flat roof with a light fascia and a coloured band below it. */
function roof(mb, lod, x0, x1, z0, z1, y) {
  if (lod === 2) {
    mb.use(WHITE).box(x0, y, z0, x1, y + 0.5, z1, 'xXyYzZ');
    return;
  }
  mb.use(TEAL)
    .box(x0 + 0.12, y, z0 + 0.12, x1 - 0.12, y + 0.14, z1 - 0.12, 'xXyzZ')
    .use(WHITE, M.METAL_PANEL)
    .box(x0, y + 0.14, z0, x1, y + 0.5, z1, lod ? 'xXYzZ' : 'xXyzZ');
  if (lod) return;
  mb.use(PALE, M.ROOF_FLAT)
    .box(x0 + 0.14, y + 0.44, z0 + 0.14, x1 - 0.14, y + 0.44, z1 - 0.14, 'Y')
    .use(WHITE); // roof skin inside a low rim
  for (const [a, b, c, d, f] of [
    [x0, z0, x1, z0 + 0.14, 'YZ'],
    [x0, z1 - 0.14, x1, z1, 'Yz'],
    [x0, z0 + 0.14, x0 + 0.14, z1 - 0.14, 'YX'],
    [x1 - 0.14, z0 + 0.14, x1, z1 - 0.14, 'Yx'],
  ])
    mb.box(a, y + 0.44, b, c, y + 0.5, d, f);
}
const POST = (mb, lod, x, z, y1, r = 0.1, y0 = FOOT) => {
  mb.use(STEEL).box(x - r, y0, z - r, x + r, y1, z + r, 'xXzZ');
  if (!lod) mb.use(YEL).box(x - r - 0.025, 0.55, z - r - 0.025, x + r + 0.025, 1.15, z + r + 0.025, 'xXyYzZ');
};
const strips = (mb, lod, xs, z0, z1, y) => {
  if (lod > 1) return;
  lit(mb, COOL, 120);
  for (const x of xs) mb.box(x - 0.13, y - 0.07, z0, x + 0.13, y - 0.001, z1, lod ? 'y' : 'xXyzZ');
}; // light tubes below the roof
/** Antenna and camera that read the cars, hanging from the roof over a lane. */
const reader = (mb, lod, x, z) => {
  if (lod) return;
  mb.use(PALE)
    .box(x - 0.3, HANG + 0.12, z - 0.18, x + 0.3, HANG + 0.26, z + 0.18)
    .use(DARK)
    .box(x - 0.04, HANG + 0.26, z - 0.04, x + 0.04, UNDER, z + 0.04, 'xXzZ');
};
/** Barrier arm, standing open beside the lane. dir: side to which it leans away from the lane. */
function arm(mb, lod, x, z, dir) {
  if (lod) return;
  mb.use(YEL).box(x - 0.13, 0.2, z - 0.17, x + 0.13, 1.12, z + 0.17, 'xXYzZ');
  const L = 3.0,
    k = Math.sin(0.12) * dir,
    n = 6;
  for (let i = 0; i < n; i++) {
    const a = 0.95 + (i * L) / n,
      b = 0.95 + ((i + 1) * L) / n;
    mb.use(i % 2 ? WHITE : RED).beam(
      [x + k * (a - 0.95), a, z - 0.21],
      [x + k * (b - 0.95), b, z - 0.21],
      0.07,
      0.05,
      i === n - 1,
    );
  }
}

/** Gate of an entrance ramp: one lane, w = width of the ramp, half = free half width of its lane. */
export function rampGate(mb, lod, name, { w = 6, half = 1.75 } = {}) {
  const h = w / 2,
    i0 = half + 0.14,
    i1 = h - 0.08,
    X = h + 0.9,
    Z = 3.4,
    pc = h - 0.3;
  roof(mb, lod, -X, X, -Z, Z, UNDER);
  for (const s of [1, -1])
    for (const z of lod === 2 ? [0] : [-2.5, 2.5])
      POST(mb, lod, s * pc, z, UNDER, lod === 2 ? 0.16 : 0.1, lod === 2 ? -0.8 : 0.1);
  if (lod === 2) {
    mb.use(0x2f8f6a).box(-2.4, UNDER + 0.52, -Z - 0.1, 2.4, UNDER + 1.5, -Z + 0.1, 'xXYzZ');
    return;
  }
  island(mb, lod, -i1, -i0, -4.6, 4.2);
  island(mb, lod, i0, i1, -4.0, 3.6);
  cushion(mb, lod, -(i0 + i1) / 2, -4.63);
  cushion(mb, lod, (i0 + i1) / 2, -4.03, 0.36);
  booth(mb, lod, -i1 + 0.03, -i0 - 0.12, -1.25, 1.05, 0.35, 1, { base: 0.1 });
  strips(mb, lod, [-1.5, 1.5], -2.6, 2.6, UNDER);
  laneSign(mb, lod, 0, -Z - 0.02);
  nameBoard(mb, lod, 0, UNDER + 0.56, -Z + 0.02, name);
  reader(mb, lod, 0, -1.2);
  arm(mb, lod, i0 + 0.3, 1.9, 1);
  if (lod) return;
  mb.use(PALE)
    .box(i0 + 0.12, 0.1, -1.0, i0 + 0.42, 1.45, -0.6, 'xXYzZ')
    .use(INK)
    .box(i0 + 0.1, 1.0, -0.93, i0 + 0.12, 1.3, -0.67, 'xyYzZ')
    .use(STEEL)
    .box(i0 + 0.12, 0.1, -3.1, i0 + 0.24, 1.7, -2.98, 'xXYzZ')
    .box(-i0 - 0.24, 0.1, -3.1, -i0 - 0.12, 1.7, -2.98, 'xXYzZ'); // ticket machine, light barrier
  lit(mb, GO, 170).box(-i0 - 0.34, 2.05, -3.34, -i0 - 0.12, 2.27, -3.3, 'xXyYz');
  mb.use(INK).box(-i0 - 0.4, 1.7, -3.3, -i0 - 0.06, 2.33, -3.12);
}
/** Lanes and islands beside a carriageway of half width h where the deck is 9.45 m wider (generator stage 82): lanes for payment by hand, [from, to] of the islands. */
export const plazaPlan = (h) => ({
  lanes: [h + 2.25, h + 7.23],
  islands: [
    [h - 1.09, h + 0.51],
    [h + 3.99, h + 5.49],
  ],
  kerb: [h + 8.95, h + 9.37],
});
/** Sign of a lane with a cabin: toll pictogram, "slow", red cross or green arrow. */
function cashSign(mb, lod, cx, z) {
  facing(mb, cx, 0, z, () => {
    const f = board(mb, lod, 0, HANG, 2.5, 0.86, 0.06, 1, 0.045);
    print(mb, cell.sign('toll'), -0.82, HANG + 0.43, 0.68, 0.68, f);
    print(mb, cell.word(wordIndex('慢行 SLOW')), 0.36, HANG + 0.43, 1.5, 0.375, f);
  });
}
/** Arm across a lane that waits for the money. x0 post, x1 end. */
function closed(mb, lod, x0, x1, z) {
  if (lod) return;
  mb.use(YEL).box(x0 - 0.13, 0.2, z - 0.17, x0 + 0.13, 1.12, z + 0.17, 'xXYzZ');
  const n = 6,
    d = (x1 - x0) / n;
  for (let i = 0; i < n; i++)
    mb.use(i % 2 ? WHITE : RED).box(
      x0 + i * d,
      0.92,
      z - 0.26,
      x0 + (i + 1) * d,
      1.02,
      z - 0.2,
      'yYzZ' + (i === n - 1 ? (d > 0 ? 'X' : 'x') : ''),
    );
}
/** One carriageway of a barrier on the main line. lanes: middles of the lanes, gap: clear width between the two carriageways on the right side, plaza: with lanes for payment by hand on the left. */
export function mainGate(
  mb,
  lod,
  name,
  { w = 9.5, lanes = [1.75, -1.75], half = 1.75, gap = 3.2, plaza = false } = {},
) {
  const h = w / 2,
    edge = Math.max(...lanes) + half,
    mid = h + gap / 2,
    B = plaza && plazaPlan(h),
    X0 = -mid + 0.08,
    X1 = B ? B.kerb[1] + 0.9 : h + 1.0,
    Z = 6,
    U = 5.7,
    pl = (edge + h) / 2 - 0.02,
    pr = -mid + 0.42,
    zs = lod === 2 ? [0] : [-4.6, 0, 4.6],
    feet = B ? [...B.islands.map((q) => (q[0] + q[1]) / 2), (B.kerb[0] + B.kerb[1]) / 2] : [pl];
  roof(mb, lod, X0, X1, -Z, Z, U);
  for (const z of zs) {
    for (const x of feet) if (!B || z || lod === 2 || x > B.kerb[0]) POST(mb, lod, x, z, U, 0.13);
    mb.use(STEEL).box(pr - 0.13, -0.25, z - 0.13, pr + 0.13, U, z + 0.13, 'xXzZ');
  }
  if (lod === 2) {
    mb.use(0x2f8f6a).box(-3, U + 0.52, -Z - 0.1, 3, U + 1.6, -Z + 0.1, 'xXYzZ');
    return;
  }
  // platform between the carriageways with the cabin, its floor above the parapet kerbs
  mb.use(KERB, M.CONCRETE)
    .box(-mid + 0.04, -0.2, -7.5, -h - 0.62, -0.02, 7.5, 'xXyYzZ')
    .use(DARK);
  for (const z of [-5, 0, 5]) mb.box(-mid + 0.04, -0.6, z - 0.2, -h - 0.5, -0.2, z + 0.2, 'xXyzZ');
  booth(mb, lod, -mid + 0.1, -h - 0.7, 1.0, 3.6, 0.5, 1, { base: -0.02 });
  const hang = (x) => {
    if (lod) return;
    mb.use(DARK);
    for (const d of [-0.55, 0.55])
      mb.box(x + d - 0.04, HANG + 0.78, -Z + 0.05, x + d + 0.04, U + 0.14, -Z + 0.11, 'xXzZ');
  };
  if (B) {
    for (const [a, b] of B.islands) {
      island(mb, lod, a, b, -11, 9);
      cushion(mb, lod, (a + b) / 2, -11.03, 0.5);
      booth(mb, lod, a + 0.2, b - 0.2, -1.4, 1.2, 0.35, 1, { base: 0.1 });
      if (!lod) {
        mb.use(PALE).box((a + b) / 2 - 0.3, 0.1, 5.4, (a + b) / 2 + 0.3, 1.5, 6.2, 'xXYzZ');
        closed(mb, lod, b - 0.22, b + 2.5, 2.6);
        for (const z of [-9.6, -8.2, -6.8]) mb.use(YEL).cyl((a + b) / 2, 0.1, z, 0.06, 0.85, 7);
      }
    }
    mb.use(KERB, M.CONCRETE).box(B.kerb[0], FOOT, -7, B.kerb[1], 0.2, 7, lod ? 'xYz' : 'xXYzZ');
    for (const x of B.lanes) {
      cashSign(mb, lod, x, -Z - 0.02);
      hang(x);
    }
  } else {
    island(mb, lod, edge + 0.14, h - 0.08, -6.6, 6.2);
    cushion(mb, lod, (edge + h) / 2 + 0.03, -6.63);
    if (!lod)
      mb.use(PALE)
        .box(edge + 0.3, 0.1, 1.6, edge + 0.75, 1.75, 2.5, 'xXYzZ')
        .use(TEAL)
        .box(edge + 0.28, 1.2, 1.7, edge + 0.3, 1.5, 2.4, 'xyYzZ');
  }
  strips(mb, lod, B ? [...lanes, ...B.lanes] : lanes, -4.8, 4.8, U);
  for (const x of lanes) {
    laneSign(mb, lod, x, -Z - 0.02);
    hang(x);
    reader(mb, lod, x, -2);
    if (!lod) mb.use(DARK).box(x - 0.04, UNDER, -2.04, x + 0.04, U, -1.96, 'xXzZ');
  }
  nameBoard(mb, lod, B ? (X0 + X1) / 2 : 0, U + 0.56, -Z + 0.02, name, 6.2);
}

// ------------------------------------------------------------------------------------------------ equipment along the road. Origin at the foot on the shoulder, road on the side `inw` (1 = towards +x)
/** Pictogram of a telephone receiver, r = half its length, 25 mm in front of z. */
function handset(mb, x, y, z, r) {
  facing(mb, x, y, z, () => {
    mb.rotateZ(0.42).use(0x3f9a6a);
    const q = (a, b, c, d) => mb.quad([a, b, 0.025], [c, b, 0.025], [c, d, 0.025], [a, d, 0.025]);
    q(-r, 0.12 * r, r, 0.52 * r);
    q(-r, -0.45 * r, -0.36 * r, 0.12 * r);
    q(0.36 * r, -0.45 * r, r, 0.12 * r);
  });
}
/** Emergency telephone: green cabinet with a handset on it, a lamp and a plate that can be read from far. */
export function phone(mb, lod) {
  if (lod) return;
  mb.use(STEEL)
    .box(-0.05, FOOT, -0.05, 0.05, 2.75, 0.05, 'xXYzZ')
    .use(0x3f9a6a)
    .box(-0.17, 0.75, -0.21, 0.17, 1.55, -0.05, 'xXyYzZ')
    .use(WHITE)
    .box(-0.13, 1.0, -0.235, 0.13, 1.45, -0.21, 'xXyYz');
  handset(mb, 0, 1.225, -0.235, 0.115);
  mb.use(0x3f9a6a).box(-0.3, 2.0, -0.1, 0.3, 2.6, -0.05, 'xXyYzZ');
  lit(mb, 0xf6fbf4, 110).box(-0.24, 2.06, -0.13, 0.24, 2.54, -0.1, 'xXyYz');
  handset(mb, 0, 2.3, -0.13, 0.2);
  lit(mb, 0xff6a4a, 170).cyl(0, 2.75, 0, 0.07, 0.14, 7);
}
/** Reflector post at the foot of the parapet, amber on the right side of the road and white on the left. */
export function delineator(mb, x, z, left) {
  mb.use(WHITE).box(x - 0.025, FOOT, z - 0.03, x + 0.025, 0.82, z + 0.03, 'xXYzZ');
  lit(mb, left ? 0xf4f8fb : 0xffb347, 60).box(x - 0.045, 0.62, z - 0.065, x + 0.045, 0.76, z - 0.03, 'xXyYz');
}
/** Mast with two traffic cameras. inw: direction of the road. */
export function camera(mb, lod, inw) {
  mb.use(STEEL).cyl(0, FOOT, 0, 0.09, 8.2 - FOOT, lod ? 4 : 8, { r1: 0.065 });
  if (lod) return;
  mb.box(inw > 0 ? 0.05 : -0.75, 7.75, -0.035, inw > 0 ? 0.75 : -0.05, 7.82, 0.035, 'xXyYzZ')
    .use(PALE)
    .box(inw * 0.55 - 0.1, 7.5, -0.36, inw * 0.55 + 0.1, 7.7, 0.16)
    .use(INK)
    .box(inw * 0.55 - 0.07, 7.53, -0.385, inw * 0.55 + 0.07, 7.67, -0.36, 'xXyYz');
  mb.use(PALE)
    .cyl(inw * 0.72, 7.5, 0, 0.1, 0.25, 8)
    .use(INK)
    .sphere(inw * 0.72, 7.47, 0, 0.1, 8, 5)
    .use(PALE)
    .box(-0.16, 1.3, 0.1, 0.16, 1.95, 0.34, 'xXyYzZ');
}
/** Message board on a mast at the left shoulder, reaching over the first lane. o: { text: characters of the sign atlas, num: kilometres, speed }: name in print, numbers as light bars. inw as above. */
export function messageBoard(mb, lod, o, inw) {
  const W = 3.7,
    H = 1.75,
    y0 = 5.35,
    cx = inw * (0.55 + W / 2);
  mb.use(STEEL).cyl(0, FOOT, 0, 0.17, y0 + H + 0.2 - FOOT, lod ? 5 : 10, { r1: 0.13 });
  for (const y of lod ? [y0 + H * 0.5] : [y0 + 0.35, y0 + H - 0.4])
    mb.box(inw > 0 ? 0.1 : cx - W * 0.3, y, 0.0, inw > 0 ? cx + W * 0.3 : -0.1, y + 0.13, 0.13, 'xXyYzZ');
  mb.use(0x55627a).box(cx - W / 2, y0, -0.42, cx + W / 2, y0 + H, 0, 'xXyYzZ');
  if (!lod) mb.use(0x46546e).box(cx - W / 2 - 0.06, y0 + H, -0.62, cx + W / 2 + 0.06, y0 + H + 0.07, 0.04);
  facing(mb, cx, y0, -0.42, () => {
    const z = lod ? 0.12 : 0.03,
      q = z + (lod ? 0.12 : 0.025),
      amber = 0xffac30;
    mb.use(0x3a4660).quad(
      [-W / 2 + 0.12, 0.12, z],
      [W / 2 - 0.12, 0.12, z],
      [W / 2 - 0.12, H - 0.12, z],
      [-W / 2 + 0.12, H - 0.12, z],
    );
    if (canWrite(o.text)) {
      const n = [...o.text].length,
        a = Math.min(0.62, (W - 1.7) / n);
      letters(mb, o.text, -0.62, H - 0.5, a, q);
    }
    lit(mb, amber, 170);
    const s = String(o.num),
      w = 0.4;
    let x = -0.62 - ((s.length + 1.3) * w) / 2;
    for (const ch of s) {
      segments(mb, +ch, x, 0.22, w * 0.66, 0.56, q);
      x += w;
    }
    mb.quad([x + 0.06, 0.24, q], [x + 0.13, 0.24, q], [x + 0.13, 0.62, q], [x + 0.06, 0.62, q]);
    mb.quad([x + 0.13, 0.36, q], [x + 0.36, 0.24, q], [x + 0.36, 0.34, q], [x + 0.13, 0.48, q]); // k, m follow as strokes
    for (const u of [0.46, 0.62, 0.78])
      mb.quad([x + u, 0.24, q], [x + u + 0.06, 0.24, q], [x + u + 0.06, 0.52, q], [x + u, 0.52, q]);
    mb.quad([x + 0.46, 0.52, q], [x + 0.84, 0.52, q], [x + 0.84, 0.58, q], [x + 0.46, 0.58, q]);
    lit(mb, 0xff4a3a, 170);
    const cx2 = 1.18,
      cy = H / 2,
      R1 = 0.56,
      R0 = 0.45,
      N = lod ? 10 : 20;
    for (let i = 0; i < N; i++) {
      const a = (i / N) * Math.PI * 2,
        b = ((i + 1) / N) * Math.PI * 2,
        P = (r, t) => [cx2 + Math.cos(t) * r, cy + Math.sin(t) * r, q];
      mb.quad(P(R0, a), P(R1, a), P(R1, b), P(R0, b));
    }
    lit(mb, amber, 170);
    [...String(o.speed)].forEach((ch, i) => segments(mb, +ch, cx2 - 0.3 + i * 0.33, cy - 0.24, 0.25, 0.48, q));
  });
}
/** Digit of seven light bars, lower left corner at (x, y). */
function segments(mb, d, x, y, w, h, z) {
  const t = 0.07,
    on = [0x3f, 0x06, 0x5b, 0x4f, 0x66, 0x6d, 0x7d, 0x07, 0x7f, 0x6f][d],
    g = 0.012,
    m = h / 2,
    S = [
      [x + t, y + h - t, x + w - t, y + h],
      [x + w - t, y + m + g, x + w, y + h - g],
      [x + w - t, y + g, x + w, y + m - g],
      [x + t, y, x + w - t, y + t],
      [x, y + g, x + t, y + m - g],
      [x, y + m + g, x + t, y + h - g],
      [x + t, y + m - t / 2, x + w - t, y + m + t / 2],
    ];
  S.forEach(([a, b, c, e], i) => {
    if (on & (1 << i)) mb.quad([a, b, z], [c, b, z], [c, e, z], [a, e, z]);
  });
}

// ------------------------------------------------------------------------------------------------ parking area. x = lateral place (+ = left), z along the lane
/** Service house on a raised floor: toilets, information, shop. x0 front, x1 back, floor at y. Everything between z -10.5 and 3. */
export function serviceHouse(mb, lod, x0, x1, y) {
  const z0 = -10,
    z1 = 2.6,
    H = 3.1,
    f = x0 + 1.15,
    top = y + H; // f = front wall, set back below the roof
  if (lod === 2) {
    mb.use(0xf2e4d0, M.PLASTER)
      .box(f, y - 0.2, z0, x1, top, z1, 'xXzZ')
      .use(0x7a93a8)
      .box(x0, top, z0 - 0.4, x1 + 0.08, top + 0.3, z1 + 0.4);
    return;
  }
  mb.use(0xf2e4d0, M.PLASTER).box(f, y, z0, x1, top, z1, 'XzZ');
  mb.push()
    .translate(f, 0, 0)
    .rotateY(-Math.PI / 2); // front wall: local +z looks at the lane, local x runs along the road
  const X = (z) => z,
    wall = (a, b, y0 = y, y1 = top) => mb.use(0xf2e4d0, M.PLASTER).quad([a, y0, 0], [b, y0, 0], [b, y1, 0], [a, y1, 0]);
  const doors = [
    [-9.0, -7.7, 0x7fb2e0],
    [-6.6, -5.3, 0xf2a9c0],
    [-4.3, -2.9, 0x9ccbb0],
  ];
  let p = z0;
  for (const [a, b, c] of doors) {
    wall(X(p), X(a));
    wall(a, b, y + 2.2);
    p = b;
    if (!lod) {
      mb.use(0xd9d3c4, M.TILE_SMALL).box(a, y, -0.55, b, y + 2.2, 0, 'z');
      mb.quad([a, y, 0], [a, y, -0.55], [a, y + 2.2, -0.55], [a, y + 2.2, 0]);
      mb.quad([b, y, -0.55], [b, y, 0], [b, y + 2.2, 0], [b, y + 2.2, -0.55]);
      lit(mb, WARM, 90).box(a, y + 2.18, -0.55, b, y + 2.2, 0, 'y');
      mb.quad([a, y + 0.004, -0.55], [b, y + 0.004, -0.55], [b, y + 2.18, -0.55], [a, y + 2.18, -0.55]);
    } else lit(mb, WARM, 60).quad([a, y, 0], [b, y, 0], [b, y + 2.2, 0], [a, y + 2.2, 0]);
    mb.use(c).box(a, y + 2.3, 0, b, y + 2.62, 0.05, 'xXyYZ');
  }
  wall(p, -2.2);
  wall(-2.2, 2.2, y, y + 0.35);
  wall(-2.2, 2.2, y + 2.5);
  wall(2.2, z1);
  lit(mb, 0xdff0f5, 60).quad([-2.2, y + 0.35, 0], [2.2, y + 0.35, 0], [2.2, y + 2.5, 0], [-2.2, y + 2.5, 0]);
  if (!lod) {
    mb.use(WHITE);
    for (const x of [-2.2, -0.73, 0.73, 2.12]) mb.box(x, y + 0.35, 0, x + 0.08, y + 2.5, 0.06, 'xXyZ');
    mb.use(0xe8a15a).box(-2.3, y + 2.5, 0, 2.3, y + 2.78, 0.07, 'xXyYZ');
  }
  const t = cell.sign('toilet'),
    q = lod ? 0.17 : 0.03;
  if (!lod) mb.use(PALE).box(-7.55, y + 1.35, 0, -6.75, y + 2.15, 0.03, 'xXyY');
  print(mb, t, -7.15, y + 1.75, 0.8, 0.8, q);
  print(mb, cell.word(wordIndex('无障碍')), -3.6, y + 2.46, 1.05, 0.26, lod ? 0.17 : 0.08);
  print(mb, cell.sign('info'), -2.55, y + 1.7, 0.6, 0.6, q);
  mb.pop();
  mb.use(0x7a93a8, M.ROOF_METAL).box(x0, top, z0 - 0.4, x1 + 0.08, top + 0.26, z1 + 0.4);
  if (lod) return;
  mb.use(0xb98a5e, M.WOOD);
  for (const z of [-9.8, -5.0, -0.2, 2.4]) mb.box(x0 + 0.15, y, z - 0.06, x0 + 0.27, top, z + 0.06, 'xXzZ');
  lit(mb, WARM, 110);
  for (const z of [-7.4, -2.6, 1.1]) mb.box(x0 + 0.45, top - 0.05, z - 0.4, x0 + 0.65, top - 0.001, z + 0.4, 'xXyzZ');
  mb.use(PALE)
    .box(f + 0.6, top + 0.26, -8, f + 1.5, top + 0.95, -6.8, 'xXYzZ')
    .box(f + 0.7, top + 0.26, -1.4, f + 1.4, top + 0.8, -0.3, 'xXYzZ');
}
/** Sign of the parking area at its entrance: P, name. inw: direction of the road from the post. */
export function parkingSign(mb, lod, text, inw, y0 = FOOT) {
  const W = 2.3,
    cx = inw * 0.1,
    y = 2.5;
  mb.use(STEEL);
  for (const x of [-0.75, 0.75]) mb.box(cx + x - 0.05, y0, 0.02, cx + x + 0.05, y + 1.9, 0.12, 'xXYzZ');
  facing(mb, cx, y, 0, () => {
    const f = board(mb, lod, 0, 0, W, 1.95, 0.06, 0, 0.05);
    print(mb, cell.sign('parking'), -0.6, 1.24, 0.95, 0.95, f);
    print(mb, cell.sign('toilet'), 0.55, 1.24, 0.95, 0.95, f);
    if (canWrite(text)) letters(mb, text, 0, 0.42, 0.5, f);
    else print(mb, cell.word(wordIndex('停车场 P')), 0, 0.42, 1.8, 0.45, f);
  });
}
/** Post with a round or square sign, for the approach to a gate. */
export function approachSign(mb, lod, keys) {
  mb.use(STEEL).box(-0.045, FOOT, -0.045, 0.045, 3.4, 0.045, 'xXYzZ');
  facing(mb, 0, 0, -0.045, () => keys.forEach((k, i) => plate(mb, k, 0, 2.95 - i * 0.92, 0.85, lod ? 0.1 : 0.03)));
}

const DEMO = { line: 'C1', place: 'd1', text: '', entry: true };
/** The same things as single props: for the lab and for verify/module.mjs. */
export const props = {
  toll_plaza_main: {
    build: (mb, lod) => mainGate(mb, lod, { ...DEMO, entry: false }, { plaza: true }),
    cast: true,
    budget: 1.5,
  },
  toll_gate_ramp: { build: (mb, lod) => rampGate(mb, lod, DEMO), cast: true },
  toll_gate_main: { build: (mb, lod) => mainGate(mb, lod, { ...DEMO, entry: false }), cast: true },
  xw_phone: { build: phone, cast: true, maxLod: 0 },
  xw_camera: {
    build: (mb, lod) => {
      if (lod < 2) camera(mb, lod, 1);
    },
    cast: true,
    maxLod: 1,
  },
  xw_delineator: {
    build: (mb, lod) => {
      if (!lod) delineator(mb, 0, 0, true);
    },
    maxLod: 0,
  },
  xw_message: {
    build: (mb, lod) => {
      if (lod < 2) messageBoard(mb, lod, { text: '市中心', num: 12, speed: 60 }, -1);
    },
    cast: true,
    maxLod: 1,
  },
  pa_sign: {
    build: (mb, lod) => {
      if (lod < 2) parkingSign(mb, lod, '汐湾', -1);
    },
    maxLod: 1,
  },
  pa_house: { build: (mb, lod) => serviceHouse(mb, lod, 4.6, 8.1, 0), cast: true },
  xw_approach: {
    build: (mb, lod) => {
      if (lod < 2) approachSign(mb, lod, ['toll', 'v40']);
    },
    maxLod: 1,
  },
};
