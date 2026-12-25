// 潮音歌剧院 Shioon Opera House: a family of ribbed cockle shells that rise towards the sea like breaking waves, on a
// stone podium with grand stairs. Three halls: concert hall (west), opera theatre (east), recital pavilion (terrace).
// Structure: every shell is a ribbed half dome on a stone sill; the ribs run from the hinge at the back to the lip.
import { M } from '../../core/matids.js';
import {
  patch,
  bar,
  steps,
  lamp,
  bench,
  bin,
  rail,
  letters,
  tree,
  rrect,
  lawn,
  planterBox,
  parasolTable,
  bollards,
  flagpole,
  infoBoard,
} from './museum_quarter.js';

const PEARL = 0xf7f4ee,
  ROSE = 0xfae0d2,
  SOFFIT = 0xffddae,
  STONE = 0xe6d3bd,
  STONE2 = 0xd9bfa4,
  DARK = 0x7b86a0,
  PAVE = 0xe9e0d2,
  TIMBER = 0xb98a5e,
  STEEL = 0xe9edf0,
  LED = 0xffe2ae,
  GLASS = 0x9fd0ee;
const PY = 8,
  THM = 1.36,
  C0 = 1 - Math.cos(THM),
  S0 = Math.sin(THM),
  PI = Math.PI;
const POD = [
  [-84, -57],
  [84, -57],
  [84, 50],
  [58, 50],
  [58, 34],
  [-64, 34],
  [-64, 46],
  [-84, 46],
]; // clockwise from above
const mix = (a, b, t) => {
  let o = 0;
  for (const k of [16, 8, 0]) o |= Math.round(((a >> k) & 255) * (1 - t) + ((b >> k) & 255) * t) << k;
  return o;
};

/** Point of a shell. a: 0..PI across the arch, t: 0 hinge .. 1 lip, r: radial factor, z scallop dz. Hinge at the origin, mouth towards +z. */
function shellPoint(s, a, t, r = 1, dz = 0) {
  const th = t * THM,
    k = Math.sin(th) / S0,
    sa = Math.sin(a);
  return [
    s.W * Math.cos(a) * k * r,
    s.H * Math.pow(Math.max(0, sa), 0.92) * (k * r + 0.05 * sa * sa * t ** 6),
    (s.L * (1 - Math.cos(th))) / C0 + s.lean * sa * sa * t * t * t + dz,
  ];
}
/** Boundary of the inner surface at the plane z = zg, from x = -W to +W. */
function mouthLine(s, zg, r, n) {
  const o = [];
  for (let i = 0; i <= n; i++) {
    const a = PI * (1 - i / n);
    let lo = 0,
      hi = 1;
    for (let k = 0; k < 24; k++) {
      const m = (lo + hi) / 2;
      shellPoint(s, a, m, r(a, m))[2] < zg ? (lo = m) : (hi = m);
    }
    const p = shellPoint(s, a, lo, r(a, lo));
    o.push([p[0], Math.max(0, p[1])]);
  }
  return o;
}
function shell(mb, s, lod, { front = true } = {}) {
  const N = s.ribs,
    seg = lod ? (s.W < 9 ? 1 : 2) : 6,
    nt = lod ? (s.W > 15 ? 5 : 4) : 18,
    amp = 0.055,
    IN = 0.95;
  const bulge = (u) => Math.sin(PI * u) - 0.55,
    R = (u, t) => 1 + amp * bulge(u) * Math.min(1, t * 1.35),
    DZ = (u, t) => s.H * 0.034 * bulge(u) * t ** 7,
    RI = (u, t) => IN * (1 + 0.8 * amp * bulge(u) * Math.min(1, t * 1.35)),
    frac = (a) => {
      const q = N - (a * N) / PI;
      return q - Math.floor(q);
    };
  const len = Math.hypot(s.H, s.L) * 1.2;
  for (let i = 0; i < N; i++) {
    // one patch per rib: the valleys between ribs stay crisp
    const A = (u) => (PI * (N - i - u)) / N;
    mb.use(PEARL, M.TILE_SMALL);
    patch(
      mb,
      (u, v) => {
        const t = 0.015 + 0.985 * v;
        return shellPoint(s, A(u), t, R(u, t), DZ(u, t));
      },
      seg,
      nt,
      {
        flip: true,
        uv: (u, v) => [u * 6, v * len],
        col: (u, v) =>
          mix(mix(PEARL, 0xdfe6ec, (1 - Math.sin(PI * u)) * 0.35), ROSE, (Math.max(0, v - 0.86) / 0.14) * 0.8),
      },
    );
    // lip: closes the gap between outer and inner surface
    mb.use(0xfbe9dc, M.PLAIN);
    patch(
      mb,
      (u, v) => {
        const o = shellPoint(s, A(u), 1, R(u, 1), DZ(u, 1)),
          q = shellPoint(s, A(u), 1, RI(u, 1), DZ(u, 1) * 0.8);
        return [o[0] + (q[0] - o[0]) * v, o[1] + (q[1] - o[1]) * v, o[2] + (q[2] - o[2]) * v];
      },
      seg,
      1,
      { flip: true },
    );
  }
  // light lines in the valleys between the ribs, the night face of the house
  mb.use(LED, M.EMISSIVE, 20);
  if (lod) {
    // flat strips instead of tubes: along the valleys of the big shells and around the lit lip
    const e = 0.2 / s.W,
      S = (a, b, c, d) => mb.quad(a, b, c, d);
    if (s.H > 20)
      for (let i = 1; i < N; i++)
        for (let j = 0; j < 2; j++) {
          const a = (PI * i) / N,
            P = (q, t) => shellPoint(s, a + q * e, t, R(0, t) + 0.022, DZ(0, t));
          S(P(-1, 0.3 + j * 0.33), P(1, 0.3 + j * 0.33), P(1, 0.63 + j * 0.33), P(-1, 0.63 + j * 0.33));
        }
    if (front)
      for (let i = 0; i < N * 2; i++) {
        const P = (k, r) => {
          const u = (k % 2) / 2;
          return shellPoint(s, PI * (1 - k / (N * 2)), 1, RI(u, 1) + r, DZ(u, 1) * 0.8 + 0.15);
        };
        S(P(i, 0.0), P(i + 1, 0.0), P(i + 1, 0.4 / s.W), P(i, 0.4 / s.W));
      }
  } else {
    const k = 14;
    for (let i = 1; i < N; i++) {
      const T = [];
      for (let j = 0; j <= k; j++) {
        const t = 0.12 + (0.86 * j) / k;
        T.push(shellPoint(s, (PI * i) / N, t, R(0, t) + 0.001, DZ(0, t)));
      }
      mb.tube(T, s.H > 16 ? 0.13 : 0.06, 4);
    }
  }
  // inner surface, only the part in front of the glass is ever seen
  const zg = s.L * (front ? 0.74 : 0.8),
    t0 = 0.72;
  for (let i = 0; i < N; i++) {
    mb.use(i % 2 ? SOFFIT : 0xffcf98, M.PLASTER);
    patch(
      mb,
      (u, v) => {
        const t = t0 + (1 - t0) * v;
        return shellPoint(s, (PI * (N - i - u)) / N, t, RI(u, t), DZ(u, t) * 0.8);
      },
      lod ? 1 : 4,
      lod ? 1 : 6,
      { uv: (u, v) => [v * 16, u * 6] },
    );
  }
  // glass wall in the mouth: vertical strips up to the inner surface
  const n = lod ? 12 : N * 6,
    L = mouthLine(s, zg, (a, t) => RI(frac(a), t) - 0.004, n),
    bay = 3.6,
    fl = 4;
  const sd = mb.seed;
  mb.setSeed(238)
    .color(GLASS)
    .mat(M.CURTAIN_BLUE, bay * 10, fl * 10); // lights go on floor by floor: with this seed and row offset every foyer floor is lit, in a warm tone
  for (let i = 0; i < n; i++) {
    const [x0, y0] = L[i],
      [x1, y1] = L[i + 1];
    if (x1 - x0 < 0.02) continue;
    const U = (x, y) => [x / bay, y / fl + 361];
    mb.quad([x0, 0, zg], [x1, 0, zg], [x1, y1, zg], [x0, y0, zg], [U(x0, 0), U(x1, 0), U(x1, y1), U(x0, y0)]);
  }
  mb.setSeed(sd);
  if (lod) return;
  const topAt = (x) => {
    for (let i = 0; i < n; i++)
      if (L[i + 1][0] >= x && L[i][0] <= x)
        return L[i][1] + ((L[i + 1][1] - L[i][1]) * (x - L[i][0])) / (L[i + 1][0] - L[i][0] || 1);
    return 0;
  };
  const wAt = (y) => {
    for (let i = 0; i < n / 2; i++)
      if (L[i + 1][1] >= y)
        return -(L[i][0] + ((L[i + 1][0] - L[i][0]) * (y - L[i][1])) / (L[i + 1][1] - L[i][1] || 1));
    return 0;
  };
  if (front) {
    const D = s.H > 30 ? 0.9 : s.H > 16 ? 0.6 : 0.3;
    mb.use(0xf4efe6, M.PLAIN);
    for (let x = -Math.floor(s.W / 3.6) * 3.6; x < s.W; x += 3.6) {
      const h = topAt(x) - 0.15;
      if (h > 1.5) mb.box(x - 0.11, 0, zg, x + 0.11, h, zg + D, 'xXZ');
    } // glass fins, load bearing
    mb.use(STEEL, M.METAL_PANEL);
    for (let y = 8; y < s.H * 0.93; y += 8) {
      const w = wAt(y) - 0.3;
      if (w > 1) mb.box(-w, y - 0.14, zg + 0.03, w, y + 0.14, zg + D * 0.55, 'yYZ');
    } // wind girders
    mb.use(LED, M.EMISSIVE, 30);
    for (let y = 8; y < s.H * 0.93; y += 8) {
      const w = wAt(y) - 0.5;
      if (w > 1) mb.box(-w, y - 0.32, zg + 0.04, w, y - 0.2, zg + D * 0.3, 'yYZ');
    } // light coves under them
    mb.tube(
      L.filter((p, i) => i % 2 === 0 && p[1] > 0.3).map((p) => [p[0] * 0.985, p[1] * 0.985, zg + 0.3]),
      D * 0.16,
      4,
    ); // the soffit is lit from the head of the glass
  }
  // light line under the lip and the stone sill the shell stands on
  const E = [];
  for (let i = 0; i <= N * 4; i++) {
    const a = PI * (1 - i / (N * 4)),
      u = (i % 4) / 4,
      p = shellPoint(s, a, 0.975, RI(u, 0.975) - 0.008, DZ(u, 0.975) * 0.8);
    E.push(p);
  }
  mb.use(LED, M.EMISSIVE, 20).tube(E, s.H > 16 ? 0.16 : 0.08, 4);
  mb.use(STONE2, M.STONE);
  for (const a of [0, PI]) {
    const P = [];
    for (let i = 0; i <= 14; i++) {
      const p = shellPoint(s, a, 0.04 + 0.95 * (i / 14));
      P.push([p[0] * 1.005, 0.2, p[2]]);
    }
    for (let i = 0; i < 14; i++) bar(mb, P[i], P[i + 1], s.W * 0.05 + 0.5, 0.9, i === 13);
  }
}
/** Entrance porch in a mouth: flat canopy on columns, door frames. Local z = glass plane. */
function porch(mb, w, zg, dep, h, lod) {
  mb.use(0xfbf7ef, M.METAL_PANEL).box(-w, h, zg + 0.95, w, h + 0.45, zg + dep, 'xXyYzZ');
  if (lod) return;
  mb.use(LED, M.EMISSIVE, 30).box(-w + 0.6, h - 0.06, zg + dep - 1.1, w - 0.6, h - 0.01, zg + dep - 0.9, 'xXyzZ');
  mb.use(STEEL, M.METAL_PANEL);
  const n = Math.max(2, Math.round((2 * w) / 6));
  for (let i = 0; i <= n; i++)
    mb.cyl(-w + 0.8 + ((2 * w - 1.6) * i) / n, 0, zg + dep - 0.6, 0.16, h, 8, { cap: false });
  for (let i = 0; i < n; i++) {
    const x = -w + 0.8 + ((2 * w - 1.6) * (i + 0.5)) / n;
    mb.use(TIMBER, M.WOOD).box(x - 1.5, 0, zg + 1.0, x + 1.5, 2.7, zg + 1.25, 'xXYZz');
    mb.use(0x6d93b8, M.GLASS);
    for (const q of [-0.72, 0.72]) mb.box(x + q - 0.6, 0.12, zg + 1.25, x + q + 0.6, 2.5, zg + 1.29, 'xXYZ');
    mb.use(0xe0c27a, M.PLAIN);
    for (const q of [-0.12, 0.12]) mb.box(x + q - 0.03, 0.8, zg + 1.29, x + q + 0.03, 1.7, zg + 1.38, 'xXyYZ');
  }
}
const HALL = [
  // hinge z, half width, height, length, lean, ribs. Later shells wrap around the back of the one in front.
  { z: -12, W: 27, H: 47.5, L: 36, lean: 14, ribs: 17, big: true },
  { z: -36, W: 23.5, H: 36.5, L: 30, lean: 6, ribs: 15 },
  { z: -52, W: 19, H: 26.5, L: 24, lean: 4, ribs: 13 },
  { z: -34, W: 15.5, H: 17, L: 17, lean: 3.5, ribs: 11, back: true, big: true },
];
function hall(mb, x, z, yaw, k, lod, list) {
  mb.push().translate(x, PY, z).rotateY(yaw);
  for (const s of list) {
    const q = { W: s.W * k, H: s.H * k, L: s.L * k, lean: s.lean * k, ribs: s.ribs };
    mb.push().translate(0, 0, s.z * k);
    if (s.back) mb.rotateY(PI);
    shell(mb, q, lod, { front: !!s.big });
    if (s.big && k > 0.5) porch(mb, q.W * 0.62, q.L * 0.74, k * 6.5, 4.4, lod);
    mb.pop();
  }
  mb.pop();
}

function podium(mb, lod) {
  const n = POD.length,
    LO = 4.3; // lower storey is set back 3.2 m behind columns
  const inner = [
    [-80.8, -53.8],
    [80.8, -53.8],
    [80.8, 46.8],
    [58, 46.8],
    [58, 34],
    [-64, 34],
    [-64, 42.8],
    [-80.8, 42.8],
  ];
  mb.use(PAVE, M.PAVING).poly(POD, PY);
  for (let i = 0; i < n; i++) {
    const b = POD[i],
      a = POD[(i + 1) % n],
      c = inner[i],
      d = inner[(i + 1) % n],
      stair = i === 4;
    if (stair) continue;
    const cheek = i === 3 || i === 5; // walls beside the grand stairs
    const L = Math.hypot(a[0] - b[0], a[1] - b[1]),
      nx = (b[1] - a[1]) / L,
      nz = (a[0] - b[0]) / L,
      N = [-nx, -nz];
    if (cheek) {
      mb.use(STONE, M.STONE).quad([a[0], 0, a[1]], [b[0], 0, b[1]], [b[0], PY, b[1]], [a[0], PY, a[1]]);
      continue;
    }
    mb.use(STONE, M.STONE).quad([a[0], LO, a[1]], [b[0], LO, b[1]], [b[0], PY, b[1]], [a[0], PY, a[1]]);
    const lit = i === 0 || i === 1 || i === 2 || i === 6;
    mb.facade(
      d[0],
      d[1],
      c[0],
      c[1],
      0,
      LO,
      lit ? M.STORE_GLASS : M.WIN_RIBBON,
      i === 0 ? 3 : 4,
      LO,
      lit ? 0xf0dcc4 : 0xe3cbb0,
    );
    if (lod) continue;
    const ang = Math.atan2(N[0], N[1]);
    mb.push()
      .translate((a[0] + b[0]) / 2, 0, (a[1] + b[1]) / 2)
      .rotateY(ang); // local: x along the wall, +z outside
    mb.use(STONE2, M.STONE).box(-L / 2 - 0.15, PY - 0.55, 0, L / 2 + 0.15, PY, 0.22, 'xXyYZ'); // cornice
    const m = Math.round(L / 2.1);
    mb.use(0xf0e2d0, M.STONE);
    for (let k = 0; k < m; k++) {
      const x = -L / 2 + ((k + 0.5) * L) / m;
      mb.box(x - 0.16, LO + 0.35, 0, x + 0.16, PY - 0.56, 0.28, 'xXyZ');
    }
    mb.use(STONE2, M.STONE).box(-L / 2, LO - 0.02, 0, L / 2, LO + 0.34, 0.36, 'xXyYZ');
    const q = Math.max(1, Math.round(L / 8));
    for (let k = 0; k < q; k++) {
      const x = -L / 2 + 1 + ((L - 2) * k) / q;
      mb.use(STONE, M.CONCRETE).cyl(x, 0, -1.1, 0.42, LO, 12, { cap: false });
      mb.use(STONE2, M.STONE).cyl(x, 0, -1.1, 0.62, 0.35, 12);
    }
    mb.use(LED, M.EMISSIVE, 20);
    for (let k = 0; k < q; k++) {
      const x = -L / 2 + 1 + ((L - 2) * (k + 0.5)) / q;
      mb.box(x - 0.9, LO - 0.09, -1.9, x + 0.9, LO - 0.03, -1.7, 'xXyzZ');
    }
    mb.pop();
  }
  if (lod) return;
  mb.use(0xf3e7d8, M.PLASTER); // soffits of the arcade
  for (const [x0, z0, x1, z1] of [
    [-84, -57, 84, -53.8],
    [-84, -53.8, -80.8, 46],
    [80.8, -53.8, 84, 50],
    [58, 46.8, 80.8, 50],
    [-80.8, 42.8, -64, 46],
  ])
    mb.quad([x0, 4.3, z0], [x1, 4.3, z0], [x1, 4.3, z1], [x0, 4.3, z1]);
  // terrace railings: glass panes with a bronze handrail, open where stairs arrive
  const G = (x0, z0, x1, z1) =>
    rail(
      mb,
      [
        [x0, PY, z0],
        [x1, PY, z1],
      ],
      { h: 0.85, step: 2.4, hex: 0xb08d57, pane: 0xbfe0f0, kerb: 0.35, kerbHex: STONE2 },
    );
  G(-83.8, -56.8, -71, -56.8);
  G(-58, -56.8, 60, -56.8);
  G(73, -56.8, 83.8, -56.8);
  G(83.8, -56.8, 83.8, 49.8);
  G(83.8, 49.8, 58.2, 49.8);
  G(58.2, 49.8, 58.2, 35);
  G(-64.2, 35, -64.2, 45.8);
  G(-64.2, 45.8, -83.8, 45.8);
  G(-83.8, 45.8, -83.8, -56.8);
}

function grandStairs(mb, lod, rng, out) {
  const X0 = -64,
    X1 = 58;
  if (lod) {
    for (let k = 0; k < 8; k++)
      mb.use(k % 3 === 2 ? 0xf2e6d5 : 0xe6d5c0, M.STONE).box(
        X0,
        PY - k - 1,
        34 + (k + 1) * 2.8,
        X1,
        PY - k,
        34 + k * 2.8,
        k ? 'YZ' : 'Z',
      );
    for (let i = 0; i < 13; i++) {
      const x = i < 7 ? -47 + i * 5.4 : -25.8 + i * 5.4,
        C = i < 7 ? i : i - 6;
      mb.use([0xf26d5b, 0x5aa9d8, 0xf6c65b][C % 3], M.PLAIN).box(x + 0.1, 3.8, 67.35, x + 1.4, 8.4, 67.45, 'zZ');
    }
    mb.use(STONE2, M.STONE).tri([X1, 0, 56.5], [X1, 0, 34], [X1, PY, 34]);
    mb.tri([X0, 0, 34], [X0, 0, 56.5], [X0, PY, 34]);
    return;
  }
  // five strips of steps (40 risers, two landings) between broad seating tiers
  const fl = [13, 13, 14],
    rz = 0.45,
    ry = PY / 40,
    strips = [-44, -24, -3, 18, 38],
    zE = 34 + 37 * rz + 4.8;
  for (const x of strips) {
    let z = 34,
      y = PY;
    fl.forEach((n, f) => {
      for (let i = 0; i < n; i++) {
        y -= ry;
        mb.use(i ? 0xeadbc8 : 0xf6ecdf, M.STONE).quad(
          [x - 4, y, z],
          [x + 4, y, z],
          [x + 4, y + ry, z],
          [x - 4, y + ry, z],
        );
        if (f === 2 && i === n - 1) break;
        const d = i === n - 1 ? 2.4 : rz;
        mb.box(x - 4, 0, z, x + 4, y, z + d, 'xXY');
        z += d;
      }
    });
  }
  const T = 16,
    tr = (zE - 34) / T,
    th = PY / T;
  [X0, ...strips.flatMap((x) => [x - 4, x + 4]), X1].forEach((x0, i, E) => {
    if (i % 2) return;
    const x1 = E[i + 1];
    for (let k = 0; k < T - 1; k++)
      mb.use(k % 5 === 4 ? 0xf6ecdf : 0xe6d3bd, M.STONE).box(
        x0,
        0,
        34 + k * tr,
        x1,
        PY - (k + 1) * th,
        34 + (k + 1) * tr,
        'xXYZ',
      );
    mb.quad([x0, PY - th, 34], [x1, PY - th, 34], [x1, PY, 34], [x0, PY, 34]);
    mb.use(LED, M.EMISSIVE, 20);
    for (const k of [4, 9, 14])
      mb.box(x0 + 0.4, PY - k * th - 0.14, 34 + k * tr, x1 - 0.4, PY - k * th - 0.06, 34 + k * tr + 0.05, 'yYZ');
    for (let k = 1; k < T - 1; k++) {
      const z = 34 + (k - 0.42) * tr,
        y = PY - k * th,
        w = x1 - x0;
      if ((k * 7 + i) % 4 === 0) {
        mb.use(0xc99a66, M.WOOD).box(x0 + w * 0.12, y, z - 0.3, x0 + w * (0.4 + 0.12 * (k % 3)), y + 0.07, z + 0.34);
      } else if ((k * 5 + i) % 7 === 0) {
        planterBox(mb, x1 - w * 0.22, y, z, w * 0.3, 0, rng, 0, 0.8);
        if (k % 2) tree(out, x1 - w * 0.22, y + 0.35, z, 4.2, 'round_s', rng);
      }
    }
  });
  const S = (zz) => {
    let yy = PY,
      q = 34;
    for (const n of fl) {
      const l = (n - 1) * rz;
      if (zz <= q + l) return yy - ((zz - q) / rz + 1) * ry;
      q += l;
      yy -= n * ry;
      if (zz <= q + 2.4) return yy;
      q += 2.4;
    }
    return 0;
  };
  for (const x of strips) {
    // handrails that follow the slope, with a flat stone strip on both sides
    mb.use(0xb08d57, M.PLAIN);
    const P = [];
    for (let zz = 34.2; zz <= zE; zz += 1.2) {
      const yy = Math.max(0, S(zz));
      P.push([x, yy + 1.0, zz]);
      mb.cbox(x, yy, zz, 0.07, 1.0, 0.07, 'xXzZ');
    }
    mb.tube(P, 0.06, 5);
  }
  for (const [x, s, z0] of [
    [X0, -1, 46],
    [X1, 1, 50],
  ])
    for (let za = z0 + 0.22; za < 57; za += 1.8) {
      const h = Math.max(0, S(za)) + 1.0;
      mb.use(STONE, M.STONE).box(s < 0 ? x - 1.6 : x, 0, za, s < 0 ? x : x + 1.6, h, za + 1.8, 'xXYZ');
    } // stepped side walls
}

function sideStairs(mb, x, lod) {
  // from the drop-off road up to the terrace, cut into the north edge as a free flight
  mb.push().translate(x, 0, -57).rotateY(PI);
  if (lod) {
    mb.use(0xdccab4, M.STONE).quad([-6, 0, 9.5], [6, 0, 9.5], [6, PY, 0.3], [-6, PY, 0.3]);
    mb.pop();
    return;
  }
  steps(mb, 0, 0, 0.22, 11.6, PY, 26, 0.34, 0xeadbc8, M.STONE, 'YZ');
  mb.use(STONE2, M.STONE);
  for (const s of [-1, 1]) {
    const x0 = s * 5.8,
      x1 = s * 6.2;
    const p = [
      [0.3, PY + 1],
      [9.3, 1],
      [9.9, 1],
      [9.9, 0],
      [0.3, 0],
    ];
    const f = (xx, d) => {
      const q = p.map(([zz, yy]) => [xx, yy, zz]);
      d > 0
        ? (mb.quad(q[4], q[3], q[2], q[1]), mb.tri(q[4], q[1], q[0]))
        : (mb.quad(q[1], q[2], q[3], q[4]), mb.tri(q[4], q[0], q[1]));
    };
    f(Math.max(x0, x1), 1);
    f(Math.min(x0, x1), -1);
    const a = Math.min(x0, x1),
      b = Math.max(x0, x1);
    mb.quad([a, 1, 9.3], [b, 1, 9.3], [b, PY + 1, 0.3], [a, PY + 1, 0.3]);
    mb.box(a, 0, 9.3, b, 1, 9.9, 'YZ');
  }
  mb.pop();
}

/** Walk surfaces and solid volumes for walk mode, in pad coordinates. */
function walkMap(out) {
  const W = (x0, z0, x1, z1, y0, y1 = y0) =>
    out.walk([
      [x0, y0, z0],
      [x1, y0, z0],
      [x1, y1, z1],
      [x0, y1, z1],
    ]);
  W(-84, -57, 84, 34, PY);
  W(-84, 34, -64, 46, PY);
  W(58, 34, 84, 50, PY);
  W(-64, 34, 58, 55.4, PY, 0);
  for (const x of [-64.5, 66.5]) W(x - 5.8, -66.1, x + 5.8, -57, 0, PY);
  for (const [x, z, yaw, k, l] of [
    [-35, 0, 0.05, 1, HALL],
    [36, 0, -0.07, 0.72, HALL],
    [69, 22, 0.55, 0.3, HALL.slice(0, 2)],
  ])
    for (const s of l) {
      const q = k * (s.z + (s.back ? -1 : 1) * s.L * 0.54);
      out.block({
        x: x + Math.sin(yaw) * q,
        z: z + Math.cos(yaw) * q,
        yaw,
        w: s.W * k * 1.85,
        d: s.L * k * 0.4,
        y0: PY,
        y1: PY + s.H * k,
      });
    }
}
function terraces(mb, lod, rng, out) {
  const Y = PY;
  if (!lod) {
    // paving bands radiating with the halls
    mb.use(0xd8cbb8, M.PAVING);
    for (let i = 0; i < 9; i++)
      mb.box(-9 + (i % 2) * 0.5, Y, -48 + i * 9.2, 13 - (i % 2) * 0.5, Y + 0.04, -46.6 + i * 9.2);
    for (let i = 0; i < 8; i++) {
      mb.box(-83, Y, -50 + i * 11.5, -65 - (i % 3), Y + 0.04, -48.8 + i * 11.5);
    }
    mb.use(0xc9e0ea, M.PAVING).box(-60, Y, 32.4, 54, Y + 0.05, 33.6); // threshold strip at the head of the stairs
  }
  // roof lights over the foyers below, between the two halls
  for (const z of [-40, -26, -12, 2, 16]) {
    mb.use(STONE2, M.STONE).box(-1.5, Y, z - 3.4, 6.5, Y + 0.55, z + 3.4);
    if (lod) continue;
    mb.use(0xa9d8f0, M.GLASS_ROOF)
      .quad([-1.2, Y + 0.6, z + 3.1], [6.2, Y + 0.6, z + 3.1], [6.2, Y + 1.5, z], [-1.2, Y + 1.5, z])
      .quad([6.2, Y + 0.6, z - 3.1], [-1.2, Y + 0.6, z - 3.1], [-1.2, Y + 1.5, z], [6.2, Y + 1.5, z])
      .tri([6.2, Y + 0.6, z + 3.1], [6.2, Y + 0.6, z - 3.1], [6.2, Y + 1.5, z])
      .tri([-1.2, Y + 0.6, z - 3.1], [-1.2, Y + 0.6, z + 3.1], [-1.2, Y + 1.5, z]);
  }
  mb.push().translate(0, Y, 0);
  for (const [x0, z0, x1, z1] of [
    [60, -50, 76, -27],
    [60, -21, 76, -2],
    [-78, -52, -67, -30],
  ])
    lawn(mb, rrect(x0, z0, x1, z1, 4, lod ? 1 : 4), 0.35);
  mb.pop();
  for (const [x, z, h, k] of [
    [64, -45, 6, 'sakura'],
    [72, -40, 5, 'round_s'],
    [65, -32, 6.4, 'sakura'],
    [71, -16, 6, 'sakura'],
    [64, -8, 5, 'round_s'],
    [73, -6, 4.6, 'round_s'],
    [-73, -48, 5, 'round_s'],
    [-71, -34, 6, 'sakura'],
  ])
    tree(out, x, Y + 0.35, z, h, k, rng, lod);
  if (!lod)
    for (let i = 0; i < 14; i++)
      out.inst('flowerbed', 62.6 + (i % 5) * 2.7, Y + 0.35, [-28.6, -48.2, -3.6][Math.floor(i / 5)], 0, 1, i);
  // west terrace: open-air stage with curved seat steps, planting, palms
  const cx = -73.5,
    cz = 20;
  for (let i = 0; i < 4; i++) {
    const r0 = 5.4 + i * 1.1,
      h = 0.45 * (i + 1);
    mb.use(i % 2 ? STONE : 0xf0e4d4, M.STONE);
    const k = lod ? 6 : 20,
      a0 = PI * 0.06,
      a1 = PI * 0.94;
    for (let j = 0; j < k; j++) {
      const a = a0 + ((a1 - a0) * j) / k,
        b = a0 + ((a1 - a0) * (j + 1)) / k,
        P = (r, q) => [cx + Math.cos(q) * r, cz + Math.sin(q) * r];
      const p = P(r0, a),
        q = P(r0, b),
        u = P(r0 + 1.1, b),
        w = P(r0 + 1.1, a);
      mb.quad(
        [q[0], Y + h, q[1]],
        [u[0], Y + h, u[1]],
        [w[0], Y + h, w[1]],
        [p[0], Y + h, p[1]].map((v) => v),
      );
      mb.quad([q[0], Y + h - 0.45, q[1]], [q[0], Y + h, q[1]], [p[0], Y + h, p[1]], [p[0], Y + h - 0.45, p[1]]);
      if (i === 3) mb.quad([w[0], Y, w[1]], [w[0], Y + h, w[1]], [u[0], Y + h, u[1]], [u[0], Y, u[1]]);
    }
    if (!lod)
      for (const a of [a0, a1]) {
        const c = Math.cos(a),
          s = Math.sin(a),
          p = [cx + c * r0, cz + s * r0],
          q = [cx + c * (r0 + 1.1), cz + s * (r0 + 1.1)];
        a === a0
          ? mb.quad([p[0], Y, p[1]], [p[0], Y + h, p[1]], [q[0], Y + h, q[1]], [q[0], Y, q[1]])
          : mb.quad([q[0], Y, q[1]], [q[0], Y + h, q[1]], [p[0], Y + h, p[1]], [p[0], Y, p[1]]);
      }
  }
  mb.use(TIMBER, M.WOOD).cyl(cx, Y, cz, 3.6, 0.5, lod ? 8 : 28);
  for (const [x, z, l, yaw] of [
    [-74, 38, 12, 0],
    [-80.5, -10, 14, 1],
    [-80.5, -36, 14, 1],
    [70, 47, 16, 0],
    [80.6, 4, 14, 1],
    [80.6, -18, 14, 1],
    [80.6, -40, 14, 1],
    [10.6, -33, 9, 1],
    [10.6, -5, 9, 1],
    [-6.8, -33, 9, 1],
  ])
    planterBox(mb, x, Y, z, l, yaw ? PI / 2 : 0, rng, lod, 1.8);
  for (const [x, z, h] of [
    [-80.5, -14, 7.5],
    [-80.5, -6, 6.6],
    [-80.5, -40, 7.2],
    [-80.5, -32, 6.4],
    [80.6, 8, 7],
    [80.6, -1, 7.6],
    [80.6, -22, 6.8],
    [80.6, -14, 7.4],
    [80.6, -44, 7],
    [80.6, -36, 6.4],
    [-77, 38, 7.2],
    [-71, 38, 6.6],
  ])
    tree(out, x, Y + 0.4, z, h, 'palm', rng, lod);
  if (lod) return;
  for (const [x, z, a] of [
    [64, 42, 0.2],
    [69, 38, 0.8],
    [75, 42, 0.4],
    [79, 37, 0.1],
    [63, 36.5, 0.7],
    [72, 44, 0.5],
    [79.5, 30, 0.6],
    [79, 15, 0.2],
  ])
    parasolTable(mb, x, Y, z, a, rng.pick([0xf7f4ee, 0xf2a58e, 0x8fd0dd]));
  for (const [x, z, a] of [
    [-8.2, -44, PI / 2],
    [-8.2, 8, PI / 2],
    [12.4, -20, -PI / 2],
    [12.4, 10, -PI / 2],
    [-81, 6, PI / 2],
    [-66, -20, -PI / 2],
    [-66, -38, -PI / 2],
    [78, 0, -PI / 2],
    [78, -30, -PI / 2],
  ])
    bench(mb, x, Y, z, a);
  for (const [x, z] of [
    [-9, 27],
    [12, 27],
    [-82, 32],
    [-82, -22],
    [-66, -48],
    [82, 24],
    [82, -10],
    [82, -30],
    [82, -50],
    [12.8, -50],
    [-7.5, -52],
    [60, 46],
  ])
    lamp(mb, x, Y, z, 4.2, 'globe');
  for (const x of [-22, 40]) infoBoard(mb, x, Y, 31, 0, x > 0 ? 7 : 3);
  bin(mb, 12.6, Y, 20);
  bin(mb, -82.4, Y, 12);
  // bronze "tide" sculpture: three rings leaning like waves
  mb.use(0xe7c98b, M.METAL_PANEL);
  mb.push().translate(-62, Y, -49).scale(1);
  mb.use(STONE2, M.STONE).cyl(0, 0, 0, 3.2, 0.5, 20);
  mb.use(0xdfae62, M.PLAIN);
  for (let k = 0; k < 3; k++) {
    const P = [],
      r = 2.6 - k * 0.55;
    for (let i = 0; i <= 28; i++) {
      const a = (i / 28) * PI * 2;
      P.push([Math.cos(a) * r, 0.5 + r + Math.sin(a) * r, Math.sin(a) * r * 0.35 * (k - 1) + (k - 1) * 0.7]);
    }
    mb.tube(P, 0.17, 6);
  }
  mb.pop();
}

function forecourt(mb, lod, rng, out) {
  // sea side: promenade with mirror pools, letters, flags. Ground at y = 0
  for (const [x0, x1, z0, z1] of [
    [-83, -67.5, 51, 66],
    [61.5, 83, 54, 66],
  ]) {
    mb.use(STONE2, M.STONE)
      .box(x0, 0, z0, x1, 0.45, z0 + 0.6)
      .box(x0, 0, z1 - 0.6, x1, 0.45, z1)
      .box(x0, 0, z0 + 0.6, x0 + 0.6, 0.45, z1 - 0.6, 'xXY')
      .box(x1 - 0.6, 0, z0 + 0.6, x1, 0.45, z1 - 0.6, 'xXY');
    mb.use(0x6fc3e8, M.WATER_STILL).box(x0 + 0.6, 0, z0 + 0.6, x1 - 0.6, 0.3, z1 - 0.6, 'Y');
    if (!lod)
      for (let i = 0; i < 4; i++)
        for (let j = 0; j < 2; j++) {
          const x = x0 + ((i + 0.5) * (x1 - x0)) / 4,
            z = z0 + ((j + 0.5) * (z1 - z0)) / 2;
          mb.use(0xf2fbff, M.PLAIN).cyl(x, 0.3, z, 0.16, 2.6 + (i % 2), 6, { r1: 0.05 });
          mb.use(0xd9f1fb, M.PLAIN).cyl(x, 0.31, z, 0.9, 0.05, 10, { r1: 0.5 });
        }
  }
  // north: drop-off road, wave canopy
  mb.use(0x9aa1ac, M.ASPHALT).box(-84, 0, -69, 84, 0.05, -61.2, 'YzZ');
  const cn = lod ? 6 : 24;
  mb.use(0xfbf6ee, M.METAL_PANEL);
  for (const f of [false, true])
    patch(mb, (u, v) => [-52 + 46 * u + 0, 5.2 + 0.7 * Math.sin(u * PI * 3) - (f ? 0.3 : 0), -57.4 - 7.4 * v], cn, 2, {
      flip: !f,
      uv: (u, v) => [u * 46, v * 7],
    });
  patch(mb, (u, v) => [-52 + 46 * u, 4.9 + 0.7 * Math.sin(u * PI * 3) + 0.3 * v, -64.8], cn, 1, { flip: true });
  for (const f of [false, true])
    for (const flip of [f]) patch(mb, (u, v) => [f ? -6 : -52, 4.9 + 0.3 * v, -57.4 - 7.4 * u], 2, 1, { flip });
  if (lod) return;
  mb.use(0xf8f8f4, M.PLAIN);
  for (let x = -80; x < 80; x += 8) mb.box(x, 0.05, -65.18, x + 4, 0.08, -65.02, 'xXYzZ');
  mb.use(STEEL, M.METAL_PANEL);
  for (let i = 0; i < 9; i++)
    mb.cyl(-50 + i * 5.25, 0, -60, 0.14, 4.95 + 0.7 * Math.sin(((2 + i * 5.25) / 46) * PI * 3), 8, { cap: false });
  mb.use(0xf0cf52, M.PAVING).box(-54, 0, -60.95, -4, 0.02, -60.65, 'xXYzZ');
  [
    ['taxi', -44],
    ['taxi', -36],
    ['car_sedan', -24],
    ['bus_city', 30],
    ['car_wagon', 60],
  ].forEach(([id, x], i) => out.inst(id, x, 0.05, -62.9, PI / 2, 1, i * 7 + 3));
  // loading dock at the north east corner
  for (const x of [44, 50]) {
    mb.facade(x + 2.2, -53.95, x - 2.2, -53.95, 0.02, 3.9, M.SHUTTER, 4.4, 3.9, 0xb7c1cc);
  }
  letters(mb, 'SHIOON', -8, 0, 58.2, 2.6, 0.6, 0xf26d5b, 0, M.EMISSIVE); // red standing letters, a photo spot
  for (let i = 0; i < 7; i++) flagpole(mb, -47 + i * 5.4, 0, 67.4, 9, [0xf26d5b, 0x5aa9d8, 0xf6c65b][i % 3]);
  for (let i = 0; i < 6; i++) flagpole(mb, 12 + i * 5.4, 0, 67.4, 9, [0x5aa9d8, 0xf26d5b, 0xf6c65b][i % 3]);
  // wave mosaic along the promenade
  for (let b = 0; b < 3; b++) {
    const n = 120,
      X = (i) => -62 + (i * 118) / n,
      Z = (i, s) => 60 + b * 2.3 + Math.sin(i * 0.31 + b * 0.5) * 0.75 + s * (0.55 + 0.3 * Math.sin(i * 0.155 + b)),
      y = 0.04;
    mb.use([0x9fcbdc, 0xf6f1e8, 0x7fb4cf][b], M.PAVING);
    for (let i = 0; i < n; i++) {
      const x = X(i),
        q = X(i + 1),
        a = Z(i, 1),
        c = Z(i + 1, 1),
        d = Z(i + 1, -1),
        e = Z(i, -1);
      mb.quad([x, y, a], [q, y, c], [q, y, d], [x, y, e])
        .quad([x, 0, a], [q, 0, c], [q, y, c], [x, y, a])
        .quad([q, 0, d], [x, 0, e], [x, y, e], [q, y, d]);
    }
  }
  for (const x of [-63.6, -53, 45, 57]) {
    mb.use(STONE2, M.STONE).cbox(x, 0, 67.2, 2.4, 0.5, 2.4);
    mb.use(0x7fbf63, M.LEAVES).cbox(x, 0.5, 67.2, 2.0, 0.25, 2.0);
    tree(out, x, 0.5, 67.2, 8, 'palm', rng);
  }
  for (let i = 0; i < 9; i++) lamp(mb, -64.8 + i * 15.6, 0, 68.4, 5, 'globe');
  for (let i = 0; i < 9; i++) lamp(mb, -76 + i * 19, 0, -59.6, 5, 'arm');
  for (const x of [-49, -36, 32, 48]) bench(mb, x, 0, 57.9, 0);
  for (const x of [-45, 39]) bin(mb, x, 0, 57.8);
  bollards(mb, -60, 69.3, 60, 69.3, 0, 22);
  infoBoard(mb, -62.4, 0, 59.4, 0.3, 11);
  infoBoard(mb, 56.6, 0, 59.4, -0.3, 12);
  for (let i = 0; i < 8; i++) {
    const x = -80 + i * 6.2 + (i > 3 ? 104 : 0);
    if (x < 82) tree(out, x, 0, -59.3, rng.f(4.6, 5.6), 'round_s', rng, 0);
  }
  for (let i = 0; i < 10; i++) out.inst('bicycle_parked', -82 + i * 0.7, 0, 48.6, 0, 1, i);
}

export default {
  build(mb, lod, rng, { out }) {
    mb.setSeed(24);
    mb.use(0xe3dccf, M.PAVING).box(-90, 0, -70, 90, 0, 70, 'Y');
    mb.use(0xcdbfae, M.STONE).box(-90, -2, -70, 90, 0, 70, 'xXzZ');
    podium(mb, lod);
    grandStairs(mb, lod, rng, out);
    sideStairs(mb, -64.5, lod);
    sideStairs(mb, 66.5, lod);
    hall(mb, -35, 0, 0.05, 1, lod, HALL);
    hall(mb, 36, 0, -0.07, 0.72, lod, HALL);
    hall(
      mb,
      69,
      22,
      0.55,
      0.3,
      lod,
      HALL.slice(0, 2).map((s) => ({ ...s, ribs: 9 })),
    );
    terraces(mb, lod, rng, out);
    forecourt(mb, lod, rng, out);
    if (!lod) walkMap(out);
  },
};
