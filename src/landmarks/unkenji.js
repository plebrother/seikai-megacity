// 云见寺 Unkenji: lantern gate, shopping lane, treasure gate, incense court, main hall and a five storey pagoda. The axis runs along z, visitors come from +z.
import { M } from '../../core/matids.js';
import { hedge, shrub } from '../../core/plantkit.js';
import {
  HC,
  curvedRoof,
  gableDormer,
  stoneWall,
  plasterWall,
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
  finial,
  stoneLantern,
  paperLantern,
  postLantern,
  guardian,
  cloudPine,
  vermilionBridge,
  prismRing,
  lathe,
  basin,
  torii,
  stall,
  parasol,
  banner,
  treeRing,
} from './heritage-kit.js';

const R = HC.red,
  PAVE = 0xdcd8ce,
  FLAG = 0xc9ccca,
  GRAVEL = 0xe6dfcf,
  GRASS = 0xa6d27c,
  SL = {
    hex: HC.slate,
    ridge: HC.slateRidge,
    soffit: 0xe9d9c4,
    fascia: HC.redDark,
    board: HC.redDark,
    gable: 0xf6f2e8,
    rafterHex: HC.redDark,
  };

/** Red columns, tie beams, white panels and brackets around a rectangle; a, b = half sizes to the column axes. */
function frame(
  mb,
  a,
  b,
  y0,
  y1,
  na,
  nb,
  { r = 0.32, br = 0.75, steps: st = 2, panels = true, open = [], tie = 0.45, base = true } = {},
  lod,
) {
  if (panels) {
    mb.use(0xf4eee2, M.PLASTER);
    const g = 0.12;
    if (!open.includes(0)) mb.box(-a, y0, b - g, a, y1, b, 'Z');
    if (!open.includes(2)) mb.box(-a, y0, -b, a, y1, -b + g, 'z');
    if (!open.includes(1)) mb.box(a - g, y0, -b, a, y1, b, 'X');
    if (!open.includes(3)) mb.box(-a, y0, -b, -a + g, y1, b, 'x');
  }
  if (lod) {
    mb.use(R);
    for (let k = 0; k < 4; k++) {
      const h = k & 1 ? b : a,
        o = k & 1 ? a : b,
        n = Math.min(4, k & 1 ? nb : na);
      mb.push().rotateY((k * Math.PI) / 2);
      for (let i = 0; i <= n; i++)
        mb.box(-h + (2 * h * i) / n - r * 1.3, y0, o - 0.1, -h + (2 * h * i) / n + r * 1.3, y1, o + 0.25, 'xXZ');
      mb.pop();
    }
    return;
  }
  const top = y1 - bracketDrop(br, st);
  for (let k = 0; k < 4; k++) {
    const h = k & 1 ? b : a,
      o = k & 1 ? a : b,
      n = k & 1 ? nb : na;
    mb.push().rotateY((k * Math.PI) / 2);
    for (let i = 0; i < n; i++) {
      const x = -h + (2 * h * i) / n;
      post(mb, x, y0, o, r, top - y0, R, 0, base);
      bracket(mb, x, top, o, 0, br, st, R, HC.gold, i === 0);
      if (panels || st > 1) {
        mb.use(R).cbox(x + h / n, top - 0.02, o, 0.24, 0.52 * br, 0.29, 'xXzZ');
        mb.cbox(x + h / n, top + 0.5 * br, o, 1.1 * br, 0.24, 0.34, 'xXyYzZ');
        mb.box(x, y1 - 0.42, o - 0.05, x + (2 * h) / n, y1 - 0.12, o + 0.05, 'yZ');
      }
    }
    mb.use(R).box(-h + r, top - tie, o - r * 0.6, h - r, top - 0.03, o + r * 0.6, 'yYzZ');
    if (top - y0 > 4.6)
      mb.use(HC.redDark).box(-h + r, top - 1.5, o - r * 0.45, h - r, top - 1.15, o + r * 0.45, 'yYzZ');
    mb.pop();
  }
}
/** Muscular standing guardian for the gate niches: rock, wide stance, skirt cloth, raised arm with a club, topknot, flying scarf. */
function niou(mb, x, y, z, yaw, hex) {
  mb.push().translate(x, y, z).rotateY(yaw);
  mb.use(HC.stoneDark, M.STONE);
  lathe(
    mb,
    0,
    0,
    [
      [0.95, 0],
      [0.9, 0.35],
      [0.7, 0.62],
      [0, 0.62],
    ],
    7,
  );
  mb.use(hex);
  for (const s of [1, -1]) {
    mb.tube(
      [
        [s * 0.48, 0.6, 0.12],
        [s * 0.42, 1.05, 0.1],
        [s * 0.26, 1.75, 0],
      ],
      0.17,
      7,
    );
    mb.sphere(s * 0.5, 0.68, 0.22, 0.17, 7, 4, { sy: 0.6 });
    mb.sphere(s * 0.24, 2.86, 0.2, 0.27, 8, 5, { sy: 0.85 });
    mb.sphere(s * 0.52, 3.0, 0, 0.23, 8, 5);
  }
  mb.tube(
    [
      [0.52, 3.0, 0],
      [0.98, 3.05, 0.08],
      [0.9, 3.75, 0.2],
    ],
    0.15,
    7,
  ).tube(
    [
      [-0.52, 3.0, 0],
      [-0.88, 2.5, 0.12],
      [-0.6, 2.15, 0.42],
    ],
    0.15,
    7,
  );
  mb.sphere(0.9, 3.85, 0.2, 0.17, 7, 5).sphere(-0.55, 2.1, 0.46, 0.17, 7, 5);
  mb.sphere(0, 2.55, 0.02, 0.44, 10, 7, { sy: 1.25 });
  mb.cyl(0, 3.05, 0, 0.17, 0.3, 8, { cap: false });
  mb.sphere(0, 3.52, 0.05, 0.29, 10, 7, { sy: 1.1 });
  mb.cbox(0, 3.42, 0.32, 0.13, 0.13, 0.1, 'xXyYZ');
  mb.use(HC.ink).sphere(0, 3.93, -0.02, 0.13, 7, 5);
  for (const s of [1, -1]) {
    mb.push()
      .translate(s * 0.12, 3.62, 0.325)
      .rotateZ(s * 0.45)
      .cbox(0, 0, 0, 0.17, 0.055, 0.06, 'xXyYZ')
      .pop();
    mb.use(0xfaf5e8).cbox(s * 0.115, 3.53, 0.315, 0.1, 0.06, 0.05, 'xXyYZ');
    mb.use(HC.ink);
  }
  mb.cbox(0, 3.3, 0.3, 0.17, 0.045, 0.06, 'xXyYZ');
  lathe(
    mb.use(0x5f86b4),
    0,
    0,
    [
      [0.62, 1.15],
      [0.56, 1.5],
      [0.4, 2.02],
    ],
    9,
  );
  lathe(
    mb.use(HC.gold),
    0,
    0,
    [
      [0.43, 1.98],
      [0.47, 2.02],
      [0.47, 2.14],
      [0.43, 2.2],
    ],
    10,
  );
  mb.use(HC.gold).beam([0.9, 3.45, 0.2], [0.9, 4.35, 0.2], 0.09);
  const S = Array.from({ length: 9 }, (_, i, a = (i / 8) * Math.PI) => [
    Math.cos(a) * 1.02,
    2.5 + Math.sin(a) * 1.75,
    -0.3,
  ]);
  mb.use(0xe7d27a).tube(S, 0.06, 5);
  mb.pop();
}
/** Lantern gate: three bays, giant lantern in the middle, guardians left and right. */
function lanternGate(mb, z, lod) {
  mb.push().translate(0, 0, z).setSeed(11);
  const a = 7.4,
    b = 3.2;
  mb.use(HC.granite, M.STONE).box(-a - 1.4, 0, -b - 1.4, a + 1.4, 0.22, b + 1.4);
  const q = curvedRoof(
    mb,
    {
      ...SL,
      y: 8.6,
      a: a + 2.1,
      b: b + 3.0,
      type: 'gable',
      gs: 2.1,
      rise: 4.0,
      over: 3.0,
      lift: 0.5,
      th: 0.36,
      rib: 0.5,
      disc: HC.slateRidge,
      rw: 0.85,
      rh: 1.0,
      ceiling: true,
    },
    lod,
  );
  for (const x of [-a, -2.9, 2.9, a])
    for (const s of [b, 0, -b]) {
      if (lod) {
        mb.use(R).cbox(x, 0.2, s, 0.8, q.wallTop - 0.2, 0.8, 'xXzZ');
        continue;
      }
      const bt = q.wallTop - (s ? bracketDrop(0.62, 2, 0.9) : 0);
      post(mb, x, 0.22, s, 0.38, bt - 0.2, R);
      if (s) bracket(mb, x, bt, s, s > 0 ? 0 : Math.PI, 0.62, 2, R);
    }
  mb.use(R);
  for (const s of [1, -1]) {
    mb.box(-a, 6.0, s * b - 0.2, a, 6.6, s * b + 0.2, 'xXyYzZ');
    mb.use(HC.redDark).box(-a, 5.1, s * b - 0.14, a, 5.45, s * b + 0.14, 'xXyYzZ');
    mb.use(0xf4eee2).box(-a + 0.4, 6.6, s * b - 0.04, a - 0.4, q.wallTop, s * b + 0.04, 'zZ');
    mb.use(R);
  }
  for (const s of [1, -1]) {
    mb.use(0xf4eee2, M.PLASTER).box(s * a - 0.08, 0.22, -b + 0.38, s * a + 0.08, q.wallTop, b - 0.38, 'xX');
    mb.use(HC.redDark).box(s * 2.9 - 0.08, 0.22, -b + 0.38, s * 2.9 + 0.08, 5.1, b - 0.38, 'xX');
    mb.use(0x7f3b36, M.WOOD).box(s * 3.2, 0.22, -0.1, s * (a - 0.3), 5.1, 0.1, 'zZ');
    if (!lod)
      for (const f of [1, -1]) {
        niou(mb, s * 5.15, 0.22, f * 1.7, f > 0 ? 0 : Math.PI, f * s > 0 ? 0xcf6a52 : 0x6fa58a);
        mb.use(R);
        for (let i = 1; i < 12; i++) mb.cbox(s * (3.28 + (i * 3.75) / 12), 0.22, f * b, 0.07, 1.5, 0.07, 'xXzZ');
        mb.use(HC.redDark).box(s * 3.28, 1.7, f * b - 0.09, s * 7.02, 1.85, f * b + 0.09, 'yYzZ');
      }
  }
  paperLantern(mb, 0, 3.95, 0, 1.75, 4.1, { hex: 0xdf4334, ch: '云門', ink: 0x3b3a4c, gold: HC.gold, day: 40 }, lod);
  if (!lod) {
    mb.use(HC.woodDark).cyl(0, 5.9, 0, 0.09, 1.0, 8, { cap: false });
    plaque(mb, 0, 7.1, b + 0.24, 3.4, 1.05, '云见寺', { vertical: false });
    for (const s of [1, -1]) {
      paperLantern(mb, s * 5.15, 4.25, b + 0.75, 0.5, 1.5, { hex: 0xf4e6c0, ch: '云', ink: HC.redDark, day: 60 });
      mb.use(HC.woodDark).cyl(s * 5.15, 4.95, b + 0.75, 0.035, 0.6, 6, { cap: false });
      mb.beam([s * 5.15, 5.52, b + 0.05], [s * 5.15, 5.52, b + 0.85], 0.12);
    }
  }
  mb.pop();
}
/** Two storey gate with a hip-and-gable roof. */
function treasureGate(mb, z, lod) {
  mb.push().translate(0, 0, z).setSeed(12);
  const a = 10.6,
    b = 4.2,
    y = 0.5;
  mb.use(HC.granite, M.STONE).box(-a - 2, 0, -b - 2, a + 2, y, b + 2);
  const F2 = 9.2;
  frame(mb, a, b, y, F2 - 0.3, 5, 2, { panels: false, r: 0.42, br: 0.8, steps: 2 }, lod);
  for (const s of [1, -1]) {
    mb.use(0xf4eee2, M.PLASTER).box(s * a - 0.06, y, -b + 0.4, s * a + 0.06, F2 - 1.5, b - 0.4, 'xX');
    for (const t of [6.36]) mb.use(0x9a4238, M.WOOD).box(s * t - 0.1, y, -b + 0.42, s * t + 0.1, 6.6, b - 0.42, 'xX');
    mb.use(0x9a4238, M.WOOD).box(s * 6.6, y, -0.1, s * (a - 0.2), 6.6, 0.1, 'zZ');
    if (!lod) {
      niou(mb, s * 8.5, y, 2.0, 0, s > 0 ? 0xc96a50 : 0x7c9fc0);
      mb.push()
        .translate(s * 8.5, y + 3.3, -b - 0.3)
        .rotateX(-Math.PI / 2);
      const sole = Array.from({ length: 16 }, (_, i, q = (i / 16) * Math.PI * 2) => [
        Math.cos(q) * (0.95 + 0.12 * Math.sin(q)),
        Math.sin(q) * 2.0,
      ]);
      mb.use(0xdcc07c, M.WOOD).prism(sole, 0, 0.22, { bottom: true });
      mb.use(HC.redDark);
      mb.tube(
        [
          [-0.7, 0.2, 0.9],
          [-0.25, 0.42, -0.4],
          [0, 0.24, -1.2],
          [0.25, 0.42, -0.4],
          [0.7, 0.2, 0.9],
        ],
        0.09,
        6,
      );
      mb.pop();
    }
  }
  mb.use(HC.redDark, M.WOOD).box(-a - 1.9, F2 - 0.3, -b - 1.9, a + 1.9, F2, b + 1.9, 'xXyYzZ');
  const g = 1.75;
  railing(
    mb,
    [
      [-a - g, F2, b + g],
      [a + g, F2, b + g],
      [a + g, F2, -b - g],
      [-a - g, F2, -b - g],
      [-a - g, F2, b + g],
    ],
    { h: 1.1, every: 1.8, hex: R, cap: HC.gold },
    lod,
  );
  const q = curvedRoof(
    mb,
    {
      ...SL,
      y: 15.4,
      a: a + 3.4,
      b: b + 3.6,
      type: 'irimoya',
      inset: 4.2,
      rise: 5.6,
      over: 3.4,
      lift: 0.95,
      th: 0.42,
      rib: 0.55,
      disc: HC.gold,
      rw: 1.0,
      rh: 1.2,
    },
    lod,
  );
  frame(mb, a - 0.2, b - 0.0, F2, q.wallTop - 0.1, 5, 2, { r: 0.32, br: 0.68, steps: 3, base: false }, lod);
  for (const f of [0, 2]) {
    mb.push().rotateY((f * Math.PI) / 2);
    if (!lod) {
      for (const i of [-1, 1])
        latticeWindow(mb, i * 4.2 - 1.6, b, i * 4.2 + 1.6, b, F2 + 1.0, F2 + 3.1, {
          frame: R,
          bars: 0x5f9478,
          pane: 0xd9c38c,
        });
      doorLeaf(mb, -1.6, b, 1.6, b, F2 + 0.05, F2 + 3.1, { hex: HC.redDark });
      if (!f) plaque(mb, 0, F2 - 1.55, b + 0.5, 4.4, 1.25, '云见', { vertical: false });
    }
    mb.pop();
  }
  paperLantern(mb, 0, 4.6, 0, 1.45, 3.6, { hex: 0xdf4334, ch: '福', gold: HC.gold, ink: 0x3b3a4c, day: 40 }, lod);
  if (!lod) {
    mb.use(HC.woodDark).cyl(0, 6.3, 0, 0.08, 1.9, 8, { cap: false });
    for (const s of [1, -1]) {
      lathe(
        mb.use(0xb98a5e),
        s * 4.3,
        0,
        [
          [0.35, 2.4],
          [0.55, 2.7],
          [0.6, 4.6],
          [0.3, 5.3],
        ],
        10,
      );
      mb.use(HC.woodDark).cyl(s * 4.3, 5.2, 0, 0.06, 3.0, 6, { cap: false });
    }
  }
  mb.pop();
}
/** Main hall on a high podium with a huge roof. */
function mainHall(mb, z, lod) {
  mb.push().translate(0, 0, z).setSeed(13);
  const a = 17.5,
    b = 15.5,
    P = 3.2,
    pa = a + 5.2,
    pb = b + 5.2;
  mb.use(0xd8d4ca, M.STONE).box(-pa, -0.05, -pb, pa, P - 0.25, pb, 'xXzZ');
  mb.use(HC.granite, M.STONE).box(-pa - 0.25, P - 0.25, -pb - 0.25, pa + 0.25, P, pb + 0.25, 'xXyYzZ');
  steps(mb, -8.5, 8.5, pb + 0.26, pb + 6.8, P, 0.02, {}, lod);
  for (const s of [1, -1]) {
    mb.push().rotateY((s * Math.PI) / 2);
    steps(mb, -3, 3, pa + 0.26, pa + 6.6, P, 0.02, {}, lod);
    mb.pop();
  }
  if (!lod) {
    const e = 0.35;
    for (const s of [1, -1]) {
      railing(
        mb,
        [
          [s * 9.2, P, pb - e],
          [s * (pa - e), P, pb - e],
          [s * (pa - e), P, 3.6],
        ],
        { hex: R, cap: HC.gold, h: 1.15 },
      );
      railing(
        mb,
        [
          [s * (pa - e), P, -3.6],
          [s * (pa - e), P, -pb + e],
          [0, P, -pb + e],
        ],
        { hex: R, cap: HC.gold, h: 1.15 },
      );
      for (const x of [8.75, 2.9]) {
        mb.use(HC.redDark).beam([s * x, P + 0.95, pb + 0.2], [s * x, 0.95, pb + 6.7], 0.12);
        for (let i = 0; i < 5; i++) {
          const t = i / 4;
          mb.cbox(s * x, P - P * t - 0.02, pb + 0.43 + 6.2 * t, 0.12, 0.95, 0.12, 'xXzZ');
        }
      }
    }
  }
  const low = curvedRoof(
    mb,
    {
      ...SL,
      y: P + 7.4,
      a: a + 3.6,
      b: b + 3.6,
      type: 'skirt',
      run: 5.0,
      rise: 2.4,
      over: 3.4,
      lift: 0.8,
      th: 0.4,
      rib: 0.72,
      rafter: 0.75,
      disc: HC.gold,
      hipW: 0.5,
      hipH: 0.5,
    },
    lod,
  );
  frame(mb, a, b, P, low.wallTop, 7, 6, { r: 0.42, br: 0.85, steps: 2 }, lod);
  const a2 = a - 1.4,
    b2 = b - 1.4,
    y2 = P + 9.6,
    top = curvedRoof(
      mb,
      {
        ...SL,
        y: P + 12.4,
        a: a2 + 4.4,
        b: b2 + 4.4,
        type: 'irimoya',
        inset: 6.4,
        rise: 12.8,
        over: 4.2,
        curve: 0.5,
        lift: 1.3,
        th: 0.5,
        rib: 0.72,
        rafter: 0.8,
        disc: HC.gold,
        hipW: 0.6,
        hipH: 0.6,
        rw: 1.4,
        rh: 1.7,
        gs: 1.1,
      },
      lod,
    );
  frame(mb, a2, b2, y2, top.wallTop, 7, 6, { r: 0.3, br: 0.62, steps: 2, tie: 0.3, base: false }, lod);
  // porch: bow gable over the stairs
  gableDormer(
    mb,
    {
      z: b + 9.2,
      y: P + 6.3,
      hw: 8.4,
      rise: 3.6,
      depth: 9.5,
      kind: 'kara',
      hex: HC.slate,
      ridge: HC.slateRidge,
      soffit: 0xe9d9c4,
      board: HC.redDark,
      gable: 0xf4eee2,
      wall: false,
      th: 0.36,
    },
    lod,
  );
  for (const x of [-7.4, -2.6, 2.6, 7.4]) {
    const g = Math.abs(x) > 5 ? P + 5.95 : P + 5.95;
    if (lod) mb.use(R).cbox(x, 0, b + 8.2, 0.8, g, 0.8, 'xXzZ');
    else {
      post(mb, x, 0.9, b + 8.2, 0.36, g - 0.9, R);
      mb.use(HC.granite, M.STONE).cbox(x, 0, b + 8.2, 1.1, 0.95, 1.1, 'xXYzZ');
    }
  }
  mb.use(R).box(-7.6, P + 5.5, b + 7.98, 7.6, P + 6.05, b + 8.42, 'xXyYzZ');
  if (lod) paperScreen(mb, -7.2, b + 0.1, 7.2, b + 0.1, P + 0.3, P + 4.4, {}, lod);
  if (!lod) {
    // front: folding doors, giant lantern, offertory box, name board
    for (let i = -3; i <= 3; i++) {
      const w = (2 * a) / 7,
        x = i * w;
      if (Math.abs(i) < 2) {
        mb.use(0x4c4a5c).box(x - w / 2 + 0.42, P, b, x + w / 2 - 0.42, P + 4.7, b + 0.05, 'Z');
        paperScreen(mb, x - w / 2 + 0.5, b + 0.06, x + w / 2 - 0.5, b + 0.06, P + 0.02, P + 4.5, {
          panel: 1.0,
          frame: HC.redDark,
        });
      } else
        latticeWindow(mb, x - w / 2 + 0.7, b, x + w / 2 - 0.7, b, P + 1.0, P + 4.2, {
          frame: R,
          bars: 0x5f9478,
          pane: 0xd9c38c,
        });
    }
    for (const k of [1, 2, 3]) {
      mb.push().rotateY((k * Math.PI) / 2);
      const h = k & 1 ? b : a,
        o = k & 1 ? a : b,
        n = k & 1 ? 6 : 7,
        w = (2 * h) / n;
      for (let i = 0; i < n; i++) {
        const x = -h + (i + 0.5) * w;
        if (k !== 2 && i === 3) doorLeaf(mb, x - 1.7, o, x + 1.7, o, P, P + 4, { hex: HC.redDark });
        else
          latticeWindow(mb, x - w / 2 + 0.8, o, x + w / 2 - 0.8, o, P + 1.0, P + 4.0, {
            frame: R,
            bars: 0x5f9478,
            pane: 0xcbb98c,
            n: 8,
            simple: k === 2,
          });
      }
      mb.pop();
    }
    paperLantern(mb, 0, P + 3.9, b + 6.3, 1.5, 3.6, { hex: 0xdf4334, ch: '云', gold: HC.gold, ink: 0x3b3a4c, day: 40 });
    for (const s of [1, -1])
      paperLantern(mb, s * 5, P + 4.2, b + 6.3, 0.75, 1.9, { hex: 0xf4e6c0, ch: '福', ink: HC.redDark, day: 60 });
    mb.use(HC.woodDark);
    for (const x of [-5, 0, 5]) mb.cyl(x, P + 5, b + 6.3, 0.05, 1.9, 6, { cap: false });
    plaque(mb, 0, P + 10.9, b2 + 1.6, 4.6, 1.5, '云见寺', { vertical: false, tilt: 0.12 });
    mb.use(HC.wood, M.WOOD).box(-3.2, P, b + 3.2, 3.2, P + 0.95, b + 4.4, 'xXzZ');
    mb.use(HC.woodDark);
    for (let i = 0; i < 16; i++) mb.box(-3.1 + i * 0.4, P + 0.9, b + 3.25, -2.9 + i * 0.4, P + 1.02, b + 4.35, 'xXYzZ');
    mb.use(0x5c5561).quad(
      [-3.15, P + 0.8, b + 4.35],
      [3.15, P + 0.8, b + 4.35],
      [3.15, P + 0.8, b + 3.25],
      [-3.15, P + 0.8, b + 3.25],
    );
  }
  mb.pop();
}
/** Five storey pagoda on a plinth building. */
function pagoda(mb, x, z, lod) {
  mb.push().translate(x, 0, z).setSeed(14);
  const P = 4.6,
    w = 11.5;
  mb.use(0xf4eee2, M.PLASTER).box(-w, 0, -w, w, P - 0.3, w, 'xXzZ');
  mb.use(HC.granite, M.STONE).box(-w - 0.4, P - 0.3, -w - 0.4, w + 0.4, P, w + 0.4, 'xXyYzZ');
  for (let k = 0; k < 4; k++) {
    mb.push().rotateY((k * Math.PI) / 2);
    if (!lod) {
      mb.use(R);
      for (let i = 0; i <= 6; i++) mb.cbox(-w + 0.3 + (i * (2 * w - 0.6)) / 6, 0, w + 0.02, 0.5, P - 0.32, 0.36, 'xXZ');
      for (let i = 0; i < 6; i++)
        if (!(k === 0 && (i === 2 || i === 3)))
          latticeWindow(
            mb,
            -w + 0.95 + (i * (2 * w - 0.6)) / 6,
            w,
            -w + 3.05 + 0.6 + (i * (2 * w - 0.6)) / 6,
            w,
            1.3,
            3.2,
            { frame: R, bars: 0x5f9478, pane: 0xd9c38c, simple: true },
          );
      if (!k) {
        doorLeaf(mb, -3.2, w, -0.5, w, 0.02, 3, { hex: HC.redDark });
        doorLeaf(mb, 0.5, w, 3.2, w, 0.02, 3, { hex: HC.redDark });
      }
    }
    mb.pop();
  }
  const g = w - 0.1;
  railing(
    mb,
    [
      [-g, P, g],
      [g, P, g],
      [g, P, -g],
      [-g, P, -g],
      [-g, P, g],
    ],
    { hex: R, cap: HC.gold, h: 1.15 },
    lod,
  );
  let y = P;
  const H = [4.9, 4.55, 4.35, 4.15, 4.0];
  for (let i = 0; i < 5; i++) {
    const a = 4.9 - i * 0.42,
      over = 3.5 - i * 0.12,
      last = i === 4,
      ye = y + H[i],
      o = {
        ...SL,
        y: ye,
        a: a + over,
        b: a + over,
        over,
        lift: 0.75,
        th: 0.34,
        rib: 0.64,
        disc: HC.gold,
        hipW: 0.38,
        hipH: 0.4,
      };
    const q = last
      ? curvedRoof(mb, { ...o, type: 'pyramid', rise: 4.0 }, lod)
      : curvedRoof(mb, { ...o, type: 'skirt', run: over + 0.42, rise: 1.55 }, lod);
    frame(mb, a, a, y - (i ? 0.2 : 0), q.wallTop, 3, 3, { r: 0.24, br: 0.5, steps: 2, tie: 0.24, base: !i }, lod);
    if (!lod)
      for (let k = 0; k < 4; k++) {
        mb.push().rotateY((k * Math.PI) / 2);
        const c = a / 3;
        doorLeaf(mb, -c + 0.35, a, c - 0.35, a, y + 0.25, y + 2.45, { hex: HC.redDark });
        for (const s of [1, -1])
          paperScreen(mb, s * 2 * c - c * 0.62, a, s * 2 * c + c * 0.62, a, y + 0.85, y + 2.2, {
            frame: 0x5f9478,
            panel: 0.5,
            bars: false,
          });
        mb.pop();
      }
    else
      for (let k = 0; k < 4; k++) {
        mb.push().rotateY((k * Math.PI) / 2);
        paperScreen(mb, -a * 0.86, a + 0.02, a * 0.86, a + 0.02, y + 0.85, y + 2.2, {}, lod);
        mb.pop();
      }
    if (i) {
      const e = a + 0.85;
      mb.use(HC.redDark).box(-e, y + 0.02, -e, e, y + 0.2, e, 'xXyYzZ');
      railing(
        mb,
        [
          [-e, y + 0.2, e],
          [e, y + 0.2, e],
          [e, y + 0.2, -e],
          [-e, y + 0.2, -e],
          [-e, y + 0.2, e],
        ],
        { hex: R, h: 0.85, every: 1.5, r: 0.05 },
        lod,
      );
    }
    if (!lod)
      for (const sx of [1, -1])
        for (const sz of [1, -1])
          lathe(
            mb.use(HC.gold),
            sx * (a + over - 0.25),
            sz * (a + over - 0.25),
            [
              [0, ye - 0.55 + 0.55],
              [0.13, ye - 0.35 + 0.3],
              [0.17, ye - 0.45],
              [0, ye - 0.45],
            ].reverse(),
            6,
          );
    y = ye + (last ? 4.0 : 1.55);
  }
  finial(mb, 0, y - 0.15, 0, 53 - y, lod);
  mb.pop();
}
/** Row of lane shops along z, front towards local +x. */
const TRADE = [98, 103, 109, 101, 110, 50, 15, 97, 57, 106, 5, 107, 43, 23, 105, 33, 4, 54, 12, 22, 99, 28, 40, 8]; // sign slots
function shops(mb, x, z0, z1, dir, rng, lod, slot) {
  const n = Math.round((z1 - z0) / 3.7),
    w = (z1 - z0) / n,
    D = 4.6;
  mb.push()
    .translate(x, 0, (z0 + z1) / 2)
    .rotateY(dir > 0 ? Math.PI / 2 : -Math.PI / 2);
  const L = (z1 - z0) / 2; // local x along the lane, +z towards the lane
  const roof = curvedRoof(
    mb,
    {
      ...SL,
      hex: 0x6f9685,
      ridge: 0x547a6b,
      z: -D / 2,
      y: 3.75,
      a: L + 0.25,
      b: D / 2 + 0.7,
      type: 'gable',
      gs: 0.35,
      rise: 1.5,
      over: 0.7,
      lift: 0.04,
      th: 0.2,
      rib: 1.0,
      rafter: 0,
      rw: 0.4,
      rh: 0.45,
      hipW: 0.24,
      hipH: 0.24,
      orn: null,
      lattice: false,
      flat: true,
      fascia: R,
      soffit: 0xf4eee2,
      board: R,
    },
    lod,
  );
  mb.use(0xf4eee2, M.PLASTER).box(-L + 0.1, 0, -D, L - 0.1, 3.72, 0, lod ? 'xXzZ' : 'xXz');
  if (lod) {
    mb.use(R).box(-L, 2.7, 0, L, 3.3, 0.9, 'xXYyZ');
    mb.use(0x94704c, M.EMISSIVE).box(-L + 0.5, 0.4, 0, L - 0.5, 2.2, 0.12, 'Z');
    mb.pop();
    return;
  }
  mb.use(0xf4eee2).box(-L + 0.1, 3.5, -0.1, L - 0.1, roof.wallTop, 0, 'Z');
  mb.use(0xa07e56, M.EMISSIVE).box(-L + 0.1, 0.02, -2.4, L - 0.1, 3.4, -2.35, 'Z');
  mb.use(0xd9c7a8).box(-L + 0.1, 0, -2.35, L - 0.1, 0.12, 0.05, 'YZ');
  mb.use(0xfff0cf, M.EMISSIVE, 40).box(-L + 0.4, 3.32, -1.6, L - 0.4, 3.38, -1.2, 'y');
  mb.use(0xe9dcc4).box(-L + 0.1, 3.4, -2.35, L - 0.1, 3.45, 0, 'y');
  for (let i = 0; i <= n; i++) mb.use(R).cbox(-L + 0.1 + (i * (2 * L - 0.2)) / n, 0, -0.02, 0.2, 3.72, 0.24, 'xXzZ');
  mb.use(R).box(-L, 2.72, -0.02, L, 3.5, 0.1, 'yYZxX');
  for (let i = 0; i < n; i++) {
    const c = -L + (i + 0.5) * w,
      aw = rng.pick([0xe45a48, 0x4f8fc9, 0xf0b64a, 0x5fae82, 0xf2efe6, 0xe98aa6]);
    mb.sign('h', TRADE[(slot + i) % TRADE.length], c, 3.11, 0.13, Math.min(2.6, w - 0.6));
    const N = 6;
    for (let k = 0; k < N; k++) {
      const x0 = c - w / 2 + 0.25 + (k * (w - 0.5)) / N,
        x1 = x0 + (w - 0.5) / N;
      mb.use(k & 1 ? 0xf8f4ea : aw);
      mb.quad([x0, 2.28, 1.25], [x1, 2.28, 1.25], [x1, 2.68, 0.12], [x0, 2.68, 0.12]);
      mb.quad([x1, 2.27, 1.25], [x0, 2.27, 1.25], [x0, 2.67, 0.12], [x1, 2.67, 0.12]);
      mb.quad([x0, 2.08, 1.26], [x1, 2.08, 1.26], [x1, 2.28, 1.25], [x0, 2.28, 1.25]);
    }
    const t = rng.i(0, 3);
    mb.use(HC.woodPale, M.WOOD).box(c - w / 2 + 0.3, 0.12, -0.75, c + w / 2 - 0.3, 0.78, 0.5, 'xXYZz');
    const col = [
      [0xf2a9c0, 0xf7e3b0, 0x9fd0a8],
      [0xe9c06a, 0xc98a5a, 0xf0e2c0],
      [0x7fb2e0, 0xe2604c, 0xf4f1ea],
      [0xe9d9c3, 0xd98b66, 0x8cc66e],
    ][t];
    for (let k = 0; k < 6; k++) {
      const bx = c - w / 2 + 0.55 + (k * (w - 1.1)) / 5.5;
      mb.use(col[k % 3])
        .box(bx, 0.78, -0.6, bx + 0.38, 0.78 + rng.f(0.1, 0.34), -0.1, 'xXYZ')
        .box(bx, 0.78, 0.0, bx + 0.38, 0.78 + rng.f(0.06, 0.16), 0.42, 'xXYZ');
    }
    for (const yy of [1.2, 1.9]) {
      mb.use(HC.wood).box(c - w / 2 + 0.3, yy, -2.35, c + w / 2 - 0.3, yy + 0.06, -1.95, 'YyZ');
      for (let k = 0; k < 5; k++) {
        const bx = c - w / 2 + 0.45 + (k * (w - 0.9)) / 4.6;
        mb.use(col[(k + 1) % 3]).box(bx, yy + 0.06, -2.3, bx + 0.42, yy + rng.f(0.25, 0.5), -2.02, 'xXYZ');
      }
    }
    if (i % 2 === 0)
      paperLantern(mb, c + w / 2, 3.0, 0.62, 0.2, 0.56, { hex: i % 4 ? 0xf6ead0 : 0xe2483a, day: 60, ribs: 3 });
  }
  mb.use(HC.ink);
  for (let i = 1; i < n; i += 2) mb.beam([-L + i * w, 0.02 + 3.35, 0.1], [-L + i * w, 3.37, 0.7], 0.05);
  mb.use(0x9fb0a6, M.CORRUGATED).box(-L + 0.6, 0.05, -D - 0.06, L - 0.6, 2.4, -D - 0.03, 'z');
  mb.pop();
}
/** Temple office or sub-hall. a, b half sizes of the walls. */
function subHall(mb, x, z, yaw, a, b, { h = 4.4, red = false, seed = 20, rise = b * 0.8 } = {}, lod) {
  mb.push().translate(x, 0, z).rotateY(yaw).setSeed(seed);
  const post0 = red ? R : HC.woodDark;
  mb.use(HC.stoneWarm, M.STONE).box(-a - 1.5, 0, -b - 1.5, a + 1.5, 0.5, b + 1.5);
  const q = curvedRoof(
    mb,
    {
      ...SL,
      ...(red ? {} : { fascia: HC.wood, board: HC.wood, soffit: 0xe6d3b4, rafterHex: HC.wood }),
      y: 0.5 + h,
      a: a + 2,
      b: b + 2,
      type: 'irimoya',
      inset: 3,
      rise,
      over: 2,
      lift: 0.4,
      rib: 1.1,
      rafter: 1.6,
      disc: null,
      rw: 0.6,
      rh: 0.7,
      orn: HC.gold,
      flat: true,
    },
    lod,
  );
  mb.use(lod ? 0xbca985 : 0xf4eee2, lod ? M.EMISSIVE : M.PLASTER, 0).box(-a, 0.5, -b, a, q.wallTop, b, 'xXzZ');
  for (let k = 0; k < (lod ? 0 : 4); k++) {
    const H = k & 1 ? b : a,
      o = k & 1 ? a : b,
      n = Math.max(2, Math.round(H / 1.5));
    mb.push().rotateY((k * Math.PI) / 2);
    paperScreen(mb, -H + 0.4, o, H - 0.4, o, 0.6, 2.9, { panel: 2.2, frame: post0 });
    mb.use(post0);
    for (let i = 0; i <= n; i++) mb.cbox(-H + 0.2 + (i * (2 * H - 0.4)) / n, 0.5, o + 0.05, 0.24, h - 0.6, 0.2, 'xXZ');
    mb.box(-H, 3.3, o - 0.01, H, 3.55, o + 0.1, 'yYZ');
    mb.pop();
  }
  steps(mb, -2, 2, b + 1.5, b + 2.4, 0.5, 0.02, {}, lod);
  mb.pop();
}

export default {
  build(mb, lod, rng, { out }) {
    const near = lod === 0,
      tr = rng.fork('trees'),
      W = 110,
      D = 170,
      sh = rng.fork('shops'),
      placed = [],
      tree = (id, x, z, s = 1, y = 0) => {
        placed.push([x, z]);
        const sak = tr.i(9, 10),
          yaw = tr.f(0, 6.28);
        if (near) out.inst(id, x, y, z, yaw, s, tr.i(0, 200));
        else
          out.inst(
            id === 'tree_ginkgo' ? id : 'forest_tree',
            x,
            y,
            z,
            yaw,
            id === 'tree_ginkgo' ? s : 0.7 * s,
            id === 'tree_sakura' ? sak : 3,
          );
      };
    // ground: granite flags on the axis, gravel courts, lawns
    mb.use(HC.granite, M.STONE).box(-W, -2, -D, W, 0, D, 'xXzZ');
    ground(mb, 0, [
      [-W, -D, W, D, GRAVEL, M.GRAVEL],
      [-W, 146, W, D, PAVE, M.PAVING],
      [-4.4, 24, 4.4, 146, FLAG, M.STONE],
      ...(near
        ? [
            [-14, 24, -9, 142, PAVE, M.PAVING],
            [9, 24, 14, 142, PAVE, M.PAVING],
          ]
        : []),
      [-60, -62, 60, 24, 0xdfd9cb, M.PAVING],
      [-5, -68, 5, 24, FLAG, M.STONE],
      ...(near
        ? [
            [-60, -34, 60, -28, FLAG, M.STONE],
            [-92, 84, 92, 89, PAVE, M.PAVING],
            [-60, 23.2, 60, 24, 0xbfc4c4, M.STONE],
            [-60, -62, -59.2, 24, 0xbfc4c4, M.STONE],
            [59.2, -62, 60, 24, 0xbfc4c4, M.STONE],
            [-5.8, -68, -5, 24, 0xbfc4c4, M.STONE],
            [5, -68, 5.8, 24, 0xbfc4c4, M.STONE],
            [-52, -17, -5.8, -12, FLAG, M.STONE],
            [-36, 82, -20, 91, PAVE, M.PAVING],
          ]
        : []),
      [-W + 3, 30, -20, 80, GRASS, M.GRASS],
      [20, 94, W - 3, 140, GRASS, M.GRASS],
      [-W + 3, 94, -20, 140, GRASS, M.GRASS],
      [-W + 3, -D + 4, W - 3, -128, GRASS, M.GRASS],
      [-W + 3, -126, -36, -76, GRASS, M.GRASS],
      [62, -60, W - 3, 20, GRASS, M.GRASS],
      [36, -126, W - 3, -76, GRASS, M.GRASS],
      [20, 34, W - 3, 80, GRASS, M.GRASS],
    ]);
    lanternGate(mb, 150, lod);
    treasureGate(mb, 16, lod);
    mainHall(mb, -94, lod);
    pagoda(mb, -64, -14, lod);
    [
      [112, 138],
      [88, 110],
      [58, 84],
      [32, 56],
    ].forEach(([a, b], i) => {
      shops(mb, -4.5, a, b, 1, sh, lod, i * 7);
      shops(mb, 4.5, a, b, -1, sh, lod, 12 + i * 7);
    });
    // side precinct
    subHall(mb, -66, 58, Math.PI / 2, 15, 8, { seed: 21 }, lod);
    subHall(mb, -44, 118, Math.PI / 2, 9, 6.5, { seed: 22 }, lod);
    subHall(mb, 60, 56, -Math.PI / 2, 13, 8, { seed: 23 }, lod);
    subHall(mb, 82, -34, -Math.PI / 2, 9, 7, { red: true, seed: 24, h: 5.2 }, lod);
    subHall(mb, -80, -100, Math.PI / 2, 11, 8, { seed: 25 }, lod);
    subHall(mb, 0, -148, 0, 13, 7, { red: true, seed: 26 }, lod);
    // small shrine in the east corner
    if (near)
      for (let i = 0; i < 9; i++)
        torii(mb, 88, 0, 136 - i * 2.6, { w: 2.5, h: 3.2, r: 0.15, hex: 0xe2553d, top: 0x4a4c60, crest: null }, lod);
    subHall(mb, 88, 104, 0, 3.4, 3, { red: true, seed: 27, h: 3.6 }, lod);
    // bell tower
    mb.push().translate(44, 0, -12).setSeed(30);
    stoneWall(
      mb,
      [
        [-4.2, -4.2],
        [4.2, -4.2],
        [4.2, 4.2],
        [-4.2, 4.2],
      ],
      0,
      2.6,
      { batter: 0.9 },
      lod,
    );
    mb.use(HC.granite, M.STONE).box(-4.2, 2, -4.2, 4.2, 2.62, 4.2, 'Y');
    curvedRoof(
      mb,
      {
        ...SL,
        y: 7.4,
        a: 5.3,
        b: 5.3,
        type: 'irimoya',
        inset: 2.4,
        rise: 3.2,
        over: 2.0,
        lift: 0.4,
        rib: 0.55,
        disc: null,
        rw: 0.5,
        rh: 0.6,
        ceiling: true,
      },
      lod,
    );
    for (const i of [1, -1])
      for (const j of [1, -1])
        if (lod) mb.use(R).cbox(i * 3, 2.6, j * 3, 0.6, 5, 0.6, 'xXzZ');
        else post(mb, i * 3, 2.62, j * 3, 0.24, 4.9, R);
    for (const s of [1, -1])
      mb.use(R)
        .box(-3, 6.6, s * 3 - 0.14, 3, 7, s * 3 + 0.14, 'yYzZ')
        .box(s * 3 - 0.13, 6.61, -2.8, s * 3 + 0.13, 6.99, 2.8, 'xXyY');
    lathe(
      mb.use(0x6f9a8a),
      0,
      0,
      [
        [0.7, 4.2],
        [0.95, 4.2],
        [0.9, 4.6],
        [0.8, 5.8],
        [0.5, 6.3],
        [0, 6.45],
      ],
      lod ? 6 : 16,
    );
    if (near) {
      mb.use(HC.woodDark).beam([0, 6.8, -3], [0, 6.8, 3], 0.3);
      mb.use(HC.wood).cyl(0, 6.4, 0, 0.07, 0.3, 6);
      mb.beam([1.2, 4.8, 0], [3.6, 4.8, 0], 0.26);
    }
    mb.pop();
    // incense burner in the court
    mb.push().translate(0, 0, -36).setSeed(31);
    mb.use(HC.granite, M.STONE).cyl(0, 0, 0, 3.4, 0.3, near ? 24 : 8);
    lathe(
      mb.use(0x8d8f86),
      0,
      0,
      [
        [0.9, 0.3],
        [0.7, 0.8],
        [1.45, 1.25],
        [1.6, 1.7],
        [1.5, 1.9],
        [1.3, 1.9],
        [1.2, 1.55],
        [0, 1.55],
      ],
      near ? 20 : 6,
    );
    curvedRoof(
      mb,
      {
        y: 4.3,
        a: 3.2,
        b: 3.2,
        type: 'pyramid',
        rise: 1.7,
        over: 1.1,
        lift: 0.35,
        th: 0.2,
        hex: HC.copper,
        ridge: HC.copperRidge,
        soffit: HC.woodDark,
        fascia: HC.gold,
        rib: 0.4,
        rafter: 0.5,
        hipW: 0.2,
        hipH: 0.2,
        ceiling: true,
      },
      lod,
    );
    for (const i of [1, -1]) for (const j of [1, -1]) post(mb, i * 2, 0.3, j * 2, 0.14, 3.95, HC.woodDark, lod, false);
    if (near) {
      finial(mb, 0, 5.9, 0, 1.3, 0);
      mb.use(0xe9e4da);
      for (let i = 0; i < 16; i++) mb.cyl(tr.f(-0.8, 0.8), 1.5, tr.f(-0.8, 0.8), 0.022, tr.f(0.4, 0.7), 4);
    }
    mb.pop();
    basin(mb, 26, 0, -40, 0, { hex: R }, lod);
    // boundary: plaster walls, side gate openings
    const wall = (p) => plasterWall(mb, p, 0, { stripes: 3, h: 2.2, foot: HC.stoneDark, ribs: 2, loops: 0 }, lod);
    for (const s of [1, -1]) {
      wall([
        [s * 14, 144.8],
        [s * (W - 1), 144.8],
        [s * (W - 1), 90],
      ]);
      wall([
        [s * (W - 1), 82],
        [s * (W - 1), -28],
      ]);
      wall([
        [s * (W - 1), -36],
        [s * (W - 1), -D + 1],
        [s * 0.01, -D + 1],
      ]);
    }
    // pond garden behind the pagoda
    const nP = near ? 26 : 10,
      pond = Array.from({ length: nP }, (_, i, a = (i / nP) * Math.PI * 2) => [
        -70 + Math.cos(a) * (20 + 3 * Math.sin(2 * a)),
        -143 + Math.sin(a) * (7.5 + 1.8 * Math.cos(3 * a)),
      ]);
    mb.use(0xb7bdb8, M.STONE);
    prismRing(mb, pond, 0.6, -0.1, 0.28);
    mb.use(0x6fbcec, M.WATER_STILL).poly(pond, 0.13);
    vermilionBridge(mb, -66, -132, -154, 0.12, 0.12, { w: 2.4, c: 1.5, foot: -0.1 }, lod);
    // planting
    for (let i = 0; i < 6; i++) for (const s of [1, -1]) tree('tree_ginkgo', s * (22 + i * 14), 139.5, 0.95);
    for (const [x, z] of [
      [-26, 100],
      [-30, 134],
      [-56, 134],
      [-72, 100],
      [-92, 118],
      [-104, 100],
      [-90, 134],
      [30, 100],
      [46, 124],
      [64, 104],
      [68, 128],
      [34, 116],
      [-26, 72],
      [-28, 40],
      [-100, 40],
      [-102, 74],
      [26, 40],
      [30, 72],
      [92, 40],
      [100, 66],
      [84, 74],
      [-94, 2],
      [-98, -20],
      [-90, -40],
      [-42, 4],
      [-38, -36],
      [70, 12],
      [98, 0],
      [104, -24],
      [70, -54],
      [100, -56],
    ])
      tree(
        tr.chance(0.55) ? 'tree_sakura' : tr.pick(['tree_zelkova', 'tree_round_s', 'tree_pine']),
        x,
        z,
        tr.f(0.9, 1.1),
      );
    const lawns = [
        [-W + 5, 32, -20, 78],
        [22, 96, W - 5, 137],
        [-W + 5, 96, -20, 137],
        [64, -58, W - 5, 18],
        [22, 36, W - 5, 78],
      ],
      halls = [
        [-66, 58, 11, 19],
        [-44, 118, 10, 13],
        [60, 56, 12, 17],
        [82, -34, 11, 13],
        [88, 120, 7, 24],
      ]; // looser trees between the side halls
    for (let i = 0, n = 0; i < 900 && n < 46; i++) {
      const L = lawns[i % 5],
        x = tr.f(L[0], L[2]),
        z = tr.f(L[1], L[3]);
      if (
        halls.some((h) => Math.abs(x - h[0]) < h[2] + 2 && Math.abs(z - h[1]) < h[3] + 2) ||
        placed.some((p) => Math.hypot(p[0] - x, p[1] - z) < 7)
      )
        continue;
      n++;
      tree(
        tr.weighted(['forest_tree', 'tree_round_s', 'tree_sakura', 'tree_pine', 'tree_zelkova'], [4, 4, 3, 1.5, 1]),
        x,
        z,
        tr.f(0.7, 1),
      );
    }
    for (let i = 0, n = 0; i < 400 && n < 64; i++) {
      const x = tr.f(-105, 105),
        z = tr.f(-165, -78);
      if (
        (Math.abs(x) < 34 && z > -128) ||
        (Math.abs(x) < 20 && z > -162) ||
        (x < -64 && z > -116 && z < -84) ||
        (x < -44 && x > -96 && z < -130 && z > -157) ||
        placed.some((p) => Math.hypot(p[0] - x, p[1] - z) < 6.5)
      )
        continue;
      n++;
      const s = tr.f(0.7, 1);
      tree(tr.weighted(['forest_tree', 'tree_camphor', 'tree_sakura', 'tree_pine'], [6, 1, 1, 1]), x, z, s);
    }
    if (near) {
      for (let i = 0; i < 70; i++) {
        const L = lawns[i % 5],
          x = tr.f(L[0], L[2]),
          z = tr.f(L[1], L[3]);
        if (!halls.some((h) => Math.abs(x - h[0]) < h[2] && Math.abs(z - h[1]) < h[3]))
          shrub(mb, x, 0, z, tr.f(0.5, 1.1), tr);
      }
      for (const [x, z, h] of [
        [-92, -132, 5],
        [-50, -134, 4.6],
        [-46, -152, 5.5],
        [-30, 62, 5],
        [28, 60, 5],
        [-86, 32, 5.5],
      ])
        cloudPine(mb, x, 0, z, h, tr);
      for (let i = 0; i < 40; i++) {
        const s = i % 2 ? 1 : -1;
        shrub(mb, s * tr.f(38, 104), 0, tr.f(-126, -120), tr.f(0.5, 1), tr);
      }
      for (const s of [1, -1]) {
        hedge(mb, s * 21, 95, s * 84, 95, 0, 0.9, 0.8);
        hedge(mb, s * 21, 79, s * 50, 79, 0, 0.9, 0.8);
        guardian(mb, s * 7.5, 0, -52, 0, 1.15, 0);
        for (let i = 0; i < 5; i++) stoneLantern(mb, s * 8.5, 0, 2 - i * 10.5, 1.15);
        for (let i = 0; i < 4; i++) postLantern(mb, s * (20 + i * 11), 0, 27, { hex: HC.redDark });
      }
      // the court on a festival day: two rows of booths, tea umbrellas, banners, great trees in stone rings, a stage for drums
      const S = rng.fork('stalls'),
        FOOD = [50, 103, 57, 54, 109, 110, 27, 98, 22, 46],
        CL = [0xe45a48, 0x4f8fc9, 0xf0b64a, 0x5fae82, 0xe98aa6];
      for (let i = 0; i < 9; i++) stall(mb, 22 + i * 4.1, 0, -56.5, 0, S, { slot: FOOD[i % 10], hex: CL[(i * 2) % 5] });
      for (let i = 0; i < 9; i++)
        stall(mb, -22 - i * 4.1, 0, -56.5, 0, S, { slot: FOOD[(i + 5) % 10], hex: CL[(i * 3 + 1) % 5] });
      for (let i = 0; i < 6; i++)
        stall(mb, 19 + i * 4.3, 0, 21, Math.PI, S, { slot: FOOD[(i * 3) % 10], hex: CL[(i + 2) % 5] });
      for (const [x, z, a] of [
        [-26, -42, 0],
        [-32, -44, 0.5],
        [-38, -42.4, -0.3],
        [-44, -44, 0.2],
        [34, -24, 0.1],
        [40, -26, -0.4],
        [46, -24.6, 0.4],
        [-20, 8, 0],
        [-26, 6.5, 0.4],
      ])
        parasol(mb, x, 0, z, a, { hex: S.pick([0xd9483a, 0xd9483a, 0xf0ead8]) });
      for (let i = 0; i < 9; i++)
        for (const s of [1, -1])
          banner(mb, s * 17, 0, 36 + i * 12, Math.PI / 2, {
            hex: [0xe2604c, 0x5f8fd0, 0xf0b64a][i % 3],
            ch: ['云', '福', '寺'][i % 3],
            h: 4.6,
          });
      for (let i = 0; i < 6; i++)
        for (const s of [1, -1])
          banner(mb, s * 12.5, 0, 4 - i * 9, 0, {
            hex: i % 2 ? 0xf6f2e8 : 0xd9483a,
            ink: i % 2 ? HC.redDark : 0xf6f2e8,
            ch: i % 2 ? '云' : '福',
            h: 4.2,
          });
      for (const [x, z, k] of [
        [-24, -24, 'tree_ginkgo'],
        [24, -20, 'tree_ginkgo'],
        [38, 4, 'tree_zelkova'],
        [-38, 14, 'tree_sakura'],
        [56, -30, 'tree_sakura'],
        [-54, -50, 'tree_sakura'],
        [52, 14, 'tree_sakura'],
      ]) {
        treeRing(mb, x, 0, z, 2);
        out.inst(k, x, 0.28, z, S.f(0, 6.28), S.f(0.85, 1), S.i(0, 200));
      }
      mb.push().translate(-32, 0, -6).setSeed(35);
      mb.use(HC.woodPale, M.WOOD).box(-4, 0, -3, 4, 1.1, 3);
      mb.use(0xd9483a).box(-4.05, 0.2, 3, 4.05, 0.9, 3.04, 'xXyYZ');
      for (const i of [1, -1]) for (const j of [1, -1]) mb.use(R).cbox(i * 3.7, 1.1, j * 2.7, 0.2, 3.6, 0.2, 'xXzZ');
      curvedRoof(mb, {
        ...SL,
        y: 4.6,
        a: 4.9,
        b: 3.9,
        type: 'irimoya',
        inset: 1.9,
        rise: 1.7,
        over: 1.2,
        lift: 0.3,
        rib: 0.6,
        disc: null,
        rw: 0.4,
        rh: 0.45,
        hipW: 0.24,
        hipH: 0.24,
        flat: true,
        ceiling: true,
      });
      for (const [x, q] of [
        [0, 0.95],
        [-2.3, 0.55],
        [2.3, 0.55],
      ]) {
        mb.push()
          .translate(x, 1.1 + q + 0.35, 0)
          .rotateX(Math.PI / 2);
        lathe(
          mb.use(0xb5523c, M.PLAIN),
          0,
          0,
          [
            [q * 0.82, -q * 0.8],
            [q, -q * 0.3],
            [q, q * 0.3],
            [q * 0.82, q * 0.8],
          ],
          14,
        );
        lathe(
          mb.use(0xf6ead0),
          0,
          0,
          [
            [0, -q * 0.8],
            [q * 0.82, -q * 0.8],
          ],
          14,
        );
        lathe(
          mb.use(0xf6ead0),
          0,
          0,
          [
            [q * 0.82, q * 0.8],
            [0, q * 0.8],
          ],
          14,
        );
        mb.pop();
        for (const s of [1, -1])
          mb.use(HC.woodDark).cbox(x + s * q * 0.7, 1.1, 0, 0.12, q * 0.6 + 0.4, q * 1.2, 'xXzZ');
      }
      for (let i = 0; i < 8; i++)
        paperLantern(mb, -3.5 + i, 3.95, 3.5, 0.2, 0.55, { hex: i % 2 ? 0xf6ead0 : 0xe2483a, day: 60, ribs: 3 });
      mb.pop();
      // solid bodies for walk mode
      const B = (x, z, w, d, y0, y1) => out.block({ x, z, yaw: 0, w, d, y0, y1 });
      B(0, -94, 35, 31, 3, 30);
      B(-64, -14, 23, 23, 0, 46);
      B(-32, -6, 8, 6, 0, 5);
      for (const s of [1, -1]) {
        B(s * 5.15, 150, 4.6, 6.6, 0, 9);
        B(s * 8.5, 16, 4.4, 8.6, 0, 15);
        for (const [a, b] of [
          [112, 138],
          [88, 110],
          [58, 84],
          [32, 56],
        ])
          B(s * 6.8, (a + b) / 2, 4.6, b - a, 0, 5);
      }
      for (const [x, z, w, d] of [
        [-66, 58, 16, 30],
        [-44, 118, 13, 18],
        [60, 56, 16, 26],
        [82, -34, 14, 18],
        [-80, -100, 16, 22],
        [0, -148, 26, 14],
        [44, -12, 9, 9],
      ])
        B(x, z, w, d, 0, 6);
      // string of small lanterns over the lane
      for (const z of [57, 85.5, 111]) {
        mb.use(R)
          .cbox(-4.1, 0, z, 0.22, 5.6, 0.22, 'xXYzZ')
          .cbox(4.1, 0, z, 0.22, 5.6, 0.22, 'xXYzZ')
          .box(-4.4, 5.1, z - 0.13, 4.4, 5.4, z + 0.13, 'xXyYzZ');
        for (let i = 0; i < 7; i++)
          paperLantern(mb, -3 + i, 4.62, z, 0.24, 0.7, { hex: i % 2 ? 0xf6ead0 : 0xe2483a, day: 60, ribs: 4 });
      }
      for (const x of [26, 48, 70, 92])
        for (const s of [1, -1]) {
          treeRing(mb, s * x, 0, 157, 2);
          out.inst(x % 4 ? 'tree_sakura' : 'tree_pine', s * x, 0.28, 157, x, 0.9, x);
          out.inst('bench', s * (x + 11), 0, 157, 0);
          postLantern(mb, s * (x + 4), 0, 163, { hex: HC.redDark, h: 2.7, s: 1.1 });
          banner(mb, s * (x + 11), 0, 150, 0, { hex: x % 4 ? 0xd9483a : 0x5f8fd0, ch: x % 4 ? '祭' : '云', h: 4.8 });
        }
      for (const s of [1, -1]) stoneLantern(mb, s * 12, 0, 158, 1.7);
      mb.use(HC.stoneDark, M.STONE).cbox(-16, 0, 158, 2, 0.6, 1.6).cbox(-16, 0.6, 158, 1.2, 4.6, 0.9);
      plaque(mb, -16, 3.1, 158.49, 1.0, 3.4, '云见寺', { hex: 0xc6cac8, frame: 0xa9b0b2, ink: HC.ink });
      // fortune slips rack, prayer plaques, information board, benches
      for (const s of [1, -1]) {
        mb.setSeed(33);
        mb.use(HC.woodDark);
        for (let i = 0; i < 4; i++) mb.cbox(s * (20 + i * 2.2), 0, -10, 0.12, 1.9, 0.12, 'xXYzZ');
        for (let k = 0; k < 4; k++) mb.box(s * 20, 0.55 + k * 0.38, -10.03, s * 26.6, 0.6 + k * 0.38, -9.97, 'yYzZ');
        for (let i = 0; i < 66; i++)
          for (const k of [i % 4, (i + 2) % 4]) {
            const x = s * (20.25 + i * 0.095),
              y = 0.55 + k * 0.38;
            mb.use(tr.pick([0xf8f4ea, 0xf2ddc0, 0xf7d3da])).box(
              x - 0.035,
              y - tr.f(0.12, 0.24),
              -9.94,
              x + 0.035,
              y + 0.02,
              -9.9,
              'xXZ',
            );
          }
      }
      for (let i = 0; i < 6; i++)
        for (const s of [1, -1]) out.inst('bench', s * (18 + (i % 3) * 13), 0, i < 3 ? -20 : -46, i < 3 ? Math.PI : 0);
      for (const s of [1, -1]) {
        out.inst('bin', s * 14.5, 0, 90, 0);
        out.inst('vending_machine', s * 20.5, 0, 88.2, s > 0 ? -Math.PI / 2 : Math.PI / 2);
        out.inst('lamp_andon', s * 11.5, 0, 142, 0);
        for (let i = 0; i < 5; i++) out.inst('lamp_andon', s * 15.5, 0, 34 + i * 26, 0);
        for (let i = 0; i < 6; i++) out.inst('bollard', s * (3 + i * 3), 0, 168, 0);
      }
      out.inst('postbox', 17, 0, 147.4, 0);
      out.inst('map_board', -18, 0, 147.6, 0);
      const q = (x0, z0, x1, z1, y0, y1) =>
        out.walk([
          [x0, y0, z0],
          [x1, y0, z0],
          [x1, y1, z1],
          [x0, y1, z1],
        ]);
      q(-22, -114, 22, -73.6, 3.2, 3.2);
      q(-8.5, -73.6, 8.5, -66.6, 3.2, 0);
    }
  },
};
