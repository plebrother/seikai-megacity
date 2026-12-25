// Metro street furniture. Local frame: y = 0 is the sidewalk at its highest point under the object, +z the open (street) end of a stair,
// x across. `drop` = how far walls reach below y = 0. The stair wells stay above the sidewalk surface: two steps lead up (flood protection)
// and the flight inside falls back towards the paving in low, darkening treads with sinking handrails, which reads as a stair going down.
import { M } from '../../core/matids.js';
const UP = 0.3,
  STEEL = 0xc3ccd5,
  STONE = [0xd9d3c6, 0xcfd3d6, 0xe0d6c8, 0xc9cfd4],
  GLASS = 0xb9ddf0,
  NAVY = 0x31568f,
  mix = (a, b, t) => {
    const f = (s) => Math.round(((a >> s) & 255) * (1 - t) + ((b >> s) & 255) * t) << s;
    return f(16) | f(8) | f(0);
  };
/** Square bar from a to b, w across, h high, faces outwards, open ends unless `ends`. */
export function bar(mb, a, b, w, h = w, ends = true) {
  let dx = b[0] - a[0],
    dy = b[1] - a[1],
    dz = b[2] - a[2];
  const L = Math.hypot(dx, dy, dz);
  if (L < 1e-5) return;
  dx /= L;
  dy /= L;
  dz /= L;
  let sx = -dz,
    sz = dx;
  const sl = Math.hypot(sx, sz);
  if (sl < 1e-4) {
    sx = 1;
    sz = 0;
  } else {
    sx /= sl;
    sz /= sl;
  }
  const ux = -sz * dy,
    uy = sz * dx - sx * dz,
    uz = sx * dy,
    P = (p, s, u) => [
      p[0] + (sx * s * w + ux * u * h) / 2,
      p[1] + (uy * u * h) / 2,
      p[2] + (sz * s * w + uz * u * h) / 2,
    ],
    C = [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ],
    A = C.map((c) => P(a, ...c)),
    B = C.map((c) => P(b, ...c));
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    mb.quad(A[j], A[i], B[i], B[j]);
  }
  if (ends) {
    mb.quad(A[0], A[1], A[2], A[3]);
    mb.quad(B[3], B[2], B[1], B[0]);
  }
}
/** Metro mark: sun ring over a wave-shaped M, in the xy plane facing +z. */
export function logo(mb, x, y, z, r, color, lod = 0) {
  const n = lod ? 8 : 18,
    fan = (R, zz, hex, m = M.PLAIN) => {
      mb.use(hex, m);
      for (let i = 0; i < n; i++) {
        const a = (i / n) * 6.28318,
          b = ((i + 1) / n) * 6.28318;
        mb.tri(
          [x, y, zz],
          [x + Math.cos(a) * R, y + Math.sin(a) * R, zz],
          [x + Math.cos(b) * R, y + Math.sin(b) * R, zz],
        );
      }
    };
  fan(r, z, color);
  if (lod) return;
  fan(r * 0.8, z + 0.02, 0xf8f6f0, M.EMISSIVE);
  mb.use(NAVY);
  const w = r * 0.17,
    P = [
      [-0.5, -0.4],
      [-0.32, 0.38],
      [0, -0.12],
      [0.32, 0.38],
      [0.5, -0.4],
    ].map(([a, b]) => [x + a * r, y + b * r]);
  for (let i = 1; i < 5; i++) {
    const [ax, ay] = P[i - 1],
      [bx, by] = P[i],
      zz = z + 0.04 + (i % 2) * 0.016;
    const [lx, ly, hx, hy] = ay < by ? [ax, ay, bx, by] : [bx, by, ax, ay];
    mb.quad([lx - w, ly, zz], [lx + w, ly, zz], [hx + w, hy, zz], [hx - w, hy, zz]);
  }
}
const SEG = {
  0: 'abcdef',
  1: 'bc',
  2: 'abged',
  3: 'abgcd',
  4: 'fgbc',
  5: 'afgcd',
  6: 'afgedc',
  7: 'abc',
  8: 'abcdefg',
  9: 'abcdfg',
};
/** Seven segment digit, height h, facing +z. */
export function digit(mb, d, x, y, z, h) {
  const w = h * 0.5,
    t = h * 0.16,
    q = (x0, y0, x1, y1) => mb.quad([x + x0, y + y0, z], [x + x1, y + y0, z], [x + x1, y + y1, z], [x + x0, y + y1, z]),
    m = h / 2,
    W = w / 2,
    on = SEG[d] || '',
    g = on.includes('g') ? t / 2 : 0,
    u = on.includes('a') ? t : 0,
    v = on.includes('d') ? t : 0;
  const S = {
    a: [-W, h - t, W, h],
    d: [-W, 0, W, t],
    g: [-W, m - t / 2, W, m + t / 2],
    f: [-W, m + g, -W + t, h - u],
    b: [W - t, m + g, W, h - u],
    e: [-W, v, -W + t, m - g],
    c: [W - t, v, W, m - g],
  };
  mb.push();
  if (d === 1) mb.translate(-W + t / 2, 0, 0);
  for (const c of on) q(...S[c]);
  mb.pop();
}
const num = (l) => +(/^m(\d)$/.exec(l.id)?.[1] ?? NaN);
/** Row of round line badges with numbers, centred at x. */
function badges(mb, lines, x, y, z, r) {
  const L = lines.slice(0, 4),
    p = r * 2.25;
  L.forEach((l, i) => {
    const cx = x + (i - (L.length - 1) / 2) * p,
      n = 12;
    mb.use(l.color);
    for (let k = 0; k < n; k++) {
      const a = (k / n) * 6.28318,
        b = ((k + 1) / n) * 6.28318;
      mb.tri(
        [cx, y, z],
        [cx + Math.cos(a) * r, y + Math.sin(a) * r, z],
        [cx + Math.cos(b) * r, y + Math.sin(b) * r, z],
      );
    }
    if (Number.isFinite(num(l))) {
      mb.use(0xf8f6f0);
      digit(mb, num(l), cx, y - r * 0.55, z + 0.02, r * 1.1);
    }
  });
}
/** Stair entrance. o: { w, l, drop, style: arc|flat|wing|open|tiled, lines, no (exit number), back (side of the lot: +1 = +x), lod, r } */
export function entrance(mb, o) {
  const { w, l, drop, style, lines, lod, r } = o,
    X = w / 2,
    Q = l / 2,
    T = 0.17,
    stone = r.pick(STONE),
    tone = r.f(0, 0.1),
    col = lines[0].color,
    y0 = -drop,
    ph = style === 'open' ? 1.0 : 0.92,
    in_ = X - T,
    zb = -Q + T,
    zf = Q - 0.7;
  if (lod) {
    // silhouette only
    mb.use(stone, M.STONE).box(-X, y0, -Q, X, UP + ph, Q - 0.4, 'xXzZ' + (style === 'open' ? '' : 'Y'));
    if (style === 'open') {
      mb.use(0x6f7d93).box(-X, UP + ph, -Q, X, UP + ph, Q - 0.4, 'Y');
      return;
    }
    const tile = style === 'tiled';
    mb.use(tile ? 0xb98a5e : GLASS, tile ? M.WOOD : M.GLASS).box(
      -X + 0.1,
      UP + ph,
      -Q + 0.1,
      X - 0.1,
      2.55,
      Q - 0.75,
      'xXzZ',
    );
    if (tile)
      mb.use(0x5f6f88, M.ROOF_TILE).gable(-X + 0.12, -Q + 0.12, X - 0.12, Q - 0.4, 2.5, 0.32, {
        axis: 'z',
        over: 0.12,
        th: 0.1,
      });
    else mb.use(style === 'arc' ? 0xd5e4ee : 0xf2f3f1).box(-X, 2.55, -Q, X, 2.75, Q - 0.1, 'xXyYzZ');
    return;
  }
  // plinth with two steps at the mouth
  mb.use(0xd8d6d0, M.STONE).box(-X, y0, Q - 0.36, X, UP / 2, Q);
  mb.box(-X, y0, zf, X, UP, Q - 0.36, 'xXYZ');
  mb.use(0xf0ce4a).box(-in_, UP + 0.02, zf + 0.06, in_, UP + 0.02, Q - 0.4, 'Y');
  // parapet: outside stone, coping, inside tiles that get darker with depth
  mb.use(mix(stone, 0x9aa7b8, tone), M.STONE);
  mb.box(-X, y0, -Q, X, UP + ph, zf, 'xXz');
  mb.box(-X, UP, zf, -in_, UP + ph, zf, 'Z').box(in_, UP, zf, X, UP + ph, zf, 'Z');
  mb.use(mix(stone, 0xffffff, 0.35));
  const cy = UP + ph;
  mb.box(-X - 0.03, cy, -Q - 0.03, -in_ + 0.03, cy + 0.07, zf + 0.03, 'xXyYzZ')
    .box(in_ - 0.03, cy, -Q - 0.03, X + 0.03, cy + 0.07, zf + 0.03, 'xXyYzZ')
    .box(-in_ + 0.03, cy, -Q - 0.03, in_ - 0.03, cy + 0.07, zb + 0.03, 'yYzZ');
  const N = 11,
    dz = (zf - zb) / N,
    fall = 0.27,
    yf = (i) => UP - (fall * (i + 1)) / N,
    shade = (i) => mix(0xd6d3cc, 0x4a5a78, Math.min(1, (i / (N - 2)) ** 0.8));
  for (let i = 0; i < N; i++) {
    const a = zf - i * dz,
      b = a - dz,
      y = yf(i);
    mb.use(shade(i), M.PLAIN).box(-in_, y, b, in_, y, a, 'Y');
    mb.use(mix(shade(i), 0xf0ce4a, 0.55)).box(-in_ + 0.05, y + 0.014, a - 0.09, in_ - 0.05, y + 0.014, a - 0.02, 'Y');
    for (const s of [-1, 1]) {
      mb.use(mix(0xf0ece2, 0x55657f, Math.min(1, i / (N - 1))), M.TILE_SMALL).box(
        s * in_,
        yf(N - 1) - 0.01,
        b,
        s * in_,
        cy,
        a,
        s > 0 ? 'x' : 'X',
      );
    }
  }
  mb.use(0x475672).box(-in_, yf(N - 1) - 0.01, zb, in_, cy, zb, 'Z');
  mb.use(0xffe9b8, M.EMISSIVE, 90).box(-in_ + 0.12, cy - 0.2, zb + 0.03, in_ - 0.12, cy - 0.12, zb + 0.03, 'Z'); // light from the passage below
  for (const s of [-1, 1]) {
    const x = s * (in_ - 0.115);
    mb.use(col);
    bar(mb, [x + s * 0.085, UP + ph * 0.62, zf - 0.05], [x + s * 0.085, UP + 0.1, zb + 0.05], 0.02, 0.09, false);
    mb.use(STEEL);
    bar(mb, [x, UP + 0.86, zf + 0.1], [x, UP + 0.3, zb + 0.1], 0.045, 0.045);
  } // line band and handrail sink with the stair
  if (in_ > 0.95) {
    mb.use(STEEL);
    bar(mb, [0, UP + 0.86, zf + 0.1], [0, UP + 0.3, zb + 0.4], 0.05, 0.05);
    for (const k of [0.05, 0.5, 0.95]) {
      const z = zf + 0.1 + (zb + 0.4 - zf - 0.1) * k,
        i = Math.max(0, Math.min(N - 1, Math.floor((zf - z) / dz)));
      mb.cbox(0, z > zf ? UP : yf(i), z, 0.045, 0.84 - 0.56 * k - (z > zf ? 0 : yf(i) - UP), 0.045, 'xXzZ');
    }
  }
  if (style === 'open') {
    // classic stone well with lamps and an arch over the mouth
    for (const s of [-1, 1]) {
      const x = s * (X - T / 2);
      mb.use(mix(stone, 0xffffff, 0.2), M.STONE).box(
        x - 0.15,
        UP,
        zf - 0.02 + 0.05,
        x + 0.15,
        UP + 1.18,
        zf + 0.33,
        'xXYzZ',
      );
      mb.use(NAVY).cyl(x, UP + 1.18, zf + 0.19, 0.045, 1.05, 8, { cap: false });
      mb.use(0xfff3d0, M.EMISSIVE, 60).sphere(x, UP + 2.34, zf + 0.19, 0.15, 10, 8);
    }
    const n = 10,
      x0 = X - T / 2,
      A = (i) => {
        const a = Math.PI * (i / n);
        return [Math.cos(a) * x0, UP + 1.95 + Math.sin(a) * 0.36, zf + 0.19];
      };
    mb.use(NAVY);
    for (let i = 0; i < n; i++) bar(mb, A(i), A(i + 1), 0.07, 0.07, false);
    const bw = Math.min(1.5, w - 0.5);
    mb.use(0xf4f1e6, M.EMISSIVE).box(-bw / 2, UP + 1.78, zf + 0.14, bw / 2, UP + 2.12, zf + 0.24, 'xXyYzZ');
    badges(mb, lines, 0, UP + 1.95, zf + 0.262, 0.12);
    mb.use(col).box(-bw / 2, UP + 1.7, zf + 0.15, bw / 2, UP + 1.78, zf + 0.23, 'xXyzZ');
    logo(mb, 0, UP + 2.48, zf + 0.26, 0.24, col);
    mb.use(NAVY).box(-0.05, UP + 2.12, zf + 0.16, 0.05, UP + 2.4, zf + 0.22, 'xXzZ');
    mb.use(STEEL);
    for (const s of [-1, 1]) {
      const x = s * (X - T / 2);
      bar(mb, [x, cy + 0.3, -Q + 0.09], [x, cy + 0.3, zf], 0.045, 0.045, false);
      for (let z = -Q + 0.09; z < zf - 0.2; z += 1.1) mb.cbox(x, cy + 0.07, z, 0.04, 0.21, 0.04, 'xXzZ');
    }
    bar(mb, [-X + T / 2, cy + 0.3, -Q + 0.09], [X - T / 2, cy + 0.3, -Q + 0.09], 0.045, 0.045, false);
    return;
  }
  // posts and glazing above the parapet
  const top = 2.5,
    zr = zf + 0.24,
    wood = style === 'tiled',
    pc = wood ? 0x8f6a4a : STEEL,
    rise = (z) => (style === 'wing' ? top - 0.42 + 0.5 * ((z + Q) / l) : top);
  const zs = [-Q + T / 2, -Q + T / 2 + (zf + Q - T) / 2, zf - T / 2 + 0.06];
  for (const s of [-1, 1]) {
    const x = s * (X - T / 2);
    for (const z of zs)
      mb.use(pc, wood ? M.WOOD : M.PLAIN).cbox(x, cy + 0.07, z, 0.1, rise(z) - cy - 0.07, 0.1, 'xXzZ');
    for (let k = 0; k < 2; k++) {
      const a = zs[k] + 0.07,
        b = zs[k + 1] - 0.07;
      if (wood) {
        mb.use(0xb98a5e, M.WOOD);
        for (let z = a + 0.1; z < b; z += 0.2) mb.cbox(x, cy + 0.07, z, 0.05, top - cy - 0.07, 0.045, 'xXzZ');
      } else {
        mb.use(GLASS, M.GLASS);
        const ya = cy + 0.13,
          A = [x + 0.02, ya, a],
          B = [x + 0.02, ya, b],
          Ca = rise(a) - 0.1,
          Cb = rise(b) - 0.1;
        mb.quad(B, A, [A[0], Ca, a], [B[0], Cb, b]);
        mb.quad([x - 0.02, ya, a], [x - 0.02, ya, b], [x - 0.02, Cb, b], [x - 0.02, Ca, a]);
      }
    }
  }
  if (!wood) {
    mb.use(GLASS, M.GLASS).box(
      -X + 0.2,
      cy + 0.13,
      -Q + T / 2 - 0.02,
      X - 0.2,
      rise(-Q) - 0.1,
      -Q + T / 2 + 0.02,
      'zZ',
    );
  }
  const face = (y, h) => {
    const bw = Math.min(w - 0.3, 2.1),
      nb = Math.max(1, Math.min(4, lines.length, Math.floor((bw - 0.42) / 0.27)));
    mb.use(0xf4f1e6, M.EMISSIVE).box(-bw / 2, y, zr + 0.02, bw / 2, y + h, zr + 0.12, 'xXyYzZ');
    badges(mb, lines.slice(0, nb), -bw / 2 + 0.2 + (nb - 1) * 0.135, y + h / 2, zr + 0.145, 0.12);
    mb.use(0xf2c33c).box(bw / 2 - 0.36, y + 0.05, zr + 0.14, bw / 2 - 0.06, y + h - 0.05, zr + 0.14, 'Z');
    mb.use(NAVY);
    digit(mb, o.no % 10, bw / 2 - 0.21, y + 0.09, zr + 0.16, h - 0.18);
  };
  if (style === 'tiled') {
    mb.use(0x8f6a4a, M.WOOD)
      .box(-X + 0.02, top, -Q + 0.02, -X + 0.15, top + 0.12, zr, 'xXyzZ')
      .box(X - 0.15, top, -Q + 0.02, X - 0.02, top + 0.12, zr, 'xXyzZ')
      .box(-X + 0.15, top, zr - 0.13, X - 0.15, top + 0.12, zr, 'yzZ');
    mb.use(r.pick([0x5f6f88, 0x7a6a78, 0x4f6a72]), M.ROOF_TILE).gable(
      -X + 0.12,
      -Q + 0.1,
      X - 0.12,
      zr,
      top + 0.13,
      0.3,
      { axis: 'z', over: 0.13, th: 0.09, gableHex: 0xefe6d6 },
    );
    face(top - 0.36, 0.34);
    mb.use(0xfff0c8, M.EMISSIVE, 60)
      .cbox(-X + 0.32, top - 0.75, zr + 0.06, 0.2, 0.3, 0.2, 'xXyYzZ')
      .cbox(X - 0.32, top - 0.75, zr + 0.06, 0.2, 0.3, 0.2, 'xXyYzZ');
    return;
  }
  if (style === 'arc') {
    const n = 8,
      A = (i, d = 0) => {
        const a = Math.PI * (i / n);
        return [Math.cos(a) * (X + 0.02 + d), top - 0.02 + Math.sin(a) * (0.36 + d)];
      },
      z0 = -Q - 0.02,
      z1 = zr + 0.3;
    for (let i = 0; i < n; i++) {
      const [ax, ay] = A(i, 0.04),
        [bx, by] = A(i + 1, 0.04),
        [cx, cyy] = A(i),
        [dx, dy] = A(i + 1);
      mb.use(0xc6e4f4, M.GLASS).quad([ax, ay, z1], [ax, ay, z0], [bx, by, z0], [bx, by, z1]);
      mb.use(0xaed3e8, M.GLASS).quad([cx, cyy, z0], [cx, cyy, z1], [dx, dy, z1], [dx, dy, z0]);
      mb.use(col).quad([cx, cyy, z1], [ax, ay, z1], [bx, by, z1], [dx, dy, z1]);
      mb.use(STEEL).quad([ax, ay, z0], [cx, cyy, z0], [dx, dy, z0], [bx, by, z0]);
    }
    mb.use(0xe4e9ee);
    for (let z = z0 + 0.2; z < z1; z += (z1 - z0 - 0.4) / 4)
      for (let i = 0; i < n; i++) {
        const a = A(i, 0.095),
          b = A(i + 1, 0.095);
        bar(mb, [a[0], a[1], z], [b[0], b[1], z], 0.07, 0.1, false);
      }
    mb.use(STEEL);
    for (const s of [-1, 1])
      mb.box(s * (X - 0.11), top - 0.1, -Q + 0.02, s * (X + 0.0), top - 0.025, z1 - 0.02, 'xXyYzZ');
    face(top - 0.38, 0.32);
  } else if (style === 'flat') {
    mb.use(0xf4f3ee).box(-X - 0.02, top, -Q - 0.05, X + 0.02, top + 0.16, zr + 0.45, 'xXyYzZ');
    mb.use(col).box(-X - 0.05, top + 0.04, -Q - 0.08, X + 0.05, top + 0.1, zr + 0.48, 'xXzZ');
    mb.use(0xb7c6d4, M.ROOF_METAL).box(-X + 0.12, top + 0.19, -Q + 0.12, X - 0.12, top + 0.19, zr + 0.3, 'Y');
    mb.use(0xb7c6d4).box(-X + 0.12, top + 0.16, -Q + 0.12, X - 0.12, top + 0.19, zr + 0.3, 'xXzZ');
    face(top - 0.36, 0.34);
  } else {
    const e = 0.45,
      z0 = -Q - 0.05,
      z1 = zr + e,
      y = (z) => rise(z) + 0.0,
      h = 0.12,
      a = y(z0),
      b = y(z1);
    mb.use(0xd2e8f5, M.GLASS_ROOF).quad([-X, b + h, z1], [X, b + h, z1], [X, a + h, z0], [-X, a + h, z0]);
    mb.use(0xc4dcec, M.GLASS).quad([-X, a, z0], [X, a, z0], [X, b, z1], [-X, b, z1]);
    mb.use(col).quad([-X, b, z1], [X, b, z1], [X, b + h, z1], [-X, b + h, z1]);
    mb.use(STEEL).quad([X, a, z0], [-X, a, z0], [-X, a + h, z0], [X, a + h, z0]);
    mb.quad([X, b, z1], [X, a, z0], [X, a + h, z0], [X, b + h, z1]);
    mb.quad([-X, a, z0], [-X, b, z1], [-X, b + h, z1], [-X, a + h, z0]);
    mb.use(STEEL);
    bar(mb, [0, a - 0.03, z0 + 0.1], [0, b - 0.03, z1 - 0.06], 0.08, 0.1);
    face(top - 0.36, 0.34);
  }
  mb.use(0xfff6dc, M.EMISSIVE, 60);
  bar(mb, [0, rise(-Q) - 0.17, -Q + 0.3], [0, rise(zf) - 0.17, zf - 0.1], 0.12, 0.06);
}
/** Sign pole with the metro mark, line numbers and a route plate. */
export function totem(mb, { x, z, drop, lines, lod }) {
  const c = lines[0].color;
  mb.push().translate(x, 0, z);
  if (lod) {
    mb.use(NAVY).box(-0.12, -drop, -0.08, 0.12, 2.3, 0.08, 'xXzZ');
    mb.use(0xf8f6f0).box(-0.3, 2.3, -0.12, 0.3, 2.95, 0.12, 'xXyYzZ');
    mb.use(c).box(-0.24, 2.36, -0.42, 0.24, 2.89, 0.42, 'zZ');
    mb.pop();
    return;
  }
  mb.use(0xb9c3cc, M.CONCRETE).box(-0.24, -drop, -0.18, 0.24, 0.12, 0.18);
  mb.use(NAVY).box(-0.13, 0.12, -0.075, 0.13, 2.28, 0.075, 'xXzZ');
  mb.use(0xf8f6f0).box(-0.31, 2.28, -0.11, 0.31, 2.92, 0.11, 'xXyYzZ');
  mb.use(c).box(-0.33, 2.2, -0.13, 0.33, 2.28, 0.13, 'xXyYzZ');
  const L = lines.slice(0, 4);
  for (const f of [0, Math.PI]) {
    mb.push().rotateY(f);
    logo(mb, 0, 2.6, 0.14, 0.26, c);
    L.forEach((l, i) => {
      const y = 1.86 - i * 0.27;
      mb.use(l.color).box(-0.105, y, 0.1, 0.105, y + 0.23, 0.1, 'Z');
      if (Number.isFinite(num(l))) {
        mb.use(0xf8f6f0);
        digit(mb, num(l), 0, y + 0.045, 0.12, 0.14);
      }
    });
    mb.use(0xf1efe8).box(-0.1, 0.42, 0.1, 0.1, 0.92, 0.1, 'Z');
    mb.use(c).box(-0.07, 0.62, 0.12, 0.07, 0.66, 0.12, 'Z');
    mb.pop();
  }
  mb.pop();
}
/** Glass lift box, door towards +z. */
export function lift(mb, { w, l, drop, lines, lod }) {
  const X = w / 2,
    Q = l / 2,
    c = lines[0].color,
    h = 2.62;
  if (lod) {
    mb.use(GLASS, M.GLASS).box(-X + 0.04, -drop, -Q + 0.04, X - 0.04, h, Q - 0.04, 'xXzZ');
    mb.use(0xf2f3f1).box(-X, h, -Q, X, h + 0.2, Q, 'xXyYzZ');
    return;
  }
  mb.use(0xd3d6d6, M.STONE).box(-X, -drop, -Q, X, 0.06, Q);
  const a = X - 0.08,
    b = Q - 0.08;
  mb.use(0xaab6c2).box(-a, 0.06, -b, a, 0.42, b, 'xXz');
  mb.use(GLASS, M.GLASS).box(-a + 0.04, 0.42, -b + 0.04, a - 0.04, h, b - 0.04, 'xXz');
  mb.use(0xaab6c2).box(-a, 0.42, -b, a, 0.42, b, 'Y');
  mb.use(STEEL);
  for (const s of [-1, 1])
    for (const q of [-1, 1]) mb.cbox(s * (a - 0.03), 0.06, q * (b - 0.03), 0.12, h - 0.06, 0.12, 'xXzZ');
  for (const y of [1.15, 1.9]) {
    mb.box(-a - 0.0, y, -b + 0.09, -a + 0.07, y + 0.06, b - 0.09, 'xyY')
      .box(a - 0.07, y, -b + 0.09, a, y + 0.06, b - 0.09, 'XyY')
      .box(-a + 0.09, y, -b, a - 0.09, y + 0.06, -b + 0.07, 'yYz');
  }
  mb.use(0xe2e7eb).box(-a + 0.09, 0.06, b - 0.1, a - 0.09, h, b - 0.06, 'Z');
  mb.use(0x8fb7d4, M.GLASS)
    .box(-0.46, 0.12, b - 0.035, -0.02, 2.05, b - 0.035, 'Z')
    .box(0.02, 0.12, b - 0.035, 0.46, 2.05, b - 0.035, 'Z');
  mb.use(NAVY).box(-0.5, 2.1, b - 0.03, 0.5, 2.36, b - 0.03, 'Z');
  mb.use(0xf8f6f0).box(-0.08, 2.15, b - 0.005, 0.08, 2.31, b - 0.005, 'Z');
  if (a > 0.75) mb.use(c).box(0.56, 1.0, b - 0.035, 0.68, 1.25, b - 0.035, 'Z');
  mb.use(0xf4f3ee).box(-X, h, -Q, X, h + 0.16, Q, 'xXyYzZ');
  mb.use(c).box(-X - 0.03, h + 0.04, -Q - 0.03, X + 0.03, h + 0.1, Q + 0.03, 'xXzZ');
  mb.use(0xc3ced8).box(-X + 0.35, h + 0.16, -Q + 0.35, X - 0.35, h + 0.29, Q - 0.35);
  mb.use(0xfff6dc, M.EMISSIVE, 70).box(-0.3, h - 0.06, b - 0.02, 0.3, h - 0.01, b + 0.02, 'xXyZ');
}
/** Raised ventilation grille, doubling as a bench or a planter. */
export function vent(mb, { w, l, drop, lod, r, back }) {
  const X = w / 2,
    Q = l / 2,
    bench = r.chance(0.6);
  mb.use(0xc9ced2, M.CONCRETE).box(-X, -drop, -Q, X, 0.4, Q, lod ? undefined : 'xXzZ');
  if (lod) return;
  const x0 = back > 0 ? -X : -X + 0.4,
    x1 = back > 0 ? X - 0.4 : X;
  mb.use(0xdfe2e3);
  mb.box(-X, 0.4, -Q, X, 0.4, -Q + 0.1, 'Y')
    .box(-X, 0.4, Q - 0.1, X, 0.4, Q, 'Y')
    .box(-X, 0.4, -Q + 0.1, X, 0.4, Q - 0.1, 'Y');
  mb.use(0x5b6a80).box(x0 + 0.08, 0.425, -Q + 0.14, x1 - 0.08, 0.425, Q - 0.14, 'Y');
  mb.use(0xb4bfca);
  const n = Math.floor((l - 0.4) / 0.16);
  for (let i = 0; i <= n; i++) {
    const z = -Q + 0.2 + ((l - 0.4) * i) / n;
    mb.box(x0 + 0.08, 0.425, z - 0.025, x1 - 0.08, 0.475, z + 0.025, 'YzZ');
  }
  mb.box(x0 + 0.03, 0.4, -Q + 0.12, x0 + 0.08, 0.49, Q - 0.12).box(
    x1 - 0.08,
    0.4,
    -Q + 0.12,
    x1 - 0.03,
    0.49,
    Q - 0.12,
  );
  const a = back > 0 ? X - 0.37 : -X + 0.03,
    b = back > 0 ? X - 0.03 : -X + 0.37;
  if (bench) {
    mb.use(0xc09468, M.WOOD);
    for (let i = 0; i < 3; i++) mb.box(a + i * 0.12, 0.44, -Q + 0.16, a + i * 0.12 + 0.09, 0.5, Q - 0.16, 'xXyYzZ');
  } else {
    mb.use(0x86bd66, M.LEAVES).box(a + 0.02, 0.4, -Q + 0.18, b - 0.02, 0.68, Q - 0.18);
  }
}
/** Ventilation shaft of a tunnel dressed up as a small tower. Footprint 2 x 2.6 m, height about 5 m. */
export function ventTower(mb, { lines, lod, r }) {
  const h = r.f(4.4, 5.2),
    hex = r.pick([0xd98b66, 0xe9d9c3, 0xc8705a, 0xdce6e2]),
    c = lines[0].color;
  mb.use(hex, M.TILE_SMALL).box(-0.9, 0, -1.2, 0.9, h, 1.2);
  if (lod) return;
  mb.use(0xd3d6d6, M.STONE).box(-0.99, 0, -1.29, 0.99, 0.35, 1.29);
  mb.use(0xf0eee7).box(-1, h - 0.02, -1.3, 1, h + 0.16, 1.3, 'xXyYzZ');
  for (const s of [0, 1, 2, 3]) {
    const wide = s & 1 ? 2.4 : 1.8,
      d = s & 1 ? 0.9 : 1.2;
    mb.push().rotateY((s * Math.PI) / 2);
    mb.use(0x64748c).box(-wide / 2 + 0.2, h - 1.35, d + 0.03, wide / 2 - 0.2, h - 0.3, d + 0.03, 'Z');
    mb.use(0xc9d2da);
    for (let i = 0; i < 6; i++)
      mb.box(-wide / 2 + 0.16, h - 1.32 + i * 0.17, d + 0.03, wide / 2 - 0.16, h - 1.25 + i * 0.17, d + 0.1, 'xXyYZ');
    mb.use(c).box(-wide / 2 + 0.02, h - 1.75, d + 0.03, wide / 2 - 0.02, h - 1.6, d + 0.03, 'Z');
    mb.pop();
  }
  mb.use(0x7a8da6).box(-0.45, 0.35, 1.23, 0.45, 2.15, 1.23, 'Z');
  logo(mb, 0, 2.72, 1.24, 0.3, c);
  mb.use(0x7fbf62, M.LEAVES);
  for (let i = 0; i < 4; i++) {
    const y = 0.35 + i * 0.55;
    mb.box(
      -0.98 + (i % 2) * 0.03,
      y,
      -0.9 + r.f(0, 0.3),
      -0.9,
      y + 0.55,
      0.7 + r.f(0, 0.3),
      'xzZ' + (i === 3 ? 'Y' : ''),
    );
  }
}
/** Small paved plaza, street side = +z. */
export function plaza(mb, { w, d, lod, r }) {
  const X = w / 2,
    Q = d / 2;
  mb.use(0xe2d9ca, M.PAVING).box(-X, -2.6, -Q, X, 0, Q, 'Y');
  mb.use(0xb9bfc4, M.CONCRETE).box(-X, -2.6, -Q, X, 0, Q, 'xXzZ');
  if (lod) return;
  mb.use(0xc9cfd3, M.STONE).box(-X + 0.02, 0, -Q + 0.02, X - 0.02, 0.45, -Q + 0.3);
  for (const s of [-1, 1]) mb.box(s * (X - 0.02), 0, -Q + 0.3, s * (X - 0.3), 0.45, Q - 2.6, s > 0 ? 'xXYZ' : 'xXYZ');
  mb.use(0x7fbd62, M.LEAVES).box(-X + 0.5, 0, -Q + 0.45, X - 2.4, 0.75, -Q + 1.0);
  mb.use(0xc09468, M.WOOD).box(X - 0.95, 0.4, Q - 2.4, X - 0.5, 0.47, Q - 0.9, 'xXyYzZ');
  mb.use(0x5f6f88)
    .box(X - 0.88, 0, Q - 2.25, X - 0.57, 0.4, Q - 2.15, 'xXzZ')
    .box(X - 0.88, 0, Q - 1.15, X - 0.57, 0.4, Q - 1.05, 'xXzZ');
  void r;
}
