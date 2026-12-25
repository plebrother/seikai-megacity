// Things on the elevated walkways: flower troughs that hang on the parapets (Hong Kong bougainvillea), planting beds, benches, lamps, advertising frames, air conditioners,
// small trees in tubs and the sign at the foot of the stairs. Origin on the floor of the deck; troughs: origin on the middle of the parapet, +z = outside.
import { M } from '../../core/matids.js';
import { lump, blossom, shrub, crown } from '../../core/plantkit.js';
import { cell, rectUV } from '../../core/roadsignatlas.js';
const { PI } = Math,
  STEEL = 0xaeb9c2,
  GREEN = [0x6fb35a, 0x5aa35a, 0x84bf62];
function flowers(pal) {
  return (mb, lod, rng) => {
    if (lod > 1) {
      mb.use(pal[0], M.LEAVES).box(-0.7, 0.62, 0.05, 0.7, 1.2, 0.45);
      return;
    }
    mb.use(0xb8a793, M.CONCRETE).box(-0.74, 0.62, 0.09, 0.74, 0.93, 0.37, lod ? 'xXyZY' : 'xXyYZ');
    const L = [
      [-0.45, 0.98, 0.26, 0.38, 0.24, 0.24],
      [0.1, 1.02, 0.25, 0.42, 0.28, 0.25],
      [0.5, 0.95, 0.27, 0.32, 0.22, 0.22],
      [-0.2, 0.72, 0.38, 0.34, 0.26, 0.12],
      [0.36, 0.7, 0.38, 0.28, 0.3, 0.12],
    ];
    for (const [i, q] of L.entries())
      if (!lod || i < 3) lump(mb, ...q, { low: 0x5a9a4f, top: GREEN[i % 3], seg: lod ? 4 : 5, rings: 3, open: false });
    if (lod) {
      for (const [x, y] of [
        [-0.4, 0.92],
        [0.2, 1.03],
        [0.45, 0.765],
      ])
        mb.use(rng.pick(pal), M.LEAVES).box(x - 0.16, y - 0.1, 0.3, x + 0.16, y + 0.12, 0.52, 'xXyYZ');
      return;
    }
    for (let i = 0; i < 26; i++) {
      const q = L[i % L.length],
        a = rng.f(-1.2, 1.2),
        v = rng.f(-0.7, 0.9),
        c = Math.cos(v),
        n = [Math.sin(a) * c, Math.sin(v), Math.cos(a) * c];
      blossom(
        mb,
        { p: [q[0] + n[0] * q[3] * 0.96, q[1] + n[1] * q[4] * 0.96, q[2] + n[2] * q[5] * 0.96], n },
        rng.f(0.075, 0.115),
        rng,
        rng.pick(pal),
      );
    }
  };
}
const bed = (mb, lod, rng) => {
  mb.use(0xe8e4da, M.CONCRETE).box(-1.1, 0.012, -0.3, 1.1, 0.42, 0.3, 'xXzZ');
  mb.use(0x8c7256, M.PLAIN).box(-1.04, 0.3, -0.24, 1.04, 0.36, 0.24, 'Y');
  if (!lod)
    mb.use(0xf4f1ea, M.CONCRETE)
      .box(-1.14, 0.4, -0.34, 1.14, 0.46, -0.22)
      .box(-1.14, 0.4, 0.22, 1.14, 0.46, 0.34)
      .box(-1.14, 0.4, -0.23, -1.02, 0.46, 0.23, 'xXyY')
      .box(1.02, 0.4, -0.23, 1.14, 0.46, 0.23, 'xXyY');
  for (const [x, r] of [
    [-0.75, 0.3],
    [-0.2, 0.36],
    [0.36, 0.3],
    [0.82, 0.26],
  ])
    shrub(mb, x, 0.42, rng.f(-0.04, 0.04), r, rng, lod);
  if (!lod)
    for (let i = 0; i < 12; i++) {
      const a = rng.f(0, 6.28),
        x = [-0.75, -0.2, 0.36, 0.82][i % 4],
        n = [Math.sin(a) * 0.6, 0.8, Math.cos(a) * 0.6];
      blossom(
        mb,
        { p: [x + n[0] * 0.28, 0.42 + 0.075 + n[1] * 0.29, n[2] * 0.28], n },
        0.07,
        rng,
        rng.pick([0xf2a9c0, 0xffffff, 0xf4d35e]),
      );
    }
};
const bench = (mb, lod) => {
  mb.use(0xc39a6b, M.WOOD);
  if (lod) {
    mb.box(-0.85, 0.38, -0.22, 0.85, 0.46, 0.22, 'xXzZY');
    return;
  }
  for (const z of [-0.17, 0, 0.17]) mb.box(-0.85, 0.41, z - 0.07, 0.85, 0.46, z + 0.07);
  mb.use(0x7f8d9b, M.PLAIN);
  for (const x of [-0.6, 0.6]) {
    mb.box(x - 0.04, 0.013, -0.2, x + 0.04, 0.08, 0.2, 'xXYzZ');
    mb.box(x - 0.03, 0.07, -0.05, x + 0.03, 0.37, 0.05, 'xXzZ');
    mb.box(x - 0.04, 0.36, -0.22, x + 0.04, 0.415, 0.22, 'xXyzZ');
  }
};
const lamp = (mb, lod) => {
  mb.use(0xe6ebee, M.PLAIN);
  if (lod) {
    mb.box(-0.05, 0, -0.05, 0.05, 3.2, 0.05, 'xXzZ');
    mb.use(0xfff4d6, M.EMISSIVE, 80).box(-0.1, 3.08, 0.0, 0.1, 3.16, 0.7);
    return;
  }
  mb.cyl(0, 0.012, 0, 0.09, 0.14, 8)
    .cyl(0, 0.1, 0, 0.045, 3.0, 8, { cap: false })
    .beam([0, 3.08, -0.05], [0, 3.2, 0.75], 0.08, 0.07);
  mb.use(0xfff4d6, M.EMISSIVE, 80).box(-0.09, 3.08, 0.25, 0.09, 3.115, 0.74, 'xXyzZ');
};
const ad = (mb, lod, rng) => {
  mb.use(0xdfe5e9, M.METAL_PANEL).box(-0.72, 0.42, -0.06, 0.72, 2.06, 0.06, 'xXyYzZ');
  if (lod) return;
  mb.box(-0.66, 0.012, -0.03, -0.58, 0.43, 0.03, 'xXzZ').box(0.58, 0.012, -0.03, 0.66, 0.43, 0.03, 'xXzZ');
  mb.sign('s', rng.i(0, 63), 0, 1.24, 0.085, 1.28, 1.48);
  mb.sign('s', rng.i(0, 63), 0, 1.24, -0.085, 1.28, 1.48, PI);
};
const ac = (mb, lod) => {
  mb.use(0xe3e8ea, M.METAL_PANEL).box(-0.7, 0.1, -0.95, 0.7, 0.92, 0.95, 'xXyYzZ');
  if (lod) return;
  mb.use(0x8a99a6, M.PLAIN);
  for (const x of [-0.5, 0.5])
    for (const z of [-0.7, 0.7]) mb.box(x - 0.05, 0, z - 0.05, x + 0.05, 0.11, z + 0.05, 'xXzZ');
  for (const z of [-0.45, 0.45]) {
    mb.use(0xb9c4cc, M.PLAIN).cyl(0, 0.9, z, 0.36, 0.07, 14);
    mb.use(0x5f6f80, M.PLAIN).cyl(0, 0.96, z, 0.3, 0.035, 12);
  }
  mb.use(0x9fadb8, M.LOUVER ?? M.PLAIN).box(0.7, 0.2, -0.8, 0.73, 0.8, 0.8, 'XyYzZ');
  mb.use(0xc9d2d8, M.METAL_PANEL)
    .beam([-0.7, 0.4, 0.5], [-0.98, 0.4, 0.5], 0.24, 0.24)
    .beam([-0.98, 0.5, 0.5], [-0.98, -0.02, 0.5], 0.24, 0.24);
};
const tree = (mb, lod, rng) => {
  if (lod > 1) {
    mb.use(0xe9e5db, M.CONCRETE).box(-0.6, 0, -0.6, 0.6, 0.5, 0.6, 'xXzZY');
    mb.use(0x74b25f, M.LEAVES).box(-0.7, 1.4, -0.7, 0.7, 2.6, 0.7);
    return;
  }
  mb.use(0xe9e5db, M.CONCRETE).cyl(0, 0.012, 0, 0.62, 0.52, lod ? 8 : 16, { r1: 0.72 });
  mb.use(0x8d7a68, M.WOOD).cyl(0, 0.5, 0, 0.06, 1.3, 6, { r1: 0.045, cap: false });
  crown(
    mb,
    [
      [0, 2.15, 0, 0.72, 0.6, 0.72],
      [0.4, 1.95, 0.2, 0.5, 0.42, 0.5],
      [-0.36, 2.0, -0.25, 0.5, 0.45, 0.5],
    ],
    { rng, low: 0x5c9c55, top: 0x8cc66a, seg: lod ? 5 : 7, rings: lod ? 3 : 4 },
  );
};
const sign = (mb, lod) => {
  mb.use(0x9aa8b4, M.PLAIN).box(-0.035, -0.02, -0.035, 0.035, 2.5, 0.035, 'xXYzZ');
  mb.use(0x2f6fb5, M.PLAIN).box(-0.29, 2.5, -0.045, 0.29, 3.1, 0.045);
  if (lod) return;
  for (const t of [0, PI]) {
    mb.push().rotateY(t);
    const [u0, v0, u1, v1] = rectUV(cell.sign('peds_only'));
    mb.use(0xffffff, M.ROADSIGN).quad(
      [-0.25, 2.55, 0.07],
      [0.25, 2.55, 0.07],
      [0.25, 3.05, 0.07],
      [-0.25, 3.05, 0.07],
      [
        [u0, v1],
        [u1, v1],
        [u1, v0],
        [u0, v0],
      ],
    );
    mb.pop();
  }
};
const B = (build, o = {}) => ({ build, cast: true, maxLod: 1, ...o });
export const props = {
  sky_flowers: B(flowers([0xe0559a, 0xea72ae, 0xf2a9c0, 0xd94c8f])),
  sky_flowers_w: B(flowers([0xffffff, 0xf7d9e4, 0xf4b6a0, 0xfbe6b8])),
  sky_bed: B(bed),
  sky_bench: B(bench),
  sky_lamp: B(lamp),
  sky_ad: B(ad),
  sky_ac: B(ac),
  sky_tree: B(tree),
  sky_sign: B(sign),
};
