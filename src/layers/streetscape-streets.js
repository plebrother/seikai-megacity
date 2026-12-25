// What stands in the other streets with a character: shopping streets without a roof, markets, bar alleys, approaches, greenways, promenades, mews, stairs.
import { M } from '../../core/matids.js';
import { band, face, part, pos } from './roads.kit.js';
import { passage } from './streetscape-geom.js';
import { bar, beam, lens, probe, pick, rnd, GIVEN } from './streetscape-kit.js';
import { gate } from './streetscape-gates.js';
import { sideWall } from './roads.special.js';

const { min, max, abs, round, floor, PI, sin } = Math,
  WOOD = 0xb98a5e,
  DARK = 0x4a5266,
  PALE = 0xf2f4f4,
  FEST = ['ss_yatai_red', 'ss_yatai_blue', 'ss_yatai_yellow', 'ss_yatai_pink'];
const gates = (K, form, o) => {
  for (const end of [0, 1]) if (K.S.r.c?.[end] === 'g') gate(K, form, end, o);
};
/** Even positions with the given spacing between the ends of a street. */
const steps = (S, gap, from = S.m0, to = S.L - S.m1) => {
  const n = floor((to - from) / gap);
  return n < 1 ? [] : Array.from({ length: n }, (_, i) => from + ((i + 0.5) * (to - from)) / n);
};
/** Cable that sags between two points, with things hanging at even distances. */
function cable(K, a, b, sag, n, f) {
  const P = (u) => [
    a[0] + (b[0] - a[0]) * u,
    a[1] + (b[1] - a[1]) * u - sag * 4 * u * (1 - u),
    a[2] + (b[2] - a[2]) * u,
  ];
  if (!K.lod) {
    K.mb.use(0x59657a);
    for (let i = 0; i < 6; i++) beam(K.mb, P(i / 6), P((i + 1) / 6), 0.018, 0.018, false);
  }
  for (let i = 1; i <= n; i++) f(P(i / (n + 1)), i);
}
/** Slender posts beside the street, one pair every `gap` metres, joined by cables with lights. */
function lights(K, gap, H, inset, what, per = 4) {
  const { S, mb, lod } = K;
  if (lod) return;
  let last = null;
  for (const s0 of steps(S, gap)) {
    const pair = [1, -1].map((side) => {
      for (const o of [0, 0.7, -0.7, 1.4, -1.4]) {
        const s = S.snap(side, s0 + o, 0.5);
        if (!S.free(side, s - 0.12, s + 0.12, { top: H + 0.3, pad: 0.05 })) continue;
        const p = S.P(s, side * (S.h - inset));
        if (K.blocked(p[0], p[2], p[1], H, 0.12)) continue;
        S.take(side, s - 0.12, s + 0.12);
        mb.use(DARK).cyl(p[0], p[1] - 0.25, p[2], 0.045, H + 0.25, 6);
        if (probe.on) probe.on.push({ k: 'post', e: S.e.id, x: p[0], y: p[1], z: p[2] });
        return [p[0], p[1] + H - 0.06, p[2], s];
      }
      return null;
    });
    const hang = (q, i) => {
      K.emit(typeof what === 'string' ? what : what(i), q[0], q[1] + 0.02, q[2]);
      if (i % 2 === 0) K.lamp(q[0], q[1] - 0.3, q[2]);
      if (probe.on)
        probe.on.push({
          k: 'hang',
          id: 'light',
          e: S.e.id,
          x: q[0],
          y: q[1],
          z: q[2],
          low: q[1] - 0.65 - S.project(q[0], q[2]).y,
        });
    };
    if (pair[0] && pair[1]) cable(K, pair[0], pair[1], 0.35, per, hang);
    if (last && S.clear(last.s, s0) > H + 0.4) {
      const j =
        last.pair[0] && pair[1] ? [last.pair[0], pair[1]] : last.pair[1] && pair[0] ? [last.pair[1], pair[0]] : null;
      if (j && abs(j[0][3] - j[1][3]) < gap * 1.6) cable(K, j[0], j[1], 0.55, per + 1, hang);
    }
    last = { pair, s: s0 };
  }
}
/** Thin inlays: a dark disc, a light ring, a coloured heart, each 2 cm above the last one. */
function medallion(K, s, r, C) {
  const { S, mb } = K;
  if (K.lod || s - r < S.m0 || s + r > S.L - S.m1 || r < 0.5) return;
  [
    [r, 0.024, C[0]],
    [r * 0.82, 0.046, C[1]],
    [r * 0.45, 0.068, C[2]],
  ].forEach(([q, y, c]) => {
    mb.use(c, M.PAVING, 0);
    lens(mb, S, s, 0, q, q, y, 10);
  });
}
/** Bollards across an open end, the wide gap in the middle. */
function bollards(K, id = 'bollard_iron') {
  const { S } = K;
  if (K.lod || S.L < 6) return;
  for (const end of [0, 1])
    if (S.r.c?.[end] === 'g' || S.r.c?.[end] === 'x') {
      const s = end ? S.L - 0.5 : 0.5;
      if (S.clear(s) < 2.5) continue;
      const n = floor((S.h - 1.35) / 1.5);
      for (const k of [-1, 1])
        for (let i = 0; i <= n; i++) {
          const d = k * (1.35 + i * 1.5);
          if (abs(d) > S.h - 0.25 || S.occ[k].some((o) => s > o[0] - 0.1 && s < o[1] + 0.1 && abs(d) > S.h - 1.4))
            continue;
          const [x, y, z] = S.P(s, d);
          if (K.blocked(x, z, y, 1, 0.05)) continue;
          K.emit(id, x, y, z);
          if (probe.on) probe.on.push({ k: 'post', e: S.e.id, x, y, z, d, low: 1 });
        }
    }
}

export function mall(K) {
  const { S, lod } = K,
    v = S.r.v || 0,
    want = GIVEN[S.e.tree] ?? 'tree_zelkova',
    wide = S.h >= 3.9,
    C = [
      [0xb98f74, 0xf0e6d6, 0xd9785a],
      [0x7f9fb4, 0xe9edf0, 0x4f8fd0],
      [0x9d9488, 0xe6dfd0, 0x6fb48c],
    ][v % 3];
  if (lod < 2) {
    gates(K, 'mall');
    bollards(K);
  }
  const P = steps(S, wide ? 11 : 9);
  P.forEach((s, i) => {
    const r = rnd(S, i, 2);
    if (S.clear(s - 1.5, s + 1.5) < 5) return;
    if (wide && i % 6 === 3) {
      const ok = S.clear(s - 2, s + 2) > 6;
      const [x, y, z] = S.P(s, 0);
      if (ok && !K.blocked(x, z, y, 5, 1.6)) {
        const id = pick(['ss_sculpt_bird', 'ss_clock_tower', 'ss_sculpt_ring'], r);
        if (lod < 2) {
          const a = Math.atan2(...S.dir(s));
          K.emit(id, x, y, z, a, 0.9);
          if (!lod) K.out.block({ x, z, yaw: a, w: 2, d: 2, y0: y - 0.3, y1: y + 3 });
        }
        if (S.h < 5.4) S.take(i & 2 ? 1 : -1, s - 1.6, s + 1.6);
        if (probe.on) probe.on.push({ k: 'thing', id, e: S.e.id, s, d: 0, x, y, z, reach: 1.35, len: 1.35, mid: 1 });
      }
      return;
    }
    if (want === '') return;
    if (wide) {
      const [x, y, z] = S.P(s, 0);
      if (K.blocked(x, z, y, 3, 1.2)) return;
      const ok = K.tree(want, s, 0, { dy: 0.5, seed: (v + i) & 255 });
      if (ok && S.h < 5.4) S.take(i & 1 ? 1 : -1, s - 1.4, s + 1.4);
      if (ok && lod < 2) {
        K.emit('ss_tub_l', x, y, z);
        if (!lod) K.out.block({ x, z, yaw: Math.atan2(...S.dir(s)), w: 2, d: 2, y0: y - 0.3, y1: y + 1.4 });
        if (probe.on)
          probe.on.push({ k: 'thing', id: 'ss_tub_l', e: S.e.id, s, d: 0, x, y, z, reach: 1.18, len: 1.18, mid: 1 });
      }
    } else {
      const side = i & 1 ? 1 : -1,
        ins = min(1.95, S.h - 0.8);
      if (!S.free(side, s - 0.5, s + 0.5, { top: 5 })) return;
      const [x, y, z] = S.P(s, side * (S.h - ins));
      if (K.blocked(x, z, y, 3, 0.5)) return;
      if (K.tree('tree_round_s', s, side * (S.h - ins), { dy: 0.48, seed: v & 255, least: 0.6 }) && lod < 2)
        K.put('ss_tub_m', s, side, ins, { len: 0.48, solid: [0.9, 0.9, 1.2], reach: 0.45, top: 5 });
    }
  });
  if (lod === 2) return;
  P.forEach((s, i) => {
    if (i && !lod) medallion(K, (s + P[i - 1]) / 2, min(1.5, S.h - 1.6), C);
  });
  for (const s of steps(S, 16)) {
    const side = round(s / 16) & 1 ? 1 : -1,
      p = K.put('ss_lamp_mall', S.snap(side, s, 1.2), side, 0.95, {
        len: 0.2,
        yaw: 'along',
        top: 5.6,
        reach: 0.15,
        solid: [0.3, 0.3, 4],
      });
    if (p) K.lamp(p[0], p[1] + 4.7, p[2]);
  }
  if (lod) return;
  for (const side of [1, -1])
    for (const [a, b] of S.runs(side, 2))
      for (let s = a + 1; s < b - 0.9; s += 6 + rnd(S, s * 5, side + 4) * 8) {
        const r = rnd(S, s * 5, side + 2);
        if (S.r.f && r < 0.5) {
          K.put(pick(FEST, rnd(S, s, 3)), s + 0.35, side, 1.0, { len: 1.3, solid: [2.3, 1, 2.4], reach: 0.76, top: 3 });
          continue;
        }
        if (r < 0.45) K.put('bench', s, side, 0.75, { len: 0.85, solid: [1.6, 0.6, 0.9], reach: 0.35 });
        else if (r < 0.62) K.put('planter_box', s, side, 0.6, { len: 1.05, solid: [2, 0.6, 0.7], reach: 0.33 });
        else if (r < 0.8) K.put('ss_menu', s, side, 0.5, { len: 0.35, yaw: 'along', reach: 0.3 });
        else if (r < 0.9) K.put('bin_round', s, side, 0.5, { len: 0.3, reach: 0.26 });
        else K.put('bicycle_parked', s, side, 0.5, { len: 0.9, yaw: 'along', reach: 0.3 });
      }
  if (S.r.f) lights(K, 12, 4.6, 0.95, (i) => (i & 1 ? 'ss_lantern_red' : 'ss_lantern_fest'), 5);
}

const GOODS = [
    'ss_stall_fruit',
    'ss_stall_veg',
    'ss_stall_fish',
    'ss_stall_flower',
    'ss_stall_cloth',
    'ss_stall_house',
  ],
  ROOFS = ['ss_canopy_red', 'ss_canopy_blue', 'ss_canopy_green', 'ss_canopy_yellow', 'ss_canopy_tarp'];
export function market(K) {
  const { S, lod } = K,
    v = S.r.v || 0;
  if (lod === 2) return;
  gates(K, 'market');
  const inset = max(0.98, min(1.12, S.h - 2.01)),
    both = 2 * (S.h - inset - 0.76) >= passage('market') - 0.001,
    steep = S.grade > 0.09;
  lights(K, 10, 4.3, 0.36, S.r.f ? (i) => (i & 1 ? 'ss_lantern_red' : 'ss_lantern_fest') : 'ss_bulb', 4);
  for (const side of both ? [1, -1] : [v & 1 ? 1 : -1])
    for (const [a, b] of S.runs(side, 1)) {
      let s = a + 0.05;
      while (s < b - 0.9) {
        const i = round(s * 10),
          r = rnd(S, i, side + 2),
          room = b - s;
        if (room > 2.62 && r < 0.86 && !steep) {
          const fest = S.r.f && r < 0.25,
            goods = GOODS[floor(rnd(S, floor(s / 9), side + 6) * 6 + (r < 0.3 ? 1 : 0)) % 6],
            c = s + 1.3;
          if (
            K.put(fest ? pick(FEST, rnd(S, i, 8)) : goods, c, side, inset, {
              len: 1.27,
              solid: [2.35, 1.0, 1.1],
              reach: 0.76,
              top: 3,
            }) &&
            !fest
          ) {
            const p = S.P(c, side * (S.h - inset)),
              n = S.in(c, side);
            K.emit(pick(ROOFS, rnd(S, i, 9)), p[0], p[1], p[2], Math.atan2(n[0], n[1]));
          }
          s += 2.7;
          continue;
        }
        if (r < 0.4)
          K.put('ss_trolley', s + 0.6, side, 0.75, { len: 0.6, yaw: 'along', reach: 0.4, solid: [0.7, 1.1, 1] });
        else if (r < 0.75) K.put('ss_crates', s + 0.55, side, 0.5, { len: 0.52, reach: 0.25 });
        else K.put('ss_menu', s + 0.5, side, 0.5, { len: 0.35, yaw: 'along', reach: 0.3 });
        s += 1.4;
      }
    }
}

export function yokocho(K) {
  const { S, lod, mb } = K,
    v = S.r.v || 0,
    h = S.h,
    free = passage('yokocho', 2 * h),
    deep = min(0.66, h - free / 2);
  if (lod === 2) return;
  gates(K, 'yokocho');
  if (lod) return;
  const cloth = [0xb5432f, 0x3f5a94, 0x5a4a7a, 0x2f6f6a][v % 4],
    lan = (i) => (S.r.f && i & 1 ? 'ss_lantern_fest' : i % 5 === 4 ? 'ss_lantern_white' : 'ss_lantern_red');
  let last = null;
  steps(S, 8.5).forEach((s0, i) => {
    const s = S.snap(1, s0, 1.4),
      ps = [1, -1].map((k) => S.P(s, k * (h - 0.13)));
    if (
      S.clear(s - 0.3, s + 0.3) < 3.6 ||
      s < S.m0 + 0.6 ||
      s > S.L - S.m1 - 0.6 ||
      !S.free(1, s - 0.08, s + 0.08, { pad: 0.02 }) ||
      !S.free(-1, s - 0.08, s + 0.08, { pad: 0.02 }) ||
      ps.some((p) => K.blocked(p[0], p[2], p[1], 3.2, 0.06))
    ) {
      last = null;
      return;
    }
    mb.use(0x6f5442, M.WOOD);
    for (const [j, k] of [
      [0, 1],
      [1, -1],
    ]) {
      S.take(k, s - 0.08, s + 0.08);
      const p = ps[j];
      mb.cyl(p[0], p[1] - 0.25, p[2], 0.05, 3.3, 6);
      if (probe.on) probe.on.push({ k: 'post', e: S.e.id, x: p[0], y: p[1], z: p[2] });
    }
    beam(mb, [ps[0][0], ps[0][1] + 2.95, ps[0][2]], [ps[1][0], ps[1][1] + 2.95, ps[1][2]], 0.08, 0.1, false);
    const q = S.q(s),
      [dx, dz] = S.dir(s),
      w = 2 * h - 0.5;
    if (i % 2 === v % 2) {
      mb.push().translate(q.x, q.y, q.z).rotateY(Math.atan2(dx, dz));
      const n = max(3, round(w / 0.42));
      for (let k = 0; k < n; k++) {
        const a = -w / 2 + (w * k) / n + 0.012,
          b = a + w / n - 0.024,
          z = k & 1 ? 0.012 : -0.012;
        mb.use(cloth).box(a, 2.28, z - 0.006, b, 2.9, z + 0.006, 'xXyzZ');
        if (k === floor(n / 2))
          for (const y of [0, PI]) {
            mb.push().rotateY(y);
            mb.use(0xf4f1ea);
            const m = y ? -(a + b) / 2 : (a + b) / 2,
              zz = y ? -z + 0.03 : z + 0.03;
            mb.quad([m - 0.1, 2.6, zz], [m, 2.5, zz], [m + 0.1, 2.6, zz], [m, 2.7, zz]);
            mb.pop();
          }
      }
      mb.pop();
      if (probe.on) probe.on.push({ k: 'hang', id: 'noren', e: S.e.id, s, x: q.x, z: q.z, y: q.y, low: 2.28 });
    }
    // strings of paper lanterns from portal to portal on both sides
    if (last && S.clear(last.s, s) > 3.6 && s - last.s < 14)
      for (const k of h > 1.2 ? [1, -1] : [v & 1 ? 1 : -1]) {
        const n = max(1, round((s - last.s) / 1.5) - 1);
        let prev = null;
        for (let j = 0; j <= n + 1; j++) {
          const t = last.s + ((s - last.s) * j) / (n + 1),
            p = S.P(t, k * (h - 0.42), 3.0 - 0.09 * 4 * (j / (n + 1)) * (1 - j / (n + 1)));
          if (prev) {
            mb.use(0x59657a);
            beam(mb, prev, p, 0.016, 0.016, false);
          }
          prev = p;
          if (j && j <= n) {
            K.emit(lan(j + i), p[0], p[1] + 0.02, p[2]);
            if (j % 2) K.lamp(p[0], p[1] - 0.4, p[2]);
            if (probe.on)
              probe.on.push({
                k: 'hang',
                id: 'lantern',
                e: S.e.id,
                x: p[0],
                z: p[2],
                y: p[1],
                low: p[1] - 0.68 - S.q(t).y,
              });
          }
        }
      }
    last = { s };
  });
  for (const side of [1, -1])
    for (const [a, b] of S.runs(side, 0.8)) {
      let s = a + 0.05;
      while (s < b - 0.45) {
        const i = round(s * 10),
          r = rnd(S, i, side + 2),
          k =
            deep > 0.64
              ? [
                  ['ss_stools', 0.72, 0.3],
                  ['ss_beer', 0.46, 0.17],
                  ['ss_menu', 0.3, 0.27],
                  ['ss_lightbox', 0.27, 0.17],
                  ['ss_gas', 0.38, 0.18],
                  ['ss_pot', 0.27, 0.27],
                ]
              : [
                  ['ss_beer', 0.46, 0.17],
                  ['ss_lightbox', 0.27, 0.17],
                  ['ss_gas', 0.38, 0.18],
                  ['ss_crates', 0.5, 0.19],
                ],
          [id, len, half] = pick(k, r);
        if (s + 2 * len < b)
          K.put(id, s + len, side, half + 0.05 + (id === 'ss_gas' ? 0.03 : 0), {
            len,
            reach: half,
            yaw: id === 'ss_menu' ? 'along' : id === 'ss_lightbox' ? 'in' : 0,
            scale: 1,
          });
        s += 2 * len + 0.5 + rnd(S, i, side + 7) * 3.2;
        if (rnd(S, i, side + 11) < 0.12)
          K.put('ss_cat_' + 'abcd'[floor(rnd(S, i, 12) * 4)], s, side, 0.3, {
            len: 0.3,
            reach: 0.2,
            yaw: rnd(S, i, 13) * 2 - 1,
          });
      }
    }
  for (const s of steps(S, 6.5))
    if (rnd(S, s * 3, 4) < 0.6 && s > S.m0 + 1 && s < S.L - S.m1 - 1) {
      const d = (rnd(S, s * 3, 5) - 0.5) * h * 0.7;
      mb.use(0x8791a6, M.GLASS);
      lens(mb, S, s, d, 0.45 + rnd(S, s * 3, 6) * 0.6, 0.22 + rnd(S, s * 3, 7) * 0.2, 0.022, 9);
    } // puddles
}

export function sando(K) {
  const { S, lod, mb } = K,
    h = S.h,
    v = S.r.v || 0,
    te = S.r.te,
    fest = S.r.f;
  if (lod === 2) return;
  const form = S.r.sh ? 'shrine' : 'sando';
  for (const end of [0, 1])
    if (S.r.c?.[end] === 'g' && te !== end) {
      if (!gate(K, form, end) && !lod) gate(K, 'stone', end);
    }
  if (te !== undefined && S.L > 9 && !lod) {
    const s = te ? S.L - S.m1 - 1 : S.m0 + 1;
    for (const side of [1, -1])
      K.put(form === 'shrine' || v & 1 ? 'ss_komainu' : 'park_lantern', s, side, 0.46, {
        len: 0.5,
        door: false,
        solid: [0.7, 0.9, 1.6],
        reach: 0.42,
      });
    if (h > 2.3) {
      const t = te ? s - 2.4 : s + 2.4;
      K.put('ss_basin', t, 1, 0.85, { len: 1.15, solid: [1.4, 0.8, 1], reach: 0.72, top: 3.2 }) ||
        K.put('ss_basin', t, -1, 0.85, { len: 1.15, solid: [1.4, 0.8, 1], reach: 0.72, top: 3.2 });
    }
  }
  steps(S, 7).forEach((s, i) => {
    for (const side of [1, -1]) {
      const p = K.put('park_lantern', s, side, 0.45, { len: 0.42, solid: [0.7, 0.7, 1.7], reach: 0.45 });
      if (p && i % 2 === 0) K.lamp(p[0], p[1] + 1.25, p[2]);
    }
  });
  if (lod) return;
  const stands = 2 * (h - 1.62) >= 2,
    NB = S.r.sh
      ? ['ss_nobori_shrine', 'ss_nobori_red']
      : ['ss_nobori_red', 'ss_nobori_blue', 'ss_nobori_green', 'ss_nobori_pink'];
  for (const side of [1, -1])
    for (const [a, b] of S.runs(side, 0.7)) {
      let s = a + 0.05;
      while (s < b - 0.5) {
        const i = round(s * 10),
          r = rnd(S, i, side + 2);
        if (stands && r < 0.6 && b - s > 2.75 && S.grade < 0.09) {
          K.put(
            fest && r < 0.35 ? pick(FEST, rnd(S, i, 5)) : r < 0.3 ? 'ss_souvenir_a' : 'ss_souvenir_b',
            s + 1.35,
            side,
            0.84,
            { len: 1.32, solid: [2.4, 1.1, 2.6], reach: 0.76, top: 3 },
          );
          s += 2.9;
        } else {
          K.put(pick(NB, rnd(S, floor(s / 6), 6)), s + 0.4, side, 0.34, {
            len: 0.3,
            reach: 0.18,
            yaw: 'along',
            top: 3,
          });
          s += 2.2;
        }
      }
    }
  // gravel along both edges, held by a low stone
  if (h > 2)
    for (const side of [1, -1])
      for (const [a, b] of [[S.m0, S.L - S.m1]]) {
        if (b - a < 2) continue;
        const A = part(S.F, a, b),
          o = side > 0 ? [h - 0.02, h - 0.3] : [0.3 - h, 0.02 - h];
        mb.use(0xe2ddd0, M.GRAVEL);
        bar(mb, A, o[0], o[1], -0.03, 0.026, { bottom: false });
      }
  if (fest) lights(K, 9, 4.1, 0.3, (i) => (i & 1 ? 'ss_lantern_red' : 'ss_lantern_white'), 4);
}

export function greenway(K) {
  const { S, lod, mb } = K,
    h = S.h,
    v = S.r.v || 0,
    a = h < 1.8 ? h : min(2.2, max(1.2, h * 0.55)),
    g = h - a,
    A = v & 1 ? 1 : -1,
    HY = ['ss_hydrangea_a', 'ss_hydrangea_b', 'ss_hydrangea_c'],
    want = GIVEN[S.e.tree] || ['tree_sakura_st', 'tree_zelkova', 'tree_sakura_st'][v % 3];
  if (lod < 2) gates(K, 'stone');
  if (lod < 2 && !lod && S.L > 8)
    for (const end of [0, 1])
      if (S.r.c?.[end] === 'g' || S.r.c?.[end] === 'x') {
        const s = end ? S.L - 2.1 : 2.1;
        if (S.clear(s - 1.2, s + 1.2) < 2.5) continue;
        for (const side of [1, -1])
          if (S.free(side, s - 0.8, s + 0.8, { pad: 0.1 })) {
            const p = S.P(s, side * (h - 0.16));
            if (K.blocked(p[0], p[2], p[1], 1, 0.3)) continue;
            S.take(side, s - 0.8, s + 0.8);
            const B = part(S.F, s - 0.8, s + 0.8),
              o = side > 0 ? [h - 0.05, h - 0.25] : [0.25 - h, 0.05 - h];
            mb.use(0xc9c5ba, M.STONE);
            bar(mb, B, o[0], o[1], -0.3, 0.62, { bottom: false });
            mb.use(0xb5b3aa, M.STONE);
            for (const t of [s - 0.9, s + 0.9]) {
              const q = S.P(t, side * (h - 0.15));
              mb.push()
                .translate(...q)
                .rotateY(Math.atan2(...S.dir(t)))
                .cbox(0, -0.3, 0, 0.26, 1.12, 0.26, 'xXzZY')
                .pop();
            }
          }
      } // parapets of the bridge over the covered stream
  // a rill with stone kerbs in the grass of one side
  let rill = false;
  if (g > 0.85 && S.L > 14 && S.grade < 0.05) {
    const c = A * (a + 0.36),
      w = 0.17;
    for (const [s0, s1] of S.runs(A, 6, { door: true })) {
      const m = [s0 + 0.2, s1 - 0.2];
      rill = true;
      if (lod < 2) {
        const B = part(S.F, m[0], m[1]);
        mb.use(0x7fc0e4, M.WATER_STILL);
        band(mb, B, c + w, c - w, 0.03);
        if (!lod) {
          mb.use(0xc3c0b6, M.STONE);
          bar(mb, B, c + w + 0.1, c + w, -0.05, 0.1, { bottom: false });
          bar(mb, B, c - w, c - w - 0.1, -0.05, 0.1, { bottom: false });
          for (const e of m) {
            const q = part(S.F, e - 0.05, e + 0.05);
            bar(mb, q, c + w + 0.1, c - w - 0.1, -0.05, 0.13, { bottom: false });
          }
        }
      }
      if (probe.on) probe.on.push({ k: 'rill', e: S.e.id, s0: m[0], s1: m[1], d: c });
    }
  }
  if (g > 0.9)
    for (const side of [1, -1])
      steps(S, 15.5).forEach((s, i) => {
        const t = s + side * 3.8,
          inset = rill && side === A ? min(0.42, g - 0.62) : g * 0.5;
        if (inset < 0.3 || !S.free(side, t - 0.3, t + 0.3, { top: 5 })) return;
        if (K.tree(want, t, side * (h - inset), { seed: (v + i * 3) & 255, least: 0.5 }))
          S.take(side, t - 0.3, t + 0.3);
      });
  if (lod === 2) return;
  steps(S, 18).forEach((s, i) => {
    const side = h < 1.8 ? A : (i + v) & 1 ? 1 : -1,
      p = K.put(h > 1.7 ? 'ss_lamp_deck' : 'lamp_andon', s, side, 0.32, {
        len: 0.25,
        top: 4.8,
        reach: 0.15,
        solid: [0.2, 0.2, 3],
      });
    if (p) K.lamp(p[0], p[1] + (h > 1.7 ? 4 : 2.1), p[2]);
  });
  if (lod) return;
  for (const s of steps(S, 23)) {
    const side = h < 1.8 ? A : rill ? -A : rnd(S, s, 2) < 0.5 ? 1 : -1;
    if (h > 1.45)
      K.put(rnd(S, s, 3) < 0.5 ? 'bench' : 'bench_stone', s + 3, side, g > 0.8 ? g - 0.35 : 0.36, {
        len: 0.98,
        solid: [1.7, 0.5, 0.8],
        reach: 0.3,
      });
  }
  for (const side of g > 0.4 ? [1, -1] : [A])
    for (const [p, q] of S.runs(side, 1.1))
      for (let s = p + 0.55; s < q - 0.5;) {
        const i = round(s * 5),
          r = rnd(S, i, side + 3),
          some = rnd(S, floor(s / 9), side + 8) < 0.6;
        if (r < 0.7 && some && h > 1.2)
          K.put(HY[floor(rnd(S, floor(s / 7), side + 5) * 3)], s, side, 0.42 + (rill && side === A ? -0.06 : 0), {
            len: 0.5,
            reach: 0.4,
            scale: 0.68 + r * 0.25,
            pad: 0,
          });
        s += some ? 1.02 + r * 0.5 : 1.5 + r * 2;
      }
}

export function promenade(K) {
  const { S, lod, mb } = K,
    h = S.h,
    W = S.r.ws || 0,
    v = S.r.v || 0,
    want = GIVEN[S.e.tree] || (W ? 'tree_sakura_st' : 'tree_ginkgo');
  if (lod < 2) {
    gates(K, 'stone');
    bollards(K, 'bollard');
  }
  for (const side of W ? [-W] : [1, -1])
    steps(S, 12.5).forEach((s, i) => {
      if (!S.free(side, s - 0.6, s + 0.6, { top: 5 })) return;
      const ins = min(1.7, h * 0.3),
        p = S.P(s, side * (h - ins));
      if (K.blocked(p[0], p[2], p[1], 3, 0.6)) return;
      if (K.tree(want, s, side * (h - ins), { seed: (v + i) & 255, dy: 0.48 })) {
        S.take(side, s - 0.55, s + 0.55);
        if (lod < 2) K.emit('ss_tub_m', p[0], p[1], p[2], Math.atan2(...S.dir(s)));
        if (!lod)
          K.out.block({
            x: p[0],
            z: p[2],
            yaw: Math.atan2(...S.dir(s)),
            w: 0.9,
            d: 0.9,
            y0: p[1] - 0.3,
            y1: p[1] + 1.2,
          });
        if (probe.on)
          probe.on.push({
            k: 'thing',
            id: 'ss_tub_m',
            e: S.e.id,
            s,
            d: side * (h - ins),
            x: p[0],
            y: p[1],
            z: p[2],
            reach: 0.45,
            len: 0.45,
            side,
          });
      }
    });
  if (lod === 2) return;
  if (W && !lod)
    for (const [a0, b0] of S.r.wr || [])
      for (const [a, b] of [[max(a0, 0.15), min(b0, S.L - 0.15)]]) {
        if (b - a < 2) continue;
        const n = max(1, round((b - a) / 1.9)),
          d = W * (h - 0.14);
        let q = null;
        for (let i = 0; i <= n; i++) {
          const p = S.P(a + ((b - a) * i) / n, d);
          if (K.blocked(p[0], p[2], p[1], 1.2, 0.05)) {
            q = null;
            continue;
          }
          mb.use(PALE).cyl(p[0], p[1] - 0.25, p[2], 0.035, 1.33, 6);
          if (q) {
            mb.use(WOOD, M.WOOD);
            beam(mb, [q[0], q[1] + 1.1, q[2]], [p[0], p[1] + 1.1, p[2]], 0.11, 0.06);
            mb.use(PALE);
            for (const y of [0.25, 0.53, 0.81])
              beam(mb, [q[0], q[1] + y, q[2]], [p[0], p[1] + y, p[2]], 0.022, 0.022, false);
            if (!lod)
              K.out.block({
                x: (p[0] + q[0]) / 2,
                z: (p[2] + q[2]) / 2,
                yaw: Math.atan2(p[0] - q[0], p[2] - q[2]),
                w: 0.12,
                d: Math.hypot(p[0] - q[0], p[2] - q[2]),
                y0: p[1] - 0.3,
                y1: p[1] + 1.15,
              });
          }
          q = p;
        }
        if (probe.on) probe.on.push({ k: 'rail', e: S.e.id, s0: a, s1: b, d });
      }
  const L = W || 1;
  steps(S, 18).forEach((s, i) => {
    for (const side of W ? [L] : [i & 1 ? 1 : -1]) {
      const p = K.put('ss_lamp_deck', s, side, 0.5, { len: 0.2, top: 5, reach: 0.12, solid: [0.25, 0.25, 4] });
      if (p) K.lamp(p[0], p[1] + 4, p[2]);
    }
  });
  if (lod) return;
  steps(S, 11).forEach((s, i) => {
    for (const side of W ? [L] : [1, -1])
      K.put(v & 2 ? 'bench' : 'bench_stone', s + 2.2, side, W ? 1.7 : 0.6, {
        len: 0.98,
        yaw: W ? 'out' : 'in',
        solid: [1.7, 0.5, 0.8],
        reach: 0.35,
      });
    if (W && i % 4 === 1) K.put('park_scope', s - 1.6, L, 0.62, { len: 0.3, yaw: 'out', reach: 0.3 });
  });
}

export function mews(K) {
  const { S, lod } = K,
    h = S.h;
  if (lod === 2) return;
  gates(K, 'stone');
  const LAMP = [];
  steps(S, 17).forEach((s, i) => {
    const side = i & 1 ? 1 : -1,
      at = S.snap(side, s, 1.5),
      p = K.put('lamp_iron', at, side, 0.3, { len: 0.2, top: 4.6, reach: 0.15, solid: [0.2, 0.2, 3] });
    if (p) {
      K.lamp(p[0], p[1] + 3.8, p[2]);
      LAMP.push([at, side]);
    }
  });
  /* free width beside a pot, with a pot or a lamp on the other side */ const need = passage('mews', 2 * h),
    one = 2 * h - 0.68 >= need,
    both = 2 * h - 1.36 >= need,
    lamp = 2 * h - 1.14 >= need,
    own = S.e.id & 1 ? 1 : -1;
  if (lod || !one) return;
  for (const side of both ? [1, -1] : [own])
    for (const [a, b] of S.runs(side, 0.9))
      for (let s = a + 0.5; s < b - 0.45; s += 2.4 + rnd(S, s * 5, side + 3) * 4) {
        if (!lamp && LAMP.some(([q, k]) => k !== side && Math.abs(q - s) < 0.9)) continue;
        const r = rnd(S, s * 5, side + 2);
        if (r < 0.5) K.put('ss_pot', s, side, 0.36, { len: 0.36, reach: 0.3, scale: 0.8 });
        else if (r < 0.58) K.put('ss_cat_' + 'abcd'[floor(r * 50) % 4], s, side, 0.3, { len: 0.25, reach: 0.2 });
      }
}

/** Stairs: only the landings carry something, beside the wall, so that the flight stays free. The landings come from the walkable planes of the road layer. */
export function ladder(K) {
  const { S, lod, mb } = K,
    W = sideWall(S.h),
    k = S.h - W,
    v = S.r.v || 0,
    kind = S.r.k ? (v % 5 === 0 ? 'market' : v % 5 === 1 ? 'yokocho' : 'ladder') : S.e.kind;
  if (lod || S.L < 3) return;
  const land = [];
  for (const p of K.out.walks) {
    if (p.length !== 4 || abs(p[0][1] - p[2][1]) > 0.004 || abs(p[0][1] - p[1][1]) > 0.004) continue;
    const x = (p[0][0] + p[2][0]) / 2,
      z = (p[0][2] + p[2][2]) / 2,
      m = S.project(x, z);
    if (!m || m.D > 0.35 || abs(m.y - p[0][1]) > 0.7) continue;
    const a = S.project((p[0][0] + p[1][0]) / 2, (p[0][2] + p[1][2]) / 2).s,
      b = S.project((p[2][0] + p[3][0]) / 2, (p[2][2] + p[3][2]) / 2).s;
    if (Math.hypot(p[0][0] - p[1][0], p[0][2] - p[1][2]) > 2 * k + 0.3) continue;
    land.push([min(a, b), max(a, b), p[0][1]]);
  }
  land.sort((a, b) => a[0] - b[0]);
  const free = max(1.3, passage(S.r.k ? 'ladder' : kind, 2 * S.h)),
    deep = 2 * k - free,
    pots =
      kind === 'yokocho'
        ? ['ss_beer', 'ss_stools', 'ss_lightbox', 'ss_pot']
        : kind === 'market'
          ? ['ss_crates', 'ss_pot', 'ss_trolley']
          : ['ss_pot', 'ss_pot', 'lamp_andon'],
    HALF = {
      ss_beer: [0.46, 0.17],
      ss_stools: [0.72, 0.3],
      ss_lightbox: [0.27, 0.17],
      ss_pot: [0.3, 0.28],
      ss_crates: [0.5, 0.19],
      ss_trolley: [0.56, 0.36],
      lamp_andon: [0.3, 0.3],
    };
  land.forEach(([a, b, y], i) => {
    const L = b - a;
    if (L < 1.15) return;
    const side = (i + v) & 1 ? 1 : -1;
    let s = max(a + 0.2, S.m0);
    const e = min(b - 0.2, S.L - S.m1);
    const stand = (id, len, half, o = {}) => {
      if (s + 2 * len > e || 2 * half + 0.05 > deep || S.clear(s, s + 2 * len) < 3) return false;
      if (S.door(side, s, s + 2 * len)) return false;
      const c = s + len,
        d = side * (k - half - 0.04),
        p = S.P(c, d);
      p[1] = y;
      if (K.blocked(p[0], p[2], y, 2.5, 0.2)) return false;
      const n = S.in(c, side),
        yaw = Math.atan2(n[0], n[1]) + (o.yaw || 0);
      K.emit(id, p[0], y, p[2], yaw);
      if (o.solid) K.out.block({ x: p[0], z: p[2], yaw, w: 2 * len, d: 2 * half, y0: y - 0.2, y1: y + 1.2 });
      if (probe.on)
        probe.on.push({ k: 'thing', id, e: S.e.id, s: c, d, x: p[0], y, z: p[2], reach: half, len, side, stair: 1 });
      s += 2 * len + 0.3;
      return p;
    };
    if (kind === 'market' && L > 3.2 && stand(GOODS[(v + i) % 6], 1.2, 0.52, { solid: 1 })) {
      const c = s - 0.3 - 1.2,
        p = S.P(c, side * (k - 0.56)),
        n = S.in(c, side);
      if (S.clear(c - 1.3, c + 1.3) > 3) K.emit(ROOFS[(v + i) % 5], p[0], y, p[2], Math.atan2(n[0], n[1]));
    }
    for (let j = 0; j < 4 && s < e - 0.5; j++) {
      const id = pick(pots, rnd(S, i * 9 + j, 2)),
        [len, half] = HALF[id];
      const p = stand(id, len, half, { yaw: id === 'ss_trolley' ? PI / 2 : 0 });
      if (p && id === 'lamp_andon') K.lamp(p[0], y + 2.1, p[2]);
      if (!p) s += 0.4;
    }
  });
  // lanterns on arms of slender posts that stand on the side walls
  if (S.r.c && (kind === 'yokocho' || kind === 'ladder' || kind === 'market'))
    steps(S, 9).forEach((s, i) => {
      const side = (i + v) & 1 ? 1 : -1;
      if (S.clear(s - 0.5, s + 0.5) < 4) return;
      const p = S.P(s, side * (S.h - W * 0.5), 0.52),
        n = S.in(s, side);
      if (K.blocked(p[0], p[2], p[1], 3, 0.1) || S.door(side, s - 0.2, s + 0.2)) return;
      mb.use(DARK).cyl(p[0], p[1] - 0.1, p[2], 0.03, 2.5, 5);
      const q = [p[0] + n[0] * 0.55, p[1] + 2.36, p[2] + n[1] * 0.55];
      beam(mb, [p[0], p[1] + 2.36, p[2]], [p[0] + n[0] * 0.62, p[1] + 2.36, p[2] + n[1] * 0.62], 0.035);
      K.emit(kind === 'ladder' ? 'ss_lantern_white' : 'ss_lantern_red', ...q);
      K.lamp(q[0], q[1] - 0.45, q[2]);
      if (probe.on)
        probe.on.push({ k: 'hang', id: 'lantern', e: S.e.id, x: q[0], y: q[1], z: q[2], low: q[1] - 0.68 - S.q(s).y });
    });
}
void face;
void pos;
void sin;
