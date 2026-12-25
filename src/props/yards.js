// Things that stand in yards on left-over land (src/layers/yards.js): stacks, machines, solar tables, market and garden furniture. Origin on the ground, front = +z.
// Alpha 255 = takes the tint of the instance, alpha 254 = keeps its colour.
import { M } from '../../core/matids.js';
const KEEP = 254,
  TAU = Math.PI * 2,
  DARK = 0x4a5463,
  STEEL = 0xa9b4bf,
  PALE = 0xdde2e5,
  WOOD = 0xc9a06c,
  END = 0xe3c08e,
  WHITE = 0xf6f4ee;
const c = (mb, hex, mat = M.PLAIN, p = 0) => mb.color(hex, KEEP).mat(mat, p, 0),
  tint = (mb, mat = M.PLAIN) => mb.color(0xffffff, 255).mat(mat, 0, 0);
const wheel = (mb, x, z, r, w, n) => {
  mb.push()
    .translate(x + w / 2, r, z)
    .rotateZ(Math.PI / 2);
  c(mb, DARK).cyl(0, 0, 0, r, w, n, { capBottom: true });
  mb.pop();
};
/** Lying round bar along x with both ends. */
const log = (mb, y, z, r, L, n, hex, end, x = 0) => {
  mb.push()
    .translate(x + L / 2, y, z)
    .rotateZ(Math.PI / 2);
  c(mb, hex, end === null ? M.PLAIN : M.WOOD).cyl(0, 0, 0, r, L, n, { cap: false });
  if (end !== null) {
    c(mb, end);
    for (const s of [0, 1]) {
      const k = mb.nv;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * TAU;
        mb.v(Math.cos(a) * r, s * L, -Math.sin(a) * r, 0, s ? 1 : -1, 0);
      }
      for (let i = 1; i < n - 1; i++) s ? mb.i3(k, k + i, k + i + 1) : mb.i3(k, k + i + 1, k + i);
    }
  }
  mb.pop();
};
/** Pile of round timber or pipes: rows one above the other, 6 m long along x. */
function pile(mb, lod, { r, n, rows, L, hex, end, n0 = 9 }) {
  const w = n * 2 * r;
  if (lod === 2) {
    c(mb, hex, M.WOOD).box(-L / 2, 0, -w / 2, L / 2, rows * r * 1.75, w / 2);
    return;
  }
  if (lod === 1) {
    const h = rows * r * 1.78,
      k = w / 2 - rows * r;
    c(mb, hex, end === null ? M.PLAIN : M.WOOD);
    mb.quad([-L / 2, 0, w / 2], [L / 2, 0, w / 2], [L / 2, h, k], [-L / 2, h, k])
      .quad([L / 2, 0, -w / 2], [-L / 2, 0, -w / 2], [-L / 2, h, -k], [L / 2, h, -k])
      .quad([-L / 2, h, k], [L / 2, h, k], [L / 2, h, -k], [-L / 2, h, -k]);
    c(mb, end ?? 0x7d8a99);
    mb.quad([L / 2, 0, w / 2], [L / 2, 0, -w / 2], [L / 2, h, -k], [L / 2, h, k]).quad(
      [-L / 2, 0, -w / 2],
      [-L / 2, 0, w / 2],
      [-L / 2, h, k],
      [-L / 2, h, -k],
    );
    return;
  }
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < n - j; i++) {
      const e = ((i * 7 + j * 5) % 5) / 5 - 0.4;
      log(
        mb,
        r + j * r * 1.74 + 0.1,
        (i - (n - j - 1) / 2) * 2 * r,
        r * 0.985,
        L - 0.3,
        end === null ? 7 : 7,
        hex,
        end,
        e * 0.5,
      );
    }
  c(mb, 0x8f6a4a, M.WOOD);
  for (const x of [-L * 0.3, L * 0.3]) mb.box(x - 0.12, 0, -w / 2, x + 0.12, 0.1, w / 2);
  for (const x of [-L * 0.36, L * 0.36])
    for (const s of [-1, 1]) mb.cbox(x, 0, s * (w / 2 + 0.08), 0.12, rows * r * 1.2, 0.1);
  void n0;
}
const VEG = [0x7fbf63, 0x5fa85a, 0x9ccf6a, 0x6fb06a, 0xb5d27a];
export const props = {
  yd_logs: {
    cast: true,
    build(mb, lod) {
      pile(mb, lod, { r: 0.24, n: 9, rows: 6, L: 6, hex: 0xa07a58, end: END });
    },
  },
  yd_pipes: {
    cast: true,
    build(mb, lod) {
      pile(mb, lod, { r: 0.34, n: 6, rows: 4, L: 7.4, hex: 0x8f9fae, end: 0x4f5c6c });
    },
  },
  yd_pipes_b: {
    cast: true,
    build(mb, lod) {
      pile(mb, lod, { r: 0.2, n: 9, rows: 5, L: 7.4, hex: 0x5f9fc8, end: 0x3f6a90 });
    },
  },
  /** Sawn timber in wrapped packs, 4.4 x 2.4 m. */
  yd_lumber: {
    cast: true,
    tint: [0xf6efe0, 0xf2e2c2, 0xdfe9ee, 0xe8d6b4],
    build(mb, lod) {
      const y = [
        [0.12, 0.85],
        [1.07, 0.85],
        [2.02, 0.7],
      ];
      if (lod) {
        tint(mb, M.WOOD).box(-2.2, 0, -1.2, 2.2, lod === 1 ? 2.6 : 2.3, 1.2);
        return;
      }
      y.forEach(([a, h], i) => {
        for (const s of [-1, 1]) {
          if (i === 2 && s > 0) continue;
          tint(mb, M.WOOD).box(
            -2.15 + i * 0.05,
            a,
            s > 0 ? 0.06 : -1.16,
            2.15 - i * 0.05,
            a + h,
            s > 0 ? 1.16 : -0.06,
            'xXYzZ',
          );
        }
        c(mb, 0x8f6a4a, M.WOOD);
        for (const x of [-1.5, 0, 1.5]) mb.box(x - 0.06, a - 0.1, -1.1, x + 0.06, a - 0.002, 1.1, 'xXzZ');
      });
    },
  },
  /** Steel coils lying in a cradle. */
  yd_coils: {
    cast: true,
    build(mb, lod) {
      for (let i = 0; i < 3; i++) {
        const z = (i - 1) * 1.75;
        if (lod === 2) {
          if (!i) c(mb, 0x9fb0c0, M.METAL_PANEL).box(-0.7, 0, -2.5, 0.7, 1.4, 2.5);
          continue;
        }
        log(mb, 0.86, z, 0.8, 1.3, lod ? 7 : 16, 0xb4c0cc, 0x8494a6);
        if (!lod) log(mb, 0.86, z, 0.3, 1.34, 8, 0x55657e, 0x55657e);
      }
      if (!lod) c(mb, 0x8f6a4a, M.WOOD).box(-0.5, 0, -2.5, -0.35, 0.14, 2.5).box(0.35, 0, -2.5, 0.5, 0.14, 2.5);
    },
  },
  /** H beams, stacked crosswise. */
  yd_beams: {
    cast: true,
    build(mb, lod) {
      if (lod) {
        c(mb, 0xb0694c, M.METAL_PANEL).box(-3.6, 0, -1.1, 3.6, lod === 1 ? 1.3 : 1.1, 1.1);
        return;
      }
      for (let j = 0; j < 4; j++)
        for (let i = 0; i < 6 - (j === 3 ? 2 : 0); i++) {
          const y = 0.12 + j * 0.36,
            z = -0.95 + i * 0.38;
          c(mb, j % 2 ? 0xb8745a : 0xa9654a, M.PLAIN)
            .box(-3.6 + (i % 3) * 0.07, y, z - 0.15, 3.6 - (i % 2) * 0.1, y + 0.03, z + 0.15, 'xXyYzZ')
            .box(-3.6 + (i % 3) * 0.07, y + 0.25, z - 0.15, 3.6 - (i % 2) * 0.1, y + 0.28, z + 0.15, 'xXyYzZ')
            .box(-3.55, y + 0.03, z - 0.012, 3.5, y + 0.25, z + 0.012, 'xXzZ');
        }
      c(mb, WOOD, M.WOOD);
      for (const x of [-2.4, 0, 2.4]) mb.box(x - 0.08, 0, -1.15, x + 0.08, 0.115, 1.15);
    },
  },
  /** Cable drum standing on its rims. */
  yd_drum: {
    cast: true,
    tint: [0xe2b37c, 0xd9a066, 0xc9c2b2, 0xe8c48e],
    build(mb, lod) {
      const n = lod ? 7 : 16,
        R = 1.15;
      if (lod === 2) {
        tint(mb).box(-0.65, 0, -R * 0.9, 0.65, R * 1.9, R * 0.9);
        return;
      }
      for (const x of [-0.62, 0.5]) {
        mb.push()
          .translate(x + 0.12, R, 0)
          .rotateZ(Math.PI / 2);
        tint(mb, M.WOOD).cyl(0, 0, 0, R, 0.12, n, { capBottom: true });
        mb.pop();
      }
      mb.push()
        .translate(0.5, R, 0)
        .rotateZ(Math.PI / 2);
      c(mb, 0x55657e).cyl(0, 0, 0, R * 0.78, 1, n, { cap: false });
      mb.pop();
    },
  },
  /** Concrete rings for shafts, two high. */
  yd_rings: {
    cast: true,
    build(mb, lod) {
      if (lod === 2) {
        c(mb, 0xcbd3da, M.CONCRETE).box(-1.7, 0, -1.7, 1.7, 1.9, 1.7);
        return;
      }
      for (const x of [-0.95, 0.95])
        for (const z of [-0.95, 0.95])
          for (let k = 0; k < (x > 0 && z > 0 ? 1 : 2); k++) {
            c(mb, 0xcbd3da, M.CONCRETE).cyl(x, k * 1.02, z, 0.85, 1, lod ? 7 : 14, { cap: false });
            const y = k * 1.02 + 1;
            if (lod) {
              mb.cyl(x, y, z, 0.85, 0.004, 7, { r1: 0.84 });
              continue;
            }
            const b = mb.nv;
            for (let i = 0; i <= 14; i++) {
              const a = (i / 14) * TAU;
              for (const r of [0.85, 0.68]) mb.v(x + Math.cos(a) * r, y, z - Math.sin(a) * r, 0, 1, 0);
            }
            for (let i = 0; i < 14; i++) {
              const q = b + i * 2;
              mb.i3(q, q + 2, q + 1);
              mb.i3(q + 1, q + 2, q + 3);
            }
            if (k || (x > 0 && z > 0)) c(mb, 0x6f7a8c).cyl(x, y - 0.3, z, 0.7, 0.001, 14, { r1: 0.69 });
          }
    },
  },
  /** Reach stacker with a raised box. */
  yd_stacker: {
    cast: true,
    tint: [0xf4a23c, 0xe0523a, 0xf4c63d, 0x4f86c9],
    build(mb, lod) {
      if (lod === 2) {
        tint(mb).box(-1.8, 0.6, -4.2, 1.8, 2.4, 3.4);
        return;
      }
      const n = lod ? 6 : 12;
      for (const x of [-1.9, 1.9])
        for (const [z, r] of [
          [2.6, 0.95],
          [-3, 0.8],
        ])
          wheel(mb, x, z, r, 0.75, n);
      tint(mb).box(-1.35, 0.7, -4.4, 1.35, 1.7, 3.5, 'xXyYzZ').box(-1.45, 1.7, -4.7, 1.45, 2.6, -2.9, 'xXyYzZ');
      c(mb, 0x8fc4e8, M.GLASS).box(-0.7, 1.72, -2.2, 0.7, 3.3, -0.6, 'xXzZ');
      tint(mb).box(-0.8, 3.3, -2.35, 0.8, 3.42, -0.45, 'xXyYzZ');
      tint(mb).beam([0.98, 2.9, -4], [0.98, 6.4, 5.2], 0.42, 0.6);
      tint(mb).beam([-0.98, 2.9, -4], [-0.98, 6.4, 5.2], 0.42, 0.6);
      c(mb, STEEL).box(-1.25, 5.8, 5.0, 1.25, 6.1, 5.4, 'xXyYzZ').box(-6, 5.2, 5.05, 6, 5.55, 5.35, 'xXyYzZ');
      for (const x of [-5.9, 5.7]) mb.box(x, 5.0, 4.1, x + 0.2, 5.35, 6.3, 'xXyYzZ');
    },
  },
  /** Row of solar panels on posts, 12 m along x, looks to +z. */
  yd_solar: {
    cast: true,
    build(mb, lod) {
      const a = 0.42,
        w = 1.7;
      if (lod < 2) {
        c(mb, 0x9aa8b5);
        for (let i = 0; i < (lod ? 2 : 4); i++) {
          const x = lod ? (i ? 4.4 : -4.4) : -4.8 + i * 3.2;
          mb.cbox(x, 0, 0, 0.12, 1.36, 0.12, 'xXzZ');
        }
      }
      mb.push().translate(0, 1.45, 0).rotateX(a);
      c(mb, 0x46699c, M.SOLAR).box(-5.9, 0, -w, 5.9, 0.05, w, 'Y');
      c(mb, PALE).box(-5.9, 0, -w, 5.9, 0.05, w, lod ? 'yzZ' : 'xXyzZ');
      mb.pop();
    },
  },
  /** Raised bed with vegetables, 5 x 1.3 m. */
  yd_bed: {
    cast: true,
    build(mb, lod) {
      c(mb, 0xb98a5e, M.WOOD).box(-2.5, 0, -0.65, 2.5, 0.42, 0.65, 'xXzZ');
      c(mb, 0x8d7058, M.SOIL).box(-2.5, 0.42, -0.65, 2.5, 0.42, 0.65, 'Y');
      if (lod) {
        c(mb, VEG[1], M.LEAVES).box(-2.3, 0.42, -0.45, 2.3, 0.75, 0.45);
        return;
      }
      for (let i = 0; i < 9; i++)
        for (const z of [-0.33, 0.31]) {
          const x = -2.2 + i * 0.55,
            k = 0.17 + ((i * 5 + (z > 0 ? 3 : 0)) % 4) * 0.035;
          c(mb, VEG[(i + (z > 0 ? 2 : 0)) % 5], M.LEAVES).cyl(x, 0.42, z, k, k * 1.7, 5, { r1: k * 0.45 });
          if (i % 3 === 0)
            c(mb, [0xe0523a, 0xf4c63d, 0xf4c63d][i % 2]).cbox(x + 0.1, 0.42 + k * 1.2, z + 0.09, 0.09, 0.09, 0.09);
        }
    },
  },
  /** Light mast of yards, 14 m. */
  yd_mast: {
    cast: true,
    build(mb, lod) {
      if (lod === 2) return;
      c(mb, 0xc9d2d8).cyl(0, 0, 0, 0.17, 13.6, lod ? 3 : 8, { r1: 0.09, cap: false });
      c(mb, PALE, M.CONCRETE).cbox(0, 0, 0, 0.8, 0.5, 0.8);
      c(mb, STEEL).cbox(0, 13.5, 0, 2.5, 0.12, 0.16, 'xXyYzZ');
      for (const x of [-1, -0.35, 0.35, 1]) {
        c(mb, DARK).cbox(x, 13.05, 0.05, 0.45, 0.42, 0.24, 'xXyYzZ');
        if (!lod) {
          mb.color(0xfff0cc, KEEP).mat(M.EMISSIVE, 120, 0);
          mb.quad([x - 0.18, 13.1, 0.2], [x + 0.18, 13.1, 0.2], [x + 0.18, 13.42, 0.2], [x - 0.18, 13.42, 0.2]);
        }
      }
    },
  },
  /** Board of a building project on two posts. */
  yd_board: {
    cast: true,
    tint: [0x4f86c9, 0x4f9f72, 0xe0644a, 0x6a78b8],
    build(mb, lod) {
      if (lod === 2) return;
      c(mb, STEEL);
      for (const x of [-2, 2]) mb.cbox(x, 0, -0.1, 0.14, 4, 0.14);
      c(mb, WHITE).box(-2.4, 1.3, -0.02, 2.4, 4.1, 0.06, 'xXyYzZ');
      tint(mb).box(-2.4, 3.35, 0.085, 2.4, 4.1, 0.085, 'Z');
      if (lod) return;
      c(mb, 0x9cc7ea).box(-2.2, 1.55, 0.09, 0.2, 3.15, 0.09, 'Z');
      c(mb, 0xf4f1ea).box(-1.7, 1.55, 0.115, -0.9, 2.9, 0.115, 'Z').box(-0.7, 1.55, 0.115, -0.1, 2.4, 0.115, 'Z');
      c(mb, 0x8cc66e).box(-2.2, 1.55, 0.14, 0.2, 1.72, 0.14, 'Z');
      c(mb, 0x6f7a8c);
      for (let i = 0; i < 6; i++)
        mb.box(0.45, 2.95 - i * 0.25, 0.09, 2.1 - ((i * 3) % 4) * 0.2, 3.03 - i * 0.25, 0.09, 'Z');
      c(mb, WHITE).box(-1.8, 3.6, 0.11, 1.4, 3.85, 0.11, 'Z');
    },
  },
  /** Buffer stop at the end of a siding. */
  yd_buffer: {
    cast: true,
    build(mb, lod) {
      if (lod === 2) return;
      c(mb, 0xe0523a).box(-1.4, 0.8, -0.15, 1.4, 1.25, 0.15, 'xXyYzZ');
      c(mb, 0xf6f4ee).box(-0.45, 0.82, 0.17, 0.45, 1.23, 0.17, 'Z');
      c(mb, DARK);
      for (const x of [-0.72, 0.72]) {
        mb.cbox(x, 0.2, 0, 0.18, 0.6, 0.2);
        if (!lod) mb.beam([x, 0.25, -1.7], [x, 0.95, -0.15], 0.14, 0.14);
      }
    },
  },
  /** Bale of pressed paper or cans, three high. */
  yd_bales: {
    cast: true,
    tint: [0xe9dcc6, 0xb5d8f2, 0xd9dee2, 0xcfe0c8, 0xf2c9b0],
    build(mb, lod) {
      if (lod) {
        tint(mb, M.WALL_STAIN).box(-2.4, 0, -1.15, 2.4, lod === 1 ? 2.6 : 2.3, 1.15);
        return;
      }
      for (let i = 0; i < 4; i++)
        for (let j = 0; j < 2; j++)
          for (let k = 0; k < 3 - ((i * 3 + j) % 3 === 0 ? 1 : 0); k++) {
            const x = -1.8 + i * 1.2,
              z = j ? 0.58 : -0.58;
            tint(mb, M.WALL_STAIN).cbox(x, k * 0.95, z, 1.14 - k * 0.03, 0.92, 1.1 - k * 0.03, 'xXYzZ');
          }
    },
  },
  /** Little bridge of a skate park. */
  yd_kicker: {
    cast: true,
    tint: [0xe0644a, 0x5fa0cc, 0xf0b84a, 0x7fb8a0],
    build(mb, lod) {
      if (lod === 2) return;
      const n = lod ? 2 : 6,
        H = 1.2,
        L = 2.6;
      for (const s of [-1, 1])
        for (let i = 0; i < n; i++) {
          const f = (t) => [L * (1 - t) + 1, H * t * t],
            [z0, y0] = f(i / n),
            [z1, y1] = f((i + 1) / n),
            Q = (x, z, y) => [x, y, s * z];
          tint(mb);
          if (s > 0) mb.quad(Q(-1.6, z0, y0), Q(1.6, z0, y0), Q(1.6, z1, y1), Q(-1.6, z1, y1));
          else mb.quad(Q(1.6, z0, y0), Q(-1.6, z0, y0), Q(-1.6, z1, y1), Q(1.6, z1, y1));
          c(mb, 0xc9d2d8);
          const A = (x) => [
              [x, 0, s * z0],
              [x, 0, s * z1],
              [x, y1, s * z1],
              [x, y0, s * z0],
            ],
            a = A(1.6),
            b = A(-1.6);
          if (s > 0) {
            mb.quad(a[0], a[1], a[2], a[3]);
            mb.quad(b[1], b[0], b[3], b[2]);
          } else {
            mb.quad(a[1], a[0], a[3], a[2]);
            mb.quad(b[0], b[1], b[2], b[3]);
          }
        }
      tint(mb).box(-1.6, H, -1, 1.6, H, 1, 'Y');
      c(mb, 0xc9d2d8).box(-1.6, 0, -1, 1.6, H, 1, 'xX');
    },
  },
};
