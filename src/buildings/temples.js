// Sacred and historic buildings: temples, shrines, churches, graveyards (special lots) and the old houses of the temple quarter (zone HERITAGE).
// Every archetype has plan(b, rng): all decisions of the layout (used by build on every lod and by far), then draw(). Things on the ground claim their
// rectangle in a Site, so that lanterns, trees, graves and benches never stand in each other. Large curved roofs come from the kit of the heritage landmarks.
import { fitHouse } from './farhouse.js';
import { lotLife } from './houses_walls.js';
import { M, FAR } from '../../core/matids.js';
import { Rng } from '../../core/rng.js';
import { mixHex, lump } from '../../core/plantkit.js';
import {
  onSide,
  at,
  vary,
  fence,
  gableRoof,
  door,
  windowGeo,
  acUnit,
  noren,
  lantern,
  planterPot,
  parkedCars,
  prop,
  yardTree,
  meterBoxes,
} from '../../core/buildkit.js';
import {
  curvedRoof,
  gableDormer,
  patch,
  lathe,
  sweep,
  steps,
  torii,
  cloudPine,
  farTree,
  plaque,
  parasol,
} from '../landmarks/heritage-kit.js';
export const family = 'temples';

const PI = Math.PI,
  clamp = (x, a, b) => Math.max(a, Math.min(b, x)),
  lerp = (a, b, t) => a + (b - a) * t;
const STONE = 0xcfcfc8,
  GRANITE = 0xdadad4,
  DARK = 0x59606e,
  PAPER = 0xefe0b8,
  GOLD = 0xe8c062,
  RED = 0xd2503c,
  WATER = 0x7cc4e8,
  STRAW = 0xe3cf98;
let G0 = 0,
  LX = 1e3,
  LZ = 1e3; // foot of the walls on lod 2 (they reach down to -drop because no lot slab is drawn there), half size of the lot
const sub = (rng) => new Rng(rng.uint());
const NAMES = ['福海寺', '霁云寺', '海云寺', '云門寺', '见海寺', '福門寺'],
  SHRINES = ['海神宫', '霁宫', '福神宫', '云見宫', '神宫'];

/** Claimed rectangles of a lot. */
class Site {
  constructor() {
    this.r = [];
  }
  add(x0, z0, x1, z1) {
    this.r.push([x0, z0, x1, z1]);
    return this;
  }
  free(x0, z0, x1, z1) {
    return !this.r.some((q) => x0 < q[2] && x1 > q[0] && z0 < q[3] && z1 > q[1]);
  }
  take(x, z, w, d = w) {
    const q = [x - w / 2, z - d / 2, x + w / 2, z + d / 2];
    if (q[0] < 0.45 - LX || q[2] > LX - 0.45 || q[1] < 0.45 - LZ || q[3] > LZ - 0.3 || !this.free(...q)) return false;
    this.r.push(q);
    return true;
  }
}
/** Depth of the steps that lotBase cuts into the front of a lot whose street lies lower. */
function stepDepth(b, max = 4.5) {
  const H = -Math.min(0, b.front || 0);
  if (H <= 0.3) return 0;
  const n = Math.max(2, Math.ceil(H / 0.175));
  return (n - 1) * clamp(Math.min(max, b.d * 0.45) / (n - 1), 0.2, 0.31);
}

// ================================================================================================ roofs, walls, halls
/** Roof of few triangles for lod 1 and 2 (and far away parts): same outline as the kit roof. type 'hip' | 'irimoya' | 'gable' | 'skirt' (run). */
function farRoof(
  mb,
  {
    x = 0,
    z = 0,
    y,
    a,
    b,
    rise,
    type = 'hip',
    inset = 2,
    run,
    axis = 'x',
    hex,
    mat = M.ROOF_TILE,
    ridge,
    gable = 0xf4f0e6,
    rw = 0.5,
    rh = 0.5,
  },
  lod,
) {
  mb.push().translate(x, 0, z);
  if (axis === 'z') {
    mb.rotateY(PI / 2);
    [a, b] = [b, a];
  }
  if (type === 'pyramid') type = 'hip';
  const D = type === 'skirt' ? run : b,
    dh = type === 'irimoya' ? Math.min(inset, a - 0.3) : type === 'gable' ? 0 : D,
    R = [...new Set(lod > 1 ? (type === 'irimoya' ? [0, dh, D] : [0, D]) : [0, type === 'irimoya' ? dh : D * 0.45, D])];
  const up = lod > 1 && type !== 'skirt' ? rh * 0.8 : 0,
    yd = (d) => y + rise * (0.6 * (d / D) + 0.4 * (d / D) ** 2) + up * (d / D), // lod 2: no ridge tiles, the slopes end at their height
    pos = (k, p, d, h) =>
      k === 0 ? [p, h, b - d] : k === 1 ? [a - d, h, -p] : k === 2 ? [-p, h, d - b] : [d - a, h, p],
    half = (k, d) => (k & 1 ? b - d : Math.max(0, a - Math.min(d, dh)));
  mb.use(hex, mat);
  for (const k of type === 'gable' ? [0, 2] : [0, 1, 2, 3])
    for (let i = 0; i < R.length - 1; i++) {
      const d0 = R[i],
        d1 = R[i + 1];
      if (k & 1 && d0 >= dh - 1e-6) break;
      const h0 = half(k, d0),
        h1 = half(k, d1),
        q = [pos(k, -h0, d0, yd(d0)), pos(k, h0, d0, yd(d0)), pos(k, h1, d1, yd(d1)), pos(k, -h1, d1, yd(d1))];
      if (h1 > 0.02) mb.quad(...q);
      else mb.tri(q[0], q[1], q[2]);
    }
  const x1 = a - dh;
  if (type === 'irimoya' || type === 'gable') {
    mb.use(gable, M.PLAIN);
    for (const e of [1, -1]) {
      const w = b - dh,
        h = yd(dh);
      mb.tri([(x1 - 0.02) * e, h, w * e], [(x1 - 0.02) * e, h, -w * e], [(x1 - 0.02) * e, yd(D), 0]);
    }
  }
  if (lod < 2 && type !== 'skirt')
    mb.use(ridge, M.PLAIN).box(-x1 - 0.1, y + rise - 0.2, -rw / 2, x1 + 0.1, y + rise + rh, rw / 2);
  mb.pop();
}
/** Small tiled roof with raised corners and a boarded ceiling, a and b = half sizes at the eave, y = eave. About 130 triangles. Walls or posts below end at wallTop. */
function mini(mb, o, lod) {
  let {
    x = 0,
    z = 0,
    y,
    a,
    b,
    rise,
    type = 'gable',
    lift = 0.2,
    th = 0.16,
    hex,
    mat = M.ROOF_TILE,
    soffit = 0xdcc6a2,
    rw = 0.36,
    rh = 0.3,
    axis = type === 'hip' && b > a ? 'z' : 'x',
  } = o;
  const ridge = o.ridge ?? mixHex(hex, 0x3a4660, 0.2),
    ret = { wallTop: y - th + 0.02, ridgeY: y + rise };
  if (lod) {
    farRoof(mb, { x, z, y, a, b, type, rise, axis, hex, mat, ridge, gable: o.gable ?? soffit, rw, rh }, lod);
    return ret;
  }
  mb.push().translate(x, 0, z);
  if (axis === 'z') {
    mb.rotateY(PI / 2);
    [a, b] = [b, a];
  }
  const hip = type === 'hip',
    S = a > 2.6 ? [-1, -0.86, -0.6, 0, 0.6, 0.86, 1] : [-1, -0.7, 0, 0.7, 1],
    n = S.length - 1,
    R = [0, 0.3, 0.62, 1].map((q) => q * b),
    sl = Math.hypot(b, rise) / b;
  const yd = (d) => y + rise * (0.6 * (d / b) + 0.4 * (d / b) ** 2),
    li = (s, d) => lift * Math.abs(s) ** 3.5 * (1 - d / b) ** 2,
    half = (k, d) => (k & 1 ? b - d : hip ? a - d : a),
    pos = (k, p, d, h) =>
      k === 0 ? [p, h, b - d] : k === 1 ? [a - d, h, -p] : k === 2 ? [-p, h, d - b] : [d - a, h, p];
  for (const k of hip ? [0, 1, 2, 3] : [0, 2]) {
    mb.use(hex, mat);
    patch(mb, n, 3, (i, j) => {
      const d = R[j],
        p = S[i] * half(k, d);
      return [...pos(k, p, d, yd(d) + li(S[i], d)), p, d * sl];
    });
    mb.use(soffit, M.PLAIN);
    patch(mb, n, 1, (i, j) => {
      const p = S[i] * half(k, 0);
      return [...pos(k, p, 0, y + li(S[i], 0) - (j ? 0 : th)), p, j];
    });
    patch(
      mb,
      n,
      1,
      (i, j) => {
        const d = j ? b : 0,
          p = S[i] * half(k, d);
        return [...pos(k, p, d, y - th + (j ? 0 : li(S[i], 0))), p, d];
      },
      true,
    );
  }
  const s = rw / 2,
    prof = [
      [-s, -0.08],
      [-s * 0.7, rh],
      [s * 0.7, rh],
      [s, -0.08],
    ],
    L = hip ? a - b + 0.12 : a + 0.08;
  if (!hip)
    for (const e of [1, -1]) {
      const xw = (a - 0.06) * e,
        H = R.map((d, i) => (i ? yd(d) - 0.03 : y - th));
      mb.use(o.gable ?? soffit, M.PLAIN);
      for (let i = 0; i < 3; i++) {
        const u = b - R[i],
          v = b - R[i + 1],
          q = [
            [xw, H[i], u * e],
            [xw, H[i], -u * e],
            [xw, H[i + 1], -v * e],
            [xw, H[i + 1], v * e],
          ];
        if (v > 1e-3) mb.quad(...q);
        else mb.tri(q[0], q[1], q[2]);
      }
      mb.use(mixHex(soffit, 0x6b5346, 0.25));
      for (const f of [1, -1])
        for (let i = 0; i < 3; i++) {
          const P = (j, h) => [a * e, yd(R[j]) + li(1, R[j]) + h, (b - R[j]) * f],
            q = [P(i, -0.26), P(i + 1, -0.26), P(i + 1, 0), P(i, 0)];
          if (e * f > 0) mb.quad(...q);
          else mb.quad(q[1], q[0], q[3], q[2]);
        }
    }
  else
    for (const sx of [1, -1])
      for (const sz of [1, -1]) {
        mb.use(ridge, M.PLAIN);
        sweep(
          mb,
          R.map((d) => [(a - d) * sx, yd(d) + li(1, d) - 0.01, (b - d) * sz]),
          [
            [-s * 0.7, -0.05],
            [0, rh * 0.8],
            [s * 0.7, -0.05],
          ],
        );
      }
  mb.use(ridge, M.PLAIN);
  if (L > 0.35) {
    sweep(
      mb,
      [
        [-L, y + rise, 0],
        [L, y + rise, 0],
      ],
      prof,
    );
    for (const e of [1, -1]) mb.cbox(e * L, y + rise - 0.16, 0, 0.14, rh + 0.34, rw + 0.12, 'xXYyzZ');
  } else if (o.knob !== false) {
    mb.cbox(0, y + rise - 0.1, 0, rw * 1.5, 0.28, rw * 1.5, 'xXYzZ');
    mb.use(o.knob ?? ridge).sphere(0, y + rise + 0.32, 0, 0.17, 6, 4, { sy: 1.35 });
  }
  mb.pop();
  return ret;
}
/** Garden wall of temples: stone foot, earth or plaster, tiled cap. lines: pale stripes. ribs: tile ribs on the cap (front walls). */
function wall(
  mb,
  pts,
  { h = 1.9, hex = 0xf4f0e6, tile = 0x66788f, foot = STONE, lines = 0, ribs = 0, w = 0.3, g = 0 } = {},
  lod,
) {
  const s = w / 2,
    e = s + 0.27,
    rd = mixHex(tile, 0x3a4660, 0.2),
    P = pts.map((q) => [q[0], g, q[1]]);
  if (lod > 1) {
    sweep(
      mb,
      P.map((q) => [q[0], 0, q[2]]),
      [
        [-s, G0, hex, M.PLASTER],
        [0, h + 0.2, hex, M.PLASTER],
        [s, G0],
      ],
      { caps: false },
    );
    return;
  }
  sweep(
    mb,
    P,
    lod
      ? [
          [-s, 0, hex, M.PLASTER],
          [-s, h - 0.02, tile, M.ROOF_TILE],
          [-e, h, tile, M.ROOF_TILE],
          [0, h + 0.36, tile, M.ROOF_TILE],
          [e, h, tile, M.ROOF_TILE],
          [s, h - 0.02, hex, M.PLASTER],
          [s, 0],
        ]
      : [
          [-s - 0.05, 0, foot, M.STONE],
          [-s - 0.05, 0.32, foot, M.STONE],
          [-s, 0.36, hex, M.PLASTER],
          [-s, h, GRANITE, M.PLAIN],
          [-e, h, rd, M.PLAIN],
          [-e, h + 0.09, tile, M.ROOF_TILE],
          [-0.09, h + 0.33, rd, M.PLAIN],
          [-0.09, h + 0.45, rd, M.PLAIN],
          [0.09, h + 0.45, rd, M.PLAIN],
          [0.09, h + 0.33, tile, M.ROOF_TILE],
          [e, h + 0.09, rd, M.PLAIN],
          [e, h, GRANITE, M.PLAIN],
          [s, h, hex, M.PLASTER],
          [s, 0.36, foot, M.STONE],
          [s + 0.05, 0.32, foot, M.STONE],
          [s + 0.05, 0],
        ],
    { caps: hex },
  );
  if (lod || !(lines || ribs)) return;
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i],
      b = pts[i + 1],
      L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (L < 1) continue;
    at(mb, a[0], g, a[1], Math.atan2(-(b[1] - a[1]), b[0] - a[0]), () => {
      mb.use(mixHex(hex, 0xffffff, 0.55), M.PLAIN);
      for (let k = 0; k < lines; k++) {
        const y = 0.62 + ((h - 0.75) * k) / lines;
        for (const q of [1, -1]) mb.box(0.3, y, q * s, L - 0.3, y + 0.07, q * (s + 0.025), q > 0 ? 'ZyY' : 'zyY');
      }
      if (ribs) {
        mb.use(tile, M.PLAIN);
        for (let x = 0.35; x < L - 0.2; x += ribs)
          for (const q of [1, -1]) {
            const A = [x, h + 0.33, q * 0.1],
              B = [x, h + 0.09, q * (e + 0.02)];
            for (const d of [0.07, -0.07]) {
              const a0 = [x + d, A[1] - 0.02, A[2]],
                b0 = [x + d, B[1] - 0.02, B[2]],
                a1 = [x, A[1] + 0.06, A[2]],
                b1 = [x, B[1] + 0.06, B[2]];
              if (d * q > 0) mb.quad(b0, a0, a1, b1);
              else mb.quad(a0, b0, b1, a1);
            }
          }
      }
    });
  }
}
/** Infill of one bay between two posts, in the frame of the wall: y0 sill, y1 lintel. */
function bay(mb, kind, x0, x1, y0, y1, C) {
  const w = x1 - x0,
    c = (x0 + x1) / 2,
    Q = (a, p, b, q, z) => mb.quad([a, p, z], [b, p, z], [b, q, z], [a, q, z]),
    wd = C.wood;
  if (kind === 'shoji') {
    const k = y0 + 0.5;
    mb.use(wd, M.WOOD);
    Q(x0, y0, x1, k, 0.03);
    mb.use(C.paper ?? PAPER, M.EMISSIVE, 0);
    Q(x0, k, x1, y1, 0.03);
    mb.use(wd, M.PLAIN);
    for (const q of [x0 + 0.03, c, x1 - 0.03]) mb.cbox(q, y0, 0.03, q === c ? 0.1 : 0.06, y1 - y0, 0.06, 'xXZ');
    for (const q of [k, (k + y1) / 2]) mb.box(x0, q, 0, x1, q + 0.045, 0.053, 'yYZ');
    if (w > 2.3) for (const q of [0.25, 0.75]) mb.cbox(x0 + w * q, k + 0.045, 0.03, 0.03, y1 - k - 0.045, 0.05, 'xXZ');
  } else if (kind === 'lattice') {
    mb.use(mixHex(C.dark ?? wd, 0x3a4660, 0.35), M.PLAIN);
    Q(x0, y0, x1, y1, 0.03);
    mb.use(C.lat ?? wd, M.PLAIN);
    const n = Math.max(3, Math.round(w / 0.3));
    for (let i = 0; i < n; i++) mb.cbox(x0 + ((i + 0.5) * w) / n, y0, 0.03, 0.07, y1 - y0, 0.06, 'xXZ');
    mb.box(x0, (y0 + y1) / 2, 0, x1, (y0 + y1) / 2 + 0.09, 0.088, 'yYZ');
  } else if (kind === 'door') {
    mb.use(C.door ?? wd, M.WOOD);
    mb.box(x0 + 0.03, y0, 0, c - 0.02, y1, 0.05, 'xXYZ').box(c + 0.02, y0, 0, x1 - 0.03, y1, 0.05, 'xXYZ');
    mb.use(C.metal ?? GOLD, M.PLAIN);
    for (const s of [-1, 1]) mb.cbox(c + s * 0.14, (y0 + y1) / 2 - 0.1, 0.06, 0.09, 0.2, 0.06, 'xXyYZ');
    for (const q of [0.82])
      mb.box(x0 + 0.1, y0 + (y1 - y0) * q, 0.05, c - 0.1, y0 + (y1 - y0) * q + 0.08, 0.075, 'yYZ').box(
        c + 0.1,
        y0 + (y1 - y0) * q,
        0.05,
        x1 - 0.1,
        y0 + (y1 - y0) * q + 0.08,
        0.075,
        'yYZ',
      );
  } else if (kind === 'renji') {
    const a = Math.max(x0 + 0.1, c - 0.8),
      b = Math.min(x1 - 0.1, c + 0.8),
      p = y0 + 0.7,
      q = y1 - 0.12;
    mb.use(wd, M.PLAIN).box(a - 0.07, p - 0.07, 0, b + 0.07, q + 0.07, 0.06, 'xXyYZ');
    mb.use(0xe9d9a8, M.EMISSIVE, 0);
    Q(a, p, b, q, 0.085);
    mb.use(C.bars ?? 0x7fb08a, M.PLAIN);
    const n = Math.round((b - a) / 0.3);
    for (let i = 0; i < n; i++) mb.cbox(a + ((i + 0.5) * (b - a)) / n, p, 0.1, 0.07, q - p, 0.04, 'xXZ');
  } else if (kind === 'kato') {
    const r = Math.min(0.62, w * 0.36),
      p = y0 + 0.62,
      H = Math.min(1.3, y1 - p - 0.1),
      O = [
        [-1.12, 0],
        [-0.98, 0.5],
        [-0.86, 0.72],
        [-0.5, 0.82],
        [-0.3, 0.92],
        [0, 1],
        [0.3, 0.92],
        [0.5, 0.82],
        [0.86, 0.72],
        [0.98, 0.5],
        [1.12, 0],
      ].map(([u, v]) => [c + u * r, p + v * H]),
      fan = (g, z) => {
        for (let i = 1; i < O.length - 1; i++)
          mb.tri([g(O[0])[0], g(O[0])[1], z], [g(O[i + 1])[0], g(O[i + 1])[1], z], [g(O[i])[0], g(O[i])[1], z]);
      };
    mb.use(C.kato ?? 0x5c4a42, M.PLAIN);
    fan(([x, y]) => [c + (x - c) * 1.17, p + (y - p) * 1.1 - 0.08], 0.03);
    mb.use(PAPER, M.EMISSIVE, 0);
    fan((q) => q, 0.055);
    mb.use(C.kato ?? 0x5c4a42, M.PLAIN);
    for (const q of [-0.45, 0, 0.45]) mb.cbox(c + q * r, p, 0.07, 0.035, H * 0.8, 0.03, 'xXZ');
  } else if (kind === 'board') {
    mb.use(C.board2 ?? wd, M.WOOD);
    Q(x0, y0, x1, y1, 0.03);
    mb.use(mixHex(wd, 0xffffff, 0.12), M.PLAIN);
    for (let q = 1; q < 3; q++) mb.cbox(x0 + (w * q) / 3, y0, 0.03, 0.05, y1 - y0, 0.055, 'xXZ');
  }
}
/** Timber building: plaster walls, posts, beams and infill bays. bays: { f, b, l, r } = (i, n) => kind. */
function body(mb, q, y0, y1, C, bays = {}, { step = 2.1, tie = 0, face = M.WOOD_LATTICE } = {}, lod) {
  if (lod) {
    const u = lod > 1 && y0 < 1.3 ? G0 : y0;
    mb.facadeBox(
      q.x0,
      q.z0,
      q.x1,
      q.z1,
      u,
      y1,
      { f: face, b: M.PLASTER, l: M.PLASTER, r: M.PLASTER },
      step,
      y1 - u,
      C.wall,
    );
    return;
  }
  mb.use(C.wall, M.PLASTER).box(q.x0, y0, q.z0, q.x1, y1, q.z1, 'xXzZ');
  const t = C.t ?? 0.22,
    lin = Math.min(y0 + 2.25, y1 - 0.4);
  mb.use(C.wood, M.PLAIN);
  for (const x of [q.x0, q.x1]) for (const z of [q.z0, q.z1]) mb.cbox(x, y0, z, t + 0.06, y1 - y0, t + 0.06, 'xXzZ');
  for (const s of 'frbl')
    onSide(mb, q, s, (L) => {
      const n = Math.max(1, Math.round(L / step) | (s === 'f' || s === 'b' ? 1 : 0)),
        f = bays[s];
      mb.use(C.wood, M.PLAIN);
      for (let i = 1; i < n; i++) mb.cbox((L * i) / n, y0, 0.05, t, y1 - y0, 0.15, 'xXZ');
      mb.box(0, y1 - 0.28, 0, L, y1, 0.09, 'yZ')
        .box(0, y0, 0, L, y0 + 0.14, 0.09, 'YZ')
        .box(0, lin, 0, L, lin + 0.16, 0.09, 'yYZ');
      if (tie) mb.box(0, y1 - 0.28 - tie, 0, L, y1 - 0.42 - tie + 0.28, 0.07, 'yYZ');
      if (f)
        for (let i = 0; i < n; i++) {
          const k = f(i, n);
          if (k)
            bay(
              mb,
              k,
              (L * i) / n + t / 2 + (i ? 0 : 0.03),
              (L * (i + 1)) / n - t / 2 - (i === n - 1 ? 0.03 : 0),
              y0 + 0.14,
              lin,
              C,
            );
        }
    });
}
const mid = (i, n) => Math.abs(i - (n - 1) / 2),
  BAYS = {
    zen: {
      f: (i, n) => (mid(i, n) < 1 ? 'shoji' : i === 0 || i === n - 1 ? 'kato' : 'shoji'),
      l: (i, n) => (i === n - 1 ? 'board' : i % 2 ? 'kato' : null),
      r: (i, n) => (i === 0 ? 'board' : i % 2 ? 'kato' : null),
      b: (i, n) => (mid(i, n) < 1 ? 'board' : null),
    },
    red: {
      f: (i, n) => (mid(i, n) < 1.1 ? 'door' : 'renji'),
      l: (i, n) => (i === n - 1 ? 'door' : i % 2 ? null : 'renji'),
      r: (i) => (i === 0 ? 'door' : i % 2 ? 'renji' : null),
      b: (i, n) => (mid(i, n) < 1 ? 'door' : null),
    },
    shrine: {
      f: (i, n) => (mid(i, n) < 1 ? 'lattice' : 'shoji'),
      l: () => 'lattice',
      r: () => 'lattice',
      b: () => 'board',
    },
    plain: { f: () => 'shoji', l: (i) => (i % 2 ? null : 'renji'), r: (i) => (i % 2 ? null : 'renji'), b: () => null },
    boards: { f: (i, n) => (mid(i, n) < 1 ? 'door' : 'board'), l: () => 'board', r: () => 'board', b: () => 'board' },
  };
/** Kit roof on lod 0, few triangles further away. big: the kit's middle version on lod 1. */
const roof = (mb, o, lod, big = false) =>
  lod === 0 || (lod === 1 && big) ? curvedRoof(mb, { disc: o.ridge, ...o, flat: lod === 0 }, lod) : farRoof(mb, o, lod);
/** Eave height so that the walls below a kit roof end at `top`. */
const eaveY = (top, rise, B, over, th = 0.3) => {
  const q = over / B;
  return top - rise * (0.58 * q + 0.42 * q * q) + th - 0.05;
};
/**
 * Hall in local coordinates, front +z: podium or veranda on stilts, steps, timber walls, large curved roof, porch over the steps.
 * w, d = walls; h = wall height; base = floor above the ground; ov = width of the veranda; over = eave; deck: timber veranda, otherwise stone podium; porch: 'kara' | 'chidori' | null; fine: ribs and rafters.
 */
function hall(mb, o, C, lod) {
  const {
      w,
      d,
      h = 3.6,
      base = 0.9,
      ov = 1.2,
      over = 1.9,
      type = 'irimoya',
      deck = true,
      porch = 'kara',
      fine = true,
      bays = 'zen',
      lift = 0.42,
      rail = true,
      offer = false,
      name = null,
    } = o,
    X = w / 2,
    Z = d / 2,
    g = lod > 1 ? G0 : 0,
    top = base + h,
    A = X + over,
    B = Z + over;
  const Bm = Math.min(A, B),
    rise = o.rise ?? Bm * 0.64,
    yE = eaveY(top, rise, Bm, over),
    inset = o.inset ?? Math.min(Math.max(Bm * 0.5, over + 0.45), Math.max(A, B) - 1),
    sw = o.sw ?? clamp(w * 0.34, 2.2, 5),
    nst = Math.max(1, Math.round(base / 0.17)),
    run = nst * 0.3,
    zs = Z + ov + (deck ? 0 : 0.06);
  const axis = B > A ? 'z' : 'x';
  roof(
    mb,
    {
      y: yE,
      a: A,
      b: B,
      type,
      rise,
      over,
      lift,
      inset,
      axis,
      hex: C.roof,
      mat: C.mat ?? M.ROOF_TILE,
      ridge: C.ridge,
      soffit: C.soffit,
      gable: C.gable ?? C.wall,
      board: C.board,
      latticeHex: C.wood,
      rib: C.ribs === false ? 0 : Math.max(1, w / 9),
      rafter: fine ? Math.max(1.2, w / 9) : 0,
      rafterHex: C.wood,
      flat: true,
      orn: C.orn ?? null,
      rw: 0.6,
      rh: 0.7,
    },
    lod,
    fine,
  );
  body(mb, { x0: -X, z0: -Z, x1: X, z1: Z }, base, top, C, BAYS[bays], { tie: h > 3.9 ? 0.55 : 0, step: o.step }, lod);
  if (lod > 1) return { zs, yE, top };
  if (lod) {
    mb.use(deck ? C.wood : STONE, deck ? M.WOOD : M.STONE).box(-X - ov, g, -Z - ov, X + ov, base, Z + ov, 'xXzZY');
  } else if (deck) {
    mb.use(C.deck ?? C.wood, M.WOOD).box(-X - ov, base - 0.16, -Z - ov, X + ov, base, Z + ov, 'xXyYzZ');
    mb.use(mixHex(STONE, 0x9a8a78, 0.35), M.STONE).box(-X - 0.1, 0, -Z - 0.1, X + 0.1, base - 0.16, Z + 0.1, 'xXzZ');
    mb.use(C.wood, M.PLAIN);
    const e = 0.22,
      nx = Math.max(2, Math.round((w + 2 * ov) / 2.6)),
      nz = Math.max(2, Math.round((d + 2 * ov) / 2.6));
    for (let i = 0; i <= nx; i++)
      for (const s of [1, -1])
        mb.cbox(lerp(-X - ov + e, X + ov - e, i / nx), 0, s * (Z + ov - e), 0.16, base - 0.16, 0.16, 'xXzZ');
    for (let i = 1; i < nz; i++)
      for (const s of [1, -1])
        mb.cbox(s * (X + ov - e), 0, lerp(-Z - ov + e, Z + ov - e, i / nz), 0.16, base - 0.16, 0.16, 'xXzZ');
    if (rail && base > 0.55) {
      mb.use(C.rail ?? C.wood, M.PLAIN);
      const u = X + ov - 0.12,
        v = Z + ov - 0.12,
        a = sw / 2 + 0.12,
        P = [
          [a, v],
          [u, v],
          [u, -v],
          [-u, -v],
          [-u, v],
          [-a, v],
        ];
      for (const [y, k] of [
        [0.72, 0.09],
        [0.4, 0.06],
      ])
        for (let i = 0; i < 5; i++) {
          const p = P[i],
            q = P[i + 1],
            hx = p[1] === q[1];
          mb.box(
            Math.min(p[0], q[0]) - (hx ? 0 : k / 2),
            base + y,
            Math.min(p[1], q[1]) - (hx ? k / 2 : 0),
            Math.max(p[0], q[0]) + (hx ? 0 : k / 2),
            base + y + k,
            Math.max(p[1], q[1]) + (hx ? k / 2 : 0),
            hx ? 'yYzZ' : 'xXyY',
          );
        }
      for (let i = 0; i < 5; i++) {
        const p = P[i],
          q = P[i + 1],
          L = Math.hypot(q[0] - p[0], q[1] - p[1]),
          n = Math.max(1, Math.round(L / 2.1));
        for (let j = 0; j < n; j++)
          mb.cbox(lerp(p[0], q[0], j / n), base, lerp(p[1], q[1], j / n), 0.12, 0.92, 0.12, 'xXzZY');
      }
      mb.cbox(-a, base, v, 0.12, 0.92, 0.12, 'xXzZY');
    }
  } else {
    mb.use(STONE, M.STONE).box(-X - ov, 0, -Z - ov, X + ov, base - 0.14, Z + ov, 'xXzZ');
    mb.use(GRANITE, M.STONE).box(
      -X - ov - 0.06,
      base - 0.14,
      -Z - ov - 0.06,
      X + ov + 0.06,
      base,
      Z + ov + 0.06,
      'xXyYzZ',
    );
  }
  if (o.chigi && !lod) {
    const R = yE + rise + 0.45,
      L = Math.max(A, B) - (type === 'gable' ? 0 : inset),
      n = Math.max(3, Math.round(L * 0.8) | 1);
    mb.use(o.chigiHex ?? C.board, M.PLAIN);
    at(mb, 0, 0, 0, axis === 'z' ? PI / 2 : 0, () => {
      for (let i = 0; i < n; i++) {
        const x = lerp(-L * 0.72, L * 0.72, i / (n - 1));
        mb.beam([x, R, -0.5], [x, R, 0.5], 0.2, 0.2);
      }
      for (const e of [1, -1])
        for (const f of [1, -1])
          mb.beam(
            [e * (L - 0.12 - (f > 0 ? 0 : 0.14)), R - 1.0, -f * 0.75],
            [e * (L - 0.12 - (f > 0 ? 0 : 0.14)), R + 0.95, f * 0.55],
            0.1,
            0.2,
          );
    });
  }
  steps(
    mb,
    -sw / 2,
    sw / 2,
    zs,
    zs + run,
    base,
    0,
    {
      hex: deck && base < 1.3 ? mixHex(C.deck ?? C.wood, 0xffffff, 0.15) : GRANITE,
      mat: deck && base < 1.3 ? M.WOOD : M.STONE,
    },
    lod,
  );
  let pz = zs + run;
  if (porch) {
    pz = Math.max(zs + run + 0.55, B + 0.5);
    const hw = sw / 2 + 0.85,
      pr = porch === 'kara' ? hw * 0.42 : hw * 0.6,
      yP = yE - 0.42,
      s = Math.max(0, pr - 0.42) / ((rise * 0.62) / Bm),
      col = sw / 2 + 0.28;
    gableDormer(
      mb,
      {
        z: pz,
        y: yP,
        hw,
        rise: pr,
        depth: pz - B + s + 0.9,
        kind: porch,
        hex: C.roof,
        mat: C.mat ?? M.ROOF_TILE,
        ridge: C.ridge,
        board: C.board,
        soffit: C.soffit,
        gable: C.wall,
        orn: C.orn ?? C.ridge,
        wall: false,
        rib: C.ribs === false ? 0 : 1.4,
      },
      lod,
    );
    mb.use(C.wood, M.PLAIN);
    for (const e of [1, -1]) mb.cbox(e * col, 0, pz - 0.5, 0.24, yP - 0.08, 0.24, 'xXzZ');
    if (!lod) {
      mb.box(-col, yP - 0.62, pz - 0.6, col, yP - 0.34, pz - 0.4, 'yYzZ');
      mb.use(STONE, M.STONE);
      for (const e of [1, -1]) mb.cbox(e * col, 0, pz - 0.5, 0.42, 0.18, 0.42, 'xXzZY');
      if (name) plaque(mb, 0, yP - 0.18, pz - 0.34, 1.5, 0.52, name, {}, lod);
      for (const e of [1, -1])
        if (C.lamps !== false) glowLamp(mb, e * (col - 0.5), yP - 0.64, pz - 0.5, C.lamp ?? 0xf2e6c8);
    }
    if (o.straw) shime(mb, [-col + 0.1, yP - 0.7, pz - 0.32], [col - 0.1, yP - 0.7, pz - 0.32], 0.2, lod);
  } else if (name && !lod) plaque(mb, 0, top - 0.75, Z + 0.24, 1.7, 0.6, name, {}, lod);
  if (offer && !lod) {
    const z = Z + ov * 0.55;
    mb.use(0xa8835e, M.WOOD).cbox(0, base, z, 1.25, 0.55, 0.55, 'xXzZ');
    mb.use(0x8f6a4a, M.PLAIN);
    for (let i = 0; i < 6; i++) mb.cbox(-0.55 + i * 0.22, base + 0.55, z, 0.07, 0.06, 0.6, 'xXyYzZ');
    if (porch) {
      mb.use(GOLD).sphere(0, yE - 0.9, Z + ov + 0.1, 0.17, 7, 5);
      for (let i = 0; i < 5; i++)
        mb.use(i % 2 ? 0xf6f2e8 : 0xd9604a).cyl(
          0,
          base + 0.75 + (i * (yE - 1.8 - base)) / 5,
          Z + ov + 0.1,
          0.055,
          (yE - 1.8 - base) / 5,
          5,
          { cap: i === 4, capBottom: i === 0 },
        );
    }
  }
  return { zs, yE, top, front: pz };
}
/** Hanging paper lantern of few triangles, top at y. */
function glowLamp(mb, x, y, z, hex, r = 0.19, h = 0.5) {
  mb.use(hex, M.EMISSIVE, 60).cyl(x, y - 0.06 - h, z, r, h, 7, { cap: false });
  mb.use(0x4b5264, M.PLAIN)
    .cyl(x, y - 0.1 - h, z, r * 0.7, 0.06, 5, { cap: false, capBottom: true })
    .cyl(x, y - 0.07, z, r * 1.04, 0.07, 6);
}
/** Reach of a hall in front of its walls (steps and porch). */
const reach = (base, ov, over, porch) =>
  Math.max(ov + 0.06 + Math.max(1, Math.round(base / 0.17)) * 0.3 + (porch ? 0.55 : 0), over + (porch ? 0.5 : 0));

// ================================================================================================ gates
/** Four legged roofed gate across x, opening w. leaf: opening angle of the door leaves. Depth 2.6 m, width of the roof w + 1.9. */
function roofGate(mb, { w = 2.8, h = 2.9, name = null, open = 1.25, rear = true }, C, lod) {
  const X = w / 2 + 0.16,
    g = lod > 1 ? G0 : 0,
    r = mini(
      mb,
      {
        y: h + 0.62,
        a: w / 2 + 0.95,
        b: 1.35,
        rise: 0.95,
        lift: 0.22,
        hex: C.roof,
        mat: C.mat,
        ridge: C.ridge,
        soffit: C.soffit,
        gable: C.wall,
      },
      lod,
    );
  mb.use(C.wood, M.PLAIN);
  for (const e of [1, -1]) {
    mb.cbox(e * X, g, 0, 0.32, r.wallTop - g, 0.32, 'xXzZ');
    if (rear && lod < 2) mb.cbox(e * X, 0, -0.95, 0.2, r.wallTop, 0.2, 'xXzZ');
  }
  if (lod > 1) return;
  mb.box(-X - 0.45, h - 0.12, -0.13, X + 0.45, h + 0.16, 0.13, 'xXyYzZ');
  if (lod) return;
  for (const e of [1, -1]) {
    if (rear) mb.cbox(e * X, h - 0.75, -0.5, 0.12, 0.2, 0.66, 'xXyY');
    mb.use(STONE, M.STONE).cbox(e * X, 0, 0, 0.5, 0.16, 0.5, 'xXzZY');
    mb.use(C.wood, M.PLAIN);
    at(mb, e * (w / 2), 0, 0, e > 0 ? open : -open, () => {
      mb.use(C.door ?? C.wood, M.WOOD).box(
        e > 0 ? -w / 2 + 0.04 : 0,
        0.08,
        -0.05,
        e > 0 ? 0 : w / 2 - 0.04,
        h - 0.16,
        0.05,
        'xXyYzZ',
      );
      mb.use(C.metal ?? DARK, M.PLAIN);
      for (const y of [0.5, h - 0.75])
        for (const s of [1, -1])
          mb.box(
            e > 0 ? -w / 2 + 0.2 : 0.1,
            y,
            s * 0.05,
            e > 0 ? -0.1 : w / 2 - 0.2,
            y + 0.09,
            s * 0.075,
            s > 0 ? 'yYZ' : 'yYz',
          );
    });
    mb.use(C.wood, M.PLAIN);
  }
  if (name) plaque(mb, 0, h + 0.33, 0.3, 1.25, 0.44, name, {}, lod);
}
/** Two storey gate tower, three bays wide (w), depth d, open passage in the middle bay. */
function towerGate(mb, { w = 7, d = 3.8, h1 = 3.5, h2 = 2.4, name = null, statues = true }, C, lod) {
  const X = w / 2,
    Z = d / 2,
    g = lod > 1 ? G0 : 0,
    p = w * 0.19,
    B2 = Z + 1.2,
    rise = B2 * 0.72,
    y2 = h1 + 0.55,
    top = y2 + h2;
  roof(
    mb,
    {
      y: eaveY(top, rise, B2, 1.25),
      a: X + 1.0,
      b: B2,
      type: 'irimoya',
      inset: 1.75,
      rise,
      over: 1.25,
      lift: 0.38,
      hex: C.roof,
      mat: C.mat ?? M.ROOF_TILE,
      ridge: C.ridge,
      soffit: C.soffit,
      gable: C.wall,
      board: C.board,
      rib: 0,
      rafter: 0,
      flat: true,
      orn: C.orn ?? null,
      rw: 0.5,
      rh: 0.6,
    },
    lod,
  );
  body(
    mb,
    { x0: -X + 0.25, x1: X - 0.25, z0: -Z + 0.25, z1: Z - 0.25 },
    y2,
    top,
    C,
    { f: (i, n) => (mid(i, n) < 1 ? 'door' : 'renji'), b: (i, n) => (mid(i, n) < 1 ? 'door' : null) },
    { step: 1.9 },
    lod,
  );
  if (lod > 1) {
    mb.use(C.wood, M.PLAIN).box(-X, g, -Z, X, y2, Z, 'xXzZ');
    return;
  }
  if (lod) {
    for (const e of [1, -1]) mb.use(C.wood, M.PLAIN).box(e > 0 ? p : -X, g, -Z, e > 0 ? X : -p, h1, Z, 'xXzZ');
    mb.box(-X - 0.6, h1, -Z - 0.6, X + 0.6, y2, Z + 0.6, 'xXyYzZ');
    return;
  }
  mb.use(C.wood, M.PLAIN);
  for (const x of [-X, -p, p, X]) for (const z of [Z, 0, -Z]) mb.cyl(x, 0, z, 0.17, h1, 7, { cap: false });
  mb.use(C.wood, M.PLAIN);
  for (const z of [Z, -Z]) mb.box(-X, h1 - 0.55, z - 0.1, X, h1 - 0.25, z + 0.1, 'yYzZ');
  for (const x of [-X, X]) mb.box(x - 0.1, h1 - 0.95, -Z, x + 0.1, h1 - 0.65, Z, 'xXyY');
  mb.use(C.deck ?? C.wood, M.WOOD).box(-X - 0.75, h1, -Z - 0.75, X + 0.75, h1 + 0.18, Z + 0.75, 'xXyYzZ');
  mb.use(C.wall, M.PLASTER).box(-X, h1 + 0.18, -Z, X, y2, Z, 'xXzZY');
  mb.use(C.rail ?? C.wood, M.PLAIN);
  const u = X + 0.66,
    v = Z + 0.66;
  for (const y of [0.45, 0.8])
    for (const s of [1, -1])
      mb.box(-u - 0.2, h1 + y, s * v - 0.035, u + 0.2, h1 + y + 0.07, s * v + 0.035, 'xXyYzZ').box(
        s * u - 0.03,
        h1 + y + 0.015,
        -v + 0.035,
        s * u + 0.03,
        h1 + y + 0.055,
        v - 0.035,
        'xXyY',
      );
  for (const x of [-u, -p, p, u]) for (const s of [1, -1]) mb.cbox(x, h1 + 0.18, s * v, 0.1, 0.72, 0.1, 'xXzZY');
  for (const e of [1, -1]) {
    const a = e > 0 ? p + 0.1 : -X + 0.1,
      c = e > 0 ? X - 0.1 : -p - 0.1;
    mb.use(C.wall, M.PLASTER).box(a, 0.16, -0.06, c, h1 - 0.3, 0.06, 'zZY');
    if (statues) {
      mb.use(0xc9655a).cbox((a + c) / 2, 0.16, 0.7, 0.9, 0.4, 0.7, 'xXzZY');
      mb.use(0xb9695a).cyl((a + c) / 2, 0.56, 0.65, 0.34, 1.25, 7, { r1: 0.42 });
      mb.use(0xd98b66).sphere((a + c) / 2, 2.05, 0.68, 0.24, 6, 4);
      mb.use(C.wood);
      const n = 4;
      for (let i = 1; i < n; i++) mb.cbox(lerp(a, c, i / n), 0.16, Z - 0.02, 0.06, 1.9, 0.06, 'xXzZ');
      mb.box(a, 2.06, Z - 0.07, c, 2.18, Z + 0.03, 'yYzZ');
    }
  }
  if (name) plaque(mb, 0, h1 - 0.4, Z + 0.22, 1.8, 0.62, name, {}, lod);
}

// ================================================================================================ small things
/** Granite lantern of few triangles, 1.7 m high at s = 1. */
function lamp(mb, x, z, s, lod, y = 0) {
  if (lod) return;
  mb.push().translate(x, y, z).scale(s);
  mb.use(STONE, M.STONE)
    .cbox(0, 0, 0, 0.6, 0.2, 0.6, 'xXzZY')
    .cyl(0, 0.2, 0, 0.14, 0.75, 6, { cap: false })
    .cbox(0, 0.95, 0, 0.5, 0.14, 0.5);
  mb.use(0xffe2a4, M.EMISSIVE, 20).cbox(0, 1.09, 0, 0.32, 0.3, 0.32, 'xXzZ');
  mb.use(STONE, M.STONE)
    .cyl(0, 1.39, 0, 0.52, 0.1, 6, { r1: 0.48, cap: false, capBottom: true })
    .cyl(0, 1.49, 0, 0.48, 0.24, 6, { r1: 0.1, cap: false })
    .sphere(0, 1.8, 0, 0.1, 5, 3);
  mb.pop();
}
/** Slim torii for rows of them: about 70 triangles. */
function gateRed(mb, x, z, w, h, C, lod, y = 0) {
  const r = 0.05 + w * 0.035,
    L = w / 2 + r * 5,
    g = lod > 1 ? G0 : 0,
    R = C.torii ?? 0xe0563a,
    K = C.cap ?? 0x4b5264;
  mb.push().translate(x, y, z);
  mb.use(R, M.PLAIN);
  if (lod > 1) {
    for (const e of [1, -1]) mb.cbox((e * w) / 2, g, 0, r * 2, h - r * 2 - g, r * 2, 'xXzZ');
    mb.use(K).box(-L, h - r * 2, -r, L, h, r);
    mb.pop();
    return;
  }
  for (const e of [1, -1]) {
    if (lod) mb.cbox((e * w) / 2, g, 0, r * 1.8, h - r * 2 - g, r * 1.8, 'xXzZ');
    else {
      mb.cyl((e * w) / 2, 0.3, 0, r, h - 0.3 - r * 2, 6, { cap: false });
      mb.use(K).cyl((e * w) / 2, 0, 0, r * 1.25, 0.3, 6);
      mb.use(R);
    }
  }
  const P = (Y, l) =>
      lod
        ? [
            [-l, Y, 0],
            [l, Y, 0],
          ]
        : [
            [-l, Y + r * 1.6, 0],
            [-l * 0.62, Y + r * 0.2, 0],
            [l * 0.62, Y + r * 0.2, 0],
            [l, Y + r * 1.6, 0],
          ],
    S = (k, q) => [
      [-k, 0],
      [-k, q],
      [k, q],
      [k, 0],
      [-k, 0],
    ];
  if (lod < 2) mb.box(-w / 2 - r * 2.5, h * 0.76, -r * 0.55, w / 2 + r * 2.5, h * 0.76 + r * 1.7, r * 0.55, 'xXyYzZ');
  sweep(mb, P(h - r * 2.2, L - r), S(r * 0.8, r * 1.2));
  mb.use(K);
  sweep(mb, P(h - r * 0.98, L), S(r * 1.2, r * 0.9));
  mb.pop();
}
/** Guardian on a plinth, facing local +z. kind 'dog' | 'fox'. */
function beast(mb, x, z, yaw, s, kind, lod, hex = 0xc9cec9) {
  if (lod) return;
  mb.push().translate(x, 0, z).rotateY(yaw).scale(s);
  mb.use(STONE, M.STONE).cbox(0, 0, 0, 1.0, 0.3, 1.25, 'xXzZY').cbox(0, 0.3, 0, 0.72, 0.75, 0.98, 'xXzZY');
  const y = 1.05,
    fox = kind === 'fox';
  mb.use(fox ? 0xf4f2ea : hex, M.PLAIN);
  mb.sphere(0, y + 0.22, -0.2, 0.24, 6, 4)
    .cyl(0, y, 0.12, 0.2, 0.62, 6, { r1: 0.15 })
    .cbox(-0.1, y, 0.32, 0.09, 0.4, 0.1, 'xXzZY')
    .cbox(0.1, y, 0.32, 0.09, 0.4, 0.1, 'xXzZY');
  mb.sphere(0, y + 0.78, 0.16, fox ? 0.16 : 0.22, 6, 4);
  if (fox) {
    mb.push()
      .translate(0, y + 0.74, 0.28)
      .rotateX(PI / 2)
      .cyl(0, 0, 0, 0.1, 0.22, 5, { r1: 0.02 })
      .pop();
    for (const e of [1, -1]) mb.cyl(e * 0.09, y + 0.88, 0.12, 0.06, 0.2, 4, { r1: 0 });
    mb.push()
      .translate(0, y + 0.05, -0.36)
      .rotateX(-0.25)
      .cyl(0, 0, 0, 0.07, 0.4, 5, { r1: 0.15, cap: false })
      .cyl(0, 0.4, 0, 0.15, 0.36, 5, { r1: 0 })
      .pop();
  } else {
    mb.cbox(0, y + 0.66, 0.36, 0.22, 0.16, 0.18, 'xXyYZ')
      .sphere(0, y + 0.55, -0.42, 0.17, 5, 3, { sy: 1.4 })
      .cyl(0, y + 0.42, 0.14, 0.3, 0.3, 7, { r1: 0.2, cap: false });
  }
  mb.use(0xd9483a, M.PLAIN).cyl(0, y + 0.46, 0.14, fox ? 0.23 : 0.33, 0.13, 7, { r1: fox ? 0.18 : 0.27, cap: false });
  mb.pop();
}
/** Little stone figure with a red bib and cap. */
function jizo(mb, x, z, s, lod, y = 0) {
  if (lod) return;
  mb.use(STONE, M.STONE).cbox(x, y, z, 0.46 * s, 0.22 * s, 0.42 * s, 'xXzZY');
  mb.use(0xc3c8c4, M.PLAIN)
    .cyl(x, y + 0.22 * s, z, 0.17 * s, 0.55 * s, 6, { r1: 0.12 * s })
    .sphere(x, y + 0.88 * s, z, 0.13 * s, 6, 4);
  mb.use(0xd9483a)
    .cyl(x, y + 0.52 * s, z + 0.01, 0.21 * s, 0.22 * s, 6, { r1: 0.13 * s, cap: false })
    .cyl(x, y + 0.94 * s, z, 0.145 * s, 0.1 * s, 6, { r1: 0.06 * s });
}
/** Rock half sunk into the ground. */
const rock = (mb, x, y, z, r, h, rng, lod, hex = 0xb4bcc0) => {
  const q = sub(rng);
  if (lod < 2)
    lump(mb, x, y + h * 0.35, z, r, h * 0.65, r * 0.8, {
      seg: lod ? 4 : 6,
      rings: lod ? 3 : 4,
      rough: 0.34,
      rng: q,
      low: mixHex(hex, 0x59606e, 0.35),
      top: hex,
      mat: M.STONE,
      root: 99,
    });
};
/** Big tree: prop on lod 0 and 1, simple crown on lod 2. n = height of the prop. */
const TREE = {
  tree_pine: [9, 0x4b9364, 0.42],
  tree_cedar: [17, 0x4f8f62, 0.24],
  tree_ginkgo: [11.5, 0x8cc66e, 0.34],
  tree_camphor: [12.5, 0x5ba35a, 0.52],
  tree_zelkova: [12, 0x6fb45c, 0.45],
  tree_sakura: [7.5, 0xf5bccd, 0.55],
  tree_round_s: [5, 0x6fb45c, 0.42],
  tree_bamboo: [9, 0x8cc66e, 0.28],
};
function tree(mb, id, x, z, k, yaw, lod, far = true) {
  k = Math.min(k, Math.max(0.28, (Math.min(LX - Math.abs(x), LZ - Math.abs(z)) + 0.55) / (TREE[id][0] * TREE[id][2])));
  if (lod < 2) prop(mb, id, x, 0, z, yaw, k, 0);
  else if (far) {
    const [h, c, w] = TREE[id];
    farTree(mb, x, 0, z, h * k, c, w);
  }
}
/** Planting along the borders: tries n places in a rectangle; every tree claims its trunk. big: ids with weights. */
function grove(mb, S, rng, n, [x0, z0, x1, z1], ids, k, lod, size = 1.6, farMax = 1) {
  const q = sub(rng);
  let f = 0;
  for (let i = 0; i < n; i++) {
    const id = q.pick(ids),
      s = q.f(k[0], k[1]),
      yaw = q.f(0, 6.28);
    for (let t = 0; t < 5; t++) {
      const x = q.f(x0, x1),
        z = q.f(z0, z1);
      if (S.take(x, z, size)) {
        tree(mb, id, x, z, s, yaw, lod, f++ < farMax);
        break;
      }
    }
  }
}
/** Shrubs, rocks and small trees scattered in a rectangle. */
function shrubs(mb, S, rng, n, [x0, z0, x1, z1], lod, kinds = ['azalea', 'azalea', 'rock', 'round']) {
  const q = sub(rng);
  for (let i = 0; i < n; i++) {
    const k = q.pick(kinds),
      r = q.f(0.35, 0.75),
      x = q.f(x0, x1),
      z = q.f(z0, z1),
      c = q.pick([0x6fb45c, 0x5ba35a, 0x7fbf63, 0xe88fb0]),
      m = sub(q);
    if (!S.take(x, z, r * 2 + 0.2) || lod) continue;
    if (k === 'rock') rock(mb, x, 0, z, r * 0.7, r, m, lod);
    else if (k === 'azalea')
      lump(mb, x, r * 0.3, z, r, r * 0.72, r, { seg: 6, rings: 3, open: true, low: mixHex(c, 0x3f8a5e, 0.35), top: c });
    else yardTree(mb, x, 0, z, 1.8 + r * 2.4, { kind: k }, m, lod);
  }
}
/** Washing place: stone basin under a small roof, 3.4 x 2.4 m. */
function chozu(mb, x, z, yaw, C, lod, w = 3.2, d = 2.2) {
  const g = lod > 1 ? G0 : 0;
  if (lod > 1) return;
  at(mb, x, 0, z, yaw, () => {
    const r = mini(
      mb,
      {
        y: 2.55,
        a: w / 2 + 0.25,
        b: d / 2 + 0.3,
        rise: 0.75,
        hex: C.roof,
        mat: C.mat,
        ridge: C.ridge,
        soffit: C.soffit,
        rw: 0.28,
        rh: 0.22,
      },
      lod,
    );
    mb.use(C.wood, M.PLAIN);
    for (const e of [1, -1])
      for (const f of [1, -1]) mb.cbox(e * (w / 2 - 0.35), g, f * (d / 2 - 0.3), 0.14, r.wallTop - g, 0.14, 'xXzZ');
    mb.use(STONE, M.STONE).cbox(0, 0, 0, 1.6, 0.62, 0.8, 'xXzZY');
    if (lod) return;
    mb.use(WATER, M.WATER_STILL).cbox(0, 0.64, 0, 1.36, 0, 0.56, 'Y');
    mb.use(0xb98a5e, M.PLAIN);
    for (const f of [-0.12, 0.14]) mb.cbox(0.06 - f, 0.7, f, 1.2, 0.03, 0.03, 'xXyYzZ');
    for (const e of [-0.4, 0, 0.4]) {
      mb.cyl(e, 0.73, 0.05, 0.05, 0.08, 5);
    }
  });
}
/** Rack with wooden prayer tablets (ema) or fortune slips. */
function ema(mb, x, z, yaw, rng, C, lod, w = 2.2) {
  const q = sub(rng);
  if (lod) return;
  at(mb, x, 0, z, yaw, () => {
    mb.use(C.wood, M.PLAIN);
    for (const e of [1, -1]) mb.cbox((e * w) / 2, 0, 0, 0.1, 1.95, 0.1, 'xXzZ');
    mb.use(C.roof, M.PLAIN);
    mb.push().translate(0, 1.95, 0);
    mb.quad([-w / 2 - 0.2, 0, 0.4], [w / 2 + 0.2, 0, 0.4], [w / 2 + 0.2, 0.25, 0], [-w / 2 - 0.2, 0.25, 0])
      .quad([w / 2 + 0.2, 0, -0.4], [-w / 2 - 0.2, 0, -0.4], [-w / 2 - 0.2, 0.25, 0], [w / 2 + 0.2, 0.25, 0])
      .quad([-w / 2 - 0.2, 0, -0.4], [w / 2 + 0.2, 0, -0.4], [w / 2 + 0.2, 0, 0.4], [-w / 2 - 0.2, 0, 0.4]);
    for (const e of [1, -1]) {
      const p = [
        [e * (w / 2 + 0.2), 0, e * 0.4],
        [e * (w / 2 + 0.2), 0, -e * 0.4],
        [e * (w / 2 + 0.2), 0.25, 0],
      ];
      mb.tri(...p);
    }
    mb.pop();
    mb.use(C.wood, M.PLAIN);
    for (const y of [0.8, 1.25, 1.7]) mb.box(-w / 2 + 0.05, y, -0.03, w / 2 - 0.05, y + 0.05, 0.03, 'yYzZ');
    for (const y of [0.52, 0.97, 1.42]) {
      const n = Math.floor(w / 0.28);
      for (let i = 0; i < n; i++)
        if (q.chance(0.8)) {
          mb.use(q.pick([0xe3c48f, 0xdab680, 0xefd9ae, 0xe9b6a4]), M.PLAIN);
          const X = -w / 2 + 0.2 + i * 0.28 + q.f(-0.03, 0.03),
            o = 0.06 + q.f(0, 0.03);
          for (const s of [1, -1]) mb.box(X, y, s * o, X + 0.2, y + 0.26, s * o, s > 0 ? 'Z' : 'z');
        }
    }
  });
}
/** Notice board under a little roof. */
function board(mb, x, z, yaw, rng, C, lod, w = 1.7) {
  const q = sub(rng);
  if (lod) return;
  at(mb, x, 0, z, yaw, () => {
    mb.use(C.wood, M.PLAIN);
    for (const e of [1, -1]) mb.cbox((e * w) / 2, 0, 0, 0.1, 2.0, 0.1, 'xXzZ');
    mb.cbox(0, 0.85, 0, w - 0.1, 1.05, 0.05, 'yYzZ');
    mb.use(C.roof, M.PLAIN).cbox(0, 2.0, 0.08, w + 0.4, 0.08, 0.6, 'xXyYzZ');
    let u = -w / 2 + 0.12;
    while (u < w / 2 - 0.4) {
      const a = q.f(0.25, 0.42),
        h = q.f(0.4, 0.78);
      mb.use(q.pick([0xf8f6f0, 0xf6e9c8, 0xf3d9d0, 0xe0ecf2]), M.PLAIN).box(
        u,
        1.8 - h,
        0.05,
        Math.min(u + a, w / 2 - 0.1),
        1.8,
        0.05,
        'Z',
      );
      u += a + 0.07;
    }
  });
}
/** Bronze incense burner. */
function burner(mb, x, z, lod, roof = null) {
  if (lod) return;
  mb.use(STONE, M.STONE).cbox(x, 0, z, 1.2, 0.35, 1.2, 'xXzZY');
  mb.use(0x6e8a86, M.PLAIN);
  lathe(
    mb,
    x,
    z,
    [
      [0.2, 0.35],
      [0.24, 0.6],
      [0.5, 0.8],
      [0.56, 1.1],
      [0.62, 1.12],
      [0.62, 1.2],
      [0.5, 1.2],
      [0.48, 1.1],
      [0, 1.1],
    ],
    9,
  );
  if (!roof) return;
  for (const e of [1, -1])
    for (const f of [1, -1]) mb.use(0x6e8a86).cbox(x + e * 0.52, 0.35, z + f * 0.52, 0.07, 1.65, 0.07, 'xXzZ');
  mini(
    mb,
    { x, z, y: 2.15, a: 0.95, b: 0.95, rise: 0.6, type: 'hip', hex: roof, soffit: 0x86a09a, rw: 0.2, rh: 0.15 },
    lod,
  );
}
/** Bell under a roof on four splayed posts, about 4 x 4 m. */
function belfry(mb, x, z, C, lod, s = 1.6) {
  const g = lod > 1 ? G0 : 0,
    y = 0.7;
  at(mb, x, 0, z, 0, () => {
    const r = mini(
        mb,
        {
          y: y + 3.3,
          a: s + 0.95,
          b: s + 0.95,
          rise: 1.9,
          type: 'hip',
          lift: 0.4,
          th: 0.2,
          hex: C.roof,
          mat: C.mat,
          ridge: C.ridge,
          soffit: C.soffit,
        },
        lod,
      ),
      k = s + 0.35;
    if (lod > 1) {
      mb.use(C.wood).box(-s * 0.8, g, -s * 0.8, s * 0.8, y + 3.2, s * 0.8, 'xXzZ');
      return;
    }
    mb.use(STONE, M.TATAMI_STONE);
    if (lod) mb.box(-k, 0, -k, k, y, k, 'xXzZY');
    else {
      const u = k + 0.18,
        P = [
          [-1, 1],
          [1, 1],
          [1, -1],
          [-1, -1],
        ];
      for (let i = 0; i < 4; i++) {
        const [a, c] = P[i],
          [e, f] = P[(i + 1) % 4];
        mb.quad([a * u, 0, c * u], [e * u, 0, f * u], [e * k, y, f * k], [a * k, y, c * k]);
      }
      mb.use(GRANITE, M.STONE).box(-k, y, -k, k, y, k, 'Y');
    }
    mb.use(C.wood, M.PLAIN);
    for (const e of [1, -1])
      for (const f of [1, -1])
        mb.beam(
          [e * (s - 0.02), y, f * (s - 0.02)],
          [e * (s - 0.32), r.wallTop + 0.04, f * (s - 0.32)],
          0.24,
          0.24,
          false,
        );
    if (lod) return;
    for (const e of [1, -1])
      mb.box(-s + 0.2, y + 2.55, e * (s - 0.28) - 0.07, s - 0.2, y + 2.8, e * (s - 0.28) + 0.07, 'xXyYzZ').box(
        e * (s - 0.28) - 0.06,
        y + 2.25,
        -s + 0.2,
        e * (s - 0.28) + 0.06,
        y + 2.5,
        s - 0.2,
        'xXyYzZ',
      );
    mb.box(-s + 0.3, y + 2.88, -0.1, s - 0.3, y + 3.08, 0.1, 'yzZ');
    mb.use(0x6e8a86, M.PLAIN);
    lathe(
      mb,
      0,
      0,
      [
        [0.5, y + 1.05],
        [0.56, y + 1.05],
        [0.55, y + 1.25],
        [0.5, y + 1.35],
        [0.47, y + 2.2],
        [0.36, y + 2.5],
        [0, y + 2.6],
      ],
      10,
    );
    mb.cyl(0, y + 2.55, 0, 0.05, 0.4, 5, { cap: false });
    mb.use(0xa8835e, M.WOOD).beam([s + 0.5, y + 1.5, 0], [0.75, y + 1.5, 0], 0.16, 0.16);
  });
}
/** Low stone or timber fence with posts close together. gaps: [[s0, s1]] along the path. */
function palings(
  mb,
  path,
  { h = 1.1, pitch = 0.62, hex = STONE, cap = null, mat = M.STONE, base = 0.25, gaps = [] } = {},
  lod,
) {
  if (lod > 1) return;
  let s0 = 0;
  for (let i = 0; i < path.length - 1; i++) {
    const a = path[i],
      b = path[i + 1],
      L = Math.hypot(b[0] - a[0], b[1] - a[1]),
      S = [];
    let u = 0;
    for (const [p, q] of gaps) {
      const x = p - s0,
        y = q - s0;
      if (y <= 0 || x >= L) continue;
      if (x > u) S.push([u, x]);
      u = Math.max(u, y);
    }
    if (u < L) S.push([u, L]);
    at(mb, a[0], 0, a[1], Math.atan2(-(b[1] - a[1]), b[0] - a[0]), () => {
      for (const [p, q] of S) {
        const x0 = p + 0.12,
          x1 = q - 0.12;
        if (x1 - x0 < 0.4) continue;
        mb.use(GRANITE, M.STONE);
        if (lod) {
          mb.use(hex, mat).box(x0, 0, -0.06, x1, h * 0.9, 0.06);
          continue;
        }
        mb.box(x0 - 0.1, 0, -0.15, x1 + 0.1, base, 0.15);
        mb.use(hex, mat);
        const n = Math.max(1, Math.round((x1 - x0) / pitch)),
          k = mat === M.STONE ? 0.17 : 0.09;
        for (let j = 0; j <= n; j++) mb.cbox(lerp(x0, x1, j / n), base, 0, k, h - base, k, 'xXzZY');
        for (const y of [0.45, 0.78])
          mb.box(x0, base + (h - base) * y, -k * 0.3, x1, base + (h - base) * y + 0.08, k * 0.3, 'yYzZ');
        if (cap) {
          mb.use(cap, M.PLAIN);
          for (let j = 0; j <= n; j++) mb.cbox(lerp(x0, x1, j / n), h, 0, k + 0.05, 0.08, k + 0.05, 'xXyYzZ');
        }
      }
    });
    s0 += L;
  }
}
/** Graves in rows inside a rectangle, facing +z; places claimed in S stay free. max: cap of the number. */
function graves(
  mb,
  S,
  rng,
  [x0, z0, x1, z1],
  { max = 80, pitch = 1.5, row = 2.7, sotoba = 0.2, west = 0.2, far = 6 } = {},
  lod,
) {
  const dense = pitch === 1.55,
    q = sub(rng),
    W = x1 - x0,
    D = z1 - z0;
  if (W < 1.5 || D < 1.4) return;
  let nr = Math.max(1, Math.floor((D + 1.1) / row)),
    n = Math.max(1, Math.floor(W / pitch));
  if (nr * n > max) {
    const k = Math.min(1.15, Math.sqrt((nr * n) / max));
    pitch *= k;
    row *= k;
    n = Math.max(1, Math.floor(W / pitch));
    nr = Math.max(1, Math.floor((D + 1.1) / row));
    if (nr * n > max) {
      nr = Math.min(nr, Math.max(2, Math.ceil(Math.sqrt(max * 0.45))));
      n = Math.min(n, Math.max(1, Math.floor(max / nr)));
    }
  }
  const rs = nr > 1 ? Math.min((D - 1.6) / (nr - 1), row * 1.3) : 0,
    px = Math.min(W / n, pitch * 1.25);
  let fr = 0;
  if (n * px < W - 2) {
    if (q.chance(0.5)) x0 = x1 - n * px;
    else x1 = x0 + n * px;
  }
  for (let r = 0; r < nr; r++) {
    const z = z1 - 0.8 - r * rs,
      runs = [];
    let u = null;
    for (let i = 0; i <= n; i++) {
      const cx = x0 + (i + 0.5) * px,
        ok = i < n && S.free(cx - px / 2, z - 0.75, cx + px / 2, z + 0.75);
      if (ok && u === null) u = i;
      if (!ok && u !== null) {
        runs.push([u, i]);
        u = null;
      }
    }
    for (const [i0, i1] of runs) {
      const a = x0 + i0 * px + 0.04,
        c = x0 + i1 * px - 0.04;
      if (lod > 1) {
        S.add(a, z - 0.8, c, z + 0.8);
        if (c - a > 4 && fr++ < far) mb.use(0xc6cbcb, M.STONE).box(a, G0, z - 0.35, c, 0.85, z + 0.05, 'xXzZY');
        continue;
      }
      S.add(a, z - 0.8, c, z + 0.8);
      mb.use(0xd6d6d0, M.STONE).box(a, 0, z - 0.72, c, 0.16, z + 0.72, lod && dense ? 'Z' : 'xXzZY');
      for (let i = i0; i < i1; i++) {
        const x = x0 + (i + 0.5) * px,
          t = q.next(),
          hh = q.f(0.6, 0.95),
          c1 = q.pick([0xb4bcc0, 0xc9ccc8, 0xa3adb5, 0xbcb8ae, 0x98a4ae, 0xd3cfc4]),
          fl = q.chance(0.35),
          so = q.chance(sotoba),
          e = q.chance(0.06),
          w2 = q.f(0.26, 0.34);
        if (e) continue;
        if (lod) {
          const m = dense ? 8 : 3;
          if ((i - i0) % m === 0)
            mb.use(c1, M.STONE).box(
              x - 0.35,
              0.16,
              z - 0.45,
              Math.min(c - 0.1, x + px * (m - 0.6)),
              0.2 + hh,
              z - 0.15,
              'xXzZY',
            );
          continue;
        }
        if (t < west) {
          mb.use(c1, M.STONE)
            .cbox(x, 0.16, z - 0.25, Math.min(1.05, px - 0.3), 0.22, 0.5, 'xXzZY')
            .cbox(x, 0.38, z - 0.25, Math.min(0.85, px - 0.45), hh * 0.62, 0.18, 'xXzZY');
        } else {
          mb.use(c1, M.STONE)
            .cbox(x, 0.16, z - 0.25, 0.74, 0.36, 0.74, 'xXzZY')
            .cbox(x, 0.52, z - 0.25, w2, hh + 0.1, w2, 'xXzZY');
          if (t > 0.72) mb.cbox(x, 0.62 + hh, z - 0.25, w2 + 0.14, 0.09, w2 + 0.14);
        }
        if (fl) {
          const f = q.pick([0xf2a9c0, 0xf2c33c, 0xf8f6f0, 0xd97ab0]);
          mb.use(f, M.LEAVES).cbox(x + (e ? 0 : 0.24), 0.16, z + 0.34, 0.2, 0.34, 0.2, 'xXzZY');
        }
        if (so) {
          mb.use(0xd9bd92, M.WOOD);
          for (let j = 0; j < 2; j++)
            mb.cbox(x - 0.14 + j * 0.2, 0.16, z - 0.7 + j * 0.0, 0.09, 1.7 + j * 0.2, 0.025, 'xXzZY');
        }
      }
    }
  }
}
/** Raked gravel: ridges parallel to x that leave out the rocks, rings around them. The ground itself comes from the yard areas. */
function dryGarden(mb, S, rng, [x0, z0, x1, z1], lod) {
  const q = sub(rng),
    W = x1 - x0,
    D = z1 - z0,
    n = clamp(Math.round((W * D) / 22), 1, 5),
    K = [];
  for (let i = 0; i < n * 4 && K.length < n; i++) {
    const r = q.f(0.55, 1.15),
      x = q.f(x0 + r + 0.7, x1 - r - 0.7),
      z = q.f(z0 + r + 0.7, z1 - r - 0.7);
    if (x1 - x0 < 2 * r + 1.5 || z1 - z0 < 2 * r + 1.5 || K.some((k) => Math.hypot(k.x - x, k.z - z) < k.r + r + 1.2))
      continue;
    K.push({ x, z, r, h: q.f(0.5, 1.5) });
  }
  const m = K.map(() => sub(q));
  S.add(x0, z0, x1, z1);
  if (lod > 1) return;
  K.forEach((k, i) => {
    rock(mb, k.x, 0.02, k.z, k.r * 0.55, k.h, m[i], lod);
    rock(mb, k.x + k.r * 0.5, 0.02, k.z + k.r * 0.35, k.r * 0.3, k.h * 0.45, m[i], lod);
  });
  if (lod) return;
  mb.use(0xf3eee0, M.PLAIN);
  const rg = (a, b, z) =>
    mb
      .quad([a, 0.005, z + 0.09], [b, 0.005, z + 0.09], [b, 0.06, z], [a, 0.06, z])
      .quad([b, 0.005, z - 0.09], [a, 0.005, z - 0.09], [a, 0.06, z], [b, 0.06, z]);
  const st = Math.max(0.42, D / 26);
  for (let z = z0 + 0.5; z < z1 - 0.35; z += st) {
    let I = [[x0 + 0.35, x1 - 0.35]];
    for (const k of K) {
      const R = k.r + 0.62,
        dz = Math.abs(z - k.z);
      if (dz >= R) continue;
      const e = Math.sqrt(R * R - dz * dz);
      I = I.flatMap(([a, b]) => [
        [a, Math.min(b, k.x - e)],
        [Math.max(a, k.x + e), b],
      ]).filter(([a, b]) => b - a > 0.2);
    }
    for (const [a, b] of I) rg(a, b, z);
  }
  for (const k of K) {
    mb.use(0x8cc66e, M.GRASS).cyl(k.x, 0, k.z, k.r * 0.95, 0.05, 12, { r1: k.r * 0.85 });
    mb.use(0xf3eee0, M.PLAIN);
    for (const r of [k.r + 0.16, k.r + 0.42])
      lathe(
        mb,
        k.x,
        k.z,
        [
          [r + 0.09, 0.005],
          [r, 0.06],
          [r - 0.09, 0.005],
        ],
        14,
      );
  }
  mb.use(STONE, M.STONE);
  for (const [a, b, c, d] of [
    [x0, z0, x1, z0 + 0.18],
    [x0, z1 - 0.18, x1, z1],
    [x0, z0 + 0.18, x0 + 0.18, z1 - 0.18],
    [x1 - 0.18, z0 + 0.18, x1, z1 - 0.18],
  ])
    mb.box(a, 0, b, c, 0.13, d);
}
/** Pond with a rim of stones. */
function pond(mb, S, rng, x, z, rx, rz, lod) {
  const q = sub(rng),
    n = 9,
    P = Array.from({ length: n }, (_, i) => {
      const a = (i / n) * 6.2832,
        k = q.f(0.82, 1.08);
      return [x + Math.cos(a) * rx * k, z + Math.sin(a) * rz * k];
    }),
    m = sub(q);
  S.add(x - rx - 0.4, z - rz - 0.4, x + rx + 0.4, z + rz + 0.4);
  if (lod > 1) return;
  mb.use(WATER, M.WATER_STILL).poly(P, 0.05);
  if (lod) return;
  for (let i = 0; i < n; i++) {
    const a = P[i],
      b = P[(i + 1) % n];
    for (const t of [0, 0.5])
      rock(mb, lerp(a[0], b[0], t), 0, lerp(a[1], b[1], t), m.f(0.28, 0.46), m.f(0.3, 0.55), m, lod);
  }
  for (let i = 0; i < 3; i++)
    mb.use(i % 2 ? 0xe8643c : 0xf8f4ea, M.PLAIN).cbox(
      x + m.f(-0.4, 0.4) * rx,
      0.05 + i * 0.02,
      z + m.f(-0.4, 0.4) * rz,
      0.3,
      0.025,
      0.1,
      'Y',
    );
}
/** Straw rope with paper streamers. */
function shime(mb, a, b, sag, lod) {
  if (lod) return;
  const P = [0, 0.25, 0.5, 0.75, 1].map((t) => [lerp(a[0], b[0], t), a[1] - sag * 4 * t * (1 - t), a[2]]);
  mb.use(STRAW, M.PLAIN).tube(P, 0.075, 5);
  mb.use(0xf8f6f0, M.PLAIN);
  for (let i = 1; i < 4; i++)
    mb.box(P[i][0] - 0.07, P[i][1] - 0.48, a[2] - 0.01, P[i][0] + 0.07, P[i][1] - 0.05, a[2] + 0.01, 'xXzZ');
}
/** Stepping stones from a to b. */
function stepStones(mb, a, b, rng, lod) {
  const q = sub(rng),
    L = Math.hypot(b[0] - a[0], b[1] - a[1]),
    n = Math.floor(L / 0.62);
  if (lod) return;
  for (let i = 0; i <= n; i++)
    mb.use(q.pick([0xc3c8c8, 0xd0cfc6, 0xb9c1c5]), M.STONE).cyl(
      lerp(a[0], b[0], i / Math.max(1, n)) + q.f(-0.1, 0.1),
      0,
      lerp(a[1], b[1], i / Math.max(1, n)) + q.f(-0.08, 0.08),
      0.24,
      0.055,
      6,
    );
}
/** Row of red or white banner flags (nobori without atlas text on lod 1). */
function flags(mb, x0, z0, x1, z1, n, hex, yaw, lod) {
  if (lod) return;
  for (let i = 0; i < n; i++) {
    const x = lerp(x0, x1, n > 1 ? i / (n - 1) : 0.5),
      z = lerp(z0, z1, n > 1 ? i / (n - 1) : 0.5);
    at(mb, x, 0, z, yaw, () => {
      mb.use(0xe9ecee, M.PLAIN).cyl(0, 0, 0, 0.025, 2.6, 4);
      mb.use(hex, M.PLAIN);
      for (const e of [1, -1]) mb.box(0.04, 0.85, e * 0.012, 0.5, 2.5, e * 0.012, e > 0 ? 'Z' : 'z');
      mb.use(0xf8f6f0);
      for (const e of [1, -1])
        for (let k = 0; k < 4; k++)
          mb.box(0.16, 1.08 + k * 0.34, e * 0.034, 0.38, 1.28 + k * 0.34, e * 0.034, e > 0 ? 'Z' : 'z');
    });
  }
}
/** Farm or priest's house: plaster and timber, gable towards the court, engawa, kitchen vent. Local coordinates, front +z. */
function kuri(mb, { w, d, two = false }, C, rng, lod) {
  const X = w / 2,
    Z = d / 2,
    h = two ? 5.6 : 3.3,
    g = lod > 1 ? G0 : 0,
    rise = X * 0.7;
  rng.next();
  if (lod)
    farRoof(
      mb,
      {
        y: h - 0.2,
        a: X + 0.75,
        b: Z + 0.6,
        type: 'gable',
        axis: 'z',
        rise: rise + 0.4,
        hex: C.roof,
        mat: C.mat,
        ridge: C.ridge,
        gable: C.wall,
      },
      lod,
    );
  else
    gableRoof(
      mb,
      -X,
      -Z,
      X,
      Z,
      h,
      rise,
      { axis: 'z', over: 0.75, th: 0.2, hex: C.roof, mat: C.mat ?? M.ROOF_TILE, gable: C.wall, ornament: true },
      lod,
    );
  body(
    mb,
    { x0: -X, z0: -Z, x1: X, z1: Z },
    lod ? g : 0.3,
    h,
    C,
    {
      f: (i, n) => (i === n >> 1 ? 'door' : 'renji'),
      l: (i) => (i % 3 ? 'shoji' : null),
      r: (i) => (i % 3 === 1 ? 'renji' : null),
      b: (i) => (i % 2 ? 'renji' : null),
    },
    { tie: two ? 0.6 : 0 },
    lod,
  );
  if (lod > 1) return;
  if (!lod) {
    mb.use(STONE, M.STONE).box(-X - 0.12, 0, -Z - 0.12, X + 0.12, 0.3, Z + 0.12);
    mb.use(C.wood, M.PLAIN);
    for (const e of [-1, 0, 1]) mb.cbox(e * X * 0.42, h, Z + 0.04, 0.18, rise * (e ? 0.55 : 0.92), 0.12, 'xXZ');
    mb.box(-X * 0.66, h + rise * 0.3, Z, X * 0.66, h + rise * 0.3 + 0.18, Z + 0.06, 'xXyYZ');
    mb.use(STONE, M.STONE).cbox(0, 0, Z + 0.42, 1.8, 0.15, 0.6, 'xXYZ');
    if (two)
      onSide(mb, { x0: -X, z0: -Z, x1: X, z1: Z }, 'f', (L) => {
        for (const e of [0.28, 0.72])
          windowGeo(mb, L * e, 3.35, 0, 1.3, 1.0, { kind: 'grid', hex: C.wood, sill: false }, lod);
      });
    acUnit(mb, -X + 1.2, 0.32, -Z - 0.75, { foot: true }, lod);
  }
}

// ================================================================================================ temples
const ROOFS = {
  slate: [0x66788f, 0x5f6f88, 0x5a6c82, 0x6f8296],
  copper: [0x7fa693, 0x86ad9e, 0x739a8c],
  gold: [0xdca24c, 0xe0ac58, 0xcf9445],
  green: [0x5f9a84, 0x6aa58c],
  bark: [0x9a8370, 0xa48c78],
  red: [0xb5614c, 0xa85a48],
};
/** Colours of a precinct. kind 'zen' | 'red' | 'court' | 'shrine' | 'inari' | 'raw'. */
function palette(rng, kind) {
  const rk = rng.weighted(
      ...{
        zen: [
          ['slate', 'copper'],
          [0.8, 0.2],
        ],
        red: [
          ['slate', 'copper'],
          [0.55, 0.45],
        ],
        court: [
          ['gold', 'green', 'slate'],
          [0.5, 0.25, 0.25],
        ],
        shrine: [
          ['copper', 'slate', 'bark'],
          [0.5, 0.32, 0.18],
        ],
        inari: [
          ['copper', 'slate', 'red'],
          [0.45, 0.35, 0.2],
        ],
        raw: [
          ['bark', 'copper'],
          [0.7, 0.3],
        ],
      }[kind],
    ),
    roof = vary(rng, rng.pick(ROOFS[rk]), 0.04),
    red = kind === 'red' || kind === 'court' || kind === 'inari';
  const wood = vary(
      rng,
      rng.pick(
        red
          ? [0xd2503c, 0xcb4f3a, 0xd95f42]
          : kind === 'raw'
            ? [0xd3ae82, 0xcfa677]
            : [0x8f6a4a, 0x7d5f4a, 0xa07a56, 0x6f5a4c],
      ),
      0.04,
    ),
    wallC = vary(
      rng,
      kind === 'court' ? rng.pick([0xf0c878, 0xf4ede0, 0xe9b98a]) : rng.pick([0xf6f2e8, 0xf4eedf, 0xf3ead6]),
      0.02,
    );
  return {
    rk,
    roof,
    mat: rk === 'bark' ? M.ROOF_SHINGLE : rk === 'copper' ? M.ROOF_METAL : M.ROOF_TILE,
    ribs: rk !== 'bark',
    ridge: mixHex(roof, 0x3a4660, 0.22),
    wood,
    wall: wallC,
    soffit: red ? 0xf2e3cd : 0xe0cba8,
    board: red ? 0xf2e3cd : mixHex(wood, 0xffffff, 0.35),
    deck: red ? 0xc79a6c : mixHex(wood, 0xd3ae82, 0.4),
    door: red ? mixHex(wood, 0x6b3a30, 0.25) : mixHex(wood, 0x5b463a, 0.2),
    dark: red ? 0x8f4a40 : undefined,
    orn: rk === 'copper' || red ? GOLD : null,
    lamp: red ? 0xe5482f : 0xf2e6c8,
    rail: wood,
  };
}
/**
 * Plan shared by the walled temples: gate line, hall, priests' house, bell tower, garden, graveyard. All rectangles are [x0, z0, x1, z1] in the lot.
 * o: hallW [share, min, max], base, ov, over, porch, bellP, kuriP.
 */
function precinct(b, rng, o) {
  const X = b.w / 2,
    Z = b.d / 2,
    S = new Site(),
    sd = stepDepth(b),
    gw = clamp(b.w * 0.09 + rng.f(0.3, 1.2), 2.4, 3.8),
    s = rng.sign(),
    wide = b.w > 30,
    big = b.w > 34 && b.d > 42;
  const zW = Z - 0.55,
    zG = Z - sd - (o.tower && big ? 3.4 : 1.95),
    yard0 = zG - (o.tower && big ? 3.2 : 1.7),
    W0 = X - 1.15,
    zB = -Z + 1.1;
  const over = o.over ?? clamp(b.w * 0.05, 1.3, 2.3),
    base = o.base,
    ov = b.w < 24 ? Math.min(o.ov, 0.9) : o.ov,
    R = reach(base, ov, over, !!o.porch);
  let D = yard0 - zB,
    hw = clamp(b.w * rng.f(0.36, 0.46), 7, o.max ?? 19);
  hw = Math.min(hw, 2 * W0 - 2 * over - 0.6);
  const kuriOK = 2 * W0 - (hw + 2 * over) > 7.6,
    kuriOn = kuriOK && rng.chance(o.kuriP ?? 0.9);
  let hx = 0;
  if (!wide || rng.chance(0.4))
    hx = kuriOn ? -s * (W0 - hw / 2 - over) * rng.f(0.75, 1) : rng.f(-1, 1) * Math.min(1.5, W0 - hw / 2 - over);
  if (kuriOn) {
    const lim = W0 - 7.6 - hw / 2 - over;
    if (hx * s > lim) hx = lim * s;
  }
  let hd = clamp(hw * rng.f(0.6, 0.8), 5.2, 15);
  hd = Math.min(hd, Math.max(4.6, D - R - over - 1.2));
  const free = D - hd - over - R,
    back = free > 7 ? free * rng.f(0.3, 0.72) : Math.max(0, free - 1.5) * 0.5,
    hz = zB + over + back + hd / 2;
  const hall = { x: hx, z: hz, w: hw, d: hd, base, ov, over, h: clamp(2.7 + hw * 0.1, 3.3, 4.7) },
    gx = clamp(hx, -W0 + gw / 2 + 1.6, W0 - gw / 2 - 1.6),
    front = hz + hd / 2 + R;
  S.add(
    hx - hw / 2 - Math.max(over, ov) - 0.3,
    hz - hd / 2 - Math.max(over, ov) - 0.3,
    hx + hw / 2 + Math.max(over, ov) + 0.3,
    hz + hd / 2 + Math.max(over, ov) + 0.3,
  );
  const pw = clamp(gw * 0.75, 1.8, 3);
  S.add(hx - 2.9, hz, hx + 2.9, front + 0.3);
  S.add(gx - gw / 2 - 1.6, zG - 1.9, gx + gw / 2 + 1.6, Z);
  const path = [
    [Math.min(gx, hx) - pw / 2, front - 0.2, Math.max(gx, hx) + pw / 2, front + pw - 0.2],
    [gx - pw / 2, front, gx + pw / 2, Z],
  ];
  for (const p of path) S.add(p[0] - 0.7, p[1], p[2] + 0.7, p[3]);
  // priests' house on side s, beside the hall
  let kuri = null;
  if (kuriOn) {
    const x0 = s > 0 ? hx + hw / 2 + over + 0.4 : -W0,
      x1 = s > 0 ? W0 : hx - hw / 2 - over - 0.4,
      sp = x1 - x0,
      w = clamp(sp - 1.7, 5.6, rng.f(7.5, 10)),
      d = Math.min(clamp(w * rng.f(1.1, 1.5), 7, 15), D - 3),
      x = s > 0 ? x1 - 0.85 - w / 2 : x0 + 0.85 + w / 2,
      z = clamp(hz + rng.f(-0.1, 0.35) * hd, zB + d / 2 + 0.9, yard0 - d / 2 - 1.6);
    if (w > 5.5) {
      kuri = { x, z, w, d, two: rng.chance(0.4) && w > 6.4 };
      S.add(x - w / 2 - 0.9, z - d / 2 - 1.2, x + w / 2 + 0.9, z + d / 2 + 1.5);
    }
  }
  let bell = null;
  {
    const bs = clamp(b.w * 0.045, 1.35, 1.9),
      k = bs * 2 + 2.2,
      on = rng.chance(o.bellP ?? 0.75),
      t = rng.f(0.15, 0.9),
      x = -s * (W0 - k / 2),
      z = lerp(front, yard0 - k / 2, t);
    if (on && b.w > 22 && z - k / 2 > hz && yard0 - front > k * 0.7 && S.take(x, z, k)) bell = { x, z, s: bs };
  }
  let dry = null;
  if (rng.chance(o.dryP ?? 0.5) && b.w > 21) {
    for (const e of [s, -s]) {
      const x0 = e > 0 ? Math.max(gx, hx) + 3.4 : -W0 + 0.6,
        x1 = e > 0 ? W0 - 0.6 : Math.min(gx, hx) - 3.4,
        z1 = yard0 - 0.2,
        z0 = Math.max(front - 0.5, z1 - 11);
      if (x1 - x0 > 4 && z1 - z0 > 3.2) {
        let za = z0;
        for (let t = 0; t < 8 && !S.free(x0, za, x1, z1); t++) za += (z1 - z0) / 9;
        if (z1 - za > 3.2 && S.free(x0, za, x1, z1)) {
          dry = [x0, za, Math.min(x1, x0 + 16), z1];
          S.add(...dry);
          break;
        }
      }
    }
  }
  return {
    S,
    X,
    Z,
    sd,
    gw,
    s,
    zW,
    zG,
    yard0,
    W0,
    zB,
    hall,
    gx,
    front,
    path,
    kuri,
    bell,
    dry,
    big,
    back,
    name: rng.pick(NAMES),
  };
}
/** Ground, wall with recessed gate and everything that belongs to every temple yard. */
function precinctBase(b, mb, lod, rng, P, C, { ground, wallO, tower }) {
  const { X, Z, gx, gw, zW, zG } = P,
    hw = gw / 2 + 0.5,
    tw = tower && P.big ? gw * 1.9 + 1.2 : 0,
    A = [...P.path.map((p) => ({ x0: p[0], z0: p[1], x1: p[2], z1: p[3], kind: 'stone', hex: 0xd6d5cd }))];
  if (P.dry) A.push({ x0: P.dry[0], z0: P.dry[1], x1: P.dry[2], z1: P.dry[3], kind: 'gravel', hex: 0xefe9da });
  if (P.kuri) {
    const k = P.kuri;
    A.unshift({
      x0: k.x - k.w / 2 - 0.9,
      z0: k.z + k.d / 2,
      x1: k.x + k.w / 2 + 0.9,
      z1: P.yard0,
      kind: 'gravel',
      hex: 0xd3cfc4,
    });
  }
  if (P.back > 3)
    A.unshift({ x0: -X, z0: -Z, x1: X, z1: P.hall.z - P.hall.d / 2 - P.hall.over, kind: 'gravel', hex: 0xcfcabd });
  if (b.w > 30) {
    const q = b.w * 0.17;
    A.unshift(
      { x0: -X, z0: -Z, x1: -X + q, z1: Z, kind: 'grass', hex: 0xa9cf80 },
      { x0: X - q, z0: -Z, x1: X, z1: Z, kind: 'grass', hex: 0xa9cf80 },
    );
  }
  A.unshift(
    { x0: -X, z0: -Z, x1: X, z1: -Z + 0.9, kind: 'grass' },
    { x0: -X, z0: zW - 1.6, x1: X, z1: Z, kind: 'grass' },
  );
  lotLife(b, mb, lod, {
    open: 'mix',
    kind: 'gravel',
    hex: ground,
    front: { kind: 'steps', fix: true, x0: gx - gw / 2 - 0.2, x1: gx + gw / 2 + 0.2 },
    yards: A,
    wallMat: M.TATAMI_STONE,
    wall: 0xc4c8c8,
    rim: false,
  });
  const ex = tw ? tw / 2 + 0.45 : hw,
    XW = X - 0.5;
  const L = [
    [gx - ex, zG],
    [gx - ex, zW],
    [-XW, zW],
    [-XW, -Z + 0.5],
    [XW, -Z + 0.5],
    [XW, zW],
    [gx + ex, zW],
    [gx + ex, zG],
  ];
  if (lod > 1)
    wall(
      mb,
      [
        [gx - ex, zW],
        [-XW, zW],
        [-XW, -Z + 0.5],
        [XW, -Z + 0.5],
        [XW, zW],
        [gx + ex, zW],
      ],
      { ...wallO, tile: C.roof },
      lod,
    );
  else if (lod) wall(mb, L, { ...wallO, tile: C.roof }, lod);
  else {
    wall(mb, L.slice(0, 3), { ...wallO, tile: C.roof, ribs: 1 }, lod);
    wall(
      mb,
      L.slice(2, 6).map((p, i) => (i === 0 || i === 3 ? [p[0], p[1] - 0.2] : p)),
      { ...wallO, tile: C.roof, lines: 0 },
      lod,
    );
    wall(mb, L.slice(5), { ...wallO, tile: C.roof, ribs: 1 }, lod);
  }
}
/** Lanterns along the approach, a tree or two, shrubs along the walls. */
function precinctLife(
  b,
  mb,
  lod,
  rng,
  P,
  C,
  { big: ids, k = [0.55, 0.85], n = 5, lanterns = true, farMax = 1, thin = 1 },
) {
  const { S, gx, X, Z, front, yard0, W0 } = P,
    L = yard0 - front - 2;
  if (lanterns && L > 1.5) {
    const m = clamp(Math.round(L / 5), 1, thin < 1 ? 2 : 4);
    for (let i = 0; i < m; i++)
      for (const e of [1, -1]) {
        const x = gx + e * (P.path[1][2] - gx + 0.45),
          z = yard0 - 0.7 - (i * L) / m;
        if (S.free(x - 0.05, z - 0.3, x + 0.05, z + 0.3) || true) lamp(mb, x, z, b.w < 26 ? 0.85 : 1.05, lod);
      }
  }
  const side = -P.s;
  for (const f of [
    () => {
      if (S.take(gx + side * 4.6, front + 1.2, 3.7, 2.8))
        chozu(mb, gx + side * 4.6, front + 1.2, ((-side * PI) / 2) * 0, C, lod);
    },
    () => {
      if (S.take(gx + P.s * 3.6, yard0 - 1.2, 2.4, 1)) board(mb, gx + P.s * 3.6, yard0 - 1.2, 0, rng, C, lod);
    },
  ])
    f();
  grove(mb, S, rng, n, [-W0 + 1.4, -Z + 2, W0 - 1.4, yard0 - 1], ids, k, lod, 2.2, farMax);
  shrubs(mb, S, rng, Math.round(clamp(b.w * 0.42 * thin, 4, 18)), [-W0 + 0.4, P.zW - 1.5, W0 - 0.4, P.zW - 0.6], lod, [
    'azalea',
    'azalea',
    'round',
    'rock',
  ]);
  shrubs(mb, S, rng, Math.round(clamp(b.w * 0.3 * thin, 2, 14)), [-W0 + 0.6, P.hall.z, W0 - 0.6, yard0], lod, [
    'azalea',
    'pine',
    'rock',
    'round',
  ]);
}
const farOf = (C, boxes) => ({ color: C.wall, roof: C.roof, fac: FAR.HOUSE, boxes });
const hallFar = (H, q = 0.45) => {
  const t = H.base + H.h;
  return [[H.x, H.z, H.w + H.over, H.d + H.over, 0, t + (H.d / 2 + H.over) * q]];
};
/** Archetype from plan + draw. */
const A = (o) => ({
  floors: [1, 1],
  floorH: 7,
  int: [0, 1],
  ...o,
  plan: undefined,
  draw: undefined,
  build(b, mb, lod, rng) {
    mb.setSeed(b.seed);
    G0 = -(b.drop || 0);
    LX = b.w / 2;
    LZ = b.d / 2;
    o.draw(b, mb, lod, rng, o.plan(b, rng));
  },
  far(b, rng) {
    LX = b.w / 2;
    LZ = b.d / 2;
    const p = o.plan(b, rng);
    return farOf(p.C, p.far);
  },
});
const at3 = (mb, q, yaw, fn) => at(mb, q.x, 0, q.z, yaw, fn);

/** Zen temple: earth wall, plain timber, raked garden, kitchen house, bell, graves behind the hall. */
const planZen = (dryP) => (b, rng) => {
  const C = palette(rng, 'zen');
  if (b.w > 20) C.bays = rng.pick(['zen', 'zen', 'plain']);
  else C.bays = 'plain';
  const P = precinct(b, rng, { base: rng.f(0.75, 1.1), ov: 1.35, porch: 'kara', dryP });
  P.C = C;
  P.porch = rng.pick(['kara', 'chidori', 'kara']);
  P.earth = rng.pick([0xe6cda2, 0xf4f0e6, 0xeadfca]);
  P.lines = rng.chance(0.4) ? 3 : 0;
  P.type = rng.pick(['irimoya', 'irimoya', 'hip']);
  P.ground = rng.pick([0xddd8cb, 0xe3ddce, 0xd9ccb0]);
  P.far = [
    ...hallFar(P.hall),
    ...(P.kuri ? [[P.kuri.x, P.kuri.z, P.kuri.w, P.kuri.d, 0, (P.kuri.two ? 5.6 : 3.3) + P.kuri.w * 0.18]] : []),
    ...(P.bell ? [[P.bell.x, P.bell.z, 4, 4, 0, 5]] : []),
  ];
  return P;
};
function drawZen(b, mb, lod, rng, P) {
  const { C, S, hall: H } = P;
  precinctBase(b, mb, lod, rng, P, C, { ground: P.ground, wallO: { hex: P.earth, lines: P.lines, h: 1.85 } });
  at(mb, P.gx, 0, P.zG, 0, () => roofGate(mb, { w: P.gw, h: 2.8, name: P.name }, C, lod));
  at3(mb, H, 0, () =>
    hall(mb, { ...H, porch: P.porch, type: P.type, bays: C.bays, fine: b.w > 24 || !P.kuri, name: P.name }, C, lod),
  );
  if (P.kuri) at3(mb, P.kuri, 0, () => kuri(mb, P.kuri, C, rng, lod));
  if (P.bell) belfry(mb, P.bell.x, P.bell.z, C, lod, P.bell.s);
  if (P.dry) dryGarden(mb, new Site(), rng, P.dry, lod);
  if (P.graves !== false && P.back > 3.4)
    graves(mb, S, rng, [-P.W0 + 0.4, P.zB + 0.2, P.W0 - 0.4, H.z - H.d / 2 - H.over - 0.6], { max: 46, far: 1 }, lod);
  if (S.take(P.gx - P.s * 3.4, P.yard0 - 1, 2.6, 1))
    for (let i = 0; i < 4; i++) jizo(mb, P.gx - P.s * 3.4 - 0.9 + i * 0.6, P.yard0 - 1, 0.95, lod);
  precinctLife(b, mb, lod, rng, P, C, {
    big: ['tree_pine', 'tree_pine', 'tree_zelkova', 'tree_sakura', 'tree_ginkgo'],
    n: Math.round(clamp((b.w * b.d) / 190, 3, 22)),
  });
  if (b.w > 26) {
    const x = -P.s * (P.W0 - 3),
      z = P.front + 1.5;
    if (S.take(x, z, 3.4)) cloudPine(mb, x, 0, z, 4.4, sub(rng), lod);
  }
}
/** Three storey pagoda (n roofs), side of the ground floor w. Local coordinates. */
function pagoda(mb, w, n, C, lod) {
  const g = lod > 1 ? G0 : 0,
    sh = w * 0.52;
  let y = 0.9,
    s = w;
  if (lod < 2) {
    mb.use(STONE, M.STONE).box(-w / 2 - 1.5, 0, -w / 2 - 1.5, w / 2 + 1.5, 0.9, w / 2 + 1.5, 'xXzZY');
    if (!lod)
      for (const a of [0, PI]) at(mb, 0, 0, 0, a, () => steps(mb, -1.1, 1.1, w / 2 + 1.5, w / 2 + 3, 0.9, 0, {}, lod));
  }
  for (let i = 0; i < n; i++) {
    const top = y + (i ? sh * 0.82 : sh + 0.3),
      last = i === n - 1,
      over = w * 0.3,
      B = s / 2 + over,
      sn = s * 0.86,
      rise = last ? B * 0.72 : (B - sn / 2) * 0.62,
      D = last ? B : B - sn / 2 + 0.02,
      q = over / D,
      yE = top - rise * (0.58 * q + 0.42 * q * q) + 0.2;
    roof(
      mb,
      {
        y: yE,
        a: B,
        b: B,
        type: last ? 'pyramid' : 'skirt',
        run: D,
        rise,
        over,
        lift: w * 0.075,
        th: 0.25,
        hex: C.roof,
        mat: C.mat ?? M.ROOF_TILE,
        ridge: C.ridge,
        soffit: C.soffit,
        fascia: C.board,
        rib: 0,
        rafter: 0,
        flat: true,
        orn: null,
        hipW: 0.24,
        hipH: 0.24,
        rw: 0.3,
        rh: 0.3,
      },
      lod,
    );
    if (lod)
      mb.facadeBox(
        -s / 2,
        -s / 2,
        s / 2,
        s / 2,
        i || lod < 2 ? y : g,
        top,
        lod > 1 ? M.PLASTER : M.WOOD_LATTICE,
        2,
        3,
        lod > 1 ? C.wall : mixHex(C.wall, C.wood, 0.3),
      );
    else {
      body(
        mb,
        { x0: -s / 2, z0: -s / 2, x1: s / 2, z1: s / 2 },
        y,
        top,
        { ...C, t: 0.18 },
        Object.fromEntries(
          [...'frbl'].map((k) => [
            k,
            (j, m) => (i ? 'renji' : mid(j, m) < 0.5 ? (k === 'f' ? 'door' : 'board') : null),
          ]),
        ),
        { step: i ? s : s / 3 },
        lod,
      );
      if (i) {
        mb.use(C.rail, M.PLAIN);
        const u = s / 2 + 0.42;
        for (const h of [0.3, 0.55])
          for (const e of [1, -1])
            mb.box(-u - 0.15, y + h, e * u - 0.03, u + 0.15, y + h + 0.06, e * u + 0.03, 'xXyYzZ').box(
              e * u - 0.025,
              y + h + 0.015,
              -u + 0.03,
              e * u + 0.025,
              y + h + 0.045,
              u - 0.03,
              'xXyY',
            );
        mb.use(C.wood).box(-u - 0.1, y - 0.05, -u - 0.1, u + 0.1, y + 0.08, u + 0.1, 'xXyYzZ');
        for (const ex of [1, -1])
          for (const ez of [1, -1]) mb.cbox(ex * u, y + 0.08, ez * u, 0.09, 0.56, 0.09, 'xXzZY');
      }
    }
    y = yE + rise - 0.12;
    s = sn;
  }
  const h = w * 0.85;
  y -= 0.05;
  mb.use(GOLD, M.PLAIN);
  if (lod) {
    mb.cbox(0, y, 0, 0.35, h, 0.35, lod > 1 ? 'xXzZ' : 'xXzZY');
    return y + h;
  }
  mb.cbox(0, y, 0, 0.7, 0.4, 0.7, 'xXzZY').cyl(0, y + 0.4, 0, 0.07, h - 0.4, 5);
  lathe(
    mb,
    0,
    0,
    [
      [0.32, y + 0.4],
      [0.3, y + 0.55],
      [0.08, y + 0.72],
    ],
    8,
  );
  for (let i = 0; i < 5; i++) {
    const r = 0.36 - i * 0.028,
      Y = y + 0.95 + i * (h * 0.1);
    lathe(
      mb,
      0,
      0,
      [
        [r * 0.7, Y],
        [r, Y + 0.05],
        [r * 0.7, Y + 0.1],
      ],
      7,
    );
  }
  mb.sphere(0, y + h, 0, 0.14, 6, 4, { sy: 1.4 });
  return y + h;
}
const planPagoda = (b, rng) => {
  const C = palette(rng, rng.chance(0.7) ? 'red' : 'zen'),
    P = precinct(b, rng, { base: 1.0, ov: 1.2, porch: 'kara', dryP: 0, bellP: 0.1, kuriP: 0.12, max: 15, tower: true });
  P.C = C;
  P.n = rng.chance(0.8) ? 3 : 2;
  const w = clamp(b.w * 0.125, 3.6, 6.6),
    k = w * 1.6 + 1.2;
  P.pag = null;
  for (const e of [-P.s, P.s])
    for (const t of [0.35, 0.1, 0.6, 0.85, 1, 0]) {
      if (P.pag) break;
      const x = e * (P.W0 - k / 2),
        z = lerp(P.zB + k / 2, P.yard0 - k / 2, t);
      if (P.S.take(x, z, k + 0.4, k + 1.6)) P.pag = { x, z, w };
    }
  if (!P.pag) {
    P.kuri = null;
    P.bell = null;
    P.dry = null;
    P.S = new Site()
      .add(P.hall.x - P.hall.w / 2 - 2.6, P.hall.z - P.hall.d / 2 - 2.6, P.hall.x + P.hall.w / 2 + 2.6, P.front)
      .add(P.path[1][0] - 1, P.front, P.path[1][2] + 1, P.Z)
      .add(P.path[0][0], P.path[0][1], P.path[0][2], P.path[0][3]);
    const w2 = Math.min(w, 3.6),
      k2 = w2 * 1.6 + 1.1;
    for (const e of [-P.s, P.s])
      for (const t of [0, 0.3, 0.6, 1])
        if (!P.pag) {
          const x = e * (P.W0 - k2 / 2),
            z = lerp(P.zB + k2 / 2, P.yard0 - k2 / 2, t);
          if (P.S.take(x, z, k2)) P.pag = { x, z, w: w2 };
        }
  }
  P.far = [
    ...hallFar(P.hall),
    ...(P.pag ? [[P.pag.x, P.pag.z, P.pag.w * 1.25, P.pag.w * 1.25, 0, P.pag.w * (P.n * 0.55 + 0.5)]] : []),
  ];
  return P;
};
function drawPagoda(b, mb, lod, rng, P) {
  const { C, S, hall: H } = P;
  precinctBase(b, mb, lod, rng, P, C, { ground: 0xe3ddce, tower: true, wallO: { hex: 0xf6f2e8, h: 1.9 } });
  at(mb, P.gx, 0, P.zG, 0, () =>
    P.big && P.s > 0
      ? towerGate(mb, { w: P.gw * 1.9 + 1.2, d: 3.4, h1: 3.2, h2: 2.0, name: P.name }, C, lod)
      : roofGate(mb, { w: P.gw, h: 2.9, name: P.name }, C, lod),
  );
  at3(mb, H, 0, () =>
    hall(
      mb,
      {
        ...H,
        porch: 'kara',
        type: H.w / H.d < 1.7 ? 'hip' : 'irimoya',
        deck: C.wall === 0 || P.s > 0,
        bays: 'red',
        fine: false,
        name: P.name,
        offer: true,
      },
      C,
      lod,
    ),
  );
  if (P.pag) at3(mb, P.pag, 0, () => pagoda(mb, P.pag.w, P.n, C, lod));
  if (P.kuri) at3(mb, P.kuri, 0, () => kuri(mb, P.kuri, { ...C, wood: 0x8f6a4a, soffit: 0xe0cba8 }, rng, lod));
  if (P.bell) belfry(mb, P.bell.x, P.bell.z, C, lod, P.bell.s);
  if (P.dry) dryGarden(mb, new Site(), rng, P.dry, lod);
  if (P.yard0 - P.front > 4.5) {
    S.take(P.gx + 2.6, P.front + 2.4, 1.9);
    burner(mb, P.gx + P.s * 2.9, P.front + 2.6, lod, C.roof);
  }
  if (P.back > 3.4)
    graves(mb, S, rng, [-P.W0 + 0.4, P.zB + 0.2, P.W0 - 0.4, H.z - H.d / 2 - H.over - 0.6], { max: 10, far: 1 }, lod);
  precinctLife(b, mb, lod, rng, P, C, {
    big: ['tree_ginkgo', 'tree_sakura', 'tree_pine', 'tree_camphor'],
    farMax: 0,
    thin: 0.5,
    n: Math.round(clamp((b.w * b.d) / 200, 3, 22)),
  });
  if (P.yard0 - P.front > 6)
    flags(
      mb,
      P.path[1][2] + 1.46,
      P.front + 2.7,
      P.path[1][2] + 1.46,
      P.yard0 - 2.6 /* before the notice board */,
      Math.min(4, Math.round((P.yard0 - P.front) / 3)),
      P.s > 0 ? 0xd9483a : 0x5f8f9a,
      PI / 2,
      lod,
    );
}
/** Chinese style monastery: yellow or white walls, gate hall, big court with burner, double eaved hall, drum and bell pavilions, side galleries. */
const planCourt = (b, rng) => {
  const C = palette(rng, 'court'),
    P = precinct(b, rng, {
      base: rng.f(1.1, 1.5),
      ov: 1.6,
      over: 2,
      porch: null,
      dryP: 0,
      bellP: 0,
      kuriP: 0,
      max: 20,
    });
  P.C = C;
  P.hall.x = 0;
  P.gx = 0;
  const H = P.hall;
  P.S = new Site().add(-H.w / 2 - 2.6, H.z - H.d / 2 - 2.6, H.w / 2 + 2.6, H.z + H.d / 2 + 2.6).add(-3, H.z, 3, P.Z);
  P.path = [
    [-2.4, P.front - 0.4, 2.4, P.Z],
    [-1.5, P.front - 0.5, 1.5, P.Z],
  ];
  P.double = H.w > 9;
  P.gal = P.W0 - H.w / 2 - H.over > 4.2 ? Math.min(4.2, P.W0 - H.w / 2 - H.over - 0.6) : 0;
  if (P.gal)
    for (const e of [1, -1])
      P.S.add(e > 0 ? P.W0 - P.gal - 0.8 : -P.W0, P.zB, e > 0 ? P.W0 : -P.W0 + P.gal + 0.8, P.yard0 - 5.6);
  P.pav = P.yard0 - P.front > 6.4 && P.W0 > 11;
  P.far = [...hallFar(H, P.double ? 0.75 : 0.45), [0, P.zG, P.gw * 2.6, 2, 0, 5.4]];
  return P;
};
function drawCourt(b, mb, lod, rng, P) {
  const { C, S, hall: H, W0 } = P;
  precinctBase(b, mb, lod, rng, P, C, {
    ground: 0xd6d0c2,
    wallO: { hex: C.wall === 0xf4ede0 ? 0xe9b98a : C.wall, foot: 0xb8b4aa, h: 2.3 },
  });
  const w3 = P.gw * 2.3 + 1.6;
  at(mb, 0, 0, P.zG, 0, () => {
    roofGate(mb, { w: P.gw, h: 3.5, name: P.name, rear: false }, { ...C, wood: 0xb9483a }, lod);
  });
  if (P.gw + 5 < b.w * 0.7 && !lod)
    for (const e of [1, -1])
      at(mb, e * (w3 / 2 + 1.1), 0, P.zW + 0.15, 0, () => {
        mb.use(0xd8d8d2, M.STONE);
        lathe(
          mb
            .push()
            .translate(0, 1.35, 0.03)
            .rotateX(PI / 2),
          0,
          0,
          [
            [0.72, 0],
            [0.72, 0.06],
            [0.56, 0.06],
            [0.56, 0.02],
          ],
          14,
        );
        mb.use(e > 0 ? 0x7fb08a : 0xb9695a, M.PLAIN);
        lathe(
          mb,
          0,
          0,
          [
            [0.55, 0.03],
            [0, 0.03],
          ],
          14,
        );
        mb.pop();
      });
  at3(mb, H, 0, () => {
    const lift = 0.85,
      t = H.base + H.h,
      B = H.d / 2 + H.over;
    if (!P.double)
      return hall(
        mb,
        { ...H, deck: false, porch: null, bays: 'red', fine: false, lift, name: P.name, type: 'irimoya' },
        C,
        lod,
      );
    const ins = H.w * 0.13,
      w2 = H.w - 2 * ins,
      d2 = H.d - 2 * ins,
      run = H.over + ins,
      rise = run * 0.58,
      yE = t - rise * (0.58 * (H.over / run) + 0.42 * (H.over / run) ** 2) + 0.25,
      y2 = yE + rise - 0.1,
      h2 = 1.7;
    roof(
      mb,
      {
        y: yE,
        a: H.w / 2 + H.over,
        b: B,
        type: 'skirt',
        run,
        rise,
        over: H.over,
        lift,
        hex: C.roof,
        mat: C.mat,
        ridge: C.ridge,
        soffit: C.soffit,
        fascia: C.board,
        rib: 2,
        rafter: 0,
        flat: true,
        orn: GOLD,
      },
      lod,
    );
    const q = { x0: -H.w / 2, x1: H.w / 2, z0: -H.d / 2, z1: H.d / 2 };
    body(mb, q, lod > 1 ? 0 : H.base, t, C, BAYS.red, {}, lod);
    if (lod < 2) {
      mb.use(STONE, M.STONE).box(q.x0 - H.ov, 0, q.z0 - H.ov, q.x1 + H.ov, H.base, q.z1 + H.ov, 'xXzZY');
      steps(mb, -2, 2, q.z1 + H.ov, q.z1 + H.ov + Math.round(H.base / 0.17) * 0.3, H.base, 0, { hex: GRANITE }, lod);
    }
    if (!lod) {
      mb.use(C.wood, M.PLAIN);
      const n = Math.max(3, Math.round(H.w / 3) | 1);
      for (let i = 0; i <= n; i++)
        mb.cyl(lerp(q.x0 - 0.9, q.x1 + 0.9, i / n), H.base, q.z1 + H.ov - 0.35, 0.17, t - H.base - 0.25, 7, {
          cap: false,
        });
    }
    at(mb, 0, 0, 0, 0, () => {
      const Bt = d2 / 2 + H.over * 0.9,
        r2 = Bt * 0.7,
        top = y2 + h2;
      body(mb, { x0: -w2 / 2, x1: w2 / 2, z0: -d2 / 2, z1: d2 / 2 }, y2, top, C, {}, {}, lod);
      roof(
        mb,
        {
          y: eaveY(top, r2, Bt, H.over * 0.9),
          a: w2 / 2 + H.over * 0.9,
          b: Bt,
          type: 'irimoya',
          inset: Math.max(Bt * 0.45, H.over * 0.9 + 0.5),
          rise: r2,
          over: H.over * 0.9,
          lift: lift * 0.9,
          hex: C.roof,
          mat: C.mat,
          ridge: C.ridge,
          soffit: C.soffit,
          gable: C.wood,
          board: C.board,
          rib: 2,
          rafter: 0,
          flat: true,
          orn: GOLD,
          rw: 0.6,
          rh: 0.8,
        },
        lod,
      );
      if (!lod) plaque(mb, 0, y2 + 0.95, d2 / 2 + 0.3, 2, 0.8, P.name, {}, lod);
    });
  });
  if (P.gal)
    for (const e of [1, -1]) {
      const w = P.gal - 0.9,
        z0 = P.zB + 0.6,
        z1 = P.yard0 - 6.2,
        d = z1 - z0;
      if (d < 4) continue;
      at(mb, e * (W0 - P.gal / 2 - 0.1), 0, (z0 + z1) / 2, (-e * PI) / 2, () => {
        if (lod)
          farRoof(
            mb,
            {
              y: 2.85,
              a: d / 2 + 0.4,
              b: w / 2 + 0.4,
              type: 'gable',
              rise: 1.3,
              hex: C.roof,
              mat: C.mat,
              ridge: C.ridge,
              gable: C.wall,
              rh: 0.2,
            },
            lod,
          );
        else
          gableRoof(
            mb,
            -d / 2,
            -w / 2,
            d / 2,
            w / 2,
            3,
            1.15,
            { over: 0.45, hex: C.roof, mat: C.mat, gable: C.wall },
            lod,
          );
        body(
          mb,
          { x0: -d / 2, x1: d / 2, z0: -w / 2, z1: w / 2 },
          lod ? (lod > 1 ? G0 : 0) : 0.3,
          3,
          C,
          { f: (i) => (i % 3 === 1 ? 'door' : i % 3 ? 'renji' : 'board') },
          { step: 3.1 },
          lod,
        );
        if (!lod) mb.use(STONE, M.STONE).box(-d / 2 - 0.1, 0, -w / 2 - 0.1, d / 2 + 0.1, 0.3, w / 2 + 0.6);
      });
    }
  if (P.pav)
    for (const e of [1, -1])
      if (S.take(e * (W0 - 2.6), P.yard0 - 2.6, 4.8))
        belfry(mb, e * (W0 - 2.6), P.yard0 - 2.6, { ...C, wood: 0xc65541 }, lod, 1.35);
  const cz = (P.front + P.yard0) / 2;
  if (P.yard0 - P.front > 5) {
    burner(mb, 0, cz, lod, C.roof);
    for (const e of [1, -1])
      if (S.take(e * 3.9, cz + 0.4, 1.7)) {
        mb.use(STONE, M.STONE);
        if (!lod)
          lathe(
            mb,
            e * 3.9,
            cz + 0.4,
            [
              [0.85, 0],
              [0.85, 0.45],
              [0.7, 0.45],
              [0.7, 0.3],
              [0, 0.3],
            ],
            10,
          );
        tree(mb, e > 0 ? 'tree_pine' : 'tree_round_s', e * 3.9, cz + 0.4, 0.5, e, lod, false);
      }
  }
  for (const e of [1, -1]) beast(mb, e * (P.gw / 2 + 1.5), Math.min(P.zW - 0.4, P.zG + 1.6) - 3.6, 0, 0.9, 'dog', lod);
  if (P.back > 4)
    graves(
      mb,
      S,
      rng,
      [-W0 + P.gal + 1.2, P.zB + 0.2, W0 - P.gal - 1.2, H.z - H.d / 2 - H.over - 0.8],
      { max: 24, far: 0 },
      lod,
    );
  precinctLife(b, mb, lod, rng, P, C, {
    big: ['tree_ginkgo', 'tree_pine', 'tree_camphor', 'tree_bamboo'],
    farMax: 0,
    n: Math.round(clamp((b.w * b.d) / 230, 3, 18)),
    lanterns: false,
  });
}

// ================================================================================================ shrines
/** kind 'town' | 'inari' | 'grove'. Open front with torii, approach, hall of worship, sanctuary behind it, office, trees. */
const planShrine = (kind) => (b, rng) => {
  const C = palette(rng, kind === 'inari' ? 'inari' : kind === 'grove' ? 'raw' : rng.chance(0.75) ? 'shrine' : 'inari'),
    X = b.w / 2,
    Z = b.d / 2,
    S = new Site(),
    sd = stepDepth(b),
    s = rng.sign(),
    W0 = X - 0.8,
    over = clamp(b.w * 0.045, 0.9, 1.9),
    base = kind === 'grove' ? 1.1 : rng.f(0.6, 1),
    ov = b.w < 20 ? 0.75 : 1.15,
    porch = kind === 'grove' ? null : b.w < 15 ? 'chidori' : rng.pick(['kara', 'chidori']);
  const tw = clamp(b.w * 0.13 + rng.f(0, 0.6), 2.3, 5.2),
    th = tw * rng.f(0.98, 1.12) + 0.8,
    zT = Z - sd - 1.1,
    D = zT - 1 + Z - 0.8,
    R = reach(base, ov, over, !!porch);
  let w = clamp(b.w * rng.f(0.3, 0.37), 4, kind === 'grove' ? 9 : 13),
    d = clamp(w * rng.f(0.55, 0.75), 2.8, 8.5);
  const hon = D > d + R + ov + 6.6 + d * 0.3 && kind !== 'none',
    hw = hon ? clamp(w * 0.5, 2.2, 4.6) : 0,
    hd = hw * 0.85,
    gap = ov + 2.75,
    tail = hon ? gap + hd + 1.4 - over : 0.4;
  d = Math.min(d, Math.max(2.6, D - R - over - tail - 0.8));
  const lim = Math.max(0, W0 - w / 2 - Math.max(over, ov) - 0.4),
    hx = b.w > 22 ? rng.f(-0.55, 0.55) * lim : 0,
    free = D - d - over - R - tail,
    back = tail + Math.max(0, free) * rng.f(0.08, 0.3),
    z = -Z + 0.8 + back + over + d / 2,
    H = { x: hx, z, w, d, base, ov, over, h: clamp(2.5 + w * 0.09, 2.9, 3.7) },
    front = z + d / 2 + R,
    k = Math.max(over, ov) + 0.3;
  S.add(hx - w / 2 - k, z - d / 2 - k, hx + w / 2 + k, z + d / 2 + k).add(hx - tw / 2 - 1.1, z, hx + tw / 2 + 1.1, Z);
  const honden = hon ? { x: hx, z: z - d / 2 - gap - hd / 2, w: hw, d: hd } : null;
  if (honden) S.add(hx - hw / 2 - 2.2, honden.z - hd / 2 - 1.4, hx + hw / 2 + 2.2, honden.z + hd / 2 + 1.2);
  let office = null;
  for (const e of [s, -s]) {
    const x0 = e > 0 ? hx + w / 2 + k + 0.3 : -W0,
      x1 = e > 0 ? W0 : hx - w / 2 - k - 0.3;
    if (office || x1 - x0 < 6.4) continue;
    const ow = Math.min(x1 - x0 - 1.7, rng.f(5, 7.5)),
      od = clamp(ow * 1.15, 5, Math.max(5, D * 0.4)),
      x = e > 0 ? x1 - 0.85 - ow / 2 : x0 + 0.85 + ow / 2,
      oz = clamp(z + rng.f(-1, 4), -Z + 1.8 + od / 2, zT - od / 2 - 2.5);
    if (oz - od / 2 > -Z + 0.8 && S.take(x, oz + 0.3, ow + 1.8, od + 2.4)) office = { x, z: oz, w: ow, d: od };
  }
  let stage = null;
  if (b.w > 27 && front < zT - 9 && rng.chance(0.7)) {
    const q = 4.6,
      x = -s * (W0 - q / 2 - 1.6),
      sz = lerp(front, zT - 5, 0.4);
    if (S.take(x, sz, q + 2.4)) stage = { x, z: sz, w: q };
  }
  return {
    C,
    S,
    X,
    Z,
    sd,
    s,
    W0,
    tw,
    th,
    zT,
    H,
    honden,
    office,
    stage,
    front,
    porch,
    kind,
    hx,
    name: rng.pick(kind === 'inari' ? ['福神宫', '霁宫'] : SHRINES),
    sty: rng.pick(['irimoya', 'irimoya', 'gable']),
    chigi: kind === 'grove' || rng.chance(0.3),
    fence: rng.pick(['stone', 'red', 'stone', 'wood']),
    ground: kind === 'grove' ? 0xefebe0 : rng.pick([0xddd6c6, 0xd9ccb0, 0xe3ddce]),
    tori: kind === 'inari' ? 'red' : kind === 'grove' ? 'wood' : rng.pick(['stone', 'red', 'stone']),
    far: [
      ...hallFar(H, 0.4),
      ...(office ? [[office.x, office.z, office.w, office.d, 0, 4.2]] : []),
      ...(honden ? [[honden.x, honden.z, hw + 1.6, hd + 1.6, 0, 5]] : []),
    ],
  };
};
function drawShrine(b, mb, lod, rng, P) {
  const { C, S, X, Z, H, W0, zT, hx, front, kind, s } = P,
    G = [
      { x0: -X, z0: -Z, x1: X, z1: P.H.z, kind: 'grass', hex: kind === 'grove' ? 0x93bd78 : 0xa6d27c },
      { x0: -X, z0: -Z, x1: -X + b.w * 0.16, z1: Z, kind: 'grass' },
      { x0: X - b.w * 0.16, z0: -Z, x1: X, z1: Z, kind: 'grass' },
      { x0: hx - P.tw * 0.42, z0: front - 0.2, x1: hx + P.tw * 0.42, z1: Z, kind: 'stone', hex: 0xd9d7ce },
    ];
  if (P.office)
    G.push({
      x0: P.office.x - P.office.w / 2 - 0.8,
      z0: P.office.z,
      x1: P.office.x + P.office.w / 2 + 0.8,
      z1: P.office.z + P.office.d / 2 + 2,
      kind: 'gravel',
      hex: 0xd3cfc4,
    });
  if (kind === 'grove')
    G.splice(1, 2, { x0: hx - H.w / 2 - 4, z0: -Z, x1: hx + H.w / 2 + 4, z1: Z, kind: 'gravel', hex: 0xf0ecdf });
  lotLife(b, mb, lod, {
    open: 'mix',
    kind: 'gravel',
    hex: P.ground,
    front: { kind: 'steps', fix: true, x0: hx - P.tw / 2 - 0.2, x1: hx + P.tw / 2 + 0.2 },
    yards: G,
    wallMat: M.TATAMI_STONE,
    wall: 0xc4c8c8,
    rim: false,
  });
  const e = 0.35,
    gapL = P.tw / 2 + 0.9,
    PATH = [
      [hx - gapL, Z - e],
      [-X + e, Z - e],
      [-X + e, -Z + e],
      [X - e, -Z + e],
      [X - e, Z - e],
      [hx + gapL, Z - e],
    ],
    fo =
      (P.fence === 'red' && kind !== 'grove') || kind === 'inari'
        ? { hex: C.torii ?? 0xd9553c, cap: 0x4b5264, mat: M.PLAIN, h: 1.15 }
        : P.fence === 'wood' || kind === 'grove'
          ? { hex: 0xb98a5e, mat: M.PLAIN, h: 1.3 }
          : { hex: 0xd3d3cc, h: 1.2 };
  palings(mb, [...PATH.slice(0, 2)], { ...fo, pitch: 1.05 }, lod);
  palings(mb, PATH.slice(4), { ...fo, pitch: 1.05 }, lod);
  palings(mb, PATH.slice(1, 5), { ...fo, cap: null, pitch: 3.4 }, lod);
  // torii: first one large, the fox shrine gets a tunnel of them
  const T =
    P.tori === 'red'
      ? { torii: 0xe0563a, cap: 0x4b5264 }
      : P.tori === 'stone'
        ? { torii: 0xcfd2cc, cap: 0xc3c7c2 }
        : { torii: 0xb98a5e, cap: 0xa87f58 };
  if (lod === 0 && b.w > 18 && P.tori !== 'red')
    torii(mb, hx, 0, zT, { w: P.tw, h: P.th, hex: T.torii, crest: T.cap, text: null }, lod);
  else gateRed(mb, hx, zT, P.tw, P.th, T, lod);
  if (P.tori !== 'red' && lod === 0)
    shime(mb, [hx - P.tw / 2 + 0.15, P.th * 0.7, zT], [hx + P.tw / 2 - 0.15, P.th * 0.7, zT], 0.2, lod);
  else if (!lod) plaque(mb, hx, P.th * 0.86, zT + P.tw * 0.05 + 0.1, 0.5, 0.7, P.name.slice(0, 1), {}, lod);
  if (kind === 'inari') {
    const L = zT - front - 2.4,
      n = lod > 1 ? 0 : clamp(Math.floor(L / 0.95), 0, lod ? 5 : 9),
      w = P.tw * 0.86;
    if (lod > 1 && L > 4)
      mb.use(0xb5503c, M.PLAIN).box(hx - w * 0.6, w * 0.8, front + 2, hx + w * 0.6, w * 1.1 + 0.4, zT - 1.5);
    for (let i = 0; i < n; i++)
      gateRed(
        mb,
        hx,
        zT - 1.5 - (i * L) / Math.max(1, n),
        w,
        w * 1.12 + 0.5,
        { torii: i % 3 ? 0xe0563a : 0xea6a48, cap: 0x4b5264 },
        lod,
      );
  } else if (zT - front > 14 && lod < 2) gateRed(mb, hx, zT - (zT - front) * 0.55, P.tw * 0.85, P.th * 0.85, T, lod);
  const CC = { ...C, lat: C.lat };
  at3(mb, H, 0, () =>
    hall(
      mb,
      {
        ...H,
        porch: P.porch,
        type: P.sty,
        bays: kind === 'inari' ? 'red' : 'shrine',
        fine: b.w > 26,
        name: P.porch ? P.name : null,
        offer: true,
        straw: true,
        lift: kind === 'grove' ? 0.08 : 0.32,
        chigi: P.chigi,
        rise: kind === 'grove' ? (H.d / 2 + H.over) * 0.85 : undefined,
        rail: b.w > 15,
      },
      CC,
      lod,
    ),
  );
  if (P.honden) {
    const q = P.honden;
    at3(mb, q, 0, () =>
      hall(
        mb,
        {
          w: q.w,
          d: q.d,
          h: 2.3,
          base: 1.0,
          ov: 0.6,
          over: 1.0,
          sw: Math.min(1.6, q.w * 0.6),
          porch: null,
          type: 'gable',
          bays: 'boards',
          fine: false,
          lift: kind === 'grove' ? 0.04 : 0.2,
          chigi: P.chigi || q.w > 3,
          rail: q.w > 3,
          rise: (q.d / 2 + 1) * 0.85,
        },
        C,
        lod,
      ),
    );
    if (lod < 2) {
      const u = q.w / 2 + 1.7,
        v = q.d / 2 + 0.95;
      palings(
        mb,
        [
          [q.x - u, q.z + v + 0.4],
          [q.x - u, q.z - v],
          [q.x + u, q.z - v],
          [q.x + u, q.z + v + 0.4],
        ],
        { hex: kind === 'inari' ? 0xd9553c : 0xb98a5e, mat: M.PLAIN, h: 1.5, pitch: 1 },
        lod,
      );
    }
  }
  if (P.office)
    at3(mb, P.office, 0, () =>
      kuri(mb, { ...P.office }, { ...C, wood: 0x9a7354, soffit: 0xe0cba8, orn: null }, rng, lod),
    );
  if (P.stage) {
    const q = P.stage;
    at3(mb, q, 0, () => {
      const r = mini(
          mb,
          {
            y: 4.3,
            a: q.w / 2 + 1,
            b: q.w / 2 + 1,
            rise: 2,
            type: 'hip',
            lift: 0.35,
            th: 0.2,
            hex: C.roof,
            mat: C.mat,
            ridge: C.ridge,
            soffit: C.soffit,
          },
          lod,
        ),
        k = q.w / 2;
      mb.use(C.wood, M.PLAIN);
      for (const e of [1, -1])
        for (const f of [1, -1])
          mb.cbox(
            e * (k - 0.25),
            lod > 1 ? G0 : 0.9,
            f * (k - 0.25),
            0.22,
            r.wallTop - (lod > 1 ? G0 : 0.9),
            0.22,
            'xXzZ',
          );
      if (lod > 1) return;
      mb.use(C.deck, M.WOOD).box(-k - 0.3, 0.72, -k - 0.3, k + 0.3, 0.9, k + 0.3, 'xXyYzZ');
      mb.use(STONE, M.STONE).box(-k, 0, -k, k, 0.72, k, 'xXzZ');
      if (!lod) {
        mb.use(0xb98a5e, M.WOOD).box(-k + 0.36, 0.9, -k + 0.2, k - 0.36, r.wallTop - 0.4, -k + 0.3, 'zZY');
        mb.use(0x5ba35a, M.LEAVES).sphere(0, 2.5, -k + 0.42, 0.75, 7, 5, { sy: 0.7 });
      }
    });
  }
  const bk = kind === 'inari' ? 'fox' : 'dog',
    bz = kind === 'inari' ? front + 1.1 : lerp(front, zT, 0.62);
  for (const e of [1, -1]) beast(mb, hx + e * (P.tw / 2 + 0.55), bz, -e * 0.25, b.w < 17 ? 0.75 : 0.95, bk, lod);
  S.add(hx - P.tw / 2 - 1.3, bz - 0.8, hx + P.tw / 2 + 1.3, bz + 0.8);
  const L = zT - front - 2.5,
    m = clamp(Math.round(L / 4), 0, 4);
  for (let i = 0; i < m; i++)
    for (const e of [1, -1]) {
      const x = hx + e * (P.tw / 2 + 0.75),
        z = front + 0.9 + (i * L) / m;
      if (Math.abs(z - bz) > 1.3) lamp(mb, x, z, 0.9, lod);
    }
  // washing place, tablets, notice board, straw barrels, sacred tree
  for (const t of [0.35, 0.6, 0.15])
    if (S.take(hx - s * (P.tw / 2 + 3.2), lerp(front, zT, t), 3.8, 3)) {
      chozu(mb, hx - s * (P.tw / 2 + 3.2), lerp(front, zT, t), 0, C, lod);
      break;
    }
  for (const t of [0.12, 0.3, 0.5])
    if (S.take(hx + s * (P.tw / 2 + 2.9), lerp(front, zT, t), 2.9, 1.2)) {
      ema(mb, hx + s * (P.tw / 2 + 2.9), lerp(front, zT, t), 0, rng, C, lod);
      break;
    }
  if (S.take(hx + s * (P.tw / 2 + 2.4), zT - 0.9, 2.3, 1))
    board(mb, hx + s * (P.tw / 2 + 2.4), zT - 0.9, 0, rng, C, lod, 1.5);
  if (S.take(hx - s * (H.w / 2 + 0.4), front + 1.2, 2.6, 1.2) && b.w > 19) {
    const x = hx - s * (H.w / 2 + 0.4),
      z = front + 1.2;
    if (!lod) {
      mb.use(0x9a7354, M.PLAIN);
      for (const e of [1, -1]) mb.cbox(x + e * 1.15, 0, z, 0.1, 1.9, 0.1, 'xXzZ');
      for (const y of [0.25, 0.95]) {
        mb.use(0x9a7354).box(x - 1.1, y - 0.08, z - 0.25, x + 1.1, y, z + 0.25, 'yYzZ');
        for (let i = 0; i < 4; i++) {
          const q = rng.pick([0xd9483a, 0x5f7fae, 0x5f9a72, 0xd98b3c]);
          mb.push()
            .translate(x - 0.78 + i * 0.52, y + 0.27, z - 0.2)
            .rotateX(PI / 2);
          mb.use(0xeadfbd).cyl(0, 0, 0, 0.24, 0.42, 9);
          mb.use(q).cyl(0, 0.42, 0, 0.15, 0.03, 8);
          mb.pop();
        }
      }
      mb.use(C.roof).cbox(x, 1.9, z, 2.7, 0.09, 0.9, 'xXyYzZ');
    } else for (let i = 0; i < 8; i++) rng.next();
  }
  {
    const e = -s,
      x = e * (W0 - Math.min(3.6, b.w * 0.16));
    for (const t of [0.5, 0.75, 0.3, 0.1]) {
      const z = lerp(H.z, zT, t);
      if (b.w > 15 && S.take(x, z, 3)) {
        const id = kind === 'grove' ? 'tree_cedar' : b.w > 28 ? 'tree_camphor' : 'tree_ginkgo';
        tree(mb, id, x, z, b.w > 28 ? 1.05 : 0.8, t, lod, kind !== 'grove');
        if (!lod) {
          mb.use(STRAW, M.PLAIN);
          const r = id === 'tree_camphor' ? 0.62 : 0.4;
          lathe(
            mb,
            x,
            z,
            [
              [r, 1.3],
              [r + 0.13, 1.4],
              [r, 1.52],
            ],
            9,
          );
          mb.use(0xf8f6f0);
          for (let i = 0; i < 4; i++) {
            const a = i * 1.57 + 0.4;
            at(mb, x, 0, z, a, () => mb.box(-0.09, 0.85, r + 0.12, 0.09, 1.34, r + 0.14, 'xXyzZ'));
          }
        }
        break;
      }
    }
  }
  if (kind !== 'grove')
    flags(
      mb,
      hx + s * (P.tw / 2 + 1.55),
      front + 1.5,
      hx + s * (P.tw / 2 + 1.55),
      zT - 1.6,
      clamp(Math.round(L / 1.7), 0, 6),
      kind === 'inari' ? 0xd9483a : 0x5f7fae,
      PI / 2,
      lod,
    );
  const big = b.w * b.d;
  grove(
    mb,
    S,
    rng,
    Math.round(clamp(big / (kind === 'grove' ? 75 : 120), 3, 34)),
    [-W0 + 1.2, -Z + 1.6, W0 - 1.2, H.z + 1],
    kind === 'grove'
      ? ['tree_cedar', 'tree_cedar', 'tree_camphor', 'tree_pine']
      : ['tree_camphor', 'tree_cedar', 'tree_zelkova', 'tree_round_s', 'tree_sakura'],
    [0.6, 0.95],
    lod,
    2.1,
    1,
  );
  grove(
    mb,
    S,
    rng,
    Math.round(clamp(big / 260, 1, 14)),
    [-W0 + 1.2, H.z + 1, W0 - 1.2, zT - 0.6],
    kind === 'grove' ? ['tree_cedar', 'tree_pine'] : ['tree_sakura', 'tree_round_s', 'tree_zelkova', 'tree_pine'],
    [0.55, 0.85],
    lod,
    2.1,
    0,
  );
  shrubs(mb, S, rng, Math.round(clamp(big / 60, 5, 24)), [-W0 + 0.4, -Z + 1, W0 - 0.4, zT], lod, [
    'azalea',
    'rock',
    'azalea',
  ]);
  if (big > 1000) {
    const x = s * (W0 - 1.6);
    for (const t of [0.2, 0.45])
      if (S.take(x, lerp(H.z, zT, t), 2.4)) {
        at(mb, x, 0, lerp(H.z, zT, t), (-s * PI) / 2, () => wayAltar(mb, C, lod, 0.8));
        break;
      }
  }
}
/** Tiny shrine on a stone base, front +z. */
function wayAltar(mb, C, lod, k = 1) {
  if (lod > 1) return;
  mb.push().scale(k);
  mb.use(STONE, M.STONE).cbox(0, 0, 0, 1.5, 0.7, 1.5, 'xXzZY');
  const r = mini(
    mb,
    { y: 1.95, a: 0.85, b: 0.8, rise: 0.7, hex: C.roof, mat: C.mat, soffit: C.soffit, rw: 0.18, rh: 0.14, th: 0.1 },
    lod,
  );
  mb.use(C.wood, M.PLAIN).cbox(0, 0.7, -0.05, 0.9, r.wallTop - 0.7, 0.8, 'xXzZ');
  if (!lod) {
    mb.use(0x8f6a4a).box(-0.32, 0.85, 0.35, 0.32, 1.65, 0.375, 'xXyYZ');
    mb.use(GOLD).cbox(0, 1.2, 0.39, 0.08, 0.1, 0.03, 'xXyYZ');
    mb.use(0xf8f6f0).cbox(-0.45, 0.7, 0.55, 0.1, 0.22, 0.1, 'xXzZY').cbox(0.45, 0.7, 0.55, 0.1, 0.22, 0.1, 'xXzZY');
  }
  mb.pop();
}

// ================================================================================================ churches
/** Arched or pointed window in the frame of the wall: surround, two tone glass that glows at night, mullions. c = centre, y = sill. */
function archWin(
  mb,
  c,
  y,
  w,
  h,
  { point = true, frame = 0xe6dfd2, glass = [0x9cc0e4, 0xe3b777], z = 0.03, bar = true } = {},
) {
  const r = w / 2,
    k = point ? 1.45 : 1,
    hs = h - r * k,
    n = 6,
    O = [[-r, 0]];
  for (let i = 0; i <= n; i++) {
    const a = PI * (1 - i / n),
      u = Math.cos(a),
      v = point ? (1 - Math.abs(u) ** 1.5) * k : Math.sin(a);
    O.push([u * r, hs + v * r]);
  }
  O.push([r, 0]);
  const fan = (sx, dy, zz, f0 = 0) => {
    const Q = O.map(([u, v]) => [c + u * sx, y + Math.max(f0, v) + (v ? dy : -dy * 0.7), zz]);
    for (let i = 1; i < Q.length - 1; i++) mb.tri(Q[0], Q[i + 1], Q[i]);
  };
  mb.use(frame, M.PLAIN);
  fan(1 + 0.24 / w, 0.14, z);
  mb.use(glass[0], M.EMISSIVE, 0);
  fan(1, 0, z + 0.025);
  if (!bar) return;
  mb.use(glass[1], M.EMISSIVE, 0).quad(
    [c - r * 0.8, y + 0.15, z + 0.046],
    [c + r * 0.8, y + 0.15, z + 0.046],
    [c + r * 0.8, y + hs * 0.45, z + 0.046],
    [c - r * 0.8, y + hs * 0.45, z + 0.046],
  );
  mb.use(frame, M.PLAIN).cbox(c, y, z + 0.05, 0.07, h - 0.12, 0.06, 'xXZ');
  mb.box(c - r, y + hs, z, c + r, y + hs + 0.07, z + 0.07, 'yYZ');
}
function cross(mb, x, y, z, s, hex = 0xe8c062) {
  mb.use(hex, M.PLAIN)
    .cbox(x, y, z, 0.13 * s, 1.5 * s, 0.13 * s, 'xXzZY')
    .cbox(x - 0.33 * s, y + 0.85 * s, z, 0.53 * s, 0.13 * s, 0.11 * s, 'xyYzZ')
    .cbox(x + 0.33 * s, y + 0.85 * s, z, 0.53 * s, 0.13 * s, 0.11 * s, 'XyYzZ');
}
/** Nave with gable roof, buttresses, windows. Local: front gable at z = +L/2. */
function nave(
  mb,
  w,
  L,
  h,
  rise,
  C,
  lod,
  { but = true, point = true, plinth = 0.5, win = true, over = 0.35, free = null } = {},
) {
  const X = w / 2,
    Z = L / 2,
    g = lod > 1 ? G0 : 0,
    n = Math.max(2, Math.round(L / 3.4));
  if (lod)
    farRoof(
      mb,
      {
        y: h - over,
        a: X + over,
        b: Z + over,
        type: 'gable',
        axis: 'z',
        rise: rise + over * 1.4,
        hex: C.roof,
        mat: C.rmat,
        ridge: C.ridge,
        gable: C.wall,
        rh: 0.2,
      },
      lod,
    );
  else
    gableRoof(
      mb,
      -X,
      -Z,
      X,
      Z,
      h,
      rise,
      { axis: 'z', over, th: 0.2, hex: C.roof, mat: C.rmat, gable: C.wall, gableMat: C.wmat },
      lod,
    );
  if (lod) {
    mb.facadeBox(-X, -Z, X, Z, g, h, { l: M.WIN_ARCH, r: M.WIN_ARCH, f: C.wmat, b: C.wmat }, L / n, h - g, C.wall);
    return n;
  }
  mb.use(C.wall, C.wmat).box(-X, 0, -Z, X, h, Z, 'xXzZ');
  const pl = but ? 0.09 : 0.045;
  mb.use(C.trim, M.STONE).box(-X - pl, 0, -Z - pl, X + pl, plinth, Z + pl);
  for (const s of 'lr')
    onSide(mb, { x0: -X, z0: -Z, x1: X, z1: Z }, s, () => {
      for (let i = 0; i < n; i++)
        if (
          win &&
          !(free && free[0] === s && (s === 'r' ? ((i + 0.5) * L) / n : L - ((i + 0.5) * L) / n) < free[1] + 0.8)
        )
          archWin(mb, ((i + 0.5) * L) / n, plinth + 0.9, Math.min(1.25, L / n - 1.5), h - plinth - 1.7, {
            point,
            frame: C.trim,
          });
      if (but)
        for (let i = 0; i <= n; i++) {
          const x = clamp((i * L) / n, 0.3, L - 0.3);
          if (free && free[0] === s && (s === 'r' ? x : L - x) < free[1]) continue;
          mb.use(C.wall, C.wmat).cbox(x, plinth, 0.28, 0.5, h * 0.72 - plinth, 0.56, 'xXZ');
          mb.use(C.trim, M.STONE).cbox(x, 0, 0.32, 0.62, plinth + 0.08, 0.64, 'xXZY');
          mb.quad(
            [x - 0.29, h * 0.72, 0.62],
            [x + 0.29, h * 0.72, 0.62],
            [x + 0.29, h * 0.72 + 0.55, 0],
            [x - 0.29, h * 0.72 + 0.55, 0],
          );
          mb.tri([x + 0.29, h * 0.72, 0.62], [x + 0.29, h * 0.72, 0], [x + 0.29, h * 0.72 + 0.55, 0]);
          mb.tri([x - 0.29, h * 0.72, 0], [x - 0.29, h * 0.72, 0.62], [x - 0.29, h * 0.72 + 0.55, 0]);
          mb.quad(
            [x + 0.29, h * 0.72, 0],
            [x + 0.29, h * 0.72, 0.62],
            [x - 0.29, h * 0.72, 0.62],
            [x - 0.29, h * 0.72, 0],
          );
        }
    });
  return n;
}
/** Pointed portal with double door and steps in the plane z. */
function portal(mb, x, z, w, h, C, lod) {
  if (lod) return;
  at(mb, x, 0, z, 0, () => {
    mb.use(C.trim, M.STONE)
      .box(-w / 2 - 0.65, 0, 0.1, w / 2 + 0.65, 0.18, 1.2, 'xXYZ')
      .box(-w / 2 - 0.4, 0.18, 0.1, w / 2 + 0.4, 0.35, 0.8, 'xXYZ');
    archWin(mb, 0, 0.35, w + 0.5, h + 0.35, {
      frame: C.trim,
      glass: [mixHex(C.trim, C.wall, 0.4)],
      z: 0.115,
      bar: false,
    });
    archWin(mb, 0, 0.35, w, h, { frame: C.trim, glass: [0xe3b777, 0xe3b777], z: 0.165, bar: false });
    mb.use(C.door, M.WOOD)
      .box(-w / 2 + 0.03, 0.35, 0.19, -0.02, 0.35 + h * 0.62, 0.26, 'xXYZ')
      .box(0.02, 0.35, 0.19, w / 2 - 0.03, 0.35 + h * 0.62, 0.26, 'xXYZ');
    mb.use(GOLD).cbox(-0.14, 1.3, 0.28, 0.05, 0.2, 0.05, 'xXyYZ').cbox(0.14, 1.3, 0.28, 0.05, 0.2, 0.05, 'xXyYZ');
  });
}
const planChurch = (kind) => (b, rng) => {
  const X = b.w / 2,
    Z = b.d / 2,
    brick = kind === 'brick',
    wallC = vary(
      rng,
      rng.pick(
        brick
          ? [0xc8705a, 0xd98b66, 0xb9695a, 0xd9c9ac, 0xcfd0c8]
          : kind === 'white'
            ? [0xf6f3ec, 0xeef2f2, 0xf3e6cc, 0xe3ecf0]
            : [0xf0ede6, 0xe6e2d8, 0xdfe5e8],
      ),
      0.04,
    ),
    roofC = vary(
      rng,
      rng.pick(
        brick
          ? [0x5f6f88, 0x6a7a72, 0x7a6a78]
          : kind === 'white'
            ? [0x5f86b0, 0xb5614c, 0x6e8a78, 0x5f6f88]
            : [0x6f8296, 0x7fa693, 0xa87f58],
      ),
      0.04,
    );
  const C = {
    wall: wallC,
    wmat: brick ? (rng.chance(0.7) ? M.BRICK : M.STONE) : kind === 'white' ? M.WOOD : M.CONCRETE,
    roof: roofC,
    rmat: kind === 'modern' ? M.ROOF_METAL : M.ROOF_SHINGLE,
    ridge: mixHex(roofC, 0x3a4660, 0.22),
    trim: brick ? 0xe9e2d2 : 0xf6f4ee,
    door: rng.pick([0x8f5a40, 0x7a5a48, 0xa8503f, 0x5f7f94]),
    wood: 0x8f6a4a,
    soffit: 0xe3dccb,
  };
  const sd = stepDepth(b),
    s = rng.sign(),
    nw = clamp(b.w * rng.f(0.4, 0.5), 6, 12.5),
    side = b.w - nw > 11.5,
    x = side ? -s * (X - nw / 2 - 1.7) : rng.f(-1, 1) * Math.max(0, X - nw / 2 - 1.8) * 0.5,
    tower = brick ? (nw > 9 && rng.chance(0.5) ? 'side' : 'front') : kind === 'white' ? 'ridge' : 'free',
    tw = tower === 'side' ? nw * 0.42 : nw * 0.4,
    zF =
      Z - sd - (tower === 'front' ? tw * 0.75 : kind === 'white' ? 2.4 : 1.2) - rng.f(1.6, Math.max(1.7, b.d * 0.14)),
    aps = brick && b.d > 26 ? nw * 0.36 : 0,
    nl = clamp((zF + Z - 1 - aps) * rng.f(0.78, 1), 7.5, 27),
    z = zF - nl / 2,
    h = brick ? nw * 0.5 + rng.f(1.6, 2.6) : nw * 0.34 + rng.f(1.6, 2.2),
    rise = nw * (brick ? 0.55 : rng.f(0.5, 0.62));
  let hallB = null;
  if (side) {
    const x0 = s > 0 ? x + nw / 2 + 1.6 : -X + 0.8,
      x1 = s > 0 ? X - 0.8 : x - nw / 2 - 1.6,
      w = clamp(x1 - x0, 5, 10),
      d = clamp(w * rng.f(1, 1.5), 7, b.d * 0.5);
    hallB = {
      x: s > 0 ? x1 - w / 2 : x0 + w / 2,
      z: clamp(-Z + 1 + d / 2 + rng.f(0, 0.4) * (b.d - d), -Z + 1 + d / 2, Z - sd - 6 - d / 2),
      w,
      d,
      fl: rng.chance(0.5) ? 2 : 1,
    };
    if (hallB.z - d / 2 < -Z + 0.6) hallB = null;
  }
  const H = kind === 'modern' ? nw * 1.25 : h + rise,
    tH = brick ? h + rise * 0.55 + 2.5 : 0;
  return {
    C,
    X,
    Z,
    sd,
    s,
    nw,
    nl,
    x,
    z,
    zF,
    h,
    rise,
    tower,
    tw,
    tH,
    aps,
    hall: hallB,
    kind,
    H,
    fence: rng.pick(['bars', 'hedge', 'brick', 'picket']),
    far: [
      [x, z, nw, nl, 0, h + rise * 0.6],
      ...(brick
        ? [
            [
              tower === 'side' ? x + s * (nw / 2 + tw * 0.2) : x,
              zF + (tower === 'side' ? -tw * 0.3 : tw * 0.2),
              tw,
              tw,
              0,
              tH + tw,
            ],
          ]
        : []),
      ...(hallB ? [[hallB.x, hallB.z, hallB.w, hallB.d, 0, hallB.fl * 3 + 0.6]] : []),
    ],
  };
};
function drawChurch(b, mb, lod, rng, P) {
  const { C, X, Z, x, z, nw, nl, h, rise, zF, tw, s, kind, sd } = P,
    g = lod > 1 ? G0 : 0,
    S = new Site()
      .add(x - nw / 2 - 1.2, z - nl / 2 - P.aps - 1, x + nw / 2 + 1.2, zF + tw + 1.4)
      .add(x - 1.6, z, x + 1.6, Z),
    W = 3;
  if (P.hall)
    S.add(
      P.hall.x - P.hall.w / 2 - 0.6,
      P.hall.z - P.hall.d / 2 - 0.6,
      P.hall.x + P.hall.w / 2 + 0.6,
      P.hall.z + P.hall.d / 2 + 1.6,
    );
  const Y = [{ x0: x - 1.5, z0: zF, x1: x + 1.5, z1: Z, kind: 'setts', hex: 0xd0ccc2 }];
  let park = null;
  if (P.hall && sd === 0) {
    const a = P.s > 0 ? x + nw / 2 + 1.6 : -X + 0.6,
      c = P.s > 0 ? X - 0.6 : x - nw / 2 - 1.6,
      n = Math.min(4, Math.floor((c - a) / 2.5)),
      z0 = P.hall.z + P.hall.d / 2 + 1.8;
    if (n > 0 && Z - 0.5 - z0 > 5.6) {
      park = { a: (a + c) / 2 - n * 1.25, c: (a + c) / 2 + n * 1.25, n };
      S.add(park.a, Z - 6, park.c, Z);
      Y.push({ x0: park.a, z0: Z - 5.8, x1: park.c, z1: Z, kind: 'asphalt', hex: 0xaab0b8 });
    }
  }
  if (P.hall)
    Y.push({
      x0: Math.min(x, P.hall.x),
      z0: P.hall.z + P.hall.d / 2,
      x1: Math.max(x, P.hall.x) + 0.9,
      z1: P.hall.z + P.hall.d / 2 + 1.5,
      kind: 'paving',
    });
  const lot = lotLife(b, mb, lod, {
    open: 'mix',
    kind: 'grass',
    front: { kind: 'steps', fix: true, x0: x - W / 2, x1: x + W / 2 },
    yards: Y,
  });
  const gates = [[x - W / 2 - 0.05, x + W / 2 + 0.05], ...(park ? [[park.a, park.c]] : [])].sort((p, q) => p[0] - q[0]),
    e = 0.25,
    pts = [
      [-X + e, Z - e],
      [X - e, Z - e],
      [X - e, -Z + e],
      [-X + e, -Z + e],
    ];
  void lot;
  fence(
    mb,
    pts,
    0,
    {
      kind: P.fence,
      h: P.fence === 'brick' ? 0.9 : 1.15,
      closed: true,
      hex: P.fence === 'picket' ? 0xf4f2ea : undefined,
      gates: gates.map((q) => [q[0] + X - e, q[1] + X - e]),
      piers: P.fence !== 'hedge',
    },
    lod,
  );
  if (park) parkedCars(mb, park.a, park.c, Z - 0.5, 0, { dir: -1, fill: 0.55 }, rng, lod);
  if (kind === 'modern') {
    // tent of two roof planes standing on the ground, glazed front, free bell wall
    const Xn = nw / 2,
      Zn = nl / 2,
      H = P.H;
    at(mb, x, 0, z, 0, () => {
      mb.use(C.roof, C.rmat);
      for (const e of [1, -1]) {
        const q = [
          [e * Xn, g, e * Zn],
          [e * Xn, g, -e * Zn],
          [0, H, -e * Zn],
          [0, H, e * Zn],
        ];
        mb.quad(...q);
        if (lod < 2) {
          const o = 0.9,
            y = ((o * H) / Xn) * 0;
          void y;
        }
      }
      const u = Xn - 0.45,
        T = H * (u / Xn);
      if (lod) {
        mb.use(0xb5d8f2, M.GLASS).tri([-u, g, Zn - 0.6], [u, g, Zn - 0.6], [0, T, Zn - 0.6]);
        mb.use(C.wall, M.PLAIN).tri([Xn, g, -Zn], [-Xn, g, -Zn], [0, H, -Zn]);
        return;
      }
      mb.use(C.wall, M.PLAIN);
      for (const e of [1, -1]) {
        const A0 = [e * Xn, 0, Zn],
          B0 = [0, H, Zn],
          A1 = [e * u, 0, Zn],
          B1 = [0, T, Zn];
        e > 0 ? mb.quad(A1, A0, B0, B1) : mb.quad(A0, A1, B1, B0);
        const q = [
          [e * u, 0, Zn],
          [e * u, 0, Zn - 1.4],
          [0, T, Zn - 1.4],
          [0, T, Zn],
        ];
        e > 0 ? mb.quad(q[1], q[0], q[3], q[2]) : mb.quad(...q);
      }
      mb.tri([Xn, 0, -Zn], [-Xn, 0, -Zn], [0, H, -Zn]);
      const zg = Zn - 1.2,
        bands = [0x9cc7ea, 0xe3b777, 0xb5d8f2, 0xd98ba0, 0xa9d3e8];
      for (let i = 0; i < 5; i++) {
        const y0 = (T * i) / 5,
          y1 = (T * (i + 1)) / 5,
          a = u * (1 - i / 5),
          c = u * (1 - (i + 1) / 5);
        mb.use(bands[i], M.EMISSIVE, 0);
        if (i < 4) mb.quad([-a, y0, zg], [a, y0, zg], [c, y1, zg], [-c, y1, zg]);
        else mb.tri([-a, y0, zg], [a, y0, zg], [0, y1, zg]);
        if (i) mb.use(C.wall, M.PLAIN).box(-a, y0 - 0.06, zg, a, y0 + 0.06, zg + 0.1, 'yYZ');
      }
      mb.use(C.wall, M.PLAIN);
      for (const k of [-0.5, 0, 0.5])
        mb.box(k * u - 0.06, 2.55, zg, k * u + 0.06, T * (1 - Math.abs(k)) - 0.1, zg + 0.13, 'xXZ');
      mb.use(C.door, M.WOOD).box(-1.1, 0, zg, 1.1, 2.4, zg + 0.17, 'xXZ');
      mb.use(0xf6f4ee).box(-0.015, 0.05, zg + 0.195, 0.015, 2.35, zg + 0.195, 'Z');
      let cy = 2.44;
      for (
        let t = 0;
        t < 6 &&
        [1, 2, 3, 4].some((i) =>
          [-0.06, 0.06].some((o) => [0, 0.12].some((q) => Math.abs((T * i) / 5 + o - cy - q) < 0.02)),
        );
        t++
      )
        cy += 0.03;
      mb.box(-1.6, cy, zg, 1.6, cy + 0.12, zg + 1.6, 'xXyYZ');
      for (const e of [1, -1])
        for (let i = 0; i < 3; i++) {
          const zc = -Zn + nl * (0.22 + i * 0.24),
            f = (y, dz) => [e * (Xn * (1 - y / H) + 0.03), y + 0.03, zc + dz];
          const q = [f(H * 0.3, e * 0.7), f(H * 0.3, -e * 0.7), f(H * 0.48, -e * 0.7), f(H * 0.48, e * 0.7)];
          mb.use(0xb5d8f2, M.GLASS).quad(...q);
        }
    });
    const bx = clamp(x + s * (nw / 2 + 1.7), -X + 1.1, X - 1.1),
      bz = zF - 0.6,
      bh = P.H * 1.15;
    if (Math.abs(bx - x) > nw / 2 + 0.6 && S) {
      at(mb, bx, 0, bz, 0, () => {
        mb.use(C.wall, M.CONCRETE);
        for (const e of [1, -1]) mb.cbox(e * 0.55, g, 0, 0.22, bh - g, 1.1, 'xXzZY');
        if (lod) return;
        mb.cbox(0, bh - 0.5, 0, 0.88, 0.22, 0.9, 'yYzZ').cbox(0, bh * 0.5, 0, 0.88, 0.2, 0.9, 'yYzZ');
        mb.use(GOLD);
        lathe(
          mb,
          0,
          0,
          [
            [0.34, bh - 1.35],
            [0.3, bh - 1.2],
            [0.2, bh - 0.75],
            [0, bh - 0.68],
          ],
          8,
        );
        cross(mb, 0, bh - 0.28, 0, 1);
      });
    } else if (!lod) cross(mb, x, P.H - 0.05, zF - 0.4, 0.9);
  } else {
    at(mb, x, 0, z, 0, () => {
      nave(mb, nw, nl, h, rise, C, lod, {
        but: kind === 'brick',
        point: kind === 'brick',
        free: P.tower === 'side' ? [s > 0 ? 'r' : 'l', tw * 0.7 + 0.6] : null,
      });
      if (P.aps) {
        const r = P.aps;
        mb.push().translate(0, 0, -nl / 2);
        mb.use(C.wall, C.wmat).cyl(0, g, 0, r, h * 0.78 - g, lod ? 5 : 8, { a0: 0, a1: PI, cap: false });
        mb.use(C.roof, C.rmat).cyl(0, h * 0.78, 0, r + 0.25, r * 0.9, lod ? 5 : 8, {
          r1: 0.02,
          a0: 0,
          a1: PI,
          cap: false,
        });
        mb.pop();
      }
      if (lod) return;
      onSide(mb, { x0: -nw / 2, x1: nw / 2, z0: -nl / 2, z1: nl / 2 }, 'f', (L) => {
        if (P.tower !== 'front') {
          const y = h + rise * 0.18,
            r = nw * 0.11;
          mb.push()
            .translate(L / 2, y, 0)
            .rotateX(PI / 2);
          mb.use(C.trim, M.PLAIN).cyl(0, 0, 0, r * 1.25, 0.05, 16);
          mb.use(0x8fb8e0, M.EMISSIVE, 0).cyl(0, 0.05, 0, r, 0.025, 16);
          mb.use(0xe3b777, M.EMISSIVE, 0).cyl(0, 0.075, 0, r * 0.45, 0.025, 10);
          mb.pop();
          if (kind === 'brick') {
            portal(mb, L / 2, 0, 1.8, 3.4, C, lod);
            for (const e of [0.18, 0.82]) archWin(mb, L * e, 1.5, 0.9, h * 0.55, { frame: C.trim });
          }
        } else for (const e of [0.15, 0.85]) archWin(mb, L * e, 1.5, 0.85, h * 0.55, { frame: C.trim });
      });
    });
    if (kind === 'brick') {
      const sd2 = P.tower === 'side',
        tx = sd2 ? x + s * (nw / 2 - tw * 0.1) : x,
        tz = sd2 ? zF - tw * 0.2 : zF + tw * 0.25,
        H = P.tH,
        T = tw / 2;
      at(mb, tx, 0, tz, 0, () => {
        mb.use(C.wall, C.wmat).box(-T, g, -T, T, H, T, 'xXzZ');
        const sp = tw * 1.7;
        if (lod) {
          farRoof(
            mb,
            { y: H, a: T + 0.1, b: T + 0.1, type: 'hip', rise: sp, hex: C.roof, mat: C.rmat, ridge: C.ridge },
            2,
          );
          if (lod < 2) mb.use(GOLD).cbox(0, H + sp - 0.2, 0, 0.14, 1.5, 0.14, 'xXzZY');
          return;
        }
        mb.use(C.trim, M.STONE);
        for (const y of [H * 0.4, H * 0.7]) mb.box(-T - 0.1, y, -T - 0.1, T + 0.1, y + 0.18, T + 0.1, 'xXyYzZ');
        mb.box(-T - 0.09, 0, -T - 0.09, T + 0.09, 0.42, T + 0.09).box(
          -T - 0.2,
          H - 0.12,
          -T - 0.2,
          T + 0.2,
          H + 0.19,
          T + 0.2,
          'xXyYzZ',
        );
        for (const ex of [1, -1])
          for (const ez of [1, -1]) {
            mb.use(C.trim, M.STONE).cbox(ex * (T - 0.12), H + 0.16, ez * (T - 0.12), 0.5, 0.75, 0.5, 'xXzZ');
            farRoof(
              mb.push().translate(ex * (T - 0.12), 0, ez * (T - 0.12)),
              { y: H + 0.91, a: 0.3, b: 0.3, type: 'hip', rise: 0.9, hex: C.trim, mat: M.PLAIN },
              2,
            );
            mb.pop();
          }
        mb.use(C.roof, C.rmat).cyl(0, H + 0.16, 0, T * 0.96, sp, 8, {
          r1: 0.04,
          cap: false,
          a0: PI / 8,
          a1: PI / 8 + 2 * PI,
        });
        mb.use(GOLD).sphere(0, H + 0.2 + sp, 0, 0.16, 6, 4);
        cross(mb, 0, H + sp + 0.25, 0, 0.85);
        for (const f of 'frbl')
          onSide(mb, { x0: -T, x1: T, z0: -T, z1: T }, f, (L) => {
            archWin(mb, L / 2, H * 0.7 + 0.55, L * 0.42, H * 0.3 - 1.0, {
              frame: C.trim,
              glass: [0x6f7d92, 0x6f7d92],
              bar: false,
            });
            mb.use(C.trim, M.PLAIN);
            for (let i = 0; i < 4; i++) mb.cbox(L / 2, H * 0.7 + 0.75 + i * 0.42, 0.1, L * 0.36, 0.09, 0.08, 'xXyYZ');
            if (f === 'f') {
              archWin(mb, L / 2, H * 0.4 + 0.5, L * 0.34, H * 0.3 - 0.9, { frame: C.trim });
              if (P.tower === 'front') portal(mb, L / 2, 0, Math.min(1.7, L * 0.5), Math.min(3.3, H * 0.36), C, lod);
              else archWin(mb, L / 2, 1.3, L * 0.32, H * 0.4 - 2, { frame: C.trim });
            }
          });
      });
    } else {
      const T = nw * 0.13 + 0.25,
        y0 = h + rise - T * 1.3,
        H = T * 2.3,
        zb = zF - T - 0.5;
      at(mb, x, 0, zb, 0, () => {
        mb.use(C.wall, C.wmat).box(-T, y0, -T, T, h + rise + H, T, 'xXzZ');
        farRoof(
          mb,
          {
            y: h + rise + H,
            a: T + 0.3,
            b: T + 0.3,
            type: 'hip',
            rise: T * 3,
            hex: C.roof,
            mat: C.rmat,
            ridge: C.ridge,
          },
          2,
        );
        if (lod) return;
        mb.use(C.trim).box(-T - 0.3, h + rise + H - 0.12, -T - 0.3, T + 0.3, h + rise + H, T + 0.3, 'xXyzZ');
        for (const f of 'frbl')
          onSide(mb, { x0: -T, x1: T, z0: -T, z1: T }, f, (L) => {
            archWin(mb, L / 2, h + rise + H * 0.28, L * 0.55, H * 0.6, {
              point: false,
              frame: C.trim,
              glass: [0x7f93a8, 0],
              bar: false,
            });
          });
        cross(mb, 0, h + rise + H + T * 3 - 0.15, 0, 0.8);
      });
      const pw = 3.2;
      at(mb, x, 0, zF, 0, () => {
        if (lod) return;
        mb.use(STONE, M.STONE)
          .box(-pw / 2, 0, 0, pw / 2, 0.3, 2, 'xXYZ')
          .box(-pw / 2 + 0.4, 0, 2, pw / 2 - 0.4, 0.15, 2.35, 'xXYZ');
        gableRoof(
          mb,
          -pw / 2 + 0.2,
          0.4,
          pw / 2 - 0.2,
          1.75,
          2.85,
          1.15,
          { axis: 'z', over: 0.25, th: 0.14, hex: C.roof, mat: C.rmat, gable: C.wall, gableMat: C.wmat },
          lod,
        );
        mb.use(C.trim, M.PLAIN);
        for (const e of [1, -1]) mb.cbox(e * (pw / 2 - 0.32), 0.3, 1.63, 0.2, 2.55, 0.2, 'xXzZ');
        mb.box(-pw / 2 + 0.2, 2.65, 1.55, pw / 2 - 0.2, 2.85, 1.71, 'yzZxX');
        door(mb, 0, 0.3, 0, 1.7, 2.1, { kind: 'double', hex: C.door }, lod);
      });
      if (!lod)
        for (const e of [-1, 1])
          at(mb, x + e * nw * 0.33, 0, zF, 0, () => archWin(mb, 0, 1.3, 0.9, h * 0.5, { point: false, frame: C.trim }));
    }
  }
  if (P.hall)
    at(mb, P.hall.x, 0, P.hall.z, 0, () => {
      const q = P.hall,
        H = q.fl * 3,
        a = q.w / 2,
        c = q.d / 2,
        side = q.w > q.d ? 'x' : 'z';
      mb.facadeBox(
        -a,
        -c,
        a,
        c,
        g,
        H,
        { f: M.WIN_DOUBLE, b: M.WIN_SMALL, l: M.WIN_SMALL, r: M.WIN_SMALL },
        2.8,
        3,
        mixHex(C.wall, 0xf4f0e6, kind === 'brick' ? 0.6 : 0.2),
      );
      if (lod)
        farRoof(
          mb,
          {
            y: H - 0.2,
            a: a + 0.4,
            b: c + 0.4,
            type: 'gable',
            axis: side,
            rise: a * 0.62 + 0.3,
            hex: C.roof,
            mat: C.rmat,
            ridge: C.ridge,
            gable: C.wall,
            rh: 0.2,
          },
          lod,
        );
      else {
        gableRoof(
          mb,
          -a,
          -c,
          a,
          c,
          H,
          Math.min(a, c) * 0.62,
          { axis: side, over: 0.45, hex: C.roof, mat: C.rmat, gable: C.wall },
          lod,
        );
        door(mb, 0, 0, c, 1.6, 2.15, { kind: 'double', canopy: 1.1, hex: C.door, step: 0.12 }, lod);
        acUnit(mb, -a * 0.5, 0.02, -c - 0.6, { foot: true }, lod);
        meterBoxes(mb, a * 0.6, 1.2, c, 2, {}, lod);
      }
    });
  // garden: statue in a rock niche, benches, roses, board
  if (S.take(x - s * (nw / 2 + 1.9) * 0 + s * 3.6, Z - sd - 2.2, 2, 1.2))
    board(mb, x + s * 3.6, Z - sd - 2.2, 0, rng, { wood: 0x8f6a4a, roof: C.roof }, lod, 1.4);
  for (const e of [-s, s]) {
    const nx = e * (X - 2),
      nz = Z - sd - 3.4;
    if (S.take(nx, nz, 2.6)) {
      const q = sub(rng);
      if (!lod) {
        for (const a of [-1, 1]) rock(mb, nx + a * 0.85, 0, nz - 0.2, 0.5, 1.6, q, lod);
        rock(mb, nx, 0, nz - 0.8, 0.8, 2.5, q, lod);
        mb.use(STONE, M.STONE).cbox(nx, 0, nz + 0.1, 0.6, 0.6, 0.6, 'xXzZY');
        mb.use(0xf4f4f0)
          .cyl(nx, 0.6, nz + 0.1, 0.2, 0.9, 7, { r1: 0.13 })
          .sphere(nx, 1.62, nz + 0.1, 0.13, 6, 4);
        mb.use(0x9cc7ea).cyl(nx, 1.0, nz + 0.1, 0.215, 0.5, 7, { r1: 0.15, cap: false });
      }
      break;
    }
  }
  for (let i = 0; i < 3; i++) {
    const bx = x + (i % 2 ? 1 : -1) * 2.4,
      bz = zF + 2.5 + i * 2.2;
    if (bz < Z - sd - 1 && S.take(bx, bz, 1.2, 1.9)) prop(mb, 'bench', bx, 0, bz, i % 2 ? -PI / 2 : PI / 2, 1);
  }
  grove(
    mb,
    S,
    rng,
    Math.round(clamp((b.w * b.d) / 150, 2, 9)),
    [-X + 1.8, -Z + 1.6, X - 1.8, Z - sd - 1.6],
    ['tree_sakura', 'tree_round_s', 'tree_zelkova', 'tree_ginkgo'],
    [0.55, 0.85],
    lod,
    2,
    1,
  );
  shrubs(mb, S, rng, Math.round(clamp((b.w * b.d) / 55, 5, 18)), [-X + 0.7, -Z + 0.7, X - 0.7, Z - sd - 0.8], lod, [
    'azalea',
    'azalea',
    'column',
    'round',
  ]);
}

// ================================================================================================ graveyards
const planGraves = (park) => (b, rng) => {
  const C = park
      ? {
          wall: 0xe6ddcc,
          wmat: M.STONE,
          roof: vary(rng, 0x5f6f88),
          rmat: M.ROOF_SHINGLE,
          ridge: 0x4f5d74,
          trim: 0xf0ebe0,
          door: 0x8f5a40,
          wood: 0x8f6a4a,
          soffit: 0xe3dccb,
        }
      : palette(rng, 'zen'),
    X = b.w / 2,
    Z = b.d / 2,
    sd = stepDepth(b),
    S = new Site(),
    gx = rng.f(-0.25, 0.25) * (b.w - 12),
    zF = Z - sd - 1.2,
    zB = -Z + 1.4,
    W0 = X - 1.4,
    s = gx > 0 ? -1 : 1,
    pw = b.w > 45 ? 3.6 : 2.4;
  S.add(gx - pw / 2 - 0.2, zB, gx + pw / 2 + 0.2, Z);
  const hw = park ? 5.5 : clamp(b.w * 0.14, 5, 8),
    hall =
      b.w > 30 && b.d > 30
        ? { x: gx + s * (pw / 2 + 2.2 + hw / 2), z: zF - 3 - hw * 0.6, w: hw, d: hw * (park ? 1.5 : 0.8), h: 2.9 }
        : null;
  if (hall) {
    if (park) hall.z = zF - 3 - hall.d / 2;
    S.add(hall.x - hw / 2 - 2, hall.z - hall.d / 2 - 2, hall.x + hw / 2 + 2, zF);
  }
  const ny = Math.max(1, Math.round((zF - zB) / 17)),
    cross = [];
  for (let i = 1; i < ny; i++) cross.push(lerp(zB, zF, i / ny));
  for (const c of cross) S.add(-W0, c - 0.9, W0, c + 0.9);
  const cols = [
      [-W0, gx - pw / 2 - 0.5],
      [gx + pw / 2 + 0.5, W0],
    ]
      .flatMap(([a, c]) => {
        const n = Math.max(1, Math.round((c - a) / 22));
        return Array.from({ length: n }, (_, i) => [
          lerp(a, c, i / n) + (i ? 0.8 : 0),
          lerp(a, c, (i + 1) / n) - (i < n - 1 ? 0.8 : 0),
        ]);
      })
      .filter(([a, c]) => c - a > 2),
    E = [zB, ...cross, zF],
    blocks = [];
  for (let i = 0; i < E.length - 1; i++)
    for (const [a, c] of cols) blocks.push([a, E[i] + (i ? 1 : 0), c, E[i + 1] - (i < E.length - 2 ? 1 : 0.2)]);
  return {
    C,
    X,
    Z,
    S,
    sd,
    gx,
    zF,
    zB,
    W0,
    s,
    pw,
    hall,
    cross,
    blocks,
    cols,
    park,
    fence: rng.pick(park ? ['bars', 'brick', 'stone'] : ['block', 'hedge', 'stone', 'plaster']),
    far: [[0, 0, b.w * 0.8, b.d * 0.8, 0, 0.7], ...(hall ? [[hall.x, hall.z, hall.w, hall.d, 0, 5]] : [])],
  };
};
/** Rounded headstones on a lawn. */
function headstones(mb, S, rng, [x0, z0, x1, z1], max, lod, far) {
  const q = sub(rng),
    px = 1.9,
    pz = 2.9;
  let n = Math.floor((x1 - x0) / px),
    m = Math.floor((z1 - z0) / pz),
    fr = 0;
  if (n * m > max) {
    m = Math.max(1, Math.min(m, Math.ceil(Math.sqrt(max * 0.6))));
    n = Math.min(n, Math.max(1, Math.floor(max / m)));
  }
  const ox = x0 + (x1 - x0 - n * px) / 2,
    oz = z0 + (z1 - z0 - m * pz) / 2;
  for (let j = 0; j < m; j++) {
    const z = oz + (j + 0.5) * pz;
    if (lod > 1) {
      if (fr++ < far && n > 2 && S.free(ox, z - 0.5, ox + n * px, z + 0.5))
        mb.use(0xd6d9d6, M.STONE).box(ox, G0, z - 0.15, ox + n * px, 0.7, z + 0.15, 'xXzZY');
    }
    for (let i = 0; i < n; i++) {
      const x = ox + (i + 0.5) * px,
        t = q.next(),
        h = q.f(0.55, 0.95),
        c = q.pick([0xe3e3de, 0xcfd3d2, 0xbfc6c8, 0xd9d0c0, 0xaab4ba]),
        fl = q.chance(0.3),
        w = q.f(0.55, 0.8);
      if (t < 0.08 || lod > 1 || !S.free(x - 0.8, z - 1.2, x + 0.8, z + 1.2)) continue;
      if (lod) {
        if (i % 6 === 1)
          mb.use(c, M.STONE).box(
            x - w / 2,
            0,
            z - 0.1,
            S.free(x, z - 1, Math.min(x + px * 3.6, ox + n * px), z + 1)
              ? Math.min(x + px * 3.6, ox + n * px)
              : x + w / 2,
            h,
            z + 0.1,
            'xXzZY',
          );
        continue;
      }
      mb.use(c, M.STONE);
      if (t < 0.6) {
        const r = w / 2;
        mb.cbox(x, 0, z, w, h, 0.16, 'xXzZ');
        const A = Array.from({ length: 6 }, (_, k) => {
          const a = PI * (1 - k / 5);
          return [x + Math.cos(a) * r, h + Math.sin(a) * r * 0.7];
        });
        for (let k = 0; k < 5; k++) {
          const [a, c1] = [A[k], A[k + 1]];
          mb.quad([a[0], a[1], z + 0.08], [c1[0], c1[1], z + 0.08], [c1[0], c1[1], z - 0.08], [a[0], a[1], z - 0.08]);
          if (k && k < 5) {
            mb.tri([A[0][0], A[0][1], z + 0.08], [c1[0], c1[1], z + 0.08], [a[0], a[1], z + 0.08]);
            mb.tri([A[0][0], A[0][1], z - 0.08], [a[0], a[1], z - 0.08], [c1[0], c1[1], z - 0.08]);
          }
        }
      } else if (t < 0.75) {
        mb.cbox(x, 0, z, 0.6, 0.3, 0.6, 'xXzZY');
        cross(mb, x, 0.3, z, 0.75, c);
      } else if (t < 0.87) {
        mb.cbox(x, 0, z, 0.75, 0.5, 0.75, 'xXzZY').cyl(x, 0.5, z, 0.3, 1.3 + h, 4, { r1: 0.16 });
      } else mb.cbox(x, 0, z, 0.85, 0.32, 1.7, 'xXzZY');
      if (fl && t < 0.87)
        mb.use(q.pick([0xf2a9c0, 0xf8f6f0, 0xf2c33c, 0xd97ab0]), M.LEAVES).cbox(
          x,
          0,
          z + 0.55,
          0.32,
          0.22,
          0.24,
          'xXzZY',
        );
    }
  }
}
function drawGraves(b, mb, lod, rng, P) {
  const { C, X, Z, S, gx, zF, zB, W0, pw, park, s } = P,
    flat = !park && lod === 1,
    path = park ? { kind: 'gravel', hex: 0xe3dccb } : { kind: 'paving', hex: 0xd3d1c8 },
    Y = [
      ...(park || flat
        ? []
        : P.blocks.map((q) => ({ x0: q[0], z0: q[1], x1: q[2], z1: q[3], kind: 'gravel', hex: 0xcbc9c0 }))),
      ...P.cross.map((c) => ({ x0: -X, z0: c - 0.8, x1: X, z1: c + 0.8, ...path })),
      { x0: gx - pw / 2, z0: zB, x1: gx + pw / 2, z1: Z, ...path },
    ];
  if (P.hall)
    Y.push({
      x0: P.hall.x - P.hall.w / 2 - 1.8,
      z0: P.hall.z - P.hall.d / 2 - 1.8,
      x1: P.hall.x + P.hall.w / 2 + 1.8,
      z1: zF,
      ...path,
    });
  lotLife(b, mb, lod, {
    open: 'mix',
    kind: flat ? 'gravel' : 'grass',
    hex: flat ? 0xcbc9c0 : 0xa6d27c,
    yards: Y,
    front: { kind: 'steps', fix: true, x0: gx - pw / 2, x1: gx + pw / 2 },
  });
  const e = 0.45,
    pts = [
      [-X + e, Z - e],
      [X - e, Z - e],
      [X - e, -Z + e],
      [-X + e, -Z + e],
    ];
  fence(
    mb,
    pts,
    0,
    {
      kind: P.fence,
      h: park ? 1.5 : 1.25,
      closed: true,
      cap: P.fence === 'plaster' ? C.roof : undefined,
      gates: [[gx - pw / 2 - 0.1 + X - e, gx + pw / 2 + 0.1 + X - e]],
    },
    lod,
  );
  if (park)
    for (const q of [1, -1]) {
      if (lod > 1) continue;
      const x = gx + q * (pw / 2 + 0.75),
        z = Z - P.sd * 0 - e;
      mb.use(0xc8705a, M.BRICK).cbox(x, 0, z, 0.8, 2.5, 0.8, 'xXzZ');
      mb.use(GRANITE, M.STONE).cbox(x, 2.5, z, 1.0, 0.2, 1.0);
      if (!lod) mb.sphere(x, 2.92, z, 0.26, 8, 6);
    }
  const nB = P.blocks.length,
    area = P.blocks.reduce((t, q) => t + (q[2] - q[0]) * (q[3] - q[1]), 0),
    cap = park ? 270 : 260,
    lawnP = clamp(1 - (cap * (park ? 9 : 6.5)) / area, 0, 0.6),
    LQ = sub(rng),
    lawn = P.blocks.map((_, i) => LQ.chance(lawnP) && i > 0),
    aG = P.blocks.reduce((t, q, i) => t + (lawn[i] ? 0 : (q[2] - q[0]) * (q[3] - q[1])), 0);
  // life first: it claims its place in front of the rows
  if (P.hall)
    at3(mb, P.hall, 0, () => {
      const q = P.hall;
      if (park) {
        nave(mb, q.w, q.d, 3.4, q.w * 0.6, C, lod, { but: false });
        if (!lod) {
          portal(mb, 0, q.d / 2, 1.4, 2.7, C, lod);
          at(mb, 0, 0, q.d / 2, 0, () => {
            mb.use(C.wall, M.STONE).cbox(0, 3.4 + q.w * 0.6 - 0.1, -0.5, 1.0, 1.5, 0.7, 'xXzZY');
            mb.use(GOLD).sphere(0, 3.4 + q.w * 0.6 + 0.8, -0.13, 0.2, 7, 5);
            cross(mb, 0, 3.4 + q.w * 0.6 + 1.4, -0.5, 0.7);
          });
        }
      } else
        hall(
          mb,
          {
            w: q.w,
            d: q.d,
            h: 2.9,
            base: 0.35,
            ov: 0.8,
            over: 1.3,
            deck: false,
            porch: null,
            type: 'hip',
            bays: 'zen',
            fine: false,
          },
          C,
          lod,
        );
    });
  if (!park) {
    const x = gx - s * (pw / 2 + 1.5),
      z = zF - 1.4;
    if (S.take(x, z, 2.6, 2)) {
      if (!lod) {
        const r = mini(
          mb,
          { x, z, y: 2.35, a: 1.4, b: 1.0, rise: 0.5, hex: C.roof, mat: C.mat, soffit: C.soffit, rw: 0.2, rh: 0.16 },
          lod,
        );
        mb.use(C.wood, M.PLAIN);
        for (const i of [1, -1])
          for (const j of [1, -1]) mb.cbox(x + i * 1.1, 0, z + j * 0.7, 0.1, r.wallTop, 0.1, 'xXzZ');
        mb.box(x - 1.05, 0.9, z - 0.35, x + 1.05, 0.96, z + 0.35, 'yYzZ').box(
          x - 1.05,
          0.35,
          z - 0.35,
          x + 1.05,
          0.41,
          z + 0.35,
          'yYzZ',
        );
        for (let i = 0; i < 6; i++) {
          mb.use(i % 3 ? 0xd9b07c : 0xe8cf9e, M.WOOD).cyl(x - 0.85 + i * 0.34, i % 2 ? 0.96 : 0.41, z, 0.14, 0.24, 7, {
            r1: 0.16,
          });
        }
      }
    }
    const jx = gx + s * (pw / 2 + 2.4) * (P.hall ? -1 : 1),
      jz = zF - (P.hall ? 4.6 : 1.3);
    if (S.take(jx, jz, 4, 1.2)) {
      if (!lod) mb.use(STONE, M.STONE).cbox(jx, 0, jz, 3.9, 0.18, 0.9);
      for (let i = 0; i < 6; i++) jizo(mb, jx - 1.55 + i * 0.62, jz, 1.05, lod, 0.18);
    }
    if (S.take(gx + s * (pw / 2 + 2.2), zB + 1.8, 3.2)) {
      const x = gx + s * (pw / 2 + 2.2),
        z = zB + 1.8;
      if (!lod) {
        mb.use(STONE, M.STONE);
        for (let i = 0; i < 4; i++) mb.cbox(x, i * 0.42, z, 2.6 - i * 0.5, 0.42, 2.6 - i * 0.5, 'xXzZY');
        mb.cbox(x, 1.68, z, 0.5, 2.2, 0.5, 'xXzZY');
      }
    }
  } else {
    const c = P.cross.length ? P.cross[P.cross.length >> 1] : null;
    if (c !== null && b.w > 40 && lod < 2) {
      mb.use(GRANITE, M.STONE);
      lathe(
        mb,
        gx,
        c,
        [
          [1.5, 0],
          [1.5, 0.5],
          [1.28, 0.5],
          [1.28, 0.3],
        ],
        lod ? 8 : 16,
      );
      mb.use(WATER, M.WATER_STILL).cyl(gx, 0.2, c, 1.29, 0.12, lod ? 8 : 16);
      if (!lod)
        lathe(
          mb.use(GRANITE, M.STONE),
          gx,
          c,
          [
            [0.22, 0.3],
            [0.15, 1.1],
            [0.62, 1.4],
            [0.62, 1.48],
            [0.1, 1.5],
            [0.1, 1.9],
            [0, 2],
          ],
          10,
        );
    }
  }
  P.blocks.forEach((q, i) => {
    if (lawn[i]) {
      grove(
        mb,
        S,
        rng,
        5,
        [q[0] + 2, q[1] + 2, q[2] - 2, q[3] - 2],
        park ? ['tree_zelkova', 'tree_ginkgo'] : ['tree_sakura', 'tree_sakura', 'tree_camphor'],
        [0.7, 1],
        lod,
        4,
        0,
      );
      const c = [(q[0] + q[2]) / 2, (q[1] + q[3]) / 2];
      if (S.take(c[0], c[1], 2, 1)) prop(mb, 'bench', c[0], 0, c[1], 0, 1);
      return;
    }
    const A2 = (q[2] - q[0]) * (q[3] - q[1]),
      k = Math.max(4, Math.floor((cap * A2) / aG)),
      far = i < 5 ? Math.max(1, Math.floor(8 / nB)) : 0;
    if (park) headstones(mb, S, rng, q, k, lod, far);
    else
      graves(mb, S, rng, [q[0] + 0.2, q[1] + 0.1, q[2] - 0.2, q[3] - 0.1], { max: k, pitch: 1.55, row: 2.9, far }, lod);
  });
  if (park && S.r.length < 2000) for (const q of P.blocks) S.add(q[0] + 2.4, q[1] + 2.4, q[2] - 2.4, q[3] - 2.4);
  for (let i = 0, m = Math.floor((zF - zB) / 7); i < m; i++)
    for (const u of [1, -1]) {
      const x = gx + u * (pw / 2 + 0.95),
        z = zF - 2.5 - i * 7;
      if (lod < 2 && b.w > 26 && S.free(x - 0.2, z - 0.6, x + 0.2, z + 0.6)) {
        S.add(x - 0.6, z - 0.6, x + 0.6, z + 0.6);
        if (park) yardTree(mb, x, 0, z, 4.6, { kind: 'column' }, new Rng(b.seed + i * 2 + u), lod);
      }
    }
  grove(
    mb,
    S,
    rng,
    Math.round(clamp((b.w * b.d) / 230, 2, 26)),
    [-W0 + 0.6, zB, W0 - 0.6, zF - 0.6],
    park
      ? ['tree_zelkova', 'tree_camphor', 'tree_pine', 'tree_ginkgo']
      : ['tree_sakura', 'tree_sakura', 'tree_pine', 'tree_ginkgo'],
    [0.55, 0.85],
    lod,
    1.7,
    2,
  );
  shrubs(mb, S, rng, Math.round(clamp((b.w * b.d) / 90, 4, 22)), [-X + 0.8, zB, X - 0.8, zF], lod, [
    'azalea',
    'azalea',
    'rock',
  ]);
}

// ================================================================================================ old houses and gardens of the temple quarter
/** Lattice, windows and shutters of a town house front, x0..x1 in the plane z. */
function lattice(mb, x0, x1, y0, y1, z, hex, step = 0.13, back = 0x6b6f78, lit = false) {
  mb.use(lit ? 0xeed9a4 : back, lit ? M.EMISSIVE : M.PLAIN).quad(
    [x0, y0, z + 0.03],
    [x1, y0, z + 0.03],
    [x1, y1, z + 0.03],
    [x0, y1, z + 0.03],
  );
  mb.use(hex, M.PLAIN)
    .box(x0 - 0.06, y0 - 0.07, z, x1 + 0.06, y0, z + 0.12, 'xXyYZ')
    .box(x0 - 0.06, y1, z, x1 + 0.06, y1 + 0.07, z + 0.12, 'xXyYZ')
    .box(x0 - 0.06, y0, z, x0, y1, z + 0.12, 'xXZ')
    .box(x1, y0, z, x1 + 0.06, y1, z + 0.12, 'xXZ');
  const n = clamp(Math.round((x1 - x0) / step), 2, 22);
  for (let i = 1; i < n; i++) mb.cbox(lerp(x0, x1, i / n), y0, 0.075 + z, 0.045, y1 - y0, 0.05, 'xXZ');
}
/** Pent roof along x in front of a wall in the plane z: falls from y + drop to y at z + out. */
function pent(mb, x0, x1, y, z, out, drop, C, lod) {
  const t = 0.12;
  mb.use(C.roof, C.mat ?? M.ROOF_TILE).quad([x0, y, z + out], [x1, y, z + out], [x1, y + drop, z], [x0, y + drop, z]);
  if (lod > 1) return;
  mb.use(C.soffit, M.PLAIN)
    .quad([x0, y + drop - t, z], [x1, y + drop - t, z], [x1, y - t, z + out], [x0, y - t, z + out])
    .quad([x0, y - t, z + out], [x1, y - t, z + out], [x1, y, z + out], [x0, y, z + out])
    .quad([x1, y - t, z + out], [x1, y + drop - t, z], [x1, y + drop, z], [x1, y, z + out])
    .quad([x0, y + drop - t, z], [x0, y - t, z + out], [x0, y, z + out], [x0, y + drop, z]);
  if (lod) return;
  mb.use(C.wood, M.PLAIN);
  const n = Math.max(2, Math.round((x1 - x0) / 0.9));
  for (let i = 0; i <= n; i++) {
    const x = lerp(x0 + 0.12, x1 - 0.12, i / n);
    mb.box(x - 0.04, y - t - 0.09, z, x + 0.04, y - t - 0.02, z + out - 0.12, 'xXyZ');
  }
}
const oldTown = (rng) => {
  const roof = vary(rng, rng.pick([0x66788f, 0x5f6f88, 0x5a6c82, 0x6f8296, 0x6e7a80]), 0.05),
    wood = vary(rng, rng.pick([0x7d5f4a, 0x8f6a4a, 0x6f5a4c, 0xa07a56, 0x8a5a48]), 0.05),
    wallC = vary(rng, rng.pick([0xf4eedf, 0xf6f2e8, 0xe9d3a8, 0xe3c4a0, 0xdfe0d8]), 0.03);
  return {
    roof,
    mat: M.ROOF_TILE,
    ridge: mixHex(roof, 0x3a4660, 0.22),
    wood,
    wall: wallC,
    soffit: 0xd9c09a,
    deck: mixHex(wood, 0xd3ae82, 0.4),
    board: mixHex(wood, 0xffffff, 0.3),
    door: wood,
    rail: wood,
  };
};
/** Merchant house: low upper floor with slit windows, lattice front, pent roof, passage to a garden court and a storehouse at the back. */
const planMerchant = (kura) => (b, rng) => {
  const C = oldTown(rng),
    sd = stepDepth(b, 2.6),
    Z = b.d / 2,
    X = b.w / 2,
    s = rng.sign(),
    pass = b.w > 8.4 ? rng.f(1.3, 1.9) : 0,
    W = Math.min(b.w - 0.8 - pass, 15),
    x = -s * ((b.w - 0.8 - W) / 2),
    zF = Z - sd - rng.f(0.75, 1.25),
    D = clamp(rng.f(0.42, 0.56) * (zF + Z), 5.2, 10.5),
    g = kura ? rng.f(3.1, 3.4) : rng.f(2.7, 3),
    u = kura ? rng.f(2.4, 2.9) : rng.pick([1.7, 1.9, 2.5, 2.7]),
    tone = kura ? rng.pick([0xf6f2e8, 0xf6f2e8, 0x66707f, 0xe9e2d0]) : C.wall;
  C.wall = tone;
  const axis = kura && W < 7.5 && rng.chance(0.55) ? 'z' : 'x',
    rise = (axis === 'x' ? D : W) * rng.f(0.23, 0.29);
  const rest = zF - D + Z - 0.5;
  let back = null;
  if (rest > 6.8) {
    const d = Math.min(rest - 3, 7.5),
      w = clamp(b.w - 0.9 - (b.w > 6.5 ? 0.9 : 0), 3.6, 7);
    back = {
      x: s * (X - 0.45 - w / 2) * (b.w > 7 ? 1 : 0),
      z: -Z + 0.45 + d / 2,
      w,
      d,
      h: rng.f(4.4, 5.2),
      kura: rng.chance(0.6),
    };
  }
  return {
    C,
    sd,
    X,
    Z,
    s,
    pass,
    W,
    x,
    zF,
    D,
    g,
    u,
    axis,
    rise,
    back,
    kura,
    shop: rng.weighted(['lattice', 'open', 'noren'], [0.45, 0.25, 0.3]),
    norenC: rng.pick([0x4a5a94, 0x8f4a40, 0x5a7a66, 0xc98a3c, 0x6f5a7f]),
    udatsu: !kura && rng.chance(0.35),
    namako: rng.chance(0.6),
    sign: rng.i(0, 5),
    far: [
      [x, zF - D / 2, W, D, 0, g + u + rise * 0.45],
      ...(back ? [[back.x, back.z, back.w, back.d, 0, back.h + 0.8]] : []),
    ],
  };
};
function drawMerchant(b, mb, lod, rng, P) {
  const { C, X, Z, s, W, D, g, u, x, zF, axis, rise } = P,
    f0 = lod > 1 ? G0 : 0,
    top = g + u,
    x0 = x - W / 2,
    x1 = x + W / 2,
    z0 = zF - D,
    q = { x0, x1, z0, z1: zF },
    S = new Site().add(x0 - 0.3, z0 - 0.5, x1 + 0.3, Z);
  if (P.back) S.add(P.back.x - P.back.w / 2 - 0.4, -Z, P.back.x + P.back.w / 2 + 0.4, P.back.z + P.back.d / 2 + 0.9);
  lotLife(b, mb, lod, {
    open: 'mix',
    kind: 'stone',
    hex: 0xd3d1c8,
    front: { kind: 'steps', fix: true, x0: x - 1, x1: x + 1, maxDepth: 2.6 },
    yards: [{ x0: -X, z0: -Z, x1: X, z1: z0, kind: 'gravel', hex: 0xddd8c8 }],
    rim: false,
  });
  const pat = P.kura ? M.WIN_SMALL : M.WOOD_LATTICE;
  if (lod) {
    mb.facadeBox(
      x0,
      z0,
      x1,
      zF,
      f0,
      g,
      { f: M.WOOD_LATTICE, b: M.PLASTER, l: M.PLASTER, r: M.PLASTER },
      2,
      g - f0,
      mixHex(C.wall, C.wood, 0.35),
    );
    mb.facadeBox(x0, z0, x1, zF, g, top, { f: pat, b: M.WIN_SMALL, l: M.PLASTER, r: M.PLASTER }, 2.2, u, C.wall);
    farRoof(
      mb,
      {
        x,
        z: zF - D / 2,
        y: top - 0.15,
        a: W / 2 + 0.3,
        b: D / 2 + 0.55,
        type: 'gable',
        axis,
        rise: rise + 0.3,
        hex: C.roof,
        ridge: C.ridge,
        gable: C.wall,
        rh: 0.25,
      },
      lod,
    );
  } else {
    gableRoof(
      mb,
      x0,
      z0,
      x1,
      zF,
      top,
      rise,
      {
        axis,
        over: 0.34,
        verge: axis === 'x' ? [x0 + X, X - x1].map((m) => Math.max(0.02, Math.min(0.34, m - 0.16))) : undefined,
        th: 0.17,
        hex: C.roof,
        gable: C.wall,
        ornament: true,
        rafters: true,
      },
      lod,
    );
    mb.use(C.wall, M.PLASTER).box(x0, 0, z0, x1, top, zF, 'xXzZ');
  }
  const po = Math.min(0.95, Math.max(0.6, Math.min(Z - P.sd - zF + 0.55, Z - zF)));
  /* stays in the lot: sometimes a garden wall stands right in front */ pent(
    mb,
    x0 + 0.06,
    x1 - 0.06,
    g - 0.25,
    zF,
    po,
    0.42,
    C,
    lod,
  );
  if (lod < 2 && P.back) kuraBox(mb, P, C, lod);
  else if (P.back) kuraBox(mb, P, C, lod);
  if (lod) return;
  const lin = 2.35,
    n = Math.max(2, Math.round(W / 1.9)),
    dI = P.s > 0 ? n - 1 : 0,
    c = (i) => lerp(x0 + 0.1, x1 - 0.1, i / n);
  mb.use(C.wood, M.PLAIN);
  for (let i = 0; i <= n; i++) mb.cbox(clamp(c(i), x0 + 0.09, x1 - 0.09), 0, zF + 0.07, 0.17, g - 0.42, 0.14, 'xXZ');
  mb.box(x0, lin, zF, x1, lin + 0.2, zF + 0.1, 'xXyYZ').box(x0, 0, zF, x1, 0.16, zF + 0.1, 'xXYZ');
  for (let i = 0; i < n; i++) {
    const a = c(i) + 0.15,
      e = c(i + 1) - 0.15,
      m = (a + e) / 2;
    if (i === dI) {
      door(mb, m, 0.16, zF, Math.min(e - a - 0.16, 1.5), 2.02, { kind: 'lattice', hex: C.wood, frame: C.wood }, lod);
      noren(mb, a + 0.05, e - 0.05, lin - 0.04, zF + 0.24, { hex: P.norenC, h: 0.7 }, lod);
    } else if (P.shop === 'open' && i === (dI ? dI - 1 : 1)) {
      mb.use(0xf0dca8, M.EMISSIVE, 20).quad(
        [a, 0.16, zF + 0.03],
        [e, 0.16, zF + 0.03],
        [e, lin, zF + 0.03],
        [a, lin, zF + 0.03],
      );
      mb.use(C.deck, M.WOOD).box(a, 0.16, zF, e, 0.6, zF + 0.62, 'xXYZ');
      for (let k = 0; k < 6; k++)
        mb.use(rng.pick([0xd98b66, 0xe8cf9e, 0x7fb08a, 0xb5d0e0, 0xc9655a]), M.PLAIN).cbox(
          a + 0.18 + ((k % 3) * (e - a - 0.36)) / 2,
          0.6,
          zF + (k > 2 ? 0.44 : 0.18),
          0.24,
          k > 2 ? 0.16 : 0.32,
          0.16,
          'xXzZY',
        );
      mb.use(C.wood, M.PLAIN).box(a, 1.45, zF, e, 1.5, zF + 0.24, 'yYZ');
    } else lattice(mb, a, e, 0.62, lin - 0.1, zF, C.wood, 0.12, 0x6b6f78, i % 2 === 0);
  }
  // upper front: slits in the plaster, lattices or the heavy shutters of a storehouse; the gable front gets one window
  const uy = g + 0.42,
    uh = Math.min(u - 0.75, 1.25);
  if (P.kura) {
    const k = Math.max(1, Math.round(W / 2.8));
    for (let i = 0; i < k; i++) {
      const m = lerp(x0, x1, (i + 0.5) / k);
      mb.use(mixHex(C.wall, 0x59606e, 0.25), M.PLASTER).box(
        m - 0.62,
        uy - 0.14,
        zF,
        m + 0.62,
        uy + uh + 0.14,
        zF + 0.1,
        'xXyYZ',
      );
      mb.use(0x59606e, M.PLAIN).box(m - 0.42, uy, zF + 0.12, m + 0.42, uy + uh, zF + 0.12, 'Z');
      mb.use(0xb9c4cc);
      for (const t of [-0.2, 0, 0.2]) mb.cbox(m + t, uy, zF + 0.14, 0.05, uh, 0.05, 'xXZ');
      mb.use(C.wall, M.PLASTER);
      for (const e of [1, -1])
        if (W / k > 2.1)
          at(mb, m + e * 0.62, uy - 0.05, zF + 0.1, -e * 0.35, () =>
            mb.box(e > 0 ? 0 : -0.42, 0, 0, e > 0 ? 0.42 : 0, uh + 0.1, 0.13, 'xXyYzZ'),
          );
    }
  } else if (u < 2.2) {
    const k = Math.max(1, Math.round(W / 2.6));
    for (let i = 0; i < k; i++) {
      const a = lerp(x0, x1, i / k) + 0.4,
        e = lerp(x0, x1, (i + 1) / k) - 0.4;
      mb.use(0x59606e, M.PLAIN).quad(
        [a, uy, zF + 0.03],
        [e, uy, zF + 0.03],
        [e, uy + uh, zF + 0.03],
        [a, uy + uh, zF + 0.03],
      );
      mb.use(C.wall, M.PLAIN);
      const m = Math.max(3, Math.round((e - a) / 0.22));
      for (let j = 0; j <= m; j++) mb.cbox(lerp(a, e, j / m), uy - 0.04, zF + 0.05, 0.1, uh + 0.08, 0.1, 'xXYyZ');
    }
  } else {
    const k = Math.max(1, Math.round(W / 2.4));
    for (let i = 0; i < k; i++) {
      const a = lerp(x0, x1, i / k) + 0.35,
        e = lerp(x0, x1, (i + 1) / k) - 0.35;
      if (i % 2 || k < 3) lattice(mb, a, e, uy, uy + uh, zF, C.wood, 0.16, 0x6b6f78, true);
      else
        windowGeo(mb, (a + e) / 2, uy, zF, Math.min(e - a, 1.6), uh, { kind: 'sliding', hex: C.wood, sill: true }, lod);
    }
  }
  if (P.udatsu && axis === 'x')
    for (const e of [x0 + 0.14, x1 - 0.14]) {
      mb.use(C.wall, M.PLASTER).box(e - 0.12, g + 0.24, zF, e + 0.12, top - 0.4, zF + 0.5, 'xXyYZ');
    }
  mb.use(
    P.kura && P.namako ? 0x6f7d92 : mixHex(C.wood, 0xffffff, 0.12),
    P.kura && P.namako ? M.TILE_SMALL : M.WOOD,
  ).box(x0 - 0.035, 0, z0, x1 + 0.035, P.namako ? 1.5 : 2.3, zF - 0.01, 'xXY');
  if (P.sign < 4) {
    const w = Math.min(2.3, W * 0.5),
      zF = P.zF + (P.kura ? 0.4 : 0);
    mb.use(C.wood, M.WOOD).box(
      x - w / 2 - 0.07,
      g + 0.22,
      zF + 0.16,
      x + w / 2 + 0.07,
      g + 0.22 + w / 4 + 0.14,
      zF + 0.24,
      'xXyYzZ',
    );
    mb.sign('h', 80 + ((b.seed >> 3) % 16), x, g + 0.29 + w / 8, zF + 0.27, w, w / 4);
  }
  lantern(
    mb,
    clamp(c(dI) + (dI ? -0.12 : 2.02), x0 + 0.4, x1 - 0.4),
    g - 0.34,
    zF + 0.55,
    0.17,
    { hex: 0xf2e6c8 },
    lod,
  );
  for (let i = 0; i < 3; i++) {
    const px = x0 + 0.4 + i * 0.42 + (dI ? 0 : W * 0.55);
    if (px < x1 - 0.4 && rng.chance(0.7)) planterPot(mb, px, 0, zF + 0.36, 0.14, rng, lod);
  }
  if (P.pass) {
    const a = s > 0 ? x1 + 0.02 : -X + 0.06,
      e = s > 0 ? X - 0.06 : x0 - 0.02,
      w = e - a;
    if (w > 0.9)
      at(mb, (a + e) / 2, 0, zF - 0.35, 0, () => {
        mb.use(C.wood, M.PLAIN);
        for (const k of [1, -1]) mb.cbox(k * (w / 2 - 0.09), 0, 0, 0.14, 2.25, 0.16, 'xXzZ');
        mb.use(C.roof, M.ROOF_TILE).box(-w / 2, 2.25, -0.3, w / 2, 2.4, 0.3, 'xXyYzZ');
        mb.use(C.deck, M.WOOD).box(-w / 2 + 0.17, 0.06, -0.03, w / 2 - 0.17, 2.1, 0.03, 'xXyYzZ');
      });
  }
  onSide(mb, q, 'b', (L) => {
    const k = Math.max(1, Math.round(L / 3));
    for (let i = 0; i < k; i++) {
      const m = ((i + 0.5) * L) / k;
      windowGeo(mb, m, g + 0.7, 0, 1.4, Math.min(1.1, u - 0.9), { kind: 'sliding', hex: C.wood }, lod);
      if (i) windowGeo(mb, m, 0.5, 0, 1.6, 1.7, { kind: 'grid', hex: C.wood, sill: false }, lod);
      else door(mb, m, 0.1, 0, 1.4, 2.05, { kind: 'lattice', hex: C.wood, frame: C.wood }, lod);
    }
  });
  court(b, mb, lod, rng, S, [-X + 0.35, P.back ? P.back.z + P.back.d / 2 + 0.9 : -Z + 0.35, X - 0.35, z0 - 0.5]);
  const fi = b.seed & 1 ? 0.13 : 0.36;
  fence(
    mb,
    [
      [X - fi, z0 - 0.2],
      [X - fi, -Z + fi],
      [-X + fi, -Z + fi],
      [-X + fi, z0 - 0.2],
    ],
    0,
    { kind: b.seed & 1 ? 'wood' : 'plaster', h: 1.7, hex: b.seed & 1 ? 0xa07a56 : 0xf2ece0, cap: C.roof, piers: false },
    lod,
  );
}
/** Small storehouse with thick plaster walls (or a plain back house). */
function kuraBox(mb, P, C, lod) {
  const k = P.back,
    a = k.w / 2,
    c = k.d / 2,
    h = k.h,
    col = k.kura ? 0xf6f2e8 : C.wall,
    axis = k.w > k.d ? 'x' : 'z',
    r = Math.min(k.w, k.d) * 0.3;
  at(mb, k.x, 0, k.z, 0, () => {
    if (lod) {
      mb.use(col, M.PLASTER).box(-a, lod > 1 ? G0 : 0, -c, a, h, c, 'xXzZ');
      farRoof(
        mb,
        {
          y: h - 0.12,
          a: a + 0.25,
          b: c + 0.25,
          type: 'gable',
          axis,
          rise: r + 0.2,
          hex: C.roof,
          ridge: C.ridge,
          gable: col,
          rh: 0.2,
        },
        lod,
      );
      return;
    }
    mb.use(col, M.PLASTER).box(-a, 0, -c, a, h, c, 'xXzZ');
    gableRoof(mb, -a, -c, a, c, h, r, { axis, over: 0.3, th: 0.2, hex: C.roof, gable: col, ornament: true }, lod);
    if (k.kura) {
      mb.use(0x6f7d92, M.TILE_SMALL).box(-a - 0.04, 0, -c - 0.04, a + 0.04, 1.3, c + 0.04);
      mb.use(0xf8f6f0, M.PLASTER).box(-a - 0.09, 1.3, -c - 0.09, a + 0.09, 1.42, c + 0.09, 'xXyYzZ');
      mb.use(col).box(-0.95, 0, c + 0.04, 0.95, 2.45, c + 0.16, 'xXYZ');
      mb.use(0x7d5f4a, M.WOOD).box(-0.62, 0.12, c + 0.16, 0.62, 2.1, c + 0.2, 'xXyYZ');
      mb.use(0x59606e, M.PLAIN).box(-0.4, h - 1.3, c, 0.4, h - 0.6, c + 0.06, 'xXyYZ');
      mb.use(col, M.PLASTER).box(-0.62, h - 0.6, c, 0.62, h - 0.46, c + 0.3, 'xXyYZ');
    } else {
      door(mb, a * 0.35, 0.1, c, 1.3, 2.05, { kind: 'lattice', hex: C.wood, frame: C.wood }, lod);
      for (const y of [0.9, h - 1.5])
        windowGeo(mb, -a * 0.45, y, c, Math.min(1.5, a * 0.8), 1.05, { kind: 'sliding', hex: C.wood }, lod);
      acUnit(mb, -a * 0.45, 0.02, c, { foot: true }, lod);
    }
  });
}
/** Little garden court: moss, stones, lantern, basin, a trained tree. */
function court(b, mb, lod, rng, S, [x0, z0, x1, z1]) {
  if (x1 - x0 < 1.2 || z1 - z0 < 1.2) return;
  const cx = (x0 + x1) / 2,
    cz = (z0 + z1) / 2,
    q = sub(rng),
    big = (x1 - x0) * (z1 - z0) > 30;
  if (S.take(lerp(x0, x1, 0.75), cz, 0.9)) lamp(mb, lerp(x0, x1, 0.75), cz, 0.75, lod);
  if (S.take(lerp(x0, x1, 0.25), cz, 1.3)) {
    if (big) cloudPine(mb, lerp(x0, x1, 0.25), 0, cz, 3.2, q, lod);
    else yardTree(mb, lerp(x0, x1, 0.25), 0, cz, 3, { kind: q.pick(['round', 'pine', 'sakura']) }, q, lod);
  }
  if (S.take(cx, z0 + 0.7, 0.9)) {
    if (!lod) {
      mb.use(STONE, M.STONE).cyl(cx, 0, z0 + 0.7, 0.32, 0.5, 8);
      mb.use(WATER, M.WATER_STILL).cyl(cx, 0.4, z0 + 0.7, 0.23, 0.125, 8);
    }
  }
  shrubs(
    mb,
    S,
    rng,
    Math.round(clamp(((x1 - x0) * (z1 - z0)) / 6, 2, 9)),
    [x0 + 0.3, z0 + 0.3, x1 - 0.3, z1 - 0.3],
    lod,
  );
}

/** Samurai residence: long gate house (or roofed gate) on the street, white walls, entrance hall, veranda house, storehouse, garden with pond. */
const planSamurai = (b, rng) => {
  const C = oldTown(rng),
    sd = stepDepth(b, 3.6),
    X = b.w / 2,
    Z = b.d / 2,
    s = rng.sign(),
    long = b.w > 17 && b.d > 24 && rng.chance(0.75),
    nd = long ? 3.6 : 0,
    zW = Z - sd - (long ? nd + 0.7 : 1.1),
    gx = s * b.w * rng.f(0.05, 0.16),
    hw = clamp(b.w * rng.f(0.5, 0.62), 7.5, 24),
    hd = clamp(b.d * 0.3, 5.6, 11),
    over = 1.15;
  let hx = clamp(gx, -X + hw / 2 + 2.2, X - hw / 2 - 2.2);
  const hz = clamp(
      -Z + 1.8 + hd / 2 + rng.f(0.1, 0.5) * Math.max(0, zW + Z - hd - 9),
      -Z + 2 + hd / 2,
      zW - hd / 2 - 4.6,
    ),
    wing = b.w - hw > 11.6 ? { w: clamp(b.w - hw - 7.5, 4, 8), d: clamp(b.d * 0.3, 6, 12) } : null;
  C.wall = rng.pick([0xf6f2e8, 0xf4eedf]);
  if (wing) {
    wing.x = -s * (X - 1.9 - wing.w / 2);
    wing.z = clamp(hz + rng.f(-2, 2), -Z + 1.8 + wing.d / 2, zW - wing.d / 2 - 3);
    const lim = X - wing.w - 3.9 - hw / 2 - 1.2;
    hx = clamp(hx, s > 0 ? -lim : -X + hw / 2 + 2.2, s > 0 ? X - hw / 2 - 2.2 : lim);
  }
  const k = b.w > 22 && b.d > 30 ? { x: s * (X - 3.6), z: -Z + 4.4, w: 4.6, d: 5.6, h: 4.8, kura: true } : null;
  return {
    C,
    sd,
    X,
    Z,
    s,
    long,
    nd,
    zW,
    gx,
    hw,
    hd,
    over,
    hx,
    hz,
    wing,
    back: k && k.z + 4 < hz - hd / 2 - 1.4 ? k : null,
    gable: rng.pick(['irimoya', 'irimoya', 'hip']),
    far: [
      [hx, hz, hw + 1, hd + 1, 0, 4.7],
      ...(long ? [[0, Z - sd - 0.5 - nd / 2, b.w - 1, nd, 0, 4]] : []),
      ...(wing ? [[wing.x, wing.z, wing.w, wing.d, 0, 3.8]] : []),
    ],
  };
};
function drawSamurai(b, mb, lod, rng, P) {
  const { C, X, Z, s, sd, long, nd, zW, gx, hw, hd, hx, hz } = P,
    gw = 2.6,
    S = new Site()
      .add(hx - hw / 2 - 1.5, hz - hd / 2 - 1.5, hx + hw / 2 + 1.5, hz + hd / 2 + 2.2)
      .add(gx - 1.4, hz, gx + 1.4, Z),
    px = clamp(gx, hx - hw / 2 + 1.8, hx + hw / 2 - 1.8);
  if (P.wing)
    S.add(
      P.wing.x - P.wing.w / 2 - 0.9,
      P.wing.z - P.wing.d / 2 - 0.9,
      P.wing.x + P.wing.w / 2 + 0.9,
      P.wing.z + P.wing.d / 2 + 0.9,
    );
  if (P.back) S.add(P.back.x - 3, P.back.z - 3.4, P.back.x + 3, P.back.z + 4);
  S.add(-X, zW - 0.3, X, Z);
  lotLife(b, mb, lod, {
    open: 'mix',
    kind: 'gravel',
    hex: 0xddd8c8,
    front: { kind: 'steps', fix: true, x0: gx - gw / 2 - 0.1, x1: gx + gw / 2 + 0.1, maxDepth: 3.6 },
    yards: [
      { x0: -X, z0: -Z, x1: X, z1: hz, kind: 'grass', hex: 0xa6cf80 },
      ...(P.wing
        ? []
        : [{ x0: s > 0 ? -X : gx + 2.5, z0: hz, x1: s > 0 ? gx - 2.5 : X, z1: zW, kind: 'grass', hex: 0xa6cf80 }]),
      { x0: Math.min(gx, px) - 1, z0: hz, x1: Math.max(gx, px) + 1, z1: hz + hd / 2 + 3.4, kind: 'stone' },
      { x0: gx - 1, z0: hz + hd / 2 + 1, x1: gx + 1, z1: Z, kind: 'stone' },
    ],
    wallMat: M.TATAMI_STONE,
    rim: false,
  });
  const wo = { hex: 0xf6f2e8, h: 1.75, tile: C.roof, ribs: 0 },
    e = 0.5;
  if (long)
    wall(
      mb,
      [
        [-X + e, zW],
        [-X + e, -Z + e],
        [X - e, -Z + e],
        [X - e, zW],
      ],
      wo,
      lod,
    );
  else {
    const a = gx - gw / 2 - 0.5,
      c = gx + gw / 2 + 0.5,
      zz = Z - 0.55;
    if (lod)
      wall(
        mb,
        [
          [a, zz],
          [-X + e, zz],
          [-X + e, -Z + e],
          [X - e, -Z + e],
          [X - e, zz],
          [c, zz],
        ],
        wo,
        lod,
      );
    else
      wall(
        mb,
        [
          [a, zW],
          [a, zz],
          [-X + e, zz],
          [-X + e, -Z + e],
          [X - e, -Z + e],
          [X - e, zz],
          [c, zz],
          [c, zW],
        ],
        { ...wo, ribs: 1 },
        lod,
      );
    at(mb, gx, 0, zW - 0.4, 0, () => roofGate(mb, { w: gw, h: 2.6 }, C, lod));
  }
  if (long) {
    const z1 = Z - sd - 0.55,
      z0 = z1 - nd,
      xa = -X + 0.65,
      xb = X - 0.65,
      zc = (z0 + z1) / 2,
      h = 3.1,
      f0 = lod > 1 ? G0 : 0;
    if (lod)
      farRoof(
        mb,
        {
          z: zc,
          y: h - 0.15,
          a: (xb - xa) / 2 + 0.2,
          b: nd / 2 + 0.45,
          type: 'gable',
          rise: 1.35,
          hex: C.roof,
          ridge: C.ridge,
          gable: C.wall,
          rh: 0.25,
        },
        lod,
      );
    else
      gableRoof(mb, xa, z0, xb, z1, h, 1.15, { over: 0.42, th: 0.17, hex: C.roof, gable: C.wall, ornament: true }, lod);
    for (const [a, c] of [
      [xa, gx - gw / 2 - 0.2],
      [gx + gw / 2 + 0.2, xb],
    ]) {
      mb.use(C.wall, M.PLASTER).box(a, f0, z0, c, h, z1, 'xXzZ');
      if (lod) continue;
      mb.use(0x6f7d92, M.TILE_SMALL).box(a - 0.03, 0.35, z1, c + 0.03, 1.35, z1 + 0.04, 'xXZ');
      mb.use(STONE, M.STONE).box(a - 0.07, 0, z0 - 0.07, c + 0.07, 0.35, z1 + 0.1);
      mb.use(0xf8f6f0, M.PLAIN).box(a - 0.06, 1.35, z1, c + 0.06, 1.44, z1 + 0.09, 'xXyYZ');
      const n = Math.max(1, Math.floor((c - a) / 3.4));
      for (let i = 0; i < n; i++) {
        const m = lerp(a, c, (i + 0.5) / n);
        lattice(mb, m - 0.65, m + 0.65, 1.75, 2.5, z1, C.wood, 0.17, 0x6b6f78, i % 2 === 0);
        at(mb, m, 0, z0, PI, () => windowGeo(mb, 0, 1.0, 0, 1.3, 1.1, { kind: 'sliding', hex: C.wood }, lod));
      }
    }
    mb.use(C.wood, M.PLAIN).box(gx - gw / 2 - 0.2, 2.55, z0, gx + gw / 2 + 0.2, h, z1, 'yzZ');
    if (!lod) {
      for (const k of [1, -1]) {
        mb.cbox(gx + k * (gw / 2 + 0.03), 0, z1 + 0.02, 0.34, 2.55, 0.34, 'xXzZ');
        at(mb, gx + k * (gw / 2 - 0.14), 0, z1 - 0.3, k * 1.45, () => {
          mb.use(C.door, M.WOOD).box(k > 0 ? -1.2 : 0, 0.08, -0.05, k > 0 ? 0 : 1.2, 2.45, 0.05, 'xXyYzZ');
        });
        mb.use(C.wood, M.PLAIN);
      }
      lantern(mb, gx, 2.45, z1 + 0.3, 0.2, { hex: 0xf2e6c8 }, lod);
    }
  }
  at(mb, hx, 0, hz, 0, () =>
    hall(
      mb,
      {
        w: hw,
        d: hd,
        h: 2.73,
        base: 0.5,
        ov: 0.9,
        over: P.over,
        rise: (Math.min(hw, hd) / 2 + P.over) * 0.55,
        sw: 1.8,
        porch: null,
        type: P.gable,
        bays: 'plain',
        fine: false,
        lift: 0.08,
        rail: false,
      },
      { ...C, orn: null },
      lod,
    ),
  );
  if (P.wing) at3(mb, P.wing, 0, () => kuri(mb, P.wing, C, rng, lod));
  if (P.back) kuraBox(mb, P, C, lod);
  const y0 = hz + hd / 2 + 2.4,
    y1 = zW - 0.6,
    side = -s;
  if (y1 - y0 > 3.6 && X - Math.abs(gx) > 6) {
    const x = side * (X - Math.min(4.6, (X - Math.abs(gx)) / 2)),
      z = (y0 + y1) / 2,
      r = Math.min(2.4, (y1 - y0) / 2 - 0.7);
    if (S.free(x - r - 1, z - r, x + r + 1, z + r)) {
      pond(mb, S, rng, x, z, r * 1.25, r * 0.8, lod);
      if (S.take(x + r + 1.4, z, 1)) lamp(mb, x + r + 1.4, z, 0.95, lod);
    }
  }
  for (const [u, v] of [
    [side * (X - 3), y1 - 1.2],
    [s * (X - 2.6), y1 - 1.4],
  ])
    if (S.take(u, v, 2.6)) {
      cloudPine(mb, u, 0, v, 4, sub(rng), lod);
      break;
    }
  if (S.take(s * (X - 2.2), y0 + 0.5, 1.8)) {
    const x = s * (X - 2.2),
      z = y0 + 0.5;
    if (!lod) {
      mb.use(STONE, M.STONE);
      lathe(
        mb,
        x,
        z,
        [
          [0.62, 0],
          [0.62, 0.7],
          [0.48, 0.7],
          [0.48, 0.35],
          [0, 0.35],
        ],
        9,
      );
      mini(mb, { x, z, y: 2.1, a: 0.95, b: 0.8, rise: 0.45, hex: C.roof, soffit: C.soffit, rw: 0.2, rh: 0.15 }, lod);
      mb.use(C.wood, M.PLAIN);
      for (const k of [1, -1]) mb.cbox(x + k * 0.72, 0, z, 0.12, 1.96, 0.12, 'xXzZ');
    }
  }
  grove(
    mb,
    S,
    rng,
    Math.round(clamp((b.w * b.d) / 150, 2, 9)),
    [-X + 1.8, -Z + 1.8, X - 1.8, zW - 1.4],
    ['tree_pine', 'tree_sakura', 'tree_round_s', 'tree_pine', 'tree_bamboo'],
    [0.45, 0.75],
    lod,
    2,
    1,
  );
  shrubs(mb, S, rng, Math.round(clamp((b.w * b.d) / 45, 5, 20)), [-X + 1, -Z + 1, X - 1, zW - 0.6], lod);
}

/** Tea house in a garden: brushwood fence, stepping stones, waiting bench, hut with a thatched or shingled roof, round window. */
const planTea = (b, rng) => {
  const C = oldTown(rng),
    sd = stepDepth(b, 3),
    X = b.w / 2,
    Z = b.d / 2,
    s = rng.sign(),
    thatch = rng.chance(0.6),
    w = clamp(b.w * 0.55, 4, 8.5),
    d = clamp(b.d * 0.27, 3.6, 6.5);
  C.roof = vary(rng, thatch ? rng.pick([0xb59a72, 0xa88d68]) : C.roof, 0.03);
  C.mat = thatch ? M.ROOF_SHINGLE : M.ROOF_TILE;
  C.ribs = false;
  C.ridge = thatch ? 0x8f7a5c : C.ridge;
  C.wall = rng.pick([0xe9d3a8, 0xe3c4a0, 0xf4eedf, 0xd9c3a0]);
  C.t = 0.13;
  const over = Math.min(0.95, (b.w - w) / 2 - 0.35),
    x = -s * Math.max(0, X - w / 2 - over - 0.5) * rng.f(0.5, 1),
    z = -Z + 0.9 + over + d / 2 + rng.f(0, 0.25) * Math.max(0, b.d - d - 12);
  return {
    C,
    sd,
    X,
    Z,
    s,
    thatch,
    w,
    d,
    over,
    x,
    z,
    gx: s * rng.f(0, 0.2) * b.w,
    cafe: rng.chance(0.55),
    fence: rng.pick(['bamboo', 'bamboo', 'hedge', 'wood']),
    far: [[x, z, w + 0.8, d + 0.8, 0, 4.4]],
  };
};
function drawTea(b, mb, lod, rng, P) {
  const { C, X, Z, s, w, d, x, z, gx, sd, over } = P,
    S = new Site().add(x - w / 2 - 1.2, z - d / 2 - 1.2, x + w / 2 + 1.2, z + d / 2 + 1.6),
    zG = Z - sd - 0.25;
  S.add(gx - 0.9, zG - 1.2, gx + 0.9, Z);
  lotLife(b, mb, lod, {
    open: 'mix',
    kind: 'grass',
    hex: 0x9dc878,
    front: { kind: 'steps', fix: true, x0: gx - 0.8, x1: gx + 0.8, maxDepth: 3 },
    yards: [
      { x0: gx - 0.8, z0: zG - 0.8, x1: gx + 0.8, z1: Z, kind: 'stone' },
      ...(P.cafe
        ? [
            {
              x0: s > 0 ? Math.min(gx + 1.2, X - 3.2) : -X,
              z0: z + d / 2 + 1.4,
              x1: s > 0 ? X : Math.max(gx - 1.2, -X + 3.2),
              z1: Z - sd - 1.6,
              kind: 'gravel',
              hex: 0xe6dfcd,
            },
          ]
        : []),
    ],
  });
  fence(
    mb,
    [
      [-X + 0.3, Z - 0.25],
      [X - 0.3, Z - 0.25],
      [X - 0.3, -Z + 0.3],
      [-X + 0.3, -Z + 0.3],
    ],
    0,
    { kind: P.fence, h: 1.55, closed: true, gates: [[gx - 0.85 + X - 0.3, gx + 0.85 + X - 0.3]], piers: false },
    lod,
  );
  if (sd === 0)
    at(mb, gx, 0, Z - 1.0, 0, () =>
      roofGate(mb, { w: 1.4, h: 2.05, open: 1.4, rear: false }, { ...C, door: C.deck }, lod),
    );
  const base = 0.45,
    h = 2.35,
    A = w / 2 + over,
    B = d / 2 + over,
    Bm = Math.min(A, B),
    rise = Bm * (P.thatch ? 0.95 : 0.6),
    top = base + h,
    yE = eaveY(top, rise, Bm, over, P.thatch ? 0.42 : 0.25);
  at(mb, x, 0, z, 0, () => {
    roof(
      mb,
      {
        y: yE,
        a: A,
        b: B,
        axis: B > A ? 'z' : 'x',
        type: 'irimoya',
        inset: Math.max(Bm * 0.62, over + 0.4),
        rise,
        over,
        lift: 0.05,
        th: P.thatch ? 0.42 : 0.25,
        hex: C.roof,
        mat: C.mat,
        ridge: C.ridge,
        soffit: C.soffit,
        gable: C.wall,
        board: C.board,
        fascia: P.thatch ? mixHex(C.roof, 0x6b5346, 0.2) : C.board,
        lattice: false,
        rib: P.thatch ? 0 : 1.1,
        rafter: 0.7,
        rafterHex: C.wood,
        flat: true,
        orn: null,
        rw: 0.55,
        rh: 0.5,
        hipW: 0.24,
        hipH: 0.2,
      },
      lod,
    );
    body(
      mb,
      { x0: -w / 2, x1: w / 2, z0: -d / 2, z1: d / 2 },
      base,
      top,
      C,
      {
        f: (i, n) => (i < n - 1 ? 'shoji' : null),
        l: (i) => (i ? 'shoji' : null),
        r: () => null,
        b: (i) => (i % 2 ? 'renji' : null),
      },
      { step: 1.8 },
      lod,
    );
    if (lod) return;
    mb.use(0xb9b0a0, M.STONE).box(-w / 2 - 0.1, 0, -d / 2 - 0.1, w / 2 + 0.1, base, d / 2 + 0.1);
    mb.use(C.deck, M.WOOD).box(-w / 2, base - 0.12, d / 2 + 0.1, w * 0.18, base, d / 2 + 0.85, 'xXyYZ');
    for (const k of [-w / 2 + 0.15, w * 0.18 - 0.15]) mb.cbox(k, 0, d / 2 + 0.7, 0.1, base - 0.12, 0.1, 'xXzZ');
    const cx = w / 2 - w / Math.max(1, Math.round(w / 1.8) | 1) / 2;
    mb.push()
      .translate(cx, base + 1.42, d / 2)
      .rotateX(PI / 2);
    const r = Math.min(0.45, w * 0.09);
    mb.use(C.wood, M.PLAIN).cyl(0, 0, 0, r + 0.08, 0.06, 14);
    mb.use(PAPER, M.EMISSIVE, 0).cyl(0, 0.06, 0, r, 0.03, 14);
    mb.pop();
    mb.use(C.wood, M.PLAIN);
    mb.cbox(cx, base + 1.42 - r, d / 2 + 0.11, 0.035, r * 2, 0.03, 'xXyYZ').cbox(
      cx,
      base + 1.405,
      d / 2 + 0.105,
      r * 2,
      0.035,
      0.03,
      'xXyYZ',
    );
  });
  stepStones(mb, [gx, zG - 1.6], [x + w * 0.1, z + d / 2 + 1.35], rng, lod);
  {
    const n = 6;
    for (let i = 0; i <= n; i++)
      S.add(
        lerp(gx, x + w * 0.1, i / n) - 0.6,
        lerp(zG - 1.6, z + d / 2 + 1.3, i / n) - 0.6,
        lerp(gx, x + w * 0.1, i / n) + 0.6,
        lerp(zG - 1.6, z + d / 2 + 1.3, i / n) + 0.6,
      );
  }
  if (P.cafe)
    for (let i = 0; i < 3; i++) {
      const px = s * (X - 1.9),
        pz = Z - sd - 2.9 - i * 3;
      if (pz > z + d / 2 + 2.2 && S.take(px, pz, 2.6)) {
        parasol(mb, px, 0, pz, i, { r: 1.25 }, lod);
      }
    }
  if (S.take(-s * (X - 1.2), z + d / 2 + 2.4, 1.1)) lamp(mb, -s * (X - 1.2), z + d / 2 + 2.4, 0.9, lod);
  {
    const px = -s * (X - 1.6),
      pz = (Z - sd + z + d / 2) / 2;
    if (S.take(px, pz, 1.4)) {
      if (!lod) {
        mb.use(STONE, M.STONE).cyl(px, 0, pz, 0.36, 0.45, 8);
        mb.use(WATER, M.WATER_STILL).cyl(px, 0.36, pz, 0.26, 0.115, 8);
        mb.use(0xb9bf72, M.PLAIN)
          .beam([px + 0.65, 0, pz - 0.2], [px + 0.65, 0.95, pz - 0.2], 0.07)
          .beam([px + 0.65, 0.85, pz - 0.2], [px + 0.12, 0.72, pz - 0.02], 0.05);
        rock(mb, px - 0.5, 0, pz + 0.4, 0.3, 0.4, sub(rng), lod);
      } else rng.next();
    }
  }
  grove(
    mb,
    S,
    rng,
    Math.round(clamp((b.w * b.d) / 60, 2, 9)),
    [-X + 1.1, -Z + 1.1, X - 1.1, Z - sd - 1.4],
    ['tree_bamboo', 'tree_pine', 'tree_round_s', 'tree_sakura', 'tree_bamboo'],
    [0.45, 0.7],
    lod,
    1.5,
    1,
  );
  shrubs(mb, S, rng, Math.round(clamp((b.w * b.d) / 22, 4, 18)), [-X + 0.8, -Z + 0.8, X - 0.8, Z - sd - 0.8], lod);
}

/** Clan hall of the southern type: grey brick, recessed porch with granite columns, raised fire gables, court, rear hall with altar. */
const planClan = (b, rng) => {
  const roof = vary(rng, rng.pick([0x5f7f78, 0x66788f, 0x6a7a72, 0x7a6a62]), 0.05),
    brick = vary(rng, rng.pick([0xb4bfc6, 0xa9b5bd, 0xc3c4be, 0xd3a58a]), 0.04),
    C = {
      roof,
      mat: M.ROOF_TILE,
      ridge: vary(rng, rng.pick([0x5f9a84, 0xc98a5a, 0x7f93a8, 0xb5614c]), 0.05),
      wall: brick,
      wood: rng.pick([0x8f4a40, 0x7d5f4a]),
      soffit: 0xd9c09a,
      board: 0xe9e2d2,
      door: 0x9a4038,
      orn: null,
    },
    sd = stepDepth(b, 3),
    X = b.w / 2,
    Z = b.d / 2,
    W = Math.min(b.w - 0.7, 19),
    alley = b.w - 0.7 - W,
    x = alley > 1.5 ? (rng.sign() * alley) / 2 : 0,
    zF = Z - sd - clamp(b.d * 0.06, 1.1, 2.6),
    D = zF + Z - 0.45,
    hf = clamp(D * 0.24, 4.6, 7.5),
    hr = clamp(D * 0.34, 5, 10.5),
    three = D > 34,
    ga = rng.pick(['ear', 'step', 'ear', 'step', 'plain']);
  return {
    C,
    sd,
    X,
    Z,
    W,
    x,
    zF,
    D,
    hf,
    hr,
    three,
    ga,
    name: rng.pick(['福', '云', '海']),
    h: rng.f(4.1, 4.7),
    wash: rng.pick([0xf4ede0, 0xe9d3a8]),
    far: [
      [x, zF - hf / 2, W, hf, 0, 6.4],
      [x, zF - D + hr / 2, W, hr, 0, 6.8],
      [x, zF - D / 2, W, D - hf - hr + 0.2, 0, 3],
    ],
  };
};
/** Raised gable wall in the plane x = const, thickness t, over a roof from z0 to z1 with eave y and rise. */
function fireGable(mb, x, z0, z1, y, rise, kind, t, C, lod) {
  if (lod > 1) kind = 'plain';
  const zc = (z0 + z1) / 2,
    hw = (z1 - z0) / 2,
    over = 0.55,
    g = lod > 1 ? G0 : 0,
    O = [[-hw, y + 0.25]];
  if (kind === 'ear') {
    O.push([-hw * 0.72, y + rise * 0.42]);
    for (const a of [0, 0.2, 0.4, 0.6, 0.8, 1]) {
      const q = PI * (1 - a);
      O.push([Math.cos(q) * hw * 0.5, y + rise * 0.55 + Math.sin(q) * (rise * 0.45 + over + 0.35)]);
    }
    O.push([hw * 0.72, y + rise * 0.42]);
  } else if (kind === 'step') {
    for (const [a, c] of [
      [0.66, 0.36],
      [0.33, 0.7],
    ])
      O.push([-hw * a, y + rise * (c - 0.36) + 0.25 + (c > 0.5 ? 0.1 : 0)], [-hw * a, y + rise * c + over]);
    O.push(
      [hw * 0.33, y + rise * 0.7 + over],
      [hw * 0.33, y + rise * 0.34 + 0.35],
      [hw * 0.66, y + rise * 0.34 + 0.35],
      [hw * 0.66, y + 0.25],
    );
    O.splice(
      1,
      4,
      [-hw * 0.66, y + 0.25],
      [-hw * 0.66, y + rise * 0.34 + 0.35],
      [-hw * 0.33, y + rise * 0.34 + 0.35],
      [-hw * 0.33, y + rise * 0.7 + over],
    );
    const top = y + rise + over + 0.1;
    for (const q of O) if (Math.abs(q[1] - (y + rise * 0.7 + over)) < 1e-6) q[1] = top;
  } else O.push([0, y + rise + over]);
  O.push([hw, y + 0.25]);
  for (const e of lod > 1 ? [Math.sign(x)] : [1, -1]) {
    mb.use(C.wall, M.BRICK);
    const X = x + (e * t) / 2,
      P = (a, q) => [X, q, zc + a];
    for (let i = 0; i < O.length - 1; i++) {
      const [a, c] = [O[i], O[i + 1]];
      if (c[0] - a[0] < 1e-6) continue;
      const q = [P(a[0], g), P(c[0], g), P(c[0], c[1]), P(a[0], a[1])];
      if (e < 0) mb.quad(...q);
      else mb.quad(q[1], q[0], q[3], q[2]);
    }
  }
  for (const e of [1, -1]) mb.box(x - t / 2, g, zc + e * hw, x + t / 2, y + 0.25, zc + e * hw, e > 0 ? 'Z' : 'z');
  if (lod > 1) return;
  mb.use(C.ridge, M.PLAIN);
  if (kind === 'step') {
    for (let i = 0; i < O.length - 1; i++) {
      const [a, c] = [O[i], O[i + 1]];
      if (c[0] - a[0] > 1e-6) {
        const l = i && O[i - 1][1] < a[1] ? 0.12 : -0.005,
          m = O[i + 2] && O[i + 2][1] < c[1] ? 0.12 : -0.005;
        mb.box(x - t / 2 - 0.12, a[1], zc + a[0] - l, x + t / 2 + 0.12, a[1] + 0.17, zc + c[0] + m);
      } else {
        mb.use(C.wall, M.BRICK).box(
          x - t / 2,
          Math.min(a[1], c[1]),
          zc + a[0],
          x + t / 2,
          Math.max(a[1], c[1]),
          zc + a[0],
          c[1] > a[1] ? 'z' : 'Z',
        );
        mb.use(C.ridge, M.PLAIN);
      }
    }
    return;
  }
  sweep(
    mb,
    O.map(([a, q]) => [x, q, zc + a]),
    lod
      ? [
          [-t / 2 - 0.05, 0],
          [-t / 2 - 0.05, 0.1],
          [t / 2 + 0.05, 0.1],
          [t / 2 + 0.05, 0],
        ]
      : [
          [-t / 2 - 0.12, 0],
          [-t / 2 - 0.12, 0.12],
          [0, 0.24],
          [t / 2 + 0.12, 0.12],
          [t / 2 + 0.12, 0],
          [-t / 2 - 0.12, 0],
        ],
    { caps: C.ridge },
  );
}
function drawClan(b, mb, lod, rng, P) {
  const { C, X, Z, W, x, zF, D, hf, hr, h, sd } = P,
    t = 0.36,
    f0 = lod > 1 ? G0 : 0,
    a = W / 2,
    zb = zF - D,
    S = new Site().add(x - a - 0.1, zb, x + a + 0.1, zF + 1),
    pw = clamp(W * 0.42, 2.8, 7),
    rec = 1.5,
    base = 0.4;
  lotLife(b, mb, lod, {
    open: 'mix',
    kind: 'stone',
    hex: 0xcfcfc8,
    front: { kind: 'steps', fix: true, x0: x - 1.6, x1: x + 1.6, maxDepth: 3 },
    rim: false,
  });
  const H = [
    [zF - hf, zF, h, hf * 0.3],
    ...(P.three ? [[zb + hr + (D - hf - hr) / 2 - 2.9, zb + hr + (D - hf - hr) / 2 + 2.9, h + 0.2, 1.8]] : []),
    [zb, zb + hr, h + 0.5, hr * 0.27],
  ];
  at(mb, x, 0, 0, 0, () => {
    H.forEach(([z0, z1, y, rise], i) => {
      const zc = (z0 + z1) / 2,
        hw = (z1 - z0) / 2;
      for (const e of [1, -1]) fireGable(mb, e * (a - t / 2), z0, z1, y, rise, P.ga, t, C, lod);
      const u = a - t; // roof between the gables, eaves over front and back
      const o = 0.5,
        k = rise / hw,
        yo = y - o * k;
      mb.use(C.roof, C.mat);
      for (const e of [1, -1]) {
        const q = [
          [-u, yo, zc + e * (hw + o)],
          [u, yo, zc + e * (hw + o)],
          [u, y + rise, zc],
          [-u, y + rise, zc],
        ];
        e > 0 ? mb.quad(...q) : mb.quad(q[1], q[0], q[3], q[2]);
      }
      if (lod < 2) {
        mb.use(C.ridge, M.PLAIN);
        if (lod) mb.box(-u, y + rise - 0.1, zc - 0.14, u, y + rise + 0.5, zc + 0.14, 'YzZ');
        else {
          mb.box(-u, y + rise - 0.15, zc - 0.13, u, y + rise + 0.32, zc + 0.13, 'YzZ');
          mb.use(mixHex(C.ridge, 0xffffff, 0.35));
          const n = Math.max(3, Math.round(u / 0.9));
          for (let j = 0; j < n; j++)
            mb.cbox(lerp(-u + 0.6, u - 0.6, j / (n - 1)), y + rise + 0.05, zc, 0.5, 0.17, 0.32, 'xXyYzZ');
          mb.use(C.ridge);
          for (const e of [1, -1])
            mb.beam([e * (u - 0.9), y + rise + 0.36, zc], [e * (u - 0.1), y + rise + 0.95, zc], 0.18, 0.2);
        }
      }
      if (!lod) {
        mb.use(C.board, M.PLAIN);
        for (const e of [1, -1]) {
          const zz = zc + e * (hw + o),
            q = [
              [-u, yo - 0.12, zz],
              [u, yo - 0.12, zz],
              [u, yo, zz],
              [-u, yo, zz],
            ];
          e > 0 ? mb.quad(...q) : mb.quad(q[1], q[0], q[3], q[2]);
          const r = [
            [-u, yo - 0.12 + o * k, zc + e * hw],
            [u, yo - 0.12 + o * k, zc + e * hw],
            [u, yo - 0.12, zz],
            [-u, yo - 0.12, zz],
          ];
          e > 0 ? mb.quad(...r) : mb.quad(r[1], r[0], r[3], r[2]);
        }
      }
      const front = i === 0,
        zw = front ? z1 - rec : z1,
        u2 = u;
      mb.use(front ? C.wall : P.wash, front ? M.BRICK : M.PLASTER);
      if (lod > 1) mb.box(-u2, f0, z0, u2, y, z1, 'zZ');
      else if (front) {
        mb.box(-u2, f0, z0, -pw / 2, y, z1, 'zZX')
          .box(pw / 2, f0, z0, u2, y, z1, 'zZx')
          .box(-pw / 2, f0, z0, pw / 2, y, zw, 'zZ');
        if (lod < 2) mb.use(C.soffit, M.PLAIN).box(-pw / 2, y - 0.02, zw, pw / 2, y - 0.02, z1, 'y');
      } else mb.box(-u2, f0, z0, u2, y, z1, 'zZ');
      if (lod) return;
      if (front) {
        mb.use(GRANITE, M.STONE)
          .box(-pw / 2, 0, zw, pw / 2, base, z1, 'Z')
          .box(-pw / 2, base, zw, pw / 2, base, z1, 'Y');
        for (const e of [1, -1]) {
          mb.use(GRANITE, M.STONE).box(e > 0 ? pw / 2 : -u, 0, z1, e > 0 ? u : -pw / 2, 0.9, z1 + 0.06, 'xXYZ');
          mb.use(GRANITE, M.STONE)
            .cbox(e * (pw / 2 - 0.45), base, z1 - 0.3, 0.26, y - base - 0.02, 0.26, 'xXzZ')
            .cbox(e * (pw / 2 - 0.45), base, z1 - 0.3, 0.46, 0.3, 0.46, 'xXzZY');
          const wx = (e * (pw / 2 + u)) / 2;
          if (u - pw / 2 > 1.5)
            at(mb, wx, 0, z1, 0, () => {
              lattice(mb, -0.45, 0.45, 1.7, 2.7, 0, 0x5f9a84, 0.18, 0x59606e, true);
            });
          mb.use(GRANITE).cyl(e * 1.35, base, zw + 0.35, 0.16, 0.35, 8);
          mb.push()
            .translate(e * 1.35, base + 0.72, zw + 0.24)
            .rotateX(PI / 2)
            .cyl(0, 0, 0, 0.38, 0.22, 12, { capBottom: true })
            .pop();
        }
        mb.use(C.wood, M.PLAIN).box(-pw / 2 + 0.05, y - 0.62, z1 - 0.38, pw / 2 - 0.05, y - 0.36, z1 - 0.2, 'yYzZ');
        mb.use(GRANITE, M.STONE).box(-1.15, base, zw, 1.15, 3.0, zw + 0.07, 'xXYZ');
        mb.push().translate(0, 0, zw + 0.07);
        bay(mb, 'door', -0.9, 0.9, base + 0.05, 2.75, { ...C, wood: C.door });
        mb.pop();
        plaque(mb, 0, 3.4, zw + 0.12, 1.9, 0.62, '海云福', {}, lod);
        for (const e of [1, -1]) glowLamp(mb, e * (pw / 2 - 0.95), y - 0.66, z1 - 0.29, 0xe5482f, 0.24, 0.55);
        steps(mb, -pw / 2 + 0.3, pw / 2 - 0.3, z1, z1 + 0.6, base, 0, {}, lod);
      } else {
        const n = Math.max(3, Math.round((2 * u) / 2.6) | 1);
        at(mb, -u, 0, z1, 0, () => {
          mb.use(C.wood, M.PLAIN);
          for (let j = 0; j <= n; j++)
            mb.cbox(clamp((j * 2 * u) / n, 0.12, 2 * u - 0.12), 0, 0.08, 0.2, y - 0.1, 0.16, 'xXZ');
          mb.box(0, 2.62, 0, 2 * u, 2.8, 0.1, 'yYZ');
          for (let j = 0; j < n; j++)
            bay(mb, 'shoji', (j * 2 * u) / n + 0.24, ((j + 1) * 2 * u) / n - 0.24, 0.1, 2.62, { ...C, wood: C.door });
        });
      }
    });
    // side walls and galleries of the courts
    for (let i = 0; i < H.length - 1; i++) {
      const z1 = H[i][0],
        z0 = H[i + 1][1],
        L = z1 - z0;
      if (L < 0.5) continue;
      for (const e of [1, -1]) {
        mb.use(C.wall, M.BRICK).box(e > 0 ? a - t : -a, f0, z0, e > 0 ? a : -a + t, 3.2, z1, 'xX');
        const w = Math.min(2.2, a * 0.42),
          xi = e * (a - t),
          xo = e * (a - t - w);
        mb.use(C.roof, C.mat);
        const q = [
          [xo, 2.75, z0 + 0.52],
          [xo, 2.75, z1 - 0.52],
          [xi, 3.3, z1 - 0.52],
          [xi, 3.3, z0 + 0.52],
        ];
        if (L > 2.4 && lod < 2) {
          e > 0 ? mb.quad(...q) : mb.quad(q[1], q[0], q[3], q[2]);
          if (!lod) {
            const r = q.map((p) => [p[0], p[1] - 0.12, p[2]]);
            mb.use(C.soffit, M.PLAIN);
            e > 0 ? mb.quad(r[1], r[0], r[3], r[2]) : mb.quad(...r);
            mb.box(xo, 2.63, z0 + 0.52, xo, 2.75, z1 - 0.52, e > 0 ? 'x' : 'X');
            mb.use(C.wood);
            const n = Math.max(1, Math.round(L / 2.6));
            for (let j = 0; j <= n; j++)
              mb.cbox(xo + e * 0.15, 0, lerp(z0 + 0.7, z1 - 0.7, j / n), 0.16, 2.66, 0.16, 'xXzZ');
          }
        }
        mb.use(C.ridge, M.PLAIN).box(
          e > 0 ? a - t - 0.05 : -a - 0.05,
          3.2,
          z0,
          e > 0 ? a + 0.05 : -a + t + 0.05,
          3.34,
          z1,
          lod > 1 ? 'Y' : 'xXyY',
        );
      }
      if (L > 4) {
        burner(mb, 0, (z0 + z1) / 2, lod);
        if (a > 4.6) for (const e of [1, -1]) planterPot(mb, e * a * 0.3, 0, (z0 + z1) / 2, 0.32, rng, lod);
      }
    }
  });
  if (b.w - W > 2.4) {
    const e = x > 0 ? -1 : 1,
      u = b.w - 0.7 - W,
      cx = e * (X - 0.35 - u / 2);
    fence(
      mb,
      e > 0
        ? [
            [x + a + 0.1, zF - 0.6],
            [X - 0.25, zF - 0.6],
            [X - 0.25, -Z + 0.25],
          ]
        : [
            [-X + 0.25, -Z + 0.25],
            [-X + 0.25, zF - 0.6],
            [x - a - 0.1, zF - 0.6],
          ],
      0,
      { kind: 'brick', h: 1.7, hex: C.wall, piers: false },
      lod,
    );
    grove(
      mb,
      S,
      rng,
      Math.round(D / 7),
      [cx - u / 2 + 1, -Z + 1.5, cx + u / 2 - 1, zF - 1.8],
      ['tree_bamboo', 'tree_round_s', 'tree_camphor'],
      [0.5, 0.75],
      lod,
      1.6,
      1,
    );
    shrubs(mb, S, rng, Math.round(D / 3), [cx - u / 2 + 0.4, -Z + 0.8, cx + u / 2 - 0.4, zF - 1.2], lod);
  }
}

/** Wayside shrine or jizo hall between the houses, with bench, well pump and a tree. */
const planWayside = (b, rng) => {
  const k = rng.pick(['inari', 'jizo', 'jizo', 'shrine']),
    C = palette(rng, k === 'inari' ? 'inari' : k === 'jizo' ? 'zen' : 'shrine'),
    sd = stepDepth(b, 2.4),
    X = b.w / 2,
    Z = b.d / 2,
    w = clamp(b.w * 0.42, 2, 3.8),
    d = w * 0.85,
    z = Math.max(
      -Z + 1.6 + d / 2,
      Math.min(Z - sd - d / 2 - 4.4, lerp(-Z + 1.6 + d / 2, Z - sd - 4.4 - d / 2, rng.f(0, 0.6))),
    );
  return {
    C,
    k,
    sd,
    X,
    Z,
    w,
    d,
    z,
    x: b.w > 7.5 ? rng.f(-0.4, 0.4) * (X - w / 2 - 1.3) : 0,
    s: rng.sign(),
    fence: rng.pick(['bamboo', 'block', 'wood', 'hedge']),
    far: [[0, z, w + 1, d + 1, 0, 3.6]],
  };
};
function drawWayside(b, mb, lod, rng, P) {
  const { C, X, Z, w, d, z, x, s, sd, k } = P,
    zF = Z - sd - 0.5,
    S = new Site().add(x - w / 2 - 0.8, z - d / 2 - 0.8, x + w / 2 + 0.8, z + d / 2 + 1.7).add(x - 0.8, z, x + 0.8, Z);
  lotLife(b, mb, lod, {
    open: 'mix',
    kind: 'gravel',
    hex: 0xddd6c6,
    front: { kind: 'steps', fix: true, x0: x - 0.8, x1: x + 0.8, maxDepth: 2.4 },
    yards: [
      { x0: x - 0.75, z0: z, x1: x + 0.75, z1: Z, kind: 'stone' },
      { x0: -X, z0: -Z, x1: X, z1: z - d / 2 - 0.4, kind: 'grass' },
    ],
    rim: false,
  });
  fence(
    mb,
    [
      [X - 0.2, zF - 0.3],
      [X - 0.2, -Z + 0.2],
      [-X + 0.2, -Z + 0.2],
      [-X + 0.2, zF - 0.3],
    ],
    0,
    { kind: P.fence, h: 1.4, piers: false },
    lod,
  );
  at(mb, x, 0, z, 0, () =>
    hall(
      mb,
      {
        w,
        d,
        h: 2.2,
        base: k === 'jizo' ? 0.35 : 0.7,
        ov: 0.4,
        over: 0.7,
        sw: Math.min(1.3, w * 0.6),
        deck: k !== 'jizo',
        porch: null,
        rail: false,
        type: w > 2.8 ? 'irimoya' : 'gable',
        inset: 1.2,
        bays: k === 'jizo' ? 'plain' : k === 'inari' ? 'boards' : 'shrine',
        fine: false,
        lift: 0.18,
        name: null,
        step: 1.5,
      },
      { ...C, ribs: false },
      lod,
    ),
  );
  if (k !== 'jizo') {
    const tw = Math.min(2.2, b.w * 0.36),
      n = k === 'inari' ? clamp(Math.floor((zF - z - d / 2 - 2.2) / 0.9), 1, 6) : 1;
    for (let i = 0; i < (lod > 1 ? 1 : n); i++)
      gateRed(
        mb,
        x,
        zF - 0.25 - i * 0.9,
        tw,
        tw * 1.1 + 0.6,
        k === 'inari' ? {} : { torii: 0xcfd2cc, cap: 0xc3c7c2 },
        lod,
      );
    S.add(x - tw / 2 - 0.5, zF - 0.6 - n * 0.9, x + tw / 2 + 0.5, Z);
    for (const e of [1, -1])
      if (S.take(x + e * (w / 2 + 0.2), z + d / 2 + 2.25, 0.9))
        beast(mb, x + e * (w / 2 + 0.2), z + d / 2 + 2.25, -e * 0.3, 0.62, k === 'inari' ? 'fox' : 'dog', lod);
  } else {
    for (let i = 0; i < 6; i++) {
      const u = x + s * (w / 2 + 1.35 + (i % 3) * 0.6),
        v = z + 0.5 + (i > 2 ? 0.7 : 0);
      if (Math.abs(u) < X - 0.6 && S.take(u, v, 0.5)) jizo(mb, u, v, 0.85, lod);
    }
  }
  flags(
    mb,
    x + s * 1.15,
    z + d / 2 + 2.1,
    x + s * 1.15,
    zF - 1.6,
    zF - z - d / 2 > 4.5 ? 3 : 1,
    k === 'jizo' ? 0xf2e6c8 : k === 'inari' ? 0xd9483a : 0x5f7fae,
    PI / 2,
    lod,
  );
  S.add(x + s * 1.15 - 0.55, z + d / 2 + 1.5, x + s * 1.15 + 0.55, zF - 1.2);
  for (const v of [zF - 1.4, zF - 3])
    if (S.take(-s * (X - 1.0), v, 1.1, 1.9)) {
      prop(mb, 'bench', -s * (X - 0.95), 0, v, (s * PI) / 2, 1);
      break;
    }
  if (S.take(s * (X - 0.8), zF - 0.9, 0.9)) lamp(mb, s * (X - 0.8), zF - 0.9, 0.8, lod);
  for (const [u, v] of [
    [-s * (X - 1.5), z],
    [s * (X - 1.5), z - d / 2],
    [-s * (X - 1.4), (z + zF) / 2],
    [0, -Z + 1],
  ])
    if (S.take(u, v, 1.7, 1.4)) {
      tree(mb, k === 'jizo' ? 'tree_sakura' : 'tree_camphor', u, v, 0.55, v, lod);
      break;
    }
  if (S.take(s * (X - 1.2), (z + zF) / 2, 1.3, 2) && b.w > 6.5)
    ema(mb, s * (X - 1.1), (z + zF) / 2, (-s * PI) / 2, rng, C, lod, 1.5);
  shrubs(mb, S, rng, Math.round(clamp((b.w * b.d) / 20, 3, 10)), [-X + 0.6, -Z + 0.6, X - 0.6, zF - 0.8], lod);
}

export const archetypes = [
  A({
    id: 'temple_zen',
    zh: '禅寺',
    use: 'temple',
    zones: { HERITAGE: 1, OLDTOWN: 1, MIXED: 0.8, RES_LOW: 1, HILLSIDE: 1, FARM: 1 },
    w: [18, 70],
    d: [22, 90],
    plan: planZen(0.55),
    draw: drawZen,
  }),
  A({
    id: 'temple_pagoda',
    zh: '三重塔寺院',
    use: 'temple',
    zones: { HERITAGE: 1, OLDTOWN: 0.8, MIXED: 0.6, RES_LOW: 0.6, HILLSIDE: 1, FARM: 0.6 },
    w: [27, 70],
    d: [32, 90],
    floorH: 12,
    plan: planPagoda,
    draw: drawPagoda,
  }),
  A({
    id: 'temple_court',
    zh: '汉式丛林寺',
    use: 'temple',
    zones: { HERITAGE: 0.7, OLDTOWN: 0.6, MIXED: 0.7, RES_LOW: 0.4, HILLSIDE: 0.6, FARM: 0.4 },
    w: [20, 70],
    d: [28, 90],
    floorH: 9,
    plan: planCourt,
    draw: drawCourt,
  }),
  A({
    id: 'shrine_town',
    zh: '町内神社',
    use: 'shrine',
    zones: { HERITAGE: 1, OLDTOWN: 1, MIXED: 1, RES_LOW: 1, HILLSIDE: 0.7, FARM: 0.8 },
    w: [12, 60],
    d: [18, 80],
    floorH: 6,
    plan: planShrine('town'),
    draw: drawShrine,
  }),
  A({
    id: 'shrine_inari',
    zh: '稻荷社',
    use: 'shrine',
    zones: { HERITAGE: 0.7, OLDTOWN: 0.9, MIXED: 0.8, RES_LOW: 0.6, HILLSIDE: 0.7, FARM: 0.5 },
    w: [12, 44],
    d: [18, 70],
    floorH: 6,
    plan: planShrine('inari'),
    draw: drawShrine,
  }),
  A({
    id: 'shrine_grove',
    zh: '镇守之森神社',
    use: 'shrine',
    zones: { HERITAGE: 0.7, OLDTOWN: 0.3, MIXED: 0.3, RES_LOW: 0.6, HILLSIDE: 1, FARM: 1 },
    w: [18, 60],
    d: [24, 80],
    floorH: 6,
    plan: planShrine('grove'),
    draw: drawShrine,
  }),
  A({
    id: 'church_brick',
    zh: '砖砌小教堂',
    use: 'church',
    zones: { HERITAGE: 1, OLDTOWN: 1, MIXED: 1, RES_LOW: 0.8, HILLSIDE: 1, FARM: 0.4 },
    w: [14, 40],
    d: [20, 50],
    floorH: 11,
    plan: planChurch('brick'),
    draw: drawChurch,
  }),
  A({
    id: 'church_white',
    zh: '白色木造教堂',
    use: 'church',
    zones: { HERITAGE: 0.8, OLDTOWN: 0.7, MIXED: 0.7, RES_LOW: 1, HILLSIDE: 1, FARM: 1 },
    w: [14, 40],
    d: [20, 50],
    floorH: 9,
    plan: planChurch('white'),
    draw: drawChurch,
  }),
  A({
    id: 'church_modern',
    zh: '现代帐篷式教堂',
    use: 'church',
    zones: { HERITAGE: 0.2, OLDTOWN: 0.4, MIXED: 0.8, RES_LOW: 0.9, HILLSIDE: 0.6, FARM: 0.3 },
    w: [14, 40],
    d: [20, 50],
    floorH: 10,
    plan: planChurch('modern'),
    draw: drawChurch,
  }),
  A({
    id: 'cemetery_rows',
    zh: '石碑墓园',
    use: 'cemetery',
    zones: { HERITAGE: 1, OLDTOWN: 1, MIXED: 1, RES_LOW: 1, HILLSIDE: 0.8, FARM: 1 },
    w: [20, 110],
    d: [20, 90],
    floorH: 4,
    plan: planGraves(false),
    draw: drawGraves,
  }),
  A({
    id: 'cemetery_park',
    zh: '草地公墓',
    use: 'cemetery',
    zones: { HERITAGE: 0.3, OLDTOWN: 0.2, MIXED: 0.3, RES_LOW: 0.3, HILLSIDE: 0.6, FARM: 0.2 },
    w: [24, 110],
    d: [22, 90],
    floorH: 5,
    plan: planGraves(true),
    draw: drawGraves,
  }),
  A({
    id: 'temple_garden',
    zh: '枯山水庭园塔头',
    zones: { HERITAGE: 0.5, OLDTOWN: 0.05, HILLSIDE: 0.03, FARM: 0.02 },
    w: [18, 80],
    d: [22, 100],
    plan: (b, rng) => {
      const P = planZen(1)(b, rng);
      P.graves = false;
      return P;
    },
    draw: drawZen,
  }),
  A({
    id: 'heritage_merchant',
    zh: '格子町屋商家',
    zones: { HERITAGE: 1, OLDTOWN: 0.12, MIXED: 0.02 },
    w: [5, 14],
    d: [12, 32],
    floors: [2, 2],
    floorH: 3,
    plan: planMerchant(false),
    draw: drawMerchant,
  }),
  A({
    id: 'heritage_kura',
    zh: '土藏造店屋',
    zones: { HERITAGE: 0.6, OLDTOWN: 0.08, MIXED: 0.02 },
    w: [5, 16],
    d: [12, 32],
    floors: [2, 2],
    floorH: 3.2,
    plan: planMerchant(true),
    draw: drawMerchant,
  }),
  A({
    id: 'heritage_samurai',
    zh: '长屋门武家宅',
    zones: { HERITAGE: 0.7, OLDTOWN: 0.05, HILLSIDE: 0.04, FARM: 0.08, RES_LOW: 0.02 },
    w: [13, 80],
    d: [20, 100],
    floors: [1, 2],
    floorH: 4,
    plan: planSamurai,
    draw: drawSamurai,
  }),
  A({
    id: 'heritage_teahouse',
    zh: '露地茶室',
    zones: { HERITAGE: 0.45, OLDTOWN: 0.04, HILLSIDE: 0.06, RES_LOW: 0.01, FARM: 0.03 },
    w: [7.5, 26],
    d: [14, 40],
    floors: [1, 1],
    floorH: 4,
    plan: planTea,
    draw: drawTea,
  }),
  A({
    id: 'heritage_clanhall',
    zh: '宗祠',
    zones: { HERITAGE: 0.4, OLDTOWN: 0.08, MIXED: 0.03, HILLSIDE: 0.03, FARM: 0.06 },
    w: [8, 30],
    d: [17, 60],
    floors: [1, 2],
    floorH: 4.5,
    plan: planClan,
    draw: drawClan,
  }),
  A({
    id: 'heritage_wayside',
    zh: '路旁小祠',
    zones: { HERITAGE: 0.14, OLDTOWN: 0.05, MIXED: 0.02, RES_LOW: 0.012, HILLSIDE: 0.03, FARM: 0.05 },
    w: [4.6, 13],
    d: [9, 30],
    floors: [1, 1],
    floorH: 3.5,
    plan: planWayside,
    draw: drawWayside,
  }),
];
archetypes.forEach(fitHouse); // far boxes and the colours of the simpler levels follow the mesh
