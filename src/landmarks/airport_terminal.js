// 机场航站楼 Seikai Airport Terminal: a hall under a white roof that rises towards the city side in seven waves, three piers with passenger bridges, elevated departures road, car park, hotel, control tower.
// Pad 1100 x 420 m, +z = land side. Coordinates of the pad are parallel to the island (core/airport.js); y = 0 of this file is the level of the aprons (TOP).
import { M } from '../../core/matids.js';
import { PAD, STANDS, TOP } from '../../core/airport.js';
import { beam, strip, onWall, roofClutter, parkedCars, prop } from '../../core/buildkit.js';
import { patch } from './museum_quarter.js';
import { shell, jetBridge, buildSite, wallText, roofTop } from '../layers/airfield.sites.js';
import { DOORS } from '../layers/airfield.plan.js';
import { halo, GLOW } from '../layers/night.kit.js';
const PI = Math.PI,
  W = 0xf4f5f2,
  WHITE = 0xfafaf4,
  CONC = 0xd8dcdc,
  STEEL = 0xb9c4cc,
  BLUE = 0x2f5fb8,
  SKY = 0xa9d3e8,
  X1 = 330,
  Z0 = 36,
  Z1 = 137,
  DY = 9;
/** Roof of the hall: rises from the piers to the city, arched along the front, with seven waves that grow towards the edge. */
const roofY = (x, z) => {
  const t = Math.max(0, (z - Z0) / (Z1 - Z0));
  return 17.5 + 14.5 * t ** 1.3 + 4.5 * Math.cos((PI * x) / 680) + (0.5 + 2 * t) * Math.cos((2 * PI * x) / 94.286);
};

function ground(mb, lod) {
  const g = (x0, z0, x1, z1, hex, mat) => mb.use(hex, mat).box(x0, 0, z0, x1, 0, z1, 'Y'),
    A = [0xaeb4bb, M.ASPHALT],
    P = [0xdedad2, M.PAVING];
  g(-550, -210, 550, 60, 0xd0d5d9, M.CONCRETE);
  g(-550, 60, 550, 116, 0xc9ced3, M.CONCRETE);
  g(-550, 116, 550, 119, ...P);
  g(-550, 119, -465, 131, ...A);
  g(-440, 119, 440, 131, ...A);
  g(465, 119, 550, 131, ...A);
  g(-550, 131, 550, 142, ...A);
  for (const [a, b, m] of [
    [-550, -508, P],
    [-508, -492, A],
    [-492, 32, P],
    [32, 48, A],
    [48, 492, P],
    [492, 508, A],
    [508, 550, P],
  ])
    g(a, 142, b, 210, ...m);
  mb.use(CONC, M.CONCRETE).box(-550, -2, -210, 550, 0, 210, 'xXzZ');
  if (lod) return;
  mb.use(WHITE, M.PLAIN);
  for (let x = -540; x < 540; x += 12) {
    if (Math.abs(x + 2) < 436 || Math.abs(x + 2) > 470) mb.box(x, 0.028, 124.9, x + 4, 0.028, 125.1, 'Y');
    mb.box(x, 0.028, 136.4, x + 4, 0.028, 136.6, 'Y');
  }
  for (const x of [-500, 40, 500])
    for (let z = 146; z < 206; z += 12) mb.box(x - 0.1, 0.028, z, x + 0.1, 0.028, z + 4, 'Y');
  // zebra crossings to the car park and the tower
  for (const x of [-200, 0, 170])
    for (const [a, b] of [
      [119.6, 124.4],
      [125.6, 130.4],
      [131.6, 135.9],
      [137.1, 141.5],
    ])
      for (let i = 0; i < 6; i++) mb.box(x - 3.3 + i * 1.2, 0.028, a, x - 2.7 + i * 1.2, 0.028, b, 'Y');
}
function hall(mb, lod) {
  const nu = lod ? 42 : 126,
    nv = lod ? 4 : 14,
    S = (dy) => (u, v) => {
      const x = -X1 + 2 * X1 * u,
        z = Z0 + (Z1 - Z0) * v;
      return [x, roofY(x, z) + dy, z];
    };
  mb.use(0xf7f8f6, M.ROOF_METAL);
  patch(mb, S(0), nu, nv, { flip: true });
  mb.use(0xe6c9a0, M.PLAIN);
  patch(mb, S(-1.2), nu, lod ? 2 : 8); // warm wooden ceiling
  mb.use(WHITE, M.PLAIN);
  const edge = (P, n) => {
    for (let i = 0; i < n; i++) {
      const a = P(i / n),
        b = P((i + 1) / n);
      mb.quad([a[0], a[1] - 1.2, a[2]], [b[0], b[1] - 1.2, b[2]], b, a);
    }
  };
  edge((t) => S(0)(t, 1), nu);
  edge((t) => S(0)(1 - t, 0), nu);
  edge((t) => S(0)(1, 1 - t), nv);
  edge((t) => S(0)(0, t), nv);
  // skylights in the valleys of the waves
  mb.use(0xbfe0f4, M.GLASS_ROOF);
  for (let k = -3; k <= 2; k++) {
    const c = (k + 0.5) * 94.286;
    for (let i = 0; i < (lod ? 3 : 10); i++) {
      const n = lod ? 3 : 10,
        z = (j) => 46 + ((Z1 - 58) * j) / n,
        w = 2.6,
        up = lod ? 0.45 : 0.32,
        a = z(i),
        b = z(i + 1);
      mb.quad(
        [c - w, roofY(c - w, b) + up, b],
        [c + w, roofY(c + w, b) + up, b],
        [c + w, roofY(c + w, a) + up, a],
        [c - w, roofY(c - w, a) + up, a],
      );
    }
  }
  // glass walls: grid up to a level line, clear panes above it that follow the roof
  const wall = (x0, z0, x1, z1, lv, y0) =>
    onWall(mb, x0, z0, x1, z1, (L) => {
      const n = Math.max(1, Math.round(L / (lod ? 24 : 6))),
        at = (s) => roofY(x0 + ((x1 - x0) * s) / L, z0 + ((z1 - z0) * s) / L) - 0.6;
      mb.facade(0, 0, L, 0, y0, lv, M.CURTAIN_GRID, 6, 4.5, SKY);
      mb.use(0xb5dcf2, M.GLASS);
      for (let i = 0; i < n; i++) {
        const a = (i * L) / n,
          b = ((i + 1) * L) / n;
        mb.quad([a, lv, 0], [b, lv, 0], [b, at(b), 0], [a, at(a), 0]);
      }
      if (lod) return;
      mb.use(WHITE, M.PLAIN);
      mb.box(0, lv - 0.25, 0, L, lv + 0.25, 0.45, 'xXyYZ');
      for (let i = 0; i <= n; i++) {
        const a = Math.min(L - 0.15, Math.max(0.15, (i * L) / n));
        mb.box(a - 0.12, lv + 0.25, 0, a + 0.12, at(a), 0.4, 'xXZ');
      }
    });
  wall(-300, 112, 300, 112, 18, 0);
  wall(300, 112, 300, 49, 13.5, 0);
  wall(-300, 49, -300, 112, 13.5, 0);
  wall(300, 49, -300, 49, 12, 10);
  if (lod) return;
  wallText(mb, 'SEIKAI INTERNATIONAL AIRPORT', 0, 20.2, 113, 3.6, BLUE, { centre: true });
  // struts from the departures road to the edge of the roof
  mb.use(W, M.PLAIN);
  for (let k = -3; k <= 3; k++) {
    const c = k * 94.286 * 0.98;
    for (const s of [-1, 1]) {
      const x = c + s * 14;
      beam(mb, [c, DY + 0.14, 117.4], [x, roofY(x, 130) - 1.1, 130], 0.7, 0.7, false);
      beam(mb, [c, DY + 0.14, 117.4], [x, roofY(x, 119) - 1.1, 119], 0.55, 0.55, false);
    }
    mb.use(CONC, M.CONCRETE)
      .cbox(c, DY + 0.15, 117.4, 1.8, 0.7, 1.8, 'xXYzZ')
      .use(W, M.PLAIN);
  }
  // entrances on both levels
  for (let i = -5; i <= 5; i++) {
    const x = i * 52;
    for (const y of [0, DY + 0.15]) {
      mb.use(0xe9eef2, M.PLAIN).box(x - 5, y + 3.3, 112, x + 5, y + 3.7, 115.2, 'xXyYZ');
      mb.use(0x5e86b0, M.GLASS).box(x - 4.4, y, 112, x + 4.4, y + 3.29, 114, 'xXZ');
      mb.use(BLUE, M.EMISSIVE, 70).box(x - 4.8, y + 3.72, 115, x + 4.8, y + 4.5, 115.15, 'xXYzZ');
      wallText(mb, y ? 'D' + (i + 6) : 'A' + (i + 6), x, y + 3.8, 115.2, 0.6, WHITE, { centre: true });
    }
  }
}
/** Elevated road in front of the departures floor with a ramp at either end. */
function kerbside(mb, lod, rng) {
  mb.use(CONC, M.CONCRETE)
    .box(-X1, DY - 1.3, 112.1, X1, DY, 139, 'xXyzZ')
    .use(0xaeb4bb, M.ASPHALT)
    .box(-X1, DY, 118.5, X1, DY, 139, 'Y')
    .use(0xe4dfd6, M.PAVING)
    .box(-X1, DY, 112.1, X1, DY + 0.15, 118.5, 'xXYZ');
  for (const s of [1, -1]) {
    const P = (x, y, z) => [s * x, y, z],
      q = (a, b, c, d) => (s > 0 ? mb.quad(a, b, c, d) : mb.quad(d, c, b, a)),
      H = (x) => (DY * (465 - x)) / 135;
    mb.use(0xaeb4bb, M.ASPHALT);
    q(P(X1, DY, 131), P(465, 0, 131), P(465, 0, 119), P(X1, DY, 119));
    mb.use(CONC, M.CONCRETE);
    q(P(X1, DY - 1.2, 131), P(400, H(400) - 1.2, 131), P(400, H(400), 131), P(X1, DY, 131));
    q(P(400, H(400) - 1.2, 119), P(X1, DY - 1.2, 119), P(X1, DY, 119), P(400, H(400), 119));
    q(P(X1, DY - 1.2, 119), P(400, H(400) - 1.2, 119), P(400, H(400) - 1.2, 131), P(X1, DY - 1.2, 131));
    q(P(400, 0, 131), P(465, 0, 131), P(400, H(400), 131), P(400, H(400), 131));
    q(P(465, 0, 119), P(400, 0, 119), P(400, H(400), 119), P(400, H(400), 119));
    q(P(400, 0, 119), P(400, 0, 131), P(400, H(400) - 1.2, 131), P(400, H(400) - 1.2, 119));
    if (lod) continue;
    mb.use(W, M.PLAIN);
    for (const z of [119.2, 130.8])
      for (let x = X1; x < 460; x += 13) beam(mb, P(x, H(x) + 0.45, z), P(x + 13, H(x + 13) + 0.45, z), 0.3, 0.9);
    mb.use(CONC, M.CONCRETE);
    for (const x of [348, 372, 394]) mb.cbox(s * x, 0, 125, 1.4, H(x) - 1.6, 6, 'xXzZ');
    mb.use(WHITE, M.PLAIN);
    for (let x = X1 + 4; x < 458; x += 12)
      q(
        P(x, H(x) + 0.03, 125.1),
        P(x + 4, H(x + 4) + 0.03, 125.1),
        P(x + 4, H(x + 4) + 0.03, 124.9),
        P(x, H(x) + 0.03, 124.9),
      );
  }
  mb.use(CONC, M.CONCRETE);
  for (let x = -319; x <= 320; x += lod ? 58 : 29)
    for (const z of [121.5, 136.5]) mb.cbox(x, 0, z, 1.3, DY - 1.3, 1.3, 'xXzZ');
  mb.use(W, M.PLAIN).box(-X1, DY, 138.6, X1, DY + 0.95, 139, lod ? 'Zz' : 'xXYzZ');
  for (const s of [1, -1]) mb.box(s > 0 ? X1 - 0.4 : -X1, DY, 131, s > 0 ? X1 : -X1 + 0.4, DY + 0.95, 138.6, 'xXY');
  if (lod) return;
  for (let x = -326; x < 322; x += 12)
    for (const z of [122.5, 126.5, 130.5, 134.5])
      mb.use(WHITE, M.PLAIN).box(x, DY + 0.028, z - 0.08, x + 4, DY + 0.028, z + 0.08, 'Y');
  const car = () =>
    rng.weighted(['taxi', 'car_sedan', 'car_wagon', 'car_suv', 'van_delivery', 'car_compact'], [6, 2, 2, 2, 1, 2]);
  for (let x = -300; x < 310; x += 7.4) {
    if (rng.chance(0.62)) prop(mb, car(), x, DY, 120.6, PI / 2, 1, rng.i(1, 999));
    if (rng.chance(0.2)) prop(mb, car(), x + 2, DY, 128.5, PI / 2, 1, rng.i(1, 999));
    if (rng.chance(0.55) && Math.abs(x) > 8 && Math.abs(x - 170) > 9 && Math.abs(x + 200) > 9)
      prop(mb, 'taxi', x, 0, 133.7, -PI / 2, 1, rng.i(1, 999));
  }
  for (let x = -430; x < 430; x += 26)
    if (Math.abs(x) > 14 && Math.abs(x - 170) > 14 && Math.abs(x + 200) > 14 && rng.chance(0.55))
      prop(mb, rng.chance(0.7) ? 'bus_coach' : 'bus_city', x, 0, 139.8, -PI / 2, 1, rng.i(1, 999));
}
function piers(mb, lod) {
  shell(mb, -470, 470, true, true, lod, 1);
}
function bridges(mb, lod) {
  for (const s of STANDS) {
    if (s.gate !== 1) continue;
    const D = DOORS[s.type];
    if (!D) continue;
    const x = s.u - PAD.u,
      z = s.v - PAD.v,
      L = [s.d[1], -s.d[0]],
      o = (back, left) => [x - s.d[0] * back + L[0] * left, z - s.d[1] * back + L[1] * left];
    if (s.d[1]) {
      jetBridge(mb, [x + 12, 6.3, -199.2], [x + D.R + 3.4, D.y, z - D.z], -PI / 2, lod);
      continue;
    }
    const a = o(-4.1, 17),
      fold = s.fly,
      b = fold ? o(7.5, 9.5) : o(D.z, D.R + 3.4),
      yaw = fold ? Math.atan2(-s.d[0], -s.d[1]) : Math.atan2(-L[0], -L[1]);
    jetBridge(mb, [a[0], 6.3, a[1]], [b[0], fold ? 5.6 : D.y, b[1]], yaw, lod);
    if (!lod) {
      mb.use(W, M.METAL_PANEL);
      const e = s.d[0];
      mb.box(Math.min(a[0], a[0] + e * 3.5), 6.05, a[1] - 1.5, Math.max(a[0], a[0] + e * 3.5), 8.9, a[1] + 1.5, 'yYzZ');
      wallNo(mb, s, x, z);
    }
  }
}
const wallNo = (mb, s, x, z) => {
  const e = s.d[0];
  mb.push()
    .translate(x + e * 6.72, 0, z)
    .rotateY(e > 0 ? -PI / 2 : PI / 2);
  wallText(mb, s.id, 0, 7.7, 0, 1.5, 0x33497f, { centre: true });
  mb.pop();
};
/** Glazed footbridge from the concourse to the monorail station east of the pad. */
function link(mb, lod) {
  const P = [
      [466, 24],
      [548, -8],
      [642, -8],
    ],
    y = 8.4;
  for (let i = 0; i < 2; i++) {
    const [a, b] = [P[i], P[i + 1]],
      x = i ? 0 : 0;
    void x;
    mb.use(W, M.METAL_PANEL);
    beam(mb, [a[0], y, a[1]], [b[0], y, b[1]], 5.2, 0.7);
    beam(
      mb.use(0xeef2f4, M.ROOF_METAL),
      [a[0], y + 4.15 + i * 0.05, a[1]],
      [b[0], y + 4.15 + i * 0.05, b[1]],
      5.8,
      0.4,
    );
    onWall(mb, a[0], a[1], b[0], b[1], (L) => {
      mb.facade(0, 2.35, L, 2.35, y + 0.35, y + 3.95, M.CURTAIN_BLUE, 3, 3.6, 0xb5d8f2);
    });
    onWall(mb, b[0], b[1], a[0], a[1], (L) => {
      mb.facade(0, 2.35, L, 2.35, y + 0.35, y + 3.95, M.CURTAIN_BLUE, 3, 3.6, 0xb5d8f2);
    });
  }
  mb.use(CONC, M.CONCRETE);
  for (const [x, z] of [
    [507, 8],
    [548, -8],
    [580, -8],
    [612, -8],
  ]) {
    mb.cyl(x, -0.6, z, 0.8, y + 0.25, lod ? 6 : 12, { cap: false });
    if (x === 548)
      mb.use(W, M.PLASTER)
        .cyl(x, y - 0.42, z, 3.4, 4.9, lod ? 8 : 20, { capBottom: true })
        .use(CONC, M.CONCRETE);
  }
}
function tower(mb, lod) {
  const n = lod ? 10 : 28,
    x = 0,
    z = 178;
  mb.use(0xf2f4f3, M.PLASTER).cyl(x, 0, z, 15, 5.5, n, { cap: false });
  mb.use(0xb5d8f2, M.GLASS).cyl(x, 1.2, z, 15.12, 3, n, { cap: false });
  mb.use(0x9dcf76, M.GRASS).cyl(x, 5.4, z, 14.9, 0.1, n);
  mb.use(W, M.CONCRETE).cyl(x, 5.5, z, 5, 62.5, n, { r1: 3.5, cap: false });
  mb.use(0x7fb2dc, M.GLASS);
  for (const a of [0, 2, 4].map((k) => (k * PI) / 3 + PI / 2)) {
    const c = Math.cos(a),
      s = Math.sin(a),
      w = 0.55,
      R = (y) => 5 - (1.5 * (y - 5.5)) / 62.5 + 0.16;
    const A = (y, k) => [x + c * R(y) - s * w * k, y, z + s * R(y) + c * w * k];
    mb.quad(A(8, 1), A(8, -1), A(66, -1), A(66, 1));
  }
  mb.use(W, M.METAL_PANEL).cyl(x, 68, z, 3.5, 5, n, { r1: 8.2, cap: false }).cyl(x, 73, z, 8.2, 2.4, n, { cap: true });
  mb.use(BLUE, M.PLAIN).cyl(x, 73.7, z, 8.3, 0.9, n, { cap: false });
  mb.use(0x8ec3e6, M.GLASS).cyl(x, 75.4, z, 7.3, 4.6, n, { r1: 8.7, cap: false });
  mb.use(W, M.METAL_PANEL).cyl(x, 80, z, 9.6, 0.9, n, { capBottom: true });
  mb.use(0xe3e8ec, M.PLAIN).cyl(x, 80.9, z, 3.2, 1.6, lod ? 6 : 16);
  mb.use(W, M.PLAIN).cyl(x, 82.5, z, 0.16, 7.5, 6);
  if (lod) return;
  mb.use(0xf08a3c, M.PLAIN).cyl(x, 82.5, z, 0.5, 1.2, 10);
  mb.push().translate(x, 83.8, z).rotateY(0.6).box(-2.4, 0, -0.15, 2.4, 0.7, 0.25).pop();
  mb.use(W, M.PLAIN).sphere(x + 3.4, 82.4, z - 3.6, 1.5, 14, 10);
  mb.use(0xc9d3da, M.PLAIN);
  for (let i = 0; i < 24; i++) {
    const a = (i * PI) / 12;
    mb.cyl(x + Math.cos(a) * 9.1, 80.9, z + Math.sin(a) * 9.1, 0.04, 1, 4, { cap: false });
  }
  for (let i = 0; i < 14; i++) {
    const a = (i * PI) / 7;
    beam(
      mb,
      [x + Math.cos(a) * 7.42, 75.45, z + Math.sin(a) * 7.42],
      [x + Math.cos(a) * 8.8, 79.98, z + Math.sin(a) * 8.8],
      0.16,
      0.16,
      false,
    );
  }
}
function hotel(mb, lod, rng) {
  const n = lod ? 5 : 12,
    H = 46,
    cx = -285,
    R0 = 172,
    R1 = 189,
    c0 = [-200, 12],
    pt = (R, t) => {
      const a = lerpA(t);
      return [c0[0] + R * Math.sin(a), c0[1] + R * Math.cos(a)];
    },
    lerpA = (t) => -0.42 + 0.84 * t;
  void cx; // slab bent around the plaza
  const seg = (R, out, y0, y1, mat, hex, dz = 0) => {
      for (let i = 0; i < n; i++) {
        const a = pt(R + dz, i / n),
          b = pt(R + dz, (i + 1) / n);
        out
          ? mb.facade(a[0], a[1], b[0], b[1], y0, y1, mat, 3.6, 3.3, hex)
          : mb.facade(b[0], b[1], a[0], a[1], y0, y1, mat, 3.6, 3.3, hex);
      }
    },
    end = (t, y0, y1, e = 0) => {
      const a = pt(R0 - e, t),
        b = pt(R1 + e, t);
      t
        ? mb.facade(b[0], b[1], a[0], a[1], y0, y1, M.WIN_SMALL, 3.4, 3.3, 0xf0e4d2)
        : mb.facade(a[0], a[1], b[0], b[1], y0, y1, M.WIN_SMALL, 3.4, 3.3, 0xf0e4d2);
    };
  seg(R1 - 164 + 164, true, 5, H, M.WIN_HOTEL, 0xf4ead8);
  seg(R0, false, 5, H, M.WIN_HOTEL, 0xf4ead8);
  end(0, 0, H);
  end(1, 0, H);
  seg(R1, true, 0, 5, M.STORE_GLASS, 0xe9edee);
  seg(R0, false, 0, 5, M.STORE_GLASS, 0xe9edee);
  const top = [];
  for (let i = 0; i <= n; i++) top.push(pt(R1, i / n));
  for (let i = n; i >= 0; i--) top.push(pt(R0, i / n));
  mb.use(0xc9d1d6, M.ROOF_FLAT).poly(top, H);
  if (lod) return;
  mb.use(0xe5722f, M.PLASTER);
  strip(mb, top.slice().reverse(), 0.4, H, H + 1.2, { closed: true });
  const q = pt(R1 + 0.3, 0.5);
  wallText(mb, 'HOTEL SKYWAY', q[0], H - 5.6, q[1] + 0.35, 3, 0xe5722f, { centre: true, mat: M.EMISSIVE, p0: 60 });
  roofClutter(mb, -224, R0 + c0[1] + 2, -176, R1 + c0[1] - 6, H, rng, { density: 0.6, big: true }, lod);
  mb.use(W, M.PLAIN).box(q[0] - 9, 4.3, q[1] - 0.4, q[0] + 9, 4.8, q[1] - 5 + 9, 'xXyYzZ');
}
function sides(mb, lod, rng) {
  // service wings beside the hall, cooling plant
  for (const s of [1, -1]) {
    const x0 = s > 0 ? 306 : -464,
      x1 = s > 0 ? 464 : -306;
    mb.facadeBox(
      x0,
      56,
      x1,
      104,
      0,
      11.6,
      { f: M.WIN_RIBBON, b: M.WIN_RIBBON, l: M.WIN_RIBBON, r: M.WIN_RIBBON },
      4,
      3.8,
      0xe9edf0,
    );
    if (lod) {
      mb.use(0xc3ccd2, M.ROOF_FLAT).box(x0, 11.6, 56, x1, 11.6, 104, 'Y');
      continue;
    }
    roofTop(mb, x0, 56, x1, 104, 11.6, 0xc3ccd2);
    roofClutter(mb, x0 + 2, 58, x1 - 2, 102, 11.6, rng, { density: 0.5, big: true, solar: true }, lod);
    parkedCars(mb, s > 0 ? 474 : -546, s > 0 ? 546 : -474, 66, 0, { dir: 1, fill: 0.6, stops: false }, rng, lod);
    parkedCars(mb, s > 0 ? 474 : -546, s > 0 ? 546 : -474, 84, 0, { dir: -1, fill: 0.6, stops: false }, rng, lod);
    parkedCars(mb, s > 0 ? 474 : -546, s > 0 ? 546 : -474, 84.4, 0, { dir: 1, fill: 0.6, stops: false }, rng, lod);
  }
  mb.push().translate(170, 0, 178);
  buildSite(mb, { kind: 'garage', w: 190, d: 46, label: 'P0' }, lod, rng);
  mb.pop(); // car park with a round ramp
  const n = lod ? 10 : 28,
    X = 282,
    Z = 178;
  mb.use(0xe6e9e8, M.CONCRETE).cyl(X, 0, Z, 3, 20.6, lod ? 6 : 14);
  if (!lod)
    for (let k = 0; k < 5; k++)
      for (let i = 0; i < 24; i++) {
        const a = (i / 24) * 2 * PI,
          b = ((i + 1) / 24) * 2 * PI,
          y0 = (k + i / 24) * 3.3 + 0.02,
          y1 = (k + (i + 1) / 24) * 3.3 + 0.02,
          p = (r, t, y) => [X + Math.cos(t) * r, y, Z - Math.sin(t) * r];
        mb.use(0xb9bec6, M.ASPHALT).quad(p(3, a, y0 + 0.3), p(13, a, y0 + 0.3), p(13, b, y1 + 0.3), p(3, b, y1 + 0.3));
        mb.use(0xe0e4e4, M.CONCRETE).quad(p(13, a, y0), p(3, a, y0), p(3, b, y1), p(13, b, y1));
        mb.use(W, M.PLAIN)
          .quad(p(13, a, y0), p(13, b, y1), p(13, b, y1 + 1.3), p(13, a, y0 + 1.3))
          .quad(p(12.8, b, y1 + 0.3), p(12.8, a, y0 + 0.3), p(12.8, a, y0 + 1.3), p(12.8, b, y1 + 1.3))
          .quad(p(13, a, y0 + 1.3), p(13, b, y1 + 1.3), p(12.8, b, y1 + 1.3), p(12.8, a, y0 + 1.3));
      }
  else mb.use(0xe0e4e4, M.PARKING_DECK).cyl(X, 0, Z, 13, 17, n);
}
function plaza(mb, lod, rng, out, B) {
  if (lod) return;
  const lamp = (x, z, y = 0) => {
    mb.use(0xe3e8ec, M.PLAIN)
      .cyl(x, y, z, 0.1, 8, 6, { cap: false })
      .box(x - 1.3, y + 7.9, z - 0.14, x + 1.3, y + 8.06, z + 0.14);
    mb.use(0xfff2d8, M.EMISSIVE, 50).box(x - 1.2, y + 7.84, z - 0.1, x + 1.2, y + 7.9, z + 0.1, 'y');
    if (out) {
      const g = out.mesh('glow');
      halo(g, x, B + y + 7.8, z, 1.5, 0xffe2b0, 0.7, GLOW.HALO);
    }
  };
  for (let x = -470; x <= 470; x += 36) if (Math.abs(x - 40) > 10) lamp(x, 143.4);
  for (let x = -306; x <= 310; x += 34) lamp(x, 138.8, DY + 0.95 - 0.95);
  // bus stops with glass roofs
  for (let x = -420; x < 470; x += 58) {
    if (Math.abs(x) < 24 || Math.abs(x - 170) < 20 || Math.abs(x + 200) < 20 || Math.abs(x - 40) < 26) continue;
    mb.use(0xbfe0f4, M.GLASS_ROOF).box(x - 8, 2.9, 143.9, x + 8, 3.05, 146.6, 'xXyYzZ');
    mb.use(STEEL, M.PLAIN);
    for (const q of [-7, 0, 7]) mb.box(x + q - 0.07, 0, 146, x + q + 0.07, 2.9, 146.14, 'xXzZ');
    mb.use(0xb98a5e, M.WOOD).box(x - 5, 0.42, 145.4, x + 5, 0.5, 145.85, 'xXyYzZ');
    mb.use(BLUE, M.EMISSIVE, 40).box(x + 7.3, 1, 144.3, x + 7.4, 2.4, 145.3, 'xXyYzZ');
  }
  // green strips, trees, water in front of the tower
  const bed = (x0, z0, x1, z1) => {
    mb.use(CONC, M.CONCRETE).box(x0, 0, z0, x1, 0.4, z1, 'xXzZ');
    mb.use(0x8fc86a, M.GRASS).box(x0, 0.4, z0, x1, 0.4, z1, 'Y');
    const L = x1 - x0,
      D = z1 - z0;
    for (let x = x0 + 3; x < x1 - 2; x += rng.f(6, 9))
      for (let z = z0 + 2.5; z < z1 - 1.5; z += 8)
        prop(
          mb,
          rng.weighted(
            ['tree_zelkova', 'tree_sakura', 'tree_ginkgo', 'tree_pine', 'bush_a', 'tree_palm'],
            [3, 3, 1, 1, 2, 1],
          ),
          x + rng.f(-1, 1),
          0.4,
          z + (D > 9 ? rng.f(-1, 1) : 0),
          rng.f(0, 6),
          rng.f(0.75, 1),
          rng.i(1, 9999),
        );
    void L;
  };
  bed(-486, 150, -300, 205);
  bed(-108, 150, -28, 162);
  bed(-108, 194, -28, 206);
  bed(-26, 200, 26, 207);
  bed(306, 150, 486, 205);
  bed(-546, 146, -512, 206);
  bed(512, 146, 546, 206);
  bed(52, 204.6, 290, 208.6);
  bed(-290, 151, -245, 160);
  bed(-155, 151, -118, 160);
  if (out)
    for (const [x0, z0, x1, z1, y] of [
      [-490, 146.8, -20, 149.8, 0],
      [50, 146.8, 300, 149.8, 0],
      [-300, 115.4, 0, 118.2, DY + 0.15],
      [0, 115.4, 300, 118.2, DY + 0.15],
      [-300, 114.4, 0, 118.6, 0],
      [0, 114.4, 300, 118.6, 0],
      [-24, 150, -16, 200, 0],
      [16, 150, 26, 200, 0],
    ])
      out.walk([
        [x0, B + y, z0],
        [x1, B + y, z0],
        [x1, B + y, z1],
        [x0, B + y, z1],
      ]);
}

export default {
  build(mb, lod, rng, { out, landmark } = {}) {
    const B = TOP - (Number.isFinite(landmark?.y) ? landmark.y : TOP - 0.1);
    lod = lod ? 1 : 0;
    mb.io =
      !lod && out
        ? {
            inst: (id, x, y, z, yaw = 0, s = 1, seed = 0) => {
              const m = mb.m;
              out.inst(
                id,
                m[0] * x + m[1] * y + m[2] * z + m[3],
                m[4] * x + m[5] * y + m[6] * z + m[7],
                m[8] * x + m[9] * y + m[10] * z + m[11],
                yaw + Math.atan2(m[2], m[0]),
                s,
                seed,
              );
            },
          }
        : null;
    mb.push().translate(0, B, 0);
    ground(mb, lod);
    hall(mb, lod);
    kerbside(mb, lod, rng);
    mb.push().translate(0, 0, 31);
    piers(mb, lod);
    mb.pop();
    for (const [i, x] of [-380, 0, 380].entries()) {
      mb.push()
        .translate(x, -0.4, 29)
        .rotateY(PI / 2);
      shell(mb, 0, 225, false, true, lod, i + 2);
      mb.pop();
    }
    bridges(mb, lod);
    link(mb, lod);
    tower(mb, lod);
    hotel(mb, lod, rng);
    sides(mb, lod, rng);
    plaza(mb, lod, rng, out, B);
    mb.pop();
    mb.io = null;
    if (!out) return;
    const g = out.mesh('glow');
    for (const [x, y, z] of [
      [0, 90.2, 178],
      [-200, 48, 196],
      [-328, roofY(-328, Z1) + 0.5, Z1],
      [328, roofY(328, Z1) + 0.5, Z1],
    ])
      halo(g, x, B + y, z, 2.2, 0xff4636, 0.85, GLOW.BEACON);
    for (let k = 0; k < 12; k++) {
      const x = -310 + k * 56.4;
      halo(g, x, B + roofY(x, Z1) - 1.6, Z1 - 0.6, lod ? 3 : 1.8, 0xfff0d2, 0.55, lod ? GLOW.HALO_FAR : GLOW.HALO);
    }
    if (lod) return;
    const bl = (x, z, w, d, h) => out.block({ x, z, yaw: 0, w, d, y0: B - 0.5, y1: B + h });
    bl(0, 80, 600, 62, 30);
    bl(0, 31, 940, 35, 13);
    for (const x of [-380, 0, 380]) bl(x, -92, 35, 208, 12);
    bl(385, 80, 158, 48, 12);
    bl(-385, 80, 158, 48, 12);
    bl(170, 178, 190, 46, 17);
    bl(0, 178, 26, 26, 70);
    bl(-200, 190, 150, 24, 46);
  },
};
