// Places: squares and forecourts, hedges and low walls before public buildings, pipe racks, sidings and green belts of the works. Data: extras of gen/stages/79-streetscape.mjs.
import { M } from '../../core/matids.js';
import { lefts } from '../../core/ribbon.js';
import { hashN, hash01 } from '../../core/rng.js';
import { band, capAt, face, frameOf, part, pos, at, mix } from './roads.kit.js';
import { bar, beam, probe, sizeOf, GIVEN } from './streetscape-kit.js';

const list = (t, k) =>
    Array.isArray(t.meta[k]) ? t.meta[k].filter((o) => o && Number.isFinite(o.x + o.z) && t.inCell(o.x, o.z)) : [],
  { abs, max, min, round, floor, hypot } = Math;
const frame = (p) => {
  const n = p.length - 1,
    nrm = (a, b) => {
      const l = hypot(b[0] - a[0], b[2] - a[2]) || 1;
      return [(b[2] - a[2]) / l, -(b[0] - a[0]) / l, 1];
    };
  return frameOf(p, lefts(p, nrm(p[0], p[1]), nrm(p[n - 1], p[n])), 1, 0);
};
const SOLID = {
  park_fountain: [12, 12, 0.7],
  ss_clock_tower: [1, 1, 5],
  ss_sculpt_ring: [2.8, 2.8, 2],
  ss_sculpt_bird: [2.4, 2.4, 2],
  park_sculpt: [2.4, 1.5, 2],
  ss_tub_l: [2, 2, 0.6],
  ss_lamp_mall: [0.3, 0.3, 4],
  bench: [1.6, 0.6, 0.9],
  bench_stone: [1.9, 0.5, 0.5],
  planter_box: [2, 0.6, 0.7],
  map_board: [1.7, 0.3, 2],
  taxi_stand: [0.4, 0.4, 3],
};

export function places(K, lots) {
  const { t, lod, out, mb } = K;
  for (const o of list(t, 'ssplace')) {
    if (!Number.isFinite(o.y) || typeof o.k !== 'string') continue;
    if (K.blocked(o.x, o.z, o.y, 1.7, o.r || 0.5, false)) continue;
    const near = lots.filter((b) => abs(b[0] - o.x) < 60 && abs(b[1] - o.z) < 60),
      seed = o.s || 0;
    if (o.k === 'tree') {
      K.treeAt(GIVEN[o.t] || 'tree_zelkova', o.x, o.y, o.z, { seed, lots: near, least: 0.45 });
      continue;
    }
    if (o.t) K.treeAt(GIVEN[o.t] || 'tree_zelkova', o.x, o.y + 0.5, o.z, { seed, lots: near, least: 0.45 });
    if (lod === 2 || !sizeOf(o.k)) continue;
    K.emit(o.k, o.x, o.y, o.z, o.a || 0, 1, seed);
    if (o.k === 'ss_lamp_mall') K.lamp(o.x, o.y + 4.7, o.z);
    const s = SOLID[o.k];
    if (s && !lod) out.block({ x: o.x, z: o.z, yaw: o.a || 0, w: s[0], d: s[1], y0: o.y - 0.3, y1: o.y + s[2] });
    if (probe.on) probe.on.push({ k: 'place', id: o.k, x: o.x, y: o.y, z: o.z, r: o.r });
  }
  if (lod < 2)
    for (const o of list(t, 'sspave')) {
      if (o.y?.length !== 4) continue;
      const up = lod ? 0.035 : 0.022,
        C = [
          [-1, -1],
          [1, -1],
          [1, 1],
          [-1, 1],
        ].map(([a, b], i) => [
          o.x + (o.u * a * o.w) / 2 - (o.v * b * o.d) / 2,
          o.y[i] + up,
          o.z + (o.v * a * o.w) / 2 + (o.u * b * o.d) / 2,
        ]);
      mb.use(o.c, M.PAVING, 0).quad(C[3], C[2], C[1], C[0]);
      if (!lod)
        for (let i = 0; i < 4; i++) {
          const a = C[i],
            b = C[(i + 1) % 4],
            l = (p) => [p[0], p[1] - up - 0.04, p[2]];
          mb.quad(l(a), l(b), b, a);
        }
    }
  for (const o of list(t, 'sshedge')) {
    if (lod === 2 || !(o.p?.length > 1)) continue;
    const F = frame(o.p);
    if (F.S.length < 2) continue;
    if (o.k) {
      mb.use(0xe2ddd2, M.CONCRETE);
      bar(mb, F.S, 0.14, -0.14, -0.3, 0.6, { bottom: false });
      if (!lod) {
        mb.use(0xc9c5ba, M.STONE);
        bar(mb, F.S, 0.2, -0.2, 0.62, 0.7);
      }
    } else {
      const c = hashN(round(o.p[0][0]), 3) % 3;
      mb.use([0x6fb45c, 0x7fbf63, 0x5fa85a][c], M.LEAVES);
      bar(mb, F.S, 0.32, -0.32, -0.2, 0.85 + c * 0.014 /* two hedges that meet */, { bottom: false });
      if (!lod) {
        mb.use(0xd5d2c8, M.CONCRETE);
        for (const s of [1, -1])
          bar(mb, F.S, s > 0 ? 0.46 : -0.34, s > 0 ? 0.34 : -0.46, -0.3, 0.12, { bottom: false });
      }
    }
    if (!lod)
      for (let i = 1; i < o.p.length; i++) {
        const a = o.p[i - 1],
          b = o.p[i];
        out.block({
          x: (a[0] + b[0]) / 2,
          z: (a[2] + b[2]) / 2,
          yaw: Math.atan2(b[0] - a[0], b[2] - a[2]),
          w: 0.8,
          d: hypot(b[0] - a[0], b[2] - a[2]),
          y0: a[1] - 0.3,
          y1: a[1] + 0.8,
        });
      }
  }
  for (const o of list(t, 'sspipe')) if (o.p?.length > 1) rack(K, o);
  for (const o of list(t, 'sssiding')) if (o.a && o.b && lod < 2) siding(K, o);
}
/** Pipe rack on steel bents every 7 m: five lines below, three above, dropping into the ground at both ends. */
function rack(K, o) {
  const { mb, lod, out } = K,
    F = frame(o.p),
    S = F.S,
    STEEL = [0x8fa3b5, 0x6f9a96, 0xb3a184][(o.v || 0) % 3],
    C = [0xe9edf0, 0x7fb4d8, 0xf2c23c, 0xe5806a, 0x9fd0a8, 0xc3ccd4, 0xd9dee2, 0xf0a860],
    LOW = [
      [-1.0, 0.16],
      [-0.55, 0.11],
      [-0.1, 0.2],
      [0.45, 0.13],
      [0.95, 0.18],
    ],
    HIGH = [
      [-0.8, 0.24],
      [0, 0.13],
      [0.75, 0.2],
    ],
    y1 = 5.0,
    y2 = 6.3;
  if (lod === 2) {
    mb.use(0xc9d2d8);
    bar(mb, S, 1.1, -1.1, y1 + 0.2, y2 + 0.4);
    return;
  }
  const top = y2 + 0.16;
  for (const p of o.p) {
    const q = at(F, 0);
    void q;
    let b = null;
    for (const s of S) if (abs(s.x - p[0]) < 0.02 && abs(s.z - p[2]) < 0.02) b = s;
    if (!b) continue;
    mb.use(STEEL);
    for (const s of [1.3, -1.3]) {
      const P = pos(b, s);
      mb.push()
        .translate(...P)
        .rotateY(Math.atan2(b.vx, b.vz));
      mb.cbox(0, -0.4, 0, 0.2, top + 0.4, 0.2, 'xXYzZ');
      if (!lod) {
        mb.use(0xc9ced2, M.CONCRETE).cbox(0, -0.45, 0, 0.5, 0.65, 0.5, 'xXYzZ').use(STEEL);
        out.block({ x: P[0], z: P[2], yaw: 0, w: 0.5, d: 0.5, y0: P[1] - 0.3, y1: P[1] + 3 });
      }
      mb.pop();
      if (probe.on) probe.on.push({ k: 'pipe', x: P[0], y: P[1], z: P[2] });
    }
    for (const y of [y1, y2]) beam(mb, pos(b, 1.2, y), pos(b, -1.2, y), 0.16, 0.2, false);
  }
  const run = (d, r, y, i, ext) => {
    // the upper pipes reach a little farther out, so that they come down in front of the lower ones
    const S = F.S.slice(),
      far = (a, b) => {
        const l = hypot(a.x - b.x, a.z - b.z) || 1;
        return { ...a, x: a.x + ((a.x - b.x) / l) * ext, z: a.z + ((a.z - b.z) / l) * ext };
      };
    if (ext && o.e & 1) S[0] = far(F.S[0], F.S[1]);
    if (ext && o.e & 2) S[S.length - 1] = far(F.S[S.length - 1], F.S[S.length - 2]);
    const n = lod ? 4 : 8,
      c = mix(C[((o.v || 0) + i * 3) % 8], 0xffffff, 0.1);
    mb.use(c);
    const Y = y + 0.1 + r;
    for (let k = 1; k < S.length; k++) {
      const a = pos(S[k - 1], d, Y),
        b = pos(S[k], d, Y),
        dx = b[0] - a[0],
        dy = b[1] - a[1],
        dz = b[2] - a[2],
        L = hypot(dx, dy, dz) || 1,
        h = hypot(dx, dz) || 1,
        u = [dz / h, 0, -dx / h],
        w = [-(dx * dy) / (L * h), h / L, -(dz * dy) / (L * h)],
        N = (j) => {
          const t = (j / n) * 2 * Math.PI,
            e = Math.cos(t),
            f = Math.sin(t);
          return [u[0] * e + w[0] * f, w[1] * f, u[2] * e + w[2] * f];
        },
        base = mb.nv;
      for (let j = 0; j <= n; j++) {
        const q = N(j);
        mb.v(a[0] + q[0] * r, a[1] + q[1] * r, a[2] + q[2] * r, ...q, 0, j / n);
        mb.v(b[0] + q[0] * r, b[1] + q[1] * r, b[2] + q[2] * r, ...q, L, j / n);
        if (j) {
          const m = base + j * 2;
          mb.i3(m - 2, m, m + 1);
          mb.i3(m - 2, m + 1, m - 1);
        }
      }
    }
    for (const [bit, s] of [
      [1, S[0]],
      [2, S[S.length - 1]],
    ])
      if (o.e & bit) {
        const p = pos(s, d, 0);
        mb.cyl(p[0], p[1] - 0.4, p[2], r * 1.04, Y + r * 1.3 + 0.4, n);
      }
  };
  LOW.forEach(([d, r], i) => run(d, r, y1, i, 0));
  HIGH.forEach(([d, r], i) => run(d, r, y2, i + 5, 0.62));
}
/** A level siding: bed of ballast, sleepers, rails, a buffer stop at each end and a few wagons. */
function siding(K, o) {
  const { mb, lod, out } = K,
    y = o.y + 0.12,
    L = hypot(o.b[0] - o.a[0], o.b[1] - o.a[1]);
  if (!(L > 20) || !Number.isFinite(y)) return;
  const dx = (o.b[0] - o.a[0]) / L,
    dz = (o.b[1] - o.a[1]) / L,
    F = frame([
      [o.a[0], y, o.a[1]],
      [o.b[0], y, o.b[1]],
    ]),
    S = F.S,
    drop = y - (o.g ?? o.y) + 0.35,
    W = min(2.7, 1.45 + drop * 1.3),
    yaw = Math.atan2(dx, dz),
    P = (s, d = 0, h = 0) => [o.a[0] + dx * s + dz * d, y + h, o.a[1] + dz * s - dx * d];
  mb.use(0xc2bab0, M.GRAVEL);
  band(mb, S, 1.45, -1.45, 0);
  const a = S[0],
    b = S[S.length - 1];
  for (const s of [1, -1]) {
    const q = (e, d, h) => pos(e, d * s, h);
    if (s > 0) mb.quad(q(b, W, -drop), q(a, W, -drop), q(a, 1.45, 0), q(b, 1.45, 0));
    else mb.quad(q(a, W, -drop), q(b, W, -drop), q(b, 1.45, 0), q(a, 1.45, 0));
  }
  for (const [e, d] of [
    [a, -1],
    [b, 1],
  ]) {
    const l = pos(e, W, -drop),
      r = pos(e, -W, -drop),
      r1 = pos(e, -1.45, 0),
      l1 = pos(e, 1.45, 0);
    if (d < 0) mb.quad(l, r, r1, l1);
    else mb.quad(r, l, l1, r1);
  }
  mb.use(0xa58a78);
  for (const d of lod ? [0.565, -0.565] : [0.58, -0.58])
    bar(
      mb,
      S,
      d + (lod ? 0.07 : 0.035),
      d - (lod ? 0.07 : 0.035),
      /* never flush with the posts of the buffer */ lod ? 0.0 : 0.08,
      0.24,
      { bottom: false },
    );
  if (!lod) {
    mb.use(0xb59a7c, M.WOOD);
    const n = floor((L - 0.6) / 0.75);
    for (let i = 0; i <= n; i++) {
      mb.push()
        .translate(...P(0.3 + ((L - 0.6) * i) / n))
        .rotateY(yaw)
        .cbox(0, -0.06, 0, 2.1, 0.16, 0.24, 'xXzZY')
        .pop();
    }
  }
  const p0 = P(1.3, 0, 0.24),
    p1 = P(L - 1.3, 0, 0.24);
  K.emit('ss_buffer', ...p0, yaw);
  K.emit('ss_buffer', ...p1, yaw + Math.PI);
  if (probe.on) probe.on.push({ k: 'siding', x: p0[0], y, z: p0[2], x1: p1[0], z1: p1[2], W });
  const KIND = [
      ['train_hopper', 12.6],
      ['train_tank', 14.2],
      ['train_cont_a', 20.6],
      ['train_cont_c', 20.6],
    ],
    w0 = (o.v || 0) % 4;
  let s = 2.6 + hash01(o.v || 0, 3) * L * 0.2,
    i = 0;
  while (s < L - 3) {
    const r = hash01(o.v || 0, 10 + i),
      [id, len] = KIND[r < 0.75 ? w0 : (w0 + 1) % 4];
    if (s + len > L - 3 || i > 6) break;
    const q = P(s + len / 2, 0, 0.24);
    if (!K.blocked(q[0], q[2], q[1], 4.2, 2, false)) {
      K.emit(id, ...q, yaw, 1, o.v & 255);
      if (!lod) out.block({ x: q[0], z: q[2], yaw, w: 2.9, d: len - 0.6, y0: y - 0.4, y1: y + 4 });
    }
    s += len;
    i++;
    if (hash01(o.v || 0, 30 + i) < 0.25) s += 9;
  }
}
void part;
void capAt;
void face;
void max;
