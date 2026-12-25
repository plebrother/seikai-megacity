// 鹤见神宫 Tsurumi Jingu: cypress torii, gravel approach through the forest, sake barrel walls, tower gate, cloister, worship hall and sanctuary.
import { M } from '../../core/matids.js';
import { shrub } from '../../core/plantkit.js';
import {
  HC,
  curvedRoof,
  gableDormer,
  ground,
  steps,
  post,
  bracket,
  bracketDrop,
  railing,
  latticeWindow,
  paperScreen,
  doorLeaf,
  plaque,
  stoneLantern,
  paperLantern,
  postLantern,
  guardian,
  cloudPine,
  torii,
  rope,
  barrel,
  basin,
  lathe,
  sweep,
  banner,
  parasol,
  treeRing,
} from './heritage-kit.js';

const WD = 0xb08a63,
  WP = 0xd3b48a,
  DK = 0x7d6250,
  BARK = {
    hex: 0x93806f,
    ridge: 0x6f9a86,
    mat: M.ROOF_SHINGLE,
    soffit: WP,
    fascia: 0x7a6555,
    board: WD,
    gable: 0xf1e7d3,
    rafterHex: WD,
    rib: 0,
    disc: null,
  },
  GRAVEL = 0xe8e2d4,
  EDGE = 0xc9ccc4,
  FLOOR = 0x7fb56a,
  FLAG = 0xd0d1cb;
const AX = -14; // axis of the main precinct

/** Raised timber hall: podium, veranda with rail and steps, columns, shutters, thick bark roof with copper ridge. */
function hall(
  mb,
  x,
  z,
  a,
  b,
  {
    y = 0,
    yaw = 0,
    fl = 1.0,
    h = 4.6,
    over = 2.8,
    type = 'irimoya',
    inset = over + 1.6,
    rise = b * 0.85,
    axis = 'x',
    na = 5,
    nb = 3,
    open = false,
    porch = 0,
    curve = 0.5,
    seed = 5,
    glow = true,
    stage = false,
    crest = false,
  } = {},
  lod,
) {
  mb.push().translate(x, y, z).rotateY(yaw).setSeed(seed);
  const v = 1.7,
    F = fl;
  mb.use(EDGE, M.STONE).box(-a - v - 0.9, -0.05, -b - v - 0.9, a + v + 0.9, 0.35, b + v + 0.9);
  mb.use(WP, M.WOOD).box(-a - v, F - 0.24, -b - v, a + v, F, b + v, 'xXyYzZ');
  const R = curvedRoof(
    mb,
    {
      ...BARK,
      y: F + h,
      a: a + over + (type === 'gable' ? 0.2 : 0),
      b: b + over,
      type,
      gs: type === 'gable' ? over : 0.9,
      inset,
      rise,
      over,
      axis,
      curve,
      lift: 0.55,
      th: 0.55,
      rafter: 0.55,
      rw: 0.9,
      rh: 0.9,
      hipW: 0.42,
      hipH: 0.3,
      lattice: true,
      latticeHex: DK,
      ceiling: open,
    },
    lod,
  );
  if (!open) mb.use(0xf1e7d3, M.PLASTER).box(-a, F, -b, a, R.wallTop, b, 'xXzZ');
  if (crest)
    for (let i = -3; i <= 3; i++)
      mb.use(HC.gold)
        .push()
        .translate(i * a * 0.24, F + h + rise + 0.35, 0.5)
        .cbox(0, 0, 0, 0.34, 0.34, 0.08, 'xXyYZ')
        .pop();
  for (let k = 0; k < 4; k++) {
    const H = k & 1 ? b : a,
      o = k & 1 ? a : b,
      n = k & 1 ? nb : na,
      w = (2 * H) / n;
    mb.push().rotateY((k * Math.PI) / 2);
    if (lod) {
      if (!open) {
        mb.use(glow ? 0xc8b288 : DK, glow ? M.EMISSIVE : M.PLAIN).box(
          -H + 0.5,
          F + 0.2,
          o,
          H - 0.5,
          F + 2.6,
          o + 0.12,
          'Z',
        );
      } else mb.use(WD).box(-H, F, o - 0.3, -H + 0.5, F + h, o, 'xXzZ');
      mb.pop();
      continue;
    }
    for (let i = 0; i < n; i++) {
      const X = -H + i * w;
      post(mb, X, F, o, 0.2, h - 0.7, WD, 0, false);
      bracket(mb, X, F + h - 0.95, o, 0, 0.55, 1, WD, 0xf1e7d3, i === 0);
      if (open) continue;
      const c = X + w / 2,
        front = k === 0 && Math.abs(i - (n - 1) / 2) < 1.1;
      if (front) paperScreen(mb, X + 0.25, o, X + w - 0.25, o, F + 0.05, F + 2.7, { panel: 1.1, frame: DK });
      else if (glow)
        latticeWindow(mb, c - w * 0.34, o, c + w * 0.34, o, F + 0.75, F + 2.55, {
          frame: WD,
          bars: DK,
          pane: 0xe2c893,
          simple: k === 2,
        });
      else mb.use(WD, M.WOOD).box(X + 0.3, F + 0.1, o, X + w - 0.3, F + 2.7, o + 0.11, 'xXYZ');
    }
    mb.use(WD)
      .box(-H, F + 2.85, o - 0.12, H, F + 3.1, o + 0.15, 'yYzZ')
      .box(-H, F + h - 1.2, o - 0.13, H, F + h - 0.95, o + 0.16, 'yYzZ');
    mb.use(HC.gold);
    for (let i = 0; i <= n; i++) mb.cbox(-H + i * w, F + 2.88, o + 0.18, 0.2, 0.2, 0.08, 'xXyYZ');
    mb.use(DK);
    const m = Math.round((2 * (H + v)) / 2.6);
    for (let i = 0; i < m; i++)
      mb.cbox(-H - v + 0.2 + (i * (2 * (H + v) - 0.4)) / m, 0.35, o + v - 0.2, 0.2, F - 0.59, 0.2, 'xXzZ');
    mb.pop();
  }
  const e = v - 0.12,
    g = 2.4;
  if (!lod && fl > 0.7 && !stage) {
    const A = a + e,
      B = b + e;
    railing(
      mb,
      [
        [g + 0.1, F, B],
        [A, F, B],
        [A, F, -B],
        [-A, F, -B],
        [-A, F, B],
        [-g - 0.1, F, B],
      ],
      { h: 0.85, hex: WD, cap: HC.gold, every: 1.9, r: 0.05 },
    );
  }
  if (fl > 0.6) steps(mb, -g, g, b + v, b + v + 1.9, F, 0.36, { hex: WP, mat: M.WOOD, rise: 0.2 }, lod);
  if (porch) {
    gableDormer(
      mb,
      {
        z: b + over + porch,
        y: F + h - 0.75,
        hw: a * 0.42,
        rise: rise * 0.36,
        depth: porch + over + 1.6,
        kind: 'kara',
        ...BARK,
        wall: false,
        th: 0.45,
      },
      lod,
    );
    for (const s of [1, -1]) {
      const X = s * a * 0.34;
      if (lod) mb.use(WD).cbox(X, 0.3, b + over + porch - 1, 0.6, F + h - 1.2, 0.6, 'xXzZ');
      else {
        post(mb, X, 0.35, b + over + porch - 1, 0.24, F + h - 1.25, WD);
        bracket(mb, X, F + h - 0.92, b + over + porch - 1, 0, 0.5, 1, WD, 0xf1e7d3);
      }
    }
    mb.use(WD).box(
      -a * 0.36,
      F + h - 1.5,
      b + over + porch - 1.15,
      a * 0.36,
      F + h - 1.1,
      b + over + porch - 0.85,
      'xXyYzZ',
    );
  }
  mb.pop();
  return y + F + h + rise;
}
/** Two storey tower gate, all timber. */
function towerGate(mb, x, z, lod) {
  mb.push().translate(x, 0, z).setSeed(41);
  const a = 6.6,
    b = 3.2,
    F = 6.6;
  mb.use(EDGE, M.STONE).box(-a - 1.6, 0, -b - 1.6, a + 1.6, 0.3, b + 1.6);
  const R = curvedRoof(
    mb,
    {
      ...BARK,
      y: 11.6,
      a: a + 3,
      b: b + 3.1,
      type: 'irimoya',
      inset: 4,
      rise: 4.9,
      over: 3,
      curve: 0.5,
      lift: 0.75,
      th: 0.6,
      rafter: 0.5,
      rw: 1,
      rh: 1,
      latticeHex: DK,
    },
    lod,
  );
  for (const px of [-a, -2.4, 2.4, a])
    for (const pz of [b, 0, -b]) {
      if (lod) mb.use(WD).cbox(px, 0.3, pz, 0.7, F - 0.3, 0.7, 'xXzZ');
      else {
        post(mb, px, 0.3, pz, 0.32, F - 1.75, WD);
        if (pz) bracket(mb, px, F - 1.55, pz, pz > 0 ? 0 : Math.PI, 0.74, 2, WD, 0xf1e7d3);
      }
    }
  for (const s of [1, -1]) {
    mb.use(WD).box(-a, 4.4, s * b - 0.18, a, 4.9, s * b + 0.18, 'xXyYzZ');
    mb.use(0xf1e7d3, M.PLASTER)
      .box(s * a - 0.08, 0.3, -b + 0.32, s * a + 0.08, 5.2, b - 0.32, 'xX')
      .box(s * 2.75, 0.3, -0.08, s * (a - 0.3), 5.2, 0.08, 'zZ');
  }
  mb.use(WP, M.WOOD).box(-a - 1.5, F - 0.25, -b - 1.5, a + 1.5, F, b + 1.5, 'xXyYzZ');
  railing(
    mb,
    [
      [-a - 1.35, F, b + 1.35],
      [a + 1.35, F, b + 1.35],
      [a + 1.35, F, -b - 1.35],
      [-a - 1.35, F, -b - 1.35],
      [-a - 1.35, F, b + 1.35],
    ],
    { h: 0.95, hex: WD, cap: HC.gold, r: 0.05 },
    lod,
  );
  mb.use(0xf1e7d3, M.PLASTER).box(-a + 0.3, F, -b + 0.2, a - 0.3, R.wallTop, b - 0.2, 'xXzZ');
  if (!lod) {
    for (const f of [0, 2]) {
      mb.push().rotateY((f * Math.PI) / 2);
      for (let i = 0; i <= 5; i++) {
        const X = -a + 0.3 + (i * (2 * a - 0.6)) / 5;
        const bt = R.wallTop - bracketDrop(0.72, 2);
        mb.use(WD).cbox(X, F, b - 0.14, 0.3, bt - F, 0.26, 'xXZ');
        bracket(mb, X, bt, b - 0.2, 0, 0.72, 2, WD, 0xf1e7d3);
      }
      for (const i of [-1, 1])
        latticeWindow(mb, i * 2.45 - 0.9, b - 0.2, i * 2.45 + 0.9, b - 0.2, F + 0.8, F + 2.5, {
          frame: WD,
          bars: DK,
          pane: 0xe2c893,
        });
      doorLeaf(mb, -0.95, b - 0.2, 0.95, b - 0.2, F + 0.02, F + 2.6, { hex: DK });
      mb.pop();
    }
    plaque(mb, 0, 5.75, b + 0.95, 1.1, 2.0, '神宫', { tilt: 0.12, hex: DK });
    for (const s of [1, -1])
      paperLantern(mb, s * 1.75, 3.6, b + 0.35, 0.36, 1.05, { hex: 0xf6ead0, day: 60, ch: '神', ink: DK });
  }
  mb.pop();
}
/** Open cloister wing along x or z from (x0,z0) to (x1,z1). */
function cloister(mb, x0, z0, x1, z1, lod) {
  const ax = Math.abs(x1 - x0) > Math.abs(z1 - z0) ? 'x' : 'z',
    L = Math.hypot(x1 - x0, z1 - z0) / 2,
    w = 2.0;
  mb.push()
    .translate((x0 + x1) / 2, 0, (z0 + z1) / 2)
    .rotateY(ax === 'z' ? Math.PI / 2 : 0)
    .setSeed(44);
  mb.use(EDGE, M.STONE).box(-L, 0, -w - 0.5, L, 0.35, w + 0.5);
  curvedRoof(
    mb,
    {
      ...BARK,
      y: 4.1,
      a: L,
      b: w + 1.4,
      type: 'gable',
      gs: 0,
      rise: 1.8,
      over: 1.4,
      lift: 0,
      th: 0.36,
      rafter: 0.8,
      rw: 0.5,
      rh: 0.5,
      orn: null,
      lattice: false,
      flat: true,
      ceiling: true,
    },
    lod,
  );
  mb.use(0xf1e7d3, M.PLASTER).box(-L, 0.35, -0.08, L, 4.6, 0.08, 'zZ');
  if (!lod) {
    const n = Math.round((2 * L) / 3);
    for (let i = 0; i <= n; i++) {
      const X = -L + 0.2 + (i * (2 * L - 0.4)) / n;
      for (const s of [1, -1]) mb.use(WD).cbox(X, 0.35, s * w, 0.26, 3.75, 0.26, 'xXzZ');
      mb.use(WD).cbox(X, 0.35, 0, 0.24, 4.2, 0.3, 'xXzZ');
      if (i < n)
        for (const s of [1, -1])
          latticeWindow(mb, s > 0 ? X + 0.7 : X + 2.2, s * 0.08, s > 0 ? X + 2.2 : X + 0.7, s * 0.08, 1.4, 2.7, {
            frame: WD,
            bars: 0x6f9a7a,
            pane: 0xd8cfae,
            simple: true,
          });
      if (i < n && i % 2) {
        mb.use(WD).cyl(X + 1.45, 3.2, w - 0.02, 0.02, 0.6, 4, { cap: false });
        paperLantern(mb, X + 1.45, 2.95, w - 0.02, 0.17, 0.5, { hex: 0xf6ead0, day: 60, ribs: 3 });
      }
    }
    for (const s of [1, -1]) mb.use(WD).box(-L, 3.75, s * w - 0.12, L, 4.05, s * w + 0.12, 'yYzZ');
  }
  mb.pop();
}

export default {
  build(mb, lod, rng, { out }) {
    const near = lod === 0,
      tr = rng.fork('trees'),
      W = 130,
      D = 160,
      SX = 40,
      br = rng.fork('barrels');
    mb.use(HC.stoneWarm, M.STONE).box(-W, -2, -D, W, 0, D, 'xXzZ');
    ground(mb, 0, [
      [-W, -D, W, D, FLOOR, M.GRASS],
      [SX - 6.5, 62, SX + 6.5, D, GRAVEL, M.GRAVEL],
      [AX - 6.5, 62, SX + 6.5, 75, GRAVEL, M.GRAVEL],
      [AX - 6.5, 14, AX + 6.5, 75, GRAVEL, M.GRAVEL],
      [AX - 48, 10, AX + 48, 32, GRAVEL, M.GRAVEL],
      [AX - 46, -66, AX + 46, 14, 0xded9cd, M.STONE],
      [AX - 30, -142, AX + 30, -66, 0xefeae0, M.GRAVEL],
      [AX + 46, -17, 62, -11, GRAVEL, M.GRAVEL],
      [-66, -17, AX - 46, -11, GRAVEL, M.GRAVEL],
      [86, -44, 93, -20, GRAVEL, M.GRAVEL],
      ...(near
        ? [
            [SX - 7.4, 75, SX - 6.5, D, EDGE, M.STONE],
            [SX + 6.5, 61.1, SX + 7.4, D, EDGE, M.STONE],
            [AX - 4, -34, AX + 4, 14, FLAG, M.STONE],
            [AX - 40, -14, AX + 40, -10, FLAG, M.STONE],
          ]
        : []),
      [62, -66, 116, -44, GRAVEL, M.GRAVEL],
      [66, -18, 108, 22, GRAVEL, M.GRAVEL],
      [-114, -24, -76, 24, GRAVEL, M.GRAVEL],
      [-76, 20, AX - 48, 26, GRAVEL, M.GRAVEL],
    ]);
    // gates of the approach
    torii(mb, SX, 0, 142, { w: 9.6, h: 12, r: 0.6, hex: WD, top: 0xa07c58, text: null }, lod);
    torii(mb, AX, 0, 50, { w: 8.4, h: 10, r: 0.5, hex: WD, top: 0xa07c58, text: '神宫' }, lod);
    // the precinct
    towerGate(mb, AX, 14, lod);
    cloister(mb, AX - 46, 14, AX - 8.4, 14, lod);
    cloister(mb, AX + 8.4, 14, AX + 46, 14, lod);
    for (const s of [1, -1]) {
      cloister(mb, AX + s * 46, 10.4, AX + s * 46, -10, lod);
      cloister(mb, AX + s * 46, -18, AX + s * 46, -62.4, lod);
      cloister(mb, AX + s * 48, -66, AX + s * 20.6, -66, lod);
    }
    hall(
      mb,
      AX,
      -52,
      14,
      8.5,
      { fl: 1.6, h: 5.4, over: 3.6, rise: 9.4, inset: 5.6, porch: 3.4, na: 7, nb: 4, seed: 51, crest: true },
      lod,
    );
    hall(mb, AX, -82, 6, 6, { fl: 1.2, h: 4.6, over: 2.4, rise: 4.8, axis: 'z', na: 3, nb: 3, seed: 52 }, lod);
    hall(
      mb,
      AX,
      -112,
      9.5,
      7,
      {
        fl: 2.4,
        h: 5.6,
        over: 3.4,
        rise: 8.6,
        type: 'gable',
        na: 5,
        nb: 3,
        seed: 53,
        glow: false,
        curve: 0.55,
        crest: true,
      },
      lod,
    );
    // billets on the ridge of the sanctuary
    mb.setSeed(53);
    {
      const y = 2.4 + 5.6 + 8.6 + 0.8;
      for (let i = -3; i <= 3; i++)
        mb.use(DK)
          .push()
          .translate(AX + i * 2.8, y + 0.2, -112)
          .rotateX(Math.PI / 2)
          .cyl(0, -1.1, 0, 0.26, 2.2, near ? 10 : 5, { capBottom: true })
          .pop();
      if (near)
        for (const s of [1, -1])
          for (const q of [1, -1]) {
            const X = AX + s * 12.6;
            mb.use(DK).beam([X, y - 0.9, q * 1.1 - 112], [X + q * 0.02, y + 2.1, -q * 1.4 - 112], 0.24, 0.34);
          }
    }
    const fence = (p) => {
      if (near) {
        for (let i = 0; i < p.length - 1; i++) {
          const A = p[i],
            B = p[i + 1],
            L = Math.hypot(B[0] - A[0], B[1] - A[1]),
            n = Math.round(L / 0.62);
          mb.use(WD);
          for (const y of [0.7, 1.7]) mb.beam([A[0], y, A[1]], [B[0], y, B[1]], 0.1, 0.14);
          mb.use(WP);
          for (let k = 0; k <= n; k++)
            mb.cbox(
              A[0] + ((B[0] - A[0]) * k) / n,
              0,
              A[1] + ((B[1] - A[1]) * k) / n,
              0.17,
              k % 5 ? 2.0 : 2.35,
              0.17,
              'xXYzZ',
            );
        }
      } else
        sweep(
          mb,
          p.map((q) => [q[0], 0, q[1]]),
          [
            [-0.1, 0, WP],
            [-0.1, 2, WP],
            [0.1, 2, WP],
            [0.1, 0],
          ],
          { caps: false },
        );
    };
    fence([
      [AX - 20, -68.6],
      [AX - 28, -68.6],
      [AX - 28, -139],
      [AX + 28, -139],
      [AX + 28, -68.6],
      [AX + 20, -68.6],
    ]);
    for (const s of [1, -1])
      hall(
        mb,
        AX + s * 20,
        -128,
        2.6,
        2.4,
        { fl: 1.0, h: 3.0, over: 1.6, rise: 2.6, na: 2, nb: 2, seed: 54 + s, glow: false },
        lod,
      );
    // offices, dance stage, treasure house, tea house
    hall(mb, 92, -56, 14, 6, { fl: 0.7, h: 4.2, over: 2.2, rise: 4.6, na: 7, nb: 3, seed: 57 }, lod);
    hall(
      mb,
      92,
      2,
      6.5,
      6.5,
      { fl: 1.3, h: 4.4, over: 2.6, rise: 5.6, open: true, stage: true, yaw: -Math.PI / 2, na: 3, nb: 3, seed: 58 },
      lod,
    );
    hall(mb, -96, 0, 14, 7, { yaw: Math.PI / 2, fl: 0.7, h: 4.4, over: 2.4, rise: 5.4, na: 6, nb: 3, seed: 59 }, lod);
    hall(mb, -100, -96, 6, 4.5, { yaw: 1.2, fl: 0.8, h: 3.4, over: 1.8, rise: 3.6, na: 3, nb: 2, seed: 60 }, lod);
    for (const s of [1, -1])
      hall(
        mb,
        AX + s * 34,
        -50,
        5,
        2.8,
        { yaw: (-s * Math.PI) / 2, fl: 0.7, h: 3.4, over: 1.7, rise: 2.8, na: 4, nb: 2, seed: 65 + s },
        lod,
      );
    if (near) {
      mb.push()
        .translate(92, 1.3, 2)
        .rotateY(-Math.PI / 2);
      mb.use(0xcfa552).box(-5.6, 0, -5.9, 5.6, 3.6, -5.8, 'Z');
      mb.use(0x5d9a6b, M.LEAVES).sphere(0, 2.1, -5.4, 1.5, 9, 5, { sy: 0.6 });
      mb.pop();
    }
    basin(mb, AX + 26, 0, 24, 0, { hex: WD, tile: BARK.hex, ridge: BARK.ridge, mat: M.ROOF_SHINGLE, w: 8, d: 5 }, lod);
    // walls of offered sake barrels, west and east of the approach
    for (const s of [-1, 1]) {
      const n = 15,
        m = 4,
        p = 0.98,
        L = n * p;
      mb.push()
        .translate(SX + s * 11.2, 0, 104)
        .rotateY((-s * Math.PI) / 2)
        .setSeed(61);
      mb.use(EDGE, M.STONE).box(-L / 2 - 0.8, 0, -1.1, L / 2 + 0.8, 0.3, 0.9);
      mb.use(DK, M.WOOD).box(-L / 2 - 0.3, 0.3, -0.75, L / 2 + 0.3, 4.6, -0.65, 'zZ');
      if (lod) {
        for (let j = 0; j < m; j++)
          mb.use([0xf4efe0, 0xe9d2b2, 0xf6f2e8, 0xe6c9b8][j]).box(
            -L / 2,
            0.45 + j * p,
            -0.6,
            L / 2,
            0.45 + j * p + 0.8,
            0.2,
            'xXYZ',
          );
      } else
        for (let j = 0; j < m; j++) {
          mb.use(WD).box(-L / 2 - 0.2, 0.36 + j * p, -0.6, L / 2 + 0.2, 0.46 + j * p, 0.05, 'xXyYZ');
          for (let i = 0; i < n; i++)
            barrel(
              mb,
              -L / 2 + (i + 0.5) * p,
              0.94 + j * p,
              -0.6,
              0.45,
              0.74,
              br.pick([0xf8f3e4, 0xffffff, 0xf6d9cc, 0xdbe8f2, 0xf3e2a8]),
              br.pick([0xc8402f, 0x2f5fa8, 0x2b7a4b, 0x3b3e58, 0xb0702a]),
              br.pick(['福', '神', '海', '云', '寺', '城']),
              0,
            );
        }
      if (near) {
        mb.use(WD).box(-L / 2 - 0.23, 4.72, 0.4, L / 2 + 0.23, 4.92, 0.6, 'yYzZ');
        mb.use(HC.glow, M.EMISSIVE).box(-L / 2, 4.64, 0.45, L / 2, 4.72, 0.55, 'xXyzZ');
      }
      for (const q of [-1, 0, 1]) mb.use(WD).cbox(q * (L / 2 + 0.35), 0.3, q ? 0.5 : -0.9, 0.24, 4.7, 0.24, 'xXYzZ');
      curvedRoof(
        mb,
        {
          ...BARK,
          y: 5.1,
          a: L / 2 + 1.3,
          b: 1.9,
          z: -0.1,
          type: 'gable',
          gs: 0.8,
          rise: 1.3,
          over: 0.9,
          lift: 0.06,
          th: 0.26,
          rafter: 0.5,
          orn: null,
          lattice: false,
          rw: 0.4,
          rh: 0.4,
          hipW: 0.24,
          hipH: 0.2,
          ceiling: true,
        },
        lod,
      );
      mb.pop();
    }
    // sacred pair of camphors with a straw rope
    const holy = [
        [AX - 34, -30],
        [AX - 24, -30],
      ],
      T = (id, x, z, s) =>
        out.inst(
          near ? id : id === 'forest_cedar' ? 'forest_cedar' : 'forest_tree',
          x,
          0,
          z,
          tr.f(0, 6.28),
          near ? s : id === 'forest_cedar' ? s : s * (id === 'tree_camphor' ? 1.1 : 1),
          tr.i(0, 200),
        );
    for (const [x, z] of holy) {
      if (near) {
        mb.use(EDGE, M.STONE);
        lathe(
          mb,
          x,
          z,
          [
            [3.4, 0],
            [3.4, 0.45],
            [3.1, 0.45],
            [3.1, 0.2],
          ],
          20,
        );
        mb.use(0x9a8a6a, M.SOIL).cyl(x, 0.1, z, 3.1, 0.12, 20);
      }
      T('tree_camphor', x, z, 1.1);
    }
    T('tree_camphor', AX + 30, -30, 1.15);
    if (near) {
      rope(mb, [holy[0][0] + 0.5, 3.4, -28.9], [holy[1][0] - 0.5, 3.4, -28.9], 0.26, 0.5, 4);
      for (const s of [0, 1]) mb.use(DK).cbox(holy[s][0] + (s ? -0.5 : 0.5), 0.2, -28.9, 0.18, 3.4, 0.18, 'xXYzZ');
    }
    // forest
    const keep = [
        [SX - 8.5, 60, SX + 8.5, D + 5, 0],
        [SX - 15, 93, SX + 15, 115, 0],
        [AX - 9, 58, SX + 9, 79, 0],
        [AX - 9, 10, AX + 9, 79, 0],
        [AX - 52, -70, AX + 52, 34, 0],
        [AX - 34, -146, AX + 34, -60, 0],
        [62, -68, 116, -42, 0],
        [64, -20, 110, 24, 0],
        [-116, -26, -64, 28, 0],
        [-110, -106, -90, -86, 0],
        [82, -46, 97, -18, 0],
        [30, -20, 64, -8, 0],
      ],
      P = [];
    const want = 420;
    for (let i = 0; i < 6000 && P.length < want; i++) {
      const x = tr.f(-W + 3, W - 3),
        z = tr.f(-D + 3, D - 3),
        g = 3.2;
      if (
        keep.some((k) => x > k[0] - g && x < k[2] + g && z > k[1] - g && z < k[3] + g) ||
        P.some((p) => Math.hypot(p[0] - x, p[1] - z) < 6.5)
      )
        continue;
      P.push([x, z]);
      const edge = Math.abs(x - SX) < 20 && z > 60,
        k = edge
          ? tr.weighted(['tree_cedar', 'tree_camphor', 'tree_zelkova'], [4, 2, 2])
          : tr.weighted(['forest_tree', 'forest_cedar', 'tree_cedar'], [6, 4, 1]);
      const s = tr.f(0.85, 1.25);
      if (near || P.length % 5 < 2)
        T(k === 'tree_cedar' && !near ? 'forest_cedar' : k, x, z, s * (k === 'forest_tree' ? 1.1 : 1));
    }
    if (near) {
      for (let i = 0; i < 9; i++)
        for (const s of [1, -1]) {
          if (Math.abs(154 - i * 10 - 104) > 9) stoneLantern(mb, SX + s * 8.6, 0, 154 - i * 10, 1.2);
        }
      for (let i = 0; i < 4; i++) for (const s of [1, -1]) stoneLantern(mb, AX + s * 8.4, 0, 56 - i * 8, 1.15);
      for (let i = 0; i < 5; i++) postLantern(mb, AX + 12 + i * 8, 0, 77, { hex: DK, roof: 0x6f9a86 });
      for (const s of [1, -1]) {
        guardian(mb, AX + s * 8.6, 0, 40, 0, 1.1, 0);
        for (let i = 0; i < 3; i++) {
          const l = (c, m, p) => lathe(mb.use(c, m), AX + s * 10, -18 - i * 8, p, 8);
          l(0x6f9a86, M.PLAIN, [
            [0.7, 0],
            [0.7, 0.2],
            [0.18, 0.5],
            [0.14, 2.0],
            [0.5, 2.2],
            [0.55, 2.42],
          ]);
          l(HC.glow, M.EMISSIVE, [
            [0.5, 2.42],
            [0.42, 2.9],
          ]);
          l(0x6f9a86, M.PLAIN, [
            [0.42, 2.9],
            [0.42, 3.0],
            [0.8, 3.1],
            [0.1, 3.6],
            [0, 3.9],
          ]);
          for (let k = 0; k < 4; k++)
            mb.push()
              .translate(AX + s * 10, 0, -18 - i * 8)
              .rotateY((k * Math.PI) / 2)
              .box(-0.05, 2.4, 0.4, 0.05, 2.95, 0.54, 'xXZ')
              .pop();
        }
        cloudPine(mb, AX + s * 38, 0, 4, 5, tr);
        cloudPine(mb, AX + s * 38, 0, -34, 5.5, tr);
      }
      // walls of offered paper lanterns before the tower gate, banners along the approach, seats around the dance stage
      for (const s of [1, -1]) {
        mb.push()
          .translate(AX + s * 26, 0, 37.5)
          .setSeed(64);
        mb.use(EDGE, M.STONE).box(-8.4, 0, -0.7, 8.4, 0.25, 0.7);
        mb.use(DK);
        for (let i = 0; i <= 4; i++) mb.cbox(-8 + i * 4, 0.25, 0, 0.2, 4.6, 0.2, 'xXYzZ');
        for (let j = 0; j < 3; j++) {
          mb.use(DK).box(-8.2, 1.78 + j * 1.25, -0.06, 8.2, 1.9 + j * 1.25, 0.06, 'xXyYzZ');
          for (let i = 0; i < 16; i++)
            paperLantern(mb, -7.5 + i, 1.24 + j * 1.25, 0, 0.27, 0.9, {
              hex: 0xf6ead0,
              day: 60,
              ribs: 3,
              ch: (i + j) % 4 ? null : '福',
              ink: 0xc8402f,
            });
        }
        curvedRoof(mb, {
          ...BARK,
          y: 4.9,
          a: 9.1,
          b: 1.3,
          type: 'gable',
          gs: 0.6,
          rise: 0.8,
          over: 0.8,
          lift: 0.05,
          th: 0.2,
          rafter: 0,
          orn: null,
          lattice: false,
          rw: 0.35,
          rh: 0.35,
          hipW: 0.2,
          hipH: 0.18,
          flat: true,
          ceiling: true,
        });
        mb.pop();
      }
      for (let i = 0; i < 7; i++)
        for (const s of [1, -1])
          if (Math.abs(149 - i * 10 - 104) > 9)
            banner(mb, SX + s * 7.9, 0, 149 - i * 10, 0, {
              h: 4.6,
              hex: i % 2 ? 0xf6f2e8 : 0x8f6fb8,
              ink: i % 2 ? 0x7a5aa6 : 0xf6f2e8,
              ch: '神',
            });
      for (let i = 0; i < 4; i++)
        for (let j = 0; j < 3; j++) out.inst('bench', 80.5 - j * 3.4, 0, -8 + i * 6.4, Math.PI / 2);
      for (const [x, z, a] of [
        [70, 18, 0.3],
        [77, 19, -0.4],
        [-80, 20, 0.2],
        [-87, 20.5, -0.3],
        [-101, 21, 0.4],
      ])
        parasol(mb, x, 0, z, a, { hex: 0xc9483c });
      for (const [x, z] of [
        [104, 17],
        [104, -13],
        [-110, 19],
        [-110, -19],
      ]) {
        treeRing(mb, x, 0, z, 1.9);
        out.inst('tree_sakura', x, 0.28, z, x, 0.95, 3);
      }
      const B = (x, z, w, d, y1) => out.block({ x, z, yaw: 0, w, d, y0: 0, y1 });
      B(AX, -52, 28, 17, 17);
      B(AX, -112, 19, 14, 16);
      B(AX, -82, 12, 12, 10);
      B(92, -56, 28, 12, 9);
      B(92, 2, 17, 17, 8);
      B(-96, 0, 14, 28, 9);
      for (const s of [1, -1]) {
        B(AX + s * 27, 14, 38, 0.6, 5);
        B(AX + s * 4.7, 14, 3.8, 0.6, 6);
        B(AX + s * 46, -40, 0.6, 46, 5);
        B(SX + s * 11.2, 104, 2, 16, 5);
      }
      // wooden prayer plaques around the third camphor
      mb.setSeed(62);
      for (let k = 0; k < 8; k++) {
        mb.push()
          .translate(AX + 30, 0, -30)
          .rotateY((k * Math.PI) / 4);
        mb.use(WD).cbox(-1.9, 0, 4.4, 0.14, 2.2, 0.14, 'xXYzZ');
        for (const y of [0.9, 1.4, 1.9]) {
          mb.use(WD).box(-1.8, y, 4.36, 1.6, y + 0.07, 4.44, 'yYzZ');
          for (let i = 0; i < 9; i++) {
            const X = -1.6 + i * 0.36 + tr.f(-0.03, 0.03);
            mb.use(tr.pick([0xd9b98a, 0xe2c79c, 0xceab7a])).box(X, y - 0.24, 4.47, X + 0.28, y - 0.02, 4.5, 'xXyYZ');
          }
        }
        mb.pop();
      }
      for (let i = 0; i < 90; i++) {
        const x = tr.f(-126, 126),
          z = tr.f(-156, 156);
        if (keep.some((k) => x > k[0] - 1 && x < k[2] + 1 && z > k[1] - 1 && z < k[3] + 1)) continue;
        shrub(mb, x, 0, z, tr.f(0.6, 1.4), tr);
      }
      for (const [x, z, r] of [
        [SX - 14, 84, 0],
        [AX + 14, 58, 0],
        [86, 20.4, Math.PI],
        [97, 20.4, Math.PI],
        [-93.5, 21.8, Math.PI],
        [AX - 20, 28, Math.PI],
      ])
        out.inst('bench', x, 0, z, r);
      out.inst('map_board', SX + 9.4, 0, 128, -Math.PI / 2);
      out.inst('bin', SX + 9.2, 0, 84, 0);
      mb.setSeed(63);
      mb.use(HC.stoneDark, M.STONE)
        .cbox(SX - 9.6, 0, 134, 1.5, 0.6, 1.2)
        .cbox(SX - 9.6, 0.6, 134, 0.95, 4.2, 0.7);
      for (const f of [Math.PI / 2, 0])
        plaque(mb, SX - 9.6 + (f ? 0.42 : 0), 2.9, 134 + (f ? 0 : 0.29), f ? 0.55 : 0.8, 2.4, '神宫', {
          yaw: f,
          hex: 0xc6cac8,
          frame: 0xa9b0b2,
          ink: HC.ink,
        });
      const q = (x0, z0, x1, z1, y0, y1) =>
        out.walk([
          [x0, y0, z0],
          [x1, y0, z0],
          [x1, y1, z1],
          [x0, y1, z1],
        ]);
      q(AX - 15.7, -62, AX + 15.7, -41.8, 1.6, 1.6);
      q(AX - 2.4, -41.8, AX + 2.4, -39.9, 1.6, 0.36);
    }
  },
};
