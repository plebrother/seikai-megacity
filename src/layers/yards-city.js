// Yards of the city and the housing estates: squares, markets, play, gardens, sport and parking on the paved land between the houses. See yards-kit.js for the frame.
import { arch, base, strips, along, tree, paint, prop, yards, R, clamp, lerp, M, G2, H90, TAU } from './yards-kit.js';
import { bikeShed, parkedCars, plantBed, gardenShed } from '../../core/buildkit.js';
const HEDGE = { kind: 'hedge', h: 0.8 },
  WOODEN = { kind: 'wood', h: 1.1 },
  LOW = { kind: 'pipe', h: 0.9, hex: 0x9aa8b5 },
  TREES = ['tree_zelkova', 'tree_ginkgo', 'tree_sakura', 'tree_round_s', 'tree_camphor'];
/** Natural size of a tree to its scale in a bed of half width r. */
const fit = (id, r) =>
  clamp(r / { tree_zelkova: 5, tree_ginkgo: 3, tree_sakura: 4.4, tree_round_s: 1.8, tree_camphor: 6 }[id], 0.42, 1);
/** Flat disc on the ground, y above it. */
const disc = (mb, x, z, r, y, hex, mat, n) => {
  mb.use(hex, mat);
  mb.poly(
    Array.from({ length: n }, (_, i) => [x + Math.cos((i / n) * TAU) * r, z - Math.sin((i / n) * TAU) * r]),
    y,
  );
};
const lift = (lod, k = 1) => [0.03, 0.12, G2 + 0.3][lod] * k;

/** Coaches in bays with a waiting shelter. */
function coach(b, mb, lod) {
  const r = R(b, 21),
    deep = b.d > 21,
    { x } = base(b, mb, lod, { kind: 'asphalt', fence: r.chance(0.5) ? HEDGE : LOW, sides: 'rbl', wide: 9 }),
    D = deep ? 12.6 : 7.6,
    T = deep
      ? ['bus_coach', 'bus_coach', 'bus_double', 'bus_coach']
      : ['bus_mini', 'van_passenger', 'bus_mini', 'bus_mini'];
  for (const q of strips(b, D, 8, { m: 1.5, front: 6, gx: x, lane: 9 }).rows) {
    const n = Math.floor((q.x1 - q.x0) / 3.7);
    if (n < 1) continue;
    const s = (q.x1 - q.x0) / n;
    paint(
      mb,
      lod,
      Array.from({ length: n + 1 }, (_, i) => {
        const u = clamp(q.x0 + i * s, q.x0 + 0.08, q.x1 - 0.08);
        return [u - 0.06, q.z0 + 0.3, u + 0.06, q.z1];
      }),
    );
    for (let i = 0; i < n; i++) {
      const on = r.chance(0.6),
        k = r.i(0, 3),
        sd = r.i(0, 9),
        u = q.x0 + (i + 0.5) * s;
      if (!on) continue;
      if (lod === 2)
        mb.use([0xe8ecee, 0x7fb2e0, 0xe0a27c, 0xb9d6c4][sd % 4], M.PLAIN).box(
          u - 1.25,
          G2 + 0.2,
          q.z0 + 0.5,
          u + 1.25,
          3.3,
          q.z1 - 0.3,
        );
      else prop(mb, T[k], u, 0, (q.z0 + q.z1) / 2, 0, 1, sd);
    }
  }
  if (lod < 2) {
    const s = x > 0 ? -1 : 1,
      z = b.d / 2 - 1.6;
    prop(mb, 'vending_trio', s * (b.w / 2 - 3), 0, z, 0);
    prop(mb, 'bench', s * (b.w / 2 - 6), 0, z, 0);
    prop(mb, 'lamp_slim', s * (b.w / 2 - 8.4), 0, z, 0);
  }
}
/** Market square: stalls in short rows, trees in rings, tables. */
function market(b, mb, lod) {
  const r = R(b, 22),
    X = b.w / 2,
    Z = b.d / 2;
  base(b, mb, lod, { kind: r.pick(['plaza', 'brick', 'setts']), foot: true, wide: 8 });
  const T = ['ss_stall_fruit', 'ss_stall_veg', 'ss_stall_fish', 'ss_stall_flower', 'ss_stall_cloth', 'ss_stall_house'],
    P = ['ss_canopy_red', 'ss_canopy_blue', 'ss_canopy_green', 'ss_canopy_yellow'],
    HX = [0xe0644a, 0x5f8fd0, 0x6fae7c, 0xf2c33c];
  let k = r.i(0, 5);
  for (const q of strips(b, 4.2, 3.6, { m: 3.4, front: 3.4 }).rows) {
    if (q.i % 3 === 2) {
      along(q, 5, 2.4, (u) => {
        if (lod < 2) {
          prop(mb, 'park_umbrella', u, 0, q.z0 + 2, 0, 1, k);
        }
      });
      continue;
    }
    const c = r.i(0, 3);
    along(q, 3.1, 0.6, (u, i) => {
      if (r.chance(0.16)) return;
      k++;
      if (lod === 2) {
        if (i % 2) mb.use(HX[(c + i) % 4], M.PLAIN).box(u - 1.5, G2, q.z0 + 0.6, u + 1.5, 2.5, q.z1 - 0.8);
      } else {
        prop(mb, T[k % 6], u, 0, (q.z0 + q.z1) / 2, 0);
        prop(mb, P[(c + (i % 2) * 2) % 4], u, 0, (q.z0 + q.z1) / 2, 0);
      }
    });
  }
  const id = r.pick(['tree_round_s', 'tree_zelkova', 'tree_ginkgo']);
  for (const s of [-1, 1])
    for (const e of [-1, 1]) {
      tree(b, mb, lod, id, s * (X - 1.7), e * (Z - 1.8), id === 'tree_round_s' ? 0.95 : 0.5);
      if (lod < 2) prop(mb, 'lamp_globe', s * (X - 1.2), 0, e * Z * 0.35, 0);
    }
  if (lod < 2) for (const s of [-1, 1]) prop(mb, 'bench', s * (X - 1.3), 0, 0, -s * H90);
}
/** City farm: raised beds, a plastic tunnel, compost and a shed. */
function farm(b, mb, lod) {
  const r = R(b, 23),
    X = b.w / 2,
    Z = b.d / 2,
    { x } = base(b, mb, lod, {
      kind: r.chance(0.5) ? 'gravel' : 'grass',
      fence: WOODEN,
      wide: 2.6,
      foot: true,
      shut: false,
      leaf: 'wood',
    }),
    side = x > 0 ? -1 : 1,
    wide = b.w > 20 && b.d > 16;
  if (wide) {
    const u = side * (X - 3),
      n = Math.floor((b.d - 3) / 4.2);
    if (lod === 2) mb.use(0xe4f0ee, M.PLAIN).box(u - 1.9, G2, -Z + 1.4, u + 1.9, 2.4, Z - 2);
    else
      for (let i = 0; i < n; i++) {
        const z0 = -Z + 1.5 + i * 4.2;
        if (i % 3 === 2) {
          gardenShed(mb, u - 1.4, z0 + 0.4, 2.8, 2.2, 0, { wood: true }, lod);
          if (lod === 0) prop(mb, 'cty_compost', u - 0.4, 0, z0 + 3.4, 0);
        } else arches(mb, lod, u, z0, 3.6, 3.7);
      }
  }
  const q0 = { m: 1.6, front: 2.6, gx: x, lane: 2.4 };
  for (const q of strips(b, 1.3, 1.35, q0).rows) {
    if (wide) {
      if (side > 0) q.x1 = Math.min(q.x1, X - 5.8);
      else q.x0 = Math.max(q.x0, -X + 5.8);
      if (q.x1 - q.x0 < 5) continue;
    }
    if (lod === 2) {
      mb.use(q.i % 2 ? 0x6fae5c : 0x8cc66e, M.LEAVES).box(q.x0, G2, q.z0, q.x1, 0.9, q.z1);
      continue;
    }
    along(q, 5, 0.9, (u) => prop(mb, 'yd_bed', u, 0, (q.z0 + q.z1) / 2, 0));
  }
  if (lod < 2) prop(mb, 'park_tap', Math.max(0.7 - b.w / 2, x - 2.4), 0, Z - 1.7, 0);
}
/** Plastic tunnel: half round skin with hoops. */
function arches(mb, lod, x, z0, w, L) {
  const n = lod ? 4 : 8,
    h = 2.3,
    P = (i, k = 1) => {
      const a = (i / n) * Math.PI;
      return [x + Math.cos(a) * (w / 2) * k, Math.sin(a) * h * k];
    };
  mb.use(0xe6f2f0, M.PLAIN);
  for (let i = 0; i < n; i++) {
    const a = P(i),
      c = P(i + 1);
    mb.quad([a[0], a[1], z0 + L], [a[0], a[1], z0], [c[0], c[1], z0], [c[0], c[1], z0 + L]);
  }
  for (const s of [0, 1])
    for (let i = 1; i < n - 1; i++) {
      const o = P(0),
        a = P(i),
        c = P(i + 1),
        z = z0 + s * L;
      s
        ? mb.tri([o[0], o[1], z], [a[0], a[1], z], [c[0], c[1], z])
        : mb.tri([o[0], o[1], z], [c[0], c[1], z], [a[0], a[1], z]);
    }
  if (lod) return;
  mb.use(0x9aa8b5, M.PLAIN);
  for (const f of [0.02, 0.5, 0.98])
    for (let i = 0; i < n; i++) {
      const a = P(i, 1.012),
        c = P(i + 1, 1.012);
      mb.beam([a[0], a[1], z0 + f * L], [c[0], c[1], z0 + f * L], 0.05, 0.05, false);
    }
  mb.use(0x7f9cb8, M.PLAIN).box(x - 0.5, 0, z0 + L, x + 0.5, 1.75, z0 + L + 0.05, 'xXYZ');
}
/** Sports cage: hard court behind a high net. */
function cage(b, mb, lod) {
  const r = R(b, 24),
    X = b.w / 2,
    Z = b.d / 2,
    turn = b.d > b.w * 1.1,
    hex = r.pick([0x5fa0cc, 0x6db08c, 0xd18a6e, 0x7f8fc8]),
    rim = r.pick([0x7fb8a0, 0xc98f7c, 0x8fb0d0]);
  base(b, mb, lod, { hex: rim, mat: M.COURT, wide: 2.4, foot: true });
  const L = Math.min(28, (turn ? b.d : b.w) - 4.6),
    W = Math.min(15, (turn ? b.w : b.d) - 4.2, L * 0.62),
    F = (fn) => {
      mb.push();
      if (turn) mb.rotateY(H90);
      fn();
      mb.pop();
    },
    y = lift(lod);
  F(() => {
    mb.use(hex, M.COURT).box(-L / 2, y, -W / 2, L / 2, y, W / 2, 'Y');
    const Y = y + 0.025,
      q = 0.05;
    paint(
      mb,
      lod,
      [
        [-L / 2 + 0.3, -W / 2 + 0.3, L / 2 - 0.3, -W / 2 + 0.4],
        [-L / 2 + 0.3, W / 2 - 0.4, L / 2 - 0.3, W / 2 - 0.3],
        [-L / 2 + 0.3, -W / 2 + 0.41, -L / 2 + 0.4, W / 2 - 0.41],
        [L / 2 - 0.4, -W / 2 + 0.41, L / 2 - 0.3, W / 2 - 0.41],
        [-q, -W / 2 + 0.41, q, W / 2 - 0.41],
        [L / 2 - 5.8, -2.4, L / 2 - 0.41, -2.3],
        [L / 2 - 5.8, 2.3, L / 2 - 0.41, 2.4],
        [L / 2 - 5.9, -2.4, L / 2 - 5.81, 2.4],
        [-L / 2 + 0.41, -2.4, -L / 2 + 5.8, -2.3],
        [-L / 2 + 0.41, 2.3, -L / 2 + 5.8, 2.4],
        [-L / 2 + 5.81, -2.4, -L / 2 + 5.9, 2.4],
      ],
      0xf8f8f4,
      Y,
    );
    if (lod < 2) for (const s of [-1, 1]) prop(mb, 'park_hoop', s * (L / 2 - 0.4), 0, 0, -s * H90);
  });
  const x0 = -X + 0.9,
    x1 = X - 0.9,
    z0 = -Z + 0.9,
    z1 = Z - 0.9,
    H = 4.2;
  if (lod === 2) return;
  const gx = clamp(b.gate ?? 0, x0 + 2, x1 - 2),
    net = (a, c, d, e, y0) => {
      const l = Math.hypot(d - a, e - c);
      mb.use(0x7fa394, M.MESH);
      const U = [
        [0, y0],
        [l, y0],
        [l, H],
        [0, H],
      ];
      mb.quad([a, y0, c], [d, y0, e], [d, H, e], [a, H, c], U).quad([d, y0, e], [a, y0, c], [a, H, c], [d, H, e], U);
      mb.use(0x5f8f80, M.PLAIN);
      if (lod === 0) {
        const n = Math.max(1, Math.round(l / 3));
        for (let i = 0; i <= n; i++) mb.cyl(lerp(a, d, i / n), 0, lerp(c, e, i / n), 0.05, H, 5, { cap: false });
      }
      mb.beam([a, H, c], [d, H, e], 0.08, 0.08, false);
    };
  net(x0, z1, gx - 1.1, z1, 0.06);
  net(gx + 1.1, z1, x1, z1, 0.06);
  net(gx - 1.1, z1, gx + 1.1, z1, 2.3);
  net(x1, z1, x1, z0, 0.06);
  net(x1, z0, x0, z0, 0.06);
  net(x0, z0, x0, z1, 0.06);
  prop(mb, 'bench', x0 + 2.4, 0, z0 + 0.7, 0);
  prop(mb, 'yd_mast', x1 - 0.7, 0, z0 + 0.7, -2.3, 0.6);
}
/** Playground: soft ground in two colours, things to climb, benches below trees. */
function play(b, mb, lod) {
  const r = R(b, 25),
    X = b.w / 2,
    Z = b.d / 2,
    grass = r.chance(0.7),
    c = r.pick([
      [0xe8b48c, 0x7fb8d8],
      [0x8fc7b0, 0xf2d08a],
      [0xe79a8a, 0xf2dcb0],
      [0x9fb8e0, 0xc9e0a4],
    ]),
    { x } = base(b, mb, lod, {
      kind: grass ? 'grass' : 'sand',
      fence: r.chance(0.6) ? HEDGE : LOW,
      wide: 2.6,
      foot: true,
    });
  const A = Math.min(X, Z),
    big = Math.min(A - 2.4, 8),
    T = r.pick([
      ['park_combo', 'park_swing', 'park_spring', 'park_spring'],
      ['park_octopus', 'park_seesaw', 'park_swing', 'park_spring'],
      ['park_dome', 'park_slide', 'park_sandpit', 'park_seesaw'],
      ['park_slide', 'park_swing', 'park_tires', 'park_sandpit'],
    ]),
    wide = b.w >= b.d,
    S = Math.max(0, (wide ? X : Z) - big - 2),
    P = (t, v = 0) => (wide ? [t, v] : [v, t]);
  const [ax, az] = P(-S * 0.62),
    [bx, bz] = P(S * 0.62),
    two = S > 5;
  if (lod < 2) {
    yards(mb, clamp(x, -X + 1.3, X - 1.3) - 1, 0, clamp(x, -X + 1.3, X - 1.3) + 1, Z - 0.7, lift(lod, 0.6), [], {
      kind: 'paving',
    });
  }
  disc(mb, ax, az, big, lift(lod, 2), c[0], M.COURT, lod ? 10 : 24);
  if (two) disc(mb, bx, bz, big * 0.8, lift(lod, 2) + [0.025, 0.12, 0.3][lod], c[1], M.COURT, lod ? 10 : 22);
  if (lod < 2) {
    const h = lift(lod, 2) * (lod ? 0 : 1);
    prop(mb, T[0], ax, h, az, r.f(0, 6), big > 5.5 ? 1 : 0.8);
    if (two) {
      prop(mb, T[1], bx - big * 0.3, h, bz, r.f(-0.4, 0.4), big > 6 ? 1 : 0.8, 1);
      prop(mb, T[2], bx + big * 0.45, h, bz + big * 0.3, r.f(0, 6), 0.8);
    } else prop(mb, T[3], ax + big * 0.6, h, az + big * 0.5, 0, 0.9);
    for (const s of [-1, 1]) {
      const [u, v] = P(0, s * ((wide ? Z : X) - 1.3));
      if (Math.abs(u - x) > 2.6 || v < 0) prop(mb, 'bench', u, 0, v, wide ? (s > 0 ? Math.PI : 0) : -s * H90);
    }
    prop(mb, 'park_clock', clamp(x + 2.4, -X + 1.4, X - 1.4), 0, Z - 1.6, 0);
  }
  const id = r.pick(['tree_sakura', 'tree_zelkova', 'tree_round_s']),
    q = fit(id, 3.2);
  for (const s of [-1, 1])
    for (const e of [-1, 1]) {
      const u = s * (X - 2.5),
        v = e * (Z - 2.5);
      if (
        Math.hypot(u - ax, v - az) > big * 0.9 + 1 &&
        (!two || Math.hypot(u - bx, v - bz) > big * 0.7 + 1) &&
        !(e > 0 && Math.abs(u - x) < 3)
      )
        tree(b, mb, lod, id, u, v, q);
    }
}
/** Garden square: lawns between ways, a place in the middle, trees and benches. */
function square(b, mb, lod) {
  const r = R(b, 26),
    X = b.w / 2,
    Z = b.d / 2,
    gx = clamp(b.gate ?? 0, -X * 0.4, X * 0.4),
    p = 1.3,
    q = clamp(Math.min(X, Z) * 0.42, 2.4, 5),
    e = 1.1,
    A = [];
  for (const s of [-1, 1])
    for (const t of [-1, 1]) {
      const x0 = s < 0 ? -X + e : gx + p,
        x1 = s < 0 ? gx - p : X - e,
        z0 = t < 0 ? -Z + e : p,
        z1 = t < 0 ? -p : Z - e;
      if (x1 - x0 > 1.5 && z1 - z0 > 1.5) A.push({ x0, x1, z0, z1, kind: 'grass' });
    }
  base(b, mb, lod, { kind: r.pick(['paving', 'plaza', 'brick', 'gravel']), yards: A, foot: true, wide: 3.4 });
  const T = [r.pick(TREES), r.pick(TREES)],
    mid = r.pick(['park_fountain', 'park_sculpt', 'flowerbed', 'park_wisteria', 'ss_sculpt_ring', 'park_clock']);
  disc(mb, gx, 0, q, lift(lod, 2), r.pick([0xe7dccb, 0xd9b59c, 0xd6dade]), M.PAVING, lod ? 10 : 24);
  if (lod < 2) {
    prop(mb, mid, gx, lod ? 0 : 0.06, 0, 0, mid === 'park_fountain' ? clamp((q - 1.4) / 7, 0.2, 0.55) : 1);
    for (const a of [0.785, 2.356, 3.927, 5.498])
      prop(
        mb,
        'bench',
        gx + Math.cos(a) * (q - 0.8),
        lod ? 0 : 0.06,
        Math.sin(a) * (q - 0.8),
        Math.atan2(-Math.cos(a), -Math.sin(a)),
      );
    for (const s of [-1, 1])
      prop(mb, 'lamp_globe', clamp(gx + s * (q + 1), 0.6 - b.w / 2, b.w / 2 - 0.6), 0, q * 0.4 + 1.6, 0);
  }
  A.forEach((a, k) => {
    const w = a.x1 - a.x0,
      d = a.z1 - a.z0,
      id = T[k % 2],
      m = Math.min(w, d),
      s = fit(id, Math.max(1.6, m * 0.42)),
      n = clamp(Math.round((w * d) / 75), 1, 4),
      long = w > d;
    for (let i = 0; i < n; i++) {
      const f = (i + 0.5) / n,
        u = long ? lerp(a.x0, a.x1, f) : (a.x0 + a.x1) / 2 + r.f(-0.2, 0.2) * w,
        v = long ? (a.z0 + a.z1) / 2 + r.f(-0.2, 0.2) * d : lerp(a.z0, a.z1, f);
      if (Math.hypot(u - gx, v) > q + 1.6 && (lod < 2 || i === 0)) tree(b, mb, lod, id, u, v, s);
    }
    if (lod < 2 && m > 3) {
      const fx = a.x0 < gx ? a.x1 - 1.6 : a.x0 + 1.6,
        fz = a.z0 < 0 ? a.z0 + 1.6 : a.z1 - 1.6;
      prop(mb, 'flowerbed', fx, 0, fz, 0, 0.9, k);
    }
  });
}
/** Roofed bicycle stands with trees between them. */
function bikes(b, mb, lod) {
  const r = R(b, 27),
    X = b.w / 2,
    Z = b.d / 2,
    { x } = base(b, mb, lod, { kind: r.pick(['paving', 'brick', 'concrete']), foot: true, wide: 5 }),
    hex = r.pick([0x8b99a8, 0x6f9a86, 0x7f8fb0]);
  strips(b, 2.2, 2.7, { m: 1.6, front: 3, gx: x, lane: 3 }).rows.forEach((q, i) => {
    if (i % 5 === 3 || q.x1 - q.x0 < 4) {
      if (lod < 2)
        plantBed(
          mb,
          q.x0,
          q.z0,
          q.x1,
          q.z1,
          0,
          { trees: Math.max(1, Math.round((q.x1 - q.x0) / 6)), kind: 'round', h: [3.4, 4.6] },
          r,
          lod,
        );
      else mb.use(0x78ba62, M.LEAVES).box(q.x0, G2, q.z0, q.x1, 2.2, q.z1);
      return;
    }
    if (lod === 2) mb.use(0xa9c4d8, M.ROOF_METAL).box(q.x0, 1.9, q.z0, q.x1, 2.15, q.z1);
    else bikeShed(mb, q.x0, q.x1, q.z0 + 0.1, 0, { fill: 0.75, hex }, r, lod);
  });
  if (lod < 2) {
    prop(mb, 'lamp_slim', x - 2.1, 0, Z - 1.2, 0);
    prop(mb, 'parking_meter', x + 2.2, 0, Z - 1.2, 0);
  }
  void X;
}
/** Car park below solar roofs. */
function pvpark(b, mb, lod) {
  const r = R(b, 28),
    { x } = base(b, mb, lod, { kind: 'asphalt', fence: HEDGE, wide: 6 }),
    S = strips(b, 5, 6, { m: 1.5, front: 6, gx: x, lane: 6, pair: false });
  for (const q of S.rows) {
    const h = 2.75,
      t = 0.6,
      n = Math.max(2, Math.round((q.x1 - q.x0) / 7.5));
    if (lod < 2) parkedCars(mb, q.x0, q.x1, q.z0, 0, { fill: 0.65 }, r, lod);
    const y = lod > 1 ? 2.4 : h;
    mb.use(0x46699c, M.SOLAR);
    const a = [q.x0, y, q.z1],
      c = [q.x1, y, q.z1],
      d = [q.x1, y + t, q.z0],
      e = [q.x0, y + t, q.z0],
      dn = (p, k = 0.16) => [p[0], p[1] - k, p[2]];
    mb.quad(a, c, d, e);
    mb.use(0xdde2e5, M.PLAIN)
      .quad(dn(a), dn(c), c, a)
      .quad(dn(c), dn(d), d, c)
      .quad(dn(d), dn(e), e, d)
      .quad(dn(e), dn(a), a, e)
      .quad(dn(e), dn(d), dn(c), dn(a));
    if (lod < 2) {
      mb.use(0x9aa8b5, M.PLAIN);
      for (let i = 0; i < n; i++) {
        const u = lerp(q.x0 + 0.3, q.x1 - 0.3, i / (n - 1));
        mb.cbox(u, 0, q.z0 + 0.08, 0.16, y + t * 0.95 - 0.16, 0.16, 'xXzZ');
      }
    }
  }
  if (lod < 2) {
    prop(mb, 'sign_parking', Math.min(b.w / 2 - 0.7, x + 3.9), 0, b.d / 2 - 1, 0);
    prop(mb, 'parking_meter', Math.max(0.7 - b.w / 2, x - 3.9), 0, b.d / 2 - 1.2, 0);
  }
}
/** Food trucks around tables. */
function trucks(b, mb, lod) {
  const r = R(b, 29),
    X = b.w / 2,
    Z = b.d / 2,
    { x } = base(b, mb, lod, { kind: r.pick(['plaza', 'wood', 'brick']), foot: true, wide: 6 }),
    n = clamp(Math.floor((b.w - 5) / 7), 1, 6);
  for (let i = 0; i < n; i++) {
    const u = lerp(-X, X, (i + 0.5) / n);
    if (lod === 2)
      mb.use([0xe0644a, 0xf2c33c, 0x6fb0a0, 0x5f8fd0][i % 4], M.PLAIN).box(
        u - 2.4,
        G2,
        -Z + 1.6,
        u + 2.4,
        2.8,
        -Z + 3.8,
      );
    else prop(mb, i % 3 === 2 ? 'park_tent' : 'park_foodtruck', u, 0, -Z + 3, 0, 1, i);
  }
  const nz = Math.floor((b.d - 9) / 4.2),
    nx = Math.max(1, Math.floor((b.w - 5) / 4.6));
  if (lod < 2)
    for (let j = 0; j < Math.min(4, nz); j++)
      for (let i = 0; i < Math.min(8, nx); i++)
        if (r.chance(0.7))
          prop(
            mb,
            r.chance(0.6) ? 'park_umbrella' : 'park_table',
            lerp(-X + 2, X - 2, (i + 0.5) / nx),
            0,
            -Z + 7.6 + j * 4.2,
            r.f(0, 6),
            1,
            i + j,
          );
  for (const s of [-1, 1]) tree(b, mb, lod, 'tree_round_s', s * (X - 1.7), Z - 1.8, 0.9);
  if (lod < 2) for (const s of [-1, 1]) prop(mb, 'lamp_globe', s * (X - 1.2), 0, 0, 0);
  void x;
}
/** Skate park. */
function skate(b, mb, lod) {
  const r = R(b, 30),
    X = b.w / 2,
    Z = b.d / 2,
    { x } = base(b, mb, lod, {
      hex: r.pick([0xc9ced4, 0xb9c4cf, 0xd6d0c6]),
      mat: M.CONCRETE,
      fence: LOW,
      sides: 'rbl',
      foot: true,
      wide: 5,
    }),
    hex = r.pick([0xe0644a, 0x5fa0cc, 0xf0b84a]);
  if (lod < 2) {
    yards(mb, -X * 0.7, -Z * 0.55, X * 0.7, Z * 0.1, lift(lod), [], { hex, mat: M.COURT });
    for (let i = 0; i < Math.max(1, Math.floor((b.w - 6) / 7)); i++)
      prop(mb, 'yd_kicker', -X + 5.5 + i * 7, lod ? 0 : 0.02, -Z * 0.2, H90, 1, i + (b.seed & 3));
    prop(mb, 'park_ramp', -X + 3, 0, -Z + 2.6, 0);
    prop(mb, 'park_ramp', X - 3, 0, -Z + 2.6, 0);
    prop(mb, 'park_rail', 0, 0, Z * 0.45, H90);
    prop(mb, 'bench', X - 1.2, 0, Z * 0.3, -H90);
    prop(mb, 'yd_mast', -X + 0.9, 0, 0, H90, 0.6);
  }
  tree(b, mb, lod, 'tree_round_s', (x > 0 ? -1 : 1) * (X - 2), Z - 2, 1);
}
export const archetypes = [
  arch('coach', '旅游大巴停车场', [16, 60], [14, 48], 'coach', coach),
  arch('market', '集市广场', [15, 60], [13, 48], 'market', market),
  arch('farm', '城市农园', [11, 60], [11, 48], 'farm', farm),
  arch('cage', '笼式球场', [15, 40], [11, 40], 'cage', cage),
  arch('play', '儿童游戏场', [10, 60], [10, 48], 'play', play),
  arch('square', '街心花园', [11, 60], [11, 60], 'square', square),
  arch('bikes', '自行车停车场', [10, 36], [10, 30], 'bikes', bikes),
  arch('pvpark', '光伏车棚停车场', [15, 60], [14, 48], 'pvpark', pvpark),
  arch('trucks', '餐车广场', [14, 50], [14, 40], 'trucks', trucks),
  arch('skate', '滑板公园', [18, 44], [14, 34], 'skate', skate),
];
