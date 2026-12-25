// 虹岛会展与球形台: west an exhibition centre of three inverted pyramids standing on cores and raking columns over a public deck,
// east the island broadcaster: two exoskeleton towers whose bridges form a square frame that holds a 30 m sphere. Seven rainbow hoops between them.
import { M } from '../../core/matids.js';
import {
  glowBall,
  glowPool,
  glowSpill,
  COL,
  TAU,
  solidBeams,
  at,
  mosaic,
  circle,
  rect,
  rrect,
  ringAt,
  ringSlab,
  loft,
  skin,
  glassQuad,
  screen,
  stairs,
  railing,
  lamp,
  bollardLight,
  bench,
  treeRing,
  parasol,
  person,
  roofUnit,
  mast,
  letters,
  doors,
  shopRow,
  inst,
  gardenTree,
  shrub,
  planter,
  farTrees,
} from './sakaya_crossing.js';
const { sin, cos, PI, hypot, max, min, round, abs, sqrt } = Math;
const W = COL.white,
  RAIN = [0xf26d6d, 0xf79a55, 0xf6cf55, 0x7fcf7a, 0x5cc3e0, 0x5b8fe0, 0xa184dc],
  DECK = 6;

// ------------------------------------------------------------------------------------------------ exhibition centre
/** Inverted pyramid: core up to y1, sloping glass up to y2, upright rim to y3. */
function pyramid(mb, cx, cz, h0, h1, y1, y2, y3, lod, rng, hue) {
  at(mb, cx, 0, cz, 0, () => {
    const sq = (h) => rect(-h, -h, h, h),
      nf = round((y2 - y1) / 4);
    mb.setSeed(hue);
    // core with glass lobby, starts on the ground and passes through the deck
    const hc = h0 - 1.2,
      co = rrect(-hc, -hc, hc, hc, 2, 3);
    mb.prism(co, 0, y1, { top: false, sideMat: M.STORE_GLASS, bay: 3, floorH: 4, sideHex: 0xd3e7f2 });
    for (let i = 0; i < 4; i++)
      at(mb, 0, 0, 0, (i * PI) / 2, () => {
        glassQuad(
          mb,
          [-h0, y1, h0],
          [h0, y1, h0],
          [h1, y2, h1],
          [-h1, y2, h1],
          M.WIN_RIBBON,
          3,
          4,
          i % 2 ? 0xe9eef2 : W,
          y1,
        );
        mb.facade(-h1, h1, h1, h1, y2, y3, M.CURTAIN_GRID, 3.2, 4, 0xb5d8f2);
        if (lod) {
          mb.use(W).box(-h1 - 0.6, y3, h1 - 1, h1 + 0.6, y3 + 1.4, h1 + 0.6, 'YZz');
          return;
        }
        const g = (y) => h0 + ((h1 - h0) * (y - y1)) / (y2 - y1),
          sl = (h1 - h0) / (y2 - y1);
        for (let f = 1; f <= nf; f++) {
          const y = y1 + f * 4,
            r = g(y),
            q = f === nf ? 0.7 : 0.35,
            a = r + q,
            b = r - 0.75 * sl;
          mb.use(W, M.PLAIN);
          mb.quad([-a, y - 0.35, a], [a, y - 0.35, a], [a, y + 0.35, a], [-a, y + 0.35, a]);
          mb.quad([-b, y - 0.35, b], [b, y - 0.35, b], [a, y - 0.35, a], [-a, y - 0.35, a]);
          if (f === nf)
            mb.quad([-a, y + 0.35, a], [a, y + 0.35, a], [r - 0.1, y + 0.35, r - 0.1], [-r + 0.1, y + 0.35, r - 0.1]);
        }
        // mullion ribs on the slope and on the rim
        const nb = round((h1 * 2) / 6.4);
        mb.use(0xdde6ec);
        for (let j = 1; j < nb; j++) {
          const x = -h1 + (j * 2 * h1) / nb,
            ax = max(abs(x), h0),
            ys = y1 + (ax - h0) / sl;
          if (y2 - ys > 2)
            mb.beam([x, ys + 0.4, g(ys + 0.4) + 0.24], [x, y2 - 0.3, g(y2 - 0.3) + 0.24], 0.26, 0.4, false);
          mb.box(x - 0.14, y2 + 0.35, h1, x + 0.14, y3 - 0.2, h1 + 0.35, 'xXZ');
        }
        mb.use(W).beam([h0, y1, h0], [h1 + 0.25, y2, h1 + 0.25], 1.0, 1.0);
        mb.box(-h1 - 0.7, y3 - 0.3, h1 - 0.5, h1 + 0.7, y3 + 1.2, h1 + 0.7, 'yYzZ');
        // raking columns: they carry the corners of the second storey down to the deck foundations
        for (const s of [-1, 1]) {
          const p = y1 + (y2 - y1) * 0.4,
            r = g(p);
          mb.use(0xe3e9ed, M.CONCRETE).beam(
            [s * (h0 + 2.2), 0, h0 + 5.2],
            [s * (r * 0.72), p - 0.4, r - 0.2],
            1.1,
            1.1,
            false,
          );
        }
        // entrance on the deck
        doors(mb, 0, DECK, hc, 4, 1.15, 2.8);
        mb.use(COL.coral, M.METAL_PANEL).box(-3.6, DECK + 3.3, hc, 3.6, DECK + 3.7, hc + 3, 'xXyYZ');
      });
    mb.use(0xe6e2d6, M.PLASTER).poly(sq(h0), y1, false);
    mb.use(0xb7c6cf, M.ROOF_FLAT).poly(sq(h1), y3);
    // upright glass pyramid as roof light, terraces around it
    const t = h1 * 0.42;
    mb.use(0x9fd0ec, M.GLASS_ROOF);
    for (let i = 0; i < 4; i++)
      at(mb, 0, 0, 0, (i * PI) / 2, () => {
        mb.tri([-t, y3 + 0.8, t], [t, y3 + 0.8, t], [0, y3 + 0.8 + t * 0.85, 0]);
        if (!lod) {
          mb.use(W).beam([t, y3 + 0.8, t], [0, y3 + 0.8 + t * 0.85, 0], 0.3, 0.3, false);
          mb.box(-t - 0.3, y3, t - 0.1, t + 0.3, y3 + 0.8, t + 0.3, 'YZ');
          mb.use(0x9fd0ec, M.GLASS_ROOF);
        }
      });
    if (lod) {
      mb.use(0xa9d080, M.GRASS);
      const e = h1 - 2.4;
      ringSlab(mb, sq(e), sq(t + 2.4), y3, y3 + 0.4, 'ot');
      return;
    }
    mb.use(0xa9d080, M.GRASS);
    const e = h1 - 2.4;
    ringSlab(mb, sq(e), sq(t + 2.4), y3, y3 + 0.3, 'oit');
    for (let i = 0; i < round(h1 * 0.9); i++) {
      const a = rng.i(0, 3),
        x = rng.f(-e + 1, e - 1),
        z = rng.f(t + 3.2, e - 0.8);
      at(mb, 0, 0, 0, (a * PI) / 2, () =>
        i % 3
          ? shrub(mb, x, y3 + 0.3, z, 0.6, rng)
          : gardenTree(mb, x, y3 + 0.3, z, rng.f(3, 4.4), rng, 0, i % 2 ? 'round' : 'sakura'),
      );
    }
  });
}

function hall(mb, lod, rng) {
  // five roof waves over the exhibition floor
  const X0 = -135,
    X1 = -23,
    Z0 = -75,
    Z1 = -21,
    n = 5,
    seg = lod ? 5 : 16,
    w = (X1 - X0) / n,
    H = 14;
  mb.setSeed(77);
  const roof = (u) => H + 0.6 + 6.4 * sin(PI * u) ** 0.8;
  mb.facade(X0, Z1, X1, Z1, 0, H, M.CURTAIN_GRID, 4, 4.6, 0xcfe4f0);
  mb.facade(X1, Z1, X1, Z0, 0, H, M.WIN_RIBBON, 6, 4.6, 0xeceae2);
  mb.facade(X0, Z0, X0, Z1, 0, H, M.WIN_RIBBON, 6, 4.6, 0xeceae2);
  mb.facade(X1, Z0, X0, Z0, 0, H, M.PLASTER, 6, 4.6, 0xeceae2);
  for (let k = 0; k < n; k++) {
    const rows = [[], []],
      x0 = X0 + k * w;
    for (let i = 0; i <= seg; i++) {
      const u = i / seg,
        x = x0 + 0.3 + (w - 0.6) * u,
        y = roof(u);
      rows[0].push([x, y, Z1 + 1.6]);
      rows[1].push([x, y, Z0 - 1.6]);
    }
    mb.use(k % 2 ? 0xdfe8ee : W, M.ROOF_METAL);
    skin(mb, rows, false);
    if (!lod) {
      const lo = rows.map((r) => r.map(([x, y, z]) => [x, y - 0.5, z]));
      mb.use(0xd5dee4);
      for (let i = 0; i < seg; i++)
        for (const [j, s] of [
          [0, 0],
          [1, 1],
        ]) {
          const a = rows[j][i],
            b = rows[j][i + 1],
            c = lo[j][i + 1],
            d = lo[j][i];
          s ? mb.quad(a, b, c, d) : mb.quad(d, c, b, a);
          if (j === 0) {
            const p = [b[0], b[1] - 0.5, Z1],
              q = [a[0], a[1] - 0.5, Z1];
            mb.quad(q, p, c, d);
          }
        }
    }
    mb.use(0x9cc9e8, M.GLASS_ROOF);
    for (let i = 0; i < seg; i++) {
      const a = rows[0][i],
        b = rows[0][i + 1],
        d = 0.5;
      mb.quad([a[0], H, Z1], [b[0], H, Z1], [b[0], b[1] - d, Z1], [a[0], a[1] - d, Z1]);
      mb.quad([b[0], H, Z0], [a[0], H, Z0], [a[0], a[1] - d, Z0], [b[0], b[1] - d, Z0]);
    }
    if (lod) continue;
    mb.use(COL.grey, M.CONCRETE).box(x0 - 0.3, H, Z0 - 0.4, x0 + 0.3, H + 0.7, Z1 + 0.4, 'xXYzZ');
    mb.use(W);
    for (let i = 1; i < 6; i++) {
      const u = i / 6,
        x = x0 + w * u;
      mb.box(x - 0.1, H, Z1, x + 0.1, roof(u) - 0.7, Z1 + 0.25, 'xXZ');
    }
    mb.use(W).cbox(x0, 0, Z1 + 0.6, 0.9, H, 1.1, 'xXzZ');
    for (let i = 0; i < 4; i++) {
      const z = Z0 + 8 + i * 12;
      mb.use(0xe8edf0).cbox(x0 + w / 2, roof(0.5) - 0.3, z, 3.2, 1.2, 5, 'xXYzZ');
      mb.use(0x9fd0ec, M.GLASS_ROOF).cbox(x0 + w / 2, roof(0.5) + 0.9, z, 2.8, 0.12, 4.6);
    }
  }
  if (lod) return;
  mb.use(W).box(X0, H - 0.4, Z1, X1, H, Z1 + 0.5, 'yYZ');
  at(mb, -79, 0, Z0, PI, () => {
    for (let i = 0; i < 11; i++) {
      const x = -50 + i * 10;
      mb.use(0xb7c1c8, M.SHUTTER).box(x - 2.4, 0.9, 0, x + 2.4, 5.6, 0.08, 'xXyYZ');
      mb.use(COL.grey, M.CONCRETE).box(x - 3, 0, 0, x + 3, 0.9, 1.2, 'xXYZ');
      mb.use(RAIN[i % 7]).box(x - 3, 5.8, 0, x + 3, 6.3, 1.4, 'xXyYZ');
      letters(mb, String(i + 1), x, 7.2, 0, 2.6, { t: 0.5, hex: RAIN[i % 7], depth: 0.1 });
    }
  });
  void rng;
}

function deck(mb, lod, rng, out) {
  // public deck in front of the hall, one storey up
  const X0 = -134,
    X1 = -24,
    Z0 = -21,
    Z1 = 44,
    hx = [
      [-116, 8, 10],
      [-78, 14, 0],
      [-41, 8, 10],
    ];
  void hx;
  mb.setSeed(33);
  if (lod) mb.use(0xe2d6c2, M.PAVING).poly(rect(X0, Z0, X1, Z1), DECK);
  else mosaic(mb, rect(X0, Z0, X1, Z1), DECK, 4, 0xe2d6c2, 0xd6c9b3, undefined, [], { ox: X0, oz: Z0 });
  mb.facade(X1, Z1, X1, Z0, 0, DECK, M.STORE_GLASS, 5, 6, 0xdfe9ee);
  mb.facade(X0, Z0, X0, Z1, 0, DECK, M.STORE_GLASS, 5, 6, 0xdfe9ee);
  mb.facade(X0, Z1, -98, Z1, 0, DECK, M.STORE_GLASS, 5, 6, 0xdfe9ee);
  mb.facade(-58, Z1, X1, Z1, 0, DECK, M.STORE_GLASS, 5, 6, 0xdfe9ee);
  mb.use(W);
  if (lod) {
    mb.use(0xdcd2c0, M.STONE).quad([-98, 0, Z1 + 14], [-58, 0, Z1 + 14], [-58, DECK, Z1], [-98, DECK, Z1]);
    mb.use(W);
    for (const x of [-98.6, -57.4]) mb.box(x - 0.6, 0, Z1, x + 0.6, 6.6, Z1 + 14.2, 'xXYZ');
    mb.use(COL.coral)
      .box(-133, 3.2, Z1, -99.5, 4.4, Z1 + 0.6, 'xXyYZ')
      .box(-56, 3.2, Z1, -25, 4.4, Z1 + 0.6, 'xXyYZ');
    farTrees(
      mb,
      [
        [-128, 36, 'tree_sakura'],
        [-104, 37, 'tree_zelkova'],
        [-52, 37, 'tree_sakura'],
        [-30, 36, 'tree_zelkova'],
      ],
      DECK,
      0.62,
    );
    return;
  }
  // grand stairs: 32 risers in two flights
  const n = 16,
    R = 0.1875,
    T = 0.36;
  at(mb, -78, 0, Z1 + 32 * T + 2.5, 0, () => {
    stairs(mb, 40, n, R, T, 0xe4ddd0, M.STONE);
    mb.use(0xd8cdb9, M.STONE).box(-20, 0, -n * T - 2.5, 20, 3, -n * T, 'xXY');
    mb.push().translate(0, 3, -n * T - 2.5);
    stairs(mb, 40, n, R, T, 0xe4ddd0, M.STONE);
    mb.pop();
    mb.use(0xe4ddd0, M.STONE);
    for (const s of [-1, 1]) mb.box(s * 20, 0, -n * 2 * T - 2.5, s * 20.02, 0.01, 0, '');
  });
  for (const x of [-98.6, -57.4]) {
    mb.use(W, M.CONCRETE).box(x - 0.6, 0, Z1, x + 0.6, 3.3, Z1 + 14.2, 'xXYZ');
    planter(mb, x, 3.3, Z1 + 12, 1, rng, 0, 1, 0.5);
    lamp(mb, x, 3.3, Z1 + 8, 4.5, W, 2);
  }
  for (const x of [-88, -78, -68]) {
    railing(
      mb,
      [
        [x, 0.1, Z1 + 14],
        [x, 3, Z1 + 8.4],
        [x, 3, Z1 + 5.9],
        [x, 6, Z1 + 0.2],
      ],
      { post: 1.6, bars: 1 },
    );
  }
  railing(
    mb,
    [
      [-98, DECK, Z1 - 0.2],
      [X0 + 0.2, DECK, Z1 - 0.2],
      [X0 + 0.2, DECK, Z0 + 1],
    ],
    { glass: 0.85, hex: W, post: 2.5 },
  );
  railing(
    mb,
    [
      [-58, DECK, Z1 - 0.2],
      [X1 - 0.2, DECK, Z1 - 0.2],
      [X1 - 0.2, DECK, Z0 + 1],
    ],
    { glass: 0.85, hex: W, post: 2.5 },
  );
  mb.use(W)
    .box(X0 - 0.3, DECK - 0.9, Z1, -98, DECK - 0.1, Z1 + 0.6, 'xXyYZ')
    .box(-58, DECK - 0.9, Z1, X1 + 0.3, DECK - 0.1, Z1 + 0.6, 'xXyYZ');
  at(mb, 0, 0, Z1, 0, () => {
    shopRow(mb, X0 + 1, -99.5, 0.02, rng, { h: 4.7, w: 5.6 });
    shopRow(mb, -56, X1 - 1, 0.02, rng, { h: 4.7, w: 5.6 });
  });
  for (const [x, z] of [
    [-128, 36],
    [-104, 37],
    [-52, 37],
    [-30, 36],
    [-128, -12],
    [-30, -12],
  ]) {
    mb.use(COL.stone, M.STONE);
    ringSlab(mb, circle(2.2, 18, x, z), circle(1.8, 18, x, z), DECK, DECK + 0.5, 'oit');
    mb.use(0x8fc46c, M.GRASS).poly(circle(1.8, 18, x, z), DECK + 0.36);
    gardenTree(mb, x, DECK + 0.3, z, rng.f(5, 6.5), rng, 0, rng.chance(0.5) ? 'sakura' : 'round');
  }
  for (let i = 0; i < 26; i++) person(mb, rng.f(-130, -28), DECK, rng.f(33, 42), rng.f(0, 6), rng);
  for (let i = 0; i < 5; i++) {
    parasol(mb, -124 + i * 3.4, DECK, 32, rng, RAIN[i]);
    parasol(mb, -46 + i * 3.4, DECK, 32, rng, RAIN[i + 2]);
  }
  for (const x of [-94, -62]) lamp(mb, x, DECK, 40, 5, W, 2, PI / 2);
  for (let i = 0; i < 6; i++) {
    const x = -93 + i * 6;
    mb.use(W).cyl(x, DECK, 42.6, 0.07, 6.5, 7);
    mb.use(RAIN[i]).box(x + 0.09, DECK + 2.6, 42.57, x + 1.3, DECK + 6.2, 42.63, 'xXyYzZ');
  }
  void out;
}

// ------------------------------------------------------------------------------------------------ broadcaster
/** Tower with recessed glass behind a white exoskeleton of 6 m bays. */
function exoTower(mb, x0, z0, x1, z1, H, lod, seed) {
  mb.setSeed(seed);
  mb.facadeBox(x0, z0, x1, z1, 0, H, M.CURTAIN_GRID, 3, 4, 0xa9d3e8);
  mb.use(0xb9c9d4, M.ROOF_FLAT).poly(rect(x0, z0, x1, z1), H);
  const o = lod ? 0.5 : 1.0,
    t = lod ? 1.3 : 0.8;
  const wall = (cx, cz, L, yaw) =>
    at(mb, cx, 0, cz, yaw, () => {
      mb.use(0xf1f3f2, M.PLAIN);
      const n = round(L / 6),
        s = L / n;
      for (let i = 0; i <= n; i += lod ? 2 : 1) {
        const x = -L / 2 + i * s,
          e = i === 0 || i === n;
        if (e) continue;
        mb.box(x - t / 2, 0, lod ? 0 : 0.35, x + t / 2, H, o, lod ? 'xXZ' : 'xXzZ');
      }
      for (let y = 8; y <= H - 7; y += lod ? 16 : 8)
        mb.box(-L / 2, y - t / 2, lod ? 0 : 0.3, L / 2, y + t / 2, o - 0.12, lod ? 'yYZ' : 'yYzZ');
      if (!lod) {
        mb.use(0xe4ebee);
        for (let y = 4; y < H; y += 4)
          if (y % 8) mb.box(-L / 2 + 0.05, y - 0.16, 0, L / 2 - 0.05, y + 0.16, 0.22, 'yYZ');
        for (let y = 8; y <= H - 7; y += 8)
          for (let i = 1; i < n; i++)
            mb.box(-L / 2 + i * s - 0.2, y - 0.2, 0, -L / 2 + i * s + 0.2, y + 0.2, 0.36, 'xXyY');
      }
    });
  wall((x0 + x1) / 2, z1, x1 - x0, 0);
  wall((x0 + x1) / 2, z0, x1 - x0, PI);
  wall(x1, (z0 + z1) / 2, z1 - z0, PI / 2);
  wall(x0, (z0 + z1) / 2, z1 - z0, -PI / 2);
  mb.use(W);
  for (const [x, z] of [
    [x0, z0],
    [x1, z0],
    [x0, z1],
    [x1, z1],
  ])
    mb.cbox(x, 0, z, 2.1, H + 1.6, 2.1, 'xXYzZ');
  ringSlab(
    mb,
    rect(x0 - 1.2, z0 - 1.2, x1 + 1.2, z1 + 1.2),
    rect(x0 + 0.5, z0 + 0.5, x1 - 0.5, z1 - 0.5),
    H - 1,
    H + 1.2,
    'oitb',
  );
}
/** Two storey truss bridge between the towers along x. */
function skyBridge(mb, x0, x1, zc, y, h, lod, d = 12) {
  mb.setSeed(round(y));
  mb.facade(x0, zc + d / 2, x1, zc + d / 2, y, y + h, M.CURTAIN_GRID, 3, 4, 0xb5d8f2);
  mb.facade(x1, zc - d / 2, x0, zc - d / 2, y, y + h, M.CURTAIN_GRID, 3, 4, 0xb5d8f2);
  mb.use(0xdfe5e8).box(x0, y, zc - d / 2, x1, y + h, zc + d / 2, 'y');
  mb.use(0xb9c9d4, M.ROOF_FLAT).box(x0, y, zc - d / 2, x1, y + h, zc + d / 2, 'Y');
  for (const s of [-1, 1]) {
    const z = zc + s * (d / 2 + (lod ? 0.4 : 0.6));
    mb.use(W);
    for (const Y of [y, y + h]) mb.box(x0, Y - 0.55, z - 0.5, x1, Y + 0.55, z + 0.5, 'yYzZ');
    if (lod) continue;
    const n = round((x1 - x0) / 6),
      w = (x1 - x0) / n;
    for (let i = 0; i < n; i++) {
      const a = x0 + i * w;
      mb.beam([a, i % 2 ? y : y + h, z], [a + w, i % 2 ? y + h : y, z], 0.5, 0.5, false);
      if (i) mb.box(a - 0.2, y + 0.55, z - 0.2, a + 0.2, y + h - 0.55, z + 0.2, 'xXzZ');
    }
  }
}
function broadcaster(mb, lod, rng, out) {
  const zc = -36,
    A = [26, -54, 52, -18],
    Q = [104, -54, 130, -18],
    HA = 84,
    HB = 68,
    SX = 78,
    SY = 50,
    SR = 15;
  exoTower(mb, ...A, HA, lod, 60);
  exoTower(mb, ...Q, HB, lod, 130);
  skyBridge(mb, 53.1, 102.9, zc, 20, 8, lod);
  skyBridge(mb, 53.1, 102.9, zc, 72 - 4, 0.01 + 8, lod); // lower and upper chord of the frame
  if (!lod) {
    roofUnit(mb, 66, 76.01, zc, 8, 3, 2.4);
    roofUnit(mb, 90, 76.01, zc, 8, 3, 2.4);
  }
  // portal posts and cradle ribs that carry the sphere
  mb.use(W);
  for (const s of [-1, 1])
    for (const z of [-7, 7]) {
      mb.box(SX + s * 19 - 1, 28, zc + z - 1, SX + s * 19 + 1, 68, zc + z + 1, 'xXzZ');
      if (!lod)
        mb.beam([SX + s * 18, 34, zc + z], [SX + s * 9.6, 40.5, zc + z * 0.7], 0.8)
          .beam([SX + s * 18, 66, zc + z], [SX + s * 9.6, 59.5, zc + z * 0.7], 0.8)
          .beam([SX + s * 18, SY, zc + z], [SX + s * 13.6, SY, zc + z * 0.7], 0.8);
    }
  mb.cyl(SX, 28, zc, 6, 9, lod ? 8 : 24, { cap: false, r1: 7.6 }).cyl(SX, 63, zc, 7.6, 5, lod ? 8 : 24, {
    cap: false,
    r1: 6,
  });
  mb.setSeed(99).use(0xdfe9f2, M.METAL_PANEL);
  const sg = lod ? 20 : 48,
    sr = lod ? 12 : 28;
  mb.sphere(SX, SY, zc, SR, sg, sr);
  const band = (y0, y1, r, hex, mat, p0 = 0) => {
    mb.use(hex, mat, p0);
    const rows = [],
      n = lod ? 1 : 3;
    for (let i = 0; i <= n; i++) {
      const y = y0 + ((y1 - y0) * i) / n,
        q = sqrt(max(0, r * r - y * y));
      rows.push(circle(q, sg, SX, zc).map(([x, z]) => [x, SY + y, z]));
    }
    skin(mb, rows, true, [40, 1]);
  };
  band(1.4, 5.2, SR + (lod ? 0.35 : 0.2), 0x8fc4ec, M.GLASS);
  band(-2.4, -0.6, SR + (lod ? 0.35 : 0.24), COL.coral, M.EMISSIVE, 90);
  if (lod) {
    band(8, 8.5, SR + 0.35, 0xc3d7e8, M.EMISSIVE);
    band(-8.5, -8, SR + 0.35, 0xc3d7e8, M.EMISSIVE);
  }
  if (!lod) {
    // panel ribs and observation deck mullions
    mb.use(0xc3d7e8, M.EMISSIVE);
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * PI;
      for (const s of [0, 1]) {
        const p = [];
        for (let i = 1; i < 24; i++) {
          const v = -PI / 2 + (i / 24) * PI;
          p.push([SX + cos(a + s * PI) * cos(v) * SR, SY + sin(v) * SR, zc + sin(a + s * PI) * cos(v) * SR]);
        }
        mb.tube(p, 0.11, 4);
      }
    }
    for (const v of [-1.0, -0.66, -0.36, 0.55, 0.85, 1.12]) {
      mb.tube(
        [...circle(cos(v) * SR, 48, SX, zc), circle(cos(v) * SR, 48, SX, zc)[0]].map(([x, z]) => [
          x,
          SY + sin(v) * SR,
          z,
        ]),
        0.11,
        4,
      );
    }
    mb.use(W);
    for (const y of [1.3, 5.3]) {
      const r = sqrt(SR * SR - y * y);
      ringSlab(mb, circle(r + 0.5, 48, SX, zc), circle(r - 0.3, 48, SX, zc), SY + y - 0.2, SY + y + 0.2, 'otb');
    }
    for (let i = 0; i < 48; i++) {
      const a = (i / 48) * TAU,
        r0 = sqrt(SR * SR - 1.7) + 0.3,
        r1 = sqrt(SR * SR - 26) + 0.3;
      mb.beam(
        [SX + cos(a) * r0, SY + 1.4, zc + sin(a) * r0],
        [SX + cos(a) * r1, SY + 5.2, zc + sin(a) * r1],
        0.14,
        0.14,
        false,
      );
    }
  }
  // podium with studios and roof garden
  mb.setSeed(180);
  const P = rrect(20, -62, 134, 4, [7, 2, 2, 7], lod ? 1 : 6),
    n = P.length;
  for (let i = 0; i < n; i++) {
    const a = P[i],
      b = P[(i + 1) % n],
      back = a[1] < -61 && b[1] < -61;
    if (hypot(a[0] - b[0], a[1] - b[1]) < 0.05) continue;
    mb.facade(a[0], a[1], b[0], b[1], 0, 5, back ? M.PLASTER : M.STORE_GLASS, 4, 5, 0xdcebf4);
    mb.facade(a[0], a[1], b[0], b[1], 5, 14, back ? M.PLASTER : M.CURTAIN_FINS, 3, 4.5, back ? 0xe9e6dc : 0xc9e2f1);
  }
  mb.use(0xbfd2ab, M.GRASS).poly(P, 14);
  mb.use(W);
  const O = (q) => rrect(20 - q, -62 - q, 134 + q, 4 + q, [7 + q, 2 + q, 2 + q, 7 + q], lod ? 1 : 6);
  ringSlab(mb, O(0.9), O(-0.4), 13, 15, 'oitb');
  if (!lod) {
    ringSlab(mb, O(0.6), P, 4.6, 5.4, 'otb');
    mb.use(COL.coral);
    ringSlab(mb, O(0.96), O(0.7), 13.8, 14.2, 'otb');
  }
  // drum studio at the corner, open to the plaza
  const dx = 112,
    dz = 12,
    N = lod ? 12 : 40;
  mb.setSeed(210);
  mb.prism(circle(14, N, dx, dz), 0, 20, {
    top: false,
    sideMat: M.CURTAIN_FINS,
    bay: 2.2,
    floorH: 5,
    sideHex: 0xbfe0f4,
  });
  if (!lod) {
    mb.use(W);
    for (const y of [5, 10, 15]) ringSlab(mb, circle(14.6, N, dx, dz), circle(14, N, dx, dz), y - 0.3, y + 0.3, 'otb');
    for (let i = 0; i < N; i += 2)
      at(mb, dx, 0, dz, (i / N) * TAU, () => mb.box(-0.14, 5.3, 13.9, 0.14, 19.9, 14.5, 'xXZ'));
    at(mb, dx, 0, dz, 0.35, () => {
      doors(mb, 0, 0, 13.98, 4, 1.1, 2.8);
      mb.use(COL.coral, M.METAL_PANEL).box(-4, 3.4, 13, 4, 3.8, 16.6, 'xXyYZ');
      letters(mb, 'STUDIO 7', 0, 3.8, 16.2, 1.5, { hex: COL.coral, mat: M.EMISSIVE, p0: 70 });
    });
  }
  mb.use(COL.coral).cyl(dx, 20, dz, 15, 1.4, N, { capBottom: true });
  mb.use(0xf3f1ea, M.ROOF_METAL).sphere(dx, 21.4, dz, 13.6, N, lod ? 3 : 8, { half: true, sy: 0.36 });
  // tube escalator from the plaza to the roof garden and the seventh floor
  const a = [39, 1.2, 44],
    b = [39, 33, -16.6],
    tube = [a, b];
  mb.use(0xbfe0f4, M.GLASS).tube(tube, 2.2, lod ? 6 : 16);
  if (!lod) {
    const k = 26,
      d = [0, (b[1] - a[1]) / k, (b[2] - a[2]) / k];
    for (let i = 0; i <= k; i++) {
      mb.use(i % 4 === 0 ? COL.coral : W);
      const c = [a[0], a[1] + d[1] * i, a[2] + d[2] * i],
        q = 0.12 / hypot(...d);
      mb.tube(
        [
          [c[0], c[1] - d[1] * q, c[2] - d[2] * q],
          [c[0], c[1] + d[1] * q, c[2] + d[2] * q],
        ],
        2.34,
        16,
      );
    }
    mb.use(W, M.CONCRETE);
    for (const t of [0.3, 0.6]) {
      const y = a[1] + (b[1] - a[1]) * t - 2.1,
        z = a[2] + (b[2] - a[2]) * t;
      mb.beam([35.6, 0, z], [38.6, y, z], 0.6).beam([42.4, 0, z], [39.4, y, z], 0.6);
    }
    mb.use(W).cbox(39, 0, 45.5, 5.6, 4.4, 4, 'xXYzZ');
    at(mb, 39, 0, 47.5, 0, () => {
      doors(mb, 0, 0, 0, 4, 1.05, 2.6);
      letters(mb, 'SKY TUBE', 0, 3.1, 0, 0.75, { hex: COL.coral, depth: 0.08, t: 0.14 });
    });
  }
  // names, screens, antennas
  at(mb, 39, 0, -18, 0, () => {
    mb.use(COL.blue, M.METAL_PANEL).box(-8.6, HA - 15, 0.9, 8.6, HA - 1.4, 1.9, 'xXyYZ');
    letters(mb, '虹', 0, HA - 14, 1.9, 11.4, {
      t: 1.5,
      hex: 0xffffff,
      mat: M.EMISSIVE,
      p0: 100,
      depth: lod ? 0.4 : 0.3,
    });
  });
  at(mb, 117, 0, -18, 0, () => {
    mb.use(W, M.METAL_PANEL).box(-11, HB - 7.6, 0.9, 11, HB - 1.4, 1.8, 'xXyYZ');
    letters(mb, 'SEIKAI TV', 0, HB - 5.95, 1.8, 2.9, {
      t: 0.56,
      gap: 0.16,
      hex: COL.coral,
      mat: M.EMISSIVE,
      p0: 70,
      depth: lod ? 0.4 : 0.25,
    });
  });
  mb.use(COL.dark).box(58, 15.4, 4.4, 96, 15.6, 4.6, '');
  at(mb, 72, 0, 4, 0, () => {
    mb.use(W, M.METAL_PANEL).box(-15, 5.9, 0, 15, 12.8, 0.7, 'xXyYZ');
    screen(mb, -14.4, 0.78, 14.4, 0.78, 6.4, 12.4);
  });
  const M0 = [39, HA, zc];
  mb.use(0xe5522f);
  if (lod) {
    mb.cyl(M0[0], HA, zc, 2.6, 9, 4, { r1: 1.7 });
    mb.use(W).cyl(M0[0], HA + 9, zc, 1.7, 8, 4, { r1: 0.9 });
    mb.use(0xe5522f).cyl(M0[0], HA + 17, zc, 0.7, 11, 4, { r1: 0.2 });
    return;
  }
  for (let i = 0; i < 6; i++) {
    const y = HA + i * 3.2,
      r = 3 - i * 0.42,
      r1 = r - 0.42;
    mb.use(i % 2 ? W : 0xe5522f);
    for (let k = 0; k < 4; k++) {
      const p = (q, R, Y) => [M0[0] + (q === 0 || q === 3 ? -R : R), Y, zc + (q < 2 ? R : -R)],
        k1 = (k + 1) % 4;
      mb.beam(p(k, r, y), p(k, r1, y + 3.2), 0.3)
        .beam(p(k, r, y), p(k1, r1, y + 3.2), 0.16, 0.16, false)
        .beam(p(k1, r, y), p(k, r1, y + 3.2), 0.16, 0.16, false)
        .beam(p(k, r1, y + 3.2), p(k1, r1, y + 3.2), 0.18, 0.18, false);
    }
  }
  mast(mb, M0[0], HA + 19, zc, 10);
  for (const z of [-48, -24]) roofUnit(mb, 39, HA, z, 9, 3, 2.6);
  const dish = (x, y, z, r, yaw, el) => {
    mb.use(COL.grey).cyl(x, y, z, 0.5, r * 0.9, 8);
    mb.push()
      .translate(x, y + r * 1.1, z)
      .rotateY(yaw)
      .rotateX(PI / 2 - el);
    const prof = [0.05, 0.35, 0.7, 1].map((q) => circle(q * r, 18).map(([u, v]) => [u, 0.34 * r * q * q, v]));
    mb.use(0xe4ebef);
    skin(mb, prof);
    mb.use(W);
    skin(mb, prof.map((q) => q.map(([u, v, w]) => [u, v + 0.06, w])).reverse());
    mb.use(COL.coral).cyl(0, 0.05, 0, 0.09, r * 0.8, 5);
    mb.pop();
  };
  dish(110, HB, -26, 4.2, 0.5, 0.7);
  dish(122, HB, -28, 3.0, -0.3, 0.8);
  dish(112, HB, -45, 2.4, 0.9, 0.6);
  dish(123, HB, -46, 3.4, 0.2, 0.9);
  roofUnit(mb, 117, HB, -37, 8, 3, 2.4);
  // roof garden, entrances, back of house
  for (let i = 0; i < 16; i++) {
    const x = 57 + (i % 8) * 6,
      z = i < 8 ? -4 : -15 + (i % 2) * 4;
    gardenTree(mb, x, 14, z, rng.f(3.6, 5.6), rng, 0, rng.chance(0.35) ? 'sakura' : 'round');
  }
  mb.use(COL.wood, M.WOOD).box(56, 14, -12, 100, 14.12, -8, 'xXYzZ');
  for (let i = 0; i < 8; i++) {
    person(mb, 58 + i * 5 + rng.f(-0.8, 0.8), 14.12, rng.f(-11.6, -8.4), rng.f(0, 6), rng);
  }
  for (let i = 0; i < 5; i++) parasol(mb, 60 + i * 8, 14.12, -10, rng, RAIN[i]);
  for (let i = 0; i < 5; i++) {
    roofUnit(mb, 58 + i * 10, 14, -58.4, 7, 2.6, 2.2);
    mb.use(COL.stone, M.STONE).box(57 + i * 9.4, 14, -30, 63 + i * 9.4, 14.9, -22, 'xXYzZ');
    mb.use(0x9fd0ec, M.GLASS_ROOF).box(57.4 + i * 9.4, 14.9, -29.6, 62.6 + i * 9.4, 15.15, -22.4, 'xXYzZ');
  }
  mb.use(COL.pave, M.PAVING).box(54, 14, -19.5, 102, 14.06, -17, 'xXYzZ').box(54, 14, -52, 102, 14.06, -49, 'xXYzZ');
  for (let i = 0; i < 9; i++) shrub(mb, 56 + i * 5.6, 14, -46 + (i % 3) * 4, 0.9, rng);
  at(mb, 0, 0, 4, 0, () => {
    shopRow(mb, 29, 52, 0.02, rng, { h: 4.4, w: 5.7 });
    mb.use(W, M.METAL_PANEL).prism(rrect(60, 0, 84, 6.5, [2.4, 0.01, 0.01, 2.4], 5), 5.5, 5.9, { bottom: true });
    for (const x of [62, 69, 75, 82]) mb.cyl(x, 0, 5.4, 0.18, 5.5, 10, { cap: false });
    glowSpill(mb, 60, 84, 0.4, 9, 0xffe2b4, 0.45);
    for (const x of [66, 72, 78]) doors(mb, x, 0, 0.02, 4, 1.1, 2.9);
    mb.use(COL.blue, M.METAL_PANEL).box(66, 4.3, 6.1, 78, 5.5, 6.3, 'xXyzZ');
    letters(mb, 'SEIKAI TV', 72, 4.5, 6.3, 0.8, { t: 0.16, hex: 0xffffff, mat: M.EMISSIVE, p0: 70, depth: 0.08 });
  });
  at(mb, 77, 0, -62, PI, () => {
    for (let i = 0; i < 8; i++) {
      const x = -46 + i * 12;
      mb.use(0xb7c1c8, M.SHUTTER).box(x - 2.5, 0, 0, x + 2.5, 4.1, 0.08, 'xXYZ');
      mb.use(COL.coral).box(x - 3, 4.1, 0, x + 3, 4.45, 1.3, 'xXyYZ');
    }
  });
  void out;
}

// ------------------------------------------------------------------------------------------------ plaza
const LAWNS = [
  [-134, 63, -100, 76, ['tree_zelkova', 'tree_sakura'], 5],
  [-56, 63, -24, 76, ['tree_sakura', 'tree_zelkova'], 5],
  [24, 66, 62, 77, ['tree_palm', 'tree_sakura', 'tree_palm'], 6],
  [70, 66, 134, 77, ['tree_sakura', 'tree_camphor', 'tree_palm'], 8],
  [-20, -74, 14, -14, ['tree_camphor', 'tree_zelkova'], 4],
];
function plaza(mb, lod, rng, out) {
  const E = [139.9, 79.9];
  mb.use(COL.grey, M.CONCRETE).prism(rect(-E[0], -E[1], E[0], E[1]), -2, 0, { top: false });
  if (lod) mb.use(0xe6ddcd, M.PAVING).poly(rect(-E[0], -E[1], E[0], E[1]), 0);
  // rainbow hoops over the central axis
  RAIN.forEach((c, i) => {
    const r = 17.5 - i * 1.5,
      p = [],
      n = lod ? 8 : 28,
      z = 26 - i * 1.7;
    for (let k = 0; k <= n; k++) {
      const a = (k / n) * PI;
      p.push([-2 + cos(a) * r, sin(a) * r * 1.08, z]);
    }
    mb.setSeed(i * 30)
      .use(c, M.NEON)
      .tube(p, lod ? 0.6 : 0.42, lod ? 4 : 10);
    if (!lod)
      mb.use(COL.stone, M.STONE)
        .cbox(-2 - r, 0, z, 1.5, 0.45, 1.5)
        .cbox(-2 + r, 0, z, 1.5, 0.45, 1.5);
  });
  if (lod) {
    mb.use(0x8ad2ee, M.WATER_STILL).cyl(-2, 0, 54, 13, 0.4, 14);
    for (const [x0, z0, x1, z1, ids, n] of LAWNS) {
      mb.use(0xa6d27c, M.GRASS).box(x0, 0, z0, x1, 0.36, z1, 'xXYzZ');
      farTrees(
        mb,
        Array.from({ length: n }, (_, i) => [x0 + ((x1 - x0) * (i + 0.5)) / n, (z0 + z1) / 2, ids[i % ids.length]]),
        0.3,
        0.87,
      );
    }
    mb.use(COL.coral).box(73, 8.8, 25.6, 95, 9.6, 36, 'xXyYzZ');
    mb.use(COL.dark).box(74, 0, 26, 94, 1.2, 35, 'xXYzZ');
    mb.use(COL.steel).box(74.2, 1.2, 26.2, 93.8, 8.8, 26.6, 'xXzZ');
    for (let i = 0; i < 9; i++) {
      mb.use(i % 2 ? RAIN[i % 7] : 0xfaf6ec);
      at(mb, 54 + i * 7.6, 0, 57, PI / 4, () => mb.cyl(0, 2.3, 0, 3.7, 2, 4, { r1: 0.1 }));
    }
    return;
  }
  mosaic(
    mb,
    rect(-E[0], -E[1], E[0], E[1]),
    0,
    4,
    0xe6ddcd,
    0xdacdb8,
    (x, z) => {
      const inR = (a, b, c, d) => x > a && x < c && z > b && z < d;
      return (
        abs(x) < 138.6 &&
        abs(z) < 78 &&
        !inR(-136, -77, -22, 45) &&
        !inR(-99, 44, -57, 59) &&
        !inR(19, -63, 135, 5) &&
        hypot(x + 2, z - 54) > 14 &&
        hypot(x - 112, z - 12) > 14 &&
        !inR(-134, 63, -100, 76) &&
        !inR(-56, 63, -24, 76) &&
        !inR(24, 66, 62, 77) &&
        !inR(70, 66, 134, 77) &&
        !inR(-20, -74, 14, -14)
      );
    },
    RAIN.flatMap((c, i) => {
      const x = -12.5 + i * 3.5;
      return [
        [rect(x - 0.45, 69.5, x + 0.45, 78.6), c],
        [rect(x - 0.45, 28.4, x + 0.45, 38.5), c],
      ];
    }),
    { ox: -139, oz: -79 },
  ); // colour bands lead from the street to the hoops
  // fountain
  mb.use(COL.stone, M.STONE);
  ringSlab(mb, circle(14, 48, -2, 54), circle(13.2, 48, -2, 54), 0, 0.55, 'oit');
  mb.use(0x8ad2ee, M.WATER_STILL).poly(circle(13.2, 48, -2, 54), 0.38);
  glowPool(mb, -2, 0.38, 54, 12.9, 0x8fe0f5, 0.5);
  mb.use(COL.stone, M.STONE).cyl(-2, 0.38, 54, 3.2, 0.9, 24, { r1: 3.6 });
  mb.use(0xe4f7fd).cyl(-2, 1.28, 54, 0.3, 5.4, 10, { r1: 0.1 });
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * TAU;
    mb.use(0xe4f7fd).tube(
      Array.from({ length: 13 }, (_, q) => q / 12).map((t) => [
        -2 + cos(a) * (10.8 - t * 5.6),
        0.36 + 9.2 * t * (1 - t) + t * 1.0,
        54 + sin(a) * (10.8 - t * 5.6),
      ]),
      0.055,
      5,
    );
  }
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU + 0.39;
    bench(mb, -2 + sin(a) * 16.4, 0, 54 + cos(a) * 16.4, a, 2.2, false);
  }
  for (let i = 0; i < 18; i++) {
    const a = rng.f(0, 6.28),
      r = rng.f(18.4, 23);
    person(mb, -2 + sin(a) * r, 0, 54 + cos(a) * r, a + PI, rng);
  }
  // lawns with trees west and east of the axis
  const lawn = (x0, z0, x1, z1, ids, n) => {
    mb.use(COL.stone, M.STONE);
    const o = rrect(x0, z0, x1, z1, 4, 6),
      q = rrect(x0 + 0.4, z0 + 0.4, x1 - 0.4, z1 - 0.4, 3.6, 6);
    ringSlab(mb, o, q, 0, 0.36, 'oit');
    mb.use(0xa6d27c, M.GRASS).poly(q, 0.28);
    const nx = n;
    for (let i = 0; i < nx; i++) {
      inst(
        out,
        mb,
        ids[i % ids.length],
        x0 + ((x1 - x0) * (i + 0.5)) / nx,
        0.28,
        (z0 + z1) / 2 + rng.f(-1, 1) * (z1 - z0) * 0.18,
        rng.f(0, 6),
        rng.f(0.75, 1),
        i,
      );
    }
    for (let i = 0; i < n * 3; i++)
      shrub(mb, rng.f(x0 + 1.5, x1 - 1.5), 0.28, rng.f(z0 + 1.2, z1 - 1.2), rng.f(0.4, 0.8), rng);
  };
  for (const l of LAWNS) lawn(...l);
  // event field in front of the broadcaster: stage, tents, outside broadcast vans
  at(mb, 84, 0, 31, 0, () => {
    mb.use(COL.dark).box(-10, 0, -5, 10, 1.2, 4, 'xXzZ');
    mb.use(COL.wood, M.WOOD).box(-10, 0, -5, 10, 1.2, 4, 'Y');
    mb.use(COL.steel);
    for (const x of [-9.6, 9.6]) for (const z of [-4.6, 3.6]) mb.cbox(x, 1.2, z, 0.4, 7.6, 0.4, 'xXzZ');
    mb.use(COL.coral).quad([-11, 8.4, 5], [11, 8.4, 5], [11, 10, -5.4], [-11, 10, -5.4]);
    mb.use(W).quad([-11, 9.9, -5.4], [11, 9.9, -5.4], [11, 8.3, 5], [-11, 8.3, 5]);
    glowPool(mb, 0, 0, 9, 11, 0xffb98a, 0.35);
    mb.use(COL.dark).box(-8, 1.6, -4.5, 8, 7.6, -4.2, 'xXyYZz');
    screen(mb, -7.7, -4.12, 7.7, -4.12, 1.9, 7.3);
    for (const x of [-8.6, 8.6]) mb.use(COL.dark).cbox(x, 1.2, 2.4, 1, 3, 1);
    person(mb, -1, 1.2, 1, 0, rng);
    person(mb, 1.4, 1.2, 0.6, 0.2, rng);
    at(mb, -12.4, 0, 0, 0, () => stairs(mb, 1.6, 5, 0.24, 0.3));
  });
  for (let r = 0; r < 4; r++)
    for (let i = 0; i < 11; i++)
      if (rng.chance(0.72))
        person(mb, 74 + i * 2 + rng.f(-0.5, 0.5), 0, 39 + r * 1.6 + rng.f(-0.4, 0.4), PI + rng.f(-0.2, 0.2), rng);
  for (let i = 0; i < 9; i++)
    at(mb, 54 + i * 7.6, 0, 57, 0, () => {
      mb.use(W);
      for (const x of [-2.6, 2.6]) for (const z of [-2.2, 2.2]) mb.cbox(x, 0, z, 0.1, 2.5, 0.1, 'xXzZ');
      mb.use(RAIN[i % 7]);
      mb.box(-2.8, 2.2, -2.4, 2.8, 2.6, 2.4, 'xXzZ');
      mb.use(i % 2 ? RAIN[i % 7] : 0xfaf6ec);
      const c = [0, 4.3, 0],
        p = [
          [-2.8, 2.6, 2.4],
          [2.8, 2.6, 2.4],
          [2.8, 2.6, -2.4],
          [-2.8, 2.6, -2.4],
        ];
      for (let k = 0; k < 4; k++) {
        mb.tri(p[k], p[(k + 1) % 4], c);
        mb.tri(p[(k + 1) % 4], p[k], [0, 4.24, 0]);
      }
      mb.use(COL.wood, M.WOOD).box(-2.4, 0, 0.8, 2.4, 0.95, 1.5, 'xXYzZ');
      glowBall(mb, 0, 2.7, 0, 2.2, 0xffd9a0, 0.45);
      glowPool(mb, 0, 0, 0.6, 5, 0xffd9a0, 0.4);
      person(mb, 0.6, 0, -0.4, 0, rng);
      person(mb, -0.8, 0, 3.4, PI, rng);
    });
  for (let i = 0; i < 3; i++)
    at(mb, 126 + 0, 0, 40 + i * 5, PI / 2, () => {
      mb.use(W).box(-1.2, 0.5, -4.2, 1.2, 3.2, 2.4, 'xXyYzZ').box(-1.15, 0.5, 2.5, 1.15, 2.6, 4.2, 'xXyYzZ');
      mb.use(COL.coral).box(-1.24, 1.2, -4.24, 1.24, 1.7, 2.3, 'xXyYz');
      mb.use(0x8fc0e2, M.GLASS).box(-1.0, 1.6, 4.2, 1.0, 2.45, 4.24, 'xXyYZ');
      mb.use(COL.dark);
      for (const x of [-1.02, 1.02])
        for (const z of [-2.9, 3.2]) {
          mb.push()
            .translate(x + 0.17, 0.46, z)
            .rotateZ(PI / 2);
          mb.cyl(0, 0, 0, 0.46, 0.28, 12, { capBottom: true });
          mb.pop();
        }
      mb.use(COL.grey).cyl(0, 3.2, -2.4, 0.2, 0.8, 8);
      mb.push().translate(0, 4.2, -2.4).rotateX(0.7);
      mb.use(W).cyl(0, 0, 0, 0.2, 0.4, 16, { r1: 1.2, cap: true });
      mb.pop();
    });
  // lamps, flag row, bollards, bikes
  for (let i = 0; i < 14; i++) {
    const x = -130 + i * 20;
    if (abs(x + 78) > 22 || true) if (abs(x + 2) > 15) lamp(mb, x, 0, 61, 7, W, 2, PI / 2);
  }
  for (let i = 0; i < 46; i++) {
    const x = -137 + i * 6.1;
    bollardLight(mb, x, 0, 79.2);
  }
  for (let i = 0; i < 14; i++) inst(out, mb, 'bicycle_parked', -20 + i * 0.7, 0, 40, 0, 1, i);
  for (let i = 0; i < 4; i++) inst(out, mb, 'vending_machine', 35.7, 0, 44 + i * 1.1, -PI / 2, 1, i);
  for (let i = 0; i < 5; i++)
    inst(out, mb, i % 2 ? 'truck_box' : 'van_delivery', -125 + i * 20, 0, -77.6, PI / 2, 1, i);
  for (let i = 0; i < 30; i++) {
    const x = rng.f(-134, 134),
      z = rng.f(59.5, 62.3);
    person(mb, x, 0, abs(x + 2) < 16 ? z + 12.5 : z, rng.f(0, 6), rng);
  }
  for (let i = 0; i < 12; i++) person(mb, rng.f(-16, 12), 0, rng.f(12, 24), rng.f(0, 6), rng);
  void ringAt;
  void loft;
}

export default {
  build(mb, lod, rng, { out }) {
    solidBeams(mb);
    mb.light = lod ? null : out.mesh('glow');
    plaza(mb, lod, rng.fork('plaza'), out);
    hall(mb, lod, rng.fork('hall'));
    deck(mb, lod, rng.fork('deck'), out);
    pyramid(mb, -78, 12, 8, 25, 14, 42, 54, lod, rng.fork('p1'), 12);
    pyramid(mb, -116, 8, 6, 15, 12, 28, 36, lod, rng.fork('p2'), 70);
    pyramid(mb, -40, 8, 6, 15, 12, 28, 36, lod, rng.fork('p3'), 140);
    broadcaster(mb, lod, rng.fork('tv'), out);
  },
};
