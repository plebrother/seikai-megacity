// Things of the works in the streets (rw_...) and of life at the kerb (ks_...), placed by src/layers/roadworks.js and src/layers/kerbside.js.
// Origin on the ground, front = +z, +x = right hand of whoever reads the front. Alpha 255 takes the instance tint, 254 keeps its colour. Printed layers lie 22 mm apart.
import { M } from '../../core/matids.js';
import { triangulate } from '../../core/geo.js';
import { beam } from './street.kit.js';
import { plate, aux } from './signs3d.js';

const TAU = Math.PI * 2,
  YEL = 0xf4c63d,
  BLACK = 0x3f4a62,
  RED = 0xe5522f,
  WHITE = 0xf6f4ee,
  ORANGE = 0xf08a3c,
  STEEL = 0xb4bec8,
  GREY = 0x8b97a6,
  BLUE = 0x4f86c9,
  WOOD = 0xc9a06c,
  KRAFT = 0xd2a877,
  SKIN = 0xf3cfae,
  NAVY = 0x4b5c84;
const c = (mb, hex, mat = M.PLAIN, p = 0) => mb.color(hex, 254).mat(mat, p, 0),
  tint = (mb, hex = 0xffffff, mat = M.PLAIN) => mb.color(hex, 255).mat(mat, 0, 0),
  glow = (mb, hex, p = 150, flash = 0) => mb.color(hex, 254).mat(M.EMISSIVE, p, flash); // flash: 16 * period in half seconds + phase in sixteenths, see EMISSIVE in src/materials/facades.glsl.js
/** Outline [[x, y]...] (any winding) as a plate from z0 to z1. */
function cut(mb, pts, z0, z1, sides = true) {
  let A = 0;
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const p = pts[i],
      q = pts[(i + 1) % n];
    A += p[0] * q[1] - q[0] * p[1];
  }
  const P = A > 0 ? pts : pts.slice().reverse();
  for (const [a, b, d] of triangulate(P)) {
    const v = (i, z) => [P[i][0], P[i][1], z];
    mb.tri(v(a, z1), v(b, z1), v(d, z1));
    mb.tri(v(a, z0), v(d, z0), v(b, z0));
  }
  if (sides)
    for (let i = 0; i < n; i++) {
      const [x, y] = P[i],
        [X, Y] = P[(i + 1) % n];
      mb.quad([x, y, z1], [x, y, z0], [X, Y, z0], [X, Y, z1]);
    }
}
const disc = (x, y, r, n = 10, sy = 1) =>
  Array.from({ length: n }, (_, i) => {
    const a = (i / n) * TAU;
    return [x + Math.cos(a) * r, y + Math.sin(a) * r * sy];
  });
/** The same picture on both sides of a plate t thick: f(k) draws on z = k-th layer. */
const both = (mb, t, f) => {
  for (const s of [0, Math.PI]) {
    mb.push().rotateY(s);
    f((k) => t + 0.022 * k);
    mb.pop();
  }
};
const flat = (mb, pts, z) => {
  let A = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i],
      q = pts[(i + 1) % pts.length];
    A += p[0] * q[1] - q[0] * p[1];
  }
  const P = A > 0 ? pts : pts.slice().reverse();
  for (let i = 2; i < P.length; i++)
    mb.tri([P[0][0], P[0][1], z], [P[i - 1][0], P[i - 1][1], z], [P[i][0], P[i][1], z]);
};

// ------------------------------------------------------------------------------------------------ people
/** Standing figure. o: { suit, vest?, stripe?, hat: 'helmet' | 'cap' | 'none', hatC, r, l: hands [x, y, z] (shoulders at x -+0.2, y 1.36), bend, hair } */
function man(mb, lod, o) {
  const b = o.bend || 0,
    vest = o.vest ?? o.suit;
  c(mb, o.legs ?? o.suit);
  if (lod) {
    mb.box(-0.15, 0, -0.1, 0.15, 0.85, 0.1, 'xXzZ');
    c(mb, vest).box(-0.2, 0.85, -0.12, 0.2, 1.42, 0.12);
    c(mb, o.hatC ?? 0x5a4c48).box(-0.11, 1.46, -0.11, 0.11, 1.75, 0.11);
    return;
  }
  for (const s of [-1, 1]) {
    mb.box(s * 0.1 - 0.075, 0.06, -0.085, s * 0.1 + 0.075, 0.84, 0.085, 'xXzZ');
  }
  c(mb, 0x5a5560);
  for (const s of [-1, 1]) mb.box(s * 0.1 - 0.06, 0, -0.1, s * 0.1 + 0.06, 0.1, 0.18, 'xXYzZ');
  mb.push().translate(0, 0.8, 0).rotateX(b);
  c(mb, vest);
  const T = [
    [0.17, 0.11, 0],
    [0.18, 0.12, 0.2],
    [0.215, 0.125, 0.5],
    [0.15, 0.1, 0.63],
  ];
  for (let i = 1; i < T.length; i++) {
    const [w, d, y] = T[i - 1],
      [W, D, Y] = T[i],
      a = [
        [-w, y, d],
        [w, y, d],
        [w, y, -d],
        [-w, y, -d],
      ],
      e = [
        [-W, Y, D],
        [W, Y, D],
        [W, Y, -D],
        [-W, Y, -D],
      ];
    for (let k = 0; k < 4; k++) mb.quad(a[k], a[(k + 1) % 4], e[(k + 1) % 4], e[k]);
    if (i === 3) mb.quad(...e);
  }
  if (o.stripe) c(mb, o.stripe).box(-0.215, 0.2, -0.15, 0.215, 0.27, 0.15, 'xXyYzZ');
  c(mb, SKIN).cyl(0, 0.6, 0, 0.055, 0.1, 6, { cap: false }).sphere(0, 0.79, 0.005, 0.115, 8, 6, { sy: 1.12 });
  if (o.hat === 'helmet') {
    c(mb, o.hatC).sphere(0, 0.82, 0, 0.145, 10, 5, { half: true });
    mb.cyl(0, 0.805, 0.03, 0.165, 0.03, 10, { capBottom: true });
  } else if (o.hat === 'cap') {
    c(mb, o.hatC).sphere(0, 0.82, 0, 0.13, 9, 4, { half: true });
    mb.box(-0.08, 0.82, 0.08, 0.08, 0.845, 0.23);
  } else c(mb, o.hair ?? 0x6b5148).sphere(0, 0.81, -0.018, 0.128, 9, 5, { half: true });
  const sleeve = o.sleeve ?? o.suit;
  for (const [s, h] of [
    [-1, o.r],
    [1, o.l],
  ]) {
    if (!h) continue;
    const S = [s * 0.225, 0.56, 0],
      H = [h[0], h[1] - 0.8, h[2]],
      m = [(S[0] + H[0]) / 2 + s * 0.05, (S[1] + H[1]) / 2 - 0.05, (S[2] + H[2]) / 2 - 0.03];
    c(mb, sleeve);
    beam(mb, S, m, 0.1, 0.1);
    beam(mb, m, H, 0.085, 0.085, true);
    c(mb, o.glove ?? SKIN).cbox(H[0], H[1] - 0.05, H[2], 0.09, 0.1, 0.09);
  }
  mb.pop();
}
const GUARD = {
    suit: 0x5f78ac,
    legs: NAVY,
    vest: 0x5f78ac,
    stripe: 0xf3e06a,
    hat: 'helmet',
    hatC: WHITE,
    glove: WHITE,
  },
  WORK = { suit: 0x9fb3a4, legs: 0x8fa396, vest: ORANGE, stripe: 0xf7f0c0, hat: 'helmet', hatC: YEL, glove: WHITE };
const stick = (mb, x, y, z, dx, dy, dz) => {
  c(mb, BLACK);
  beam(mb, [x - dx * 0.12, y - dy * 0.12, z - dz * 0.12], [x + dx * 0.05, y + dy * 0.05, z + dz * 0.05], 0.045);
  glow(mb, 0xff5a4a, 190);
  beam(mb, [x + dx * 0.05, y + dy * 0.05, z + dz * 0.05], [x + dx * 0.5, y + dy * 0.5, z + dz * 0.5], 0.05);
};
const box = (mb, x, y, z, w, h, d) => {
  c(mb, KRAFT).cbox(x, y, z, w, h, d, 'xXyYzZ');
  c(mb, 0xb98a5e).cbox(x, y + h - 0.03, z, 0.07, 0.055, d + 0.05, 'YzZ');
};

// ------------------------------------------------------------------------------------------------ barriers and lights
/** Plastic stand in the shape of an animal, two striped tubes reaching 1.6 m to the next one (+x). */
const ANIMAL = {
  monkey: (mb) => {
    c(mb, 0xb9784a);
    cut(
      mb,
      [
        [-0.2, 0.06],
        [0.2, 0.06],
        [0.17, 0.5],
        [-0.17, 0.5],
      ],
      -0.05,
      0.05,
    );
    cut(mb, disc(0, 0.68, 0.19, 12), -0.05, 0.05);
    for (const s of [-1, 1]) cut(mb, disc(s * 0.225, 0.7, 0.07, 7), -0.035, 0.035);
    both(mb, 0.05, (k) => {
      c(mb, 0xf4d2ab);
      flat(mb, disc(0, 0.64, 0.135, 10, 0.85), k(1));
      c(mb, BLACK);
      for (const s of [-1, 1]) flat(mb, disc(s * 0.055, 0.69, 0.02, 6), k(2));
      flat(
        mb,
        [
          [-0.06, 0.6],
          [0, 0.575],
          [0.06, 0.6],
          [0, 0.59],
        ],
        k(2),
      );
    });
  },
  rabbit: (mb) => {
    c(mb, 0xf2a9c0);
    cut(
      mb,
      [
        [-0.2, 0.06],
        [0.2, 0.06],
        [0.15, 0.48],
        [-0.15, 0.48],
      ],
      -0.05,
      0.05,
    );
    cut(mb, disc(0, 0.62, 0.17, 12), -0.05, 0.05);
    for (const s of [-1, 1]) cut(mb, disc(s * 0.09, 0.88, 0.055, 8, 2.8), -0.035, 0.035);
    both(mb, 0.05, (k) => {
      c(mb, 0xfbe9ee);
      flat(mb, disc(0, 0.3, 0.1, 9, 1.3), k(1));
      c(mb, BLACK);
      for (const s of [-1, 1]) flat(mb, disc(s * 0.06, 0.65, 0.022, 6), k(1));
      c(mb, RED);
      flat(mb, disc(0, 0.59, 0.022, 6), k(1));
    });
  },
  frog: (mb) => {
    c(mb, 0x6fbf6a);
    cut(
      mb,
      [
        [-0.26, 0.06],
        [0.26, 0.06],
        [0.22, 0.3],
        [0.15, 0.5],
        [-0.15, 0.5],
        [-0.22, 0.3],
      ],
      -0.05,
      0.05,
    );
    cut(mb, disc(0, 0.62, 0.21, 12, 0.75), -0.05, 0.05);
    for (const s of [-1, 1]) cut(mb, disc(s * 0.12, 0.8, 0.075, 8), -0.035, 0.035);
    both(mb, 0.05, (k) => {
      c(mb, 0xd8efc0);
      flat(mb, disc(0, 0.3, 0.12, 9, 1.2), k(1));
      c(mb, WHITE);
      for (const s of [-1, 1]) flat(mb, disc(s * 0.12, 0.8, 0.05, 7), k(0.6));
      c(mb, BLACK);
      for (const s of [-1, 1]) flat(mb, disc(s * 0.12, 0.8, 0.024, 6), k(1.6));
      flat(
        mb,
        [
          [-0.12, 0.6],
          [0, 0.55],
          [0.12, 0.6],
          [0, 0.575],
        ],
        k(1),
      );
    });
  },
  panda: (mb) => {
    c(mb, WHITE);
    cut(
      mb,
      [
        [-0.2, 0.06],
        [0.2, 0.06],
        [0.17, 0.5],
        [-0.17, 0.5],
      ],
      -0.05,
      0.05,
    );
    cut(mb, disc(0, 0.68, 0.19, 12), -0.05, 0.05);
    c(mb, BLACK);
    for (const s of [-1, 1]) cut(mb, disc(s * 0.15, 0.87, 0.07, 7), -0.03, 0.03);
    both(mb, 0.05, (k) => {
      c(mb, BLACK);
      flat(
        mb,
        [
          [-0.17, 0.4],
          [0.17, 0.4],
          [0.17, 0.48],
          [-0.17, 0.48],
        ],
        k(1),
      );
      for (const s of [-1, 1]) flat(mb, disc(s * 0.075, 0.7, 0.045, 7), k(1));
      flat(mb, disc(0, 0.62, 0.025, 6), k(1));
    });
  },
  dolphin: (mb) => {
    c(mb, 0x5aa5e6);
    cut(
      mb,
      [
        [-0.18, 0.06],
        [0.18, 0.06],
        [0.12, 0.3],
        [0.2, 0.55],
        [0.12, 0.8],
        [0.02, 0.9],
        [-0.05, 0.84],
        [-0.24, 0.8],
        [-0.1, 0.7],
        [-0.16, 0.45],
        [-0.12, 0.25],
      ],
      -0.05,
      0.05,
    );
    both(mb, 0.05, (k) => {
      c(mb, 0xe8f4fb);
      flat(
        mb,
        [
          [-0.08, 0.2],
          [0.07, 0.2],
          [0.09, 0.5],
          [-0.07, 0.5],
        ],
        k(1),
      );
      c(mb, BLACK);
      flat(mb, disc(0, 0.76, 0.022, 6), k(1));
    });
  },
};
const tubes = (mb, lod, a, b) => {
  for (const y of [0.3, 0.55]) {
    const n = lod ? 1 : 5,
      w = (b - a) / n;
    for (let i = 0; i < n; i++) {
      c(mb, lod ? 0xe0b94a : i % 2 ? BLACK : YEL);
      beam(mb, [a + i * w, y, 0], [a + (i + 1) * w, y, 0], 0.048, 0.048, false);
    }
  }
};
const barrier = (f) => ({
  build(mb, lod) {
    if (lod > 1) return;
    if (lod) {
      c(mb, 0xe9b25a).box(-0.18, 0, -0.04, 0.18, 0.85, 0.04, 'xXYzZ');
      tubes(mb, 1, 0.18, 1.42);
      return;
    }
    f(mb);
    c(mb, GREY).box(-0.24, 0, -0.17, 0.24, 0.06, 0.17, 'xXYzZ');
    tubes(mb, 0, 0.12, 1.48);
  },
  cast: true,
  maxLod: 1,
});
function cone(mb, lod, top) {
  c(mb, 0x515c70).box(-0.19, 0, -0.19, 0.19, 0.035, 0.19, 'xXYzZ');
  c(mb, 0xee5f38);
  if (lod) {
    mb.cyl(0, 0.035, 0, 0.14, 0.66, 5, { r1: 0.04 });
    return;
  }
  mb.cyl(0, 0.035, 0, 0.14, 0.24, 9, { r1: 0.105, cap: false })
    .cyl(0, 0.275, 0, 0.105, 0.17, 9, { r1: 0.079, cap: false })
    .cyl(0, 0.445, 0, 0.079, 0.25, 9, { r1: 0.036 });
  c(mb, WHITE).cyl(0, 0.27, 0, 0.125, 0.18, 9, { r1: 0.099 });
  if (top) glow(mb, 0xff6a4a, 160, 48).cyl(0, 0.68, 0, 0.045, 0.13, 6, { r1: 0.035 });
}
function lamp(mb, lod) {
  c(mb, 0x515c70).box(-0.16, 0, -0.16, 0.16, 0.06, 0.16, 'xXYzZ');
  c(mb, YEL).cyl(0, 0.06, 0, 0.025, 0.95, 5, { cap: false });
  glow(mb, 0xff5a3a, 200, 32).cyl(0, 1.01, 0, 0.055, 0.17, lod ? 4 : 7);
}
/** Board with chevrons of lamps on a trailer; dir 1 = keep to the reader's right. */
function arrow(mb, lod, dir) {
  c(mb, YEL).box(-0.75, 0.32, -0.45, 0.75, 0.46, 0.35, 'xXyYzZ');
  for (const x of [-0.8, 0.8]) c(mb, BLACK).box(x - 0.08, 0, -0.32, x + 0.08, 0.5, 0.2, 'xXyYzZ');
  c(mb, STEEL);
  for (const x of [-0.5, 0.5]) mb.box(x - 0.04, 0.46, -0.1, x + 0.04, 1.2, -0.02, 'xXzZ');
  c(mb, 0x46546e).box(-0.95, 1.15, -0.06, 0.95, 2.2, 0.04);
  for (const x of [-0.52, 0, 0.52]) {
    glow(mb, 0xffb53a, 210, 48 + 5 * (Math.round((x * dir) / 0.52) + 1));
    const q = (u) => x + u * dir;
    for (const s of [1, -1])
      flat(
        mb,
        [
          [q(-0.2), 1.675 + s * 0.36],
          [q(-0.02), 1.675 + s * 0.36],
          [q(0.2), 1.675],
          [q(0.02), 1.675],
        ],
        lod ? 0.14 : 0.065,
      );
  }
  if (!lod) {
    c(mb, WHITE).box(-0.6, 0.5, 0.1, 0.6, 1.0, 0.13);
    aux(mb, '施工中', 0, 0.75, 1.1, 0.152);
  }
}
const legs2 = (mb, w, h) => {
  c(mb, STEEL);
  for (const x of [-w, w]) {
    beam(mb, [x, 0, 0.2], [x, h, -0.03], 0.035);
    beam(mb, [x, 0, -0.34], [x, h, -0.05], 0.035);
  }
};
/** Bowing worker who asks for patience, as on every Japanese building site. */
function bow(mb, lod) {
  legs2(mb, 0.36, 1.5);
  c(mb, WHITE).box(-0.45, 0.2, 0, 0.45, 1.72, 0.035);
  if (lod) {
    c(mb, 0x7fb2e0).quad([-0.4, 0.5, 0.15], [0.4, 0.5, 0.15], [0.4, 1.3, 0.15], [-0.4, 1.3, 0.15]);
    return;
  }
  const z = (k) => 0.035 + 0.022 * k;
  c(mb, 0xffe27a);
  flat(
    mb,
    [
      [-0.4, 0.62],
      [0.4, 0.62],
      [0.4, 1.36],
      [-0.4, 1.36],
    ],
    z(1),
  );
  aux(mb, '施工中', 0, 1.53, 0.8, z(1));
  c(mb, NAVY);
  flat(
    mb,
    [
      [-0.1, 0.66],
      [0.1, 0.66],
      [0.11, 0.9],
      [-0.11, 0.9],
    ],
    z(2),
  );
  c(mb, 0x5fa0dc);
  flat(
    mb,
    [
      [-0.15, 0.86],
      [0.15, 0.86],
      [0.19, 1.08],
      [-0.19, 1.08],
    ],
    z(3),
  );
  c(mb, SKIN);
  flat(mb, disc(0, 1.12, 0.12, 12), z(4));
  c(mb, YEL);
  flat(
    mb,
    [...disc(0, 1.16, 0.155, 16).filter((p) => p[1] >= 1.155), [-0.19, 1.14], [0.19, 1.14]].sort(
      (a, b) => Math.atan2(a[1] - 1.18, a[0]) - Math.atan2(b[1] - 1.18, b[0]),
    ),
    z(5),
  );
  c(mb, BLACK);
  for (const s of [-1, 1])
    flat(
      mb,
      [
        [s * 0.065, 1.09],
        [s * 0.035, 1.1],
        [s * 0.035, 1.085],
        [s * 0.065, 1.075],
      ],
      z(5),
    );
  c(mb, 0x9fb4c8);
  for (const y of [0.53, 0.44, 0.35])
    flat(
      mb,
      [
        [-0.36, y],
        [0.36 - (y < 0.4 ? 0.25 : 0), y],
        [0.36 - (y < 0.4 ? 0.25 : 0), y + 0.035],
        [-0.36, y + 0.035],
      ],
      z(1),
    );
}
function info(mb, lod) {
  legs2(mb, 0.5, 1.35);
  c(mb, WHITE).box(-0.62, 0.45, 0, 0.62, 1.5, 0.035);
  if (lod) return;
  aux(mb, '施工中', 0, 1.36, 0.92, 0.057);
  aux(mb, '7-19时', -0.28, 1.12, 0.56, 0.057);
  aux(mb, '慢行 SLOW', 0.28, 1.12, 0.5, 0.057);
  c(mb, 0x9fb4c8);
  for (let i = 0; i < 4; i++)
    flat(
      mb,
      [
        [-0.54, 0.56 + i * 0.11],
        [i % 2 ? 0.2 : 0.5, 0.56 + i * 0.11],
        [i % 2 ? 0.2 : 0.5, 0.6 + i * 0.11],
        [-0.54, 0.6 + i * 0.11],
      ],
      0.057,
    );
}
function warn(mb, lod) {
  legs2(mb, 0.24, 1.05);
  plate(mb, 'works', 0, 1.12, 0.78, 0.06);
  if (!lod) {
    c(mb, 0x515c70).cbox(0, 0, -0.07, 0.4, 0.09, 0.2, 'xXYzZ');
    aux(mb, '施工中', 0, 0.5, 0.62, 0.2);
  }
}

// ------------------------------------------------------------------------------------------------ machines and stores
function heap(mb, lod, rng) {
  const n = lod ? 6 : 11,
    R = lod
      ? [
          [1, 0],
          [0, 1],
        ]
      : [
          [1, 0],
          [0.72, 0.42],
          [0.36, 0.85],
          [0, 1],
        ],
    J = Array.from({ length: n }, () => rng.f(0.86, 1.1)),
    P = R.map(([a, y]) =>
      Array.from({ length: n }, (_, i) => {
        const q = (i / n) * TAU;
        return [Math.cos(q) * 1.05 * a * J[i], y * 0.8, Math.sin(q) * 0.9 * a * J[i]];
      }),
    );
  tint(mb, 0xffffff, M.SOIL);
  for (let k = 1; k < P.length; k++)
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      if (k === P.length - 1) mb.tri(P[k - 1][j], P[k - 1][i], P[k][0]);
      else mb.quad(P[k - 1][j], P[k - 1][i], P[k][i], P[k][j]);
    }
}
function drum(mb, lod) {
  c(mb, 0xf08a5a);
  mb.push()
    .translate(0, 0.72, 0)
    .rotateX(Math.PI / 2)
    .cyl(0, -0.36, 0, 0.45, 0.72, lod ? 7 : 14, { cap: false })
    .pop();
  c(mb, WOOD, M.WOOD);
  for (const z of [-0.42, 0.36])
    mb.push()
      .translate(0, 0.72, z)
      .rotateX(Math.PI / 2)
      .cyl(0, 0, 0, 0.72, 0.06, lod ? 8 : 18, { capBottom: true })
      .pop();
  if (!lod) {
    c(mb, STEEL);
    for (const z of [-0.45, 0.45])
      mb.push()
        .translate(0, 0.72, z)
        .rotateX(Math.PI / 2)
        .cyl(0, -0.03, 0, 0.12, 0.06, 8, { capBottom: true })
        .pop();
    c(mb, GREY);
    for (const s of [-1, 1]) mb.cbox(s * 0.42, 0, 0, 0.2, 0.12, 1.1, 'xXYzZ');
  }
}
/** Open manhole with its cover beside it, folding fence around it. */
function manhole(mb, lod) {
  c(mb, YEL);
  for (const [a, b] of [
    [
      [-0.75, -0.75],
      [0.75, -0.75],
    ],
    [
      [-0.75, 0.75],
      [0.75, 0.75],
    ],
    [
      [-0.75, -0.75],
      [-0.75, 0.75],
    ],
  ])
    for (const y of lod ? [0.8] : [0.45, 0.95]) beam(mb, [a[0], y, a[1]], [b[0], y, b[1]], 0.045, 0.045, false);
  for (const x of [-0.75, 0.75]) for (const z of [-0.75, 0.75]) mb.cbox(x, 0, z, 0.06, 1.05, 0.06, 'xXYzZ');
  if (lod) return;
  c(mb, 0xb5bec7).cyl(0, 0.03, 0, 0.42, 0.07, 14, { cap: true });
  c(mb, 0x46506a).cyl(0, 0.08, 0, 0.33, 0.045, 14);
  c(mb, 0x7c8896).cyl(1.25, 0.02, 0.1, 0.33, 0.1, 14);
  c(mb, STEEL);
  for (const x of [-0.16, 0.16]) mb.box(x - 0.02, 0.1, -0.24, x + 0.02, 0.95, -0.2, 'xXYzZ');
  for (const y of [0.35, 0.65]) mb.box(-0.14, y, -0.235, 0.14, y + 0.03, -0.205, 'yYzZ');
}
function paver(mb, lod) {
  // asphalt finisher, hopper in front
  c(mb, 0x515c70).box(-1.05, 0, -1.3, -0.7, 0.62, 1.1).box(0.7, 0, -1.3, 1.05, 0.62, 1.1);
  tint(mb).box(-0.98, 0.62, -1.35, 0.98, 1.35, 0.7).box(-1.1, 0.35, 1.12, 1.1, 0.5, 2.4, 'xXyYzZ');
  for (const s of [-1, 1]) {
    beam(mb, [s * 1.12, 0.5, 1.75], [s * 1.28, 1.05, 1.75], 1.28, 0.06);
  }
  c(mb, 0x55607a).box(-1.03, 0.5, 1.15, 1.03, 0.78, 2.36, 'xXYzZ');
  tint(mb).box(-1.25, 0.12, -2.15, 1.25, 0.5, -1.5);
  if (lod) return;
  c(mb, STEEL);
  for (const s of [-1, 1]) {
    mb.box(s * 0.9 - 0.04, 1.35, -1.2, s * 0.9 + 0.04, 2.4, -1.12, 'xXzZ').box(
      s * 0.9 - 0.04,
      1.35,
      0.4,
      s * 0.9 + 0.04,
      2.4,
      0.48,
      'xXzZ',
    );
    beam(mb, [s * 1.14, 0.55, 0.3], [s * 1.14, 0.35, -1.6], 0.08, 0.14);
  }
  tint(mb).box(-1.05, 2.4, -1.35, 1.05, 2.48, 0.62);
  c(mb, BLACK).box(-0.25, 1.35, -0.9, 0.25, 1.72, -0.45).box(-0.35, 1.35, -0.1, 0.35, 1.8, 0.06);
  c(mb, WHITE).box(-1.0, 0.8, -1.38, 1.0, 1.1, -1.35, 'xXyYz');
}
function tools(mb, lod) {
  // wheelbarrow, shovels, buckets
  if (lod) {
    tint(mb).box(-0.3, 0.3, -0.35, 0.3, 0.62, 0.4);
    return;
  }
  tint(mb);
  beam(mb, [0, 0.45, -0.3], [0, 0.5, 0.42], 0.56, 0.24);
  c(mb, BLACK)
    .push()
    .translate(0, 0.19, 0.55)
    .rotateZ(Math.PI / 2)
    .cyl(0, -0.045, 0, 0.19, 0.09, 10, { capBottom: true })
    .pop();
  c(mb, STEEL);
  for (const s of [-1, 1]) {
    beam(mb, [s * 0.2, 0.36, 0.45], [s * 0.27, 0.6, -0.95], 0.04);
    beam(mb, [s * 0.24, 0, -0.35], [s * 0.24, 0.45, -0.3], 0.035);
  }
  c(mb, 0x9fb0c0, M.SOIL).box(-0.22, 0.55, -0.24, 0.22, 0.68, 0.36);
  c(mb, WOOD);
  beam(mb, [0.75, 0.02, 0.4], [0.62, 1.25, -0.1], 0.04);
  c(mb, STEEL).box(0.62, 0, 0.32, 0.9, 0.06, 0.62);
  c(mb, BLUE).cyl(-0.72, 0, 0.1, 0.14, 0.3, 8, { r1: 0.17 });
  c(mb, 0xe9d26a).cyl(-0.66, 0, -0.4, 0.13, 0.28, 8, { r1: 0.16 });
}
function plates(mb, lod) {
  c(mb, 0x9a8f8c, M.RUST);
  for (let i = 0; i < (lod ? 1 : 4); i++) {
    const o = i * 0.05;
    mb.box(
      -0.75 + o,
      lod ? 0 : 0.12 + i * 0.07,
      -1.5 + o * 0.7,
      0.75 + o * 0.4,
      lod ? 0.4 : 0.165 + i * 0.07,
      1.5 - o,
      'xXyYzZ',
    );
  }
  if (!lod) {
    c(mb, WOOD, M.WOOD);
    for (const z of [-1, 1]) mb.box(-0.85, 0, z - 0.06, 0.95, 0.13, z + 0.06, 'xXyzZ');
  }
}
function rammer(mb, lod) {
  tint(mb).box(-0.14, 0.45, -0.16, 0.14, 0.95, 0.18);
  c(mb, BLACK).box(-0.15, 0, -0.18, 0.15, 0.09, 0.24);
  c(mb, 0x515c70).cyl(0, 0.09, 0, 0.09, 0.36, lod ? 5 : 8, { cap: false });
  if (!lod) {
    c(mb, STEEL);
    for (const s of [-1, 1]) beam(mb, [s * 0.13, 0.85, 0.1], [s * 0.2, 1.05, -0.5], 0.035);
    beam(mb, [-0.21, 1.05, -0.5], [0.21, 1.05, -0.5], 0.035);
  }
}

// ------------------------------------------------------------------------------------------------ kerbside
function scooter(mb, lod) {
  // 1.75 m, on its stand
  if (lod) {
    tint(mb).box(-0.18, 0.2, -0.7, 0.18, 0.78, 0.55);
    return;
  }
  c(mb, BLACK);
  for (const z of [-0.58, 0.6])
    mb.push()
      .translate(0, 0.22, z)
      .rotateZ(Math.PI / 2)
      .cyl(0, -0.05, 0, 0.22, 0.1, 12, { capBottom: true })
      .pop();
  tint(mb).box(-0.19, 0.36, -0.8, 0.19, 0.68, -0.08).box(-0.17, 0.22, -0.08, 0.17, 0.3, 0.4);
  beam(mb, [0, 0.28, 0.38], [0, 0.88, 0.3], 0.36, 0.07);
  mb.box(-0.09, 0.42, 0.44, 0.09, 0.5, 0.74);
  c(mb, 0x515c70).box(-0.15, 0.68, -0.75, 0.15, 0.77, -0.1);
  c(mb, STEEL);
  beam(mb, [0, 0.85, 0.29], [0, 1.02, 0.25], 0.06);
  beam(mb, [-0.31, 1.02, 0.22], [0.31, 1.02, 0.22], 0.045);
  for (const s of [-1, 1]) {
    beam(mb, [s * 0.24, 1.03, 0.24], [s * 0.3, 1.2, 0.26], 0.018);
    c(mb, STEEL).cbox(s * 0.31, 1.17, 0.26, 0.11, 0.075, 0.03);
  }
  glow(mb, 0xfff2d0, 20).cbox(0, 0.88, 0.32, 0.16, 0.12, 0.12);
  glow(mb, 0xe5483a, 30).cbox(0, 0.52, -0.82, 0.16, 0.07, 0.06);
  c(mb, WHITE).cbox(0, 0.34, -0.83, 0.2, 0.12, 0.03);
}
function trolley(mb, lod) {
  c(mb, BLUE).box(-0.3, 0.16, -0.45, 0.3, 0.21, 0.45);
  if (lod) {
    c(mb, KRAFT).box(-0.27, 0.21, -0.4, 0.27, 0.95, 0.4);
    return;
  }
  c(mb, BLACK);
  for (const x of [-0.24, 0.24]) for (const z of [-0.36, 0.36]) mb.cbox(x, 0, z, 0.05, 0.16, 0.13, 'xXyzZ');
  c(mb, STEEL);
  for (const x of [-0.27, 0.27]) mb.box(x - 0.018, 0.21, -0.45, x + 0.018, 0.95, -0.415, 'xXzZ');
  mb.box(-0.29, 0.95, -0.455, 0.29, 0.99, -0.41);
  box(mb, 0.02, 0.212, -0.12, 0.48, 0.34, 0.46);
  box(mb, -0.04, 0.212, 0.29, 0.4, 0.26, 0.24);
  box(mb, 0.04, 0.575, -0.14, 0.4, 0.28, 0.36);
}
function parcels(mb, lod) {
  if (lod) {
    c(mb, KRAFT).box(-0.5, 0, -0.3, 0.5, 0.5, 0.3);
    return;
  }
  box(mb, -0.3, 0, 0, 0.5, 0.38, 0.45);
  box(mb, 0.28, 0, 0.04, 0.42, 0.3, 0.4);
  box(mb, -0.27, 0.402, -0.03, 0.4, 0.26, 0.34);
  c(mb, 0x8fc0e4).cbox(0.3, 0.32, 0.03, 0.34, 0.2, 0.28);
}
/** Dressing for van_delivery at the same place: both rear doors open, dark hold with parcels. */
function vanDoors(mb, lod) {
  if (lod) return;
  c(mb, 0x4a5670).box(-0.74, 0.55, -2.52, 0.74, 1.72, -2.25, 'xXyYz');
  for (const s of [-1, 1]) {
    mb.push()
      .translate(s * 0.8, 0, -2.44)
      .rotateY(s * -0.22);
    c(mb, WHITE).box(-0.03, 0.5, -0.78, 0.03, 1.76, 0, 'xXyYzZ');
    c(mb, 0xc3ccd6).box(
      s > 0 ? -0.055 : 0.03,
      0.75,
      -0.66,
      s > 0 ? -0.03 : 0.055,
      1.5,
      -0.14,
      (s > 0 ? 'x' : 'X') + 'yYzZ',
    );
    mb.pop();
  }
  c(mb, KRAFT)
    .cbox(-0.35, 0.6, -2.56, 0.5, 0.36, 0.16, 'xXyYz')
    .cbox(0.22, 0.6, -2.55, 0.46, 0.5, 0.14, 'xXyYz')
    .cbox(-0.38, 0.99, -2.55, 0.42, 0.3, 0.14, 'xXyYz');
}
/** Dressing for truck_box: tail open, ramp to the ground, furniture on the way. */
function moving(mb, lod) {
  if (lod) return;
  c(mb, 0x4a5670).box(-0.98, 1.08, -3.36, 0.98, 2.72, -3.0, 'xXyYz');
  c(mb, STEEL).box(-1.02, 2.76, -3.46, 1.02, 2.92, -3.1, 'xXyYz');
  c(mb, 0xb7c1ca, M.METAL_PANEL);
  beam(mb, [0, 0.03, -5.35], [0, 1.03, -3.3], 1.1, 0.06);
  c(mb, WOOD, M.WOOD).cbox(-0.55, 1.12, -3.42, 0.7, 1.35, 0.2, 'xXyYz');
  c(mb, 0x8fc0e4).cbox(0.5, 1.12, -3.41, 0.6, 0.8, 0.18, 'xXyYz');
}
function furniture(mb, lod) {
  // on a blanket at the kerb: sofa, chest, plant, boxes
  c(mb, 0x74a0d8).box(-1.5, 0, -0.55, 1.5, 0.03, 0.55, 'xXYzZ');
  tint(mb).box(-1.35, 0.12, -0.45, -0.05, 0.42, 0.35).box(-1.35, 0.42, -0.45, -0.05, 0.85, -0.25, 'xXYzZ');
  if (lod) return;
  tint(mb).box(-1.47, 0.12, -0.44, -1.35, 0.6, 0.36).box(-0.05, 0.12, -0.44, 0.07, 0.6, 0.36);
  c(mb, WOOD);
  for (const x of [-1.3, -0.15]) for (const z of [-0.4, 0.25]) mb.cbox(x, 0.03, z, 0.07, 0.09, 0.07, 'xXzZ');
  c(mb, WOOD, M.WOOD).box(0.35, 0.03, -0.4, 0.95, 1.05, 0.05);
  c(mb, 0xa97f55);
  for (let i = 0; i < 3; i++) mb.box(0.4, 0.12 + i * 0.31, 0.05, 0.9, 0.36 + i * 0.31, 0.075, 'xXyYZ');
  box(mb, 1.22, 0.032, -0.15, 0.42, 0.36, 0.42);
  c(mb, 0xd98b66).cyl(0.62, 0.03, 0.33, 0.11, 0.2, 8, { r1: 0.14 });
  c(mb, 0x6fb45c).sphere(0.62, 0.42, 0.33, 0.2, 7, 5);
}
const BAG = [0xe8eef0, 0xf2f3ee, 0xcfe0ea, 0xbfd8c8, 0xe9e2c0];
/** Collection point, back at -z: bags under a blue net (0), collapsible cage (1), empty with folded net and board (2). */
function rubbish(mb, lod, rng, kind) {
  const w = 1.8;
  if (kind === 2) {
    c(mb, 0x5b8fd0).cbox(-0.5, 0, 0, 0.7, 0.14, 0.36, 'xXYzZ');
    if (lod) return;
    c(mb, 0x4579bd).cbox(-0.48, 0.14, 0, 0.52, 0.07, 0.25, 'xXYzZ');
    c(mb, STEEL).cbox(0.6, 0, -0.18, 0.05, 1.2, 0.05, 'xXYzZ');
    c(mb, WHITE).box(0.3, 0.7, -0.15, 0.9, 1.15, -0.12, 'xXyYzZ');
    c(mb, 0x6fb45c);
    flat(
      mb,
      [
        [0.34, 1.0],
        [0.86, 1.0],
        [0.86, 1.1],
        [0.34, 1.1],
      ],
      -0.095,
    );
    c(mb, 0x9fb4c8);
    for (const y of [0.76, 0.84, 0.92])
      flat(
        mb,
        [
          [0.36, y],
          [0.82, y],
          [0.82, y + 0.03],
          [0.36, y + 0.03],
        ],
        -0.095,
      );
    return;
  }
  if (lod) {
    c(mb, kind ? 0xb4d0c0 : 0x86aedd).box(-w / 2, 0, -0.32, w / 2, 0.6, 0.32);
    return;
  }
  for (let i = 0; i < 7; i++) {
    const r = rng.f(0.2, 0.27),
      x = -0.7 + (i % 4) * 0.45 + rng.f(-0.06, 0.06),
      up = i > 3;
    c(mb, BAG[rng.i(0, 4)]).sphere(up ? x + 0.2 : x, r * 0.85 + (up ? 0.3 : 0), rng.f(-0.08, 0.1), r, 7, 5);
    mb.cyl(up ? x + 0.2 : x, r * 1.65 + (up ? 0.3 : 0), 0, 0.05, 0.14, 5, { r1: 0.075 });
  }
  if (kind === 0) {
    const net = (x) => {
      const a = Math.abs(x) / (w / 2 + 0.12);
      return 0.78 * (1 - a ** 4);
    };
    c(mb, 0x3f78c8, M.MESH);
    const X = [-1.02, -0.8, -0.45, 0, 0.45, 0.8, 1.02];
    for (let i = 1; i < X.length; i++) {
      const a = X[i - 1],
        b = X[i],
        p = net(a) + 0.02,
        q = net(b) + 0.02;
      mb.quad([a, p, 0.27], [b, q, 0.27], [b, q, -0.27], [a, p, -0.27]);
      mb.quad([a, 0.02, 0.45], [b, 0.02, 0.45], [b, q, 0.27], [a, p, 0.27]);
      mb.quad([b, 0.02, -0.4], [a, 0.02, -0.4], [a, p, -0.27], [b, q, -0.27]);
    }
    c(mb, 0x3f78c8);
    beam(mb, [-1.0, 0.03, 0.46], [1.0, 0.03, 0.46], 0.05);
  } else {
    c(mb, 0x6fae8c);
    for (const x of [-1, 1]) for (const z of [-0.38, 0.38]) mb.cbox(x, 0, z, 0.04, 0.95, 0.04, 'xXYzZ');
    for (const y of [0.06, 0.88]) for (const z of [-0.38, 0.38]) beam(mb, [-1, y, z], [1, y, z], 0.03, 0.03, false);
    c(mb, 0x6fae8c, M.MESH);
    mb.quad([-0.98, 0.08, 0.38], [0.98, 0.08, 0.38], [0.98, 0.88, 0.38], [-0.98, 0.88, 0.38]).quad(
      [0.98, 0.08, -0.38],
      [-0.98, 0.08, -0.38],
      [-0.98, 0.88, -0.38],
      [0.98, 0.88, -0.38],
    );
  }
}
function menu(mb, lod) {
  for (const s of [0, Math.PI]) {
    mb.push().rotateY(s).translate(0, 0, 0.2).rotateX(-0.2);
    c(mb, WOOD).box(-0.3, 0, -0.015, 0.3, 0.95, 0.015);
    if (!lod) {
      c(mb, 0x46546e);
      flat(
        mb,
        [
          [-0.25, 0.12],
          [0.25, 0.12],
          [0.25, 0.9],
          [-0.25, 0.9],
        ],
        0.037,
      );
      c(mb, 0xf7e7a8);
      flat(
        mb,
        [
          [-0.18, 0.74],
          [0.18, 0.74],
          [0.18, 0.82],
          [-0.18, 0.82],
        ],
        0.059,
      );
      c(mb, 0xe6edf2);
      for (const y of [0.24, 0.36, 0.48, 0.6])
        flat(
          mb,
          [
            [-0.2, y],
            [0.12, y],
            [0.12, y + 0.035],
            [-0.2, y + 0.035],
          ],
          0.059,
        );
    }
    mb.pop();
  }
}
/** Festival stall 2.7 m wide, open to +z. */
function stall(mb, lod) {
  tint(mb);
  const Y = 2.25;
  mb.quad([-1.45, Y - 0.35, 1.1], [1.45, Y - 0.35, 1.1], [1.45, Y + 0.25, -0.1], [-1.45, Y + 0.25, -0.1])
    .quad([1.45, Y - 0.35, -1.0], [-1.45, Y - 0.35, -1.0], [-1.45, Y + 0.25, -0.1], [1.45, Y + 0.25, -0.1])
    .quad([-1.45, Y + 0.23, -0.1], [1.45, Y + 0.23, -0.1], [1.45, Y - 0.37, 1.1], [-1.45, Y - 0.37, 1.1])
    .quad([1.45, Y + 0.23, -0.1], [-1.45, Y + 0.23, -0.1], [-1.45, Y - 0.37, -1.0], [1.45, Y - 0.37, -1.0]);
  mb.box(-1.45, Y - 0.72, 1.1, 1.45, Y - 0.35, 1.13, 'xXyYzZ');
  c(mb, WOOD, M.WOOD).box(-1.25, 0, 0.35, 1.25, 0.85, 0.85, lod ? 'xXYzZ' : 'xXYzZ');
  if (lod) return;
  c(mb, STEEL);
  for (const x of [-1.38, 1.38])
    for (const z of [-0.92, 1.02]) mb.cbox(x, 0, z, 0.05, z > 0 ? Y - 0.32 : Y - 0.29, 0.05, 'xXzZ');
  c(mb, WHITE);
  for (let i = 0; i < 5; i++) flat(mb, disc(-1.12 + i * 0.56, Y - 0.535, 0.13, 8), 1.152);
  c(mb, 0x55607a).box(-1.0, 0.85, 0.42, 0.1, 0.97, 0.78, 'xXYzZ');
  c(mb, 0xe9b25a);
  for (let i = 0; i < 4; i++) mb.cbox(-0.86 + i * 0.27, 0.97, 0.6, 0.17, 0.08, 0.22, 'xXYzZ');
  c(mb, 0xe5766a).cbox(0.55, 0.85, 0.6, 0.6, 0.28, 0.34, 'xXYzZ');
  c(mb, 0xf7e7a8).cbox(0.55, 1.13, 0.6, 0.5, 0.1, 0.26, 'xXYzZ');
  glow(mb, 0xffe2a0, 130)
    .sphere(-0.6, Y - 0.62, 0.3, 0.1, 7, 5)
    .sphere(0.6, Y - 0.62, 0.3, 0.1, 7, 5);
  c(mb, BLUE).cbox(0.95, 0, -0.6, 0.6, 0.4, 0.4, 'xXYzZ');
}
/** Pole with a paper lantern row reaching 3 m to the next one (+x). */
function lanterns(mb, lod) {
  c(mb, WOOD).cyl(0, 0, 0, 0.05, 3.1, lod ? 4 : 7);
  c(mb, 0x515c70).box(-0.2, 0, -0.2, 0.2, 0.1, 0.2, 'xXYzZ');
  if (!lod) {
    c(mb, 0x515c70);
    for (let i = 0; i < 4; i++) {
      const f = (u) => 2.95 - 0.35 * 4 * u * (1 - u);
      beam(mb, [i * 0.75, f(i / 4), 0], [(i + 1) * 0.75, f((i + 1) / 4), 0], 0.02, 0.02, false);
    }
  }
  for (let i = 0; i < 4; i++) {
    const u = (i + 0.5) / 4;
    glow(mb, i % 2 ? 0xfff0d0 : 0xf4705a, 110).sphere(
      u * 3,
      2.72 - 1.4 * u * (1 - u),
      0,
      0.16,
      lod ? 4 : 8,
      lod ? 3 : 6,
      { sy: 1.25 },
    );
  }
}

const P = (f, o = {}) => ({
    build: (mb, lod, rng) => {
      if (lod < 2) f(mb, lod, rng);
    },
    cast: true,
    maxLod: 1,
    ...o,
  }),
  fig = (o, more) =>
    P((mb, l) => {
      man(mb, l, o);
      if (more && !l) more(mb);
    });
export const props = {
  ...Object.fromEntries(Object.entries(ANIMAL).map(([k, f]) => ['rw_bar_' + k, barrier(f)])),
  rw_cone: P((mb, l) => cone(mb, l, false)),
  rw_cone_lamp: P((mb, l) => cone(mb, l, true)),
  rw_lamp: P(lamp),
  rw_arrow_r: P((mb, l) => arrow(mb, l, 1)),
  rw_arrow_l: P((mb, l) => arrow(mb, l, -1)),
  rw_sign_bow: P(bow),
  rw_sign_info: P(info),
  rw_sign_warn: P(warn),
  rw_heap: P(heap, { tint: [0xb08d68, 0xa58260, 0xbd9c78] }),
  rw_drum: P(drum),
  rw_manhole: P(manhole),
  rw_paver: P(paver, { tint: [YEL, 0xf0953c, 0xf4efe2] }),
  rw_tools: P(tools, { tint: [0x74a8e0, 0xf0953c, 0x8fc49a] }),
  rw_plates: P(plates),
  rw_rammer: P(rammer, { tint: [YEL, 0xe86a4a, 0x74a8e0] }),
  rw_guard_wave: fig({ ...GUARD, r: [-0.52, 1.62, 0.22], l: [0.27, 0.86, 0.08] }, (mb) =>
    stick(mb, -0.53, 1.66, 0.23, -0.35, 0.93, 0.1),
  ),
  rw_guard_hold: fig({ ...GUARD, r: [-0.3, 1.08, 0.3], l: [0.3, 1.08, 0.3] }, (mb) => {
    c(mb, WHITE);
    beam(mb, [-0.42, 1.08, 0.33], [0.42, 1.08, 0.33], 0.035);
    c(mb, RED).box(0.36, 0.62, 0.325, 0.4, 1.08, 0.75, 'xXyYzZ');
  }),
  rw_guard_stand: fig({ ...GUARD, r: [-0.34, 0.95, 0.2], l: [0.27, 0.84, 0.04] }, (mb) =>
    stick(mb, -0.35, 0.92, 0.23, -0.1, -0.45, 0.88),
  ),
  rw_man_dig: fig({ ...WORK, bend: 0.55, r: [-0.16, 1.02, 0.42], l: [0.14, 0.86, 0.66] }, (mb) => {
    c(mb, WOOD);
    beam(mb, [-0.26, 0.98, 0.42], [0.42, 0.22, 1.24], 0.04);
    c(mb, STEEL);
    beam(mb, [0.42, 0.22, 1.24], [0.6, 0.03, 1.46], 0.24, 0.03);
  }),
  rw_man_look: fig({ ...WORK, hatC: WHITE, vest: 0x8fb8e6, r: [-0.12, 1.16, 0.34], l: [0.16, 1.1, 0.32] }, (mb) => {
    c(mb, WHITE).push().translate(0.02, 1.1, 0.4).rotateX(-0.9).box(-0.16, 0, 0, 0.16, 0.36, 0.025).pop();
  }),
  rw_man_stand: fig({ ...WORK, vest: YEL, hatC: 0x7fb2e0, r: [-0.3, 0.98, 0.12], l: [0.3, 0.98, 0.1] }),
  rw_man_rake: fig({ ...WORK, bend: 0.3, vest: 0xb5d86a, r: [-0.12, 1.12, 0.36], l: [0.18, 0.94, 0.52] }, (mb) => {
    c(mb, WOOD);
    beam(mb, [-0.2, 1.22, 0.3], [0.45, 0.12, 1.5], 0.035);
    c(mb, STEEL).box(0.12, 0.03, 1.46, 0.78, 0.12, 1.54);
  }),
  ks_courier: fig(
    {
      suit: 0x7fae6e,
      legs: 0x7a7466,
      vest: 0x7fae6e,
      stripe: 0xf6f4ee,
      hat: 'cap',
      hatC: 0x5d8f58,
      r: [-0.24, 1.02, 0.4],
      l: [0.24, 1.02, 0.4],
    },
    (mb) => box(mb, 0, 0.98, 0.42, 0.42, 0.3, 0.3),
  ),
  ks_mover: fig(
    {
      suit: 0x6fa8dc,
      legs: NAVY,
      vest: 0x6fa8dc,
      stripe: WHITE,
      hat: 'cap',
      hatC: RED,
      r: [-0.3, 1.02, 0.36],
      l: [0.3, 1.02, 0.36],
    },
    (mb) => box(mb, 0, 0.94, 0.42, 0.52, 0.4, 0.36),
  ),
  ks_binman: fig(
    {
      suit: 0x74b0a4,
      legs: 0x5f8f88,
      vest: 0xb5e07a,
      stripe: 0xf7f0c0,
      hat: 'helmet',
      hatC: 0x8fd0a0,
      glove: 0x5a7a9c,
      r: [-0.34, 0.62, 0.1],
      l: [0.36, 0.78, 0.22],
    },
    (mb) => {
      c(mb, 0xe8eef0).sphere(-0.38, 0.4, 0.12, 0.21, 7, 5);
      c(mb, 0xbfd8c8).sphere(0.4, 0.55, 0.26, 0.2, 7, 5);
    },
  ),
  ks_school: fig(
    {
      suit: 0xf0d668,
      legs: 0x8fa0b8,
      vest: 0xf0d668,
      stripe: 0xfaf6e0,
      hat: 'cap',
      hatC: YEL,
      glove: WHITE,
      r: [-0.6, 1.3, 0.12],
      l: [0.27, 0.86, 0.06],
    },
    (mb) => {
      c(mb, WOOD);
      beam(mb, [-0.6, 0.95, 0.12], [-0.68, 1.95, 0.14], 0.03);
      c(mb, 0xffd23a).box(-1.18, 1.5, 0.12, -0.68, 1.88, 0.145);
    },
  ),
  ks_customer: fig({
    suit: 0xd9839a,
    legs: 0x6f7fa8,
    vest: 0xd9839a,
    hat: 'none',
    hair: 0x7a5a48,
    r: [-0.24, 0.86, 0.06],
    l: [0.2, 1.08, 0.26],
  }),
  ks_customer_b: fig({
    suit: 0xe9ecef,
    legs: 0x5b6880,
    vest: 0x7f93b4,
    hat: 'none',
    hair: 0x4f4a55,
    r: [-0.26, 0.84, 0.05],
    l: [0.24, 0.85, 0.08],
  }),
  ks_customer_c: fig({
    suit: 0x8fc4a8,
    legs: 0xb09a80,
    vest: 0x8fc4a8,
    hat: 'cap',
    hatC: 0xe9d26a,
    r: [-0.18, 1.1, 0.26],
    l: [0.25, 0.86, 0.05],
  }),
  ks_scooter: P(scooter, { tint: [0xf6f4ee, 0x7fb2e0, 0xe86a5a, 0xf4cf5a, 0x8fc49a, 0xc3ccd6, 0xb39ad0, 0xf2a9c0] }),
  ks_trolley: P(trolley),
  ks_parcels: P(parcels),
  ks_van_open: P(vanDoors),
  ks_moving: P(moving),
  ks_furniture: P(furniture, { tint: [0x8fb0d0, 0xd9a07a, 0xa9c49a, 0xd6cfc0] }),
  ks_menu: P(menu),
  ks_stall: P(stall, { tint: [0xe5614a, 0x5b9ad8, 0xf4c84a, 0x78b878, 0xf08a5a, 0xf2a0b8] }),
  ks_lanterns: P(lanterns),
  ks_bags: P((mb, l, r) => rubbish(mb, l, r, 0)),
  ks_bags_cage: P((mb, l, r) => rubbish(mb, l, r, 1)),
  ks_bags_none: P((mb, l, r) => rubbish(mb, l, r, 2)),
};
