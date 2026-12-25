// Buses and vans. Doors are on the left (kerb) side, +x; the driver sits on the right, -x.
import {
  S,
  paint,
  plain,
  hull,
  slab,
  panel,
  pill,
  mirrorCols,
  both,
  wheel,
  wheelFar,
  limb,
  rbox,
  set,
  numberPlate,
  blob,
  farBody,
  onSurface,
} from './vehicles.kit.js';
import { M } from '../../core/matids.js';

const PI = Math.PI,
  CREAM = plain(0xf7f3e8, 100),
  T = paint(10),
  GL = S.glass,
  CEILING = plain(0xfff0cc, 130, M.EMISSIVE); // strip light of the saloon, seen at night
/** Dot matrix display: dark board with amber glyph blocks. Centre c, facing yaw. */
export function display(mb, c, yaw, w, h, seed = 3, off = 0.03) {
  const f = mb.ni;
  panel(mb, c, yaw, pill(w, h), S.dark, { off });
  const P = (u, v) => onSurface(mb, c, yaw, u, v, 0.022, f),
    glyph = (u0, u1, v0, v1) => mb.quad(P(u0, v0), P(u1, v0), P(u1, v1), P(u0, v1));
  set(mb, S.amber);
  let u = -w / 2 + 0.05;
  const g = h * 0.28;
  glyph(u, u + h * 0.35, -g, g);
  u += h * 0.62;
  for (let i = 0; u + h * 0.5 < w / 2; i++) {
    const b = (seed * (i + 3)) % 3;
    if (b === 0) {
      glyph(u, u + h * 0.42, g * 0.35, g);
      glyph(u, u + h * 0.42, -g, -g * 0.3);
    } else if (b === 1) {
      glyph(u, u + h * 0.16, -g, g);
      glyph(u + h * 0.24, u + h * 0.42, -g, g * 0.4);
    } else glyph(u, u + h * 0.42, -g * 0.8, g * 0.8);
    u += h * 0.56;
  }
}
/** Rows of side windows between z0 and z1 (front to rear) with pillars: marks for hull(). */
const rows = (za, zb, n, pw = 0.09) => {
  const o = [],
    s = (za - zb) / n;
  for (let i = 0; i < n; i++) {
    o.push([za - i * s, 'win' + (i % 2)], [za - (i + 1) * s + pw, 'pil']);
  }
  return o;
};
export const lampsBig = (mb, w, z1, bow, y, o = {}) =>
  both((s) => {
    panel(
      mb,
      [s * w * (o.x ?? 0.78), y, z1 - bow * 0.5],
      s * 0.12,
      mirrorCols(pill(o.w ?? 0.34, o.h ?? 0.2, o.r ?? 0.06, 2), s),
      S.head,
      { rim: S.trim, bow: 0.012 },
    );
  });
export const bigMirror = (mb, w, y, z, st = S.dark, drop = 0.36) =>
  both((s) => {
    limb(
      mb,
      [
        [s * (w - 0.1), y, z - 0.05, 0.02],
        [s * (w + 0.12), y + 0.02, z + 0.16, 0.02],
        [s * (w + 0.13), y - 0.1, z + 0.18, 0.02],
      ],
      S.dark,
      4,
      false,
    );
    set(mb, st).box(
      s * (w + 0.13) - 0.09,
      y - 0.1 - drop,
      z + 0.12,
      s * (w + 0.13) + 0.09,
      y - 0.09,
      z + 0.23,
      'xXyYzZ',
    );
  });
const tailCol = (mb, w, z0, y, h) =>
  both((s) => {
    panel(mb, [s * (w - 0.17), y, z0], PI, pill(0.13, h, 0.03), S.tail);
    panel(mb, [s * (w - 0.17), y - h / 2 - 0.09, z0], PI, pill(0.13, 0.09), S.blink);
  });

export function busCity(mb, lod, v = {}) {
  const L = v.L || 10.5,
    H = v.H || 3.1,
    W = v.W || 2.5,
    w = W / 2,
    F = L / 2,
    R = -F,
    r = v.r || 0.48,
    zf = F - (v.of || 2.55),
    zr = R + (v.or || 2.65),
    by = 1.2 * (H / 3.1),
    wy = 2.42 * (H / 3.1),
    sill = 0.3;
  if (lod === 2) return farBody(mb, w, 0.3, by, wy, H, R, F, T, GL, CREAM);
  const dz = [F - 0.42, F - 1.42],
    mid = v.oneDoor ? null : [zf - 2.05, zf - 3.35];
  const style = (b, t, s) => {
    const door = s > 0 && (t === 'doorA' || (t === 'doorB' && mid)),
      glass = t[0] === 'w' || t === 'front' || t === 'fc' || (t === 'doorA' && !door) || (t === 'doorB' && !door);
    if (door && b !== 'roof' && b !== 'edge' && b !== 'head') return { ...GL, s: 170 };
    if (b === 'sill') return T;
    if (b === 'stripe') return CREAM;
    if (b === 'glass') return t === 'pil' || t === 'rc' ? S.dark : t === 'rear' ? GL : glass ? GL : T;
    return b === 'head' ? (t === 'front' || t === 'fc' ? S.dark : CREAM) : CREAM;
  };
  if (lod === 1) {
    set(mb, S.under).box(-w + 0.25, 0.14, R + 0.4, w - 0.25, sill, F - 0.4, 'xXzZ');
    const P = (y0, y1, st, stF = st) => {
      set(mb, st).box(-w, y0, R, w, y1, F, 'xXz');
      set(mb, stF).box(-w, y0, R, w, y1, F, 'Z');
    };
    P(sill, 1.04, T);
    P(1.04, by, CREAM);
    P(by, wy, GL);
    P(wy, H, CREAM, S.dark);
    set(mb, CREAM).box(-w, sill, R, w, H, F, 'Y');
    both((s) => {
      set(mb, S.head).box(s * w * 0.62 - 0.2, 0.66, F, s * w * 0.62 + 0.2, 0.9, F + 0.1, 'xXYyZ');
      set(mb, S.tail).box(s * w * 0.8 - 0.12, 0.7, R - 0.1, s * w * 0.8 + 0.12, 1.0, R, 'xXYyz');
      for (const z of [zf, zr]) wheelFar(mb, s * (w + 0.1), z, r, 0.1, s, false);
    });
    return;
  }
  const marks = [
    [F, 'win0'],
    [dz[0], 'doorA'],
    [dz[1], 'pil'],
    [dz[1] - 0.09, 'win1'],
    [zf - 0.35, 'pil'],
    [zf - 0.44, 'win0'],
    ...(mid
      ? [
          [mid[0] + 0.09, 'pil'],
          [mid[0], 'doorB'],
          [mid[1], 'pil'],
        ]
      : []),
    ...rows((mid ? mid[1] : zf - 1.9) - 0.09, R + 0.62, v.n || 3),
    [R + 0.62, 'blank'],
  ];
  hull(mb, {
    an: 4,
    w,
    z0: R,
    z1: F,
    H,
    bow: 0.12,
    cr: 0.16,
    rr: 0.16,
    crown: 0.04,
    arches: [
      { z: zf, r, ra: r + 0.08 },
      { z: zr, r, ra: r + 0.08 },
    ],
    marks,
    rings: [
      ['sill', sill],
      ['stripe', 1.06],
      ['glass', by],
      ['head', wy],
    ],
    lean: [
      [0, 0],
      [by, -0.01],
      [H, -0.16],
    ],
    lz: 0.5,
    style,
  });
  set(mb, S.under).box(-w + 0.31, 0.2, R + 0.2, w - 0.31, 0.95, F - 0.2, 'xXyzZ');
  for (const z of [zf, zr])
    both((s) => wheel(mb, s * (w - 0.03), z, r, 0.28, s, { kind: z === zr ? 'dual' : 'steel', rim: 0.62 }));
  lampsBig(mb, w, F, 0.12, 0.72);
  both((s) => panel(mb, [s * w * 0.45, 0.72, F], 0, pill(0.12, 0.12, 0.03), S.blink));
  numberPlate(mb, [0, 0.52, F], 0, S.plateBiz);
  numberPlate(mb, [0, 0.62, R], PI, S.plateBiz);
  tailCol(mb, w, R, 0.92, 0.34);
  const dy = wy + (H - wy) * 0.36;
  display(mb, [0, dy, F - 0.13], 0, 1.5, 0.27, 5, 0.03);
  display(mb, [w, dy - 0.02, dz[1] - 0.75], PI / 2, 0.95, 0.2, 7);
  display(mb, [0.25, dy - 0.03, R], PI, 0.8, 0.2, 4);
  bigMirror(mb, w, wy + 0.12, F - 0.3);
  both((s) => {
    panel(
      mb,
      [s * 0.36, by + 0.12, F - 0.02],
      0,
      [
        [-0.32, -0.06, -0.03],
        [0.3, 0.02, 0.05],
      ],
      S.dark,
      { off: 0.025 },
    );
  });
  for (const z of [dz, mid])
    if (z) {
      const m = (z[0] + z[1]) / 2;
      slab(mb, 1, w, 0.46, wy - 0.08, m - 0.025, m + 0.025, S.dark, 0.025);
    } // door leaves
  both((s) => slab(mb, s, w, wy - 0.07, wy - 0.02, R + 0.7, F - 0.5, CEILING, 0.022));
  rbox(mb, -0.8, H - 0.05, -1.3, 0.8, H + 0.17, 0.6, 0.08, S.white);
  slab(mb, -1, w, 0.55, 0.95, zr - 1.75, zr - 0.8, S.trim, 0.022);
  panel(mb, [0, 0.88, R], PI, pill(1.1, 0.16), S.trim, { off: 0.022 });
  if (v.sign) mb.setSeed(100).sign('h', v.sign, -w - 0.03, 0.8, -0.2, 1.7, 0.42, -PI / 2);
}
export function busCoach(mb, lod) {
  const L = 12,
    H = 3.55,
    w = 1.25,
    F = 6,
    R = -6,
    r = 0.5,
    zf = F - 2.65,
    zr = R + 3.2,
    by = 1.72,
    wy = 2.95;
  if (lod === 2) return farBody(mb, w, 0.3, by, wy, H, R, F, T, S.glassDark, T);
  if (lod === 1) {
    set(mb, S.under).box(-w + 0.25, 0.14, R + 0.4, w - 0.25, 0.32, F - 0.4, 'xXzZ');
    const P = (y0, y1, st, f = 'xXzZ') => set(mb, st).box(-w, y0, R, w, y1, F, f);
    P(0.32, by - 0.25, T);
    P(by - 0.25, by, S.bluePaint, 'xXz');
    P(by - 0.25, by, S.glassDark, 'Z');
    P(by, wy, S.glassDark);
    P(wy, H, T, 'xXYzZ');
    both((s) => {
      set(mb, S.head).box(s * w * 0.62 - 0.2, 0.66, F, s * w * 0.62 + 0.2, 0.9, F + 0.1, 'xXYyZ');
      set(mb, S.tail).box(s * w * 0.8 - 0.12, 0.8, R - 0.1, s * w * 0.8 + 0.12, 1.2, R, 'xXYyz');
      for (const z of [zf, zr]) wheelFar(mb, s * (w + 0.1), z, r, 0.1, s, false);
    });
    return;
  }
  const marks = [
    [F, 'corner'],
    [F - 0.4, 'door'],
    [F - 1.3, 'pil'],
    [F - 1.4, 'winA'],
    [zf - 0.8, 'pil'],
    [zf - 0.9, 'win0'],
    [0.2, 'pil'],
    [0.1, 'win1'],
    [-1.6, 'pil'],
    [-1.7, 'win0'],
    [zr - 0.9, 'pil'],
    [zr - 1.0, 'win1'],
    [R + 0.5, 'blank'],
  ];
  hull(mb, {
    an: 4,
    w,
    z0: R,
    z1: F,
    H,
    bow: 0.16,
    cr: 0.2,
    rr: 0.22,
    crown: 0.05,
    arches: [
      { z: zf, r, ra: r + 0.08 },
      { z: zr, r, ra: r + 0.08 },
    ],
    marks,
    rings: [
      ['sill', 0.32],
      ['belt', 1.46],
      ['glass', by],
      ['head', wy],
    ],
    lean: [
      [0, 0],
      [1.2, 0],
      [H, -0.42],
    ],
    lz: 1.2,
    style: (b, t, s) => {
      const g = { ...S.glassDark };
      if (t === 'door' && s > 0 && b !== 'head' && b !== 'edge' && b !== 'roof')
        return b === 'sill' ? { ...T, s: 60 } : { ...g, s: 170 };
      if (b === 'sill') return t === 'win1' ? paint(34) : T;
      if (b === 'belt') return t === 'front' || t === 'fc' || t === 'corner' ? g : S.bluePaint;
      if (b === 'glass') return t === 'pil' ? S.dark : t === 'blank' || t === 'rc' ? T : g;
      return b === 'head' && (t === 'front' || t === 'fc') ? S.dark : T;
    },
  });
  set(mb, S.under).box(-w + 0.31, 0.2, R + 0.2, w - 0.31, 1.0, F - 0.2, 'xXyzZ');
  for (const z of [zf, zr])
    both((s) =>
      wheel(mb, s * (w - 0.03), z, r, 0.28, s, { kind: z === zr ? 'dual' : 'steel', rim: 0.62, hub: S.chrome }),
    );
  lampsBig(mb, w, F, 0.16, 0.78, { w: 0.42, h: 0.18, r: 0.05 });
  panel(mb, [0, 0.78, F], 0, pill(0.9, 0.14, 0.05, 3), S.dark);
  numberPlate(mb, [0, 0.52, F], 0, S.plateBiz);
  numberPlate(mb, [0, 0.75, R], PI, S.plateBiz);
  tailCol(mb, w, R, 1.15, 0.5);
  bigMirror(mb, w, wy - 0.1, F - 0.62, T, 0.5);
  display(mb, [0, wy + 0.17, F - 0.4], 0, 1.0, 0.2, 5);
  both((s) => {
    panel(
      mb,
      [s * 0.4, 1.62, F - 0.1],
      0,
      [
        [-0.34, -0.06, -0.03],
        [0.32, 0.03, 0.06],
      ],
      S.dark,
      { off: 0.025 },
    ); // wipers, then the livery: three slanted stripes
    for (const [z, wd, st] of [
      [0.9, 0.5, S.bluePaint],
      [0.2, 0.26, plain(0x86c5ea, 90)],
    ]) {
      panel(
        mb,
        [s * w, 0.94, z],
        (s * PI) / 2,
        mirrorCols(
          [
            [-0.35, -0.42, -0.41],
            [-0.35 + wd, -0.42, -0.42 + (0.84 * wd) / 0.7],
            [0.35, 0.42 - (0.84 * wd) / 0.7, 0.42],
            [0.35 + wd, 0.41, 0.42],
          ],
          s,
        ),
        st,
        { off: 0.022 },
      );
    }
  });
  both((s) => slab(mb, s, w, wy - 0.07, wy - 0.02, R + 0.6, F - 1.45, CEILING, 0.022));
  slab(mb, 1, w, 0.45, by - 0.32, F - 1.29, F - 0.43, { ...T, s: 60 }, 0.02);
  rbox(mb, -0.85, H - 0.06, -3.2, 0.85, H + 0.15, -1.2, 0.08, T);
  rbox(mb, -0.35, H - 0.06, 1.2, 0.35, H + 0.04, 1.9, 0.04, S.steel);
}
/** Sightseeing bus with an open upper deck. */
export function busDouble(mb, lod) {
  const L = 10.2,
    H = 3.8,
    w = 1.25,
    F = L / 2,
    R = -F,
    r = 0.48,
    zf = F - 2.4,
    zr = R + 2.7,
    y2 = 2.35,
    top = 3.18;
  if (lod === 2) return farBody(mb, w, 0.3, 1.15, 2.1, top, R, F, T, GL, T);
  if (lod === 1) {
    set(mb, S.under).box(-w + 0.25, 0.14, R + 0.4, w - 0.25, 0.3, F - 0.4, 'xXzZ');
    const P = (y0, y1, st, f = 'xXzZ') => set(mb, st).box(-w, y0, R, w, y1, F, f);
    P(0.3, 1.15, T);
    P(1.15, 2.1, GL);
    P(2.1, top, T);
    set(mb, plain(0x8fa7b8)).box(-w, 0, R, w, 2.6, F - 2.3, 'Y');
    set(mb, S.white)
      .box(-w, 0, F - 2.3, w, H, F, 'Y')
      .box(-w, top, F - 2.3, w, H, F, 'xXzZ');
    set(mb, S.orange).box(-0.9, 2.6, R + 0.6, 0.9, 3.0, F - 2.8, 'xXYzZ');
    both((s) => {
      set(mb, S.head).box(s * 0.8 - 0.2, 0.66, F, s * 0.8 + 0.2, 0.9, F + 0.1, 'xXYyZ');
      set(mb, S.tail).box(s - 0.12, 0.8, R - 0.1, s + 0.12, 1.2, R, 'xXYyz');
      for (const z of [zf, zr]) wheelFar(mb, s * (w + 0.1), z, r, 0.1, s, false);
    });
    return;
  }
  const marks = [
    [F, 'win0'],
    [F - 0.38, 'doorA'],
    [F - 1.38, 'pil'],
    [F - 1.47, 'win1'],
    [zf - 0.6, 'pil'],
    [zf - 0.69, 'win0'],
    [0.2, 'pil'],
    [0.11, 'win1'],
    [-1.35, 'pil'],
    [-1.44, 'win0'],
    [zr - 0.2, 'pil'],
    [zr - 0.29, 'blank'],
  ];
  hull(mb, {
    an: 4,
    w,
    z0: R,
    z1: F,
    H: top,
    bow: 0.12,
    cr: 0.16,
    rr: 0.09,
    crown: 0.0,
    arches: [
      { z: zf, r, ra: r + 0.08 },
      { z: zr, r, ra: r + 0.08 },
    ],
    marks,
    rings: [
      ['sill', 0.3],
      ['stripe', 1.05],
      ['glass', 1.15],
      ['head', 2.1],
      ['up', 2.42],
    ],
    lean: [
      [0, 0],
      [1.1, 0],
      [top, -0.14],
    ],
    lz: 0.5,
    style: (b, t, s) =>
      b === 'roof'
        ? null
        : t === 'doorA' && s > 0 && (b === 'stripe' || b === 'glass' || b === 'sill')
          ? b === 'sill'
            ? { ...T, s: 60 }
            : { ...GL, s: 170 }
          : b === 'stripe'
            ? S.white
            : b === 'glass'
              ? t === 'pil' || t === 'rc'
                ? S.dark
                : t === 'blank'
                  ? T
                  : GL
              : b === 'head'
                ? t === 'front'
                  ? S.dark
                  : S.white
                : b === 'edge'
                  ? S.white
                  : T,
  });
  // upper deck: floor, inner walls, benches, front screen with a short canopy
  const iw = w - 0.1,
    a = R + 0.1,
    b = F - 0.34,
    fl = y2 + 0.05;
  set(mb, plain(0x9fb4c2, 60)).quad([-iw, fl, b], [iw, fl, b], [iw, fl, a], [-iw, fl, a]);
  set(mb, plain(0xd9e3ea, 60));
  const yt = top;
  mb.quad([iw, fl, b], [-iw, fl, b], [-iw, yt, b], [iw, yt, b]);
  mb.quad([-iw, fl, a], [iw, fl, a], [iw, yt, a], [-iw, yt, a]);
  mb.quad([iw, fl, a], [iw, fl, b], [iw, yt, b], [iw, yt, a]);
  mb.quad([-iw, fl, b], [-iw, fl, a], [-iw, yt, a], [-iw, yt, b]);
  for (let i = 0; i < 7; i++) {
    const z = b - 0.75 - i * 1.12;
    both((s) => {
      const st = i % 2 ? S.orange : S.bluePaint;
      set(mb, st).box(s * 0.68 - 0.42, fl, z, s * 0.68 + 0.42, fl + 0.4, z + 0.4, s > 0 ? 'xYZ' : 'XYZ');
      set(mb, st).box(s * 0.68 - 0.42, fl, z - 0.1, s * 0.68 + 0.42, fl + 0.84, z, 'xXYzZ');
    });
  }
  const cz0 = F - 2.35,
    cz1 = F - 0.2;
  both((s) => {
    for (const z of [cz0 + 0.06, cz1 - 0.12])
      set(mb, S.dark).box(
        s * (w - 0.09) - 0.03,
        top - 0.02,
        z - 0.03,
        s * (w - 0.09) + 0.03,
        H - 0.09,
        z + 0.03,
        'xXzZ',
      );
  });
  rbox(mb, -w + 0.02, H - 0.1, cz0, w - 0.02, H, cz1, 0.05, S.white, { floor: true });
  set(mb, GL);
  const g = [
    [-w + 0.16, top, cz1 - 0.06],
    [w - 0.16, top, cz1 - 0.06],
    [w - 0.16, H - 0.1, cz1 - 0.1],
    [-w + 0.16, H - 0.1, cz1 - 0.1],
  ];
  mb.quad(...g);
  mb.quad(g[1], g[0], g[3], g[2]);
  both((s) =>
    limb(
      mb,
      [
        [s * (w - 0.05), top + 0.14, cz0 - 0.02, 0.02],
        [s * (w - 0.05), top + 0.14, a + 0.02, 0.02],
      ],
      S.chrome,
      4,
      false,
    ),
  );
  set(mb, S.under).box(-w + 0.31, 0.2, R + 0.2, w - 0.31, 0.95, F - 0.2, 'xXyzZ');
  for (const z of [zf, zr])
    both((s) => wheel(mb, s * (w - 0.03), z, r, 0.28, s, { kind: z === zr ? 'dual' : 'steel', rim: 0.62 }));
  lampsBig(mb, w, F, 0.12, 0.72, { w: 0.26, h: 0.26, r: 0.1 });
  numberPlate(mb, [0, 0.52, F], 0, S.plateBiz);
  numberPlate(mb, [0, 0.62, R], PI, S.plateBiz);
  tailCol(mb, w, R, 0.95, 0.34);
  display(mb, [0, 2.26, F - 0.1], 0, 1.5, 0.22, 5);
  bigMirror(mb, w, 2.1, F - 0.3);
  both((s) => mb.setSeed(100).sign('h', s > 0 ? 11 : 26, s * (w + 0.03), 2.78, -1.2, 2.2, 0.5, (s * PI) / 2));
}

/** Panel van. v: { W H L zf zr r hood win: number of glazed rows behind the driver, style hooks } */
export function van(mb, lod, v) {
  const w = v.W / 2,
    F = v.L / 2,
    R = -F,
    { H, r, zf, zr } = v,
    by = v.by,
    wy = v.wy,
    sill = 0.24,
    B = v.body || T,
    lower = v.low || B,
    plate = v.plate || S.plateBiz,
    gz = v.doorZ;
  const P = lod
    ? null
    : [
        [F, 'side'],
        [gz[0], 'win0'],
        [gz[1], 'pil'],
        ...(v.win
          ? [
              [gz[1] - 0.1, 'win1'],
              [gz[2] ?? -0.9, 'pil'],
              [(gz[2] ?? -0.9) - 0.1, 'win2'],
              [R + 0.35, 'blank'],
            ]
          : [
              [gz[1] - 0.12, 'cargo'],
              [gz[2] ?? -1.1, 'cargo2'],
            ]),
      ];
  if (lod === 2) {
    const z = F - 0.35;
    set(mb, B).box(-w, 0.25, R, w, by, F, 'xXZ').box(-w, 0.25, R, w, H, R, 'z').box(-w, 0.25, z, w, by, F, 'Y');
    set(mb, v.win ? GL : B).box(-w, by, R, w, wy, z, 'xX');
    set(mb, GL).box(-w, by, R, w, wy, z, 'Z');
    return set(mb, v.roof || B).box(-w, wy, R, w, H, z, 'xXZY');
  }
  if (lod === 1) {
    set(mb, S.under).box(-w + 0.2, 0.13, R + 0.3, w - 0.2, sill, F - 0.3, 'xXzZ');
    set(mb, lower).box(-w, sill, R, w, by, F, 'xXzZ');
    const z = F - v.slope,
      a = gz[1];
    set(mb, GL);
    mb.quad([-w, by, F], [w, by, F], [w - 0.04, H, z], [-w + 0.04, H, z]);
    mb.quad([w, by, F], [w, by, a], [w, H, a], [w - 0.04, H, z]);
    mb.quad([-w, by, a], [-w, by, F], [-w + 0.04, H, z], [-w, H, a]);
    set(mb, v.win ? GL : B).box(-w, by, R, w, H, a, 'xXz');
    set(mb, v.roof || B)
      .quad([-w, H, a], [-w + 0.04, H, z], [w - 0.04, H, z], [w, H, a])
      .box(-w, by, R, w, H, a, 'Y');
    both((s) => {
      set(mb, S.head).box(s * w * 0.72 - 0.16, 0.62, F, s * w * 0.72 + 0.16, 0.8, F + 0.1, 'xXYyZ');
      set(mb, S.tail).box(s * w * 0.85 - 0.08, 0.8, R - 0.1, s * w * 0.85 + 0.08, 1.2, R, 'xXYyz');
      for (const q of [zf, zr]) wheelFar(mb, s * (w + 0.1), q, r, 0.1, s, false);
    });
    return;
  }
  hull(mb, {
    an: 4,
    w,
    z0: R,
    z1: F,
    H,
    bow: 0.12,
    cr: 0.14,
    rr: 0.12,
    crown: 0.04,
    tw: w - 0.07,
    ty: by,
    arches: [
      { z: zf, r, ra: r + 0.06 },
      { z: zr, r, ra: r + 0.06 },
    ],
    marks: P,
    rings: [
      ['sill', sill],
      ['low', v.ly ?? 0.44],
      ['glass', by],
      ['head', wy],
    ],
    lean: [
      [0.3, 0],
      [by * 0.72, -0.03],
      [by, -0.12],
      [H, -v.slope],
    ],
    lz: v.lz ?? 1.1,
    style: (b, t, s) => {
      if (b === 'sill') return t === 'front' || t === 'fc' || t === 'rear' ? S.trim : lower;
      if (b === 'glass')
        return t === 'front' || t[0] === 'w'
          ? GL
          : t === 'rear'
            ? GL
            : t === 'pil' && v.win
              ? S.dark
              : t === 'cargo' && s > 0
                ? { ...B, s: 34 }
                : B;
      if (b === 'low') return t === 'win0' ? { ...lower, s: 34 } : t === 'cargo' && s > 0 ? { ...lower, s: 58 } : lower;
      return b === 'roof' || b === 'edge' ? v.roof || B : B;
    },
  });
  set(mb, S.under).box(-w + 0.31, 0.18, R + 0.15, w - 0.31, 0.7, F - 0.15, 'xXyzZ');
  for (const z of [zf, zr]) both((s) => wheel(mb, s * (w - 0.03), z, r, 0.2, s, { kind: 'steel', rim: 0.64 }));
  const hy = v.hy ?? by * 0.68;
  both((s) => {
    panel(mb, [s * w * 0.74, hy, F - 0.08], s * 0.3, mirrorCols(pill(0.32, 0.18, 0.05, 2), s), S.head, {
      rim: S.chrome,
      bow: 0.012,
    });
    blob(mb, s * (w + 0.1), by + 0.16, F - 0.62, 0.09, 0.13, 0.06, S.dark, 6, 4);
    set(mb, S.dark).beam(
      [s * (w - 0.06), by + 0.06, F - 0.7],
      [s * (w + 0.08), by + 0.06, F - 0.64],
      0.05,
      0.04,
      false,
    );
    panel(mb, [s * (w - 0.12), by * 0.86, R], PI, pill(0.13, 0.36, 0.03), S.tail);
    slab(mb, s, w, by - 0.17, by - 0.13, gz[1] + 0.06, gz[1] + 0.26, S.dark, 0.03);
  });
  panel(mb, [0, hy, F], 0, pill(w * 0.9, 0.13, 0.03, 3), S.dark, { off: 0.022 });
  panel(
    mb,
    [0.2, by + 0.06, F - 0.15],
    0,
    [
      [-0.34, -0.06, -0.03],
      [0.3, 0.03, 0.06],
    ],
    S.dark,
    { off: 0.026 },
  );
  numberPlate(mb, [0, 0.42, F], 0, plate);
  numberPlate(mb, [0, 0.62, R], PI, plate);
  set(mb, S.dark);
  panel(mb, [0, by - 0.1, R], PI, pill(0.3, 0.05), S.dark);
  slab(mb, 1, w, by - 0.02, by + 0.02, R + 0.35, gz[1] - 0.1, S.trim, 0.022); // sliding door rail on the kerb side
  if (v.extra) v.extra(mb, { w, F, R });
}
