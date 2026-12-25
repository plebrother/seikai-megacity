// Machines of the container terminal: ship-to-shore cranes, rubber-tyred gantries, straddle carriers, reach stackers, boxes, lettering.
// Every machine is drawn at the origin of the current frame. lod 0 rich, 1 silhouette and colours, 2 bare silhouette.
import { M } from '../../core/matids.js';
import { mixHex } from '../../core/plantkit.js';
import { halo, GLOW } from '../layers/night.kit.js';
import { C, rail, stairTower, ladder, spark, flood } from './power_station.js';
const PI = Math.PI,
  { cos, sin, hypot, max, sign } = Math;
export const CW = 2.44,
  CH = 2.59,
  L40 = 12.5,
  YEL = 0xf2c33c,
  DARK = 0x55657e,
  TYRE = 0x475368,
  PALE = 0xe9ecee,
  WHITE = 0xf6f5f0;
/** Colours of the invented shipping lines, the first five carry the names in LINES. */
export const BOX = [
  0xc9543f, 0x3f78b5, 0x4f9a78, 0xe0a23a, 0x5fb3a8, 0x2f5f9c, 0xd9743c, 0x6fa3c8, 0xb5495a, 0xdfe3e4, 0x9a5f52,
  0xc9ced2,
];
export const LINES = ['TOSAN', 'NAGISA', 'MIRANO', 'HOSHIO', 'SEIRO'];

// ---------------------------------------------------------------------------------------------- lettering
const G = Object.fromEntries(
  Object.entries({
    A: '0,0,5,10;5,10,10,0;2,4,8,4',
    C: '10,10,0,10;0,10,0,0;0,0,10,0',
    E: '10,10,0,10;0,10,0,0;0,0,10,0;0,5,8,5',
    G: '10,10,0,10;0,10,0,0;0,0,10,0;10,0,10,5;10,5,6,5',
    H: '0,0,0,10;10,0,10,10;0,5,10,5',
    I: '5,0,5,10',
    L: '0,10,0,0;0,0,10,0',
    M: '0,0,0,10;10,0,10,10;0,10,5,4;5,4,10,10',
    N: '0,0,0,10;10,0,10,10;0,10,10,0',
    O: '0,0,0,10;0,10,10,10;10,10,10,0;10,0,0,0',
    R: '0,0,0,10;0,10,10,10;10,10,10,5;10,5,0,5;4,5,10,0',
    S: '10,10,0,10;0,10,0,5;0,5,10,5;10,5,10,0;10,0,0,0',
    T: '0,10,10,10;5,10,5,0',
    1: '5,0,5,10',
    2: '0,10,10,10;10,10,10,5;10,5,0,5;0,5,0,0;0,0,10,0',
    3: '0,10,10,10;10,10,10,0;10,0,0,0;2,5,10,5',
    4: '0,10,0,5;0,5,10,5;10,10,10,0',
    6: '10,10,0,10;0,10,0,0;0,0,10,0;10,0,10,5;10,5,0,5',
    7: '0,10,10,10;10,10,4,0',
    8: '0,0,0,10;0,10,10,10;10,10,10,0;10,0,0,0;0,5,10,5',
    '-': '1,5,9,5',
    '>': '1,10,9,5;9,5,1,0',
    东: '1,8.6,9,8.6;4.6,10,2.6,5.6;2.6,5.6,8.6,5.6;5.6,7,5.6,0;3.2,3.6,1.4,1;7.6,3.6,9.4,1.2',
    浜: '.9,9.4,2,8.4;.3,6.5,1.5,5.6;.4,.4,2.2,3.4;8.2,10,4.6,8.8;4.6,8.8,4.6,3.7;4.6,6.6,9.4,6.6;7.6,6.6,7.6,3.7;3,3.7,10,3.7;5.4,2.8,3.4,.3;7.6,2.8,9.6,.3',
  }).map(([k, v]) => [k, v.split(';').map((q) => q.split(',').map((n) => n / 10))]),
);
G[0] = G.O;
G[5] = G.S;
/** Painted lettering of height h on a wall that faces yaw, (x, y, z) = middle of the foot line. Level, upright and slanting strokes lie on planes of their own. */
export function txt(mb, s, x, y, z, h, yaw, hex, mat = M.PLAIN, p0 = 0) {
  const wide = (c) => h * (c > '\u3000' ? 1 : c === '1' || c === 'I' ? 0.3 : 0.62),
    gap = h * 0.26;
  let X = -[...s].reduce((n, c) => n + wide(c) + gap, -gap) / 2;
  mb.push().translate(x, y, z).rotateY(yaw).use(hex, mat, p0);
  for (const c of s) {
    const w = wide(c),
      t = h * (c > '\u3000' ? 0.1 : 0.15);
    let k = 0;
    for (const [a, b, d, e] of G[c] || []) {
      const u0 = X + a * w,
        v0 = b * h,
        u1 = X + d * w,
        v1 = e * h,
        l = hypot(u1 - u0, v1 - v0),
        dx = (((u1 - u0) / l) * t) / 2,
        dy = (((v1 - v0) / l) * t) / 2,
        f = b === e ? 0.03 : a === d ? 0.055 : 0.08 + 0.025 * (k++ & 1),
        g = b === e ? 1 : 0;
      mb.quad(
        [u0 - dx * g + dy, v0 - dy * g - dx, f],
        [u1 + dx * g + dy, v1 + dy * g - dx, f],
        [u1 + dx * g - dy, v1 + dy * g + dx, f],
        [u0 - dx * g - dy, v0 - dy * g + dx, f],
      );
    }
    X += w + gap;
  }
  mb.pop();
}

// ---------------------------------------------------------------------------------------------- small parts
/** Flat bar seen from both sides. */
export function bar(mb, a, b, ux, uy, uz) {
  const p = [a[0] - ux, a[1] - uy, a[2] - uz],
    q = [b[0] - ux, b[1] - uy, b[2] - uz],
    r = [b[0] + ux, b[1] + uy, b[2] + uz],
    t = [a[0] + ux, a[1] + uy, a[2] + uz];
  mb.quad(p, q, r, t);
  mb.quad(q, p, t, r);
}
/** Wheels with axle along z ('z') or along x ('x') standing on height y. */
function wheels(mb, pts, r, w, axis, y = 0) {
  mb.use(TYRE);
  for (const [x, z] of pts) {
    mb.push().translate(x, y + r, z);
    if (axis === 'z') mb.rotateX(PI / 2);
    else mb.rotateZ(PI / 2);
    mb.cyl(0, -w / 2, 0, r, w, 8, { capBottom: true });
    mb.pop();
  }
}
/** One container, long side along x, base centre (x, y, z). faces: f(+z) b l r t(op) u(nderside). */
export function cont(mb, x, y, z, L, hex, faces = 'fblrt') {
  const a = x - L / 2,
    b = x + L / 2,
    c = z - CW / 2,
    d = z + CW / 2,
    Y = y + CH;
  for (const f of faces)
    if (f === 'f') mb.facade(a, d, b, d, y, Y, M.CONTAINER, L, CH, hex);
    else if (f === 'b') mb.facade(b, c, a, c, y, Y, M.CONTAINER, L, CH, hex);
    else if (f === 'r') mb.facade(b, d, b, c, y, Y, M.CONTAINER, CW, CH, hex);
    else if (f === 'l') mb.facade(a, c, a, d, y, Y, M.CONTAINER, CW, CH, hex);
    else
      mb.use(
        mixHex(hex, f === 't' ? WHITE : 0x3a4660, f === 't' ? 0.16 : 0.35),
        f === 't' ? M.CORRUGATED : M.PLAIN,
      ).box(a, y, c, b, Y, d, f === 't' ? 'Y' : 'y');
}
/** Spreader with head block, ropes up to height top, and the box it holds (hex) with its underside on y. */
function hook(mb, lod, y, z, top, hex, L = 12.1) {
  const t = hex ? y + CH : y + 0.35;
  if (hex) cont(mb, 0, y, z, L, hex, lod ? 'fblrt' : 'fblrtu');
  if (lod > 1) return;
  mb.use(DARK);
  for (const [a, b] of lod
    ? [
        [-1.9, 0],
        [1.9, 0],
      ]
    : [
        [-1.9, -0.7],
        [1.9, -0.7],
        [-1.9, 0.7],
        [1.9, 0.7],
      ])
    mb.cbox(a, t + 0.9, z + b, lod ? 0.2 : 0.08, top - t - 0.9, lod ? 0.2 : 0.08, 'xXzZ');
  mb.use(YEL).cbox(0, t + 0.4, z, 4.6, 0.55, 1.7, 'xXyYzZ');
  if (lod) return;
  for (const e of [-0.95, 0.95]) mb.cbox(0, t + 0.06, z + e, L - 0.3, 0.32, 0.3, 'xXyYzZ');
  for (const e of [-1, 1]) mb.cbox(e * (L / 2 - 0.35), t + 0.08, z, 0.42, 0.28, 1.6, 'xXyYzZ');
}

// ---------------------------------------------------------------------------------------------- ship-to-shore crane
export const SEAZ = 160.5,
  GAUGE = 30;
/**
 * Ship-to-shore gantry. Frame: x along the quay, +z to the sea, origin on the sea side rail (quay edge at +4.5), land side rail at -30.
 * o: hex, boomHex, band (second colour of the boom), house, gy (underside of the girders), boom (length), apex, up (degrees, 0 = down), tz (trolley), ly (height of the hanging box),
 *    box (colour, 0 = empty), diag 'V' | 'N' | 'X', portal (height of the portal ties), truss (old lattice type), no.
 */
export function crane(mb, lod, o, glow = null) {
  const { hex, gy = 33, boom = 40.5, apex = 57, up = 0, truss = false, portal = 13, diag = 'V', no = 1 } = o,
    bh = o.boomHex ?? hex,
    W = 9,
    B = -GAUGE,
    R = B - 17,
    near = !lod,
    f = lod ? 1.3 : 1,
    gh = truss ? 2.8 : 2,
    all = lod ? 'xXzZ' : 'xXyYzZ',
    XS = [-W, W],
    S = near ? 1 : 0;
  // travelling gear, sills, legs, portal
  for (const z of [0, B]) {
    for (const x of XS) {
      if (near) {
        mb.use(YEL).box(x - 3.1, 1.55, z - 0.42, x + 3.1, 2.25, z + 0.42, 'xXyYzZ');
        mb.use(mixHex(hex, 0x3a4660, 0.3));
        for (const e of [-1.75, 1.75]) mb.box(x + e - 1.35, 0.7, z - 0.36, x + e + 1.35, 1.56, z + 0.36, 'xXyzZ');
        wheels(
          mb,
          [-2.5, -1, 1, 2.5].map((e) => [x + e, z]),
          0.42,
          0.5,
          'z',
          0.06,
        );
        mb.use(C.red).cbox(x + sign(x) * 3.3, 1.6, z, 0.42, 0.5, 0.6, 'xXyYzZ');
      } else if (lod < 2) mb.use(mixHex(YEL, 0x55657e, 0.5)).box(x - 3.3, 0, z - 0.74, x + 3.3, 2.3, z + 0.74, 'xXzZ');
      mb.use(hex).box(x - 0.72 * f, lod > 1 ? 0 : 3.8, z - 0.65 * f, x + 0.72 * f, gy - 1.7, z + 0.65 * f, 'xXzZ');
    }
    if (lod < 2) mb.use(hex).box(-W - 1.4, 2.2, z - 0.6, W + 1.4, 3.8, z + 0.6, all);
    mb.use(hex).box(-W - 1.1, gy - 1.7, z - 0.75 * f, W + 1.1, gy, z + 0.75 * f, 'xXyYzZ');
    if (lod < 2) mb.box(-W + 0.7, portal + 0.1, z - 0.42, W - 0.7, portal + 1.5, z + 0.42, near ? 'yYzZ' : 'zZ');
  }
  for (const x of XS) {
    mb.use(hex).box(x - 0.5, portal, B + 0.6, x + 0.5, portal + 1.6, -0.6, near ? 'xXyY' : 'xX');
    if (lod > 1) continue;
    mb.box(x - 0.42, gy - 1.5, B + 0.7, x + 0.42, gy - 0.35, -0.7, near ? 'xXyY' : 'xX');
    const T = (a, b, r = 0.36) => {
        mb.use(hex);
        if (near && !truss) mb.tube([a, b], r, 8);
        else mb.beam(a, b, r * (lod ? 2.2 : 1.6), r * (lod ? 2.2 : 1.6), false);
      },
      lo = portal + 1.4,
      hi = gy - 1.3;
    if (diag === 'V') {
      T([x, lo, B + 0.8], [x, hi, B / 2 - 0.9]);
      T([x, lo, -0.8], [x, hi, B / 2 + 0.9]);
    } else if (diag === 'N') T([x, lo, B + 0.8], [x, hi, -0.8], 0.44);
    else {
      T([x, lo, B + 0.8], [x, hi, -0.8], 0.3);
      T([x + (near ? 0.02 : 0), lo, -0.8], [x, hi, B + 0.8], 0.26);
    }
    if (near) T([x, 3.7, B + 0.8], [x, portal + 0.1, -9], 0.24);
  }
  // girders over the quay and the boom
  const lattice = (z0, z1, y0, h, col) => {
    // box truss: four chords, posts, crossing laces
    const n = max(1, Math.round((z1 - z0) / (near ? 4.2 : 9))),
      s = (z1 - z0) / n,
      w = 2.7,
      c = near ? 0.34 : 0.55,
      l = near ? 0.17 : 0.34;
    mb.use(col);
    for (const x of [-w, w])
      for (const y of [y0 + c / 2, y0 + h - c / 2])
        mb.box(x - c / 2, y - c / 2, z0, x + c / 2, y + c / 2, z1, 'xXyYzZ');
    for (let i = 0; i < n; i++) {
      const a = z0 + i * s,
        b = a + s,
        k = i & 1;
      for (const x of [-w, w]) {
        mb.beam([x, k ? y0 + h - c : y0 + c, a + 0.1], [x, k ? y0 + c : y0 + h - c, b - 0.1], l, l, false);
        if (near) mb.cbox(x, y0 + c, b - 0.1, 0.13, h - 2 * c, 0.13, 'xXzZ');
      }
      if (near) {
        mb.box(-w + c / 2, y0 + 0.08, b - 0.16, w - c / 2, y0 + 0.26, b - 0.02, 'yYzZ');
        mb.beam([k ? -w : w, y0 + h - 0.12, a + 0.1], [k ? w : -w, y0 + h - 0.12, b - 0.2], 0.12, 0.12, false);
      }
    }
  };
  const boxes = (z0, z1, y0, h, col, w = 0.55) => {
    mb.use(col);
    if (lod > 1) mb.box(-3 - w, y0, z0, 3 + w, y0 + h, z1, 'xXyYzZ');
    else for (const x of [-3.2, 3.2]) mb.box(x - w * f, y0, z0, x + w * f, y0 + h, z1, 'xXyYzZ');
  };
  const ties = (z0, z1, y0) => {
    if (truss || lod > 1) return;
    const n = near ? Math.round((z1 - z0) / 8) : 2;
    mb.use(bh);
    for (let i = 0; i <= n; i++) {
      const z = z0 + ((z1 - z0) * i) / n;
      mb.box(-2.66, y0 + 0.5, z - 0.24, 2.66, y0 + 1.3, z + 0.24, near ? 'yYzZ' : 'yY');
    }
  };
  const walk = (z0, z1, y, sides) => {
    if (!near) return;
    for (const s of sides) {
      const a = s * (truss ? 3 : 3.8),
        b = a + s * 1.05;
      mb.use(0xaebbc6).box(a, y, z0, b, y + 0.1, z1, 'xXyYzZ');
      rail(
        mb,
        [
          [b - s * 0.05, y + 0.1, z0 + 0.1],
          [b - s * 0.05, y + 0.1, z1 - 0.1],
        ],
        YEL,
        1.05,
        5,
        true,
      );
    }
  };
  if (truss) lattice(R, 2.4, gy, gh, hex);
  else {
    boxes(R, 2.4, gy, gh, hex);
    ties(R + 0.4, 2, gy);
  }
  walk(R, 2.2, gy + 0.85, [-1, 1]);
  const th = (up * PI) / 180,
    Y0 = gy + 1,
    Z0 = 2.95,
    onBoom = (l, y) => [Y0 + cos(th) * y + sin(th) * l, Z0 + cos(th) * l - sin(th) * y]; // point of the boom at length l, height y over its axis -> [y, z]
  mb.push().translate(0, Y0, Z0).rotateX(-th);
  if (truss) lattice(0.25, boom, -0.95, gh - 0.3, bh);
  else if (o.band && lod < 2) {
    const n = 4,
      a = boom * 0.55;
    boxes(0.25, a, -0.92, 1.8, bh, 0.5);
    for (let i = 0; i < n; i++)
      boxes(a + ((boom - a) * i) / n, a + ((boom - a) * (i + 1)) / n, -0.92, 1.8, i & 1 ? bh : o.band, 0.5);
  } else boxes(0.25, boom, -0.92, 1.8, bh, 0.5);
  ties(1.4, boom - 0.35, -0.9);
  walk(0.6, boom, -0.1, [1]);
  if (near) {
    mb.use(DARK);
    for (const x of [-3.2, 3.2]) mb.box(x - 0.28, -0.4, -0.8, x + 0.28, 0.42, 0.4, 'xXyY');
    mb.use(YEL).box(-2.4, -0.7, boom, 2.4, 0.5, boom + 0.35, 'xXyYZ');
    for (let l = 7; l < boom; l += 9) {
      mb.use(DARK).cbox(-3.95, -0.6, l, 0.5, 0.34, 0.7, 'xXYzZ');
      mb.use(0xfff0cc, M.EMISSIVE, 80).cbox(-3.95, -0.6, l, 0.5, 0.34, 0.7, 'y');
    }
  }
  if (lod < 2) spark(mb, 0, 0.62, boom - 0.5, lod ? 0.9 : 0.55, 0xff4b3a, false);
  mb.pop();
  // A-frame, stays
  const AZ = -1.6,
    foot = 6.2,
    at = (k) => [foot + (1.9 - foot) * k, gy + (apex - gy) * k, AZ * k],
    ab = 0.86 * f;
  mb.use(hex);
  for (const s of [-1, 1]) {
    const p = at(1);
    mb.beam([s * foot, gy - 0.4, 0], [s * p[0], apex, AZ], ab, ab, false);
  }
  if (lod < 2) {
    for (const k of near ? [0.42, 0.72] : [0.55]) {
      const p = at(k);
      mb.use(hex).box(-p[0], p[1] - 0.35, p[2] - 0.3, p[0], p[1] + 0.35, p[2] + 0.3, near ? 'yYzZ' : 'zZ');
    }
  }
  mb.use(hex).box(-3.9, apex - 0.5, AZ - 0.95, 3.9, apex + 0.75, AZ + 0.95, 'xXyYzZ');
  mb.use(o.stay ?? hex);
  for (const s of [-1, 1])
    if (near)
      mb.tube(
        [
          [s * 2.7, apex + 0.1, AZ - 0.8],
          [s * 3.2, gy + gh - 0.1, B + 1.4],
        ],
        0.27,
        7,
      );
    else mb.beam([s * 2.7, apex, AZ - 0.8], [s * 3.2, gy + gh - 0.1, B + 1.4], 0.6, 0.6, false);
  for (const [k, x] of [
    [0.55, 3.45],
    [0.93, 2.95],
  ]) {
    // drawbars: straight when the boom is down, folded and hanging when it is up
    if (lod > 1 && k < 0.9) continue;
    const A = [apex + 0.5, AZ + 0.7],
      P = onBoom(boom * k, 0.9),
      len = hypot(apex - 0.4 - Y0, Z0 + boom * k - A[1]),
      v = [P[0] - A[0], P[1] - A[1]],
      b = [sin(th), cos(th)],
      l2 = (len * len - v[0] * v[0] - v[1] * v[1]) / (2 * (len - v[0] * b[0] - v[1] * b[1])); // the outer link lies along the raised boom
    const pts = up > 30 ? [A, onBoom(boom * k - l2, 1.5), P] : [A, P];
    mb.use(o.stay ?? hex);
    for (const s of [-1, 1])
      for (let i = 0; i + 1 < pts.length; i++) {
        const a = [s * x, ...pts[i]],
          b = [s * x, ...pts[i + 1]];
        if (near) mb.beam(a, b, 0.26, 0.42);
        else mb.beam(a, b, 0.55, 0.6, false);
      }
  }
  // machinery house, trolley with cabin and load
  const h0 = gy + gh + 0.3,
    h1 = h0 + (truss ? 3.6 : 4.8),
    hz = R + 0.8,
    hd = truss ? 9.5 : 13.4;
  mb.use(o.house ?? PALE, M.METAL_PANEL).box(-3.5, lod ? h0 - 0.3 : h0, hz, 3.5, h1, hz + hd, 'xXzZ');
  mb.use(0x9fb4c4, M.ROOF_METAL).box(-3.75, h1, hz - 0.25, 3.75, h1 + 0.24, hz + hd + 0.25, near ? 'xXyYzZ' : 'Y');
  const tz = o.tz ?? -16,
    tb = gy + gh + 0.12,
    off = truss ? 2.4 : 2.2;
  if (lod < 2) mb.use(mixHex(hex, 0x3a4660, 0.2)).box(-3.9, tb, tz - off, 3.9, tb + 0.8, tz + off, 'xXyYzZ');
  const y = o.box ? o.ly : gy - 5.4;
  if (lod < 2 || o.box) hook(mb, lod, y, tz, tb, o.box);
  if (near) {
    mb.use(0xb9c4cc).box(-3.95, gy + gh + 0.02, hz - 0.45, 3.95, h0, hz + hd + 0.45, 'xXyYzZ');
    mb.use(DARK, M.PLAIN);
    for (const s of [-1, 1]) {
      const x = s * 3.53;
      mb.facade(
        x,
        s > 0 ? hz + 5 : hz + 1.2,
        x,
        s > 0 ? hz + 1.2 : hz + 5,
        h0 + 1,
        h0 + 2.8,
        M.LOUVER,
        1.2,
        1.8,
        0x9fb2c0,
      );
      mb.use(0xbfe0f0, M.EMISSIVE, 24).quad(
        ...[
          [x, h0 + 1.5, s > 0 ? hz + 8.6 : hz + 6.4],
          [x, h0 + 1.5, s > 0 ? hz + 6.4 : hz + 8.6],
          [x, h0 + 2.6, s > 0 ? hz + 6.4 : hz + 8.6],
          [x, h0 + 2.6, s > 0 ? hz + 8.6 : hz + 6.4],
        ],
      );
    }
    mb.use(0xc3ced6, M.METAL_PANEL)
      .cbox(-1.6, h1 + 0.24, hz + 3, 2, 1.1, 2.4)
      .cbox(1.5, h1 + 0.24, hz + hd - 3, 1.6, 0.8, 1.6);
    txt(
      mb,
      truss ? 'HIGASHIHAMA' : '东浜',
      0,
      h0 + (truss ? 1.2 : 1),
      hz,
      truss ? 0.7 : 2.6,
      PI,
      truss ? DARK : C.deep,
    );
    const cz = tz - off - 1.2,
      cy = gy - 3.2;
    mb.use(0x9fd0e8, M.GLASS).box(-1.05, cy + 0.12, cz - 1.05, 1.05, cy + 2.3, cz + 1.05, 'xXzZ');
    mb.use(PALE)
      .box(-1.2, cy - 0.1, cz - 1.2, 1.2, cy + 0.12, cz + 1.2, 'xXyYzZ')
      .box(-1.2, cy + 2.3, cz - 1.2, 1.2, cy + 2.5, cz + 1.2, 'xXyYzZ');
    mb.use(DARK);
    for (const x of [-0.9, 0.9]) mb.cbox(x, cy + 2.5, cz + 0.8, 0.16, tb - cy - 2.5, 0.16, 'xXzZ');
    mb.box(-1, tb + 0.1, cz + 0.6, 1, tb + 0.3, tz - off, 'xXyYz');
    mb.use(0xfff0cc, M.EMISSIVE, 60).box(-0.8, cy + 2.24, cz - 0.8, 0.8, cy + 2.24, cz + 0.8, 'y');
    // stairs behind the land side leg, cable reel, floodlights, boards
    mb.use(0xaebbc6).box(5.2, 2.02, B - 6.8, 9, 2.2, B - 0.5, 'xXyYzZ');
    stairTower(mb, 5.8, B - 6.3, 2.5, 5.2, 2.2, gy + 0.95, 6.2, 0xb9c5cf);
    ladder(mb, 7, B - 6.85, 0.05, 2.2, PI);
    mb.use(0xaebbc6).box(truss ? 4.1 : 4.9, gy + 0.72, B - 6.1, 5.9, gy + 0.82, B - 5.2, 'xXyYzZ');
    mb.push()
      .translate(-4.6, 4.9, B - 0.75)
      .rotateX(PI / 2)
      .use(C.red)
      .cyl(0, -0.55, 0, 2, 0.14, 14, { capBottom: true })
      .cyl(0, 0.1, 0, 2, 0.14, 14, { capBottom: true })
      .use(DARK)
      .cyl(0, -0.41, 0, 1.45, 0.51, 12, { cap: false })
      .pop();
    for (const [x, z, a] of [
      [-6, 0.5, 0],
      [6, 0.5, 0],
      [-6, B - 0.5, PI],
      [3, B - 0.5, PI],
    ])
      flood(mb, x, portal + 1.5, z, a, 1.8);
    for (const z of [-7, -14, -22])
      for (const s of [-1, 1]) {
        mb.use(DARK).cbox(s * 4.32, gy + 0.5, z, 0.7, 0.34, 0.8, 'xXzZ');
        mb.use(0xfff0cc, M.EMISSIVE, 80).cbox(s * 4.32, gy + 0.5, z, 0.7, 0.34, 0.8, 'y');
      }
    txt(mb, `HIGASHIHAMA ${no}`, 0, gy - 1.35, 0.76, 1, 0, WHITE);
    txt(mb, `HIGASHIHAMA ${no}`, 0, gy - 1.35, B - 0.76, 1, PI, WHITE);
    mb.use(WHITE).box(-2.2, portal - 1.9, 0.44, 2.2, portal + 1.8, 0.6, 'xXyYZz');
    txt(mb, String(no), 0, portal - 1.3, 0.6, 2.5, 0, C.deep);
    mb.use(WHITE).box(-2.2, portal - 1.9, B - 0.6, 2.2, portal + 1.8, B - 0.44, 'xXyYzZ');
    txt(mb, String(no), 0, portal - 1.3, B - 0.6, 2.5, PI, C.deep);
    // head of the A-frame: platform, sheaves, mast
    mb.use(0xaebbc6).box(-4.4, apex + 0.78, AZ - 1.5, 4.4, apex + 0.9, AZ + 1.5, 'xXyYzZ');
    rail(
      mb,
      [
        [-4.3, apex + 0.9, AZ - 1.4],
        [4.3, apex + 0.9, AZ - 1.4],
        [4.3, apex + 0.9, AZ + 1.4],
        [-4.3, apex + 0.9, AZ + 1.4],
        [-4.3, apex + 0.9, AZ - 1.4],
      ],
      YEL,
      1.05,
      4,
      true,
    );
    mb.use(DARK).cbox(0, apex + 0.9, AZ, 2.4, 0.8, 0.8);
    mb.use(0xb9c5cf).cbox(3.4, apex + 0.9, AZ, 0.14, 2.2, 0.14, 'xXzZ');
    spark(mb, 3.4, apex + 3.1, AZ, 0.55, 0xff4b3a, false);
    mb.use(DARK);
    for (const s of [-1, 1]) {
      const P = onBoom(boom * 0.76, 0.9);
      bar(mb, [s * 0.9, apex + 1.4, AZ], [s * 0.9, P[0], P[1]], 0.05, 0, 0);
      bar(mb, [s * 0.9, apex + 1.4, AZ], [s * 0.9, h1 + 0.2, hz + hd - 1], 0.05, 0, 0);
    }
    if (glow) {
      halo(glow, 3.4, apex + 3.4, AZ, 2, 0xff4636, 0.8, GLOW.BEACON);
      const P = onBoom(boom - 0.5, 0.9);
      halo(glow, 0, P[0], P[1], 2, 0xff4636, 0.8, GLOW.BEACON);
      for (const z of [-7, -22]) for (const s of [-1, 1]) halo(glow, s * 4.32, gy + 0.3, z, 2.6, 0xffe9bd, 0.5);
      if (!up) for (const l of [16, 34]) halo(glow, -3.95, gy + 0.2, Z0 + l, 2.4, 0xffe9bd, 0.5);
    }
  }
}

// ---------------------------------------------------------------------------------------------- yard machines
export const RTG = 12.2;
/** Rubber-tyred gantry over one block: legs at z = -12.2 and +12.2, drives along x. */
export function rtg(mb, lod, { hex, hex2 = hex, tz = 0, ly = 15, box = 0, no = 1 }, glow = null) {
  const H = 19.4,
    near = !lod,
    f = lod ? 1.35 : 1;
  if (lod > 1) {
    mb.use(hex2).box(-2, H, -13.6, 2, H + 1.5, 13.6, 'xXyY');
    mb.use(hex);
    for (const z of [-RTG, RTG]) mb.box(-3.4, 0, z - 0.3, 3.4, H, z + 0.3, 'zZ');
    return;
  }
  for (const z of [-RTG, RTG]) {
    mb.use(hex).box(-5.3, 1.35, z - 0.38, 5.3, 2.2, z + 0.38, near ? 'xXyYzZ' : 'xXzZ');
    for (const s of [-1, 1]) mb.beam([s * 3.9, 2.1, z], [s * 2.3, H + 0.1, z], 0.62 * f, 0.72 * f, false);
    mb.box(-3.1, 10, z - 0.24, 3.1, 10.6, z + 0.24, near ? 'yYzZ' : 'zZ');
    if (!near) {
      mb.use(TYRE).box(-4.9, 0, z - 0.4, 4.9, 1.35, z + 0.4, 'zZ');
      continue;
    }
    wheels(
      mb,
      [
        [-4.35, z],
        [-2.75, z],
        [2.75, z],
        [4.35, z],
      ],
      0.78,
      0.62,
      'z',
      0.03,
    );
    mb.use(DARK);
    for (const e of [-3.55, 3.55]) mb.cbox(e, 0.72, z, 1, 0.66, 0.42, 'xXyzZ');
  }
  mb.use(hex2);
  for (const x of [-1.9, 1.9]) mb.box(x - 0.42 * f, H, -14, x + 0.42 * f, H + 1.5, 14, near ? 'xXyYzZ' : 'xXyY');
  for (const z of [-13.6, 13.6]) mb.box(-1.46, H + 0.2, z - 0.3, 1.46, H + 1.2, z + 0.3, near ? 'yYzZ' : 'zZ');
  mb.use(PALE, M.METAL_PANEL).cbox(0, H + 1.66, tz, 5, 1.9, 3.4, 'xXyYzZ');
  hook(mb, lod, box ? ly : 16.6, tz, H + 1.66, box);
  if (!near) return;
  mb.use(0x9fd0e8, M.GLASS).cbox(-1.9, H - 2.6, tz + 2.9, 1.5, 2.2, 1.7, 'xXzZ');
  mb.use(PALE)
    .cbox(-1.9, H - 0.4, tz + 2.9, 1.8, 0.18, 2, 'xXyYzZ')
    .cbox(-1.9, H - 2.78, tz + 2.9, 1.8, 0.18, 2, 'xXyYzZ');
  mb.use(DARK).cbox(-1.9, H - 0.22, tz + 2.1, 0.2, 2, 0.2, 'xXzZ');
  mb.use(0xb9c4cc, M.METAL_PANEL).box(-1.9, 2.22, RTG + 0.5, 2.1, 4.7, RTG + 1.9, 'xXyYzZ');
  mb.use(hex).box(-2, 2, RTG + 0.3, 2.2, 2.2, RTG + 2, 'xXyYzZ');
  ladder(mb, 4.6, RTG + 0.45, 0.3, 10, PI / 2);
  mb.use(0xaebbc6).box(-3.6, H + 0.5, -13.8, -2.4, H + 0.6, 13.8, 'xXyYzZ');
  rail(
    mb,
    [
      [-3.5, H + 0.6, -13.7],
      [-3.5, H + 0.6, 13.7],
    ],
    YEL,
    1.05,
    5,
    true,
  );
  for (const s of [-1, 1]) {
    const x = s * 2.32;
    txt(mb, `RT-0${no}`, x, H + 0.35, 0, 0.85, (s * PI) / 2, mixHex(hex, 0x3a4660, 0.55));
    for (const z of [-8, 8]) {
      mb.use(DARK).cbox(s * 1.9, H - 0.34, z, 0.8, 0.36, 0.6, 'xXzZ');
      mb.use(0xfff0cc, M.EMISSIVE, 80).cbox(s * 1.9, H - 0.34, z, 0.8, 0.36, 0.6, 'y');
      if (glow && s > 0) halo(glow, s * 1.9, H - 0.5, z, 2.2, 0xffe9bd, 0.45);
    }
  }
  spark(mb, 1.9, H + 1.5, 13, 0.4, 0xff9a3a, false);
}
/** Straddle carrier over one row of boxes along z. */
export function straddle(mb, lod, { hex, box = 0, y = 5.6 }) {
  const H = 11.2,
    l = 4.4,
    w = 2.06;
  if (lod > 1) return;
  mb.use(hex);
  for (const s of [-1, 1]) {
    mb.box(s * w - 0.3, lod ? 0.2 : 1, -l - 0.5, s * w + 0.3, 1.8, l + 0.5, lod ? 'xXzZ' : 'xXyYzZ');
    for (const z of [-l, l]) mb.box(s * w - 0.24, 1.8, z - 0.38, s * w + 0.24, H, z + 0.38, 'xXzZ');
    mb.box(s * w - 0.32, H, -l - 0.6, s * w + 0.32, H + 0.8, l + 0.6, 'xXyYzZ');
    if (!lod)
      wheels(
        mb,
        [
          [s * w, -3.9],
          [s * w, -1.4],
          [s * w, 1.4],
          [s * w, 3.9],
        ],
        0.7,
        0.5,
        'x',
        0.03,
      );
  }
  mb.use(PALE, M.METAL_PANEL).box(-1.7, H + 0.15, -1.6, 1.7, H + 1.7, 2.6, 'xXyYzZ');
  if (box) {
    mb.push().rotateY(PI / 2);
    cont(mb, 0, y, 0, 8, box, lod ? 'fblrt' : 'fblrtu');
    mb.pop();
  }
  if (lod) return;
  const t = box ? y + CH : 6.6;
  mb.use(YEL).box(-1.05, t + 0.08, -3.9, 1.05, t + 0.42, 3.9, 'xXyYzZ');
  mb.use(DARK);
  for (const a of [-0.8, 0.8])
    for (const b of [-1.2, 1.2]) mb.cbox(a, t + 0.42, b, 0.08, H + 0.15 - t - 0.42, 0.08, 'xXzZ');
  mb.use(0x9fd0e8, M.GLASS).box(0.1, H - 1.9, l + 0.66, 1.7, H + 0.2, l + 2.1, 'xXzZ');
  mb.use(PALE)
    .box(0, H + 0.2, l + 0.62, 1.8, H + 0.38, l + 2.2, 'xXyYzZ')
    .box(0, H - 2.08, l + 0.62, 1.8, H - 1.9, l + 2.2, 'xXyYzZ');
  ladder(mb, 2.4, -2.6, 0.4, H, PI / 2);
  mb.use(0xfff0cc, M.EMISSIVE, 80).cbox(-w, H - 0.3, l + 0.45, 0.5, 0.25, 0.1, 'xXyZ');
}
/** Reach stacker, front +z, box held across. */
export function reach(mb, lod, { hex, box = 0, y = 3 }) {
  if (lod > 1) return;
  mb.use(hex).box(-1.55, 0.95, -4.4, 1.55, 1.8, 2.8, 'xXyYzZ').box(-1.65, 0.7, -5.4, 1.65, 2.5, -4.42, 'xXyYzZ');
  mb.beam([0, 3.4, -4], [0, y + CH + 1.5, 4.8], 0.8, 0.9);
  if (box) cont(mb, 0, y, 5.8, 12.1, box, lod ? 'fblrt' : 'fblrtu');
  const t = box ? y + CH : y + 1;
  if (lod) return;
  mb.use(YEL);
  for (const e of [-0.92, 0.92]) mb.cbox(0, t + 0.06, 5.8 + e, 11.8, 0.3, 0.3, 'xXyYzZ');
  mb.cbox(0, t + 0.38, 5.6, 2.2, 0.6, 2.1, 'xXyYzZ');
  mb.use(DARK).box(-0.5, 1.8, -4.3, 0.5, 3.3, -3.5, 'xXzZ');
  for (const e of [-0.62, 0.62])
    mb.use(0xc9d2d8).beam([e, 1.9, 0.6], [e, 3.4 + (y + CH - 1.9) * 0.6, 1.3], 0.24, 0.24, false);
  mb.use(0x9fd0e8, M.GLASS).box(-1.5, 1.82, -2.8, -0.55, 3.3, -0.9, 'xXzZ');
  mb.use(PALE).box(-1.6, 3.3, -2.9, -0.48, 3.46, -0.8, 'xXyYzZ');
  wheels(
    mb,
    [
      [-1.95, 1.9],
      [1.95, 1.9],
    ],
    0.9,
    0.74,
    'x',
    0.03,
  );
  wheels(
    mb,
    [
      [-1.9, -3.2],
      [1.9, -3.2],
    ],
    0.72,
    0.6,
    'x',
    0.03,
  );
}
