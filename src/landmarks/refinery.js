// 油津炼油厂: crude tanks, distillation, catalytic cracker, reformer, gas plant, LPG spheres, cooling towers, flare, tanker berth.
// +z is the sea front, -z the town side with gate, offices and truck loading. Flow runs west (crude) to east (gas, flare).
import { M } from '../../core/matids.js';
import { gardenTree, hedge } from '../../core/plantkit.js';
import {
  C,
  prepare,
  ground,
  paint,
  pipe,
  rail,
  rectRail,
  ring,
  ladder,
  stairTower,
  lattice,
  drum,
  pump,
  lamp,
  spark,
  tank,
  door,
  fence,
  letters,
  curveText,
  safety,
  clutter,
  farTree,
  block,
  mast,
  glim,
  tubeLight,
  flood,
  glowRing,
} from './power_station.js';
const PI = Math.PI,
  TAU = PI * 2,
  { cos, sin, hypot, min, max, abs, round } = Math;
const PIPES = [C.silver, C.steel, C.yellow, C.silver, C.green, 0xe9a35f, C.silver, C.teal, C.deep, C.silver, 0xd97a6a];

/** Distillation column: skirt, insulated shell with hoops, partial platforms linked by ladders, overhead line, side draws. */
function column(
  mb,
  x,
  z,
  r,
  h,
  T,
  { lod = 0, hex = C.silver, band = null, y = 0.15, taper = null, over = 0, spread = 8.5, n = null } = {},
) {
  const seg = lod ? 5 : r > 2.5 ? 22 : 14,
    sk = 3.2 + r * 0.5,
    a0 = over + PI * 0.62; // platforms stay clear of the overhead line at angle `over`
  const P = taper
      ? [
          [r, sk, h * taper[0]],
          [taper[1], h * (taper[0] + 0.07), h],
        ]
      : [[r, sk, h]],
    R = (Y) => (taper && Y > h * (taper[0] + 0.035) ? taper[1] : r);
  if (lod) {
    mb.use(hex);
    if (taper)
      mb.cyl(x, 0, z, r, P[0][2], seg, { cap: false })
        .cyl(x, P[0][2], z, r, P[1][1] - P[0][2], seg, { r1: taper[1], cap: false })
        .cyl(x, P[1][1], z, taper[1], h - P[1][1], seg, { cap: false })
        .cyl(x, h, z, taper[1], taper[1] * 0.5, seg, { r1: 0.2 });
    else mb.cyl(x, 0, z, r * 1.04, h, seg, { cap: false }).cyl(x, h, z, r, r * 0.5, seg, { r1: 0.2, cap: false });
    if (h > 33) glim(mb, x, h - 0.6, z, r * 1.5 + 1.2);
    if (h > 43) glim(mb, x, h * 0.55, z, r * 1.5 + 1.2);
    return;
  }
  mb.use(C.conc, M.CONCRETE).cyl(x, 0, z, r + 1.1, 0.9, 8);
  mb.use(0xa9b6c1).cyl(x, 0.9, z, r + 0.25, sk - 0.9, seg, { r1: r, cap: false });
  door(mb, x + cos(a0) * (r + 0.1), 0.9, z - sin(a0) * (r + 0.1), 0.8, 1.6, a0 + PI / 2, C.dark, M.PLAIN);
  for (const [q, s, t] of P) {
    mb.use(hex, M.METAL_PANEL).cyl(x, s, z, q, t - s, seg, { cap: false });
    mb.use(C.steel);
    for (let Y = s + 2.4; Y < t - 1; Y += 4.8) mb.cyl(x, Y, z, q + 0.07, 0.22, seg, { cap: false });
  }
  if (taper) mb.use(hex).cyl(x, P[0][2], z, r, P[1][1] - P[0][2], seg, { r1: taper[1], cap: false });
  const rt = taper ? taper[1] : r;
  mb.use(hex).push().translate(x, h, z).sphere(0, 0, 0, rt, seg, 4, { half: true, sy: 0.5 }).pop();
  if (band) mb.use(band).cyl(x, h * 0.8, z, R(h * 0.8) + 0.1, h * 0.05, seg, { cap: true, capBottom: true });
  const k = n ?? max(2, round((h - 9) / spread)),
    lv = [];
  for (let i = 1; i <= k; i++) lv.push(sk + ((h - 1.2 - sk) * i) / k);
  let last = y;
  lv.forEach((Y, i) => {
    // alternate sides, ladder from the platform below
    const q = R(Y),
      c = a0 + (i & 1 ? 1.15 : 0),
      w = i === k - 1 ? TAU : PI * 0.95,
      top = i === k - 1;
    ring(mb, x, Y, z, q + 0.02, q + 1.5, top ? 12 : 7, c, c + w);
    const la = c + (i & 1 ? 0.25 : w === TAU ? 0.4 : w - 0.3);
    ladder(mb, x + cos(la) * (R(last) + 0.05), z - sin(la) * (R(last) + 0.05), last, Y, la + PI / 2);
    last = Y;
    glowRing(mb, x, Y - 0.75, z, q, seg);
    spark(mb, x + cos(c + 0.5) * (q + 1.3), Y + 2, z - sin(c + 0.5) * (q + 1.3), 0.4);
    mb.use(C.steel).beam(
      [x + cos(c + 0.5) * (q + 1.3), Y, z - sin(c + 0.5) * (q + 1.3)],
      [x + cos(c + 0.5) * (q + 1.3), Y + 2, z - sin(c + 0.5) * (q + 1.3)],
      0.06,
      0.06,
      false,
    );
    if (i % 2 === 0) spark(mb, x + cos(c + 2.4) * (q + 1.3), Y - 0.8, z - sin(c + 2.4) * (q + 1.3), 0.4);
    mb.push()
      .translate(x, Y + 0.9, z)
      .rotateY(c + 0.9 + PI / 2)
      .translate(0, 0, q)
      .rotateX(PI / 2)
      .use(C.steel)
      .cyl(0, -0.1, 0, 0.42, 0.4, 10)
      .pop();
  });
  const ox = cos(over),
    oz = -sin(over),
    or = r * 0.24 + 0.12,
    e = r + or + 0.55;
  pipe(
    mb,
    [
      [x, h + rt * 0.3, z],
      [x, h + rt * 0.5 + 1.3, z],
      [x + ox * e, h + rt * 0.5 + 1.3, z + oz * e],
      [x + ox * e, 7, z + oz * e],
    ],
    or,
    C.silver,
    8,
  );
  for (let Y = 12; Y < h - 3; Y += 9)
    mb.use(C.steel).beam(
      [x + ox * (R(Y) - 0.1), Y, z + oz * (R(Y) - 0.1)],
      [x + ox * e, Y, z + oz * e],
      0.2,
      0.3,
      false,
    );
  for (let i = 0; i < 3; i++) {
    const a = over + (i - 1) * 0.42 + (i > 0 ? 0.25 : -0.15),
      Y = h * (0.25 + 0.2 * i),
      g = R(Y) + 0.55,
      c = PIPES[T.i(2, 10)];
    pipe(
      mb,
      [
        [x + cos(a) * (R(Y) - 0.1), Y, z - sin(a) * (R(Y) - 0.1)],
        [x + cos(a) * g, Y, z - sin(a) * g],
        [x + cos(a) * g, 6.4 + i * 0.1, z - sin(a) * g],
      ],
      0.16 + 0.05 * i,
      c,
      6,
    );
  }
}
/** Pipe rack along x (axis 'x') or z: portals, tiers full of pipes, drops. */
function rack(mb, axis, f, a, b, T, { lod = 0, w = 8, tiers = [5.6, 8.6, 11.6], step = 8, n = 9 } = {}) {
  mb.push();
  if (axis === 'z') {
    mb.translate(f, 0, 0).rotateY(-PI / 2);
  } else mb.translate(0, 0, f);
  const top = tiers[tiers.length - 1]; // local x runs along the rack
  if (lod) {
    mb.use(C.frame);
    for (let x = a; x <= b; x += step * 6) for (const s of [-1, 1]) mb.cbox(x, 0, s * w * 0.42, 0.8, top, 0.8, 'xXzZ');
    [C.silver, 0xd9c08a, C.steel].forEach((c, i) => {
      if (tiers[i]) mb.use(c).box(a, tiers[i], -w / 2 + 0.6, b, tiers[i] + 0.9, w / 2 - 0.6, 'xXYyzZ');
    });
    for (let x = a + 16; x < b; x += 44) glim(mb, x, top + 2.4, 0, 2.6);
    mb.pop();
    return;
  }
  const m = round((b - a) / step),
    st = (b - a) / m;
  for (let i = 0; i <= m; i++) {
    const x = a + i * st;
    mb.use(C.frame);
    for (const s of [-1, 1]) {
      mb.cbox(x, 0.5, s * w * 0.45, 0.4, top + 0.1, 0.4, 'xXYzZ');
      mb.use(C.conc, M.CONCRETE)
        .cbox(x, 0, s * w * 0.45, 0.9, 0.62, 0.9)
        .use(C.frame);
      if (i < m && i % 3 === 1) {
        mb.beam([x, 0.8, s * w * 0.45], [x + st, tiers[0], s * w * 0.45], 0.2, 0.2, false);
        mb.beam([x + st, 0.8, s * w * 0.45], [x, tiers[0], s * w * 0.45], 0.16, 0.16, false);
      }
    }
    for (const y of tiers) mb.box(x - 0.17, y, -w * 0.5, x + 0.17, y + 0.36, w * 0.5, 'xXYyzZ');
    if (i % 2) for (const s of [-1, 1]) spark(mb, x + 0.5, tiers[0] - 0.9, s * w * 0.4, 0.34);
    if (i < m) for (const y of tiers) tubeLight(mb, x + st / 2, y - 0.3, ((i & 1) - 0.5) * w * 0.8, 3);
  }
  for (const s of [-1, 1])
    for (const y of tiers)
      mb.use(C.frame).box(a + 0.2, y - 0.02, s * w * 0.45 - 0.12, b - 0.2, y + 0.3, s * w * 0.45 + 0.12, 'yzZ');
  tiers.forEach((y, t) => {
    let z = -w * 0.41,
      i = 0;
    while (z < w * 0.41 && i < n + 3) {
      const r = T.pick([0.12, 0.16, 0.2, 0.26, 0.34, 0.4]),
        c = PIPES[T.i(0, 10)];
      z += r;
      if (z + r > w * 0.42) break;
      const p0 = a - T.f(0, 1.5),
        p1 = b + T.f(0, 1.5),
        Y = y + 0.38 + r;
      const pts = [
        [p0, Y, z],
        [p1, Y, z],
      ];
      if (T.chance(0.3) && t < 2) {
        const q = T.f(a + 12, b - 12);
        pts.splice(1, 0, [q - 3, Y, z], [q - 3, Y + 1.1, z], [q + 3, Y + 1.1, z], [q + 3, Y, z]);
      }
      pipe(mb, pts, r, c, r > 0.25 ? 9 : 6);
      z += r + T.f(0.08, 0.2);
      i++;
    }
  });
  mb.pop();
}
/** Bank of air coolers on top of a rack, from x0 to x1. */
function airCoolers(mb, x0, x1, z, y, lod, w = 8) {
  if (lod) {
    mb.use(C.pale).box(x0, y, z - w / 2, x1, y + 2.4, z + w / 2, 'xXYyzZ');
    return;
  }
  const n = round((x1 - x0) / 6.4),
    s = (x1 - x0) / n;
  for (let i = 0; i < n; i++) {
    const a = x0 + i * s + 0.2,
      b = a + s - 0.4,
      c = (a + b) / 2;
    mb.use(C.frame);
    for (const q of [a + 0.3, b - 0.3])
      for (const e of [-1, 1]) mb.cbox(q, y, z + e * (w / 2 - 0.4), 0.24, 1.7, 0.24, 'xXzZ');
    mb.use(C.pale, M.METAL_PANEL).box(a, y + 1.7, z - w / 2, b, y + 2.9, z + w / 2, 'xXYyzZ');
    for (const e of [-1, 1]) {
      mb.use(C.steel).cyl(c, y + 2.9, z + e * w * 0.24, 1.6, 0.55, 14, { cap: false });
      mb.use(0x7c8b9b).cyl(c, y + 2.9, z + e * w * 0.24, 1.55, 0.2, 14);
      mb.use(C.white).cyl(c, y + 3.1, z + e * w * 0.24, 0.35, 0.3, 8);
    }
  }
  mb.use(0xaebbc6).box(x0, y + 1.5, z + w / 2, x1, y + 1.66, z + w / 2 + 1.1, 'xXYyZ');
  rail(mb, [
    [x0 + 0.1, y + 1.66, z + w / 2 + 1],
    [x1 - 0.1, y + 1.66, z + w / 2 + 1],
  ]);
}
/** Box furnace on legs with convection section and stack. */
function heater(mb, x, z, w, d, h, sh, { lod = 0, hex = 0xc7d2da, sr = 1.5 } = {}) {
  const x0 = x - w / 2,
    x1 = x + w / 2,
    z0 = z - d / 2,
    z1 = z + d / 2,
    f = 3.2,
    t = f + h,
    H = t + 3.4,
    cw = w * 0.22;
  const bands = (a, b) => {
    const n = 3 + (lod ? 0 : 2);
    for (let i = 0; i < n; i++)
      mb.use(i & 1 ? C.bandW : C.red).cyl(x, a + ((b - a) * i) / n, z, sr, (b - a) / n, lod ? 4 : 18, { cap: false });
  };
  mb.use(hex, M.METAL_PANEL).box(x0, f, z0, x1, t, z1, 'xXyzZ');
  mb.quad([x0, t, z1], [x1, t, z1], [x + cw, H, z1], [x - cw, H, z1]);
  mb.quad([x1, t, z0], [x0, t, z0], [x - cw, H, z0], [x + cw, H, z0]);
  mb.quad([x1, t, z1], [x1, t, z0], [x + cw, H, z0], [x + cw, H, z1]);
  mb.quad([x0, t, z0], [x0, t, z1], [x - cw, H, z1], [x - cw, H, z0]);
  mb.box(x - cw, H, z0, x + cw, H + 5, z1, 'xXYzZ');
  const m = H + 5 + (sh - H - 5) * 0.45;
  mb.use(C.steel).cyl(x, H + 5, z, sr * 1.5, 1.6, lod ? 4 : 18, { r1: sr, cap: false });
  mb.use(C.silver).cyl(x, H + 6.6, z, sr, m - H - 6.6, lod ? 4 : 18, { cap: false });
  bands(m, sh);
  if (lod) {
    for (const a of [x0 + 1, x1 - 1]) mb.use(C.frame).cbox(a, 0, z, 1, f, d * 0.9, 'xXzZ');
    return;
  }
  mb.use(C.dark).cyl(x, sh - 0.4, z, sr - 0.06, 0.2, 18);
  mb.use(C.frame);
  const nx = max(2, round(w / 4)),
    nz = max(2, round(d / 4));
  for (let i = 0; i <= nx; i++)
    for (let j = 0; j <= nz; j++)
      if (i % nx === 0 || j % nz === 0) {
        const a = x0 + 0.25 + ((w - 0.5) * i) / nx,
          b = z0 + 0.25 + ((d - 0.5) * j) / nz;
        mb.cbox(a, 0.1, b, 0.4, f - 0.1, 0.4, 'xXzZ');
      }
  for (let i = 0; i <= nx; i++) {
    const a = x0 + 0.2 + ((w - 0.4) * i) / nx;
    mb.box(a - 0.14, f + 0.1, z1, a + 0.14, t, z1 + 0.22, 'xXYyZ').box(
      a - 0.14,
      f + 0.1,
      z0 - 0.22,
      a + 0.14,
      t,
      z0,
      'xXYyz',
    );
  }
  for (let j = 1; j < nz; j++) {
    const b = z0 + (d * j) / nz;
    mb.box(x1, f + 0.1, b - 0.14, x1 + 0.22, t, b + 0.14, 'XYyzZ').box(
      x0 - 0.22,
      f + 0.1,
      b - 0.14,
      x0,
      t,
      b + 0.14,
      'xYyzZ',
    );
  }
  for (let i = 0; i < nx; i++)
    for (const s of [-1, 1]) {
      const a = x0 + (w * (i + 0.5)) / nx;
      mb.use(C.deep).cyl(a, f - 1, z + s * d * 0.25, 0.4, 0.98, 8, { cap: false, capBottom: true });
      mb.use(0xffb066, M.EMISSIVE, 90).box(
        a - 0.25,
        f + 1.6,
        z + (s * d) / 2,
        a + 0.25,
        f + 2.3,
        z + s * (d / 2 + 0.06),
        s > 0 ? 'Z' : 'z',
      );
    }
  const Y = t - 0.2;
  mb.use(0xaebbc6)
    .box(x0 - 1.2, Y - 0.16, z0 - 1.2, x1 + 1.2, Y, z0 - 0.0, 'xXYyz')
    .box(x0 - 1.2, Y - 0.16, z1, x1 + 1.2, Y, z1 + 1.2, 'xXYyZ');
  rail(mb, [
    [x0 - 1.1, Y, z1 + 1.1],
    [x1 + 1.1, Y, z1 + 1.1],
  ]);
  rail(mb, [
    [x0 - 1.1, Y, z0 - 1.1],
    [x1 + 1.1, Y, z0 - 1.1],
  ]);
  rectRail(mb, x - cw + 0.1, z0 + 0.1, x + cw - 0.1, z1 - 0.1, H + 5);
  ladder(mb, x + sr, z, H + 5, sh - 3, PI / 2);
  ring(mb, x, m, z, sr, sr + 1.2, 12);
  spark(mb, x1 + 1, Y + 2, z1 + 1, 0.4);
  spark(mb, x0 - 1, Y + 2, z1 + 1, 0.4);
  spark(mb, x1 + 1, Y + 2, z0 - 1, 0.4);
  spark(mb, x, sh, z + sr + 0.3, 0.7, 0xff5a4a);
  for (let i = 0; i < 4; i++)
    pipe(
      mb,
      [
        [x + cw - 0.2, H + 1.2 + i * 0.9, z1 - 1 - i * 1.1],
        [x + w / 2 + 1.8, H + 1.2 + i * 0.9, z1 - 1 - i * 1.1],
        [x + w / 2 + 1.8, 0.1, z1 - 1 - i * 1.1],
      ],
      0.2,
      i & 1 ? 0xc9a58c : C.silver,
      7,
    );
}
/** Multi-storey open steel structure with vessels, exchangers and pumps on its floors. */
function structure(mb, x0, z0, x1, z1, lv, T, lod) {
  if (lod) {
    mb.use(C.frame);
    const t = lv[lv.length - 1];
    for (const [a, b] of [
      [x0, z0],
      [x1, z0],
      [x1, z1],
      [x0, z1],
    ])
      mb.cbox(a, 0, b, 0.9, t, 0.9, 'xXzZ');
    for (const y of lv.slice(-2)) mb.use(0xaebbc6).box(x0, y - 0.5, z0, x1, y, z1, 'xXYyzZ');
    mb.use(C.silver).cbox((x0 + x1) / 2, t, (z0 + z1) / 2, (x1 - x0) * 0.7, 3, 3, 'xXYzZ');
    mb.use(0xffedc4, M.EMISSIVE, 40).box(x0 + 0.2, t - 1.4, z0 + 0.2, x1 - 0.2, t - 0.6, z1 - 0.2, 'xXzZ');
    return;
  }
  const nx = max(1, round((x1 - x0) / 6)),
    nz = max(1, round((z1 - z0) / 6)),
    X = (i) => x0 + ((x1 - x0) * i) / nx,
    Z = (j) => z0 + ((z1 - z0) * j) / nz,
    top = lv[lv.length - 1];
  for (let i = 0; i <= nx; i++)
    for (let j = 0; j <= nz; j++) {
      mb.use(C.conc, M.CONCRETE).cbox(X(i), 0, Z(j), 1, 0.7, 1);
      mb.use(C.frame).cbox(X(i), 0.7, Z(j), 0.42, top - 0.9, 0.42, 'xXzZ');
    }
  lv.forEach((y, k) => {
    mb.use(0xaebbc6).box(x0 - 0.8, y - 0.16, z0 - 0.8, x1 + 0.8, y, z1 + 0.8, 'xXYyzZ');
    mb.use(C.frame);
    for (let i = 0; i <= nx; i++) mb.box(X(i) - 0.15, y - 0.6, z0 - 0.3, X(i) + 0.15, y - 0.16, z1 + 0.3, 'xXyzZ');
    rectRail(mb, x0 - 0.7, z0 - 0.7, x1 + 0.7, z1 + 0.7, y);
    const a = k ? lv[k - 1] : 0.7;
    mb.use(C.frame);
    for (const zz of [z0, z1]) mb.beam([X(k % nx), a + 0.1, zz], [X((k % nx) + 1), y - 0.4, zz], 0.24, 0.24, false);
    for (const xx of [x0, x1]) mb.beam([xx, a + 0.1, Z(k % nz)], [xx, y - 0.4, Z((k % nz) + 1)], 0.24, 0.24, false);
    for (let j = 0; j < nz; j++) {
      tubeLight(mb, x0 - 0.6, y - 0.44, Z(j) + 3, 3, 'z');
      tubeLight(mb, x1 + 0.6, y - 0.44, Z(j) + 3, 3, 'z');
    }
    if (y === top) {
      flood(mb, x0 - 0.3, y, z1 + 0.3, -0.6);
      flood(mb, x1 + 0.3, y, z0 - 0.3, 2.4);
    }
    for (let i = 0; i < nx; i++) {
      tubeLight(mb, X(i) + 3, y - 0.44, z0 - 0.6, 3);
      tubeLight(mb, X(i) + 3, y - 0.44, z1 + 0.6, 3);
      const r = T.f(0.7, 1.15),
        hx = T.pick([C.silver, C.pale, 0xd2dccf, C.silver]);
      if (k % 2 === 0)
        drum(mb, X(i) + 3, y + r + 0.6, (z0 + z1) / 2 + T.f(-1, 1), min(z1 - z0 - 1, 8), r, 'z', hx, 12, y);
      else {
        mb.use(hx, M.METAL_PANEL)
          .cyl(X(i) + 3, y + 0.8, (z0 + z1) / 2, r, 3, 12)
          .use(C.steel)
          .cyl(X(i) + 3, y, (z0 + z1) / 2, r * 0.8, 0.8, 8, { cap: false });
      }
      pipe(
        mb,
        [
          [X(i) + 1.1 + k * 0.45, y + 1.6, (z0 + z1) / 2],
          [X(i) + 1.1 + k * 0.45, y + 1.6, z1 - 0.5],
          [X(i) + 1.1 + k * 0.45, 0.2, z1 - 0.5],
        ],
        0.17,
        PIPES[T.i(2, 10)],
        6,
      );
    }
  });
  stairTower(mb, x1 + 1, z0, 2.8, 6, 0.15, top, 4);
}
/** LPG sphere on legs with crown platform, spiral stair and cooling rings. */
function sphere(mb, x, z, r, band, T, lod) {
  const y = r + 3.6;
  mb.use(C.white, M.PLAIN);
  if (lod) {
    glim(mb, x, y + r + 1, z, 2.6);
    mb.use(C.white).sphere(x, y, z, r, 6, 4);
    mb.use(C.frame).cyl(x, 0, z, r * 0.9, y - 0.8, 3, { cap: false });
    return;
  }
  mb.sphere(x, y, z, r, 24, 12);
  mb.use(band).cyl(x, y - 0.8, z, r + 0.1, 1.6, 36, { cap: true, capBottom: true });
  mb.use(C.steel);
  for (const e of [-0.72, 0.6, 1.02]) mb.cyl(x, y + sin(e) * r, z, cos(e) * r + 0.16, 0.14, 30, { cap: false });
  const n = 9;
  for (let i = 0; i < n; i++) {
    const p = (k) => [x + cos((k / n) * TAU) * r * 0.985, z - sin((k / n) * TAU) * r * 0.985],
      a = p(i),
      b = p(i + 1);
    mb.use(C.conc, M.CONCRETE)
      .cyl(a[0], 0, a[1], 0.8, 0.8, 8)
      .use(C.white)
      .cyl(a[0], 0.8, a[1], 0.42, y - 0.6, 10, { cap: true });
    mb.use(C.steel)
      .beam([a[0], 1.4, a[1]], [b[0], y - 2.4, b[1]], 0.14, 0.14, false)
      .beam([b[0], 1.4, b[1]], [a[0], y - 2.4, a[1]], 0.12, 0.12, false);
  }
  const s0 = T.f(0, TAU),
    m = 27,
    p = [];
  mb.use(C.steel);
  for (let i = 0; i <= m; i++) {
    const t = i / m,
      Y = 0.4 + t * (y + r - 0.2),
      a = s0 + t * 4.4,
      e = max(-1, min(1, (Y - y) / r)),
      R = Y < y ? r + 0.5 : max(1.4, Math.sqrt(1 - e * e) * r + 0.5),
      q = [x + cos(a) * (R + 0.45), Y, z - sin(a) * (R + 0.45)];
    p.push(q);
  }
  for (let i = 0; i < m; i++) mb.beam(p[i], p[i + 1], 0.9, 0.12);
  rail(
    mb,
    p
      .filter((_, i) => i % 2 === 0)
      .map((q) => [q[0] + ((q[0] - x) / r) * 0.35, q[1] + 0.05, q[2] + ((q[2] - z) / r) * 0.35]),
    C.yellow,
    1,
    9,
    true,
  );
  glowRing(mb, x, y + 1.3, z, r - 0.02, 30, 0.3);
  ring(mb, x, y + r + 0.25, z, 0.4, 2.3, 12);
  mb.use(C.steel).cyl(x, y + r - 0.2, z, 0.55, 1.6, 10);
  pipe(
    mb,
    [
      [x, y + r + 1.2, z],
      [x + 1.8, y + r + 1.2, z + 0.4],
      [x + 1.8, y + r + 2.4, z + 0.4],
    ],
    0.2,
    C.red,
    7,
  );
  pipe(
    mb,
    [
      [x, y - r + 0.2, z],
      [x, 1.6, z],
      [x, 1.6, z + r + 4],
    ],
    0.34,
    C.yellow,
    8,
  );
  spark(mb, x + 2, y + r + 2.2, z, 0.5);
  spark(mb, x - 2, y + r + 2.2, z, 0.5);
}
function flare(mb, x, z, lod) {
  const H = 82,
    lv = lod
      ? [
          [0.2, 5],
          [28, 3.6],
          [56, 2.3],
          [H, 1.1],
        ]
      : [
          [0.9, 5],
          [10, 4.5],
          [20, 4],
          [30, 3.5],
          [40, 3],
          [49, 2.6],
          [58, 2.2],
          [66, 1.8],
          [74, 1.45],
          [H, 1.1],
        ];
  const col = (y) => (Math.floor(y / 14) & 1 ? C.bandW : C.red);
  lattice(mb, x, z, lv, lod ? 0.7 : 0.36, lod ? 0.6 : 0.18, col, { lite: !!lod });
  for (let i = 0; i < 6; i++)
    mb.use(col(i * 14 + 1)).cyl(x, max(0.2, i * 14), z, 0.62, i === 5 ? 15 : i ? 14 : 13.8, lod ? 5 : 12, {
      cap: false,
    });
  mb.use(C.dark).cyl(x, 85, z, 0.62, 3.4, lod ? 5 : 12, { r1: 1.05, cap: true });
  // flame: three leaning tongues, always lit; the emissive material makes it burn bright at night
  const tongue = (r, h, lean, hex, a, k) => {
    const s = lod ? 5 : 9,
      n = lod ? 3 : 7,
      P = (i, j) => {
        const t = j / n,
          q = r * (Math.sin(Math.min(1, t * 1.25 + 0.18) * PI * 0.94) * 0.9 + 0.1 * (1 - t)),
          b = (i / s) * TAU;
        return [
          x + cos(b) * q + lean * t * t * h + sin(t * 7 + a) * 0.35 * t,
          88.2 + t * h,
          z - sin(b) * q + sin(t * 5 + a * 2) * 0.4 * t,
        ];
      };
    mb.use(hex, M.EMISSIVE, k);
    for (let j = 0; j < n; j++)
      for (let i = 0; i < s; i++) {
        const A = P(i, j),
          B = P(i + 1, j),
          D = P(i, j + 1),
          E = P(i + 1, j + 1);
        mb.quad(A, B, E, D);
      }
  };
  tongue(1.5, 9.5, 0.42, 0xff8a3a, 0.4, 230);
  if (lod) {
    tongue(0.9, 6, 0.6, 0xffd76a, 1.7, 255);
    return;
  }
  tongue(1.1, 6.6, 0.75, 0xffb347, 2.1, 240);
  tongue(0.8, 7.6, 0.12, 0xffd76a, 3.4, 255);
  for (const [a, b] of [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ])
    mb.use(C.conc, M.CONCRETE).cbox(x + a * 5, 0.1, z + b * 5, 1.8, 0.9, 1.8);
  for (const i of [3, 6, 9]) {
    const [y, h] = lv[i];
    mb.use(C.steel);
    mb.box(x - h - 0.9, y, z - h - 0.9, x + h + 0.9, y + 0.16, z + h + 0.9, 'xXYyzZ');
    rectRail(mb, x - h - 0.8, z - h - 0.8, x + h + 0.8, z + h + 0.8, y + 0.16, C.bandW);
    for (const s of [-1, 1]) spark(mb, x + s * (h + 0.7), y + 1.4, z + s * (h + 0.7), 0.7, 0xff5a4a);
  }
  ladder(mb, x + 0.62, z, 1, H - 1, PI / 2, C.bandW);
  drum(mb, x - 14, 2.6, z - 3, 9, 1.7, 'z', C.silver, 14);
  pipe(
    mb,
    [
      [x - 60, 3.4, z - 3],
      [x - 15.6, 3.4, z - 3],
    ],
    0.5,
    C.silver,
    10,
  );
  pipe(
    mb,
    [
      [x - 12.4, 3.4, z - 3],
      [x - 8, 3.4, z - 3],
      [x - 8, 3.4, z],
      [x - 0.4, 3.4, z],
    ],
    0.55,
    C.silver,
    10,
  );
  for (let X = x - 58; X < x - 18; X += 8) mb.use(C.conc, M.CONCRETE).cbox(X, 0.1, z - 3, 0.5, 2.8, 1.2);
}
/** Earth-coloured concrete bund wall round a tank group. */
function bund(mb, x0, z0, x1, z1, lod, h = 1.7) {
  if (lod) return;
  mb.use(C.conc, M.CONCRETE);
  for (const [a, b, c, d] of [
    [x0, z0, x1, z0 + 0.4],
    [x0, z1 - 0.4, x1, z1],
    [x0, z0 + 0.4, x0 + 0.4, z1 - 0.4],
    [x1 - 0.4, z0 + 0.4, x1, z1 - 0.4],
  ])
    mb.box(a, 0, b, c, h, d, 'xXYzZ');
  const x = (x0 + x1) / 2;
  for (const s of [-1, 1]) {
    mb.use(C.steel);
    for (let i = 0; i < 5; i++)
      mb.box(
        x - 0.6,
        (i * h) / 5 + 0.14,
        z1 + s * (1.7 - i * 0.32) - 0.2 - 0.17,
        x + 0.6,
        (i * h) / 5 + 0.3,
        z1 + s * (1.7 - i * 0.32) - 0.2 + 0.17,
        'xXYyzZ',
      );
  }
  mb.box(x - 0.7, h + 0.02, z1 - 0.8, x + 0.7, h + 0.14, z1 + 0.4, 'xXYyzZ');
}

function tankFarm(mb, T, lod) {
  const crude = [
      [-216, 84, 0],
      [-151, 84, 1],
      [-216, 18, 2],
      [-151, 18, 3],
    ],
    col = [0xf3f1ea, 0xe4eee6, 0xf3f1ea, 0xe6eef3],
    bd = [C.blue, C.teal, 0xf0b07a, C.deep];
  for (const [x, z, i] of crude) {
    tank(mb, x, z, 26, 19, { lod, roof: 'float', hex: col[i], band: bd[i], a0: 2 + i, seg: lod ? 10 : 56 });
    bund(mb, x - 31.6, z - 31.6, x + 31.6, z + 31.6, lod, 2);
    if (!lod) {
      curveText(mb, i ? 'T-10' + '1234'[i] : '油津 ABURATSU', x, z, 26, i ? 4.2 : 9.3, i ? 3 : 4.1, -0.25, C.deep);
      for (const a of [0.7, 1.5])
        pipe(
          mb,
          [
            [x + 26 * sin(a), 1.4, z + 26 * cos(a)],
            [x + 29 * sin(a), 1.4, z + 29 * cos(a)],
            [x + 29 * sin(a), 1.4, z + 33.2],
          ],
          0.36,
          C.silver,
          8,
        );
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * TAU + 0.2;
        pipe(
          mb,
          [
            [x + sin(a) * 27.4, 0.2, z + cos(a) * 27.4],
            [x + sin(a) * 27.4, 20.4, z + cos(a) * 27.4],
            [x + sin(a) * 25.4, 20.8, z + cos(a) * 25.4],
          ],
          0.11,
          C.red,
          5,
        );
      }
    }
  }
  const mid = [0xf4c6cf, C.blue, C.teal, 0xf0b07a, C.yellow, C.green, C.deep, 0xd98b8b];
  for (let i = 0; i < 8; i++) {
    const x = -70 + (i % 4) * 28,
      z = 74.5 + (i >> 2) * 28;
    tank(mb, x, z, i % 3 === 1 ? 9.4 : 11, [15, 17, 13, 16][(i * 3) % 4], {
      lod,
      band: mid[i],
      roof: i % 3 === 2 ? 'dome' : 'cone',
      a0: i * 1.3,
      seg: lod ? 6 : undefined,
    });
    if (!lod) curveText(mb, 'T-2' + '0' + '12345678'[i], x, z, i % 3 === 1 ? 9.4 : 11, 3.9, 1.9, 0.2, C.dark);
  }
  bund(mb, -84, 61, 28, 116, lod, 1.4);
  if (!lod) {
    mb.use(C.conc, M.CONCRETE).box(-83.6, 0, 88.3, 27.6, 1, 88.7, 'YzZ');
    for (let i = 0; i < 5; i++) pump(mb, -87, 66 + i * 5, 0, 1.1, i & 1 ? C.teal : C.deep);
  }
  // small chemical tanks and water treatment in the north-west corner
  for (let i = 0; i < 6; i++)
    if (lod) mb.use(C.white).cyl(-122 - (i % 3) * 12, 0, i > 2 ? -49 : -36, 4.6, 9.5, 5);
    else
      tank(mb, -122 - (i % 3) * 12, i > 2 ? -49 : -36, 4.6, 8 + (i % 3) * 1.5, {
        lod,
        band: mid[(i * 3) % 8],
        a0: i,
        seg: lod ? 7 : 20,
        stair: false,
      });
  bund(mb, -153, -55, -115, -29, lod, 1.1);
  for (const x of [-228, -198]) {
    mb.use(C.conc, M.CONCRETE).cyl(x, 0, -88, 12, 2.6, lod ? 7 : 40, { cap: false });
    const seg = lod ? 7 : 40;
    mb.use(0x8ccbe0, M.WATER_STILL).cyl(x, 1.9, -88, 11.6, 0.15, seg, { cap: true });
    if (lod) continue;
    for (let i = 0; i < seg; i++) {
      const p = (r, k) => [x + cos((k / seg) * TAU) * r, 2.6, -88 - sin((k / seg) * TAU) * r];
      mb.use(C.conc, M.CONCRETE);
      const a = p(11.5, i),
        b = p(12, i),
        c = p(12, i + 1),
        d = p(11.5, i + 1);
      mb.quad(a, b, c, d);
      mb.quad([d[0], 2, d[2]], [a[0], 2, a[2]], a, d);
    }
    mb.use(C.steel).beam([x - 11.7, 3, -88], [x + 11.7, 3, -88], 1.1, 0.3);
    rail(mb, [
      [x - 11.5, 3.15, -87.5],
      [x + 11.5, 3.15, -87.5],
    ]);
    rail(mb, [
      [x - 11.5, 3.15, -88.5],
      [x + 11.5, 3.15, -88.5],
    ]);
    mb.use(C.blue).cyl(x, 3.15, -88, 0.9, 1.4, 10);
  }
  if (!lod) {
    for (const z of [-54, -44, -34]) {
      rectRail(mb, -240, z - 4, -204, z + 4, 0.15, C.white);
      mb.use(C.steel).cbox(-222, 0.2, z, 1, 0.5, 8.6, 'xXYyzZ');
      mb.use(C.blue).cbox(-222, 0.7, z, 1.2, 1.3, 1.4);
    }
    block(mb, -178, -100, -160, -78, 0, 5, { hex: C.pale, fac: M.WIN_INDUSTRIAL, bay: 4, fh: 5 });
    door(mb, -169, 0.15, -78, 3, 3.4, 0);
  } else mb.use(C.pale).box(-178, 0, -100, -160, 5, -78, 'xXYzZ');
}
function process(mb, T, lod) {
  const zr = -34;
  rack(mb, 'x', zr, -82, 128, T, { lod, w: 9 });
  rack(mb, 'z', 36, -28, 130, T, { lod, w: 6.4, tiers: [6, 8.8] });
  rack(mb, 'x', 49, -92, 30, T, { lod, w: 4.6, tiers: [5.6], n: 6 });
  airCoolers(mb, -78, -20, zr, 12.1, lod, 9);
  airCoolers(mb, 60, 124, zr, 12.1, lod, 9);
  // unit 1: crude and vacuum distillation
  heater(mb, -70, -92, 16, 12, 12, 48, { lod });
  heater(mb, -47, -92, 12, 12, 10, 44, { lod, hex: 0xd3d2c8 });
  column(mb, -62, -60, 3.9, 60, T, { lod, over: (3 * PI) / 2, band: C.blue });
  column(mb, -46, -61, 4.6, 40, T, { lod, over: (3 * PI) / 2, taper: [0.62, 2.6], hex: 0xe6e9ea, band: C.teal });
  column(mb, -72, -56, 1.2, 27, T, { lod, over: PI, n: 2, spread: 9 });
  column(mb, -34, -58, 1.5, 30, T, { lod, over: (3 * PI) / 2, hex: 0xd9e3e8 });
  structure(mb, -28, -100, -16, -76, [6, 11.5, 17], T, lod);
  for (let i = 0; i < 3; i++)
    if (!lod) {
      drum(mb, -58 + i * 13, 2.5, -45.2, 9, 1.5, 'x', i & 1 ? C.pale : C.silver);
    }
  for (let i = 0; i < 9; i++) if (!lod) pump(mb, -76 + i * 6.2, -28, PI / 2, 1, i % 3 ? C.deep : C.teal);
  fcc(mb, T, lod);
  reformer(mb, T, lod);
  gasPlant(mb, T, lod);
}
/** Unit 2: fluid catalytic cracker, the tallest structure of the plant. */
function fcc(mb, T, lod) {
  const x = 6,
    z = -76,
    seg = lod ? 6 : 30; // regenerator with cone, reactor beside and above it, riser between
  mb.use(0xdfe5e6, M.METAL_PANEL)
    .cyl(x, 9, z, 2.2, 6, seg, { r1: 6.4, cap: false, capBottom: true })
    .cyl(x, 15, z, 6.4, 15, seg, { cap: false })
    .cyl(x, 30, z, 6.4, 3, seg, { r1: 7.8, cap: false })
    .cyl(x, 33, z, 7.8, 8, seg, { cap: false });
  mb.use(0xdfe5e6)
    .push()
    .translate(x, 41, z)
    .sphere(0, 0, 0, 7.8, seg, lod ? 2 : 6, { half: true, sy: 0.55 })
    .pop();
  mb.use(0xc9d8e2, M.METAL_PANEL)
    .cyl(x + 15, 26, z, 1.4, 6, seg, { r1: 3.9, cap: false, capBottom: true })
    .cyl(x + 15, 32, z, 3.9, 17, seg, { cap: false });
  mb.use(0xc9d8e2)
    .push()
    .translate(x + 15, 49, z)
    .sphere(0, 0, 0, 3.9, seg, lod ? 2 : 5, { half: true, sy: 0.6 })
    .pop();
  mb.use(C.blue).cyl(x + 15, 44, z, 4, 2, seg, { cap: !lod, capBottom: !lod });
  mb.use(C.teal).cyl(x, 37, z, 7.9, 2, seg, { cap: !lod, capBottom: !lod });
  if (!lod) {
    pipe(
      mb,
      [
        [x + 15, 27, z],
        [x + 15, 21, z],
        [x + 5.6, 14, z],
      ],
      1.1,
      0xc9a58c,
      14,
    );
    pipe(
      mb,
      [
        [x + 1, 10, z],
        [x + 10.6, 7, z],
        [x + 10.6, 38, z],
        [x + 13, 41, z],
      ],
      1,
      C.silver,
      14,
    );
  }
  pipe(
    mb,
    [
      [x, 45, z],
      [x, 50, z],
      [x - 11, 50, z],
      [x - 11, 20, z],
    ],
    1.5,
    C.silver,
    lod ? 4 : 14,
  );
  pipe(
    mb,
    [
      [x + 15, 51, z],
      [x + 15, 56, z],
      [x + 27, 56, z],
      [x + 27, 9, z],
    ],
    1,
    C.silver,
    lod ? 4 : 12,
  );
  heater(mb, x - 12, z - 2, 10, 14, 14, 66, { lod, hex: 0xd9dfe0, sr: 1.9 });
  column(mb, x + 30, z - 8, 3.4, 52, T, { lod, over: (PI / 2) * 3, band: 0xf0b07a });
  const lv = [8, 15, 22, 30, 36, 43, 50],
    X = [x - 8.6, x + 9.4, x + 20.4],
    Z = [z - 9, z, z + 9];
  if (lod) {
    mb.use(C.frame);
    for (const a of [X[0], X[2]]) for (const b of [Z[0], Z[2]]) mb.cbox(a, 0, b, 1, 50, 1, 'xXYzZ');
    for (const y of [15, 30, 43]) mb.box(X[0] - 0.2, y, Z[0] - 0.2, X[2] + 0.2, y + 0.7, Z[2] + 0.2, 'xXYyzZ');
    mb.use(0xffedc4, M.EMISSIVE, 40);
    for (const y of [15, 30, 43]) mb.box(X[0] + 0.2, y - 1.3, Z[0] + 0.2, X[2] - 0.2, y - 0.4, Z[2] - 0.2, 'xXzZ');
    return;
  }
  for (const a of X)
    for (const b of Z) {
      mb.use(C.conc, M.CONCRETE).cbox(a, 0, b, 2, 1, 2).use(C.frame).cbox(a, 1, b, 0.7, 48.7, 0.7, 'xXzZ');
    }
  const cut = (y) => (y < 30 ? 6.8 : 8.2);
  lv.forEach((y, k) => {
    // floors leave a square hole for each vessel
    const h = y > 46 ? 0.5 : cut(y),
      xs = [X[0] - 1.2, x - h, x + h, x + 15 - 4.6, x + 15 + 4.6, X[2] + 1.2];
    mb.use(0xaebbc6);
    const F = (a, b, c, d) => {
      if (c - a > 0.1 && d - b > 0.1) mb.box(a, y - 0.2, b, c, y, d, 'Yy');
    };
    F(xs[0], Z[0] - 1.2, xs[5], z - 8.2);
    F(xs[0], z + 8.2, xs[5], Z[2] + 1.2);
    if (xs[1] > xs[0]) F(xs[0], z - 8.2, xs[1], z + 8.2);
    if (xs[3] > xs[2]) F(xs[2], z - 8.2, xs[3], z + 8.2);
    F(xs[4], z - 8.2, xs[5], z + 8.2);
    F(xs[3], z - 8.2, xs[4], z - 4.6);
    F(xs[3], z + 4.6, xs[4], z + 8.2);
    if (y > 46) F(xs[1], z - 8.2, xs[2], z + 8.2);
    mb.use(C.frame).box(X[0] - 1.2, y - 0.6, Z[0] - 1.2, X[2] + 1.2, y + 0.02, Z[2] + 1.2, 'xXzZ');
    rectRail(mb, X[0] - 1.1, Z[0] - 1.1, X[2] + 1.1, Z[2] + 1.1, y);
    const lo = k ? lv[k - 1] + 0.1 : 1.1;
    mb.use(C.frame);
    for (const b of [Z[0], Z[2]]) {
      const [p, q] = k & 1 ? [X[0], X[1]] : [X[1], X[0]];
      mb.beam([p, lo, b], [q, y - 0.5, b], 0.36, 0.36, false);
      mb.beam([k & 1 ? X[2] : X[1], lo, b], [k & 1 ? X[1] : X[2], y - 0.5, b], 0.36, 0.36, false);
    }
    for (const a of [X[0], X[2]])
      mb.beam([a, lo, k & 1 ? Z[0] : Z[1]], [a, y - 0.5, k & 1 ? Z[1] : Z[2]], 0.36, 0.36, false);
    for (const [a, b] of [
      [x - 6, Z[2] + 0.6],
      [x + 3, Z[2] + 0.6],
      [x + 14, Z[2] + 0.6],
      [x - 4, Z[0] - 0.6],
      [x + 12, Z[0] - 0.6],
      [X[2] + 0.6, z - 5],
      [X[2] + 0.6, z + 4],
    ])
      spark(mb, a, y - 1.2, b, 0.45);
    for (let q = 0; q < 6; q++)
      for (const b of [Z[0] - 0.95, Z[2] + 0.95]) tubeLight(mb, X[0] + 2.4 + q * 4.84, y - 0.94, b, 3.2);
    for (const q of [-6, 0, 6]) for (const a of [X[0] - 0.95, X[2] + 0.95]) tubeLight(mb, a, y - 0.94, z + q, 3.2, 'z');
  });
  stairTower(mb, X[2] + 1.8, Z[2] - 6.4, 3, 6.6, 0.15, 50, 4.17);
  flood(mb, X[0] - 0.6, 50, Z[2] + 0.6, -0.7, 3);
  flood(mb, X[0] - 0.6, 50, Z[0] - 0.6, -2.4, 3);
  letters(mb, 'FCC', x + 6, 51.6, Z[2] + 1.35, 3.4, 0, C.deep);
  mb.use(C.white).box(x + 0.6, 51.2, Z[2] + 1.1, x + 11.4, 55.4, Z[2] + 1.3, 'xXyYzZ');
  mb.use(C.yellow)
    .cyl(X[2], 50, Z[0], 0.5, 6, 10)
    .beam([X[2] + 3, 56.4, Z[0]], [X[2] - 15, 58.6, Z[0] + 3], 0.7, 0.8);
}
/** Unit 3: reformer with cylindrical heaters, reactors and compressor house. */
function reformer(mb, T, lod) {
  for (let i = 0; i < 4; i++) {
    const x = 66 + i * 14,
      z = -92,
      s = lod ? 4 : 20;
    mb.use(i & 1 ? 0xd9dfe0 : 0xc9d6de, M.METAL_PANEL)
      .cyl(x, 3, z, 4.2, 14, s, { cap: false, capBottom: true })
      .cyl(x, 17, z, 4.2, 3, s, { r1: 1.6, cap: false });
    mb.use(C.silver).cyl(x, 20, z, 1.6, 5, s, { r1: 1.15, cap: false });
    for (let k = 0; k < 3; k++)
      mb.use(k & 1 ? C.bandW : C.red).cyl(x, 25 + k * 4.5, z, 1.15, 4.5, s, { cap: k === 2 && !lod });
    if (lod) {
      mb.use(C.frame).cyl(x, 0, z, 3.6, 3, 5, { cap: false });
      continue;
    }
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * TAU;
      mb.use(C.frame).cbox(x + cos(a) * 3.9, 0.1, z + sin(a) * 3.9, 0.36, 2.9, 0.36, 'xXzZ');
    }
    ring(mb, x, 17, z, 4.1, 5.5, 18);
    ring(mb, x, 9.4, z, 4.18, 5.4, 14, 0.4, 4);
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * TAU;
      mb.use(0xffb066, M.EMISSIVE, 90)
        .push()
        .translate(x, 5.2, z)
        .rotateY(a)
        .box(-0.3, 0, 4.1, 0.3, 0.6, 4.26, 'xXYyZ')
        .pop();
    }
    ladder(mb, x + 4.2, z, 0.15, 17, PI / 2);
    spark(mb, x, 19, z + 5.3, 0.4);
    spark(mb, x, 38.6, z, 0.6, 0xff5a4a);
    pipe(
      mb,
      [
        [x + 1, 21, z + 1.2],
        [x + 1, 21, z + 6.4],
        [x + 1, 6, z + 6.4],
        [x + 1, 6, -76],
      ],
      0.42,
      0xc9a58c,
      8,
    );
  }
  for (let i = 0; i < 4; i++) {
    const x = 66 + i * 12,
      z = -72,
      r = 1.9,
      h = 9;
    mb.use([0xd7dfe4, 0xc9d8e2, 0xe3dccb, 0xd3e2dc][i], M.METAL_PANEL).cyl(x, 5, z, r, h, lod ? 5 : 18, { cap: false });
    mb.push()
      .translate(x, 5 + h, z)
      .sphere(0, 0, 0, r, lod ? 5 : 18, lod ? 2 : 4, { half: true, sy: 0.7 })
      .pop();
    if (lod) {
      mb.use(C.frame).cyl(x, 0, z, 1.5, 5, 5, { cap: false });
      continue;
    }
    mb.use(C.steel)
      .cyl(x, 0.8, z, 1.3, 4.2, 12, { r1: r, cap: false })
      .use(C.conc, M.CONCRETE)
      .cyl(x, 0, z, 2.2, 0.8, 8);
    ring(mb, x, 13.6, z, r, r + 1.4, 14);
    pipe(
      mb,
      [
        [x, 15, z],
        [x, 17.4, z],
        [x + 3.4, 17.4, z],
        [x + 3.4, 3, z],
        [x + 3.4, 3, z + 6],
      ],
      0.45,
      0xc9a58c,
      9,
    );
  }
  column(mb, 116, -68, 2.2, 46, T, { lod, over: (3 * PI) / 2, band: C.green });
  column(mb, 124, -60, 1.7, 37, T, { lod, over: (3 * PI) / 2, hex: 0xe3e6e2 });
  structure(mb, 108, -100, 126, -82, [5.5, 11, 16.5], T, lod);
  mb.use(C.white, M.CORRUGATED).box(62, 0, -60, 96, 11, -44, 'xXzZ');
  mb.use(C.blue, M.ROOF_METAL).gable(62, -60, 96, -44, 11, 2.4, {
    over: lod ? 0 : 0.7,
    gableHex: C.white,
    gableMat: M.CORRUGATED,
  });
  if (!lod) {
    mb.facade(63, -43.93, 95, -43.93, 6.6, 9.4, M.WIN_INDUSTRIAL, 3, 2.8, C.white);
    door(mb, 70, 0.15, -44, 5, 5, 0);
    door(mb, 88, 0.15, -44, 1, 2.1, 0, C.deep, M.PLAIN);
    for (let i = 0; i < 4; i++)
      mb.use(C.silver)
        .cyl(67 + i * 8, 12.8, -52, 0.8, 1.6, 10)
        .use(C.steel)
        .cyl(67 + i * 8, 14.4, -52, 1.2, 0.6, 10, { r1: 0.4, capBottom: true });
  }
}
/** Units south of the main rack: gas recovery columns, alkylation structure, sulphur plant, cooling towers. */
function gasPlant(mb, T, lod) {
  const L = [
    [-70, 1.9, 58, C.green],
    [-60, 1.5, 44, null],
    [-50.5, 2.3, 50, 0xf4c6cf],
    [-40, 1.3, 36, null],
    [-30.5, 1.8, 41, C.yellow],
  ];
  L.forEach(([x, r, h, b], i) =>
    column(mb, x, -8 + (i & 1) * 4, r, h, T, {
      lod,
      over: PI / 2,
      band: b,
      hex: [C.silver, 0xe6e9ea, 0xd9e3e8, C.silver, 0xe3dccb][i],
    }),
  );
  structure(mb, -74, 12, -44, 26, [5.5, 10.5, 15.5], T, lod);
  structure(mb, -30, 14, -6, 26, [6, 12], T, lod);
  column(mb, -14, -10, 2.6, 34, T, { lod, over: PI / 2, band: C.deep });
  column(mb, 2, -8, 1.6, 47, T, { lod, over: PI / 2, hex: 0xe6e9ea });
  for (let i = 0; i < 4; i++)
    if (!lod) drum(mb, 14 + (i % 2) * 11, 2.6, -14 + (i >> 1) * 8, 8, 1.6, 'x', i & 1 ? 0xd2dccf : C.silver);
  for (let i = 0; i < 6; i++) if (!lod) pump(mb, -70 + i * 6, 31.4, PI / 2, 1, i & 1 ? C.teal : C.deep);
  // horizontal exchangers and a pig-tail of coloured pipes between the units
  if (!lod)
    for (let i = 0; i < 12; i++) {
      const x = -72 + i * 8.6,
        c = PIPES[(i * 3 + 2) % 11],
        y = 3 + (i % 3) * 0.8;
      pipe(
        mb,
        [
          [x, 5.4, -29.5],
          [x, y, -27.4],
          [x, y, -20],
          [x + 3, y, -20],
          [x + 3, y, -14],
          [x + 3, 0.1, -14],
        ],
        0.2 + 0.05 * (i % 3),
        c,
        7,
      );
    }
  heater(mb, 14, 22, 9, 8, 7, 56, { lod, hex: 0xe3d9c0, sr: 1.3 });
  if (!lod) {
    mb.use(0xe9c65a, M.PLAIN)
      .cyl(24, 0, 16, 3.4, 9, 20, { r1: 3.4 })
      .use(C.steel)
      .cyl(24, 9, 16, 3.4, 1.6, 20, { r1: 0.6 });
    rail(
      mb,
      Array.from({ length: 13 }, (_, i) => [24 + cos((i / 12) * TAU) * 3.2, 9, 16 + sin((i / 12) * TAU) * 3.2]),
    );
  }
  // mechanical draught cooling towers
  for (let i = 0; i < 6; i++) {
    const x = 58 + i * 12.4,
      z = 28,
      w = 6;
    if (lod && i) continue;
    const x1 = lod ? 58 + 5 * 12.4 + w : x + w;
    mb.use(0x7fc3e6, M.WATER_STILL).box(x - w - 0.6, 0.9, z - 8, x1 + 0.6, 0.9, z + 8, 'Y');
    mb.use(C.conc, M.CONCRETE).box(x - w - 0.6, 0, z - 8, x1 + 0.6, 0.9, z + 8, i % 6 === 0 || i === 5 ? 'xXzZ' : 'zZ');
    if (lod) {
      mb.use(0xb9cfd6, M.PLAIN).box(x - w, 0.9, z - 6.6, x1, 10.5, z + 6.6, 'xXYzZ');
      for (let k = 0; k < 6; k++) mb.use(C.white).cyl(58 + k * 12.4, 10.5, z, 4.2, 3.2, 6, { r1: 4.6 });
      continue;
    }
    for (const s of [-1, 1]) {
      s > 0
        ? mb.facade(x - w, z + 6.6, x + w, z + 6.6, 1.6, 9, M.LOUVER, 2, 1.8, 0xa9c4cc)
        : mb.facade(x + w, z - 6.6, x - w, z - 6.6, 1.6, 9, M.LOUVER, 2, 1.8, 0xa9c4cc);
      mb.use(C.concD, M.CONCRETE);
      for (let k = 0; k < 4; k++) mb.cbox(x - w + 0.4 + k * 3.73, 0.9, z + s * 6.9, 0.4, 8.4, 0.5, 'xXzZ');
    }
    mb.use(0xc9d8de, M.CORRUGATED).box(x - w - 0.15, 9.3, z - 7.3, x + w + 0.15, 10.5, z + 7.3, 'yYzZ');
    if (i % 5 === 0) {
      const s = i ? 1 : -1;
      mb.box(s > 0 ? x + w : x - w, 0.9, z - 6.6, x + s * w, 9.3, z + 6.6, s > 0 ? 'X' : 'x');
      mb.box(x + s * (w + 0.15), 9.3, z - 7.3, x + s * (w + 0.15), 10.5, z + 7.3, s > 0 ? 'X' : 'x');
    }
    mb.use(C.white)
      .cyl(x, 10.5, z, 4.5, 1.6, 26, { r1: 4.1, cap: false })
      .cyl(x, 12.1, z, 4.1, 1.9, 26, { r1: 4.5, cap: false });
    mb.use(0x7c8b9b).cyl(x, 12, z, 4.02, 0.1, 26);
    mb.use(C.yellow);
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * TAU + i;
      mb.beam([x, 12.6, z], [x + cos(a) * 3.9, 12.5, z + sin(a) * 3.9], 0.55, 0.08);
    }
    mb.use(C.deep).cyl(x, 12.1, z, 0.6, 1, 10);
    mb.use(C.concD, M.PLAIN);
    for (let i2 = 0; i2 < 26; i2++) {
      const p = (r, k, y) => [x + cos((k / 26) * TAU) * r, y, z - sin((k / 26) * TAU) * r];
      mb.use(C.white)
        .quad(p(4.4, i2 + 1, 14), p(4.4, i2, 14), p(4.5, i2, 14), p(4.5, i2 + 1, 14))
        .quad(p(4.02, i2 + 1, 12.1), p(4.02, i2, 12.1), p(4.4, i2, 14), p(4.4, i2 + 1, 14));
    }
  }
  if (!lod) {
    rectRail(mb, 51.9, 20.9, 126.2, 35.1, 10.5);
    stairTower(mb, 127, 24, 2.8, 6, 0.15, 10.5, 3.4);
    for (let i = 0; i < 4; i++) {
      const x = 66 + i * 16;
      pump(mb, x, 40.6, 0, 1.6, C.teal);
      pipe(
        mb,
        [
          [x - 1.2, 2, 40.6],
          [x - 1.2, 3.2, 40.6],
          [x - 1.2, 3.2, 44],
        ],
        0.5,
        C.teal,
        10,
      );
    }
    pipe(
      mb,
      [
        [40, 3.2, 44],
        [122, 3.2, 44],
        [122, 9.6, 44],
        [122, 9.6, 35.4],
      ],
      0.7,
      C.teal,
      12,
    );
    for (let x = 46; x < 122; x += 9) mb.use(C.conc, M.CONCRETE).cbox(x, 0.1, 44, 0.6, 2.6, 1.6);
  }
}
function gasStorage(mb, T, lod) {
  const c = [0x9cc7ea, 0xf4c6cf, 0x9fd0b4, 0xf7d58a, 0xc3b7e6, 0x9cc7ea];
  for (let i = 0; i < 6; i++) sphere(mb, 169 + (i % 3) * 29, i > 2 ? 6 : -26, 10.2, c[i], T, lod);
  bund(mb, 152, -43, 246, 24, lod, 1.3);
  for (let i = 0; i < 7; i++) {
    const x = 158 + i * 9.4,
      z = 46;
    if (lod) {
      if (i % 2 === 0) mb.use(C.white).cbox(x, 1, z, 5, 5, 24, 'xXYzZ');
      continue;
    }
    drum(mb, x, 4, z, 22, 2.3, 'z', C.white, 18);
    mb.use(c[i % 6])
      .push()
      .translate(x, 4, z)
      .rotateX(PI / 2)
      .cyl(0, -1, 0, 2.36, 2, 18, { cap: true, capBottom: true })
      .pop();
    mb.use(0xaebbc6).cbox(x, 6.6, z - 5, 1.6, 0.14, 5, 'xXYyzZ');
    rectRail(mb, x - 0.75, z - 7.4, x + 0.75, z - 2.6, 6.74);
    mb.use(C.steel).cyl(x, 6.2, z + 4, 0.3, 1.2, 8);
  }
  if (!lod) {
    mb.use(0xaebbc6).box(156, 6.5, 40 - 5.2, 216, 6.74, 40 - 3.6, 'xXyYzZ');
    stairTower(mb, 218, 33, 2.8, 5, 0.15, 6.74, 3.3);
    mb.use(C.frame).box(216, 6.5, 35, 218.2, 6.74, 36.2, 'yYzZ');
    pipe(
      mb,
      [
        [150, 1.2, 60.4],
        [218, 1.2, 60.4],
      ],
      0.34,
      C.yellow,
      8,
    );
    for (let i = 0; i < 7; i++)
      pipe(
        mb,
        [
          [158 + i * 9.4, 1.8, 54],
          [158 + i * 9.4, 1.2, 54],
          [158 + i * 9.4, 1.2, 60.4],
        ],
        0.18,
        C.yellow,
        6,
      );
  }
  flare(mb, 226, 98, lod);
  // hydrogen and sulphur stores, substation
  block(mb, 156, -106, 190, -88, 0, 8, { lod, hex: C.pale, fac: M.WIN_SMALL, bay: 5, fh: 4 });
  block(mb, 204, -106, 240, -84, 0, 7, { lod, hex: 0xe9e2d2, fac: M.CORRUGATED, roof: 0xa9c4d8 });
  if (lod) return;
  for (const x of [212, 222, 232]) door(mb, x, 0.15, -84, 5, 4.6, 0);
  door(mb, 165, 0.15, -88, 3, 3.2, 0);
  door(mb, 180, 0.15, -88, 1, 2.1, 0, C.deep, M.PLAIN);
  for (let i = 0; i < 4; i++) {
    const x = 160 + i * 9,
      z = -76;
    mb.use(C.conc, M.CONCRETE).cbox(x, 0, z, 6.4, 0.5, 5.4);
    mb.use(0xa3b7c4, M.METAL_PANEL).cbox(x, 0.5, z, 3.4, 3, 2.4);
    for (const s of [-1, 1])
      for (let k = 0; k < 6; k++) mb.use(0x8fa6b6).cbox(x + s * 2.3, 0.8, z - 1.1 + k * 0.44, 1, 2.3, 0.16, 'xXYyzZ');
    for (let k = -1; k <= 1; k++) mb.use(0xb87f68).cyl(x + k * 0.9, 3.5, z, 0.16, 1.4, 6);
  }
  clutter(mb, 198, -78, 244, -50, T);
  clutter(mb, 152, -66, 192, -50, T, { fill: 0.5 });
}
function berth(mb, T, lod) {
  const Q = 1.4; // quay level, water at 0.05
  if (lod) {
    mb.use(C.conc).box(-150, 0.3, 140, 20, Q + 0.6, 148, 'xXYzZ');
    mb.use(0x4f7fb0).box(-142, 0.05, 150.4, -42, 5.5, 164.6, 'xXzZ');
    mb.use(0x8fae94).box(-142, 5.5, 150.4, -42, 5.5, 164.6, 'Y');
    mb.use(C.white).box(-142, 5.5, 151, -128, 15, 164, 'xXYzZ');
    mb.use(C.yellow);
    for (let i = 0; i < 4; i++) mb.cbox(-98 + i * 7, 2, 145.4, 1, 14, 1);
    return;
  }
  // jetty: deck on piles, dolphins, trestles with pipes, loading arms, control cabin
  mb.use(C.conc, M.CONCRETE).box(-118, 1.3, 140, -52, 2.2, 148.4, 'xXYyzZ');
  for (let x = -115; x < -52; x += 6)
    for (const z of [141.4, 147]) mb.use(C.concD, M.CONCRETE).cyl(x, 0.05, z, 0.6, 1.25, 10, { cap: false });
  for (const x of [-146, -132, -38, -24, 6]) {
    mb.use(C.conc, M.CONCRETE).box(x - 2.6, 1.3, 142.6, x + 2.6, 2.4, 147.8, 'xXYyzZ');
    for (const s of [-1.6, 1.6])
      for (const t of [143.8, 146.6]) mb.use(C.concD, M.CONCRETE).cyl(x + s, 0.05, t, 0.6, 1.25, 10, { cap: false });
    mb.use(C.dark).cbox(x, 2.4, 145, 0.7, 0.8, 0.7).cbox(x, 1.3, 148, 1.6, 1, 0.5);
  }
  mb.use(0xaebbc6);
  for (const [a, b] of [
    [-143.4, -134.6],
    [-129.4, -118],
    [-52, -40.6],
    [-35.4, -26.6],
    [-21.4, 3.4],
  ]) {
    mb.use(0xaebbc6).box(a, 2, 144.4, b, 2.16, 145.8, 'xXyYzZ');
    for (const z of [144.5, 145.7])
      rail(
        mb,
        [
          [a, 2.16, z],
          [b, 2.16, z],
        ],
        C.white,
      );
  }
  mb.use(C.conc, M.CONCRETE).box(-92, 1.42, 133.6, -78, 2.2, 140, 'xXYyz');
  mb.box(-92, Q, 131.4, -78, 1.8, 133.6, 'xXYz');
  rectRail(mb, -117.6, 140.4, -52.4, 148, 2.2, C.white);
  for (let i = 0; i < 4; i++) {
    const x = -98 + i * 7,
      c = [C.yellow, C.red, C.deep, C.yellow][i];
    mb.use(C.steel).cbox(x, 2.2, 145.6, 1.6, 0.8, 1.6);
    mb.use(c).cyl(x, 3, 145.6, 0.34, 11, 10);
    pipe(
      mb,
      [
        [x, 13.8, 145.6],
        [x, 16.6 + i * 0.4, 149.4],
        [x, 9.4, 154.6],
      ],
      0.26,
      c,
      8,
    );
    mb.use(C.white).beam([x, 13.4, 145.6], [x, 14.4, 142.6], 0.4, 0.4).cbox(x, 13, 142.2, 1.2, 1.6, 1);
    pipe(
      mb,
      [
        [x, 3.4, 145.4],
        [x, 3.4, 141.6 - i * 0.3],
        [-80 - i * 1.2, 3.4, 141.6 - i * 0.3],
        [-80 - i * 1.2, 3.4, 131.6],
      ],
      0.22,
      c,
      7,
    );
  }
  for (let i = 0; i < 6; i++)
    pipe(
      mb,
      [
        [-80 - i * 1.2, 3.4, 131.6],
        [-80 - i * 1.2, 3.4, 131.2 - i * 0.48],
        [33.4 + i * 0.7, 3.4, 131.2 - i * 0.48],
      ],
      0.2,
      PIPES[i + 2],
      7,
    );
  for (let x = -74; x < 34; x += 7) mb.use(C.conc, M.CONCRETE).cbox(x, 1.2, 130, 0.5, 1.99, 3);
  block(mb, -70, 141, -60, 146, 2.2, 6.2, { hex: C.white, fac: M.WIN_RIBBON, bay: 2.4, fh: 4, ph: 0.4 });
  mb.use(C.steel).cyl(-65, 6.2, 143.5, 0.12, 7, 6);
  mb.use(C.red).cbox(-56, 2.2, 143, 1.6, 3.6, 1.6).use(C.steel).beam([-56, 5.8, 143], [-54, 7.4, 146], 0.3, 0.3);
  for (const x of [-116, -100, -76, -54]) lamp(mb, x, 141, 11, 0, 2.2);
  // coastal product tanker, 99 m
  const hull = (o, y0, y1, hex, top) =>
    mb.prism(
      [
        [-144 + o, 153],
        [-141 + o, 151],
        [-60, 150.6],
        [-50, 151.8],
        [-42 - o, 157.6],
        [-50, 163.4],
        [-60, 164.6],
        [-141 + o, 164.2],
        [-144 + o, 162],
      ],
      y0,
      y1,
      { sideHex: hex, topHex: top, top: !!top },
    );
  hull(0.4, 0.05, 1.5, 0xb0584a);
  hull(0, 1.5, 5.2, 0x4f7fb0, 0x8fae94);
  mb.use(C.white);
  mb.prism(
    [
      [-54, 152.6],
      [-50, 152.9],
      [-43.4, 157.6],
      [-50, 162.3],
      [-54, 162.6],
    ],
    5.2,
    7,
    { sideHex: 0x4f7fb0, topHex: 0x8fae94 },
  );
  mb.use(C.white).box(-142, 5.2, 152, -128, 10.6, 163.4, 'xXYzZ');
  mb.facade(-127.94, 162.6, -127.94, 152.8, 6.4, 10, M.WIN_SMALL, 2.4, 2.4, C.white);
  mb.facade(-141, 163.46, -129, 163.46, 6.2, 10.2, M.WIN_SMALL, 2.4, 2, C.white);
  mb.facade(-129, 151.94, -141, 151.94, 6.2, 10.2, M.WIN_SMALL, 2.4, 2, C.white);
  mb.use(C.white).box(-140, 10.6, 153, -129, 13.4, 162.4, 'xXYzZ');
  rail(
    mb,
    [
      [-128.3, 10.6, 152.3],
      [-128.3, 10.6, 163.1],
    ],
    C.white,
  );
  mb.use(C.white).box(-137, 13.4, 151, -128.4, 16.2, 164.4, 'xXYyzZ');
  mb.facade(-128.34, 164, -128.34, 151.4, 14, 15.8, M.WIN_RIBBON, 2, 1.8, C.white);
  mb.facade(-136.6, 164.46, -128.8, 164.46, 14, 15.8, M.WIN_RIBBON, 2, 1.8, C.white);
  mb.facade(-128.8, 150.94, -136.6, 150.94, 14, 15.8, M.WIN_RIBBON, 2, 1.8, C.white);
  mb.use(C.red).box(-140.4, 13.4, 155.4, -137.6, 19, 160, 'xXYzZ');
  mb.use(C.white).box(-140.5, 16.4, 155.3, -137.5, 17.4, 160.1, 'xXyYzZ');
  mb.use(C.steel)
    .beam([-133, 16.2, 157.7], [-133, 22, 157.7], 0.25, 0.25)
    .beam([-133, 20, 156], [-133, 20, 159.4], 0.15, 0.15);
  rail(
    mb,
    [
      [-127.6, 5.2, 151.6],
      [-60, 5.2, 151.2],
      [-54.4, 5.2, 152.2],
    ],
    C.white,
  );
  rail(
    mb,
    [
      [-127.6, 5.2, 163.8],
      [-60, 5.2, 164],
      [-54.4, 5.2, 163],
    ],
    C.white,
  );
  for (let i = 0; i < 5; i++)
    pipe(
      mb,
      [
        [-126, 6, 155.6 + i * 1.05],
        [-58, 6, 155.6 + i * 1.05],
      ],
      0.2,
      [C.red, C.steel, C.yellow, C.steel, C.green][i],
      7,
    );
  for (let x = -122; x < -58; x += 8) {
    mb.use(C.steel).box(x - 0.2, 5.2, 154.8, x + 0.2, 5.78, 160.6, 'xXYzZ');
    for (const z of [153.2, 162]) mb.use(0xb9c9bd).cyl(x + 4, 5.2, z, 0.8, 0.9, 10);
  }
  mb.use(C.yellow).cyl(-88, 5.2, 157.6, 0.6, 9, 10).beam([-88, 14, 157.6], [-76, 16, 157.6], 0.5, 0.6);
  for (const z of [153, 163]) mb.beam([-93, 5.6, z], [-86, 5.6, z], 0.4, 0.4);
  // quay furniture, storehouse, tug berth
  for (let x = -244; x < 120; x += 10) {
    mb.use(0x59636f).cbox(x, Q, 133.2, 0.5, 0.55, 0.5);
    if (abs(x + 85) > 9) mb.use(0x4a5563).cbox(x + 4, 0.3, 134.15, 0.6, 1, 0.3, 'xXYyZ');
  }
  rail(
    mb,
    [
      [-240, Q, 133.7],
      [-94, Q, 133.7],
    ],
    C.white,
  );
  rail(
    mb,
    [
      [-76, Q, 133.7],
      [118, Q, 133.7],
    ],
    C.white,
  );
  for (const [x, z, c] of [
    [40, 141, C.red],
    [78, 140.6, C.deep],
  ]) {
    mb.push().translate(x, 0, z);
    mb.prism(
      [
        [-12, -3.6],
        [8, -3.8],
        [13, 0],
        [8, 3.8],
        [-12, 3.6],
      ],
      0.05,
      2.2,
      { sideHex: c, topHex: 0xb9a083 },
    );
    mb.use(C.white).box(-6, 2.2, -2.6, 5, 4.8, 2.6, 'xXYzZ');
    mb.facadeBox(-2, -2, 4, 2, 4.8, 7.2, M.WIN_RIBBON, 2, 2.4, C.white);
    mb.box(-2.3, 7.2, -2.3, 4.3, 7.4, 2.3, 'xXyYzZ');
    mb.use(c).cyl(-4.4, 4.8, 0, 0.7, 2.6, 10);
    mb.use(C.steel).beam([1, 7.4, 0], [1, 11, 0], 0.14, 0.14);
    mb.use(0x59636f);
    for (let k = 0; k < 6; k++) mb.cbox(-10 + k * 3.2, 1.2, -3.86, 0.8, 0.8, 0.3, 'xXYyz');
    mb.pop();
  }
}
function townSide(mb, T, lod, out) {
  block(mb, -58, -160, 0, -144, 0, 17, { lod, hex: 0xf1ece0, fac: M.WIN_RIBBON, bay: 4, fh: 4.2 });
  block(mb, -76, -158, -58, -146, 0, 8.6, { lod, hex: 0xbfd9ea, fac: M.CURTAIN_GRID, bay: 2.6, fh: 4.2 });
  block(mb, 20, -160, 52, -142, 0, 9, { lod, hex: 0xe6d3c0, fac: M.CONCRETE }); // head office, lobby, blast-proof control room
  mb.use(C.red).box(62, 0, -160, 92, lod ? 7.5 : 1, -142, lod ? 'xXzZ' : 'xXYzZ');
  if (!lod) block(mb, 62.3, -159.7, 91.7, -142.3, 1, 7.5, { hex: C.white, fac: M.CORRUGATED, roof: 0xc8705a });
  mb.use(C.white, M.CORRUGATED).box(150, 0, -160, 200, 9, -138, 'xXzZ');
  mb.use(0x9dbfa2, M.ROOF_METAL).gable(150, -160, 200, -138, 9, 2.6, {
    over: lod ? 0 : 0.6,
    gableHex: C.white,
    gableMat: M.CORRUGATED,
  });
  // truck loading gantry
  mb.use(C.blue, M.ROOF_METAL).box(-186, 8.2, -152, -124, 8.8, -132, 'xXYyzZ');
  if (lod) {
    for (const x of [-184, -155, -126])
      for (const z of [-150, -134]) mb.use(C.frame).cbox(x, 0, z, 0.8, 8.2, 0.8, 'xXzZ');
    return;
  }
  for (let i = 0; i <= 6; i++) {
    const x = -185 + i * 10;
    mb.use(C.conc, M.CONCRETE).cbox(x, 0, -142, 1.8, 0.35, 16);
    for (const z of [-149.4, -142, -134.6]) mb.use(C.frame).cbox(x, 0.35, z, 0.4, 7.85, 0.4, 'xXzZ');
    mb.use(0xaebbc6).box(x - 0.8, 3.4, -148.6, x + 0.8, 3.56, -135.4, 'xXyYzZ');
    rectRail(mb, x - 0.72, -148.5, x + 0.72, -135.5, 3.56);
    for (const z of [-145.4, -139]) {
      mb.use(i & 1 ? C.yellow : C.green).cbox(x, 3.56, z, 0.4, 2, 0.4);
      if (i < 6)
        pipe(
          mb,
          [
            [x + 0.2, 5.2, z],
            [x + 3, 5.2, z],
            [x + 3.4, 3.9, z],
          ],
          0.1,
          C.silver,
          6,
        );
    }
    if (i < 6) {
      spark(mb, x + 5, 7.8, -142, 0.5);
      if (T.chance(0.8)) out.inst('truck_tanker', x + 5, 0, -142 + T.f(-2, 2), 0, 1, i);
    }
  }
  mb.use(C.white).box(-185.6, 7.2, -131.98, -124.4, 8.6, -131.8, 'xXyYZ');
  letters(mb, '油津 ABURATSU', -155, 7.4, -131.8, 1, 0, C.deep);
  pipe(
    mb,
    [
      [-123, 6.8, -148],
      [-100.6, 6.8, -148],
      [-100.6, 6.8, -126],
      [-100.6, 0.1, -126],
    ],
    0.3,
    C.yellow,
    8,
  );
  for (const x of [66, 74, 82]) door(mb, x + 1, 0.15, -142.3 + 0.32, 5, 5, 0, C.red);
  out.inst('firetruck', 75, 0, -132, 0, 1, 2);
  mb.use(C.white).box(87, 0, -146, 90, 15, -143, 'xXYzZ');
  mb.use(C.red).box(86.7, 15, -146.3, 90.3, 15.6, -142.7, 'xXyYzZ');
  for (const x of [158, 172, 186]) door(mb, x, 0.15, -138, 5, 5, 0);
  mb.facade(151, -137.93, 199, -137.93, 6, 8.2, M.WIN_INDUSTRIAL, 3, 2.2, C.white);
  door(mb, -67, 0.15, -146, 3.4, 2.7, 0, 0x8db8d8, M.GLASS);
  door(mb, 30, 0.15, -142, 1.8, 2.3, 0, C.deep, M.PLAIN);
  for (let i = 0; i < 5; i++) mb.use(0xdfe6ea, M.METAL_PANEL).cbox(-50 + i * 9, 17, -152, 4, 1.8, 3);
  mb.use(C.steel).cyl(-6, 17, -156, 0.14, 11, 6);
  letters(mb, '油津 ABURATSU', -26, 18.4, -159.3, 2.4, PI, C.deep);
  letters(mb, '油津', -29, 18.4, -144.7, 2.4, 0, C.deep);
  mb.use(C.frame).box(-41, 17, -159.25, -11, 18.3, -159.05, 'xXYzZ').box(-34, 17, -144.95, -24, 18.3, -144.75, 'xXYzZ');
  safety(mb, 36, 5, -141.98, 1.6, 0);
  for (let i = 0; i < 4; i++) mb.use(C.steel, M.METAL_PANEL).cbox(26 + i * 7, 9, -151, 3, 1.6, 3);
  clutter(mb, 104, -160, 146, -138, T);
  clutter(mb, 204, -160, 246, -138, T, { fill: 0.65 });
  clutter(mb, -250, -132, -196, -116, T, { fill: 0.5 });
}
function build(mb, lod, rng, { out }) {
  prepare(mb);
  const W = 520,
    D = 340,
    y = 0.15,
    A = [C.asphalt, M.ASPHALT],
    P = [0xcfd5d7, M.CONCRETE],
    G = [C.grass, M.GRASS],
    S = [C.gravel, M.GRAVEL],
    R = [[-260, -170, 260, 170, y, ...P]],
    add = (a, b, c, d, h, m) => R.push([a, b, c, d, h, ...m]);
  add(-260, -170, 260, -163, y, G);
  add(-260, -170, -251, 118, y, G);
  add(251, -170, 260, 118, y, G);
  add(-248, -15, -119, 116, y, [0xbfd0a6, M.GRASS]);
  add(-84, 61, 28, 116, y, S);
  add(152, -43, 246, 24, y, S);
  add(-250, -112, -100, -24, y, G);
  add(-153, -55, -115, -29, y, P);
  add(-240, -58, -204, -50, 0.02, [0x8ccbe0, M.WATER_STILL]);
  add(-240, -48, -204, -40, 0.02, [0x9ad0c8, M.WATER_STILL]);
  add(-240, -38, -204, -30, 0.02, [0x8ccbe0, M.WATER_STILL]);
  add(200, 66, 252, 118, y, S);
  add(-80, -135, 98, -123, y, G);
  add(146, 64, 198, 118, y, G);
  add(40, 62, 130, 116, y, G);
  add(102, -164, 104, -120, y, G);
  add(-252, -119, 252, -111, 0, A);
  add(-252, 119, 252, 127, 0, A);
  add(-99, -170, -91, 127, 0, A);
  add(134, -119, 142, 127, 0, A);
  add(-91, 53, 134, 59.5, 0, A);
  add(-91, -141, 98, -135, 0, A);
  add(-186, -160, -124, -119, 0, A);
  add(-88, -132, -8, -126, 0, A);
  add(46, 66, 124, 72, 0, A);
  add(46, 72, 52, 119, 0, A);
  add(-250, -22, -99, -16, 0, A);
  add(-260, 128, 260, 170, 1.4, [C.conc, M.CONCRETE]);
  add(-248, 134, 122, 168.4, 0.05, [C.water, M.WATER_STILL]);
  add(-99, 127, -91, 128, 0.7, [C.conc, M.CONCRETE]);
  add(134, 127, 142, 128, 0.7, [C.conc, M.CONCRETE]);
  add(130, 131, 254, 166, 1.4, G);
  ground(mb, W, D, R, lod);
  tankFarm(mb, rng.fork('tanks'), lod);
  process(mb, rng.fork('proc'), lod);
  gasStorage(mb, rng.fork('gas'), lod);
  berth(mb, rng.fork('berth'), lod);
  townSide(mb, rng.fork('town'), lod, out);
  mb.use(C.conc, M.CONCRETE).box(-259.6, 1.4, 168.8, 259.6, 2.7, 169.4, 'xXYzZ');
  for (const [a, b, c, d] of [
    [-259, -169.4, -102, -169.4],
    [-88, -169.4, 259, -169.4],
    [-259.4, -169, -259.4, 127],
    [259.4, -169, 259.4, 127],
  ])
    fence(mb, a, b, c, d, y, lod);
  for (const [a, b] of [
    [-86, -106],
    [-86, -20],
    [-22, -104],
    [42, -108],
    [54, -40],
    [130, -100],
    [130, 8],
    [44, 50],
    [-4, 50],
    [-86, 48],
    [148, 30],
    [248, 60],
    [-106, -62],
    [-117.5, 48],
    [104, -134],
    [-196, -128],
    [30, 131],
    [-124, 131],
  ])
    if (!lod || (a + b) % 3 === 0) mast(mb, a, b, 30, lod, 0.1);
  const T = rng.fork('trees'),
    row = (x0, z0, x1, z1, s, k, h0, h1, Y = y) => {
      const n = round(hypot(x1 - x0, z1 - z0) / (lod ? s * 12 : s * 1.24));
      for (let i = 0; i <= n; i++) {
        const t = i / n,
          X = x0 + (x1 - x0) * t + T.f(-0.6, 0.6),
          Z = z0 + (z1 - z0) * t + T.f(-0.5, 0.5),
          h = T.f(h0, h1),
          q = T.chance(0.25) ? 'round' : k;
        lod ? farTree(mb, X, Y, Z, h * 1.6, q) : gardenTree(mb, X, Y, Z, h, T, 0, q);
      }
    };
  row(-250, -166, -108, -166, 8.5, 'round', 6, 8);
  row(-82, -166, 250, -166, 8.5, 'round', 6, 8);
  row(-255.6, -156, -255.6, 112, 9, 'pine', 7, 9);
  row(255.4, -156, 255.4, 112, 9, 'pine', 7, 9);
  if (!lod) row(136, 160, 250, 160, 9, 'pine', 6, 9, 1.4);
  row(136, 137, 250, 137, 9, 'sakura', 5, 7, 1.4);
  if (lod) return;
  row(-74, -125.7, 94, -125.7, 10, 'sakura', 5, 6.5);
  row(60, 82, 128, 82, 9, 'round', 6, 8);
  row(60, 106, 128, 106, 9, 'sakura', 6, 8);
  row(150, 72, 194, 72, 9, 'round', 6, 8);
  row(150, 110, 194, 110, 9, 'pine', 6, 8);
  row(-190, -70, -110, -70, 9, 'round', 5, 7);
  hedge(mb, 54, 76, 130, 76, y);
  // canteen garden, sports court, parking for the crew
  block(mb, 60, 88, 92, 100, 0, 8.4, { hex: 0xf2e4d0, fac: M.WIN_RIBBON, bay: 4, fh: 4.2, roof: 0x9dbfa2 });
  door(mb, 76, 0.15, 88, 2.4, 2.5, PI, 0x8db8d8, M.GLASS);
  mb.use(0xd98b66, M.COURT).box(100, 0.19, 88, 124, 0.19, 102, 'Y');
  for (const x of [101, 123]) {
    mb.use(C.white).cbox(x, 0.15, 95, 0.2, 3.6, 0.2).cbox(x, 3, 95, 0.12, 1.1, 1.8, 'xXyYzZ');
  }
  for (let i = 0; i <= 24; i++) {
    paint(mb, -86 + i * 3.1, -131.8, -85.88 + i * 3.1, -126.8);
    if (i < 24 && T.chance(0.75))
      out.inst(
        T.pick(['car_kei', 'car_compact', 'car_sedan', 'car_wagon', 'car_suv']),
        -84.4 + i * 3.1,
        0,
        -129.3,
        T.chance(0.5) ? PI : 0,
        1,
        T.uint() % 1000,
      );
  }
  block(mb, -89, -166, -83.6, -159, 0.15, 3.8, { hex: C.white, fac: M.WIN_RIBBON, bay: 2, fh: 3.4, ph: 0.4 });
  mb.use(C.blue).box(-101, 5.4, -165, -82.6, 5.9, -160, 'xXYyzZ');
  for (const x of [-100.2, -90]) mb.cbox(x, 0.1, -162.5, 0.5, 5.3, 0.5, 'xXzZ');
  mb.use(0xe7e3d8, M.STONE).box(-121, 0.15, -168.6, -105, 2.7, -167.8, 'xXYzZ');
  letters(mb, '油津 ABURATSU', -113, 0.9, -168.65, 1.1, PI, C.deep);
  mb.use(C.yellow).beam([-98.6, 1, -167.6], [-91.6, 1, -167.6], 0.12, 0.18).cbox(-99, 0, -167.6, 0.5, 1.3, 0.5);
  for (const [z, a, b] of [
    [-115, -250, 250],
    [123, -250, 250],
    [56.2, -89, 132],
  ])
    for (let x = a; x < b; x += 10)
      if (abs(x + 95 + 2.5) > 8 && abs(x - 138 + 2.5) > 8) paint(mb, x, z - 0.07, x + 5, z + 0.07);
  for (const [x, a, b] of [
    [-95, -106, 116],
    [138, -106, 116],
  ])
    for (let z = a; z < b; z += 10) if (abs(z - 54) > 5) paint(mb, x - 0.07, z, x + 0.07, z + 5);
  const GW = 0x86c49a,
    Y = 0.178;
  for (const [a, b, c, d] of [
    [-88.6, -108, -87.4, 50],
    [-87, -106.2, 131, -105],
    [-87, 47.4, 131, 48.6],
    [129.8, -104.6, 131, 47],
    [40.6, -104.6, 41.8, 47],
    [144, -109, 145.2, 60],
  ]) {
    paint(mb, a, b, c, d, GW, Y);
    const v = d - b > c - a;
    if (v) {
      paint(mb, a - 0.35, b, a - 0.15, d, 0xf8f8f4, Y);
      paint(mb, c + 0.15, b, c + 0.35, d, 0xf8f8f4, Y);
    } else {
      paint(mb, a, b - 0.35, c, b - 0.15, 0xf8f8f4, Y);
      paint(mb, a, d + 0.15, c, d + 0.35, 0xf8f8f4, Y);
    }
  }
  for (const [a, b] of [
    [-14, -14],
    [46, -92],
    [60, -20],
    [104, -8],
    [-20, 32],
  ]) {
    for (let k = 0; k < 7; k++)
      mb.use(C.yellow).quad(
        [a + k * 1.2, Y, b + 6],
        [a + k * 1.2 + 0.5, Y, b + 6],
        [a + k * 1.2 + 2.5, Y, b],
        [a + k * 1.2 + 2, Y, b],
      );
  }
  for (let x = -240; x < 250; x += 30) {
    if (abs(x + 95) > 7 && abs(x - 138) > 7) {
      lamp(mb, x, -110.2, 11, PI);
      lamp(mb, x + 8, 118.2, 11, 0);
    }
  }
  for (let z = -96; z < 116; z += 28) {
    lamp(mb, 143, z, 11, -PI / 2);
    lamp(mb, -90.2, z, 11, -PI / 2);
  }
  for (let i = 0; i < 16; i++) {
    const a = -88 + (i % 8) * 27,
      z = i < 8 ? -109.6 : 52.2;
    if (abs(a - 36) < 5) continue;
    mb.use(C.red).cyl(a, 0.15, z, 0.18, 0.9, 8).cyl(a, 1.05, z, 0.24, 0.16, 8, { r1: 0.1, capBottom: true });
    mb.cbox(a + 1.2, 0.15, z, 0.9, 1.2, 0.4);
  }
  clutter(mb, -4, 30, 32, 46, T, { step: 7.5, fill: 0.7 });
  clutter(mb, 44, 2, 54, 18, T, { step: 7 });
  clutter(mb, 60, -14, 128, 12, T, { step: 9, fill: 0.6 });
  safety(mb, -100.2, 1, 40, 1.1, -PI / 2);
  out.inst('truck_kei', -93, 0, 10, 0, 1, 1);
  out.inst('truck_tanker', 140, 0, -30, 0, 1, 2);
  out.inst('van_delivery', 20, 0, 58, PI / 2, 1, 3);
  for (let i = 0; i < 8; i++) out.inst('bicycle_parked', -54 + i * 0.7, 0.15, -142.6, 0, 1, i);
  for (let i = 0; i < 3; i++) out.inst('vending_machine', 80 + i * 1.2, 0.15, 87.4, PI, 1, i);
  for (const [x, z, r, h] of [
    [-216, 84, 26, 19],
    [-151, 84, 26, 19],
    [-216, 18, 26, 19],
    [-151, 18, 26, 19],
  ])
    out.block({ x, z, yaw: 0, w: r * 1.8, d: r * 1.8, y0: 0, y1: h });
  out.block({ x: -29, z: -152, yaw: 0, w: 58, d: 16, y0: 0, y1: 17 });
  out.block({ x: 6, z: -76, yaw: 0, w: 30, d: 20, y0: 0, y1: 50 });
}
export default { build };
