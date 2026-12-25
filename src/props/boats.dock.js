// Buoys, landing stages, jetties, marina docks. Pieces that lie at the shore run from the water (+z) to the land (-z).
import { C, M, PI, use, paint, railing, pole, fenders, lamp, lifeRing, house, lerp } from './boats.kit.js';

const pile = (mb, x, z, y1, r = 0.35, lod = 0, y0 = -5) => use(mb, C.steel).cyl(x, y0, z, r, y1 - y0, lod ? 5 : 8);
function buoy(mb, lod, hex, cone) {
  use(mb, hex).cyl(0, -0.7, 0, 1.3, 1.5, lod > 1 ? 5 : lod ? 8 : 14);
  if (lod > 1) {
    mb.cbox(0, 0.8, 0, 0.5, 3.4, 0.5);
    return;
  }
  if (lod) mb.cyl(0, 0.8, 0, 0.8, 3, 6, { r1: 0.3 });
  else {
    for (let i = 0; i < 4; i++) {
      const a = PI / 4 + (i * PI) / 2;
      mb.beam(
        [Math.cos(a) * 0.95, 0.8, Math.sin(a) * 0.95],
        [Math.cos(a) * 0.35, 3.9, Math.sin(a) * 0.35],
        0.11,
        0.11,
        false,
      );
    }
    mb.cbox(0, 2.1, 0, 1.25, 0.1, 1.25, 'xXyYzZ').cbox(0, 3.9, 0, 0.9, 0.12, 0.9, 'xXyYzZ');
    use(mb, C.sky, M.SOLAR).cbox(0, 2.5, 0, 0.6, 0.5, 0.6, 'xXyYzZ');
  }
  use(mb, hex);
  if (cone) mb.cyl(0, 4.6, 0, 0.42, 0.9, lod ? 6 : 10, { r1: 0, capBottom: true });
  else mb.cyl(0, 4.6, 0, 0.36, 0.8, lod ? 6 : 10, { capBottom: true });
  use(mb, C.white, M.EMISSIVE, 40).cbox(0, 4.02, 0, 0.3, 0.55, 0.3, 'xXzZ');
}
/** Floating pontoon 24 x 7 m, long side along x, with shelter; landward side -z. */
function pontoon(mb, lod) {
  const y = 0.85;
  use(mb, C.dark).box(-12, -0.5, -3.5, 12, 0.3, 3.5, 'xXzZ');
  use(mb, C.grey).box(-12, 0.3, -3.5, 12, y, 3.5, 'xXzZ');
  use(mb, C.teak, M.WOOD).box(-12, y, -3.5, 12, y, 3.5, 'Y');
  house(
    mb,
    -4.6,
    -2.9,
    4.6,
    -0.9,
    y,
    y + 2.5,
    { mat: M.STORE_GLASS, bay: 2.3, fh: 2.5, roof: C.white, over: 0.7, th: 0.18 },
    lod,
  );
  if (lod > 1) return;
  for (const x of [-12.5, 12.5])
    for (const z of [-2.6, 2.6]) {
      pile(mb, x, z, 3.4, 0.38, lod);
      if (!lod) use(mb, C.white).cyl(x, 3.4, z, 0.42, 0.4, 8, { r1: 0.05 });
    }
  if (lod) return;
  railing(
    mb,
    [
      [-11.8, y, 3.3],
      [-11.8, y, -3.3],
      [-6.4, y, -3.3],
    ],
    {},
    lod,
  );
  railing(
    mb,
    [
      [-1.2 + 3.4, y, -3.3],
      [11.8, y, -3.3],
      [11.8, y, 3.3],
    ],
    {},
    lod,
  );
  use(mb, C.tyre);
  for (let i = -4; i <= 4; i++) mb.cbox(i * 2.6, 0.05, 3.62, 0.7, 0.75, 0.24, 'xXyYZ');
  use(mb, C.dark);
  for (const x of [-9.6, -3.4, 3.4, 9.6]) mb.cyl(x, y, 2.9, 0.17, 0.5, 8);
  for (const x of [-8.4, 8.4]) {
    pole(mb, x, y, -2.8, 3.6, 0.07, C.white);
    lamp(mb, x, y + 3.6, -2.8, 0.36);
  }
  lifeRing(mb, 7, y + 1.2, -3.2, 0);
  use(mb, C.red).cbox(-7.6, y, -1.4, 0.7, 1.7, 0.7);
  use(mb, 0xeaf4fb, M.EMISSIVE, 60).box(-7.9, y + 0.9, -1.05, -7.3, y + 1.5, -1.02, 'xXyYZ');
}
/** Gangway of 16 m: floating end at z = 0 (y 0.9), land end at z = -16 (y 3.4). */
function gangway(mb, lod) {
  const a = [0, 0.95, 0],
    b = [0, 3.4, -16];
  use(mb, C.pale).beam(a, b, 2.4, 0.18);
  if (lod) return;
  for (const s of [-1, 1]) {
    const x = s * 1.3;
    use(mb, C.white).beam([x, a[1] + 1.1, 0], [x, b[1] + 1.1, -16], 0.09, 0.09);
    mb.beam([x, a[1], 0], [x, b[1], -16], 0.1, 0.3);
    for (let i = 0; i <= 8; i++) {
      const t = i / 8,
        y = lerp(a[1], b[1], t);
      mb.cbox(x, y + 0.15, -16 * t, 0.07, 0.92, 0.07, 'xXzZ');
      if (i < 8)
        mb.beam([x, y + 0.2, -16 * t], [x, lerp(a[1], b[1], t + 0.125) + 1.04, -16 * (t + 0.125)], 0.05, 0.05, false);
    }
  }
}
/** Fixed pier module 20 m long, 5 m wide, deck at 3.4 m, along z. */
function pier(mb, lod) {
  const y = 3.4;
  use(mb, C.grey).box(-2.5, y - 0.5, -10, 2.5, y - 0.12, 10, lod ? 'xX' : 'xXyzZ');
  use(mb, C.teak, M.WOOD).box(-2.7, y - 0.12, -10, 2.7, y, 10, lod ? 'xXY' : 'xXyYzZ');
  for (const z of lod ? [-5] : [-7.5, -2.5, 2.5, 7.5]) for (const s of [-1, 1]) pile(mb, s * 2, z, y - 0.5, 0.26, lod);
  if (lod) return;
  for (const s of [-1, 1])
    railing(
      mb,
      [
        [s * 2.5, y, -10],
        [s * 2.5, y, 10],
      ],
      { step: 2.5 },
      lod,
    );
  pole(mb, 2.2, y, 0, 3.8, 0.07, C.white);
  lamp(mb, 2.2, y + 3.8, 0, 0.36);
}
/** Deep water jetty module: 50 m along x, 14 m deep, deck at 4.4 m; ships lie at +z. */
function jetty(mb, lod) {
  const y = 4.4;
  use(mb, 0xdde2e5, M.CONCRETE).box(-25, y - 1.4, -7, 25, y, 7, lod > 1 ? 'xXYzZ' : 'xXyYzZ');
  if (lod > 1) return;
  for (const x of lod ? [-15, 15] : [-20, -10, 0, 10, 20])
    for (const z of [-5, 5]) {
      use(mb, C.grey).cyl(x, -4, z, 0.8, y + 2.6, lod ? 5 : 9, { cap: false });
    }
  use(mb, C.tyre);
  for (const x of lod ? [] : [-21, -10.5, 0, 10.5, 21]) mb.cbox(x, 0.9, 7.5, 1.6, 3.2, 1, 'xXyYZ');
  if (lod) return;
  use(mb, C.dark);
  for (const x of [-18, -6, 6, 18]) mb.cyl(x, y, 6, 0.36, 0.8, 10);
  use(mb, C.yellow).box(-25, y, 6.6, 25, y + 0.25, 6.9, 'xXYzZ');
  railing(
    mb,
    [
      [-25, y, -6.8],
      [25, y, -6.8],
    ],
    { step: 5 },
    lod,
  );
  for (const x of [-12, 12]) {
    pole(mb, x, y, -6, 11, 0.14, C.white);
    lamp(mb, x, y + 11, -6, 0.7);
  }
}
/** Trestle module between jetty and shore: 50 m along z, road and pipes or conveyor, deck at 4.4 m. */
function trestle(mb, lod, belt) {
  const y = 4.4;
  use(mb, 0xdde2e5, M.CONCRETE).box(-4, y - 0.9, -25, 4, y, 25, lod > 1 ? 'xXY' : 'xXyYzZ');
  if (lod > 1) return;
  for (const z of lod ? [0] : [-18.75, -6.25, 6.25, 18.75])
    for (const s of [-1, 1]) use(mb, C.grey).cyl(s * 2.8, -4, z, 0.6, y + 3.1, lod ? 5 : 8, { cap: false });
  if (belt) {
    use(mb, 0xa9c4d8, M.CORRUGATED).box(1, y + 1.4, -25, 3.4, y + 3.8, 25, lod ? 'xXY' : 'xXyYzZ');
    if (!lod) for (let z = -21; z <= 21; z += 7) use(mb, C.steel).cbox(2.2, y, z, 1.8, 1.4, 0.4, 'xXzZ');
  } else
    for (let i = 0; i < (lod ? 2 : 4); i++) {
      use(mb, [C.red, C.steel, C.yellow, C.white][i]).tube(
        [
          [1.2 + i * 0.7, y + 1, -25],
          [1.2 + i * 0.7, y + 1, 25],
        ],
        0.24,
        lod ? 4 : 7,
      );
    }
  if (!lod) {
    if (!belt) for (let z = -21; z <= 21; z += 7) use(mb, C.steel).cbox(2.25, y, z, 3, 0.75, 0.35, 'xXYzZ');
    railing(
      mb,
      [
        [-3.8, y, -25],
        [-3.8, y, 25],
      ],
      { step: 5 },
      lod,
    );
    pole(mb, -3.6, y, 0, 8, 0.1, C.white);
    lamp(mb, -3.6, y + 8, 0, 0.5);
  }
}
/** Grab unloader on the coal jetty, boom over the ship at +z. */
function unloader(mb, lod) {
  const y = 4.4;
  paint(mb);
  for (const x of [-7, 7]) {
    mb.beam([x, y, 5], [x, y + 26, 3], 1.3, 1.3);
    mb.beam([x, y, -5], [x, y + 26, -3], 1.3, 1.3);
    if (!lod) mb.beam([x, y + 2, -4.8], [x, y + 25, 2.6], 0.7, 0.7, false);
  }
  mb.box(-8, y + 26, -5, 8, y + 28.4, 5, 'xXyYzZ');
  for (const x of [-3, 3]) mb.beam([x, y + 29.5, -14], [x, y + 29.5, 36], 1, 2.2);
  if (lod > 1) return;
  for (const x of [-3, 3]) {
    mb.beam([x, y + 30.6, 32], [0, y + 42, 0], 0.4, 0.4, false);
    mb.beam([x, y + 28.4, 0], [0, y + 42, 0], 0.8, 0.8);
    mb.beam([x, y + 30.6, -13], [0, y + 42, 0], 0.4, 0.4, false);
  }
  use(mb, C.white).box(-3.6, y + 25, 13, 3.6, y + 28.2, 19, 'xXyzZ');
  if (lod) return;
  use(mb, C.sky, M.GLASS).box(-3, y + 25.6, 19, 3, y + 27.4, 19.05, 'xXyYZ');
  use(mb, C.dark);
  for (const x of [-0.7, 0.7]) mb.cbox(x, y + 15, 22, 0.1, 13.5, 0.1, 'xXzZ');
  use(mb, C.yellow).cbox(0, y + 12, 22, 3.6, 3, 2.6, 'xXyYzZ');
  use(mb, C.white).box(-6, y + 30.66, -13, 6, y + 34, -6, 'xXyYzZ');
}
/** Loading arms and control house on an oil or gas jetty. */
function arms(mb, lod) {
  const y = 4.4;
  house(mb, 12, -5, 21, 0, y, y + 6, { mat: M.WIN_RIBBON, bay: 2.4, fh: 3 }, lod);
  for (let i = 0; i < 4; i++) {
    const x = -9 + i * 5;
    use(mb, [C.yellow, C.red, C.navy, C.yellow][i]);
    mb.cbox(x, y, 2.6, 1, 13, 1);
    if (lod > 1) continue;
    mb.beam([x, y + 12.6, 2.6], [x, y + 19, 6.4], 0.6, 0.6);
    mb.beam([x, y + 19, 6.4], [x, y + 8.4, 11.6], 0.5, 0.5);
    if (!lod) use(mb, C.white).cbox(x, y + 11, 0.6, 1.8, 1.8, 1.4, 'xXyYzZ');
  }
  if (!lod) {
    use(mb, C.steel).box(-12, y, -3, 9, y + 0.9, -2, 'xXYzZ');
    use(mb, C.red).cbox(-16, y, 0, 1.8, 5, 1.8);
  }
}
/** Marina dock: 60 m walkway along z with finger piers on both sides every 8 m (20 to 26 berths). */
function dock(mb, lod) {
  const y = 0.6;
  use(mb, C.grey).box(-1.2, -0.3, -30, 1.2, y - 0.08, 30, 'xXzZ');
  use(mb, C.teak, M.WOOD).box(-1.25, y - 0.08, -30, 1.25, y, 30, lod > 1 ? 'Y' : 'xXyYzZ');
  if (lod > 1) return;
  for (let i = 0; i < 7; i++) {
    const z = -26 + i * 8;
    for (const s of [-1, 1]) {
      use(mb, C.pale).box(s * 1.25, y - 0.45, z - 0.4, s * 10, y - 0.05, z + 0.4, s > 0 ? 'XyYzZ' : 'xyYzZ');
      if (!lod) {
        pile(mb, s * 10.35, z, 2.6, 0.2, 0, -4);
        use(mb, C.white).cyl(s * 10.35, 2.6, z, 0.23, 0.3, 8, { r1: 0.03 });
      }
    }
    if (!lod && i % 2 === 0) {
      use(mb, C.white).cbox(0.95, y, z + 3.4, 0.26, 0.9, 0.26);
      lamp(mb, 0.95, y + 0.9, z + 3.4, 0.24);
    }
  }
}
/** Rubble breakwater, 40 m along x, crest wall on the sea side (+z). */
function breakwater(mb, lod, r) {
  const P = [
    [-9, -3.5],
    [-3.4, 1.7],
    [2.6, 1.7],
    [9, -3.5],
  ];
  use(mb, 0xbfc8cc, M.STONE);
  for (let i = 0; i < 3; i++) {
    const [z0, y0] = P[i],
      [z1, y1] = P[i + 1];
    mb.quad([-20, y1, z1], [20, y1, z1], [20, y0, z0], [-20, y0, z0]);
  }
  use(mb, C.pale, M.CONCRETE).box(-20, 1.7, 0.6, 20, 3.3, 2, lod ? 'xXYzZ' : 'xXYzZ');
  for (const s of [-1, 1]) {
    const q = P.map(([z, y]) => [s * 20, y, z]);
    use(mb, 0xbfc8cc, M.STONE);
    if (s > 0) mb.quad(q[3], q[0], q[1], q[2]);
    else mb.quad(q[0], q[3], q[2], q[1]);
  }
  if (lod) return;
  for (let i = 0; i < 44; i++) {
    const x = r.f(-19, 19),
      sea = r.chance(0.6),
      t = r.f(0.05, 0.62),
      z = sea ? lerp(2.6, 9, t) + 0.3 : lerp(-3.4, -9, t) - 0.3,
      y = lerp(1.7, -3.5, t) - 0.5;
    mb.push().translate(x, y, z).rotateY(r.f(0, 3)).rotateX(r.f(-0.3, 0.3));
    use(mb, r.pick([0xb4bec4, 0xc9cfd0, 0xa8b4bc]), M.CONCRETE).cbox(0, 0, 0, r.f(1.2, 2.2), r.f(1, 1.6), r.f(1.2, 2));
    mb.pop();
  }
}
function light(mb, lod, hex) {
  use(mb, C.pale).cyl(0, 1.7, 0, 1.9, 1.4, lod ? 6 : 14);
  use(mb, hex).cyl(0, 3.1, 0, 1.15, 6.2, lod ? 6 : 16, { r1: 0.85, cap: false });
  if (lod > 1) return;
  mb.cyl(0, 9.3, 0, 1.5, 0.25, lod ? 6 : 16, { capBottom: true });
  use(mb, C.white, M.EMISSIVE, 60).cyl(0, 9.55, 0, 0.6, 1.2, lod ? 5 : 10, { cap: false });
  use(mb, hex).cyl(0, 10.75, 0, 0.9, 0.8, lod ? 6 : 12, { r1: 0, capBottom: true });
}
/** Pond landing stage 14 m along x. */
function stage(mb, lod) {
  const y = 0.45;
  use(mb, C.teak, M.WOOD).box(-7, y - 0.14, -1.6, 7, y, 1.6, lod > 1 ? 'Y' : 'xXyYzZ');
  if (lod) return;
  for (const x of [-6, -2, 2, 6])
    for (const z of [-1.2, 1.2]) use(mb, C.woodD).cyl(x, -1.4, z, 0.12, y + 1.26, 6, { cap: false });
  railing(
    mb,
    [
      [-6.9, y, -1.5],
      [-1.2, y, -1.5],
    ],
    { hex: C.woodD },
    lod,
  );
  railing(
    mb,
    [
      [1.2, y, -1.5],
      [6.9, y, -1.5],
    ],
    { hex: C.woodD },
    lod,
  );
}

export const dock_props = {
  buoy_red: {
    zh: '右侧标',
    size: [2.6, 5.5, 2.6],
    build: (mb, l) => buoy(mb, l, 0xe0503f, true),
    lights: [[0, 4.6, 0, 5]],
  },
  buoy_green: {
    zh: '左侧标',
    size: [2.6, 5.5, 2.6],
    build: (mb, l) => buoy(mb, l, 0x46a874, false),
    lights: [[0, 4.6, 0, 6]],
  },
  buoy_yellow: {
    zh: '专用标',
    size: [2.6, 5.5, 2.6],
    build: (mb, l) => buoy(mb, l, 0xf2c33c, true),
    lights: [[0, 4.6, 0, 7]],
  },
  pier_pontoon: { zh: '浮码头', size: [26, 3.8, 7], build: pontoon },
  pier_gangway: { zh: '引桥', size: [3, 5, 16], build: gangway },
  pier_module: { zh: '栈桥', size: [5.4, 7.4, 20], build: pier },
  jetty_module: { zh: '深水码头', size: [50, 16, 15], build: jetty },
  jetty_trestle: { zh: '管线栈桥', size: [8, 13, 50], build: (mb, l) => trestle(mb, l, false) },
  jetty_belt: { zh: '输煤栈桥', size: [8, 13, 50], build: (mb, l) => trestle(mb, l, true) },
  jetty_unloader: { zh: '卸船机', size: [16, 46, 50], budget: 2.2, tint: [0xe0684e, 0x5a86b8], build: unloader },
  jetty_arms: { zh: '装卸臂', size: [34, 24, 18], budget: 1.3, build: arms },
  marina_dock: { zh: '游艇浮桥', size: [21, 2.9, 60], build: dock },
  breakwater: { zh: '防波堤', size: [40, 3.3, 18], build: breakwater },
  breakwater_red: {
    zh: '红灯塔',
    size: [4, 11.6, 4],
    build: (mb, l) => light(mb, l, 0xe0503f),
    lights: [[0, 10.2, 0, 5]],
  },
  breakwater_white: {
    zh: '白灯塔',
    size: [4, 11.6, 4],
    build: (mb, l) => light(mb, l, 0xf6f4ee),
    lights: [[0, 10.2, 0, 6]],
  },
  pond_stage: { zh: '池畔栈台', size: [14, 1.5, 3.2], build: stage },
};
