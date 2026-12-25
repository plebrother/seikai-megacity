// 时之钟楼 Bell of Kurari: 18 m timber bell tower (type: Edo-period town bell towers) over the passage from the merchants' street to a small
// shrine court. Four posts lean inwards through three storeys, boards hang on them like scales, the bell sits under a tiled hip roof.
// Around it: four fire-proof kura shops on the street, a namako store house, a tea house, well, shrine and garden behind.
import { M } from '../../core/matids.js';
import { shrub, planter } from '../../core/plantkit.js';
import { kit } from './dome_stadium.js';
const { tree, TAU, mix, mixHex, plate, railing, person, lamp, bench, bed, rect, patch, halo, pool } = kit;
const { abs, min, max, hypot, atan2, PI } = Math;
const TILE = 0x5f6f88,
  WOOD = 0x8f6a4a,
  WOOD2 = 0xb98a5e,
  WHITE = 0xf4f1ea,
  INK = 0x71819b,
  STONE = 0xd3d5d0;

/** Tiled gable roof in the local frame, ridge along x. Slopes are slightly concave; rows of round tiles, stacked ridge with end tiles. */
function tiled(mb, x0, x1, z0, z1, y, rise, lod, { over = 0.9, ox = 0.6, ridge = 0.55, hex = TILE, seed = 5 } = {}) {
  const zm = (z0 + z1) / 2,
    hz = (z1 - z0) / 2 + over,
    X0 = x0 - ox,
    X1 = x1 + ox,
    k = rise / ((z1 - z0) / 2),
    yE = y - over * k * 0.75,
    n = lod ? 1 : 4,
    th = 0.2,
    f = (t) => [hz * (1 - t), mix(yE, y + rise, lod ? t : t * 0.86 + 0.14 * t * t)];
  mb.setSeed(seed);
  for (const s of [-1, 1]) {
    const P = (x, t, o = 0) => {
      const [d, h] = f(t);
      return [x, h + o, zm + s * d];
    };
    for (let i = 0; i < n; i++) {
      const a = i / n,
        b = (i + 1) / n;
      mb.use(hex, M.ROOF_TILE);
      s > 0
        ? mb.quad(P(X0, a, th), P(X1, a, th), P(X1, b, th), P(X0, b, th))
        : mb.quad(P(X1, a, th), P(X0, a, th), P(X0, b, th), P(X1, b, th));
      mb.use(WHITE, M.PLASTER);
      s > 0 ? mb.quad(P(X1, a), P(X0, a), P(X0, b), P(X1, b)) : mb.quad(P(X0, a), P(X1, a), P(X1, b), P(X0, b)); // top and soffit
      for (const X of [X0, X1]) {
        const q = [P(X, a), P(X, b), P(X, b, th), P(X, a, th)];
        (X === X1) === s > 0 ? mb.quad(...q) : mb.quad(q[1], q[0], q[3], q[2]);
      }
    }
    mb.use(mixHex(hex, 0xffffff, 0.12), M.PLAIN);
    s > 0
      ? mb.quad(P(X0, 0), P(X1, 0), P(X1, 0, th), P(X0, 0, th))
      : mb.quad(P(X1, 0), P(X0, 0), P(X0, 0, th), P(X1, 0, th));
    if (!lod) {
      const m = Math.round((X1 - X0) / 0.42);
      for (let j = 0; j <= m; j++) {
        const x = mix(X0 + 0.09, X1 - 0.09, j / m);
        mb.use(mixHex(hex, 0xffffff, j % 5 ? 0.06 : 0.14), M.PLAIN);
        for (let i = 0; i < 2; i++) {
          const p = P(x, i / 2, th + 0.02),
            q = P(x, (i + 1) / 2, th + 0.02),
            sl = [0, q[1] - p[1], q[2] - p[2]];
          const w = 0.075,
            h = 0.09,
            top = [
              [x - w, p[1], p[2]],
              [x, p[1] + h, p[2]],
              [x + w, p[1], p[2]],
            ],
            e = top.map((v) => [v[0], v[1] + sl[1], v[2] + sl[2]]);
          if (s > 0) {
            mb.quad(top[0], top[1], e[1], e[0]);
            mb.quad(top[1], top[2], e[2], e[1]);
            if (!i) mb.tri(top[0], top[2], top[1]);
          } else {
            mb.quad(top[1], top[0], e[0], e[1]);
            mb.quad(top[2], top[1], e[1], e[2]);
            if (!i) mb.tri(top[2], top[0], top[1]);
          }
        }
      }
    }
  }
  if (ridge) {
    const Y = y + rise + 0.05;
    mb.setSeed(seed + 1)
      .use(mixHex(hex, 0x3f4c66, 0.35), M.PLAIN)
      .box(X0 + 0.12, Y, zm - 0.2, X1 - 0.12, Y + ridge, zm + 0.2, 'xXzZ');
    if (!lod) {
      for (let i = 1; i < 3; i++)
        mb.use(mixHex(hex, 0xffffff, 0.5), M.PLAIN).box(
          X0 + 0.1,
          Y + (ridge * i) / 3 - 0.035,
          zm - 0.23,
          X1 - 0.1,
          Y + (ridge * i) / 3 + 0.035,
          zm + 0.23,
          'xXyYzZ',
        );
      for (const X of [X0 + 0.05, X1 - 0.05]) {
        mb.use(mixHex(hex, 0x3f4c66, 0.5), M.PLAIN)
          .push()
          .translate(X, 0, 0);
        plate(
          mb,
          [
            [zm - 0.55, Y - 0.25],
            [zm + 0.55, Y - 0.25],
            [zm + 0.42, Y + 0.4],
            [zm + 0.5, Y + ridge + 0.35],
            [zm, Y + ridge + 0.55],
            [zm - 0.5, Y + ridge + 0.35],
            [zm - 0.42, Y + 0.4],
          ],
          0.2,
        );
        mb.pop();
      }
    }
    mb.use(mixHex(hex, 0xffffff, 0.1), M.PLAIN).box(
      X0,
      Y + ridge,
      zm - 0.27,
      X1,
      Y + ridge + 0.13,
      zm + 0.27,
      'xXyYzZ',
    );
  }
}
/** Tiled lean-to roof (hisashi) along x, wall at z = 0, falling towards +z. */
function hisashi(mb, x0, x1, y, d, drop, lod, seed = 8, hex = TILE) {
  mb.setSeed(seed)
    .use(hex, M.ROOF_TILE)
    .quad([x0, y - drop, d], [x1, y - drop, d], [x1, y, 0], [x0, y, 0]);
  mb.use(WOOD, M.WOOD).quad([x1, y - drop - 0.14, d], [x0, y - drop - 0.14, d], [x0, y - 0.14, 0], [x1, y - 0.14, 0]);
  mb.use(mixHex(hex, 0xffffff, 0.12), M.PLAIN)
    .quad([x0, y - drop - 0.14, d], [x1, y - drop - 0.14, d], [x1, y - drop, d], [x0, y - drop, d])
    .quad([x1, y - drop - 0.14, d], [x1, y - 0.14, 0], [x1, y, 0], [x1, y - drop, d])
    .quad([x0, y - 0.14, 0], [x0, y - drop - 0.14, d], [x0, y - drop, d], [x0, y, 0]);
  if (lod) return;
  const m = Math.round((x1 - x0) / 0.42);
  for (let i = 0; i <= m; i++) {
    const x = mix(x0 + 0.08, x1 - 0.08, i / m);
    mb.quad([x - 0.07, y - drop + 0.02, d], [x, y - drop + 0.11, d], [x, y + 0.11, 0.02], [x - 0.07, y + 0.02, 0.02])
      .quad([x, y - drop + 0.11, d], [x + 0.07, y - drop + 0.02, d], [x + 0.07, y + 0.02, 0.02], [x, y + 0.11, 0.02])
      .tri(
        [x - 0.07, y - drop + 0.02, d + 0.001],
        [x + 0.07, y - drop + 0.02, d + 0.001],
        [x, y - drop + 0.11, d + 0.001],
      );
  }
}
/** Thick kura window: stepped plaster frame, dark opening with bars, two swung shutters. Wall plane z = 0, centre x, sill y. */
function kuraWindow(mb, x, y, hex, lit = false) {
  const w = 0.62,
    h = 1.35;
  for (let i = 0; i < 3; i++) {
    const a = w + 0.34 - i * 0.11,
      b = 0.34 - i * 0.11,
      z0 = 0.06 + i * 0.075;
    mb.use(mixHex(hex, 0xffffff, 0.08 * i), M.PLASTER)
      .box(x - a, y - b, i ? z0 - 0.07 : 0, x + a, y, z0, 'xXyZ')
      .box(x - a, y + h, i ? z0 - 0.07 : 0, x + a, y + h + b, z0, 'xXYZ')
      .box(x - a, y, i ? z0 - 0.07 : 0, x - w, y + h, z0, 'xXZ')
      .box(x + w, y, i ? z0 - 0.07 : 0, x + a, y + h, z0, 'xXZ');
  }
  mb.use(lit ? 0xc9a878 : 0x7391b4, lit ? M.EMISSIVE : M.PLAIN).box(x - w, y, 0, x + w, y + h, 0.03, 'Z');
  /* paper screens where someone is at home */ mb.use(0x74665e, M.PLAIN);
  for (let i = 0; i < 4; i++) mb.cbox(x - w + ((i + 0.5) * 2 * w) / 4, y, 0.08, 0.13, h, 0.05, 'xXzZ');
  for (const s of [-1, 1]) {
    mb.push()
      .translate(x + s * (w + 0.16), 0, 0.22)
      .rotateY(-s * 0.55);
    mb.use(hex, M.PLASTER)
      .box(min(0, s * 0.72), y - 0.08, 0, max(0, s * 0.72), y + h + 0.08, 0.2, 'xXyYzZ')
      .use(mixHex(hex, 0xffffff, 0.16))
      .box(min(s * 0.09, s * 0.63), y + 0.02, 0.2, max(s * 0.09, s * 0.63), y + h - 0.02, 0.25, 'xXyYZ');
    mb.pop();
  }
}
function noren(mb, x0, x1, y, h, hex) {
  const n = Math.max(2, Math.round((x1 - x0) / 0.55));
  mb.use(0xb98a5e, M.WOOD).box(x0 - 0.1, y, -0.03, x1 + 0.1, y + 0.05, 0.03, 'xXYyzZ');
  for (let i = 0; i < n; i++) {
    const a = mix(x0, x1, i / n) + 0.02,
      b = mix(x0, x1, (i + 1) / n) - 0.02,
      d = i & 1 ? 0.05 : 0.0;
    mb.use(hex, M.PLAIN)
      .quad([a, y - h, 0.07 + d], [b, y - h, 0.07 + d], [b, y, 0.025], [a, y, 0.025])
      .quad([b, y - h, 0.05 + d], [a, y - h, 0.05 + d], [a, y, 0.005], [b, y, 0.005]);
    if (i % 2 === 1)
      mb.use(0xf8f6f0).quad(
        [a + 0.12, y - h * 0.7, 0.082 + d * 0.7],
        [b - 0.12, y - h * 0.7, 0.082 + d * 0.7],
        [b - 0.12, y - h * 0.32, 0.065 + d * 0.32],
        [a + 0.12, y - h * 0.32, 0.065 + d * 0.32],
      );
  }
}
/** Diamond (namako) wall: dark tiles with raised white joints, on the plane z = 0 between x0..x1, y0..y1. */
function namako(mb, x0, x1, y0, y1, lod) {
  mb.use(0x8393ab, M.PLAIN).box(x0, y0, 0, x1, y1, 0.06, 'xXyYZ');
  if (lod) return;
  const p = 0.88,
    h = y1 - y0;
  /* coarse and soft on purpose: finer or stronger joints crawl from 40 m on */ mb.use(0xe6eaec);
  for (let c = x0 - h; c < x1; c += p)
    for (const s of [0, 1]) {
      let a = [c, y0],
        b = [c + h, y1];
      if (s) {
        a = [c, y1];
        b = [c + h, y0];
      }
      const cut = (q, r, X) => {
        const t = (X - q[0]) / (r[0] - q[0]);
        return [X, mix(q[1], r[1], t)];
      };
      if (b[0] <= x0 + 0.05 || a[0] >= x1 - 0.05) continue;
      const A = a[0] < x0 ? cut(a, b, x0) : a,
        B = b[0] > x1 ? cut(a, b, x1) : b;
      if (B[0] - A[0] < 0.1) continue;
      const L = hypot(B[0] - A[0], B[1] - A[1]),
        dx = ((B[1] - A[1]) / L) * 0.075,
        dy = ((B[0] - A[0]) / L) * 0.075,
        z = s ? 0.105 : 0.12;
      const q = [
        [A[0] + dx, A[1] - dy],
        [B[0] + dx, B[1] - dy],
        [B[0] - dx, B[1] + dy],
        [A[0] - dx, A[1] + dy],
      ];
      mb.quad(...q.map((e) => [e[0], e[1], z]));
    }
  mb.box(x0, y1, 0, x1, y1 + 0.1, 0.13, 'xXyYZ');
}

/** Kura shop, front at z = 0 facing +z, x0..x1, depth d. */
function shop(mb, x0, x1, d, o, lod, rng) {
  const { hex, h1 = 3.35, h2 = 3.3, rise = 2.5, seed, cloth, slot, kind = 0 } = o,
    y2 = 0.25 + h1 + h2,
    w = x1 - x0,
    cx = (x0 + x1) / 2;
  mb.setSeed(seed);
  mb.use(STONE, M.STONE).box(x0 - 0.08, 0, -d - 0.08, x1 + 0.08, 0.25, 0.08);
  mb.use(hex, M.PLASTER).box(x0, 0.25, -d, x1, y2, -0.0, lod ? 'xXzZ' : 'xXz'); // body
  mb.setSeed(seed + 1);
  for (const [X, s] of [
    [x0, -1],
    [x1, 1],
  ]) {
    const a = [X, y2, 0],
      b = [X, y2, -d],
      c = [X, y2 + rise - 0.05, -d / 2];
    mb.use(hex, M.PLASTER);
    s > 0 ? mb.tri(a, b, c) : mb.tri(b, a, c);
  }
  tiled(mb, x0, x1, -d, 0, y2, rise, lod, { over: 0.85, ox: 0.28, ridge: kind === 2 ? 0.75 : 0.55, seed: seed + 2 });
  if (lod) {
    hisashi(mb, x0 - 0.05, x1 + 0.05, 0.25 + h1 + 0.35, 1.25, 0.55, 1, seed + 4);
    mb.facade(x0 + 0.4, 0.05, x1 - 0.4, 0.05, 0.25, 0.25 + h1 - 0.4, M.WOOD_LATTICE, 1.4, 3, 0xd9b98c);
    for (const x of w > 6.5 ? [cx - w * 0.23, cx + w * 0.23] : [cx])
      mb.use(x < cx === (kind !== 1) ? 0xb39a7c : 0x7f95b4, x < cx === (kind !== 1) ? M.EMISSIVE : M.PLAIN).box(
        x - 0.7,
        y2 - 2.4,
        0,
        x + 0.7,
        y2 - 1,
        0.12,
        'xXyYZ',
      );
    mb.use(cloth, M.PLAIN).box(x0 + 0.7, 0.25 + h1 - 1.1, 0.55, x1 - 0.7, 0.25 + h1 - 0.4, 0.65, 'xXyzZ');
    mb.sign('h', slot, cx, 0.25 + h1 + 0.72, 0.79, 3.3, 0.8);
    mb.use(WOOD, M.WOOD).box(cx - 1.75, 0.25 + h1 + 0.25, 0.4, cx + 1.75, 0.25 + h1 + 1.2, 0.69, 'xXYZ');
    return;
  }
  const q = 0.45,
    yo = 0.25 + h1 - 0.45;
  mb.setSeed(seed); // front wall with the shop opening cut out
  mb.use(hex, M.PLASTER)
    .box(x0, 0.25, -0.9, x0 + q, yo, 0, 'XZ')
    .box(x1 - q, 0.25, -0.9, x1, yo, 0, 'xZ')
    .box(x0, yo, -0.9, x1, y2, 0, 'yZ');
  mb.setSeed(seed + 5)
    .use(0xd9c7a8, M.WOOD)
    .box(x0 + q, 0.25, -0.9, x1 - q, 0.38, 0.0, 'YZ');
  const a = x0 + q,
    b = x1 - q,
    n = Math.max(3, Math.round((b - a) / 1.25)),
    dw = (b - a) / n; // sliding doors, lattice bays, counter
  mb.use(0xf3dfae, M.EMISSIVE, 45).box(a, 0.38, -0.95, b, yo, -0.9, 'Z');
  for (let i = 0; i < n; i++) {
    const u = a + i * dw,
      v = u + dw;
    mb.use(WOOD, M.WOOD)
      .box(u - 0.06, 0.38, -0.86, u + 0.06, yo, -0.68, 'xXZ')
      .box(u + 0.06, 0.38, -0.86, v - 0.06, 0.62, -0.74, 'YZ')
      .box(u + 0.06, yo - 0.5, -0.86, v - 0.06, yo - 0.42, -0.74, 'yYZ');
    if ((i + kind) % 3 < 2)
      mb.use(0xc2a27c, M.EMISSIVE, 25)
        .box(u + 0.06, 0.62, -0.9, v - 0.06, yo - 0.5, -0.87, 'Z')
        .use(WOOD, M.WOOD);
    /* darker backing: bars and goods on cream paper shimmer from 30 m on */ if ((i + kind) % 3 === 0)
      for (let j = 1; j < 5; j++)
        mb.use(0xa07c5a, M.PLAIN).box(
          mix(u, v, j / 5) - 0.065,
          0.62,
          -0.82,
          mix(u, v, j / 5) + 0.065,
          yo - 0.5,
          -0.77,
          'xXZ',
        );
    else if ((i + kind) % 3 === 1) {
      mb.use(rng.pick([0xe2a77a, 0x8cc3a0, 0xf3cf6b]), M.PLAIN);
      for (let r = 0; r < 2; r++)
        for (let j = 0; j < 4; j++)
          mb.color(rng.pick([0xe2a77a, 0x8cc3a0, 0xf3cf6b, 0xd98b66, 0xf0b7c6, 0xb9d47a])).cbox(
            mix(u + 0.2, v - 0.2, j / 3),
            0.92 + r * 0.55,
            -0.66 + r * -0.06,
            0.2,
            0.26,
            0.2,
            'xXYzZ',
          );
      mb.use(WOOD2, M.WOOD)
        .box(u + 0.08, 0.38, -0.86, v - 0.08, 0.92, -0.45, 'xXYZ')
        .box(u + 0.08, 1.38, -0.86, v - 0.08, 1.44, -0.58, 'yYZxX');
    }
  }
  hisashi(mb, x0 - 0.05, x1 + 0.05, 0.25 + h1 + 0.35, 1.25, 0.55, 0, seed + 4);
  mb.use(WOOD, M.WOOD);
  for (let x = x0 + 0.25; x < x1; x += (w - 0.5) / 3)
    mb.beam([x, 0.25 + h1 - 0.55, 0.0], [x, 0.25 + h1 - 0.34, 1.05], 0.1, 0.12);
  mb.push().translate(0, 0, 0.55);
  noren(mb, a + 0.3, b - 0.3, 0.25 + h1 - 0.52, 0.72, cloth);
  mb.pop();
  mb.setSeed(seed + 6)
    .use(WOOD, M.WOOD)
    .box(cx - 1.75, 0.25 + h1 + 0.25, 0.62, cx + 1.75, 0.25 + h1 + 1.2, 0.76, 'xXYyzZ');
  mb.sign('h', slot, cx, 0.25 + h1 + 0.725, 0.79, 3.3, 0.8);
  for (let i = 0; i < 3; i++)
    mb.use(mixHex(hex, 0xffffff, 0.06 + i * 0.05), M.PLASTER).box(
      x0,
      y2 - 0.22 - (3 - i) * 0.16 + 0.12,
      0,
      x1,
      y2 - 0.22 - (2 - i) * 0.16 + 0.12,
      0.09 + i * 0.1,
      'xXyZ',
    ); // stepped eave cornice
  for (const x of w > 6.5 ? [cx - w * 0.25, cx + w * 0.25] : [cx])
    kuraWindow(mb, x, 0.25 + h1 + 1.42, hex, x < cx === (kind !== 1));
  // rear: windows, back door with a small roof, downpipe, air conditioner, board cladding at the foot
  mb.push().translate(cx, 0, -d).rotateY(PI);
  for (const x of [-w * 0.24, w * 0.24]) kuraWindow(mb, x, 0.25 + h1 + 1.0, hex, x > 0 === (kind === 1));
  mb.setSeed(seed + 7)
    .use(WOOD2, M.WOOD)
    .box(-w / 2, 0.25, 0, -0.75, 1.5, 0.05, 'xXYZ')
    .box(0.75, 0.25, 0, w / 2, 1.5, 0.05, 'xXYZ')
    .use(WOOD, M.WOOD)
    .box(-0.6, 0.25, 0, 0.6, 2.35, 0.07, 'xXYZ');
  hisashi(mb, -1.1, 1.1, 2.95, 0.85, 0.32, 0, seed + 8);
  mb.setSeed(seed + 9)
    .use(0xe3e7ea, M.PLAIN)
    .box(1.6, 0.3, 0.14, 2.45, 0.95, 0.44)
    .use(0xb9c6d1)
    .box(1.7, 0.38, 0.44, 2.1, 0.88, 0.46, 'xXyYZ')
    .use(0xb9864e)
    .box(w / 2 - 0.35, 0.3, 0.06, w / 2 - 0.25, y2 - 0.35, 0.16, 'xXzZ');
  mb.pop();
  if (kind === 0) {
    mb.use(0xc8503c)
      .cyl(x0 + 0.75, 0.25 + h1 - 1.35, 0.95, 0.24, 0.7, 10, { capBottom: true })
      .use(0x4a3c34)
      .cyl(x0 + 0.75, 0.25 + h1 - 0.65, 0.95, 0.16, 0.06, 8);
  } else if (kind === 1) mb.use(0xa88a5c, M.LEAVES).sphere(cx, 0.25 + h1 - 1.05, 1.0, 0.36, 12, 8); // paper lantern, or the cedar ball of a brewery
  for (let i = 0; i < 2; i++) {
    const x = i ? x1 - 0.7 : x0 + 0.8;
    mb.push().translate(x, 0, 0.55);
    planter(mb, 0, 0, 0, 0.9, rng, 0, 0.42, 0.4, 0x9a7a5c);
    mb.pop();
  }
}

function tower(mb, lod, rng) {
  // local frame: origin at the centre of the base, front +z
  const B = [2.75, 2.5],
    T = [1.75, 1.65],
    H = 12,
    at = (y) => [mix(B[0], T[0], y / H), mix(B[1], T[1], y / H)],
    C = [
      [1, 1],
      [1, -1],
      [-1, -1],
      [-1, 1],
    ],
    wood = 0x8a6547;
  mb.setSeed(30);
  for (const [u, v] of C) {
    const p = (y) => {
      const [a, b] = at(y);
      return [u * a, y, v * b];
    };
    mb.use(0xc9ccc6, M.STONE).cbox(u * B[0], 0, v * B[1], 0.95, 0.42, 0.95);
    mb.use(WOOD, M.WOOD).beam(p(0.42), p(H + 0.1), 0.42, 0.42, false);
  }
  const wall = (y0, y1, hex, n) => {
    for (let i = 0; i < n; i++) {
      const a = mix(y0, y1, i / n),
        b = mix(y0, y1, (i + 1) / n),
        [p, q] = at(a),
        [r, s] = at(b),
        o = lod ? 0 : 0.055;
      mb.use(lod ? hex : mixHex(hex, rng.chance(0.5) ? 0xb98a5e : 0x6f5644, rng.f(0, 0.22)), M.WOOD);
      const l = [
        [p + o, q + o],
        [r, s],
      ];
      for (let g = 0; g < 4; g++) {
        const c = [
            [-1, 1],
            [1, 1],
            [1, -1],
            [-1, -1],
          ],
          A = c[g],
          D = c[(g + 1) % 4];
        mb.quad(
          [A[0] * l[0][0], a, A[1] * l[0][1]],
          [D[0] * l[0][0], a, D[1] * l[0][1]],
          [D[0] * l[1][0], b, D[1] * l[1][1]],
          [A[0] * l[1][0], b, A[1] * l[1][1]],
        );
        if (o)
          mb.quad(
            [D[0] * l[0][0], a, D[1] * l[0][1]],
            [A[0] * l[0][0], a, A[1] * l[0][1]],
            [A[0] * p, a, A[1] * q],
            [D[0] * p, a, D[1] * q],
          );
      }
    }
  };
  mb.setSeed(31);
  wall(3.9, 7.7, wood, lod ? 1 : 13);
  mb.setSeed(32);
  wall(8.15, 11.7, wood, lod ? 1 : 12);
  {
    const [a, b] = at(3.9);
    mb.use(0x9c7a58, M.WOOD).quad([-a, 3.9, -b], [a, 3.9, -b], [a, 3.9, b], [-a, 3.9, b]);
  } // ceiling of the passage
  mb.setSeed(33).use(WOOD2, M.WOOD);
  for (const [y, o, h] of [
    [3.45, 0.3, 0.45],
    [7.7, 0.16, 0.45],
    [11.65, 0.12, 0.35],
  ]) {
    const [a, b] = at(y);
    mb.box(-a - o, y, b - 0.14, a + o, y + h, b + 0.2, 'xXYyzZ')
      .box(-a - o, y, -b - 0.2, a + o, y + h, -b + 0.14, 'xXYyzZ')
      .box(a - 0.14, y + 0.03, -b + 0.14, a + 0.2, y + h - 0.03, b - 0.14, 'xXYy')
      .box(-a - 0.2, y + 0.03, -b + 0.14, -a + 0.14, y + h - 0.03, b - 0.14, 'xXYy');
  }
  // skirt roof over the passage
  const sk = (y, d, drop, base) => {
    for (let g = 0; g < 4; g++) {
      const [a, b] = at(base),
        w = g & 1 ? b : a,
        z = g & 1 ? a : b;
      mb.push().rotateY((g * PI) / 2);
      mb.setSeed(34)
        .use(TILE, M.ROOF_TILE)
        .quad([-w - d, y - drop, z + d], [w + d, y - drop, z + d], [w + 0.05, y, z + 0.05], [-w - 0.05, y, z + 0.05]);
      mb.use(WOOD2, M.WOOD).quad(
        [w + d, y - drop - 0.14, z + d],
        [-w - d, y - drop - 0.14, z + d],
        [-w - 0.05, y - 0.14, z + 0.05],
        [w + 0.05, y - 0.14, z + 0.05],
      );
      mb.use(0x74839b, M.PLAIN).quad(
        [-w - d, y - drop - 0.14, z + d],
        [w + d, y - drop - 0.14, z + d],
        [w + d, y - drop, z + d],
        [-w - d, y - drop, z + d],
      );
      if (!lod) {
        const m = Math.round((2 * (w + d)) / 0.4);
        for (let i = 1; i < m; i++) {
          const x = mix(-w - d, w + d, i / m),
            x1 = x * ((w + 0.05) / (w + d)),
            k = 0.065;
          mb.quad(
            [x - k, y - drop + 0.02, z + d],
            [x, y - drop + 0.1, z + d],
            [x1, y + 0.1, z + 0.05],
            [x1 - k, y + 0.02, z + 0.05],
          ).quad(
            [x, y - drop + 0.1, z + d],
            [x + k, y - drop + 0.02, z + d],
            [x1 + k, y + 0.02, z + 0.05],
            [x1, y + 0.1, z + 0.05],
          );
        }
        mb.tube(
          [
            [w + d, y - drop + 0.05, z + d],
            [w + 0.05, y + 0.06, z + 0.05],
          ],
          0.12,
          6,
        );
      }
      mb.pop();
    }
  };
  sk(4.75, 1.15, 0.6, 4.4);
  // belfry: gallery, posts, bell, roof
  const [a, b] = at(12);
  mb.setSeed(35)
    .use(WOOD2, M.WOOD)
    .box(-a - 0.95, 12, -b - 0.95, a + 0.95, 12.18, b + 0.95, 'xXYyzZ');
  if (!lod) {
    mb.use(WOOD, M.WOOD);
    for (let g = 0; g < 4; g++) {
      const w = g & 1 ? b : a,
        z = g & 1 ? a : b;
      mb.push().rotateY((g * PI) / 2);
      for (let i = 0; i < 5; i++) {
        const x = mix(-w, w, i / 4);
        mb.beam([x, 11.5, z + 0.05], [x, 11.94, z + 0.85], 0.12, 0.16);
      }
      mb.pop();
    }
    const R = [
      [-a - 0.85, 12.18, b + 0.85],
      [a + 0.85, 12.18, b + 0.85],
      [a + 0.85, 12.18, -b - 0.85],
      [-a - 0.85, 12.18, -b - 0.85],
    ];
    railing(mb, R, { hex: 0xa8764e, closed: true, h: 0.95, gap: 0.9, mid: 2 });
    for (const p of R) mb.use(0xa8764e, M.WOOD).cbox(p[0], 12.18, p[2], 0.15, 1.15, 0.15);
  }
  mb.use(WOOD, M.WOOD);
  for (const [u, v] of C) mb.cbox(u * (a - 0.05), 12.18, v * (b - 0.05), 0.26, 2.5, 0.26, 'xXzZ');
  mb.setSeed(36)
    .use(WOOD2, M.WOOD)
    .box(-a - 0.2, 14.4, -b - 0.2, a + 0.2, 14.72, b + 0.2, 'xXyzZ')
    .use(0xd6a468, M.EMISSIVE)
    .box(-a + 0.12, 14.28, -b + 0.12, a - 0.12, 14.36, b - 0.12, 'xXyzZ'); // lit ceiling: the belfry is the lantern of the street
  mb.use(0x6f9a86, M.PLAIN);
  if (lod) mb.cyl(0, 12.6, 0, 0.55, 1.5, 6);
  else {
    for (const [y, r0, h, r1] of [
      [12.72, 0.62, 0.12, 0.58],
      [12.84, 0.56, 0.75, 0.5],
      [13.59, 0.53, 0.08, 0.5],
      [13.67, 0.49, 0.3, 0.36],
      [13.97, 0.36, 0.12, 0.12],
    ])
      mb.cyl(0, y, 0, r0, h, 18, { r1, cap: true, capBottom: y < 12.8 });
    mb.use(0x55698c).cyl(0, 14.09, 0, 0.06, 0.34, 6);
    mb.use(0xc79a68, M.WOOD)
      .tube(
        [
          [0.72, 13.05, 0.15],
          [2.1, 13.12, 0.45],
        ],
        0.1,
        8,
      )
      .use(0xe9dcc2)
      .tube(
        [
          [1.0, 13.06, 0.21],
          [1.0, 14.4, 0.21],
        ],
        0.02,
        4,
      )
      .tube(
        [
          [1.8, 13.1, 0.38],
          [1.7, 14.4, 0.38],
        ],
        0.02,
        4,
      );
  }
  const roof = (y0, r, y1) => {
    const n = lod ? 1 : 6,
      X = a + r,
      Z = b + r,
      rx = 0.55,
      f = (t) => [mix(X, rx, t), mix(y0, y1, 0.72 * t + 0.28 * t * t), mix(Z, 0.02, t)],
      lift = lod ? 0 : 0.3;
    for (let i = 0; i < n; i++) {
      const [p, y, q] = f(i / n),
        [p2, w, q2] = f((i + 1) / n),
        l0 = lift * (1 - i / n) ** 3,
        l1 = lift * (1 - (i + 1) / n) ** 3;
      for (let g = 0; g < 4; g++) {
        mb.push().rotateY((g * PI) / 2);
        const W = g & 1 ? q : p,
          D = g & 1 ? p : q,
          W2 = g & 1 ? q2 : p2,
          D2 = g & 1 ? p2 : q2;
        mb.setSeed(37).use(TILE, M.ROOF_TILE);
        if (lod) mb.quad([-W, y, D], [W, y, D], [W2, w, D2], [-W2, w, D2]);
        else {
          mb.quad([-W, y + l0, D], [0, y, D], [0, w, D2], [-W2, w + l1, D2]);
          mb.quad([0, y, D], [W, y + l0, D], [W2, w + l1, D2], [0, w, D2]);
        }
        mb.pop();
      }
    }
    mb.use(0xb98a5e, M.WOOD).box(-X + 0.05, y0 - 0.02, -Z + 0.05, X - 0.05, y0, Z - 0.05, 'y');
    if (lod) return;
    for (let g = 0; g < 4; g++) {
      const W = g & 1 ? Z : X,
        D = g & 1 ? X : Z;
      mb.push().rotateY((g * PI) / 2);
      mb.use(0x74839b, M.PLAIN)
        .quad([-W, y0 - 0.1, D], [0, y0 - 0.1, D], [0, y0, D], [-W, y0 + lift, D])
        .quad([0, y0 - 0.1, D], [W, y0 - 0.1, D], [W, y0 + lift, D], [0, y0, D]);
      const m = Math.round((2 * W) / 0.36);
      for (let i = 1; i < m; i++) {
        const x = mix(-W, W, i / m),
          u = abs(x) / W,
          lim = g & 1 ? 1 - u : min(1, (1 - u) * (W / (W - rx))),
          k = 0.06,
          L = [];
        for (let j = 0; j <= 4; j++) {
          const t = (lim * 0.98 * j) / 4,
            e = f(t),
            li = lift * (1 - t) ** 3 * min(1, abs(x) / (g & 1 ? e[2] : e[0]));
          L.push([x, e[1] + li + 0.02, g & 1 ? e[0] : e[2]]);
        }
        mb.use(mixHex(TILE, 0xffffff, 0.08), M.PLAIN);
        for (let j = 0; j < 4; j++) {
          const p = L[j],
            q = L[j + 1];
          mb.quad([x - k, p[1], p[2]], [x, p[1] + 0.08, p[2]], [x, q[1] + 0.08, q[2]], [x - k, q[1], q[2]]).quad(
            [x, p[1] + 0.08, p[2]],
            [x + k, p[1], p[2]],
            [x + k, q[1], q[2]],
            [x, q[1] + 0.08, q[2]],
          );
        }
      }
      mb.pop();
    }
    for (const [u, v] of C) {
      const L = [];
      for (let j = 0; j <= 6; j++) {
        const t = j / 6,
          e = f(t);
        L.push([u * e[0], e[1] + lift * (1 - t) ** 3 + 0.07, v * e[2]]);
      }
      mb.use(0x55657f, M.PLAIN).tube(L, 0.12, 7);
    }
  };
  roof(14.72, 1.35, 17.05);
  mb.setSeed(39).use(0x55657f, M.PLAIN).box(-0.85, 17.0, -0.17, 0.85, 17.42, 0.17);
  if (!lod) {
    mb.use(0xeef0ee).box(-0.87, 17.16, -0.19, 0.87, 17.2, 0.19, 'xXyYzZ');
    for (const s of [-1, 1]) {
      mb.use(0x4f5f7a)
        .push()
        .translate(s * 0.88, 0, 0);
      plate(
        mb,
        [
          [-0.34, 16.8],
          [0.34, 16.8],
          [0.26, 17.3],
          [0.32, 17.75],
          [0, 18],
          [-0.32, 17.75],
          [-0.26, 17.3],
        ],
        0.16,
      );
      mb.pop();
    }
  } else mb.box(-1, 17, -0.2, -0.8, 17.9, 0.2).box(0.8, 17, -0.2, 1, 17.9, 0.2);
  // clock dial of the town, lattice windows
  for (let g = 0; g < 4; g += 2) {
    const zf = at(10)[1] + 0.09;
    mb.push().rotateY((g * PI) / 2);
    mb.setSeed(38).use(WOOD2, M.WOOD);
    mb.push()
      .translate(0, 9.95, zf)
      .rotateX(PI / 2);
    mb.cyl(0, -0.12, 0, 0.98, 0.26, lod ? 8 : 28);
    mb.use(0xf8f4e6, M.EMISSIVE, 30).cyl(0, 0.14, 0, 0.82, 0.05, lod ? 8 : 28);
    if (!lod) {
      mb.use(0x4b5a74, M.PLAIN);
      for (let i = 0; i < 12; i++) {
        const a2 = (i / 12) * TAU;
        mb.push()
          .rotateY(a2)
          .box(-0.03, 0.19, 0.62, 0.03, 0.215, i % 3 ? 0.72 : 0.76)
          .pop();
      }
      mb.push()
        .rotateY(PI + 0.52)
        .box(-0.045, 0.19, -0.1, 0.045, 0.235, 0.42)
        .pop()
        .push()
        .rotateY(PI - 1.05)
        .box(-0.03, 0.24, -0.12, 0.03, 0.27, 0.62)
        .pop()
        .cyl(0, 0.19, 0, 0.07, 0.1, 10);
    }
    mb.pop();
    mb.pop();
  }
  if (lod) return;
  for (let g = 0; g < 4; g++) {
    mb.push().rotateY((g * PI) / 2);
    const [p, q] = at(5.9),
      z = (g & 1 ? p : q) + 0.02;
    mb.setSeed(40)
      .use(0xf6dcae, M.EMISSIVE, 30)
      .box(-0.7, 5.4, z - 0.1, 0.7, 6.5, z + 0.1, 'Z');
    mb.use(WOOD, M.WOOD)
      .box(-0.82, 5.28, z - 0.2, 0.82, 5.4, z + 0.2, 'xXyYZ')
      .box(-0.82, 6.5, z - 0.2, 0.82, 6.62, z + 0.2, 'xXyYZ')
      .box(-0.82, 5.4, z - 0.2, -0.7, 6.5, z + 0.2, 'xXZ')
      .box(0.7, 5.4, z - 0.2, 0.82, 6.5, z + 0.2, 'xXZ');
    for (let i = 1; i < 6; i++)
      mb.box(-0.7 + i * 0.233 - 0.055, 5.4, z + 0.1, -0.7 + i * 0.233 + 0.055, 6.5, z + 0.16, 'xXZ');
    if (g & 1) {
      const z2 = at(9.8)[0] + 0.03;
      mb.use(0x6b5442, M.WOOD)
        .box(-0.5, 9.4, z2 - 0.1, 0.5, 10.3, z2 + 0.08, 'xXyYZ')
        .use(0xf6dcae, M.EMISSIVE, 30);
      for (let i = 0; i < 4; i++) mb.box(-0.42 + i * 0.22, 9.48, z2 + 0.08, -0.28 + i * 0.22, 10.22, z2 + 0.1, 'Z');
    }
    mb.pop();
  }
  // cross beams and braces of the passage, hanging lantern
  const [p, q] = at(2.6);
  mb.setSeed(41).use(WOOD2, M.WOOD);
  for (const s of [-1, 1]) {
    mb.box(s * p - 0.1, 2.5, -q, s * p + 0.1, 2.8, q, 'xXYyzZ');
    for (const v of [-1, 1])
      mb.beam([s * at(2.4)[0], 2.4, v * at(2.4)[1]], [s * at(3.5)[0] * 0.62, 3.5, v * at(3.5)[1]], 0.16, 0.2, false);
  }
  mb.use(0xe0564a, M.EMISSIVE, 60)
    .cyl(0, 2.55, 0, 0.3, 0.66, 12, { r1: 0.3, capBottom: true })
    .use(0x4a3c34, M.PLAIN)
    .cyl(0, 3.21, 0, 0.2, 0.08, 10)
    .cyl(0, 2.49, 0, 0.2, 0.06, 10, { capBottom: true })
    .cyl(0, 3.29, 0, 0.02, 0.6, 4);
}

function stoneLantern(mb, x, z, y = 0) {
  mb.setSeed(60)
    .use(0xcfd3cc, M.STONE)
    .cyl(x, y, z, 0.42, 0.2, 6)
    .cyl(x, y + 0.2, z, 0.16, 0.85, 8, { r1: 0.13, cap: false })
    .cyl(x, y + 1.05, z, 0.2, 0.16, 6, { r1: 0.36, capBottom: true })
    .use(0xfff0c8, M.EMISSIVE, 50)
    .cyl(x, y + 1.21, z, 0.24, 0.34, 6, { cap: false })
    .use(0xbfc5bf, M.STONE)
    .cyl(x, y + 1.55, z, 0.56, 0.32, 6, { r1: 0.12, capBottom: true })
    .sphere(x, y + 1.95, z, 0.12, 6, 4);
  if (mb.light) halo(mb.light, x, y + 1.38, z, 1.5, 0xffc880, 0.5);
}

export default {
  build(mb, lod, rng, { out }) {
    mb.light = lod ? null : out.mesh('glow');
    mb.fineTrees = true;
    mb.setSeed(1)
      .use(0xc9ccc6, M.STONE)
      .box(-20, -2, -20, 20, 0, 20, 'xXzZ')
      .use(0xe3dac8, M.PAVING)
      .box(-20, -2, -20, 20, 0, 20, 'Y');
    const S = [
      [-19.55, -12.1, { hex: INK, seed: 100, cloth: 0x4f77b8, slot: 98, kind: 0, h2: 3.5, rise: 2.7 }],
      [-11.45, -3.95, { hex: 0xf1ece0, seed: 110, cloth: 0xc8705a, slot: 102, kind: 1, h2: 3.1, rise: 2.4 }],
      [3.95, 12.0, { hex: 0x66758e, seed: 120, cloth: 0x5f9a72, slot: 107, kind: 2, h2: 3.6, rise: 2.9 }],
      [12.65, 19.55, { hex: 0xe9d3a6, seed: 130, cloth: 0x8a6bb0, slot: 103, kind: 0, h2: 3.0, rise: 2.35 }],
    ];
    S.forEach(([a, b, o], i) => {
      mb.push().translate(0, 0, 18.1);
      shop(mb, a, b, i & 1 ? 9 : 10.2, o, lod, rng.fork(i));
      mb.pop();
    });
    mb.push().translate(0, 0, 13.4);
    tower(mb, lod, rng.fork('tower'));
    mb.pop();
    if (!lod) {
      halo(mb.light, 0, 13.6, 13.4, 4.2, 0xffc27a, 0.42);
      halo(mb.light, 0, 2.85, 13.4, 2.4, 0xff9a72, 0.5);
      pool(mb.light, 0, 0.1, 13.4, 3.6, 0xffb27a, 0.35);
      for (const x of [-15.8, -7.7, 8, 16.1]) pool(mb.light, x, 0.12, 18.2, 3.6, 0xffcf90, 0.4);
    }
    // store house with namako walls (west), ridge along z
    mb.push()
      .translate(-14.6, 0, -5.2)
      .rotateY(PI / 2);
    {
      const w = 5.6,
        d = 3.6,
        y = 5.2,
        seed = 150;
      mb.setSeed(seed)
        .use(STONE, M.STONE)
        .box(-w - 0.1, 0, -d - 0.1, w + 0.1, 0.4, d + 0.1);
      mb.use(0xf6f3ea, M.PLASTER).box(-w, 0.4, -d, w, y, d, 'xXzZ');
      for (const s of [-1, 1])
        s > 0 ? mb.tri([w, y, d], [w, y, -d], [w, y + 2.3, 0]) : mb.tri([-w, y, -d], [-w, y, d], [-w, y + 2.3, 0]);
      tiled(mb, -w, w, -d, d, y, 2.35, lod, { over: 0.6, ox: 0.35, seed: seed + 2 });
      for (let g = 0; g < 4; g++) {
        const W = g & 1 ? d : w,
          D = g & 1 ? w : d;
        mb.push()
          .rotateY((g * PI) / 2)
          .translate(0, 0, D);
        mb.setSeed(seed + 5);
        if (g === 0) {
          namako(mb, -W, -1.5, 0.45, 2.2, lod);
          namako(mb, 1.5, W, 0.45, 2.2, lod);
          mb.use(0x6b5442, M.WOOD)
            .box(-1.2, 0.4, 0, 1.2, 2.7, 0.08, 'xXYZ')
            .use(WHITE, M.PLASTER)
            .box(-1.5, 0.4, 0, -1.2, 3.0, 0.22, 'xXZY')
            .box(1.2, 0.4, 0, 1.5, 3.0, 0.22, 'xXZY')
            .box(-1.2, 2.7, 0, 1.2, 3.0, 0.22, 'yYZ');
          if (!lod) {
            mb.use(0xb9c6d1, M.PLAIN).box(-0.1, 1.4, 0.08, 0.1, 1.6, 0.14);
            mb.push().translate(0, 0, 0);
            hisashi(mb, -2, 2, 3.75, 1.1, 0.4, 0, seed + 7);
            mb.pop();
            for (const x of [-3.4, 3.4]) kuraWindow(mb, x, 3.0, 0xf6f3ea);
          }
        } else {
          namako(mb, -W + 0.12, W - 0.12, 0.45, 2.2, lod);
          if (!lod && g & 1) kuraWindow(mb, 0, 3.6, 0xf6f3ea);
          if (!lod && g === 2) for (const x of [-3, 3]) kuraWindow(mb, x, 3.1, 0xf6f3ea);
        }
        mb.pop();
      }
    }
    mb.pop();
    // tea house (east): one storey, engawa towards the court
    mb.push()
      .translate(14.7, 0, 0.6)
      .rotateY(-PI / 2);
    {
      const w = 5.0,
        d = 3.9,
        seed = 170;
      mb.setSeed(seed)
        .use(0xe2cda6, M.PLASTER)
        .box(-w, 0.55, -d, w, 3.0, d - 1.3, 'xXz');
      mb.facade(-w, d - 1.3, w, d - 1.3, 0.55, 3.0, M.WOOD_LATTICE, 1.6, 2.5, 0xe9d3a6);
      for (const s of [-1, 1])
        s > 0 ? mb.tri([w, 3, d], [w, 3, -d], [w, 5, 0]) : mb.tri([-w, 3, -d], [-w, 3, d], [-w, 5, 0]);
      mb.use(WOOD2, M.WOOD).box(-w - 0.1, 0.35, -d - 0.1, w + 0.1, 0.55, d + 0.1, 'xXYyzZ');
      tiled(mb, -w, w, -d, d, 3.0, 2.05, lod, { over: 0.75, ox: 0.5, ridge: 0.35, seed: seed + 2 });
      mb.use(WOOD, M.WOOD);
      for (const x of [-w + 0.1, -1.7, 1.7, w - 0.1]) {
        mb.cbox(x, 0.55, d - 0.1, 0.16, 2.35, 0.16, 'xXzZ');
        if (!lod)
          mb.use(STONE, M.STONE)
            .cbox(x, 0, d - 0.1, 0.4, 0.35, 0.4, 'xXzZ')
            .use(WOOD, M.WOOD)
            .cbox(x, 0, -d + 0.2, 0.3, 0.35, 0.3, 'xXzZ');
      }
      mb.box(-w, 2.72, d - 0.2, w, 2.9, d, 'xXyzZ');
      if (!lod) {
        mb.push().translate(0, 0, d - 0.1);
        noren(mb, -1.5, 1.5, 2.6, 0.6, 0x5f9a72);
        mb.pop();
        for (const x of [-3.3, 3.3]) {
          mb.use(0xd8574a, M.PLAIN)
            .box(x - 0.9, 0.28, d + 1.0, x + 0.9, 0.36, d + 1.7, 'xXYyzZ')
            .use(WOOD, M.WOOD);
          for (const u of [-0.75, 0.75]) mb.cbox(x + u, 0, d + 1.35, 0.08, 0.28, 0.5, 'xXzZ');
          person(mb, x - 0.35, 0.02, d + 1.3, 0.2, rng, true);
          if (x > 0) person(mb, x + 0.4, 0.02, d + 1.3, -0.3, rng, true);
          mb.use(0xe8dcc6, M.WOOD).cyl(x, 0.44, d + 1.75, 0.03, 2.1, 6, { cap: false });
          mb.use(0xd8574a, M.PLAIN)
            .cyl(x, 2.3, d + 1.75, 1.35, 0.5, 16, { r1: 0.03, cap: false })
            .use(0xe9a08c)
            .cyl(x, 2.29, d + 1.75, 1.35, 0.01, 16, { cap: false, capBottom: true });
          mb.cyl(x, 0, d + 1.82, 0.13, 0.5, 8);
        }
        mb.sign('h', 4, 0, 3.2, d + 0.72 + 0.12, 2.0);
      }
    }
    mb.pop();
    // shrine at the end of the axis
    mb.setSeed(190)
      .use(STONE, M.STONE)
      .box(-2.6, 0, -18.9, 2.6, 0.6, -14.2)
      .box(-1.2, 0, -14.2, 1.2, 0.4, -13.8, 'xXYZ')
      .box(-1.2, 0, -13.8, 1.2, 0.2, -13.4, 'xXYZ');
    mb.use(0xb5614c, M.PLAIN).box(-1.2, 0.6, -18, 1.2, 2.7, -16.1, 'xXzZ');
    mb.push()
      .translate(0, 0, -17.05)
      .rotateY(PI / 2);
    mb.use(0xd98b66, M.WOOD);
    mb.tri([0.95, 2.7, 1.2], [0.95, 2.7, -1.2], [0.95, 3.9, 0]).tri(
      [-0.95, 2.7, -1.2],
      [-0.95, 2.7, 1.2],
      [-0.95, 3.9, 0],
    );
    tiled(mb, -0.95, 0.95, -1.2, 1.2, 2.7, 1.2, lod, { over: 0.5, ox: 0.75, ridge: 0.22, hex: 0x4f6a72, seed: 192 });
    mb.pop();
    const torii = (z, w, h) => {
      mb.setSeed(195).use(0xe5522f, M.PLAIN);
      for (const s of [-1, 1])
        mb.tube(
          [
            [s * (w + 0.14), 0, z],
            [s * w, h + 0.16, z],
          ],
          0.15,
          lod ? 5 : 10,
        );
      mb.box(-w - 0.45, h * 0.78, z - 0.09, w + 0.45, h * 0.78 + 0.24, z + 0.09, 'xXYyzZ');
      const L = lod ? 2 : 8;
      for (let i = 0; i < L; i++) {
        const f = (t) => {
          const x = mix(-w - 0.8, w + 0.8, t);
          return [x, h + 0.12 + 0.22 * (x / (w + 0.8)) ** 2, z];
        };
        mb.use(0xe5522f).beam(f(i / L), f((i + 1) / L), 0.26, 0.24, i === 0 || i === L - 1);
        const u = f(i / L),
          v = f((i + 1) / L);
        u[1] += 0.18;
        v[1] += 0.18;
        mb.use(0x4b5a74).beam(u, v, 0.36, 0.12, i === 0 || i === L - 1);
      }
      if (!lod) mb.use(0x4b5a74).box(-0.22, h * 0.78 + 0.24, z - 0.06, 0.22, h + 0.02, z + 0.1, 'xXzZ');
    };
    torii(-7.2, 1.7, 3.4);
    // stone path of the axis
    const g = rng.fork('garden'),
      beds = [
        [
          [-9.6, -19],
          [-3.4, -19],
          [-3.4, -10],
          [-6.4, -8.4],
          [-9.6, -9.6],
        ],
        [
          [3.4, -19],
          [18.9, -19],
          [18.9, -6.6],
          [9.2, -6.6],
          [5.6, -9.4],
          [3.4, -10.4],
        ],
        [
          [-9.4, -6.8],
          [-5.6, -5.2],
          [-5.2, 0.8],
          [-9.4, 1.8],
        ],
      ];
    mb.setSeed(200);
    if (!lod)
      for (let i = 0; i < 26; i++) {
        const z = 18.6 - i * 1.22;
        if (z < -12.8) break;
        mb.use(i & 1 ? 0xc9ccc6 : 0xd6d6cc, M.STONE)
          .box(-1.55, 0, z - 1.12, -0.03, 0.035, z, 'xXYzZ')
          .box(0.03, 0, z - 1.12, 1.55, 0.035, z, 'xXYzZ');
      }
    else patch(mb, rect(-1.55, -13, 1.55, 18.6), 0.1, 0xd0d1c9, M.STONE);
    for (const b of beds) lod ? patch(mb, b, 0.1, 0x9cc878, M.GRASS) : bed(mb, b, 0, 0.18, 0x9cc878);
    for (const [x, z, h, k] of [
      [-6.6, -14.5, 10, 'round'],
      [14.5, -13.2, 7.5, 'sakura'],
      [7.4, -14.6, 6.5, 'pine'],
      [-7.6, -2.2, 5.2, 'sakura'],
      [18, -8.4, 5, 'pine'],
      [10.6, -17.4, 6.5, 'round'],
    ])
      tree(out, mb, x, lod ? 0 : 0.18, z, h, g, lod, k);
    // garden wall with tiled coping, back and sides
    const wall = (x0, z0, x1, z1) => {
      const L = hypot(x1 - x0, z1 - z0),
        yw = atan2(-(z1 - z0), x1 - x0);
      mb.push()
        .translate((x0 + x1) / 2, 0, (z0 + z1) / 2)
        .rotateY(yw)
        .setSeed(210);
      mb.use(STONE, M.STONE).box(-L / 2, 0, -0.2, L / 2, 0.45, 0.2);
      mb.use(0xf1ece0, M.PLASTER).box(-L / 2, 0.45, -0.13, L / 2, 1.95, 0.13, 'xXzZ');
      mb.setSeed(212)
        .use(0x66768f, M.PLAIN)
        .quad([-L / 2, 1.95, 0.42], [L / 2, 1.95, 0.42], [L / 2, 2.25, 0], [-L / 2, 2.25, 0])
        .quad([L / 2, 1.95, -0.42], [-L / 2, 1.95, -0.42], [-L / 2, 2.25, 0], [L / 2, 2.25, 0]);
      mb.use(0x74839b, M.PLAIN)
        .quad([-L / 2, 1.95, -0.42], [L / 2, 1.95, -0.42], [L / 2, 1.95, 0.42], [-L / 2, 1.95, 0.42])
        .box(-L / 2, 2.12, -0.17, L / 2, 2.42, 0.17)
        .tri([L / 2, 1.95, 0.42], [L / 2, 1.95, -0.42], [L / 2, 2.25, 0])
        .tri([-L / 2, 1.95, -0.42], [-L / 2, 1.95, 0.42], [-L / 2, 2.25, 0]);
      mb.pop();
    };
    wall(-19.1, -19.5, 19.1, -19.5);
    wall(-19.5, -19.05, -19.5, 7.4);
    wall(19.5, 7.4, 19.5, -19.05);
    if (lod) return;
    for (let i = 0; i < 22; i++) {
      const b = beds[i % 3],
        c = b.reduce((s, p) => [s[0] + p[0] / b.length, s[1] + p[1] / b.length], [0, 0]),
        e = b[Math.floor(i / 3) % b.length],
        n = b[(Math.floor(i / 3) + 1) % b.length],
        t = i < 15 ? 0.25 : 0.72;
      shrub(mb, mix(mix(e[0], n[0], t), c[0], 0.16), 0.18, mix(mix(e[1], n[1], t), c[1], 0.16), g.f(0.35, 0.6), g);
    }
    for (const s of [-1, 1]) {
      stoneLantern(mb, s * 2.5, -8.8);
      stoneLantern(mb, s * 2.05, -14.9, 0.6);
      lamp(mb, s * 3.1, 19.2, 0, 3.4, 0x6f7f94);
    }
    mb.setSeed(191).use(0xf6dcae, M.EMISSIVE, 40).box(-0.75, 0.9, -16.1, 0.75, 2.2, -16.05, 'Z').use(0xb98a5e, M.WOOD);
    for (let i = 0; i < 7; i++) mb.box(-0.72 + i * 0.22, 0.9, -16.05, -0.65 + i * 0.22, 2.2, -15.98, 'xXZ');
    mb.box(-0.7, 0.6, -15.7, 0.7, 1.25, -15.1);
    mb.use(0xe9dcc2).tube(
      [
        [-1.2, 2.55, -15.95],
        [-0.6, 2.35, -15.9],
        [0, 2.3, -15.9],
        [0.6, 2.35, -15.9],
        [1.2, 2.55, -15.95],
      ],
      0.09,
      6,
    );
    // well with roof, barrels, rack of prayer tablets, bicycles' stand, notice board
    mb.setSeed(220)
      .use(0xc3c8c2, M.STONE)
      .cyl(6.6, 0, 3.6, 0.85, 0.8, 14, { cap: false })
      .cyl(6.6, 0.8, 3.6, 0.95, 0.12, 14, { capBottom: true })
      .use(0x55708f, M.PLAIN)
      .cyl(6.6, 0.92, 3.6, 0.7, 0.015, 14);
    mb.use(WOOD, M.WOOD);
    for (const s of [-1, 1]) mb.cbox(6.6 + s * 1.05, 0, 3.6, 0.14, 2.3, 0.14, 'xXzZ');
    mb.box(5.4, 2.1, 3.52, 7.8, 2.24, 3.68, 'xXYyzZ');
    mb.push().translate(6.6, 0, 3.6);
    tiled(mb, -1.15, 1.15, -0.55, 0.55, 2.35, 0.5, 0, { over: 0.35, ox: 0.2, ridge: 0.14, seed: 222 });
    mb.pop();
    mb.use(0xe9dcc2).cyl(6.6, 1.2, 3.6, 0.02, 0.95, 4);
    mb.use(WOOD2, M.WOOD).cyl(6.6, 0.95, 3.6, 0.18, 0.3, 10, { r1: 0.22 });
    for (const [x, z, y] of [
      [-10.4, -9.9, 0],
      [-11.3, -9.9, 0],
      [-10.85, -9.9, 0.78],
    ]) {
      mb.setSeed(230)
        .use(0xe6cfa0, M.WOOD)
        .cyl(x, y, z + 0.0, 0.4, 0.78, 14, { r1: 0.43 })
        .use(0xc8503c, M.PLAIN)
        .cyl(x, y + 0.28, z, 0.435, 0.2, 14, { r1: 0.44, cap: false });
    }
    mb.setSeed(231).use(WOOD, M.WOOD).cbox(-4.6, 0, 2.6, 0.12, 2, 0.12).cbox(-2.8, 0, 2.6, 0.12, 2, 0.12);
    mb.box(-4.75, 0.8, 2.56, -2.65, 1.8, 2.64, 'xXYyzZ');
    for (let i = 0; i < 3; i++)
      mb.use([0xf4f1ea, 0xf6e6b8, 0xe3e8ec][i], M.PLAIN).box(
        -4.45 + i * 0.6,
        0.95,
        2.66,
        -4.0 + i * 0.6,
        1.65,
        2.68,
        'xXyYZ',
      );
    mb.push().translate(-3.7, 0, 2.6);
    hisashi(mb, -1.2, 1.2, 2.25, 0.5, 0.18, 0, 233);
    mb.pop();
    bench(mb, -3.0, -4.6, PI / 2);
    bench(mb, 3.0, -4.6, -PI / 2);
    planter(mb, 0 - 3.2, 0, 7.4, 1.2, g, 0, 0.5, 0.45, 0x9a7a5c);
    planter(mb, 3.2, 0, 7.4, 1.2, g, 0, 0.5, 0.45, 0x9a7a5c);
    for (const [x, z, a] of [
      [-15, 19.5, 0.4],
      [-14.3, 19.4, -0.6],
      [-7, 19.55, PI],
      [-0.9, 18.9, 0.2],
      [0.5, 19.2, PI],
      [7.2, 19.5, 2.9],
      [8, 19.45, 3.4],
      [15.2, 19.5, 1.8],
      [0.8, 11.6, PI],
      [-0.9, 9.5, 0],
      [-2.2, 5.6, 1],
      [2.4, 1.4, -2],
      [1.7, 0.9, 1],
      [-0.6, -5.2, PI],
      [0.5, -10.6, PI],
      [0, -14.65, PI],
      [-10.2, -3.2, -1.2],
      [8.2, 5, 2],
    ])
      person(mb, x, z < -14 ? 0.6 : abs(x) < 1.55 && z > -12.8 ? 0.035 : 0, z, a, g);
  },
};
