// Life on blind side walls of shops and offices (families cbd_offices, commercial, vertical_podium): walls towards a neighbour stay in sight wherever that neighbour is lower, a car park or an open lot.
// blindLife() works in the wall frame of the kit (x along the wall, y up, +z outwards) on the free rectangle [x0, x1] x [y0, y1] and picks one of: windows of the stairwell on a painted strip, one broad coloured
// stripe, a painted picture (hills, sea, skyline), a painted advertisement with a lit board, a trellis with climbing plants. It has its own random stream, so that nothing else of the house changes.
// Paint lies 3 cm in front of the wall on lod 0 and 10 cm on lod 1, every further coat the same distance higher. Lod 2 leaves it out.
import { M } from '../../core/matids.js';
import { Rng, hashN } from '../../core/rng.js';
import { mixHex } from '../../core/plantkit.js';

const cl = (v, a, b) => (v < a ? a : v > b ? b : v),
  INKS = [0x4f86c9, 0xe5836a, 0x3f9a8a, 0xf2c14c, 0xd98ba0, 0x7fb2e0, 0xe0906c, 0x6fb45c, 0x8a84b8],
  BOARDS = [0, 1, 2, 3, 4, 5, 8, 9, 10, 13, 14, 15, 16, 18, 22, 23, 26, 40, 41, 43, 45, 47, 50, 52, 55, 58],
  TALL = [0, 2, 3, 4, 6, 7, 8, 11, 15, 19, 21, 25];
const rect = (mb, x0, y0, x1, y1, z) => mb.box(x0, y0, z, x1, y1, z, 'Z');
/** Convex or star shaped outline [[x, y], ...], counter-clockwise, as a fan round its first point. */
const fan = (mb, P, z) => {
  for (let i = 1; i < P.length - 1; i++) mb.tri([...P[0], z], [...P[i], z], [...P[i + 1], z]);
};

/** seed: any number that belongs to this wall. hex: colour of the wall, fh: height of a storey, fy: height of the first floor line (windows keep to the storeys). lift: the wall carries bands or ribs up to this depth; a picture or a board then stands on a panel in front of them, its edges never level with the heights in avoid. Returns the name of what was painted. */
export function blindLife(mb, { seed, x0, x1, y0, y1, fh, fy = y0, hex, none = 0.12, lift = 0, avoid = [] }, lod) {
  if (lod > 1) return null;
  const W = x1 - x0,
    H = y1 - y0;
  if (W < 2 || H < 5) return null;
  const r = new Rng(hashN(seed, 7, 431)),
    e = lod ? 0.1 : 0.03,
    u = lift ? none + (1 - none) * (0.46 + r.next() * 0.43) : r.next(),
    ink = r.pick(INKS),
    v = r.next(),
    t = r.next();
  if (u < none) return null;
  if (lift && !(W > 3.5 && H > 11)) return null;
  const lamps = (a, c, y) => {
      if (!lod) mb.use(0xfff0cc, M.EMISSIVE, 130).box(a, y, 0, c, y + 0.09, lift + 0.5, 'xXyYZ');
    },
    off = (y, s) => (avoid.some((k) => Math.abs(k - y) < 0.025) ? y + s : y),
    base = (a, b, c, d) =>
      lift ? mb.box(a, off(b, -0.05), 0, c, off(d, 0.05), lift + e, 'xXyYZ') : rect(mb, a, b, c, d, e),
    big = W > 7.5 && H > 11,
    k = (u - none) / (1 - none),
    kind =
      lift && !big
        ? 'ad'
        : big
          ? k < 0.3
            ? 'stair'
            : k < 0.45
              ? 'stripe'
              : k < 0.68
                ? 'picture'
                : k < 0.9
                  ? 'ad'
                  : 'green'
          : k < 0.62
            ? 'stair'
            : k < 0.85
              ? 'stripe'
              : 'green';
  if (kind === 'stair') {
    // one or two columns of windows, storey by storey
    const w = cl(W * 0.16, 1.3, 2.4),
      n = W > 13 && v < 0.6 ? 2 : 1,
      f0 = fy + Math.ceil((y0 - fy) / fh - 0.01) * fh,
      nf = Math.floor((y1 - f0) / fh);
    if (nf < 1) return null;
    const wall = mixHex(hex, t < 0.6 ? 0xffffff : ink, t < 0.6 ? 0.45 : 0.35);
    for (let i = 0; i < n; i++) {
      const c = n > 1 ? x0 + W * (i ? 0.72 : 0.28) : x0 + W * (0.3 + 0.4 * v);
      mb.facade(c - w / 2, e, c + w / 2, e, f0, f0 + nf * fh, M.WIN_PUNCHED, w, fh, wall);
      if (!lod) {
        mb.use(mixHex(hex, 0x8b99a8, 0.4), M.PLASTER);
        for (const s of [-1, 1])
          mb.box(c + s * (w / 2 + 0.07) - 0.07, f0, 0, c + s * (w / 2 + 0.07) + 0.07, f0 + nf * fh, 0.1, 'xXyYZ');
      }
    }
    return kind;
  }
  if (kind === 'stripe') {
    const w = cl(W * (0.14 + 0.14 * v), 0.9, 3.4),
      c = x0 + W * (t < 0.5 ? 0.22 : 0.78),
      a = cl(c - w / 2, x0, x1 - w);
    mb.use(ink, M.PLASTER);
    rect(mb, a, y0, a + w, y1, e);
    mb.use(mixHex(ink, 0xffffff, 0.5), M.PLASTER);
    const g = a + w + 0.35 + 0.5 < x1 ? a + w + 0.35 : a - 0.85;
    if (g > x0) rect(mb, g, y0, g + 0.5, y1, e);
    return kind;
  }
  if (kind === 'green') {
    const w = Math.min(W * 0.8, 2.6 + 5 * v),
      h = Math.min(H * 0.62, 5 + 9 * t),
      a = x0 + (W - w) * r.next(),
      n = lod ? 5 : 9,
      leaf = r.pick([0x6fb45c, 0x5ba35a, 0x8cc66e]),
      top = Array.from({ length: n + 1 }, () => r.f(0.62, 1)),
      S = Array.from({ length: 14 }, () => [r.next(), r.next(), r.f(0.35, 0.75)]);
    mb.use(leaf, M.PLAIN);
    for (let i = 0; i < n; i++) {
      const p = a + (w * i) / n,
        q = a + (w * (i + 1)) / n;
      mb.quad([p, y0, e], [q, y0, e], [q, y0 + h * top[i + 1], e], [p, y0 + h * top[i], e]);
    }
    const nx = Math.max(1, Math.floor(w / 1.3)),
      ny = Math.max(1, Math.floor((h * 0.6) / 1.3));
    if (!lod)
      for (const [i, [p, q, s]] of S.entries()) {
        const j = Math.floor(((i + p * 0.8) / S.length) * nx * ny),
          pre = i ? Math.floor(((i - 1 + S[i - 1][0] * 0.8) / S.length) * nx * ny) : -1;
        if (j === pre) continue;
        mb.push()
          .translate(a + ((j % nx) + 0.5) * (w / nx), y0 + 0.65 + Math.floor(j / nx) * 1.3 + (q - 0.5) * 0.1, e)
          .scale(1, 1, 0.22)
          .use(i % 4 === 3 ? 0xf2a9c0 : mixHex(leaf, i & 1 ? 0xa6d27c : 0x3f8a5e, 0.45), M.LEAVES)
          .sphere(0, 0, 0, Math.min(s, 0.58), 6, 3);
        mb.pop();
      }
    return kind;
  }
  if (kind === 'picture') {
    // sky, sun, two rows of hills or a skyline, sea or meadow
    const w = Math.min(W * 0.86, 15),
      h = Math.min(H * 0.72, w * (0.75 + 0.6 * v)),
      a = x0 + (W - w) * r.f(0.2, 0.8),
      c = y1 - 0.4 - (H - h - 0.4) * 0.35 * t,
      b = c - h,
      z = (i) => lift + e * (i + 1),
      dusk = r.chance(0.35),
      sky = dusk ? [0xf7c9b0, 0xf6dcc6] : [0x9cd0f0, 0xd3ecf8];
    mb.use(0xf6f4ee, M.PLASTER);
    base(a - 0.25, b - 0.25, a + w + 0.25, c + 0.25);
    lamps(a + w * 0.12, a + w * 0.88, c + 0.42);
    mb.use(sky[0], M.PLASTER);
    rect(mb, a, b + h * 0.62, a + w, c, z(1));
    mb.use(sky[1], M.PLASTER);
    rect(mb, a, b, a + w, b + h * 0.62, z(1));
    const sx = a + w * r.f(0.2, 0.8),
      sr = Math.min(w, h) * 0.13,
      n = lod ? 10 : 24;
    mb.use(dusk ? 0xef7f5a : 0xfff3c8, M.PLASTER);
    fan(
      mb,
      Array.from({ length: n }, (_, i) => [
        sx + Math.cos((i / n) * 6.28319) * sr,
        c - sr - h * 0.07 + Math.sin((i / n) * 6.28319) * sr,
      ]),
      z(2),
    );
    const city = r.chance(0.4),
      far = dusk ? 0xb58fa8 : 0x86b4dc,
      near = dusk ? 0x7f78a8 : 0x5b9fcf;
    if (city) {
      mb.use(near, M.PLASTER);
      let x = a;
      while (x < a + w - 0.4) {
        const q = Math.min(r.f(0.07, 0.16) * w, a + w - x),
          g = h * r.f(0.26, 0.6);
        rect(mb, x, b, x + q, b + g, z(3));
        x += q;
      }
    } else {
      const m = a + w * r.f(0.3, 0.7),
        q = Math.min(w * 0.42, m - a, a + w - m),
        y = b + h * 0.2,
        p = h * 0.44;
      mb.use(far, M.PLASTER);
      fan(
        mb,
        [
          [m - q, y],
          [m + q, y],
          [m + q * 0.14, y + p],
          [m - q * 0.14, y + p],
        ],
        z(3),
      );
      mb.use(0xf8f6f0, M.PLASTER);
      fan(
        mb,
        [
          [m - q * 0.31, y + p * 0.8],
          [m + q * 0.31, y + p * 0.8],
          [m + q * 0.14, y + p],
          [m - q * 0.14, y + p],
        ],
        z(4),
      );
    }
    const wave = (hx, y, amp, l, i) => {
      mb.use(hx, M.PLASTER);
      const m = lod ? 6 : 18;
      for (let j = 0; j < m; j++) {
        const p = j / m,
          q = (j + 1) / m,
          f = (s) => y + Math.sin(s * l + v * 9) * amp;
        mb.quad(
          [a + w * p, b, z(i)],
          [a + w * q, b, z(i)],
          [a + w * q, b + h * f(q), z(i)],
          [a + w * p, b + h * f(p), z(i)],
        );
      }
    };
    const sea = r.chance(0.5);
    wave(sea ? 0x4faaec : 0x8cc66e, 0.24, 0.025, 11, 5);
    wave(sea ? 0x2f8fe0 : 0x5ba35a, 0.12, 0.022, 17, 6);
    return kind;
  }
  // advertisement: coloured field with a lit board, tall or wide
  const tall = (v < 0.5 || W <= 7.5) && H > 13,
    w = tall ? Math.min(W * 0.4, H * 0.17, 2.7) : Math.min(W * 0.74, 9.5),
    h = tall ? w * 4 : w / 4,
    x = x0 + W * (tall ? 0.28 + 0.44 * t : 0.5),
    y = y1 - 0.7 - h / 2,
    s = r.pick(tall ? TALL : BOARDS),
    low = tall ? y - h / 2 - 0.35 : Math.max(y0 + 0.4, y - h / 2 - w * r.f(0.25, 0.6));
  mb.use(ink, M.PLASTER);
  base(x - w / 2 - 0.35, low, x + w / 2 + 0.35, y + h / 2 + 0.35);
  lamps(x - w * 0.4, x + w * 0.4, y + h / 2 + 0.52);
  const f = lift + 2 * e + 0.01;
  mb.sign(tall ? 'v' : 'h', s, x, y, f, w);
  if (!tall && y - h / 2 - low > 1.4) {
    const m = y - h / 2 - low - 0.5,
      q = Math.min(m, w * 0.3);
    mb.sign('s', r.i(7, 30), x - w / 2 + q / 2, low + 0.25 + m / 2, f, q, q);
    mb.use(mixHex(ink, 0xffffff, 0.75), M.PLASTER);
    for (let i = 0; i < 3; i++) {
      const Y = low + 0.25 + (m * (i + 0.6)) / 3.2;
      rect(mb, x - w / 2 + q + 0.5, Y, x + w / 2 - (i === 0 ? w * 0.2 : 0), Y + Math.min(0.35, m * 0.12), f);
    }
  }
  return kind;
}

/** High foundation wall towards a street that climbs (wall frame, y = 0 is its top, it goes down to -drop): plants that hang over the edge, weep holes, drain pipe. top: height of the upper edge of the plants. Only lod 0. Nothing here minds being partly under the pavement, which climbs along the wall. */
export function footLife(mb, { seed, L, drop, top: Y = 0.1, green = true }, lod) {
  if (lod || drop < 1.6 || L < 4) return;
  const r = new Rng(hashN(seed, 13, 977)),
    low = drop * 0.5,
    pink = r.chance(0.35);
  let x = r.f(0.3, 2.5);
  if (Y > 0 || (green && drop > 3))
    /* where the wall hardly shows only the tips would look out of the pavement */ while (x < L - 1.6) {
      const w = Math.min(r.f(1.4, 4.6), L - 0.3 - x),
        n = Math.max(3, Math.round(w / 0.19)),
        leaf = r.pick([0x6fb45c, 0x5ba35a, 0x8cc66e]),
        top = r.f(0.75, 1.15) * Math.min(1.9, low);
      for (let i = 0; i < n; i++) {
        const a = x + (w * i) / n,
          e = a + (w / n) * 1.25,
          t = Math.sin(((i + 0.5) / n) * Math.PI),
          h = top * (0.35 + 0.65 * t) * r.f(0.45, 1) + 0.3,
          z = 0.05 + (i % 3) * 0.035;
        mb.use(pink && i % 4 === 1 ? 0xf2a9c0 : mixHex(leaf, i & 1 ? 0xa6d27c : 0x3f8a5e, 0.28), M.LEAVES);
        mb.quad([a, -h, z], [e, -h * 0.94, z], [e, 0.1, z], [a, 0.1, z]);
        mb.tri([a, -h, z], [(a + e) / 2, -h - 0.16, z], [e, -h * 0.94, z]);
      }
      x += w + r.f(1.2, 6);
    }
  if (Y < 0) {
    mb.use(0xe3e6e4, M.CONCRETE).box(0.05, -0.3, 0, L - 0.05, -0.06, 0.16, 'xXyYZ');
    const m = Math.max(2, Math.round(L / 4.2));
    for (let i = 0; i <= m; i++) {
      const u = cl((L * i) / m, 0.25, L - 0.25);
      mb.box(u - 0.18, -drop, 0, u + 0.18, -0.3, 0.1, 'xXZ');
    }
  } // along the front: coping and piers
  mb.use(0x7f8ca0, M.PLAIN);
  for (const y of [-low * 0.62, -low * 0.98])
    for (let u = 1.4 + (y < -low * 0.8 ? 0.9 : 0); u < L - 0.8; u += 2.7)
      rect(mb, u - 0.07, y - 0.07, u + 0.07, y + 0.07, 0.025);
}

/** Closed ground floor wall that people walk along (wall frame, 0..L x 0..h): stone plinth, course under the first floor, lit poster cases and flat piers. The plain wall itself is drawn by the caller. */
export function posterWall(mb, { seed, L, h, hex, x0 = 0.4, x1 = L - 0.4 }, lod) {
  if (lod || x1 - x0 < 3 || h < 2.9) return;
  const r = new Rng(hashN(seed, 17, 613)),
    n = Math.max(1, Math.round((x1 - x0) / 5.2)),
    p = (x1 - x0) / n,
    dark = mixHex(hex, 0x8b99a8, 0.42),
    pale = mixHex(hex, 0xffffff, 0.45),
    Y = Math.min(h - 0.5, 4.6);
  mb.use(dark, M.STONE);
  mb.box(x0, 0.02, 0, x1, 0.55, 0.09, 'xXYZ');
  mb.use(pale, M.STONE).box(x0, Y, 0, x1, Y + 0.24, 0.14, 'xXyYZ');
  for (let i = 0; i <= n; i++) {
    const x = cl(x0 + i * p, x0 + 0.25, x1 - 0.25);
    mb.box(x - 0.2, 0.55, 0, x + 0.2, Y, 0.11, 'xXZ');
  }
  for (let i = 0; i < n; i++) {
    const c = x0 + (i + 0.5) * p,
      k = r.next(),
      s = r.i(7, 30),
      t = r.pick(TALL);
    if (k < 0.62) {
      const tall = k < 0.3 && Y > 3.6,
        w = tall ? 0.68 : Math.min(1.7, p - 1.2),
        H = tall ? w * 4 : w,
        y = tall ? 0.75 : 1;
      mb.use(0x7d8ca0, M.METAL_PANEL).box(c - w / 2 - 0.1, y - 0.1, 0, c + w / 2 + 0.1, y + H + 0.1, 0.1, 'xXyYZ');
      mb.sign(tall ? 'v' : 's', tall ? t : s, c, y + H / 2, 0.135, w, H);
      mb.use(0xfff0cc, M.EMISSIVE, 120).box(c - w / 2, y + H + 0.16, 0, c + w / 2, y + H + 0.24, 0.22, 'xXyYZ');
    } else if (k < 0.85) {
      mb.use(mixHex(hex, 0x6f8fb0, 0.35), M.LOUVER);
      rect(mb, c - Math.min(1.1, p / 2 - 0.5), 0.9, c + Math.min(1.1, p / 2 - 0.5), 2.5, 0.04);
    }
  }
}
