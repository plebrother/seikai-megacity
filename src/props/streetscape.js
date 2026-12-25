// Props of the streets with a character: market stalls and their canopies, food carts, stands, stools and crates of bar alleys, lanterns, clocks, sculptures, tree tubs, buffer stops.
// Origin on the ground (hanging ones: at the hook), front +z. Feet reach 0.12 to 0.25 m into the ground so that nothing floats on a slope.
import { M } from '../../core/matids.js';
import { beam } from './street.kit.js';

const WOOD = 0xb98a5e,
  DARK = 0x4a5266,
  STEEL = 0x9fabb8,
  PALE = 0xf4f1ea,
  INK = 0x3f4a66,
  STONE = 0xcfd2d0,
  GREEN = 0x6fb45c,
  { PI, sin, cos } = Math;
const mixc = (a, b, t) => {
  let o = 0;
  for (const s of [16, 8, 0]) o |= Math.round(((a >> s) & 255) * (1 - t) + ((b >> s) & 255) * t) << s;
  return o;
};
const both = (mb, f) => {
  for (const a of [0, PI]) {
    mb.push().rotateY(a);
    f(a > 0);
    mb.pop();
  }
};
/** Sloping cloth of stripes between the edge at (z0, y0) and (z1, y1), 3 cm thick, valance in front. */
function cloth(mb, w, z0, y0, z1, y1, c, c2, lod, val = 0.2) {
  const n = lod ? 1 : 6,
    x0 = -w / 2,
    th = 0.03;
  for (let i = 0; i < n; i++) {
    const a = x0 + (w * i) / n,
      b = x0 + (w * (i + 1)) / n;
    mb.use(lod ? mixc(c, c2, 0.35) : i & 1 ? c2 : c);
    mb.quad([a, y1, z1], [b, y1, z1], [b, y0, z0], [a, y0, z0]);
    if (val)
      mb.quad([a, y1 - val * (i & 1 ? 0.75 : 1), z1], [b, y1 - val * (i & 1 ? 0.75 : 1), z1], [b, y1, z1], [a, y1, z1]);
  }
  mb.use(mixc(c, INK, 0.25));
  mb.quad([x0, y0 - th, z0], [-x0, y0 - th, z0], [-x0, y1 - th, z1 - 0.02], [x0, y1 - th, z1 - 0.02]);
  if (val && !lod)
    mb.quad(
      [-x0, y1 - val * 0.75, z1 - 0.02],
      [x0, y1 - val * 0.75, z1 - 0.02],
      [x0, y1 - th, z1 - 0.02],
      [-x0, y1 - th, z1 - 0.02],
    );
  mb.use(c);
  mb.quad([x0, y1 - th, z1], [x0, y1, z1], [x0, y0, z0], [x0, y0 - th, z0]);
  mb.quad([-x0, y0 - th, z0], [-x0, y0, z0], [-x0, y1, z1], [-x0, y1 - th, z1]);
  mb.quad([-x0, y0 - th, z0], [x0, y0 - th, z0], [x0, y0, z0], [-x0, y0, z0]);
}
const canopy = (c, c2 = PALE, tarp = false) => ({
  build(mb, lod) {
    if (lod > 1) return;
    const w = 2.5,
      y0 = tarp ? 2.62 : 2.78,
      y1 = 2.42;
    cloth(mb, w, -0.7, y0, 0.72, y1, c, tarp ? c : c2, lod, tarp ? 0 : 0.2);
    if (lod) return;
    mb.use(STEEL);
    for (const s of [-1, 1]) {
      mb.cbox(s * 1.17, -0.15, -0.64, 0.045, y0 + 0.1, 0.045, 'xXzZ');
      mb.cbox(s * 1.17, -0.15, 0.62, 0.045, y1 + 0.13, 0.045, 'xXzZ');
    }
    mb.use(M.PLAIN ? 0xfff0b8 : 0xfff0b8, M.EMISSIVE, 90).cyl(0, 2.2, 0.1, 0.07, 0.11, 6);
    mb.use(INK).cyl(0, 2.31, 0.1, 0.02, 0.24, 3, { cap: false });
    if (tarp) {
      mb.use(mixc(c, INK, 0.15));
      beam(mb, [-1.2, 2.44, 0.7], [1.2, 2.44, 0.7], 0.04);
    }
  },
});
/** Sloping display on trestles between x0 and x1; fill(mb, x, y, z, w, d, i) puts the goods into each box. */
function table(mb, rng, n, fill, { w = 2.3, hb = 0.9, hf = 0.62, box = 0xd3ae82 } = {}) {
  const z0 = -0.5,
    z1 = 0.5;
  mb.use(WOOD, M.WOOD);
  mb.box(-w / 2, -0.15, z0 + 0.06, w / 2, hf - 0.14, z1 - 0.1, 'xXzZ');
  mb.quad([-w / 2, hf - 0.1, z1], [w / 2, hf - 0.1, z1], [w / 2, hb - 0.1, z0], [-w / 2, hb - 0.1, z0]);
  mb.box(-w / 2, hf - 0.16, z1 - 0.1, w / 2, hf - 0.1, z1, 'Zy');
  mb.quad([-w / 2, hf - 0.16, z1], [-w / 2, hf - 0.1, z1], [-w / 2, hb - 0.1, z0], [-w / 2, hb - 0.16, z0]);
  mb.quad([w / 2, hb - 0.16, z0], [w / 2, hb - 0.1, z0], [w / 2, hf - 0.1, z1], [w / 2, hf - 0.16, z1]);
  mb.quad([w / 2, hb - 0.16, z0], [-w / 2, hb - 0.16, z0], [-w / 2, hb - 0.1, z0], [w / 2, hb - 0.1, z0]);
  const cw = w / n,
    Y = (z) => hf - 0.1 + ((hb - hf) * (z1 - z)) / (z1 - z0);
  for (let j = 0; j < 2; j++)
    for (let i = 0; i < n; i++) {
      const x = -w / 2 + cw * (i + 0.5),
        z = z1 - 0.26 - j * 0.48,
        y = Y(z + 0.21);
      mb.use(box, box === 0xd3ae82 ? M.WOOD : M.PLAIN).cbox(x, y + 0.012, z, cw - 0.05, 0.2, 0.42, 'xXZz');
      fill(mb, x, y + 0.13, z, cw - 0.09, 0.37, i + j * n, rng);
    }
}
const heap = (mb, x, y, z, w, d, c, h = 0.17, m = M.PLAIN) => {
  mb.use(c, m);
  const p = [
      [x - w / 2, y, z + d / 2],
      [x + w / 2, y, z + d / 2],
      [x + w / 2, y, z - d / 2],
      [x - w / 2, y, z - d / 2],
    ],
    q = p.map(([X, , Z]) => [x + (X - x) * 0.45, y + h, z + (Z - z) * 0.45]);
  for (let i = 0; i < 4; i++) {
    const k = (i + 1) % 4;
    mb.quad(p[i], p[k], q[k], q[i]);
  }
  mb.quad(q[0], q[1], q[2], q[3]);
};
const price = (mb, x, y, z) => {
  mb.use(0xfff6d8).box(x - 0.07, y, z, x + 0.07, y + 0.1, z + 0.012, 'zZ');
};
const stall = (fill, o = {}) => ({
  build(mb, lod, rng) {
    if (lod) return;
    table(mb, rng, o.n || 4, fill, o);
    if (o.more) o.more(mb, rng);
  },
});
const FRUIT = [0xe5522f, 0xf2b33c, 0x8cc66e, 0xef8a4a, 0xf2d95c, 0xc8506a, 0x8a5fa8, 0xf4a9a0],
  VEG = [0x7fbf63, 0xe07840, 0x5ba35a, 0xf4f1ea, 0xa5c96a, 0x7a5fa8, 0xd8503c, 0xc9a86a];
/** Wheeled food cart with roof, half curtain, lanterns. */
const yatai = (c, slot, c2 = PALE) => ({
  build(mb, lod) {
    if (lod > 1) return;
    const w = 2.3;
    mb.use(lod ? mixc(WOOD, PALE, 0.2) : WOOD, M.WOOD).box(-w / 2, 0.2, -0.45, w / 2, 0.92, 0.42, 'xXzZy');
    mb.use(mixc(WOOD, PALE, 0.45), M.WOOD).box(-w / 2 - 0.05, 0.92, -0.5, w / 2 + 0.05, 0.98, 0.52, 'xXYzZy');
    cloth(mb, w + 0.3, -0.02, 2.75, 0.74, 2.42, c, c2, lod, 0.22);
    mb.push().rotateY(PI);
    cloth(mb, w + 0.3, 0.02, 2.75, 0.66, 2.42, c, c2, lod, 0.12);
    mb.pop();
    if (lod) {
      mb.use(0xffd9a0, M.EMISSIVE, 40).box(-w / 2, 1.0, -0.2, w / 2, 2.2, -0.2, 'zZ');
      return;
    }
    mb.use(WOOD, M.WOOD);
    for (const x of [-1, 1])
      for (const z of [-0.42, 0.4]) mb.cbox(x * (w / 2 - 0.05), 0.98, z, 0.06, 1.5, 0.06, 'xXzZ');
    mb.use(DARK);
    for (const x of [-0.7, 0.7]) {
      mb.push()
        .translate(x, 0.24, 0.45)
        .rotateX(PI / 2);
      mb.cyl(0, 0, 0, 0.26, 0.05, 10, { capBottom: false });
      mb.pop();
      mb.cbox(x, -0.12, -0.3, 0.08, 0.32, 0.08, 'xXzZ');
    }
    mb.use(STEEL).box(-0.95, 0.98, -0.3, 0.1, 1.08, 0.25, 'xXzZY');
    mb.use(0x5b4a42).box(-0.9, 1.08, -0.25, 0.05, 1.095, 0.2, 'xXzZY');
    for (let i = 0; i < 5; i++)
      for (let j = 0; j < 2; j++)
        mb.use([0xd9853f, 0xe8b05a][(i + j) & 1]).cbox(
          -0.82 + i * 0.19,
          1.095,
          -0.12 + j * 0.2,
          0.13,
          0.06,
          0.14,
          'xXzZY',
        );
    for (let i = 0; i < 3; i++)
      mb.use([0xe5522f, 0xf4f1ea, 0x5b8fd0][i]).cyl(0.4 + i * 0.22, 0.98, 0.1, 0.06, 0.2 + i * 0.03, 6);
    mb.sign('h', slot, 0, 0.6, 0.445, 2.0, 0.5);
    for (const s of [-1, 1]) {
      mb.use(0xe5482f, M.EMISSIVE, 110).cyl(s * 1.02, 1.86, 0.52, 0.1, 0.14, 8, { r1: 0.15, cap: false });
      mb.cyl(s * 1.02, 2.0, 0.52, 0.15, 0.14, 8, { r1: 0.1, cap: false });
      mb.use(INK).cyl(s * 1.02, 2.14, 0.52, 0.08, 0.05, 6);
      mb.cyl(s * 1.02, 2.19, 0.52, 0.012, 0.32, 3, { cap: false });
    }
  },
});
const stand = (slot, C) => ({
  build(mb, lod, rng) {
    if (lod > 1) return;
    const w = 2.3;
    mb.use(0x9a6f4c, M.WOOD).box(-w / 2, 0, -0.55, w / 2, 2.25, -0.5, 'xXYzZ');
    mb.use(0x7a8494, M.ROOF_TILE);
    mb.quad(
      [-w / 2 - 0.12, 2.34, 0.72],
      [w / 2 + 0.12, 2.34, 0.72],
      [w / 2 + 0.12, 2.72, -0.62],
      [-w / 2 - 0.12, 2.72, -0.62],
    );
    mb.use(0x8f6a4a, M.WOOD);
    mb.quad(
      [-w / 2 - 0.12, 2.64, -0.62],
      [w / 2 + 0.12, 2.64, -0.62],
      [w / 2 + 0.12, 2.26, 0.72],
      [-w / 2 - 0.12, 2.26, 0.72],
    );
    mb.box(-w / 2 - 0.12, 2.26, 0.72, w / 2 + 0.12, 2.34, 0.72, 'Z');
    mb.box(-w / 2 - 0.12, 2.64, -0.62, w / 2 + 0.12, 2.72, -0.62, 'z');
    for (const s of [-1, 1]) {
      const x = s * (w / 2 + 0.12),
        a = [x, 2.26, 0.72],
        b = [x, 2.34, 0.72],
        c = [x, 2.72, -0.62],
        d = [x, 2.64, -0.62];
      s > 0 ? mb.quad(a, d, c, b) : mb.quad(d, a, b, c);
    }
    mb.use(WOOD, M.WOOD);
    if (lod) {
      mb.box(-w / 2, 0, -0.5, w / 2, 0.85, 0.4, 'xXYZ');
      return;
    }
    for (const s of [-1, 1]) mb.cbox(s * (w / 2 - 0.04), -0.15, 0.5, 0.08, 2.44, 0.08, 'xXzZ');
    mb.sign('h', slot, 0, 2.02, 0.56, 1.7, 0.42);
    mb.use(0x8f6a4a, M.WOOD).box(-0.92, 1.77, 0.5, 0.92, 2.25, 0.535, 'xXyYzZ');
    table(
      mb,
      rng,
      5,
      (q, x, y, z, W, D, i) => {
        heap(q, x, y, z, W, D, C[(i * 3 + (i >> 2)) % C.length], 0.1);
        if (i % 3 === 0) q.use(C[(i + 2) % C.length]).cyl(x, y + 0.08, z, 0.06, 0.18, 5, { r1: 0.03 });
      },
      { w: 2.1 },
    );
    for (let i = 0; i < 6; i++) {
      const x = -0.9 + i * 0.36;
      mb.use(C[(i * 2 + 1) % C.length]).cbox(x, 1.25, -0.47, 0.24, 0.3, 0.05, 'xXyYZ');
      mb.use(C[(i * 2 + 2) % C.length]).cyl(x, 1.62, -0.42, 0.07, 0.14, 6, { r1: 0.04 });
    }
    mb.use(0xfff0b8, M.EMISSIVE, 90).cyl(0, 2.1, 0.1, 0.06, 0.1, 6);
    mb.use(INK).cyl(0, 2.2, 0.1, 0.012, 0.3, 3, { cap: false });
  },
});
const crate = (mb, x, y, z, c, w = 0.42, d = 0.32, h = 0.28) => {
  mb.use(c).cbox(x, y, z, w, h, d, 'xXzZ');
  mb.use(mixc(c, INK, 0.45));
  mb.quad(
    [x - w / 2, y + h - 0.05, z + d / 2],
    [x + w / 2, y + h - 0.05, z + d / 2],
    [x + w / 2, y + h - 0.05, z - d / 2],
    [x - w / 2, y + h - 0.05, z - d / 2],
  );
};
const bottles = (mb, x, y, z) => {
  for (let i = 0; i < 3; i++)
    for (let j = 0; j < 2; j++)
      mb.use([0x5f8a5a, 0x9a6f4c][(i + j) & 1]).cyl(x - 0.13 + i * 0.13, y + 0.1, z - 0.07 + j * 0.14, 0.035, 0.24, 4, {
        r1: 0.018,
        cap: false,
      });
};
function cat(mb, c, c2, lying) {
  const E = (x, y, z, r, sy, s = 8, k = 5) => mb.sphere(x, y, z, r, s, k, { sy });
  mb.use(c);
  if (lying) {
    mb.push().scale(1, 1, 1.9);
    E(0, 0.1, 0, 0.11, 0.95);
    mb.pop();
    E(0, 0.17, 0.24, 0.075, 0.95);
    for (const s of [-1, 1]) {
      mb.cyl(s * 0.042, 0.225, 0.235, 0.026, 0.05, 3, { r1: 0.002, cap: false });
      mb.use(c2).cbox(s * 0.06, 0, 0.2, 0.045, 0.05, 0.16, 'xXYZ');
      mb.use(c);
    }
    mb.tube(
      [
        [0, 0.07, -0.2],
        [0.1, 0.04, -0.27],
        [0.18, 0.035, -0.18],
        [0.2, 0.035, -0.05],
      ],
      0.022,
      5,
    );
  } else {
    mb.push().scale(1, 1, 1.15);
    E(0, 0.13, -0.03, 0.12, 1.1);
    mb.pop();
    E(0, 0.26, 0.03, 0.085, 1.25);
    E(0, 0.4, 0.07, 0.078, 0.95);
    for (const s of [-1, 1]) {
      mb.cyl(s * 0.045, 0.45, 0.065, 0.028, 0.06, 3, { r1: 0.002, cap: false });
      mb.use(c2).cbox(s * 0.045, -0.02, 0.09, 0.04, 0.2, 0.045, 'xXYZ');
      mb.use(c);
    }
    mb.tube(
      [
        [0, 0.05, -0.13],
        [0.11, 0.035, -0.17],
        [0.17, 0.035, -0.06],
        [0.13, 0.035, 0.05],
      ],
      0.02,
      5,
    );
  }
}
const lamp3 = (mb, c, r, h, y, str = 110) => {
  mb.use(c, M.EMISSIVE, str);
  mb.cyl(0, y, 0, r * 0.62, h * 0.32, 6, { r1: r, cap: false, capBottom: true });
  mb.cyl(0, y + h * 0.32, 0, r, h * 0.36, 6, { cap: false });
  mb.cyl(0, y + h * 0.68, 0, r, h * 0.32, 6, { r1: r * 0.62, cap: false });
  mb.use(INK).cyl(0, y + h, 0, r * 0.64, 0.05, 6);
};
const hang = (c, r, h, wire = 0.22) => ({
  build(mb, lod) {
    if (lod) return;
    lamp3(mb, c, r, h, -wire - h);
    mb.use(INK).cyl(0, -wire + 0.04, 0, 0.012, wire, 3, { cap: false });
  },
  cast: false,
});
const flag = (c, slot) => ({
  build(mb, lod) {
    if (lod) return;
    mb.use(0xe9ecee).cyl(-0.27, 0, 0, 0.018, 2.75, 4);
    mb.box(-0.27, 2.62, -0.01, 0.27, 2.645, 0.01, 'xXyYzZ');
    mb.use(0x7f8b99).cbox(-0.27, -0.12, 0, 0.32, 0.22, 0.32);
    mb.use(c);
    mb.box(-0.24, 0.72, -0.004, 0.26, 2.6, 0.004, 'xXyYzZ');
    both(mb, (b) => mb.sign('v', slot, b ? -0.01 : 0.01, 1.68, 0.016, 0.44, 1.76));
  },
});
const hydr = (C) => ({
  build(mb, lod) {
    if (lod) return;
    mb.use(0x5ba35a, M.LEAVES).sphere(0, 0.02, 0, 0.52, 7, 2, { half: true, sy: 1.25 });
    for (let i = 0; i < 8; i++) {
      const a = i * 2.4,
        t = 0.3 + (i / 8) * 0.95,
        r = 0.47 * sin(t),
        y = 0.02 + 0.6 * cos(t);
      mb.use(C[i % C.length], M.LEAVES).sphere(sin(a) * r, y, cos(a) * r, 0.155, 5, 2, { sy: 0.9 });
    }
  },
});
const face = (mb, r, z) => {
  mb.use(PALE, M.EMISSIVE, 30);
  const n = 16,
    k = mb.nv;
  for (let i = 0; i < n; i++) mb.v(cos((i / n) * 2 * PI) * r, sin((i / n) * 2 * PI) * r, z, 0, 0, 1, 0, 0);
  for (let i = 1; i < n - 1; i++) mb.i3(k, k + i, k + i + 1);
  mb.use(INK);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * 2 * PI;
    mb.push().rotateZ(a);
    mb.box(-0.02 * r * 2, r * (i % 3 ? 0.8 : 0.7), z + 0.022, 0.02 * r * 2, r * 0.92, z + 0.022, 'Z');
    mb.pop();
  }
  for (const [a, l, w] of [
    [-1.05, 0.5, 0.05],
    [0.95, 0.72, 0.035],
  ]) {
    mb.push().rotateZ(a);
    mb.box(-w * r, -0.1 * r, z + 0.024 + w * 0.4, w * r, l * r, z + 0.024 + w * 0.4, 'Z');
    mb.pop();
  }
};
/** Buffer stop at the end of a siding: origin on the rail top in the middle of the track, the train comes from +z. */
const buffer = {
  build(mb, lod) {
    if (lod > 1) return;
    mb.use(0xd8503c);
    for (const s of [-1, 1]) {
      if (!lod) {
        beam(mb, [s * 0.53, -0.1, 0.35], [s * 0.53, 1.0, -0.25], 0.12);
        beam(mb, [s * 0.53, -0.1, -1.1], [s * 0.53, 0.95, -0.3], 0.12);
      } else mb.cbox(s * 0.53, -0.1, -0.3, 0.14, 1.1, 0.7);
    }
    mb.use(PALE).box(-1.15, 0.8, -0.18, 1.15, 1.16, 0.02, 'xXyYzZ');
    if (lod) return;
    mb.use(0xe5482f);
    for (const x of [-0.9, 0, 0.9]) mb.box(x - 0.17, 0.82, 0.045, x + 0.17, 1.14, 0.045, 'Z');
    mb.use(0xe5482f, M.EMISSIVE, 90).cyl(0, 1.16, -0.08, 0.07, 0.16, 7);
  },
};

export const props = {
  ss_stall_fruit: stall((mb, x, y, z, w, d, i) => {
    heap(mb, x, y, z, w, d, FRUIT[i % 8]);
    mb.use(mixc(FRUIT[i % 8], 0xffffff, 0.18));
    mb.sphere(x, y + 0.16, z, 0.085, 5, 3);
    price(mb, x, y + 0.1, z + d / 2 + 0.03);
  }),
  ss_stall_veg: stall((mb, x, y, z, w, d, i) => {
    heap(mb, x, y, z, w, d, VEG[i % 8], 0.15, i % 3 ? M.PLAIN : M.LEAVES);
    if (i % 3 === 0)
      for (let k = 0; k < 3; k++)
        mb.use(0x6fb45c, M.LEAVES).cyl(x - w * 0.25 + k * w * 0.25, y + 0.1, z, 0.05, 0.16, 4, { r1: 0.09 });
    price(mb, x, y + 0.1, z + d / 2 + 0.03);
  }),
  ss_stall_fish: stall(
    (mb, x, y, z, w, d, i) => {
      mb.use(0xe4f2fa);
      mb.quad(
        [x - w / 2, y + 0.05, z + d / 2],
        [x + w / 2, y + 0.05, z + d / 2],
        [x + w / 2, y + 0.05, z - d / 2],
        [x - w / 2, y + 0.05, z - d / 2],
      );
      for (let k = 0; k < 3; k++) {
        const c = [0x8fb0cc, 0xe88a7a, 0xc3cfd8, 0xf2a07a][(i + k) % 4],
          X = x - w * 0.3 + k * w * 0.3;
        mb.use(c);
        const a = [X, y + 0.06, z + d * 0.42],
          b = [X, y + 0.06, z - d * 0.34],
          l = [X - 0.05, y + 0.06, z + 0.04],
          r = [X + 0.05, y + 0.06, z + 0.04],
          t = [X, y + 0.12, z + 0.05];
        mb.tri(a, r, t);
        mb.tri(r, b, t);
        mb.tri(b, l, t);
        mb.tri(l, a, t);
        mb.tri([X - 0.05, y + 0.075, z - d * 0.46], [X, y + 0.075, z - d * 0.3], [X + 0.05, y + 0.075, z - d * 0.46]);
      }
      price(mb, x, y + 0.08, z + d / 2 + 0.03);
    },
    { n: 4, box: 0xf0f4f6 },
  ),
  ss_stall_flower: {
    build(mb, lod) {
      if (lod) return;
      const C = [0xf2a9c0, 0xf7e07a, 0xe5627a, 0xffffff, 0xc9a0e0, 0xf2a35c, 0x9fc0f0];
      mb.use(WOOD, M.WOOD);
      mb.box(-1.15, -0.15, -0.5, 1.15, 0.5, -0.1, 'xXYzZ');
      mb.box(-1.15, -0.15, -0.1, 1.15, 0.22, 0.28, 'xXYZ');
      for (let j = 0; j < 3; j++)
        for (let i = 0; i < 4; i++) {
          const x = -0.87 + i * 0.58,
            z = [-0.3, 0.08, 0.44][j],
            y = [0.5, 0.22, -0.06][j],
            c = C[(i * 3 + j * 2) % 7];
          mb.use([0x9fb4c4, 0xe6dfd2, 0x7f93a8][(i + j) % 3]).cyl(x, y, z, 0.11, 0.26, 5, { r1: 0.15, cap: false });
          mb.use(GREEN, M.LEAVES).cyl(x, y + 0.22, z, 0.08, 0.17, 5, { r1: 0.18, cap: false });
          mb.use(c, M.LEAVES).sphere(x, y + 0.36, z, 0.25, 5, 2, { half: true, sy: 0.75 });
        }
    },
  },
  ss_stall_cloth: {
    build(mb, lod) {
      if (lod) return;
      const C = [0xe5627a, 0x5b8fd0, 0xf4f1ea, 0x6fb48c, 0xf2b33c, 0x8a7fc0, 0x3f5a94, 0xe8a890, 0xc9d6df];
      mb.use(STEEL);
      for (const s of [-1, 1]) {
        mb.cbox(s * 1.08, -0.15, -0.3, 0.04, 1.95, 0.04, 'xXzZ');
        mb.cbox(s * 1.08, -0.05, -0.1, 0.04, 0.05, 0.75);
      }
      mb.box(-1.12, 1.76, -0.32, 1.12, 1.8, -0.28, 'xXyYzZ');
      for (let i = 0; i < 9; i++) {
        const x = -0.92 + i * 0.23;
        mb.use(C[i]);
        mb.box(x - 0.035, 1.02 - (i % 3) * 0.12, -0.52, x + 0.035, 1.7, -0.08, 'xXyzZ');
        mb.quad([x - 0.035, 1.7, -0.08], [x + 0.035, 1.7, -0.08], [x + 0.02, 1.76, -0.29], [x - 0.02, 1.76, -0.29]);
        mb.quad([x + 0.035, 1.7, -0.52], [x - 0.035, 1.7, -0.52], [x - 0.02, 1.76, -0.31], [x + 0.02, 1.76, -0.31]);
      }
      mb.use(WOOD, M.WOOD).box(-1.05, -0.15, 0.06, 1.05, 0.55, 0.5, 'xXYzZ');
      for (let i = 0; i < 6; i++)
        for (let k = 0; k < 3; k++)
          mb.use(C[(i * 2 + k * 5) % 9]).cbox(
            -0.88 + i * 0.35,
            0.55 + k * 0.05,
            0.28,
            0.28,
            0.05,
            0.34,
            k < 2 ? 'xXzZ' : 'xXzZY',
          );
    },
  },
  ss_stall_house: stall((mb, x, y, z, w, d, i) => {
    const C = [0x5b8fd0, 0xf4f1ea, 0xe5522f, 0x6fb48c, 0xf2d95c];
    for (let k = 0; k < 2; k++)
      mb.use(C[(i + k * 2) % 5]).cbox(
        x - w * 0.24 + k * w * 0.48,
        y - 0.1,
        z + (k ? 0.08 : -0.06),
        0.17,
        0.24 + ((i + k) % 3) * 0.06,
        0.15,
        'xXYZ',
      );
    price(mb, x, y + 0.08, z + d / 2 + 0.03);
  }),
  ss_canopy_red: canopy(0xe5522f),
  ss_canopy_blue: canopy(0x4f8fd0),
  ss_canopy_green: canopy(0x4fa27c),
  ss_canopy_yellow: canopy(0xf2b33c),
  ss_canopy_tarp: canopy(0x4a86cc, 0x4a86cc, true),
  ss_yatai_red: yatai(0xe5482f, 47),
  ss_yatai_blue: yatai(0x3f6fb4, 40),
  ss_yatai_yellow: yatai(0xf2b33c, 55, 0xe5522f),
  ss_yatai_pink: yatai(0xf08aa8, 48),
  ss_souvenir_a: stand(98, [0xe5522f, 0xf2d9a0, 0x5b8fd0, 0xf4f1ea, 0x6fb48c, 0xf2b33c]),
  ss_souvenir_b: stand(104, [0xf2a9c0, 0x8a7fc0, 0xf4f1ea, 0xe5627a, 0x4fa27c, 0xd3ae82]),
  ss_trolley: {
    build(mb, lod) {
      if (lod) return;
      mb.use(0x5b8fd0).box(-0.35, 0.16, -0.55, 0.35, 0.21, 0.5, 'xXyYzZ');
      mb.use(STEEL);
      for (const s of [-1, 1]) mb.cbox(s * 0.31, 0.21, -0.53, 0.035, 0.76, 0.035, 'xXzZ');
      mb.box(-0.33, 0.93, -0.55, 0.33, 0.97, -0.51, 'xXyYzZ');
      mb.use(DARK);
      for (const x of [-0.28, 0.28])
        for (const z of [-0.42, 0.38]) {
          mb.push()
            .translate(x - 0.025, 0.08, z)
            .rotateZ(-PI / 2);
          mb.cyl(0, 0, 0, 0.085, 0.05, 6, { capBottom: true });
          mb.pop();
        }
      for (const [x, y, z, w, h, d, c] of [
        [-0.02, 0.21, -0.2, 0.6, 0.32, 0.5, 0xd3ae82],
        [0.02, 0.21, 0.27, 0.56, 0.24, 0.36, 0xc79a6c],
        [0, 0.53, -0.18, 0.5, 0.3, 0.42, 0xe6d2ae],
      ])
        mb.use(c).cbox(x, y, z, w, h, d, 'xXzZY');
    },
  },
  ss_pot: {
    build(mb, lod) {
      if (lod) return;
      mb.use(0xc98468).cyl(0, -0.12, 0, 0.17, 0.52, 7, { r1: 0.24, cap: false });
      mb.use(0x8a6a50, M.SOIL).cyl(0, 0.36, 0, 0.22, 0.01, 7);
      mb.use(0x6fb45c, M.LEAVES).sphere(0, 0.62, 0, 0.3, 7, 4, { sy: 1.05 });
      for (let i = 0; i < 4; i++)
        mb.use(i & 1 ? 0xf2a9c0 : 0xf7e07a, M.LEAVES).sphere(
          sin(i * 1.7) * 0.22,
          0.7 + (i % 3) * 0.06,
          cos(i * 1.7) * 0.22,
          0.075,
          4,
          2,
        );
    },
    tint: [0xffffff, 0xf2f6ff, 0xfff2e6],
  },
  ss_crates: {
    build(mb, lod) {
      if (lod) return;
      mb.use(0xc79a6c, M.WOOD).cbox(-0.24, -0.12, 0, 0.46, 0.42, 0.36, 'xXzZ');
      mb.cbox(0.25, -0.12, 0.02, 0.46, 0.4, 0.36, 'xXzZY');
      crate(mb, -0.23, 0.3, 0.0, 0xd3ae82, 0.44, 0.34, 0.24);
      heap(mb, -0.23, 0.47, 0, 0.36, 0.27, 0xe07840, 0.1);
    },
  },
  ss_beer: {
    build(mb, lod) {
      if (lod) return;
      mb.use(0xf2c23c).cbox(-0.23, -0.12, 0, 0.42, 0.14, 0.32, 'xXzZ');
      crate(mb, -0.23, 0.02, 0, 0xf2c23c);
      crate(mb, -0.23, 0.302, 0.01, 0xe5522f);
      crate(mb, -0.23, 0.584, 0, 0xf2c23c);
      bottles(mb, -0.23, 0.62, 0);
      mb.use(0xe5522f).cbox(0.23, -0.12, 0, 0.42, 0.14, 0.32, 'xXzZ');
      crate(mb, 0.23, 0.02, 0.01, 0xe5522f);
      bottles(mb, 0.23, 0.06, 0.01);
    },
  },
  ss_stools: {
    build(mb, lod) {
      if (lod) return;
      mb.use(0xa87c54, M.WOOD).cyl(0, -0.12, 0, 0.2, 0.82, 9, { r1: 0.21 });
      mb.use(0xc9a074, M.WOOD).cyl(0, 0.7, 0, 0.29, 0.04, 10, { capBottom: true });
      mb.use(0xf4f1ea).cyl(0.1, 0.74, 0.06, 0.045, 0.11, 6);
      mb.use(0x8a5a3c).cyl(-0.09, 0.74, -0.05, 0.07, 0.03, 7);
      for (const [x, c] of [
        [-0.55, 0xe5522f],
        [0.55, 0x3f5a94],
      ]) {
        mb.use(c).cyl(x, 0.4, 0, 0.16, 0.06, 8, { capBottom: true });
        mb.use(DARK);
        for (let k = 0; k < 4; k++) {
          const a = PI / 4 + (k * PI) / 2;
          beam(
            mb,
            [x + sin(a) * 0.17, -0.12, cos(a) * 0.17],
            [x + sin(a) * 0.1, 0.41, cos(a) * 0.1],
            0.03,
            0.03,
            false,
          );
        }
      }
    },
  },
  ss_menu: {
    build(mb, lod) {
      if (lod) return;
      for (const [s, slot] of [
        [1, 7],
        [-1, 9],
      ]) {
        mb.push()
          .rotateY(s > 0 ? 0 : PI)
          .translate(0, -0.03, 0.2)
          .rotateX(-0.2);
        mb.use(WOOD, M.WOOD).box(-0.27, 0, -0.03, 0.27, 0.98, 0, 'xXYyzZ');
        mb.sign('s', slot, 0, 0.6, 0.022, 0.46, 0.46);
        mb.use(0x4a6a5a).box(-0.23, 0.08, 0.02, 0.23, 0.32, 0.02, 'Z');
        mb.pop();
      }
    },
  },
  ss_lightbox: {
    build(mb, lod) {
      if (lod) return;
      mb.use(0x7d8894).cbox(0, -0.12, 0, 0.5, 0.2, 0.32);
      mb.use(PALE).cbox(0, 0.1, 0, 0.44, 1.52, 0.18, 'xXyYzZ');
      both(mb, (b) => mb.sign('v', b ? 9 : 4, 0, 0.86, 0.112, 0.36, 1.42));
    },
  },
  ss_gas: {
    build(mb, lod) {
      if (lod) return;
      for (const [x, c] of [
        [-0.19, 0xb9c2c9],
        [0.19, 0xc9ced2],
      ]) {
        mb.use(c).cyl(x, -0.12, 0, 0.16, 1.08, 7, { cap: false });
        mb.cyl(x, 0.96, 0, 0.16, 0.12, 7, { r1: 0.07 });
        mb.use(0x6b7686).cyl(x, 1.08, 0, 0.05, 0.1, 6);
      }
      mb.use(0x6b7686).box(-0.3, 0.7, 0.12, 0.3, 0.73, 0.175, 'xXyYzZ');
      mb.use(PALE).cbox(0, 1.25, -0.12, 0.3, 0.36, 0.14, 'xXyYzZ');
      mb.use(0x8f9aa8).cbox(0, 0.95, -0.12, 0.04, 0.3, 0.04, 'xXzZ');
    },
  },
  ss_cat_a: {
    build(mb, lod) {
      if (!lod) cat(mb, 0xf0a860, 0xfaf4ea, false);
    },
  },
  ss_cat_b: {
    build(mb, lod) {
      if (!lod) cat(mb, 0x59607a, 0xf4f1ea, false);
    },
  },
  ss_cat_c: {
    build(mb, lod) {
      if (!lod) cat(mb, 0xf4f1ea, 0xe9e2d4, true);
    },
  },
  ss_cat_d: {
    build(mb, lod) {
      if (!lod) cat(mb, 0xc9a074, 0xf4f1ea, true);
    },
  },
  ss_lantern_red: hang(0xe5482f, 0.17, 0.4),
  ss_lantern_white: hang(0xfff0d0, 0.19, 0.42),
  ss_lantern_fest: hang(0xffc98a, 0.22, 0.4),
  ss_bulb: {
    build(mb, lod) {
      if (lod) return;
      mb.use(INK).cyl(0, -0.1, 0, 0.022, 0.12, 3, { cap: false });
      mb.use(0xffeab0, M.EMISSIVE, 150).cyl(0, -0.23, 0, 0.01, 0.07, 4, { r1: 0.055, cap: false });
      mb.cyl(0, -0.16, 0, 0.055, 0.06, 4, { r1: 0.02, cap: false });
    },
    cast: false,
  },
  ss_pendant: {
    build(mb, lod) {
      if (lod) return;
      mb.use(DARK).cyl(0, -0.95, 0, 0.018, 1.0, 4, { cap: false });
      mb.cyl(0, -1.0, 0, 0.34, 0.07, 10, { r1: 0.1 });
      mb.use(0xfff0c8, M.EMISSIVE, 140).cyl(0, -1.28, 0, 0.2, 0.28, 10, { r1: 0.28, cap: false, capBottom: true });
    },
    cast: false,
  },
  ss_pendant_b: {
    build(mb, lod) {
      if (lod) return;
      mb.use(DARK).cyl(0, -0.7, 0, 0.018, 0.75, 4, { cap: false });
      mb.cbox(0, -0.76, 0, 1.0, 0.05, 0.05);
      mb.cbox(0, -0.76, 0, 0.05, 0.05, 1.0, 'yYzZ');
      for (const [x, z] of [
        [0.48, 0],
        [-0.48, 0],
        [0, 0.48],
        [0, -0.48],
      ])
        mb.use(0xfff4d8, M.EMISSIVE, 140).sphere(x, -0.9, z, 0.13, 8, 5);
    },
    cast: false,
  },
  ss_clock_hang: {
    build(mb, lod) {
      if (lod) return;
      mb.use(DARK);
      for (const x of [-0.25, 0.25]) mb.cyl(x, -0.42, 0, 0.018, 0.47, 4, { cap: false });
      mb.push()
        .translate(0, -0.85, -0.1)
        .rotateX(PI / 2);
      mb.cyl(0, 0, 0, 0.47, 0.2, 18, { cap: false });
      mb.pop();
      mb.push().translate(0, -0.85, 0);
      both(mb, () => face(mb, 0.44, 0.09));
      mb.pop();
    },
  },
  ss_basin: {
    build(mb, lod) {
      if (lod > 1) return;
      mb.use(0xb9bfbd, M.STONE);
      if (lod) {
        mb.cbox(0, 0, 0, 1.3, 0.75, 0.7);
        mb.use(0x7a8494, M.ROOF_TILE).gable(-1.1, -0.7, 1.1, 0.7, 2.3, 0.5);
        return;
      }
      mb.box(-0.65, -0.15, -0.35, 0.65, 0.72, 0.35, 'xXzZ');
      mb.box(-0.65, 0.72, 0.23, 0.65, 0.72, 0.35, 'Y');
      mb.box(-0.65, 0.72, -0.35, 0.65, 0.72, -0.23, 'Y');
      mb.box(-0.65, 0.72, -0.23, -0.53, 0.72, 0.23, 'Y');
      mb.box(0.53, 0.72, -0.23, 0.65, 0.72, 0.23, 'Y');
      mb.box(-0.53, 0.6, 0.23, 0.53, 0.72, 0.23, 'z');
      mb.box(-0.53, 0.6, -0.23, 0.53, 0.72, -0.23, 'Z');
      mb.box(-0.53, 0.6, -0.23, -0.53, 0.72, 0.23, 'X');
      mb.box(0.53, 0.6, -0.23, 0.53, 0.72, 0.23, 'x');
      mb.use(0x5fb4e4, M.WATER_STILL).box(-0.53, 0.64, -0.23, 0.53, 0.64, 0.23, 'Y');
      mb.use(0xc9a86a, M.WOOD);
      beam(mb, [-0.5, 0.76, 0.3], [-0.5, 0.76, -0.32], 0.035);
      beam(mb, [0.5, 0.76, 0.3], [0.5, 0.76, -0.32], 0.035);
      beam(mb, [-0.6, 0.795, 0], [0.6, 0.795, 0], 0.035);
      for (const x of [-0.25, 0, 0.25]) {
        mb.cyl(x, 0.8, 0.02, 0.045, 0.08, 6, { cap: false, capBottom: true });
      }
      mb.use(0x8a6a4c, M.WOOD);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) mb.cbox(sx * 0.88, -0.15, sz * 0.5, 0.1, 2.5, 0.1, 'xXzZ');
      mb.box(-0.98, 2.3, -0.58, 0.98, 2.36, 0.58, 'xXyzZ');
      mb.use(0x7a8494, M.ROOF_TILE).gable(-0.95, -0.55, 0.95, 0.55, 2.36, 0.5, {
        over: 0.2,
        th: 0.08,
        gableHex: 0xefe6d6,
      });
    },
  },
  ss_nobori_red: flag(0xe5482f, 1),
  ss_nobori_blue: flag(0x3f6fb4, 6),
  ss_nobori_green: flag(0x4fa27c, 13),
  ss_nobori_pink: flag(0xf08aa8, 18),
  ss_nobori_shrine: flag(0xf4f1ea, 84),
  ss_komainu: {
    build(mb, lod) {
      if (lod) return;
      mb.use(0xb9bfbd, M.STONE).cbox(0, -0.2, 0, 0.72, 0.5, 0.95, 'xXzZY');
      mb.cbox(0, 0.3, 0, 0.54, 0.42, 0.76, 'xXzZY');
      mb.use(0xc9cecb);
      mb.push().translate(0, 0.72, 0);
      mb.push().scale(1, 1, 1.2);
      mb.sphere(0, 0.2, -0.1, 0.19, 8, 6, { sy: 1.05 });
      mb.pop();
      mb.sphere(0, 0.42, 0.04, 0.16, 8, 6, { sy: 1.35 });
      mb.sphere(0, 0.68, 0.12, 0.17, 8, 6);
      mb.cbox(0, 0.58, 0.27, 0.16, 0.13, 0.12, 'xXyYZ');
      for (const s of [-1, 1]) {
        mb.cbox(s * 0.1, 0, 0.17, 0.09, 0.4, 0.11, 'xXYZz');
        mb.sphere(s * 0.13, 0.76, 0.04, 0.07, 6, 4);
      }
      mb.cyl(0, 0.2, -0.31, 0.06, 0.42, 7, { r1: 0.13 });
      mb.pop();
    },
  },
  ss_tub_l: {
    build(mb, lod) {
      if (lod > 1) return;
      const n = lod ? 8 : 12;
      mb.use(0xd9d6cc, M.STONE).cyl(0, -0.2, 0, 1.0, 0.62, n, { cap: false });
      mb.use(WOOD, M.WOOD).cyl(0, 0.42, 0, 1.18, 0.07, n, { capBottom: true, cap: false });
      const ring = (r0, r1, y) => {
        for (let i = 0; i < n; i++) {
          const a = (i / n) * 2 * PI,
            b = ((i + 1) / n) * 2 * PI;
          mb.quad(
            [sin(a) * r1, y, cos(a) * r1],
            [sin(b) * r1, y, cos(b) * r1],
            [sin(b) * r0, y, cos(b) * r0],
            [sin(a) * r0, y, cos(a) * r0],
          );
        }
      };
      ring(0.72, 1.18, 0.49);
      mb.use(0xe6e2d8).cyl(0, 0.49, 0, 0.74, 0.08, n, { cap: false });
      ring(0.68, 0.74, 0.57);
      mb.use(0x8a6a50, M.SOIL).cyl(0, 0.5, 0, 0.7, 0.05, n);
      if (lod) return;
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * 2 * PI + 0.2;
        mb.use([0x7fbf63, 0xf2a9c0, 0x6fb45c, 0xf7e07a][i % 4], M.LEAVES).sphere(
          sin(a) * 0.5,
          0.52,
          cos(a) * 0.5,
          0.18,
          5,
          2,
          { half: true },
        );
      }
    },
  },
  ss_tub_m: {
    build(mb, lod) {
      if (lod > 1) return;
      mb.use(0xe2ded2, M.CONCRETE).box(-0.45, -0.2, -0.45, 0.45, 0.52, 0.45, 'xXzZ');
      mb.use(0x8a6a50, M.SOIL).box(-0.45, 0.5, -0.45, 0.45, 0.5, 0.45, 'Y');
      if (lod) return;
      for (const [x, z] of [
        [-0.3, 0.3],
        [0.3, 0.3],
        [0.3, -0.3],
        [-0.3, -0.3],
      ])
        mb.use(x * z > 0 ? 0x7fbf63 : 0xf2a9c0, M.LEAVES).sphere(x, 0.48, z, 0.16, 5, 2, { half: true });
    },
  },
  ss_lamp_mall: {
    build(mb, lod) {
      if (lod > 1) return;
      mb.use(DARK).cyl(0, -0.2, 0, 0.13, 0.75, lod ? 5 : 8, { r1: 0.1 });
      mb.cyl(0, 0.55, 0, 0.055, 3.9, lod ? 4 : 8, { cap: false });
      mb.use(0xfff4d8, M.EMISSIVE, 120).cyl(0, 4.45, 0, 0.13, 0.42, lod ? 5 : 9, {
        r1: 0.24,
        cap: false,
        capBottom: true,
      });
      mb.use(DARK).cyl(0, 4.87, 0, 0.3, 0.12, lod ? 5 : 9, { r1: 0.05, capBottom: true });
      if (lod) return;
      for (const s of [-1, 1]) {
        for (const y of [2.55, 3.75])
          mb.box(s > 0 ? 0.05 : -0.52, y, -0.012, s > 0 ? 0.52 : -0.05, y + 0.024, 0.012, 'xXyYzZ');
        mb.use(s > 0 ? 0xf08aa8 : 0x5b8fd0).box(
          s > 0 ? 0.1 : -0.48,
          2.574,
          -0.004,
          s > 0 ? 0.48 : -0.1,
          3.75,
          0.004,
          'xXyYzZ',
        );
        mb.use(PALE);
        for (const z of [1, -1]) {
          const y = 3.2;
          const P = [
            [s * 0.29, y + 0.14],
            [s * 0.29 - 0.12, y - 0.08],
            [s * 0.29 + 0.12, y - 0.08],
          ].map(([a, b]) => [a, b, z * 0.02]);
          z > 0 ? mb.tri(P[0], P[1], P[2]) : mb.tri(P[0], P[2], P[1]);
        }
        mb.use(DARK);
      }
    },
  },
  ss_lamp_deck: {
    build(mb, lod) {
      if (lod > 1) return;
      mb.use(PALE).cyl(0, -0.2, 0, 0.075, 4.3, lod ? 4 : 8, { r1: 0.05 });
      if (!lod) {
        mb.use(WOOD, M.WOOD).cyl(0, 0.35, 0, 0.1, 0.8, 8);
        beam(mb, [0, 3.95, 0], [0, 4.1, 0.75], 0.05);
      }
      mb.use(0xfff4d8, M.EMISSIVE, 120).cbox(0, 4.06, 0.62, 0.16, 0.05, 0.42, 'xXyYzZ');
    },
  },
  ss_clock_tower: {
    build(mb, lod) {
      if (lod > 1) return;
      mb.use(0xd9d6cc, M.STONE).cbox(0, -0.25, 0, 1.0, 0.65, 1.0, 'xXzZY');
      mb.use(0x4f7f8c).cbox(0, 0.4, 0, 0.36, 3.5, 0.36, 'xXzZ');
      mb.cbox(0, 3.9, 0, 1.05, 1.05, 1.05, 'xXyYzZ');
      mb.use(0xc9a86a).cbox(0, 4.95, 0, 0.7, 0.18, 0.7, 'xXzZY');
      mb.cyl(0, 5.13, 0, 0.32, 0.4, lod ? 5 : 10, { r1: 0.02 });
      if (lod) {
        mb.use(PALE);
        for (let k = 0; k < 4; k++) {
          mb.push().rotateY((k * PI) / 2);
          mb.box(-0.4, 4.05, 0.6, 0.4, 4.8, 0.6, 'Z');
          mb.pop();
        }
        return;
      }
      mb.push().translate(0, 4.425, 0);
      for (let k = 0; k < 4; k++) {
        mb.push().rotateY((k * PI) / 2);
        face(mb, 0.42, 0.55);
        mb.pop();
      }
      mb.pop();
      for (let k = 0; k < 4; k++) {
        mb.push().rotateY((k * PI) / 2);
        mb.use(0x3f6a78).box(-0.11, 0.6, 0.205, 0.11, 3.6, 0.205, 'Z');
        mb.pop();
      }
    },
  },
  ss_sculpt_ring: {
    build(mb, lod) {
      if (lod > 1) return;
      const n = lod ? 10 : 24,
        m = lod ? 4 : 8;
      mb.use(0xb9bfbd, M.STONE).cyl(0, -0.25, 0, 1.5, 0.55, lod ? 8 : 20);
      mb.cyl(0, 0.3, 0, 0.75, 0.3, lod ? 8 : 16);
      const ring = (R, r, c, y, tilt) => {
        mb.push()
          .translate(0, y, 0)
          .rotateY(tilt)
          .rotateX(tilt * 0.4);
        mb.use(c);
        const P = [];
        for (let i = 0; i <= n; i++) {
          const a = (i / n) * 2 * PI;
          P.push([cos(a) * R, sin(a) * R, sin(a * 2) * R * 0.12]);
        }
        mb.tube(P, r, m);
        mb.pop();
      };
      ring(1.35, 0.11, 0xe5627a, 2.05, 0.3);
      ring(0.8, 0.09, 0x4f8fd0, 2.05, 1.7);
      mb.use(0xf2c23c).sphere(0, 2.05, 0, 0.3, lod ? 6 : 14, lod ? 4 : 9);
      mb.use(0x8f9aa8).cyl(0, 0.6, 0, 0.07, 1.2, 6, { cap: false });
    },
  },
  ss_sculpt_bird: {
    build(mb, lod) {
      if (lod > 1) return;
      mb.use(0xd9d6cc, M.STONE).cyl(0, -0.25, 0, 1.3, 0.6, lod ? 6 : 6);
      mb.cyl(0, 0.35, 0, 0.55, 0.9, 6, { r1: 0.4 });
      const C = [0xf4f1ea, 0x9fd0e8, 0xf2a9c0];
      for (let k = 0; k < 3; k++) {
        const y = 2.0 + k * 0.85,
          a = k * 2.1 + 0.4;
        mb.push()
          .translate(sin(a) * 0.5, y, cos(a) * 0.5)
          .rotateY(a);
        mb.use(C[k]);
        const N = [0, 0.05, 0.55],
          T = [0, 0, -0.5],
          L = [-1.0, 0.42, -0.12],
          R = [1.0, 0.42, -0.12],
          U = [0, 0.16, 0],
          D = [0, -0.12, 0];
        mb.tri(N, U, L);
        mb.tri(U, T, L);
        mb.tri(N, R, U);
        mb.tri(U, R, T);
        mb.tri(N, L, D);
        mb.tri(D, L, T);
        mb.tri(N, D, R);
        mb.tri(D, T, R);
        mb.pop();
        if (!lod) {
          mb.use(0x8f9aa8);
          beam(mb, [0, 1.2, 0], [sin(a) * 0.5, y - 0.08, cos(a) * 0.5], 0.05);
        }
      }
    },
  },
  ss_hydrangea_a: hydr([0x7f9fe8, 0x9fb8f0, 0x8a8fe0]),
  ss_hydrangea_b: hydr([0xf2a9c8, 0xe88ab8, 0xf6c4d8]),
  ss_hydrangea_c: hydr([0xc0a0e8, 0xf4f1ff, 0xa88ad8]),
  ss_buffer: buffer,
};
