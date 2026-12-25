// Small things at the water's edge: bollards, fenders, ladders, mooring posts, boulders, tetrapods, reeds, beach life. Origin on the surface they stand on, front +z = water.
// Things that hang on a quay wall (fender, ladder, pipe, vine) have their origin on the edge of the wall top; +z is the open side. Placed by src/layers/waterfront.js.
import { M } from '../../core/matids.js';
import { withBeam } from './street.kit.js';
const B = (f, o = {}) => ({
    build(mb, lod, rng) {
      if (lod <= (o.maxLod ?? 1)) withBeam(mb, () => f(mb, lod, rng));
    },
    maxLod: 1,
    ...o,
  }),
  PI = Math.PI;
const IRON = 0x4a5670,
  STEEL = 0xb9c3cb,
  WHITE = 0xf4f3ee,
  RED = 0xd8473a,
  YELLOW = 0xf2c33c,
  WOOD = 0xb98a5e,
  WOOD2 = 0x8f6a4a,
  RUBBER = 0x4f5868,
  ORANGE = 0xf0803c,
  STONE = [0xc2c4c0, 0xb4babd, 0xcac6bb, 0xaab2b6];

// ---------------------------------------------------------------- boulders: icosahedron with moved corners, flat faces
const G = (1 + Math.sqrt(5)) / 2,
  ICO = [
    [-1, G, 0],
    [1, G, 0],
    [-1, -G, 0],
    [1, -G, 0],
    [0, -1, G],
    [0, 1, G],
    [0, -1, -G],
    [0, 1, -G],
    [G, 0, -1],
    [G, 0, 1],
    [-G, 0, -1],
    [-G, 0, 1],
  ].map((v) => v.map((c) => c / Math.hypot(1, G)));
const FACE = [
  [0, 11, 5],
  [0, 5, 1],
  [0, 1, 7],
  [0, 7, 10],
  [0, 10, 11],
  [1, 5, 9],
  [5, 11, 4],
  [11, 10, 2],
  [10, 7, 6],
  [7, 1, 8],
  [3, 9, 4],
  [3, 4, 2],
  [3, 2, 6],
  [3, 6, 8],
  [3, 8, 9],
  [4, 9, 5],
  [2, 4, 11],
  [6, 2, 10],
  [8, 6, 7],
  [9, 8, 1],
];
export function boulder(mb, x, y, z, rx, ry, rz, rng, fine = false) {
  const V = ICO.map((v) => {
      const k = 0.8 + rng.next() * 0.38;
      return [v[0] * k, v[1] * k, v[2] * k];
    }),
    P = (v) => [x + v[0] * rx, y + v[1] * ry, z + v[2] * rz],
    mid = new Map(); // corners shared, so the stone is closed
  const m = (a, b) => {
    const k = Math.min(a, b) * 16 + Math.max(a, b);
    let q = mid.get(k);
    if (!q) {
      const u = V[a],
        v = V[b],
        s = 1.06 + rng.next() * 0.1;
      mid.set(k, (q = [((u[0] + v[0]) / 2) * s, ((u[1] + v[1]) / 2) * s, ((u[2] + v[2]) / 2) * s]));
    }
    return q;
  };
  for (const [a, b, c] of FACE) {
    if (V[a][1] + V[b][1] + V[c][1] < -1.6) continue;
    if (!fine) {
      mb.tri(P(V[a]), P(V[b]), P(V[c]));
      continue;
    }
    const d = m(a, b),
      e = m(b, c),
      f = m(c, a);
    mb.tri(P(V[a]), P(d), P(f));
    mb.tri(P(d), P(V[b]), P(e));
    mb.tri(P(f), P(e), P(V[c]));
    mb.tri(P(d), P(e), P(f));
  }
}
const rocks = (n, size, spread) => (mb, lod, rng) => {
  for (let i = 0; i < (lod ? Math.ceil(n / 2) : n); i++) {
    const a = i * 2.4 + rng.next(),
      d = i ? spread * Math.sqrt(i / n) : 0,
      s = size * (i ? 0.35 + rng.next() * 0.45 : 1);
    mb.use(STONE[((i + rng.next() * 4) | 0) % 4], M.PLAIN);
    boulder(
      mb,
      Math.cos(a) * d,
      s * 0.16,
      Math.sin(a) * d * 0.7,
      s,
      s * (0.55 + rng.next() * 0.25),
      s * (0.7 + rng.next() * 0.4),
      rng,
      !lod && !i,
    );
  }
};

// ---------------------------------------------------------------- tetrapods
const LEG = [
  [0, 0],
  [1.9106, 0],
  [1.9106, 2.0944],
  [1.9106, 4.18879],
];
function tetrapod(mb, lod, rng, x, y, z, s) {
  mb.push()
    .translate(x, y, z)
    .rotateY(rng.next() * 6.28)
    .rotateX(rng.next() * 0.9)
    .rotateZ(rng.next() * 0.9);
  for (const [t, p] of LEG) {
    mb.push().rotateY(p).rotateX(t);
    if (lod) mb.cyl(0, 0, 0, 0.62 * s, 1.75 * s, 3, { r1: 0.3 * s, cap: false });
    else {
      mb.cyl(0, 0.12 * s, 0, 0.6 * s, 1.5 * s, 5, { r1: 0.38 * s, cap: false });
      const q = (i) => [Math.cos(i * 1.256637) * 0.38 * s, 1.62 * s, -Math.sin(i * 1.256637) * 0.38 * s];
      mb.quad(q(0), q(1), q(2), q(3)).tri(q(0), q(3), q(4));
    }
    mb.pop();
  }
  mb.pop();
}
const heap = (n) => (mb, lod, rng) => {
  mb.use(0xc6cdd0, M.PLAIN);
  for (let i = 0; i < n; i++)
    tetrapod(
      mb,
      lod,
      rng,
      (i % 2 ? 1.25 : -1.25) + rng.f(-0.2, 0.2),
      i > 1 ? 1.15 : -0.55,
      i > 1 ? -0.9 + rng.f(-0.2, 0.2) : 1.1 + rng.f(-0.3, 0.3),
      1 + rng.f(-0.06, 0.06),
    );
};

// ---------------------------------------------------------------- reeds and grass: bent blades with both sides
function blades(mb, n, h, r, rng, cols, w = 0.07, plume = 0) {
  for (let i = 0; i < n; i++) {
    const a = rng.next() * 6.28,
      d = Math.sqrt(rng.next()) * r,
      x = Math.cos(a) * d,
      z = Math.sin(a) * d,
      H = h * (0.65 + rng.next() * 0.5),
      b = a + rng.f(-0.9, 0.9),
      k = H * rng.f(0.1, 0.3),
      t = rng.next() * PI,
      ux = Math.cos(t) * w,
      uz = Math.sin(t) * w,
      p = [x - ux, -0.15, z - uz],
      q = [x + ux, -0.15, z + uz],
      m0 = [x + Math.cos(b) * k * 0.35 - ux * 0.8, H * 0.6, z + Math.sin(b) * k * 0.35 - uz * 0.8],
      m1 = [m0[0] + ux * 1.6, H * 0.6, m0[2] + uz * 1.6],
      e = [x + Math.cos(b) * k, H, z + Math.sin(b) * k];
    mb.use(cols[i % cols.length], M.LEAVES);
    mb.quad(p, q, m1, m0);
    mb.quad(q, p, m0, m1);
    mb.tri(m0, m1, e);
    mb.tri(m1, m0, e);
    if (plume && i % plume === 0) {
      mb.use(0xe9d9b4, M.LEAVES).cyl(e[0], H - 0.12, e[2], 0.05, 0.42, 4, { r1: 0.015, cap: false });
    }
  }
}
const reed = (n, h, r) =>
  B(
    (mb, lod, rng) => {
      if (lod) {
        for (let i = 0; i < 5; i++) {
          const a = i * 1.26 + rng.next(),
            x = Math.cos(a) * r * 0.55,
            z = Math.sin(a) * r * 0.55;
          mb.use(i % 2 ? 0x9cc26a : 0x86b55e, M.LEAVES).cyl(x, -0.15, z, r * 0.42, h * rng.f(0.7, 1), 4, {
            r1: 0.04,
            cap: false,
          });
        }
        return;
      }
      blades(mb, n, h, r, rng, [0x9cc26a, 0x86b55e, 0xb3cd78, 0x7aa957], 0.06, 6);
    },
    { maxLod: 1 },
  );

// ---------------------------------------------------------------- quay
function bollard(mb, lod) {
  mb.use(IRON);
  if (lod) {
    mb.cbox(0, 0, 0, 0.42, 0.5, 0.42);
    return;
  }
  mb.cyl(0, 0, 0, 0.3, 0.07, 12)
    .cyl(0, 0.07, 0, 0.19, 0.34, 12, { r1: 0.16, cap: false })
    .cyl(0, 0.38, 0, 0.17, 0.1, 12, { r1: 0.29, cap: false })
    .cyl(0, 0.48, 0, 0.29, 0.07, 12, { r1: 0.2 });
}
function fender(mb, lod) {
  mb.use(RUBBER);
  if (lod) {
    mb.box(-0.8, -2, 0.12, 0.8, -0.35, 0.75, 'xXyYZ');
    return;
  }
  for (const y of [-0.75, -1.65]) {
    mb.push()
      .translate(0, y, 0.1)
      .rotateX(PI / 2)
      .cyl(0, 0, 0, 0.36, 0.5, 10, { r1: 0.26, cap: false })
      .pop();
  }
  mb.use(0x3f4a66).box(-0.75, -2.15, 0.6, 0.75, -0.3, 0.74, 'xXyYzZ');
  mb.use(0xe8ecef).box(-0.68, -2.05, 0.74, 0.68, -0.4, 0.78, 'xXyYZ');
  mb.use(STEEL);
  for (const x of [-0.6, 0.6]) mb.beam([x, -0.06, 0.12], [x, -0.42, 0.62], 0.05, 0.05);
}
const tyres = (mb, lod) => {
  mb.use(RUBBER);
  if (lod) {
    mb.cbox(0, -1.35, 0.24, 0.9, 0.9, 0.2, 'xXyYZ');
    return;
  }
  mb.push()
    .translate(0, -0.95, 0.11)
    .rotateX(PI / 2);
  for (const [r0, r1, h0, h1] of [
    [0.46, 0.5, 0, 0.12],
    [0.5, 0.42, 0.12, 0.26],
  ])
    mb.cyl(0, h0, 0, r0, h1 - h0, 12, { r1, cap: false });
  mb.pop();
  const N = 12;
  for (let i = 0; i < N; i++) {
    const a = (i / N) * 2 * PI,
      b = ((i + 1) / N) * 2 * PI,
      p = (t, r, z) => [Math.sin(t) * r, -0.95 + Math.cos(t) * r, z];
    mb.quad(p(b, 0.22, 0.33), p(b, 0.42, 0.37), p(a, 0.42, 0.37), p(a, 0.22, 0.33));
  }
  mb.use(STEEL).beam([0, -0.02, 0.13], [0, -0.5, 0.2], 0.035, 0.035);
};
function ladder(mb, lod) {
  if (lod) return;
  mb.use(YELLOW);
  for (const x of [-0.24, 0.24]) {
    mb.beam([x, 0.16, 0.26], [x, -3.6, 0.26], 0.05, 0.05);
    mb.beam([x, 0.16, 0.24], [x, 0.16, -0.32], 0.05, 0.05);
  }
  mb.use(STEEL);
  for (let y = -3.4; y < 0; y += 0.32) mb.beam([-0.22, y, 0.26], [0.22, y, 0.26], 0.03, 0.03, false);
}
const post = (hex, h) => (mb, lod) => {
  mb.use(hex, M.WOOD).cyl(0, -4, 0, 0.17, 4 + h, lod ? 5 : 8, { r1: 0.15, cap: false });
  mb.use(lod ? hex : 0xe2ddd0).cyl(0, h, 0, 0.19, 0.12, lod ? 5 : 8, { r1: 0.08, capBottom: !lod });
  if (!lod) mb.use(0xe2d8c8).cyl(0, h - 0.55, 0, 0.19, 0.12, 8, { cap: true, capBottom: true });
};
function ring(mb, y, z, r = 0.34) {
  for (let i = 0; i < 10; i++) {
    const a = (i * PI) / 5,
      b = a + PI / 5,
      q = r * 0.55,
      p = (t, k, w) => [Math.sin(t) * k, y + Math.cos(t) * k, z + w];
    mb.use(i % 5 < 2 ? WHITE : ORANGE);
    mb.quad(p(b, q, 0.1), p(b, r, 0.1), p(a, r, 0.1), p(a, q, 0.1));
    mb.quad(p(b, r, 0.1), p(b, r, 0), p(a, r, 0), p(a, r, 0.1));
  }
}
function lifebuoy(mb, lod) {
  if (lod) return;
  mb.use(WHITE).cbox(0, 0, 0, 0.08, 1.85, 0.08, 'xXYzZ');
  mb.use(RED).cbox(0, 0.72, 0.05, 0.86, 0.96, 0.06, 'xXyYzZ');
  ring(mb, 1.2, 0.09);
  mb.push().rotateY(PI);
  ring(mb, 1.2, 0);
  mb.pop();
}
function pipe(mb, lod) {
  if (lod) return;
  mb.use(0x9aa5ae, M.CONCRETE)
    .push()
    .translate(0, 0, 0)
    .rotateX(PI / 2)
    .cyl(0, 0.02, 0, 0.36, 0.34, 12, { r1: 0.36, cap: false })
    .pop();
  mb.use(0x5b687c)
    .push()
    .translate(0, 0, 0.12)
    .rotateX(PI / 2)
    .cyl(0, 0, 0, 0.3, 0.02, 12)
    .pop();
  const N = 12;
  mb.use(0xb7c0c6, M.CONCRETE);
  for (let i = 0; i < N; i++) {
    const a = (i / N) * 2 * PI,
      b = ((i + 1) / N) * 2 * PI,
      p = (t, r, z) => [Math.sin(t) * r, Math.cos(t) * r, z];
    mb.quad(p(b, 0.27, 0.36), p(b, 0.36, 0.36), p(a, 0.36, 0.36), p(a, 0.27, 0.36));
    mb.quad(p(a, 0.27, 0.36), p(a, 0.27, 0.14), p(b, 0.27, 0.14), p(b, 0.27, 0.36));
  }
}
function vine(mb, lod, rng) {
  if (lod) return;
  for (let i = 0; i < 7; i++) {
    const x = -1.75 + i * 0.58 + rng.f(-0.25, 0.25),
      l = rng.f(0.5, 2.4) * (1 - Math.abs(x) / 2.6),
      u = i * 0.021;
    mb.use([0x6fb45c, 0x8cc66e, 0x5ba35a][i % 3], M.LEAVES);
    const z = 0.12 + rng.next() * 0.14,
      w = rng.f(0.18, 0.34);
    mb.cyl(x, -l, z, 0, l * 0.6, 5, { r1: w, cap: false }).cyl(x, -l * 0.4, z, w, l * 0.4 + 0.16 + u, 5, {
      r1: 0,
      cap: false,
    });
  }
}
// ---------------------------------------------------------------- signs, beach
function danger(mb, lod) {
  if (lod) return;
  mb.use(STEEL).cbox(0, -0.1, 0, 0.07, 2, 0.07, 'xXzZ');
  mb.use(WHITE).cbox(0, 1.02, 0.065, 0.62, 0.86, 0.04, 'xXyYzZ');
  mb.use(RED).cbox(0, 1.6, 0.1, 0.56, 0.22, 0.03, 'xXyYZ');
  mb.use(YELLOW);
  mb.tri([-0.2, 1.22, 0.108], [0.2, 1.22, 0.108], [0, 1.55, 0.108]);
  mb.use(IRON).cbox(0, 1.08, 0.095, 0.46, 0.05, 0.02, 'xXyYZ').cbox(0, 1.3, 0.13, 0.04, 0.14, 0.012, 'xXyYZ');
}
function mark(mb, lod) {
  const C = [0x3f7fd0, WHITE, YELLOW, WHITE, ORANGE, WHITE, RED, WHITE];
  if (lod) {
    mb.use(WHITE).cbox(0, -0.2, 0, 0.3, 4.2, 0.3);
    return;
  }
  for (let i = 0; i < 8; i++)
    mb.use(C[i]).cbox(0, i ? i * 0.5 : -0.3, 0, 0.26, i ? 0.5 : 0.8, 0.26, i === 7 ? 'xXYzZ' : 'xXzZ');
  mb.use(0x46597a).cbox(0, 3.0, 0.16, 0.7, 0.42, 0.05, 'xXyYZz');
  mb.use(WHITE).cbox(0, 3.17, 0.2, 0.5, 0.07, 0.025, 'xXyYZ');
}
function guard(mb, lod) {
  const c = 0xf0803c;
  mb.use(WHITE);
  for (const x of [-0.85, 0.85])
    for (const z of [-0.8, 0.8]) mb.beam([x * 1.25, -0.4, z * 1.25], [x, 2.3, z], 0.13, 0.13, false);
  mb.use(WOOD, M.WOOD).cbox(0, 2.28, 0.15, 2.3, 0.14, 2.6, 'xXyYzZ');
  mb.use(c)
    .box(-0.95, 2.42, -0.95, 0.95, 4.3, 0.45, lod ? 'xXz' : 'z')
    .use(WHITE)
    .box(-1.35, 4.3, -1.3, 1.35, 4.42, 1.1, 'xXyYzZ');
  if (lod) return;
  mb.use(c);
  for (const s of [-1, 1]) {
    mb.box(s * 0.95 - 0.03, 2.42, -0.93, s * 0.95 + 0.03, 3.2, 0.45, 'xXYZ');
    mb.box(s * 0.9 - 0.05, 3.2, 0.33, s * 0.9 + 0.05, 4.3, 0.43, 'xXzZ');
  }
  mb.use(WHITE);
  for (let i = 0; i < 7; i++) mb.cbox(0, 0.2 + i * 0.31, 1.55 - i * 0.02, 0.7, 0.05, 0.09, 'xXyYzZ');
  for (const x of [-0.38, 0.38]) mb.beam([x, -0.2, 1.62], [x, 2.7, 1.44], 0.06, 0.06);
  mb.use(STEEL).cyl(1.1, 4.42, -1.05, 0.03, 1.5, 6);
  mb.use(RED)
    .box(0.3, 5.35, -1.065, 1.06, 5.62, -1.035, 'xyYzZ')
    .use(YELLOW)
    .box(0.3, 5.62, -1.065, 1.06, 5.88, -1.035, 'xYzZ');
  mb.push().translate(0, 0, -1).rotateY(PI);
  ring(mb, 3.4, 0);
  mb.pop();
}
const HUTS = [0xf2a9a0, 0x9cc7ea, 0xf6d98a, 0xa9d8b8, 0xd8b8e4, 0xf4efe4];
const hut = B(
  (mb, lod) => {
    mb.use(WOOD2, M.WOOD).box(-1.5, -0.8, -1.7, 1.5, 0.25, 2.0, lod ? 'xXYzZ' : 'xXYzZ');
    mb.color(0xffffff, 255).mat(M.WOOD);
    mb.box(-1.3, 0.25, -1.5, 1.3, 2.35, 1.1, 'xXzZ');
    mb.gable(-1.3, -1.5, 1.3, 1.1, 2.35, 0.75, {
      axis: 'z',
      over: 0.25,
      th: 0.09,
      gableHex: 0xffffff,
      gableMat: M.WOOD,
    });
    if (lod) return;
    mb.use(WHITE)
      .box(-0.55, 0.25, 1.1, 0.55, 2.15, 1.16, 'xXYZ')
      .use(0x7fa3c8)
      .box(-0.45, 0.3, 1.16, -0.03, 2.05, 1.2, 'xXyYZ')
      .box(0.03, 0.3, 1.16, 0.45, 2.05, 1.2, 'xXyYZ');
    mb.use(WOOD, M.WOOD);
    mb.cbox(0, -0.4, 2.3, 1.2, 0.42, 0.6, 'xXYZ');
  },
  { tint: HUTS, maxLod: 1 },
);
const PAR = [
  [0xe5604e, WHITE],
  [0x4f9ad8, WHITE],
  [0xf2c33c, WHITE],
  [0x57b89a, 0xf6f0e0],
  [0xf29ab4, WHITE],
];
const parasol = (k) =>
  B((mb, lod, rng) => {
    const [a, b] = PAR[k];
    mb.use(WHITE).cyl(0, -0.3, 0, 0.03, 2.4, 5, { cap: false });
    const N = lod ? 6 : 12,
      R = 1.25;
    for (let i = 0; i < N; i++) {
      const t = (i / N) * 2 * PI,
        u = ((i + 1) / N) * 2 * PI,
        p = [Math.cos(t) * R, 1.72, -Math.sin(t) * R],
        q = [Math.cos(u) * R, 1.72, -Math.sin(u) * R];
      mb.use(i % 2 ? a : b);
      mb.tri(p, q, [0, 2.18, 0]);
      mb.tri(q, p, [0, 2.12, 0]);
    }
    if (lod) return;
    mb.use(b).cbox(1.1, -0.1, 0.5, 0.95, 0.14, 1.95);
    mb.use(a).cbox(1.1, 0.04, 0.5, 0.8, 0.03, 0.25, 'xXYzZ');
    mb.use(a).cbox(-1.0, -0.1, 0.4, 0.95, 0.14, 1.95);
    if (rng.chance(0.6)) mb.use(0x7fbde8).cbox(0.3, 0, -0.6, 0.5, 0.36, 0.34);
  });
function shower(mb, lod) {
  mb.use(0xd6d3cb, M.PAVING).box(-1.4, -0.6, -1.2, 1.4, 0.1, 1.2, 'xXYzZ');
  if (lod) {
    mb.use(STEEL).cbox(0, 0.1, 0, 0.2, 2.3, 0.2);
    return;
  }
  mb.use(0x9cc7ea, M.TILE_SMALL).box(-1.1, 0.1, -0.12, 1.1, 1.25, 0.12, 'xXYzZ');
  for (const x of [-0.75, 0, 0.75])
    for (const s of [-1, 1]) {
      mb.use(STEEL)
        .beam([x, 1.25, 0.05 * s], [x, 2.3, 0.05 * s], 0.05, 0.05, false)
        .beam([x, 2.3, 0], [x, 2.3, 0.5 * s], 0.05, 0.05);
      mb.cyl(x, 2.18, 0.48 * s, 0.09, 0.09, 8, { r1: 0.04, capBottom: true });
    }
}
function pool(mb, lod, rng) {
  const N = lod ? 7 : 12,
    R = [],
    r = 1.7;
  for (let i = 0; i < N; i++) R.push(rng.f(0.75, 1.15));
  const p = (i, k, y) => {
    const a = (i / N) * 2 * PI;
    return [Math.cos(a) * r * k * R[i % N], y, -Math.sin(a) * r * k * R[i % N]];
  };
  for (let i = 0; i < N; i++) {
    mb.use(i % 2 ? 0xb4babd : 0xa6b0b2, M.PLAIN).quad(
      p(i, 1.55, -0.9),
      p(i + 1, 1.55, -0.9),
      p(i + 1, 1, 0.3),
      p(i, 1, 0.3),
    );
    mb.use(0x8fa39c).quad(p(i, 1, 0.3), p(i + 1, 1, 0.3), p(i + 1, 0.72, 0.02), p(i, 0.72, 0.02));
    mb.use(0x7fd0e8, M.WATER_STILL).tri([0, 0.1, 0], p(i, 0.8, 0.1), p(i + 1, 0.8, 0.1));
  }
}
function telescope(mb, lod) {
  if (lod) return;
  mb.use(0x46597a).cyl(0, 0, 0, 0.2, 0.08, 10).cyl(0, 0.08, 0, 0.07, 1.1, 8, { cap: false });
  mb.use(STEEL).cbox(0, 1.18, 0, 0.34, 0.26, 0.5, 'xXyYzZ');
  mb.use(IRON);
  for (const x of [-0.09, 0.09])
    mb.push()
      .translate(x, 1.32, 0.25)
      .rotateX(PI / 2)
      .cyl(0, 0, 0, 0.065, 0.16, 8)
      .pop();
}
function catchBoxes(mb, lod, rng) {
  const C = [0x4f9ad8, 0xf0b43c, 0xe9e3d4, 0x57b89a];
  for (let x = 0; x < 4; x++) {
    const n = 1 + ((rng.next() * 4) | 0);
    if (lod) {
      mb.use(C[x]).cbox(-1.2 + x * 0.8, 0, 0, 0.7, n * 0.3, 0.46);
      continue;
    }
    for (let i = 0; i < n; i++)
      mb.use(C[(x + i) % 4]).cbox(-1.2 + x * 0.8, i * 0.3, rng.f(-0.03, 0.03), 0.7, 0.27, 0.46, i ? 'xXyYzZ' : 'xXYzZ');
  }
  if (lod) return;
  mb.use(0x57b89a, M.MESH).sphere(2.2, 0.05, 0, 0.75, 9, 4, { half: true, sy: 0.7 });
  mb.use(ORANGE);
  for (let i = 0; i < 4; i++) mb.sphere(1.8 + i * 0.27, 0.5 + (i % 2) * 0.08, 0.2, 0.12, 6, 4);
}
function goal(mb, lod) {
  mb.use(WHITE);
  const w = 3.66,
    h = 2.44;
  for (const x of [-w, w]) {
    mb.beam([x, -0.2, 0], [x, h, 0], 0.12, 0.12);
    if (!lod) mb.beam([x * 1.012, h - 0.05, 0], [x * 1.012, 0, -1.72], 0.06, 0.06, false);
  }
  mb.beam([-w - 0.06, h, 0], [w + 0.06, h, 0], 0.12, 0.12);
  if (!lod)
    mb.use(0xe9eef0, M.MESH)
      .quad([-w + 0.08, 0, -1.6], [w - 0.08, 0, -1.6], [w - 0.08, h - 0.1, -0.08], [-w + 0.08, h - 0.1, -0.08])
      .quad([w - 0.08, 0, -1.6], [-w + 0.08, 0, -1.6], [-w + 0.08, h - 0.1, -0.08], [w - 0.08, h - 0.1, -0.08]);
}
function backstop(mb, lod) {
  const P = [
      [-9, 4.5],
      [-5, -2],
      [5, -2],
      [9, 4.5],
    ],
    h = 6;
  mb.use(0x6f9a86);
  for (const [x, z] of P) mb.beam([x, -0.4, z], [x, h, z], 0.14, 0.14);
  for (let i = 0; i < 3; i++) {
    const [a, b] = P[i],
      [c, d] = P[i + 1];
    mb.use(0x6f9a86).beam([a, h - 0.05, b], [c, h - 0.05, d], 0.1, 0.1, false);
    mb.use(0x7faa94, M.MESH)
      .quad([a, 0, b], [c, 0, d], [c, h - 0.1, d], [a, h - 0.1, b])
      .quad([c, 0, d], [a, 0, b], [a, h - 0.1, b], [c, h - 0.1, d]);
  }
  if (lod) return;
  mb.use(0x4f8a6a, M.CORRUGATED);
  for (const s of [-1, 1]) {
    mb.box(s * 11 - 0.6 + (s > 0 ? 0 : -2.4), -0.3, 6, s * 11 + 0.6 + (s > 0 ? 2.4 : 0), 2.2, 6.1, 'xXYzZ');
    mb.use(WOOD, M.WOOD).cbox(s * 12.2, 0, 7, 2.6, 0.42, 0.4);
    mb.use(0x4f8a6a, M.CORRUGATED);
  }
}

// ---------------------------------------------------------------- port: level luffing crane (gauge 10.5 m across the quay, jib along the quay), cargo
function crane(mb, lod, dir) {
  const S = 0xffffff,
    DK = 0x55606e,
    L = 4.2,
    G = 5.25,
    t = lod ? 0.9 : 0.75;
  if (lod === 2) {
    mb.use(S);
    for (const z of [-G, G]) mb.beam([0, 0, z * 0.95], [0, 10, z * 0.6], 1.6, 1.6, false);
    mb.box(Math.min(-5 * dir, 2.4 * dir), 9.8, -2, Math.max(-5 * dir, 2.4 * dir), 14.4, 2, 'xXYzZ').beam(
      [2 * dir, 12.2, 0],
      [14.6 * dir, 34.5, 0],
      1.1,
      1.1,
      false,
    );
    return;
  }
  if (lod < 2)
    for (const x of [-L, L])
      for (const z of [-G, G]) {
        mb.use(DK).cbox(x, 0.06, z, 2.6, 0.62, 0.6, 'xXYzZ');
        if (!lod)
          for (const k of [-0.8, 0, 0.8])
            mb.use(0x7c8794).cbox(x + k, 0.06, z + (z > 0 ? 0.33 : -0.33), 0.52, 0.5, 0.06, z > 0 ? 'xXyYZ' : 'xXyYz');
      }
  mb.use(S);
  for (const x of [-L, L]) for (const z of [-G, G]) mb.beam([x, 0.6, z], [x * 0.72, 9.2, z * 0.62], t, t, false);
  for (const z of [-G, G]) mb.beam([-L * 0.9, 2.9, z * 0.9], [L * 0.9, 2.9, z * 0.9], 0.5, 0.5, false);
  mb.box(-3.5, 9, -3.75, 3.5, 9.9, 3.75, 'xXyYzZ');
  mb.use(DK).cyl(0, 9.9, 0, 1.7, 1, lod ? 6 : 14, { cap: false });
  mb.push().rotateY(dir > 0 ? Math.PI / 2 : -Math.PI / 2); // the upper part looks along +z of its own frame
  mb.use(S).box(-2.1, 10.9, -5.2, 2.1, 11.4, 2.6, 'xXyYzZ');
  mb.use(0xe9edf0, M.CORRUGATED).box(-1.95, 11.4, -5, 1.95, 14.4, 0.2, 'xXYzZ');
  const foot = [0, 12.2, 2.2],
    tip = [0, 34.5, 14.6],
    mast = [0, 21, -1.6];
  mb.use(S);
  for (const x of [-1.5, 1.5]) {
    mb.beam([x, 11.4, 1.6], [x * 0.4, mast[1], mast[2]], 0.42, 0.42, false);
    mb.beam([x, 14.3, -4.6], [x * 0.4, mast[1], mast[2]], 0.32, 0.32, false);
  }
  if (lod) mb.beam(foot, tip, 0.95, 0.95, false);
  else {
    for (const x of [-0.8, 0.8])
      for (const h of [0, 1.15])
        mb.beam(
          [x, foot[1] + h * 0.5, foot[2] - h * 0.87],
          [x * 0.35, tip[1] + h * 0.25, tip[2] - h * 0.4],
          0.2,
          0.2,
          false,
        );
    for (let i = 1; i < 12; i++) {
      const f = i / 12,
        y = foot[1] + (tip[1] - foot[1]) * f,
        z = foot[2] + (tip[2] - foot[2]) * f,
        w = 0.8 - 0.52 * f,
        k = 1 - 0.65 * f,
        s = i % 2 ? 1 : -1;
      mb.beam([-w * s, y, z], [w * s, y + 0.9, z + 0.5], 0.1, 0.1, false);
      mb.beam([w * s, y + 0.55 * k, z - 0.95 * k], [-w * s, y + 0.9 + 0.55 * k, z + 0.5 - 0.95 * k], 0.1, 0.1, false);
      for (const e of [-w, w]) mb.beam([e, y, z], [e, y + 0.55 * k, z - 0.95 * k], 0.09, 0.09, false);
    }
  }
  if (lod < 2) {
    mb.use(DK).beam(
      mast,
      [0, foot[1] + (tip[1] - foot[1]) * 0.66, foot[2] + (tip[2] - foot[2]) * 0.66 - 0.5],
      0.13,
      0.13,
      false,
    );
    mb.beam([tip[0], tip[1], tip[2]], [0, 16.4, tip[2]], 0.08, 0.08, false);
    mb.use(0xf2c33c).cbox(0, 15.2, tip[2], 0.8, 1.2, 0.5);
    mb.use(0x9fd8f0, M.GLASS).box(2.15, 11.6, 0.6, 3.5, 13.4, 2.4, 'xXzZ');
    mb.use(S).box(2.05, 13.4, 0.5, 3.6, 13.62, 2.5, 'xXyYzZ').box(2.05, 11.35, 0.5, 3.6, 11.6, 2.5, 'xXyYzZ');
  }
  if (!lod) {
    mb.use(DK).box(-1.7, 10.95, -6.4, 1.7, 13, -5.24, 'xXyYzZ');
    mb.use(S);
    for (let y = 1.2; y < 9; y += 0.5)
      mb.beam([L * 0.98 - y * 0.12, y, -G + y * 0.2 + 0.7], [L * 0.98 - y * 0.12, y, -G + y * 0.2 + 1.25], 0.05, 0.05);
    mb.use(0xff6a55, M.EMISSIVE, 120).sphere(0, tip[1] + 0.45, tip[2], 0.22, 6, 4);
  }
  mb.pop();
}
const CARGO = [0xd9694f, 0x4f8fc9, 0x57a98a, 0xe3a94a, 0x8a9fb4, 0xe9e4da, 0xb56a86, 0x6f7fc0];
function box40(mb, lod, y, z = 0) {
  mb.use(0xffffff, M.CORRUGATED).cbox(0, y, z, 12.19, 2.56, 2.44, y ? 'xXYzZ' : 'xXYzZ');
  if (lod) return;
  mb.use(0xffffff);
  for (const x of [-6.02, 6.02]) for (const s of [-1.13, 1.13]) mb.cbox(x, y + 0.02, z + s, 0.24, 2.5, 0.26, 'xXzZ');
  mb.use(0xdfe4e8);
  for (const s of [-0.75, -0.3, 0.3, 0.75]) mb.cbox(6.13, y + 0.2, z + s, 0.05, 2.1, 0.05, 'XzZ');
}
const boxes = (n) => (mb, lod) => {
  for (let i = 0; i < n; i++) for (const z of n > 1 ? [-1.32, 1.32] : [0]) box40(mb, lod, i * 2.6, z);
};
function coils(mb, lod) {
  const N = lod ? 7 : 14;
  for (let i = 0; i < 6; i++) {
    mb.use(i % 3 === 1 ? 0xa9b7c4 : 0xc3cdd6, M.PLAIN)
      .push()
      .translate(-5 + i * 1.95, 0.88, -0.75)
      .rotateX(PI / 2)
      .cyl(0, 0, 0, 0.88, 1.5, N, { cap: true, capBottom: true })
      .pop();
    if (!lod) {
      mb.use(0x55606e)
        .push()
        .translate(-5 + i * 1.95, 0.88, -0.78)
        .rotateX(PI / 2)
        .cyl(0, 0, 0, 0.36, 1.56, 10, { capBottom: true })
        .pop();
      mb.use(WOOD2, M.WOOD).cbox(-5 + i * 1.95 + 0.72, 0, 0, 0.3, 0.3, 1.9, 'xXYzZ');
    }
  }
}
function timber(mb, lod) {
  for (let i = 0; i < 4; i++)
    for (let j = 0; j < (i % 3 ? 2 : 3); j++) {
      const x = -4.6 + i * 3.1,
        y = 0.14 + j * 1.02;
      mb.use([0xd9ad74, 0xe3be8a, 0xcf9f68][(i + j) % 3], M.WOOD).cbox(x, y, 0, 2.7, 0.88, 1.9 - j * 0.06, 'xXYzZ');
      if (!lod) {
        mb.use(WOOD2, M.WOOD);
        for (const z of [-0.7, 0.7]) mb.cbox(x, y - 0.14, z, 2.5, 0.16, 0.1, 'xXzZ');
        mb.use(0x55606e);
        for (const u of [-0.8, 0.8]) mb.cbox(x + u, y + 0.02, 0, 0.05, 0.89, 1.95 - j * 0.06, 'xXYzZ');
      }
    }
}
function bags(mb, lod, rng) {
  for (let i = 0; i < 8; i++)
    for (let k = 0; k < 2; k++)
      for (let j = 0; j < (rng.next() < 0.5 ? 1 : 2); j++) {
        const x = -4.6 + i * 1.3,
          z = k ? 0.66 : -0.66,
          y = j * 1.06;
        mb.use(j ? 0xf4f3ee : 0xe6e9ea, M.PLAIN).cbox(x, y, z, 1.12, 1.02, 1.12, 'xXYzZ');
        if (!lod) {
          mb.use(0x4f8fc9).cbox(x, y + 0.42, z, 1.16, 0.2, 1.16, 'xXYzZ');
        }
      }
}
function mast(mb, lod) {
  mb.use(0xb9c3cb).cyl(0, -0.4, 0, 0.42, 22.4, lod ? 5 : 8, { r1: 0.2, cap: false });
  mb.use(0xe4e6e4, M.CONCRETE).cbox(0, -0.4, 0, 1.5, 0.95, 1.5, 'xXYzZ');
  mb.use(0x7c8794).cyl(0, 21.6, 0, 1.25, 0.3, lod ? 6 : 12, { capBottom: true });
  for (let i = 0; i < (lod ? 3 : 6); i++) {
    const a = (i / (lod ? 3 : 6)) * 6.2832;
    mb.use(0xfff1cf, M.EMISSIVE, 220).cbox(Math.cos(a) * 1.45, 21.35, Math.sin(a) * 1.45, 0.55, 0.42, 0.55);
  }
}

/** Small cherry tree of the terraces: many stand in a row on both banks, so it has a third of the triangles of the street trees. */
function cherry(mb, lod, rng) {
  const L = [[0.1, 3.5, 0, 1.5, 0.78]];
  const a0 = rng.f(0, 6.28);
  for (let i = 0; i < 5; i++) {
    const a = a0 + (i + rng.f(-0.15, 0.15)) * 1.2566,
      d = rng.f(1.2, 1.5);
    L.push([Math.cos(a) * d, rng.f(2.75, 3.2), Math.sin(a) * d, rng.f(0.92, 1.18), 0.68]);
  }
  const bark = 0xa28f86;
  if (lod === 2) {
    mb.use(0xffffff, M.LEAVES).sphere(0, 3.3, 0, 2.2, 5, 3, { sy: 0.6 });
    return;
  }
  mb.use(bark, M.WOOD).cyl(0, -0.4, 0, 0.17, 1.9, lod ? 4 : 7, { r1: 0.12, cap: false });
  if (!lod)
    for (let i = 0; i < 6; i++)
      mb.use(bark, M.WOOD).beam([0, 1.35, 0], [L[i][0] * 0.8, L[i][1] - 0.2, L[i][2] * 0.8], 0.1, 0.1, false);
  if (lod) {
    mb.use(0xf0cbd8, M.LEAVES).sphere(0, 2.95, 0, 2.15, 6, 3, { sy: 0.4 });
    mb.use(0xffffff, M.LEAVES).sphere(0.1, 3.6, 0, 1.6, 6, 3, { sy: 0.7 });
    return;
  }
  L.forEach(([x, y, z, r, sy], i) => {
    mb.use(i ? (i % 2 ? 0xf3dbe3 : 0xfaebf0) : 0xfff3f7, M.LEAVES).sphere(x, y, z, r, i ? 7 : 8, i ? 4 : 5, { sy });
  });
}

export const props = {
  wf_sakura: B(cherry, { maxLod: 2, tint: [0xfcd6e2, 0xf9c4d5, 0xfde0e9, 0xfaccdb, 0xfeeff3] }),
  wf_crane_a: B((mb, lod) => crane(mb, lod, 1), {
    maxLod: 2,
    tint: [0xf0a04a, 0x5f9fd8, 0xe06a5a, 0xf2ca5c, 0x66b39c],
  }),
  wf_crane_b: B((mb, lod) => crane(mb, lod, -1), {
    maxLod: 2,
    tint: [0x5f9fd8, 0xf2ca5c, 0x66b39c, 0xf0a04a, 0xe06a5a],
  }),
  wf_box1: B(boxes(1), { tint: CARGO }),
  wf_box2: B(boxes(2), { tint: CARGO }),
  wf_box3: B(boxes(3), { tint: CARGO }),
  wf_coils: B(coils),
  wf_timber: B(timber),
  wf_bags: B(bags),
  wf_mast: B(mast),
  wf_rock_a: B(rocks(4, 1.0, 1.7), { maxLod: 1 }),
  wf_rock_b: B(rocks(3, 1.5, 2.1), { maxLod: 1 }),
  wf_rock_c: B(rocks(5, 0.62, 1.5), { maxLod: 1 }),
  wf_rock_big: B(rocks(3, 2.7, 3.2), { maxLod: 2 }),
  wf_tetra: B(heap(4), { maxLod: 1 }),
  wf_tetra_b: B(heap(3), { maxLod: 1 }),
  wf_reed_a: reed(26, 2.1, 1.0),
  wf_reed_b: reed(30, 1.6, 1.25),
  wf_tussock: B(
    (mb, lod, rng) => {
      if (lod) return;
      blades(mb, 14, 0.75, 0.5, rng, [0xa6d27c, 0x8cc66e, 0xb9d78a], 0.05);
    },
    { maxLod: 0 },
  ),
  wf_pool: B(pool, { maxLod: 1 }),
  wf_bollard: B(bollard, { maxLod: 1 }),
  wf_fender: B(fender, { maxLod: 1 }),
  wf_tyre: B(tyres, { maxLod: 1 }),
  wf_ladder: B(ladder, { maxLod: 0 }),
  wf_post: B(post(WOOD2, 1.5), { maxLod: 1 }),
  wf_post_tall: B(post(0xa9b4bc, 2.6), { maxLod: 1 }),
  wf_lifebuoy: B(lifebuoy, { maxLod: 0 }),
  wf_pipe: B(pipe, { maxLod: 0 }),
  wf_vine: B(vine, { maxLod: 0 }),
  wf_sign: B(danger, { maxLod: 0 }),
  wf_mark: B(mark, { maxLod: 1 }),
  wf_guard: B(guard, { maxLod: 1 }),
  wf_hut: hut,
  wf_shower: B(shower, { maxLod: 1 }),
  wf_telescope: B(telescope, { maxLod: 0 }),
  wf_catch: B(catchBoxes, { maxLod: 1 }),
  wf_goal: B(goal, { maxLod: 1 }),
  wf_backstop: B(backstop, { maxLod: 1 }),
  ...Object.fromEntries(PAR.map((_, k) => ['wf_parasol_' + k, { ...parasol(k), maxLod: 1 }])),
};
