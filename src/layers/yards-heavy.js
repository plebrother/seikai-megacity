// Yards of the port and the industrial quarters: what fills the land between the works. See yards-kit.js for the frame.
import {
  arch,
  base,
  strips,
  along,
  boxes,
  car1,
  shed,
  heap,
  tree,
  weeds,
  paint,
  masts,
  prop,
  R,
  clamp,
  lerp,
  M,
  CW,
  BOX,
  G2,
  H90,
} from './yards-kit.js';
const MESH = { kind: 'mesh', h: 2.1, hex: 0x8fa3b2 },
  GREEN = { kind: 'mesh', h: 1.9, hex: 0x6f9a86 },
  PANEL = { kind: 'metal', h: 2, hex: 0xb9c6cf },
  BLOCK = { kind: 'block', h: 1.6 };
const gateX = (b, w = 6.5) => clamp(b.gate ?? 0, -b.w / 2 + w / 2 + 0.8, b.w / 2 - w / 2 - 0.8);

/** New cars in long rows, the same model side by side. */
function cars(b, mb, lod) {
  const r = R(b, 1),
    { x } = base(b, mb, lod, {
      kind: 'asphalt',
      hex: r.pick([0x9aa1ab, 0xa4aab2, 0xb2b7bd]),
      mat: M.ASPHALT,
      fence: MESH,
      shut: false,
      wide: 8,
    }),
    S = strips(b, 5, 6.2, { m: 1.6, gx: x, pair: true, lane: 7 }),
    KIND = ['car_compact', 'car_sedan', 'car_suv', 'car_kei', 'car_wagon', 'van_delivery', 'car_minivan'];
  let left = 120;
  for (const q of S.rows) {
    const k = r.i(0, 6),
      c = r.i(0, 7),
      mix = r.chance(0.3),
      empty = r.chance(0.12),
      dir = q.i % 2 ? 1 : -1,
      fill = r.f(0.7, 1),
      z = (q.z0 + q.z1) / 2;
    if (lod === 2) {
      if (!empty) {
        mb.use([0xe4e8ea, 0xb9cbe0, 0xd9cfc8, 0xc3ccd6][c % 4], M.PLAIN).box(
          q.x0,
          G2,
          z - 1.7,
          lerp(q.x0, q.x1, fill),
          1.3,
          z + 1.7,
        );
      }
      continue;
    }
    const n = Math.floor((q.x1 - q.x0) / 2.45),
      s = (q.x1 - q.x0) / n,
      L = [[q.x0, q.z0 + (dir < 0 ? 0 : 0.08), q.x1, q.z0 + (dir < 0 ? 0.08 : 0.16)]];
    for (let i = 0; i <= n; i += 1) {
      const u = clamp(q.x0 + i * s, q.x0 + 0.05, q.x1 - 0.05);
      L.push([u - 0.04, q.z0 + 0.2, u + 0.04, q.z1 - 0.1]);
    }
    paint(mb, lod, L);
    for (let i = 0; i < n; i++) {
      const on = !empty && i / n < fill,
        j = mix ? r.i(0, 7) : c;
      if (!on || left <= 0) continue;
      left--;
      const u = q.x0 + (i + 0.5) * s;
      if (lod) car1(mb, u, z, dir, mix ? j : c);
      else prop(mb, KIND[k], u, 0, z, dir > 0 ? 0 : Math.PI, 1, mix ? j : c);
    }
  }
  masts(b, mb, lod, x);
  if (lod < 2 && b.w > 24) prop(mb, 'con_office_s', b.w / 2 - 3.2, 0, b.d / 2 - 4.2, 0, 1, 1);
}
/** Logs, sawn timber and a saw shed. */
function timber(b, mb, lod) {
  const r = R(b, 2),
    { x } = base(b, mb, lod, {
      kind: 'gravel',
      hex: r.pick([0xd3c7ae, 0xcdbf9f, 0xd8cdb8]),
      mat: M.GRAVEL,
      fence: r.chance(0.5) ? GREEN : PANEL,
      shut: false,
    }),
    hall = b.w > 34 && b.d > 26,
    X = b.w / 2,
    Z = b.d / 2,
    hx = x > 0 ? [-X + 1.6, -X + 1.6 + Math.min(22, b.w * 0.34)] : [X - 1.6 - Math.min(22, b.w * 0.34), X - 1.6];
  if (hall)
    shed(
      mb,
      lod,
      b,
      hx[0],
      -Z + 1.6,
      hx[1],
      -Z + 11.5,
      5.4,
      r.pick([0xe9dcc3, 0xcfdcd2, 0xb9cbd8]),
      r.pick([0xb5614c, 0x6e8a78, 0x5f7f9a]),
    );
  for (const q of strips(b, 5.6, 5.4, { gx: x }).rows) {
    const k = r.chance(0.55),
      sd = r.i(0, 3);
    if (hall && q.z0 < -Z + 13 && q.x1 > hx[0] - 1 && q.x0 < hx[1] + 1) {
      if (hx[0] < 0) q.x0 = hx[1] + 1.5;
      else q.x1 = hx[0] - 1.5;
      if (q.x1 - q.x0 < 7) continue;
    }
    const zc = (q.z0 + q.z1) / 2;
    if (lod === 2) {
      mb.use(k ? 0xb08a64 : 0xe6d8bc, M.WOOD).box(q.x0, G2, zc - 1.9, q.x1, 2.5, zc + 1.9);
      continue;
    }
    if (k)
      along(q, 6.2, 0.6, (u, i) => {
        if (r.chance(0.88)) prop(mb, 'yd_logs', u, 0, zc, i % 2 ? Math.PI : 0, 1, 0);
      });
    else
      along(q, 4.6, 0.7, (u, i) => {
        for (const e of [-1, 1])
          if (r.chance(0.85)) prop(mb, 'yd_lumber', u, 0, zc + e * 1.45, 0, 1, (sd + (i >> 1)) % 4);
      });
  }
  if (lod < 2) {
    prop(mb, 'forklift', x + 1.6, 0, Z - 5.5, 1.2, 1, 2);
    masts(b, mb, lod, x, 0.8);
  }
}
/** Pipes, beams and coils below a portal crane. */
function steel(b, mb, lod) {
  const r = R(b, 3),
    { x } = base(b, mb, lod, { kind: 'concrete', hex: 0xc6cbcf, mat: M.CONCRETE, fence: MESH, shut: false }),
    S = strips(b, 7.6, 5, { gx: x, m: 1.8 }),
    hex = r.pick([0xf2c33c, 0xe0644a, 0x4f86c9, 0x5fae86]),
    T = ['yd_pipes', 'yd_beams', 'yd_pipes_b', 'yd_coils'],
    off = r.i(0, 3);
  S.rows.forEach((q, n) => {
    const id = T[(n + off) % 4],
      zc = (q.z0 + q.z1) / 2;
    if (lod === 2) {
      mb.use([0x93a5b5, 0xb0755c, 0x6fa3c4, 0xaebac6][(n + off) % 4], M.PLAIN).box(
        q.x0,
        G2,
        zc - 2.6,
        q.x1,
        2,
        zc + 2.6,
      );
      return;
    }
    if (id === 'yd_coils')
      along(q, 2.2, 1, (u) => {
        if (r.chance(0.85)) prop(mb, id, u, 0, zc, 0);
      });
    else
      along(q, id === 'yd_beams' ? 7.4 : 7.6, 1, (u) => {
        for (const e of id === 'yd_beams' ? [-2.2, 0.4, 2.9] : [-1.95, 2.2])
          if (r.chance(0.86)) prop(mb, id, u, 0, zc + e * 0.85, 0, id === 'yd_beams' ? 0.92 : 0.9);
      });
  });
  if (b.w > 26 && b.d > 24 && S.rows.length > 1) {
    const q = S.rows.find((e) => e.i === Math.min(1, S.rows[S.rows.length - 1].i)),
      z0 = q.z0 - 2.2,
      z1 = q.z1 + 2.2,
      u = lerp(q.x0 + 4, q.x1 - 4, r.f(0.2, 0.8)),
      h = 9.5,
      y = lod > 1 ? G2 : 0;
    mb.use(hex, M.PLAIN);
    for (const z of [z0, z1]) {
      if (lod) mb.box(u - 1.6, y, z - 0.25, u + 1.6, h, z + 0.25, 'xXzZ');
      else {
        for (const e of [-1, 1]) mb.beam([u + e * 2.4, 0.5, z], [u + e * 0.7, h, z], 0.4, 0.5);
        mb.box(u - 3, 0.12, z - 0.3, u + 3, 0.7, z + 0.3);
      }
    }
    mb.box(u - 0.8, h, z0 - 2, u + 0.8, h + 1.1, z1 + 2, 'xXyYzZ');
    if (lod === 0) {
      mb.use(0xdde2e5, M.METAL_PANEL).box(
        u - 1.1,
        h - 1.3,
        (z0 + z1) / 2 - 0.9,
        u + 1.1,
        h - 0.02,
        (z0 + z1) / 2 + 0.9,
        'xXyzZ',
      );
      mb.use(0x6f7a8c, M.PLAIN);
      for (const e of [-0.4, 0.4]) mb.cbox(u + e, 5, (z0 + z1) / 2, 0.05, h - 6.3, 0.05, 'xXzZ');
      mb.use(hex, M.PLAIN).box(u - 3, 4.7, (z0 + z1) / 2 - 0.15, u + 3, 5, (z0 + z1) / 2 + 0.15, 'xXyYzZ');
      mb.use(0x8f97a3, M.PLAIN);
      for (const z of [z0, z1])
        for (const [a, c] of S.lane
          ? [
              [q.x0, u - 3.1],
              [u + 3.1, q.x1],
            ]
          : [
              [q.x0, u - 3.1],
              [u + 3.1, q.x1],
            ])
          if (c > a + 0.5) mb.box(a, 0, z - 0.06, c, 0.12, z + 0.06, 'xXYzZ');
    }
  }
  masts(b, mb, lod, x);
}
/** Sidings with wagons, a loading lane with containers and a stacker. */
function rail(b, mb, lod) {
  const r = R(b, 4),
    X = b.w / 2,
    Z = b.d / 2,
    n = clamp(Math.floor((b.d * 0.5) / 5.4), 1, 4),
    zt = -Z + 1.6,
    z1 = zt + n * 5.2,
    { x } = base(b, mb, lod, {
      kind: 'asphalt',
      hex: 0xb4b9c0,
      mat: M.ASPHALT,
      yards: [{ x0: -X, z0: -Z, x1: X, z1, hex: 0xc2b8a8, mat: M.GRAVEL }],
      fence: MESH,
      shut: false,
      wide: 8,
    }),
    W = ['train_cont_a', 'train_cont_b', 'train_cont_c', 'train_hopper', 'train_tank'],
    y = lod > 1 ? G2 : 0;
  for (let i = 0; i < n; i++) {
    const z = zt + 2.4 + i * 5.2,
      hop = r.chance(0.3) ? r.i(3, 4) : 0,
      a = r.f(0, 0.35),
      e = r.f(0.6, 1),
      empty = r.chance(0.15),
      dx = X - 3.4;
    if (lod === 0) {
      mb.use(0x8f8378, M.CONCRETE);
      for (let u = -dx; u < dx; u += 1.25) mb.cbox(u, 0, z, 0.26, 0.07, 2.4);
    }
    mb.use(0x8d6f60, M.PLAIN);
    if (lod < 2) for (const k of [-0.72, 0.72]) mb.box(-dx, 0.075, z + k - 0.05, dx, 0.23, z + k + 0.05, 'xXYzZ');
    if (lod < 2) for (const s of [-1, 1]) prop(mb, 'yd_buffer', s * (dx + 0.25), 0.05, z, -s * H90);
    if (empty) continue;
    const L = hop ? 14.4 : 20.8,
      m = Math.floor((2 * dx - 2) / L);
    for (let k = 0; k < m; k++) {
      const f = (k + 0.5) / m;
      if (f < a || f > e + 0.01) continue;
      const u = -dx + 1 + (k + 0.5) * L;
      if (lod === 2)
        mb.use(hop ? 0x8a94a0 : BOX[(k * 5 + i) % 12], M.PLAIN).box(
          u - L * 0.46,
          y + 0.6,
          z - 1.25,
          u + L * 0.46,
          3.7,
          z + 1.25,
        );
      else prop(mb, hop ? W[hop] : W[(k + i) % 3], u, 0.23, z, H90, 1, k);
    }
  }
  const q = { x0: -X + 2, x1: X - 2 };
  for (let z = z1 + 8.5; z + 1.4 < Z - 6; z += 2.8) {
    let c = r.i(0, 11);
    along(q, 12.2, 0.5, (u) => {
      const h = r.i(0, 3);
      if (r.chance(0.6)) c = r.i(0, 11);
      if (Math.abs(u - x) > 10) boxes(mb, lod, u, z, 12.19, h, [BOX[c], BOX[(c + 3) % 12], BOX[(c + 7) % 12]], y);
    });
    if (r.chance(0.5)) break;
  }
  if (lod < 2 && b.w > 26) {
    prop(
      mb,
      'yd_stacker',
      clamp(x * 0.4 + 6, -X + 8, X - 8),
      0,
      z1 + 4.4,
      H90 * (r.chance(0.5) ? 1 : -1),
      1,
      r.i(0, 3),
    );
    masts(b, mb, lod, x);
  }
}
/** Solar field on grass or gravel. */
function solar(b, mb, lod) {
  const r = R(b, 5),
    grass = r.chance(0.65),
    { x } = base(b, mb, lod, { kind: grass ? 'grass' : 'gravel', fence: GREEN, shut: true, wide: 4 }),
    S = strips(b, 3.4, 2.6, { m: 2.2, front: 5, lane: 4, gx: x });
  let u0 = null;
  for (const q of S.rows) {
    const z = (q.z0 + q.z1) / 2;
    if (lod === 2) {
      const h = 0.7;
      mb.use(0x46699c, M.SOLAR).quad(
        [q.x0, G2 + 0.3, z + 1.55],
        [q.x1, G2 + 0.3, z + 1.55],
        [q.x1, G2 + 0.3 + 1.4, z - 1.55],
        [q.x0, G2 + 0.3 + 1.4, z - 1.55],
      );
      void h;
      continue;
    }
    along(q, 11.9, 0.35, (u) => prop(mb, 'yd_solar', u, 0, z, 0));
    if (u0 === null) u0 = q;
  }
  if (lod < 2) {
    prop(mb, 'cty_inverter', x + (x > 0 ? -4.6 : 4.6), 0, b.d / 2 - 2.8, 0);
    if (lod === 0) weeds(mb, r, -b.w / 2 + 1, b.d / 2 - 2.5, b.w / 2 - 1, b.d / 2 - 0.6, 14);
  }
}
/** Store of building materials. */
function stuff(b, mb, lod) {
  const r = R(b, 6),
    { x } = base(b, mb, lod, {
      kind: 'concrete',
      hex: r.pick([0xcdd0cf, 0xc4c9cf, 0xd2cec4]),
      mat: M.CONCRETE,
      fence: r.chance(0.5) ? BLOCK : GREEN,
      shut: false,
    }),
    T = [
      ['yd_drum', 2.3, 1.5, 0xd9a878],
      ['yd_rings', 3.9, 0, 0xcbd3da],
      ['yd_lumber', 4.7, 0, 0xe8dcc0],
      ['yd_pipes_b', 7.6, 0, 0x6fa3c4],
      ['con_blocks', 3, 0, 0xc9ced0],
      ['yd_bales', 5.2, 0, 0xd9d2c0],
      ['con_bags', 3, 0, 0xe4e0d4],
      ['con_rebar', 7, 0, 0xb0755c],
    ];
  let k = r.i(0, 7);
  for (const q of strips(b, 4.4, 4.6, { gx: x }).rows) {
    let u = q.x0;
    const zc = (q.z0 + q.z1) / 2;
    while (u < q.x1 - 4) {
      const [id, w, two, hex] = T[k % 8],
        m = r.i(2, 4),
        L = Math.min(q.x1 - u, m * w);
      k += 3;
      if (lod === 2) mb.use(hex, M.PLAIN).box(u, G2, zc - 1.5, u + L * 0.95, 2.2, zc + 1.5);
      else
        for (let i = 0; i < Math.floor(L / w); i++)
          for (const e of two ? [-two * 0.86, two * 0.86] : [0])
            if (r.chance(0.86))
              prop(mb, id, u + (i + 0.5) * w, 0, zc + e, 0, id === 'yd_drum' ? r.f(0.82, 1.05) : 1, k + i);
      u += L + 1.2;
    }
  }
  if (lod < 2) {
    prop(mb, 'forklift', x - 1.8, 0, b.d / 2 - 5, -0.7, 1, 1);
    if (b.w * b.d > 700) prop(mb, 'con_office_s', b.w / 2 - 2.3, 0, b.d / 2 - 4.4, -H90, 1, 2);
  }
}
/** Land that waits for a new works: fence, board, hut, weeds and heaps. */
function vacant(b, mb, lod) {
  const r = R(b, 7),
    X = b.w / 2,
    Z = b.d / 2,
    P = Array.from({ length: 6 }, (_, i) => [
      lerp(-X, X, (i + r.f(0.1, 0.9)) / 6),
      r.f(-Z * 0.8, Z * 0.7),
      b.w * r.f(0.07, 0.16),
      b.d * r.f(0.1, 0.24),
      r.f(0, 6),
      r.pick([0x9dcf76, 0xaed07c, 0xbcd088, 0xb2c98a]),
    ]);
  const { x } = base(b, mb, lod, {
    kind: 'soil',
    hex: r.pick([0xcdbd9a, 0xd3c6a6, 0xc6b796]),
    mat: M.GRAVEL,
    fence: r.chance(0.5) ? { kind: 'metal', h: 2.4, hex: r.pick([0xeef1ee, 0xcfe0d6, 0xd6e2ec]) } : { ...MESH, h: 1.8 },
    shut: true,
  });
  const s = x > 0 ? -1 : 1;
  // patches of grass with an uneven rim, each a little higher than the one before
  P.forEach(([u, v, w, d, t, hex], i) => {
    const n = lod ? 9 : 16,
      y = [0.02, 0.1, G2 + 0.25][lod] + i * [0.016, 0.03, 0.06][lod],
      q = Math.min(w, X - Math.abs(u) - 0.6),
      e = Math.min(d, Z - Math.abs(v) - 0.6);
    if (q < 1 || e < 1) return;
    mb.use(hex, M.GRASS).poly(
      Array.from({ length: n }, (_, k) => {
        const a = (k / n) * Math.PI * 2,
          c = 0.8 + 0.2 * Math.sin(a * 3 + t) * Math.cos(a * 2 - t);
        return [u + Math.cos(a) * q * c, v - Math.sin(a) * e * c];
      }),
      y,
    );
  });
  for (let i = 0; i < (b.w * b.d > 900 ? 3 : 1); i++) {
    const q = r.f(1.5, Math.max(1.6, Math.min(4.2, b.d * 0.13, X * 0.2)));
    heap(
      mb,
      lod,
      -s * lerp(-0.7, 0.7, (i + 0.5) / 3) * X,
      -Z + q + 4 + r.f(0, 2),
      q,
      q * 0.75,
      r.pick([0xb59a74, 0xc6b590, 0x9d8a6c]),
      M.SOIL,
    );
  }
  for (let i = 0; i < 4; i++) {
    const u = lerp(-X + 3, X - 3, (i + r.f(0.2, 0.8)) / 4),
      id = r.pick(['tree_round_s', 'tree_round_s', 'tree_zelkova']);
    if (b.w > 20) tree(b, mb, lod, id, u, -Z + 2.6, id === 'tree_round_s' ? 0.8 : 0.42);
  }
  if (lod < 2) {
    prop(mb, 'yd_board', clamp(x + s * 7, -X + 3.2, X - 3.2), 0, Z - 1.5, 0, 1, r.i(0, 3));
    if (b.w > 26 && b.d > 20) {
      prop(mb, 'con_office_s', s * (X - 5), 0, Z - 6.5, 0, 1, r.i(0, 4));
      prop(
        mb,
        r.pick(['con_excavator', 'con_dozer', 'con_mini']),
        s * X * 0.25,
        0,
        r.f(-Z * 0.3, Z * 0.2),
        r.f(0, 6),
        1,
        2,
      );
      prop(mb, 'con_toilet', s * (X - 9.8), 0, Z - 6.8, 0);
    }
  }
  if (lod === 0) weeds(mb, r, -X + 1, -Z + 1, X - 1, Z - 1, Math.min(90, Math.round((b.w * b.d) / 22)));
}
/** Parked trailers and lorries beside each other. */
function trailers(b, mb, lod) {
  const r = R(b, 8),
    long = b.d > 25,
    D = long ? 17 : b.d > 15 ? 9 : 7,
    { x } = base(b, mb, lod, {
      kind: 'asphalt',
      hex: r.pick([0xa9afb7, 0x9da4ae]),
      mat: M.ASPHALT,
      fence: r.chance(0.6) ? MESH : BLOCK,
      shut: false,
      wide: 9,
    }),
    T = long
      ? ['truck_trailer', 'truck_container', 'truck_tanker', 'truck_carrier']
      : D > 8
        ? ['truck_flatbed', 'truck_dump', 'truck_box', 'truck_mixer']
        : ['truck_box', 'truck_kei', 'truck_fridge', 'van_delivery'];
  let k = r.i(0, 3);
  const HX = [0xe6eaec, 0x5f8fd0, 0xe0a23c, 0xc9ced4];
  const S = strips(b, D, 11, { m: 1.4, front: long ? 7 : 4, gx: x, lane: 9 });
  for (const q of S.rows) {
    const n = Math.floor((q.x1 - q.x0) / 3.6);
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
      const on = r.chance(0.72),
        id = r.chance(0.6) ? T[k % 4] : T[(k += 1) % 4],
        z = (q.z0 + q.z1) / 2,
        sd = r.i(0, 9);
      if (!on || i > 13) continue;
      if (lod === 2)
        mb.use(HX[(sd + k) % 4], M.PLAIN).box(
          q.x0 + (i + 0.5) * s - 1.2,
          G2 + 0.3,
          q.z0 + 0.6,
          q.x0 + (i + 0.5) * s + 1.2,
          long ? 3.6 : 2.9,
          q.z1 - 0.8,
        );
      else prop(mb, id, q.x0 + (i + 0.5) * s, 0, z, 0, 1, sd);
    }
  }
  masts(b, mb, lod, x);
  if (lod === 0 && b.w > 18) {
    prop(mb, 'vending_pair', b.w / 2 - 2.2, 0, b.d / 2 - 1.2, Math.PI);
  }
}
/** Planted strip between works: trees, hedge, a path with benches. */
function grove(b, mb, lod) {
  const r = R(b, 9),
    X = b.w / 2,
    Z = b.d / 2,
    { x } = base(b, mb, lod, {
      kind: 'grass',
      yards: [
        { x0: -X + 1.4, x1: X - 1.4, z0: -1.1, z1: 1.1, kind: 'gravel' },
        { x0: gateX(b, 2.4) - 1.1, x1: gateX(b, 2.4) + 1.1, z0: 1.1, z1: Z, kind: 'gravel' },
      ],
      fence: { kind: 'hedge', h: 0.8 },
      wide: 2.4,
      foot: true,
    }),
    T = r.pick([
      ['tree_zelkova', 'tree_camphor'],
      ['tree_sakura', 'tree_sakura'],
      ['tree_ginkgo', 'tree_round_s'],
      ['tree_camphor', 'tree_pine'],
    ]),
    n = Math.max(2, Math.round(b.w / 8.5));
  for (const s of [-1, 1]) {
    const z = s * (Z * 0.5 + 0.7);
    if (Z < 5) continue;
    for (let i = 0; i < n; i++) {
      const u = lerp(-X + 3, X - 3, (i + 0.5) / n) + r.f(-1.2, 1.2),
        id = T[r.i(0, 1)],
        q = clamp((Z - 1.4) / 5.2, 0.42, 0.95) * r.f(0.85, 1);
      if (s > 0 && Math.abs(u - x) < 2.4) continue;
      if (lod < 2 || i % 2 === 0) tree(b, mb, lod, id, u, z, q);
      if (lod < 2 && r.chance(0.6)) prop(mb, r.pick(['bush_a', 'bush_b']), u + 3.1, 0, s * (Z - 1.7), r.f(0, 6), 0.8);
    }
  }
  if (lod < 2) {
    for (const u of [-0.55, 0.1, 0.6]) prop(mb, 'bench', u * X, 0, -1.7, 0);
    prop(mb, 'lamp_slim', X * 0.35, 0, 1.55, 0);
  }
}
/** Small container park along the edges. */
function lockers(b, mb, lod) {
  const r = R(b, 10),
    { x } = base(b, mb, lod, { kind: 'concrete', hex: 0xcbd0d2, mat: M.CONCRETE, fence: PANEL, shut: false }),
    y = lod > 1 ? G2 : 0,
    L = b.w > 20 && r.chance(0.6) ? 12.19 : 6.06,
    pal = r.chance(0.5) ? [r.pick(BOX), r.pick(BOX)] : BOX,
    top = b.w * b.d > 700 ? 4 : 2;
  for (const q of strips(b, CW * 2 + 0.3, 7, { gx: x }).rows)
    for (const e of [0, 1])
      along(q, L, 0.35, (u) => {
        const n = r.i(e ? 0 : 1, top),
          c = [r.pick(pal), r.pick(pal), r.pick(pal), r.pick(pal)];
        boxes(mb, lod, u, q.z0 + CW / 2 + e * (CW + 0.3), L, n, c, y);
      });
  if (lod < 2) {
    if (b.w * b.d > 1100) prop(mb, 'yd_stacker', x, 0, b.d / 2 - 6.6 - 1, H90, 0.95, r.i(0, 3));
    masts(b, mb, lod, x);
  }
}
/** Bays of sand, gravel, coal and salt behind concrete walls, with a belt. */
function bays(b, mb, lod) {
  const r = R(b, 11),
    { x } = base(b, mb, lod, {
      kind: 'concrete',
      hex: 0xc3c4bf,
      mat: M.CONCRETE,
      fence: r.chance(0.5) ? PANEL : BLOCK,
      shut: false,
    }),
    X = b.w / 2 - 1.5,
    Z = b.d / 2 - 1.4,
    y = lod > 1 ? G2 : 0,
    C = [
      [0xe3d2a4, M.SAND],
      [0xb7bcc0, M.GRAVEL],
      [0x6c7482, M.GRAVEL],
      [0xf1efe8, M.SAND],
      [0xc98f6c, M.SOIL],
      [0xa9b08c, M.GRAVEL],
    ];
  let k = r.i(0, 5);
  for (const s of b.d > 36 ? [-1, 1] : [-1]) {
    const D = clamp(s < 0 ? b.d * 0.36 : b.d * 0.22, 5, 15),
      n = Math.max(2, Math.round((2 * X) / (D * 1.15))),
      W = (2 * X) / n,
      zb = s * Z,
      zf = zb - s * D,
      h = 2.6;
    if (s > 0 && b.d < 40) continue;
    for (let i = 0; i < n; i++) {
      const cx = -X + (i + 0.5) * W;
      if (s > 0 && Math.abs(cx - x) < W / 2 + 5) continue;
      if (lod < 2) {
        mb.use(0xcbd3da, M.CONCRETE).box(-X + i * W + 0.02, 0, Math.min(zb, zf), -X + i * W + 0.4, h, Math.max(zb, zf));
        if (s > 0 || i === n - 1)
          mb.box(-X + (i + 1) * W - 0.42, 0, Math.min(zb, zf), -X + (i + 1) * W - 0.04, h, Math.max(zb, zf));
        mb.box(
          -X + i * W + 0.42,
          0,
          s < 0 ? zb : zb - 0.38,
          -X + (i + 1) * W - 0.44,
          h - 0.1,
          s < 0 ? zb + 0.38 : zb,
          'zZY',
        );
      }
      const [hex, mat] = C[(k += r.i(1, 4)) % 6],
        q = Math.min(W / 2 - 0.7, D * 0.5 - 0.5);
      if (r.chance(0.92)) heap(mb, lod, cx, zb - s * (D * 0.5 + 0.1), q, q * r.f(0.8, 1.05), hex, mat);
    }
  }
  if (b.w > 28 && b.d > 24) {
    const a = [-X * 0.6, 1.2 + y, Z * 0.25],
      e = [X * 0.35, 9.5, Z * 0.05],
      P = (t) => a.map((v, i) => lerp(v, e[i], t));
    mb.use(0xf2c33c, M.PLAIN).beam(a, e, 1.3, 0.5);
    if (lod < 2) {
      mb.use(0x7d8a99, M.PLAIN);
      for (const t of [0.35, 0.7, 0.97]) {
        const q = P(t);
        for (const s of [-0.9, 0.9]) mb.beam([q[0], 0, q[2] + s], [q[0], q[1] - 0.25, q[2] + s * 0.5], 0.2, 0.2, false);
      }
    }
    heap(mb, lod, e[0] + 1.2, e[2], Math.min(6.5, b.d * 0.16), 5, C[k % 6][0], C[k % 6][1]);
  }
  if (lod < 2) {
    prop(mb, 'con_dozer', clamp(x + 5, -X + 3, X - 3), 0, Z - 5, r.f(0, 6), 1, 0);
    if (b.w > 22) prop(mb, 'truck_dump', x - 5, 0, Z - 6, H90, 1, r.i(0, 7));
  }
}
/** Sorting of scrap, paper and rubble. */
function sorting(b, mb, lod) {
  const r = R(b, 12),
    X = b.w / 2,
    Z = b.d / 2,
    { x } = base(b, mb, lod, {
      kind: 'concrete',
      hex: 0xbfc3c4,
      mat: M.CONCRETE,
      fence: { kind: 'metal', h: 2.8, hex: r.pick([0xb9cbd8, 0xe9e2d2, 0xa9c0b4]) },
      shut: false,
    }),
    hall = b.w > 24 && b.d > 22;
  if (hall)
    shed(
      mb,
      lod,
      b,
      -X + 1.8,
      -Z + 1.8,
      0,
      -Z + 1.8 + Math.min(14, b.d * 0.38),
      6.5,
      r.pick([0xcfdce4, 0xe6dfcf]),
      r.pick([0x5f8fb0, 0x6e8a78, 0xb5614c]),
    );
  const n = Math.max(2, Math.floor((X - 2) / 4));
  for (let i = 0; i < n; i++) {
    const u = hall ? lerp(2.5, X - 2.6, i / Math.max(1, n - 1)) : lerp(-X + 3, X - 3, i / Math.max(1, n - 1));
    if (lod === 2) {
      if (!(i % 2)) mb.use(0x6fae96, M.PLAIN).box(u - 1.2, G2, -Z + 2, u + 1.2, 1.9, -Z + 7);
    } else prop(mb, 'con_skip', u, 0, -Z + 4.4, 0, 1, i);
  }
  if (b.d > 26)
    for (let i = 0; i < 3; i++) {
      const q = Math.min(4, b.w * 0.1),
        u = lerp(-X + q + 2, X - q - 2, (i + 0.5) / 3);
      if (Math.abs(u - x) < q + 4) continue;
      heap(
        mb,
        lod,
        u,
        Z - q - 4.5,
        q,
        q * 0.75,
        [0xa9a59c, 0xb0755c, 0x8fa0ae][i],
        [M.GRAVEL, M.RUST, M.METAL_PANEL][i],
      );
    }
  if (lod < 2) {
    for (let i = 0; i < Math.min(5, Math.floor(b.w / 9)); i++)
      prop(
        mb,
        'yd_bales',
        -X + 4.4 + i * 5.6,
        0,
        hall ? -Z + 4 + Math.min(14, b.d * 0.38) + 2 : -Z + 10,
        0,
        1,
        r.i(0, 4),
      );
    if (b.w > 20) prop(mb, 'con_excavator_fork', clamp(x - 6, -X + 5, X - 5), 0, Z * 0.35, r.f(0, 6), 1, 1);
  }
}
export const archetypes = [
  arch('cars', '新车堆场', [24, 90], [18, 122], 'cars', cars),
  arch('timber', '木材场', [18, 122], [15, 122], 'timber', timber),
  arch('steel', '钢材管材场', [20, 122], [18, 122], 'steel', steel),
  arch('rail', '铁路侧线货场', [44, 122], [26, 80], 'rail', rail),
  arch('solar', '太阳能电站', [28, 122], [14, 122], 'solar', solar),
  arch('stuff', '建材堆场', [11, 90], [11, 122], 'stuff', stuff),
  arch('vacant', '围挡待建地', [11, 122], [11, 122], 'vacant', vacant),
  arch('trailers', '挂车停放场', [11, 122], [11, 122], 'trailers', trailers),
  arch('grove', '厂区绿带', [9, 122], [9, 122], 'grove', grove),
  arch('lockers', '小型集装箱场', [11, 90], [11, 122], 'lockers', lockers),
  arch('bays', '砂石料场', [17, 122], [15, 80], 'bays', bays),
  arch('sorting', '废料分拣场', [17, 80], [15, 60], 'sorting', sorting),
];
