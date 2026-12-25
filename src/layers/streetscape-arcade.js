// Roofed shopping streets: vault on steel ribs, eaves beams on slender columns at the lot lines, open at every crossing, with lamps, clocks, banners and hanging signs.
import { M } from '../../core/matids.js';
import { band, pos, mix } from './roads.kit.js';
import { ROOF_GAP } from './streetscape-geom.js';
import { bar, beam, probe, pick, rnd } from './streetscape-kit.js';
import { gate } from './streetscape-gates.js';

const { min, max, sin, cos, PI, abs, hypot } = Math,
  PALE = 0xf2f4f4,
  DARK = 0x55627a;
const GLASS = [0xcfe6f2, 0xd8ecec, 0xe2e8f4, 0xf2ead8],
  ACC = [
    [0xf2b33c, 0xe5522f],
    [0x4f8fd0, 0x8fd0e8],
    [0xf2a9c0, 0x9a86cc],
    [0x4fa27c, 0xf2d95c],
  ];
/** Measures of the roof of a street: one per name, the same on all its edges. */
export function roofOf(h, v) {
  const b = h - ROOF_GAP,
    type = (v >>> 3) % 4,
    E = 6.3 + ((v >>> 5) % 4) * 0.2,
    rise = type === 2 ? min(1.1, b * 0.36) : min(2.1, b * 0.62);
  return { b, type, E, rise, top: E + 0.28 + rise + (type === 1 ? 0.55 : 0) };
}
/** Cross section of the shells: lists of [d, y] from left to right. */
function profile(R, n) {
  const { b, type, E, rise } = R,
    Y = E + 0.26;
  if (type === 1) {
    const c = b * 0.36,
      y1 = Y + rise * 0.72;
    return [
      [
        [b, Y],
        [c, y1],
      ],
      [
        [c + 0.28, y1 + 0.42],
        [0, y1 + 0.42 + rise * 0.3],
        [-c - 0.28, y1 + 0.42],
      ],
      [
        [-c, y1],
        [-b, Y],
      ],
    ];
  }
  const P = [];
  for (let i = 0; i <= n; i++) {
    const a = PI * (0.06 + (0.88 * i) / n),
      k = cos(PI * 0.06),
      j = sin(PI * 0.06);
    P.push([(cos(a) / k) * b, Y + ((sin(a) - j) / (1 - j)) * rise]);
  }
  return [P];
}
function shell(mb, S, P, up, dy) {
  for (let i = 1; i < S.length; i++) {
    const p = S[i - 1],
      q = S[i];
    let u = 0;
    for (let k = 1; k < P.length; k++) {
      const [d0, y0] = P[k - 1],
        [d1, y1] = P[k],
        w = u + hypot(d1 - d0, y1 - y0),
        L0 = pos(p, d0, y0 + dy),
        L1 = pos(q, d0, y0 + dy),
        R0 = pos(p, d1, y1 + dy),
        R1 = pos(q, d1, y1 + dy);
      if (up)
        mb.quad(R0, R1, L1, L0, [
          [p.s, w],
          [q.s, w],
          [q.s, u],
          [p.s, u],
        ]);
      else
        mb.quad(L0, L1, R1, R0, [
          [p.s, u],
          [q.s, u],
          [q.s, w],
          [p.s, w],
        ]);
      u = w;
    }
  }
}
/** Sections every `step` metres and at the bends. */
function sections(S, a, b, step) {
  const n = max(1, Math.round((b - a) / step)),
    s = Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n);
  for (const q of S.F.S)
    if (q.s > a + 0.6 && q.s < b - 0.6) {
      const u = S.dir(q.s - 0.5),
        v = S.dir(q.s + 0.5);
      if (u[0] * v[0] + u[1] * v[1] < 0.996) {
        let k = 0;
        for (let i = 0; i < s.length; i++) if (abs(s[i] - q.s) < abs(s[k] - q.s)) k = i;
        if (k > 0 && k < s.length - 1 && abs(s[k] - q.s) < step * 0.55) s[k] = q.s;
        else s.push(q.s);
      }
    }
  return s
    .sort((x, y) => x - y)
    .filter((v, i, o) => !i || v - o[i - 1] > 0.05)
    .map((v) => S.q(v));
}
/** Parts of a street over which there is room for something `top` high. */
export function parts(S, a, b, top, least = 4) {
  const cut = (S.r.ov || [])
      .filter((o) => o[2] < top)
      .map((o) => [o[0] - 0.4, o[1] + 0.4])
      .sort((x, y) => x[0] - y[0]),
    o = [];
  let s = a;
  for (const c of cut) {
    if (c[0] - s > least) o.push([s, min(c[0], b)]);
    s = max(s, c[1]);
  }
  if (b - s > least) o.push([s, b]);
  return o;
}

export function arcade(K) {
  const { S, lod, mb, out } = K,
    v = S.r.v || 0,
    R = roofOf(S.h, v),
    C = ACC[(v >>> 1) % 4],
    glass = GLASS[(v >>> 7) % 4],
    c = S.r.c || [],
    fest = S.r.f;
  if (R.b < 1.2 || S.L < 5) return;
  const b = R.b,
    E = R.E;
  for (const end of [0, 1]) if (c[end] === 'g' && lod < 2) gate(K, 'arcade', end, { E });
  for (const [a0, a1] of parts(S, c[0] === 'c' ? 0 : 0.95, S.L - (c[1] === 'c' ? 0 : 0.95), R.top + 0.4)) {
    const A = sections(S, a0, a1, lod === 2 ? 14 : 3.3),
      P = profile(R, lod === 2 ? 4 : lod ? 6 : 8),
      inner0 = a0 === 0,
      inner1 = a1 === S.L;
    mb.use(R.type === 3 ? mix(glass, C[1], 0.18) : glass, M.GLASS_ROOF);
    if (R.type === 3 && !lod)
      for (let i = 1; i < A.length; i++) {
        mb.use(i % 3 === 0 ? mix(C[i % 2], 0xffffff, 0.35) : glass, M.GLASS_ROOF);
        for (const p of P) {
          shell(mb, [A[i - 1], A[i]], p, true, 0);
          shell(mb, [A[i - 1], A[i]], p, false, -0.06);
        }
      }
    else
      for (const p of P) {
        shell(mb, A, p, true, 0);
        shell(mb, A, p, false, -0.06);
      }
    if (probe.on) probe.on.push({ k: 'roof', e: S.e.id, s0: a0, s1: a1, b, eave: E, top: R.top });
    if (lod === 2) continue;
    // rims at the open ends close the gap between both shells
    mb.use(PALE);
    for (const p of P)
      for (const [q, d, on] of [
        [A[0], -1, !inner0],
        [A[A.length - 1], 1, !inner1],
      ])
        if (on)
          for (let k = 1; k < p.length; k++) {
            const f = pos(q, p[k - 1][0], p[k - 1][1]),
              g = pos(q, p[k][0], p[k][1]),
              f1 = pos(q, p[k - 1][0], p[k - 1][1] - 0.06),
              g1 = pos(q, p[k][0], p[k][1] - 0.06);
            if (d < 0) mb.quad(f1, g1, g, f);
            else mb.quad(g1, f1, f, g);
          }
    if (R.type === 1) {
      const y1 = P[0][1][1];
      for (const s of [1, -1]) {
        const d = b * 0.36 * s;
        bar(mb, A, d + 0.05, d - 0.05, y1 - 0.08, y1 + 0.06, { caps: !inner0 && !inner1 });
      }
    }
    mb.use(PALE);
    for (const s of [1, -1])
      bar(mb, A, s > 0 ? b + 0.02 : -b + 0.2, s > 0 ? b - 0.2 : -b - 0.02, E, E + 0.2, { caps: !inner0 || !inner1 });
    if (lod) continue;
    // ribs under the inner shell, tie rods, rods that carry lamps and signs
    const ribs = A.filter((q, i) => !(i === 0 && inner0) && !(i === A.length - 1 && inner1));
    ribs.forEach((q, i) => {
      mb.use(PALE);
      for (const p of P)
        for (let k = 1; k < p.length; k++)
          beam(
            mb,
            pos(q, p[k - 1][0] * 0.985, p[k - 1][1] - 0.13),
            pos(q, p[k][0] * 0.985, p[k][1] - 0.13),
            0.07,
            0.11,
            false,
          );
      if (R.type === 1)
        for (const s of [1, -1])
          beam(mb, pos(q, s * b * 0.36, P[0][1][1] - 0.05), pos(q, s * b * 0.36, P[0][1][1] + 0.4), 0.06, 0.06, false);
      mb.use(i % 2 ? PALE : mix(C[0], PALE, 0.3));
      if (i % 2 === 0) beam(mb, pos(q, b - 0.2, E + 0.1), pos(q, -b + 0.2, E + 0.1), 0.05, 0.07, false);
    });
    const yTie = E + 0.06;
    ribs.forEach((q, i) => {
      if (i % 2) return;
      const j = i / 2,
        yaw = Math.atan2(...S.dir(q.s));
      if (fest)
        for (const d of [-0.7, -0.35, 0.35, 0.7])
          K.hang(d * d > 0.2 ? 'ss_lantern_red' : 'ss_lantern_fest', q.s, d * b, yTie, yaw);
      if (j % 2 === 0) {
        const p = K.hang(v & 1 ? 'ss_pendant' : 'ss_pendant_b', q.s, 0, yTie, yaw);
        if (p) K.lamp(p[0], p[1] - 1, p[2]);
      } else if (j % 6 === 3) K.hang('ss_clock_hang', q.s, 0, yTie, yaw);
      else if (b > 1.6) banner(mb, q, yaw, b, E, C, S, i);
      if (b > 1.5) for (const s of [1, -1]) if (rnd(S, i, s + 5) < 0.62) blade(mb, q, s, b, E, S, i);
    });
  }
  // columns stand at lot lines, under the eaves beam
  for (const side of [1, -1]) {
    let last = -99;
    for (let s = c[0] === 'c' ? 3 : 1.25; s < S.L - (c[1] === 'c' ? 2 : 1.1); s += 0.9) {
      if (s - last < 6.3) continue;
      const p = S.snap(side, s, 0.9),
        q = max(p, 1.2);
      if (q > S.L - 1 || !parts(S, 0, S.L, R.top + 0.4).some(([a, z]) => q > a + 0.9 && q < z - 0.9)) continue;
      if (!S.occ[side].every((o) => q + 0.25 < o[0] || q - 0.25 > o[1]) || S.door(side, q - 0.15, q + 0.15)) continue;
      const d = side * (b - 0.09),
        P = S.P(q, d);
      if (K.blocked(P[0], P[2], P[1], 2.5, 0.12)) continue;
      last = q;
      S.take(side, q - 0.2, q + 0.2);
      if (lod < 2) {
        mb.use(PALE).cyl(P[0], P[1] - 0.2, P[2], 0.07, E + 0.2, lod ? 4 : 8, { cap: false });
        if (!lod) {
          mb.use(DARK).cyl(P[0], P[1] - 0.15, P[2], 0.13, 0.5, 8, { r1: 0.1 });
          out.block({ x: P[0], z: P[2], yaw: 0, w: 0.2, d: 0.2, y0: P[1] - 0.2, y1: P[1] + 3 });
        }
      }
      if (probe.on) probe.on.push({ k: 'post', e: S.e.id, x: P[0], y: P[1], z: P[2], d });
    }
  }
  if (lod < 2) goodsRow(K, fest);
}
/** Cloth banner across the street below a tie rod. */
function banner(mb, q, yaw, b, E, C, S, i) {
  const w = min(1.9, b),
    y1 = E - 0.05,
    y0 = y1 - 0.95;
  if (S.clear(q.s) < E + 1) return;
  mb.push().translate(q.x, q.y, q.z).rotateY(yaw);
  mb.use(pick(C, rnd(S, i, 3))).box(-w / 2, y0, -0.012, w / 2, y1, 0.012, 'xXyYzZ');
  mb.use(PALE);
  for (const z of [1, -1]) {
    mb.push().rotateY(z > 0 ? 0 : PI);
    mb.sign('h', Math.floor(rnd(S, i, 4) * 40), 0, (y0 + y1) / 2, 0.036, w - 0.2, (w - 0.2) / 4);
    mb.pop();
  }
  mb.pop();
}
/** Shop sign that hangs from the eaves beam, seen by everybody who walks along. */
function blade(mb, q, s, b, E, S, i) {
  const r = rnd(S, i, s + 9),
    w = 0.72,
    d = s * (b - 0.62),
    y = E - 0.62,
    yaw = Math.atan2(...S.dir(q.s)),
    p = pos(q, d, 0);
  mb.push()
    .translate(p[0], p[1], p[2])
    .rotateY(yaw + PI / 2);
  mb.bladeSign('s', Math.floor(r * 32), 0, y, 0, w, w, 0.14, 0xf4f1ea);
  mb.use(DARK);
  for (const z of [-0.25, 0.25]) mb.cbox(0, y + w / 2, z, 0.03, 0.62 - w / 2 + 0.02, 0.03, 'xXzZ');
  mb.pop();
  if (probe.on)
    probe.on.push({ k: 'hang', id: 'sign', e: S.e.id, s: q.s, d, x: p[0], z: p[2], y: p[1], low: y - w / 2 });
}
/** What stands between the columns: menus, flower pots, planters, newsstands; food carts at a festival. */
function goodsRow(K, fest) {
  const { S } = K;
  for (const side of [1, -1])
    for (const [a, b] of S.runs(side, 1.1)) {
      let s = a + 0.55,
        i = 0;
      while (s < b - 0.5) {
        const r = rnd(S, s * 7, side + 3);
        i++;
        if (fest && r < 0.4 && b - s > 2.6 && S.h > 3) {
          if (
            K.put(
              pick(['ss_yatai_red', 'ss_yatai_blue', 'ss_yatai_yellow', 'ss_yatai_pink'], rnd(S, s * 7, 9)),
              s + 1.0,
              side,
              0.86,
              { len: 1.3, solid: [2.3, 1.0, 2.4], reach: 0.75, top: 3 },
            )
          ) {
            s += 3;
            continue;
          }
        }
        if (r < 0.3) K.put('ss_menu', s, side, 0.42, { len: 0.35, yaw: 'along', reach: 0.3 });
        else if (r < 0.5) K.put('flower_pots', s + 0.7, side, 0.4, { len: 1.18, reach: 0.3 });
        else if (r < 0.62) K.put('ss_lightbox', s, side, 0.4, { len: 0.3, yaw: 'along', reach: 0.26 });
        else if (r < 0.7) K.put('ss_pot', s, side, 0.5, { len: 0.5, reach: 0.45 });
        s += 2.6 + r * 4;
      }
    }
}
export { band };
