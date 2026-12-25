// 晴岚大厦 (452 m): three bamboo culms cut at a slant like the New Year's kadomatsu. Each culm is a tube frame of closely
// spaced ribs around its own core; every 11 to 14 floors a node (节) with ridge, open garden floor and outrigger columns ties
// the three tubes together with bridges. The slanted cut opens into a roof garden behind a thick pale rim.
import { M } from '../../core/matids.js';
import { gardenTree } from '../../core/plantkit.js';
import {
  TAU,
  lerp,
  circle,
  inset,
  side,
  ring,
  hoop,
  blade,
  doors,
  drum,
  mast,
  bollardLight,
  seat,
  bed,
  bush,
  leaf,
  pad,
  bigTree,
  letters,
  nameWall,
  beacon,
  leafPoly,
  rock,
  rail,
  parasol,
  kiosk,
  totem,
  banner,
  strips,
} from './global_center.js';

const EDGE = 0xa9dca0,
  RIB = 0xf4f3e8,
  RIDGE = 0xeaf0dc,
  CUT = 0xf0dfae,
  NODE = 6; // NODE: height of the open garden floor
const NODES = [22, 66, 114, 166, 222, 278, 334, 390];
const CULMS = [
  { x: 0, z: -15, R: 21, top: 8, cut: 408, n: 48, far: 16, col: 0x9fdcd0 },
  { x: -27, z: 12.5, R: 14.5, top: 6, cut: 296, n: 36, far: 12, col: 0xaee0c8 },
  { x: 22.5, z: 11.5, R: 11.5, top: 4, cut: 180, n: 30, far: 10, col: 0x93d2d4 },
];
const SLANT = 1.05,
  taper = (y) => 1 - (0.17 * y) / 452;
/** Radius between nodes: waisted, flaring to the ridges; the short stump under a cut stays straight. */
const waist = (c, y, y0, y1) =>
  y1 - y0 < 20
    ? c.R * taper(y)
    : c.R * taper(y) * (0.925 + 0.075 * Math.pow(Math.abs((2 * (y - y0)) / (y1 - y0) - 1), 2.4));

function culm(mb, c, lod, rng, idx) {
  const L0 = lod === 0,
    n = L0 ? c.n : c.far,
    bays = c.n / n,
    C = (r) => circle(r, n, c.x, c.z),
    m = L0 ? 6 : 2;
  mb.setSeed(60 + idx);
  const cutY = (x, z) => c.cut + SLANT * (c.z + c.R * taper(c.cut) - z); // low in front (+z), high at the back
  for (let s = 0; s < c.top; s++) {
    const last = s === c.top - 1,
      y0 = s ? NODES[s] + NODE : NODES[0],
      y1 = last ? c.cut - 6 : NODES[s + 1],
      nf = Math.round((y1 - y0) / 4),
      step = nf / m;
    for (let k = 0; k < m; k++) {
      const a = Math.round(k * step),
        b = Math.round((k + 1) * step),
        ya = lerp(y0, y1, a / nf),
        yb = lerp(y0, y1, b / nf);
      mb.color(c.col);
      side(mb, C(waist(c, ya, y0, y1)), ya, C(waist(c, yb, y0, y1)), yb, {
        mat: M.CURTAIN_BLUE,
        nb: bays,
        nf: b - a,
        v0: s * 20 + a,
        u0: idx * 60,
        soft: true,
      });
      mb.use(RIB, M.METAL_PANEL);
      const st = L0 ? 1 : 4;
      for (let i = 0; i < n; i += st) {
        const q = (i / n) * TAU,
          nx = Math.cos(q),
          nz = -Math.sin(q),
          ra = waist(c, ya, y0, y1),
          rb = waist(c, yb, y0, y1);
        blade(
          mb,
          c.x + nx * ra,
          c.z + nz * ra,
          ya,
          c.x + nx * rb,
          c.z + nz * rb,
          yb,
          nx,
          nz,
          L0 ? (i % 4 ? 0.16 : 0.42) : 0.9,
          i % 4 && L0 ? 0.42 : 0.7,
          '',
        );
      }
    }
    if (L0) {
      mb.use(EDGE, M.METAL_PANEL);
      for (let k = 1; k < nf; k++) {
        const y = lerp(y0, y1, k / nf),
          r = waist(c, y, y0, y1);
        hoop(mb, C(r + 0.2), C(r), y - 0.36, y + 0.36, 'otb', { soft: true });
      }
    }
    const r0 = waist(c, y0, y0, y1),
      r1 = waist(c, y1, y0, y1);
    // ridges at both ends; neighbouring culms' ridges cross, so each has its own heights
    mb.use(RIDGE, M.STONE);
    const foot = r0 + 1.3;
    if (L0)
      (hoop(mb, C(foot), C(r0 - (s ? 3.4 : 0)), y0 - 0.9, y0 + 0.5, s ? 'ob' : 'o', { soft: true }),
        ring(mb, C(foot), C(r0), y0 + 0.5));
    else side(mb, C(foot + 0.4), y0 - 0.9, C(r0), y0 + 0.9, { soft: true });
    if (last) {
      crater(mb, c, lod, rng, y1, r1, n, bays, C, cutY, idx);
      continue;
    }
    const rr = r1 + 1.9,
      ri = r1 + 1.3,
      dy = idx * 0.025;
    hoop(mb, C(rr), C(r1), y1 - 1 - dy, y1 + (L0 ? 0.2 : 1.2), L0 ? 'ob' : 'o', { soft: true });
    if (L0) {
      side(mb, C(rr), y1 + 0.2, C(rr - 0.25), y1 + 1.2 - dy, { soft: true });
      hoop(mb, C(rr - 0.25), C(ri), y1, y1 + 1.2 - dy, 'ti', { soft: true });
    }
    mb.use(0xbfd8b0, M.ROOF_FLAT).poly(C(L0 ? ri : rr), L0 ? y1 : y1 + 1.2);
    if (L0)
      (mb.setSeed(70 + idx).use(0xffe9b8, M.EMISSIVE, 40),
        hoop(mb, C(rr + 0.12), C(rr), y1 - 0.45 - dy, y1 - 0.15 - dy, 'otb', { soft: true }));
    mb.setSeed(60 + idx);
    // open garden floor: glazed core wall, raking columns, trees
    const rc = r1 * 0.8,
      y2 = y1 + NODE;
    mb.color(0xd9ecdc);
    side(mb, C(rc), y1, C(rc), y2, { mat: M.CURTAIN_WARM, nb: bays, nf: 1, v0: 300 + s, soft: true });
    const K = 12;
    mb.use(RIB, M.STONE);
    if (L0)
      for (let i = 0; i < K; i++) {
        const q = ((i + 0.5) / K) * TAU,
          q2 = q + (i % 2 ? -1 : 1) * 0.1,
          a = r1 * 0.93,
          b = r1 * 0.97;
        mb.beam(
          [c.x + Math.cos(q) * a, y1, c.z - Math.sin(q) * a],
          [c.x + Math.cos(q2) * b, y2 - 0.9, c.z - Math.sin(q2) * b],
          0.9,
          0.9,
          false,
        );
      }
    if (L0) {
      const T = Math.round(r1 * 0.9),
        g = leaf(rng);
      for (let i = 0; i < T; i++) {
        const q = (i / T) * TAU + 0.13,
          a = r1 * 1.0,
          x = c.x + Math.cos(q) * a,
          z = c.z - Math.sin(q) * a;
        if (i % 4 === 0) gardenTree(mb, x, y1, z, rng.f(3.4, 4.6), rng, 0, rng.chance(0.25) ? 'sakura' : 'round');
        else bush(mb, x, y1 - 0.05, z, rng.f(0.7, 1.05), g);
      }
    }
  }
}
/** The cut: outer wall rises to a slanted edge, a thick rim, and a garden in the hollow. */
function crater(mb, c, lod, rng, y0, r, n, bays, C, cutY, idx) {
  const L0 = lod === 0,
    O = C(r),
    I = C(r * 0.8),
    top = (p) => cutY(p[0], p[1]),
    H = SLANT * 2 * r;
  mb.color(c.col);
  // wall: uv keeps true floors, the slanted edge disappears in the rim
  mb.mat(M.CURTAIN_BLUE, Math.min(255, Math.round((TAU * r * 10) / c.n)), 40);
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n,
      a = O[i],
      b = O[j],
      u = i * bays + idx * 60,
      N = (k) => {
        const q = (k / n) * TAU;
        return [Math.cos(q), 0, -Math.sin(q)];
      },
      v = (y) => 340 + (y - y0) / 4;
    const p = mb.v(a[0], y0, a[1], ...N(i), u, v(y0));
    mb.v(b[0], y0, b[1], ...N(j), u + bays, v(y0));
    mb.v(b[0], top(b), b[1], ...N(j), u + bays, v(top(b)));
    mb.v(a[0], top(a), a[1], ...N(i), u, v(top(a)));
    mb.i3(p, p + 1, p + 2);
    mb.i3(p, p + 2, p + 3);
  }
  mb.use(RIB, M.METAL_PANEL);
  for (let i = 0; i < n; i += L0 ? 1 : 4) {
    const q = (i / n) * TAU,
      nx = Math.cos(q),
      nz = -Math.sin(q);
    blade(
      mb,
      O[i][0],
      O[i][1],
      y0,
      O[i][0],
      O[i][1],
      top(O[i]) - 1,
      nx,
      nz,
      L0 ? (i % 4 ? 0.16 : 0.42) : 0.9,
      i % 4 && L0 ? 0.42 : 0.7,
      '',
    );
  }
  // floor edges run round and stop where the cut begins
  if (L0) {
    mb.use(EDGE, M.METAL_PANEL);
    for (let y = y0 + 4; y < y0 + H + 4; y += 4) {
      const E = C(r + 0.2);
      hoop(mb, E, O, y - 0.36, y + 0.36, 'otb', {
        soft: true,
        skip: (i) => Math.min(top(O[i]), top(O[(i + 1) % n])) < y + 1.6,
      });
    }
  }
  // rim: sloping ring, fat edge, warm light at night
  const R1 = C(r + 1),
    R2 = C(r * 0.8),
    Y = (p, o) => top(p) + o;
  mb.setSeed(80 + idx).use(CUT, M.EMISSIVE, 14);
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n,
      a = R1[i],
      b = R1[j],
      d = R2[i],
      e = R2[j];
    mb.quad([a[0], Y(a, 0.6), a[1]], [b[0], Y(b, 0.6), b[1]], [e[0], Y(e, 0.6), e[1]], [d[0], Y(d, 0.6), d[1]]);
    mb.quad([a[0], Y(a, -1.5), a[1]], [b[0], Y(b, -1.5), b[1]], [b[0], Y(b, 0.6), b[1]], [a[0], Y(a, 0.6), a[1]]);
    if (L0)
      mb.quad(
        [O[i][0], Y(O[i], -1.5), O[i][1]],
        [O[j][0], Y(O[j], -1.5), O[j][1]],
        [b[0], Y(b, -1.5), b[1]],
        [a[0], Y(a, -1.5), a[1]],
      );
  }
  // hollow: warm inner wall, terraced garden
  const yf = y0 + 3;
  mb.setSeed(83 + idx)
    .color(0xf2ead2)
    .mat(M.CURTAIN_WARM, 30, 40);
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n,
      a = I[i],
      b = I[j],
      v = (y) => 400 + (y - yf) / 4,
      u = i * bays;
    mb.quad(
      [b[0], yf, b[1]],
      [a[0], yf, a[1]],
      [a[0], Y(a, 0.6), a[1]],
      [b[0], Y(b, 0.6), b[1]],
      [
        [u + bays, v(yf)],
        [u, v(yf)],
        [u, v(Y(a, 0.6))],
        [u + bays, v(Y(b, 0.6))],
      ],
    );
  }
  mb.use(0xa6d27c, M.GRASS).poly(I, yf);
  const ri = r * 0.8;
  for (let t = 0; t < 3; t++) {
    // stepped lawns climbing towards the back wall
    const h = 3.2 * (t + 1),
      P = I.filter((p) => p[1] - c.z < ri * (0.1 - t * 0.3) + 1e-6);
    if (P.length < 3) continue;
    const zc = c.z + ri * (0.1 - t * 0.3),
      w = Math.sqrt(Math.max(1, ri * ri - (zc - c.z) ** 2)) - 0.05;
    mb.use(0xefe6d0, M.STONE).quad(
      [c.x - w, yf + h - 3.2, zc],
      [c.x + w, yf + h - 3.2, zc],
      [c.x + w, yf + h, zc],
      [c.x - w, yf + h, zc],
    );
    const Q = [[c.x + w, zc], ...circle(ri, 40, c.x, c.z).filter((p) => p[1] < zc - 0.3), [c.x - w, zc]];
    mb.use(t % 2 ? 0x9ccd78 : 0xa6d27c, M.GRASS).poly(Q, yf + h);
  }
  if (L0) {
    for (let i = 0; i < (idx ? 6 : 10); i++) {
      const t = i % 4,
        zc = c.z + ri * (0.1 - (t - 1) * 0.3) - 1.8;
      gardenTree(
        mb,
        c.x + (((i * 7) % 10) / 9 - 0.5) * ri * 1.15,
        yf + (t ? 3.2 * t : 0) - 0.02,
        t ? zc : c.z + ri * 0.45,
        rng.f(3.6, 5.4),
        rng,
        0,
        i % 3 ? 'round' : 'sakura',
      );
    }
    rail(
      mb,
      [
        [c.x - ri * 0.7, yf, c.z + ri * 0.62],
        [c.x + ri * 0.7, yf, c.z + ri * 0.62],
      ],
      1.1,
      2.4,
    );
  } else mb.use(0x6fb45c, M.LEAVES).sphere(c.x, yf + 5, c.z - 2, ri * 0.35, 6, 3);
  if (L0) {
    const z = c.z - r - 0.6,
      y = top([0, z]);
    mb.use(0xe8eef2, M.METAL_PANEL).cyl(c.x, y - 1, z + 1.5, 0.12, idx ? 4 : 5, 6);
    beacon(mb, c.x, y + (idx ? 3 : 4), z + 1.5, 0.22);
  }
}
/** Bridges between culms on the garden floors. */
function links(mb, lod) {
  const W = 5;
  for (const [p, q, top] of [
    [0, 1, 6],
    [0, 2, 4],
  ]) {
    const A = CULMS[p],
      B = CULMS[q],
      dx = B.x - A.x,
      dz = B.z - A.z,
      L = Math.hypot(dx, dz),
      yaw = Math.atan2(dx, dz);
    for (let s = 1; s < top; s++) {
      const y = NODES[s],
        a = A.R * taper(y) * 0.8 - 0.2,
        b = L - B.R * taper(y) * 0.8 + 0.2;
      mb.setSeed(90).push().translate(A.x, y, A.z).rotateY(yaw);
      mb.use(RIB, M.STONE).box(-W / 2 - 0.3, -1.2 + 0.08, a, W / 2 + 0.3, 0.08, b, 'xXyY');
      mb.color(0xc9ecec);
      mb.facade(-W / 2, a, -W / 2, b, 0.08, 4.2, M.CURTAIN_GRID, 2, 4.1);
      mb.facade(W / 2, b, W / 2, a, 0.08, 4.2, M.CURTAIN_GRID, 2, 4.1);
      mb.use(RIB, M.STONE).box(-W / 2 - 0.4, 4.2, a, W / 2 + 0.4, 4.7, b, 'xXyY');
      if (!lod)
        mb.use(0xffe9b8, M.EMISSIVE, 40)
          .box(-W / 2 - 0.36, -0.7, a + 2, -W / 2 - 0.3, -0.5, b - 2, 'xyY')
          .box(W / 2 + 0.3, -0.7, a + 2, W / 2 + 0.36, -0.5, b - 2, 'XyY');
      mb.pop();
    }
  }
}
function lobby(mb, lod) {
  const L0 = lod === 0;
  CULMS.forEach((c, k) => {
    mb.setSeed(95 + k);
    const n = L0 ? c.n : c.far,
      C = (r) => circle(r, n, c.x, c.z),
      r = waist(c, 22, 22, 66);
    mb.color(0xc3e8ea);
    side(mb, C(r * 0.88), 0, C(r * 0.88), 16, { mat: M.CURTAIN_GRID, nb: c.n / n, nf: 4, v0: 500, soft: true });
    mb.color(0xe9efdf).use(RIDGE, M.STONE);
    hoop(mb, C(r + 1.3), C(r * 0.88), 16, 21.1, 'ob', { soft: true });
    // the ribs gather into stout legs that stand on a plinth
    const K = L0 ? c.n / 4 : c.far / 2;
    mb.use(RIB, M.STONE);
    for (let i = 0; i < K; i++) {
      const q = (i / K) * TAU,
        x = c.x + Math.cos(q) * (r + 0.1),
        z = c.z - Math.sin(q) * (r + 0.1);
      if (L0) {
        mb.cyl(x, 0, z, 0.95, 16, 12, { r1: 0.6, cap: false });
        mb.use(0xb7c3c2, M.STONE).cyl(x, 0, z, 1.25, 0.45, 12);
        mb.use(RIB, M.STONE);
      } else mb.cbox(x, 0, z, 1.3, 16, 1.3, 'xXzZ');
    }
    if (L0) {
      mb.use(CUT, M.METAL_PANEL);
      for (let i = 0; i < c.n; i++) {
        const q = ((i + 0.5) / c.n) * TAU,
          nx = Math.cos(q),
          nz = -Math.sin(q);
        blade(
          mb,
          c.x + nx * (r + 1.3),
          c.z + nz * (r + 1.3),
          16.6,
          c.x + nx * (r + 1.3),
          c.z + nz * (r + 1.3),
          20.6,
          nx,
          nz,
          0.14,
          0.3,
          'tb',
        );
      }
      mb.use(0xe6f0ea, M.METAL_PANEL);
      for (const y of [4, 8, 12]) hoop(mb, C(r * 0.88 + 0.18), C(r * 0.88), y - 0.12, y + 0.12, 'otb', { soft: true });
    }
  });
  // atrium between the culms
  const [A, B, Q] = CULMS;
  mb.setSeed(99);
  const P = [
    [B.x + 4, B.z + 3],
    [Q.x - 3, Q.z + 3],
    [A.x + 6, A.z + 4],
    [A.x - 8, A.z + 4],
  ];
  mb.color(0xc9ecec);
  side(mb, P, 0, P, 13, { mat: M.CURTAIN_GRID, bay: 2.4, nf: 4, v0: 520 });
  mb.use(0xd2ecf2, M.GLASS_ROOF).poly(P, 13);
  mb.use(RIB, M.STONE);
  hoop(mb, inset(P, -0.5), P, 12.2, 13.3, 'ob');
  ring(mb, inset(P, -0.5), inset(P, 0.3), 13.3);
  if (L0) hoop(mb, inset(P, 0.3), inset(P, 0.3), 13, 13.3, 'i');
  if (L0) {
    for (let x = -20; x <= 16; x += 4) mb.beam([x, 13.3, 14.4], [x * 0.35 - 0.6, 13.3, -6], 0.25, 0.5, false);
  }
  // leaf canopies over the entrances
  const leaves = [
    [-1.5, 20, 23, 7, 0.05, 6.4],
    [-8, 24, 15, 5, -0.35, 4.8],
    [7.5, 23.6, 13, 4.4, 0.5, 5.2],
  ];
  for (const [x, z, l, w, yaw, y] of leaves) {
    const T = leafPoly(x, z, l, w, yaw, L0 ? 12 : 5);
    mb.use(0xb9e0a0, M.METAL_PANEL);
    const up = (p) => y + 0.045 * Math.pow(p[0] - x, 2) * 0.35 + (p[1] - z) * 0.05;
    mb.poly(T, (px, pz) => up([px, pz]), true);
    mb.poly(T, (px, pz) => up([px, pz]) - 0.3, false);
    for (let i = 0; i < T.length; i++) {
      const a = T[i],
        b = T[(i + 1) % T.length];
      mb.quad([a[0], up(a) - 0.3, a[1]], [b[0], up(b) - 0.3, b[1]], [b[0], up(b), b[1]], [a[0], up(a), a[1]]);
    }
    if (L0)
      for (const s of [-0.3, 0.3]) {
        const px = x + Math.cos(yaw) * l * s,
          pz = z - Math.sin(yaw) * l * s;
        mb.use(RIB, M.METAL_PANEL).cyl(px, 0, pz, 0.16, up([px, pz]) - 0.28, 8, { cap: false });
        mb.use(0xb9e0a0, M.METAL_PANEL);
      }
  }
  if (L0) {
    doors(mb, -1.5, B.z + 2.6, 6, 3.6, 4, 0, RIB);
    drum(mb, -7.5, 17, 1.5, 3);
    drum(mb, 4.6, 16.6, 1.5, 3);
    letters(mb, '晴岚大厦', -1.5, 9.6, 15.4, 2.1, { hex: 0x2f7f78, glow: 60, depth: 0.2 });
  }
}
function grounds(mb, lod, rng, out) {
  const L0 = lod === 0;
  mb.setSeed(110);
  const bands = [];
  for (let i = 0; i < 4; i++) bands.push([-48, 30.4 + i * 3.6, 48, 31.2 + i * 3.6]);
  pad(mb, 100, 90, 0xe6e2d3, lod, L0 ? bands : [], 0xc9d6cc);
  // drop off at the back
  mb.use(0x9aa1ab, M.ASPHALT).box(-48, 0, -44, 48, lod ? 0.1 : 0.04, -38.6, lod ? 'Y' : 'xXzZY');
  if (L0) {
    mb.use(0xf8f8f4, M.PLAIN);
    for (let x = -44; x < 44; x += 6) mb.box(x, 0.04, -41.4, x + 3, 0.075, -41.25, 'Y');
    for (const [x, id] of [
      [-8, 'taxi'],
      [-1, 'taxi'],
      [16, 'car_wagon'],
    ])
      out.inst(id, x, 0.04, -42.7, Math.PI / 2, 1, x + 20);
    doors(mb, 0, -38.2 + 3.4, 4.4, 3, 2);
  }
  mb.use(0xb9e0a0, M.METAL_PANEL);
  const T = leafPoly(0, -38.6, 26, 7, 0, L0 ? 12 : 5);
  mb.prism(T, 5, 5.35, { bottom: true });
  mb.use(RIB, M.METAL_PANEL);
  for (const x of [-8, 8]) mb.cyl(x, 0, -37.6, 0.16, 5, L0 ? 8 : 4, { cap: false });
  // leaf shaped beds with bamboo, a dry stream of gravel, stepping rocks
  const beds = [
    [-37, 36, 22, 7, 0.1, 4],
    [-13, 38.4, 20, 5.4, -0.12, 3],
    [16, 37.6, 22, 6, 0.12, 3],
    [40, 34, 16, 7, 0.5, 2],
    [42, -6, 34, 9, 1.45, 6],
    [-43.6, -20, 30, 8, 1.6, 6],
    [36, -30, 18, 7, 0.6, 3],
    [-30, -29.5, 16, 6, -0.6, 3],
  ];
  beds.forEach(([x, z, l, w, yaw, k0], b) => {
    const k = L0 ? k0 : Math.ceil(k0 / 4);
    const P = leafPoly(x, z, l, w, yaw, L0 ? 10 : 3);
    bed(mb, P, 0, 0.5, rng, lod, { n: 12, rim: 0xe9e6d8 });
    for (let i = 0; i < k; i++) {
      const t = ((i + 0.5) / k - 0.5) * l * 0.62,
        px = x + Math.cos(yaw) * t,
        pz = z - Math.sin(yaw) * t;
      bigTree(out, mb, b === 5 ? 'tree_zelkova' : 'tree_bamboo', px, pz, rng.f(7, 9), rng, lod, 0.36);
    }
  });
  if (!L0) return;
  mb.use(0xe8e6de, M.GRAVEL);
  const S = [
    [31, 26],
    [36, 22],
    [38, 12],
    [37, 2],
    [35, -10],
    [30, -22],
    [27, -22],
    [31.5, -10],
    [33.5, 2],
    [35, 12],
    [33, 20],
    [28, 25],
  ];
  mb.prism(S.slice().reverse(), 0, 0.05);
  for (let i = 0; i < 9; i++) rock(mb, 34.6 + Math.sin(i * 2.1) * 1.2, 0.03, -16 + i * 4.4, 0.5 + (i % 3) * 0.28);
  for (let i = 0; i < 7; i++) mb.use(0xc9ced0, M.STONE).cyl(33 + (i % 2) * 1.2, 0.05, 18 - i * 1.5, 0.5, 0.14, 9);
  for (let i = 0; i < 3; i++) strips(mb, -45, 45, 4.5, 0.4, 31.2 + i * 3.6, 34 + i * 3.6, 0xc9d6cc);
  kiosk(mb, -45, 19, 1.2, 0x5fae86, 41);
  for (const [x, z, k] of [
    [-44.6, 25, 0],
    [-41, 27.4, 1],
    [-45.4, 29, 1],
    [26.4, 28.2, 1],
    [22, 28.6, 0],
  ])
    parasol(mb, x, z, k ? 0xf4f1ea : 0x9ed08a, 0, x);
  totem(mb, -14, 28.6, 0.3, 0x2f7f78, 12);
  for (let i = 0; i < 9; i++) banner(mb, -39.6 + i * 10, 43.2, i % 2 ? 0x2f9f8c : 0x9ccf62);
  nameWall(mb, -33, 28.6, 10, 2.6, '晴岚大厦', 'SEIRAN TOWER', { ink: 0x2f7f78 });
  for (let x = -45; x <= 45; x += 10) mast(mb, x, 43.4, 5.4);
  for (const [x, z, w] of [
    [-22, 33.4, 0],
    [-5, 34.2, 0],
    [8, 33.4, 0],
    [26, 33, 0],
    [31, 17, 1.57],
    [31, 8, 1.57],
  ])
    seat(mb, x, z, 2.6, w);
  for (let i = 0; i < 12; i++) bollardLight(mb, -46.6, -34 + i * 5.4);
  for (let i = 0; i < 12; i++) bollardLight(mb, 47.6, -34 + i * 5.4);
  for (const x of [-26, 11]) out.inst('bin', x, 0, 33.6);
  for (let i = 0; i < 9; i++) out.inst('bicycle_parked', 38 + i * 0.7, 0, 23, 0, 1, i);
}
export default {
  build(mb, lod, rng, { out }) {
    grounds(mb, lod, rng, out);
    lobby(mb, lod);
    CULMS.forEach((c, i) => {
      culm(mb, c, lod, rng, i);
      out.block({ x: c.x, z: c.z, yaw: 0, w: c.R * 1.6, d: c.R * 1.6, y0: 0, y1: c.cut });
    });
    links(mb, lod);
  },
};
