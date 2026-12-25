// 澄川大坝 Sumikawa Dam: concrete gravity dam, crest 154 m, toe 96 m, 330 m long, five lift gates over a stepped spillway.
// Everything is written in heights above sea level; build() shifts it by the base height of the record. x along the crest, +z downstream.
// Upstream (-z): reservoir at 150 m, intake tower, debris boom. Downstream: two stilling pools, power house (+x), visitors' lawn (-x).
import { M } from '../../core/matids.js';
import { planter } from '../../core/plantkit.js';
import { bar, bush, hedge, lampPost, lerp, loft, railing, range, text, tree } from './rainbow_bridge.js';

const CREST = 154,
  LAKE = 150,
  HALF = 165,
  SP = 31.25; // SP half width of the spillway
const CON = [0xdfe3e3, 0xd6dcde, 0xe4e6e3, 0xdadfe0],
  TRIM = 0xeef0ec,
  DARK = 0xb7c2c9,
  STEEL = 0xe0563a,
  SLATE = 0x6d8199,
  CREAM = 0xf3eee1,
  LIGHT = 0xfff0cc,
  WATER = 0x5fb4ea,
  FOAM = 0xf0f9fd;
const ground = (x) => 100 + Math.max(0, Math.abs(x) - 80) * 0.635; // valley the dam is made for
const face = (y) => 4.6 + Math.max(0, 147 - y) * 0.76,
  chute = (y) => face(y) - 4.5; // z of the downstream faces
const PA = 102,
  POOLA = 99,
  POOLB = 97.4; // terrace beside the river, water levels of the two pools

/** Surface over an outline of [z, y] points, listed from the upstream foot over the top to the downstream foot. */
function sweep(mb, P, x0, x1) {
  for (let i = 1; i < P.length; i++) {
    const [a, b] = P[i - 1],
      [c, d] = P[i];
    mb.quad([x0, d, c], [x1, d, c], [x1, b, a], [x0, b, a]);
  }
}
/** Upright wall x0..x1 whose top follows [z, y] points down to the heights bot(z). */
function wing(mb, P, x0, x1, bot, ends = true) {
  for (let i = 1; i < P.length; i++) {
    const [a, b] = P[i - 1],
      [c, d] = P[i],
      p = bot(a),
      q = bot(c);
    if (c - a < 1e-6) {
      mb.quad([x0, d, c], [x1, d, c], [x1, b, a], [x0, b, a]);
      continue;
    }
    mb.quad([x0, d, c], [x1, d, c], [x1, b, a], [x0, b, a])
      .quad([x1, q, c], [x1, p, a], [x1, b, a], [x1, d, c])
      .quad([x0, p, a], [x0, q, c], [x0, d, c], [x0, b, a]);
  }
  if (ends) {
    const [a, b] = P[0],
      [c, d] = P[P.length - 1];
    mb.quad([x1, bot(a), a], [x0, bot(a), a], [x0, b, a], [x1, b, a]).quad(
      [x0, bot(c), c],
      [x1, bot(c), c],
      [x1, d, c],
      [x0, d, c],
    );
  }
}
/** Stair on the sloping face from (xa, ya) down to (xb, yb). */
function faceStair(mb, xa, ya, xb, yb) {
  const n = Math.round((ya - yb) / 0.3),
    w = 1.35;
  mb.use(TRIM, M.CONCRETE);
  const s = Math.sign(xb - xa),
    run = Math.abs(xb - xa) / n;
  for (let i = 0; i < n; i++) {
    const y = ya - i * 0.3,
      x = xa + s * i * run,
      z = face(y);
    mb.box(x, y - 2, z - 0.1, x + s * run, y, z + w, s > 0 ? 'XYZ' : 'xYZ');
  }
  const P = range(0, 1, 0.25).map((t) => {
    const y = lerp(ya, yb, t);
    return [lerp(xa, xb, t), y, face(y) + w - 0.1];
  });
  railing(mb, P, 1.9, 1.05, 0xf0f3f5);
}

// ------------------------------------------------------------------------------------------------- body
function body(mb, lod) {
  const E = range(SP, HALF, 14.86); // block joints
  for (const s of [-1, 1])
    for (let i = 1; i < E.length; i++) {
      const a = E[i - 1],
        b = E[i],
        x0 = s > 0 ? a : -b,
        x1 = s > 0 ? b : -a,
        yb = ground(a) - 14;
      mb.use(CON[(i * 2 + (s > 0 ? 1 : 0)) % 4], M.CONCRETE);
      sweep(
        mb,
        [
          [-6, yb],
          [-6, 153.1],
        ],
        x0,
        x1,
      );
      sweep(
        mb,
        [
          [4.6, 153.1],
          [4.6, 147],
          [face(yb), yb],
        ],
        x0,
        x1,
      );
      if (lod) continue;
      // joint: slim rib down the face, pilaster and corbel table under the crest, drain holes
      const x = s * a,
        y1 = ground(a) - 1;
      if (i > 1) {
        mb.use(DARK, M.CONCRETE);
        const w = 0.16,
          o = 0.07;
        mb.quad([x - w, y1, face(y1) + o], [x + w, y1, face(y1) + o], [x + w, 147, 4.6 + o], [x - w, 147, 4.6 + o]);
      }
      mb.use(0xc9d1d5, M.CONCRETE);
      for (let y = 142; y > y1 + 2; y -= 6) {
        const o = 0.04,
          h = 0.09;
        mb.quad(
          [x0, y - h, face(y - h) + o],
          [x1, y - h, face(y - h) + o],
          [x1, y + h, face(y + h) + o],
          [x0, y + h, face(y + h) + o],
        );
      } // lift joints
      mb.use(TRIM, M.CONCRETE).box(x - 0.8, 146.2, 4.6, x + 0.8, 153.1, 5.35, 'xXyZ');
      for (const c of range(a + 1.9, b - 1.9, 2.2)) {
        mb.box(s * c - 0.32, 151.7, 4.6, s * c + 0.32, 153.1, 5.55, 'xXyZ');
        mb.box(s * c - 0.2, 151.2, 4.6, s * c + 0.2, 151.7, 5.1, 'xXyZ');
      }
    }
  mb.use(CON[0], M.CONCRETE);
  for (const s of [-1, 1]) {
    const yb = ground(E[E.length - 2]) - 14,
      z1 = face(yb),
      q = [
        [-6, yb],
        [z1, yb],
        [4.6, 147],
        [4.6, 153.1],
        [-6, 153.1],
      ].map(([z, y]) => [s * HALF, y, z]);
    const t = (i, j, k) => (s > 0 ? mb.tri(q[k], q[j], q[i]) : mb.tri(q[i], q[j], q[k]));
    t(0, 1, 2);
    t(0, 2, 4);
    t(2, 3, 4);
  }
  // inspection walks with doors into the galleries, joined by stairs on the face
  for (const [y, xe] of [
    [136, 131],
    [118, 103],
  ])
    for (const s of [-1, 1]) {
      const x0 = s > 0 ? SP + 1.75 : -xe,
        x1 = s > 0 ? xe : -SP - 1.75,
        z = face(y);
      mb.use(TRIM, M.CONCRETE).box(x0, y - (lod ? 1.9 : 0.4), z - 0.1, x1, y, z + 1.6, lod ? 'xXYZ' : 'xXyYZ');
      {
        const g = lod ? 0.12 : 0.06;
        mb.use(LIGHT, M.EMISSIVE, 0).box(
          x0,
          y - (lod ? 0.6 : 0.34),
          z + 1.6,
          x1,
          y - 0.1,
          z + 1.6 + g,
          lod ? 'Z' : 'yYZ',
        );
      }
      if (lod) continue;
      railing(
        mb,
        [
          [x0, y, z + 1.5],
          [x1, y, z + 1.5],
        ],
        2.2,
      );
      for (let x = s * 46; Math.abs(x) < xe - 5; x += s * 29.7) {
        mb.use(TRIM, M.CONCRETE)
          .box(x - 1.3, y, z - 3, x + 1.3, y + 3, z + 0.35, 'xXYZ')
          .use(SLATE, M.PLAIN)
          .box(x - 0.6, y, z + 0.35, x + 0.6, y + 2.15, z + 0.42, 'xXYZ')
          .use(LIGHT, M.EMISSIVE, 40)
          .cbox(x, y + 2.4, z + 0.45, 0.5, 0.22, 0.2, 'xXyYZ');
      }
      for (let x = x0 + 1.2; x < x1; x += 3.6)
        mb.use(TRIM, M.CONCRETE).box(x - 0.2, y - 1.0, z - 0.1, x + 0.2, y - 0.4, z + 1.1, 'xXyZ');
    }
  if (!lod)
    for (const s of [-1, 1]) {
      faceStair(mb, s * 104, 146.6, s * 122, 136.2);
      faceStair(mb, s * 74, 135.8, s * 99, 118.2);
      faceStair(mb, s * 62, 117.8, s * 42, PA + 0.1);
      mb.use(SLATE, M.PLAIN)
        .box(s * 103.2 - 0.6, 146.6, 4.6, s * 103.2 + 0.6, 148.8, 4.68, 'xXYZ')
        .use(TRIM, M.CONCRETE)
        .box(s * 103.1 - 1.0, 144.6, 4.5, s * 103.1 + 0.88, 146.6, 5.98, 'xXYZ');
    }
}

// ------------------------------------------------------------------------------------------------- crest road
function crest(mb, lod) {
  const X = HALF + 5;
  mb.use(TRIM, M.CONCRETE).box(-X, 153.1, -6.6, X, 153.85, 5.6, 'xXyzZ');
  mb.use(0x969ea9, M.ASPHALT).box(-X, 153.85, -4, X, CREST, 3, 'Y');
  mb.use(0xd9d7d0, M.PAVING)
    .box(-X, 153.85, 3, X, CREST + 0.15, 5.05, 'Yz')
    .box(-X, 153.85, -6.05, X, CREST + 0.15, -4, 'YZ');
  for (const [a, b] of [
    [5.05, 5.6],
    [-6.6, -6.05],
  ]) {
    mb.use(CREAM, M.CONCRETE).box(-X, 153.85, a, X, 155.15, b, 'xXzZ');
    mb.use(TRIM, M.CONCRETE).box(-X, 155.15, a - 0.1, X, 155.35, b + 0.1, lod ? 'Y' : 'xXyYzZ');
  }
  mb.use(LIGHT, M.EMISSIVE, 0).box(-X, 153.3, 5.6, X, lod ? 153.6 : 153.45, lod ? 5.72 : 5.66, lod ? 'Z' : 'yYZ');
  if (lod) return;
  mb.use(0xf8f8f4, M.PLAIN);
  for (let x = -X + 2; x < X - 4; x += 10) mb.box(x, CREST, -0.58, x + 5, CREST + 0.028, -0.42, 'Y');
  for (const z of [-3.75, 2.6]) mb.box(-X, CREST, z, X, CREST + 0.028, z + 0.13, 'Y');
  for (let x = -HALF + 7; x < HALF; x += 14.86) {
    mb.use(TRIM, M.CONCRETE);
    mb.cbox(x, 153.85, 5.32, 1.1, 1.85, 0.86).cbox(x, 153.85, -6.32, 1.1, 1.85, 0.86);
    lampPost(mb, x, 155.7, 5.32, 3.2);
  }
  // drain grilles, benches at the look-outs, road studs
  for (let x = -150; x <= 150; x += 60)
    if (Math.abs(x) > 40) {
      mb.use(0xb98a5e, M.WOOD)
        .cbox(x + 4, CREST + 0.57, 4.5, 2.2, 0.08, 0.5)
        .use(0x7d8d9e, M.PLAIN)
        .cbox(x + 3.2, CREST + 0.15, 4.5, 0.1, 0.42, 0.4, 'xXzZ')
        .cbox(x + 4.8, CREST + 0.15, 4.5, 0.1, 0.42, 0.4, 'xXzZ')
        .use(0x5f86b8, M.PLAIN)
        .cyl(x + 7, CREST + 0.15, 4.6, 0.09, 1.1, 6)
        .cbox(x + 7, CREST + 1.25, 4.6, 0.26, 0.28, 0.5);
    }
}

// ------------------------------------------------------------------------------------------------- spillway
const OGEE = [
  [-10.5, 104],
  [-10.5, 141.5],
  [-9.7, 142.6],
  [-8, 143],
  [-5, 142.7],
  [-2, 141.6],
  [1, 139.9],
  [4, 137.6],
  [7, 134.8],
  [9, 132.6],
];
function spillway(mb, lod, rng) {
  mb.use(CON[2], M.CONCRETE);
  sweep(mb, lod ? [OGEE[0], OGEE[1], OGEE[3], OGEE[6], OGEE[9]] : OGEE, -SP, SP);
  const Z = [];
  {
    let y = 132.6,
      z = 9;
    Z.push([z, y]);
    if (lod) Z.push([chute(POOLA - 2), POOLA - 2]);
    else {
      while (y > POOLA - 1.4) {
        const z2 = Math.max(z + 0.3, chute(y - 1.25));
        Z.push([z2, y]);
        y -= 1.25;
        z = z2;
        Z.push([z, y]);
      }
    }
  }
  for (let k = 0; k < Z.length - 1; k++) {
    mb.use(lod ? 0xc6cfd4 : k & 1 ? 0xc4ced4 : CON[2], M.CONCRETE);
    sweep(mb, [Z[k], Z[k + 1]], -SP, SP);
  }
  // training walls along the chute and around the pools
  const top = [
      [8.4, 147],
      [12, 144.2],
      [chute(124), 132],
      [chute(106), 114],
      [chute(100) + 2, 107.4],
      [44, 104.4],
      [60, 103],
      [80, 102.4],
      [84, 101],
    ],
    bot = (z) => (z < 38 ? Math.max(90, 147 - (z + 6) / 0.76 - 6) : 88);
  mb.use(CON[3], M.CONCRETE);
  for (const s of [-1, 1]) {
    wing(mb, top, s > 0 ? SP : -SP - 1.75, s > 0 ? SP + 1.75 : -SP, bot);
  }
  if (!lod)
    for (const s of [-1, 1])
      railing(
        mb,
        top.slice(4).map(([z, y]) => [s * (SP + 0.9), y, z]),
        2.2,
      );
  mb.use(LIGHT, M.EMISSIVE, 0);
  for (const s of [-1, 1])
    for (let i = 1; i < 6; i++) {
      const [a, b] = top[i - 1],
        [c, d] = top[i],
        x = s * (SP - (lod ? 0.12 : 0.05)),
        o0 = lod ? 1.1 : 0.7,
        q = [
          [x, b - o0, a],
          [x, b - 0.4, a],
          [x, d - 0.4, c],
          [x, d - o0, c],
        ];
      mb.quad(...(s > 0 ? q.reverse() : q));
    }
  // two stilling pools with counter weirs and an apron of low steps into the river
  mb.use(WATER, M.WATER_STILL)
    .box(-SP, 90, chute(POOLA) - 1, SP, POOLA, 57.5, 'Y')
    .box(-SP, 90, 60.5, SP, POOLB, 78, 'Y');
  mb.use(TRIM, M.CONCRETE);
  sweep(
    mb,
    [
      [57.5, 92],
      [57.5, POOLA - 0.12],
      [59.3, POOLA - 0.12],
      [60.5, 92],
    ],
    -SP,
    SP,
  );
  sweep(
    mb,
    [
      [78, 92],
      [78, POOLB - 0.12],
      [80, POOLB - 0.12],
      [80, 96.4],
      [83, 96.4],
      [83, 95.4],
      [86, 95.4],
      [86, 88],
    ],
    -SP,
    SP,
  );
  mb.use(FOAM, M.PLAIN);
  sweep(
    mb,
    [
      [57.4, POOLA + 0.05],
      [59.4, POOLA + 0.03],
      [60.75, POOLB + 0.1],
      [62.4, POOLB + 0.06],
    ],
    -SP + 0.4,
    SP - 0.4,
  );
  sweep(
    mb,
    [
      [77.9, POOLB + 0.05],
      [80.1, POOLB + 0.03],
      [80.15, 96.52],
      [83.1, 96.5],
      [83.15, 95.52],
      [86.1, 95.5],
      [86.2, 90],
    ],
    -SP + 0.4,
    SP - 0.4,
  );
  if (!lod) {
    mb.use(TRIM, M.CONCRETE);
    for (const [z, y, n] of [
      [50, POOLA + 0.9, 8],
      [70, POOLB + 0.8, 7],
    ])
      for (let i = 0; i < n; i++) {
        const x = -SP + ((i + 0.5) * SP * 2) / n;
        mb.cbox(x, 92, z, 2.2, y - 92, 2.4);
      }
  }
  // piers, gates and the gate house bridge
  for (let i = 0; i < 6; i++) {
    const x = -30 + i * 12;
    mb.use(TRIM, M.CONCRETE);
    const n = lod ? 2 : 6,
      nose = [];
    for (let k = 0; k <= n; k++) {
      const a = Math.PI + (k / n) * Math.PI;
      nose.push([x + Math.cos(a) * 1.25, -13 + Math.sin(a) * 1.25]);
    }
    const P = [...nose, [x + 1.25, 8.4], [x - 1.25, 8.4]];
    loft(mb, P, 104, P, 153.1, true);
    if (i && i < 5) {
      mb.use(TRIM, M.CONCRETE);
      wing(
        mb,
        [
          [8.4, 141],
          [13, 133.5],
          [15, 129.2],
        ],
        x - 0.7,
        x + 0.7,
        (z) => 147 - (z + 6) / 0.76 - 8,
      );
    }
  }
  for (let i = 0; i < 5; i++) {
    const a = -28.75 + i * 12,
      b = a + 9.5,
      up = i === 2 ? 1.3 : 0;
    mb.use(STEEL, M.PLAIN).box(a, 143.05 + up, -8.5, b, 151.6 + up, -8.1, up ? 'yzZY' : 'zZY');
    if (lod) continue;
    mb.use(0xc9472f, M.PLAIN);
    for (let y = 144; y < 151.5; y += 1.45) mb.box(a, y + up, -8.1, b, y + 0.35 + up, -7.55, 'yYZ');
    for (const x of [a + 0.6, a + 3.4, a + 6.1, b - 0.6])
      mb.box(x - 0.18, 143.1 + up, -8.1, x + 0.18, 151.5 + up, -7.4, 'xXYZ');
    mb.use(DARK, M.PLAIN);
    for (const x of [a + 1.6, b - 1.6]) mb.box(x - 0.07, 151.5 + up, -8.35, x + 0.07, 158.2, -8.2, 'xXzZ');
    for (const x of [a, b]) mb.box(x - (x === b ? 0.3 : 0), 143, -9, x + (x === a ? 0.3 : 0), 153.1, -8.55, 'xXzZ');
  }
  // water let through the middle gate: strands of different width falling over the steps
  {
    let x = -4.4;
    const lift = 0.42;
    while (x < 4.3) {
      const w = Math.min(4.6 - x, lod ? 3.1 : rng.f(0.7, 1.8)),
        c = lod ? [0xc4e4f5, FOAM, 0xd2ebf7][Math.round((x + 4.4) / 3.1) % 3] : rng.pick([FOAM, 0xdcf0f9, 0xc4e4f5]),
        o = lod ? 0.6 : lift + rng.f(-0.12, 0.12),
        P = [
          [-7.4, 143 + 1.1],
          [-5, 143.6],
          [-2, 142.4],
          [1, 140.6],
          [4, 138.3],
          [7, 135.5],
          [9, 133.3],
        ].map(([z, y]) => [z + o * 0.4, y - 0.5 + o]);
      for (const y of lod ? [POOLA] : [132.7, 126, 118, 110, 104, POOLA]) P.push([chute(y) + 0.75 + o, y + 0.2]);
      mb.use(c, M.PLAIN);
      sweep(mb, P, x, x + w);
      if (!lod)
        for (const [q, sx] of [
          [x, -1],
          [x + w, 1],
        ])
          for (let k = 1; k < P.length; k++) {
            const [a, b] = P[k - 1],
              [e, d] = P[k],
              t = 1.3;
            const f = [
              [q, b, a],
              [q, d, e],
              [q, d - t, e],
              [q, b - t, a],
            ];
            sx > 0 ? mb.quad(...f) : mb.quad(...f.reverse());
          }
      x += w;
    }
  }
  if (!lod) {
    mb.use(FOAM, M.PLAIN);
    for (let i = 0; i < 16; i++)
      mb.sphere(rng.f(-6, 6), POOLA - 0.1, chute(POOLA) + rng.f(0.6, 4.5), rng.f(0.5, 1.3), 7, 3, {
        half: true,
        sy: 0.45,
      });
  }
  gatehouse(mb, lod);
}
function gatehouse(mb, lod) {
  const y0 = 153.1,
    y1 = 158.2,
    y2 = 161.9,
    za = -12.6,
    zb = -6.75;
  for (let i = 0; i < 6; i++) {
    const x = -30 + i * 12;
    mb.use(CREAM, M.PLASTER).box(x - 1.15, y0, za + 0.25, x + 1.15, y1, zb - 0.25, 'xXzZ');
    if (!lod) {
      mb.use(SLATE, M.PLAIN)
        .box(x - 0.5, CREST + 0.15, zb - 0.25, x + 0.5, CREST + 2.3, zb - 0.18, 'xXYZ')
        .use(TRIM, M.PLAIN)
        .box(x - 0.75, CREST + 2.6, zb - 0.25, x + 0.75, CREST + 2.75, zb + 0.55, 'xXyYZ')
        .use(LIGHT, M.EMISSIVE, 40)
        .cbox(x, CREST + 3.1, zb - 0.12, 0.4, 0.4, 0.24, 'xXyYZ')
        .use(CREAM, M.CONCRETE)
        .box(x - 1.2, 153.1, zb - 0.24, x + 1.2, CREST + 0.15, -6.62, 'xXY');
    }
  }
  mb.use(CREAM, M.PLASTER);
  const w = 32.2;
  mb.box(-w, y1, za, w, y1 + 0.35, zb, 'xXyzZ');
  mb.facadeBox(-w, za, w, zb, y1 + 0.35, y2, M.WIN_RIBBON, 2.4, 3.2, CREAM);
  mb.use(TRIM, M.PLAIN);
  if (!lod)
    for (let i = 0; i < 6; i++) {
      const x = -30 + i * 12;
      mb.use(TRIM, M.PLASTER).box(x - 1.25, y1 - 0.15, za - 0.18, x + 1.25, y2, zb + 0.18, 'xXyzZ');
    }
  mb.use(0x5f7a96, M.ROOF_METAL);
  for (let i = 0; i < 5; i++) {
    const x = -30 + i * 12;
    mb.hip(x + (i ? 0.12 : -2.2), za, x + (i < 4 ? 11.88 : 14.2), zb, y2, 1.7, { over: 0, th: 0.3 });
  }
  mb.use(TRIM, M.PLASTER).box(-w - 0.3, y2 - 0.35, za - 0.35, w + 0.3, y2 + 0.05, zb + 0.35, lod ? 'xXzZ' : 'xXyzZ');
  mb.use(DARK, M.ROOF_FLAT);
  for (const [a, b] of [
    [za - 0.35, za],
    [zb, zb + 0.35],
  ])
    mb.box(-w - 0.3, y2, a, w + 0.3, y2 + 0.05, b, 'Y');
  // middle turret with the name of the dam
  mb.use(CREAM, M.PLASTER)
    .box(-3.4, y2 + 0.05, za - 0.6, 3.4, 166.6, zb + 0.6, 'xXzZ')
    .use(TRIM, M.PLASTER)
    .box(-3.8, 166.6, za - 1, 3.8, 167.1, zb + 1, 'xXyzZY')
    .use(0x5f7a96, M.ROOF_METAL)
    .hip(-3.5, za - 0.7, 3.5, zb + 0.7, 167.1, 2.6, { over: 0, th: 0.25 });
  mb.use(TRIM, M.PLAIN).cyl(0, 169.4, (za + zb) / 2, 0.09, 4.4, 5);
  mb.use(0x3f8fd0, M.PLAIN).box(0.09, 172.2, (za + zb) / 2 - 0.02, 2.4, 173.6, (za + zb) / 2 + 0.02, 'XyYzZ');
  mb.use(LIGHT, M.EMISSIVE, 70)
    .push()
    .translate(0, 164.2, zb + 0.6)
    .rotateX(Math.PI / 2)
    .cyl(0, 0, 0, 1.45, 0.14, lod ? 10 : 24)
    .pop();
  if (lod) return;
  mb.use(SLATE, M.PLAIN)
    .box(-0.06, 164.2, zb + 0.74, 0.06, 165.3, zb + 0.79, 'xXyYZ')
    .box(0.06, 164.14, zb + 0.74, 0.8, 164.26, zb + 0.79, 'xXyYZ');
}

// ------------------------------------------------------------------------------------------------- intake tower and boom
function lakeSide(mb, lod) {
  const x = 72,
    z = -27,
    n = lod ? 8 : 20;
  mb.use(CON[0], M.CONCRETE)
    .cyl(x, 96, z, 6.4, 40, n, { r1: 5.4, cap: false })
    .cyl(x, 136, z, 5.4, 18.4, n, { cap: false });
  mb.use(TRIM, M.CONCRETE).cyl(x, CREST + 0.4, z, 7.0, 0.7, n, { capBottom: true });
  mb.cyl(x, CREST - 1, z, 5.4, 1.4, n, { r1: 6.4, cap: false });
  mb.use(CREAM, M.PLASTER).cyl(x, CREST + 1.1, z, 4.5, 4.4, n, { cap: false });
  mb.use(0x5f7a96, M.ROOF_METAL)
    .cyl(x, CREST + 5.5, z, 5.3, 0.3, n, { capBottom: true, cap: false })
    .cyl(x, CREST + 5.8, z, 5.3, 3.2, n, { r1: 0.35 });
  mb.use(TRIM, M.PLAIN).cyl(x, CREST + 9, z, 0.3, 1.6, 6, { r1: 0.04 });
  const yb = CREST + 0.1;
  mb.use(TRIM, M.CONCRETE).box(x - 1.5, yb - 0.9, z + 6.2, x + 1.5, yb + 0.2, -6.62, 'xXyY');
  if (lod) {
    mb.use(0x9cc7ea, M.PLAIN)
      .cyl(x, CREST + 2.4, z, 4.62, 1.8, n, { cap: false })
      .use(LIGHT, M.EMISSIVE, 0)
      .cyl(x, CREST + 2.6, z, 4.74, 0.8, n, { cap: false });
    return;
  }
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * 6.283;
    mb.push().translate(x, 0, z).rotateY(a);
    mb.use(0x9cc7ea, M.GLASS)
      .cbox(0, CREST + 2.3, 4.46, 1.3, 2.1, 0.14, 'xXyYZ')
      .use(LIGHT, M.EMISSIVE, 0)
      .box(-0.52, CREST + 2.42, 4.53, 0.52, CREST + 3.3, 4.57, 'Z');
    mb.use(TRIM, M.PLASTER).cbox(1.18, CREST + 1.1, 4.3, 0.36, 4.4, 0.5, 'xXZ');
    mb.use(DARK, M.PLAIN);
    if (i % 2 === 0) for (let k = -3; k <= 3; k++) mb.cbox(k * 0.42, 138, 5.3, 0.14, 11.4, 0.5, 'xXZ');
    mb.use(TRIM, M.CONCRETE).cbox(1.45, 136, 5.4, 0.5, 18, 0.8, 'xXZ');
    mb.pop();
  }
  const R = Array.from({ length: 25 }, (_, i) => {
    const a = 0.24 + (i / 24) * (6.283 - 0.48);
    return [x + Math.sin(a) * 6.75, CREST + 1.1, z + Math.cos(a) * 6.75];
  });
  railing(mb, R, 1.8);
  for (const s of [-1, 1])
    railing(
      mb,
      [
        [x + s * 1.4, yb + 0.2, z + 6.9],
        [x + s * 1.4, yb + 0.2, -6.7],
      ],
      2,
    );
  mb.use(TRIM, M.CONCRETE).box(x - 1.5, yb + 0.2, z + 6.2, x + 1.5, CREST + 0.7, z + 6.75, 'xXYZ');
  mb.use(SLATE, M.PLAIN)
    .cbox(x, CREST + 1.1, z + 4.5, 1.2, 2.2, 0.16, 'xXYZ')
    .use(LIGHT, M.EMISSIVE, 40)
    .cbox(x, CREST + 3.6, z + 4.6, 0.5, 0.3, 0.3);
  mb.use(CON[1], M.CONCRETE).cbox(x, 110, z + 13, 2, yb - 0.9 - 110, 2, 'xXzZ');
  // gauge boards on a pier, floating boom in front of the gates
  for (let y = 146; y < 153; y++)
    mb.use(y & 1 ? 0xe0563a : 0xf8f8f4, M.PLAIN).cbox(-30, y, -14.33, 0.55, 1, 0.16, 'xXzyY');
  let p = null;
  for (let i = 0; i <= 64; i++) {
    const t = i / 32 - 1,
      q = [t * 122, LAKE + 0.12, -43 + 27 * t * t * t * t];
    mb.use(0xf28a3c, M.PLAIN).cyl(q[0], LAKE - 0.5, q[2], 0.62, 1.05, 8, { r1: 0.5 });
    if (p) {
      mb.use(0xf6c23e, M.PLAIN);
      bar(mb, p, q, 0.22, 0.22);
    }
    p = q;
  }
}

// ------------------------------------------------------------------------------------------------- power house terrace (+x) and lawn (-x)
function powerhouse(mb, lod, rng) {
  const x0 = SP + 1.75,
    x1 = 96,
    zb = face(PA) - 0.6,
    zf = 70;
  mb.use(CON[1], M.CONCRETE);
  mb.box(x0, 84, zb, x1, PA - 0.2, zf, 'XZ');
  mb.use(0xd6d3cb, M.PAVING).box(x0, PA, zb, x1, PA, zf, 'Y');
  mb.use(TRIM, M.CONCRETE).box(x0, PA - 0.2, zb, x1 + 0.2, PA + 0.35, zf + 0.2, 'XZy');
  mb.box(x0, PA, zf - 0.4, x1 + 0.2, PA + 0.35, zf + 0.2, 'Yz').box(
    x1 - 0.4,
    PA,
    zb,
    x1 + 0.2,
    PA + 0.35,
    zf - 0.4,
    'Yx',
  );
  // generator hall with a segmental roof, lower switchgear wing, tail race under the front
  const a = 43,
    b = 79,
    c = 47.5,
    d = 64,
    H = PA + 12.5;
  mb.use(CREAM, M.PLASTER);
  const bays = 6,
    bw = (b - a) / bays;
  mb.box(a, PA, c, b, H, d, 'xXzZ');
  mb.use(CON[1], M.CONCRETE).box(a - 0.25, PA, c - 0.25, b + 0.25, PA + 1.3, d + 0.25, 'xXzZY');
  const n = lod ? 4 : 12,
    P = range(0, 1, 1 / n).map((t) => [c - 0.7 + (d - c + 1.4) * t, H + 0.35 + 3.4 * Math.sin(Math.PI * t)]);
  mb.use(0x7f9db4, M.ROOF_METAL);
  sweep(mb, P, a - 0.7, b + 0.7);
  mb.use(TRIM, M.PLASTER).box(a - 0.7, H, c - 0.7, b + 0.7, H + 0.35, d + 0.7, 'xXyzZ');
  mb.use(CREAM, M.PLASTER);
  for (const s of [-1, 1])
    for (let i = 1; i < P.length; i++) {
      const x = s > 0 ? b + 0.7 : a - 0.7,
        q = [
          [x, H + 0.35, P[i - 1][0]],
          [x, H + 0.35, P[i][0]],
          [x, P[i][1], P[i][0]],
          [x, P[i - 1][1], P[i - 1][0]],
        ];
      if (s > 0) mb.quad(q[1], q[0], q[3], q[2]);
      else mb.quad(...q);
    }
  for (let i = 0; i < bays; i++) {
    const x = a + (i + 0.5) * bw;
    for (const s of [1, -1]) {
      const z = s > 0 ? d : c,
        k = (u, v, o) => [x + u * s, v, z + s * o];
      const W = 1.9,
        y0 = PA + 2.6,
        y1 = PA + 9.2; // tall arched windows
      const arch = [
        [-W, y0],
        [W, y0],
      ];
      const m = lod ? 4 : 8;
      for (let j = 0; j <= m; j++) {
        const t = (Math.PI * j) / m;
        arch.push([Math.cos(t) * W, y1 + Math.sin(t) * W]);
      }
      mb.use(TRIM, M.PLASTER);
      const big = arch.map(([u, v]) => [u * 1.18, v < y0 + 0.01 ? v - 0.3 : v > y1 ? y1 + (v - y1) * 1.18 : v]);
      const fan = (A, o) => {
        for (let j = 1; j < A.length - 1; j++)
          mb.tri(k(A[0][0], A[0][1], o), k(A[j][0], A[j][1], o), k(A[j + 1][0], A[j + 1][1], o));
      };
      fan(big, 0.12);
      mb.use(0x8fc3e6, M.GLASS);
      fan(arch, 0.18);
      mb.use(LIGHT, M.EMISSIVE, 0);
      const wq = (u0, v0, u1, v1, o) => mb.quad(k(u0, v0, o), k(u1, v0, o), k(u1, v1, o), k(u0, v1, o));
      if (lod) {
        wq(-W + 0.25, y0 + 0.3, W - 0.25, y0 + 2.0, 0.3);
        continue;
      }
      wq(-W + 0.25, y0 + 0.3, -0.12, y0 + 2.0, 0.22);
      wq(0.12, y0 + 0.3, W - 0.25, y0 + 2.0, 0.22);
      mb.use(TRIM, M.PLAIN);
      wq(-0.07, y0, 0.07, y1 + W, 0.26);
      for (const v of [y0 + 2.2, y0 + 4.4, y1]) wq(-W, v - 0.06, W, v + 0.06, 0.29);
    }
    if (!lod) {
      for (const xx of [a + i * bw, ...(i === bays - 1 ? [b] : [])])
        for (const s of [1, -1])
          mb.use(TRIM, M.PLASTER).box(
            xx - 0.42,
            PA + 1.3,
            s > 0 ? d : c,
            xx + 0.42,
            H,
            (s > 0 ? d : c) + s * 0.42,
            s > 0 ? 'xXZ' : 'xXz',
          );
      mb.use(SLATE, M.ROOF_METAL).cbox(x, H + 3.2, (c + d) / 2, 2.4, 1.5, 3, 'xXYzZ');
    }
  }
  mb.use(CREAM, M.PLASTER).box(b, PA, c + 2, 91, PA + 5.2, 58, 'XzZ');
  mb.facade(b + 0.4, 58.06, 91 - 0.3, 58.06, PA + 0.9, PA + 4.6, M.WIN_PUNCHED, 2.6, 3.7, CREAM);
  mb.use(CREAM).flatRoof(b, c + 2, 91.2, 58.2, PA + 5.2, { ph: 0.6 });
  // two penstocks down the face
  for (const x of [52, 66]) {
    const y0 = 131,
      f = (y) => [x, y, face(y) + 2.4];
    mb.use(0x9fcfc0, M.PLAIN).tube(
      [
        [x, y0 + 0.4, face(y0) - 3],
        [x, y0, face(y0) + 1.6],
        f(y0 - 3.4),
        f(110),
        [x, 107.2, face(107.2) + 3.6],
        [x, 105.6, c + 0.5],
      ],
      1.75,
      lod ? 6 : 14,
    );
    mb.use(TRIM, M.CONCRETE).box(x - 2.8, y0 - 3.4, face(y0) - 3, x + 2.8, y0 + 3, face(y0) + 0.9, 'xXYZ');
    if (lod) continue;
    for (let y = 126; y > 109; y -= 4.5) {
      mb.use(TRIM, M.CONCRETE).box(x - 2.3, y - 3.2, face(y) - 1, x + 2.3, y - 0.9, face(y) + 2.2, 'xXYZ');
      mb.push()
        .translate(x, y, face(y) + 2.4)
        .rotateX(-Math.atan2(1, 0.76) + Math.PI)
        .use(0x86bcae, M.PLAIN)
        .cyl(0, -0.2, 0, 1.98, 0.4, 14, { capBottom: true })
        .pop();
    }
  }
  mb.use(CON[1], M.CONCRETE);
  for (const [xa, xb] of [
    [43, 44.5],
    [77.5, 79],
  ])
    mb.box(xa, 88, zf + 0.2, xb, PA - 1.2, 86, 'xXYZ');
  mb.use(WATER, M.WATER_STILL).box(44.5, 90, zf, 77.5, 97.0, 86, 'YZ');
  if (lod) return;
  for (let i = 0; i < 4; i++) {
    const x = 48.6 + i * 8.3;
    mb.use(0x55708a, M.PLAIN)
      .box(x - 2.6, 97.0, zf, x + 2.6, 99.6, zf + 0.08, 'xXYZ')
      .use(TRIM, M.CONCRETE)
      .box(x - 3.2, 99.6, zf, x + 3.2, 100.2, zf + 0.6, 'xXyYZ');
    mb.use(FOAM, M.PLAIN);
    for (let k = 0; k < 4; k++)
      mb.sphere(x + rng.f(-2, 2), 96.9, zf + rng.f(1, 4), rng.f(0.4, 0.8), 6, 3, { half: true, sy: 0.4 });
  }
  railing(
    mb,
    [
      [x0 + 0.3, PA + 0.35, zf - 0.1],
      [x1 - 0.1, PA + 0.35, zf - 0.1],
      [x1 - 0.1, PA + 0.35, zb + 2],
    ],
    2.3,
  );
  // big door with crane rail, door lamp, name
  mb.use(TRIM, M.PLASTER).box(b + 0, PA + 1.2, 59.4, b + 0.55, PA + 6.2, 63.6, 'XYyzZ');
  mb.use(SLATE, M.CORRUGATED).box(b + 0.55, PA, 59.9, b + 0.62, PA + 5.4, 63.1, 'XYzZ');
  text(mb, '澄川大坝', b + 0.02, PA + 9.6, (c + d) / 2, 1.7, Math.PI / 2, 0x4a6f98);
  // switch yard: transformers, gantry with insulators, fence
  mb.use(0xc9c4b8, M.GRAVEL).box(81, PA + 0.05, 60, 94.4, PA + 0.05, 68.6, 'Y');
  for (const x of [84, 88.2, 92.2]) {
    mb.use(0xa9bccb, M.METAL_PANEL)
      .cbox(x, PA + 0.4, 63.4, 2.4, 2.4, 3)
      .use(CON[1], M.CONCRETE)
      .cbox(x, PA + 0.05, 63.4, 3, 0.35, 3.6);
    mb.use(0x93a8b8, M.PLAIN);
    for (let k = 0; k < 5; k++) mb.cbox(x, PA + 0.7, 65.2 + k * 0.2, 2, 1.7, 0.08, 'xXYZz');
    for (const u of [-0.7, 0, 0.7]) mb.use(0xb5614c, M.PLAIN).cyl(x + u, PA + 2.8, 62.6, 0.17, 0.9, 7, { r1: 0.08 });
  }
  mb.use(0xb9c8d6, M.PLAIN);
  for (const x of [81.8, 93.6]) mb.cbox(x, PA + 0.05, 61.2, 0.34, 9.2, 0.34, 'xXzZ');
  mb.box(81.4, PA + 9.25, 60.95, 94, PA + 9.7, 61.45, 'xXyYzZ');
  for (const x of [84, 88.2, 92.2]) {
    mb.use(0xb5614c, M.PLAIN).cyl(x, PA + 8.1, 61.2, 0.16, 1.15, 7);
    mb.use(0x7f93a8, M.PLAIN);
    bar(mb, [x, PA + 8.1, 61.2], [x, PA + 3.7, 62.6], 0.06, 0.06);
  }
  railing(
    mb,
    [
      [81, PA, 60],
      [94.4, PA, 60],
      [94.4, PA, 68.6],
      [81, PA, 68.6],
      [81, PA, 60],
    ],
    1.7,
    1.8,
    0xdfe8ec,
  );
  for (const [x, z] of [
    [40, 67.5],
    [58, 67.5],
    [76, 67.5],
    [38, 50],
  ])
    lampPost(mb, x, PA, z);
  hedge(mb, 36, 44, 36, 62, PA, 1, 0.8);
}
function lawn(mb, lod, rng, out, y0) {
  const x1 = -SP - 1.75,
    x0 = -100,
    zb = face(PA) - 0.6,
    zf = 74;
  mb.use(CON[1], M.CONCRETE).box(x0, 84, zb, x1, PA - 0.2, zf, 'xZ');
  mb.use(TRIM, M.CONCRETE)
    .box(x0 - 0.2, PA - 0.2, zb, x1, PA + 0.35, zf + 0.2, 'xZy')
    .box(x0 - 0.2, PA, zf - 0.4, x1, PA + 0.35, zf + 0.2, 'Yz')
    .box(x0 - 0.2, PA, zb, x0 + 0.4, PA + 0.35, zf - 0.4, 'YX');
  mb.use(0xe3dbcb, M.PAVING).box(x0, PA, zb, x1, PA, zf, 'Y'); // paths; the lawns lie on top
  const G = (a, b, c, d) => {
    mb.use(CON[2], M.CONCRETE)
      .box(a, PA, c, b, PA + 0.14, d, 'xXzZ')
      .use(0x9bd077, M.GRASS)
      .box(a, PA, c, b, PA + 0.14, d, 'Y');
  };
  for (const [a, b, c, d] of [
    [-60, -38, 44, 55],
    [-60, -38, 59, 71],
    [-84, -64, 59, 71],
  ])
    G(a, b, c, d);
  mb.use(0x99a1ab, M.ASPHALT).box(x0 + 0.4, PA + 0.03, 43.5, -64, PA + 0.03, 55.5, 'Y');
  for (let i = 0; i < 10; i++) {
    const x = -96 + i * 6.2;
    tree(
      out,
      mb,
      x,
      PA + (x > -84 && Math.abs(x + 62) > 2 ? 0.14 : 0),
      69.4 + ((i * 7) % 5) * 0.4,
      6 + ((i * 13) % 7) * 0.3,
      i % 4 === 2 ? 'round' : 'sakura',
      rng,
      lod,
    );
  }
  for (let i = 0; i < 6; i++)
    tree(
      out,
      mb,
      -57.4 + i * 3.5,
      PA + 0.14,
      46.4 + ((i * 3) % 4) * 0.4,
      5.4 + ((i * 5) % 4) * 0.5,
      i === 3 ? 'zelkova' : 'round',
      rng,
      lod,
    );
  if (lod) {
    mb.use(CREAM, M.PLASTER)
      .box(-81, PA + 0.14, 61.5, -72, PA + 3.3, 66, 'xXzZ')
      .use(0xb5614c, M.ROOF_TILE)
      .hip(-81, 61.5, -72, 66, PA + 3.3, 1.7, { over: 0.9 });
    return;
  }
  mb.use(0xf8f8f4, M.PLAIN);
  for (let i = 0; i <= 8; i++) mb.box(-95 + i * 2.8, PA + 0.03, 44, -94.88 + i * 2.8, PA + 0.058, 49, 'Y');
  ['car_compact', 'car_wagon', 'car_kei', 'car_suv'].forEach((c, i) =>
    out.inst(c, -93.6 + [0, 1, 3, 6][i] * 2.8, PA + 0.03 - y0, 46.4, i & 1 ? Math.PI : 0, 1, i * 7 + 3),
  );
  out.inst('bus_coach', -76, PA + 0.03 - y0, 53.4, Math.PI / 2, 1, 5);
  for (let i = 0; i < 16; i++) bush(out, mb, -59 + i * 1.35, PA + 0.14, 54.1, 0.55 + rng.f(0, 0.2), rng);
  hedge(mb, -99, 57, -66, 57, PA, 0.9, 0.7);
  for (const [x, z] of [
    [-62, 44],
    [-62, 57],
    [-62, 72.6],
    [-36.4, 57],
    [-86, 57.8],
    [-36.4, 72],
  ])
    lampPost(mb, x, PA, z);
  // visitors' pavilion, water wheel monument, benches, picnic tables
  mb.use(CREAM, M.PLASTER).box(-81, PA + 0.14, 61.5, -72, PA + 3.3, 66, 'xXzZ');
  mb.facade(-80.6, 66.06, -72.4, 66.06, PA + 0.3, PA + 3.1, M.SHOPFRONT, 2, 2.8, CREAM);
  mb.use(0xb5614c, M.ROOF_TILE).hip(-81, 61.5, -72, 66, PA + 3.3, 1.7, { over: 0.9 });
  mb.use(0xb98a5e, M.WOOD).box(-81, PA + 0.14, 66, -72, PA + 0.3, 68, 'xXYZ');
  mb.use(TRIM, M.CONCRETE)
    .cyl(-49, PA + 0.14, 65, 3.6, 0.5, 24, { cap: false })
    .use(WATER, M.WATER_STILL)
    .cyl(-49, PA + 0.5, 65, 3.4, 0.02, 24)
    .use(DARK, M.STONE)
    .cyl(-49, PA + 0.5, 65, 0.8, 1.6, 12);
  mb.push()
    .translate(-49, PA + 3.8, 65)
    .use(0x7fb3cf, M.METAL_PANEL);
  for (let i = 0; i < 9; i++) {
    mb.push()
      .rotateY((i / 9) * 6.283)
      .rotateX(0.5);
    mb.cbox(0, -1.6, 0.9, 0.9, 1.9, 0.14, 'xXyYzZ');
    mb.pop();
  }
  mb.cyl(0, -1.7, 0, 0.55, 2.6, 12).pop();
  for (const [x, z] of [
    [-55, 57],
    [-44, 57],
    [-70, 72.4],
    [-78, 72.4],
  ])
    mb.use(0xb98a5e, M.WOOD)
      .cbox(x, PA + 0.42, z, 2, 0.08, 0.5)
      .use(0x7d8d9e, M.PLAIN)
      .cbox(x, PA, z, 1.5, 0.42, 0.3, 'xXzZ');
  for (const x of [-46, -53])
    mb.use(0xd3ae82, M.WOOD)
      .cbox(x, PA + 0.86, 48.5, 1.9, 0.08, 0.9)
      .cbox(x, PA + 0.55, 47.7, 1.9, 0.07, 0.35)
      .cbox(x, PA + 0.55, 49.3, 1.9, 0.07, 0.35)
      .cbox(x, PA + 0.14, 48.5, 1.3, 0.7, 0.2, 'xXzZ');
  railing(
    mb,
    [
      [x0 + 0.1, PA + 0.35, zb + 3],
      [x0 + 0.1, PA + 0.35, zf - 0.1],
      [x1 - 0.3, PA + 0.35, zf - 0.1],
    ],
    2.3,
  );
  planter(mb, -70, PA, 58.2, 4, rng, 0, 0.9, 0.5);
}

// ------------------------------------------------------------------------------------------------- ends of the crest: office and look-out
function abutments(mb, lod, rng, out) {
  // control office on a buttressed platform (-x)
  const y = CREST;
  mb.use(CON[1], M.CONCRETE).box(-170, 122, 5.6, -138, y - 0.1, 27, 'xXZ');
  mb.use(0xd6d3cb, M.PAVING).box(-170, y, 5.6, -138, y, 27, 'Y');
  mb.use(TRIM, M.CONCRETE)
    .box(-170.2, y - 0.5, 5.7, -137.8, y - 0.1, 27.2, 'xXyZ')
    .box(-170.2, y - 0.1, 26.6, -137.8, y + 1, 27.2, 'xXYzZ')
    .box(-138.4, y - 0.1, 5.7, -137.8, y + 1, 26.6, 'xXY');
  mb.use(CREAM, M.PLASTER);
  const f = 4;
  mb.facadeBox(
    -166,
    10,
    -146,
    21,
    y,
    y + 2 * f,
    { f: M.WIN_PUNCHED, b: M.WIN_PUNCHED, l: M.WIN_SMALL, r: M.WIN_PUNCHED },
    3.2,
    f,
    CREAM,
  );
  mb.use(CREAM).flatRoof(-166.15, 9.85, -145.85, 21.15, y + 2 * f, { ph: 0.9 });
  mb.facadeBox(-154, 8.6, -146.6, 17, y + 2 * f + 0.02, y + 3 * f + 0.6, M.WIN_RIBBON, 1.9, f + 0.6, 0xf6f3ea);
  mb.use(0x5f7a96, M.ROOF_METAL).box(-154.8, y + 3 * f + 0.6, 7.8, -145.8, y + 3 * f + 1, 17.8, 'xXyYzZ');
  mb.use(0xe0563a, M.PLAIN).cyl(-162, y + 2 * f, 15, 0.28, 9, 6, { r1: 0.1 });
  if (!lod) {
    for (let k = 0; k < 3; k++)
      mb.use(k & 1 ? 0xf8f8f4 : 0xe0563a, M.PLAIN).cyl(-162, y + 2 * f + 2 + k * 2.4, 15, 0.42, 0.25, 8, {
        capBottom: true,
      });
    mb.use(0xf4f6f6, M.PLAIN)
      .push()
      .translate(-160, y + 2 * f + 2.2, 13)
      .rotateX(-0.9)
      .cyl(0, 0, 0, 0.2, 0.5, 12, { r1: 1.2, cap: false })
      .cyl(0, 0.5, 0, 1.2, 0.01, 12, { r1: 0.2 })
      .pop();
  }
  // look-out terrace (+x)
  mb.use(CON[1], M.CONCRETE).box(140, 122, 5.6, 170, y - 0.1, 20, 'xXZ');
  mb.use(0xe3dbcb, M.PAVING).box(140, y, 5.6, 170, y, 20, 'Y');
  mb.use(TRIM, M.CONCRETE).box(139.8, y - 0.5, 5.7, 170.2, y - 0.1, 20.2, 'xXyZ');
  // counterforts and a string course on the retaining walls of both platforms
  for (const [x0, x1, z, s] of [
    [-170, -138, 27, 1],
    [140, 170, 20, -1],
  ]) {
    const e = s > 0 ? x1 : x0;
    mb.use(CON[2], M.CONCRETE);
    for (let i = 0; i < 6; i++) {
      const x = x0 + 1.4 + ((x1 - x0 - 2.8) * i) / 5;
      mb.box(x - 0.6, 122, z, x + 0.6, y - 1.5, z + 0.9, 'xXYZ');
    }
    for (const c of [z - 9, z - 2])
      mb.box(
        Math.min(e, e + s * 0.9),
        122,
        c - 0.6,
        Math.max(e, e + s * 0.9),
        y - 1.5,
        c + 0.6,
        s > 0 ? 'XYzZ' : 'xYzZ',
      );
    if (!lod) mb.use(TRIM, M.CONCRETE).box(x0 - 0.3, 144, 5.8, x1 + 0.3, 144.5, z + 0.3, 'xXyYZ');
  }
  for (const x of [143, 166]) tree(out, mb, x, y + (lod ? 0 : 0.4), 9.4, 6, 'sakura', rng, lod);
  if (lod) return;
  mb.use(SLATE, M.PLAIN)
    .box(-161.2, y, 9.9, -158.8, y + 2.3, 10, 'xXYz')
    .use(TRIM, M.PLAIN)
    .box(-162, y + 2.7, 7.9, -158, y + 2.95, 10, 'xXyYz')
    .use(LIGHT, M.EMISSIVE, 40)
    .box(-160.4, y + 2.62, 8.6, -159.6, y + 2.7, 9.2, 'xXyzZ');
  for (const x of [-161.7, -158.3]) mb.use(TRIM, M.PLAIN).cyl(x, y, 8.2, 0.09, 2.7, 6, { cap: false });
  railing(
    mb,
    [
      [140.2, y, 5.8],
      [140.2, y, 19.8],
      [169.8, y, 19.8],
      [169.8, y, 5.8],
    ],
    2,
  );
  for (let i = 0; i < 3; i++) {
    mb.use(0xb98a5e, M.WOOD)
      .cbox(146 + i * 7, y + 0.42, 17.6, 2.2, 0.08, 0.5)
      .use(0x7d8d9e, M.PLAIN)
      .cbox(146 + i * 7, y, 17.6, 1.6, 0.42, 0.3, 'xXzZ');
    mb.use(0x5f86b8, M.PLAIN)
      .cyl(149.5 + i * 7, y, 19, 0.09, 1.1, 6)
      .cbox(149.5 + i * 7, y + 1.1, 19, 0.26, 0.28, 0.5);
  }
  mb.use(TRIM, M.STONE)
    .cbox(155, y, 11, 5, 0.6, 2.2)
    .use(0x8fa3b3, M.STONE)
    .cbox(155, y + 0.6, 11, 4.2, 2.4, 0.9);
  text(mb, '澄川大坝', 155, y + 1.8, 11.47, 0.8, 0, 0xf6f3ea, false, M.PLAIN);
  for (const x of [143, 166]) {
    planter(mb, x, y, 9.4, 2.4, rng, 0, 2.4, 0.5);
  }
  lampPost(mb, 161, y, 13);
  lampPost(mb, 148, y, 9);
  lampPost(mb, -142, y, 9);
  hedge(mb, -166, 25, -146, 25, y, 1, 0.9);
}

export default {
  build(mb, lod, rng, { landmark, out }) {
    const y0 = landmark.y ?? 96;
    mb.setSeed(91).push().translate(0, -y0, 0);
    body(mb, lod);
    crest(mb, lod);
    spillway(mb, lod, rng);
    lakeSide(mb, lod);
    powerhouse(mb, lod, rng);
    lawn(mb, lod, rng, out, y0);
    abutments(mb, lod, rng, out);
    mb.pop();
  },
};
