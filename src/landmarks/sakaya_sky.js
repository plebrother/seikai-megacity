// 坂谷天空大厦, 230 m: two folded glass crystals on a terraced station podium, joined by a slot of sky gardens with a coral lift shaft.
// Structure: a concrete core behind the slot, perimeter columns behind the fins, belt trusses at the two plant floors, roof deck at 222 m.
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
  ringPieces,
  circle,
  rect,
  rrect,
  ringAt,
  ringSlab,
  loft,
  glassQuad,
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
  screen,
  gardenTree,
  shrub,
  planter,
  farTrees,
} from './sakaya_crossing.js';
const { sin, cos, PI, hypot, max, min, round, abs } = Math;
const Y0 = 35,
  FH = 4.25,
  YA = Y0 + 44 * FH,
  YB = Y0 + 37 * FH; // roofs at 222 and 192.25

/** Rectangle with four corner cuts [front-left, front-right, back-right, back-left], counter-clockwise from above, always 8 points. */
const cut = (x0, z0, x1, z1, [a, b, c, d]) => [
  [x0 + a, z1],
  [x1 - b, z1],
  [x1, z1 - b],
  [x1, z0 + c],
  [x1 - c, z0],
  [x0 + d, z0],
  [x0, z0 + d],
  [x0, z1 - a],
];
/** Glass crystal between two 8-point plans: even sides are the main walls, odd sides the folded facets. */
function crystal(mb, p0, p1, y0, y1, lod, { glass, facet, fin, bay = 3, plant = [], skip = [] }) {
  const n = 8,
    fl = round((y1 - y0) / FH),
    H = y1 - y0;
  for (let i = 0; i < n; i++) {
    const k = (i + 1) % n,
      a = [p0[i][0], y0, p0[i][1]],
      b = [p0[k][0], y0, p0[k][1]],
      c = [p1[k][0], y1, p1[k][1]],
      d = [p1[i][0], y1, p1[i][1]],
      odd = i % 2,
      L0 = hypot(b[0] - a[0], b[2] - a[2]),
      L1 = hypot(c[0] - d[0], c[2] - d[2]);
    if (L0 < 0.02 && L1 < 0.02) continue;
    glassQuad(mb, a, b, c, d, odd ? M.CURTAIN_WARM : M.CURTAIN_GRID, odd ? 2.6 : bay, FH, odd ? facet : glass, y0);
    if (lod || skip.includes(i)) continue;
    let dx = L0 > L1 ? b[0] - a[0] : c[0] - d[0],
      dz = L0 > L1 ? b[2] - a[2] : c[2] - d[2];
    const L = hypot(dx, dz);
    dx /= L;
    dz /= L;
    const nx = -dz,
      nz = dx,
      o = L0 > L1 ? a : d; // outward normal (front wall runs +x, normal +z)
    const s = (p) => (p[0] - o[0]) * dx + (p[2] - o[2]) * dz,
      sl = (t) => s(a) + (s(d) - s(a)) * t,
      sr = (t) => s(b) + (s(c) - s(b)) * t,
      W = (q, t, out) => {
        const wx = a[0] + (d[0] - a[0]) * t,
          wz = a[2] + (d[2] - a[2]) * t,
          r = q - sl(t);
        return [wx + dx * r - nz * 0 + nx * -1 * -out * 1 * 1, y0 + H * t, wz + dz * r + nz * out];
      };
    // floor ledges
    mb.use(odd ? 0xf6f8f8 : 0xe6eef2, M.PLAIN);
    for (let f = odd ? 2 : 1; f < fl; f += odd ? 2 : 1) {
      const t = f / fl,
        q0 = sl(t) + 0.05,
        q1 = sr(t) - 0.05;
      if (q1 - q0 < 0.6) continue;
      const thick = plant.includes(f) ? 1.4 : odd ? 0.5 : 0.28,
        A = W(q0, t, 0),
        B = W(q1, t, 0),
        g = thick > 1 ? 0.38 : 0.2,
        u = (P, y, out) => [P[0] + nx * out, y, P[2] + nz * out],
        y = y0 + H * t;
      mb.quad(u(A, y - thick / 2, g), u(B, y - thick / 2, g), u(B, y + thick / 2, g), u(A, y + thick / 2, g));
      mb.quad(u(A, y + thick / 2, g), u(B, y + thick / 2, g), u(B, y + thick / 2, -0.1), u(A, y + thick / 2, -0.1));
      mb.quad(u(A, y - thick / 2, -0.1), u(B, y - thick / 2, -0.1), u(B, y - thick / 2, g), u(A, y - thick / 2, g));
    }
    if (odd) continue;
    // vertical fins, clipped by the slanted fold lines
    const nb = Math.floor(L / bay),
      off = (L - nb * bay) / 2;
    for (let j = 0; j <= nb; j++) {
      const q = off + j * bay,
        big = j % 3 === 0;
      let t0 = 0,
        t1 = 1;
      const clip = (v0, v1, sign) => {
        const f0 = sign * (q - v0),
          f1 = sign * (q - v1);
        if (f0 < 0 && f1 < 0) t1 = -1;
        else if (f0 < 0) t0 = max(t0, f0 / (f0 - f1));
        else if (f1 < 0) t1 = min(t1, f0 / (f0 - f1));
      };
      clip(sl(0) + 0.3, sl(1) + 0.3, 1);
      clip(sr(0) - 0.3, sr(1) - 0.3, -1);
      if (t1 - t0 < 0.02) continue;
      const w = big ? 0.17 : 0.09,
        e = big ? 0.62 : 0.4,
        Q = (v, t, out) => {
          const p = W(v, t, 0);
          return [p[0] + nx * out, p[1], p[2] + nz * out];
        };
      mb.use(fin, M.PLAIN);
      mb.quad(Q(q - w, t0, e), Q(q + w, t0, e), Q(q + w, t1, e), Q(q - w, t1, e));
      mb.quad(Q(q - w, t0, 0), Q(q - w, t0, e), Q(q - w, t1, e), Q(q - w, t1, 0));
      mb.quad(Q(q + w, t0, e), Q(q + w, t0, 0), Q(q + w, t1, 0), Q(q + w, t1, e));
    }
  }
  if (lod)
    for (const f of plant) {
      const q = p0.map((a, i) => [a[0] + (p1[i][0] - a[0]) * (f / fl), a[1] + (p1[i][1] - a[1]) * (f / fl)]),
        mx = (p0[0][0] + p0[2][0]) / 2,
        mz = (p0[1][1] + p0[5][1]) / 2,
        o = q.map(([x, z]) => {
          const l = hypot(x - mx, z - mz);
          return [x + ((x - mx) / l) * 1.1, z + ((z - mz) / l) * 1.1];
        }),
        y = y0 + f * FH;
      mb.use(0xe6eef2);
      ringSlab(
        mb,
        o,
        q.map(([x, z], i) => [x + (mx - x) * 0.02, z + (mz - z) * 0.02]),
        y - 0.8,
        y + 0.8,
        'otb',
      );
    }
  // light lines along the fold edges: the night signature of the tower
  for (let i = 0; i < n; i++) {
    const g = lod ? 0.94 : 0.62,
      a = [p0[i][0], y0, p0[i][1]],
      d = [p1[i][0], y1, p1[i][1]],
      j = i % 2 ? (i + 1) % n : (i + n - 1) % n;
    if (hypot(p0[i][0] - p0[j][0], p0[i][1] - p0[j][1]) < 0.02 && i % 2 === 0) continue;
    mb.use(0xf7fbfc, M.EMISSIVE, 45).beam(a, d, g, g, false);
  }
}

function podium(mb, lod, rng) {
  const T = [
      [-41, -36, 41, 20, 0, 15, [7, 1, 1, 7]],
      [-41, -36, 31, 14, 15, 25, [9, 1, 1, 6]],
      [-35, -36, 31, 8.5, 25, 35, [6, 1, 1, 8]],
    ],
    n = lod ? 2 : 8;
  T.forEach(([x0, z0, x1, z1, y0, y1, r], k) => {
    const p = rrect(x0, z0, x1, z1, r, n),
      up = T[k + 1],
      fl = round((y1 - y0) / 5);
    mb.setSeed(20 + k * 40);
    for (let i = 0; i < p.length; i++) {
      const a = p[i],
        b = p[(i + 1) % p.length],
        L = hypot(a[0] - b[0], a[1] - b[1]);
      if (L < 0.05) continue;
      const back = (a[1] + b[1]) / 2 < z0 + 0.5,
        dx = (b[0] - a[0]) / L,
        front = dx > 0.05;
      mb.facade(
        a[0],
        a[1],
        b[0],
        b[1],
        y0,
        y1,
        back ? M.PLASTER : front ? (k ? M.CURTAIN_FINS : M.STORE_GLASS) : M.CURTAIN_GRID,
        L < 3 ? 1.6 : 4,
        5,
        back ? 0xe2e0d8 : k ? 0xcfe4f0 : 0xd9ebf4,
      );
    }
    const inner = (q) =>
        rrect(
          x0 + q,
          z0 + q,
          x1 - q,
          z1 - q,
          r.map((v) => max(0.2, v - q)),
          n,
        ),
      outer = (q) =>
        rrect(
          x0 - q,
          z0 - q,
          x1 + q,
          z1 + q,
          r.map((v) => v + q),
          n,
        );
    for (let f = k ? 0 : 1; f <= fl; f++) {
      const y = y0 + f * 5,
        top = f === fl,
        g = lod ? 0.9 : top ? 0.95 : 0.7;
      if (lod && !top) continue;
      mb.use(COL.white, M.PLAIN);
      if (f === 0) continue;
      ringSlab(
        mb,
        outer(g),
        top ? inner(0.4) : p,
        y - (lod ? 1.2 : 0.75),
        y + (top ? 0.55 : 0.4),
        top ? 'oitb' : 'otb',
      );
      if (!lod) {
        mb.use(0xfff0cc, M.EMISSIVE, 40);
        ringSlab(mb, outer(g + 0.03), outer(g - 0.3), y - 0.62, y - 0.5, 'o');
      }
    }
    mb.use(k === 2 ? 0xc4b79f : 0xcdbb9a, k === 2 ? M.PAVING : M.WOOD).poly(inner(0.4), y1);
    if (lod) {
      const m = up ? 8 - k : 6;
      for (let i = 0; i < m; i++)
        gardenTree(
          mb,
          x0 + 9 + ((x1 - x0 - 18) * i) / (m - 1),
          y1,
          z1 - 1.9,
          4.6,
          rng,
          1,
          i % 3 === 1 ? 'sakura' : 'round',
        );
      if (up) mb.use(0x6fb45c, M.LEAVES).box(x0 + 8, y1, z1 - 2.6, x1 - 8, y1 + 1.2, z1 - 1.2, 'xXYzZ');
      return;
    }
    const rim = outer(0.5),
      half = 2 * (n + 1);
    railing(
      mb,
      [...rim.slice(half), ...rim.slice(0, half)]
        .filter((q, i, l) => !i || hypot(q[0] - l[i - 1][0], q[1] - l[i - 1][1]) > 0.05)
        .map(([a, b]) => [a, y1 + 0.55, b]),
      { h: 0.75, glass: 0.55, post: 3, hex: COL.white, closed: false },
    );
    // terrace gardens on the free strip in front of the next tier
    if (up) {
      const zi = up[3],
        zo = z1;
      for (let x = x0 + 8; x < x1 - 8; x += rng.f(4.6, 6.4)) {
        gardenTree(mb, x, y1 + 0.3, zo - 1.9, rng.f(3.2, 4.6), rng, 0, rng.chance(0.3) ? 'sakura' : 'round');
      }
      planter(mb, (x0 + x1) / 2, y1, zo - 1.9, x1 - x0 - 15, rng, 0, 1.3, 0.55, COL.stone);
      for (let i = 0; i < 5; i++) person(mb, rng.f(x0 + 9, up[2] - 9), y1, zi + 1.3 + rng.f(0, 0.8), rng.f(0, 6), rng);
      if (k === 0) {
        for (let i = 0; i < 4; i++)
          parasol(mb, 34.8 + (i % 2) * 2.8, y1, -26 + i * 7, rng, [COL.coral, COL.blue, 0xf2c45a][i % 3]);
        for (let i = 0; i < 6; i++) gardenTree(mb, 39.2, y1, -31 + i * 7.4, rng.f(3, 4.2), rng, 0, 'round');
        planter(mb, 34, y1, 7.5, 5, rng, 0, 1.2, 0.55, COL.stone);
      }
    }
  });
  if (lod) {
    // screen, name, canopy and the coral ribbon carry the front from far away
    at(mb, 23.5, 0, 14, 0, () => {
      mb.use(COL.dark).box(-11.5, 16.3, 0, 1.6, 23.9, 1.15, 'xXyYZ');
      screen(mb, -11.1, 1.3, 1.2, 1.3, 16.7, 23.5);
    });
    mb.use(COL.white, M.METAL_PANEL).box(-7.8, 10.3, 20, 9.8, 13.8, 20.3, 'xXZ');
    letters(mb, '坂谷天空', 1, 10.7, 20.3, 3.0, { hex: COL.coral, mat: M.EMISSIVE, p0: 70, depth: 0.35, gap: 0.25 });
    mb.use(COL.white).box(-10.5, 5.6, 20, 12.5, 6.3, 27.4, 'xXyYZ');
    mb.use(COL.coral)
      .beam([-13.5, 0.4, 23.6], [-24.5, 7.4, 23.6], 1.9, 1.6)
      .beam([-27.2, 7.4, 23.6], [-39, 14.9, 23.6], 1.9, 1.6);
    return;
  }
  // roof strip around the towers on the last tier
  for (let i = 0; i < 6; i++)
    gardenTree(mb, -31 + i * 11.6 + (i > 2 ? 3 : 0), 35, 6.6, rng.f(3, 4), rng, 0, i % 3 === 1 ? 'sakura' : 'round');
  for (let i = 0; i < 4; i++) roofUnit(mb, -20 + i * 12, 35, -34.2, 7, 1.9, 2);
  // street front: shops, entrance hall, big canopy
  at(mb, 0, 0, 20, 0, () => {
    at(mb, 0, 0, 0, 0, () => {
      shopRow(mb, -33, -11, 0.02, rng, { h: 4.2, w: 5.5 });
      shopRow(mb, 13, 33, 0.02, rng, { h: 4.2, w: 5 });
    });
    mb.use(COL.white, M.METAL_PANEL);
    const c = rrect(-10.5, -0.02, 12.5, 7.5, [2.6, 0.01, 0.01, 2.6], 6);
    mb.prism(c, 5.7, 6.2, { bottom: true });
    mb.use(0xfff0cc, M.EMISSIVE, 50);
    for (let i = 0; i < 6; i++) mb.box(-8 + i * 3.4, 5.62, 1.2, -7.2 + i * 3.4, 5.68, 6.2, 'xXyzZ');
    mb.use(COL.steel);
    for (const x of [-9, -3, 5, 11]) mb.cyl(x, 0, 6.3, 0.17, 5.7, 10, { cap: false });
    mb.use(COL.coral, M.METAL_PANEL).box(-6.5, 5.4, 7.52, 8.5, 6.85, 7.72, 'xXyYzZ');
    letters(mb, 'SAKAYA SKY', 1, 5.68, 7.72, 0.9, { t: 0.18, hex: 0xffffff, mat: M.EMISSIVE, p0: 70, depth: 0.08 });
    mb.use(COL.white, M.METAL_PANEL).box(-7.8, 10.3, 0, 9.8, 14.4, 0.3, 'xXZ');
    letters(mb, '坂谷天空', 1, 10.8, 0.3, 3.0, { hex: COL.coral, mat: M.EMISSIVE, p0: 70, depth: 0.2, gap: 0.25 });
    glowSpill(mb, -10.5, 12.5, 0.4, 9, 0xffe2b4, 0.5);
    for (const x of [-6.5, -1, 4.5, 9]) doors(mb, x, 0, 0.02, 4, 1.05, 3);
    mb.use(COL.frame).box(-9.5, 4.2, 0, 11.5, 4.5, 0.35, 'xXyYZ');
  });
  // video wall on the right shoulder, vertical name fin on the left
  at(mb, 23.5, 0, 14, 0, () => {
    mb.use(COL.dark).box(-11.5, 16.3, 0, 1.6, 23.9, 0.85, 'xXyYZ');
    screen(mb, -11.1, 0.9, 1.2, 0.9, 16.7, 23.5);
  });
  // coral escalator ribbon from the forecourt to the first terrace
  const esc = (a, b, w) => {
    mb.use(COL.coral, M.METAL_PANEL).beam([a[0], a[1] - 0.35, a[2]], [b[0], b[1] - 0.35, b[2]], w, 0.75);
    mb.use(0xf6e3d8).beam([a[0], a[1] + 0.1, a[2]], [b[0], b[1] + 0.1, b[2]], 1.0, 0.05);
    for (const s of [-1, 1]) {
      mb.use(COL.glass, M.GLASS).beam(
        [a[0], a[1] + 0.52, a[2] + s * (w / 2 - 0.08)],
        [b[0], b[1] + 0.52, b[2] + s * (w / 2 - 0.08)],
        0.05,
        0.85,
      );
      mb.use(COL.frame).beam(
        [a[0], a[1] + 0.99, a[2] + s * (w / 2 - 0.08)],
        [b[0], b[1] + 0.99, b[2] + s * (w / 2 - 0.08)],
        0.12,
        0.08,
      );
    }
  };
  const z = 23.6;
  esc([-13.5, 0.42, z], [-24.5, 7.4, z], 1.9);
  esc([-27.2, 7.4, z], [-39.0, 14.9, z], 1.9);
  mb.use(COL.coral, M.METAL_PANEL).box(-27.4, 6.65, z - 0.95, -24.3, 7.42, z + 0.95, 'xXyYzZ');
  railing(
    mb,
    [
      [-24.4, 7.42, z + 0.85],
      [-27.3, 7.42, z + 0.85],
    ],
    { glass: 0.8 },
  );
  mb.use(COL.coral, M.METAL_PANEL).box(-41.4, 14.2, 20.4, -38.6, 14.95, z + 0.95, 'xXyYzZ');
  railing(
    mb,
    [
      [-38.7, 14.95, z + 0.85],
      [-41.3, 14.95, z + 0.85],
      [-41.3, 14.95, 21],
    ],
    { glass: 0.8 },
  );
  mb.use(COL.white);
  for (const [x, y] of [
    [-25.8, 6.6],
    [-33.5, 10.2],
    [-40, 14.2],
  ])
    mb.cyl(x, 0, z, 0.26, y, 10, { cap: false }).cbox(x, 0, z, 1, 0.4, 1);
  // loading bay and service doors at the back
  at(mb, 0, 0, -36, PI, () => {
    for (let i = 0; i < 6; i++) {
      mb.use(0xb7c1c8, M.SHUTTER).box(-30 + i * 7, 0, 0, -25 + i * 7, 4.2, 0.08, 'xXYZ');
      mb.use(COL.coral).box(-30.4 + i * 7, 4.2, 0, -24.6 + i * 7, 4.6, 0.5, 'xXyYZ');
      mb.use(0xf2c33c)
        .cbox(-30.5 + i * 7, 0, 0.5, 0.25, 1, 0.25)
        .cbox(-24.5 + i * 7, 0, 0.5, 0.25, 1, 0.25);
    }
    mb.use(0x8fa0b0).box(16, 0, 0, 18.2, 2.3, 0.08, 'xXYZ');
    for (let y = 7; y < 34; y += 5) mb.use(0xb9c4cc).facade(-34, 0.12, 30, 0.12, y, y + 1.6, M.LOUVER, 2, 0.8);
  });
}

function slot(mb, lod, rng) {
  // recessed core between the crystals
  mb.setSeed(150);
  mb.facade(-4, -3, 4, -3, Y0, YB, M.CURTAIN_FINS, 2.6, FH, 0x7fb2e0);
  mb.facade(4, -28.5, -4, -28.5, Y0, YB, M.CURTAIN_GRID, 2.6, FH, 0x7fb2e0);
  mb.use(COL.coral, M.METAL_PANEL).box(-1.5, Y0, -3, 1.5, YA + 5.6, 0.2, lod ? 'xXYZ' : 'xXYZ');
  mb.use(COL.coral, M.METAL_PANEL).box(-1.5, YB, -6.4, 1.5, YA + 5.6, -3, 'xXYz');
  mb.use(COL.white, M.METAL_PANEL).box(-1.4, YB, -28.5, 1.0, YA - 9, -6.4, 'xXYz'); // the shaft continues above the lower roof
  if (lod) {
    for (let f = 4; f < 36; f += 8) {
      const y = Y0 + f * FH;
      mb.use(COL.white).box(-3.9, y - 0.6, -3, 3.9, y, 4.4, 'yYZ');
      gardenTree(mb, -2.4, y, 2, 4.8, rng, 1, f % 16 ? 'sakura' : 'round');
    }
  }
  if (lod) return;
  mb.use(0xffc2ad, M.EMISSIVE, 30).box(-1.05, Y0 + 1.1, 0.2, 1.05, YA + 4.6, 0.26, 'xXyYZ');
  mb.use(COL.coral);
  for (let y = Y0 + 1; y < YA + 4; y += FH * 2) mb.box(-1.2, y, 0.2, 1.2, y + 0.4, 0.4, 'xXyYZ');
  for (const [q, s] of [
    [0.24, 0],
    [0.61, 1],
    [0.83, 0],
  ]) {
    const y = Y0 + (YA - Y0) * q;
    mb.use(0xfff6e4, M.EMISSIVE, 70).box(-0.9, y, 0.4, 0.9, y + 2.6, 0.5, 'xXyYZ');
    void s;
  }
  for (let f = 4; f < 36; f += 8) {
    const y = Y0 + f * FH;
    mb.use(COL.white).box(-3.97, y - 0.5, -3, 3.97, y, 4.4, 'yYZ');
    railing(
      mb,
      [
        [-3.8, y, 4.25],
        [3.8, y, 4.25],
      ],
      { glass: 0.85, hex: COL.white },
    );
    gardenTree(mb, -2.7, y, 1.6, 5.2, rng, 0, f % 16 ? 'sakura' : 'round');
    gardenTree(mb, 2.7, y, 2.4, 4.4, rng, 0, 'round');
    planter(mb, 0, y, 3.5, 6.4, rng, 0, 0.8, 0.5);
  }
}

function crown(mb, pA, pB, lod, rng) {
  const glassWall = (p, y, h, hex) => {
    mb.use(hex, M.GLASS);
    loft(mb, [ringAt(p, y), ringAt(p, y + h)], { cap0: false, cap1: false });
    const q = p.map(([x, z]) => {
      const cx = (p[0][0] + p[4][0]) / 2,
        cz = (p[0][1] + p[4][1]) / 2,
        l = hypot(x - cx, z - cz);
      return [x - ((x - cx) / l) * 0.35, z - ((z - cz) / l) * 0.35];
    });
    loft(
      mb,
      [ringAt(q, y + h).reverse(), ringAt(q, y).reverse()]
        .map((r) => r.slice())
        .reverse()
        .map((r) => r),
      { cap0: false, cap1: false },
    );
    mb.use(COL.white);
    ringSlab(mb, p, q, y + h, y + h + 0.16, 'oit');
    return q;
  };
  // roof A: observation deck
  const deck = pA.map(([x, z]) => [x, z]);
  mb.use(COL.wood, M.WOOD).poly(deck, YA);
  mb.use(0xbcc7ce, M.ROOF_FLAT).poly(pB, YB);
  glassWall(pA, YA, 2.7, 0xcfe6f4);
  glassWall(pB, YB, lod ? 2.4 : 1.8, 0xcfe6f4);
  const hx = -20,
    hz = -21.5,
    R = 8.4,
    HY = YA + 7.6;
  mb.use(COL.white, M.PLAIN).cyl(hx, HY - 0.7, hz, R, 0.7, lod ? 12 : 40, { cap: false, capBottom: true, r1: R + 0.2 });
  if (lod) mb.use(0x8fb9a4).cyl(hx, HY - 0.02, hz, R + 0.2, 0.02, 12);
  mb.use(COL.white);
  for (let i = 0; i < (lod ? 3 : 6); i++) {
    const a = (i / (lod ? 3 : 6)) * TAU;
    mb.beam(
      [hx + cos(a) * 3.4, YA, hz + sin(a) * 3.4],
      [hx + cos(a) * 6.8, HY - 0.7, hz + sin(a) * 6.8],
      lod ? 0.8 : 0.45,
    );
  }
  mb.use(0xe8edf0).cyl(hx, YA, hz, 2.6, HY - YA - 0.7, lod ? 6 : 20, { cap: false });
  if (lod) {
    mb.use(COL.steel).cyl(-24, YA, -29, 0.5, 13, 4, { r1: 0.15 });
    for (let i = 0; i < 5; i++) gardenTree(mb, 10 + i * 4, YB, -20 + (i % 3) * 6, 5, rng, 1, 'round');
    return;
  }
  // helipad marking, edge net, lights
  mosaic(
    mb,
    circle(R + 0.2, 40, hx, hz),
    HY,
    4,
    0x8fb9a4,
    0x8fb9a4,
    undefined,
    [
      ...ringPieces(6.4, 5.8, 40, hx, hz, 0xf8f8f4, M.PLAIN),
      ...[
        [-1.7, -2.2, -1, 2.2],
        [1, -2.2, 1.7, 2.2],
        [-1, -0.35, 1, 0.35],
      ].map(([a, b, c, d]) => [rect(hx + a, hz + b, hx + c, hz + d), 0xf8f8f4, M.PLAIN]),
    ],
    { mat: M.PLAIN },
  );
  mb.use(COL.frame);
  ringSlab(mb, circle(R + 1.5, 40, hx, hz), circle(R + 0.2, 40, hx, hz), HY - 0.55, HY - 0.45, 'otb');
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU;
    mb.use(0x8fe0a8, M.EMISSIVE, 90).cyl(hx + cos(a) * (R - 0.4), HY, hz + sin(a) * (R - 0.4), 0.13, 0.14, 8);
  }
  // spiral stair to the pad
  const sx = -7.6,
    sz = -22.5;
  mb.use(COL.white).cyl(sx, YA, sz, 0.2, HY - YA + 1.1, 10);
  mb.box(hx + R - 0.6, HY - 0.32, sz - 0.7, sx - 0.3, HY - 0.02, sz + 0.7, 'xXyYzZ');
  for (let i = 0; i < 30; i++) {
    const a = i * 0.36 + 1.5,
      a1 = a + 0.39,
      y = YA + ((i + 1) * (HY - YA)) / 30.5,
      r0 = 0.2,
      r1 = 1.7,
      P = (r, q) => [sx + cos(q) * r, sz - sin(q) * r];
    mb.prism([P(r0, a), P(r1, a), P(r1, a1), P(r0, a1)], y - 0.12, y, { bottom: true });
    const q = P(r1 - 0.05, a);
    mb.cbox(q[0], y, q[1], 0.05, 1, 0.05, 'xXzZ');
    if (i < 29) {
      const w = P(r1 - 0.05, a + 0.36);
      mb.beam([q[0], y + 1, q[1]], [w[0], y + 1 + (HY - YA) / 30.5, w[1]], 0.09, 0.07);
    }
  }
  // lift house, sky bar with a leaf roof, lawn, hammocks, benches, telescopes
  mb.use(COL.cream, M.PLASTER).box(-12, YA, -14, -3.0, YA + 3.6, -6, 'xXzZ');
  mb.use(COL.coral).box(-12.6, YA + 3.6, -14.6, -2.6, YA + 3.95, -5.2, 'xXyYzZ');
  at(mb, -7.6, YA, -6, 0, () => {
    doors(mb, 0, 0, 0, 4, 1.05, 2.6);
    letters(mb, 'SKY DECK', 0, 3.98, 0.4, 0.8, { t: 0.14, hex: COL.white, mat: M.EMISSIVE, p0: 60 });
  });
  mb.use(0x9ccf78, M.GRASS).prism(
    [
      [-30.8, -10.6],
      [-21.4, -10.6],
      [-21.4, -2.4],
      [-23.6, -2.4],
      [-30.8, -9.2],
    ],
    YA,
    YA + 0.12,
  );
  for (let i = 0; i < 3; i++) {
    at(mb, -23.2 - i * 1.7, YA + 0.12, -5.2 - i * 1.6, PI / 4, () => {
      mb.use(COL.wood).cbox(-2.1, 0, 0, 0.12, 1.5, 0.12).cbox(2.1, 0, 0, 0.12, 1.5, 0.12);
      mb.use([COL.coral, 0xfff2dc, COL.blue][i]).tube(
        [
          [-2.1, 1.4, 0],
          [-1, 0.8, 0],
          [0, 0.6, 0],
          [1, 0.8, 0],
          [2.1, 1.4, 0],
        ],
        0.24,
        6,
      );
    });
  }
  for (const [x, z, a] of [
    [-13, 1.2, 0],
    [-9, 1.2, 0],
    [-5.6, -2.5, PI / 2],
    [-18, -5, PI],
  ])
    bench(mb, x, YA, z, a, 2.2, false);
  for (let i = 0; i < 4; i++) {
    const x = -15.4 + i * 3.2;
    mb.use(COL.blue).cyl(x, YA, 3.7, 0.06, 1.1, 6);
    mb.use(COL.white).beam([x, YA + 1.2, 3.4], [x, YA + 1.35, 4.1], 0.2, 0.2);
  }
  for (let i = 0; i < 4; i++) parasol(mb, -19.5 + i * 0.9, YA, -9.6 + i * 2.6, rng, i % 2 ? COL.coral : 0xfff2dc);
  for (let i = 0; i < 14; i++) person(mb, rng.f(-15, -5), YA, rng.f(-3.4, 4), rng.f(0, 6), rng);
  for (let i = 0; i < 4; i++) bollardLight(mb, -20.8, YA, -10 + i * 2.4);
  mast(mb, -30.6, YA, -31.4, 13);
  mast(mb, -5.4, YA, -31.4, 8, false);
  for (const x of [-26, -10]) {
    mb.use(COL.grey).box(x - 1.6, YA, -31.6, x + 1.6, YA + 1.8, -29.6);
  }
  // window cleaning crane
  mb.use(0xf2c33c)
    .box(-8.4, YA, -19, -6.4, YA + 1.2, -15.6)
    .cbox(-7.4, YA + 1.2, -17.3, 1, 2.2, 1);
  mb.beam([-7.4, YA + 3.6, -17.3], [-2.6, YA + 5.2, -17.3], 0.5);
  // roof B: sky farm with pergola and pool
  mb.use(0xa9d080, M.GRASS).box(7, YB, -27, 27, YB + 0.35, -15, 'xXYzZ');
  for (let i = 0; i < 9; i++)
    gardenTree(
      mb,
      8.5 + (i % 5) * 4.4,
      YB + 0.35,
      i < 5 ? -25 : -17.5,
      rng.f(4, 6),
      rng,
      0,
      rng.chance(0.3) ? 'sakura' : 'round',
    );
  mb.use(COL.stone, M.STONE);
  ringSlab(mb, rect(8, -11.5, 20, -5), rect(8.6, -10.9, 19.4, -5.6), YB, YB + 0.6, 'oit');
  mb.use(0x8ad2ee, M.WATER_STILL).poly(rect(8.6, -10.9, 19.4, -5.6), YB + 0.42);
  mb.use(COL.white);
  for (let i = 0; i < 6; i++) {
    mb.cbox(22.5, YB, -12 + i * 2, 0.2, 3, 0.2, 'xXzZ')
      .cbox(26.5, YB, -12 + i * 2, 0.2, 3, 0.2, 'xXzZ')
      .box(22, YB + 3, -12.1 + i * 2, 27, YB + 3.25, -11.9 + i * 2, 'xXyYzZ');
  }
  roofUnit(mb, 12, YB, -30.2, 9, 2.2, 2.4);
  roofUnit(mb, 23, YB, -30.2, 7, 2.2, 2.4);
  for (let i = 0; i < 6; i++) person(mb, rng.f(8, 26), YB, -3 + rng.f(-1, 1), rng.f(0, 6), rng);
  planter(mb, 17, YB, -1.4, 16, rng, 0, 0.9, 0.5);
}

function forecourt(mb, lod, rng, out) {
  const p = rect(-44.9, -39.9, 44.9, 39.9);
  mb.use(COL.grey, M.CONCRETE).prism(p, -2, 0, { top: false });
  if (lod) {
    mb.use(0xe5ddcf, M.PAVING).poly(p, 0);
    farTrees(mb, [
      [-37, 34, 'tree_zelkova'],
      [-26, 35.4, 'tree_sakura'],
      [26, 35.4, 'tree_sakura'],
      [37, 33, 'tree_zelkova'],
      [36, 25.6, 'tree_ginkgo'],
      [15.5, 36, 'tree_zelkova'],
      [-15, 36, 'tree_zelkova'],
    ]);
    return;
  }
  // paving: checkerboard with wavy river bands across the square
  const wave = [];
  for (let b = 0; b < 3; b++) {
    let q = null;
    for (let i = 0; i <= 44; i++) {
      const x = -44 + i * 2,
        z = 28.6 + b * 3.6 + sin(x * 0.11 + b * 0.5) * 1.6,
        r = [
          [x, z + 0.7],
          [x, z - 0.7],
        ];
      if (q) wave.push([[q[0], r[0], r[1], q[1]], [0xcdd9e0, 0xf0cdb8, 0xcdd9e0][b]]);
      q = r;
    }
  }
  mosaic(mb, p, 0, 2, 0xe5ddcf, 0xd9cfbe, (x, z) => abs(x) < 44.5 && abs(z) < 39.5 && (z > 20.5 || z < -36.5), wave);
  for (const [x, z, id, r] of [
    [-37, 34, 'tree_zelkova', 2.4],
    [-26, 35.4, 'tree_sakura', 2],
    [26, 35.4, 'tree_sakura', 2],
    [37, 33, 'tree_zelkova', 2.4],
    [36, 25.6, 'tree_ginkgo', 1.8],
    [15.5, 36, 'tree_zelkova', 2.2],
    [-15, 36, 'tree_zelkova', 2.2],
  ])
    treeRing(out, mb, x, 0, z, r, rng, id);
  for (const [x, z] of [
    [-31, 28],
    [-9.5, 33],
    [9.5, 33],
    [31, 28.5],
    [43, 5],
    [43, -15],
    [-43, 5],
    [-43, -15],
  ])
    lamp(mb, x, 0, z, 6, COL.white, abs(x) > 40 ? 1 : 2, x > 40 ? -PI / 2 : x < -40 ? PI / 2 : PI / 2);
  for (let i = 0; i < 13; i++) bollardLight(mb, -42 + i * 7, 0, 39.2);
  for (const [x, z, a] of [
    [-20.5, 31.5, 0],
    [20.5, 31.5, 0],
    [31.5, 34, -PI / 2],
    [-31.5, 34, PI / 2],
  ])
    bench(mb, x, 0, z, a, 2.2);
  // polished sculpture: three folded drops on a water disc
  mb.use(COL.stone, M.STONE).cyl(1, 0, 32, 4.4, 0.32, 36, { cap: false });
  ringSlab(mb, circle(4.4, 36, 1, 32), circle(3.9, 36, 1, 32), 0.3, 0.32, 't');
  mb.use(0x8ad2ee, M.WATER_STILL).poly(circle(3.9, 36, 1, 32), 0.2);
  glowPool(mb, 1, 0.2, 32, 3.8, 0x9fe8f5, 0.5);
  for (let k = 0; k < 3; k++)
    at(mb, 1 + sin(k * 2.1) * 1.4, 0.18, 32 + cos(k * 2.1) * 1.4, k * 2.1, () => {
      const h = 3.4 + k * 1.3,
        R = (y, r, t) =>
          Array.from({ length: 5 }, (_, i) => {
            const a = t + (i / 5) * TAU;
            return [cos(a) * r, y, -sin(a) * r];
          });
      mb.use([COL.coral, 0xf6f3ec, COL.blue][k], M.PLAIN);
      loft(mb, [R(0, 0.2, 0), R(h * 0.35, 0.85, 0.5), R(h * 0.7, 0.55, 1.0), R(h, 0.04, 1.5)], { cap1: false });
    });
  for (let i = 0; i < 16; i++) person(mb, rng.f(-40, 40), 0, rng.f(27, 38), rng.f(0, 6), rng);
  for (let i = 0; i < 8; i++) inst(out, mb, 'bicycle_parked', 38 + (i % 8) * 0.65, 0, 21.8, 0, 1, i);
  inst(out, mb, 'vending_machine', -42.6, 0, 18.5, PI / 2, 1, 1);
  inst(out, mb, 'vending_machine', -42.6, 0, 17.2, PI / 2, 1, 2);
  inst(out, mb, 'truck_box', 24, 0, -38.2, PI / 2, 1, 3);
  for (const x of [-43.6, 43.6]) {
    planter(mb, x, 0, -30, 0.8, rng, 0, 8, 0.5);
    for (let i = 0; i < 7; i++) gardenTree(mb, x, 0, -33 + i * 7.6, rng.f(4, 5.4), rng, 0, 'column');
  }
}

export default {
  build(mb, lod, rng, { out }) {
    solidBeams(mb);
    mb.light = lod ? null : out.mesh('glow');
    forecourt(mb, lod, rng.fork('court'), out);
    podium(mb, lod, rng.fork('podium'));
    const A0 = cut(-32, -33, -4, 5, [0, 6, 0, 10]),
      A1 = cut(-32, -33, -4, 5, [15, 0, 0, 0]),
      B0 = cut(4, -33, 30.5, 2, [0, 13, 7, 0]),
      B1 = cut(4, -33, 30.5, 2, [8, 0, 0, 0]);
    mb.setSeed(60);
    crystal(mb, A0, A1, Y0, YA, lod, { glass: 0xa9d3ec, facet: 0xf9e6d6, fin: COL.white, plant: [15, 30], skip: [] });
    mb.setSeed(210);
    crystal(mb, B0, B1, Y0, YB, lod, { glass: 0x78aede, facet: 0xf3ecec, fin: 0xe3eef6, bay: 3.3, plant: [15, 30] });
    slot(mb, lod, rng.fork('slot'));
    crown(mb, A1, B1, lod, rng.fork('crown'));
    void stairs;
    void shrub;
  },
};
