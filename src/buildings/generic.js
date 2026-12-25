// Fallback family and worked example. Real families replace these almost everywhere
// (weights here are tiny), but every rule of docs/ARCHITECTURE.md is shown once.
import { M, FAR } from '../../core/matids.js';
export const family = 'generic';

const WALLS = [0xf3eee4, 0xe8dfd0, 0xdfe6ea, 0xf0e3d0, 0xd9d4cc, 0xe6ebe4];
const ROOFS = [0x5b6b86, 0x8c5a4c, 0x4f5d52, 0x6d6a72];

/** Foundation: solid block from the lot base down to -drop. Side faces only; top is the lot slab. */
function lot(b, mb, hex = 0xcfd3d2, mat = M.PAVING) {
  mb.use(0xc2c6c8, M.CONCRETE).box(-b.w / 2, -b.drop, -b.d / 2, b.w / 2, 0, b.d / 2, 'xXzZ');
  mb.use(hex, mat).box(-b.w / 2, 0, -b.d / 2, b.w / 2, 0, b.d / 2, 'Y');
}

export const archetypes = [
  {
    id: 'gen_house',
    zh: '通用独栋',
    w: [8, 16],
    d: [9, 20],
    floors: [1, 2],
    floorH: 2.9,
    int: [0, 1],
    zones: {
      RES_LOW: 0.02,
      SUBURB: 0.02,
      FARM: 0.02,
      HILLSIDE: 0.02,
      OLDTOWN: 0.02,
      POOR: 0.02,
      HERITAGE: 0.02,
      RES_MID: 0.02,
    },
    build(b, mb, lod, rng) {
      const W = Math.min(b.w - 2, rng.f(7, 10)),
        D = Math.min(b.d - 3, rng.f(7, 9)),
        H = b.floors * 2.9,
        z1 = b.d / 2 - 2,
        z0 = z1 - D;
      if (lod < 2) lot(b, mb, 0xc9d8b0, M.GRASS);
      mb.setSeed(b.seed);
      const wall = rng.pick(WALLS),
        g = lod === 2 ? -b.drop : 0;
      mb.facadeBox(
        -W / 2,
        z0,
        W / 2,
        z1,
        g,
        H,
        { f: M.WIN_DOUBLE, b: M.WIN_DOUBLE, l: M.WIN_SMALL, r: M.WIN_SMALL },
        2.6,
        2.9,
        wall,
      );
      mb.use(rng.pick(ROOFS), M.ROOF_TILE).gable(-W / 2, z0, W / 2, z1, H, W * 0.22, {
        axis: rng.chance(0.5) ? 'x' : 'z',
        over: lod < 2 ? 0.45 : 0,
        gableHex: wall,
      });
      if (lod === 0) mb.use(0x8a6b4f, M.WOOD).box(-0.5, 0, z1 + 0.02, 0.5, 2.1, z1 + 0.1, 'xXYZ'); // door: its back touches the wall, so no 'z' face
    },
    far(b, rng) {
      const W = Math.min(b.w - 2, 9),
        D = Math.min(b.d - 3, 8);
      return {
        color: rng.pick(WALLS),
        roof: rng.pick(ROOFS),
        fac: FAR.HOUSE,
        boxes: [[0, b.d / 2 - 2 - D / 2, W, D, 0, b.floors * 2.9 + 1.5]],
      };
    },
  },
  {
    id: 'gen_block',
    zh: '通用中层楼',
    w: [12, 40],
    d: [10, 40],
    floors: [3, 14],
    floorH: 3.3,
    int: [0, 1],
    zones: {
      MIXED: 0.02,
      RES_MID: 0.02,
      COMMERCIAL: 0.02,
      CIVIC: 0.02,
      WATERFRONT: 0.02,
      INDUSTRIAL: 0.02,
      PORT: 0.02,
      TECH: 0.02,
      DANCHI: 0.02,
      RESORT: 0.02,
      OLDTOWN: 0.004,
      RES_HIGH: 0.01,
      CBD: 0.01,
      VERTICAL: 0.01,
      POOR: 0.01,
    },
    build(b, mb, lod, rng) {
      if (lod < 2) lot(b, mb);
      mb.setSeed(b.seed);
      const x = b.w / 2 - 0.6,
        z = b.d / 2 - 0.6,
        H = b.floors * b.floorH,
        wall = rng.pick(WALLS),
        g = lod === 2 ? -b.drop : 0;
      if (lod < 2) {
        mb.facadeBox(
          -x,
          -z,
          x,
          z,
          0,
          3.6,
          { f: M.SHOPFRONT, b: M.PLASTER, l: M.WIN_PUNCHED, r: M.WIN_PUNCHED },
          4,
          3.6,
          wall,
        );
        mb.facadeBox(-x, -z, x, z, 3.6, H, M.WIN_PUNCHED, 3, b.floorH, wall);
      } else mb.facadeBox(-x, -z, x, z, g, H, M.WIN_PUNCHED, 3, b.floorH, wall);
      if (lod < 2) mb.flatRoof(-x, -z, x, z, H, { wallHex: wall });
      else mb.use(0xb9c2c6, M.ROOF_FLAT).box(-x, H, -z, x, H, z, 'Y');
      if (lod < 2) mb.use(0xdfe3e4, M.PLASTER).cbox(rng.f(-x + 3, x - 3) * 0.6, H, -z + 3.2, 3.6, 2.8, 3.6);
    },
    far(b, rng) {
      return {
        color: rng.pick(WALLS),
        roof: 0xb9c2c6,
        fac: FAR.PUNCHED,
        boxes: [[0, 0, b.w - 1.2, b.d - 1.2, 0, b.floors * b.floorH + 0.9]],
      };
    },
  },
  {
    id: 'gen_tower',
    zh: '通用高楼',
    w: [24, 70],
    d: [22, 60],
    floors: [14, 55],
    floorH: 3.9,
    int: [0.3, 1],
    zones: { CBD: 0.03, RES_HIGH: 0.03, VERTICAL: 0.02 },
    build(b, mb, lod, rng) {
      if (lod < 2) lot(b, mb);
      mb.setSeed(b.seed);
      const x = b.w / 2 - 3,
        z = b.d / 2 - 3,
        H = b.floors * b.floorH,
        c = rng.pick([0xbfdcf2, 0xd6e8f4, 0xa9cbe8, 0xe8eef2]),
        g = lod === 2 ? -b.drop : 0;
      mb.facadeBox(-x, -z, x, z, g, 8, M.STORE_GLASS, 6, 8, c);
      mb.facadeBox(-x, -z, x, z, 8, H, M.CURTAIN_GRID, 3, b.floorH, c);
      mb.flatRoof(-x, -z, x, z, H, { ph: 2.2, wallHex: c, wallMat: M.METAL_PANEL });
    },
    far(b, rng) {
      return {
        color: rng.pick([0xbfdcf2, 0xd6e8f4, 0xa9cbe8]),
        roof: 0xb9c2c6,
        fac: FAR.CURTAIN,
        boxes: [[0, 0, b.w - 6, b.d - 6, 0, b.floors * b.floorH + 2.2]],
      };
    },
  },
];
