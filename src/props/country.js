// Things of the countryside: farm gear, greenhouses, orchards, tea, timber, trails, summits, power lines. Origin on the ground, +z is the front. Placed by src/layers/countryside.js
// from the lists of gen/stages/78-countryside.mjs; sizes and the level ground they need are in THINGS of src/layers/countryside-fields.js. Parts reach below y = 0 as far as the ground may fall away.
import { M } from '../../core/matids.js';
import { at, beam, gableRoof, leanTo } from '../../core/buildkit.js';
import { lump, mixHex } from '../../core/plantkit.js';
const TAU = Math.PI * 2,
  G0 = -0.28,
  W = 0xb98a5e,
  WD = 0x8f6a4a,
  ST = 0xb9c4cc,
  CO = 0xcfd0ca,
  TIN = [0x9fb4c4, 0xb5614c, 0x7fa08c, 0xa9b4bc, 0x6f8fb0],
  LEAF = [0x6fb45c, 0x7fbf63, 0x5ba35a];
const P = (f, o = {}) => ({
    build(mb, lod, rng) {
      if (lod <= (o.maxLod ?? 1)) f(mb, lod, rng);
    },
    maxLod: 1,
    cast: true,
    ...o,
  }),
  small = (f, o = {}) => P(f, { maxLod: 0, ...o });
const box = (mb, hex, x, y, z, w, h, d, faces = 'xXYzZ', mat = M.PLAIN) =>
  mb.use(hex, mat).cbox(x, y, z, w, h, d, faces);
const post = (mb, hex, x, z, r, y1, n = 6, y0 = G0, r1 = r, mat = M.PLAIN) =>
  mb.use(hex, mat).cyl(x, y0, z, r, y1 - y0, n, { r1 });
const bar = (mb, hex, a, b, w = 0.06, h = w, ends = true, mat = M.PLAIN) => beam(mb.use(hex, mat), a, b, w, h, ends);
/** Wheel with a horizontal axis along x. */
const wheel = (mb, x, y, z, r, w, n = 14, hub = 0xf2c33c) => {
  mb.push()
    .translate(x - w / 2, y, z)
    .rotateZ(-Math.PI / 2);
  mb.use(0x4c5566, M.PLAIN).cyl(0, 0, 0, r, w, n, { capBottom: true });
  mb.use(hub, M.PLAIN).cyl(0, -0.03, 0, r * 0.5, w + 0.06, Math.max(6, n - 4), { capBottom: true });
  mb.pop();
};

// ------------------------------------------------------------------------------------------------------ steel towers
/** Lattice body with four legs: half widths S = [[y, half]...]. every: braces per panel. */
function lattice(mb, S, lod, hex, leg = 0.2, thin = 0.11) {
  const c = [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ],
    Q = (y, h, k) => [c[k][0] * h, y, c[k][1] * h];
  for (let i = 1; i < S.length; i++) {
    const [y0, h0] = S[i - 1],
      [y1, h1] = S[i];
    for (let k = 0; k < 4; k++) {
      const n = (k + 1) % 4;
      bar(mb, hex, Q(y0, h0, k), Q(y1, h1, k), leg, leg, false);
      if (lod) {
        if (S.length > 4 && k & 1) continue;
        bar(
          mb,
          hex,
          i & 1 ? Q(y0, h0, k) : Q(y0, h0, n),
          i & 1 ? Q(y1, h1, n) : Q(y1, h1, k),
          thin * 1.7,
          thin * 1.7,
          false,
        );
        continue;
      }
      const g = 0.03,
        w = k & 1 ? [g, 0, 0] : [0, 0, g],
        o = (p, s) => [p[0] * (1 + s * 0.012), p[1], p[2] * (1 + s * 0.012)];
      bar(mb, hex, o(Q(y0, h0, k), 1), o(Q(y1, h1, n), 1), thin, thin, false);
      bar(mb, hex, o(Q(y0, h0, n), -2), o(Q(y1, h1, k), -2), thin, thin, false);
      if (i & 1) bar(mb, hex, Q(y1, h1, k), Q(y1, h1, n), thin, thin, false);
    }
  }
}
function pylon(d, tension) {
  return {
    cast: true,
    build(mb, lod) {
      const steel = 0xb4c0ca,
        b = (tension ? 4.6 : 4) + d * 0.045,
        w = tension ? 1.35 : 1.05,
        top = 42 + d,
        waist = 20 + d,
        arms = [
          [22 + d, 6.2],
          [29 + d, 7.4],
          [36 + d, 5.4],
        ],
        half = (y) => (y < waist ? b + ((w - b) * y) / waist : w + ((0.42 - w) * (y - waist)) / (top - waist));
      if (lod === 2) {
        mb.use(steel, M.LATTICE);
        for (const [y0, y1] of [
          [-6, waist],
          [waist, top],
        ]) {
          const h0 = y0 < 0 ? b * 1.1 : half(y0),
            h1 = half(y1),
            c = [
              [-1, 1],
              [1, 1],
              [1, -1],
              [-1, -1],
            ];
          for (let k = 0; k < 4; k++) {
            const p = c[k],
              q = c[(k + 1) % 4];
            mb.quad(
              [p[0] * h0, y0, p[1] * h0],
              [q[0] * h0, y0, q[1] * h0],
              [q[0] * h1, y1, q[1] * h1],
              [p[0] * h1, y1, p[1] * h1],
            );
          }
        }
        mb.use(steel, M.PLAIN);
        for (const [y, l] of arms) for (const s of [1, -1]) mb.tri([-l * s, y, 0], [l * s, y, 0], [0, y + 2.4, 0]);
        return;
      }
      const S = [[lod ? -6 : 0.45, lod ? half(0) * 1.12 : half(0.45)]];
      for (let y = 0.45, i = 0; ; i++) {
        const st = lod ? (waist - 0.45) / 2 : Math.max(d > 20 ? 6.5 : 4.6, half(y) * 2.5);
        if (y + st * 1.4 > waist) break;
        y += st;
        S.push([y, half(y)]);
      }
      S.push([waist, w]);
      const n = lod ? 1 : d > 20 ? 2 : d > 9 ? 3 : 4;
      for (let i = 1; i <= n; i++) S.push([waist + ((top - waist) * i) / n, half(waist + ((top - waist) * i) / n)]);
      lattice(mb, S, lod, steel, lod ? 0.36 : 0.24, 0.13);
      if (!lod)
        for (const x of [-1, 1]) for (const z of [-1, 1]) mb.use(CO, M.CONCRETE).cyl(x * b, -6.5, z * b, 0.55, 7.15, 9);
      for (const [y, l] of arms)
        for (const s of [-1, 1]) {
          const h = half(y),
            h2 = half(y + 1.9),
            tip = [s * l, y, 0];
          if (lod) {
            bar(mb, steel, [s * h, y + 0.6, 0], [tip[0], y, 0], 0.4, 0.5, false);
            continue;
          }
          for (const z of [-1, 1]) {
            bar(mb, steel, [s * h, y, z * h], [tip[0], y, z * 0.07], 0.15, 0.15, false);
            if (!lod) bar(mb, steel, [s * h2, y + 1.9, z * h2], [tip[0], y + 0.16, z * 0.07], 0.11, 0.11, false);
          }
          for (let i = 1; i < (d > 20 ? 2 : 3); i++) {
            const t = i / (d > 20 ? 2 : 3),
              x = s * (h + (l - h) * t),
              z = h * (1 - t);
            bar(mb, steel, [x, y + 0.02, -z], [x, y + 0.02, z], 0.08, 0.08, false);
          }
          if (tension)
            for (const z of [-1, 1]) {
              for (let i = 0; i < (d > 20 ? 2 : 3); i++)
                mb
                  .push()
                  .translate(tip[0], y - 0.12 - i * 0.04, z * (0.6 + i * 0.6))
                  .rotateX(Math.PI / 2) &&
                  mb.use(0xe3e8ea, M.PLAIN).cyl(0, 0, 0, 0.17, 0.42, 6, { r1: 0.12, capBottom: true }) &&
                  mb.pop();
              bar(mb, 0x8b99a8, [tip[0], y - 0.09, z * 0.1], [tip[0], y - 0.22, z * 2.4], 0.05, 0.05);
            }
          else {
            bar(mb, 0x8b99a8, [tip[0], y, 0], [tip[0], y - 2.62, 0], 0.05, 0.05);
            for (let i = 0; i < 4; i++)
              mb.use(0xe3e8ea, M.PLAIN).cyl(tip[0], y - 0.85 - i * 0.48, 0, 0.18, 0.36, 6, {
                r1: 0.11,
                capBottom: true,
              });
          }
        }
      if (tension && !lod) bar(mb, 0x4c5566, [0, top, -0.5], [0, top, 0.5], 0.08);
      if (!lod) mb.use(steel, M.PLAIN).cbox(0, top - 0.05, 0, 0.9, 0.22, 0.9, 'xXYyzZ');
      if (!lod) post(mb, steel, 0, 0, 0.07, top + 0.45, 5, top + 0.1);
      if (!lod) {
        box(mb, 0xf6d24a, 0, 3.1, half(3.3) + 0.12, 1.1, 0.7, 0.05, 'xXYyzZ');
        for (let y = 5; y < waist; y += 1.8) {
          const h = half(y);
          bar(mb, steel, [h + 0.05, y, h + 0.12], [h - 0.45, y, h + 0.12], 0.04, 0.04);
        }
      }
    },
  };
}

export const props = {
  cty_p42: pylon(0, false),
  cty_p50: pylon(8, false),
  cty_p58: pylon(16, false),
  cty_t42: pylon(0, true),
  cty_t50: pylon(8, true),
  cty_t58: pylon(16, true),
  cty_p74: pylon(32, false),
  cty_t74: pylon(32, true),
  /** Where a line in the city comes out of the ground: gantry with six cable ends on a concrete pad behind a fence. +z looks at the first pylon. */
  cty_cablehead: P(
    (mb, l) => {
      box(mb, CO, 0, -1.3, 0, 19.6, 1.35, 9.6, 'xXYzZ', M.CONCRETE);
      for (const x of [-9, 9]) {
        post(mb, ST, x, 0, 0.24, 15, l ? 4 : 10, 0.02);
      }
      bar(mb, ST, [-9, 11.75, 0], [9, 11.75, 0], 0.4, 0.4);
      if (l) return;
      for (const x of [-7.4, -6.2, -5.4, 5.4, 6.2, 7.4]) {
        mb.use(0x9aa6b2, M.PLAIN).cyl(x, 0.02, 1.6, 0.16, 2.2, 6);
        for (let i = 0; i < 4; i++)
          mb.use(0xa8705a, M.PLAIN).cyl(x, 2.24 + i * 0.42, 1.6, 0.2, 0.3, 6, { r1: 0.12, capBottom: true });
        bar(mb, 0x66727f, [x, 3.7, 1.6], [x, 11.6, 0.1], 0.05, 0.05, false);
      }
      box(mb, 0xe3e6e2, -2, 0.04, -2.6, 2.6, 2.4, 1.4);
      box(mb, 0xf6d24a, 0, 1, 4.62, 0.9, 0.6, 0.04, 'xXYyzZ');
      for (let i = 0; i <= 6; i++)
        for (const z of [-4.5, 4.5]) post(mb, 0x9fb0b8, -9.3 + i * 3.1, z, 0.05, 2.1, 4, 0.02);
      for (const z of [-4.5, 4.5])
        for (const y of [0.5, 1.2, 1.95]) bar(mb, 0x9fb0b8, [-9.3, y, z], [9.3, y, z], 0.04, 0.04);
      for (const x of [-9.3, 9.3])
        for (const y of [0.5, 1.2, 1.95]) bar(mb, 0x9fb0b8, [x, y, -4.45], [x, y, 4.45], 0.04, 0.04);
    },
    { maxLod: 1 },
  ),
  /** Steel pole of a 66 kV line. */
  cty_pole: {
    cast: true,
    build(mb, lod) {
      const n = lod === 2 ? 3 : lod ? 6 : 14,
        c = 0xb9c4cc;
      mb.use(c, M.PLAIN).cyl(0, -0.8, 0, lod === 2 ? 0.45 : 0.42, 26.2, n, { r1: 0.17 });
      for (const [y, s] of [
        [17.2, -1],
        [18.9, 1],
        [20.6, -1],
      ]) {
        if (lod === 2) continue;
        bar(mb, c, [s * 0.2, y + 1.15, 0], [s * 1.62, y + 1.3, 0], 0.14, 0.14);
        mb.use(0xe3e8ea, M.PLAIN);
        if (lod) mb.cbox(s * 1.5, y, 0, 0.18, 1.2, 0.18, 'xXzZ');
        else {
          bar(mb, 0x8b99a8, [s * 1.5, y, 0], [s * 1.5, y + 1.25, 0], 0.05);
          for (let i = 0; i < 5; i++)
            mb.use(0xe3e8ea, M.PLAIN).cyl(s * 1.5, y + 0.15 + i * 0.2, 0, 0.13, 0.09, 8, { capBottom: true });
        }
      }
      if (!lod) {
        mb.use(CO, M.CONCRETE).cyl(0, G0 - 0.5, 0, 0.95, 0.95, 14);
        box(mb, 0xf6d24a, 0, 2.6, 0.42, 0.42, 0.6, 0.05, 'xXYyzZ');
      }
    },
  },
  /** Transformer station 64 x 42 m: gantries in front and behind (three bays), transformers, switch gear, control house, fence. */
  cty_substation: {
    cast: true,
    build(mb, lod) {
      const X = 32,
        Zz = 21;
      mb.use(0xcfccc2, M.GRAVEL).box(-X, -1.7, -Zz, X, 0, Zz, 'xXYzZ');
      const g = 0xaebac4;
      if (lod === 2) {
        for (const z of [-17, 17]) box(mb, g, 0, 11, z, 52, 0.9, 0.9, z > 0 ? 'YZ' : 'Yz');
        box(mb, 0xe6e4dc, 21, 0, 0, 14, 4.4, 9, 'xXYzZ');
        box(mb, 0x9fb0b8, -12, 0, 0, 16, 5, 6, 'xXYzZ');
        return;
      }
      for (const z of [-17, 17]) {
        for (const x of [-31, -10.5, 10.5, 31]) {
          if (lod) bar(mb, g, [x, 0, z], [x, 15.2, z], 0.6, 0.6, true);
          else {
            mb.push().translate(x, 0, z);
            lattice(
              mb,
              [
                [0, 0.75],
                [6, 0.56],
                [11.8, 0.42],
              ],
              1,
              g,
              0.16,
              0.06,
            );
            bar(mb, g, [0, 11.8, 0], [0, 15.2, 0], 0.24, 0.24);
            mb.pop();
          }
        }
        bar(mb, g, [-31, 11.75, z], [31, 11.75, z], 0.5, 0.34);
        if (!lod) bar(mb, g, [-31, 12.55, z], [31, 12.55, z], 0.2, 0.2);
      }
      for (const y of [7.4])
        for (const x of lod ? [] : [-21, 0, 21]) {
          bar(mb, g, [x - 8, y, -8], [x + 8, y, -8], 0.3, 0.3);
          bar(mb, g, [x - 8, y, 8], [x + 8, y, 8], 0.3, 0.3);
          for (const s of [-8, 8])
            for (const z of [-8, 8]) bar(mb, g, [x + s, 0, z], [x + s, y - 0.1, z], 0.24, 0.24, false);
          if (!lod)
            for (const s of [-5, 0, 5])
              for (const z of [-11.5, 11.5]) {
                box(mb, 0x9aa7b2, x + s, 0, z, 0.5, 2.4, 0.5, 'xXzZ');
                mb.use(0xb9795a, M.PLAIN).cyl(x + s, 2.4, z, 0.2, 1.9, 4, { r1: 0.12 });
              }
        }
      for (const x of [-21, -5]) {
        box(mb, CO, x, 0, 0, 8.4, 0.35, 6.2, 'xXYzZ', M.CONCRETE);
        box(mb, 0x93a8a4, x, 0.35, 0, 5.4, 3.3, 3, 'xXYzZ', M.METAL_PANEL);
        if (lod) continue;
        for (const z of [-2.2, 2.2])
          for (let i = 0; i < 5; i++) box(mb, 0x86999a, x - 2 + i, 0.8, z, 0.55, 2.5, 1.05, 'xXYyzZ');
        for (const s of [-1.6, 0, 1.6]) mb.use(0xb9795a, M.PLAIN).cyl(x + s, 3.65, 0.6, 0.24, 1.7, 6, { r1: 0.1 });
        mb.push()
          .translate(x - 2.4, 4.6, -0.8)
          .rotateZ(-Math.PI / 2);
        mb.use(0x93a8a4, M.PLAIN).cyl(0, 0, 0, 0.55, 4.8, 9, { capBottom: true });
        mb.pop();
      }
      box(mb, 0xe6e4dc, 21, 0, 0, 14, 4.2, 9, 'xXzZ', M.PLASTER);
      box(mb, 0xb5c0c8, 21, 4.2, 0, 14.5, 0.35, 9.5, 'xXYyzZ', M.ROOF_FLAT);
      if (!lod) {
        for (const x of [16.5, 19.5, 22.5]) {
          box(mb, 0x7f9fc0, x, 1.5, 4.55, 1.8, 1.1, 0.12, 'xXYyZ', M.GLASS);
        }
        box(mb, 0x6f8f9f, 26, 0, 4.56, 1.1, 2.2, 0.14, 'xXYZ');
      }
      const F = [
        [-31.6, -20.6],
        [31.6, -20.6],
        [31.6, 20.6],
        [-31.6, 20.6],
      ];
      for (let i = 0; i < 4; i++) {
        const a = F[i],
          b = F[(i + 1) % 4];
        mb.use(0x9fb0b8, M.MESH);
        for (const [p, q] of [
          [a, b],
          [b, a],
        ])
          mb.quad([p[0], 0.05, p[1]], [q[0], 0.05, q[1]], [q[0], 2.2, q[1]], [p[0], 2.2, p[1]]);
        if (!lod) {
          const n = Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 12);
          for (let k = 0; k < n; k++)
            post(mb, 0x9fb0b8, a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n, 0.045, 2.3, 4, -0.05);
        }
      }
    },
  },
  // ------------------------------------------------------------------------------------------------------ fields
  cty_scarecrow: small(
    (mb, l, r) => {
      bar(mb, WD, [0, G0 - 0.2, 0], [0, 1.72, 0], 0.07);
      bar(mb, WD, [-0.62, 1.3, 0], [0.62, 1.3, 0], 0.05);
      mb.use(0xffffff, M.PLAIN);
      box(mb, 0xe9eef4, 0, 0.75, 0, 0.46, 0.66, 0.24, 'xXYyzZ');
      for (const s of [-1, 1]) box(mb, 0xdfe6ee, s * 0.42, 1.19, 0, 0.36, 0.22, 0.2, 'xXYyzZ');
      mb.use(0xf2e2c4, M.PLAIN).sphere(0, 1.62, 0, 0.17, 9, 6);
      mb.use(0xe6c878, M.PLAIN).cyl(0, 1.7, 0, 0.36, 0.24, 11, { r1: 0.04, capBottom: true });
      for (const x of [-0.06, 0.06]) box(mb, 0x4a4a5c, x, 1.63, 0.165, 0.03, 0.04, 0.03, 'xXYyZ');
    },
    { tint: [0xffffff, 0xffd9cc, 0xcfe0ff, 0xfff0c0, 0xd8f0d0] },
  ),
  cty_tapes: small((mb) => {
    for (let i = 0; i < 8; i++) {
      const x = -13.65 + i * 3.9;
      post(mb, 0xdfe6ea, x, 0, 0.025, 1.35, 4, -0.7);
      if (i < 7)
        for (const s of [1, -1]) {
          mb.use(i % 2 ? 0xf2543f : 0xeef2f6, M.PLAIN);
          const a = [x, 1.28, 0],
            b = [x + 3.9, 1.28, 0],
            c = [x + 3.9, 1.34, 0],
            d = [x, 1.34, 0];
          s > 0 ? mb.quad(a, b, c, d) : mb.quad(b, a, d, c);
        }
    }
  }),
  cty_pump: small((mb) => {
    box(mb, CO, 0, G0, 0, 1.1, 0.5 - G0, 0.8, 'xXYzZ', M.CONCRETE);
    box(mb, 0x6f9fd0, 0.18, 0.5, 0, 0.5, 0.55, 0.5);
    mb.use(0x7f93a8, M.PLAIN).tube(
      [
        [-0.3, 0.45, 0.1],
        [-0.3, 0.95, 0.1],
        [-0.3, 0.98, 0.55],
        [-0.3, 0.55, 0.75],
      ],
      0.07,
      8,
    );
    mb.use(0xe5522f, M.PLAIN).cyl(-0.3, 1.02, 0.1, 0.14, 0.05, 10, { capBottom: true });
  }),
  /** Slide gate over the flume (0.55 m wide, along x). */
  cty_gate: small((mb) => {
    for (const s of [-1, 1]) box(mb, 0x7f93a8, 0, G0, s * 0.66, 0.14, 1.35 - G0, 0.1, 'xXYzZ');
    box(mb, 0x7f93a8, 0, 1.22, 0, 0.1, 0.1, 1.2, 'xXYy');
    box(mb, 0x4f8fc0, 0, 0.2, 0, 0.05, 0.62, 0.68, 'xXYyzZ');
    post(mb, 0x5b6675, 0, 0, 0.025, 1.6, 5, 0.8);
    mb.use(0xe5522f, M.PLAIN).cyl(0, 1.5, 0, 0.17, 0.05, 11, { capBottom: true });
  }),
  cty_shed_a: P(
    (mb, l) => {
      mb.use(0xffffff, M.WOOD);
      box(mb, 0xd8b890, 0, -0.7, 0, 4, 2.9, 3, 'xXzZ', M.WOOD);
      mb.use(0xa9b4bc, M.ROOF_METAL);
      const y = 2.2;
      for (const [a, b] of [[1, 0]]) {
        mb.quad([-2.25, y + 0.05, 1.8], [2.25, y + 0.05, 1.8], [2.25, y + 0.75, -1.8], [-2.25, y + 0.75, -1.8]);
        mb.quad([2.25, y - 0.05, 1.8], [-2.25, y - 0.05, 1.8], [-2.25, y + 0.65, -1.8], [2.25, y + 0.65, -1.8]);
        mb.quad([-2.25, y - 0.05, 1.8], [2.25, y - 0.05, 1.8], [2.25, y + 0.05, 1.8], [-2.25, y + 0.05, 1.8]);
        mb.quad([2.25, y + 0.65, -1.8], [-2.25, y + 0.65, -1.8], [-2.25, y + 0.75, -1.8], [2.25, y + 0.75, -1.8]);
        for (const s of [-1, 1])
          s > 0
            ? mb.quad([2.25, y - 0.05, 1.8], [2.25, y + 0.65, -1.8], [2.25, y + 0.75, -1.8], [2.25, y + 0.05, 1.8])
            : mb.quad([-2.25, y + 0.65, -1.8], [-2.25, y - 0.05, 1.8], [-2.25, y + 0.05, 1.8], [-2.25, y + 0.75, -1.8]);
      }
      mb.use(0xc9a880, M.WOOD)
        .quad([1.98, 2.18, 1.46], [1.98, 2.18, -1.46], [1.98, 2.8, -1.46], [1.98, 2.24, 1.46])
        .quad([-1.98, 2.18, -1.46], [-1.98, 2.18, 1.46], [-1.98, 2.24, 1.46], [-1.98, 2.8, -1.46])
        .quad([1.98, 2.18, -1.47], [-1.98, 2.18, -1.47], [-1.98, 2.8, -1.47], [1.98, 2.8, -1.47]);
      if (l) return;
      box(mb, 0x9a7450, -0.6, 0.02, 1.53, 1.5, 1.95, 0.06, 'xXYyZ', M.WOOD);
      box(mb, 0xcfe3ee, 1.2, 1, 1.52, 0.9, 0.6, 0.06, 'xXYyZ', M.GLASS);
      for (let i = 0; i < 3; i++) box(mb, [0x6f9fd0, 0xe6b13c, 0x7fae6a][i], 1.0 + i * 0.36, 0, 1.75, 0.3, 0.42, 0.3);
      bar(mb, WD, [-1.75, 0, 1.78], [-1.6, 1.7, 1.56], 0.05);
    },
    { tint: [0xffffff, 0xf0e4d8, 0xe6ecee, 0xe0d2c0] },
  ),
  cty_shed_b: P(
    (mb, l, r) => {
      const c = 0xffffff;
      box(mb, 0xe3e6e2, 0, -0.9, -0.1, 8.6, 4.1, 5.6, 'xXz', M.CORRUGATED);
      mb.use(0xe3e6e2, M.CORRUGATED);
      box(mb, 0xe3e6e2, -3.4, -0.9, 2.62, 1.8, 4.1, 0.14, 'xXZz', M.CORRUGATED);
      box(mb, 0xe3e6e2, 3.4, -0.9, 2.62, 1.8, 4.1, 0.14, 'xXZz', M.CORRUGATED);
      box(mb, 0xe3e6e2, 0, 2.75, 2.62, 5, 0.45, 0.14, 'yZz', M.CORRUGATED);
      gableRoof(
        mb,
        -4.3,
        -2.9,
        4.3,
        2.7,
        3.2,
        1.1,
        {
          over: 0.4,
          th: 0.12,
          hex: 0x8fae9c,
          mat: M.ROOF_METAL,
          gable: 0xe3e6e2,
          gableMat: M.CORRUGATED,
          ridge: false,
        },
        l,
      );
      mb.use(0xb8b2a4, M.CONCRETE).box(-4.2, -0.9, -2.8, 4.2, 0.02, 2.6, 'Y');
      if (l) return;
      mb.use(0xb7bec2, M.CORRUGATED).quad(
        [4.2, 0.02, -2.75],
        [-4.2, 0.02, -2.75],
        [-4.2, 3.2, -2.75],
        [4.2, 3.2, -2.75],
      );
      at(mb, -1, 0.02, -0.6, 0, () => tractor(mb, 0));
      for (let i = 0; i < 4; i++)
        box(mb, 0xdcc78e, 2.7 + (i % 2) * 0.05, 0.02 + i * 0.32, -1.7, 1.5, 0.3, 0.9, 'xXYyzZ');
    },
    { tint: [0xffffff, 0xe8f0f6, 0xf6eee0, 0xe6efe4] },
  ),
  /** Open rest shed of a field: four posts and a roof, a bench. */
  cty_shelter: P((mb, l) => {
    for (const x of [-2.6, 2.6])
      for (const z of [-1.6, 1.6]) bar(mb, WD, [x, -0.8, z], [x, 2.35, z], 0.14, 0.14, false, M.WOOD);
    gableRoof(
      mb,
      -2.75,
      -1.75,
      2.75,
      1.75,
      2.35,
      0.8,
      { over: 0.35, th: 0.1, hex: 0x7f9fb4, mat: M.ROOF_METAL, gable: 0xd3ae82, gableMat: M.WOOD, ridge: false },
      l,
    );
    if (l) return;
    box(mb, W, 0, 0.42, -1.3, 4.4, 0.07, 0.4, 'xXYyzZ', M.WOOD);
    for (const x of [-1.9, 1.9]) box(mb, WD, x, G0, -1.3, 0.1, 0.42 - G0, 0.3);
    for (let i = 0; i < 5; i++) box(mb, [0xe6b13c, 0x6f9fd0][i % 2], -1.8 + i * 0.5, G0, 1.1, 0.42, 0.5, 0.36);
  }),
  cty_bale: P(
    (mb, l) => {
      mb.push()
        .translate(-0.62, 0.63, 0)
        .rotateZ(-Math.PI / 2);
      mb.use(0xe3cb82, M.PLAIN).cyl(0, 0, 0, 0.68, 1.24, l ? 6 : 14, { capBottom: true });
      if (!l) {
        mb.use(0xcdb068, M.PLAIN);
        mb.cyl(0, 0.52, 0, 0.7, 0.2, 14, { cap: true, capBottom: true });
        mb.use(0xd3b970, M.PLAIN).cyl(0, -0.03, 0, 0.36, 1.3, 8, { capBottom: true });
      }
      mb.pop();
    },
    { tint: [0xffffff, 0xf4ecd8, 0xffffff, 0xeef4f8] },
  ),
  /** Sheaves of straw drying over a pole. */
  cty_stook: P((mb, l) => {
    bar(mb, WD, [-4.5, 1.35, 0], [4.5, 1.35, 0], 0.08);
    for (const x of [-4.1, 0, 4.1])
      for (const s of [-1, 1]) bar(mb, WD, [x, G0 - 0.4, s * 0.55], [x, 1.55, -s * 0.08], 0.06);
    const n = l ? 2 : 14;
    for (let i = 0; i < n; i++) {
      const w = 8.4 / n,
        x = -4.2 + (i + 0.5) * w,
        k = l ? 0 : (i % 3) * 0.03;
      for (const s of [-1, 1]) {
        mb.use(i % 2 ? 0xdcc278 : 0xe6cf8c, M.PLAIN);
        const a = [x - w * 0.47, 0.42 + k, s * (0.5 + k)],
          b = [x + w * 0.47, 0.42 + k, s * (0.5 + k)],
          c = [x + w * 0.36, 1.5 + k, 0],
          d = [x - w * 0.36, 1.5 + k, 0];
        s > 0 ? mb.quad(a, b, c, d) : mb.quad(b, a, d, c);
      }
    }
  }),
  cty_bees: small((mb) => {
    const C = [0xf6f0dc, 0xa9cdec, 0xf6d878, 0xf2b6a0, 0xbfe0c0, 0xf6f0dc];
    for (let i = 0; i < 6; i++) {
      const x = -2.25 + i * 0.9,
        h = i % 3 ? 0.78 : 0.52;
      box(mb, 0x9aa0a4, x, G0, 0, 0.44, 0.16 - G0, 0.44, 'xXzZ', M.CONCRETE);
      box(mb, C[i], x, 0.14, 0, 0.5, h, 0.54, 'xXyzZ', M.WOOD);
      box(mb, 0xd3dade, x, 0.14 + h, 0, 0.58, 0.08, 0.62, 'xXYyzZ');
      box(mb, 0x5b5148, x, 0.2, 0.28, 0.26, 0.04, 0.03, 'xXYyZ');
    }
  }),
  cty_jizo: small((mb) => {
    box(mb, 0xb9bcb4, 0, G0, 0, 2.3, 0.22 - G0, 0.8, 'xXYzZ', M.STONE);
    for (const [x, h] of [
      [-0.72, 0.6],
      [0, 0.78],
      [0.72, 0.55],
    ]) {
      mb.use(0xb1b5b2, M.STONE).cyl(x, 0.2, 0, 0.19, h, 9, { r1: 0.13 });
      mb.sphere(x, 0.28 + h, 0, 0.15, 9, 6);
      mb.use(0xe5522f, M.PLAIN).cyl(x, 0.2 + h * 0.62, 0, 0.215, h * 0.26, 9, { r1: 0.17, cap: true, capBottom: true });
    }
    mb.use(0xf28fb0, M.PLAIN).sphere(-0.36, 0.34, 0.28, 0.09, 6, 4);
    mb.use(0xf6d24a, M.PLAIN).sphere(0.38, 0.34, 0.28, 0.09, 6, 4);
  }),
  cty_tractor: P((mb, l) => tractor(mb, l), { tint: [0xffffff, 0xffffff, 0xd8e8ff, 0xffe8c0] }),
  /** Rice planting machine with trays of seedlings. */
  cty_planter: P((mb, l) => {
    const n = l ? 6 : 14;
    for (const x of [-0.6, 0.6]) {
      wheel(mb, x, 0.32, 0.85, 0.36, 0.1, n);
      wheel(mb, x, 0.4, -0.45, 0.46, 0.1, n);
    }
    box(mb, 0xe8502f, 0, 0.5, 0.2, 0.86, 0.34, 2.1, 'xXYyzZ');
    box(mb, 0xe8502f, 0, 0.84, 0.85, 0.6, 0.42, 0.66);
    box(mb, 0x4c5566, 0, 0.84, -0.25, 0.5, 0.5, 0.42);
    if (l) {
      box(mb, 0x8fcb66, 0, 0.55, -1.25, 1.9, 0.8, 0.5);
      return;
    }
    bar(mb, 0x4c5566, [0, 1.2, 0.55], [0, 1.45, 0.4], 0.05);
    mb.use(0x4c5566, M.PLAIN)
      .push()
      .translate(0, 1.47, 0.38)
      .rotateX(0.7)
      .cyl(0, 0, 0, 0.2, 0.03, 12, { capBottom: true })
      .pop();
    for (let i = 0; i < 6; i++) {
      const x = -0.8 + i * 0.32;
      mb.use(0xe8ecee, M.PLAIN).quad(
        [x - 0.14, 0.42, -1.0],
        [x + 0.14, 0.42, -1.0],
        [x + 0.14, 1.3, -1.5],
        [x - 0.14, 1.3, -1.5],
      );
      mb.quad([x + 0.14, 0.38, -1.06], [x - 0.14, 0.38, -1.06], [x - 0.14, 1.26, -1.56], [x + 0.14, 1.26, -1.56]);
      bar(mb, 0x8fcb66, [x, 0.5, -0.98], [x, 1.22, -1.38], 0.24, 0.12);
    }
    bar(mb, 0x8b99a8, [-0.95, 0.38, -1.15], [0.95, 0.38, -1.15], 0.1);
  }),
  /** Plastic tunnel 5.4 x 24 m, ridge along z. */
  cty_tunnel: P(
    (mb, l) => {
      const n = l ? 5 : 10,
        Q = (i, r = 1) => {
          const a = (i / n) * Math.PI,
            x = -Math.cos(a) * 2.7 * r,
            y = 0.9 + Math.sin(a) * 1.7 * r;
          return [x, y];
        },
        L = 12,
        sk = [[-2.7, -1.05], ...Array.from({ length: n + 1 }, (_, i) => Q(i)), [2.7, -1.05]];
      mb.use(0xe6eff2, M.PLAIN);
      for (let i = 1; i < sk.length; i++) {
        const a = sk[i - 1],
          b = sk[i],
          na = i === 1 || i === sk.length - 1 ? null : 1;
        mb.color(na ? mixHex(0xdbe8ee, 0xf4f7f6, i / sk.length) : 0xd3e0e6);
        mb.quad([a[0], a[1], L], [b[0], b[1], L], [b[0], b[1], -L], [a[0], a[1], -L]);
      }
      for (const s of [1, -1]) {
        const z = s * L,
          k = Array.from({ length: n + 1 }, (_, i) => Q(i));
        mb.use(0xdfe8ea, M.PLAIN);
        for (let i = 1; i < n; i++)
          s > 0
            ? mb.tri([k[0][0], k[0][1], z], [k[i + 1][0], k[i + 1][1], z], [k[i][0], k[i][1], z])
            : mb.tri([k[0][0], k[0][1], z], [k[i][0], k[i][1], z], [k[i + 1][0], k[i + 1][1], z]);
        s > 0
          ? mb.quad([-2.7, -1.05, z], [2.7, -1.05, z], [2.7, 0.9, z], [-2.7, 0.9, z])
          : mb.quad([2.7, -1.05, z], [-2.7, -1.05, z], [-2.7, 0.9, z], [2.7, 0.9, z]);
      }
      if (l) return;
      for (let j = 0; j <= 5; j++) {
        const z = -L + 0.4 + j * 4.64;
        for (let i = 1; i <= n; i++) {
          const a = Q(i - 1, 1.012),
            b = Q(i, 1.012);
          bar(mb, 0x9fb0b8, [a[0], a[1], z], [b[0], b[1], z], 0.07, 0.05, false);
        }
        for (const x of [-2.735, 2.735]) bar(mb, 0x9fb0b8, [x, -1, z], [x, 0.92, z], 0.05, 0.07, false);
      }
      for (const x of [-2.76, 2.76]) bar(mb, 0xb9cdd6, [x, 0.62, -L + 0.2], [x, 0.62, L - 0.2], 0.14, 0.12);
      box(mb, 0xb7c6cc, 0, G0, L + 0.03, 1.6, 2.0 - G0, 0.06, 'xXYZ');
      box(mb, 0xf4f7f6, 0, 0.1, L + 0.08, 1.3, 1.7, 0.06, 'xXYyZ');
    },
    { tint: [0xffffff, 0xf2f8fa, 0xffffff, 0xf6f3ea, 0xe6f0f4] },
  ),
  /** Glasshouse 8 x 30 m. */
  cty_glass: P((mb, l) => {
    const X = 4,
      L = 15,
      e = 2.5,
      r = 4.1;
    mb.use(CO, M.CONCRETE).box(-X - 0.05, -1.05, -L - 0.05, X + 0.05, 0.45, L + 0.05, 'xXYzZ');
    mb.use(0xc6e2e8, M.GLASS_ROOF);
    mb.quad([X, 0.45, L], [X, 0.45, -L], [X, e, -L], [X, e, L]).quad(
      [-X, 0.45, -L],
      [-X, 0.45, L],
      [-X, e, L],
      [-X, e, -L],
    );
    mb.quad([X, e, L], [X, e, -L], [0, r, -L], [0, r, L]).quad([-X, e, -L], [-X, e, L], [0, r, L], [0, r, -L]);
    for (const s of [1, -1]) {
      const p = [
        [-X, 0.45],
        [X, 0.45],
        [X, e],
        [0, r],
        [-X, e],
      ].map(([x, y]) => [x * s, y, s * L]);
      mb.quad(p[0], p[1], p[2], p[4]);
      mb.tri(p[4], p[2], p[3]);
    }
    if (l) return;
    bar(mb, 0xeef2f4, [0, r + 0.03, -L - 0.06], [0, r + 0.03, L + 0.06], 0.2, 0.14);
    for (const s of [-1, 1])
      bar(mb, 0xeef2f4, [s * (X + 0.03), e, -L - 0.06], [s * (X + 0.03), e, L + 0.06], 0.16, 0.14);
    for (let i = 0; i < 6; i++) {
      const z = -12.5 + i * 5;
      mb.push()
        .translate(0.55, r - 0.12, z)
        .rotateZ(0.12);
      mb.use(0xe6f1f4, M.GLASS).cbox(0.55, 0.1, 0, 1.3, 0.06, 1.8, 'xXYyzZ');
      mb.pop();
    }
    box(mb, 0xdfe6e8, 0, 0.02, L + 0.08, 1.7, 2.1, 0.1, 'xXYyZ');
    box(mb, 0xb5d8e8, 0, 0.3, L + 0.15, 1.3, 1.6, 0.05, 'xXYyZ', M.GLASS);
  }),
  cty_boiler: P((mb, l) => {
    box(mb, 0xdfe3e0, -0.4, -0.75, -0.6, 2.4, 2.95, 2.8, 'xXYzZ', M.CORRUGATED);
    mb.push()
      .translate(-0.6, 1.0, 1.5)
      .rotateZ(-Math.PI / 2);
    mb.use(0xe9ecec, M.PLAIN).cyl(0, 0, 0, 0.55, 1.9, l ? 7 : 14, { capBottom: true });
    mb.pop();
    for (const x of [-0.4, 1.0]) box(mb, 0x8b99a8, x, -0.7, 1.5, 0.12, 1.3, 0.8, 'xXzZ');
    post(mb, 0xb9c4cc, 0.2, -1.2, 0.12, 3.4, l ? 4 : 8, 2.1);
  }),
  // ------------------------------------------------------------------------------------------------------ tea, fruit, solar
  /** Fan that keeps the frost off the tea. */
  cty_fan: P((mb, l) => {
    post(mb, 0xe3e8ea, 0, 0, 0.09, 6.2, l ? 3 : 8, -0.9, 0.06);
    mb.push().translate(0, 6.3, 0.1).rotateX(0.35);
    mb.use(0xe9ecec, M.PLAIN)
      .push()
      .translate(0, 0, -0.35)
      .rotateX(Math.PI / 2)
      .cyl(0, 0, 0, 0.16, 0.7, l ? 3 : 8, { capBottom: !l })
      .pop();
    for (let i = 0; i < 3 && !l; i++) {
      mb.push()
        .translate(0, 0, 0.4)
        .rotateZ((i * TAU) / 3 + 0.4);
      mb.use(0xf4f6f6, M.PLAIN).box(-0.07, 0.05, -0.02, 0.1, 0.72, 0.02, 'xXYzZ');
      mb.pop();
    }
    mb.pop();
    if (!l) box(mb, 0x9fb0b8, 0, 1.2, 0.17, 0.34, 0.5, 0.16, 'xXYyzZ');
  }),
  cty_teafac: P((mb, l) => {
    mb.use(0xd2cfc4, M.PAVING).box(-13, -1.3, -7, 13, 0.02, 7, 'xXYzZ');
    mb.facadeBox(
      -11,
      -5.5,
      7,
      2.6,
      0.02,
      5.2,
      { f: M.WIN_INDUSTRIAL, b: M.CORRUGATED, l: M.CORRUGATED, r: M.WIN_SMALL },
      3,
      2.6,
      0xe9e6da,
    );
    gableRoof(
      mb,
      -11,
      -5.5,
      7,
      2.6,
      5.2,
      2,
      { over: 0.6, th: 0.16, hex: 0x5f8a78, mat: M.ROOF_METAL, gable: 0xe9e6da, gableMat: M.CORRUGATED },
      l,
    );
    mb.facadeBox(
      7.25,
      -4.6,
      12.2,
      1.6,
      0.02,
      3,
      { f: M.WIN_PUNCHED, b: M.PLASTER, l: M.PLASTER, r: M.WIN_PUNCHED },
      2.4,
      3,
      0xf0ece2,
    );
    box(mb, 0xb5c0c8, 9.72, 3, -1.5, 5.5, 0.3, 6.8, 'xXYyzZ', M.ROOF_FLAT);
    for (const x of [-7, -2]) post(mb, 0xc9d2d8, x, -3.4, 0.35, 9, l ? 5 : 12, 6.2);
    if (l) return;
    box(mb, 0x8fa4b0, -4, 0.02, 2.68, 4, 3.4, 0.14, 'xXYZ', M.SHUTTER);
    for (let i = 0; i < 6; i++) box(mb, 0x7fae6a, -10 + i * 1.1, 0.02, 4.4, 0.9, 0.7, 0.9, 'xXYzZ');
    box(mb, 0x4a7f62, 2.6, 3.6, 2.76, 5.2, 1.1, 0.2, 'xXYyZ');
    box(mb, 0xf4f1e4, 2.6, 3.85, 2.9, 4.4, 0.6, 0.06, 'xXYyZ');
  }),
  /** One bay of an orchard below a net, with trees trained on wires. */
  cty_net: P(
    (mb, l) => {
      if (!l)
        for (const x of [-5.9, 5.9])
          for (const z of [-5.4, 5.4]) mb.use(0x9fb0b8, M.PLAIN).cyl(x, -1.1, z, 0.06, 4.4, 4, { cap: false });
      mb.use(0xdfe9ea, M.MESH);
      const a = [-5.9, 3.24, 5.4],
        b = [5.9, 3.24, 5.4],
        c = [5.9, 3.24, -5.4],
        d = [-5.9, 3.24, -5.4];
      mb.quad(a, b, c, d);
      mb.quad(d, c, b, a);
      if (!l) for (const x of [-5.9, 5.9]) bar(mb, 0x9fb0b8, [x, 3.17, -5.4], [x, 3.17, 5.4], 0.05, 0.05, false);
      for (const x of [-3, 3])
        for (const z of [-2.7, 2.7]) {
          if (!l) mb.use(WD, M.WOOD).cyl(x, -0.9, z, 0.1, 2.4, 3, { r1: 0.07, cap: false });
          if (l && z > 0) continue;
          lump(mb, x, 1.95, l ? 0 : z, 2.2, 0.72, l ? 4.6 : 2.1, {
            seg: l ? 4 : 6,
            rings: 3,
            lat: l ? null : [-0.35, 0.55],
            low: 0x5b9f58,
            top: 0x93cc70,
          });
          if (!l)
            mb.use(0xf0d88a, M.PLAIN).sphere(x + Math.cos(x + z) * 1.6, 1.42, z + Math.sin(x + z) * 1.45, 0.16, 4, 2);
        }
    },
    { tint: [0xffffff, 0xf4fbee, 0xfffbe8] },
  ),
  cty_vine: P(
    (mb, l) => {
      if (!l) {
        for (const z of [-1.5, 1.5]) mb.use(0xa89078, M.PLAIN).cyl(-2.95, -1.1, z, 0.055, 3, 3, { cap: false });
        mb.use(0x7a5a44, M.PLAIN).cyl(0, -0.9, 0, 0.08, 2.7, 3, { r1: 0.05, cap: false });
        mb.use(0x8a6fb0, M.PLAIN).cyl(-1.2, 1.28, 0.5, 0.03, 0.36, 3, { r1: 0.12, cap: false });
      }
      const n = l ? 1 : 2;
      for (let i = 0; i < n; i++)
        lump(mb, -3 + ((i + 0.5) * 6) / n, 1.88, 0, 3.6 / n + 0.2, 0.32, 1.8, {
          seg: l ? 4 : 5,
          rings: l ? 2 : 3,
          low: 0x5f9f56,
          top: 0x9ccf6c,
        });
    },
    { tint: [0xffffff, 0xf0fae4, 0xf6f8e0] },
  ),
  cty_fruit: P(
    (mb, l) => {
      mb.use(WD, M.WOOD).cyl(0, -0.4, 0, 0.13, 1.5, l ? 3 : 4, { r1: 0.09, cap: false });
      lump(mb, 0, 1.85, 0, 1.45, 1.15, 1.45, { seg: l ? 4 : 6, rings: l ? 3 : 4, low: 0x4f955a, top: 0x8cc66e });
      if (!l)
        for (let i = 0; i < 3; i++) {
          const a = i * 2.4,
            y = 1.4 + (i % 3) * 0.32,
            k = Math.sqrt(Math.max(0.1, 1 - ((y - 1.85) / 1.15) ** 2)) * 1.38;
          mb.use(0xf6a53c, M.PLAIN).sphere(Math.cos(a) * k, y, Math.sin(a) * k, 0.14, 4, 2);
        }
    },
    { tint: [0xffffff, 0xf2fae6, 0xe8f6ea, 0xfff8e0] },
  ),
  /** Two rows of six panels, tilted to +z. */
  cty_solar: P((mb, l) => {
    const c = Math.cos(0.36),
      s = Math.sin(0.36),
      H = (z) => 1.45 - (z * s) / c;
    mb.push().translate(0, 1.45, 0).rotateX(0.36);
    mb.use(0x46699c, M.SOLAR).box(-6.1, -0.03, -2.1, 6.1, 0.03, 2.1, l ? 'Yy' : 'Y');
    if (!l) {
      mb.use(0xc9d2d8, M.PLAIN).box(-6.1, -0.03, -2.1, 6.1, 0.03, 2.1, 'xXyzZ');
      mb.use(0xe3e8ea, M.PLAIN);
      for (let i = 1; i < 12; i++)
        mb.box(-6.1 + i * 1.0167 - 0.02, 0.03, -2.08, -6.1 + i * 1.0167 + 0.02, 0.055, 2.08, 'xXYzZ');
      for (const z of [-1.3, 1.3]) mb.use(0x9fa8b2, M.PLAIN).box(-6, -0.15, z - 0.05, 6, -0.03, z + 0.05, 'xXyzZ');
    }
    mb.pop();
    for (const x of l ? [-5, 5] : [-5, -1.7, 1.7, 5])
      for (const z of [-1.25, 1.25]) bar(mb, 0x9fa8b2, [x, -1.4, z], [x, H(z) - 0.12, z], 0.09, 0.09, false);
  }),
  cty_inverter: P((mb, l) => {
    box(mb, CO, 0, -0.6, 0, 3, 0.75, 2, 'xXYzZ', M.CONCRETE);
    box(mb, 0xe6ebe8, 0, 0.15, 0, 2.6, 2.1, 1.6, 'xXYzZ', M.METAL_PANEL);
    if (!l) {
      box(mb, 0xc3ccd2, -0.6, 0.4, 0.83, 0.9, 1.6, 0.06, 'xXYyZ', M.LOUVER ? M.PLAIN : M.PLAIN);
      box(mb, 0xf6d24a, 0.65, 1.3, 0.83, 0.34, 0.34, 0.06, 'xXYyZ');
    }
  }),
  cty_compost: small((mb) => {
    for (const [x, z, w, d] of [
      [0, -1.9, 5, 0.2],
      [-2.4, 0, 0.2, 3.7],
      [2.4, 0, 0.2, 3.7],
    ])
      box(mb, CO, x, G0 - 0.2, z, w - (d > 1 ? 0 : 0.02), 1.3, d, 'xXYzZ', M.CONCRETE);
    lump(mb, 0, 0.1, -0.2, 2.1, 1.05, 1.5, { seg: 9, rings: 5, rough: 0.1, low: 0x8a6f56, top: 0xa88a68, mat: M.SOIL });
  }),
  cty_crates: small((mb) => {
    for (let i = 0; i < 9; i++) {
      const x = -0.8 + (i % 3) * 0.8,
        y = i < 3 ? 0 : i < 6 ? 0.31 : 0.62;
      if (i > 6) continue;
      box(
        mb,
        [0xf2b33c, 0x5f9fd8, 0xf2b33c, 0x7fbf8f][i % 4],
        x,
        y + (i < 3 ? G0 : 0),
        i % 2 ? 0.03 : 0,
        0.68,
        0.3 - (i < 3 ? G0 : 0),
        0.5,
        'xXYzZ',
      );
    }
    mb.use(0x8cc66e, M.LEAVES);
    for (let i = 0; i < 3; i++) mb.sphere(-0.95 + i * 0.4, 0.7, 0.02, 0.17, 6, 4);
  }),
  cty_met: small((mb) => {
    for (const x of [-0.3, 0.3]) for (const z of [-0.25, 0.25]) bar(mb, 0xf4f4ee, [x, G0 - 0.2, z], [x, 1.05, z], 0.06);
    box(mb, 0xf6f6f0, 0, 1.05, 0, 0.8, 0.6, 0.66, 'xXYyzZ');
    for (let i = 0; i < 4; i++) box(mb, 0xd8dcd8, 0, 1.13 + i * 0.13, 0.35, 0.7, 0.04, 0.05, 'xXYyZ');
    post(mb, 0xc9d2d8, 1.1, 0.8, 0.04, 2.9, 5);
    box(mb, 0x5f6f88, 1.1, 2.86, 0.8, 0.7, 0.05, 0.05, 'xXYyzZ');
    mb.use(0xc9d2d8, M.PLAIN).cyl(-1.1, G0, 0.7, 0.14, 0.75, 9);
  }),
  cty_silo: P((mb, l) => {
    for (const x of [-2.4, 1.2]) {
      mb.use(0xd9dfe2, M.CORRUGATED).cyl(x, -0.8, 0, 1.6, 6.4, l ? 8 : 18, { cap: false });
      mb.use(0xb9c4cc, M.PLAIN).cyl(x, 5.6, 0, 1.75, 1.3, l ? 8 : 18, { r1: 0.2, capBottom: true });
    }
    box(mb, 0x8fae9c, 3.6, -0.8, 0, 1.4, 3.4, 2, 'xXYzZ', M.CORRUGATED);
    if (!l) {
      bar(mb, 0x8b99a8, [3.6, 2.6, 0.4], [1.3, 6.95, 0.2], 0.24);
      bar(mb, 0x8b99a8, [-2.4, 6.95, 0.3], [1.2, 6.95, 0.3], 0.2);
    }
  }),
  cty_waterhut: P((mb, l) => {
    box(mb, CO, 0, -0.8, 0, 3, 1.0, 3, 'xXYzZ', M.CONCRETE);
    box(mb, 0xe3e6e2, 0, 0.2, 0, 2.3, 2.2, 2.3, 'xXzZ', M.PLASTER);
    gableRoof(
      mb,
      -1.15,
      -1.15,
      1.15,
      1.15,
      2.4,
      0.6,
      { over: 0.3, th: 0.1, hex: 0x5f7f9f, mat: M.ROOF_METAL, gable: 0xe3e6e2, ridge: false },
      l,
    );
    if (!l) box(mb, 0x6f8f9f, 0, 0.22, 1.18, 0.9, 1.8, 0.08, 'xXYZ');
  }),
  // ------------------------------------------------------------------------------------------------------ forest
  cty_logs: P((mb, l) => {
    const n = l ? 5 : 9,
      R = 0.24,
      rows = l ? [1] : [4, 3, 2];
    if (l) {
      mb.use(0xa87f58, M.WOOD).box(-3, -1.3, -0.95, 3, 1.15, 0.95, 'xXYzZ');
      return;
    }
    let y = R;
    for (const c of rows) {
      for (let i = 0; i < c; i++) {
        const z = (i - (c - 1) / 2) * 0.49,
          x = ((i * 7 + c) % 3) * 0.12 - 0.12;
        mb.push()
          .translate(x - 3, y, z)
          .rotateZ(-Math.PI / 2);
        mb.use(i % 2 ? 0xa07a56 : 0x96704e, M.WOOD).cyl(0, 0, 0, R, 6, n, { cap: false });
        mb.use(0xe6c594, M.PLAIN).cyl(0, 6, 0, R, 0.012, n);
        mb.pop();
        mb.push()
          .translate(x - 2.99, y, z)
          .rotateZ(Math.PI / 2);
        mb.use(0xe6c594, M.PLAIN).cyl(0, 0, 0, R, 0.012, n);
        mb.pop();
      }
      y += 0.42;
    }
    for (const x of [-2.1, 2.1]) {
      for (const z of [-1.02, 1.02]) post(mb, WD, x, z, 0.06, 1.5, 5, -1.2);
      mb.use(WD, M.WOOD).box(x - 0.1, -2.3, -0.9, x + 0.1, 0.01, 0.9, 'xXzZ');
    }
  }),
  cty_stumps: small((mb) => {
    mb.use(0x8f6a4a, M.WOOD).cyl(0, -0.6, 0, 0.34, 1, 10, { r1: 0.27, cap: false });
    mb.use(0xe6c594, M.PLAIN).cyl(0, 0.4, 0, 0.27, 0.015, 10);
    for (const a of [0.4, 2.6, 4.5])
      bar(
        mb,
        0x8f6a4a,
        [Math.cos(a) * 0.24, 0.12, Math.sin(a) * 0.24],
        [Math.cos(a) * 0.62, -0.16, Math.sin(a) * 0.62],
        0.13,
      );
  }),
  /** Sign post of the hiking trails. */
  cty_sign: small((mb) => {
    bar(mb, WD, [0, -0.7, 0], [0, 2.1, 0], 0.13, 0.13, true, M.WOOD);
    for (const [y, s] of [
      [1.62, 1],
      [1.28, -1],
    ]) {
      mb.use(0xd3ae82, M.WOOD);
      const X = s * 0.82,
        z = 0.075;
      mb.box(Math.min(0, s * 0.62), y, z, Math.max(0, s * 0.62), y + 0.24, z + 0.05, s > 0 ? 'xYyzZ' : 'XYyzZ');
      const p = [
        [s * 0.62, y],
        [X, y + 0.12],
        [s * 0.62, y + 0.24],
      ];
      const T = s > 0 ? p : [p[0], p[2], p[1]];
      mb.tri(...T.map(([x, q]) => [x, q, z + 0.05]));
      mb.tri(
        ...T.slice()
          .reverse()
          .map(([x, q]) => [x, q, z]),
      );
      for (let i = 0; i < 2; i++) {
        const a = p[i],
          b = p[i + 1];
        const q = [
          [a[0], a[1], z],
          [b[0], b[1], z],
          [b[0], b[1], z + 0.05],
          [a[0], a[1], z + 0.05],
        ];
        s > 0 ? mb.quad(q[3], q[0], q[1], q[2]) : mb.quad(q[2], q[1], q[0], q[3]);
      }
      for (let i = 0; i < 4; i++)
        mb.use(0x5b4636, M.PLAIN).box(
          s * 0.3 + (i - 1.5) * 0.12 - 0.04,
          y + 0.07,
          z + 0.05,
          s * 0.3 + (i - 1.5) * 0.12 + 0.04,
          y + 0.17,
          z + 0.072,
          'xXYyZ',
        );
    }
  }),
  cty_bench: small((mb) => {
    box(mb, 0xc79a6c, 0, 0.4, 0, 1.8, 0.08, 0.44, 'xXYyzZ', M.WOOD);
    for (const x of [-0.65, 0.65]) box(mb, 0x9aa0a0, x, -0.8, 0, 0.16, 1.2, 0.36, 'xXzZ', M.STONE);
  }),
  /** Rest hut: four posts, hipped roof, benches round a table. */
  cty_hut: P((mb, l) => {
    mb.use(0xc9c5b8, M.STONE).box(-2.3, -1.75, -2.3, 2.3, 0.02, 2.3, 'xXYzZ');
    for (const x of [-1.8, 1.8])
      for (const z of [-1.8, 1.8]) bar(mb, WD, [x, 0, z], [x, 2.4, z], 0.18, 0.18, false, M.WOOD);
    const e = 2.6,
      y = 2.35,
      r = 3.7;
    mb.use(0x6f8a78, M.ROOF_SHINGLE);
    const c = [
      [-e, e],
      [e, e],
      [e, -e],
      [-e, -e],
    ];
    for (let i = 0; i < 4; i++) {
      const a = c[i],
        b = c[(i + 1) % 4];
      mb.use(0x6f8a78, M.ROOF_SHINGLE).tri([a[0], y, a[1]], [b[0], y, b[1]], [0, r, 0]);
    }
    mb.use(0xc79a6c, M.WOOD).quad([-e, y - 0.02, -e], [e, y - 0.02, -e], [e, y - 0.02, e], [-e, y - 0.02, e]);
    if (l) return;
    box(mb, W, 0, 0.7, 0, 1.1, 0.07, 1.1, 'xXYyzZ', M.WOOD);
    box(mb, WD, 0, 0.02, 0, 0.2, 0.68, 0.2, 'xXzZ', M.WOOD);
    for (const s of [-1, 1]) {
      box(mb, W, 0, 0.42, s * 1.25, 2.6, 0.07, 0.36, 'xXYyzZ', M.WOOD);
      for (const x of [-1, 1]) box(mb, WD, x, 0.02, s * 1.25, 0.1, 0.4, 0.3, 'xXzZ', M.WOOD);
    }
  }),
  /** View deck on posts with railing, bench, telescope and board. */
  cty_view: P((mb, l) => {
    mb.use(0xc79a6c, M.WOOD).box(-4.4, -0.22, -2.8, 4.4, 0, 2.8, 'xXYyzZ');
    for (const x of [-4, 0, 4])
      for (const z of [-2.4, 2.4]) bar(mb, WD, [x, -4.6, z], [x, -0.22, z], 0.22, 0.22, false, M.WOOD);
    const R = [
      [-4.3, -0.9],
      [-4.3, 2.7],
      [4.3, 2.7],
      [4.3, -2.7],
      [-2.2, -2.7],
    ];
    for (let i = 1; i < R.length; i++) {
      const a = R[i - 1],
        b = R[i],
        L = Math.hypot(b[0] - a[0], b[1] - a[1]),
        n = Math.round(L / 1.7);
      bar(mb, WD, [a[0], 1.08, a[1]], [b[0], 1.08, b[1]], 0.09, 0.07, true, M.WOOD);
      if (l) continue;
      bar(mb, WD, [a[0], 0.55, a[1]], [b[0], 0.55, b[1]], 0.06, 0.06, true, M.WOOD);
      for (let k = i === 1 ? 0 : 1; k <= n; k++)
        bar(
          mb,
          WD,
          [a[0] + ((b[0] - a[0]) * k) / n, 0, a[1] + ((b[1] - a[1]) * k) / n],
          [a[0] + ((b[0] - a[0]) * k) / n, 1.04, a[1] + ((b[1] - a[1]) * k) / n],
          0.08,
          0.08,
          false,
          M.WOOD,
        );
    }
    for (let i = 0; i < 8; i++)
      box(mb, 0xb98a5e, -3.35, -0.32 - i * 0.17 * 1.0, -2.95 - i * 0.3, 1.8, 0.12, 0.3, 'xXYyzZ', M.WOOD);
    if (l) return;
    box(mb, W, 0, 0.42, -1.6, 2.2, 0.07, 0.4, 'xXYyzZ', M.WOOD);
    for (const x of [-0.8, 0.8]) box(mb, WD, x, 0, -1.6, 0.1, 0.42, 0.34, 'xXzZ', M.WOOD);
    post(mb, 0x5f7a9a, 2.4, 1.9, 0.07, 1.15, 8, 0);
    mb.push()
      .translate(2.4, 1.28, 1.65)
      .rotateX(Math.PI / 2 - 0.1);
    mb.use(0x7f93a8, M.PLAIN)
      .cyl(-0.08, 0, 0, 0.08, 0.55, 8, { capBottom: true })
      .cyl(0.08, 0, 0, 0.08, 0.55, 8, { capBottom: true });
    mb.pop();
    at(mb, -2.4, 0, 2.1, 0, () => {
      for (const x of [-0.7, 0.7]) box(mb, WD, x, 0, 0, 0.09, 0.95, 0.09, 'xXzZ', M.WOOD);
      mb.push().translate(0, 0.98, 0).rotateX(-0.6);
      mb.use(0xf2efe2, M.PLAIN).box(-0.85, 0, -0.3, 0.85, 0.05, 0.3, 'xXYyzZ');
      mb.use(0x7fb2d8, M.PLAIN).box(-0.75, 0.05, -0.22, 0.75, 0.072, 0.02, 'xXYzZ');
      mb.pop();
    });
  }),
  /** Red and white mast with dishes, 46 m, and its hut. */
  cty_mast: {
    cast: true,
    build(mb, lod) {
      const R = 0xe5522f,
        WH = 0xfafaf5,
        b = 2.3,
        half = (y) => (y < 30 ? b - (b - 0.75) * (y / 30) : 0.75);
      if (lod === 2) {
        for (let i = 0; i < 4; i++)
          box(
            mb,
            i % 2 ? WH : R,
            0,
            i * 9.5 - (i ? 0 : 3),
            0,
            2 * half(i * 9.5 + 5),
            9.5 + (i ? 0 : 3),
            2 * half(i * 9.5 + 5),
            'xXzZ',
            M.LATTICE,
          );
        box(mb, WH, 0, 38, 0, 0.5, 9, 0.5, 'xXzZ');
        return;
      }
      for (let i = 0; i < 4; i++) {
        if (lod) {
          box(
            mb,
            i % 2 ? WH : R,
            0,
            i * 9.5 - (i ? 0 : 3),
            0,
            2 * half(i * 9.5 + 5),
            9.5 + (i ? 0 : 3),
            2 * half(i * 9.5 + 5),
            'xXzZ',
            M.LATTICE,
          );
          for (const x of [-1, 1])
            for (const z of [-1, 1])
              bar(
                mb,
                i % 2 ? WH : R,
                [x * half(i * 9.5), i * 9.5 + 0.04 * i, z * half(i * 9.5)],
                [x * half(i * 9.5 + 9.5), i * 9.5 + 9.5, z * half(i * 9.5 + 9.5)],
                0.3,
                0.3,
                false,
              );
          continue;
        }
        const n = 3,
          S = Array.from({ length: n + 1 }, (_, k) => {
            const y = i * 9.5 + (i && !k ? 0.04 : 0) + (9.5 * k) / n;
            return [y, half(y)];
          });
        lattice(mb, S, lod, i % 2 ? WH : R, lod ? 0.3 : 0.18, 0.1);
      }
      if (!lod)
        for (const x of [-1, 1]) for (const z of [-1, 1]) mb.use(CO, M.CONCRETE).cyl(x * b, -3.8, z * b, 0.5, 4.1, 8);
      post(mb, WH, 0, 0, 0.3, 46.5, lod ? 4 : 8, 37.9, 0.12);
      mb.use(0xff5a4a, M.EMISSIVE, 160).sphere(0, 46.7, 0, 0.3, 7, 5);
      for (const [y, a] of lod
        ? [[26, 0.4]]
        : [
            [24, 0.4],
            [28.5, 2.3],
            [31.5, 4.2],
            [34, 0.9],
          ]) {
        mb.push()
          .translate(0, y, 0)
          .rotateY(a)
          .translate(0, 0, half(y) + 0.4)
          .rotateX(Math.PI / 2);
        mb.use(0xf4f4f0, M.PLAIN).cyl(0, 0, 0, 0.25, 0.55, lod ? 7 : 14, { r1: 1.0, capBottom: true });
        mb.pop();
      }
      if (!lod) {
        box(mb, 0xe6e4dc, 0, -3.7, 0, 2.6, 6.2, 2.6, 'xXYzZ', M.PLASTER);
        for (const y of [19, 28.5]) box(mb, 0xc3ccd2, 0, y, 0, half(y) * 2 + 1.4, 0.12, half(y) * 2 + 1.4, 'xXYyzZ');
      }
    },
  },
  /** Station of the ropeway: open hall with the big wheel, cable leaves to +z (attachment 9 m before the middle, 5.6 m up). */
  cty_ropestn: {
    cast: true,
    build(mb, l) {
      mb.use(CO, M.CONCRETE).box(-7, -11, -10.5, 7, 0.05, 10.5, 'xXYzZ');
      box(mb, 0xf0ece2, 0, 0.05, -6, 12, 7, 8, 'xXzZ', M.PLASTER);
      mb.use(0xb5614c, M.ROOF_METAL).quad([-7.2, 7.9, 10.6], [7.2, 7.9, 10.6], [7.2, 7.2, -10.6], [-7.2, 7.2, -10.6]);
      mb.quad([-7.2, 7.0, -10.6], [7.2, 7.0, -10.6], [7.2, 7.7, 10.6], [-7.2, 7.7, 10.6]);
      if (l === 2) return;
      for (const x of [-6.6, 6.6]) for (const z of [2, 9.8]) bar(mb, 0xe9ecec, [x, 0, z], [x, 7.5, z], 0.4, 0.4, false);
      for (const [z, y, s] of [
        [10.6, 7.7, 1],
        [-10.6, 7.0, -1],
      ])
        s > 0
          ? mb.quad([-7.2, y, z], [7.2, y, z], [7.2, y + 0.2, z], [-7.2, y + 0.2, z])
          : mb.quad([7.2, y, z], [-7.2, y, z], [-7.2, y + 0.2, z], [7.2, y + 0.2, z]);
      mb.use(0x8b99a8, M.PLAIN).cyl(0, 5.45, 5.5, 2.4, 0.3, l ? 9 : 24, { capBottom: true });
      post(mb, 0x8b99a8, 0, 5.5, 0.35, 7.4, l ? 5 : 10, 5.75);
      if (l) return;
      for (const x of [-3.4, 0, 3.4]) {
        box(mb, 0x8fc0dc, x, 2, -1.94, 2.2, 1.6, 0.1, 'xXYyZ', M.GLASS);
      }
      for (const s of [-1, 1]) bar(mb, 0x6f8f9f, [s * 6.6, 1.1, 2.3], [s * 6.6, 1.1, 9.5], 0.08);
      box(mb, 0x3f78b0, 0, 5.4, -1.92, 7, 1.0, 0.12, 'xXYyZ');
      box(mb, 0xf6f4ea, 0, 5.65, -1.85, 6, 0.5, 0.05, 'xXYyZ');
    },
  },
  cty_ropetower: {
    cast: true,
    build(mb, l) {
      const c = 0xc9d2d8;
      if (l === 2) {
        box(mb, c, 0, -4, 0, 0.8, 19, 0.8, 'xXzZ');
        return;
      }
      mb.use(c, M.PLAIN).cyl(0, -4, 0, 0.75, 18.9, l ? 5 : 14, { r1: 0.42 });
      bar(mb, c, [-2.8, 14.9, 0], [2.8, 14.9, 0], 0.4, 0.4);
      for (const x of [-2.4, 2.4]) {
        bar(mb, 0x6f7f92, [x, 14.42, -1.3], [x, 14.42, 1.3], 0.16, 0.2);
        if (!l)
          for (let i = 0; i < 5; i++) {
            mb.push()
              .translate(x - 0.15, 14.34, -1.1 + i * 0.55)
              .rotateZ(-Math.PI / 2);
            mb.use(0x4c5566, M.PLAIN).cyl(0, 0, 0, 0.2, 0.3, 9, { capBottom: true });
            mb.pop();
          }
      }
      if (!l) {
        mb.use(CO, M.CONCRETE).cyl(0, -4, 0, 1.5, 4.3, 14);
        for (let y = 1; y < 14.5; y += 0.45) box(mb, 0x8b99a8, 0, y, 0.62 - y * 0.012, 0.42, 0.04, 0.4, 'xXYyZ');
      }
    },
  },
  /** Cabin hanging from the cable: origin at the cable. */
  cty_cabin: {
    cast: true,
    tint: [0xe5522f, 0x3f86d6, 0xf6c53c, 0x52b06a],
    build(mb, l) {
      if (l < 2) bar(mb, 0x8b99a8, [0, 0.1, 0], [0, -1.9, 0], 0.12, 0.12);
      mb.use(0xffffff, M.PLAIN).box(-1.1, -4.1, -1, 1.1, -3.3, 1, 'xXyzZ');
      mb.use(0xb5d8f2, M.GLASS).box(-1.04, -3.3, -0.94, 1.04, -2.15, 0.94, 'xXzZ');
      mb.use(0xffffff, M.PLAIN).box(-1.12, -2.15, -1.02, 1.12, -1.9, 1.02, 'xXYyzZ');
      if (!l)
        for (const x of [-1.05, 1.05])
          for (const z of [-0.95, 0.95]) box(mb, 0xf4f4f0, x, -3.3, z, 0.1, 1.15, 0.1, 'xXzZ');
    },
  },
  // ------------------------------------------------------------------------------------------------------ quarry
  cty_crusher: {
    cast: true,
    build(mb, l) {
      const c = 0x9fb4c0,
        y = 0xf2b33c;
      box(mb, c, -8, 0, 0, 6, 9, 6, 'xXYzZ', M.CORRUGATED);
      box(mb, c, 3, 3.2, 0, 7, 6, 6, 'xXYyzZ', M.CORRUGATED);
      bar(mb, y, [6.4, 5.2, -1.4], [12.6, 1.6, -1.4], 1.1, 0.7);
      if (l === 2) return;
      bar(mb, y, [-5.2, 7.2, 0], [0, 8.4, 0], 1.3, 0.9);
      bar(mb, y, [3, 3.9, 2.9], [3, 1.2, 7.6], 1.1, 0.7);
      for (const x of [0.2, 5.8]) for (const z of [-2.5, 2.5]) box(mb, 0x8b99a8, x, 0, z, 0.4, 3.2, 0.4, 'xXzZ');
      box(mb, 0xd8d2c4, -8, 9, 0, 6.5, 0.4, 6.5, 'xXYyzZ', M.ROOF_METAL);
      box(mb, 0xd8d2c4, 3, 9.2, 0, 7.5, 0.4, 6.5, 'xXYyzZ', M.ROOF_METAL);
      box(mb, 0xe6e4dc, -1.5, 0, 6, 4, 2.6, 2.4, 'xXYzZ', M.METAL_PANEL);
      if (!l) {
        for (let i = 0; i < 3; i++) box(mb, 0x8fc0dc, -2.6 + i * 1.15, 1.1, 7.24, 0.8, 0.8, 0.06, 'xXYyZ', M.GLASS);
        bar(mb, 0x8b99a8, [11.4, 0, -2.1], [11.4, 1.9, -2.1], 0.2);
        bar(mb, 0x8b99a8, [11.4, 0, -0.7], [11.4, 1.9, -0.7], 0.2);
      }
    },
  },
  cty_cone: {
    cast: true,
    tint: [0xffffff, 0xf2ece0, 0xe6e8ea],
    build(mb, l) {
      mb.use(0xd6cfc0, M.GRAVEL).cyl(0, -0.3, 0, 7.4, 4.6, l === 2 ? 6 : l ? 9 : 22, { r1: 0.35 });
    },
  },
  cty_dozer: P((mb, l) => {
    for (const x of [-1, 1]) {
      box(mb, 0x4c5566, x, 0.02, 0, 0.5, 0.85, 3.2, 'xXYyzZ');
      if (!l)
        for (let i = 0; i < 5; i++) {
          mb.push()
            .translate(x + (x > 0 ? 0.25 : -0.31), 0.42, -1.2 + i * 0.6)
            .rotateZ(-Math.PI / 2);
          mb.use(0x7f8896, M.PLAIN).cyl(0, 0, 0, 0.22, 0.06, 9, { capBottom: true });
          mb.pop();
        }
    }
    box(mb, 0xf2b33c, 0, 0.55, 0.45, 1.42, 0.95, 2.1);
    box(mb, 0xf2b33c, 0, 0.55, -1.05, 1.42, 0.7, 0.86, 'xXYyz');
    box(mb, 0xb5d8f2, 0, 1.5, -0.55, 1.3, 0.95, 1.2, 'xXzZ', M.GLASS);
    box(mb, 0xf2b33c, 0, 2.45, -0.55, 1.5, 0.14, 1.4, 'xXYyzZ');
    mb.push().translate(0, 0.12, 2.1).rotateX(-0.12);
    mb.use(0xd9a030, M.PLAIN).box(-1.5, 0, -0.1, 1.5, 1.05, 0.1, 'xXYyzZ');
    mb.pop();
    for (const s of [-1.36, 1.36]) bar(mb, 0xd9a030, [s, 0.5, -0.4], [s, 0.5, 2.02], 0.16, 0.22);
  }),
};
function tractor(mb, l) {
  const n = l ? 7 : 18,
    c = 0xe8502f;
  for (const x of [-0.72, 0.72]) {
    wheel(mb, x, 0.68, -0.85, 0.7, 0.34, n);
    wheel(mb, x * 0.92, 0.42, 1.05, 0.44, 0.26, n);
  }
  box(mb, c, 0, 0.7, 0.75, 0.72, 0.72, 1.6, 'xXYyZ');
  box(mb, 0x4c5566, 0, 0.45, 0.2, 0.5, 0.3, 2.4, 'xXyzZ');
  box(mb, c, 0, 0.7, -0.7, 0.96, 0.5, 1.3, 'xXYyzZ');
  if (l) {
    box(mb, 0xb5d8f2, 0, 1.2, -0.62, 1.1, 1.0, 1.1, 'xXzZ', M.GLASS);
    box(mb, c, 0, 2.2, -0.62, 1.3, 0.12, 1.4, 'xXYyzZ');
    return;
  }
  for (const x of [-0.56, 0.56]) for (const z of [-1.2, -0.02]) box(mb, 0x3f4a5c, x, 1.18, z, 0.07, 1.02, 0.07, 'xXzZ');
  box(mb, 0xc2dff0, 0, 1.22, -0.61, 1.02, 0.94, 1.08, 'xXzZ', M.GLASS);
  box(mb, c, 0, 2.2, -0.62, 1.34, 0.12, 1.46, 'xXYyzZ');
  post(mb, 0x4c5566, 0.24, 1.1, 0.035, 1.95, 6, 1.4);
  for (const x of [-0.25, 0.25]) box(mb, 0xfff0cc, x, 1.1, 1.57, 0.16, 0.14, 0.06, 'xXYyZ', M.EMISSIVE);
  box(mb, 0x8b99a8, 0, 0.32, -1.75, 1.7, 0.42, 0.62, 'xXYyzZ');
  bar(mb, 0x4c5566, [0, 0.72, -1.3], [0, 0.72, -1.6], 0.12);
}
