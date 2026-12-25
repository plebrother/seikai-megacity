// Works of the harbour that stand in the water: long wharves, breakwaters, beacons, oyster rafts, set nets, mooring buoys.
// Frame of a wharf: origin in its middle at the waterline, +z = away from the land, the land end lies at z = -length / 2, deck at 3.4 m.
// gen/lib/waterfront-harbour.mjs chooses the places of the wharves (global harbour.json), src/systems/boats.harbour.js everything else.
import { C, M, PI, use, paint, railing, pole, lamp, house, lerp, fenders } from './boats.kit.js';

export const DECK = 3.4;
const Y = DECK,
  SLAB = 0xdde2e5,
  SIDE = 'xXzZ';
/** Deck slab from z0 to z1 with piles below. ends: faces of the narrow sides. */
function deck(mb, lod, w, z0, z1, { wood = false, th = 0.9, step = 12, ends = 'zZ', r = 0.45 } = {}) {
  const h = w / 2;
  if (wood) use(mb, C.teak, M.WOOD);
  else use(mb, SLAB, M.CONCRETE);
  mb.box(-h, Y - th, z0, h, Y, z1, 'xXY' + (lod > 1 ? '' : 'y') + ends);
  if (lod > 1) return;
  const n = Math.max(1, Math.round((z1 - z0) / (lod ? step * 3 : step))),
    row = w > 20 && !lod ? 4 : w > 14 && !lod ? 3 : 2;
  use(mb, C.grey);
  for (let i = 0; i < n; i++)
    for (let k = 0; k < row; k++)
      mb.cyl(lerp(-h + 1, h - 1, k / (row - 1)), -5, lerp(z0, z1, (i + 0.5) / n), r, Y - th + 5, lod ? 4 : 7, {
        cap: false,
      });
}
/** Kerbs along both long sides and the head, bollards, rubber fenders. */
function edge(mb, lod, w, z0, z1, { hex = C.yellow, step = 18 } = {}) {
  if (lod) return;
  const h = w / 2;
  use(mb, hex);
  for (const s of [-1, 1])
    mb.box(s > 0 ? h - 0.45 : -h + 0.1, Y, z0, s > 0 ? h - 0.1 : -h + 0.45, Y + 0.26, z1, 'xXYzZ');
  for (let z = z0 + step / 2; z < z1; z += step)
    for (const s of [-1, 1]) {
      use(mb, C.dark).cyl(s * (h - 0.9), Y, z, 0.24, 0.55, 7);
      use(mb, C.tyre).cbox(s * (h + 0.24), 1, z, 0.46, 1.9, 1.2, s > 0 ? 'XyYzZ' : 'xyYzZ');
    }
}
const mastLamp = (mb, lod, x, z, h = 9) => {
  if (lod > 1) return;
  pole(mb, x, Y, z, h, lod ? 0.16 : 0.12, C.white, lod ? 4 : 6);
  lamp(mb, x, Y + h, z, lod ? 0.8 : 0.6);
};
/** Small harbour light on the head of a wharf. */
function headLight(mb, lod, x, z, hex) {
  use(mb, C.white).cyl(x, Y, z, 1.1, 1, lod ? 6 : 12);
  use(mb, hex).cyl(x, Y + 1, z, 0.72, 5, lod ? 6 : 12, { r1: 0.5, cap: false });
  if (lod > 1) return;
  mb.cyl(x, Y + 6, z, 0.95, 0.2, lod ? 6 : 12, { capBottom: true });
  use(mb, C.white, M.EMISSIVE, 60).cyl(x, Y + 6.2, z, 0.42, 0.9, lod ? 5 : 8, { cap: false });
  use(mb, hex).cyl(x, Y + 7.1, z, 0.62, 0.55, lod ? 6 : 10, { r1: 0, capBottom: true });
}
/** Transit shed with a gable roof, long side along z. */
function shed(mb, lod, x0, z0, x1, z1, h, roof) {
  use(mb, 0xf1ece0);
  if (lod > 1) mb.box(x0, Y, z0, x1, Y + h, z1, SIDE);
  else mb.facadeBox(x0, z0, x1, z1, Y, Y + h, M.WIN_INDUSTRIAL, 6, h);
  if (roof === null) paint(mb, lod > 1 ? M.PLAIN : M.ROOF_METAL);
  else use(mb, roof, lod > 1 ? M.PLAIN : M.ROOF_METAL);
  mb.gable(x0, z0, x1, z1, Y + h, (x1 - x0) * 0.2, {
    axis: 'z',
    over: lod > 1 ? 0 : 0.6,
    th: 0.25,
    gableHex: 0xf1ece0,
    gableMat: M.PLAIN,
  });
  if (lod) return;
  for (let z = z0 + 9; z < z1 - 6; z += 14)
    for (const s of [-1, 1]) {
      const x = s > 0 ? x1 : x0;
      use(mb, [C.sky, C.pale, 0x9dbfa2][Math.abs(Math.round(z)) % 3], M.CORRUGATED).box(
        s > 0 ? x : x - 0.12,
        Y,
        z - 2.2,
        s > 0 ? x + 0.12 : x,
        Y + 4.4,
        z + 2.2,
        s > 0 ? 'XYzZ' : 'xYzZ',
      );
    }
}
/** Level luffing crane of a small wharf. */
function quayCrane(mb, lod, z, hex, yaw) {
  mb.push().translate(0, Y, z).rotateY(yaw);
  use(mb, hex);
  const H = 11;
  if (lod > 1) {
    mb.cbox(0, 0, 0, 5, H + 5, 5, SIDE + 'Y').beam([0, H + 3, 2], [0, H + 16, 19], 1, 1.2, false);
    mb.pop();
    return;
  }
  for (const x of [-3.4, 3.4]) for (const q of [-3, 3]) mb.beam([x, 0, q], [x * 0.6, H, q * 0.6], 0.6, 0.6);
  mb.cbox(0, H, 0, 5.4, 0.8, 5, 'xXyYzZ').cyl(0, H + 0.8, 0, 1.3, 1.6, lod ? 6 : 10, { cap: false });
  mb.cbox(0, H + 2.4, -1, 4.2, 3.4, 6, 'xXyYzZ');
  use(mb, C.sky, M.GLASS).cbox(1.4, H + 2.7, 2.42, 1.2, 2, 0.8, 'xXyYZ');
  use(mb, hex);
  for (const s of [-1, 1]) mb.beam([s * 1.1, H + 5.6, 1], [s * 0.35, H + 17, 20], 0.4, 0.6);
  mb.beam([0, H + 5.6, -1.6], [0, H + 12, -1.6], 0.5, 0.5);
  mb.beam([0, H + 11.8, -1.6], [0, H + 17, 19.8], 0.16, 0.16, false);
  if (!lod)
    use(mb, C.dark)
      .cbox(0, H + 5, 20.2, 0.9, 1.6, 0.9, 'xXyYzZ')
      .cbox(0, H + 6.6, 20.2, 0.09, 10.2, 0.09, SIDE);
  mb.pop();
}
const GOODS = [0xd0604f, 0x4d7fb8, 0x55986f, 0xe2a77a, 0x6a7fa8, 0xf2c33c];

/** Cargo wharf: two sheds, two cranes, goods, light on the head. Mooring on both sides. */
function cargo(mb, lod, rng, L = 300, W = 30) {
  const a = -L / 2,
    b = L / 2;
  deck(mb, lod, W, a, b);
  edge(mb, lod, W, a + 1, b - 0.6);
  shed(mb, lod, -7, a + 26, 7, a + 116, 7, null);
  shed(mb, lod, -6.4, a + 142, 6.4, a + 222, 6, 0xa9c4d8);
  quayCrane(mb, lod, a + 129, C.orange, PI / 2);
  quayCrane(mb, lod, a + 240, C.sky, -PI / 2 - 0.3);
  headLight(mb, lod, 0, b - 5, C.red);
  if (lod > 1) return;
  for (let i = 0; i < 3; i++)
    for (let k = 0; k < 5; k++)
      if (rng.chance(0.8)) {
        use(mb, rng.pick(GOODS), M.CORRUGATED).cbox(
          -6 + i * 5.4,
          Y,
          a + 254 + k * 6.8,
          2.44,
          rng.chance(0.4) ? 5.1 : 2.6,
          6.06,
          SIDE + 'Y',
        );
      }
  for (let z = a + 14; z < b - 10; z += lod ? 60 : 36)
    for (const s of [-1, 1]) mastLamp(mb, lod, s * (W / 2 - 2.6), z, 11);
}
/** Passenger wharf: forecourt with trees, long glazed terminal with a garden roof, causeway to a head of 130 m in deep water where the liner lies across. */
function passenger(mb, lod, rng, L = 480, W = 44) {
  const a = -L / 2,
    e = a + 330,
    h0 = L / 2 - 40,
    h1 = L / 2,
    z0 = a + 46,
    z1 = a + 286,
    b = e;
  deck(mb, lod, W, a, e);
  edge(mb, lod, W, a + 1, e - 0.6, { hex: C.white });
  deck(mb, lod, 14, e, h0, { ends: '' });
  deck(mb, lod, 130, h0, h1);
  use(mb, C.white, lod > 1 ? M.PLAIN : M.GLASS_ROOF).box(
    -3,
    Y + 4,
    e - 8,
    3,
    Y + 4.4,
    h0 + 12,
    lod > 1 ? 'xXY' : 'xXyYzZ',
  );
  use(mb, 0xeaf2f6);
  if (lod > 1) mb.box(-34, Y, h0 + 12, 34, Y + 8, h0 + 28, SIDE);
  else mb.facadeBox(-34, h0 + 12, 34, h0 + 28, Y, Y + 8, M.WIN_RIBBON, 4, 4);
  if (lod > 1) use(mb, C.sky).box(-34, Y + 8, h0 + 12, 34, Y + 8, h0 + 28, 'Y');
  else use(mb, C.sky, M.ROOF_METAL).hip(-34, h0 + 12, 34, h0 + 28, Y + 8, 3, { over: 0.8, th: 0.25 });
  for (const s of [-1, 1]) headLight(mb, lod, s * 60, h1 - 5, s > 0 ? C.red : C.green);
  if (!lod) {
    for (let z = e + 6; z < h0 + 11; z += 10)
      for (const s of [-1, 1]) use(mb, C.steel).cbox(s * 2.7, Y, z, 0.2, 4, 0.2, SIDE);
    for (let x = -58; x <= 58; x += 14.5) {
      use(mb, C.dark).cyl(x, Y, h1 - 1.2, 0.36, 0.8, 8);
      use(mb, C.tyre).cbox(x, 0.8, h1 + 0.4, 1.8, 2.2, 0.8, 'xXyYZ');
    }
    for (const s of [-1, 1]) {
      railing(
        mb,
        [
          [s * 6.8, Y, e + 0.5],
          [s * 6.8, Y, h0 + 0.2],
          [s * 64.6, Y, h0 + 0.2],
        ],
        { step: 3 },
        lod,
      );
      for (const x of [16, 40]) {
        use(mb, C.pale, M.METAL_PANEL).box(s * x - 1.6, Y + 5.4, h0 + 28.9, s * x + 1.6, Y + 7.8, h1 - 1.6, 'xXyYzZ');
        use(mb, C.steel).cbox(s * x, Y, h1 - 4, 1, 5.4, 1, SIDE);
      }
    }
  }
  if (lod < 2) for (const s of [-1, 1]) mastLamp(mb, lod, s * 48, h0 + 8, 11);
  use(mb, C.white);
  if (lod > 1) mb.box(-13, Y, z0, 13, Y + 10, z1, SIDE);
  else mb.facadeBox(-13, z0, 13, z1, Y, Y + 10, M.WIN_RIBBON, 4, 5);
  use(mb, 0x9bd07c, M.PLAIN).box(-13, Y + 10, z0, 13, Y + 10, z1, 'Y');
  if (lod < 2) {
    use(mb, C.white);
    for (const s of [-1, 1])
      mb.box(s > 0 ? 13 : -15.4, Y + 9.4, z0 - 1, s > 0 ? 15.4 : -13, Y + 10.3, z1 + 1, s > 0 ? 'xXyYzZ' : 'xXyYzZ');
  }
  for (let i = 0; i < 4; i++) {
    const z = lerp(z0 + 30, z1 - 30, i / 3);
    use(mb, 0xeaf2f6, lod > 1 ? M.PLAIN : M.WIN_RIBBON);
    if (lod > 1) mb.box(-9, Y + 10, z - 16, 9, Y + 14.6, z + 16, SIDE);
    else mb.facadeBox(-9, z - 16, 9, z + 16, Y + 10, Y + 14.6, M.WIN_RIBBON, 4, 4.6);
    use(mb, C.sky, lod > 1 ? M.PLAIN : M.ROOF_METAL).gable(-9, z - 16, 9, z + 16, Y + 14.6, 3.4, {
      axis: 'z',
      over: lod > 1 ? 0 : 1,
      th: 0.3,
      gableHex: C.white,
      gableMat: M.PLAIN,
    });
  }
  use(mb, C.white).cbox(0, Y, b - 30, 7, 20, 7, SIDE + 'Y');
  use(mb, C.navy).cbox(0, Y + 20, b - 30, 9.4, 1, 9.4, 'xXyYzZ');
  if (lod > 1) return;
  use(mb, C.white, M.EMISSIVE, 40).cbox(0, Y + 14, b - 26.42, 4.2, 4.2, 0.16, 'xXyYZ');
  for (const q of [z0 + 60, z0 + 150])
    for (const s of [-1, 1]) {
      use(mb, C.pale, M.METAL_PANEL).box(
        s > 0 ? 15.6 : -21.4,
        Y + 6.2,
        q - 1.6,
        s > 0 ? 21.4 : -15.6,
        Y + 9.1,
        q + 1.6,
        'xXyYzZ',
      );
      use(mb, C.steel).cbox(s * 19.4, Y, q, 1, 6.2, 1, SIDE);
    }
  for (let i = 0; i < 6; i++)
    for (const s of [-1, 1]) {
      const x = s * 17,
        z = a + 7 + i * 6.4;
      use(mb, C.wood).cyl(x, Y, z, 0.2, 2.6, 5, { cap: false });
      use(mb, i % 3 ? 0x6fb45c : 0x8cc66e, M.LEAVES).sphere(x, Y + 4.2, z, 2.3, lod ? 6 : 9, lod ? 4 : 6);
    }
  for (let z = z0 + 10; z < b - 8; z += lod ? 60 : 30)
    for (const s of [-1, 1]) mastLamp(mb, lod, s * (W / 2 - 1.8), z, 8);
  if (!lod)
    for (let i = 0; i < 9; i++) {
      const z = lerp(z0 + 8, z1 - 8, i / 8);
      use(mb, 0x6fb45c, M.LEAVES)
        .cbox(-11, Y + 10, z, 2.4, 0.9, 9, SIDE + 'Y')
        .cbox(11, Y + 10, z + 4, 2.4, 0.9, 9, SIDE + 'Y');
    }
}
/** Ferry wharf: low terminal across the root, clock tower, covered walk to the head. */
function ferry(mb, lod, rng, L = 290, W = 26) {
  const a = -L / 2,
    b = L / 2;
  deck(mb, lod, W, a, b);
  edge(mb, lod, W, a + 1, b - 0.6, { hex: C.white, step: 14 });
  use(mb, C.cream);
  if (lod > 1) mb.box(-10, Y, a + 18, 10, Y + 9, a + 70, SIDE);
  else mb.facadeBox(-10, a + 18, 10, a + 70, Y, Y + 9, M.STORE_GLASS, 4, 4.5);
  if (lod > 1) use(mb, 0xc8685a).box(-10, Y + 9, a + 18, 10, Y + 9, a + 70, 'Y');
  else use(mb, 0xc8685a, M.ROOF_TILE).hip(-10, a + 18, 10, a + 70, Y + 9, 4.6, { over: 0.9, th: 0.25 });
  use(mb, C.cream).cbox(0, Y, a + 13.4, 6, 21, 6, SIDE);
  use(mb, 0xc8685a).cyl(0, Y + 21, a + 13.4, 4.6, 5, 4, { r1: 0, capBottom: true });
  headLight(mb, lod, 0, b - 4, C.red);
  if (lod > 1) {
    use(mb, C.white).box(-2.6, Y, a + 74, 2.6, Y + 4.2, b - 14, SIDE + 'Y');
    return;
  }
  use(mb, C.white, M.EMISSIVE, 50).cbox(0, Y + 15, a + 10.3, 3.4, 3.4, 0.2, 'xXyYz');
  for (const s of [-1, 1])
    use(mb, C.white, M.EMISSIVE, 50).cbox(s * 3.1, Y + 15, a + 13.4, 0.2, 3.4, 3.4, s > 0 ? 'XyYzZ' : 'xyYzZ');
  use(mb, C.white).box(-3.2, Y + 3.6, a + 71.5, 3.2, Y + 3.95, b - 14, 'xXyYzZ');
  for (let z = a + 76; z < b - 15; z += lod ? 18 : 6) use(mb, C.steel).cbox(0, Y, z, 0.24, 3.6, 0.24, SIDE);
  for (let z = a + 12; z < b - 6; z += lod ? 50 : 26)
    for (const s of [-1, 1]) mastLamp(mb, lod, s * (W / 2 - 1.6), z, 7);
  if (!lod)
    for (let z = a + 80; z < b - 18; z += 9) use(mb, C.wood, M.WOOD).cbox(2.2, Y, z, 0.6, 0.45, 2.6, SIDE + 'Y');
}
/** Promenade pier: wooden walk, round pavilion on a square head. */
function promenade(mb, lod, rng, L = 240, W = 11) {
  const a = -L / 2,
    b = L / 2,
    c = b - 38,
    m = b - 19;
  deck(mb, lod, W, a, c, { wood: true, th: 0.6, step: 9, ends: 'z', r: 0.34 });
  deck(mb, lod, 38, c, b, { wood: true, th: 0.6, step: 9, r: 0.34 });
  use(mb, C.white);
  if (lod > 1) mb.cyl(0, Y, m, 9, 5, 8, { cap: false });
  else {
    mb.cyl(0, Y, m, 5.6, 4.6, lod ? 8 : 16, { cap: false });
    for (let i = 0; i < (lod ? 6 : 12); i++) {
      const t = (i / (lod ? 6 : 12)) * 2 * PI;
      mb.cyl(Math.cos(t) * 10, Y, m + Math.sin(t) * 10, 0.24, 4.6, lod ? 4 : 8, { cap: false });
    }
  }
  paint(mb).cyl(0, Y + (lod > 1 ? 5 : 4.6), m, 11.4, 4.4, lod > 1 ? 8 : lod ? 12 : 24, { r1: 2.6, capBottom: true });
  use(mb, C.white).cyl(0, Y + (lod > 1 ? 9.4 : 9), m, 1.9, 2.2, lod ? 6 : 12, { cap: false });
  paint(mb).cyl(0, Y + (lod > 1 ? 11.6 : 11.2), m, 2.5, 2.4, lod ? 6 : 12, { r1: 0, capBottom: true });
  if (lod > 1) return;
  const h = W / 2 - 0.2;
  for (const s of [-1, 1])
    railing(
      mb,
      [
        [s * h, Y, a + 0.4],
        [s * h, Y, c + 0.2],
        [s * 18.8, Y, c + 0.2],
        [s * 18.8, Y, b - 0.2],
      ],
      { step: 3 },
      lod,
    );
  railing(
    mb,
    [
      [-18.7, Y, b - 0.2],
      [18.7, Y, b - 0.2],
    ],
    { step: 3 },
    lod,
  );
  for (let z = a + 10; z < c; z += lod ? 40 : 20)
    for (const s of [-1, 1]) mastLamp(mb, lod, s * (h - 0.4), z + (s > 0 ? 0 : 10), 4.6);
  if (lod) return;
  for (let z = a + 16; z < c - 4; z += 20) {
    use(mb, C.wood, M.WOOD)
      .cbox(-h + 1, Y, z, 0.7, 0.46, 2.4, SIDE + 'Y')
      .cbox(h - 1, Y, z + 8, 0.7, 0.46, 2.4, SIDE + 'Y');
    use(mb, C.pale).cbox(-h + 1.1, Y, z + 6, 1, 0.7, 1.8, SIDE);
    use(mb, i3(z), M.LEAVES).cbox(-h + 1.1, Y + 0.7, z + 6, 1, 0.5, 1.8, SIDE + 'Y');
  }
}
const i3 = (z) => [0xf2a9c0, 0x8cc66e, 0xf2d27a][Math.abs(Math.round(z)) % 3];

/** Breakwater of concrete caissons, 160 m along x, sea side +z: wave wall, rubble foot, tetrapods in front. */
function mole(mb, lod, rng, L = 160) {
  const h = L / 2;
  use(mb, 0xd3dadd, M.CONCRETE).box(-h, -4, -5, h, 2.2, 5, 'xXYzZ');
  use(mb, C.pale, M.CONCRETE).box(-h, 2.2, 3, h, 4.3, 4.6, 'xXYzZ');
  use(mb, 0xb7c1c6, M.STONE)
    .quad([-h, 1, 5.06], [-h, -4, 12.5], [h, -4, 12.5], [h, 1, 5.06])
    .tri([-h, 1, 5.06], [-h, -4, 5.06], [-h, -4, 12.5])
    .tri([h, 1, 5.06], [h, -4, 12.5], [h, -4, 5.06]);
  if (lod > 1) return;
  use(mb, 0xc6cdd0);
  if (lod) {
    for (let x = -h + 5; x < h; x += 10) mb.cyl(x, -1.6, 9, 2.6, 3, 4, { r1: 0.5, cap: false });
    return;
  }
  for (let x = -h + 2.6; x < h - 2; x += 5.2)
    for (const [z, y] of [
      [8.2, 0.6],
      [11.2, -0.9],
    ]) {
      mb.push()
        .translate(x + rng.f(-0.6, 0.6), y, z + rng.f(-0.4, 0.4))
        .rotateY(rng.f(0, 6.28))
        .rotateX(rng.f(0, 0.8));
      for (const [t, p] of [
        [0, 0],
        [1.91, 0],
        [1.91, 2.094],
        [1.91, 4.189],
      ]) {
        mb.push().rotateY(p).rotateX(t).cyl(0, 0, 0, 0.85, 2.3, 5, { r1: 0.5 }).pop();
      }
      mb.pop();
    }
  use(mb, C.dark);
  for (let x = -h + 10; x < h; x += 20) mb.cyl(x, 2.2, -4.2, 0.22, 0.5, 7);
}
/** Beacon tower on a round foundation at the head of a breakwater or beside a lane. */
function beacon(mb, lod, hex) {
  use(mb, SLAB, M.CONCRETE).cyl(0, -4, 0, 5.4, 6.6, lod > 1 ? 6 : lod ? 10 : 20);
  use(mb, hex).cyl(0, 2.6, 0, 2.1, 10.4, lod > 1 ? 5 : lod ? 8 : 18, { r1: 1.5, cap: lod > 1 });
  if (lod > 1) return;
  use(mb, C.white).cyl(0, 13, 0, 2.5, 0.35, lod ? 8 : 18, { capBottom: true });
  use(mb, C.white, M.EMISSIVE, 60).cyl(0, 13.35, 0, 1.1, 1.8, lod ? 6 : 12, { cap: false });
  use(mb, hex).cyl(0, 15.15, 0, 1.6, 1.3, lod ? 6 : 14, { r1: 0, capBottom: true });
  if (lod) return;
  for (let i = 0; i < 10; i++) {
    const t = (i / 10) * 2 * PI;
    use(mb, C.white).cbox(Math.cos(t) * 2.3, 13.35, Math.sin(t) * 2.3, 0.09, 1.05, 0.09, SIDE);
  }
  mb.push();
  use(mb, C.dark).box(-0.6, 2.6, 2.02, 0.6, 5, 2.16, 'xXYZ');
  mb.pop();
}
/** Oyster farm: twelve rafts of bamboo in three rows, with floats and hanging ropes. */
function rafts(mb, lod, rng) {
  for (let i = 0; i < 3; i++)
    for (let k = 0; k < 4; k++) {
      const x = (i - 1) * 19 + rng.f(-1, 1),
        z = (k - 1.5) * 25 + rng.f(-1, 1);
      if (lod > 1) {
        use(mb, 0xc9a673).cbox(x, 0.1, z, 11, 0.5, 20, SIDE + 'Y');
        continue;
      }
      use(mb, 0xc9a673);
      for (let j = 0; j < (lod ? 4 : 9); j++)
        mb.cbox(x + (j / (lod ? 3 : 8) - 0.5) * 10.4, 0.42, z, lod ? 0.5 : 0.24, 0.22, 20, 'xXYzZ');
      for (let j = 0; j < (lod ? 3 : 6); j++)
        mb.cbox(x, 0.68, z + (j / (lod ? 2 : 5) - 0.5) * 18.6, 11, 0.2, lod ? 0.5 : 0.24, 'xXYzZ');
      if (lod) continue;
      use(mb, C.orange);
      for (const u of [-1, 0, 1])
        for (const s of [-1, 1]) mb.cbox(x + s * 4.4, -0.25, z + u * 8, 1.1, 0.64, 1.6, SIDE + 'Y');
    }
}
/** Set net: float lines in the shape of a key hole with flags at the corners. */
function net(mb, lod, rng) {
  const P = [
    [0, -58],
    [0, 6],
    [-22, 14],
    [-30, 34],
    [-16, 52],
    [16, 52],
    [30, 34],
    [22, 14],
    [3, 8],
  ];
  for (let i = 1; i < P.length; i++) {
    const [x0, z0] = P[i - 1],
      [x1, z1] = P[i],
      l = Math.hypot(x1 - x0, z1 - z0),
      n = Math.round(l / (lod ? 6 : 3));
    if (lod < 2) {
      use(mb, 0xf0a040);
      for (let k = 0; k < n; k++)
        mb.cbox(
          lerp(x0, x1, (k + 0.5) / n),
          -0.2,
          lerp(z0, z1, (k + 0.5) / n),
          lod ? 1.1 : 0.8,
          0.7,
          lod ? 1.1 : 0.8,
          SIDE + 'Y',
        );
    }
    if (!lod) use(mb, C.navy).beam([x0, 0.12, z0], [x1, 0.12, z1], 0.14, 0.14, false);
  }
  P.forEach(([x, z], i) => {
    use(mb, C.yellow).cbox(x, -0.3, z, 2, 1.1, 2, SIDE + 'Y');
    if (lod > 1) return;
    use(mb, C.white).cbox(x, 0.8, z, 0.12, 3.2, 0.12, SIDE);
    use(mb, i % 2 ? C.red : C.yellow).box(x + 0.06, 2.9, z - 0.03, x + 1.3, 3.8, z + 0.03, 'XyYzZ');
  });
}
/** Big mooring buoy of the roadstead. */
function drum(mb, lod) {
  use(mb, C.yellow).cyl(0, -0.8, 0, 2.6, 2.2, lod > 1 ? 6 : lod ? 8 : 18);
  if (lod > 1) return;
  use(mb, C.dark).cyl(0, 1.4, 0, 0.5, 0.6, lod ? 5 : 10);
  if (!lod) fenders(mb, 2.62, 0.3, [0], 0.5);
}

export const harbour_props = {
  wharf_cargo: {
    zh: '突堤货运码头',
    size: [32, 32, 300],
    budget: 5,
    tint: [0xc8685a, 0x5b8fc8, 0x5aa38c, 0xd9a25c],
    build: cargo,
    lights: [[0, 10, 145, 5]],
  },
  wharf_passenger: {
    zh: '国际客运码头',
    size: [130, 27, 482],
    budget: 6.5,
    build: passenger,
    lights: [
      [60, 10, 235, 5],
      [-60, 10, 235, 6],
    ],
  },
  wharf_ferry: { zh: '渡轮码头', size: [28, 30, 290], budget: 4, build: ferry, lights: [[0, 10, 141, 5]] },
  wharf_promenade: {
    zh: '海上栈桥',
    size: [38, 18, 240],
    budget: 5,
    tint: [0xc8685a, 0x5b8fc8, 0x57a89a, 0x7f8fc8],
    build: promenade,
  },
  mole_160: { zh: '外防波堤', size: [160, 5, 26], budget: 3, build: mole },
  beacon_red: {
    zh: '红灯桩',
    size: [11, 16.5, 11],
    build: (mb, l) => beacon(mb, l, 0xe0503f),
    lights: [[0, 14.2, 0, 5]],
  },
  beacon_white: {
    zh: '白灯桩',
    size: [11, 16.5, 11],
    build: (mb, l) => beacon(mb, l, 0xf6f4ee),
    lights: [[0, 14.2, 0, 6]],
  },
  oyster_rafts: { zh: '牡蛎养殖筏', size: [54, 1, 98], budget: 3.3, build: rafts },
  set_net: { zh: '定置网', size: [62, 4.2, 112], budget: 2.5, build: net },
  mooring_drum: { zh: '系船浮筒', size: [5.3, 2.1, 5.3], build: drum },
};
