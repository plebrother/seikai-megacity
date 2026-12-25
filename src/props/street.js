// Street furniture: lamps, utility poles, vending machines, benches, bus stops, bicycles and other small things on the kerb strip.
// Origin on the ground, front (+z) faces the roadway unless noted. Everything starts a little below the ground so that it never
// floats on a slope. src/layers/furniture.js places them; it also bakes the lod 1 shapes of the tall ones straight into the cell mesh.
import { M } from '../../core/matids.js';
import { withBeam } from './street.kit.js';
let RS = null;
try {
  RS = await import('../../core/roadsignatlas.js');
} catch {
  /* pictograms fall back to plain plates */
}

const STEEL = 0xb9c3cb,
  GREY = 0x8d99a6,
  DARK = 0x4a5670,
  NAVY = 0x46597a,
  IRON = 0x47605c,
  WHITE = 0xf4f3ee,
  CONC = 0xc6cbcd,
  WARM = 0xffe2a8,
  COOL = 0xf2f6ff,
  WOOD = 0xb98a5e,
  WOOD2 = 0x8f6a4a,
  RED = 0xd8473a,
  GREEN = 0x4f9a72,
  YELLOW = 0xf2c33c;
const B = (f, o = {}) => ({
  build(mb, lod, rng) {
    withBeam(mb, () => f(mb, lod, rng));
  },
  ...o,
});
const G0 = -0.12; // foot of everything that stands on the ground
const lamp = (mb, hex = WARM, day = 90) => mb.use(hex, M.EMISSIVE, day);
/** Pictogram plate from the traffic sign atlas, facing +z (yaw turns it). */
function picto(mb, key, x, y, z, w, yaw = 0) {
  const c = RS?.cell?.sign?.(key);
  mb.push().translate(x, y, z).rotateY(yaw);
  const h = w / 2;
  if (c) {
    const [u0, v0, u1, v1] = RS.rectUV(c, 3);
    mb.use(0xffffff, M.ROADSIGN).quad(
      [-h, -h, 0],
      [h, -h, 0],
      [h, h, 0],
      [-h, h, 0],
      [
        [u0, v1],
        [u1, v1],
        [u1, v0],
        [u0, v0],
      ],
    );
  } else mb.use(0x3a78c8).quad([-h, -h, 0], [h, -h, 0], [h, h, 0], [-h, h, 0]);
  mb.pop();
}
/** Tapered round pole from the ground. */
const pole = (mb, x, z, r0, r1, h, seg = 8, cap = true) => mb.cyl(x, G0 - 0.18, z, r0, h - G0 + 0.18, seg, { r1, cap });
/** Flat street lamp head: housing on top, light panel below. Centre (x,y,z), size along x and z. */
function flatHead(mb, x, y, z, w, l, hex = STEEL, light = COOL) {
  mb.use(hex, M.PLAIN).box(x - w / 2, y, z - l / 2, x + w / 2, y + 0.09, z + l / 2);
  lamp(mb, light).box(x - w / 2 + 0.03, y - 0.1, z - l / 2 + 0.03, x + w / 2 - 0.03, y, z + l / 2 - 0.03, 'xXzZy');
}
const arc = (x, y0, z0, dy, dz, n = 5) =>
  Array.from({ length: n + 1 }, (_, i) => {
    const a = (i / n) * (Math.PI / 2);
    return [x, y0 + Math.sin(a) * dy, z0 + (1 - Math.cos(a)) * dz];
  });

// ------------------------------------------------------------------------------------------------ lamps
function lampAvenue(mb, lod, { hex = STEEL, base = 0x9fabb6, banner = -1 } = {}) {
  if (lod > 1) return;
  if (lod) {
    mb.use(hex).cyl(0, G0, 0, 0.11, 9.3, 4, { r1: 0.07, cap: false });
    mb.beam([0, 9.1, 0], [0, 9.85, 2.5], 0.09, 0.09, false);
    mb.box(-0.16, 9.83, 2.1, 0.16, 9.95, 3.1);
    lamp(mb, COOL).box(-0.14, 9.79, 2.14, 0.14, 9.83, 3.06, 'yxXzZ');
    mb.use(hex).beam([0, 5.4, 0], [0, 5.6, -1.2], 0.07, 0.07, false);
    lamp(mb).cbox(0, 5.48, -1.35, 0.24, 0.12, 0.5, 'yYxXzZ');
    return;
  }
  mb.use(base).cyl(0, G0, 0, 0.2, 0.67, 10, { r1: 0.18 }).cyl(0, 0.55, 0, 0.15, 0.25, 10, { r1: 0.12, cap: false });
  mb.use(hex);
  pole(mb, 0, 0, 0.115, 0.07, 9.15, 10, false);
  mb.tube([...arc(0, 9.0, 0, 0.82, 1.5, 5), [0, 9.88, 2.2]], 0.05, 6);
  flatHead(mb, 0, 9.84, 2.62, 0.34, 0.95, hex);
  mb.use(hex).tube(
    [
      [0, 5.25, -0.06],
      [0, 5.52, -0.4],
      [0, 5.6, -1.0],
    ],
    0.038,
    6,
  );
  flatHead(mb, 0, 5.57, -1.28, 0.26, 0.6, hex, WARM);
  mb.use(base).cyl(0, 5.12, 0, 0.125, 0.3, 10, { r1: 0.125 }); // collar
  mb.use(0xe8ecef).cbox(0, 1.0, 0.13, 0.12, 0.34, 0.05, 'xXYyZ');
  if (banner >= 0) {
    mb.use(hex)
      .beam([0.05, 4.55, 0], [0.78, 4.55, 0], 0.035, 0.035)
      .beam([0.05, 2.75, 0], [0.78, 2.75, 0], 0.035, 0.035);
    mb.push().rotateY(Math.PI / 2);
    mb.bladeSign('v', banner, 0, 3.65, 0.46, 0.44, 1.7, 0.03);
    mb.pop();
  }
}
function lampStreet(mb, lod) {
  if (lod > 1) return;
  const c = 0xaab5bd;
  if (lod) {
    mb.use(c)
      .cyl(0, G0, 0, 0.085, 6.7, 4, { r1: 0.05, cap: false })
      .beam([0, 6.5, 0], [0, 6.85, 1.3], 0.07, 0.07, false);
    mb.box(-0.13, 6.83, 1.05, 0.13, 6.92, 1.7);
    lamp(mb, COOL).box(-0.11, 6.79, 1.1, 0.11, 6.83, 1.66, 'yxXzZ');
    return;
  }
  mb.use(0x93a0aa).cyl(0, G0, 0, 0.14, 0.4, 8, { r1: 0.12 });
  mb.use(c);
  pole(mb, 0, 0, 0.08, 0.05, 6.4, 8, false);
  mb.tube(
    [
      [0, 6.35, 0],
      [0, 6.66, 0.18],
      [0, 6.84, 0.6],
      [0, 6.88, 1.15],
    ],
    0.036,
    6,
  );
  flatHead(mb, 0, 6.85, 1.45, 0.27, 0.66, c);
  mb.use(0xe8ecef).cbox(0, 1.0, 0.095, 0.1, 0.26, 0.04, 'xXYyZ');
}
function lampGlobe(mb, lod) {
  // shopping streets: painted column, three globes, flower basket
  if (lod > 1) return;
  const c = NAVY;
  if (lod) {
    mb.use(c)
      .cyl(0, G0, 0, 0.08, 4.1, 4, { r1: 0.05, cap: false })
      .beam([-0.5, 3.6, 0], [0.5, 3.6, 0], 0.05, 0.05, false);
    lamp(mb, WARM, 150);
    for (const [x, y] of [
      [-0.5, 3.85],
      [0.5, 3.85],
      [0, 4.25],
    ])
      mb.sphere(x, y, 0, 0.21, 5, 3);
    return;
  }
  mb.use(c).cyl(0, G0, 0, 0.17, 0.3, 10, { r1: 0.15 }).cyl(0, 0.18, 0, 0.12, 0.5, 10, { r1: 0.075, cap: false });
  pole(mb, 0, 0, 0.062, 0.05, 4.02, 8, false);
  mb.cyl(0, 2.55, 0, 0.09, 0.08, 10, { capBottom: true });
  for (const s of [-1, 1]) {
    mb.use(c).tube(
      [
        [s * 0.04, 3.3, 0],
        [s * 0.3, 3.3, 0],
        [s * 0.47, 3.42, 0],
        [s * 0.5, 3.62, 0],
      ],
      0.024,
      5,
    );
    mb.cyl(s * 0.5, 3.6, 0, 0.05, 0.08, 8, { r1: 0.11 });
    lamp(mb, WARM, 150).sphere(s * 0.5, 3.84, 0, 0.19, 10, 7);
  }
  mb.use(c).cyl(0, 4.0, 0, 0.05, 0.08, 8, { r1: 0.11 });
  lamp(mb, WARM, 150).sphere(0, 4.25, 0, 0.21, 10, 7);
  mb.use(c).beam([0, 2.5, 0.05], [0, 2.5, 0.4], 0.03, 0.03, false);
  mb.use(0x7a5a44).cyl(0, 2.12, 0.42, 0.13, 0.2, 8, { r1: 0.2, cap: false, capBottom: true });
  mb.use(0x6fb45c, M.LEAVES).sphere(0, 2.34, 0.42, 0.24, 7, 4, { sy: 0.7 });
  mb.use(0xf08fa8, M.LEAVES).sphere(0.12, 2.42, 0.52, 0.11, 6, 4).sphere(-0.13, 2.4, 0.5, 0.1, 6, 4);
}
function lampAlley(mb, lod) {
  // wooden pole with an enamel shade
  if (lod > 1) return;
  if (lod) {
    mb.use(WOOD2, M.WOOD).cyl(0, G0, 0, 0.1, 5.1, 4, { r1: 0.075 });
    mb.use(DARK).beam([0, 4.6, 0], [0, 4.75, 0.7], 0.04, 0.04, false);
    mb.use(0x6f9a90).cyl(0, 4.55, 0.72, 0.24, 0.16, 5, { r1: 0.05 });
    lamp(mb, WARM, 140).sphere(0, 4.52, 0.72, 0.09, 4, 2);
    return;
  }
  mb.use(WOOD2, M.WOOD);
  pole(mb, 0, 0, 0.105, 0.075, 4.98, 9);
  mb.use(0xc9b48c).cyl(0, 4.98, 0, 0.09, 0.05, 9, { r1: 0.07, capBottom: true });
  mb.use(DARK).tube(
    [
      [0, 4.35, 0.06],
      [0, 4.62, 0.22],
      [0, 4.78, 0.5],
      [0, 4.74, 0.74],
    ],
    0.018,
    5,
  );
  mb.use(0x6f9a90).cyl(0, 4.55, 0.74, 0.27, 0.15, 12, { r1: 0.06 });
  mb.use(0xf2f0e6).cyl(0, 4.545, 0.74, 0.255, 0.005, 12, { cap: false, capBottom: true });
  lamp(mb, WARM, 150).sphere(0, 4.5, 0.74, 0.08, 8, 6);
  mb.use(0xe9c94e).cyl(0, 1.2, 0, 0.118, 0.35, 9, { r1: 0.116, cap: false });
  mb.use(0xe4e7ea).cbox(0, 2.1, 0.12, 0.13, 0.34, 0.06, 'xXyYZ');
}
function lampIron(mb, lod) {
  // cast iron column with a square lantern (canal and garden square quarters)
  if (lod > 1) return;
  const c = IRON;
  if (lod) {
    mb.use(c).cyl(0, G0, 0, 0.09, 3.4, 4, { r1: 0.05, cap: false });
    lamp(mb, WARM, 140).cyl(0, 3.3, 0, 0.13, 0.46, 4, { r1: 0.21, cap: false });
    mb.use(c).cyl(0, 3.76, 0, 0.27, 0.24, 4, { r1: 0.03 });
    return;
  }
  mb.use(c)
    .cyl(0, G0, 0, 0.21, 0.3, 8, { r1: 0.2 })
    .cyl(0, 0.18, 0, 0.15, 0.5, 8, { r1: 0.1 })
    .cyl(0, 0.68, 0, 0.115, 0.07, 10, { capBottom: false });
  pole(mb, 0, 0, 0.066, 0.045, 3.15, 9, false);
  mb.cyl(0, 1.5, 0, 0.085, 0.07, 9, { capBottom: true }).cyl(0, 2.78, 0, 0.075, 0.06, 9, { capBottom: true });
  mb.beam([-0.36, 2.92, 0], [0.36, 2.92, 0], 0.03, 0.03);
  mb.sphere(-0.37, 2.92, 0, 0.035, 6, 4).sphere(0.37, 2.92, 0, 0.035, 6, 4);
  mb.cyl(0, 3.1, 0, 0.05, 0.14, 8, { r1: 0.15, capBottom: true });
  lamp(mb, WARM, 140).cyl(0, 3.24, 0, 0.125, 0.44, 4, { r1: 0.2, cap: false });
  mb.use(c);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2,
      x = Math.cos(a),
      z = -Math.sin(a);
    mb.beam([x * 0.133, 3.24, z * 0.133], [x * 0.208, 3.68, z * 0.208], 0.024, 0.024, false);
  }
  mb.cyl(0, 3.68, 0, 0.27, 0.05, 8, { capBottom: true, cap: false })
    .cyl(0, 3.73, 0, 0.27, 0.2, 8, { r1: 0.09 })
    .cyl(0, 3.93, 0, 0.06, 0.1, 8, { r1: 0.05 })
    .sphere(0, 4.09, 0, 0.055, 7, 5);
}
function lampAndon(mb, lod) {
  // paper lantern post for temple streets, storehouse towns and the hot spring
  if (lod > 1) return;
  if (lod) {
    mb.use(0x7a5a44, M.WOOD).cbox(0, G0, 0, 0.14, 1.75, 0.14);
    lamp(mb, WARM, 160).cbox(0, 1.63, 0, 0.36, 0.52, 0.36, 'xXzZ');
    mb.use(0x5f6f88).cyl(0, 2.15, 0, 0.42, 0.2, 4, { r1: 0.02, capBottom: true, a0: Math.PI / 4, a1: Math.PI * 2.25 });
    return;
  }
  mb.use(0xc9ccc8, M.STONE).cbox(0, G0, 0, 0.46, 0.27, 0.46);
  mb.use(0x7a5a44, M.WOOD).cbox(0, 0.15, 0, 0.13, 1.4, 0.13, 'xXzZ').cbox(0, 1.55, 0, 0.44, 0.06, 0.44, 'xXyYzZ');
  lamp(mb, 0xfff0cc, 170).cbox(0, 1.61, 0, 0.34, 0.5, 0.34, 'xXzZ');
  mb.use(0x7a5a44);
  for (const [x, z] of [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ])
    mb.cbox(x * 0.185, 1.61, z * 0.185, 0.035, 0.5, 0.035, 'xXzZ');
  mb.cbox(0, 1.845, 0.18, 0.33, 0.022, 0.03, 'yYZ')
    .cbox(0, 1.845, -0.18, 0.33, 0.022, 0.03, 'yYz')
    .cbox(0.18, 1.845, 0, 0.018, 0.022, 0.33, 'yYX')
    .cbox(-0.18, 1.845, 0, 0.018, 0.022, 0.33, 'yYx');
  mb.cbox(0, 2.11, 0, 0.46, 0.05, 0.46, 'xXyYzZ');
  mb.use(0x5f6f88).cyl(0, 2.16, 0, 0.42, 0.24, 4, { r1: 0.05, capBottom: true, a0: Math.PI / 4, a1: Math.PI * 2.25 });
}
function lampExpressway(mb, lod) {
  // tall mast on the parapet, arm over the carriageway
  if (lod > 1) return;
  const c = 0xc3ccd4;
  if (lod) {
    mb.use(c)
      .cyl(0, -0.6, 0, 0.12, 10.4, 4, { r1: 0.07, cap: false })
      .beam([0, 9.7, 0], [0, 10.3, 2.3], 0.09, 0.09, false);
    mb.box(-0.17, 10.28, 1.9, 0.17, 10.4, 2.9);
    lamp(mb, WARM).box(-0.15, 10.24, 1.95, 0.15, 10.28, 2.85, 'yxXzZ');
    return;
  }
  mb.use(c)
    .cyl(0, -0.6, 0, 0.115, 10.1, 10, { r1: 0.07, cap: false })
    .tube([...arc(0, 9.4, 0, 0.9, 1.3, 5), [0, 10.36, 2.0]], 0.05, 6);
  flatHead(mb, 0, 10.32, 2.42, 0.36, 0.95, c, WARM);
  mb.use(0xe8ecef).cbox(0, 1.35, 0.13, 0.14, 0.4, 0.05, 'xXyYZ');
}
function lampSlim(mb, lod) {
  // designed light column of the business and waterfront quarters
  if (lod > 1) return;
  const c = 0xdfe5ea;
  if (lod) {
    mb.use(c).cbox(0, G0, 0, 0.17, 4.1, 0.12);
    lamp(mb, COOL, 150).cbox(0, 3.98, 0, 0.17, 1.5, 0.12, 'xXzZ');
    mb.use(c).cbox(0, 5.48, 0, 0.17, 0.1, 0.12);
    return;
  }
  mb.use(0x9fabb6).cbox(0, G0, 0, 0.42, 0.16, 0.34);
  mb.use(c, M.METAL_PANEL).cbox(0, 0.04, 0, 0.18, 3.94, 0.13, 'xXzZ');
  lamp(mb, COOL, 150).cbox(0, 3.98, 0, 0.13, 1.5, 0.085, 'xXzZ');
  mb.use(c)
    .cbox(-0.09, 3.98, 0, 0.025, 1.5, 0.14, 'xXzZ')
    .cbox(0.09, 3.98, 0, 0.025, 1.5, 0.14, 'xXzZ')
    .cbox(0, 5.48, 0, 0.24, 0.09, 0.18, 'xXyYzZ')
    .cbox(0, 3.95, 0, 0.215, 0.03, 0.16, 'xXyYzZ');
  lamp(mb, WARM, 60).cbox(0, 0.62, 0.07, 0.08, 0.5, 0.02, 'xXyYZ');
}

// ------------------------------------------------------------------------------------------------ utility poles
/** Heights and offsets of the cables on a pole: [y, z] with z towards the road. The layer strings the wires between these points. */
export const CABLES = [
  [9.42, 0.8],
  [9.42, -0.6],
  [9.42, 0.15],
  [7.95, 0.27],
  [7.6, 0.27],
  [6.35, 0.24],
];
export const DROP = [7.25, 0.05]; // where house connections leave the pole
const insulator = (mb, y, z) =>
  mb
    .use(0xf1f1ea)
    .cyl(0, y, z, 0.05, 0.1, 6, { r1: 0.06, cap: false })
    .cyl(0, y + 0.1, z, 0.075, 0.09, 6, { r1: 0.03 });
function utilityPole(mb, lod, { wood = false, cans = 0, light = false } = {}) {
  if (lod > 1) return;
  const c = wood ? 0x9a7452 : 0xc3c5c0,
    h = 9.75;
  if (lod) {
    mb.use(c, wood ? M.WOOD : M.PLAIN).cyl(0, G0 - 0.2, 0, 0.17, h - G0 + 0.2, 4, { r1: 0.11 });
    mb.use(0x9aa5ae)
      .beam([0, 9.2, -0.75], [0, 9.2, 0.95], 0.09, 0.09, false)
      .beam([0, 8.35, -0.5], [0, 8.35, 0.5], 0.09, 0.09, false);
    if (cans) mb.use(0xbcc6cc).cyl(0.42, 7.75, -0.05, 0.26, 0.85, 5).cyl(-0.42, 7.75, -0.05, 0.26, 0.85, 5);
    if (light) lamp(mb, COOL).cbox(0, 5.0, 0.65, 0.14, 0.1, 0.5, 'xXyYzZ');
    return;
  }
  mb.use(c, wood ? M.WOOD : M.CONCRETE);
  pole(mb, 0, 0, 0.165, 0.105, h, 10);
  if (!wood) {
    mb.use(0x4a5670).cyl(0, 0.45, 0, 0.184, 1.35, 10, { r1: 0.176, cap: false });
    mb.use(YELLOW);
    for (let i = 0; i < 4; i++)
      mb.cyl(0, 0.52 + i * 0.33, 0, 0.2 - i * 0.002, 0.16, 10, { r1: 0.199 - i * 0.002, cap: false });
  } else {
    mb.use(0x7f8b95).cyl(0, 1.7, 0, 0.17, 0.1, 10, { r1: 0.17, cap: false });
    mb.use(0xe8d9a0).cbox(0, 1.2, 0.17, 0.16, 0.42, 0.03, 'xXyYZ');
  }
  const S = 0x9aa5ae;
  mb.use(S).box(-0.045, 9.12, -0.75, 0.045, 9.21, 0.95, 'xXyYzZ');
  mb.beam([0, 8.55, 0.1], [0, 9.12, 0.62], 0.04, 0.04, false);
  for (const z of [0.8, -0.6]) insulator(mb, 9.21, z);
  mb.use(S).beam([0, 9.21, 0.15], [0, 9.24, 0.15], 0.03, 0.03, false);
  insulator(mb, 9.21, 0.15);
  mb.use(S).cbox(0, 8.3, 0.06, 0.07, 0.07, 1.1, 'xXyYzZ');
  for (const y of [7.95, 7.6])
    mb.use(S)
      .cbox(0, y - 0.02, 0.165, 0.05, 0.05, 0.14, 'xXyYZ')
      .use(0xe9e6da)
      .cyl(0, y - 0.06, 0.27, 0.05, 0.12, 6, { capBottom: true });
  mb.use(S)
    .cyl(0, 6.28, 0, 0.142, 0.12, 10, { r1: 0.142, capBottom: true })
    .cbox(0, 6.31, 0.18, 0.05, 0.07, 0.12, 'xXyYZ');
  mb.use(0x5c6880).cbox(0.24, 6.12, 0.24, 0.42, 0.17, 0.15, 'xXyYzZ'); // splice box of the telephone cable
  if (cans) {
    mb.use(S).cbox(0, 7.62, -0.05, 1.5, 0.08, 0.12, 'xXyYzZ');
    const X = cans > 2 ? [-0.62, 0.62] : [-0.46, 0.46];
    for (const x of X.slice(0, cans > 1 ? 2 : 1)) {
      mb.use(0xc3cdd2)
        .cyl(x, 7.7, -0.05, 0.27, 0.82, 12, { r1: 0.27 })
        .cyl(x, 8.52, -0.05, 0.285, 0.07, 12, { r1: 0.24, capBottom: true });
      mb.use(0xa9b6bd).cyl(x, 7.95, -0.05, 0.283, 0.05, 12, { r1: 0.283, capBottom: true });
      for (const k of [-0.1, 0.1]) mb.use(0xe9e6da).cyl(x + k, 8.59, -0.05, 0.035, 0.16, 5);
    }
    if (cans > 2)
      mb.use(0xc3cdd2)
        .cyl(0, 7.7, -0.42, 0.24, 0.8, 12)
        .cyl(0, 8.5, -0.42, 0.255, 0.06, 12, { r1: 0.2, capBottom: true });
  }
  mb.use(0x8d99a6);
  for (let i = 0; i < 9; i++) {
    const y = 2.3 + i * 0.42,
      s = i % 2 ? 1 : -1;
    mb.beam([s * 0.1, y, 0], [s * 0.3, y, 0], 0.022, 0.022);
  }
  mb.use(0xd7dde1).cbox(0, 2.6, -0.175, 0.2, 0.46, 0.13, 'xXyYz');
  mb.use(0x9aa5ae)
    .cyl(0.1, 0, -0.135, 0.025, 2.6, 5, { cap: false })
    .cyl(-0.02, 3.06, -0.16, 0.02, 3.1, 5, { cap: false });
  mb.use(0x3f6fb0).cbox(0, 1.98, 0.165, 0.2, 0.52, 0.03, 'xXyYZ'); // number plate
  if (light) {
    mb.use(S).tube(
      [
        [0, 4.85, 0.1],
        [0, 5.05, 0.3],
        [0, 5.08, 0.62],
      ],
      0.02,
      5,
    );
    flatHead(mb, 0, 5.03, 0.82, 0.17, 0.52, 0xdfe5e8);
    mb.use(0xdfe5e8).cbox(0, 4.55, 0.17, 0.1, 0.16, 0.08, 'xXyYZ');
  }
}

// ------------------------------------------------------------------------------------------------ vending machines and boxes
const DRINKS = [0xe25b4a, 0x3f86d8, 0xf0b43c, 0x54a86a, 0xf4f1e8, 0x8a5fb0, 0xf08a3c, 0x7a5236, 0x9ad0e8];
/** One machine with its back at z = 0 and the front at z = 0.76, centre x. */
function vending(mb, x, body, accent, rng, detail = true) {
  const w = 1.0,
    h = 1.84,
    d = 0.74,
    x0 = x - w / 2,
    x1 = x + w / 2;
  mb.use(body).box(x0, 0.06, 0, x1, h, d, 'xXYz');
  mb.use(DARK).box(x0 + 0.05, G0, 0.05, x1 - 0.05, 0.06, d - 0.06, 'xXzZ');
  mb.use(body)
    .quad([x0, 0.06, d], [x1, 0.06, d], [x1, 0.78, d], [x0, 0.78, d])
    .quad([x0, 1.7, d], [x1, 1.7, d], [x1, h, d], [x0, h, d])
    .quad([x0, 0.78, d], [x0 + 0.06, 0.78, d], [x0 + 0.06, 1.7, d], [x0, 1.7, d])
    .quad([x1 - 0.06, 0.78, d], [x1, 0.78, d], [x1, 1.7, d], [x1 - 0.06, 1.7, d]);
  const a = x0 + 0.06,
    b = x1 - 0.06,
    zb = d - 0.09;
  mb.use(0xf6f8fa, M.EMISSIVE, 120).quad([a, 0.78, zb], [b, 0.78, zb], [b, 1.7, zb], [a, 1.7, zb]);
  mb.use(0xe3e8ec, M.EMISSIVE, 60).box(a, 0.78, zb, b, 1.7, d, ''); // lit display
  mb.quad([a, 1.7, zb], [b, 1.7, zb], [b, 1.7, d], [a, 1.7, d])
    .quad([a, 0.78, d], [b, 0.78, d], [b, 0.78, zb], [a, 0.78, zb])
    .quad([a, 0.78, d], [a, 0.78, zb], [a, 1.7, zb], [a, 1.7, d])
    .quad([b, 0.78, zb], [b, 0.78, d], [b, 1.7, d], [b, 1.7, zb]);
  if (detail)
    for (let r = 0; r < 3; r++) {
      const y = 0.83 + r * 0.29;
      for (let i = 0; i < 6; i++) {
        const cx = a + 0.075 + i * ((b - a - 0.15) / 5);
        mb.use(rng.pick(DRINKS), M.EMISSIVE, 90).cbox(
          cx,
          y + 0.035,
          zb + 0.035,
          0.075,
          r === 2 ? 0.15 : 0.19,
          0.05,
          'xXYZ',
        );
      }
      mb.use(accent).cbox((a + b) / 2, y, zb + 0.035, b - a - 0.01, 0.03, 0.065, 'YZ');
    }
  mb.use(accent).box(x0 + 0.04, 0.52, d, x1 - 0.3, 0.7, d + 0.015, 'xXyYZ');
  mb.use(0x55627a).box(x0 + 0.12, 0.2, d, x1 - 0.3, 0.42, d + 0.02, 'xXyYZ');
  mb.use(0xc9d2d8).box(x1 - 0.25, 0.22, d, x1 - 0.07, 0.72, d + 0.02, 'xXyYZ');
  lamp(mb, 0x8ff0c0, 160).box(x1 - 0.22, 0.6, d + 0.02, x1 - 0.1, 0.66, d + 0.035, 'xXyYZ');
  mb.use(accent).box(x0 + 0.1, 1.745, d, x1 - 0.1, 1.805, d + 0.015, 'xXyYZ');
}
function vendLod(mb, xs, cols) {
  xs.forEach((x, i) => {
    mb.use(cols[i]).box(x - 0.5, G0, 0, x + 0.5, 1.84, 0.74);
    lamp(mb, 0xf6f8fa, 110).quad(
      [x - 0.42, 0.8, 0.8],
      [x + 0.42, 0.8, 0.8],
      [x + 0.42, 1.68, 0.8],
      [x - 0.42, 1.68, 0.8],
    );
  });
}
const LIV = [
  [0xe2523f, 0xfaf6ee],
  [0x3f7fd0, 0xf4f6f8],
  [0xf2f3f0, 0x3f9a6a],
  [0xf4f3ee, 0xd8473a],
  [0x3f9a7a, 0xf6f1de],
  [0xf0c23c, 0x46597a],
  [0xf6eee2, 0x8a5a3c],
];
const vend = (list, bin) =>
  B((mb, lod, rng) => {
    if (lod > 1) return;
    const n = list.length,
      xs = list.map((_, i) => (i - (n - 1) / 2) * 1.06);
    if (lod) {
      vendLod(
        mb,
        xs,
        list.map((i) => LIV[i][0]),
      );
      return;
    }
    list.forEach((k, i) => vending(mb, xs[i], LIV[k][0], LIV[k][1], rng));
    if (bin) canBin(mb, xs[n - 1] + 0.83, 0.32, 0x5fa3d8);
  });
function canBin(mb, x, z, hex) {
  mb.use(hex).cbox(x, G0, z, 0.44, 0.95, 0.42);
  mb.use(0xf2f4f4).cbox(x, 0.83, z, 0.47, 0.13, 0.45, 'xXyYzZ');
  mb.use(DARK);
  for (const s of [-0.1, 0.1]) mb.cyl(x + s, 0.96, z, 0.065, 0.012, 8);
}

// ------------------------------------------------------------------------------------------------ bicycles
/** Bicycle along z, front wheel at +z, wheels touching y = 0. Frame colour is white so that the instance tint shows. */
function bike(mb, x, z, frame, { basket = true, lean = 0, yaw = 0, seg = 9 } = {}) {
  mb.push().translate(x, 0, z).rotateY(yaw).rotateZ(lean);
  const R = 0.32,
    zf = 0.55,
    zr = -0.5,
    ring = (cz) => {
      const p = [];
      for (let i = 0; i <= seg; i++) {
        const a = (i / seg) * Math.PI * 2;
        p.push([0, R + Math.sin(a) * (R - 0.02), cz + Math.cos(a) * (R - 0.02)]);
      }
      mb.use(0x55617a).tube(p, 0.021, 4);
      mb.use(0xd5dce2)
        .beam([0, 0.06, cz], [0, 2 * R - 0.06, cz], 0.006, 0.012, false)
        .beam([0, R, cz - 0.26], [0, R, cz + 0.26], 0.006, 0.012, false);
    };
  ring(zf);
  ring(zr);
  const T = (a, b, r = 0.03) => mb.beam(a, b, r, r, false);
  mb.use(frame);
  T([0, R, zr], [0, 0.3, 0.0]);
  T([0, 0.28, 0.0], [0, 0.82, -0.17]);
  T([0, 0.3, 0.0], [0, 0.76, 0.38], 0.036);
  T([0, 0.66, -0.12], [0, 0.72, 0.36]);
  T([0, R, zf], [0, 0.98, 0.33]);
  T([0, R, zr], [0, 0.7, -0.14], 0.022);
  mb.use(0x8d99a6).beam([-0.26, 1.0, 0.26], [0.26, 1.0, 0.26], 0.024, 0.024);
  mb.use(0x6a4f3f).cbox(0, 0.83, -0.2, 0.16, 0.07, 0.26);
  mb.use(frame).tube(
    [
      [0, 0.42, zr - 0.33],
      [0, 0.63, zr - 0.18],
      [0, 0.69, zr],
      [0, 0.63, zr + 0.18],
    ],
    0.03,
    4,
  );
  mb.use(0x9aa5ae).cbox(0, 0.24, 0, 0.2, 0.09, 0.09);
  if (basket)
    mb.use(0xc9d1d6)
      .cyl(0, 0.8, 0.52, 0.13, 0.22, 7, { r1: 0.18, cap: false, capBottom: true })
      .use(0x7d8894)
      .cyl(0, 0.94, 0.52, 0.15, 0.004, 7);
  mb.pop();
}
const BIKES = [0x5f9ad0, 0xd86a5a, 0xf0ece2, 0x6fae8a, 0x5a6580, 0xe2b04a, 0xb0c4d6, 0xd9a0b4];
function bikeRow(mb, lod, rng, n = 5) {
  // front wheels in a low steel rack, row along x
  if (lod) return;
  const w = (n - 1) * 0.6;
  mb.use(0xb9c3cb)
    .beam([-w / 2 - 0.35, 0.42, 0.62], [w / 2 + 0.35, 0.42, 0.62], 0.05, 0.05)
    .beam([-w / 2 - 0.3, G0, 0.62], [-w / 2 - 0.3, 0.4, 0.62], 0.05, 0.05, false)
    .beam([w / 2 + 0.3, G0, 0.62], [w / 2 + 0.3, 0.4, 0.62], 0.05, 0.05, false);
  for (let i = 0; i < n; i++) {
    if (rng.chance(0.1)) continue;
    bike(mb, -w / 2 + i * 0.6 + rng.f(-0.03, 0.03), rng.f(-0.06, 0.04), rng.pick(BIKES), {
      basket: rng.chance(0.75),
      lean: rng.f(-0.1, 0.1),
      seg: 8,
    });
  }
}

// ------------------------------------------------------------------------------------------------ seats, bins, posts, boxes
function shelter(mb, lod) {
  // bus shelter: open towards the road, bench, lit poster, separate stop sign
  if (lod > 1) return;
  const c = 0x7f8fa6,
    W = 1.9;
  if (lod) {
    mb.use(c).cbox(0, 2.42, 0, 4.1, 0.1, 1.5, 'xXyYzZ');
    for (const x of [-W, W]) mb.cbox(x, G0, -0.55, 0.09, 2.54, 0.09, 'xXzZ');
    mb.use(0xcfe3ec).cbox(0, 0.35, -0.6, 3.6, 1.8, 0.03, 'zZ');
    return;
  }
  for (const x of [-W, -0.62, 0.62, W]) mb.use(c).cbox(x, G0, -0.6, 0.08, 2.54, 0.08, 'xXzZ');
  for (const x of [-W, W]) mb.use(c).beam([x, 2.38, -0.56], [x, 2.38, 0.7], 0.07, 0.08, false);
  mb.use(0xe6ebee).cbox(0, 2.42, 0.02, 4.1, 0.1, 1.56, 'xXyYzZ');
  mb.use(0x4f86c0).cbox(0, 2.44, 0.815, 3.9, 0.06, 0.03, 'xXyYZ');
  lamp(mb, COOL, 120).cbox(0, 2.385, 0.1, 3.0, 0.035, 0.12, 'xXyzZ');
  for (const [a, b] of [
    [-W, -0.62],
    [-0.62, 0.62],
  ])
    (mb.use(0xcfe6ee, M.GLASS).box(a + 0.05, 0.3, -0.615, b - 0.05, 2.1, -0.585, 'zZ'),
      mb
        .use(c)
        .box(a + 0.04, 0.24, -0.62, b - 0.04, 0.3, -0.58, 'yYzZ')
        .box(a + 0.04, 2.1, -0.62, b - 0.04, 2.16, -0.58, 'yYzZ'));
  mb.use(0xe8edf0).box(0.7, 0.3, -0.68, 1.82, 2.12, -0.52, 'xXyYzZ');
  mb.sign('s', 7, 1.26, 1.25, -0.49, 0.96, 1.6);
  mb.sign('s', 19, 1.26, 1.25, -0.71, 0.96, 1.6, Math.PI);
  mb.use(WOOD, M.WOOD);
  for (const z of [-0.42, -0.28, -0.14]) mb.cbox(-0.6, 0.42, z, 2.2, 0.045, 0.11, 'xXyYzZ');
  mb.use(c);
  for (const x of [-1.5, -0.6, 0.3]) mb.cbox(x, G0, -0.28, 0.06, 0.54, 0.34, 'xXzZ');
  stopSign(mb, 2.55, 0.62);
}
function stopSign(mb, x, z) {
  // round plate, time table board, heavy foot
  mb.use(0xd9dee2, M.CONCRETE).cyl(x, G0, z, 0.24, 0.24, 10, { r1: 0.2 });
  mb.use(0xe4e8ea).cyl(x, 0.1, z, 0.03, 2.55, 7);
  mb.use(0xe2553f)
    .push()
    .translate(x, 2.42, z)
    .rotateY(Math.PI / 2)
    .rotateX(Math.PI / 2)
    .cyl(0, -0.045, 0, 0.3, 0.09, 16, { capBottom: true })
    .pop();
  for (const s of [1, -1]) picto(mb, 'bus', x + s * 0.062, 2.42, z, 0.36, (s * Math.PI) / 2);
  mb.use(0xe2553f).cbox(x, 1.92, z, 0.09, 0.16, 0.5, 'xXyYzZ');
  mb.use(0xf7f6f0).cbox(x, 0.95, z, 0.08, 0.85, 0.42, 'xXyYzZ');
  mb.use(0x6b7c98);
  for (const s of [1, -1])
    for (let i = 0; i < 4; i++)
      mb.cbox(x + s * 0.046, 1.05 + i * 0.17, z, 0.024, 0.07, 0.34, s > 0 ? 'XyYzZ' : 'xyYzZ');
}
function bench(mb, lod) {
  if (lod) return;
  mb.use(WOOD, M.WOOD);
  for (const z of [-0.17, 0, 0.17]) mb.cbox(0, 0.42, z, 1.6, 0.045, 0.14, 'xXyYzZ');
  for (const y of [0.62, 0.8]) mb.cbox(0, y, -0.29, 1.6, 0.13, 0.035, 'xXyYzZ');
  mb.use(0x5b6b86);
  for (const x of [-0.62, 0.62]) {
    mb.cbox(x, G0, 0.16, 0.05, 0.54, 0.05, 'xXzZ')
      .cbox(x, G0, -0.2, 0.05, 0.54, 0.05, 'xXzZ')
      .cbox(x, 0.385, -0.02, 0.055, 0.035, 0.44, 'xXyzZ');
    mb.beam([x, 0.42, -0.255], [x, 0.95, -0.33], 0.04, 0.04);
  }
}
function bench2(mb, lod) {
  if (lod) return;
  mb.use(0xd8dcdc, M.STONE).cbox(0, 0.3, 0, 1.9, 0.16, 0.5, 'xXyYzZ');
  for (const x of [-0.65, 0.65]) mb.cbox(x, G0, 0, 0.28, 0.42, 0.4, 'xXzZ');
  mb.use(WOOD, M.WOOD);
  for (const z of [-0.16, 0, 0.16]) mb.cbox(-0.3, 0.46, z, 1.1, 0.05, 0.13);
  lamp(mb, WARM, 60).cbox(0, 0.27, 0, 1.0, 0.03, 0.3, 'xXyzZ');
}
function bin(mb, lod) {
  if (lod) return;
  const C = [0x5fa36c, 0x4f86c0, 0xb9c3cb];
  C.forEach((c, i) => {
    const x = (i - 1) * 0.43;
    mb.use(0xeef1f1).cbox(x, G0, 0, 0.385, 0.92, 0.41);
    mb.use(c).cbox(x, 0.8, 0, 0.42, 0.16, 0.44, 'xXyYzZ');
    mb.use(DARK)
      .push()
      .translate(x, 0.6, 0.21)
      .rotateX(Math.PI / 2)
      .cyl(0, 0, 0, 0.09, 0.012, 10)
      .pop();
    mb.use(c).cbox(x, 0.2, 0.215, 0.24, 0.12, 0.03, 'xXyYZ');
  });
}
function binOne(mb, lod) {
  if (lod) return;
  mb.use(0x6b7c98).cyl(0, G0, 0, 0.22, 0.9, 10, { r1: 0.25 });
  mb.use(0x4a5670).cyl(0, 0.78, 0, 0.17, 0.014, 10);
  mb.use(0xc9d2d8).cyl(0, 0.62, 0, 0.262, 0.06, 10, { r1: 0.264, capBottom: true });
}
function bollard(mb, lod) {
  if (lod) return;
  mb.use(0xd3dade)
    .cyl(0, 0.02, 0, 0.055, 0.59, 9, { cap: false })
    .cyl(0, 0.67, 0, 0.055, 0.13, 9, { cap: false })
    .sphere(0, 0.8, 0, 0.055, 9, 3, { half: true, sy: 0.6 });
  mb.use(YELLOW).cyl(0, 0.6, 0, 0.074, 0.08, 9, { capBottom: true });
  mb.use(0x9aa5ae).cyl(0, G0, 0, 0.09, 0.16, 9);
}
function bollardIron(mb, lod) {
  if (lod) return;
  mb.use(IRON)
    .cyl(0, G0, 0, 0.11, 0.24, 8, { r1: 0.09 })
    .cyl(0, 0.12, 0, 0.07, 0.62, 8, { r1: 0.055, cap: false })
    .cyl(0, 0.74, 0, 0.085, 0.05, 8, { capBottom: true })
    .sphere(0, 0.84, 0, 0.07, 8, 5);
  mb.use(WHITE).cyl(0, 0.58, 0, 0.078, 0.07, 8, { r1: 0.076, capBottom: true });
}
function postbox(mb, lod) {
  if (lod) return;
  mb.use(0xa8b2ba).cbox(0, G0, 0, 0.16, 0.62, 0.16, 'xXzZ').cbox(0, G0, 0, 0.42, 0.16, 0.36);
  mb.use(RED).cbox(0, 0.5, 0, 0.5, 0.78, 0.42, 'xXyYzZ').cbox(0, 1.28, 0, 0.54, 0.06, 0.46, 'xXyYzZ');
  mb.use(0x4a5670).cbox(-0.115, 1.1, 0.215, 0.2, 0.05, 0.02, 'xXyYZ').cbox(0.115, 1.1, 0.215, 0.2, 0.05, 0.02, 'xXyYZ');
  mb.use(WHITE).cbox(0, 0.76, 0.215, 0.3, 0.2, 0.03, 'xXyYZ');
  mb.use(0xe9c94e).cbox(0, 0.62, 0.215, 0.36, 0.045, 0.03, 'xXyYZ');
}
function postboxOld(mb, lod) {
  if (lod) return;
  mb.use(0x8e3b34).cyl(0, G0, 0, 0.24, 0.26, 12);
  mb.use(RED)
    .cyl(0, 0.14, 0, 0.2, 1.05, 12, { cap: false })
    .cyl(0, 1.19, 0, 0.25, 0.07, 12, { capBottom: true, cap: false })
    .sphere(0, 1.26, 0, 0.25, 12, 4, { half: true, sy: 0.55 });
  mb.use(0x4a5670).cbox(0, 1.0, 0.195, 0.2, 0.05, 0.03, 'xXyYZ');
  mb.use(WHITE).cbox(0, 0.62, 0.195, 0.16, 0.24, 0.02, 'xXyYZ');
}
function booth(mb, lod) {
  if (lod) return;
  const c = 0x5f8f86,
    h = 2.2,
    r = 0.45;
  mb.use(CONC, M.CONCRETE).cbox(0, G0, 0, 1.0, 0.2, 1.0);
  for (const [x, z] of [
    [-r, -r],
    [r, -r],
    [r, r],
    [-r, r],
  ])
    mb.use(c).cbox(x, 0.08, z, 0.07, h - 0.08, 0.07, 'xXzZ');
  mb.use(c)
    .cbox(0, h, 0, 1.02, 0.12, 1.02, 'xXyYzZ')
    .cbox(0, h + 0.12, 0, 0.8, 0.08, 0.8);
  lamp(mb, 0xf6fbff, 110).cbox(0, h - 0.04, 0, 0.7, 0.04, 0.7, 'xXyzZ');
  mb.use(0xcfe6ee, M.GLASS);
  for (const y of [
    [0.25, 1.05],
    [1.13, 2.05],
  ]) {
    mb.box(-r + 0.045, y[0], r - 0.012, r - 0.045, y[1], r + 0.03, 'zZ')
      .box(-r - 0.012, y[0], -r + 0.045, -r + 0.012, y[1], r - 0.045, 'xX')
      .box(r - 0.012, y[0], -r + 0.045, r + 0.012, y[1], r - 0.045, 'xX');
  }
  mb.use(c)
    .cbox(0, 1.05, r, 0.82, 0.08, 0.05, 'yYzZ')
    .cbox(-r, 1.05, 0, 0.05, 0.08, 0.82, 'yYxX')
    .cbox(r, 1.05, 0, 0.05, 0.08, 0.82, 'yYxX')
    .cbox(0, 0.17, r, 0.82, 0.08, 0.05, 'yYzZ')
    .cbox(-r, 0.17, 0, 0.05, 0.08, 0.82, 'yYxX')
    .cbox(r, 0.17, 0, 0.05, 0.08, 0.82, 'yYxX');
  mb.use(0xe4e8ea).cbox(0, 0.08, -r, 0.82, 2.1, 0.03, 'zZ');
  mb.use(0xcfd6da).cbox(0, 0.9, -0.31, 0.6, 0.05, 0.22, 'xXyYzZ');
  mb.use(0x5fb07a).cbox(0, 0.95, -0.33, 0.34, 0.5, 0.16, 'xXYzZ');
  mb.use(DARK).cbox(-0.1, 1.05, -0.24, 0.07, 0.32, 0.05, 'xXyYZ');
}
function taxiStand(mb, lod) {
  if (lod) return;
  mb.use(CONC, M.CONCRETE).cyl(0, G0, 0, 0.22, 0.24, 10, { r1: 0.18 });
  mb.use(0xe4e8ea).cyl(0, 0.1, 0, 0.035, 2.75, 7, { cap: false });
  mb.use(0xf0b43c, M.EMISSIVE, 60)
    .cbox(0, 2.85, 0, 0.16, 0.62, 0.62, 'yYzZ')
    .box(-0.08, 2.85, -0.31, -0.08, 3.47, 0.31, 'x')
    .box(0.08, 2.85, -0.31, 0.08, 3.47, 0.31, 'X');
  for (const s of [1, -1]) picto(mb, 'taxi', s * 0.105, 3.16, 0, 0.5, (s * Math.PI) / 2);
  mb.use(0xf7f6f0).cbox(0, 1.35, 0, 0.1, 0.6, 0.4, 'xXyYzZ');
  mb.use(0x6b7c98).cbox(0.056, 1.72, 0, 0.026, 0.12, 0.3, 'XyYzZ').cbox(-0.056, 1.72, 0, 0.026, 0.12, 0.3, 'xyYzZ');
}
function hydrant(mb, lod) {
  if (lod) return;
  mb.use(RED)
    .cyl(0, G0, 0, 0.13, 0.2, 9)
    .cyl(0, 0.08, 0, 0.095, 0.55, 9, { cap: false })
    .cyl(0, 0.63, 0, 0.125, 0.05, 9, { capBottom: true, cap: false })
    .sphere(0, 0.68, 0, 0.125, 9, 3, { half: true, sy: 0.7 });
  mb.use(0xe9c94e)
    .push()
    .translate(0, 0.45, 0)
    .rotateZ(Math.PI / 2)
    .cyl(0, -0.17, 0, 0.05, 0.34, 7, { capBottom: true })
    .pop();
  mb.use(0xe4e8ea).cyl(0, 0.76, 0, 0.035, 0.05, 6);
}
function hydrantSign(mb, lod) {
  if (lod) return;
  mb.use(RED).cyl(0, G0, 0, 0.035, 2.75, 7);
  mb.push()
    .translate(0, 2.35, 0)
    .rotateY(Math.PI / 2)
    .rotateX(Math.PI / 2);
  mb.use(WHITE).cyl(0, -0.02, 0, 0.29, 0.04, 16, { capBottom: true });
  mb.use(RED).cyl(0, 0.02, 0, 0.25, 0.012, 16);
  mb.cyl(0, -0.032, 0, 0.25, 0.012, 16, { cap: false, capBottom: true });
  mb.pop();
  mb.use(RED).cbox(0, G0, 0.2, 0.34, 0.82, 0.2);
  mb.use(WHITE).cbox(0, 0.42, 0.305, 0.22, 0.1, 0.03, 'xXyYZ');
}
function cabinet(mb, lod) {
  if (lod) return;
  const c = 0xb9c6b4;
  mb.use(CONC, M.CONCRETE).cbox(0, G0, 0, 1.24, 0.2, 0.54);
  mb.use(c).cbox(0, 0.08, 0, 1.12, 1.18, 0.44, 'xXzZ').cbox(0, 1.26, 0, 1.18, 0.06, 0.5, 'xXyYzZ');
  mb.use(0x9fae9b);
  for (const x of [-0.28, 0.28]) mb.cbox(x, 0.16, 0.225, 0.5, 1.0, 0.03, 'xXyYZ');
  mb.use(0x7f8f80);
  for (let i = 0; i < 4; i++) mb.cbox(0.28, 0.26 + i * 0.07, 0.24, 0.34, 0.03, 0.03, 'xXyYZ');
  mb.use(YELLOW).cbox(-0.28, 0.85, 0.24, 0.16, 0.16, 0.03, 'xXyYZ');
}
function cabinetSlim(mb, lod) {
  if (lod) return;
  mb.use(CONC, M.CONCRETE).cbox(0, G0, 0, 0.62, 0.18, 0.42);
  mb.use(0xd5d9da).cbox(0, 0.06, 0, 0.54, 1.35, 0.34, 'xXYzZ');
  mb.use(0xbac2c6).cbox(0, 0.16, 0.175, 0.44, 1.12, 0.03, 'xXyYZ');
  mb.use(0x4f86c0).cbox(-0.1, 1.06, 0.19, 0.16, 0.1, 0.03, 'xXyYZ');
}
function newsstand(mb, lod) {
  if (lod) return; // kiosk opening towards -z, the footway
  const c = 0x4f7f78;
  mb.use(c, M.METAL_PANEL).cbox(0, G0, 0.1, 2.5, 0.92, 1.1, 'xXzZ');
  mb.use(0xe8e2d2).cbox(0, 0.8, 0.02, 2.6, 0.07, 1.34, 'xXyYzZ');
  mb.use(c, M.METAL_PANEL)
    .box(-1.25, 0.87, 0.55, 1.25, 2.3, 0.65, 'xXzZ')
    .box(-1.25, 0.87, -0.4, -1.17, 2.3, 0.55, 'xXz')
    .box(1.17, 0.87, -0.4, 1.25, 2.3, 0.55, 'xXz');
  mb.use(0xe6ebee).cbox(0, 2.3, 0, 2.8, 0.12, 1.6, 'xXyYzZ');
  lamp(mb, WARM, 110).cbox(0, 2.265, 0.1, 2.0, 0.035, 0.1, 'xXyzZ');
  mb.push().translate(0, 2.12, -0.8).rotateX(0.5);
  mb.use(0xd8473a).box(-1.4, 0, -0.62, 1.4, 0.03, 0.04, 'xXyYzZ');
  mb.pop();
  const P = [0xe25b4a, 0x3f86d8, 0xf0b43c, 0xf4f1e8, 0x54a86a, 0x8a5fb0, 0xf08a3c];
  for (let i = 0; i < 9; i++)
    mb.use(P[(i * 3) % 7]).cbox(-1.04 + i * 0.26, 0.87, -0.44, 0.2, 0.04 + (i % 3) * 0.035, 0.27, 'xXYzZ');
  for (let r = 0; r < 2; r++)
    for (let i = 0; i < 8; i++)
      mb.use(P[(i * 2 + r * 3 + 1) % 7]).cbox(-1.0 + i * 0.285, 1.15 + r * 0.5, 0.53, 0.22, 0.34, 0.03, 'xXyYz');
  mb.sign('h', 20, 0, 2.62, 0.35, 1.9, 0.46, 0);
  mb.sign('h', 20, 0, 2.62, 0.27, 1.9, 0.46, Math.PI);
  mb.use(0xe6ebee).box(-1.0, 2.42, 0.29, 1.0, 2.88, 0.33, 'xXY');
}
function meter(mb, lod) {
  if (lod) return;
  mb.use(0x9aa5ae).cyl(0, G0, 0, 0.04, 1.22, 7, { cap: false }).cyl(0, G0, 0, 0.09, 0.14, 8);
  mb.use(0x5f82ae).cbox(0, 1.08, 0, 0.24, 0.36, 0.17, 'xXyYzZ').cyl(0, 1.44, 0, 0.085, 0.06, 8, { r1: 0.05 });
  mb.use(0xeaf2ea, M.EMISSIVE, 60).cbox(0, 1.27, -0.09, 0.16, 0.09, 0.03, 'xXyYz');
  mb.use(YELLOW).cbox(0, 1.12, -0.09, 0.16, 0.05, 0.03, 'xXyYz');
}
function clock(mb, lod) {
  // two-faced public clock, always ten past ten
  if (lod > 1) return;
  const c = NAVY;
  if (lod) {
    mb.use(c).cyl(0, G0, 0, 0.08, 3.4, 4, { cap: false });
    lamp(mb, 0xfaf6e8, 160).cbox(0, 3.25, 0, 0.62, 0.62, 0.16, 'xXyYzZ');
    return;
  }
  mb.use(c).cyl(0, G0, 0, 0.2, 0.3, 10, { r1: 0.17 }).cyl(0, 0.18, 0, 0.09, 0.6, 10, { r1: 0.06, cap: false });
  pole(mb, 0, 0, 0.055, 0.05, 3.2, 8, false);
  mb.push()
    .translate(0, 3.55, 0)
    .rotateX(Math.PI / 2);
  mb.use(c).cyl(0, -0.11, 0, 0.4, 0.22, 20, { cap: false });
  for (const s of [1, -1]) {
    const y = s > 0 ? 0.07 : -0.07;
    lamp(mb, 0xfaf6e8, 160);
    mb.cyl(0, s > 0 ? y - 0.01 : y, 0, 0.365, 0.01, 20, { cap: s > 0, capBottom: s < 0 });
  }
  mb.pop();
  mb.push().translate(0, 3.55, 0);
  for (const s of [1, -1]) {
    mb.push().rotateY(s > 0 ? 0 : Math.PI);
    const ring = 24;
    mb.use(c);
    for (let i = 0; i < ring; i++) {
      const a = (i / ring) * Math.PI * 2,
        b = ((i + 1) / ring) * Math.PI * 2,
        p = (r, t) => [Math.sin(t) * r, Math.cos(t) * r, 0.11];
      mb.quad(p(0.36, b), p(0.4, b), p(0.4, a), p(0.36, a));
    }
    mb.use(DARK);
    for (let i = 0; i < 12; i++) {
      mb.push()
        .rotateZ((i / 12) * Math.PI * 2)
        .cbox(0, i % 3 ? 0.3 : 0.27, 0.085, 0.022, i % 3 ? 0.035 : 0.065, 0.01, 'Z')
        .pop();
    }
    for (const [a, l, w, z] of [
      [-1.05, 0.29, 0.024, 0.095],
      [0.87, 0.2, 0.034, 0.09],
    ])
      mb.push().rotateZ(a).cbox(0, -0.03, z, w, l, 0.01, 'xXyYZ').pop();
    mb.pop();
  }
  mb.pop();
}
function planterTub(mb, lod, rng) {
  if (lod) return;
  mb.use(0xc98f6e)
    .cyl(0, G0, 0, 0.27, 0.57, 12, { r1: 0.36, cap: false })
    .cyl(0, 0.45, 0, 0.39, 0.08, 12, { r1: 0.39, capBottom: true, cap: false });
  mb.use(0x7f6a55, M.SOIL).cyl(0, 0.46, 0, 0.37, 0.01, 12);
  mb.use(0x6fb45c, M.LEAVES).sphere(0, 0.72, 0, 0.36, 8, 5, { sy: 0.85 }).sphere(0.15, 0.95, 0.05, 0.2, 7, 4);
  mb.use(0xf2a9c0, M.LEAVES);
  for (let i = 0; i < 6; i++) {
    const a = i * 1.05 + rng.f(0, 0.4);
    mb.sphere(Math.cos(a) * 0.3, 0.66 + rng.f(0, 0.2), Math.sin(a) * 0.3, 0.085, 5, 3);
  }
}
function planterBox(mb, lod, rng) {
  if (lod) return;
  mb.use(0xd6d3cb, M.STONE)
    .cbox(0, G0, 0, 2.0, 0.6, 0.62, 'xXzZ')
    .box(-1.0, 0.48, -0.31, 1.0, 0.48, -0.24, 'Y')
    .box(-1.0, 0.48, 0.24, 1.0, 0.48, 0.31, 'Y')
    .box(-1.0, 0.48, -0.24, -0.93, 0.48, 0.24, 'Y')
    .box(0.93, 0.48, -0.24, 1.0, 0.48, 0.24, 'Y');
  const g = [0x6fb45c, 0x7fbf63, 0x5ba35a];
  for (let i = 0; i < 5; i++) {
    mb.use(g[i % 3], M.LEAVES).sphere(-0.72 + i * 0.36, 0.5, rng.f(-0.04, 0.04), rng.f(0.23, 0.31), 7, 4, {
      sy: rng.f(0.8, 1.2),
    });
  }
  mb.use(0xf6d25a, M.LEAVES);
  for (let i = 0; i < 7; i++)
    mb.sphere(-0.8 + i * 0.27, 0.68 + rng.f(-0.06, 0.05), (i % 2 ? 1 : -1) * 0.13, 0.07, 5, 3);
}
function cones(mb, lod) {
  if (lod) return;
  const X = [-1.1, 0, 1.1];
  for (const x of X) {
    mb.use(0x55627a).cbox(x, 0, 0, 0.38, 0.05, 0.38);
    mb.use(0xf07040)
      .cyl(x, 0.05, 0, 0.14, 0.28, 9, { r1: 0.095, cap: false })
      .cyl(x, 0.45, 0, 0.07, 0.25, 9, { r1: 0.028 });
    mb.use(WHITE).cyl(x, 0.33, 0, 0.095, 0.12, 9, { r1: 0.07, cap: false });
  }
  for (let k = 0; k < 2; k++)
    for (let i = 0; i < 6; i++) {
      const a = X[k] + 0.04 + i * 0.17;
      mb.use(i % 2 ? WHITE : 0xf2c33c).beam([a, 0.62, 0], [a + 0.17, 0.62, 0], 0.045, 0.045, i === 0 || i === 5);
    }
}
function barrier(mb, lod) {
  if (lod) return;
  for (const x of [-0.75, 0.75]) {
    mb.use(0xf0c23c)
      .beam([x, 0, -0.26], [x, 0.98, -0.02], 0.045, 0.045)
      .beam([x, 0, 0.26], [x, 0.98, 0.02], 0.045, 0.045);
  }
  for (const y of [0.55, 0.82])
    for (let i = 0; i < 8; i++)
      mb.use(i % 2 ? WHITE : 0xf07a3c).box(
        -0.9 + i * 0.225,
        y,
        0.17 - (y - 0.5) * 0.5,
        -0.9 + (i + 1) * 0.225,
        y + 0.16,
        0.2 - (y - 0.5) * 0.5,
        i === 0 ? 'xyYzZ' : i === 7 ? 'XyYzZ' : 'yYzZ',
      );
  lamp(mb, 0xff8a4a, 120).sphere(0, 1.07, 0.03, 0.07, 7, 5);
  mb.use(DARK).cyl(0, 0.98, 0.03, 0.04, 0.04, 6, { capBottom: true });
}
function trash(mb, lod, rng) {
  if (lod) return;
  const C = [0xe9ecee, 0xdfe6ea, 0xf2ead2, 0xcfdde6, 0x8d99a6];
  for (let i = 0; i < 7; i++)
    mb.use(C[i % 5]).sphere(
      -0.62 + (i % 4) * 0.4 + rng.f(-0.06, 0.06),
      i > 3 ? 0.42 : 0.17,
      rng.f(-0.16, 0.16),
      rng.f(0.2, 0.27),
      7,
      5,
      { sy: 0.85 },
    );
  mb.use(0xc9a26e).push().translate(0.9, 0, 0).rotateY(0.3).cbox(0, G0, 0, 0.46, 0.5, 0.36).pop();
  mb.use(0x4f9ab0, M.MESH).push().translate(-0.1, 0, 0).beam([-0.85, 0.02, 0.36], [0.6, 0.02, 0.36], 0.05, 0.04).pop();
}
function crates(mb, lod, rng) {
  if (lod) return;
  const C = rng.shuffle([0xf0b43c, 0xe2694a, 0x4f86c0, 0x7fae8c, 0xe9e3d4]),
    H = rng.pick([
      [3, 2, 1],
      [2, 1, 3],
      [1, 3, 2],
    ]);
  let x = -0.5;
  for (let s = 0; s < 3; s++) {
    const n = H[s],
      c = C[s];
    for (let i = 0; i < n; i++) {
      const y = i * 0.32;
      mb.use(c).cbox(x, i ? y : G0, 0, 0.44, i ? 0.3 : 0.3 - G0, 0.34, 'xXYzZ');
      mb.use(0x5a4a40).cbox(x, y + 0.12, 0.175, 0.2, 0.07, 0.03, 'xXyYZ');
    }
    x += 0.5;
  }
}
function pots(mb, lod, rng) {
  if (lod) return;
  const C = rng.shuffle([0xc77f5e, 0x9fb7c4, 0xe6e0d0, 0x7f9f8a, 0xb9694e]),
    F = rng.shuffle([0xf2a9c0, 0xf6d25a, 0xffffff, 0xb79ae0]);
  for (let i = 0; i < 5; i++) {
    const x = -0.95 + i * 0.47 + rng.f(-0.05, 0.05),
      z = rng.f(-0.06, 0.06),
      r = rng.f(0.13, 0.19),
      h = rng.f(0.2, 0.34);
    mb.use(C[i]).cyl(x, G0, z, r * 0.78, h - G0, 8, { r1: r, cap: false });
    mb.use(0x7f6a55).cyl(x, h - 0.03, z, r * 0.94, 0.01, 8);
    const g = rng.f(0.18, 0.28);
    mb.use(i % 2 ? 0x6fb45c : 0x5ba35a, M.LEAVES).sphere(x, h + g * 0.7, z, g, 7, 5, { sy: rng.f(0.9, 1.7) });
    if (i % 3 !== 1)
      for (let k = 0; k < 4; k++) {
        const a = k * 1.57 + i;
        mb.use(F[i % 4], M.LEAVES).sphere(
          x + Math.cos(a) * g * 0.85,
          h + g * 0.9 + (k % 2) * 0.1,
          z + Math.sin(a) * g * 0.85,
          0.06,
          5,
          3,
        );
      }
  }
}
function mapBoard(mb, lod) {
  if (lod) return;
  for (const x of [-0.72, 0.72]) mb.use(0x7f8fa6).cbox(x, G0, 0, 0.08, 2.22, 0.08);
  mb.use(0x46597a).cbox(0, 0.85, 0, 1.3, 1.12, 0.07, 'xXyYzZ');
  mb.use(0xeef3ea)
    .cbox(-0.12, 0.95, -0.042, 0.95, 0.82, 0.03, 'xXyYz')
    .use(0x9cd07a)
    .cbox(-0.35, 1.3, -0.056, 0.3, 0.3, 0.03, 'xXyYz')
    .use(0x7fbde8)
    .cbox(0.12, 1.02, -0.056, 0.36, 0.18, 0.03, 'xXyYz')
    .use(0xf2a05c)
    .cbox(0.05, 1.42, -0.056, 0.4, 0.05, 0.03, 'xXyYz');
  picto(mb, 'info', 0.5, 1.62, -0.05, 0.22, Math.PI);
  mb.use(0xe6ebee).cbox(0, 2.1, 0, 1.7, 0.06, 0.34, 'xXyYzZ');
}
function bikeRackEmpty(mb, lod) {
  if (lod) return;
  mb.use(STEEL);
  for (let i = 0; i < 3; i++) {
    const x = (i - 1) * 0.95;
    mb.tube(
      [
        [x - 0.32, G0, 0],
        [x - 0.32, 0.62, 0],
        [x - 0.24, 0.76, 0],
        [x + 0.24, 0.76, 0],
        [x + 0.32, 0.62, 0],
        [x + 0.32, G0, 0],
      ],
      0.026,
      6,
    );
  }
}

export const props = {
  lamp_street: B(lampStreet),
  lamp_avenue: B((mb, lod) => lampAvenue(mb, lod)),
  lamp_avenue_banner: B((mb, lod) => lampAvenue(mb, lod, { hex: 0x5b7088, base: NAVY, banner: 21 })),
  lamp_globe: B(lampGlobe),
  lamp_alley: B(lampAlley),
  lamp_iron: B(lampIron),
  lamp_andon: B(lampAndon),
  lamp_expressway: B(lampExpressway),
  lamp_slim: B(lampSlim),
  utility_pole: B((mb, lod) => utilityPole(mb, lod)),
  utility_pole_tr: B((mb, lod) => utilityPole(mb, lod, { cans: 2 })),
  utility_pole_tr3: B((mb, lod) => utilityPole(mb, lod, { cans: 3, light: true })),
  utility_pole_lamp: B((mb, lod) => utilityPole(mb, lod, { light: true })),
  utility_pole_wood: B((mb, lod) => utilityPole(mb, lod, { wood: true })),
  utility_pole_wood_lamp: B((mb, lod) => utilityPole(mb, lod, { wood: true, light: true })),
  vending_machine: vend([0]),
  vending_blue: vend([1], true),
  vending_pair: vend([3, 1], true),
  vending_trio: vend([2, 0, 5], true),
  vending_old: vend([6, 4]),
  bench: B(bench),
  bench_stone: B(bench2),
  bin: B(bin),
  bin_round: B(binOne),
  bollard: B(bollard),
  bollard_iron: B(bollardIron),
  postbox: B(postbox),
  postbox_old: B(postboxOld),
  phone_booth: B(booth),
  bus_stop: B(shelter),
  bus_pole: B((mb, lod) => {
    if (!lod) stopSign(mb, 0, 0);
  }),
  taxi_stand: B(taxiStand),
  bicycle_parked: B(
    (mb, lod) => {
      if (lod) return;
      bike(mb, 0, 0, 0xffffff, { lean: 0.07, seg: 14 });
      mb.use(0x8d99a6).beam([0.03, 0.3, -0.4], [0.17, 0, -0.42], 0.018, 0.018, false);
    },
    { tint: [0xffffff, 0xc4dcf0, 0xf0c4bc, 0xcfe6d2, 0xf2e4be, 0xe4e8ec, 0xc6ced8] },
  ),
  bicycle_row: B((mb, lod, rng) => bikeRow(mb, lod, rng)),
  bicycle_row_b: B((mb, lod, rng) => bikeRow(mb, lod, rng, 5)),
  bicycle_rack: B(bikeRackEmpty),
  hydrant: B(hydrant),
  hydrant_sign: B(hydrantSign),
  cabinet: B(cabinet),
  cabinet_slim: B(cabinetSlim),
  newsstand: B(newsstand),
  parking_meter: B(meter),
  street_clock: B(clock),
  planter_tub: B(planterTub),
  planter_box: B(planterBox),
  cones: B(cones),
  road_barrier: B(barrier),
  trash_pile: B(trash),
  crates: B(crates),
  crates_b: B(crates),
  flower_pots: B(pots),
  flower_pots_b: B(pots),
  map_board: B(mapBoard),
};
