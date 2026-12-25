// Sea-going ships. Sizes [width, height above water, length] in metres. `lights`: steaming lights [x, y, z, kind], kind 0 masthead, 1 port, 2 starboard, 3 stern.
// `plates`: places for the ship's name [x, y, z, yaw, width, height] or on the bow ['bow', y, distance from the stem, length, height]; the system draws them.
import {
  C,
  M,
  PI,
  use,
  paint,
  lerp,
  hull,
  house,
  railing,
  mast,
  pole,
  lifeboat,
  funnel,
  deckCrane,
  lamp,
  arch,
  pane,
  lifeRing,
} from './boats.kit.js';

const steam = (B, yb, zb, mastF, zf, mastA, za, stern, zs) => [
  [0, mastF, zf, 0],
  ...(za === null ? [] : [[0, mastA, za, 0]]),
  [B / 2, yb, zb, 1],
  [-B / 2, yb, zb, 2],
  [0, stern, zs, 3],
];
/** Accommodation block of a merchant ship: decks of cabins, bridge with wings, mast. */
function tower(mb, z0, z1, w, y, n, B, lod, { hex = C.white, face = 1, roof = C.pale } = {}) {
  const h = 2.9,
    top = y + n * h,
    bz = face > 0 ? z1 : z0;
  house(mb, -w / 2, z0, w / 2, z1, y, top, { mat: M.WIN_SMALL, bay: 3, fh: h, hex, roof, over: 0.5 }, lod);
  const b0 = Math.min(bz, bz - face * 7),
    b1 = Math.max(bz, bz - face * 7),
    yb = top + (lod ? 0 : 0.12);
  if (lod > 1) {
    use(mb, hex).box(-B / 2, yb, b0, B / 2, yb + 3, b1, 'xXYzZ');
    return yb + 3;
  }
  use(mb, hex);
  mb.facadeBox(-w * 0.42, b0 - 0.4, w * 0.42, b1 + 0.4, yb, yb + 3, M.WIN_RIBBON, 2.4, 3);
  for (const s of [-1, 1]) {
    const a = s * w * 0.42,
      e = (s * B) / 2;
    use(mb, hex).box(
      Math.min(a, e),
      yb + (lod ? 0 : 0.02),
      b0 + 1.6,
      Math.max(a, e),
      yb + 1.2,
      b1 - 1.6,
      s > 0 ? 'XYzZy' : 'xYzZy',
    );
    if (!lod) mb.box(e - s * 2.2, yb + 1.2, b0 + 1.9, e - s * 0.1, yb + 2.7, b1 - 1.9, 'xXYzZ');
  }
  use(mb, roof).box(-w * 0.45, yb + 3, b0 - 0.9, w * 0.45, yb + 3.2, b1 + 0.9, lod ? 'xXYzZ' : 'xXyYzZ');
  mast(mb, 0, yb + 3.2, (b0 + b1) / 2, 8, 2.2, lod);
  if (!lod) {
    use(mb, C.white).sphere(w * 0.25, yb + 4.4, (b0 + b1) / 2, 1.1, 8, 5);
    mb.cyl(w * 0.25, yb + 3.2, (b0 + b1) / 2, 0.3, 0.6, 6, { cap: false });
    for (const s of [-1, 1]) lamp(mb, s * w * 0.4, yb + 3.4, b1, 0.5);
  }
  return yb + 3.2;
}
const foreMast = (mb, y, z, h, lod) => {
  if (lod < 2) {
    pole(mb, 0, y, z, h, 0.35, C.yellow, lod ? 4 : 6);
    if (!lod) use(mb, C.yellow).cbox(0, y + h * 0.7, z, 3, 0.3, 0.3, 'xXyYzZ');
  }
};
/** Winches, bollards, hatches and anchors of a forecastle. */
function foredeck(mb, H, z, w, lod) {
  if (lod) return;
  const y = H.deck(z);
  use(mb, C.green);
  for (const s of [-1, 1]) {
    mb.cbox(s * w * 0.28, y, z, 2.2, 1.4, 1.4);
    mb.push()
      .translate(s * w * 0.28 + 1.1, y + 0.9, z)
      .rotateZ(-PI / 2)
      .cyl(0, 0, 0, 0.8, 1.2, 10)
      .pop();
  }
  use(mb, C.dark);
  for (const s of [-1, 1])
    for (const d of [-6, 5]) {
      const Y = H.deck(z + d),
        x = s * H.half(z + d, Y) * 0.72;
      mb.cyl(x, Y, z + d, 0.32, 0.9, 8).cyl(x, Y, z + d + 1.1, 0.32, 0.9, 8);
    }
  use(mb, C.grey).cbox(0, y, z - 5, 2.4, 0.7, 2.4);
}
/** Draught marks and thruster signs would be a few pixels: only the anchors in their pockets are shown. */
function anchors(mb, H, y, z, lod) {
  if (lod) return;
  for (const s of [-1, 1]) {
    const x = s * (H.half(z, y) + 0.12);
    use(mb, C.ink).beam([x, y, z], [x + s * 0.25, y - 2.4, z], 0.5, 0.35);
    mb.beam([x + s * 0.2, y - 2.2, z - 1.3], [x + s * 0.2, y - 2.2, z + 1.3], 0.45, 0.45);
  }
}

// ------------------------------------------------------------------------------------------------ container ship
function container(mb, lod, rng, o) {
  const { L, B, H: hh, tiers, groups, houseZ, funZ, decks, z0, z1, pitch } = o,
    H = hull(
      mb,
      {
        L,
        B,
        H: hh,
        D: 3,
        bow: hh * 0.3,
        bowAt: 0.88,
        eb: 0.17,
        ew: 0.3,
        sb: 0.95,
        sw: 0.7,
        ts: 0.12,
        rake: L * 0.035,
        rakeS: L * 0.02,
        p: 2.1,
        bw: 1.3,
        deck: C.deck,
        bands: [
          [1.5, C.boot],
          [2.1, C.white],
          [0, null],
        ],
      },
      lod,
    );
  const w = B * 0.92,
    y = hh + 1.6;
  use(mb, C.deckGrey);
  mb.box(-w / 2, hh, z0 - 1, w / 2, y, z1 + 1, 'xXYzZ');
  const deep = 13; // hatch coamings
  const bays = [];
  for (let z = z0; z + 12.2 <= z1; z += pitch)
    if (Math.abs(z + 6 - houseZ) > deep && Math.abs(z + 6 - funZ) > deep) bays.push(z);
  const gw = w / groups;
  bays.forEach((z, i) => {
    const near = Math.min(1, (z1 - z) / (pitch * 3)),
      cap = Math.max(2, Math.round(tiers * lerp(0.62, 1, near))),
      g = [];
    for (let k = 0; k < groups; k++) g.push(Math.max(1, cap - rng.i(0, rng.chance(0.18) ? cap - 1 : 2)));
    const hw = H.half(z + (z > 0 ? 12 : 0), hh) - 0.75;
    if (lod) {
      const h = y + 2.6 * Math.round(g.reduce((a, b) => a + b, 0) / groups),
        x = Math.min(w / 2, hw);
      if (lod > 1 && i % 3) return;
      const len = lod > 1 ? Math.min(pitch * 3, z1 - z) - 1.5 : 12.2;
      mb.setSeed(rng.i(0, 255));
      use(mb, rng.pick([0xc8705a, 0x5a86b8, 0xd8b45a, 0x6ea58a, 0xc3ccd2]));
      if (lod > 1) {
        mb.box(-x, y, z, x, h, z + len, 'xXYzZ');
        return;
      }
      mb.facadeBox(-x, z, x, z + len, y, h, M.CONTAINER, 12.2, 2.6);
      mb.facadeBox(x, z, x, z, y, h, -1);
      use(mb, 0xb9aaa0);
      mb.box(-x, h, z, x, h, z + len, 'Y');
      return;
    }
    for (let k = 0; k < groups; k++) {
      const x0 = -w / 2 + k * gw,
        x1 = x0 + gw;
      if (Math.max(-x0, x1) > hw + 0.1) g[k] = 0;
    }
    g.push(0);
    g[-1] = 0;
    for (let k = 0; k < groups; k++) {
      const h = y + g[k] * 2.6,
        l = y + (k ? g[k - 1] : 0) * 2.6,
        r = y + g[k + 1] * 2.6,
        x0 = -w / 2 + k * gw,
        x1 = x0 + gw;
      if (!g[k]) continue;
      mb.setSeed(rng.i(0, 255));
      const hex = rng.pick([0xc8705a, 0x5a86b8, 0xd8b45a, 0x6ea58a, 0xc3ccd2, 0xe08a4e, 0x7d8fb0, 0xefe9da]);
      use(mb, hex);
      mb.facade(x0, z + 12.2, x1, z + 12.2, y, h, M.CONTAINER, 2.44, 2.6);
      mb.facade(x1, z, x0, z, y, h, M.CONTAINER, 2.44, 2.6);
      if (h > l) mb.facade(x0, z, x0, z + 12.2, l, h, M.CONTAINER, 12.2, 2.6);
      if (h > r) mb.facade(x1, z + 12.2, x1, z, r, h, M.CONTAINER, 12.2, 2.6);
      const n = Math.round(gw / 2.44),
        u = gw / n;
      for (let q = 0; q < n; q++) {
        use(mb, q % 2 ? hex : rng.pick([0xc8705a, 0x5a86b8, 0xd8b45a, 0x6ea58a, 0xc3ccd2, 0xefe9da])).box(
          x0 + q * u,
          h,
          z,
          x0 + (q + 1) * u,
          h,
          z + 12.2,
          'Y',
        );
      }
    }
    if (i % 2 === 0)
      use(mb, C.grey).box(-hw, hh + 0.02, z - 1.15, hw, y + 2.6 * Math.max(2, cap - 3), z - 0.45, 'xXYzZ'); // lashing bridge
  });
  mb.setSeed(0);
  const t = tower(mb, houseZ - 6, houseZ + 6, B * 0.86, hh, decks, B + 1, lod);
  if (funZ !== houseZ) {
    house(
      mb,
      -B * 0.32,
      funZ - 7,
      B * 0.32,
      funZ + 7,
      hh,
      hh + decks * 1.7,
      { mat: M.WIN_SMALL, bay: 6, fh: 2.9 },
      lod,
    );
    funnel(mb, 0, hh + decks * 1.7 + 0.12, funZ, 6, 9, 11, { hex: C.white }, lod);
  } else funnel(mb, 0, hh + decks * 2.4, houseZ - 9, 5, 6, 9, {}, lod);
  if (!lod) for (const s of [-1, 1]) lifeboat(mb, s * (B * 0.43 + 1.9), hh + 8, houseZ, 9, lod);
  foredeck(mb, H, L * 0.445, B, lod);
  anchors(mb, H, hh * 1.02, L * 0.43, lod);
  foreMast(mb, H.deck(L * 0.47), L * 0.47, 11, lod);
  return t;
}
// ------------------------------------------------------------------------------------------------ bulk carrier with four deck cranes
function bulk(mb, lod) {
  const L = 225,
    B = 32,
    h = 10,
    H = hull(
      mb,
      {
        L,
        B,
        H: h,
        D: 3,
        bow: 3,
        bowAt: 0.9,
        eb: 0.1,
        ew: 0.17,
        sb: 0.95,
        sw: 0.7,
        ts: 0.12,
        rake: 4,
        rakeS: 4,
        p: 2.2,
        bw: 1,
        deck: C.deck,
        bands: [
          [2.2, C.boot],
          [2.7, C.white],
          [0, null],
        ],
      },
      lod,
    );
  for (let i = 0; i < 7; i++) {
    const z = -62 + i * 24;
    use(mb, 0xc9d4d2);
    if (lod > 1) {
      if (i === 0) mb.box(-9, h, -70, 9, h + 2.4, 90, 'xXYzZ');
      continue;
    }
    mb.cbox(0, h, z, 18, 2, 17);
    if (!lod) {
      use(mb, 0x8fb096);
      for (const s of [-1, 1])
        mb.box(s > 0 ? 0.06 : -8.6, h + 2.02, z - 8.1, s > 0 ? 8.6 : -0.06, h + 2.7, z + 8.1, 'xXyYzZ');
      use(mb, 0x7d9c85);
      for (let k = -3; k <= 3; k++)
        for (const s of [-1, 1])
          mb.box(
            s > 0 ? 0.4 : -8.3,
            h + 2.7,
            z + k * 2.3 - 0.12,
            s > 0 ? 8.3 : -0.4,
            h + 2.9,
            z + k * 2.3 + 0.12,
            'xXYzZ',
          );
    }
  }
  for (let i = 0; i < 4; i++)
    if (lod < 2) deckCrane(mb, 0, h, -50 + i * 48 - (i > 1 ? 0 : 0) - 0, 19, 22, 0, C.yellow, lod);
  tower(mb, -98, -84, 25, h, 5, B + 1, lod);
  funnel(mb, 0, h, -103, 6, 7, 21, {}, lod);
  if (!lod) {
    use(mb, C.steel).cbox(0, h, -109, 1.2, 9, 1.2);
    lifeboat(mb, 0, h + 8.4, -109.5, 8, lod);
    railing(
      mb,
      [
        [-15.4, h + 1, -70],
        [-15.4, h + 1, 70],
      ],
      { step: 14, h: 0.5, bars: 0 },
      lod,
    );
  }
  foredeck(mb, H, 100, 24, lod);
  anchors(mb, H, 11, 101, lod);
  foreMast(mb, H.deck(106), 106, 10, lod);
}
// ------------------------------------------------------------------------------------------------ car carrier
function carCarrier(mb, lod) {
  const L = 200,
    B = 32,
    h = 29,
    H = hull(
      mb,
      {
        L,
        B,
        H: h,
        D: 3,
        eb: 0.16,
        ew: 0.3,
        sb: 0.97,
        sw: 0.8,
        ts: 0.1,
        rake: 3,
        rakeS: 3,
        p: 2.6,
        bw: 0,
        deck: C.pale,
        bands: [
          [1.6, C.boot],
          [2.2, C.white],
          [15, null],
          [15.8, C.white],
          [28.2, 0xf1f0ea],
          [0, null],
        ],
      },
      lod,
    );
  const box = (z0, z1, w, d) =>
    house(mb, -w / 2, z0, w / 2, z1, h, h + d, { mat: M.WIN_RIBBON, bay: 2.6, fh: 2.9 }, lod);
  box(56, 80, 27, 2.9);
  mast(mb, 0, h + 3, 70, 9, 2.4, lod);
  funnel(mb, 7, h, -66, 5, 8, 8, {}, lod);
  if (lod > 1) return;
  use(mb, 0xc3ccd2);
  for (let i = 0; i < 7; i++)
    for (const s of [-1, 1]) {
      if (lod && i % 2) continue;
      mb.cbox(s * 11.5, h, -72 + i * 18, 2.6, 2.2, 3.4);
      if (!lod) {
        use(mb, C.steel).cbox(s * 11.5, h + 2.2, -72 + i * 18, 3, 0.3, 3.8, 'xXyYzZ');
        use(mb, 0xc3ccd2);
      }
    }
  use(mb, 0xd6dde1);
  for (const s of [-1, 1]) {
    mb.box(
      s > 0 ? B / 2 - 0.4 : -B / 2 - 0.15,
      9.5,
      -64,
      s > 0 ? B / 2 + 0.15 : -B / 2 + 0.4,
      11,
      30,
      s > 0 ? 'XyYzZ' : 'xyYzZ',
    );
    if (lod) continue;
    for (let i = 0; i < 10; i++) {
      const z = -60 + i * 9.4;
      use(mb, C.dark);
      mb.box(
        s > 0 ? B / 2 + 0.15 : -B / 2 - 0.21,
        9.8,
        z,
        s > 0 ? B / 2 + 0.21 : -B / 2 - 0.15,
        10.7,
        z + 3,
        s > 0 ? 'XyYzZ' : 'xyYzZ',
      );
    }
    use(mb, 0xd6dde1);
  }
  use(mb, C.steel);
  mb.beam([-11.5, 6.4, -L / 2 + 1.5], [-11.5, 24, -L / 2 - 0.6], 8, 1.1);
  if (lod) return;
  for (const x of [-14.6, -8.4]) use(mb, C.yellow).beam([x, 7, -L / 2 + 0.2], [x, 23, -L / 2 - 1.7], 0.6, 0.5); // folded stern ramp
  for (const s of [-1, 1]) lifeboat(mb, s * 12, h + 0.6, 45, 8, lod);
  railing(
    mb,
    [
      [-14.8, h, -92],
      [14.8, h, -92],
    ],
    {},
    lod,
  );
  for (const s of [-1, 1])
    railing(
      mb,
      [
        [s * 15.6, h, -78],
        [s * 15.6, h, 52],
      ],
      { step: 6 },
      lod,
    );
  anchors(mb, H, 15, 85, lod);
}
// ------------------------------------------------------------------------------------------------ gas tanker with four spheres
function lng(mb, lod) {
  const L = 290,
    B = 46,
    h = 14,
    H = hull(
      mb,
      {
        L,
        B,
        H: h,
        D: 3,
        bow: 3,
        bowAt: 0.9,
        eb: 0.13,
        ew: 0.24,
        sb: 0.9,
        sw: 0.65,
        ts: 0.13,
        rake: 5,
        rakeS: 4,
        p: 2.3,
        bw: 0.8,
        deck: C.deck,
        bands: [
          [2, C.boot],
          [2.7, C.white],
          [0, null],
        ],
      },
      lod,
    ),
    sh = [28, 12, 6][lod],
    sr = [9, 4, 2][lod];
  for (let i = 0; i < 4; i++) {
    const z = -48 + i * 43.5;
    if (lod < 2) use(mb, 0xe8eceb).cyl(0, h, z, 20.6, 5, sh, { cap: false });
    use(mb, C.white);
    mb.push()
      .translate(0, lod > 1 ? h : h + 5, z)
      .scale(1, lod > 1 ? 1.17 : 0.92, 1)
      .sphere(0, 0, 0, 20, sh, sr, { half: true })
      .pop();
    if (lod) continue;
    use(mb, C.grey).cyl(0, h + 5 + 18.2, z, 3, 1.4, 14);
    use(mb, 0xe8eceb).cyl(0, h + 4.98, z, 21.2, 0.5, sh, { capBottom: true });
  }
  if (lod < 2) {
    use(mb, C.grey).box(-1.5, h + 24.8, -74, 1.5, h + 25.6, 106, 'xXyYzZ');
    if (!lod) {
      for (const s of [-1, 1])
        railing(
          mb,
          [
            [s * 1.45, h + 25.6, -73],
            [s * 1.45, h + 25.6, 105],
          ],
          { step: 9 },
          lod,
        );
      for (let i = 0; i < 5; i++) use(mb, C.steel).cbox(0, h, -69.8 + i * 43.5, 1.6, 24.8, 1.6, 'xXzZ');
      use(mb, C.steel);
      for (let k = 0; k < 4; k++)
        for (const s of [-1, 1]) {
          mb.push()
            .translate(s * 21.4, h + 2.4, 14 + k * 3)
            .rotateZ((-s * PI) / 2)
            .cyl(0, 0, 0, 0.55, 1.6, 10)
            .pop();
        }
      deckCrane(mb, 17, h, 10, 12, 14, PI, C.yellow, lod);
    }
  }
  tower(mb, -112, -96, 36, h, 9, B + 1, lod);
  funnel(mb, 0, h + 12, -121, 9, 10, 17, {}, lod);
  if (lod < 2) house(mb, -11, -130, 11, -112.6, h, h + 12, { bay: 5, fh: 3 }, lod);
  if (!lod) for (const s of [-1, 1]) lifeboat(mb, s * 20.4, h + 9, -104, 10, lod);
  foredeck(mb, H, 130, 30, lod);
  anchors(mb, H, 15, 130, lod);
  foreMast(mb, H.deck(137), 137, 12, lod);
}
// ------------------------------------------------------------------------------------------------ product tanker
function tanker(mb, lod) {
  const L = 175,
    B = 29,
    h = 8,
    H = hull(
      mb,
      {
        L,
        B,
        H: h,
        D: 3,
        bow: 3,
        bowAt: 0.88,
        eb: 0.12,
        ew: 0.22,
        sb: 0.9,
        sw: 0.65,
        ts: 0.13,
        rake: 4,
        rakeS: 4,
        p: 2.2,
        bw: 0,
        deck: C.deck,
        bands: [
          [1.8, C.boot],
          [2.3, C.white],
          [0, null],
        ],
      },
      lod,
    );
  tower(mb, -78, -62, 22, h, 5, B + 1, lod);
  funnel(mb, 0, h, -83, 6, 7, 20, {}, lod);
  if (lod > 1) {
    use(mb, C.steel).box(-3, h, -58, 3, h + 2, 66, 'xXYzZ');
    return;
  }
  use(mb, C.steel);
  for (let i = 0; i < (lod ? 1 : 6); i++) {
    const x = lod ? 0 : -3.5 + i * 1.4;
    if (lod) mb.box(-4, h + 0.8, -58, 4, h + 2, 66, 'xXYzZ');
    else
      mb.tube(
        [
          [x, h + 1.4, -58],
          [x, h + 1.4, 66],
        ],
        0.36,
        6,
      );
  }
  if (lod) return;
  for (let z = -52; z < 66; z += 12) {
    use(mb, C.steel).cbox(0, h, z, 9, 1, 0.5, 'xXYzZ');
    for (const s of [-1, 1]) {
      use(mb, 0xd8c9a8).cyl(s * 9, h, z + 5, 1.1, 1.2, 10);
      use(mb, C.red).cyl(s * 6.4, h, z + 2, 0.25, 1.6, 6);
    }
  }
  use(mb, C.steel);
  for (let k = 0; k < 5; k++) mb.box(-13.6, h + 1.9, -2 + k * 2.2, 13.6, h + 2.6, -1.4 + k * 2.2, 'xXyYzZ');
  deckCrane(mb, 0, h, 14, 11, 12, 0.6, C.yellow, lod);
  use(mb, 0xc3ccd2).box(-1, h + 3, -58, 1, h + 3.25, 70, 'xXyYzZ');
  for (let z = -56; z < 70; z += 10.5) mb.cbox(1.4, h, z, 0.25, 3, 0.25, 'xXzZ');
  railing(
    mb,
    [
      [-1, h + 3.25, -58],
      [-1, h + 3.25, 70],
    ],
    { step: 8 },
    lod,
  );
  for (const s of [-1, 1])
    railing(
      mb,
      [
        [s * 14, h, -58],
        [s * 14, h, 62],
      ],
      { step: 6 },
      lod,
    );
  use(mb, C.steel);
  mb.cbox(0, h, -87, 1.2, 8, 1.2);
  foredeck(mb, H, 78, 22, lod);
  anchors(mb, H, 9, 78, lod);
  foreMast(mb, H.deck(83), 83, 9, lod);
}
// ------------------------------------------------------------------------------------------------ coastal freighter
function freighter(mb, lod) {
  const L = 92,
    B = 15,
    h = 4.6,
    H = hull(
      mb,
      {
        L,
        B,
        H: h,
        D: 2,
        bow: 3.2,
        bowAt: 0.84,
        stern: 1.4,
        eb: 0.16,
        ew: 0.27,
        sb: 0.85,
        sw: 0.6,
        ts: 0.14,
        rake: 4,
        rakeS: 3,
        p: 2,
        bw: 1,
        deck: C.deckGreen,
        bands: [
          [0.9, C.boot],
          [1.25, C.white],
          [0, null],
        ],
      },
      lod,
    ),
    y = h + 1.8;
  use(mb, 0xd8dedd).box(-5.4, h, -22, 5.4, y, 32, 'xXYzZ');
  if (lod < 2) {
    for (let i = 0; i < 2; i++) {
      const z0 = -21 + i * 27;
      for (let k = 0; k < (lod ? 1 : 6); k++)
        use(mb, k % 2 ? 0x8fb096 : 0x86a88e).box(
          -5,
          y + 0.02,
          z0 + k * 4.2,
          5,
          y + 0.8,
          z0 + (lod ? 25 : k * 4.2 + 4.1),
          'xXYzZ',
        );
    }
    if (!lod) {
      deckCrane(mb, 0, h, 34.5, 13, 20, PI, C.yellow, lod);
      for (const s of [-1, 1])
        railing(
          mb,
          [
            [s * 7.1, h + 1, -20],
            [s * 7.1, h + 1, 28],
          ],
          { h: 0.4, bars: 0, step: 5 },
          lod,
        );
    }
  }
  tower(mb, -40, -29, 11.5, h + 1, 2, B + 0.6, lod);
  if (lod < 2) house(mb, -5, -42.5, 5, -40.6, h + 1, h + 4, { over: 0 }, lod);
  funnel(mb, 0, h + 1, -41.6, 3, 3.6, 10, {}, lod);
  if (!lod) {
    lifeboat(mb, 6.6, h + 6, -36, 5.5, lod);
    foredeck(mb, H, 39, 11, lod);
  }
  anchors(mb, H, 6, 39, lod);
  foreMast(mb, H.deck(42), 42, 7, lod);
}
// ------------------------------------------------------------------------------------------------ cruise liner
function cruise(mb, lod, rng) {
  const L = 296,
    B = 37,
    h = 15,
    H = hull(
      mb,
      {
        L,
        B,
        H: h,
        D: 3,
        bow: 4,
        bowAt: 0.84,
        eb: 0.24,
        ew: 0.36,
        sb: 0.93,
        sw: 0.7,
        ts: 0.12,
        rake: 12,
        rakeS: 5,
        p: 1.9,
        bw: 1.1,
        deck: C.teak,
        bands: lod
          ? [
              [1.2, C.boot],
              [1.8, C.white],
              [0, C.navy],
            ]
          : [
              [1.2, C.boot],
              [1.8, C.white],
              [8.6, C.navy],
              [9.2, 0xf2c33c],
              [0, C.white],
            ],
      },
      lod,
    );
  // tiers of the superstructure: rounded towards the bow, stepped at both ends
  const front = (x, z0, z1, r) => {
    const n = lod > 1 ? 2 : lod ? 4 : 8,
      P = [[-x, z0]];
    for (let i = 0; i <= n; i++) {
      const a = PI - (i / n) * PI;
      P.push([Math.cos(a) * x, z1 - r + Math.sin(a) * r]);
    }
    P.push([x, z0]);
    return P;
  };
  const T = [
    [17.9, -128, 96, 26, h, h + 8.7, M.WIN_HOTEL],
    [16.9, -118, 88, 24, h + 8.7, h + 26.1, M.BALCONY_GLASS],
    [15.9, -104, 78, 20, h + 26.1, h + 31.9, M.WIN_RIBBON],
  ];
  for (const [x, a, b, r, y0, y1, mat] of T) {
    const P = front(x, a, b, r);
    use(mb, C.white);
    if (lod > 1) mb.prism(P, y0, y1);
    else {
      mb.prism(P, y0, y1, { top: false, sideMat: mat, bay: mat === M.BALCONY_GLASS ? 3 : 3.4, floorH: 2.9 });
      use(mb, y1 > h + 30 ? 0xd3ae82 : C.pale);
      mb.poly(P, y1);
      if (!lod) {
        use(mb, C.white);
        const R = front(x - 0.15, a + 0.3, b - 0.15, r);
        railing(
          mb,
          R.map((q) => [q[0], y1, q[1]]),
          { step: 5, h: 1.2 },
          lod,
        );
      }
    }
  }
  if (lod < 2) {
    use(mb, C.white);
    mb.facade(-19.4, 72, 19.4, 72, h + 23.2, h + 26, M.WIN_RIBBON, 2.4, 2.8);
    mb.box(-19.4, h + 23.2, 66, 19.4, h + 26, 71.98, 'xXyYz');
  } // bridge wings
  const y = h + 31.9;
  if (lod < 2)
    for (const s of [-1, 1])
      for (let i = 0; i < (lod ? 5 : 9); i++)
        lifeboat(mb, s * 18.95, h + 1.2 + (lod ? 0 : 0), -86 + i * (lod ? 32 : 17), 13, Math.max(lod, 1), C.orange);
  // funnel with a wing, sun deck, pool, slide, glass dome, sports net
  use(mb, C.white).box(-8, y, -84, 8, y + 5, -58, 'xXYzZ');
  funnel(mb, 0, y + 5, -70, 9, 16, 12, { band: C.navy, rake: 0.5 }, lod);
  if (lod > 1) return;
  use(mb, C.white).beam([-13, y + 12, -73], [13, y + 12, -73], 5, 0.7);
  mast(mb, 0, y, 60, 12, 3, lod);
  use(mb, C.sky, M.GLASS_ROOF).sphere(0, y, 36, 9, lod ? 8 : 18, lod ? 3 : 6, { half: true, sy: 0.7 });
  if (lod) {
    use(mb, 0x5fc4ea).cbox(0, y, 2, 12, 0.4, 24);
    return;
  }
  use(mb, C.white).cbox(0, y, 2, 16, 0.5, 28);
  use(mb, 0x5fc4ea, M.WATER_STILL).cbox(0, y + 0.54, 2, 12, 0.1, 24, 'Y');
  use(mb, 0xd8f0f8).cyl(-10.5, y, -8, 2, 0.8, 12).cyl(10.5, y, -8, 2, 0.8, 12);
  const S = [];
  for (let i = 0; i <= 26; i++) {
    const a = i * 0.62;
    S.push([Math.cos(a) * 5 + 2, y + 12 - i * 0.42, -30 + Math.sin(a) * 5]);
  }
  use(mb, 0xf2a03c).tube(S, 0.55, 6);
  use(mb, C.white).cyl(2, y, -30, 0.5, 13, 8);
  mb.cbox(7, y + 12.2, -30, 4, 0.3, 4, 'xXyYzZ');
  mb.cbox(8.4, y, -30, 0.5, 12.2, 0.5, 'xXzZ');
  for (let i = 0; i < 22; i++)
    for (const s of [-1, 1]) {
      const z = -13 + i * 1.5;
      use(mb, i % 3 ? 0xf6f4ee : 0x7fb0e6).cbox(s * 10.6, y, z, 1.9, 0.4, 0.7);
    }
  for (let i = 0; i < 7; i++)
    for (const s of [-1, 1]) {
      const z = -10 + i * 4;
      use(mb, C.white).cyl(s * 13, y, z, 0.05, 2.2, 5, { cap: false });
      use(mb, [0xf2c33c, 0xdd5244, 0x57a878][i % 3]).cyl(s * 13, y + 2.2, z, 1.4, 0.5, 8, { r1: 0, capBottom: true });
    }
  use(mb, 0x57a878, M.COURT).cbox(0, y, -46, 20, 0.12, 14, 'xXYzZ');
  foredeck(mb, H, 128, 22, lod);
  anchors(mb, H, 11, 122, lod);
  use(mb, 0x57a878).cyl(0, H.deck(112), 112, 7, 0.15, 20);
  mast(mb, 0, H.deck(136), 136, 8, 2, lod);
  // string of lights over the top, lit at night only
  const W = [
    [0, H.deck(136) + 8, 136],
    [0, y + 12, 60],
    [0, y + 16.5, -76],
    [0, h + 9.4, -127],
  ];
  for (let k = 0; k < 3; k++) {
    const a = W[k],
      b = W[k + 1],
      n = Math.round(Math.hypot(b[1] - a[1], b[2] - a[2]) / 7),
      at = (i) => {
        const u = i / n;
        return [0, lerp(a[1], b[1], u) - 4 * u * (1 - u) * n * 0.16, lerp(a[2], b[2], u)];
      };
    for (let i = 0; i < n; i++) {
      const p = at(i),
        q = at(i + 1);
      use(mb, C.grey).beam(p, q, 0.12, 0.12, false);
      if (i) use(mb, 0xffe9c0, M.EMISSIVE).cbox(0, p[1] - 0.6, p[2], 0.45, 0.45, 0.45, 'xXyYzZ');
    }
  }
}
// ------------------------------------------------------------------------------------------------ long distance car ferry
function carFerry(mb, lod) {
  const L = 142,
    B = 22,
    h = 9,
    H = hull(
      mb,
      {
        L,
        B,
        H: h,
        D: 2.5,
        bow: 2.4,
        bowAt: 0.82,
        eb: 0.22,
        ew: 0.36,
        sb: 0.95,
        sw: 0.75,
        ts: 0.12,
        rake: 7,
        rakeS: 2,
        p: 2,
        bw: 1,
        deck: C.deckGreen,
        bands: [
          [1, C.boot],
          [1.5, C.white],
          [5.6, null],
          [6.1, C.white],
          [6.8, null],
          [0, C.white],
        ],
      },
      lod,
    );
  house(mb, -10, -64, 10, 38, h, h + 8.4, { mat: M.WIN_HOTEL, bay: 3, fh: 2.8, roof: C.deckGreen, over: 0.4 }, lod);
  house(
    mb,
    -8.6,
    -34,
    8.6,
    32,
    h + 8.4 + (lod ? 0 : 0.12),
    h + 11.4,
    { mat: M.WIN_RIBBON, bay: 3, fh: 3, roof: C.deckGreen, over: 0.3 },
    lod,
  );
  if (lod > 1) {
    use(mb, C.white).box(-5, h + 11.4, -28, 5, h + 19, -20, 'xXYzZ');
    return;
  }
  use(mb, C.white);
  mb.facadeBox(-11.4, 26, 11.4, 33.4, h + 11.54, h + 14.2, M.WIN_RIBBON, 2.2, 2.7);
  mb.box(-11.8, h + 14.2, 25.6, 11.8, h + 14.4, 33.9, 'xXyYzZ');
  mast(mb, 0, h + 14.4, 29, 8, 2, lod);
  for (const s of [-1, 1]) funnel(mb, s * 5, h + 11.5, -24, 3.6, 7, 7.4, {}, lod);
  if (lod) {
    return;
  }
  for (const s of [-1, 1]) {
    for (let i = 0; i < 3; i++) lifeboat(mb, s * 9.6, h + 8.9, -56 + i * 9 + 0, 7, lod);
    railing(
      mb,
      [
        [s * 9.9, h + 8.52, -63],
        [s * 9.9, h + 8.52, 37],
      ],
      { step: 5 },
      lod,
    );
    railing(
      mb,
      [
        [s * 8.4, h + 11.5, -33],
        [s * 8.4, h + 11.5, 22],
      ],
      { step: 5 },
      lod,
    );
    for (let i = 0; i < 12; i++) pane(mb, 'x', s * 11.03, -40 + i * 5, -38.6 + i * 5, 7.4, 8.3, s, C.dark, M.PLAIN);
  }
  use(mb, 0xc3ccd2).beam([0, 1.6, -L / 2 + 1.4], [0, 9.6, -L / 2 - 0.3], 9, 0.6);
  for (let i = 0; i < 8; i++)
    use(mb, i % 2 ? C.orange : C.white).cyl(i % 2 ? -7.4 : 7.4, h + 8.52, -50 + i * 2.4, 0.5, 1.1, 8);
  foredeck(mb, H, 54, 15, lod);
  anchors(mb, H, 7.6, 56, lod);
  mast(mb, 0, H.deck(63), 63, 6, 1.4, lod);
}

export const ships = {
  ship_container: {
    zh: '集装箱船',
    size: [40, 50, 300],
    air: 52,
    draft: 13,
    budget: 3.4,
    tint: [0x4d7fb8, 0x55986f, 0xd0604f, 0x6a7fa8, 0x4fa0a8],
    build: (mb, l, r) =>
      container(mb, l, r, {
        L: 300,
        B: 40,
        H: 11,
        tiers: 7,
        groups: 5,
        houseZ: 62,
        funZ: -92,
        decks: 10,
        z0: -140,
        z1: 116,
        pitch: 14.4,
      }),
    lights: steam(41, 41.6, 64, 25, 141, 52, 64, 13, -149),
    plates: [
      ['bow', 9, 24, 26, 2.6],
      [20.06, 6.4, -20, PI / 2, 92, 6.6, 1],
      [-20.06, 6.4, -20, -PI / 2, 92, 6.6, 1],
    ],
  },
  ship_feeder: {
    zh: '支线集装箱船',
    size: [23, 30, 148],
    air: 31,
    draft: 8,
    budget: 2.6,
    tint: [0xd0604f, 0x4d7fb8, 0x6a9a7a, 0x8a7fb0],
    build: (mb, l, r) =>
      container(mb, l, r, {
        L: 148,
        B: 23,
        H: 7,
        tiers: 4,
        groups: 4,
        houseZ: -58,
        funZ: -58,
        decks: 5,
        z0: -47,
        z1: 58,
        pitch: 13.6,
      }),
    lights: steam(24, 24, -54, 18, 69, 31, -56, 8, -73),
    plates: [
      ['bow', 5.6, 14, 15, 1.6],
      [11.56, 4.5, 0, PI / 2, 40, 2.9, 1],
      [-11.56, 4.5, 0, -PI / 2, 40, 2.9, 1],
    ],
  },
  ship_bulk: {
    zh: '散货船',
    size: [32, 35, 225],
    air: 36,
    draft: 12,
    budget: 1.9,
    tint: [0x5f8f86, 0xc8685a, 0x5b7fae, 0x7a7f9a],
    build: bulk,
    lights: steam(33, 26, -88, 25, 106, 37, -90, 11, -112),
    plates: [['bow', 8, 13, 18, 2]],
  },
  ship_carcarrier: {
    zh: '汽车运输船',
    size: [32, 41, 200],
    air: 42,
    draft: 9,
    budget: 1.6,
    tint: [0x4f86c6, 0x5aa38c, 0x6b7cae],
    build: carCarrier,
    lights: steam(32, 31, 78, 34, 82, 41, 70, 27, -99),
    plates: [
      [16.06, 20.6, -8, PI / 2, 100, 9, 1],
      [-16.06, 20.6, -8, -PI / 2, 100, 9, 1],
    ],
  },
  ship_lng: {
    zh: '液化天然气船',
    size: [46, 58, 290],
    air: 60,
    draft: 12,
    budget: 3.5,
    tint: [0x4d86c4, 0xd06a55, 0x4f9a92],
    build: lng,
    lights: steam(47, 41, -98, 29, 137, 60, -100, 15, -144),
    plates: [
      ['bow', 11, 18, 24, 2.6],
      [23.06, 8.4, 20, PI / 2, 44, 5.4, 2],
      [-23.06, 8.4, 20, -PI / 2, 44, 5.4, 2],
    ],
  },
  ship_tanker: {
    zh: '成品油轮',
    size: [29, 33, 175],
    air: 34,
    draft: 10,
    budget: 1.9,
    tint: [0xc8685a, 0x5b7fae, 0x5a9a80],
    build: tanker,
    lights: steam(30, 24, -66, 20, 83, 34, -70, 9, -87),
    plates: [['bow', 6.4, 11, 16, 1.8]],
  },
  ship_freighter: {
    zh: '近海货船',
    size: [15, 21, 92],
    air: 22,
    draft: 5,
    budget: 1.9,
    tint: [0x5b7fae, 0xc8685a, 0x5a9a80, 0x7f8fa3, 0xd29a50],
    build: freighter,
    lights: steam(16, 13, -31, 15, 42, 21, -33, 7, -45),
    plates: [['bow', 4.6, 6, 10, 1.1]],
  },
  ship_cruise: {
    zh: '邮轮',
    size: [39, 65, 296],
    air: 66,
    draft: 8,
    budget: 4,
    build: cruise,
    lights: steam(38, 40, 70, 28, 136, 60, 60, 17, -147),
    plates: [['bow', 12.2, 15, 30, 2.8]],
  },
  ferry_car: {
    zh: '汽车渡轮',
    size: [24, 31, 142],
    air: 32,
    draft: 6,
    budget: 2,
    tint: [0x3f86c8, 0xe0684e, 0x3fa08c],
    build: carFerry,
    lights: steam(23, 22.6, 32, 17, 63, 31, 29, 11, -70),
    plates: [['bow', 8.1, 8, 14, 1.5]],
  },
};
