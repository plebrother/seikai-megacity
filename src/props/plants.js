// Shrubs, hedges and flower beds. lod 0 up to about 300 triangles, lod 1 below 40, nothing on lod 2.
import { M } from '../../core/matids.js';
import { crown, lump, leafTuft, blossom, mixHex } from '../../core/plantkit.js';
const NEUTRAL = [0xffffff, 0xf2f8e8, 0xfff6e2, 0xe6f3ec],
  P = Math.PI * 2,
  LOW = 0x4a9466,
  TOP = 0x9fd47e;
const FLOWER = [0xf27fa6, 0xfbd25a, 0xf6f4ff, 0xe8604f, 0xa98be0, 0xf59ac0];
/** Flower heads on random surface points above the ground. */
const dots = (mb, S, n, size, rng, hex) => {
  for (let i = 0; i < n; i++) {
    const a = rng.f(0, P),
      v = rng.f(0.1, 0.95),
      r = Math.sqrt(1 - v * v);
    blossom(mb, S[i % S.length](Math.cos(a) * r, v, Math.sin(a) * r), size * rng.f(0.8, 1.2), rng, hex);
  }
};

export const props = {
  /** Loose green shrub, 1.6 m wide, 1.1 m high. */
  bush_a: {
    tint: NEUTRAL,
    maxLod: 1,
    build(mb, lod, rng) {
      if (lod > 1) return;
      if (lod) {
        lump(mb, 0, 0.35, 0, 0.85, 0.72, 0.8, { low: LOW, top: TOP, seg: 5, rings: 3, open: true, rng });
        return;
      }
      crown(
        mb,
        [
          [0, 0.45, 0, 0.64, 0.6, 0.6],
          [0.44, 0.3, 0.2, 0.44, 0.42, 0.42],
          [-0.4, 0.28, 0.16, 0.42, 0.4, 0.46],
        ],
        { low: LOW, top: TOP, seg: 8, rings: 5, rng, tufts: 16, tuft: 0.14, open: true, rough: 0.2 },
      );
    },
  },
  /** Azalea: low cushion with blossoms, 1.5 m wide. */
  bush_b: {
    tint: NEUTRAL,
    maxLod: 1,
    build(mb, lod, rng) {
      if (lod > 1) return;
      if (lod) {
        lump(mb, 0, 0.22, 0, 0.8, 0.58, 0.72, { low: 0x5b9a6a, top: 0xdf94ae, seg: 5, rings: 3, open: true, rng });
        return;
      }
      const S = crown(
        mb,
        [
          [0, 0.25, 0, 0.7, 0.55, 0.62],
          [0.36, 0.2, -0.18, 0.42, 0.4, 0.4],
        ],
        { low: LOW, top: 0x7fbf66, seg: 8, rings: 5, rng, open: true },
      );
      dots(mb, S, 36, 0.062, rng, 0xf28fb2);
    },
  },
  /** Clipped hedge, 2 m along x, 0.7 m thick, 1.05 m high. Set modules 1.96 m apart for a closed row. */
  hedge_m: {
    tint: NEUTRAL,
    maxLod: 1,
    build(mb, lod, rng) {
      if (lod > 1) return;
      const n = lod ? 1 : 5,
        S = lod
          ? [
              [0.34, -0.25],
              [0.31, 0.98],
              [-0.31, 0.98],
              [-0.34, -0.25],
            ]
          : [
              [0.35, -0.25],
              [0.36, 0.45],
              [0.33, 0.86],
              [0.2, 1.05],
              [-0.2, 1.05],
              [-0.33, 0.86],
              [-0.36, 0.45],
              [-0.35, -0.25],
            ],
        V = [],
        j = () => (lod ? 0 : rng.f(-0.022, 0.022)); // section in (z, y)
      for (let i = 0; i <= n; i++)
        V.push(
          S.map(([z, y], k) => {
            const e = i === 0 || i === n,
              N = lod
                ? [0, k === 1 || k === 2 ? 0.8 : 0.2, z > 0 ? 0.8 : -0.8]
                : [0, Math.max(0, y - 0.45) * 1.5, z * 2.2];
            mb.use(mixHex(LOW, TOP, y * 0.85), M.LEAVES);
            return mb.v(-1 + (2 * i) / n, y + (y < 0 || e ? 0 : j()), z + (e ? 0 : j()), ...N, i, y);
          }),
        );
      for (let i = 0; i < n; i++)
        for (let k = 0; k < S.length - 1; k++) {
          const a = V[i][k],
            b = V[i + 1][k],
            c = V[i + 1][k + 1],
            d = V[i][k + 1];
          mb.i3(a, b, c);
          mb.i3(a, c, d);
        }
      mb.use(mixHex(LOW, TOP, 0.4), M.LEAVES);
      for (const s of [1, -1]) {
        const b = S.map(([z, y]) => mb.v(s, y, z, s, 0, 0, z, y));
        for (let k = 1; k < S.length - 1; k++)
          if (s > 0) mb.i3(b[0], b[k + 1], b[k]);
          else mb.i3(b[0], b[k], b[k + 1]);
      }
      if (!lod)
        for (let i = 0; i < 14; i++) {
          const z = rng.f(-0.16, 0.16),
            s = rng.chance(0.4) ? 0 : rng.sign();
          leafTuft(
            mb,
            s
              ? { p: [rng.f(-0.9, 0.9), rng.f(0.35, 0.8), s * 0.34], n: [0, 0.2, s * 0.98], hex: mixHex(LOW, TOP, 0.5) }
              : { p: [rng.f(-0.9, 0.9), 1.04, z], n: [0, 1, 0], hex: TOP },
            0.11,
            rng,
          );
        }
    },
  },
  /** Raised bed 2.4 x 1.1 m with rows of flowers. */
  flowerbed: {
    tint: [0xffffff, 0xfff3f6, 0xfffbe8, 0xf3f0ff],
    maxLod: 1,
    build(mb, lod, rng) {
      if (lod > 1) return;
      if (lod) {
        mb.use(0xe6e0d4, M.STONE).box(-1.2, -0.2, -0.55, 1.2, 0.16, 0.55, 'xXzZ');
        mb.use(0xf0a6b8, M.LEAVES).box(-1.2, 0.16, -0.55, 1.2, 0.34, 0.55, 'xXYzZ');
        return;
      }
      mb.use(0xe6e0d4, M.STONE);
      mb.box(-1.2, -0.25, 0.43, 1.2, 0.18, 0.55, 'xXYzZ')
        .box(-1.2, -0.25, -0.55, 1.2, 0.18, -0.43, 'xXYzZ')
        .box(-1.2, -0.25, -0.43, -1.08, 0.18, 0.43, 'xXY')
        .box(1.08, -0.25, -0.43, 1.2, 0.18, 0.43, 'xXY');
      mb.use(0x8f7159, M.SOIL).box(-1.08, 0, -0.43, 1.08, 0.12, 0.43, 'Y');
      const c = [rng.i(0, 5), rng.i(0, 5), rng.i(0, 5)];
      for (let j = 0; j < 3; j++)
        for (let i = 0; i < 6; i++) {
          const x = -0.9 + i * 0.36 + rng.f(-0.04, 0.04),
            z = -0.28 + j * 0.28,
            r = rng.f(0.13, 0.17),
            at = lump(mb, x, 0.16, z, r, 0.17, r, { low: 0x4f9a5a, top: 0x8ccb6c, seg: 5, rings: 3, open: true, rng });
          for (let k = 0; k < 4; k++) {
            const a = k * 1.6 + rng.f(0, 1);
            blossom(mb, at(Math.cos(a) * 0.55, 0.83, Math.sin(a) * 0.55), 0.062, rng, FLOWER[c[j]]);
          }
        }
    },
  },
};
