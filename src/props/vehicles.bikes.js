// Two-wheelers with riders.
import {
  S,
  paint,
  plain,
  limb,
  blob,
  ringWheel,
  rider,
  riderFar,
  rbox,
  both,
  set,
  numberPlate,
} from './vehicles.kit.js';

const T = paint(10),
  PI = Math.PI;
/** lod 2: machine and rider as two boxes. */
const farBike = (mb, low, top, y, H, L) => {
  set(mb, low).box(-0.1, 0.05, -L / 2, 0.1, y, L / 2, 'xXYzZ');
  set(mb, top).box(-0.2, y, -0.4, 0.2, H, 0.05, 'xXYzZ');
};
const wheelsFar = (mb, z, r, t) => {
  set(mb, S.tyre);
  for (const q of z) mb.box(-t, 0.02, q - r * 0.85, t, r * 1.8, q + r * 0.85, 'xXYzZ');
};
const fork = (mb, z0, r, zh, yh, st, w = 0.07) =>
  both((s) =>
    limb(
      mb,
      [
        [s * w, r, z0, 0.022],
        [s * w, yh, zh, 0.022],
      ],
      st,
      5,
      false,
    ),
  );

export function motorbike(mb, lod) {
  const J = {
      hip: [0.1, 0.84, -0.32],
      chest: [0, 1.2, -0.02],
      head: [0, 1.5, 0.1],
      hand: [0.32, 1.0, 0.46],
      knee: [0.2, 0.72, 0.1],
      foot: [0.17, 0.3, -0.22],
    },
    jacket = plain(0x4f6a94, 60);
  if (lod === 2) return farBike(mb, T, jacket, 0.85, 1.62, 1.9);
  if (lod) {
    wheelsFar(mb, [0.71, -0.71], 0.31, 0.05);
    set(mb, T).box(-0.13, 0.42, -0.85, 0.13, 0.95, 0.62, 'xXYzZ');
    return riderFar(mb, J, jacket, T);
  }
  ringWheel(mb, 0, 0.71, 0.31, 0.055, 14, S.steel);
  ringWheel(mb, 0, -0.71, 0.31, 0.065, 14, S.steel);
  fork(mb, 0.71, 0.31, 0.48, 0.92, S.chrome);
  blob(mb, 0, 0.46, 0.0, 0.16, 0.2, 0.26, S.trim, 8, 5);
  limb(
    mb,
    [
      [0, 0.88, 0.46, 0.05],
      [0, 0.6, 0.3, 0.06],
      [0, 0.42, -0.2, 0.06],
      [0, 0.31, -0.7, 0.03],
    ],
    S.dark,
    5,
  );
  blob(mb, 0, 0.86, 0.14, 0.15, 0.15, 0.29, T, 8, 5);
  limb(
    mb,
    [
      [0, 0.8, -0.1, 0.1],
      [0, 0.8, -0.45, 0.12],
      [0, 0.92, -0.78, 0.07],
    ],
    S.dark,
    6,
  );
  limb(
    mb,
    [
      [0, 0.72, -0.3, 0.1],
      [0, 0.84, -0.9, 0.05],
    ],
    T,
    6,
  );
  limb(
    mb,
    [
      [-0.36, 1.02, 0.42, 0.025],
      [-0.12, 0.98, 0.5, 0.02],
      [0.12, 0.98, 0.5, 0.02],
      [0.36, 1.02, 0.42, 0.025],
    ],
    S.dark,
    5,
  );
  blob(mb, 0, 0.9, 0.6, 0.12, 0.12, 0.07, (k) => (k ? T : S.dark), 8, 4);
  rbox(mb, -0.075, 0.83, 0.62, 0.075, 0.96, 0.7, 0.03, S.head, { floor: true });
  limb(
    mb,
    [
      [0, 0.64, 0.86, 0.05],
      [0, 0.66, 0.68, 0.07],
      [0, 0.6, 0.5, 0.05],
    ],
    T,
    5,
  );
  limb(
    mb,
    [
      [0.14, 0.3, 0.1, 0.03],
      [0.16, 0.28, -0.35, 0.05],
      [0.17, 0.4, -0.85, 0.045],
    ],
    S.chrome,
    6,
  );
  set(mb, S.tail).box(-0.06, 0.8, -0.98, 0.06, 0.88, -0.9, 'xXYyz');
  set(mb, S.white).box(-0.1, 0.55, -0.97, 0.1, 0.7, -0.955, 'xXYyzZ');
  limb(
    mb,
    [
      [0, 0.82, -0.9, 0.02],
      [0, 0.6, -0.95, 0.02],
    ],
    S.dark,
    4,
  );
  both((s) => {
    blob(mb, s * 0.34, 1.16, 0.44, 0.05, 0.035, 0.015, S.dark, 6, 3);
    limb(
      mb,
      [
        [s * 0.3, 1.0, 0.45, 0.01],
        [s * 0.34, 1.14, 0.44, 0.01],
      ],
      S.dark,
      4,
      false,
    );
  });
  rider(mb, J, { top: jacket, legs: plain(0x55606f, 30), helmet: { full: T } });
}
/** box: delivery version; it is shifted so that the machine with its box stays centred. */
export function scooter(mb, lod, box = false) {
  mb.push().translate(0, 0, box ? 0.1 : 0);
  scooterParts(mb, lod, box);
  mb.pop();
}
function scooterParts(mb, lod, box) {
  const J = {
      hip: [0.09, 0.74, -0.3],
      chest: [0, 1.12, -0.2],
      head: [0, 1.43, -0.14],
      hand: [0.29, 0.98, 0.32],
      knee: [0.13, 0.68, 0.12],
      foot: [0.12, 0.29, 0.1],
      elbow: [0.27, 0.95, -0.02],
    },
    jacket = box ? plain(0xe0574a, 60) : plain(0xf0e6d2, 60);
  if (lod === 2) return farBike(mb, T, jacket, 0.7, 1.56, 1.6);
  if (lod) {
    wheelsFar(mb, [0.62, -0.62], 0.22, 0.05);
    set(mb, T).box(-0.16, 0.24, -0.92, 0.16, 0.7, 0.55, 'xXYzZ');
    if (box) set(mb, jacket).box(-0.24, 0.78, -1.02, 0.24, 1.25, -0.55, 'xXYzZ');
    return riderFar(mb, J, jacket, S.white);
  }
  ringWheel(mb, 0, 0.62, 0.22, 0.055, 12, S.chrome);
  ringWheel(mb, 0, -0.62, 0.22, 0.055, 12, S.chrome);
  limb(
    mb,
    [
      [0, 0.3, 0.64, 0.045],
      [0, 0.46, 0.62, 0.085],
      [0, 0.44, 0.46, 0.05],
    ],
    T,
    7,
  );
  limb(
    mb,
    [
      [0, 0.44, 0.52, 0.08],
      [0, 0.9, 0.36, 0.07],
      [0, 0.98, 0.35, 0.04],
    ],
    T,
    7,
  ); // fender, steering column
  rbox(mb, -0.18, 0.34, 0.3, 0.18, 0.86, 0.38, 0.06, T, { floor: true });
  rbox(mb, -0.17, 0.22, -0.3, 0.17, 0.3, 0.36, 0.05, S.trim, { floor: true }); // leg shield, foot board
  limb(
    mb,
    [
      [0, 0.44, -0.16, 0.13],
      [0, 0.52, -0.4, 0.17],
      [0, 0.56, -0.78, 0.1],
    ],
    T,
    8,
  );
  limb(
    mb,
    [
      [0, 0.68, -0.12, 0.1],
      [0, 0.7, -0.36, 0.12],
      [0, 0.72, -0.62, 0.08],
    ],
    S.dark,
    7,
  );
  limb(
    mb,
    [
      [0.16, 0.26, -0.3, 0.04],
      [0.17, 0.3, -0.78, 0.045],
    ],
    S.steel,
    6,
  );
  limb(
    mb,
    [
      [-0.32, 1.0, 0.3, 0.022],
      [0, 0.98, 0.37, 0.03],
      [0.32, 1.0, 0.3, 0.022],
    ],
    S.dark,
    5,
  );
  blob(mb, 0, 0.98, 0.4, 0.1, 0.09, 0.08, T, 7, 4);
  rbox(mb, -0.06, 0.93, 0.44, 0.06, 1.03, 0.5, 0.025, S.head, { floor: true });
  set(mb, S.tail).box(-0.07, 0.54, -0.9, 0.07, 0.62, -0.83, 'xXYyz');
  set(mb, S.white).box(-0.1, 0.34, -0.87, 0.1, 0.48, -0.855, 'xXYyzZ');
  set(mb, S.dark).box(-0.03, 0.36, -0.85, 0.03, 0.54, -0.8, 'xXz');
  both((s) => {
    blob(mb, s * 0.27, 1.17, 0.32, 0.05, 0.035, 0.015, S.dark, 6, 3);
    limb(
      mb,
      [
        [s * 0.25, 1.0, 0.32, 0.009],
        [s * 0.27, 1.15, 0.32, 0.009],
      ],
      S.dark,
      4,
      false,
    );
  });
  if (box) {
    rbox(mb, -0.23, 0.8, -1.02, 0.23, 1.27, -0.56, 0.04, S.redPaint, { floor: true });
    set(mb, S.dark).box(-0.12, 0.7, -0.92, 0.12, 0.8, -0.6, 'xXzZ');
    both((s) => mb.setSeed(100).sign('s', 5, s * 0.255, 1.03, -0.79, 0.32, 0.32, (s * PI) / 2));
    mb.sign('s', 5, 0, 1.03, -1.045, 0.32, 0.32, PI);
  }
  rider(mb, J, { top: jacket, helmet: S.white });
}
export function bicycle(mb, lod, o = {}) {
  const J = {
      hip: [0.085, 0.98, -0.26],
      chest: [0, 1.34, -0.1],
      head: [0, 1.63, -0.04],
      hand: [0.25, 1.06, 0.34],
      knee: [0.1, 0.8, 0.08],
      foot: [0.1, 0.3, -0.04],
    },
    top = o.top || T,
    fr = o.frame || plain(0x7fb3d6, 60);
  if (lod === 2) return farBike(mb, fr, top, 0.75, 1.74, 1.5);
  if (lod) {
    wheelsFar(mb, [0.54, -0.54], 0.33, 0.03);
    set(mb, fr).box(-0.03, 0.4, -0.24, 0.03, 0.75, 0.24, 'xXYzZ');
    return riderFar(mb, J, top, o.helmet || S.hair);
  }
  for (const z of [0.54, -0.54]) {
    ringWheel(mb, 0, z, 0.335, 0.024, 16);
    limb(
      mb,
      [
        [-0.05, 0.335, z, 0.03],
        [0.05, 0.335, z, 0.03],
      ],
      S.steel,
      5,
    );
  }
  const f = (a, b, r = 0.02) =>
    limb(
      mb,
      [
        [...a, r],
        [...b, r],
      ],
      fr,
      5,
      false,
    );
  f([0, 0.3, -0.08], [0, 0.9, -0.24]);
  f([0, 0.3, -0.08], [0, 0.78, 0.36], 0.024);
  f([0, 0.62, -0.17], [0, 0.88, 0.34]);
  f([0, 0.72, 0.39], [0, 1.02, 0.3], 0.018);
  both((s) => {
    limb(
      mb,
      [
        [s * 0.045, 0.335, 0.54, 0.013],
        [s * 0.04, 0.74, 0.4, 0.015],
      ],
      fr,
      4,
      false,
    );
    limb(
      mb,
      [
        [s * 0.045, 0.335, -0.54, 0.012],
        [s * 0.03, 0.31, -0.08, 0.014],
      ],
      fr,
      4,
      false,
    );
    limb(
      mb,
      [
        [s * 0.045, 0.335, -0.54, 0.012],
        [s * 0.03, 0.78, -0.2, 0.012],
      ],
      fr,
      4,
      false,
    );
    set(mb, S.dark).box(s * 0.1 - 0.05, 0.245, -0.09, s * 0.1 + 0.05, 0.268, 0.02, 'xXYyzZ');
  });
  limb(
    mb,
    [
      [-0.27, 1.05, 0.2, 0.018],
      [-0.2, 1.06, 0.33, 0.014],
      [0.2, 1.06, 0.33, 0.014],
      [0.27, 1.05, 0.2, 0.018],
    ],
    S.dark,
    5,
  );
  limb(
    mb,
    [
      [0, 0.93, -0.12, 0.035],
      [0, 0.94, -0.26, 0.07],
      [0, 0.94, -0.36, 0.06],
    ],
    S.dark,
    6,
  );
  limb(
    mb,
    [
      [0, 0.7, -0.52, 0.03],
      [0, 0.69, -0.3, 0.02],
    ],
    S.steel,
    4,
  );
  limb(
    mb,
    [
      [-0.03, 0.31, -0.08, 0.075],
      [0.055, 0.31, -0.08, 0.075],
    ],
    S.steel,
    8,
  ); // saddle, light, chain wheel
  for (const [z, a0] of [
    [0.54, 0.35],
    [-0.54, 0.2],
  ]) {
    const p = [];
    for (let i = 0; i <= 4; i++) {
      const a = a0 + (i / 4) * 2.3;
      p.push([0, 0.335 + Math.sin(a) * 0.375, z + Math.cos(z > 0 ? a : PI - a) * 0.375, 0.022]);
    }
    limb(mb, p, S.steel, 4);
  } // mudguards
  set(mb, S.tail).box(-0.03, 0.44, -0.95, 0.03, 0.51, -0.89, 'xXYyz');
  limb(
    mb,
    [
      [0, 0.8, 0.44, 0.03],
      [0, 0.8, 0.5, 0.035],
    ],
    S.head,
    6,
  );
  if (o.basket) {
    const y = 0.82,
      z = 0.42;
    set(mb, plain(0xc9a878, 60));
    for (const [a, b, c, d] of [
      [-0.18, -0.16, z, z + 0.28],
      [0.16, 0.18, z, z + 0.28],
    ])
      mb.box(a, y, c, b, y + 0.22, d, 'xXYyzZ');
    mb.box(-0.16, y, z + 0.02, 0.16, y + 0.2, z + 0.04, 'zZYy')
      .box(-0.16, y, z + 0.24, 0.16, y + 0.2, z + 0.26, 'zZYy')
      .box(-0.16, y + 0.01, z + 0.04, 0.16, y + 0.03, z + 0.24, 'yY');
    rbox(mb, -0.1, y + 0.03, z + 0.07, 0.1, y + 0.29, z + 0.2, 0.03, S.greenPaint);
  }
  if (o.child) {
    rbox(mb, -0.15, 0.74, -0.8, 0.15, 0.8, -0.48, 0.04, S.dark, { floor: true });
    rbox(mb, -0.15, 0.8, -0.84, 0.15, 1.24, -0.76, 0.04, S.dark, { floor: true });
    limb(
      mb,
      [
        [0, 0.88, -0.62, 0.1],
        [0, 1.1, -0.64, 0.09],
      ],
      S.yellow,
      6,
    );
    blob(mb, 0, 1.27, -0.62, 0.09, 0.1, 0.1, S.skin, 7, 5);
    blob(mb, 0, 1.32, -0.63, 0.12, 0.09, 0.13, S.bluePaint, 7, 5);
  }
  rider(mb, J, { top, legs: o.legs || plain(0x5f7194, 30), helmet: o.helmet, pack: o.pack });
}
