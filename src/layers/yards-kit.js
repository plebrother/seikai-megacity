// Shared parts of the yards (yards-heavy.js, yards-city.js). A yard is built like an open lot of src/buildings: origin in the middle on the base plane, +z = gate side.
// All choices come from private random streams R(b, k), so the levels of detail agree. b.gate: middle of the gate along x.
import { M } from '../../core/matids.js';
import { LAYER } from '../../core/constants.js';
import { Rng, hashN } from '../../core/rng.js';
import { mixHex, shrub } from '../../core/plantkit.js';
import { lotBase, yards, fenceLot, gate, prop, CARS } from '../../core/buildkit.js';
export { prop, CARS, yards, mixHex, shrub, M };
export const TAU = Math.PI * 2,
  H90 = Math.PI / 2,
  MK = LAYER.MARKING,
  G2 = 0.3,
  WHITE = 0xf8f8f4,
  CW = 2.44,
  CH = 2.6,
  BOX = [
    0xc9543f, 0x3f78b5, 0x4f9a78, 0xe0a23c, 0x7a8fae, 0xd9dee2, 0x8f5a4c, 0x2f8f9f, 0xe0703c, 0x5b8fd0, 0xb8c4cc,
    0xa84a5a,
  ];
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v),
  lerp = (a, b, t) => a + (b - a) * t,
  R = (b, k) => new Rng(hashN(b.seed, k, 771));
/** Ground of a yard with foundation, fence and gate. o: kind | hex + mat, yards [{ x0, z0, x1, z1, kind }], fence { kind, h, hex }, sides, wide (gate), shut. Returns { x: middle of the gate, y: height to stand on }. */
export function base(b, mb, lod, o = {}) {
  const X = b.w / 2,
    Z = b.d / 2,
    wide = Math.min(o.wide ?? 6.5, b.w * 0.5),
    gx = clamp(b.gate ?? 0, -X + wide / 2 + 0.8, X - wide / 2 - 0.8),
    g = [gx - wide / 2, gx + wide / 2];
  if (lod > 1) {
    const L = (o.yards || []).filter((a) => (a.x1 - a.x0) * (a.z1 - a.z0) > Math.max(16, b.w * b.d * 0.05)).slice(0, 5),
      u = X - 0.3,
      v = Z - 0.3;
    mb.use(0xc2c8cc, M.CONCRETE).box(-u, -b.drop, -v, u, G2, v, 'xXzZ');
    yards(
      mb,
      -u,
      -v,
      u,
      v,
      G2,
      L.map((a) => ({
        ...a,
        x0: Math.max(a.x0, -u),
        x1: Math.min(a.x1, u),
        z0: Math.max(a.z0, -v),
        z1: Math.min(a.z1, v),
      })),
      { kind: o.kind, hex: o.hex, mat: o.mat },
    );
    return { x: gx, y: G2 };
  }
  const l = lotBase(b, mb, lod, {
    kind: o.kind,
    hex: o.hex,
    mat: o.mat,
    yards: o.yards,
    rim: false,
    front: { kind: o.foot ? 'auto' : 'ramp', x0: g[0], x1: g[1], maxDepth: o.foot ? 3 : 7 },
  });
  if (o.fence) {
    const f = fenceLot(
      mb,
      b,
      { h: 1.8, inset: 0.25, ...o.fence, sides: o.sides, gates: l.gates.length ? l.gates : [g] },
      lod,
    );
    if (o.shut !== undefined)
      for (const q of f || [])
        gate(
          mb,
          q,
          0,
          { kind: o.leaf ?? 'bars', h: Math.min(1.7, o.fence.h ?? 1.7), open: o.shut ? 0 : 0.95, hex: 0x8b99a8 },
          lod,
        );
  }
  return { x: gx, y: 0, depth: l.depth };
}
/**
 * Strips for goods between aisles: rows along x, D deep, a aisles wide, cut by the lane that comes from the gate. m = margin, front = free depth behind the gate.
 * Returns { rows: [{ x0, x1, z0, z1, i }], lane: [x0, x1] or null }.
 */
export function strips(b, D, a, { m = 1.4, front = b.d > 26 ? 7 : 1.4, lane = 6.5, gx = 0, pair = false } = {}) {
  const X = b.w / 2 - m,
    Z = b.d / 2 - m,
    rows = [],
    cut = b.w > 30 && Math.abs(gx) < X - 12 ? [gx - lane / 2, gx + lane / 2] : null;
  let z = -Z,
    i = 0;
  while (z + D <= Z + m - front + 0.01) {
    for (const [x0, x1] of cut
      ? [
          [-X, cut[0]],
          [cut[1], X],
        ]
      : [[-X, X]])
      if (x1 - x0 > 4) rows.push({ x0, x1, z0: z, z1: z + D, i });
    z += D + (pair && i % 2 === 0 ? 0.4 : a);
    i++;
  }
  return { rows, lane: cut };
}
/** Places along a strip: fn(x, k) for things L wide with a gap between them. */
export function along(q, L, gap, fn) {
  const n = Math.floor((q.x1 - q.x0 + gap) / (L + gap)),
    s = n > 1 ? (q.x1 - q.x0 - L) / (n - 1) : 0;
  for (let k = 0; k < n; k++) fn(n > 1 ? q.x0 + L / 2 + k * s : (q.x0 + q.x1) / 2, k);
  return n;
}
/** Stack of n containers, long side along x (or z when turned). */
export function boxes(mb, lod, x, z, L, n, col, y = 0, turn = false) {
  if (n < 1) return;
  const w = (turn ? CW : L) / 2,
    d = (turn ? L : CW) / 2,
    face = (y0, y1, hex) => {
      mb.facade(x - w, z + d, x + w, z + d, y0, y1, M.CONTAINER, turn ? CW : L, CH, hex);
      mb.facade(x + w, z - d, x - w, z - d, y0, y1, M.CONTAINER, turn ? CW : L, CH, hex);
      mb.facade(x + w, z + d, x + w, z - d, y0, y1, M.CONTAINER, turn ? L : CW, CH, hex);
      mb.facade(x - w, z - d, x - w, z + d, y0, y1, M.CONTAINER, turn ? L : CW, CH, hex);
    };
  if (lod) face(y, y + n * CH, col[0]);
  else for (let k = 0; k < n; k++) face(y + k * CH, y + (k + 1) * CH, col[k % col.length]);
  mb.use(mixHex(lod ? col[0] : col[(n - 1) % col.length], WHITE, 0.16), M.CORRUGATED).box(
    x - w,
    y + n * CH,
    z - d,
    x + w,
    y + n * CH,
    z + d,
    'Y',
  );
}
/** Car for the middle distance: body and cabin, 18 triangles. dir = +1 or -1 along z. */
const PAINT = [0xf4f2ea, 0xd9dee2, 0x6f7a8c, 0x5f8fd0, 0xe0644a, 0xf4f2ea, 0xb8c4cc, 0x7fb8a0];
export function car1(mb, x, z, dir, k, y = 0) {
  mb.use(PAINT[k % 8], M.PLAIN).box(x - 0.85, y + 0.25, z - 2.1, x + 0.85, y + 0.88, z + 2.1);
  mb.use(0x7f9cb8, M.PLAIN).box(
    x - 0.74,
    y + 0.88,
    z - 1.35 - dir * 0.25,
    x + 0.74,
    y + 1.42,
    z + 1.15 - dir * 0.25,
    'xXzZ',
  );
  mb.use(PAINT[k % 8], M.PLAIN).box(
    x - 0.74,
    y + 1.42,
    z - 1.35 - dir * 0.25,
    x + 0.74,
    y + 1.42,
    z + 1.15 - dir * 0.25,
    'Y',
  );
}
/** Simple hall or shed: walls, roof with a slope to the back, rolling door in front. */
export function shed(mb, lod, b, x0, z0, x1, z1, h, wall, roof, door = true) {
  const y = lod > 1 ? G2 : 0,
    H = h + 0.7;
  mb.use(wall, lod ? M.CORRUGATED : M.CORRUGATED);
  mb.quad([x0, y, z1], [x1, y, z1], [x1, H, z1], [x0, H, z1])
    .quad([x1, y, z0], [x0, y, z0], [x0, h, z0], [x1, h, z0])
    .quad([x1, y, z1], [x1, y, z0], [x1, h, z0], [x1, H, z1])
    .quad([x0, y, z0], [x0, y, z1], [x0, H, z1], [x0, h, z0]);
  const e = lod > 1 ? 0 : 0.3,
    s = (H - h) / (z1 - z0),
    Q = (x, z, u) => [x, h + (z - z0) * s + u, z];
  mb.use(roof, M.ROOF_METAL).quad(
    Q(x0 - e, z1 + e, 0.16),
    Q(x1 + e, z1 + e, 0.16),
    Q(x1 + e, z0 - e, 0.16),
    Q(x0 - e, z0 - e, 0.16),
  );
  if (lod > 1) return;
  mb.use(mixHex(roof, 0xffffff, 0.3), M.PLAIN);
  mb.quad(Q(x0 - e, z1 + e, -0.02), Q(x1 + e, z1 + e, -0.02), Q(x1 + e, z1 + e, 0.16), Q(x0 - e, z1 + e, 0.16))
    .quad(Q(x1 + e, z0 - e, -0.02), Q(x0 - e, z0 - e, -0.02), Q(x0 - e, z0 - e, 0.16), Q(x1 + e, z0 - e, 0.16))
    .quad(Q(x1 + e, z1 + e, -0.02), Q(x1 + e, z0 - e, -0.02), Q(x1 + e, z0 - e, 0.16), Q(x1 + e, z1 + e, 0.16))
    .quad(Q(x0 - e, z0 - e, -0.02), Q(x0 - e, z1 + e, -0.02), Q(x0 - e, z1 + e, 0.16), Q(x0 - e, z0 - e, 0.16));
  mb.quad(Q(x0 - e, z0 - e, -0.02), Q(x1 + e, z0 - e, -0.02), Q(x1 + e, z1 + e, -0.02), Q(x0 - e, z1 + e, -0.02));
  if (!door) return;
  const w = x1 - x0,
    n = Math.max(1, Math.floor(w / 6));
  for (let i = 0; i < n; i++) {
    const x = x0 + ((i + 0.5) * w) / n;
    mb.use(0xb9c6cf, M.CORRUGATED).box(x - 1.7, 0, z1, x + 1.7, Math.min(3.3, h - 0.4), z1 + 0.05, 'xXYZ');
  }
  if (lod) return;
  mb.use(0xfff0cc, M.EMISSIVE, 90).box(
    x0 + w / 2 - 0.4,
    Math.min(3.6, h - 0.1),
    z1,
    x0 + w / 2 + 0.4,
    Math.min(3.75, h + 0.05),
    z1 + 0.12,
    'xXyYZ',
  );
}
/** Heap of loose material: cone with a soft foot. */
export function heap(mb, lod, x, z, r, h, hex, mat = M.GRAVEL) {
  const y = lod > 1 ? G2 : 0,
    n = lod > 1 ? 5 : lod ? 7 : 14;
  mb.use(hex, mat);
  if (lod > 1) {
    mb.cyl(x, y, z, r * 0.9, h, n, { r1: r * 0.2 });
    return;
  }
  mb.cyl(x, y, z, r, h * 0.55, n, { r1: r * 0.52, cap: false });
  mb.cyl(x, y + h * 0.55, z, r * 0.52, h * 0.45, n, { r1: r * 0.1 });
}
/** Trees of the prop library; on lod 2 a low green body for the first ones. */
export function tree(b, mb, lod, id, x, z, s = 1) {
  if (lod < 2) {
    prop(mb, id, x, 0, z, (x * 7 + z * 3) % 6, s, Math.abs(Math.round(x * 3 + z * 5)) % 8);
    return;
  }
  const h = { tree_sakura: 6, tree_zelkova: 9, tree_ginkgo: 10, tree_camphor: 9 }[id] ?? 4.6;
  mb.use(id === 'tree_sakura' ? 0xf4b9cc : 0x78ba62, M.LEAVES).cyl(
    x,
    G2 + h * s * 0.2,
    z,
    h * s * 0.28,
    h * s * 0.7,
    4,
    { r1: h * s * 0.16 },
  );
}
/** Tufts of weeds. */
export function weeds(mb, r, x0, z0, x1, z1, n, hex = [0x7fbf63, 0x9cc86a, 0xb7c878, 0x6fae5c]) {
  for (let i = 0; i < n; i++) {
    const x = r.f(x0, x1),
      z = r.f(z0, z1),
      h = r.f(0.15, 0.55),
      a = r.f(0, 6);
    mb.use(r.pick(hex), M.LEAVES);
    for (let j = 0; j < 4; j++) {
      const t = a + j * 1.571,
        c = Math.cos(t),
        s = Math.sin(t),
        l = h * 0.45,
        w = 0.05 + h * 0.08,
        P = [x - s * w, 0, z + c * w],
        Q = [x + s * w, 0, z - c * w],
        O = [x + c * l, h, z + s * l];
      mb.tri(P, Q, O);
      mb.tri(Q, P, O);
    }
  }
}
/** Painted lines [x0, z0, x1, z1]; they must not overlap. */
export function paint(mb, lod, L, hex = WHITE, y = MK) {
  if (lod) return;
  mb.use(hex, M.PLAIN);
  for (const [a, b, c, d] of L) mb.box(a, y, b, c, y, d, 'Y');
}
/** Light masts at the ends of the lane. */
export function masts(b, mb, lod, gx, h = 1) {
  if (b.w * b.d < 900 || lod > 1) return;
  for (const [x, z] of b.w > 60
    ? [
        [-b.w / 2 + 0.9, 0],
        [b.w / 2 - 0.9, 0],
      ]
    : [[gx > 0 ? -b.w / 2 + 0.9 : b.w / 2 - 0.9, 0]])
    prop(mb, 'yd_mast', x, 0, z, x < 0 ? H90 : -H90, h);
}
export const arch = (id, zh, w, d, use, draw) => ({
  id: 'yard_' + id,
  zh,
  w,
  d,
  floors: [1, 1],
  floorH: 3,
  yard: use,
  zones: {},
  build(b, mb, lod) {
    mb.setSeed(b.seed & 255);
    draw(b, mb, lod);
  },
  far: () => ({ color: 0xc2c8cc, roof: 0xc2c8cc, fac: 0, boxes: [[0, 0, 4, 4, 0, 1]] }),
});
