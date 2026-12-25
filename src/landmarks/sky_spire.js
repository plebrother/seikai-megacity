// 云顶塔 Sky Spire, 634 m. Free-standing tube of steel pipes: the plan is a rounded triangle at the ground and turns, while twisting by 60
// degrees, into a circle at 300 m. Diagrid and ring pipes, three ridge columns, concrete core, two observation decks (345 and 445 m),
// antenna mast from 499 m. Around the foot a U-shaped shopping podium steps back in planted terraces ("cloud stairs") with an aquarium
// drum and a planetarium dome; the plaza in front lies on a canal basin crossed by three foot bridges.
import { M } from '../../core/matids.js';
import { signedArea } from '../../core/geo.js';
import { gardenTree, shrub, hedge, planter } from '../../core/plantkit.js';
import {
  bar,
  pipe,
  skin,
  circle,
  balustrade,
  steps,
  lamp,
  bench,
  parasol,
  flagpole,
  letters,
  lawn,
  farTree,
  mix3,
  UP,
} from './seikai_tower.js';

const STEEL = 0xf5f6f5,
  RING = 0xf7f7f4,
  RIDGE = 0xb9d4ee,
  CORE = 0xbfd8f0,
  WHITE = 0xf4f4f0,
  GLASS = 0x8fc4ea,
  PALE = 0xb5d8f2,
  P0 = 0.9;
/** White pipe steel. GLASS mixes in the sky, which keeps the shaded side of the thin pipes light from far away. */
const steel = (mb) => mb.use(STEEL, M.GLASS);
const lerpT = (T) => (y) => {
  let i = 1;
  while (i < T.length - 1 && T[i][0] < y) i++;
  const [a, b] = [T[i - 1], T[i]],
    t = Math.max(0, Math.min(1, (y - a[0]) / (b[0] - a[0]))),
    m = (p, q) => (q[1] - p[1]) / (q[0] - p[0]),
    m0 = i > 1 ? (m(T[i - 2], a) + m(a, b)) / 2 : m(a, b),
    m1 = i < T.length - 1 ? (m(a, b) + m(b, T[i + 1])) / 2 : m(a, b),
    h = b[0] - a[0];
  return (
    a[1] * (1 + 2 * t) * (1 - t) ** 2 +
    m0 * h * t * (1 - t) ** 2 +
    b[1] * t * t * (3 - 2 * t) +
    m1 * h * t * t * (t - 1)
  );
};
// The plan is a triangle (corner distance TRI) swept by a circle (radius RAD): TRI falls to zero, so the outline becomes round.
const TRI = lerpT([
    [0, 30.5],
    [60, 23.4],
    [120, 16.6],
    [200, 8.2],
    [260, 3],
    [310, 0],
    [700, 0],
  ]),
  RAD = lerpT([
    [0, 7.6],
    [100, 9.4],
    [200, 11.8],
    [300, 14.2],
    [345, 14.4],
    [450, 11],
    [500, 7.4],
  ]);
const TWIST = (y) => -Math.PI / 2 + (Math.PI / 3) * Math.min(1.45, y / 300);
/** Point of the outline at height y; t in 0..1 is the share of the perimeter from corner 0. grow moves it outwards. Returns [x, y, z, nx, nz]. */
function rim(y, t, grow = 0) {
  const T = TRI(y),
    r = RAD(y),
    side = Math.sqrt(3) * T,
    arc = ((2 * Math.PI) / 3) * r,
    one = side + arc;
  let s = (((t % 1) + 1) % 1) * 3,
    k = Math.floor(s);
  let d = (s - k) * one;
  const a0 = TWIST(y) + (k * 2 * Math.PI) / 3;
  let a,
    e = 0;
  if (d < arc / 2) a = a0 + d / r;
  else if (d < arc / 2 + side) {
    a = a0 + Math.PI / 3;
    e = (d - arc / 2) / side;
  } else {
    a = a0 + Math.PI / 3 + (d - arc / 2 - side) / r;
    e = 1;
  }
  const a1 = a0 + (2 * Math.PI) / 3,
    cx = T * (Math.cos(a0) * (1 - e) + Math.cos(a1) * e),
    cz = T * (Math.sin(a0) * (1 - e) + Math.sin(a1) * e),
    nx = Math.cos(a),
    nz = Math.sin(a);
  return [cx + nx * (r + grow), y, cz + nz * (r + grow), nx, nz];
}
const ringAt = (y, n, grow) =>
  Array.from({ length: n }, (_, i) => {
    const p = rim(y, i / n, grow);
    return [p[0], p[2]];
  });

function lattice(mb, lod) {
  const N = lod ? 9 : 15,
    thick = (y) => (lod ? 1.75 - y * 0.0011 : 1.3 - y * 0.0007),
    levels = (a, b, n, g) => Array.from({ length: n + 1 }, (_, i) => a + (b - a) * (i / n + g * (i / n) * (1 - i / n)));
  const tube = (p, q, r, nr) => (lod ? bar(mb, p, q, nr, r, r) : pipe(mb, p, q, r / 2, r / 2, r > 1 ? 8 : 6));
  const runs = lod
    ? [levels(14, 336, 10, 0.2), levels(362, 440, 3, 0), levels(458, 498, 2, 0)]
    : [levels(14, 336, 22, 0.24), levels(362, 440, 6, 0), levels(458, 498, 4, 0)];
  let odd = 0;
  for (const L of runs) {
    for (let k = 0; k < L.length - 1; k++, odd ^= 1)
      for (let i = 0; i < N; i++) {
        const y0 = L[k],
          y1 = L[k + 1],
          a = rim(y0, (i + odd / 2) / N),
          w = thick((y0 + y1) / 2),
          nr = [a[3], 0, a[4]];
        steel(mb);
        for (const s of [-0.5, 0.5])
          tube(a, rim(y1, (i + odd / 2 + s) / N), w * 2 * (lod ? 0.62 : 0.5) * (s > 0 ? 1 : 0.97), nr);
        if (k % 2 === 0 || (!lod && y0 < 80)) {
          const b = rim(y0, (i + 1 + odd / 2) / N);
          mb.use(RING, M.PLAIN);
          tube(a, b, w * (lod ? 0.9 : 0.66), nr);
        }
      }
  }
  // three ridge columns show the twist; lit at night
  for (let c = 0; c < 3; c++) {
    if (lod) {
      const Y = [0, 60, 130, 210, 280, 336];
      mb.use(RIDGE, M.EMISSIVE);
      for (let k = 0; k < 5; k++) {
        const a = rim(Y[k], c / 3, 0.25),
          b = rim(Y[k + 1], c / 3, 0.25);
        bar(mb, a, b, [a[3], 0, a[4]], 2.85 - Y[k] * 0.0045);
      }
      continue;
    }
    const line = (y0, y1, off, g) =>
      Array.from({ length: 13 }, (_, i) => {
        const y = y0 + ((y1 - y0) * i) / 12,
          o = off * (0.03 + y * 0.00005);
        return rim(y, c / 3 + o, g).slice(0, 3);
      });
    for (const [y0, y1, q] of [
      [0, 90, 1.35],
      [90, 200, 1.12],
      [200, 336, 0.9],
    ]) {
      mb.use(RIDGE, M.EMISSIVE).tube(line(y0, y1, 0, 0.25), q, 12);
      if (y0) {
        const p = rim(y0 - 0.7, c / 3, 0.25),
          u = rim(y0 + 0.7, c / 3, 0.25);
        mb.use(RING);
        pipe(mb, p, u, q + 0.42, q + 0.42, 14, true);
      }
      if (y0 < 200)
        for (const e of [-1, 1]) {
          steel(mb).tube(line(y0, y1, e, 0), q * 0.5, 8);
          const A = line(y0, y1, 0, 0.25),
            B = line(y0, y1, e, 0);
          for (let i = 0; i < 12; i++) pipe(mb, A[i], B[i + 1], 0.24, 0.24, 5);
        }
    }
  }
  // tree columns lift the diagrid over the entrances
  for (let c = 0; c < 3; c++)
    for (const j of [1.5, 3.5]) {
      // two V columns per side, the bay between them is the entrance
      const t = (c * 5 + j) / 15,
        a = rim(0, t);
      steel(mb);
      for (const s of [-0.5, 0.5])
        tube(
          [a[0], P0, a[2]],
          lod ? rim(14, (Math.round(t * 9 - 0.5) + s + 0.5) / 9) : rim(14, t + s / 15),
          lod ? 1.7 : 1.6,
          [a[3], 0, a[4]],
        );
      if (!lod) mb.use(0xc9d0d4, M.CONCRETE).cyl(a[0], P0, a[2], 1.7, 0.8, 14, { r1: 1.3 });
    }
  // core, lifts and the struts that hold the tube
  const seg = lod ? 8 : 20,
    core = lod ? 6.6 : 4.6;
  mb.use(CORE, M.EMISSIVE, 90)
    .cyl(0, 13, 0, core, 321, seg, { cap: false })
    .cyl(0, 362, 0, core * 0.9, 78, seg, { cap: false })
    .cyl(0, 458, 0, core * 0.7, 40, seg, { cap: false });
  for (let i = 0; i < (lod ? 3 : 9); i++) {
    const a = (i / (lod ? 3 : 9)) * Math.PI * 2,
      c = Math.cos(a),
      s = Math.sin(a);
    mb.use(RING);
    for (const [y0, y1, r] of [
      [13, 334, core],
      [362, 440, core * 0.9],
      [458, 498, core * 0.7],
    ])
      bar(mb, [c * r, y0, s * r], [c * r, y1, s * r], [c, 0, s], lod ? 1.5 : 0.6, 0.5);
  } // ribs; the core glows blue at night behind the dark lattice
  if (lod) return;
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + 0.4;
    mb.push().rotateY(a);
    mb.use(0xe6edf3, M.METAL_PANEL).box(-1.7, 13, 4.3, 1.7, 334, 7.4, 'xXZ');
    mb.use(0x9cc7ea, M.GLASS).box(-1.2, 20, 7.4, 1.2, 330, 7.46, 'Z');
    mb.pop();
  }
  for (const L of runs)
    for (let k = 1; k < L.length - 1; k += 2) {
      const y = L[k];
      for (let i = 0; i < 6; i++) {
        const p = rim(y, (i + 0.5) / 6),
          l = Math.hypot(p[0], p[2]);
        steel(mb);
        pipe(mb, [(p[0] / l) * 4.2, y - 0.4, (p[2] / l) * 4.2], [p[0], y, p[2]], 0.26, 0.26, 5);
      }
      if (y > 40 && k % 4 === 1) {
        mb.use(RING, M.METAL_PANEL);
        const n = 24,
          inner = circle(4.5, n);
        skin(mb, circle(7.9, n), y - 1.2, circle(7.9, n), y - 0.8, RING);
        skin(mb, circle(7.9, n), y - 0.8, inner, y - 0.79, RING);
        skin(mb, inner, y - 1.21, circle(7.9, n), y - 1.2, RING);
      }
    }
}

function decks(mb, lod) {
  const n = lod ? 9 : 48,
    C = (r) => circle(r, n),
    G = lod ? M.CURTAIN_GRID : M.GLASS,
    slab = (r, y0, y1, hex, m = M.METAL_PANEL) => {
      mb.use(hex, m);
      mb.prism(C(r), y0, y1, { bottom: !lod });
    };
  // lower deck: three storeys, 350 m above the ground
  skin(mb, C(14.6), 332, C(19), 338.5, WHITE, M.METAL_PANEL);
  skin(mb, C(19), 338.5, C(24.6), 344.4, WHITE, M.METAL_PANEL);
  slab(25.2, 344.4, 345.2, RIDGE, M.EMISSIVE);
  skin(mb, C(24.2), 345.2, C(25.4), 350, GLASS, G, 2.6, 1);
  slab(26.4, 350, 351, WHITE);
  skin(mb, C(25.4), 351, C(26.8), 356.6, GLASS, G, 2.6, 1);
  slab(27.8, 356.6, 357.6, WHITE);
  skin(mb, C(21.4), 357.6, C(21.4), 361.6, PALE, G, 2.6, 1);
  slab(22.6, 361.6, 362.4, RIDGE, M.EMISSIVE);
  skin(mb, C(21.6), 362.4, C(15.4), 366, WHITE, M.METAL_PANEL);
  mb.use(WHITE, M.METAL_PANEL).poly(C(15.4), 366);
  // upper deck with the glass ramp that winds round it
  skin(mb, C(11.6), 435, C(17), 444, WHITE, M.METAL_PANEL);
  slab(17.6, 444, 444.8, RIDGE, M.EMISSIVE);
  skin(mb, C(16.8), 444.8, C(17.4), 449.6, GLASS, G, 2.4, 1);
  slab(18.4, 449.6, 450.5, WHITE);
  skin(mb, C(14.4), 450.5, C(14.4), 454.4, PALE, G, 2.4, 1);
  slab(15.4, 454.4, 455.2, WHITE);
  skin(mb, C(14.6), 455.2, C(11.4), 458.6, WHITE, M.METAL_PANEL);
  mb.use(WHITE, M.METAL_PANEL).poly(C(11.4), 458.6);
  const turns = lod ? 9 : 44,
    H = (i) => {
      const u = i / turns,
        a = 0.6 + u * Math.PI * 2 * 1.15,
        r = 20.6 - (2.2 * Math.max(0, Math.abs(u - 0.5) * 2 - 0.86)) / 0.14;
      return [Math.cos(a) * r, 446.6 + u * 6, Math.sin(a) * r];
    };
  for (let i = 0; i < turns; i++) {
    const a = H(i),
      b = H(i + 1);
    if (lod) {
      mb.use(PALE, M.EMISSIVE);
      bar(mb, a, b, UP, 2.8, 2.8);
      continue;
    }
    mb.use(PALE, M.GLASS);
    pipe(mb, a, b, 1.5, 1.5, 12);
    mb.use(WHITE, M.EMISSIVE);
    if (i) {
      const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]],
        l = Math.hypot(...d),
        e = d.map((v) => (v / l) * 0.13);
      pipe(mb, [a[0] - e[0], a[1] - e[1], a[2] - e[2]], [a[0] + e[0], a[1] + e[1], a[2] + e[2]], 1.62, 1.62, 12, true);
    }
    if (i % 4 === 2) {
      const l = Math.hypot(a[0], a[2]);
      steel(mb);
      bar(mb, [a[0], a[1] - 1.55, a[2]], [(a[0] / l) * 16.6, a[1] - 1.9, (a[2] / l) * 16.6], UP, 0.3, 0.34);
    }
  }
  // mast
  const seg = lod ? 5 : 14,
    cy = (y0, y1, r0, r1, hex = WHITE, m = M.PLAIN) => mb.use(hex, m).cyl(0, y0, 0, r0, y1 - y0, seg, { r1 });
  slab(8.6, 498, 499.4, RIDGE, M.EMISSIVE);
  cy(499.4, 541, lod ? 3.6 : 2.5, lod ? 3.5 : 2.4);
  cy(541, 580, lod ? 2.7 : 1.9, lod ? 2.5 : 1.7, 0xdfeaf4);
  cy(580, 612, lod ? 1.8 : 1.25, lod ? 1.6 : 1.1);
  cy(612, 616, 2.1, 1.9, RIDGE, M.EMISSIVE);
  cy(616, 628, lod ? 1 : 0.7, lod ? 0.8 : 0.5);
  cy(628, 634, lod ? 0.5 : 0.16, lod ? 0.35 : 0.07, 0xdfeaf4);
  if (lod) return;
  const radial = (m, f) => {
    for (let i = 0; i < m; i++) {
      const a = (i / m) * Math.PI * 2;
      f(Math.cos(a), Math.sin(a), i);
    }
  };
  radial(48, (c, s, i) => {
    const v = [c, 0, s],
      w = i % 4 ? 0.13 : 0.24;
    mb.use(WHITE);
    bar(mb, [c * 24.24, 345.2, s * 24.24], [c * 25.44, 350, s * 25.44], v, w, 0.22);
    bar(mb, [c * 25.44, 351, s * 25.44], [c * 26.84, 356.6, s * 26.84], v, w, 0.22);
    bar(mb, [c * 21.44, 357.6, s * 21.44], [c * 21.44, 361.6, s * 21.44], v, w, 0.2);
    if (i % 2 === 0) {
      bar(mb, [c * 16.82, 444.8, s * 16.82], [c * 17.42, 449.6, s * 17.42], v, w, 0.2);
      bar(mb, [c * 14.44, 450.5, s * 14.44], [c * 14.44, 454.4, s * 14.44], v, w, 0.2);
    }
    if (i % 3 === 0) {
      steel(mb);
      bar(mb, [c * 14.7, 332, s * 14.7], [c * 19.1, 338.5, s * 19.1], v, 0.34, 0.5);
      bar(mb, [c * 19.1, 338.5, s * 19.1], [c * 24.7, 344.4, s * 24.7], v, 0.34, 0.5);
      bar(mb, [c * 11.7, 435, s * 11.7], [c * 17.1, 444, s * 17.1], v, 0.3, 0.44);
    }
  });
  balustrade(mb, C(27.3), 357.6, { h: 1.5 });
  balustrade(mb, C(18), 450.5, { h: 1.4 });
  balustrade(mb, C(8.3), 499.4, { h: 1.2, hex: 0xe3e8ec });
  mb.use(0xffe9bf, M.EMISSIVE, 20);
  for (const [r, y] of [
    [25.4, 349.92],
    [26.8, 356.52],
    [17.4, 449.52],
  ])
    skin(mb, C(r - 1.6), y, C(r - 0.9), y + 0.01, 0xffe9bf, M.EMISSIVE);
  radial(3, (c, s, i) => {
    mb.push().rotateY(i * 2.0944 + 0.5);
    mb.use(0xe3ecf4, M.METAL_PANEL).box(-1.6, 357.6, 24.6, 1.6, 359.8, 26.2);
    mb.use(0x6f7d92);
    for (const q of [-1.2, 1.2]) bar(mb, [q, 359.8, 25.4], [q, 361.2, 29.4], [1, 0, 0], 0.24, 0.24, true);
    mb.use(0xe3ecf4).box(-2, 353, 28.7, 2, 354.1, 29.9, 'xXyYzZ');
    mb.use(0x6f7d92);
    for (const q of [-1.2, 1.2]) bar(mb, [q, 354.1, 29.3], [q, 361.1, 29.3], [0, 0, 1], 0.08);
    mb.pop();
  }); // cleaning cradles
  for (let k = 0; k < 9; k++) {
    const y = 501.5 + k * 4.3;
    mb.use(0xc9d9e8, M.METAL_PANEL).cyl(0, y - 0.6, 0, 3.5, 0.3, 14, { capBottom: true });
    radial(8, (c, s) => {
      mb.use(0xeef2f4);
      bar(mb, [c * 3.05, y - 0.2, s * 3.05], [c * 3.05, y + 2.9, s * 3.05], [c, 0, s], 1.5, 0.35, true);
    });
  }
  for (let k = 0; k < 9; k++) {
    const y = 543 + k * 4.1;
    mb.use(0xc9d9e8).cyl(0, y - 0.5, 0, 2.6, 0.26, 12, { capBottom: true });
    radial(6, (c, s) => {
      mb.use(0xeef2f4);
      bar(mb, [c * 2.25, y - 0.1, s * 2.25], [c * 2.25, y + 2.6, s * 2.25], [c, 0, s], 1.1, 0.3, true);
    });
  }
  for (let k = 0; k < 10; k++) {
    const y = 582 + k * 3;
    radial(4, (c, s) => {
      mb.use(0xdfeaf4);
      bar(mb, [c, y, s], [c * 2.1, y, s * 2.1], UP, 0.14, 0.14, true);
      bar(mb, [c * 2.05, y - 0.7, s * 2.05], [c * 2.05, y + 0.7, s * 2.05], [c, 0, s], 0.18, 0.14, true);
    });
  }
  mb.use(0xff5a4a, M.EMISSIVE, 160);
  for (const y of [541.2, 580.2, 616.2]) radial(3, (c, s) => mb.sphere(c * 1.5, y + 0.2, s * 1.5, 0.42, 7, 5));
  mb.sphere(0, 634, 0, 0.3, 8, 6);
  radial(16, (c, s, i) => {
    if (i % 2) return;
    mb.use(0xeef0ee);
    pipe(mb, [c * 5.6, 501.2, s * 5.6], [c * 6.6, 501.2, s * 6.6], 1.1, 1.1, 12, true);
    mb.use(0x8fa1b5);
    pipe(mb, [c * 5.6, 499.4, s * 5.6], [c * 5.6, 501, s * 5.6], 0.14, 0.14, 5);
  });
}

// ------------------------------------------------------------------------------------------------ podium
const FL = 5,
  NF = 6,
  RIN = (k) => 45 + 4.6 * k,
  ZF = (k) => 35 - 4 * k,
  OX = 93,
  OZ = 73;
/** U-shaped floor outline of level k, moved inwards by d. Clockwise or not does not matter to the builders. */
function plate(k, d, lod) {
  const R = RIN(k) + d,
    X = OX - d,
    Z = OZ - d,
    z = ZF(k) - d,
    a1 = Math.asin(z / R),
    n = lod ? 6 : 40,
    out = [],
    r = 7 - d * 0.5,
    fil = (cx, cz, r2, b0, b1) => {
      const m = lod ? 1 : 6;
      for (let i = 0; i <= m; i++) {
        const a = b0 + ((b1 - b0) * i) / m;
        out.push([cx + Math.cos(a) * r2, cz + Math.sin(a) * r2]);
      }
    };
  fil(-X + r, z - r, r, Math.PI / 2, Math.PI);
  out.push([-X, -Z], [X, -Z]);
  fil(X - r, z - r, r, 0, Math.PI / 2);
  for (let i = 0; i <= n; i++) {
    const a = a1 - ((Math.PI + 2 * a1) * i) / n;
    out.push([Math.cos(a) * R, Math.sin(a) * R]);
  }
  return out;
}
const arcPt = (k, a, d) => {
  const R = RIN(k) + d;
  return [Math.cos(a) * R, Math.sin(a) * R];
};
function podium(mb, lod, rng) {
  const tones = [0xf2ede4, 0xe9e2d6, 0xf4f1ea, 0xe6edf1, 0xf4f1ea, 0xeae4da],
    top = P0 + FL * NF;
  for (let k = 0; k < NF; k++) {
    const y = P0 + k * FL,
      p0 = plate(k, 1, lod),
      p = signedArea(p0) < 0 ? p0.slice().reverse() : p0,
      n = p.length;
    for (let i = 0; i < n; i++) {
      // street sides are panelled, terrace sides are glass
      const a = p[(i + 1) % n],
        b = p[i],
        street = Math.abs(a[0] - b[0]) < 0.01 ? Math.abs(a[0]) > 91 : a[1] < -71 && b[1] < -71,
        base = k ? y : street ? 0 : y;
      if (street)
        mb.facade(
          a[0],
          a[1],
          b[0],
          b[1],
          base,
          y + FL - 0.7,
          k === 0 ? M.STORE_GLASS : k === 2 ? M.LOUVER : M.WIN_RIBBON,
          k === 0 ? 6 : 4,
          FL,
          k ? tones[k] : PALE,
        );
      else {
        const h = (i * 7 + k * 5) % 11,
          w = !lod && h < 4;
        mb.facade(
          a[0],
          a[1],
          b[0],
          b[1],
          y,
          y + FL - 0.7,
          lod ? M.CURTAIN_GRID : w ? M.SHOPFRONT : M.STORE_GLASS,
          3,
          FL,
          lod ? (k & 1 ? 0xdfe4e2 : PALE) : w ? [0xf2e4d0, 0xebc49a, 0xf4f1ea, 0xe9d9c3][h] : k & 1 ? 0xcfe3f0 : PALE,
        );
      }
    }
    mb.use(WHITE, M.METAL_PANEL).prism(plate(k, 0, lod), y + FL - 0.7, y + FL, {
      bottom: !lod,
      topHex: k === NF - 1 ? 0xc3ccd2 : 0xdccfb8,
      topMat: k === NF - 1 ? M.ROOF_FLAT : M.PAVING,
    });
    if (lod) {
      if (k < NF - 1 && k % 2 === 0) {
        const a1 = Math.asin(ZF(k) / RIN(k)),
          m = 6;
        mb.use(0x7fbf63, M.LEAVES);
        for (let i = 0; i < m; i++) {
          const A = arcPt(k, a1 - ((Math.PI + 2 * a1) * i) / m, 1.8),
            B = arcPt(k, a1 - ((Math.PI + 2 * a1) * (i + 1)) / m, 1.8);
          bar(mb, [A[0], y + FL + 0.6, A[1]], [B[0], y + FL + 0.6, B[1]], UP, 1.8, 1.6);
        }
      }
      continue;
    }
    // terrace life on the roof of level k
    const Y = y + FL,
      last = k === NF - 1,
      a1 = Math.asin(ZF(k) / RIN(k)),
      span = Math.PI + 2 * a1 - 0.16,
      m = Math.round((span * RIN(k)) / 4.4),
      xf = RIN(k) * Math.cos(a1),
      pts = [];
    for (let i = 0; i <= 40; i++) pts.push(arcPt(k, a1 - ((Math.PI + 2 * a1) * i) / 40, 0.4));
    balustrade(mb, pts, Y, { closed: false, h: 1.2 });
    for (const s of [-1, 1])
      balustrade(
        mb,
        [
          [s * (xf + 0.6), ZF(k) - 0.4],
          [s * (OX - 7), ZF(k) - 0.4],
        ],
        Y,
        { closed: false, h: 1.2 },
      );
    mb.use(0xc79a68, M.WOOD);
    for (let i = 0; i < 40; i++) {
      const g = (e) => a1 - ((Math.PI + 2 * a1) * e) / 40,
        A = arcPt(k, g(i), 0.45),
        B = arcPt(k, g(i + 1), 0.45);
      bar(mb, [A[0], Y - 0.78, A[1]], [B[0], Y - 0.78, B[1]], UP, 0.7, 0.16);
    } // timber soffit edge
    for (let i = 0; i < 40; i++) {
      const h = rng.next(),
        u = rng.f(0.5, 1.4),
        len = u > 0.76 ? u + 0.12 : u;
      if (h > 0.55 || last) continue;
      const g = (e) => a1 - ((Math.PI + 2 * a1) * e) / 40,
        A = arcPt(k, g(i + 0.1), -0.12),
        B = arcPt(k, g(i + 0.9), -0.12);
      mb.use(h < 0.2 ? 0x7fbf63 : 0x5ba35a, M.LEAVES);
      bar(mb, [A[0], Y + 0.12 - len / 2, A[1]], [B[0], Y + 0.12 - len / 2, B[1]], UP, 0.34, len, true);
    } // hanging plants
    if (last) {
      for (const [a, b] of [
        [
          [-OX + 0.4, ZF(k) - 7],
          [-OX + 0.4, -OZ + 0.4],
        ],
        [
          [-OX + 0.4, -OZ + 0.4],
          [OX - 0.4, -OZ + 0.4],
        ],
        [
          [OX - 0.4, -OZ + 0.4],
          [OX - 0.4, ZF(k) - 7],
        ],
      ]) {
        mb.use(WHITE, M.METAL_PANEL);
        bar(mb, [a[0], Y + 0.6, a[1]], [b[0], Y + 0.6, b[1]], UP, 0.3, 1.2, true);
      }
      continue;
    }
    for (let i = 0; i < m; i++) {
      // planting troughs behind the balustrade, a tree in every third one, benches between
      const a = a1 - 0.08 - (span * (i + 0.5)) / m,
        c = arcPt(k, a, 1.25),
        yaw = Math.atan2(-c[0], -c[1]);
      mb.push().translate(c[0], Y, c[1]).rotateY(yaw);
      mb.use(0xe9e5dc, M.CONCRETE).box(-1.65, 0, -0.55, 1.65, 0.55, 0.55);
      const g = rng.pick([0x6fb45c, 0x7fbf63, 0x8cc66e, 0x5ba35a]);
      mb.use(g, M.LEAVES).box(-1.5, 0.55, -0.42, 1.5, 1.0, 0.42);
      mb.use(g, M.LEAVES);
      for (let q = 0; q < 3; q++) mb.sphere(-1 + q, 1.0, rng.f(-0.1, 0.1), rng.f(0.42, 0.62), 6, 3, { half: true });
      if ((i + k) % 3 === 0)
        gardenTree(
          mb,
          0,
          0.5,
          0,
          rng.f(3.2, 4.4),
          rng.fork(i * 9 + k),
          0,
          rng.pick(['round', 'sakura', 'round', 'column']),
        );
      mb.pop();
      if ((i + k) % 4 === 2) {
        const q = arcPt(k, a, 3);
        bench(mb, q[0], q[1], yaw, Y);
      }
    }
    for (const s of [-1, 1])
      for (let x = xf + 9; x < OX - 12; x += 6.5) {
        if (k === 0 && x > 54 && x < 73) continue;
        if (s < 0 && x > 62) continue;
        planter(mb, s * x, Y, ZF(k) - 1.3, 3.4, rng, 0, 1, 0.55);
        if (rng.chance(0.4)) parasol(mb, s * (x + 3), ZF(k) - 2.4, rng.pick([0x5fb0d8, WHITE, 0xf2c33c, 0xf2a9c0]), Y);
      }
  }
  // aquarium drum at the west corner, media and lift tower at the east corner
  const ax = -76,
    az = 27,
    ar = 10,
    N = lod ? 10 : 40,
    dr = circle(ar, N, 0, ax, az);
  mb.use(0xdfe5e8, M.STONE).cyl(ax, 0, az, ar + 0.7, 1.7, N);
  skin(mb, dr, 1.7, dr, 12, 0x2f8fe0, M.EMISSIVE);
  skin(mb, dr, 12, dr, 22, 0x4faaec, M.EMISSIVE);
  mb.use(WHITE, M.METAL_PANEL).cyl(ax, 22, az, ar + 0.9, 1.4, N, { capBottom: !lod });
  mb.use(PALE, M.CURTAIN_GRID);
  const cr = circle(7.4, N, 0, ax, az);
  skin(mb, cr, 23.4, cr, 33.2, PALE, M.CURTAIN_GRID, 3, 3);
  mb.use(RIDGE, M.METAL_PANEL).cyl(ax, 33.2, az, 8.2, 0.9, N, { capBottom: !lod });
  mb.use(0xe6edf1, M.METAL_PANEL).box(76.5, 0, 20, 89, 38, 36.4, 'xXYzZ');
  // coloured volumes break the long street fronts
  const box = (x, z, w, y0, y1, yaw, hex, mat) => {
    mb.push().translate(x, 0, z).rotateY(yaw);
    mb.facadeBox(-w / 2, -1.5, w / 2, 0.6, y0, y1, { f: mat, l: M.PLASTER, r: M.PLASTER }, 3.4, FL, hex);
    mb.use(WHITE, M.METAL_PANEL).box(-w / 2 - 0.2, y1, -1.5, w / 2 + 0.2, y1 + 0.5, 0.8, 'xXyYZ');
    if (!lod) {
      mb.use(WHITE);
      for (let i = 0; i <= Math.round(w / 3.4); i++)
        bar(
          mb,
          [-w / 2 + 0.2 + ((w - 0.4) * i) / Math.round(w / 3.4), y0, 0.75],
          [-w / 2 + 0.2 + ((w - 0.4) * i) / Math.round(w / 3.4), y1, 0.75],
          [0, 0, 1],
          0.22,
          0.34,
        );
    }
    mb.use(hex, M.PLASTER).box(-w / 2, y0 - 0.01, -0.9, w / 2, y0, 0.6, 'y');
    mb.pop();
  };
  for (const [u, w, a, b, hex, mat] of [
    [-58, 18, 1, 4, 0xe2a77a, M.WIN_PUNCHED],
    [-24, 26, 2, 5, 0xf4f1ea, M.WIN_BAND_BRICK],
    [14, 16, 1, 3, 0xd98b66, M.WIN_PUNCHED],
    [44, 24, 1, 5, 0xe9d9c3, M.CURTAIN_WARM],
    [76, 14, 2, 4, 0xe2a77a, M.WIN_PUNCHED],
  ])
    box(-u, -OZ, w, P0 + a * FL + 0.6, P0 + b * FL + 0.8, Math.PI, hex, mat);
  for (const s of [-1, 1])
    for (const [u, w, a, b, hex, mat] of [
      [-56, 16, 1, 4, 0xe9d9c3, M.WIN_BAND_BRICK],
      [-26, 18, 2, 5, 0xd98b66, M.WIN_PUNCHED],
      [4, 14, 1, 3, 0xf4f1ea, M.CURTAIN_WARM],
    ])
      box(s * OX, u, w, P0 + a * FL + 0.6, P0 + b * FL + 0.8, (s * Math.PI) / 2, hex, mat);
  // dome of the planetarium
  mb.use(0xe3e8ec, M.METAL_PANEL).cyl(76, top, -48, 14, 3.4, lod ? 12 : 36, { cap: true });
  mb.use(0xdfeaf4, M.METAL_PANEL).sphere(76, top + 3.4, -48, 12.6, lod ? 12 : 32, lod ? 3 : 10, { half: true });
  if (lod) {
    mb.use(0x9dbfa2, M.GRASS).box(-88, top, -66, -72, top + 0.4, -10, 'xXYzZ');
    return;
  }
  for (let i = 0; i < N; i += 2) {
    const a = (i / N) * Math.PI * 2,
      c = Math.cos(a),
      s = Math.sin(a);
    mb.use(WHITE);
    bar(
      mb,
      [ax + c * (ar + 0.05), 1.7, az + s * (ar + 0.05)],
      [ax + c * (ar + 0.05), 22, az + s * (ar + 0.05)],
      [c, 0, s],
      0.2,
      0.3,
    );
  }
  {
    const F = (a, y, L, hex) => {
      const R = ar + 0.16,
        q = (e, v) => [ax + Math.cos(a + (e * L) / R) * R, y + v * L, az + Math.sin(a + (e * L) / R) * R],
        B = [
          [-0.5, 0],
          [-0.2, 0.2],
          [0.15, 0.2],
          [0.45, 0],
          [0.15, -0.2],
          [-0.2, -0.2],
        ].map((v) => q(...v));
      mb.use(hex, M.EMISSIVE, 30);
      for (let i = 1; i < 5; i++) mb.tri(B[0], B[i], B[i + 1]);
      mb.tri(q(0.36, 0), q(0.72, 0.22), q(0.72, -0.22));
    }; // fish on the glass
    for (let i = 0; i < 26; i++) {
      const slot = i % 20,
        a = -0.35 + ((slot + 0.5) * (Math.PI + 0.7)) / 20;
      F(a, 4 + ((i * 7.3) % 16), 1.3 + (i % 4) * 0.35, [0xf8f6f0, 0xf2c33c, 0xf08a3c, 0xbfe6f8, 0xf2a9c0][i % 5]);
    }
  }
  mb.use(0x1c2d4c).box(77.4, 14, 36.4, 88.1, 34, 36.7, 'xXyYZ');
  mb.use(0xffffff, M.SCREEN);
  mb.quad(
    [77.9, 14.5, 36.76],
    [87.6, 14.5, 36.76],
    [87.6, 33.5, 36.76],
    [77.9, 33.5, 36.76],
    [
      [0, 0],
      [1, 0],
      [1, 2],
      [0, 2],
    ],
  );
  mb.use(GLASS, M.GLASS).box(78.5, P0, 36.4, 87, 12.4, 36.5, 'Z');
  mb.use(WHITE);
  for (let i = 0; i <= 4; i++)
    bar(mb, [78.5 + i * 2.125, P0, 36.55], [78.5 + i * 2.125, 12.4, 36.55], [0, 0, 1], 0.2, 0.24);
  mb.use(RIDGE, M.METAL_PANEL).box(75.9, 38, 19.4, 89.6, 38.8, 37, 'xXyYzZ');
  // street fronts: pilasters and doors
  mb.use(WHITE);
  for (let z = -70; z <= 24; z += 8)
    for (const s of [-1, 1])
      bar(mb, [s * (OX - 0.75), 0, z], [s * (OX - 0.75), P0 + FL * 2 - 0.7, z], [s, 0, 0], 0.7, 0.5);
  for (let x = -88; x <= 88; x += 8)
    bar(mb, [x, 0, -OZ + 0.75], [x, P0 + FL * 2 - 0.7, -OZ + 0.75], [0, 0, -1], 0.7, 0.5);
  for (let i = 0; i < 9; i++) {
    mb.sign('h', rng.i(0, 127), 92.09, 3.9, -62 + i * 8, 5, 1.25, Math.PI / 2);
    mb.sign('h', rng.i(0, 127), -92.09, 3.9, -62 + i * 8, 5, 1.25, -Math.PI / 2);
  }
  for (let i = 0; i < 11; i++) if (i % 4 !== 1) mb.sign('h', rng.i(0, 127), -60 + i * 8, 3.9, -72.09, 5, 1.25, Math.PI);
  for (const x of [-52, -20, 12]) {
    mb.use(0x8f9fb4, M.SHUTTER).box(x - 2.6, 0, -72.2, x + 2.6, 3.9, -72.06, 'xXYz');
    mb.use(0xf2c33c)
      .box(x - 3.2, 0, -72.7, x - 2.9, 1, -72.3, 'xXYz')
      .box(x + 2.9, 0, -72.7, x + 3.2, 1, -72.3, 'xXYz');
  }
  // mall gates towards the plaza, signs along the terraces
  for (const s of [-1, 1]) {
    const x = s * 45;
    mb.use(RIDGE, M.METAL_PANEL)
      .box(x - 5.4, P0, 34, x - 4.6, 7.4, 37.4, 'xXzZ')
      .box(x + 4.6, P0, 34, x + 5.4, 7.4, 37.4, 'xXzZ')
      .box(x - 5.4, 7.4, 33.9, x + 5.4, 8.6, 37.4, 'xXyYzZ');
    mb.sign('h', s > 0 ? 3 : 17, x, 8, 37.46, 4.6);
    for (let q = 0; q < 2; q++) mb.bladeSign('v', rng.i(0, 95), s * (52.5 + q * 21.8), 9.6, 32.6, 1.1, 4.4, 0.3);
  }
  for (let k = 0; k < NF - 1; k++)
    for (let i = 0; i < 9; i++) {
      const a = 0.35 - (i + 0.5) * ((Math.PI + 0.7) / 9),
        c = arcPt(k, a, 0.86);
      if (rng.chance(0.7))
        mb.sign('h', rng.i(0, 127), c[0], P0 + k * FL + 3.7, c[1], 3.4, 0.85, Math.atan2(-c[0], -c[1]));
    }
  // grand stairs up to the first terrace
  for (const s of [-1, 1]) {
    const x0 = s > 0 ? 57 : -61,
      w = s > 0 ? 13 : 9,
      z1 = steps(mb, x0, x0 + w, 35, P0 + FL, P0, 0xe6e0d4, 0.33, 'YZ');
    mb.use(0xdfe5e8, M.STONE);
    for (const x of [x0 - 0.5, x0 + w]) {
      mb.quad(
        [x + 0.5, P0, 35],
        [x + 0.5, P0, z1],
        [x + 0.5, P0 + 1, z1],
        [x + 0.5, P0 + FL + 1, 35].map((v) => v),
      );
      mb.quad([x, P0, z1], [x, P0, 35], [x, P0 + FL + 1, 35], [x, P0 + 1, z1]);
      mb.quad([x, P0, z1], [x + 0.5, P0, z1], [x + 0.5, P0 + 1, z1], [x, P0 + 1, z1]);
      mb.quad([x, P0 + 1, z1], [x + 0.5, P0 + 1, z1], [x + 0.5, P0 + FL + 1, 35], [x, P0 + FL + 1, 35]);
      mb.quad([x + 0.5, P0 + FL, 35], [x, P0 + FL, 35], [x, P0 + FL + 1, 35], [x + 0.5, P0 + FL + 1, 35]);
    }
    mb.use(0x8fa1b5);
    bar(mb, [x0 + w / 2, P0 + FL + 1, 35.2], [x0 + w / 2, P0 + 1.05, z1], UP, 0.1, 0.1, true);
    for (let i = 0; i < 5; i++) {
      const t = (i + 0.5) / 5,
        z = 35 + (z1 - 35) * t,
        yy = P0 + FL * (1 - t);
      bar(mb, [x0 + w / 2, yy - 0.2, z + 0.03], [x0 + w / 2, yy + 1, z + 0.03], [0, 0, 1], 0.08);
    }
  }
  // roof: garden west, plant and solar
  lawn(
    mb,
    [
      [-90, -66],
      [-73, -66],
      [-73, -4],
      [-90, -4],
    ],
    top,
    0.35,
  );
  for (let i = 0; i < 22; i++)
    gardenTree(
      mb,
      rng.f(-88, -75),
      top + 0.35,
      -64 + i * 2.75,
      rng.f(3.4, 5.6),
      rng.fork(100 + i),
      0,
      rng.pick(['round', 'sakura', 'pine', 'round']),
    );
  for (let i = 0; i < 20; i++) shrub(mb, rng.f(-88.5, -74.5), top + 0.35, rng.f(-64, -6), rng.f(0.5, 0.9), rng);
  for (let i = 0; i < 3; i++)
    for (let j = 0; j < 8; j++) {
      const x = 74.5 + i * 5.6,
        z = -28 + j * 4.6;
      mb.use(0x5e6f88)
        .cbox(x - 1.6, top, z, 0.14, 0.7, 0.14, 'xXzZ')
        .cbox(x + 1.6, top, z, 0.14, 0.7, 0.14, 'xXzZ');
      mb.use(0x4f7fc0, M.SOLAR);
      bar(mb, [x - 2.5, top + 1.05, z], [x + 2.5, top + 1.05, z], [0, 1, 0.45], 2.9, 0.12, true);
    }
  for (let i = 0; i < 7; i++) {
    const x = -56 + i * 16;
    mb.use(0xe3e8ec, M.METAL_PANEL).cbox(x, top, -70.4, 9, 2.4, 2.4);
    mb.use(0x8fa1b5, M.LOUVER).box(x - 4, top + 0.5, -69.2, x + 4, top + 2, -69.14, 'xXyYZ');
    for (const q of [-2.6, 0, 2.6]) {
      mb.use(0xb7c4cf).cyl(x + q, top + 2.4, -70.4, 0.85, 0.4, 10);
    }
  }
  for (let i = 1; i < 12; i++) {
    const a = (i / 12) * Math.PI;
    mb.use(RIDGE);
    const pt = (e) => [
      76 + Math.cos(a * 2) * Math.cos(e) * 12.7,
      top + 3.4 + Math.sin(e) * 12.7,
      -48 + Math.sin(a * 2) * Math.cos(e) * 12.7,
    ];
    for (let q = 0; q < 6; q++)
      bar(mb, pt((q / 6) * 1.5), pt(((q + 1) / 6) * 1.5), [Math.cos(a * 2), 0.6, Math.sin(a * 2)], 0.2, 0.24);
  }
}

function lobby(mb, lod) {
  const n = lod ? 9 : 48,
    at = (g) => ringAt(0, n, g);
  mb.use(0xe9e5dc, M.STONE).prism(at(-5.2), P0, P0 + 0.3);
  skin(mb, at(-6), P0 + 0.3, at(-6), 11, PALE, lod ? M.CURTAIN_GRID : M.STORE_GLASS, 3, lod ? 2 : 1);
  mb.use(WHITE, M.METAL_PANEL).prism(at(-3.6), 11, 12.2, { bottom: true });
  if (lod) return;
  mb.use(RIDGE, M.EMISSIVE).prism(at(-10), 12.2, 13, {});
  const q = at(-5.9);
  for (let i = 0; i < n; i++) {
    const a = q[i],
      b = q[(i + 1) % n],
      l = Math.hypot(a[0], a[1]);
    mb.use(WHITE);
    bar(mb, [a[0], P0 + 0.3, a[1]], [a[0], 11, a[1]], [a[0] / l, 0, a[1] / l], 0.18, 0.24);
    bar(mb, [a[0], 4.2, a[1]], [b[0], 4.2, b[1]], [(a[0] + b[0]) / 2, 0, (a[1] + b[1]) / 2], 0.3, 0.2);
  }
  mb.use(0xffe2a8, M.EMISSIVE, 20);
  for (let i = 0; i < n; i++) {
    const a = at(-5.6)[i],
      b = at(-5.6)[(i + 1) % n];
    bar(mb, [a[0], 10.55, a[1]], [b[0], 10.55, b[1]], UP, 0.12, 0.5);
  } // warm light band under the lobby roof
  mb.use(0xffe2a8, M.EMISSIVE, 20);
  for (const x of [-6, -2, 2, 6]) mb.box(x - 0.9, 5.1, 21, x + 0.9, 5.2, 28.4, 'xXyzZ');
  // canopy, doors and name over the south entrance
  const z = 17.4;
  mb.use(WHITE, M.METAL_PANEL).box(-9, 5.2, z - 1.5, 9, 5.8, z + 12.4, 'xXyYzZ');
  for (const s of [-1, 1]) {
    mb.use(RIDGE).cyl(s * 8, P0, z + 11.2, 0.25, 4.3, 10, { cap: false });
  }
  mb.use(0x6fa3d6, M.EMISSIVE, 30);
  letters(mb, '云顶塔', 0, 5.8, z + 11.8, 2.4, 0.3);
  mb.use(0xa9d3e8, M.GLASS);
  for (const x of [-5, 0, 5]) {
    mb.use(0xa9d3e8, M.GLASS).cyl(x, P0 + 0.3, z - 0.2, 1.3, 2.7, 14, { cap: false });
    mb.use(WHITE).cyl(x, P0 + 3, z - 0.2, 1.5, 0.3, 14, { capBottom: true });
  }
}
function plaza(mb, lod, rng) {
  const X = 95,
    Z = 75,
    zA = 56,
    zB = 68;
  mb.use(0xc9c6bd, M.STONE).box(-X, -2, -Z, X, 0, Z, 'xXzZ');
  // ground: street level rim, raised plaza, canal basin
  mb.use(0xe0dbd0, M.PAVING)
    .box(-X, 0, -Z, X, 0, -72, 'Y')
    .box(-X, 0, -72, -92, 0, 34, 'Y')
    .box(92, 0, -72, X, 0, 34, 'Y')
    .box(-X, 0, 34, -90, 0, 55.4, 'Y')
    .box(90, 0, 34, X, 0, 55.4, 'Y')
    .box(-X, 0, 68.9, X, 0, Z, 'Y');
  mb.use(0xe4ded0, M.PAVING).box(-90, 0, -72, 90, P0, zA, 'YxX');
  mb.use(0xd9d7d0, M.STONE).box(-X, 0, 55.4, -90, P0, zA, 'xYz').box(90, 0, 55.4, X, P0, zA, 'XYz');
  mb.use(0x4ba3e2, M.WATER_STILL).box(-94, 0.1, zA, 94, 0.1, zB, 'Y');
  mb.use(0xc9d0d4, M.TATAMI_STONE).box(-94, 0.1, zA - 0.01, 94, P0, zA, 'Z');
  mb.use(0xd5dadb, M.STONE)
    .box(-X, 0, zB, X, P0, 68.9, 'xXYzZ')
    .box(-X, 0, zA, -94, P0, zB, 'xXY')
    .box(94, 0, zA, X, P0, zB, 'xXY');
  const T = [];
  for (let i = 0; i < 15; i++) {
    const x = -88 + i * 12.6;
    if (Math.abs(x) < 8 || Math.abs(Math.abs(x) - 52) < 4.5) continue;
    T.push([x, 72.6, 0, i % 3 ? 'sakura' : 'round']);
  }
  for (const s of [-1, 1])
    for (const [a, b, k] of [
      [14, 49, 'round'],
      [22, 52, 'sakura'],
      [30, 48, 'round'],
      [38, 52, 'round'],
      [74, 48.5, 'sakura'],
      [80, 50, 'round'],
      [86, 44, 'round'],
    ])
      T.push([s * a, b, P0, k]);
  T.forEach(([x, z, y, k], i) => {
    const h = rng.f(5.4, 7.4);
    if (lod) {
      if (i % 3 === 1) farTree(mb, x, y + 0.3, z, h * 1.15, rng.fork(i), k);
      return;
    }
    mb.use(0xd9d4cc, M.CONCRETE).cbox(x, y, z, 2.2, 0.45, 2.2);
    mb.use(0x8cc66e, M.LEAVES).cbox(x, y + 0.45, z, 1.9, 0.14, 1.9);
    gardenTree(mb, x, y + 0.5, z, h, rng.fork(i), 0, k);
  });
  // bridges
  for (const [x, w] of [
    [0, 9],
    [-52, 3.6],
    [52, 3.6],
  ]) {
    const n = lod ? 3 : 14,
      z0 = 55.4,
      z1 = 71.4,
      f = (t) => (t < 0.8 ? P0 + 1.25 * Math.sin((t / 0.8) * Math.PI) ** 1.2 : P0 * (1 - (t - 0.8) / 0.2)) + 0.05,
      at = (i) => [z0 + ((z1 - z0) * i) / n, f(i / n)];
    for (let i = 0; i < n; i++) {
      const [za, ya] = at(i),
        [zb, yb] = at(i + 1),
        lo = (z, y) => Math.max(z < zA || z > zB ? 0.02 : 0.4, y - 0.55);
      mb.use(0xb98a5e, M.WOOD).quad([x - w / 2, ya, za], [x - w / 2, yb, zb], [x + w / 2, yb, zb], [x + w / 2, ya, za]);
      mb.use(WHITE);
      const A = lo(za, ya),
        B = lo(zb, yb);
      mb.quad([x + w / 2, B, zb], [x + w / 2, A, za], [x + w / 2, ya, za], [x + w / 2, yb, zb]);
      mb.quad([x - w / 2, A, za], [x - w / 2, B, zb], [x - w / 2, yb, zb], [x - w / 2, ya, za]);
      if (za >= zA - 0.5 && zb <= zB + 0.8)
        mb.quad([x - w / 2, B, zb], [x - w / 2, A, za], [x + w / 2, A, za], [x + w / 2, B, zb]);
      if (lod) continue;
      for (const s of [-1, 1]) {
        const q = x + s * (w / 2 - 0.12);
        mb.use(RIDGE);
        bar(mb, [q, ya + 1.05, za], [q, yb + 1.05, zb], UP, 0.14, 0.1);
        mb.use(PALE, M.GLASS);
        bar(mb, [q, ya + 0.55, za], [q, yb + 0.55, zb], UP, 0.05, 0.8);
        mb.use(RIDGE);
        bar(mb, [q, ya - 0.1, za], [q, ya + 1.05, za], [0, 0, 1], 0.09);
      }
    }
  }
  if (lod) return;
  // paving slabs with joints; the ring lane round the tower gets radial ones
  const tone = (i) => [0xefe9dd, 0xcfdce4, 0xdccfb8][i % 3],
    slab = (x, z, w, d, i) =>
      mb.use(tone(i), M.PAVING).box(x - w / 2, P0 + 0.03, z - d / 2, x + w / 2, P0 + 0.031, z + d / 2, 'Y');
  for (let i = -21; i <= 21; i++)
    for (let j = 0; j < 4; j++) {
      const x = i * 4.1,
        z = 41 + j * 4;
      if (z < 46 && Math.abs(x) > 53 && Math.abs(x) < 73) continue;
      if (Math.hypot(Math.abs(x) - 30, 1.2 * (z - 41)) < 5) continue;
      slab(x, z, 3.6, 3.5, Math.abs(i * 2 + j * j) + j);
    }
  for (let i = 0; i < 40; i++) {
    const a = (i / 40) * Math.PI * 2,
      b = a + 0.135,
      P = (r, q) => [Math.cos(q) * r, P0 + 0.03, Math.sin(q) * r];
    if (Math.sin(a) * 44 > 36) continue;
    mb.use(tone(i), M.PAVING).quad(P(41.6, b), P(44.6, b), P(44.6, a), P(41.6, a));
  }
  // canal edge, boats, street promenade
  for (const [a, b] of [
    [-94, -54.4],
    [-49.6, -5.2],
    [5.2, 49.6],
    [54.4, 94],
  ]) {
    balustrade(
      mb,
      [
        [a, zA - 0.35],
        [b, zA - 0.35],
      ],
      P0,
      { closed: false, h: 1.05 },
    );
    balustrade(
      mb,
      [
        [a, 68.45],
        [b, 68.45],
      ],
      P0,
      { closed: false, h: 0.5, hex: 0xdfe5e8 },
    );
  }
  for (const [x, z, h] of [
    [-28, 60.2, 0x3f8fd0],
    [26, 63.6, 0xe5522f],
    [72, 60, 0x3f9f7a],
  ]) {
    mb.use(0xf4f4f0);
    const H = [
        [-5.4, 0],
        [-4.8, 1.25],
        [3.6, 1.25],
        [5.6, 0],
        [3.6, -1.25],
        [-4.8, -1.25],
      ].map(([a, b]) => [x + a, z + b]),
      W = H.map(([a, b]) => [x + (a - x) * 0.93, z + (b - z) * 0.86]);
    skin(mb, W, 0.1, H, 0.85, h);
    mb.use(0xb98a5e, M.WOOD).poly(H, 0.85);
    mb.use(0xf4f4f0).box(x - 3.8, 0.85, z - 0.95, x + 1.8, 2.1, z + 0.95, 'xXzZ');
    mb.use(GLASS, M.GLASS).box(x - 3.5, 1.2, z - 0.98, x + 1.5, 1.8, z + 0.98, 'zZ');
    mb.use(h).box(x - 4.1, 2.1, z - 1.12, x + 2.2, 2.24, z + 1.12, 'xXyYzZ');
  }
  for (let i = 0; i < 14; i++) {
    const x = -84 + i * 13;
    if (Math.abs(x) > 7 && Math.abs(Math.abs(x) - 52) > 3) {
      lamp(mb, x, 70.4, 0, 4.4);
      if (Math.abs(Math.abs(x + 5.2) - 52) > 4) bench(mb, x + 5.2, 70.2, Math.PI);
    }
  }
  for (const x of [-86, -70, -34, -18, 18, 34, 70, 86]) lamp(mb, x, 54.2, P0, 4.8, true);
  for (const s of [-1, 1])
    for (const [x, z] of [
      [24, 54.4],
      [60, 54.4],
      [76, 54.4],
    ])
      bench(mb, s * x, z, 0, P0);
  // steps from the side streets up to the plaza
  for (const s of [-1, 1]) {
    mb.push().rotateY((s * Math.PI) / 2);
    const a = s > 0 ? -55.3 : 34.2,
      b = s > 0 ? -37.6 : 55.3;
    steps(mb, s > 0 ? a : 37.6, b, 90, P0, 0, 0xe2ded4, 0.4);
    mb.pop();
  }
  // cloud sculpture on a shallow pool, name, kiosks, cafe tables, flags
  for (const s of [-1, 1]) {
    const cx = s * 30,
      cz = 41,
      r = 3.6,
      rg = circle(r + 0.5, 28, 0, cx, cz),
      wi = circle(r, 28, 0, cx, cz);
    skin(mb, rg, P0, rg, P0 + 0.45, 0xe9e5dc, M.STONE);
    skin(mb, rg, P0 + 0.45, wi, P0 + 0.451, 0xe9e5dc, M.STONE);
    mb.use(0x8ad2ee, M.WATER_STILL).poly(wi, P0 + 0.36);
    mb.use(0xf6f7f6);
    for (const [a, b, c, q] of [
      [0, 1.9, 0, 1.5],
      [-1.4, 1.5, 0.3, 1.05],
      [1.45, 1.6, -0.2, 1.1],
      [0.5, 2.9, 0.1, 1.0],
      [-0.7, 2.6, -0.3, 0.9],
      [2.3, 1.35, 0.1, 0.6],
      [-2.2, 1.3, 0, 0.55],
    ])
      mb.sphere(cx + a * s, P0 + b, cz + c, q, 16, 10);
    mb.use(0x8fa1b5).cyl(cx, P0 + 0.36, cz, 0.3, 0.5, 8, { cap: false });
  }
  mb.use(0xd2d8da, M.STONE).box(-8, P0, 53.6, 8, P0 + 0.5, 54.8);
  mb.use(0x6fa3d6, M.EMISSIVE, 30);
  letters(mb, 'SKY SPIRE', 0, P0 + 0.5, 54.3, 1.6, 0.4);
  for (const s of [-1, 1]) {
    for (let i = 0; i < 6; i++)
      parasol(mb, s * (57 + (i % 3) * 5), 48.4 + (i > 2 ? 3.4 : 0), [0x5fb0d8, WHITE, 0xf2c33c][i % 3], P0);
    const x = s * 9.5;
    for (let i = 0; i < 3; i++) flagpole(mb, x + s * i * 2.4, 54.8, 8, [0x3f8fd0, 0xf8f6f0, 0xa8c8ea][i], P0);
    mb.push().translate(s * 46, P0, 50);
    mb.use(WHITE, M.METAL_PANEL).cbox(0, 0, 0, 4.4, 2.9, 2.4);
    mb.use(RIDGE).cbox(0, 2.9, 0, 5.2, 0.32, 3.2, 'xXyYzZ');
    mb.use(GLASS, M.GLASS).box(-1.8, 1.05, 1.24, 1.8, 2.2, 1.26, 'xXyYZ');
    mb.sign('h', 30 + s, 0, 2.56, 1.26, 2);
    mb.pop();
  }
  for (let i = 0; i < 24; i++) {
    const t = i / 24,
      a = t * Math.PI * 2,
      x = Math.cos(a) * 43.2,
      z = Math.sin(a) * 43.2;
    if (i % 2 === 0 && z < 33) lamp(mb, Math.cos(a) * 40.4, Math.sin(a) * 40.4, P0, 3.4);
    else if (z < 30 && i % 4 === 1) {
      mb.push().translate(x, P0, z).rotateY(Math.atan2(-x, -z));
      planter(mb, 0, 0, 0, 3.4, rng, 0, 1, 0.5);
      mb.pop();
    }
  }
  for (const s of [-1, 1])
    for (let i = 0; i < 8; i++) {
      const z = -66 + i * 12;
      mb.use(0xd9d4cc, M.CONCRETE).cbox(s * 94, 0, z, 1.2, 0.4, 3);
      hedge(mb, s * 94, z - 1.4, s * 94, z + 1.4, 0.4, 0.7, 0.9);
    }
}
const PROPS = [
  ['vending_machine', 41.8, P0, 49.6, 0],
  ['vending_machine', -41.8, P0, 49.6, 0],
  ['bin', 26.4, P0, 54.4, 0],
  ['bin', -26.4, P0, 54.4, 0],
  ['bin', 62.4, P0, 54.4, 0],
  ...Array.from({ length: 16 }, (_, i) => ['bicycle_parked', -88 + i * 0.75, 0, 73.9 - 3.1, 0]).filter(
    (q) => q[1] < -80,
  ),
];

export default {
  build(mb, lod, rng, { out }) {
    mb.setSeed(91);
    lattice(mb, lod);
    decks(mb, lod);
    podium(mb, lod, rng.fork('mall'));
    lobby(mb, lod);
    plaza(mb, lod, rng.fork('plaza'));
    if (lod === 0) PROPS.forEach(([id, x, y, z, yaw], i) => out.inst(id, x, y, z, yaw, 1, i * 7));
  },
};
