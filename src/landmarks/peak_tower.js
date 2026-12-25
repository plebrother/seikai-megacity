// 岭顶观景台 Lion Peak: a moon-boat of white steel on splayed legs over the saddle of the mountain, bow to the harbour (north), with a stepped
// roof terrace. Below it a three-storey podium with garden terraces (west) and the upper station of the peak tram: the inclined platforms end
// at the podium, the track runs down eastwards into a tunnel under the belvedere with its green-tiled pavilion.
import { M } from '../../core/matids.js';
import { gardenTree, shrub, planter } from '../../core/plantkit.js';
import { kit } from './dome_stadium.js';
const {
  tree,
  TAU,
  mix,
  mixHex,
  oval,
  strip,
  loft,
  plate,
  stairs,
  railing,
  person,
  lamp,
  flag,
  bench,
  bed,
  rect,
  patch,
  text,
  stall,
  halo,
  pool,
} = kit;
const { sin, cos, abs, min, max, hypot, atan2, PI } = Math;

const WHITE = 0xf4f5f2,
  WOOD = 0xc9a070,
  CONC = 0xdde2e5,
  HX = 11,
  HL = 28.5,
  POD = oval(20.5, 20, 6, -5.5, -1);
const half = (s) => 12.4 * (1 - min(1, abs(s)) ** 2.5) ** 0.72,
  gun = (s) => 30.2 + 4.6 * abs(s) ** 2.2,
  keel = (s) => 19.4 + 11.5 * abs(s) ** 3.2;
/** Hull point: s along the boat (-1 bow north .. 1 stern south), f 0 keel .. 1 gunwale, side +-1. */
const hull = (s, f, side, out = 0) => {
  const p = (f * PI) / 2,
    b = half(s),
    k = keel(s),
    g = gun(s);
  return [HX + side * (b * sin(p) ** 0.86 + out), k + (g - k) * (1 - cos(p)) ** 0.9 - out * 0.5 * cos(p), s * HL];
};
const trackY = (x) => mix(3.9, 0.25, (x - 16) / 24),
  TZ = -3.5;

function boat(mb, lod, rng) {
  const S = lod ? 14 : 48,
    F = lod ? [0, 0.4, 0.62, 0.82, 1] : [0, 0.08, 0.17, 0.27, 0.36, 0.44, 0.53, 0.62, 0.72, 0.82, 0.91, 1],
    ss = (i) => {
      const u = (i / S) * 2 - 1;
      return 0.999 * Math.sign(u) * (1 - (1 - abs(u)) ** 1.25);
    };
  for (const side of [-1, 1]) {
    const row = (f, o = 0) => Array.from({ length: S + 1 }, (_, i) => hull(side > 0 ? ss(S - i) : ss(i), f, side, o)); // outside on the right
    for (let k = 0; k < F.length - 1; k++) {
      const f = F[k],
        glass = f > 0.6 && f < 0.8,
        belly = f < 0.38;
      mb.setSeed(glass ? 54 : belly ? 2 : 1);
      mb.use(glass ? 0xbfdcf0 : belly ? 0xd9b588 : WHITE, glass ? M.CURTAIN_GRID : belly ? M.WOOD : M.METAL_PANEL);
      strip(mb, row(f), row(F[k + 1]), glass ? { bays: 34, floors: 1 } : {});
    }
    if (lod) {
      mb.setSeed(4).use(0xe0b06a, M.EMISSIVE);
      for (const f of [0.38, 0.6, 0.83]) strip(mb, row(f - 0.012, 0.2), row(f + 0.012, 0.2));
      mb.setSeed(5).use(WOOD, M.WOOD);
      const u = row(1, 0.25),
        v = row(1, -0.35),
        up = (p, h) => p.map((q) => [q[0], q[1] + h, q[2]]);
      strip(mb, up(u, -0.35), up(u, 0.35));
      strip(mb, up(u, 0.35), up(v, 0.35));
      continue;
    }
    mb.setSeed(4).use(WHITE, M.PLAIN);
    for (let i = 3; i < S - 2; i += 3) {
      const s = ss(i),
        L = [];
      for (const f of [0.36, 0.45, 0.55, 0.66, 0.78, 0.89, 0.985]) L.push(hull(s, f, side, 0.1));
      for (let k = 0; k < L.length - 1; k++) mb.beam(L[k], L[k + 1], 0.16, 0.26, false);
    } // ribs
    mb.use(0xe0b06a, M.EMISSIVE);
    for (const f of [0.37, 0.61, 0.83]) mb.tube(row(f, 0.06), 0.09, 5);
    mb.use(0xc79a62, M.EMISSIVE);
    for (const f of [0.12, 0.24]) mb.tube(row(f, 0.05), 0.07, 5); // brass strakes with light lines
    mb.setSeed(5)
      .use(WOOD, M.WOOD)
      .tube(
        row(1, 0.02).map((p) => [p[0], p[1] + 0.1, p[2]]),
        0.3,
        8,
      );
  }
  // stepped roof terrace inside the gunwale
  const Z = [
      [0, 0.38, 29.1],
      [0.38, 0.6, 29.75],
      [0.6, 0.78, 30.6],
      [0.78, 0.9, 31.5],
    ],
    inn = (s) => max(0.1, half(s) - 0.45);
  mb.setSeed(6);
  const slab = (a, b, y) => {
    const L = [],
      n = lod ? 3 : 8;
    for (let i = 0; i <= n; i++) {
      const s = mix(a, b, i / n);
      L.push([HX + inn(s), s * HL]);
    }
    for (let i = n; i >= 0; i--) {
      const s = mix(a, b, i / n);
      L.push([HX - inn(s), s * HL]);
    }
    patch(mb, L, y, 0xd9b98c, M.WOOD);
  };
  slab(-Z[0][1], Z[0][1], Z[0][2]);
  for (const d of [-1, 1]) {
    for (let k = 1; k < 4; k++) {
      const [a, b, y] = Z[k],
        y0 = Z[k - 1][2],
        w = inn(a);
      d > 0 ? slab(a, b, y) : slab(-b, -a, y);
      mb.use(WHITE, M.PLAIN);
      const A = [HX - w, y0, a * HL * d],
        B = [HX + w, y0, a * HL * d],
        U = (p) => [p[0], y, p[2]];
      d > 0 ? mb.quad(B, A, U(A), U(B)) : mb.quad(A, B, U(B), U(A));
      if (!lod)
        mb.use(0xe8d3ae, M.WOOD).cbox(HX, y0, a * HL * d - d * 0.35, 5, (y - y0) / 2, 0.7, d > 0 ? 'xXYz' : 'xXYZ');
    }
  }
  {
    const cap = (d) => {
      const n = lod ? 2 : 5;
      for (let i = 0; i < n; i++) {
        const a = mix(0.9, 0.998, i / n),
          b = mix(0.9, 0.998, (i + 1) / n),
          P = (s, x) => [HX + x * half(s), gun(s) - 0.02, s * HL * d];
        mb.use(WHITE, M.METAL_PANEL);
        d > 0 ? mb.quad(P(b, -1), P(b, 1), P(a, 1), P(a, -1)) : mb.quad(P(b, 1), P(b, -1), P(a, -1), P(a, 1));
      }
      const w = half(0.9),
        y0 = Z[3][2],
        y1 = gun(0.9) - 0.02,
        z = 0.9 * HL * d;
      d > 0
        ? mb.quad([HX + w, y0, z], [HX - w, y0, z], [HX - w, y1, z], [HX + w, y1, z])
        : mb.quad([HX - w, y0, z], [HX + w, y0, z], [HX + w, y1, z], [HX - w, y1, z]);
    };
    cap(1);
    cap(-1);
  }
  for (const side of [-1, 1])
    for (const [a, b, y] of [
      [-Z[0][1], Z[0][1], Z[0][2]],
      ...Z.slice(1),
      ...Z.slice(1).map(([p, q, r]) => [-q, -p, r]),
    ]) {
      const n = lod ? 2 : 8,
        L = [],
        U = [];
      for (let i = 0; i <= n; i++) {
        const s = mix(side > 0 ? a : b, side > 0 ? b : a, i / n),
          x = HX + side * inn(s);
        L.push([x, y, s * HL]);
        U.push([x + side * 0.42, gun(s) + 0.02, s * HL]);
      }
      mb.setSeed(7).use(0xe9eef0, M.PLAIN);
      strip(mb, L, U);
    } // inner face of the bulwark
  // lift head, lounge and mast
  mb.setSeed(8);
  const y = Z[0][2];
  mb.use(0xcfe5f4, M.CURTAIN_GRID);
  const c = oval(3.6, 5.2, 2.2, HX, 0),
    A = c.angles(lod ? 10 : 32);
  loft(
    mb,
    c,
    A,
    [
      [0, y],
      [0, y + 3.5],
    ],
    { bays: 20 },
  );
  mb.use(WHITE, M.METAL_PANEL);
  loft(mb, c, A, [
    [0, y + 3.5],
    [1.9, y + 3.9],
    [1.9, y + 4.25],
    [0.4, y + 4.7],
    [-1.8, y + 5],
  ]);
  patch(
    mb,
    A.slice(0, -1).map((a) => c.p(a, -1.8)),
    y + 5,
    WHITE,
    M.METAL_PANEL,
  );
  mb.use(0xe5522f, M.PLAIN)
    .cyl(HX, y + 5, 0, 0.3, 3.2, lod ? 5 : 10, { r1: 0.2, cap: false })
    .use(0xfafaf5)
    .cyl(HX, y + 8.2, 0, 0.2, 2.6, lod ? 5 : 10, { r1: 0.07 });
  if (lod) {
    mb.use(0xf8f4e8, M.PLAIN);
    for (const d of [-1, 1]) {
      const q = [
        [HX - 5, y + 3.2, d * 7],
        [HX + 5, y + 3.2, d * 7],
        [HX + 4.6, y + 4, d * 13],
        [HX - 4.6, y + 4, d * 13],
      ];
      mb.quad(...q);
      mb.quad(q[3], q[2], q[1], q[0]);
    }
    return;
  }
  mb.use(0xff7a5a, M.EMISSIVE, 120).sphere(HX, y + 10.85, 0, 0.16, 8, 5);
  halo(mb.light, HX, y + 10.85, 0, 2.5, 0xff6a4a, 0.6);
  halo(mb.light, HX, y + 3, 0, 9, 0xffdca0, 0.22);
  mb.use(WHITE, M.PLAIN);
  for (const h of [6.6, 7.6])
    mb.box(HX - 1.4 + (h - 6.6), y + h, -0.05, HX + 1.4 - (h - 6.6), y + h + 0.1, 0.05, 'xXYyzZ')
      .cbox(HX - 1 + (h - 6.6), y + h + 0.1, 0, 0.12, 0.9, 0.12)
      .cbox(HX + 1 - (h - 6.6), y + h + 0.1, 0, 0.12, 0.9, 0.12);
  for (const d of [-1, 1]) {
    // shade sails, benches, coin telescopes, planters
    mb.setSeed(9);
    const P = [
        [HX - 5.5, y + 3.4, d * 7],
        [HX + 5.5, y + 3.4, d * 7],
        [HX + 4.6, y + 4.3, d * 13],
        [HX - 4.6, y + 4.3, d * 13],
      ],
      G = (u, v) => {
        const a = P[0].map((q, i) => mix(mix(q, P[1][i], u), mix(P[3][i], P[2][i], u), v));
        a[1] -= 1.1 * sin(u * PI) * sin(v * PI);
        a[0] += (0.5 - u) * 1.8 * sin(v * PI);
        return a;
      };
    mb.use(0xf8f4e8, M.PLAIN);
    for (let i = 0; i < 6; i++)
      for (let j = 0; j < 6; j++) {
        const q = [G(i / 6, j / 6), G((i + 1) / 6, j / 6), G((i + 1) / 6, (j + 1) / 6), G(i / 6, (j + 1) / 6)];
        mb.quad(...q);
        mb.quad(q[3], q[2], q[1], q[0]);
      }
    mb.use(0xd9a860);
    for (const p of P)
      mb.cyl(
        p[0],
        abs(p[2]) > 0.38 * HL ? Z[1][2] : y,
        p[2],
        0.09,
        p[1] - (abs(p[2]) > 0.38 * HL ? Z[1][2] : y) + 0.25,
        6,
      );
    bench(mb, HX, d * 9.6, d > 0 ? 0 : PI, y, 3.4);
    planter(mb, HX - 8.6, y, d * 3.2, 1.8, rng, 0, 1.2, 0.5);
    planter(mb, HX + 8.6, y, d * 3.2, 1.8, rng, 0, 1.2, 0.5);
    for (const sd of [-1, 1])
      for (const s of [0.1, 0.24, 0.5, 0.69]) {
        const yy = s < 0.38 ? Z[0][2] : s < 0.6 ? Z[1][2] : Z[2][2],
          x = HX + sd * (inn(s) - 0.75),
          z = d * s * HL;
        mb.use(0x6d9fd8, M.PLAIN)
          .cyl(x, yy, z, 0.16, 0.12, 8)
          .cyl(x, yy + 0.12, z, 0.06, 1.0, 6)
          .beam([x - sd * 0.28, yy + 1.18, z], [x + sd * 0.3, yy + 1.28, z], 0.3, 0.22);
        person(mb, x - sd * 0.75, yy, z + 0.1, (sd * PI) / 2, rng);
        if (rng.chance(0.6)) person(mb, x - sd * 0.6, yy, z + 1.3, (sd * PI) / 2 + rng.f(-0.7, 0.7), rng);
      }
    for (let i = 0; i < 9; i++) person(mb, HX + rng.f(-8, 8) * 0.9, y, d * rng.f(6, 10.4), rng.f(0, 6), rng);
  }
}

function legs(mb, lod) {
  mb.setSeed(12);
  const n = lod ? 5 : 14,
    leg = (a, b, r0, r1) => {
      mb.use(0xeef0ee, M.CONCRETE);
      const L = [0, 0.33, 0.66, 1].map((t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)]);
      for (let i = 0; i < 3; i++) mb.tube([L[i], L[i + 1]], mix(r0, r1, (i + 0.5) / 3), n);
    };
  const L = (a, b, r0, r1) => {
    if (lod) return leg(a, b, r0, r1);
    mb.use(0xeef0ee, M.CONCRETE);
    const k = 8,
      R = [];
    const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]],
      l = hypot(...d),
      e1 = [d[1], -d[0], 0],
      q = hypot(...e1) || 1,
      u = e1.map((v) => v / q),
      w = [(d[1] * u[2] - d[2] * u[1]) / l, (d[2] * u[0] - d[0] * u[2]) / l, (d[0] * u[1] - d[1] * u[0]) / l];
    for (let i = 0; i <= k; i++) {
      const t = i / k,
        r = mix(r0, r1, t) * (1 - 0.22 * sin(t * PI)),
        P = [];
      for (let j = 0; j <= n; j++) {
        const g = -(j / n) * TAU;
        P.push([0, 1, 2].map((m) => a[m] + d[m] * t + (u[m] * cos(g) + w[m] * sin(g)) * r));
      }
      R.push(P);
    }
    for (let i = 0; i < k; i++) strip(mb, R[i], R[i + 1]);
  };
  const top = (s, f, sd) => {
    const p = hull(s, f, sd);
    return [mix(p[0], HX, 0.05), p[1] + 0.35, p[2]];
  };
  for (const d of [-1, 1]) {
    for (const [s, f] of [
      [0.2, 0.3],
      [0.62, 0.34],
    ]) {
      L([25.6, 0.3, d * 13.5], top(d * s, f, 1), 1.15, 0.75);
      L([-2.2, 12.4, d * 9.5 - 0.6], top(d * s, f, -1), 0.95, 0.7);
    }
    mb.use(CONC, M.STONE)
      .cyl(25.6, 0, d * 13.5, 2.1, 0.5, lod ? 8 : 20, { r1: 1.8 })
      .cyl(25.6, 0.5, d * 13.5, 1.5, 0.6, lod ? 8 : 20, { r1: 1.2 });
  }
  const c = oval(3.4, 4.6, 2.4, HX - 2.4, 0),
    A = c.angles(lod ? 10 : 28),
    bot = (a, x, z) =>
      hull(z / HL, min(0.95, (2 / PI) * Math.asin(min(1, (abs(x - HX) / half(z / HL)) ** (1 / 0.86)))), 1)[1] + 0.3;
  mb.setSeed(54).use(0xd3e6f3, M.CURTAIN_GRID);
  loft(
    mb,
    c,
    A,
    [
      [0, 12.4],
      [0, bot],
    ],
    { bays: 14, floors: 2 },
  );
}

function podium(mb, lod, rng) {
  const N = lod ? 24 : 96,
    A = POD.angles(N),
    LV = [
      [0, 0, 4.2],
      [-3, 4.7, 8.3],
      [-6.2, 8.8, 12.0],
    ],
    H = [
      [0.9, 4.2, 4.7],
      [-2.1, 8.3, 8.8],
      [-5.3, 12.0, 12.5],
    ],
    mats = [M.STORE_GLASS, M.CURTAIN_WARM, M.CURTAIN_GRID],
    hex = [0xefe7d8, 0xf3ead8, 0xdcebf5];
  LV.forEach(([d, y0, y1], k) => {
    mb.setSeed([20, 54, 22][k]).use(hex[k], mats[k]);
    loft(
      mb,
      POD,
      A,
      [
        [d, y0],
        [d, y1],
      ],
      { bays: 48 - k * 8 },
    );
    const [e, a, b] = H[k],
      nx = k < 2 ? LV[k + 1][0] : null;
    mb.setSeed(24 + k).use(k === 1 ? 0xd9b588 : WHITE, k === 1 ? M.WOOD : M.METAL_PANEL);
    loft(mb, POD, A, [
      [d, a],
      [e, a],
      [e, b],
    ]);
    mb.use(0xe2d8c8, M.PAVING);
    if (nx !== null)
      loft(mb, POD, A, [
        [e, b],
        [nx, b],
      ]);
    else
      patch(
        mb,
        A.slice(0, -1).map((q) => POD.p(q, e)),
        b,
        0xd3d8d8,
        M.ROOF_FLAT,
      );
  });
  if (lod) {
    mb.use(0x3f7f6a, M.EMISSIVE);
    text(mb, '岭顶', -9.7, 14.3, 13.1, 3.6, { depth: 0.4, th: 0.16, back: true, flat: true });
    for (const k of [0, 1]) {
      mb.use(0x7fbf63, M.LEAVES);
      loft(mb, POD, A, [
        [H[k][0] - 0.5, H[k][2] + 0.1],
        [H[k][0] - 0.5, H[k][2] + 0.8],
        [H[k][0] - 1.4, H[k][2] + 0.8],
      ]);
    }
    return;
  }
  const station = (p) => p[0] > 8 && abs(p[1] - TZ) < 6.2,
    stairTop = (p) => p[1] > 14 && p[0] > -16.4 && p[0] < -5.6;
  for (let k = 0; k < 3; k++) {
    const d = H[k][0] - 0.12,
      y = H[k][2],
      R = POD.ring(A, d, y);
    mb.setSeed(28);
    for (let i = 0; i < N; i++) {
      const m = [(R[i][0] + R[i + 1][0]) / 2, (R[i][2] + R[i + 1][2]) / 2];
      if (k === 0 && (station(m) || stairTop(m))) continue;
      railing(mb, [R[i], R[i + 1]], { glass: 0xbfdcf0, gap: 1.6 });
    }
    if (k === 2) break;
    const n = 26,
      B = POD.angles(n, 0.5);
    for (let i = 0; i < n; i++) {
      const p = POD.p(B[i], d - 0.7);
      if (k === 0 && (station(p) || stairTop(p) || stairTop([p[0] - 1.6, p[1]]) || stairTop([p[0] + 1.6, p[1]])))
        continue;
      const m = POD.nrm(B[i]);
      mb.push().translate(p[0], y, p[1]).rotateY(atan2(m[0], m[1])).setSeed(29);
      planter(mb, 0, 0, 0, 2.6, rng, 0, 0.8, 0.5);
      mb.pop();
      if (i % 2 === 0 && !(p[1] > 10 && p[0] > -18 && p[0] < -1))
        gardenTree(mb, p[0], y + 0.45, p[1], rng.f(2.3, 3.2), rng, 0, 'round');
    }
    for (let i = 0; i < 20; i++) {
      const a = ((i + 0.5) / 20) * TAU,
        p = POD.p(a, H[k][0] - 2.0 + 0.02);
      if (k === 0 && (station(p) || stairTop(p))) continue;
      if (i % 3 === 1) person(mb, p[0], y, p[1], rng.f(0, 6), rng);
    }
  }
  // terrace restaurant on the podium roof, name sign, plant room
  mb.setSeed(30);
  for (const [x, z] of [
    [-17, -11],
    [-17, -6],
    [-17, -1],
    [-17, 4],
    [-12, 9.4],
    [-12.6, -12.4],
    [-11.6, 1.5],
    [-11.4, -5],
  ]) {
    const y = 12.5,
      c = rng.pick([0xe58a7a, 0xf6f2e6, 0x7fb2e0, 0xf3cf6b]);
    mb.use(0xe8ecef, M.PLAIN)
      .cyl(x, y, z, 0.05, 2.5, 6, { cap: false })
      .cyl(x, y + 0.7, z, 0.55, 0.05, 10, { capBottom: true });
    mb.use(c)
      .cyl(x, y + 2.2, z, 1.5, 0.6, 8, { r1: 0.02, cap: false })
      .use(mixHex(c, 0x9fb4d8, 0.35))
      .cyl(x, y + 2.19, z, 1.5, 0.01, 8, { cap: false, capBottom: true });
    for (let i = 0; i < 3; i++) {
      const a = i * 2.1 + x,
        px = x + cos(a) * 1.05,
        pz = z + sin(a) * 1.05;
      mb.use(WOOD, M.WOOD).cbox(px, y, pz, 0.42, 0.36, 0.42, 'xXYzZ');
      if (rng.chance(0.75)) person(mb, px, y, pz, atan2(x - px, z - pz), rng, true);
    }
  }
  mb.setSeed(31).use(0x3f7f6a, M.EMISSIVE);
  text(mb, '岭顶', -9.7, 14.3, 13.1, 3.6, { depth: 0.4, back: true });
  mb.use(WHITE, M.PLAIN).box(-14.6, 14.0, 13.15, -4.8, 14.25, 13.4, 'xXYyzZ');
  for (const x of [-14, -9.7, -5.4])
    mb.box(x - 0.1, 12.5, 13.18, x + 0.1, 14.0, 13.36, 'xXzZ').beam([x, 14.2, 13.2], [x, 12.5, 11.4], 0.1, 0.1, false);
  mb.use(0xe0685c, M.EMISSIVE);
  text(mb, 'LION PEAK', -9.7, 10.7, 13.25 + 2.72, 1.25, { depth: 0.12, th: 0.15 });
  mb.use(WHITE, M.PLAIN).box(-16, 10.35, 15.75, -3.4, 12.3, 15.95, 'xXYyzZ');
  for (const x of [-15, -9.7, -4.4]) mb.box(x - 0.08, 8.8, 15.8, x + 0.08, 10.35, 15.9, 'xXzZ');
  // main entrance beside the stair: canopy on wooden props, doors
  mb.setSeed(32).use(WHITE, M.METAL_PANEL).box(-3.2, 3.55, 19.95, 10, 3.85, 23.6, 'xXYyzZ');
  mb.use(WOOD, M.WOOD);
  for (const x of [-2.6, 1.4, 5.4, 9.4]) mb.beam([x, 0, 23.2], [x, 3.6, 22.4], 0.22, 0.22, false);
  mb.use(0x7fb2e0, M.GLASS);
  for (let i = 0; i < 5; i++) mb.box(-1.6 + i * 2.1, 0.02, 19.05, 0.3 + i * 2.1, 2.7, 19.14, 'xXYZ');
  mb.use(0x2f7a62, M.EMISSIVE);
  text(mb, 'PEAK TRAM', 3.4, 3.95, 23.2, 0.75, { depth: 0.12, th: 0.16 });
  mb.use(0xfff0c8, M.EMISSIVE, 60).box(-2.4, 3.5, 21.4, 9.2, 3.545, 21.6, 'yzZxX');
}

function tram(mb, lod, rng) {
  const x0 = 16,
    x1 = 36.6;
  mb.setSeed(40);
  mb.use(0xd5dbdf, M.CONCRETE);
  const y0 = trackY(x0),
    yp = (x) => trackY(x) + 0.85; // inclined viaduct and stepped platforms
  mb.push()
    .translate(0, 0, TZ)
    .rotateY(PI / 2); // local z = world x, local x = -world z
  plate(
    mb,
    [
      [x0, 0],
      [x1 + 4, 0],
      [x1 + 4, trackY(x1 + 4) - 0.1],
      [x0, y0 - 0.1],
    ],
    3.7,
    { skip: (a, b) => a[1] === 0 && b[1] === 0 },
  );
  const st = 7,
    xs = (i) => mix(x0, 33.2, i / st);
  for (const s of [-1, 1])
    for (let i = 0; i < st; i++) {
      const a = xs(i),
        b = xs(i + 1),
        y = yp(a) - 0.06,
        yn = i < st - 1 ? yp(b) - 0.06 : 0,
        X = s * 3.65;
      mb.use(0xe4ddcf, M.PAVING)
        .box(X - 1.75, 0, a, X + 1.75, y, b, 'xXY')
        .box(X - 1.75, yn, b - 0.01, X + 1.75, y, b, 'Z');
      if (!lod) {
        mb.use(0xf0ce4a, M.PLAIN).box(s * 2.3 - 0.15, y, a + 0.1, s * 2.3 + 0.15, y + 0.02, b - 0.1, 'xXYzZ');
        mb.use(0xe4ddcf, M.PAVING);
        if (i < st - 1)
          for (const [q, h] of [[0.0, 0.5]])
            mb.box(X - 1.7, yn, b + q, X + 1.7, yn + (y - yn) * h, b + q + 0.32, 'xXYZ');
        railing(
          mb,
          [
            [X + s * 1.7, y, a + 0.05],
            [X + s * 1.7, y, b - 0.05],
          ],
          { gap: 2.2 },
        );
      }
    }
  if (!lod) {
    mb.setSeed(41);
    for (const s of [-1, 1])
      mb.use(0x8797ab, M.PLAIN).beam(
        [s * 0.72, trackY(x0 + 0.5) + 0.02, x0 + 0.5],
        [s * 0.72, trackY(43.6) + 0.02, 43.6],
        0.09,
        0.16,
      );
    mb.use(0xa89a86);
    for (let x = x0 + 0.5; x < 43.4; x += 0.9)
      mb.push()
        .translate(0, trackY(x) - 0.08, x)
        .rotateX(0.151)
        .box(-1.25, -0.06, -0.13, 1.25, 0.05, 0.13, 'xXYzZ')
        .pop();
    mb.use(0x6f7f94).beam([0, trackY(x0 + 1) + 0.04, x0 + 1], [0, trackY(43.6) + 0.04, 43.6], 0.05, 0.05, false);
    mb.use(0xe5522f).box(-1, y0 - 0.1, x0 + 0.05, 1, y0 + 0.95, x0 + 0.35, 'xXYzZ');
  }
  // car: cream and deep green, floor follows the grade
  const C = 21.2,
    l = 13;
  mb.setSeed(42)
    .push()
    .translate(0, trackY(C + l / 2 - 2.2) + 0.25, C + l / 2 - 2.2)
    .rotateX(0.151);
  mb.use(0x2f7a62, M.PLAIN).box(-1.4, 0.25, -l / 2, 1.4, 1.35, l / 2, 'xXyzZ');
  mb.use(0xf6efdc).box(-1.4, 1.35, -l / 2, 1.4, 2.95, l / 2, 'xXzZ');
  mb.use(0xe9eef0, M.ROOF_METAL)
    .box(-1.5, 2.95, -l / 2 - 0.25, 1.5, 3.12, l / 2 + 0.25, 'xXyzZY')
    .box(-1.0, 3.12, -l / 2 + 0.4, 1.0, 3.3, l / 2 - 0.4);
  if (!lod) {
    mb.use(0x8fc0e8, M.GLASS);
    for (const s of [-1, 1])
      for (let i = 0; i < 8; i++) {
        const a = -l / 2 + 0.35 + i * 1.55;
        if (i % 3 === 1) {
          mb.use(0x25604d, M.PLAIN).box(s * 1.42, 0.3, a, s * 1.45, 2.75, a + 1.35, s > 0 ? 'XYzZ' : 'xYzZ');
          mb.use(0x8fc0e8, M.GLASS).box(s * 1.47, 1.45, a + 0.12, s * 1.485, 2.6, a + 1.23, s > 0 ? 'X' : 'x');
        } else mb.use(0x8fc0e8, M.GLASS).box(s * 1.42, 1.5, a, s * 1.44, 2.7, a + 1.35, s > 0 ? 'XYyzZ' : 'xYyzZ');
      }
    for (const s of [-1, 1]) {
      const z = (s * l) / 2,
        f = s > 0 ? 'xXYyZ' : 'xXYyz';
      mb.use(0x8fc0e8, M.GLASS).box(-1.15, 1.45, z, 1.15, 2.7, z + s * 0.04, f);
      mb.use(0xfff0c8, M.EMISSIVE, 90)
        .box(-1.05, 0.75, z, -0.75, 1.0, z + s * 0.05, f)
        .box(0.75, 0.75, z, 1.05, 1.0, z + s * 0.05, f);
      mb.use(0xd9a860, M.PLAIN).box(-1.4, 1.27, z, 1.4, 1.4, z + s * 0.03, f);
    }
    mb.use(0x55698c, M.PLAIN);
    for (const z of [-4.4, 4.4]) mb.box(-0.95, -0.12, z - 0.9, 0.95, 0.25, z + 0.9, 'xXzZ');
  }
  mb.pop();
  // glazed vault over the platforms
  mb.setSeed(43);
  const W = 5.9,
    vy = (t) => 8.6 + 2.9 * sin(t * PI),
    n = lod ? 5 : 14,
    arc = (z, o = 0) =>
      Array.from({ length: n + 1 }, (_, i) => {
        const t = i / n;
        return [-W * cos(t * PI) * (1 + o * 0.02), vy(t) + o, z];
      });
  const za = 16.2,
    zb = 34;
  mb.use(0xb9dcf2, M.GLASS_ROOF);
  strip(mb, arc(za).reverse(), arc(zb).reverse());
  strip(mb, arc(za, -0.12), arc(zb, -0.12));
  if (lod) {
    mb.use(WHITE, M.PLAIN);
    for (const s of [-1, 1])
      for (const z of [18, 26, 33.6]) mb.box(s * W - 0.2, 0, z - 0.2, s * W + 0.2, 8.6, z + 0.2, 'xXzZ');
  } else {
    mb.use(WHITE, M.PLAIN);
    for (let k = 0; k <= 5; k++) {
      const z = mix(za + 0.3, zb - 0.3, k / 5);
      mb.tube(arc(z, 0.16), 0.17, 6);
      for (const s of [-1, 1]) mb.box(s * W - 0.16, 0, z - 0.16, s * W + 0.16, 8.75, z + 0.16, 'xXzZ');
    }
    for (const s of [-1, 1]) mb.box(s * W - 0.2, 8.35, za, s * W + 0.2, 8.62, zb, 'xXyYzZ');
    for (const z of [20, 25, 30])
      mb.use(0xfff0c8, M.EMISSIVE, 60).box(-0.7, 10.6, z - 0.1, 0.7, 10.7, z + 0.1, 'yxXzZ');
  }
  mb.pop();
  if (!lod)
    for (let i = 0; i < 14; i++) {
      const k = rng.i(0, 5),
        a = mix(16, 33.2, k / 7);
      person(mb, a + rng.f(0.5, 1.9), yp(a) - 0.06, TZ + rng.sign() * rng.f(2.9, 5), rng.f(0, 6), rng);
    }
}

function belvedere(mb, lod, rng) {
  // stone terrace over the tunnel mouth, pavilion with green glazed tiles
  const x0 = 36.6,
    x1 = 44.6,
    z0 = -15,
    z1 = 8,
    H = 6.2,
    a = TZ - 3,
    b = TZ + 3,
    T = 5.1;
  mb.setSeed(50).use(0xcfd3cc, M.TATAMI_STONE);
  mb.box(x0, -2, z0, x1, H, z1, 'XzZ');
  mb.box(x0, 0, z0, x1, H, a, 'x').box(x0, 0, b, x1, H, z1, 'x').box(x0, T, a, x1, H, b, 'x');
  mb.use(0xe2d8c8, M.PAVING).box(x0, 0, z0, x1, H, z1, 'Y');
  mb.use(0x55648a, M.CONCRETE)
    .quad([x0, 0, a], [x1 - 0.6, 0, a], [x1 - 0.6, T, a], [x0, T, a])
    .quad([x1 - 0.6, 0, b], [x0, 0, b], [x0, T, b], [x1 - 0.6, T, b])
    .quad([x0, T, a], [x1 - 0.6, T, a], [x1 - 0.6, T, b], [x0, T, b]);
  mb.use(0x3e4c70, M.PLAIN).quad([x1 - 0.6, 0, a], [x1 - 0.6, 0, b], [x1 - 0.6, T, b], [x1 - 0.6, T, a]);
  mb.setSeed(51)
    .use(0xeef0ee, M.STONE)
    .box(x0 - 0.35, 0, a - 0.7, x0 - 0.02, T + 0.7, a, 'xXzZY')
    .box(x0 - 0.35, 0, b, x0 - 0.02, T + 0.7, b + 0.7, 'xXzZY')
    .box(x0 - 0.35, T, a, x0 - 0.02, T + 0.7, b, 'xXyY');
  // stair along the south side
  mb.push().translate((x0 + x1) / 2, 0, 0);
  mb.setSeed(52);
  stairs(mb, -1.8, 1.8, z1 - 0.03, z1 + 11.4, H, 0, 38, 0xe6e0d4, { step: !lod });
  mb.pop();
  const px = 40.6,
    pz = -9.6,
    e = 2.5;
  mb.setSeed(53).use(0xe6e0d4, M.STONE).cbox(px, H, pz, 6.4, 0.35, 6.4);
  mb.use(0xc8503c, M.PLAIN);
  for (const u of [-1, 1])
    for (const v of [-1, 1])
      lod
        ? mb.cbox(px + u * e, H, pz + v * e, 0.35, 3.6, 0.35, 'xXzZ')
        : mb.cyl(px + u * e, H + 0.35, pz + v * e, 0.17, 3.0, 10, { cap: false });
  mb.use(0xb8452f).box(px - e - 0.2, H + 3.3, pz - e - 0.2, px + e + 0.2, H + 3.7, pz + e + 0.2, 'xXyzZ');
  mb.setSeed(54).use(0x4f9f7c, M.ROOF_TILE);
  const roof = (r0, y0, r1, y1, k) => {
    const n = lod ? 1 : 6;
    for (let i = 0; i < n; i++) {
      const f = (t) => [mix(r0, r1, t), mix(y0, y1, t ** 1.5)],
        [p, y] = f(i / n),
        [q, w] = f((i + 1) / n);
      for (let g = 0; g < 4; g++) {
        const c = [
            [-1, 1],
            [1, 1],
            [1, -1],
            [-1, -1],
          ],
          A = c[g],
          B = c[(g + 1) % 4],
          lift = k * (1 - i / n) ** 2,
          lf2 = k * (1 - (i + 1) / n) ** 2,
          P = (s, r, yy) => [px + s[0] * r, yy, pz + s[1] * r],
          M0 = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2];
        if (lod) mb.quad(P(A, p, y), P(B, p, y), P(B, q, w), P(A, q, w));
        else {
          mb.quad(P(A, p, y + lift), P(M0, p, y), P(M0, q, w), P(A, q, w + lf2));
          mb.quad(P(M0, p, y), P(B, p, y + lift), P(B, q, w + lf2), P(M0, q, w));
        }
      }
    }
  };
  roof(3.9, H + 3.55, 0.25, H + 6.2, 0.55);
  mb.use(0xd9b588, M.WOOD).quad(
    [px - 2.7, H + 3.68, pz - 2.7],
    [px + 2.7, H + 3.68, pz - 2.7],
    [px + 2.7, H + 3.68, pz + 2.7],
    [px - 2.7, H + 3.68, pz + 2.7],
  );
  mb.use(0xe2b14c, M.PLAIN).sphere(px, H + 6.45, pz, 0.38, lod ? 5 : 12, lod ? 3 : 8);
  if (lod) return;
  mb.use(0x3f8a6c, M.PLAIN);
  for (const u of [-1, 1])
    for (const v of [-1, 1]) {
      const L = [];
      for (let i = 0; i <= 6; i++) {
        const t = i / 6,
          r = mix(3.95, 0.25, t);
        L.push([px + u * r, mix(H + 3.55, H + 6.2, t ** 1.5) + 0.55 * (1 - t) ** 2 + 0.06, pz + v * r]);
      }
      mb.tube(L, 0.11, 6);
    }
  mb.use(0xb8452f);
  for (const [u, v] of [
    [-1, 0],
    [1, 0],
    [0, -1],
  ])
    mb.box(
      px + (u || -1) * (u ? e + 0.18 : e - 0.2),
      H + 0.75,
      pz + (v || -1) * (v ? e + 0.18 : e - 0.2),
      px + (u || 1) * (u ? e - 0.18 : e - 0.2),
      H + 0.85,
      pz + (v || 1) * (v ? e - 0.18 : e - 0.2),
      'xXYyzZ',
    );
  // eave soffit
  mb.use(0xb8452f, M.WOOD);
  for (let g = 0; g < 4; g++) {
    mb.push()
      .translate(px, 0, pz)
      .rotateY((g * PI) / 2);
    for (const s of [-1, 1]) {
      const q = [
        [0, H + 3.45, 3.85],
        [s * 3.85, H + 4.0, 3.85],
        [s * 2.7, H + 3.68, 2.7],
        [0, H + 3.68, 2.7],
      ];
      s > 0 ? mb.quad(q[3], q[2], q[1], q[0]) : mb.quad(q[0], q[1], q[2], q[3]);
    }
    mb.pop();
  }
  // pilasters, coping and wall lamps give the retaining wall its scale
  for (const z of [-14.8, -10.3, -5.8, -1.3, 3.2, 7.7]) {
    mb.setSeed(56)
      .use(0xe3e4de, M.STONE)
      .box(x1, -2, z - 0.4, x1 + 0.3, H - 0.35, z + 0.4, 'XzZY');
    mb.use(0xfff0c8, M.EMISSIVE, 50).box(x1 + 0.3, 3.4, z - 0.12, x1 + 0.42, 3.75, z + 0.12, 'XyYzZ');
  }
  mb.use(0xe3e4de, M.STONE)
    .box(x1, H - 0.35, z0 - 0.2, x1 + 0.38, H - 0.05, z1 + 0.2, 'XyYzZ')
    .box(x0 - 0.2, H - 0.35, z0 - 0.38, x1, H - 0.05, z0, 'xyYz');
  for (const z of [-12.6, -8.6, 2.2, 6.2]) mb.box(x0 - 0.28, 0, z - 0.35, x0, H - 0.35, z + 0.35, 'xzZY');
  mb.box(x0 - 0.35, H - 0.35, z0, x0, H - 0.05, a - 0.75, 'xyYzZ').box(
    x0 - 0.35,
    H - 0.35,
    b + 0.75,
    x0,
    H - 0.05,
    z1,
    'xyYzZ',
  );
  mb.push()
    .translate(x0 - 0.35, 0, TZ)
    .rotateY(-PI / 2)
    .use(0x8a7a58, M.PLAIN);
  text(mb, '岭顶', 0, T + 0.12, 0, 0.48, { depth: 0.05, th: 0.12, gap: 0.5 });
  mb.pop();
  for (const z of [-12, 5]) {
    mb.push().translate(39, H, z);
    planter(mb, 0, 0, 0, 2.4, rng, 0, 0.9, 0.5);
    mb.pop();
  }
  railing(
    mb,
    [
      [42.7, H, z1 - 0.2],
      [x1 - 0.2, H, z1 - 0.2],
      [x1 - 0.2, H, z0 + 0.2],
      [x0 + 0.2, H, z0 + 0.2],
      [x0 + 0.2, H, z1 - 0.2],
      [38.5, H, z1 - 0.2],
    ],
    { hex: 0xeef0ee },
  );
  for (let i = 0; i < 12; i++)
    person(
      mb,
      rng.f(38, 43.6),
      H,
      i % 2 ? rng.f(-5.8, 6.6) : rng.f(-4, 5),
      rng.chance(0.6) ? PI / 2 : rng.f(0, 6),
      rng,
    );
  for (const z of [-4, 0, 4])
    mb.use(0x6d9fd8)
      .cyl(43.8, H, z, 0.07, 1.15, 6)
      .beam([43.5, H + 1.2, z], [44.1, H + 1.3, z], 0.3, 0.22);
}

/** Seated stone lion on a plinth, facing local +z (own design: curly mane, paw on a ball). */
function lion(mb, x, z, yaw) {
  mb.push()
    .translate(x, 0, z)
    .rotateY(yaw)
    .setSeed(60)
    .use(0xd6d9d6, M.STONE)
    .cbox(0, 0, 0, 1.9, 0.3, 2.5)
    .cbox(0, 0.3, 0, 1.5, 1.0, 2.1)
    .cbox(0, 1.3, 0, 1.7, 0.18, 2.3, 'xXYyzZ');
  mb.use(0xe3e4de);
  const y = 1.48;
  mb.sphere(0, y + 0.62, -0.35, 0.62, 12, 8, { sy: 1.05 })
    .sphere(0, y + 1.1, 0.12, 0.52, 12, 8, { sy: 1.2 })
    .sphere(0, y + 1.85, 0.42, 0.43, 12, 8)
    .sphere(0, y + 1.72, 0.8, 0.22, 8, 6);
  for (const s of [-1, 1]) {
    mb.cyl(s * 0.3, y, 0.55, 0.17, 1.0, 8, { r1: 0.2 })
      .sphere(s * 0.3, y + 0.1, 0.72, 0.2, 8, 5)
      .sphere(s * 0.48, y + 0.3, -0.35, 0.38, 8, 6)
      .sphere(s * 0.33, y + 2.2, 0.3, 0.13, 6, 4);
  }
  mb.use(0xc9cdc8);
  for (let i = 0; i < 11; i++) {
    const a = (i / 11) * TAU;
    mb.sphere(cos(a) * 0.46, y + 1.85 + sin(a) * 0.46, 0.2, 0.19, 7, 5);
  }
  mb.sphere(0, y + 1.3, -0.85, 0.22, 7, 5).sphere(0, y + 1.6, -0.92, 0.16, 7, 5);
  mb.use(0xd9a860).sphere(0.32, y + 0.2, 1.0, 0.22, 8, 6);
  mb.pop();
}

export default {
  build(mb, lod, rng, { out }) {
    mb.setSeed(70)
      .use(0xcfd3cc, M.TATAMI_STONE)
      .box(-45, -2, -30, 45, 0, 30, 'xXzZ')
      .use(0xe6ded0, M.PAVING)
      .box(-45, -2, -30, 45, 0, 30, 'Y');
    mb.light = lod ? null : out.mesh('glow');
    mb.fineTrees = true;
    podium(mb, lod, rng.fork('podium'));
    tram(mb, lod, rng.fork('tram'));
    belvedere(mb, lod, rng.fork('belv'));
    legs(mb, lod);
    boat(mb, lod, rng.fork('boat'));
    mb.setSeed(71);
    stairs(mb, -16, -6, 19.8, 28.6, 4.7, 0, 29, 0xece5d8, { step: !lod });
    if (!lod) {
      mb.use(0xb9c6d1).beam([-11, 5.7, 20.1], [-11, 1, 28.6], 0.08, 0.08);
      for (let i = 0; i <= 5; i++)
        mb.cbox(-11, 4.7 * (1 - i / 5) + 0.01, mix(20.2, 28.5, i / 5), 0.07, 1, 0.07, 'xXzZ');
    }
    const g = rng.fork('garden'),
      T = [
        [-41, -26, 9, 'pine'],
        [-34, -26.4, 8, 'round'],
        [-41.4, -18, 8.5, 'round'],
        [-34.4, -17, 6.5, 'sakura'],
        [-41, -9.6, 8, 'pine'],
        [-41.6, 26, 7.5, 'sakura'],
        [-34, 25.6, 7, 'sakura'],
        [-26, 26.4, 6.5, 'sakura'],
        [18, 25.6, 7, 'round'],
        [26, 26.2, 7.5, 'sakura'],
        [33, 25.4, 6.5, 'round'],
        [30, -25.4, 7.5, 'pine'],
        [21, -26, 7, 'round'],
        [38, -25, 6.5, 'sakura'],
        [-20, -26.4, 7, 'round'],
        [-9, -26.6, 7.5, 'sakura'],
      ];
    const beds = [
      rect(-44, -29, -31, -14),
      rect(-44, -13, -38, -6),
      rect(-44, 22, -22, 29),
      rect(14.5, 22.6, 36, 28.8),
      rect(16.5, -28.8, 42, -21.6),
      rect(-24, -29, -5, -24),
    ];
    mb.setSeed(72);
    for (const b of beds) lod ? patch(mb, b, 0.12, 0xa0cf78, M.GRASS) : bed(mb, b);
    for (const [x, z, h, k] of T) tree(out, mb, x, lod ? 0 : 0.22, z, h, g, lod, k);
    if (lod) return;
    for (const [x0, z0, x1, z1] of beds.map((b) => [...b[0], ...b[2]])) {
      const n = Math.round((x1 - x0) / 2.1);
      for (let i = 0; i < n; i++)
        shrub(mb, x0 + 1.1 + i * 2.05, 0.22, i & 1 ? z0 + 0.95 : z1 - 0.95, g.f(0.45, 0.75), g);
    }
    lion(mb, -19.2, 27.6, 0);
    lion(mb, -2.6, 27.6, 0);
    // west court: turning circle for buses and taxis, stop shelter, stalls
    patch(mb, rect(-36.6, -12.6, -27.6, 20.6), 0.03, 0xa4a9b0, M.ASPHALT);
    mb.use(0xf8f8f4, M.PLAIN);
    for (let z = -11; z < 19; z += 5) mb.box(-32.18, 0.03, z, -32.03, 0.058, z + 2.6, 'Y');
    for (const x of [-36.3, -27.95]) mb.box(x, 0.03, -12.4, x + 0.14, 0.058, 20.4, 'Y');
    out.inst('bus_city', -34.5, 0.03, 2, 0, 1, 5);
    out.inst('taxi', -29.8, 0.03, 9, PI, 1, 2);
    out.inst('taxi', -29.8, 0.03, 15, PI, 1, 3);
    mb.setSeed(73).use(WHITE, M.METAL_PANEL).box(-40.6, 2.7, -3.6, -37.2, 2.9, 5.6, 'xXYyzZ').use(0x8797ab);
    for (const z of [-3, 1, 5]) mb.cbox(-40.2, 0, z, 0.12, 2.7, 0.12, 'xXzZ');
    mb.use(0xbfdcf0, M.GLASS).box(-40.25, 0.4, -2.8, -40.2, 2.3, 4.8, 'xXYyzZ');
    for (const z of [-1, 3]) bench(mb, -39.6, z, PI / 2);
    for (let i = 0; i < 5; i++) person(mb, -38.2, 0, -2.5 + i * 1.5, PI / 2, g);
    // court under the boat: compass rose, round benches with trees, telescopes to the harbour
    {
      const cx = 21,
        cz = 11;
      mb.setSeed(74).use(0xc9d6dc, M.STONE);
      const ring = (r, y) =>
        Array.from({ length: 41 }, (_, i) => [cx + cos((i / 40) * TAU) * r, y, cz - sin((i / 40) * TAU) * r]);
      strip(mb, ring(6.4, 0.03), ring(5.7, 0.03));
      strip(mb, ring(4.6, 0.03), ring(4.4, 0.03));
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * TAU,
          r = i & 1 ? 3.0 : 4.3,
          P = (q, s) => [cx + sin(a + s) * q, -cos(a + s) * q + cz];
        mb.use(0x6d9fd8, M.STONE).poly([[cx, cz], P(1.0, 0.39), P(r, 0)], 0.03);
        mb.use(i ? 0xf4efe2 : 0xe5522f, M.STONE).poly([[cx, cz], P(r, 0), P(1.0, -0.39)], 0.03);
      }
    }
    for (const [x, z] of [
      [30.5, 6.5],
      [15.2, 17.6],
      [31.4, 18.4],
    ]) {
      mb.setSeed(75)
        .use(CONC, M.STONE)
        .cyl(x, 0, z, 1.0, 0.55, 14)
        .use(WOOD, M.WOOD)
        .cyl(x, 0.35, z, 1.5, 0.12, 16, { capBottom: true })
        .use(0xc3ced8)
        .cyl(x, 0, z, 1.25, 0.35, 12, { cap: false });
      tree(out, mb, x, 0.5, z, 5.4, g, 0, 'sakura');
    }
    for (const [z, c] of [
      [10, 0xe58a7a],
      [15.4, 0x6fb4d8],
    ])
      stall(mb, -41.4, z, PI / 2, c, g);
    for (const z of [-20, -10, 0, 10, 18]) lamp(mb, -27.05, z, 0, 4.6);
    for (const x of [-20.6, 13, 38]) lamp(mb, x, 29.2, 0, 4.6);
    for (let i = 0; i < 5; i++)
      flag(mb, 15.2 + i * 2.4, 21.4, 0, 7.5, [0xe58a7a, 0xf3cf6b, 0x8cc3a0, 0x6d9fd8, 0xb9a3dc][i], 1.9, 0.4);
    railing(
      mb,
      [
        [-30.6, 0, -29.7],
        [44.7, 0, -29.7],
        [44.7, 0, -15.1],
      ],
      { hex: 0xeef0ee },
    );
    railing(
      mb,
      [
        [44.7, 0, 8.1],
        [44.7, 0, 29.7],
        [36.5, 0, 29.7],
      ],
      { hex: 0xeef0ee },
    );
    railing(
      mb,
      [
        [-44.7, 0, -29.7],
        [-44.7, 0, 29.7],
      ],
      { hex: 0xeef0ee },
    );
    for (let i = 0; i < 26; i++) {
      const x = g.f(-24, 34),
        z = g.f(20.6, 21.8);
      if (x > -17 && x < -5) continue;
      person(mb, x, 0, x > -4 && x < 11 ? g.f(24.4, 28) : z, g.f(0, 6), g);
    }
    for (let i = 0; i < 12; i++) {
      const k = g.i(1, 26);
      person(
        mb,
        g.chance(0.5) ? g.f(-15.4, -11.5) : g.f(-10.5, -6.6),
        4.7 * (1 - k / 29),
        mix(20.05, 28.6, (k - 0.5) / 29),
        g.chance(0.6) ? PI : 0,
        g,
      );
    }
    for (let i = 0; i < 12; i++) person(mb, g.f(18, 34), 0, g.f(8, 18), g.f(0, 6), g);
  },
};
