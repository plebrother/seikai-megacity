// Trees: anime crowns made of a few rounded masses with one lit and one shaded side, leaf-shaped spikes along the outline, visible trunk and
// main branches. lod 0 for streets (600 to 2000 triangles), lod 1 about 150, lod 2 about 25. Every lod starts from the same masses.
// SHADOW is a level of its own for the shadow maps of lod 0 (src/systems/foliage.js): all masses, round, without puffs and spikes.
// forest_* are cheap and appear by the thousand (src/layers/vegetation.js). tint multiplies the colours, the instance seed picks it.
import { M } from '../../core/matids.js';
import { Rng } from '../../core/rng.js';
import { crown, lump, limb, mixHex, swayAt } from '../../core/plantkit.js';
// MID is the shape of lod 0 for instances more than about 90 m away (src/engine/props.pool.js): same masses, a third to a half of the triangles.
const SHADOW = 0.5,
  MID = 0.25,
  NEUTRAL = [0xffffff, 0xf3f8ea, 0xfff7e4, 0xe8f4ee, 0xf6fbe8],
  P = Math.PI * 2;

/** Broadleaf tree from masses L (largest first). o: low, top, bark, trunk [height of the fork, r0, r1, lean], limbs (how many masses get a branch), tufts, tuft, mid (masses drawn on lod 1). */
function broadleaf(mb, lod, rng, L, o) {
  const [fy, r0, r1, lean = 0] = o.trunk,
    fork = [lean, fy, lean * 0.4],
    col = { low: o.low, top: o.top, rough: o.rough ?? 0.17 };
  if (lod < 1) {
    const mid = lod === MID;
    limb(
      mb,
      [[0, -0.5, 0], ...(mid ? [] : [[lean * 0.15, 0.25, 0]]), [lean * 0.5, fy * 0.55, lean * 0.3], fork],
      r0 * 1.25,
      r1,
      mid ? 5 : 8,
      o.bark,
    );
    for (let i = 0; i < Math.min(mid ? 4 : o.limbs, L.length); i++) {
      const q = L[i],
        e = [q[0], q[1] - q[4] * 0.25, q[2]],
        m = [fork[0] + (e[0] - fork[0]) * 0.55, fork[1] + (e[1] - fork[1]) * 0.42, fork[2] + (e[2] - fork[2]) * 0.55];
      limb(mb, [[fork[0] * 0.96, fork[1] - r1, fork[2] * 0.96], m, e], r1 * 0.8, r1 * 0.32, mid ? 3 : 5, o.bark);
    }
    crown(mb, L, {
      ...col,
      rng: rng.fork('c'),
      k: o.k,
      ...(lod === SHADOW
        ? { seg: 7, rings: 5 }
        : mid
          ? { seg: 8, rings: 5, tufts: Math.round((o.tufts ?? 26) * 0.9), tuft: (o.tuft ?? 0.55) * 0.95 }
          : {
              seg: o.seg ?? 10,
              rings: o.rings ?? 6,
              tufts: Math.round((o.tufts ?? 26) * 2.3),
              tuft: (o.tuft ?? 0.55) * 0.68,
              puffs: o.puffs ?? 6,
            }),
    });
  } else if (lod === 1) {
    limb(
      mb,
      [
        [0, -0.4, 0],
        [lean, fy * 1.25, lean * 0.4],
      ],
      r0,
      r1,
      4,
      o.bark,
    );
    crown(
      mb,
      L.slice(0, o.mid ?? 3).map((q) => [q[0], q[1], q[2], q[3] * 1.1, q[4] * 1.04, q[5] * 1.1]),
      { ...col, seg: 6, rings: 4, rng: rng.fork('c'), k: o.k },
    );
  } else far(mb, L, { ...col, bark: o.bark, h: fy, r: r0 });
}
/** One closed mass around all others, on a three sided stem. */
function far(mb, L, o) {
  const b = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9];
  for (const q of L)
    for (let i = 0; i < 3; i++) {
      b[i] = Math.min(b[i], q[i] - q[3 + i]);
      b[3 + i] = Math.max(b[3 + i], q[i] + q[3 + i]);
    }
  limb(
    mb,
    [
      [0, -0.4, 0],
      [0, o.h * 1.3, 0],
    ],
    o.r,
    o.r,
    3,
    o.bark,
  );
  lump(
    mb,
    (b[0] + b[3]) / 2,
    (b[1] + b[4]) / 2,
    (b[2] + b[5]) / 2,
    (b[3] - b[0]) / 2.1,
    (b[4] - b[1]) / 2.05,
    (b[5] - b[2]) / 2.1,
    { ...o, seg: 5, rings: 4, lat: [-1.0, -0.05, 0.85], rng: new Rng(7), rough: 0.08 },
  );
}
/** Masses on a ring: n of them, ring radius R, height y, size s [rx, ry]. */
const ring = (rng, n, R, y, s, jit = 0.18, a0 = rng.f(0, P)) =>
  Array.from({ length: n }, (_, i) => {
    const a = a0 + ((i + rng.f(-jit, jit)) / n) * P,
      k = rng.f(0.88, 1.14),
      r = R * rng.f(0.88, 1.1);
    return [
      Math.cos(a) * r,
      y + rng.f(-0.12, 0.12) * s[1] * 2,
      Math.sin(a) * r,
      s[0] * k,
      s[1] * k,
      s[0] * k * rng.f(0.9, 1.1),
    ];
  });

/** Conifer tier: drooping skirt with n teeth. 2 n triangles, 4 n with its underside. */
function tier(mb, x, y, z, r, h, n, a0, low, top, under = true) {
  const A = [],
    B = [],
    sl = r / Math.hypot(r, h),
    up = h / Math.hypot(r, h);
  mb.use(top, M.LEAVES, swayAt(y + h));
  const tip = mb.v(x, y + h, z, 0, 1, 0, x, y);
  for (let i = 0; i < n * 2; i++) {
    const a = a0 + (i / (n * 2)) * P,
      k = i & 1 ? 0.66 : 1,
      c = Math.cos(a),
      s = Math.sin(a),
      yy = y + (i & 1 ? h * 0.26 : 0);
    mb.use(i & 1 ? mixHex(low, top, 0.35) : mixHex(low, top, 0.75), M.LEAVES, swayAt(yy));
    A.push(mb.v(x + c * r * k, yy, z - s * r * k, c * up, sl, -s * up, x + c * r, yy));
  }
  for (let i = 0; i < n * 2; i++) mb.i3(A[i], A[(i + 1) % (n * 2)], tip);
  if (!under) return;
  mb.use(low, M.LEAVES, swayAt(y));
  const c = mb.v(x, y + h * 0.42, z, 0, -1, 0, x, y);
  for (let i = 0; i < n * 2; i++) {
    const a = a0 + (i / (n * 2)) * P,
      k = i & 1 ? 0.66 : 1;
    B.push(mb.v(x + Math.cos(a) * r * k, y + (i & 1 ? h * 0.26 : 0), z - Math.sin(a) * r * k, 0, -1, 0, x, y));
  }
  for (let i = 0; i < n * 2; i++) mb.i3(B[(i + 1) % (n * 2)], B[i], c);
}
/** Palm leaf: arching rib with a comb of pointed leaflets on both sides, or (segs <= 2) a plain folded ribbon. Seen from both faces. */
function frond(mb, x, y, z, a, len, rise, w, segs, low, top) {
  const dx = Math.cos(a),
    dz = Math.sin(a),
    at = (t) => [
      x + dx * len * (t * 0.98 - t * t * 0.12),
      y + rise * Math.sin(t * 2.0) - len * 0.62 * t * t,
      z + dz * len * (t * 0.98 - t * t * 0.12),
    ],
    W = (t) => w * Math.sin(Math.min(1, t * 1.15 + 0.1) * 2.9) + 0.02;
  if (segs > 2) {
    for (let i = 0; i < segs; i++) {
      const t0 = 0.04 + (0.96 * i) / segs,
        t1 = 0.04 + (0.96 * (i + 1)) / segs,
        p = at(t0),
        q = at(t1),
        c = at(Math.min(1.06, t1 + 0.75 / segs)),
        k = W(t1) * 1.15 + 0.05;
      for (const s of [1, -1]) {
        const e = [c[0] - dz * k * s, c[1] - k * 0.62, c[2] + dx * k * s],
          f = s > 0 ? [p, e, q] : [q, e, p];
        mb.use(mixHex(top, low, t0 * 0.45 + (s > 0 ? 0.08 : 0)), M.LEAVES, swayAt(y)).tri(...f);
        mb.use(mixHex(low, top, 0.2), M.LEAVES, swayAt(y)).tri(f[2], f[1], f[0]);
      }
    }
    return;
  }
  for (let i = 0; i < segs; i++) {
    const t0 = i / segs,
      t1 = (i + 1) / segs,
      p = at(t0),
      q = at(t1),
      w0 = W(t0),
      w1 = i === segs - 1 ? 0.02 : W(t1);
    for (const s of [1, -1]) {
      const e = (c, k, v) => [c[0] - dz * k * s, c[1] - v, c[2] + dx * k * s],
        C = e(q, w1, w1 * 0.55),
        D = e(p, w0, w0 * 0.55),
        f = s > 0 ? [D, C, q, p] : [p, q, C, D];
      mb.use(mixHex(top, low, t0 * 0.5 + (s > 0 ? 0.1 : 0)), M.LEAVES, swayAt(y)).quad(...f);
      mb.use(mixHex(low, top, 0.15), M.LEAVES, swayAt(y)).quad(f[3], f[2], f[1], f[0]);
    }
  }
}
const DOME = [-0.25, 0.8]; // ring latitudes of the round domes in forests
/** Tint slots of forest_tree: 9 and 10 are wild cherry. Slots of forest_cedar are all conifer greens. */
export const FOREST = [
  0x98d47c, 0x89ca76, 0x7ec06e, 0x9dd06e, 0x77b97c, 0xaad87e, 0x6cb070, 0x90ca8a, 0xb8dc7e, 0xfad3e0, 0xfce4eb,
  0x84c588,
];
export const CEDAR = [0x68aa74, 0x60a276, 0x74b276, 0x5a9a72];

export const props = {
  /** Vase shaped avenue tree, 12 m. */
  tree_zelkova: {
    shadowLod: SHADOW,
    mid: MID,
    tint: NEUTRAL,
    build(mb, lod, rng) {
      const a = rng.f(0, P);
      broadleaf(
        mb,
        lod,
        rng,
        [
          [0, 9.2, 0, 3.1, 2.7, 3.1],
          ...ring(rng, 5, 2.75, 7.5, [2.35, 1.9], 0.15, a),
          [0.6, 10.9, -0.4, 1.9, 1.5, 1.9],
        ],
        { low: 0x62ae78, top: 0xa8d884, bark: 0xa38d78, trunk: [3.3, 0.3, 0.2, 0.1], limbs: 6, tufts: 30, mid: 4 },
      );
    },
  },
  /** Tall narrow egg, fresh yellow-green, 14 m. */
  tree_ginkgo: {
    shadowLod: SHADOW,
    mid: MID,
    tint: [0xffffff, 0xf4faea, 0xf8f8e8, 0xecf6e8],
    build(mb, lod, rng) {
      const a = rng.f(0, P);
      broadleaf(
        mb,
        lod,
        rng,
        [
          [0, 6.6, 0, 2.7, 2.4, 2.7],
          [0.15, 9.5, 0.1, 2.15, 2.4, 2.15],
          [-0.1, 12.0, 0, 1.25, 1.9, 1.25],
          ...ring(rng, 4, 1.75, 5.4, [1.45, 1.25], 0.15, a),
          ...ring(rng, 3, 1.35, 8.2, [1.25, 1.2], 0.15, a + 0.7),
        ],
        {
          low: 0x74aa58,
          top: 0xbfdd80,
          bark: 0xa39380,
          trunk: [3.4, 0.26, 0.17],
          limbs: 1,
          tufts: 30,
          tuft: 0.48,
          seg: 9,
          mid: 3,
          k: 0.5,
        },
      );
    },
  },
  /** Cherry in bloom: low fork, wide flat clouds, 7 m. Tint slots 0 to 3 pink, 4 to 6 white. */
  tree_sakura: {
    shadowLod: SHADOW,
    mid: MID,
    tint: [0xfcd6e2, 0xf9c4d5, 0xfde0e9, 0xfaccdb, 0xfeeff3, 0xfdeaef, 0xfff5f5],
    build(mb, lod, rng) {
      const a = rng.f(0, P);
      broadleaf(
        mb,
        lod,
        rng,
        [
          [0.2, 5.5, 0, 2.6, 1.55, 2.5],
          ...ring(rng, 5, 2.7, 4.35, [1.95, 1.25], 0.2, a),
          ...ring(rng, 2, 1.2, 6.2, [1.45, 0.95], 0.1, a + 1),
        ],
        {
          low: 0xf0cbd8,
          top: 0xffffff,
          bark: 0xa28f86,
          trunk: [1.7, 0.27, 0.2, 0.25],
          limbs: 6,
          tufts: 34,
          tuft: 0.42,
          mid: 4,
          rough: 0.2,
        },
      );
    },
  },
  /** The same cherry pruned for streets: the crown starts above the roof of a bus (3.9 m) and is narrower. Tint slots as above. */
  tree_sakura_st: {
    shadowLod: SHADOW,
    mid: MID,
    tint: [0xfcd6e2, 0xf9c4d5, 0xfde0e9, 0xfaccdb, 0xfeeff3, 0xfdeaef, 0xfff5f5],
    build(mb, lod, rng) {
      const a = rng.f(0, P);
      broadleaf(
        mb,
        lod,
        rng,
        [
          [0.1, 6.7, 0, 2.3, 1.6, 2.25],
          ...ring(rng, 5, 2.05, 5.5, [1.7, 1.25], 0.2, a),
          ...ring(rng, 2, 1.0, 7.5, [1.35, 0.95], 0.1, a + 1),
        ],
        {
          low: 0xf0cbd8,
          top: 0xffffff,
          bark: 0xa28f86,
          trunk: [2.7, 0.24, 0.18, 0.15],
          limbs: 6,
          tufts: 34,
          tuft: 0.42,
          mid: 4,
          rough: 0.2,
        },
      );
    },
  },
  /** Broad dense dome, 14 m, for parks, shrines and wide pavements. */
  tree_camphor: {
    shadowLod: SHADOW,
    mid: MID,
    tint: NEUTRAL,
    build(mb, lod, rng) {
      const a = rng.f(0, P);
      broadleaf(
        mb,
        lod,
        rng,
        [
          [0, 9.6, 0, 4.0, 3.3, 4.0],
          ...ring(rng, 6, 4.1, 6.9, [2.9, 2.2], 0.15, a),
          ...ring(rng, 3, 2.0, 11.4, [2.2, 1.7], 0.15, a + 0.5),
        ],
        {
          low: 0x5cab76,
          top: 0x9dd484,
          bark: 0x91806d,
          puffs: 9,
          trunk: [2.8, 0.55, 0.42, 0.15],
          limbs: 6,
          tufts: 40,
          tuft: 0.62,
          mid: 4,
        },
      );
    },
  },
  /** Small round street tree, 5.2 m. */
  tree_round_s: {
    shadowLod: SHADOW,
    tint: NEUTRAL,
    build(mb, lod, rng) {
      const a = rng.f(0, P);
      broadleaf(
        mb,
        lod,
        rng,
        [
          [0, 3.7, 0, 1.45, 1.4, 1.45],
          [Math.cos(a) * 0.7, 3.0, Math.sin(a) * 0.7, 1.05, 0.9, 1.05],
          [-Math.cos(a) * 0.65, 3.15, -Math.sin(a) * 0.65, 1.0, 0.85, 1.0],
        ],
        {
          low: 0x519b67,
          top: 0xa9da86,
          bark: 0xa38c76,
          trunk: [2.0, 0.1, 0.07],
          limbs: 1,
          tufts: 20,
          tuft: 0.32,
          puffs: 4,
          mid: 2,
          k: 0.5,
        },
      );
    },
  },
  /** Black pine: bent trunk, flat cloud layers, 9 m. */
  tree_pine: {
    tint: [0xffffff, 0xeef6f0, 0xf6f8e2],
    build(mb, lod, rng) {
      const T = [
          [0, -0.4, 0],
          [0.35, 1.8, 0.1],
          [0.05, 3.9, -0.15],
          [0.7, 6.0, 0.1],
          [0.45, 7.9, 0.1],
        ],
        L = [
          [0.45, 8.2, 0.1, 1.75, 0.85, 1.7],
          [2.0, 6.3, 0.6, 1.75, 0.65, 1.5],
          [-1.1, 6.0, -0.9, 1.7, 0.65, 1.55],
          [-1.7, 4.4, 0.9, 1.75, 0.6, 1.5],
          [1.6, 4.3, -1.3, 1.6, 0.58, 1.45],
        ],
        col = { low: 0x468d6c, top: 0x7abb74, k: 0.12 },
        bark = 0x9a7862;
      if (lod === 0) {
        limb(mb, T, 0.27, 0.08, 7, bark);
        for (const q of L.slice(1)) {
          const y = q[1] - 0.95,
            i = y < 3.9 ? 1 : 2,
            a = T[i],
            b = T[i + 1],
            t = (y - a[1]) / (b[1] - a[1]);
          limb(
            mb,
            [
              [a[0] + (b[0] - a[0]) * t, y, a[2] + (b[2] - a[2]) * t],
              [q[0] * 0.75, q[1] - 0.45, q[2] * 0.75],
              [q[0], q[1] - 0.1, q[2]],
            ],
            0.1,
            0.04,
            4,
            bark,
          );
        }
        crown(mb, L, { ...col, seg: 10, rings: 5, rng: rng.fork('c'), tufts: 70, tuft: 0.27, rough: 0.24 });
      } else if (lod === 1) {
        limb(mb, [T[0], T[2], T[4]], 0.24, 0.1, 4, bark);
        crown(mb, L, { ...col, seg: 6, rings: 3, rng: rng.fork('m'), rough: 0.16 });
      } else {
        limb(mb, [T[0], [0.4, 5, 0]], 0.22, 0.16, 3, bark);
        lump(mb, 0.4, 7.6, 0, 2.1, 1.3, 2.0, { ...col, seg: 5, rings: 3, open: true });
        lump(mb, 0.1, 5.2, 0, 2.9, 1.1, 2.5, { ...col, seg: 4, rings: 3 });
      }
    },
  },
  /** Japanese cedar: tall spire of drooping tiers, 17 m. */
  tree_cedar: {
    tint: [0xffffff, 0xeaf4ee, 0xf4f8e4],
    build(mb, lod, rng) {
      const low = 0x3f8366,
        top = 0x6cb070,
        a = rng.f(0, P),
        n = lod === 0 ? 7 : 4;
      limb(
        mb,
        [
          [0, -0.5, 0],
          [0, lod === 0 ? 15 : 5, 0],
        ],
        0.32,
        lod === 0 ? 0.05 : 0.24,
        lod === 0 ? 6 : 3,
        0x8a6048,
      );
      if (lod === 2) {
        mb.use(mixHex(low, top, 0.55), M.LEAVES, 120).cyl(0, 2.4, 0, 2.6, 14.4, 6, { r1: 0.02, cap: false });
        return;
      }
      for (let i = 0; i < n; i++) {
        const t = i / (n - 0.6);
        tier(
          mb,
          0,
          2.6 + t * 11.6,
          0,
          (2.9 * (1 - t) ** 0.8 + 0.35) * (0.94 + 0.1 * ((i * 7) % 3)),
          (lod ? 5.4 : 3.7) * (1 - t * 0.25),
          lod ? 5 : 8,
          a + i * 1.1,
          mixHex(low, top, t * 0.35),
          top,
          lod === 0,
        );
      }
    },
  },
  /** Fan of arching leaves on a slender trunk, 10 m. */
  tree_palm: {
    tint: [0xffffff, 0xf4f8e8, 0xfff8e6],
    build(mb, lod, rng) {
      const low = 0x3c8a56,
        top = 0x8fce6a,
        T = [
          [0, -0.4, 0],
          [0.12, 2.4, 0],
          [0.42, 5.2, 0.05],
          [0.9, 8.3, 0.1],
        ],
        c = T[3],
        n = [15, 9, 4][lod],
        a = rng.f(0, P);
      limb(mb, lod === 2 ? [T[0], c] : T, 0.24, 0.13, [8, 4, 3][lod], 0xb6a083);
      if (lod === 0) {
        mb.use(0x8c6d4c, M.WOOD, swayAt(8)).cyl(c[0], c[1] - 0.55, c[2], 0.17, 0.6, 8, { r1: 0.3, cap: true });
        for (let i = 0; i < 5; i++) {
          const b = a + i * 1.257;
          mb.use(0xc79a4e, M.WOOD, swayAt(8)).sphere(
            c[0] + Math.cos(b) * 0.33,
            c[1] - 0.2,
            c[2] + Math.sin(b) * 0.33,
            0.14,
            5,
            3,
          );
        }
      }
      for (let i = 0; i < n; i++) {
        const u = i % 3,
          len = [3.3, 3.0, 2.5][u] * rng.f(0.92, 1.08);
        frond(
          mb,
          c[0],
          c[1] + 0.02 * i,
          c[2],
          a + (i / n) * P + rng.f(-0.1, 0.1),
          len,
          [0.25, 0.95, 1.7][u],
          [0.62, 0.52, 0.52][lod],
          [9, 2, 1][lod],
          low,
          top,
        );
      }
    },
  },
  /** Clump of culms with feathery tops, 9 m. */
  tree_bamboo: {
    tint: [0xffffff, 0xf4f9e2, 0xe9f5e6],
    build(mb, lod, rng) {
      const low = 0x5a9c54,
        top = 0xb4dc78,
        C = Array.from({ length: 11 }, (_, i) => {
          const a = i * 2.4 + rng.f(-0.2, 0.2),
            r = 0.35 + 0.42 * Math.sqrt(i) * rng.f(0.85, 1.1),
            h = rng.f(6.8, 9.2),
            l = rng.f(0.5, 1.4);
          return {
            x: Math.cos(a) * r,
            z: Math.sin(a) * r,
            h,
            tx: Math.cos(a) * (r + l),
            tz: Math.sin(a) * (r + l),
            w: rng.f(0.72, 0.98),
          };
        });
      if (lod === 0)
        for (const q of C) {
          const mx = q.x + (q.tx - q.x) * 0.3,
            mz = q.z + (q.tz - q.z) * 0.3;
          limb(
            mb,
            [
              [q.x, -0.3, q.z],
              [mx, q.h * 0.62, mz],
              [q.tx, q.h, q.tz],
            ],
            0.055,
            0.02,
            4,
            0x93bf6c,
          );
          lump(mb, (mx + q.tx) / 2, q.h * 0.76, (mz + q.tz) / 2, q.w, q.h * 0.23, q.w, {
            low,
            top,
            y0: 3.4,
            y1: 9.6,
            core: [0, 5.4, 0, 0.4],
            seg: 6,
            rings: 4,
            rng,
            rough: 0.26,
          });
        }
      else if (lod === 1) {
        limb(
          mb,
          [
            [0, -0.3, 0],
            [0, 5, 0],
          ],
          0.42,
          0.5,
          4,
          0x7fae60,
        );
        for (const q of [C[8], C[9], C[10], C[7]])
          lump(mb, q.tx * 0.85, q.h * 0.72, q.tz * 0.85, 1.5, q.h * 0.28, 1.5, {
            low,
            top,
            y0: 3,
            y1: 9.6,
            core: [0, 5, 0, 0.4],
            seg: 5,
            rings: 4,
            rng,
            rough: 0.16,
          });
      } else {
        limb(
          mb,
          [
            [0, -0.3, 0],
            [0, 5, 0],
          ],
          0.4,
          0.5,
          3,
          0x7fae60,
        );
        lump(mb, 0, 6.2, 0, 2.6, 3.0, 2.6, { low, top, seg: 5, rings: 3 });
      }
    },
  },

  /** Forest trees, one instance per tree on its own ground height. vegetation.js keeps every tree on lod 0, every second one on lod 1 and every fourth on lod 2:
   *  the coarser shapes are wider (not taller) by the same measure, so the canopy stays closed. Shadows come from src/systems/foliage.js. */
  forest_tree: {
    tint: FOREST,
    build(mb, lod, rng) {
      const L = [
          [0.2, 8.4, 0, 3.5, 3.1, 3.4],
          [2.2, 5.9, 1.1, 2.7, 2.4, 2.6],
          [-1.5, 5.6, -1.9, 2.7, 2.4, 2.6],
          [-1.3, 6.3, 2.0, 2.4, 2.2, 2.4],
        ],
        low = 0x5c9a86,
        top = 0xffffff;
      if (lod === 0) {
        limb(
          mb,
          [
            [0, -1.2, 0],
            [0.15, 5, 0],
          ],
          0.3,
          0.2,
          4,
          0xa58d7c,
        );
        crown(mb, L, { low, top, seg: 7, rings: 4, rng, rough: 0.2, tufts: 9, tuft: 0.6 });
      } else if (lod === 1)
        crown(
          mb,
          [
            [-0.6, 5.8, 0.3, 5.0, 5.7, 5.0],
            [3.9, 3.8, 1.6, 4.1, 4.6, 3.9],
            [-2.4, 3.7, -4.0, 4.3, 4.8, 3.9],
          ],
          { low, top, y0: -0.5, seg: 6, rng, rough: 0.14, lat: DOME, open: true },
        );
      else
        lump(mb, 0, 2.8, 0, 10.2, 9.2, 10.2, {
          low: 0x86b8a0,
          top,
          y0: 0,
          y1: 12,
          seg: 5,
          rng,
          rough: 0.1,
          lat: DOME,
          open: true,
        });
    },
  },
  forest_cedar: {
    tint: CEDAR,
    build(mb, lod, rng) {
      const low = 0x74a89a,
        top = 0xffffff,
        a = rng.f(0, P);
      if (lod === 0) {
        limb(
          mb,
          [
            [0, -1.2, 0],
            [0, 6, 0],
          ],
          0.24,
          0.2,
          5,
          0xa87f66,
        );
        for (let i = 0; i < 4; i++)
          tier(
            mb,
            0,
            3.4 + i * 2.7,
            0,
            2.7 - i * 0.55,
            4.6 - i * 0.3,
            6,
            a + i,
            mixHex(low, top, i * 0.14),
            top,
            false,
          );
        return;
      }
      const n = 4,
        C =
          lod === 1
            ? [
                [-1.9, 1.2, 2.9, 15],
                [2.0, -1.3, 2.7, 13.2],
              ]
            : [
                [-3.4, 1.8, 4.1, 15],
                [3.3, 2.4, 3.8, 13],
                [0.3, -3.7, 4, 14.2],
              ];
      for (const [x, z, r, h] of C) {
        const A = [],
          y = lod === 1 ? 1 : -1.5;
        mb.use(low, M.LEAVES, 60);
        for (let i = 0; i < n; i++) {
          const t = a + x + (i / n) * P,
            c = Math.cos(t),
            s = Math.sin(t);
          A.push(mb.v(x + c * r, y, z - s * r, c * 0.92, 0.38, -s * 0.92, i, 0));
        }
        mb.use(top, M.LEAVES, 200);
        const t = mb.v(x, h, z, 0, 1, 0, 0, 9);
        for (let i = 0; i < n; i++) mb.i3(A[i], A[(i + 1) % n], t);
      }
    },
  },
  forest_bamboo: {
    tint: [0xffffff, 0xf0f8dc, 0xe6f4e0, 0xf8f8d8],
    build(mb, lod, rng) {
      const low = 0x5a9c54,
        top = 0xb4dc78;
      if (lod) {
        lump(mb, 0, 4.4, 0, lod === 1 ? 3.7 : 5.4, 5.2, lod === 1 ? 3.7 : 5.4, {
          low,
          top,
          seg: 5,
          lat: DOME,
          open: true,
          rng,
          rough: 0.12,
        });
        return;
      }
      for (let i = 0; i < 6; i++) {
        const a = i * 1.05 + rng.f(-0.3, 0.3),
          r = rng.f(0.6, 2.3),
          x = Math.cos(a) * r,
          z = Math.sin(a) * r,
          h = rng.f(7.4, 9.8),
          l = 1 + rng.f(0.15, 0.4);
        limb(
          mb,
          [
            [x, -1, z],
            [x * l, h * 0.8, z * l],
          ],
          0.06,
          0.04,
          3,
          0x93bf6c,
        );
        lump(mb, x * l, h * 0.74, z * l, rng.f(1.1, 1.4), h * 0.25, rng.f(1.1, 1.4), {
          low,
          top,
          y0: 3.6,
          y1: 10,
          core: [0, 5.4, 0, 0.4],
          seg: 5,
          rings: 3,
          rng,
          rough: 0.2,
        });
      }
    },
  },
  /** 30 m patch of closed canopy for flat ground (parks, landmarks). */
  forest_clump: {
    tint: FOREST,
    build(mb, lod, rng) {
      const low = lod === 2 ? 0x86b8a0 : 0x5c9a86,
        top = 0xffffff,
        n = [15, 8, 3][lod],
        L = Array.from({ length: n }, (_, i) => {
          const a = i * 2.39996 + 0.6,
            r = 15 * Math.sqrt((i + 0.5) / n) * (n === 3 ? 0.62 : 0.84),
            k = [1, 1.28, 1.95][lod];
          return [
            Math.cos(a) * r + rng.f(-0.8, 0.8),
            rng.f(6.6, 9.2) - (r / 15) * 1.6,
            Math.sin(a) * r + rng.f(-0.8, 0.8),
            3.7 * k * rng.f(0.9, 1.12),
            3.6,
            3.7 * k * rng.f(0.9, 1.12),
          ];
        });
      for (const q of L) {
        if (lod === 0) {
          limb(
            mb,
            [
              [q[0], -1, q[2]],
              [q[0], q[1] - 1.5, q[2]],
            ],
            0.28,
            0.2,
            5,
            0xa58d7c,
          );
          const a = rng.f(0, P);
          crown(mb, [q, [q[0] + Math.cos(a) * 2, q[1] - 1.5, q[2] + Math.sin(a) * 2, 2.5, 2.1, 2.5]], {
            low,
            top,
            seg: 7,
            rings: 4,
            rng,
            rough: 0.14,
          });
        } else
          lump(mb, q[0], q[1] - (lod === 1 ? 2.8 : 5), q[2], q[3], lod === 1 ? 6.2 : 9, q[5], {
            low,
            top,
            y0: 0,
            y1: 12,
            seg: lod === 1 ? 6 : 4,
            rings: lod === 1 ? 4 : 3,
            open: true,
            rng,
            rough: 0.14,
          });
      }
    },
  },
};
