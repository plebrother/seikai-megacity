// Buildings of the airport outside the terminal pad: hangars, cargo sheds, satellite terminal, fire station, fuel farm, radar, offices, car park, plants.
// Every builder draws in a local frame: origin in the middle on the pavement (y = 0), front = +z, size b.w x b.d x b.h of SITES in core/airport.js. lod 0 near, 1, 2 far.
import { M } from '../../core/matids.js';
import { text } from '../../core/airport.font.js';
import { pondLine } from '../../core/airport.js';
import {
  beam,
  barrelRoof,
  sawtooth,
  roofClutter,
  loadingDock,
  rollerDoor,
  parkedCars,
  prop,
  strip,
  sheet,
  onWall,
  ladder,
  chimney,
} from '../../core/buildkit.js';

const PI = Math.PI,
  W = 0xf4f5f2,
  STEEL = 0xb9c4cc,
  SLAB = 0xcfd5d8,
  DARK = 0x55657e,
  lerp = (a, b, t) => a + (b - a) * t;
/** Letters standing 0.06 m in front of a wall that faces +z; x = left end, y = foot. */
export function wallText(mb, s, x, y, z, h, hex, { mat = M.PLAIN, t = 0.15, p0 = 0, centre = false } = {}) {
  const q = text(s, t),
    o = centre ? x - (q.w * h) / 2 : x;
  mb.use(hex, mat, p0);
  for (const T of q.tris) mb.tri(...T.map((p) => [o + p[0] * h, y + p[1] * h, z]));
  return q.w * h;
}
const roofTop = (mb, x0, z0, x1, z1, y, hex = 0xc9d1d6, wall = W) =>
  mb.color(wall).flatRoof(x0, z0, x1, z1, y, { ph: 1, t: 0.35, roofHex: hex, wallHex: wall, wallMat: M.PLASTER });
/** Passenger bridge from the building at A to the door at B (both the middle of the floor), cab turned to `yaw`. */
export function jetBridge(mb, A, B, yaw, lod, hex = 0xe9eef2) {
  const dx = B[0] - A[0],
    dz = B[2] - A[2],
    L = Math.hypot(dx, dz),
    a = Math.atan2(dx, dz),
    p = Math.atan2(A[1] - B[1], L);
  if (lod === 2) {
    beam(mb.use(hex, M.PLAIN), [A[0], A[1] + 1.4, A[2]], [B[0], B[1] + 1.4, B[2]], 3, 2.8);
    return;
  }
  const n = lod ? 8 : 14;
  mb.use(hex, M.METAL_PANEL).cyl(A[0], A[1] - 0.3, A[2], 2.5, 3.7, n, { capBottom: true });
  mb.use(STEEL, M.PLAIN).cyl(A[0], 0, A[2], 0.55, A[1] - 0.31, lod ? 6 : 10, { cap: false });
  const m = Math.max(4, L * 0.5);
  mb.push().translate(A[0], A[1], A[2]).rotateY(a).rotateX(p);
  mb.use(hex, M.METAL_PANEL)
    .box(-1.6, -0.15, 2.2, 1.6, 2.95, m, 'xXyYZ')
    .box(-1.35, 0.02, m, 1.35, 2.75, L - 1.9, 'xXyY');
  if (!lod) {
    mb.use(0x7f9fc0, M.GLASS);
    for (const s of [1, -1]) {
      const g = (x, z0, z1) =>
        s > 0
          ? mb.quad([x, 1, z1], [x, 1, z0], [x, 2.1, z0], [x, 2.1, z1])
          : mb.quad([-x, 1, z0], [-x, 1, z1], [-x, 2.1, z1], [-x, 2.1, z0]);
      g(1.64, 2.9, m - 0.5);
      g(1.39, m + 0.5, L - 2.4);
    }
    mb.use(0x2f6fd0, M.PLAIN);
    for (const s of [1, -1])
      s > 0
        ? mb.quad([1.64, 0.25, m - 0.2], [1.64, 0.25, 2.4], [1.64, 0.55, 2.4], [1.64, 0.55, m - 0.2])
        : mb.quad([-1.64, 0.25, 2.4], [-1.64, 0.25, m - 0.2], [-1.64, 0.55, m - 0.2], [-1.64, 0.55, 2.4]);
  }
  mb.pop();
  const q = 0.78,
    cx = lerp(A[0], B[0], q),
    cz = lerp(A[2], B[2], q),
    cy = lerp(A[1], B[1], q) - 0.2,
    sx = Math.cos(a),
    sz = -Math.sin(a);
  mb.use(STEEL, M.PLAIN);
  for (const s of [1, -1]) {
    mb.cbox(cx + sx * s * 1.9, 0.9, cz + sz * s * 1.9, 0.34, cy - 0.5, 0.34, 'xXzZY');
    if (!lod)
      mb.use(0x59647a)
        .push()
        .translate(cx + sx * s * 1.9, 0, cz + sz * s * 1.9)
        .rotateY(a)
        .box(-0.3, 0.02, -0.75, 0.3, 0.95, 0.75)
        .pop();
    mb.use(STEEL, M.PLAIN);
  }
  beam(mb, [cx - sx * 2.05, cy - 0.35, cz - sz * 2.05], [cx + sx * 2.05, cy - 0.35, cz + sz * 2.05], 0.4, 0.36);
  mb.use(hex, M.METAL_PANEL).cyl(B[0], B[1] - 0.25, B[2], 2.1, 3.35, n, { capBottom: true });
  mb.push()
    .translate(B[0], B[1], B[2])
    .rotateY(yaw)
    .use(0xe9eef2, M.PLAIN)
    .box(-1.55, -0.12, 1.2, 1.55, 2.86, 2.75, 'xXyYZ');
  if (!lod) mb.use(DARK).box(-1.4, 0.05, 2.75, 1.4, 2.7, 3.15, 'xXyYZ');
  mb.pop();
}
/** Pier along x from x0 to x1: solid ground floor, glazed upper floor, vaulted roof with a glass ridge. Width 28 m below, 36 m above, 41 m with the eaves; first / last: closed end there. */
export function shell(mb, x0, x1, first, last, lod, seed = 0) {
  const ends = (first ? 'x' : '') + (last ? 'X' : ''),
    roof = (z) => 12.4 + 4 * Math.cos((z / 20.5) * PI * 0.5) ** 0.9;
  if (lod === 2) {
    mb.use(0xd3dade, M.CONCRETE).box(x0, 0, -14, x1, 5, 14, ends + 'zZ');
    mb.facadeBox(
      x0,
      -17.6,
      x1,
      17.6,
      5,
      12.4,
      {
        f: M.CURTAIN_BLUE,
        b: M.CURTAIN_BLUE,
        ...(first ? { l: M.CURTAIN_BLUE } : {}),
        ...(last ? { r: M.CURTAIN_BLUE } : {}),
      },
      5,
      3.7,
      0xb5d8f2,
    );
  } else {
    mb.use(0xd9dfe2, M.CONCRETE)
      .box(x0, 0, -14, x1, 5, 14, ends + 'zZ')
      .use(0xeef1f2, M.PLASTER)
      .box(x0, 5, -18.2, x1, 5.7, 18.2, ends + 'yzZY');
    mb.facadeBox(
      x0,
      -17.4,
      x1,
      17.4,
      5.7,
      12.35,
      {
        f: M.CURTAIN_GRID,
        b: M.CURTAIN_GRID,
        ...(first ? { l: M.CURTAIN_GRID } : {}),
        ...(last ? { r: M.CURTAIN_GRID } : {}),
      },
      4.3,
      3.3,
      0xa9d3e8,
    );
    if (!lod)
      for (const s of [1, -1])
        onWall(mb, s > 0 ? x0 : x1, s * 14, s > 0 ? x1 : x0, s * 14, (L) => {
          const n = Math.round(L / 12.9);
          for (let i = 0; i < n; i++) {
            const x = ((i + 0.5) * L) / n;
            if ((i * 7 + seed) % 3)
              rollerDoor(mb, x - 2.2, x + 2.2, 0, 0, 3.6, { open: (i + seed) % 4 === 0 ? 0.7 : 0, hex: 0xd3dade }, 0);
            else mb.facade(x - 3, 0.05, x + 3, 0.05, 1, 3.6, M.WIN_RIBBON, 2, 2.6, 0xe6eaec);
          }
          mb.use(0xbcc6cf, M.CONCRETE);
          for (let i = 0; i <= n; i++)
            mb.box(0.6 + (i * (L - 1.2)) / n - 0.35, 0, 3.1, 0.6 + (i * (L - 1.2)) / n + 0.35, 5, 3.8, 'xXzZ');
        });
  }
  // roof: a long shell with a glazed ridge
  const Zs = lod ? [-20.5, -13, -5, 5, 13, 20.5] : [-20.5, -18, -14.5, -10.5, -6.5, -3, 3, 6.5, 10.5, 14.5, 18, 20.5],
    a = first ? x0 - 2.4 : x0,
    e = last ? x1 + 2.4 : x1;
  for (let i = 0; i + 1 < Zs.length; i++) {
    const z0 = Zs[i],
      z1 = Zs[i + 1],
      y0 = roof(z0),
      y1 = roof(z1),
      mid = z0 < 0 && z1 > 0,
      up = mid ? 0.35 : 0;
    mb.use(mid ? 0xbfe0f4 : 0xeef2f4, mid ? M.GLASS_ROOF : M.ROOF_METAL).quad(
      [a, y1 + up, z1],
      [e, y1 + up, z1],
      [e, y0 + up, z0],
      [a, y0 + up, z0],
    );
    if (mid) {
      mb.use(W, M.PLAIN);
      mb.quad([a, y1, z1], [e, y1, z1], [e, y1 + up, z1], [a, y1 + up, z1]).quad(
        [e, y0, z0],
        [a, y0, z0],
        [a, y0 + up, z0],
        [e, y0 + up, z0],
      );
    }
    if (lod < 2) {
      mb.use(0xdfe5e9, M.PLASTER).quad([a, y0 - 0.55, z0], [e, y0 - 0.55, z0], [e, y1 - 0.55, z1], [a, y1 - 0.55, z1]);
      if (first) mb.quad([a, y0 - 0.55, z0], [a, y1 - 0.55, z1], [a, y1 + up, z1], [a, y0 + up, z0]);
      if (last) mb.quad([e, y1 - 0.55, z1], [e, y0 - 0.55, z0], [e, y0 + up, z0], [e, y1 + up, z1]);
    }
  }
  if (lod < 2) {
    mb.use(0xf6f7f5, M.PLAIN);
    for (const s of [1, -1]) {
      const y = roof(20.5);
      s > 0
        ? mb.quad([a, y - 0.55, 20.5], [e, y - 0.55, 20.5], [e, y, 20.5], [a, y, 20.5])
        : mb.quad([e, y - 0.55, -20.5], [a, y - 0.55, -20.5], [a, y, -20.5], [e, y, -20.5]);
    }
    for (const s of [1, -1])
      if (s > 0 ? last : first) {
        const q = Zs.map((z) => [z, roof(z) - 0.56]);
        mb.use(0xb5d8f2, M.GLASS);
        for (let i = 0; i + 1 < q.length; i++) {
          const [z0, y0] = q[i],
            [z1, y1] = q[i + 1],
            c0 = Math.max(-17.4, z0),
            c1 = Math.min(17.4, z1);
          if (c1 <= c0) continue;
          const f = (z) => lerp(y0, y1, (z - z0) / (z1 - z0));
          s > 0
            ? mb.quad([x1, 12.35, c1], [x1, 12.35, c0], [x1, f(c0), c0], [x1, f(c1), c1])
            : mb.quad([x0, 12.35, c0], [x0, 12.35, c1], [x0, f(c1), c1], [x0, f(c0), c0]);
        }
      }
    for (const s of [1, -1]) {
      mb.use(0xb5d8f2, M.GLASS);
      s > 0
        ? mb.quad([x0, 12.35, 17.4], [x1, 12.35, 17.4], [x1, roof(17.4) - 0.6, 17.4], [x0, roof(17.4) - 0.6, 17.4])
        : mb.quad([x1, 12.35, -17.4], [x0, 12.35, -17.4], [x0, roof(17.4) - 0.6, -17.4], [x1, roof(17.4) - 0.6, -17.4]);
    }
  }
}
const KIND = {
  hangar(mb, b, lod, rng) {
    const { w, d, h } = b,
      n = b.bays || 1,
      X = w / 2,
      Z = d / 2,
      H = h * 0.74,
      bw = w / n,
      hex = b.hex;
    mb.use(hex, M.CORRUGATED).box(-X, 0, -Z, X, H, Z, lod === 2 ? 'xXzZ' : 'xXz');
    for (let i = 0; i < n; i++) {
      const x0 = -X + i * bw,
        x1 = x0 + bw;
      barrelRoof(
        mb,
        x0,
        -Z,
        x1,
        Z,
        H,
        {
          rise: h - H - 0.1,
          axis: 'z',
          hex: [0xa9c4d8, 0xb9cbd6, 0x9fbcd2][i % 3],
          wall: 0xeef1f2,
          over: 0.6,
          seg: 12,
          ribs: 9,
        },
        lod,
      );
      if (lod === 2) continue;
      const g = b.small ? 2 : 4,
        dh = H - (b.small ? 2 : 4.5),
        a0 = x0 + g,
        a1 = x1 - g,
        k = b.small ? 4 : 8,
        pw = (a1 - a0) / k;
      mb.use(hex, M.CORRUGATED).box(x0, 0, Z, a0, H, Z, 'Z').box(a1, 0, Z, x1, H, Z, 'Z').box(a0, dh, Z, a1, H, Z, 'Z'); // the wall is open behind the doors
      for (let j = 0; j < k; j++) {
        const o = j % 2 ? 0.35 : 0.8,
          p0 = a0 + j * pw - (j % 2 ? 0 : 0.15),
          p1 = a0 + (j + 1) * pw + (j % 2 ? 0 : 0.15);
        mb.use(j % 2 ? 0xdbe3e9 : 0xe6ecf0, M.METAL_PANEL).box(
          p0,
          0.05,
          Z - 0.3,
          p1,
          dh + 0.3 + o * 0.3,
          Z + o,
          'xXYZ',
        );
        if (lod) continue;
        mb.use(0x8fb4d6, M.GLASS).quad(
          [p0 + 0.7, dh * 0.62, Z + o + 0.05],
          [p1 - 0.7, dh * 0.62, Z + o + 0.05],
          [p1 - 0.7, dh * 0.8, Z + o + 0.05],
          [p0 + 0.7, dh * 0.8, Z + o + 0.05],
        );
        if (j === 1) {
          mb.use(0x4f6a92, M.PLAIN).quad(
            [p0 + 1, 0.06, Z + o + 0.05],
            [p0 + 2.1, 0.06, Z + o + 0.05],
            [p0 + 2.1, 2.2, Z + o + 0.05],
            [p0 + 1, 2.2, Z + o + 0.05],
          );
        }
      }
      if (!lod && !b.small) {
        mb.use(0xf2c33c, M.PLAIN).box(a0, dh + 0.75, Z + 0.02, a1, dh + 1.15, Z + 0.06, 'YyZ');
        wallText(
          mb,
          ['SEIKAI', 'CHIDORI', 'HOKUSHIN'][(i + Math.round(Math.abs(b.v))) % 3],
          (x0 + x1) / 2,
          H + (h - H) * 0.16,
          Z + 0.07,
          (h - H) * 0.4,
          0x2f5fb8,
          { centre: true },
        );
      }
    }
    if (lod === 2) {
      mb.use(0xc3d0da, M.PLAIN).box(-X + 4, 0, Z + 0.3, X - 4, H - 5, Z + 0.3, 'Z');
      return;
    }
    if (b.small) return;
    // offices and stores along the back
    mb.use(W, M.PLASTER);
    const z0 = -Z - 9,
      oh = 9.6;
    mb.facadeBox(
      -X + 6,
      z0,
      X - 6,
      -Z,
      0,
      oh,
      { b: M.WIN_RIBBON, l: M.WIN_RIBBON, r: M.WIN_RIBBON },
      3.6,
      3.2,
      0xeef0ec,
    );
    roofTop(mb, -X + 6, z0, X - 6, -Z - 0.05, oh);
    roofClutter(mb, -X + 7, z0 + 0.5, X - 7, -Z - 0.6, oh, rng, { density: 0.35, home: false }, lod);
    if (!lod)
      for (const s of [1, -1])
        onWall(mb, s * X, s * Z, s * X, -s * Z, (L) => {
          mb.facade(3, 0.12, L - 3, 0.12, H * 0.62, H * 0.82, M.WIN_INDUSTRIAL, 4, H * 0.2, 0xd6dfe6);
          ladder(mb, 1.6, 0, H, 0.1);
        });
  },
  workshop(mb, b, lod, rng) {
    const { w, d, h } = b,
      X = w / 2,
      Z = d / 2,
      H = h * 0.72;
    mb.use(0xe3e0d4, M.CORRUGATED).box(-X, 0, -Z, X, H, Z, 'xXzZ');
    sawtooth(mb, -X, -Z, X, Z, H, { n: 8, rise: h - H }, lod);
    if (lod < 2)
      for (let i = 0; i < 6; i++) {
        const x = -X + 9 + i * 17;
        rollerDoor(mb, x - 3, x + 3, 0, Z, 6, { open: rng.chance(0.4) ? 0.6 : 0 }, lod);
      }
  },
  satellite(mb, b, lod, rng) {
    shell(mb, -b.w / 2, b.w / 2, b.i === 0, b.last, lod, b.i);
    // bridges: one on either side; in front of aircraft that come and go they stay folded to the side
    for (const s of [1, -1]) {
      const t = b.stand?.[s > 0 ? 0 : 1],
        ax = 9,
        r = -s;
      if (!t) continue;
      const R = [ax + r * 17, 6.4, s * 20.9];
      const door = t.fly ? [ax + r * 9.5, 5.6, s * 32.5] : [ax + r * (t.R + 3.4), t.y, s * (27 + t.z)];
      jetBridge(mb, R, door, t.fly ? (s > 0 ? 0 : PI) : (-r * PI) / 2, lod);
      if (lod === 0)
        mb.use(W, M.METAL_PANEL).box(
          ax + r * 17 - 1.5,
          6.25,
          s > 0 ? 17.4 : -18.9,
          ax + r * 17 + 1.5,
          9.05,
          s > 0 ? 18.9 : -17.4,
          'xXyY',
        );
    }
    if (!lod) {
      for (const s of [1, -1]) wallText0(mb, String((s > 0 ? 901 : 801) + b.i), 9, 8.2, s * 18.28, 1.5, s);
    }
  },
  shed(mb, b, lod, rng) {
    const { w, d, h } = b,
      X = w / 2,
      Z = d / 2;
    mb.use(b.hex, M.METAL_PANEL).box(-X, 0, -Z, X, h, Z, 'xXzZ');
    if (lod === 2) {
      mb.use(0xb9cbd6, M.ROOF_METAL).box(-X, h, -Z, X, h, Z, 'Y');
      return;
    }
    roofTop(mb, -X, -Z, X, Z, h, 0xb9cbd6, b.hex);
    mb.use(0xcfe6f4, M.GLASS_ROOF);
    for (let i = 0; 18 + i * 25 < w; i++)
      mb.box(-X + 12 + i * 25, h, -Z + 6, -X + 16 + i * 25, h + 0.5, Z - 6, 'xXYzZ');
    const band = [0x2f6fd0, 0xe5522f, 0x3f8a5e][(b.no - 1) % 3];
    for (const s of [1, -1])
      onWall(mb, s * -X, s * Z, s * X, s * Z, () =>
        mb.use(band, M.PLAIN).box(0, h - 3.2, 0, w, h - 1.9, lod ? 0.12 : 0.06, 'yYZ'),
      );
    loadingDock(mb, -X + 26, X - 10, 0, Z, { depth: 0, dockH: 1.2, doorH: 4 }, rng, lod);
    mb.facadeBox(
      -X,
      Z,
      -X + 22,
      Z + 10,
      0,
      13,
      { f: M.WIN_RIBBON, l: M.WIN_RIBBON, r: M.WIN_RIBBON },
      3.4,
      3.25,
      0xf0ede4,
    );
    roofTop(mb, -X, Z + 0.05, -X + 22, Z + 10, 13); // offices
    onWall(mb, X, -Z, -X, -Z, (L) => {
      for (let i = 0; 20 + i * 18 < L - 3; i++)
        rollerDoor(
          mb,
          12 + i * 18,
          20 + i * 18,
          0,
          0,
          7,
          { open: (i * 5 + b.no) % 4 === 0 ? 0.8 : 0, hex: 0xe3e8ec },
          lod,
        );
      void L;
      if (!lod) wallText(mb, 'SEIKAI CARGO ' + b.no, L / 2, Math.max(h - 7.4, 7.9), 0.07, 3.4, band, { centre: true });
    });
    if (lod === 0) wallText(mb, String(b.no), -X + 11, 5, Z + 10.07, 5, band, { centre: true });
    for (let i = 0; i < 40; i++) {
      const x = -X + 28.3 + i * 4.65;
      if (x > X - 13) break;
      if (rng.chance(0.42))
        prop(
          mb,
          rng.pick(['truck_box', 'truck_wing', 'truck_container', 'truck_trailer']),
          x,
          0,
          Z + rng.pick([6.6, 8.6]) + 0 + 2.4,
          0,
          1,
          i * 7 + 1,
        );
    }
  },
  gaterm(mb, b, lod, rng) {
    const { w, d, h } = b,
      X = w / 2,
      Z = d / 2;
    if (lod === 2) {
      mb.facadeBox(-X, -Z, X, Z, 0, h, M.CURTAIN_BLUE, 4, 4, 0xb5d8f2);
      mb.use(0xeef2f4, M.ROOF_METAL).box(-X, h, -Z, X, h, Z, 'Y');
      return;
    }
    mb.facadeBox(
      -X + 3,
      -Z + 4,
      X - 3,
      Z - 8,
      0,
      h - 1.4,
      { f: M.CURTAIN_GRID, r: M.CURTAIN_GRID, l: M.CURTAIN_GRID, b: M.WIN_RIBBON },
      4,
      4.2,
      0xa9d3e8,
    );
    mb.use(0xeef2f4, M.ROOF_METAL).box(-X, h - 1.4, -Z + 1, X, h - 0.6, Z, 'xXyYzZ');
    mb.use(0xb98a5e, M.WOOD).box(-X + 0.5, h - 1.52, Z - 7.9, X - 0.5, h - 1.42, Z - 0.5, 'xXyZ');
    mb.use(STEEL, M.PLAIN);
    for (let i = 0; i < 9; i++) mb.cyl(-X + 4 + i * ((w - 8) / 8), 0, Z - 2.4, 0.2, h - 1.52, 8, { cap: false });
    roofClutter(mb, -X + 6, -Z + 6, X - 6, Z - 10, h - 0.6, rng, { density: 0.3, home: false }, lod);
    if (!lod) wallText(mb, 'SEIKAI GA', 0, h - 0.55, Z - 3, 2, 0x2f5fb8, { centre: true });
  },
  firestation(mb, b, lod, rng) {
    const { w, d, h } = b,
      X = w / 2,
      Z = d / 2,
      R = 0xd9583f;
    if (lod === 2) {
      mb.use(0xf0ece2, M.PLASTER).box(-X, 0, -Z, X, h, Z);
      mb.use(R).box(X - 9, h, -Z, X - 2, h + 12, -Z + 7);
      return;
    }
    mb.use(0xf4f1ea, M.PLASTER).box(-X, 0, -Z, X, h, Z, 'xXzZ');
    roofTop(mb, -X, -Z, X, Z, h, 0x9dbfa2, 0xf4f1ea);
    mb.use(R, M.PLAIN).box(-X + 0.2, h - 1.9, Z, X - 12, h - 1.1, Z + 0.4, 'xXyYZ');
    for (let i = 0; i < 6; i++)
      rollerDoor(
        mb,
        -X + 3 + i * 10,
        -X + 10.4 + i * 10,
        0,
        Z,
        6,
        { hex: R, open: i === 2 || i === 4 ? 0.86 : 0 },
        lod,
      );
    {
      const o = Z + (lod ? 0.12 : 0.06);
      mb.facade(X - 12.8, o, X - 0.2, o, 0.2, h - 0.1, M.WIN_RIBBON, 3, 3.3, 0xf4f1ea);
    }
    mb.use(R, M.PLASTER).box(X - 9, h, -Z + 1, X - 2, h + 13, -Z + 8, 'xXzZ');
    mb.facadeBox(X - 10, -Z, X - 1, -Z + 9, h + 13, h + 16.4, M.WIN_RIBBON, 1.6, 3.4, 0xe9eef2);
    mb.use(0xb5c0c8, M.ROOF_FLAT).box(X - 10.5, h + 16.4, -Z - 0.5, X - 0.5, h + 16.9, -Z + 9.5, 'xXyYzZ');
    if (!lod) wallText(mb, 'FIRE', -X + 22, h - 0.95, Z + 0.35, 1.7, R);
    roofClutter(mb, -X + 2, -Z + 2, X - 12, Z - 2, h, rng, { density: 0.3, home: false, solar: true }, lod);
    for (const [i, id] of [
      [0, 'firetruck'],
      [2, 'firetruck_ladder'],
      [4, 'firetruck'],
      [5, 'ambulance'],
    ])
      prop(mb, id, -X + 6.7 + i * 10, 0, Z + 9, 0, 1, i + 1);
  },
  radar(mb, b, lod) {
    mb.use(SLAB, M.CONCRETE).box(-b.w / 2, -0.6, -b.d / 2, b.w / 2, 0.05, b.d / 2);
    const h = 22,
      r = (y) => lerp(5, 2.6, y / h);
    mb.use(0xe5522f, M.PLAIN);
    if (lod === 2) {
      mb.box(-2.6, 0.05, -2.6, 2.6, h, 2.6, 'xXzZ');
    } else
      for (let k = 0; k < 5; k++) {
        const y0 = 0.05 + (k * h) / 5,
          y1 = ((k + 1) * h) / 5;
        mb.use(k % 2 ? 0xfafaf5 : 0xe5522f, M.PLAIN);
        for (let i = 0; i < 4; i++) {
          const c = [
              [1, 1],
              [1, -1],
              [-1, -1],
              [-1, 1],
            ],
            [ax, az] = c[i],
            [bx, bz] = c[(i + 1) % 4],
            P = (x, z, y) => [x * r(y), y, z * r(y)];
          beam(mb, P(ax, az, y0), P(ax, az, y1), 0.36, 0.36, false);
          if (!lod) {
            beam(mb, P(ax, az, y0 + 0.2), P(bx, bz, y1 - 0.2), 0.16, 0.16, false);
            beam(mb, P(bx, bz, y0 + 0.2), P(ax, az, y1 - 0.2), 0.13, 0.13, false);
          }
        }
      }
    mb.use(0xdfe5ea, M.PLAIN)
      .box(-4, h, -4, 4, h + 0.4, 4, 'xXyYzZ')
      .cyl(0, h + 0.4, 0, 0.9, 1.8, 10);
    mb.push()
      .translate(0, h + 2.2, 0)
      .rotateY(0.7)
      .use(0xf08a3c, M.PLAIN)
      .box(-6.2, 0.3, 0.6, 6.2, 3.2, 1, 'xXyYzZ');
    mb.box(-2.6, 3.6, 0.6, 2.6, 4.4, 0.9, 'xXyYzZ');
    mb.use(STEEL).box(-0.5, 0, -1.2, 0.5, 2.4, 0.6, 'xXyYz');
    mb.pop();
    if (!lod)
      for (const [x0, z0, x1, z1] of [
        [-4, -4, 4, -4],
        [4, -4, 4, 4],
        [4, 4, -4, 4],
        [-4, 4, -4, -4],
      ])
        beam(mb.use(0x8b99a8), [x0, h + 1.45, z0], [x1, h + 1.45, z1], 0.07);
    mb.use(W, M.PLASTER).box(6, 0.05, -10, 11.5, 3.4, -3);
    if (!lod) {
      mb.use(0x8b99a8, M.PLAIN);
      mb.push().translate(-9, 0.05, -8).use(W, M.PLASTER).sphere(0, 2.4, 0, 2.4, 14, 10).pop();
    }
  },
  met(mb, b, lod, rng) {
    if (lod === 2) return;
    mb.use(0x9fcb74, M.GRASS).box(-b.w / 2, -0.6, -b.d / 2, b.w / 2, 0.08, b.d / 2);
    mb.use(W, M.PLAIN);
    for (let i = 0; i < 4; i++) {
      const x = -15 + i * 9;
      mb.cbox(x, 1.3, -4, 1, 1, 1, 'xXyYzZ');
      for (const s of [-0.4, 0.4]) mb.cbox(x + s, 0.08, -4, 0.08, 1.22, 0.08, 'xXzZ');
      mb.cyl(x + 2, 0.08, 4, 0.25, 0.9, 8);
    }
    mb.use(0xe5522f).cyl(14, 0.08, 6, 0.12, 10, 6, { r1: 0.05 });
    void rng;
    if (!lod) {
      mb.use(STEEL);
      beam(mb, [13, 9.6, 6], [15, 9.6, 6], 0.06);
    }
  },
  training(mb, b, lod) {
    mb.use(0xc9c4b4, M.GRAVEL).cyl(0, -0.6, 0, 40, 0.66, lod ? 16 : 40);
    mb.use(0xb3b9c2, M.CONCRETE).cyl(0, 0.06, 0, 24, 0.1, lod ? 12 : 32, { r1: 24 });
    if (lod === 2) return;
    mb.use(0x8c6a5a, M.RUST)
      .push()
      .translate(-14, 2.6, 0)
      .rotateZ(-PI / 2)
      .cyl(0, 0, 0, 2.1, 28, lod ? 6 : 12, { capBottom: true })
      .pop();
    mb.use(0x7a6a62, M.RUST).box(-3, 1.5, -13, 3, 1.9, 13, 'xXyYzZ').box(-13.8, 4.6, -0.2, -9.5, 9, 0.2, 'xXYzZ');
    for (const x of [-10, 0, 10]) mb.cbox(x, 0.16, 0, 1.4, 0.7, 2.4, 'xXzZ');
  },
  /** Basin for rain water: low grass bank with a gravel path on top, natural outline, a paler band along the shore. All of it lies above the lawn. */
  pond(mb, b, lod, rng) {
    const n = lod === 2 ? 28 : lod ? 48 : 96,
      L = pondLine(b, n),
      ring = (o, y) =>
        L.map(([x, z]) => {
          const k = 1 + o / Math.hypot(x, z);
          return [x * k, y, z * k];
        }),
      R = [ring(9, -0.25), ring(5, 0.8), ring(2.2, 0.8), ring(-0.9, 0.2)],
      C = [
        [0x9fcb74, M.GRASS],
        [0xd9d1ba, M.GRAVEL],
        [0xc8c9a4, M.GRASS],
      ];
    const band = (A, B) => {
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        mb.quad(A[i], A[j], B[j], B[i]);
      }
    };
    for (let k = 0; k < 3; k++) {
      mb.use(...C[k]);
      band(R[k], R[k + 1]);
    }
    const y = 0.42,
      W0 = ring(0.26, y),
      W1 = ring(lod ? -8 : -6.5, y);
    mb.use(0x8fd3ec, M.WATER_STILL);
    band(W0, W1);
    mb.use(0x55abe6, M.WATER_STILL);
    for (let i = 0; i < n; i++) mb.tri([0, y, 0], W1[i], W1[(i + 1) % n]);
    if (lod < 2)
      for (let i = 0; i < 46; i++) {
        const k = Math.floor(rng.next() * L.length),
          q = L[k],
          o = 1 + rng.f(10, 16) / Math.hypot(q[0], q[1]),
          id = rng.pick(['bush_a', 'bush_b', 'bush_a']),
          sc = rng.f(0.6, 1.1);
        if (lod === 0 || i % 2) prop(mb, id, q[0] * o, 0, q[1] * o, i, sc);
      }
  },
  gse(mb, b, lod, rng) {
    const { w, d, h } = b,
      X = w / 2,
      Z = d / 2;
    mb.use(0xdfe6ea, M.CORRUGATED).box(-X, 0, -Z, X, h, Z, 'xXzZ');
    if (lod === 2) {
      mb.box(-X, h, -Z, X, h, Z, 'Y');
      return;
    }
    roofTop(mb, -X, -Z, X, Z, h, 0xa9c4d8, 0xdfe6ea);
    for (let i = 0; i * 7 + 7 < w; i++)
      rollerDoor(
        mb,
        -X + 1.4 + i * 7,
        -X + 6.4 + i * 7,
        0,
        Z,
        4.6,
        { open: rng.chance(0.4) ? 0.85 : 0, hex: 0xf2c33c },
        lod,
      );
    for (let i = 0; i * 7 + 7 < w; i++)
      if (rng.chance(0.6))
        prop(
          mb,
          rng.pick(['airport_tug', 'gse_belt', 'airport_pushback', 'gse_gpu', 'gse_stairs']),
          -X + 3.9 + i * 7,
          0,
          Z + 9,
          rng.chance(0.5) ? 0 : PI,
          1,
          i + 1,
        );
  },
  runup(mb, b, lod) {
    // engine test pen: three walls of noise absorbing panels leaning outwards
    const X = b.w / 2,
      Z = b.d / 2,
      h = b.h,
      wl = (x0, z0, x1, z1) =>
        onWall(mb, x0, z0, x1, z1, (L) => {
          mb.use(0xb9cbd6, M.METAL_PANEL).quad([0, 0, 3], [L, 0, 3], [L, h, 0], [0, h, 0]);
          mb.use(0xa9bccb, M.CORRUGATED)
            .quad([L, 0, -1], [0, 0, -1], [0, h, -0.4], [L, h, -0.4])
            .quad([0, h, 0], [L, h, 0], [L, h, -0.4], [0, h, -0.4])
            .tri([L, 0, 3], [L, 0, -1], [L, h, -0.2])
            .tri([0, 0, -1], [0, 0, 3], [0, h, -0.2]);
          if (!lod) {
            mb.use(0x7f93a8, M.PLAIN);
            for (let i = 1; i < L / 6; i++) beam(mb, [i * 6, 0, -4], [i * 6, h * 0.8, -0.7], 0.3, 0.3);
          }
        });
    wl(-X + 4, -Z + 5, X - 4, -Z + 5);
    wl(-X + 5, Z - 2, -X + 5, -Z + 6);
    wl(X - 5, -Z + 6, X - 5, Z - 2);
  },
  fuel(mb, b, lod, rng) {
    const cols = [-184, -110, -36, 38, 112, 186];
    let k = 0;
    for (const x of cols)
      for (const z of [-330, -250, -170, -90, 90, 170, 250, 330]) {
        k++;
        const R = Math.abs(z) > 300 ? 17 : Math.abs(z) < 100 ? 24 : 21,
          h = lerp(12, 17.5, ((k * 7) % 5) / 4),
          sg = lod === 2 ? 10 : lod ? 18 : 32;
        if ((k * 5) % 23 === 7) continue;
        mb.use(k % 5 ? 0xf0f2ef : 0xdfe9e2, M.METAL_PANEL).cyl(x, 0, z, R, h, sg, { cap: false });
        mb.use(0xdde3e6, M.ROOF_METAL).cyl(x, h, z, R, 2.2, sg, { r1: 0.6 });
        if (lod === 2) continue;
        if (!lod) {
          mb.use(0x8b99a8, M.PLAIN);
          for (let i = 0; i < 20; i++) {
            const a = 0.3 + i * 0.075,
              c = 0.3 + (i + 1) * 0.075,
              y = (i * h) / 20;
            beam(
              mb,
              [x + Math.cos(a) * (R + 0.55), y + 0.25, z - Math.sin(a) * (R + 0.55)],
              [x + Math.cos(c) * (R + 0.55), y + h / 20 + 0.25, z - Math.sin(c) * (R + 0.55)],
              0.9,
              0.12,
              false,
            );
          }
          mb.use(k % 2 ? 0x2f6fd0 : 0xe5522f, M.PLAIN).cyl(x, h - 2, z, R + 0.05, 1, sg, { cap: false });
        }
      }
    if (lod === 2) return;
    mb.use(0xc3c9cc, M.CONCRETE);
    for (const s of [1, -1]) {
      const q = [
        [-212, s * 60],
        [212, s * 60],
        [212, s * 372],
        [-212, s * 372],
      ];
      strip(mb, s > 0 ? q : q.slice().reverse(), 0.5, 0, 1.3, { closed: true });
    }
    mb.use(0xf0ede4, M.PLASTER).box(-60, 0, -22, -20, 6, -6, 'xXzZY');
    mb.facade(-60, -5.95, -20, -5.95, 0.8, 4.4, M.WIN_RIBBON, 4, 3.6, 0xf0ede4);
    for (let i = 0; i < (lod ? 4 : 10); i++) {
      mb.use(i % 3 ? STEEL : 0x6fb45c, M.PLAIN).tube(
        [
          [-215, 0.9, 10 + i * 0.9],
          [120 - i * 0.9, 0.9, 10 + i * 0.9],
          [120 - i * 0.9, 0.9, 40],
        ],
        0.24,
        lod ? 4 : 6,
      );
    }
    mb.use(SLAB, M.CONCRETE);
    for (let i = 0; i < 30; i++) mb.cbox(-210 + i * 11, 0, 14.2, 0.4, 0.62, 11, 'xXzZY');
    for (let i = 0; i < 7; i++)
      prop(mb, 'truck_tanker', 140 + (i % 4) * 12, 0, i > 3 ? 24 : -14, i > 3 ? PI : 0, 1, i + 3);
    void rng;
    mb.use(0xe9eef0, M.PLAIN).box(130, 6, -26, 186, 6.6, -2, 'xXyYzZ');
    for (const x of [133, 158, 183]) for (const z of [-24, -4]) mb.cyl(x, 0, z, 0.3, 6, 8, { cap: false });
  },
  block(mb, b, lod, rng) {
    const { w, d, h, use } = b,
      X = w / 2,
      Z = d / 2,
      ind = use === 'depot' || use === 'mail' || use === 'cater';
    if (ind) {
      const hex = rng.pick([0xe3e8ec, 0xefe9da, 0xd9e4ea, 0xe0e6dc]),
        band = rng.pick([0x2f6fd0, 0xe5522f, 0x3f8a5e, 0xf08a3c, 0x7b5cb8]);
      mb.use(hex, M.METAL_PANEL).box(-X, 0, -Z, X, h, Z, 'xXzZ');
      if (lod === 2) {
        mb.use(0xb5c0c8, M.ROOF_FLAT).box(-X, h, -Z, X, h, Z, 'Y');
        return;
      }
      roofTop(mb, -X, -Z, X, Z, h, rng.pick([0xc3ccd2, 0xa9c4d8, 0x9dbfa2]), hex);
      for (const s of [1, -1])
        onWall(mb, s * -X, s * Z, s * X, s * Z, () =>
          mb.use(band, M.PLAIN).box(0, h - 2.6, 0, w, h - 1.6, lod ? 0.12 : 0.06, 'yYZ'),
        );
      loadingDock(mb, -X + 20, X - 4, 0, Z, { depth: use === 'mail' ? 2 : 0, dockH: 1.1 }, rng, lod);
      mb.facade(
        -X + 0.5,
        Z + (lod ? 0.12 : 0.06),
        -X + 18,
        Z + (lod ? 0.12 : 0.06),
        0.3,
        h - 3,
        M.WIN_RIBBON,
        3,
        3.2,
        hex,
      );
      roofClutter(mb, -X + 2, -Z + 2, X - 2, Z - 2, h, rng, { density: 0.25, big: true, solar: true }, lod);
      if (!lod)
        wallText(
          mb,
          { depot: 'ENYO LOGI', mail: 'SEIKAI POST', cater: 'SKY KITCHEN' }[use],
          X - 40,
          h - 6.2,
          Z + 0.07,
          2.4,
          band,
        );
      return;
    }
    const mat = {
        hotel: M.WIN_HOTEL,
        office: rng.pick([M.CURTAIN_BLUE, M.WIN_RIBBON, M.CURTAIN_FINS]),
        school: M.WIN_SCHOOL,
      }[use],
      hex = { hotel: rng.pick([0xf4ead8, 0xeadfd0, 0xf0ece6]), office: 0xb5d8f2, school: 0xf0ede4 }[use],
      ph = use === 'school' ? 0 : 6;
    if (lod === 2) {
      mb.facadeBox(-X, -Z, X, Z, 0, h, mat, 3.6, 3.3, hex);
      mb.use(0xc3ccd2, M.ROOF_FLAT).box(-X, h, -Z, X, h, Z, 'Y');
      return;
    }
    const x0 = -X + (ph ? 3 : 0),
      x1 = X - (ph ? 3 : 0),
      z0 = -Z + (ph ? 2 : 0),
      z1 = Z - (ph ? 6 : 0);
    if (ph) {
      mb.facadeBox(
        -X,
        -Z,
        X,
        Z,
        0,
        ph,
        { f: M.STORE_GLASS, l: M.WIN_RIBBON, r: M.WIN_RIBBON, b: M.WIN_RIBBON },
        4,
        ph,
        0xe9edee,
      );
      mb.use(0xc9d1d6, M.ROOF_FLAT).box(-X, ph, -Z, X, ph, Z, 'Y');
      mb.use(0xf2f4f3, M.PLASTER);
      strip(
        mb,
        [
          [-X + 0.2, Z - 0.2],
          [X - 0.2, Z - 0.2],
          [X - 0.2, -Z + 0.2],
          [-X + 0.2, -Z + 0.2],
        ],
        0.36,
        ph,
        ph + 0.9,
        { closed: true },
      );
      mb.use(0xe9eef2, M.PLAIN).box(-8, 4.2, Z, 8, 4.7, Z + 5, 'xXyYZ');
      for (const s of [-7, 7]) mb.cyl(s, 0, Z + 4.4, 0.2, 4.2, 8, { cap: false });
    }
    mb.facadeBox(x0, z0, x1, z1, ph, h, mat, 3.6, 3.3, hex);
    roofTop(mb, x0, z0, x1, z1, h);
    roofClutter(mb, x0 + 1, z0 + 1, x1 - 1, z1 - 1, h, rng, { density: 0.6, big: true }, lod);
    if (!lod && use === 'hotel')
      wallText(mb, 'HOTEL', 0, h + 0.2, z1 - 1.4, 3.2, 0xe5722f, { centre: true, mat: M.EMISSIVE, p0: 40 });
  },
  garage(mb, b, lod, rng) {
    const { w, d } = b,
      X = w / 2,
      Z = d / 2,
      fh = 3.3,
      n = 5,
      H = n * fh;
    mb.facadeBox(-X, -Z, X, Z, 0, H, M.PARKING_DECK, 8, fh, 0xe6e9e8);
    mb.use(0xb9bec6, M.ASPHALT).box(-X, H, -Z, X, H, Z, 'Y');
    if (lod === 2) return;
    mb.use(0xeceeed, M.CONCRETE);
    strip(
      mb,
      [
        [-X + 0.15, Z - 0.15],
        [X - 0.15, Z - 0.15],
        [X - 0.15, -Z + 0.15],
        [-X + 0.15, -Z + 0.15],
      ],
      0.3,
      H,
      H + 1.1,
      { closed: true },
    );
    for (let i = 0; i < 6; i++) {
      const z = -Z + 4 + i * 18.5;
      if (z + 14 > Z) break;
      parkedCars(mb, -X + 14, X - 14, z + 0.1, H, { dir: 1, fill: 0.3, stops: false }, rng, lod);
      parkedCars(mb, -X + 14, X - 14, z - 0.1, H, { dir: -1, fill: i ? 0.3 : 0, lines: i > 0, stops: false }, rng, lod);
    }
    for (const s of [1, -1]) {
      const c = [s * (X - 6), s * (Z - 6)];
      mb.facadeBox(c[0] - 4, c[1] - 4, c[0] + 4, c[1] + 4, H, H + 4.4, M.CURTAIN_GRID, 2, 2.2, 0xa9d3e8);
      mb.use(0xe5522f, M.PLAIN).box(c[0] - 4.5, H + 4.4, c[1] - 4.5, c[0] + 4.5, H + 4.9, c[1] + 4.5, 'xXyYzZ');
    }
    if (!lod) wallText(mb, b.label || 'P1', 0, H - 0.2, Z + 0.08, 4.4, 0x2f5fb8, { centre: true });
  },
  expo(mb, b, lod, rng) {
    const { w, d, h } = b,
      X = w / 2,
      Z = d / 2,
      H = h * 0.62,
      n = 5,
      bw = w / n;
    mb.use(0xeef1f2, M.METAL_PANEL).box(-X, 0, -Z, X, H, Z, 'xXz');
    mb.facade(-X, Z, X, Z, 0, H, M.CURTAIN_GRID, 5, 4.3, 0xa9d3e8);
    for (let i = 0; i < n; i++)
      barrelRoof(
        mb,
        -X + i * bw,
        -Z,
        -X + (i + 1) * bw,
        Z,
        H,
        { rise: h - H, axis: 'z', hex: i % 2 ? 0xa9c4d8 : 0xc3d6e2, wall: 0xdfeaf2, over: 1.2, seg: 10 },
        lod,
      );
    if (lod < 2) {
      mb.use(0xf4f5f2, M.PLAIN).box(-X + 6, 4.4, Z, X - 6, 4.9, Z + 5, 'xXyYZ');
      for (let i = 0; i < 14; i++) mb.cyl(-X + 8 + i * ((w - 16) / 13), 0, Z + 4.4, 0.2, 4.4, 8, { cap: false });
      if (!lod) wallText(mb, 'SEIKAI SKY HALL', 0, 5.2, Z + 4.6, 3, 0x2f5fb8, { centre: true });
    }
    void rng;
  },
  plant(mb, b, lod, rng) {
    const X = b.w / 2,
      Z = b.d / 2;
    mb.use(0xe3e8ea, M.CORRUGATED).box(-X + 4, 0, -Z + 4, 14, 17, Z - 30);
    mb.use(0x6fb1d8, M.PLAIN).box(-X + 3.9, 12, -Z + 3.9, 14.1, 14, Z - 29.9, 'xXzZ');
    for (let i = 0; i < 4; i++) {
      const x = 28 + (i % 2) * 21,
        z = -Z + 16 + (i >> 1) * 23;
      mb.use(0xdfe5e6, M.CONCRETE).cyl(x, 0, z, 9, 9, lod === 2 ? 8 : 24, { r1: 6.6, cap: false });
      mb.cyl(x, 9, z, 6.6, 3, lod === 2 ? 8 : 24, { r1: 7.4, cap: false });
      if (lod < 2) mb.use(DARK, M.PLAIN).cyl(x, 9, z, 6.4, 0.5, 24);
    }
    for (const x of [-34, -22]) {
      mb.use(0xfafaf5, M.CONCRETE).cyl(x, 0, Z - 16, 2.2, 14, lod ? 8 : 16, { r1: 1.9, cap: false });
      mb.use(0xe5522f).cyl(x, 14, Z - 16, 1.9, 10, lod ? 8 : 16, { r1: 1.6, cap: false });
      mb.use(0xfafaf5).cyl(x, 24, Z - 16, 1.6, 9.5, lod ? 8 : 16, { r1: 1.4 });
    }
    if (lod === 0) {
      mb.use(STEEL, M.PLAIN).tube(
        [
          [-34, 5, Z - 18.3],
          [-34, 5, Z - 26],
          [0, 5, Z - 26],
          [0, 5, Z - 31],
        ],
        0.6,
        8,
      );
      mb.use(0x6fb45c).tube(
        [
          [14, 4, -10],
          [22, 4, -10],
          [22, 4, 12],
        ],
        0.5,
        8,
      );
    }
    void rng;
    void chimney;
  },
  sewage(mb, b, lod) {
    const n = lod === 2 ? 12 : lod ? 20 : 40;
    for (let i = 0; i < 3; i++)
      for (let j = 0; j < 3; j++) {
        const x = -86 + i * 66,
          z = -72 + j * 62;
        mb.use(0xd3d9da, M.CONCRETE).cyl(x, 0, z, 24, 2.6, n, { cap: false });
        const k = mb.nv;
        for (let q = 0; q <= n; q++) {
          const a = (q / n) * 2 * PI,
            c = Math.cos(a),
            s = -Math.sin(a);
          mb.v(x + c * 24, 2.6, z + s * 24, 0, 1, 0);
          mb.v(x + c * 23.2, 2.6, z + s * 23.2, 0, 1, 0);
        }
        for (let q = 0; q < n; q++) {
          const a = k + q * 2;
          mb.i3(a, a + 2, a + 1);
          mb.i3(a + 1, a + 2, a + 3);
        }
        mb.use(j === 1 ? 0x9cc7a0 : 0x7fc0d8, M.WATER_STILL).cyl(x, 0.02, z, 23.2, 2.1, n);
        if (lod === 0) {
          mb.use(0x8b99a8, M.PLAIN);
          beam(mb, [x - 23, 2.9, z], [x + 23, 2.9, z], 1.1, 0.25);
          mb.use(STEEL).cyl(x, 2.12, z, 0.9, 0.65, 10);
        }
      }
    mb.use(0xf0ede4, M.PLASTER).box(94, 0, -96, 118, 6, -30);
    mb.use(0x9dbfa2, M.CONCRETE).cyl(106, 0, 6, 11, 5, n).cyl(106, 0, 40, 11, 5, n);
  },
};
const wallText0 = (mb, s, x, y, z, h, side) => {
  mb.push();
  if (side < 0) mb.translate(x, 0, z).rotateY(PI).translate(-x, 0, -z);
  wallText(mb, s, x, y, z, h, 0x33497f, { centre: true });
  mb.pop();
};
export { roofTop };
export const buildSite = (mb, b, lod, rng) => KIND[b.kind]?.(mb, b, lod, rng);
export { sheet };
