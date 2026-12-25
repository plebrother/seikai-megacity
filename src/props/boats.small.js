// Small craft: ferries, river and canal boats, work boats, yachts, park boats. Same conventions as boats.ships.js.
// `air`: height that must pass below a bridge. River boats stay under 3 m, canal boats under 1.7 m (people sit).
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
  arch,
  archEnd,
  person,
  lifeRing,
  fenders,
  lamp,
  pane,
  funnel,
  deckCrane,
  loft,
} from './boats.kit.js';

const steam = (B, y, z, top, zt, L) => [
  [0, top, zt, 0],
  [B / 2, y, z, 1],
  [-B / 2, y, z, 2],
  [0, y, -L / 2 + 0.3, 3],
];
const SHIRTS = [0xe8685a, 0x7fb0e6, 0xf2c33c, 0xf6f4ee, 0x8cc66e, 0xf2a9c0, 0x9b8fd0];
const crowd = (mb, r, P, lod, sit = true, p = 0.7) => {
  for (const [x, y, z, a] of P) {
    const on = r.chance(p),
      c = r.pick(SHIRTS);
    if (on && !lod) person(mb, x, y, z, a, c, sit);
  }
};

/** Two-deck passenger ferry. */
function ferry(mb, lod, r) {
  const h = 2.2,
    H = hull(
      mb,
      {
        L: 38,
        B: 9,
        H: h,
        bow: 1.1,
        bowAt: 0.8,
        eb: 0.24,
        ew: 0.38,
        sb: 0.95,
        sw: 0.8,
        rake: 2.6,
        rakeS: 0.6,
        bw: 0.5,
        deck: C.deckGrey,
        bands: [
          [0.35, C.boot],
          [0.55, C.white],
          [1.5, null],
          [0, C.white],
        ],
      },
      lod,
    );
  house(
    mb,
    -3.9,
    -16,
    3.9,
    10,
    h,
    h + 2.7,
    { mat: M.WIN_RIBBON, bay: 2.2, fh: 2.7, roof: C.deckGreen, over: 0.25 },
    lod,
  );
  const y = h + 2.7 + (lod ? 0 : 0.12);
  house(mb, -3.3, -4, 3.3, 7, y, y + 2.4, { mat: M.WIN_RIBBON, bay: 2, fh: 2.4, over: 0.3 }, lod);
  if (lod > 1) return;
  mast(mb, 0, y + 2.5, 3, 4.2, 1, lod);
  funnel(mb, 0, y, -8, 1.6, 2.4, 2.4, { rake: 0.2 }, lod);
  if (lod) return;
  for (const s of [-1, 1]) {
    railing(
      mb,
      [
        [s * 3.9, y, -15.8],
        [s * 3.9, y, 9.8],
      ],
      {},
      lod,
    );
    lifeRing(mb, s * 3.95, h + 0.7, 7.2, (s * PI) / 2);
    fenders(mb, s * 4.55, 1.1, [-12, -4, 4], 0.32);
  }
  railing(
    mb,
    [
      [-3.9, y, -15.8],
      [3.9, y, -15.8],
    ],
    {},
    lod,
  );
  const P = [];
  for (let i = 0; i < 3; i++) {
    use(mb, C.sky).box(-3.2, y, -14.4 + i * 1.7, 3.2, y + 0.42, -13.9 + i * 1.7, 'xXYzZ');
    for (let k = -2; k <= 2; k++) P.push([k * 1.2, y + 0.42, -14.1 + i * 1.7, 0]);
  }
  crowd(mb, r, P, lod, true, 0.5);
  lamp(mb, 0, y + 2.7, 6.9, 0.3);
}
/** Glass river boat: low, long, glass vault with white ribs. v: 1 = silver drop shape. */
function river(mb, lod, r, v = 0) {
  const L = v ? 30 : 34,
    B = v ? 7.6 : 7,
    h = 1.05;
  hull(
    mb,
    {
      L,
      B,
      H: h,
      D: 0.7,
      bow: v ? 0 : 0.5,
      bowAt: 0.84,
      eb: v ? 0.4 : 0.22,
      ew: v ? 0.48 : 0.34,
      sb: v ? 0.6 : 0.92,
      sw: v ? 0.5 : 0.8,
      ts: v ? 0.4 : 0.16,
      rake: 1.2,
      rakeS: 0.5,
      p: 2,
      deck: C.pale,
      bands: [
        [0.22, C.boot],
        [0.36, C.white],
        [0, null],
      ],
    },
    lod,
  );
  const a = v ? -13 : -13.4,
    b = v ? 12.6 : 10.6,
    top = 1.72,
    w0 = B / 2 - 0.45,
    prof = v
      ? (z) => {
          const q = Math.max(0.04, 1 - Math.abs((z + 0.5) / 14) ** 2.4);
          return [w0 * q ** 0.7, top * q ** 0.8];
        }
      : (z) => [w0, top - Math.max(0, z - 7) * 0.12],
    n = lod > 1 ? 2 : lod ? 5 : v ? 14 : 8,
    Z = [];
  for (let i = 0; i <= n; i++) Z.push(lerp(a, b, i / n));
  if (v) use(mb, lod ? C.sky : 0xb5d8f2, M.GLASS);
  else use(mb, 0xb5d8f2, lod > 1 ? M.GLASS : M.GLASS_ROOF);
  const seg = lod > 1 ? 3 : lod ? 5 : 10;
  arch(mb, Z, prof, h, seg, 0.55);
  for (const [z, s] of [
    [b, 1],
    [a, -1],
  ])
    archEnd(mb, z, ...prof(z), h, seg, s, 0.55);
  if (lod > 1) return;
  use(mb, C.white);
  for (let i = 1; i < (lod ? 0 : n); i += v ? 2 : 1) {
    const z = Z[i],
      [w, t] = prof(z),
      d = 0.07,
      k = 0.05;
    arch(mb, [z - d, z + d], () => [w + k, t + k], h, seg, 0.55);
  }
  if (lod) return;
  if (v) {
    use(mb, C.pale);
    arch(
      mb,
      Z.map((z) => z),
      (z) => {
        const [w, t] = prof(z);
        return [w * 0.34, t + 0.05];
      },
      h,
      6,
      0.5,
    );
  } else {
    house(mb, -1.4, 11.2, 1.4, 13.4, h, h + 1.5, { mat: M.WIN_RIBBON, bay: 1.4, fh: 1.5 }, lod);
  }
  if (!v) {
    crowd(
      mb,
      r,
      [
        [-1.6, h, -15, PI],
        [0, h, -15.2, PI],
        [1.4, h, -14.8, PI],
      ],
      lod,
      false,
      0.9,
    );
    railing(
      mb,
      [
        [-3, h, -13.6],
        [-3.1, h, -16.6],
        [3.1, h, -16.6],
        [3, h, -13.6],
      ],
      {},
      lod,
    );
  }
  for (const s of [-1, 1]) fenders(mb, s * (B / 2 + 0.02), 0.62, v ? [-2, 3] : [-10, -2, 5], 0.24, C.white);
}
/** Yakatabune: wooden party boat with paper windows and red lanterns. */
function yakata(mb, lod, r) {
  const h = 0.95,
    H = hull(
      mb,
      {
        L: 22,
        B: 4.6,
        H: h,
        D: 0.6,
        bow: 1.1,
        bowAt: 0.74,
        stern: 0.35,
        eb: 0.26,
        ew: 0.36,
        sb: 0.86,
        sw: 0.7,
        rake: 1.8,
        rakeS: 0.5,
        p: 1.8,
        deck: C.teak,
        bands: [
          [0.18, C.boot],
          [0.3, C.white],
          [0, C.woodD],
        ],
      },
      lod,
    );
  const x = 1.95,
    a = -8,
    b = 5.4,
    y = h + 1.55;
  if (lod > 1) {
    use(mb, 0xf6e4c0).box(-x, h, a, x, y, b, 'xXzZ');
    use(mb, 0x6b7f74).box(-x - 0.3, y, a - 0.4, x + 0.3, y + 0.35, b + 0.4, 'xXYzZ');
    return;
  }
  use(mb, C.wood, M.WOOD).box(-x, h, a, x, h + 0.5, b, 'xXzZ');
  use(mb, 0xffeccb, M.EMISSIVE, 30).box(-x, h + 0.5, a, x, y, b, 'xXzZ');
  use(mb, C.woodD);
  const n = lod ? 0 : 9;
  for (let i = 0; i <= n && n; i++) {
    const z = lerp(a + 0.06, b - 0.06, i / n);
    for (const s of [-1, 1])
      mb.box(
        s > 0 ? x : -x - 0.05,
        h + 0.02,
        z - 0.06,
        s > 0 ? x + 0.05 : -x,
        y - 0.02,
        z + 0.06,
        s > 0 ? 'XzZ' : 'xzZ',
      );
  }
  if (!lod)
    for (const s of [-1, 1])
      for (let i = 0; i < n; i++) {
        const z = lerp(a, b, (i + 0.5) / n);
        mb.box(
          s > 0 ? x : -x - 0.03,
          h + 0.96,
          z - 0.68,
          s > 0 ? x + 0.03 : -x,
          h + 1,
          z + 0.68,
          s > 0 ? 'XyY' : 'xyY',
        );
      }
  use(mb, 0x6b7f74, M.ROOF_METAL).gable(-x, a, x, b, y + 0.02, 0.36, {
    axis: 'z',
    over: 0.42,
    th: 0.09,
    gableMat: M.WOOD,
  });
  if (lod) {
    use(mb, C.red, M.EMISSIVE, 60);
    for (const s of [-1, 1]) mb.box(s * (x + 0.46) - 0.08, y - 0.42, a, s * (x + 0.46) + 0.08, y - 0.14, b, 'xXyYzZ');
    return;
  }
  for (const s of [-1, 1])
    for (let i = 0; i < 12; i++) {
      const z = lerp(a + 0.2, b - 0.2, i / 11);
      use(mb, i % 3 === 1 ? 0xfff0d6 : 0xf0584a, M.EMISSIVE, 70).cyl(s * (x + 0.6), y - 0.5, z, 0.13, 0.34, 6, {
        capBottom: true,
      });
    }
  person(mb, 0, h + 0.12, -9.6, 0, 0x4a5f8c);
  use(mb, C.red).box(-0.9, h + 0.3, b + 0.7, 0.9, h + 1.3, b + 0.76, 'xXyYzZ');
  pole(mb, 0, H.deck(9), 9, 1.2, 0.05, C.wood);
}
/** Open canal boat with benches. */
function canal(mb, lod, r) {
  const h = 0.55;
  hull(
    mb,
    {
      L: 13,
      B: 3.3,
      H: h,
      D: 0.4,
      bow: 0.45,
      bowAt: 0.72,
      eb: 0.24,
      ew: 0.32,
      sb: 0.85,
      sw: 0.75,
      rake: 0.9,
      rakeS: 0.3,
      bw: 0.32,
      deck: C.teak,
      bands: [
        [0.14, C.boot],
        [0, null],
      ],
    },
    lod,
  );
  if (lod > 1) return;
  const P = [];
  for (let i = 0; i < 6; i++) {
    const z = -3.6 + i * 1.35;
    if (!lod) use(mb, C.wood).box(-1.25, h, z, 1.25, h + 0.32, z + 0.4, 'xXYzZ');
    if (lod) {
      use(mb, SHIRTS[i]).cbox(i % 2 ? 0.6 : -0.6, h + 0.32, z + 0.2, 0.9, 0.7, 0.3);
      continue;
    }
    for (const x of [-0.85, 0, 0.85]) P.push([x, h + 0.32, z + 0.18, 0]);
  }
  crowd(mb, r, P, lod, true, 0.72);
  if (lod) return;
  person(mb, 0, h + 0.1, -5.3, 0, 0x4a5f8c, true);
  use(mb, C.wood).cbox(0, h, -5.35, 0.6, 0.1, 0.6);
  use(mb, C.ink).cbox(0, 0.1, -6.55, 0.4, 0.95, 0.3);
  use(mb, C.red).cyl(0.9, h, 4.6, 0.09, 0.8, 6);
  use(mb, 0xfff0d6, M.EMISSIVE, 60).cbox(0.9, h + 0.8, 4.6, 0.24, 0.28, 0.24, 'xXyYzZ');
}
function tug(mb, lod) {
  const h = 1.9,
    H = hull(
      mb,
      {
        L: 31,
        B: 10,
        H: h,
        bow: 1.7,
        bowAt: 0.62,
        eb: 0.34,
        ew: 0.42,
        sb: 0.9,
        sw: 0.75,
        rake: 1.6,
        rakeS: 0.8,
        p: 2.4,
        bw: 0.8,
        deck: C.deckGreen,
        bands: [
          [0.4, C.boot],
          [0.6, C.white],
          [0, C.ink],
        ],
      },
      lod,
    ),
    y = h + 0.3;
  paint(mb).box(-3, h, -3, 3, y + 3.4, 9, lod ? 'xXYzZ' : 'xXYzZ');
  house(mb, -2.3, 0.6, 2.3, 6.4, y + 3.4, y + 6, { mat: M.WIN_RIBBON, bay: 1.5, fh: 2.6, over: 0.35 }, lod);
  if (lod > 1) return;
  for (const s of [-1, 1]) funnel(mb, s * 2.1, y + 3.4, -1.6, 1.2, 1.4, 3, { band: C.yellow, rake: 0 }, lod);
  mast(mb, 0, y + 6.1, 2.6, 5, 1, lod);
  if (lod) return;
  for (const s of [-1, 1]) {
    for (let i = 0; i < 3; i++) pane(mb, 'x', s * 3, -1.6 + i * 3.4, -0.6 + i * 3.4, y + 1.7, y + 2.5, s);
    fenders(mb, s * (H.half(-4, h) + 0.02), 1.7, [-11, -7, -3, 1], 0.62);
    lifeRing(mb, s * 2.36, y + 4, 0.9, (s * PI) / 2);
    railing(
      mb,
      [
        [s * 2.85, y + 3.4, -2.8],
        [s * 2.85, y + 3.4, 8.8],
        [0, y + 3.4, 8.8],
      ],
      {},
      lod,
    );
  }
  use(mb, C.tyre);
  for (let i = -4; i <= 4; i++) {
    const x = i * 0.95;
    let z = 15.4;
    while (z > 8 && H.half(z, h) < Math.abs(x) + 0.05) z -= 0.15;
    mb.push()
      .translate(x, H.deck(z) + 0.1, z + 0.35)
      .rotateX(PI / 2)
      .cyl(0, -0.2, 0, 0.62, 0.5, 8, { capBottom: true })
      .pop();
  }
  use(mb, C.yellow).cyl(0, h, -8, 0.5, 1.5, 10);
  mb.cbox(0, h + 0.9, -8, 2.2, 0.3, 0.3, 'xXyYzZ');
  use(mb, C.steel).cbox(0, H.deck(10.6), 10.6, 2.4, 1.3, 1.3);
  lamp(mb, 1.6, y + 6.15, 6.2, 0.35);
  lamp(mb, -1.6, y + 6.15, 6.2, 0.35);
}
/** Fast launch: pilot, police and fire boats and motor yachts share the shape. */
function launch(mb, lod, o) {
  const { L, B, h = 1.5, top = null, blue = false, fly = false, fire = false, mark = null } = o,
    k = L / 16,
    H = hull(
      mb,
      {
        L,
        B,
        H: h,
        D: 0.6,
        bow: 0.9 * k ** 0.5,
        bowAt: 0.66,
        eb: 0.42,
        ew: 0.52,
        sb: 0.95,
        sw: 0.85,
        rake: 0.09 * L,
        rakeS: 0.2,
        p: 1.9,
        deck: fire ? C.deck : C.pale,
        bands: lod
          ? [
              [0.2, C.boot],
              [0, null],
            ]
          : [
              [0.2, C.boot],
              [h * 0.55, null],
              [h * 0.66, mark ?? C.sky],
              [0, top],
            ],
      },
      lod,
    );
  const a = -0.2 * L,
    b = 0.17 * L,
    w = B * 0.33,
    y = h + 1.9 * Math.min(1.25, k ** 0.5);
  if (lod > 1) {
    use(mb, C.white).box(-w, h, a, w, y, b, 'xXYzZ');
    return;
  }
  // cabin with raked front: one skin, dark window band
  const ring = (f, q) => [
      [-w * q, a + 0.1 * f * k],
      [-w * q, b - 1.5 * f * k],
      [-w * 0.55 * q, b + (0.6 - 1.7 * f) * k],
      [w * 0.55 * q, b + (0.6 - 1.7 * f) * k],
      [w * q, b - 1.5 * f * k],
      [w * q, a + 0.1 * f * k],
      [-w * q, a + 0.1 * f * k],
    ],
    at = (f) => ring(f, 1 - 0.12 * f).map(([x, z]) => [x, lerp(h, y, f), z]); // clockwise seen from above has to run to the right from outside
  const strip = (f, g, hex, mat) => {
    use(mb, hex, mat);
    const A = at(f),
      D = at(g);
    for (let i = 0; i < 6; i++) mb.quad(A[i], A[i + 1], D[i + 1], D[i]);
  };
  strip(0, 0.45, C.white, M.PLAIN);
  strip(0.45, 0.88, 0x7fb2e0, M.GLASS);
  strip(0.88, 1, C.white, M.PLAIN);
  use(mb, C.white);
  const R = at(1);
  mb.poly(
    R.slice(0, 6).map((p) => [p[0], p[2]]),
    y,
  );
  mast(mb, 0, y, a + 1.6 * k, 2.6 * k ** 0.5, 0.6, lod);
  if (fly) {
    use(mb, 0xb5d8f2, M.GLASS).box(-w * 0.7, y, b - 2.6 * k, w * 0.7, y + 0.6, b - 2.5 * k, 'xXYzZ');
    use(mb, C.cream).box(-w * 0.6, y, a + 2.6 * k, w * 0.6, y + 0.45, a + 3.6 * k, 'xXYzZ');
  }
  if (blue) for (const s of [-1, 1]) use(mb, blue, M.EMISSIVE, 90).cbox(s * w * 0.45, y, b - 3 * k, 0.5, 0.24, 0.3);
  if (lod) return;
  for (const s of [-1, 1]) {
    railing(
      mb,
      [0.12, 0.26, 0.38, 0.46].map((t) => [s * Math.max(0.05, H.half(t * L, h) - 0.12), H.deck(t * L), t * L]),
      { h: 0.8, step: 1.8, t: 0.045 },
      lod,
    );
    fenders(mb, s * (B / 2 + 0.01), h * 0.55, [-0.28 * L, -0.05 * L], 0.2, C.white);
  }
  if (fire) {
    for (const [x, z] of [
      [0, 0.36 * L],
      [0, a - 1.4],
    ]) {
      const d = H.deck(z);
      use(mb, C.red).cyl(x, d, z, 0.3, 0.9, 8);
      mb.beam([x, d + 1, z - 0.2], [x, d + 1.6, z + 1.3], 0.22, 0.22);
    }
  } else {
    use(mb, C.cream).box(-B * 0.36, h, -L / 2 + 0.7, B * 0.36, h + 0.42, -L / 2 + 1.3, 'xXYzZ');
  }
}
/** Fishing boat with wheelhouse, net drum and boom; lamps = squid boat. */
function fishing(mb, lod, r, L, lamps) {
  const B = L * 0.25,
    k = L / 14,
    h = 0.95 * k,
    H = hull(
      mb,
      {
        L,
        B,
        H: h,
        D: 0.6,
        bow: 1.5 * k,
        bowAt: 0.56,
        stern: 0.15,
        eb: 0.36,
        ew: 0.44,
        sb: 0.88,
        sw: 0.75,
        rake: 1.9 * k,
        rakeS: 0.3,
        p: 1.9,
        bw: 0.45,
        deck: 0x9fc0cc,
        bands: [
          [0.22, C.boot],
          [0.36, null],
          [h * 0.8, C.white],
          [0, null],
        ],
      },
      lod,
    ),
    w = B * 0.27,
    a = -0.3 * L,
    b = -0.06 * L;
  house(mb, -w, a, w, b, h, h + 2.3 * k, { mat: M.WIN_RIBBON, bay: 1.2, fh: 2.3 * k, over: 0.25, roof: C.sky }, lod);
  if (lod > 1) return;
  mast(mb, 0, h + 2.3 * k + (lod ? 0 : 0.12), (a + b) / 2, 3 * k, 0.6, lod);
  const zf = 0.3 * L,
    yf = H.deck(zf);
  pole(mb, 0, yf, zf, 3.6 * k, 0.09, C.white);
  pole(mb, 0, h, -0.44 * L, 3.4 * k, 0.09, C.white);
  if (lamps) {
    const yl = h + 3.5 * k,
      n = lod ? 4 : 11;
    for (const s of [-1, 1]) {
      use(mb, C.steel).beam([s * B * 0.34, yl, -0.42 * L], [s * B * 0.34, yl, zf], 0.07, 0.07, false);
      for (let i = 0; i <= n; i++)
        use(mb, 0xeafff2, M.EMISSIVE, 110).cbox(
          s * B * 0.34,
          yl - 0.5,
          lerp(-0.4 * L, zf - 0.3, i / n),
          0.26,
          0.42,
          0.26,
          'xXyYzZ',
        );
    }
    use(mb, C.steel);
    for (const z of [-0.43 * L, zf]) mb.beam([-B * 0.34, yl + 0.06, z], [B * 0.34, yl + 0.06, z], 0.08, 0.08);
  }
  if (lod) return;
  use(mb, 0x57a878).cbox(0, h, 0.1 * L, B * 0.5, 0.5, 1.6);
  for (let i = 0; i < 4; i++)
    use(mb, [C.orange, C.sky, C.yellow, C.sky][i]).cbox(
      ((i % 2) - 0.5) * B * 0.42,
      h,
      0.02 * L - 0.3 - Math.floor(i / 2) * 0.9,
      0.7,
      0.42,
      0.7,
    );
  for (let i = 0; i < 5; i++) use(mb, C.orange).sphere(-B * 0.36, h + 0.75, -0.4 * L + i * 0.5, 0.2, 6, 4);
  person(mb, B * 0.24, h, 0.16 * L, 1, 0xf2c33c);
  use(mb, C.steel).beam([0, h + 2.6 * k, -0.44 * L], [0, h + 3.2 * k, -0.62 * L], 0.09, 0.09);
  for (const s of [-1, 1]) fenders(mb, (s * B) / 2, h * 0.7, [-0.2 * L, 0], 0.26);
}
function skiff(mb, lod) {
  const h = 0.5;
  hull(
    mb,
    {
      L: 6,
      B: 1.9,
      H: h,
      D: 0.35,
      bow: 0.35,
      bowAt: 0.6,
      eb: 0.36,
      ew: 0.42,
      sb: 0.9,
      sw: 0.8,
      rake: 0.6,
      rakeS: 0.1,
      bw: 0.18,
      deck: C.cream,
      bands: lod
        ? [[0, null]]
        : [
            [0.1, C.boot],
            [0, null],
          ],
    },
    lod,
  );
  if (lod) return;
  for (const z of [-1.6, 0, 1.2]) use(mb, C.wood).box(-0.72, h, z, 0.72, h + 0.24, z + 0.3, 'xXYzZ');
  use(mb, C.ink).cbox(0, 0.15, -3.12, 0.34, 1, 0.34);
}
/** Sailing yacht 11 m. up: sails set (the system heels her), else sails under covers. */
function sail(mb, lod, up) {
  const h = 1,
    H = hull(
      mb,
      {
        L: 11,
        B: 3.4,
        H: h,
        D: 0.6,
        bow: 0.3,
        bowAt: 0.6,
        eb: 0.52,
        ew: 0.62,
        sb: 0.72,
        sw: 0.5,
        ts: 0.3,
        rake: 1.1,
        rakeS: 0.9,
        p: 1.8,
        deck: C.teak,
        bands: lod
          ? [[0, null]]
          : [
              [0.12, C.boot],
              [0.22, C.white],
              [0.72, null],
              [0.8, C.navy],
              [0, null],
            ],
      },
      lod,
    );
  if (lod < 2) {
    use(mb, C.white).box(-0.95, h, -0.8, 0.95, h + 0.5, 2.4, 'xXYzZ');
    if (!lod) {
      for (const s of [-1, 1]) pane(mb, 'x', s * 0.95, -0.5, 2, h + 0.16, h + 0.38, s, C.dark, M.PLAIN);
      use(mb, C.dark).box(-0.7, h + 0.01, -3.9, 0.7, h + 0.03, -1.3, 'Y');
    }
  }
  use(mb, C.pale);
  if (lod < 2) mb.cyl(0, h, 1.1, 0.08, 13.6, lod ? 4 : 6, { cap: false });
  if (lod < 2) mb.beam([0, h + 1.2, 1], [0, h + 1.2, -3.8], 0.12, 0.14);
  if (!lod)
    for (const q of [
      [0, 5.2],
      [0, -5],
      [1.5, 0.9],
      [-1.5, 0.9],
    ])
      mb.beam([q[0], h + 0.2, q[1]], [0, h + 13, 1.1], 0.025, 0.025, false);
  if (!up) {
    if (lod < 2) use(mb, 0x5a86b8).cbox(0, h + 1.28, -1.4, 0.34, 0.34, 4.4, 'xXyYzZ');
    if (!lod) lifeRing(mb, 0.6, h + 0.6, -5.05, PI, 0.3);
    return;
  }
  // sails: curved sheets with two faces and a thickness of 6 cm at the foot, bellied to port
  const sheet = (tack, head, clew, belly) => {
    const n = lod ? 1 : 4,
      m = lod ? 1 : 3,
      G = (s) => {
        const R = [];
        for (let i = 0; i <= n; i++) {
          const v = (i / n) * 0.97,
            row = [];
          for (let j = 0; j <= m; j++) {
            const u = j / m,
              f = [0, 1, 2].map((q) => lerp(lerp(tack[q], head[q], v), lerp(clew[q], head[q], v), u));
            row.push([f[0] + belly * Math.sin(u * PI * 0.9) * (1 - v) + s * 0.03, f[1], f[2]]);
          }
          R.push(row);
        }
        return R;
      };
    loft(mb, G(1));
    loft(
      mb,
      G(-1).map((q) => q.slice().reverse()),
    );
  };
  paint(mb);
  sheet([0, h + 1.35, 0.95], [0, h + 13.2, 1], [0.55, h + 1.35, -3.6], 0.55);
  use(mb, C.white);
  sheet([0, h + 0.5, 5.1], [0, h + 11.6, 1.3], [0.9, h + 0.9, 0.7], 0.7);
  if (!lod) {
    person(mb, -0.8, h + 0.05, -3, 0, 0xe8685a, true);
    person(mb, -0.8, h + 0.05, -2, 0, 0x7fb0e6, true);
  }
}
function crane(mb, lod) {
  // floating crane
  const h = 2.4;
  use(mb, C.boot).box(-11, -1, -28, 11, 0.5, 28, 'xXzZ');
  use(mb, C.yellow).box(-11, 0.5, -28, 11, h, 28, 'xXzZ');
  use(mb, C.deckGrey).box(-11, h, -28, 11, h, 28, 'Y');
  house(mb, -9, -26, 9, -17, h, h + 5.6, { bay: 2.6, fh: 2.8 }, lod);
  paint(mb).box(-4.4, h + 1.4, -11, 4.4, h + 7, 1, 'xXyYzZ');
  if (lod > 1) {
    mb.beam([0, h + 6, 0], [0, h + 40, 25], 2.4, 2.4);
    return;
  }
  use(mb, C.steel).cyl(0, h, -5, 4, 1.4, lod ? 8 : 18, { cap: false });
  use(mb, C.sky, M.GLASS).box(4.4, h + 3, -2, 6, h + 5.6, 0.6, 'XyYzZ');
  const A = [0, h + 6, 0.6],
    E = [0, h + 41, 25],
    n = lod ? 0 : 9;
  paint(mb);
  for (const s of [-1, 1])
    for (const d of [0, 1.8])
      mb.beam([s * 2.3, A[1] + d, A[2] - d], [s * 0.7, E[1] + d * 0.4, E[2] - d * 0.4], 0.36, 0.36, false);
  for (let i = 0; i < n; i++) {
    const a = i / n,
      b = (i + 1) / n,
      P = (t, s, d) => [
        s * lerp(2.3, 0.7, t),
        lerp(A[1], E[1], t) + d * lerp(1, 0.4, t),
        lerp(A[2], E[2], t) - d * lerp(1, 0.4, t),
      ];
    for (const s of [-1, 1]) mb.beam(P(a, s, i % 2 ? 0 : 1.8), P(b, s, i % 2 ? 1.8 : 0), 0.16, 0.16, false);
    mb.beam(P(b, -1, i % 2 ? 1.8 : 0), P(b, 1, i % 2 ? 1.8 : 0), 0.16, 0.16, false);
  }
  use(mb, C.dark);
  mb.beam([0, h + 14, -9], [0, E[1] + 0.5, E[2] - 0.4], 0.12, 0.12, false);
  paint(mb);
  for (const s of [-1, 1]) {
    mb.beam([s * 3, h + 7, -9.6], [0, h + 14, -9], 0.4, 0.4);
    mb.beam([s * 3, h + 7, -1.4], [0, h + 14, -9], 0.3, 0.3, false);
  }
  use(mb, C.dark).cbox(0, 12, 25, 0.12, E[1] - 12, 0.12, 'xXzZ');
  use(mb, C.yellow).cbox(0, 10.2, 25, 1.4, 1.8, 0.8, 'xXyYzZ');
  if (lod) return;
  for (const s of [-1, 1]) {
    railing(
      mb,
      [
        [s * 10.8, h, -27.8],
        [s * 10.8, h, 27.8],
      ],
      { step: 4 },
      lod,
    );
    for (const z of [-24, 24]) use(mb, C.dark).cyl(s * 9.6, h, z, 0.4, 0.9, 8);
    fenders(mb, s * 11, 1.4, [-20, -8, 6, 20], 0.7);
  }
  for (let i = 0; i < 5; i++)
    use(mb, [0x9c8f7c, 0xb0a48e][i % 2]).cbox(-7 + i * 3.2, h, 17 + (i % 2) * 4, 2.8, 1.6, 3.4);
}
function hopper(mb, lod) {
  const h = 2,
    w = 5.8;
  use(mb, C.boot).box(-6.5, -1, -23, 6.5, 0.4, 23, 'xXzZ');
  paint(mb).box(-6.5, 0.4, -23, 6.5, h, 23, 'xXzZ');
  use(mb, C.deckGrey).box(-6.5, h, -23, 6.5, h, 23, 'Y');
  paint(mb).box(-w, h, -17, w, h + 1.5, 19, 'xXzZ');
  use(mb, 0xc9b48e, M.SAND);
  if (lod > 1) {
    mb.box(-w, h + 1.5, -17, w, h + 1.5, 19, 'Y');
    return;
  }
  for (let i = 0; i < 3; i++)
    mb.push()
      .translate(0, h + 1.1, -11 + i * 12)
      .cyl(0, 0, 0, 5.7, 2.4, lod ? 8 : 14, { r1: 0.8 })
      .pop();
  mb.box(-w, h + 1.12 - 0.3, -17, w, h + 0.82, 19, 'Y');
  if (!lod) for (const s of [-1, 1]) for (const z of [-21, 21]) use(mb, C.dark).cyl(s * 5, h, z, 0.3, 0.7, 8);
}
function rowboat(mb, lod, r) {
  const h = 0.32;
  hull(
    mb,
    {
      L: 4,
      B: 1.45,
      H: h,
      D: 0.25,
      bow: 0.16,
      bowAt: 0.6,
      eb: 0.42,
      ew: 0.48,
      sb: 0.7,
      sw: 0.6,
      rake: 0.4,
      rakeS: 0.15,
      bw: 0.16,
      deck: C.teak,
      bands: [[0, null]],
    },
    lod,
  );
  if (lod) return;
  for (const z of [-1.2, 0.1]) use(mb, C.wood).box(-0.56, h, z, 0.56, h + 0.18, z + 0.28, 'xXYzZ');
  person(mb, 0, h + 0.18, 0.2, PI, r.pick(SHIRTS), true);
  person(mb, 0, h + 0.18, -1.08, 0, r.pick(SHIRTS), true);
  for (const s of [-1, 1]) use(mb, C.wood).beam([s * 0.6, h + 0.3, 0.1], [s * 1.9, 0.02, -0.4], 0.06, 0.05);
}
function swan(mb, lod, r) {
  use(mb, C.white);
  const Z = lod ? [-1.5, 0, 1.3] : [-1.6, -1.3, -0.7, 0, 0.7, 1.15, 1.35],
    w = (z) => 0.92 * Math.max(0.05, 1 - Math.abs(z / 1.7) ** 2.4) ** 0.6,
    lo = Z.map((z) => [w(z) * 0.8, -0.2, z]),
    up = Z.map((z) => [w(z), 0.55 + (z < -0.8 ? 0.35 : 0), z]),
    ring = (P) => [...P.map((p) => [-p[0], p[1], p[2]]), ...P.slice().reverse()];
  loft(mb, [ring(lo), ring(up)]);
  use(mb, C.pale).poly(
    ring(up).map((p) => [p[0], p[2]]),
    0.55,
  );
  if (lod > 1) {
    use(mb, C.white).cbox(0, 0.5, 1, 0.24, 1.4, 0.24);
    return;
  }
  use(mb, C.white).tube(
    [
      [0, 0.45, 1.05],
      [0, 0.95, 1.4],
      [0, 1.45, 1.3],
      [0, 1.85, 1.12],
      [0, 2.1, 1.25],
    ],
    0.13,
    lod ? 4 : 8,
  );
  mb.sphere(0, 2.12, 1.36, 0.21, lod ? 6 : 10, lod ? 3 : 6);
  use(mb, C.orange);
  mb.push()
    .translate(0, 2.08, 1.54)
    .rotateX(PI / 2)
    .cyl(0, 0, 0, 0.08, 0.26, 6, { r1: 0.02 })
    .pop();
  if (lod) {
    paint(mb).cbox(0, 1.5, -0.35, 1.5, 0.08, 1.7, 'xXyYzZ');
    return;
  }
  use(mb, C.ink);
  for (const s of [-1, 1]) mb.cbox(s * 0.17, 2.14, 1.47, 0.08, 0.08, 0.06, 'xXyYzZ');
  use(mb, C.pale);
  for (const x of [-0.66, 0.66]) for (const z of [-1, 0.35]) mb.cyl(x, 0.5, z, 0.03, 1.05, 5, { cap: false });
  paint(mb).cbox(0, 1.55, -0.33, 1.56, 0.08, 1.7, 'xXyYzZ');
  use(mb, C.sky).box(-0.6, 0.55, -0.75, 0.6, 0.8, -0.35, 'xXYzZ');
  person(mb, -0.3, 0.8, -0.55, 0, r.pick(SHIRTS), true);
  person(mb, 0.3, 0.8, -0.55, 0, r.pick(SHIRTS), true);
}

const whites = [0xffffff, 0xf3efe2, 0xdfeaf2, 0x5a7fae, 0xe8e2d2, 0xc8685a];
export const small = {
  ferry_pax: {
    zh: '客渡轮',
    size: [9, 11.6, 38],
    air: 11.6,
    draft: 2,
    budget: 1.6,
    tint: [0x3f86c8, 0xe0684e, 0x3fa08c],
    build: ferry,
    lights: steam(9, 5.2, 7, 11.4, 3, 38),
    plates: [['bow', 1.95, 3.4, 5, 0.7]],
  },
  boat_river: {
    zh: '玻璃顶观光船',
    size: [7, 2.8, 34],
    air: 2.85,
    draft: 0.9,
    budget: 1.4,
    tint: [0x4d8fd0, 0xe0684e, 0x5aa890, 0xf0b048],
    build: river,
    lights: steam(7, 1.6, 9, 2.8, 11, 34),
  },
  boat_river_drop: {
    zh: '水滴观光船',
    size: [7.6, 2.85, 30],
    air: 2.9,
    draft: 0.9,
    budget: 1.4,
    tint: [0xd8e0e8, 0xbfd0e2],
    build: (mb, l, r) => river(mb, l, r, 1),
    lights: steam(7, 1.2, 6, 2.86, 0, 30),
  },
  boat_yakata: {
    zh: '屋形船',
    size: [5.3, 3, 22],
    air: 3.05,
    draft: 0.7,
    budget: 1.2,
    build: yakata,
    lights: steam(4.6, 1.6, 5.6, 3, -1, 22),
    glow: 0xff9a5a,
  },
  boat_canal: {
    zh: '运河游船',
    size: [3.3, 1.75, 13],
    air: 1.8,
    draft: 0.5,
    budget: 1,
    tint: [0x6b8f7c, 0x8f6a4a, 0x5a7fae, 0xb9695a],
    build: canal,
    lights: [[0.9, 1.5, 4.6, 0]],
  },
  boat_tug: {
    zh: '拖轮',
    size: [10.6, 13.4, 31],
    air: 13.6,
    draft: 4,
    budget: 1.4,
    tint: [0xe0684e, 0x3f86c8, 0xf0a040],
    build: tug,
    lights: steam(5, 6.6, 6, 13, 2.6, 31),
  },
  boat_pilot: {
    zh: '引航艇',
    size: [4.8, 6, 16],
    air: 6.2,
    draft: 1,
    tint: [0xf0a040],
    build: (mb, l) => launch(mb, l, { L: 16, B: 4.8, top: C.white, mark: C.navy }),
    lights: steam(3.2, 2.9, 2, 5.9, -1.6, 16),
  },
  boat_police: {
    zh: '水警艇',
    size: [5.2, 6.4, 19],
    air: 6.5,
    draft: 1,
    tint: [0x4a6fae],
    build: (mb, l) => launch(mb, l, { L: 19, B: 5.2, top: C.white, blue: 0xff3b30, mark: 0xf6f4ee }),
    lights: steam(3.4, 3, 2.4, 6.2, -2, 19),
  },
  boat_fire: {
    zh: '消防艇',
    size: [6.4, 7, 25],
    air: 7.2,
    draft: 1.4,
    tint: [0xdd4a3c],
    build: (mb, l) =>
      launch(mb, l, { L: 25, B: 6.4, h: 1.8, top: 0xdd4a3c, blue: 0xff3b30, fire: true, mark: 0xf6f4ee }),
    lights: steam(4.2, 3.4, 3, 6.9, -2.6, 25),
  },
  yacht_motor_s: {
    zh: '小游艇',
    size: [3.2, 4.6, 10],
    air: 4.8,
    draft: 0.7,
    tint: whites,
    build: (mb, l) => launch(mb, l, { L: 10, B: 3.2, h: 1.15, top: C.white, fly: true }),
    lights: steam(2, 2.2, 1.2, 4.3, -1, 10),
  },
  yacht_motor_l: {
    zh: '大游艇',
    size: [5.8, 7.2, 25],
    air: 7.4,
    draft: 1.4,
    tint: whites,
    build: (mb, l) => launch(mb, l, { L: 25, B: 5.8, h: 2, top: C.white, fly: true, mark: C.navy }),
    lights: steam(3.8, 3.8, 3, 7, -2.6, 25),
  },
  boat_fishing_a: {
    zh: '小渔船',
    size: [3.6, 6.4, 14],
    air: 6.6,
    draft: 1,
    tint: [0x4d8fd0, 0x5aa890, 0xe0684e, 0x7f8fc0],
    build: (mb, l, r) => fishing(mb, l, r, 14, false),
    lights: steam(2, 2.8, -1, 6.2, -2.5, 14),
  },
  boat_fishing_b: {
    zh: '灯光渔船',
    size: [5, 9, 20],
    air: 9.2,
    draft: 1.6,
    budget: 1.4,
    tint: [0x4d8fd0, 0xf6f4ee, 0x5aa890],
    build: (mb, l, r) => fishing(mb, l, r, 20, true),
    lights: steam(2.8, 3.8, -1.4, 8.8, -3.6, 20),
    glow: 0xd8fff0,
  },
  boat_skiff: {
    zh: '小艇',
    size: [1.9, 1.1, 6],
    air: 1.4,
    draft: 0.4,
    tint: [0xffffff, 0x9cc7ea, 0xe2a77a, 0x9dbfa2, 0xf2d27a],
    build: skiff,
    lights: [],
  },
  yacht_sail: {
    zh: '帆船',
    size: [3.4, 14.6, 11],
    air: 14.8,
    draft: 1.8,
    tint: [0xffffff, 0xf6d8d0, 0xd4e6f6, 0xf8ecc0],
    build: (mb, l) => sail(mb, l, true),
    lights: steam(1.4, 1.5, 3, 14.5, 1.1, 11),
  },
  yacht_sail_moored: {
    zh: '停泊帆船',
    size: [3.4, 14.6, 11],
    air: 14.8,
    draft: 1.8,
    tint: whites,
    build: (mb, l) => sail(mb, l, false),
    lights: [],
  },
  barge_crane: {
    zh: '起重船',
    size: [22, 45, 56],
    air: 46,
    draft: 2.5,
    budget: 1.4,
    tint: [0xe0684e, 0xf0b048],
    build: crane,
    lights: [
      [0, 44, 25, 4],
      [0, 10, -21, 0],
    ],
  },
  barge_hopper: {
    zh: '泥驳',
    size: [13, 5, 46],
    air: 5.4,
    draft: 2,
    tint: [0x7f8fa3, 0xb9695a, 0x5f8f86],
    build: hopper,
    lights: [[0, 4, 22, 0]],
  },
  boat_row: {
    zh: '手划船',
    size: [1.5, 1.4, 4],
    air: 1.4,
    draft: 0.2,
    tint: [0xe8685a, 0x7fb0e6, 0xf2d27a, 0x8cc66e],
    build: rowboat,
    lights: [],
  },
  boat_swan: {
    zh: '天鹅船',
    size: [1.9, 2.35, 3.2],
    air: 2.4,
    draft: 0.3,
    tint: [0xf2a9c0, 0x9cc7ea, 0xf6d870, 0xb8e0a8],
    build: swan,
    lights: [],
  },
};
