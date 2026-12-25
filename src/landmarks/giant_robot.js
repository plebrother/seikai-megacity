// 机神像 KISHIN: guardian of the bay, an original 24 m rescue machine with a lighthouse staff and a lifebuoy shield, on its launch plaza.
// Built like the real thing would be: a dark inner frame with joints, armour shells hung on it, service gantry behind, ladders and rails for the crew.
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
  ringAt,
  ringSlab,
  loft,
  stairs,
  railing,
  lamp,
  bollardLight,
  bench,
  treeRing,
  parasol,
  person,
  roofUnit,
  letters,
  doors,
  inst,
  gardenTree,
  shrub,
  planter,
  farTrees,
} from './sakaya_crossing.js';
const { sin, cos, PI, hypot, max, min, round, sqrt, abs } = Math;
const W = 0xf5f4ef,
  B = 0x3a7bd5,
  B2 = 0x2f5fae,
  C = 0xf26a55,
  D = 0x59667e,
  D2 = 0x465167,
  CY = 0x7fe6f5,
  S = 0xc9d2da;

const V = {
  sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  add: (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k],
  dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  unit: (a) => {
    const l = hypot(...a);
    return a.map((v) => v / l);
  },
};
/** Frame at p with local y pointing from q to p and local z near fwd. */
function limbFrame(mb, p, q, fwd, fn) {
  const Y = V.unit(V.sub(p, q)),
    Z = V.unit(V.add(fwd, Y, -V.dot(fwd, Y))),
    X = V.cross(Y, Z);
  mb.push()._mul([X[0], Y[0], Z[0], p[0], X[1], Y[1], Z[1], p[1], X[2], Y[2], Z[2], p[2]]);
  fn();
  mb.pop();
  return X;
}
/** Middle joint of a two-bone chain, bent towards pole. */
function knee(a, c, l1, l2, pole) {
  const d = V.sub(c, a),
    L = min(hypot(...d), l1 + l2 - 0.01),
    u = V.unit(d),
    t = (l1 * l1 - l2 * l2 + L * L) / (2 * L),
    h = sqrt(max(0, l1 * l1 - t * t)),
    n = V.unit(V.add(pole, u, -V.dot(pole, u)));
  return V.add(V.add(a, u, t), n, h);
}
const oct = (w, d, c, cx, cz) => [
  [cx - w / 2 + c, cz + d / 2],
  [cx + w / 2 - c, cz + d / 2],
  [cx + w / 2, cz + d / 2 - c],
  [cx + w / 2, cz - d / 2 + c],
  [cx + w / 2 - c, cz - d / 2],
  [cx - w / 2 + c, cz - d / 2],
  [cx - w / 2, cz - d / 2 + c],
  [cx - w / 2, cz + d / 2 - c],
];
const area = (p) =>
  p.reduce((s, a, i) => {
    const b = p[(i + 1) % p.length];
    return s + a[0] * b[1] - b[0] * a[1];
  }, 0);
const inset = (p, k) => {
  const c = p.reduce((s, q) => [s[0] + q[0] / p.length, s[1] + q[1] / p.length], [0, 0]);
  return p.map((q) => {
    const l = hypot(q[0] - c[0], q[1] - c[1]);
    return [q[0] - ((q[0] - c[0]) / l) * k, q[1] - ((q[1] - c[1]) / l) * k];
  });
};

function robot(mb, lod) {
  let sd = 3;
  const small = lod === 0,
    seed = () => mb.setSeed((sd += 37) & 255);
  /** Armour shell: sections [y, width, depth, corner cut, centre x, centre z] from bottom to top, ends softened. */
  const hull = (hex, secs, mat = M.PLAIN) => {
    seed();
    mb.use(hex, mat);
    const R = secs.map(([y, w, d, c, x = 0, z = 0]) => oct(w, d, c, x, z).map((p) => [p[0], y, p[1]]));
    if (small) {
      const e = (s, dy) =>
        oct(s[1] - 0.16, s[2] - 0.16, s[3], s[4] || 0, s[5] || 0).map((p) => [p[0], s[0] + dy, p[1]]);
      R.unshift(e(secs[0], -0.08));
      R.push(e(secs[secs.length - 1], 0.08));
    }
    loft(mb, R);
  };
  const plate = (hex, pts, a, b, bev, map, flip) => {
    seed();
    mb.use(hex);
    let p = area(pts) < 0 ? pts.slice().reverse() : pts;
    if (flip) p = p.slice().reverse();
    const q = small ? inset(p, bev) : p,
      R = small
        ? [
            q.map((v) => map(v, a)),
            p.map((v) => map(v, a + bev)),
            p.map((v) => map(v, b - bev)),
            q.map((v) => map(v, b)),
          ]
        : [p.map((v) => map(v, a)), p.map((v) => map(v, b))];
    loft(mb, R);
  };
  const plateZ = (hex, pts, z0, z1, bev = 0.1) => plate(hex, pts, z0, z1, bev, (v, t) => [v[0], v[1], t], false); // outline [x, y]
  const plateX = (hex, pts, x0, x1, bev = 0.1) => plate(hex, pts, x0, x1, bev, (v, t) => [t, v[1], v[0]], true); // outline [z, y]
  const disc = (hex, x, y, z, r, h, axis, mat = M.PLAIN, p0 = 0, seg = 20, r1 = r) => {
    mb.push().translate(x, y, z);
    if (axis === 'z') mb.rotateX(PI / 2);
    else if (axis === 'x') mb.rotateZ(-PI / 2);
    else if (axis === '-x') mb.rotateZ(PI / 2);
    mb.use(hex, mat, p0).cyl(0, 0, 0, r, h, small ? seg : 8, { r1 });
    mb.pop();
  };
  const ball = (hex, p, r) => {
    seed();
    mb.use(hex).sphere(p[0], p[1], p[2], r, small ? 16 : 7, small ? 10 : 4);
  };
  const vents = (hex, x, y, z, w, n, dy = 0.24) => {
    if (small) {
      mb.use(hex);
      for (let i = 0; i < n; i++)
        mb.box(x - w / 2, y + i * dy, z - 0.2, x + w / 2, y + i * dy + dy * 0.5, z + 0.04, 'xXyYZ');
    }
  };

  // ---- legs. Hips 12.4 up, feet apart, the right one a step forward
  for (const s of [-1, 1]) {
    const hip = [s * 1.75, 12.3, 0],
      ank = [s * 3.25, 2.1, s < 0 ? 1.5 : -0.8],
      kn = knee(hip, ank, 4.5, 6.0, [s * 0.25, 0, 1]),
      toe = [s * 0.24, 0, 1];
    ball(D, hip, 1.05);
    ball(D, kn, 1.0);
    ball(D, ank, 0.85);
    limbFrame(mb, hip, kn, toe, () => {
      mb.use(D).cyl(0, -4.4, 0, 0.8, 4.2, small ? 12 : 6, { cap: false });
      hull(W, [
        [-3.7, 1.95, 2.3, 0.4, 0, 0.05],
        [-2.4, 2.35, 2.9, 0.5, 0, 0.05],
        [-0.9, 2.45, 3.0, 0.6, 0, 0],
      ]);
      plateX(
        B,
        [
          [-0.9, -3.3],
          [0.9, -3.3],
          [1.15, -1.2],
          [0.5, -0.6],
          [-0.9, -0.6],
          [-1.15, -1.4],
        ],
        s > 0 ? 1.1 : -1.42,
        s > 0 ? 1.42 : -1.1,
      );
      if (small) {
        mb.use(C).cbox(0, -2.9, 1.42, 1.1, 0.24, 0.16, 'xXyYZ');
        vents(D2, 0, -1.9, 1.5, 0.9, 3);
      }
    });
    limbFrame(mb, kn, ank, toe, () => {
      // shin with the bow shaped front
      mb.use(D).cyl(0, -5.9, 0, 0.75, 5.8, small ? 12 : 6, { cap: false });
      hull(W, [
        [-5.2, 1.9, 2.3, 0.45, 0, 0],
        [-4.2, 2.35, 2.9, 0.5, 0, -0.05],
        [-2.0, 3.0, 3.7, 0.75, 0, -0.25],
        [-0.75, 2.5, 3.1, 0.65, 0, -0.1],
      ]);
      seed();
      mb.use(B);
      const pr = (y, w, z0, zf) => [
        [-w, y, z0],
        [0, y, zf],
        [w, y, z0],
        [w * 0.8, y, z0 - 0.9],
        [-w * 0.8, y, z0 - 0.9],
      ];
      loft(mb, [pr(-4.6, 0.6, 1.5, 1.95), pr(-2.2, 1.0, 1.78, 2.6), pr(-0.6, 0.75, 1.62, 2.2)]);
      if (small) {
        mb.use(C);
        ringSlab(mb, oct(2.2, 2.68, 0.5, 0, 0), oct(1.7, 2.1, 0.4, 0, 0), -5.0, -4.72, 'otb');
        for (const k of [-1, 1]) {
          mb.use(D2).cyl(k * 0.62, -3.6, -2.0, 0.42, 1.5, 12, { capBottom: true, r1: 0.34 });
          mb.use(0xffc79a, M.EMISSIVE, 50).cyl(k * 0.62, -3.63, -2.0, 0.3, 0.02, 12, { cap: false, capBottom: true });
        }
        mb.use(S);
        for (let i = 0; i < 9; i++) mb.cbox(s * 1.56, -4.2 + i * 0.4, 0.1, 0.12, 0.06, 0.6, 'xXyYzZ');
        vents(D2, 0, -1.5, -2.1, 1.4, 3);
        for (const k of [-1, 1])
          at(mb, k * 1.45, -1.5, -0.5, (k * PI) / 2, () => {
            mb.use(S).cbox(0, 0, 0, 0.7, 0.5, 0.12, 'xXyYZ');
            mb.use(C).cbox(0.5, 0.1, 0, 0.12, 0.3, 0.1, 'xXyYZ');
          });
      }
      hull(W, [
        [-0.5, 1.5, 0.9, 0.3, 0, 0.95],
        [0.2, 1.9, 1.1, 0.4, 0, 1.0],
        [0.95, 1.3, 0.8, 0.3, 0, 0.8],
      ]);
      if (small) mb.use(C).cbox(0, -0.05, 1.5, 0.8, 0.5, 0.14, 'xXyYZ');
    });
    at(mb, ank[0], 0, ank[2], s * 0.24, () => {
      hull(D2, [
        [0.08, 2.6, 5.4, 0.7, 0, 0.55],
        [0.42, 2.6, 5.4, 0.7, 0, 0.55],
      ]);
      hull(C, [
        [0.62, 2.35, 1.9, 0.6, 0, 2.15],
        [1.0, 2.0, 1.6, 0.5, 0, 2.0],
      ]);
      hull(W, [
        [0.58, 2.3, 3.1, 0.4, 0, -0.45],
        [1.35, 2.15, 2.7, 0.5, 0, -0.3],
        [1.9, 1.6, 1.9, 0.4, 0, -0.1],
      ]);
      hull(B, [
        [0.66, 1.6, 0.8, 0.25, 0, -2.0],
        [1.66, 1.3, 0.6, 0.2, 0, -1.75],
      ]);
      if (small) {
        seed();
        hull(W, [
          [1.95, 2.0, 2.2, 0.5],
          [2.75, 2.45, 2.7, 0.6],
        ]);
        mb.use(S);
        for (const k of [-1, 1])
          for (let i = 0; i < 4; i++)
            disc(S, k * 1.12, 0.85, -1.5 + i * 0.6, 0.12, 0.08, k > 0 ? 'x' : '-x', M.PLAIN, 0, 8);
        vents(D2, 0, 0.75, 1.02, 1.2, 2, 0.2);
      }
    });
  }
  // ---- pelvis and skirt
  hull(D, [
    [11.5, 2.6, 2.2, 0.5],
    [12.6, 4.2, 2.6, 0.6],
    [13.4, 3.4, 2.4, 0.5],
  ]);
  hull(W, [
    [11.4, 1.0, 1.0, 0.25, 0, 1.0],
    [12.4, 1.7, 1.3, 0.35, 0, 1.05],
    [13.3, 1.5, 1.0, 0.3, 0, 1.0],
  ]);
  plateZ(
    C,
    [
      [-0.45, 12.1],
      [0.45, 12.1],
      [0.6, 12.9],
      [0, 13.2],
      [-0.6, 12.9],
    ],
    1.6,
    1.85,
    0.06,
  );
  for (const s of [-1, 1]) {
    const mx = (p) => p.map(([x, y]) => [x * s, y]);
    mb.push().translate(0, 13.3, 1.2).rotateX(-0.16).translate(0, -13.3, -1.2);
    plateZ(
      W,
      mx([
        [0.95, 13.4],
        [2.9, 13.4],
        [3.1, 11.6],
        [2.6, 10.4],
        [1.35, 10.6],
        [0.95, 11.6],
      ]),
      1.0,
      1.4,
      0.12,
    );
    if (small) {
      plateZ(
        B,
        mx([
          [1.3, 11.5],
          [2.75, 11.4],
          [2.4, 10.7],
          [1.5, 10.85],
        ]),
        1.3,
        1.52,
        0.06,
      );
      vents(D2, s * 1.95, 12.5, 1.46, 1.0, 2);
    }
    mb.pop();
    plateX(
      B,
      [
        [-1.5, 13.6],
        [1.3, 13.6],
        [1.6, 11.6],
        [0.9, 10.5],
        [-1.1, 10.5],
        [-1.7, 11.6],
      ],
      s > 0 ? 2.95 : -3.4,
      s > 0 ? 3.4 : -2.95,
      0.14,
    );
    if (small)
      at(mb, s * 3.4, 12.2, 0, (s * PI) / 2, () => {
        mb.use(W).cbox(0, 0, 0, 1.2, 0.7, 0.08, 'xXyYZ');
        mb.use(C).cbox(0, -0.9, 0, 1.5, 0.2, 0.08, 'xXyYZ');
      });
    plateZ(
      W,
      mx([
        [0.3, 13.5],
        [2.5, 13.5],
        [2.7, 11.4],
        [0.6, 11.0],
      ]),
      -1.75,
      -1.35,
      0.12,
    );
  }
  // ---- waist rings, belt
  for (let i = 0; i < (small ? 4 : 1); i++)
    hull(
      i % 2 ? D2 : D,
      small
        ? [
            [13.45 + i * 0.48, 3.1 + i * 0.16, 2.3, 0.6],
            [13.77 + i * 0.48, 3.1 + i * 0.16, 2.3, 0.6],
          ]
        : [
            [13.4, 3.1, 2.3, 0.6],
            [15.4, 3.5, 2.3, 0.6],
          ],
    );
  hull(C, [
    [13.9, 1.3, 0.5, 0.2, 0, 1.15],
    [15.0, 1.7, 0.6, 0.2, 0, 1.15],
  ]);
  // ---- chest: a ship's bow between two searchlights
  hull(D, [
    [15.2, 4.2, 2.8, 0.6],
    [17, 6.2, 3.6, 0.8],
    [19.0, 5.6, 3.2, 0.9],
  ]);
  for (const s of [-1, 1]) {
    const mx = (p) => p.map(([x, y]) => [x * s, y]);
    mb.push().rotateY(s * 0.2);
    plateZ(
      B,
      mx([
        [0.5, 15.9],
        [2.9, 16.4],
        [3.5, 17.4],
        [3.4, 18.8],
        [2.4, 19.4],
        [0.5, 19.3],
      ]),
      1.0,
      2.55,
      0.28,
    );
    seed();
    disc(W, s * 2.0, 17.8, 2.4, 0.95, 0.34, 'z', M.PLAIN, 0, 24, 0.86);
    if (small) {
      disc(D2, s * 2.0, 17.8, 2.74, 0.72, 0.03, 'z', M.PLAIN, 0, 24);
    }
    disc(0xfff4cf, s * 2.0, 17.8, 2.77, 0.6, 0.06, 'z', M.EMISSIVE, 110, 24, 0.5);
    glowBall(mb, s * 2.0, 17.8, 3.0, 2.4, 0xfff0c4, 0.5);
    if (small) {
      mb.use(D2)
        .cbox(s * 2.0, 17.1, 2.86, 0.06, 1.4, 0.05)
        .cbox(s * 2.0, 17.77, 2.86, 1.4, 0.06, 0.05);
      vents(D2, s * 1.7, 16.35, 2.55, 1.3, 2, 0.24);
    }
    mb.pop();
    plateZ(
      W,
      mx([
        [1.0, 15.0],
        [2.4, 15.2],
        [3.0, 16.2],
        [0.9, 15.9],
      ]),
      0.7,
      1.9,
      0.18,
    );
    plateX(
      W,
      [
        [-1.6, 15.6],
        [1.2, 15.6],
        [1.6, 17.0],
        [1.2, 18.6],
        [-1.6, 18.6],
      ],
      s > 0 ? 2.7 : -3.3,
      s > 0 ? 3.3 : -2.7,
      0.2,
    );
  }
  seed();
  mb.use(W);
  const bow = (y, w, zb, zf, zr = 0.6) => [
    [-w, y, zb],
    [-w * 0.12, y, zf],
    [w * 0.12, y, zf],
    [w, y, zb],
    [w, y, zr],
    [-w, y, zr],
  ];
  loft(mb, [bow(15.1, 0.5, 1.5, 1.9), bow(16.2, 0.85, 2.3, 3.0), bow(18.0, 1.0, 2.6, 3.7), bow(19.2, 0.9, 1.9, 2.7)]);
  if (small) {
    seed();
    mb.use(C);
    loft(mb, [bow(15.9, 0.8, 2.22, 2.94, 0.9), bow(16.25, 0.93, 2.42, 3.16, 0.9)]);
  }
  hull(W, [
    [19.05, 4.0, 3.2, 0.8, 0, -0.1],
    [19.75, 3.1, 2.7, 0.8, 0, -0.1],
  ]);
  hull(D2, [
    [19.8, 2.4, 2.3, 0.6, 0, -0.05],
    [19.9, 2.4, 2.3, 0.6, 0, -0.05],
  ]);
  // ---- head
  mb.push().translate(0, 19.5, 0.15).scale(1.13);
  mb.use(D).cyl(0, 0, 0, 0.72, 0.9, small ? 14 : 6);
  hull(W, [
    [0.55, 1.35, 1.7, 0.4, 0, 0.2],
    [1.0, 1.85, 2.2, 0.5, 0, 0.2],
    [1.4, 1.95, 2.3, 0.55, 0, 0.15],
  ]);
  hull(
    CY,
    [
      [1.45, 2.0, 2.36, 0.6, 0, 0.16],
      [2.0, 2.12, 2.5, 0.65, 0, 0.14],
    ],
    M.EMISSIVE,
  );
  hull(W, [
    [2.08, 2.5, 2.95, 0.72, 0, 0.12],
    [2.55, 2.5, 2.95, 0.85, 0, 0.05],
    [3.05, 2.0, 2.4, 0.75, 0, -0.05],
    [3.32, 1.2, 1.6, 0.45, 0, -0.1],
  ]);
  plateX(
    C,
    [
      [1.72, 2.2],
      [1.5, 3.0],
      [0.7, 3.75],
      [-1.3, 3.85],
      [-1.75, 3.2],
      [-0.4, 2.9],
    ],
    -0.2,
    0.2,
    0.07,
  );
  for (const s of [-1, 1]) {
    plateX(
      B,
      [
        [-1.0, 0.8],
        [0.7, 0.9],
        [0.95, 1.6],
        [0.6, 2.2],
        [-1.0, 2.2],
      ],
      s > 0 ? 0.92 : -1.24,
      s > 0 ? 1.24 : -0.92,
      0.1,
    );
    disc(C, s * 1.2, 1.75, -0.25, 0.52, 0.3, s > 0 ? 'x' : '-x', M.PLAIN, 0, 18, 0.44);
    if (small) disc(W, s * 1.5, 1.75, -0.25, 0.26, 0.08, s > 0 ? 'x' : '-x', M.PLAIN, 0, 14);
    mb.push()
      .translate(s * 1.42, 1.8, -0.35)
      .rotateZ(-s * 0.2);
    plateX(
      W,
      [
        [0.3, -0.25],
        [0.15, 0.35],
        [-2.1, 2.9],
        [-2.6, 3.0],
        [-1.0, -0.1],
      ],
      -0.12,
      0.12,
      0.05,
    );
    plateX(
      B,
      [
        [-0.2, -0.3],
        [-1.05, -0.2],
        [-2.5, 1.5],
        [-2.9, 1.5],
      ],
      -0.1,
      0.1,
      0.04,
    );
    mb.pop();
    if (small) {
      mb.use(D2)
        .cbox(s * 0.3, 0.62, 1.17, 0.1, 0.62, 0.24, 'xXyYZ')
        .cbox(s * 0.52, 0.72, 1.1, 0.1, 0.5, 0.24, 'xXyYZ');
    }
  }
  if (small) {
    mb.use(D2).cbox(0, 1.66, 1.33, 1.1, 0.07, 0.07, 'xXyYZ');
    disc(D2, -0.4, 1.72, 1.32, 0.27, 0.14, 'z', M.PLAIN, 0, 16);
    disc(0xffffff, -0.4, 1.72, 1.46, 0.18, 0.05, 'z', M.EMISSIVE, 160, 16);
    mb.use(W).cbox(0, 0.62, 1.05, 0.2, 0.62, 0.32, 'xXyYZ');
  }
  mb.pop();
  // ---- backpack: thrusters, folded sails, crane hook
  hull(D, [
    [15.0, 3.6, 1.6, 0.4, 0, -2.4],
    [18.6, 4.0, 1.9, 0.5, 0, -2.5],
  ]);
  hull(W, [
    [16.0, 2.2, 1.1, 0.35, 0, -3.5],
    [19.2, 2.0, 1.2, 0.35, 0, -3.4],
  ]);
  for (const s of [-1, 1]) {
    mb.push()
      .translate(s * 2.3, 16.8, -3.0)
      .rotateZ(-s * 0.26);
    plateX(
      W,
      [
        [0.6, -4.4],
        [0.9, 0.6],
        [-0.4, 6.4],
        [-1.2, 6.6],
        [-1.5, 0.4],
        [-0.6, -4.2],
      ],
      -0.22,
      0.22,
      0.09,
    );
    plateX(
      B,
      [
        [0.4, 1.4],
        [-0.35, 5.6],
        [-1.0, 5.8],
        [-1.15, 1.6],
      ],
      s > 0 ? 0.2 : -0.34,
      s > 0 ? 0.34 : -0.2,
      0.05,
    );
    plateX(
      C,
      [
        [0.55, -3.9],
        [0.7, -2.6],
        [-0.95, -2.4],
        [-0.6, -3.7],
      ],
      s > 0 ? 0.2 : -0.32,
      s > 0 ? 0.32 : -0.2,
      0.05,
    );
    mb.pop();
    seed();
    mb.use(D2).cyl(s * 0.95, 13.9, -2.7, 0.8, 1.3, small ? 16 : 6, { r1: 0.5, capBottom: true });
    if (small)
      mb.use(0xffc79a, M.EMISSIVE, 50).cyl(s * 0.95, 13.86, -2.7, 0.6, 0.02, 16, { cap: false, capBottom: true });
  }
  // ---- arms
  const staff = [-8.1, 0, 3.6],
    hands = { '-1': [staff[0] + 0.55, 13.4, staff[2] - 0.55], 1: [7.7, 11.0, 1.8] };
  for (const s of [-1, 1]) {
    const sh = [s * 4.35, 17.9, 0],
      h = hands[s],
      el = knee(sh, h, 3.9, 3.9, [s * 0.9, -0.2, -0.8]),
      f = s < 0 ? [0.3, 0.2, 1] : [0, 0, 1];
    ball(D, sh, 1.15);
    ball(D, el, 0.82);
    mb.push()
      .translate(sh[0], sh[1], sh[2])
      .rotateZ(s * 0.12);
    hull(W, [
      [-1.9, 2.7, 3.7, 0.7, s * 0.75, 0],
      [-0.4, 3.3, 4.2, 0.9, s * 0.75, 0],
      [1.1, 3.1, 4.0, 1.0, s * 0.6, 0],
      [1.75, 2.1, 2.9, 0.8, s * 0.4, 0],
    ]);
    hull(B, [
      [1.78, 1.9, 2.6, 0.7, s * 0.4, 0],
      [2.05, 1.6, 2.2, 0.6, s * 0.38, 0],
    ]);
    if (small) {
      mb.use(C);
      ringSlab(mb, oct(2.96, 3.94, 0.78, s * 0.75, 0), oct(2.4, 3.3, 0.6, s * 0.75, 0), -1.72, -1.36, 'otb');
      at(mb, s * 2.42, -0.5, 0, (s * PI) / 2, () => letters(mb, '07', 0, 0, 0, 1.15, { t: 0.2, depth: 0.05, hex: B }));
      vents(D2, s * 0.7, 0.1, 2.12, 1.2, 3);
      railing(
        mb,
        [
          [s * 1.1, 2.12, 0.8],
          [s * 1.1, 2.12, -0.8],
          [s * -0.3, 2.12, -0.8],
        ],
        { h: 0.55, hex: 0xf2c33c, t: 0.05, post: 0.8, bars: 1 },
      );
    }
    mb.pop();
    limbFrame(mb, sh, el, f, () => {
      mb.use(D).cyl(0, -3.8, 0, 0.62, 3.6, small ? 12 : 6, { cap: false });
      hull(W, [
        [-3.1, 1.5, 1.7, 0.35],
        [-1.6, 1.75, 1.95, 0.4],
      ]);
    });
    const X = limbFrame(mb, el, h, f, () => {
      mb.use(D).cyl(0, -3.9, 0, 0.55, 3.8, small ? 12 : 6, { cap: false });
      hull(W, [
        [-3.3, 1.6, 1.8, 0.4],
        [-2.3, 2.2, 2.4, 0.5],
        [-0.7, 1.9, 2.2, 0.5],
      ]);
      plateX(
        B,
        [
          [-0.9, -3.0],
          [0.9, -3.0],
          [1.2, -1.6],
          [0.8, 0.5],
          [-0.8, 0.9],
          [-1.2, -1.6],
        ],
        s > 0 ? 1.02 : -1.34,
        s > 0 ? 1.34 : -1.02,
        0.1,
      );
      hull(C, [
        [-3.62, 1.35, 1.5, 0.3],
        [-3.44, 1.35, 1.5, 0.3],
      ]);
      if (small) vents(D2, 0, -1.9, 1.2, 1.0, 3);
      if (s > 0) {
        // hanging hand
        hull(D, [
          [-4.95, 0.75, 1.35, 0.2, 0, 0.05],
          [-3.9, 0.7, 1.15, 0.2, 0, 0.05],
        ]);
        mb.use(D2);
        for (let i = 0; i < 4; i++) {
          const z = 0.55 - i * 0.34;
          mb.beam([0.05, -4.95, z], [0, -5.6, z], 0.3, 0.3).beam([0, -5.6, z], [-0.28, -6.1, z], 0.27, 0.27);
        }
        mb.beam([-0.1, -4.2, 0.7], [-0.25, -4.9, 1.1], 0.32, 0.32).beam(
          [-0.25, -4.9, 1.1],
          [-0.35, -5.4, 1.1],
          0.28,
          0.28,
        );
      }
    });
    if (s > 0) {
      // lifebuoy shield on the outside of the forearm
      const c = V.add([(el[0] + h[0]) / 2, (el[1] + h[1]) / 2, (el[2] + h[2]) / 2], X, 1.95),
        Zs = V.unit([1, 0.12, 0.62]),
        Xs = V.unit(V.cross([0, 1, 0], Zs)),
        Ys = V.cross(Zs, Xs);
      mb.push()._mul([Xs[0], Ys[0], Zs[0], c[0], Xs[1], Ys[1], Zs[1], c[1], Xs[2], Ys[2], Zs[2], c[2]]);
      const n = small ? 8 : 8,
        seg = small ? 5 : 1,
        R = 2.75,
        r = 0.62;
      for (let i = 0; i < n; i++) {
        seed();
        const P = [];
        for (let j = 0; j <= seg; j++) {
          const a = ((i + j / seg) / n) * TAU;
          P.push([cos(a) * R, sin(a) * R, 0]);
        }
        const rows = P.map(([x, y]) => {
          const l = hypot(x, y),
            u = [x / l, y / l];
          return Array.from({ length: small ? 10 : 5 }, (_, k) => {
            const b = -(k / (small ? 10 : 5)) * TAU;
            return [x + u[0] * cos(b) * r, y + u[1] * cos(b) * r, sin(b) * r * 0.75];
          });
        });
        mb.use(i % 2 ? W : C);
        loft(mb, rows, { cap0: false, cap1: false });
      }
      seed();
      disc(B, 0, 0, -0.28, 2.3, 0.4, 'z', M.PLAIN, 0, 28);
      seed();
      disc(W, 0, 0, 0.12, 1.5, 0.22, 'z', M.PLAIN, 0, 24, 1.35);
      if (small) {
        mb.use(C);
        const st = Array.from({ length: 8 }, (_, i) => {
          const a = (i / 8) * TAU + PI / 2,
            q = i % 2 ? 0.36 : 1.12;
          return [cos(a) * q, sin(a) * q];
        });
        for (let i = 0; i < 8; i++) {
          const a = st[i],
            b = st[(i + 1) % 8];
          mb.tri([0, 0, 0.62], [a[0], a[1], 0.37], [b[0], b[1], 0.37]);
        }
        for (let i = 0; i < 8; i++) {
          const a = ((i + 0.5) / 8) * TAU;
          disc(S, cos(a) * 1.9, sin(a) * 1.9, 0.12, 0.12, 0.08, 'z', M.PLAIN, 0, 8);
        }
      }
      mb.pop();
    } else if (small) {
      // gripping hand
      mb.use(D);
      hull(D, [
        [h[1] - 0.75, 0.6, 1.3, 0.15, h[0] + 0.1, h[2] - 0.05],
        [h[1] + 0.75, 0.6, 1.3, 0.15, h[0] + 0.1, h[2] - 0.05],
      ]);
      mb.use(D2);
      for (let i = 0; i < 4; i++) {
        const y = h[1] - 0.55 + i * 0.37,
          P = [0.2, 1.3, 2.5, 3.7].map((a) => [staff[0] + cos(a) * 0.56, y, staff[2] + sin(a) * 0.56]);
        for (let k = 0; k < 3; k++) mb.beam(P[k], P[k + 1], 0.3, 0.31);
      }
      mb.beam([h[0], h[1] + 0.6, h[2] - 0.5], [staff[0] - 0.1, h[1] + 0.85, staff[2] - 0.55], 0.32, 0.32);
    } else
      hull(D, [
        [h[1] - 0.7, 1.4, 1.4, 0.2, staff[0] + 0.2, staff[2] - 0.2],
        [h[1] + 0.7, 1.4, 1.4, 0.2, staff[0] + 0.2, staff[2] - 0.2],
      ]);
  }
  // ---- lighthouse staff
  mb.push().translate(staff[0], 0, staff[2]);
  const n = small ? 14 : 6,
    cy = (hex, y, r, h, r1 = r, o = {}) => {
      seed();
      mb.use(hex).cyl(0, y, 0, r, h, n, { r1, ...o });
    };
  cy(D2, 0, 0.75, 0.5, 0.6);
  cy(W, 0.5, 0.42, 3.2, 0.3, { cap: false });
  cy(D, 3.7, 0.3, 15.6, 0.3, { cap: false });
  for (const y of small ? [3.6, 8.4, 9.4, 10.4, 16.4] : [8.4]) cy(C, y, 0.4, 0.4, 0.4, { capBottom: true });
  cy(W, 18.9, 0.34, 2.2, 0.95, { capBottom: true });
  cy(C, 21.1, 1.25, 0.26, 1.25, { capBottom: true });
  mb.use(0xfff3c0, M.EMISSIVE, 200).cyl(0, 21.36, 0, 0.72, 1.35, n, { cap: false });
  cy(C, 22.71, 1.1, 0.75, 0.16, { capBottom: true });
  glowBall(mb, 0, 22, 0, 4.5, 0xffe6a8, 0.7);
  mb.use(W).sphere(0, 23.6, 0, 0.24, small ? 10 : 5, small ? 6 : 3);
  if (small) {
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU;
      mb.use(D2).cbox(cos(a) * 0.78, 21.36, sin(a) * 0.78, 0.1, 1.35, 0.1, 'xXzZ');
    }
    railing(
      mb,
      circle(1.18, 12).map(([x, z]) => [x, 21.36, z]),
      { h: 0.45, t: 0.05, post: 0.7, bars: 1, closed: true, hex: W },
    );
  }
  for (const a of small ? [0, 1, 2] : [0, 1])
    at(mb, 0, 0, 0, (a / 3) * TAU + 0.5, () =>
      plateX(
        B,
        [
          [0.35, 16.8],
          [1.7, 19.4],
          [1.5, 20.7],
          [0.55, 18.9],
        ],
        -0.12,
        0.12,
        0.05,
      ),
    );
  mb.pop();
}

function gantry(mb, lod, rng) {
  // service tower behind the statue
  const xs = [-6.6, 6.6],
    zs = [-5.6, -9.2],
    H = 18.2,
    th = lod ? 0.5 : 0.34;
  mb.setSeed(20).use(0xdfe5e9);
  for (const x of xs) {
    for (const z of zs) mb.cbox(x, 0, z, th, H, th, 'xXzZY');
    if (lod) continue;
    for (let y = 0; y < H - 1; y += 4.4) {
      mb.beam([x, y + 0.2, zs[0]], [x, min(H, y + 4.4), zs[1]], 0.14).beam(
        [x, y + 4.3, zs[0]],
        [x, y + 4.3, zs[1]],
        0.2,
      );
    }
  }
  for (const [y, k] of [
    [6, 0],
    [11.4, 1],
    [16.8, 2],
  ]) {
    mb.use(k === 1 ? 0xf2c33c : C).box(-7.4, y - 0.4, zs[1] - 0.5, 7.4, y, zs[1] + 1.9, 'xXyYzZ');
    if (lod) continue;
    railing(
      mb,
      [
        [-7.3, y, zs[1] + 1.8],
        [-7.3, y, zs[1] - 0.4],
        [7.3, y, zs[1] - 0.4],
        [7.3, y, zs[1] + 1.8],
        [1.6, y, zs[1] + 1.8],
      ],
      { hex: 0xf4f3ee, post: 1.6 },
    );
    railing(
      mb,
      [
        [-1.6, y, zs[1] + 1.8],
        [-7.3, y, zs[1] + 1.8],
      ],
      { hex: 0xf4f3ee, post: 1.6 },
    );
    for (const x of [-7, 7])
      mb.use(0xdfe5e9).box(x - 0.45, y - 0.34, zs[1] + 1.9, x + 0.45, y - 0.06, zs[0] + 0.4, 'xXyYZ');
    for (let i = 0; i < 2; i++) person(mb, rng.f(-6, 6), y, zs[1] + rng.f(0.2, 1.2), rng.f(-0.5, 0.5), rng);
  }
  mb.use(COL.white, M.METAL_PANEL).box(-1.5, 0, zs[1] - 2.8, 1.5, H + 2, zs[1] - 0.52, lod ? 'xXYzZ' : 'xXYzZ');
  if (lod) return;
  mb.use(0xb5d8f2, M.GLASS).box(-1.2, 1, zs[1] - 2.84, 1.2, H + 1, zs[1] - 2.8, 'xXyYz');
  mb.use(C).box(-1.7, H + 2, zs[1] - 3, 1.7, H + 2.3, zs[1] - 0.3, 'xXyYzZ');
  doors(mb, 0, 0, zs[1] - 0.52, 2, 0.8, 2.2);
  // clamps holding the back
  for (const x of [-1.6, 1.6])
    mb.use(0xf2c33c)
      .box(x - 0.3, 18.2, zs[1] - 0.3, x + 0.3, 18.8, -4.4, 'xXyYZz')
      .box(x - 0.45, 17.9, -4.4, x + 0.45, 19.1, -4.12, 'xXyYzZ');
  // zigzag stairs on the east side
  for (let f = 0; f < 6; f++) {
    const y0 = f === 0 ? 0 : 6 + (f - 1) * 2.7 - (f > 0 ? 0 : 0),
      y = [0, 3, 6, 8.7, 11.4, 14.1, 16.8];
    void y0;
    const a = f % 2,
      za = a ? -4.4 : -10.4,
      zb = a ? -10.4 : -4.4,
      x = 8.7 + a * 1.1;
    mb.use(0xdfe5e9).beam([x, y[f] - 0.05, za], [x, y[f + 1] - 0.05, zb], 1.0, 0.18);
    railing(
      mb,
      [
        [x + 0.45, y[f], za],
        [x + 0.45, y[f + 1], zb],
      ],
      { hex: 0xf2c33c, post: 1.8, bars: 1 },
    );
    mb.use(0xdfe5e9).box(8.15, y[f + 1] - 0.2, a ? -11.6 : -4.4, 10.35, y[f + 1] - 0.02, a ? -10.4 : -3.2, 'xXyYzZ');
  }
  for (const [x, z] of [
    [8.3, -11.5],
    [10.2, -11.5],
    [8.3, -3.3],
    [10.2, -3.3],
  ])
    mb.cbox(x, 0, z, 0.2, 17.8, 0.2, 'xXzZY');
  for (const y of [6, 11.4, 16.8]) mb.box(7.4, y - 0.3, -10.4, 8.15, y - 0.1, -9.2, 'yYzZ');
}

const TREES = [
  [-26, 13.5, 'tree_palm'],
  [26, 15, 'tree_palm'],
  [-26, 22, 'tree_palm'],
  [12.5, 22, 'tree_palm'],
  [-12.5, 22, 'tree_palm'],
  [-26.5, -14.5, 'tree_camphor'],
  [26.5, -14.5, 'tree_camphor'],
];
function plaza(mb, lod, rng, out) {
  const E = 29.9;
  mb.use(COL.grey, M.CONCRETE).prism(rect(-E, -E, E, E), -2, 0, { top: false });
  if (lod) mb.use(0xe3e2dc, M.PAVING).poly(rect(-E, -E, E, E), 0);
  if (!lod) {
    // paving with launch arrows
    const V2 = [];
    for (const s of [-1, 1])
      for (let i = 0; i < 6; i++)
        for (const k of [-1, 1]) {
          const z = 24 - i * 3;
          V2.push([
            [
              [s * 21 + k * 1.2, z],
              [s * 21, z - 1],
              [s * 21, z - 1.8],
              [s * 21 + k * 1.2, z - 0.8],
            ],
            B,
          ]);
        }
    mosaic(
      mb,
      rect(-E, -E, E, E),
      0,
      2,
      0xe3e2dc,
      0xd3d6d6,
      (x, z) => abs(x) < 29.4 && abs(z) < 29.4 && hypot(x, z) > 13.1 && !(z < -18 && abs(x) < 26),
      V2,
    );
    // painted floor of the plinth: hazard rim, spokes, ring
    mosaic(
      mb,
      circle(11.6, 56),
      1.2,
      4,
      0xe9ebea,
      0xe9ebea,
      undefined,
      [
        ...ringPieces(11.4, 10.7, 56, 0, 0, (i) => (i & 2 ? 0xf2c33c : D2), M.PLAIN),
        ...ringPieces(5.5, 5.2, 40, 0, 0, C, M.PLAIN),
        ...Array.from({ length: 12 }, (_, i) => {
          const a = (i / 12) * TAU,
            c = cos(a),
            q = sin(a);
          return [
            [
              [-0.05, 5.6],
              [0.05, 5.6],
              [0.05, 10.5],
              [-0.05, 10.5],
            ].map(([u, v]) => [u * c + v * q, v * c - u * q]),
            0xb9c6cf,
            M.PLAIN,
          ];
        }),
      ],
      { mat: M.METAL_PANEL },
    );
  }
  mb.use(0xd4dade, M.CONCRETE).cyl(0, 0, 0, 13, 0.55, lod ? 16 : 56);
  mb.use(0xe9ebea, M.METAL_PANEL).cyl(0, 0.55, 0, 11.6, 0.65, lod ? 16 : 56, { cap: !!lod });
  // base hall behind: exhibition, shop, roof terrace
  mb.setSeed(90);
  mb.facade(-25, -19.5, 25, -19.5, 0, 5, M.STORE_GLASS, 4, 5, 0xd3e7f2);
  mb.facade(25, -19.5, 25, -28.5, 0, 5, M.WIN_RIBBON, 3, 5, W);
  mb.facade(-25, -28.5, -25, -19.5, 0, 5, M.WIN_RIBBON, 3, 5, W);
  mb.use(W, M.METAL_PANEL).box(-25, 0, -28.5, 25, 5, -19.5, 'z');
  mb.use(0xb9c9d4, M.ROOF_FLAT).poly(rect(-25, -28.5, 25, -19.5), 5);
  mb.use(W);
  ringSlab(mb, rect(-25.7, -29.2, 25.7, -18.2), rect(-24.6, -28.1, 24.6, -19.6), 4.7, 5.9, 'oitb');
  if (lod) {
    farTrees(mb, TREES);
    mb.use(0xd4dade, M.CONCRETE);
    for (const s of [-1, 1]) {
      mb.use(W).box(s * 23.2 - 3.6, 2.7, -8, s * 23.2 + 3.6, 4, 2, 'xXyzZ');
      mb.use(COL.wood, M.WOOD).box(s * 23.2 - 3.6, 2.7, -8, s * 23.2 + 3.6, 4, 2, 'Y');
      mb.use(D)
        .box(s * 23.2 - 3, 0, -7, s * 23.2 + 3, 2.7, -6.6, 'xXzZ')
        .box(s * 23.2 - 3, 0, 1, s * 23.2 + 3, 2.7, 1.4, 'xXzZ');
    }
    for (let i = 0; i < 28; i++) {
      mb.use(i % 2 ? 0xf2c33c : D2, M.PLAIN);
      const a0 = (i / 28) * TAU,
        a1 = ((i + 1) / 28) * TAU,
        P = (r, a) => [cos(a) * r, 1.26, -sin(a) * r];
      mb.quad(P(11.2, a0), P(11.2, a1), P(10.4, a1), P(10.4, a0));
    }
    for (let i = 0; i < 8; i++) {
      const x = (i < 4 ? -1 : 1) * (15.5 + (i % 4) * 3.4);
      mb.use([C, B, W, 0xf2c45a][i % 4]).box(x + 0.09, 2.8, 27.9, x + 1.35, 6.7, 28.1, 'xXyYzZ');
    }
    mb.use(COL.stone, M.STONE).box(-3.6, 0, 15.5, 3.6, 0.5, 16.9, 'xXYzZ');
    at(mb, 0, 0.5, 16.2, 0, () => letters(mb, 'KISHIN', 0, 0.02, -0.25, 1.9, { t: 0.36, depth: 0.5, hex: C }));
    letters(mb, '机神', 13, 5.9, -18.5, 2.6, { hex: C, mat: M.EMISSIVE, p0: 60, depth: 0.2, gap: 0.3 });
    mb.use(0x5e8fc2, M.SOLAR).box(0.6, 5, -26.2, 22, 5.9, -23, 'xXYzZ');
    return;
  }
  mb.use(C);
  ringSlab(mb, rect(-25.76, -29.26, 25.76, -18.14), rect(-25.6, -29.1, 25.6, -18.3), 5.0, 5.2, 'otb');
  letters(mb, 'KISHIN BASE', -12, 5.9, -18.5, 1.5, { t: 0.28, hex: B, mat: M.EMISSIVE, p0: 60, depth: 0.2 });
  letters(mb, '机神', 13, 5.9, -18.5, 2.6, { hex: C, mat: M.EMISSIVE, p0: 60, depth: 0.2, gap: 0.3 });
  glowSpill(mb, -25, 25, -18.8, 6, 0xffdca8, 0.45);
  for (const x of [-18, 0, 18]) doors(mb, x, 0, -19.5, 4, 1.1, 2.7);
  for (let i = 0; i < 6; i++) {
    mb.use(i % 2 ? C : B).box(-22.5 + i * 8 - 0.2, 0, -19.5, -22.5 + i * 8 + 0.2, 4.7, -18.9, 'xXZ');
  }
  for (let i = 0; i < 4; i++) roofUnit(mb, -20 + i * 5, 5, -26.4, 3.8, 1.8, 1.4);
  for (let i = 0; i < 7; i++) {
    mb.push()
      .translate(2 + i * 3.1, 5, -24.6)
      .rotateX(0.35);
    mb.use(0x5e8fc2, M.SOLAR).box(-1.4, 0.7, -1.6, 1.4, 0.78, 1.6, 'xXyYzZ');
    mb.pop();
    mb.use(S).cbox(2 + i * 3.1, 5, -24.6, 0.12, 0.75, 0.12, 'xXzZ');
  }
  // plinth: steps, light ring, hazard rim, footprints, plaque
  mb.use(0x9fe8f5, M.EMISSIVE, 70);
  ringSlab(mb, circle(11.68, 56), circle(11.55, 56), 0.72, 0.86, 'otb');
  for (const a of [0, PI / 2, -PI / 2])
    at(mb, sin(a) * 13.0, 0, cos(a) * 13.0, a, () => {
      stairs(mb.translate(0, 0, 0.66), 4, 3, 0.18, 0.32, 0xd4dade);
    });
  railing(
    mb,
    circle(12.4, 40).map(([x, z]) => [x, 0.55, z]),
    { h: 1.0, glass: 0.8, post: 2, closed: true, hex: W },
  );
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * TAU + 0.3;
    at(mb, sin(a) * 10.1, 1.2, cos(a) * 10.1, a + PI, () => {
      mb.use(D2).cbox(0, 0, 0, 0.9, 0.3, 0.6);
      mb.push().translate(0, 0.62, 0).rotateX(-0.7);
      mb.use(D).cbox(0, -0.3, -0.05, 0.9, 0.6, 0.3, 'xXyYzZ');
      mb.use(0xfff6da, M.EMISSIVE, 90).cbox(0, -0.24, 0.1, 0.78, 0.48, 0.03, 'xXyYZ');
      glowBall(mb, 0, 0, 0.2, 1.6, 0xeaf2ff, 0.55);
      mb.pop();
      glowPool(mb, 0, 0, 1.9, 2.6, 0xeaf2ff, 0.4);
    });
  }
  at(mb, 0, 0, 16.2, 0, () => {
    mb.use(COL.stone, M.STONE).box(-3.6, 0, -0.7, 3.6, 0.5, 0.7);
    mb.push().translate(0, 0.5, 0);
    letters(mb, 'KISHIN', 0, 0.02, -0.25, 1.9, { t: 0.36, depth: 0.5, hex: C, mat: M.EMISSIVE, p0: 0 });
    glowSpill(mb, -4, 4, 0.8, 4, 0xff9a80, 0.35, -0.5);
    mb.pop();
  });
  // launch rails on the paving
  mb.use(0xb7bec6);
  for (const x of [-16.3, 16.3]) {
    mb.box(x - 0.6, 0, -14, x - 0.45, 0.06, 24, 'xXYzZ').box(x + 0.45, 0, -14, x + 0.6, 0.06, 24, 'xXYzZ');
  }
  // two viewing decks
  for (const s of [-1, 1])
    at(mb, s * 23.2, 0, -3, 0, () => {
      mb.use(W).box(-3.6, 2.7, -5, 3.6, 3.1, 5, 'xXyYzZ');
      mb.use(COL.wood, M.WOOD).box(-3.4, 3.1, -4.8, 3.4, 3.14, 4.8, 'xXYzZ');
      mb.use(D);
      for (const x of [-3, 3]) for (const z of [-4.4, 0, 4.4]) mb.cyl(x, 0, z, 0.18, 2.7, 8, { cap: false });
      const k = -s * 3.4;
      railing(
        mb,
        [
          [-k, 3.14, 4.8],
          [-k, 3.14, -4.8],
          [k, 3.14, -4.8],
          [k, 3.14, 4.8],
          [k - Math.sign(k) * 4.6, 3.14, 4.8],
        ],
        { glass: 0.85, hex: W },
      );
      at(mb, s * 2.3, 0, 5.02 + 14 * 0.3, 0, () => stairs(mb, 2, 14, 0.224, 0.3, 0xd4dade));
      railing(
        mb,
        [
          [s * 1.35, 0.1, 9.2],
          [s * 1.35, 3.14, 5],
        ],
        { hex: W, post: 1.4 },
      );
      railing(
        mb,
        [
          [s * 3.25, 0.1, 9.2],
          [s * 3.25, 3.14, 5],
        ],
        { hex: W, post: 1.4 },
      );
      for (let i = 0; i < 5; i++)
        person(mb, -s * rng.f(1.8, 2.8), 3.14, -3.8 + i * 1.7, -s * (PI / 2) + rng.f(-0.4, 0.4), rng);
      for (let i = 0; i < 2; i++) {
        mb.use(B).cyl(-s * 3, 3.14, -2 + i * 4, 0.05, 1.15, 6);
        mb.use(W).beam([-s * 2.75, 4.35, -2 + i * 4], [-s * 3.3, 4.55, -2 + i * 4], 0.2);
      }
      parasol(mb, s * 1.4, 3.14, -2.6, rng, C);
      for (let i = 0; i < 3; i++) inst(out, mb, 'vending_machine', -1.6 + i * 1.2, 0, -4.4, PI, 1, i);
    });
  // floodlight masts, flags, lamps, green
  for (const [x, z] of [
    [-19, 19],
    [19, 19],
    [-19, -16],
    [19, -16],
  ])
    at(mb, x, 0, z, Math.atan2(-x, -z), () => {
      mb.use(COL.stone).cbox(0, 0, 0, 1, 0.5, 1);
      mb.use(W).cyl(0, 0.5, 0, 0.17, 10.5, 8, { r1: 0.11 });
      mb.use(D).cbox(0, 9.6, 0.2, 2.4, 0.2, 0.2, 'xXyYzZ').cbox(0, 10.7, 0.2, 2.4, 0.2, 0.2, 'xXyYzZ');
      for (const y of [9.7, 10.8])
        for (const k of [-0.8, 0, 0.8]) {
          mb.push().translate(k, y, 0.4).rotateX(0.1);
          mb.use(D2).cbox(0, -0.26, 0, 0.62, 0.52, 0.3, 'xXyYzZ');
          mb.use(0xfff6da, M.EMISSIVE, 90).cbox(0, -0.2, 0.15, 0.5, 0.4, 0.03, 'xXyYZ');
          glowBall(mb, 0, 0, 0.25, 1.2, 0xeaf2ff, 0.4);
          mb.pop();
        }
      glowPool(mb, 0, 0, 8, 9, 0xdfe9ff, 0.3);
    });
  for (let i = 0; i < 8; i++) {
    const x = (i < 4 ? -1 : 1) * (15.5 + (i % 4) * 3.4),
      z = 28;
    mb.use(W).cyl(x, 0, z, 0.07, 7, 7);
    mb.use([C, B, W, 0xf2c45a][i % 4]).box(x + 0.09, 2.8, z - 0.025, x + 1.35, 6.7, z + 0.025, 'xXyYzZ');
    for (const s of [0, PI])
      at(mb, x + 0.72, 0, z, s, () => {
        letters(mb, '机', 0, 5.0, 0.025, 0.95, { hex: [W, W, B, W][i % 4], depth: 0.03 });
        letters(mb, '神', 0, 3.8, 0.025, 0.95, { hex: [W, W, B, W][i % 4], depth: 0.03 });
      });
  }
  for (const [x, z, id] of TREES) treeRing(out, mb, x, 0, z, 1.9, rng, id);
  for (const [x, z] of [
    [-9, 24],
    [9, 24],
    [-28.4, 5],
    [28.4, 5],
  ])
    lamp(mb, x, 0, z, 5.5, W, 2, 0.4);
  for (const [x, z, a] of [
    [-6, 20, 0],
    [6, 20, 0],
    [-18.5, 11, PI / 2],
    [18.5, 11, -PI / 2],
  ])
    bench(mb, x, 0, z, a + PI, 2.2);
  for (let i = 0; i < 12; i++) if (abs(i - 5.5) > 1) bollardLight(mb, -27.5 + i * 5, 0, 29.3);
  for (const x of [-20, 20]) planter(mb, x, 0, 26.6, 8, rng, 0, 1.0, 0.5);
  // food van
  at(mb, 27, 0, 23.4, -PI / 2, () => {
    mb.use(CY).box(-2.4, 0.5, -1, 2.4, 2.7, 1, 'xXyYzZ');
    mb.use(W).box(-2.45, 1.0, -1.05, 2.45, 1.25, 1.05, 'xXyYzZ').box(-2.6, 2.7, -1.15, 2.6, 2.85, 1.15, 'xXyYzZ');
    mb.use(D2).box(-1.6, 1.4, 1, 1.2, 2.4, 1.03, 'xXyYZ');
    mb.use(C).quad([-1.8, 2.3, 2.1], [1.4, 2.3, 2.1], [1.4, 2.72, 1.16], [-1.8, 2.72, 1.16]);
    mb.use(W).quad([1.4, 2.26, 2.1], [-1.8, 2.26, 2.1], [-1.8, 2.66, 1.16], [1.4, 2.66, 1.16]);
    for (const x of [-1.5, 1.5])
      for (const z of [-0.95, 0.75]) {
        mb.push()
          .translate(x, 0.42, z)
          .rotateX(PI / 2);
        mb.use(D2).cyl(0, 0, 0, 0.42, 0.22, 12, { capBottom: true });
        mb.pop();
      }
  });
  for (let i = 0; i < 22; i++) {
    const a = rng.f(-1.2, 1.2),
      r = rng.f(14.5, 24);
    if (abs(sin(a) * r) < 4.2 && cos(a) * r < 17.5) continue;
    person(mb, sin(a) * r, 0, cos(a) * r, a + PI + rng.f(-0.5, 0.5), rng);
  }
}

export default {
  build(mb, lod, rng, { out }) {
    solidBeams(mb);
    mb.light = lod ? null : out.mesh('glow');
    plaza(mb, lod, rng.fork('plaza'), out);
    mb.push().translate(0, 1.2, 0);
    robot(mb, lod);
    gantry(mb, lod, rng.fork('gantry'));
    mb.pop();
    void gardenTree;
    void shrub;
    void ringAt;
    void round;
  },
};
