// Single works at the water (extras wfitem): weirs, gates, locks, check dams, pump stations, stairs, jetties, boat houses, piers, moles, groynes, beach things.
// Local frame: origin at the item, +z = item heading (rivers: downstream; stairs, jetties, piers: from the land into the water), +x = left of the heading. Heights are absolute.
import { M } from '../../core/matids.js';
import { Rng, hashN } from '../../core/rng.js';
import { beam } from '../props/street.kit.js';
import { GLOW, LIFT } from './night.kit.js';
const CON = [0xd8dcdd, M.CONCRETE],
  CON2 = [0xe8e9e6, M.CONCRETE],
  DARK = [0xb7c0c3, M.CONCRETE],
  STONE = [0xc7c5bb, M.STONE],
  WOOD = [0xc89a6c, M.WOOD],
  WOOD2 = [0x9a7452, M.WOOD],
  STEEL = [0x7f9bb8, M.PLAIN],
  GATE = [
    [0x3f86c9, M.PLAIN],
    [0xd8574a, M.PLAIN],
    [0x4f9a86, M.PLAIN],
    [0xe0a13c, M.PLAIN],
  ],
  WHITE = [0xf5f5f1, M.PLAIN];
const FACE = [CON, STONE, [0xdccfb9, M.BRICK], CON, [0xc6cac8, M.WALL_STAIN], STONE],
  ALL = 'xXyYzZ',
  SIDE = 'xXYzZ',
  PI = Math.PI;
const PROP = { guard: 'wf_guard', shower: 'wf_shower', hut: 'wf_hut' };

/** Light of a mast on the apron: level towards the edge (+z), then down or up with the slope of the paving. o.l = [height of the level part, height 14 m inland, length inland] against o.y. */
function floodlight(out, o) {
  out.extra('lamps', { d: [o.x, +(o.y + 21.5).toFixed(2), o.z] });
  if (!o.l) return;
  const mb = out.mesh('glow'),
    c = Math.cos(o.a),
    s = Math.sin(o.a),
    R = 22,
    [y0, y1, d] = o.l,
    Z = [17.2, 9, 2.6, -d / 2, -d],
    Y = [y0, y0, y0, (y0 + y1) / 2, y1],
    n = 6;
  mb.color(0xffe9c4).mat(GLOW.POOL, 0, 105);
  const v = Z.map((z, j) =>
    Array.from({ length: n + 1 }, (_, i) => {
      const x = R * ((2 * i) / n - 1);
      return mb.v(o.x + x * c + z * s, o.y + Y[j] + LIFT, o.z - x * s + z * c, 0, 1, 0, x / R, z / R);
    }),
  );
  for (let j = 0; j + 1 < Z.length; j++)
    for (let i = 0; i < n; i++) {
      mb.i3(v[j][i], v[j][i + 1], v[j + 1][i + 1]);
      mb.i3(v[j][i], v[j + 1][i + 1], v[j + 1][i]);
    }
}

export function works(t, lod, out, o) {
  if (PROP[o.k] || o.k === 'parasol' || o.k === 'p') {
    const id = o.k === 'p' ? o.id : PROP[o.k] || 'wf_parasol_' + ((o.q || 0) % 5);
    if (lod < 2 && (lod < 1 || o.k !== 'shower')) {
      out.inst(id, o.x, o.y, o.z, o.a, 1, o.q || 0);
      if (o.b && !lod)
        out.block({ x: o.x, z: o.z, yaw: o.a, w: 12.4, d: o.b > 1 ? 5.1 : 2.6, y0: o.y, y1: o.y + 2.6 * o.b });
    }
    if (id === 'wf_mast' && lod < 2) floodlight(out, o);
    return;
  }
  if (o.k === 'crane') {
    out.inst(o.m ? 'wf_crane_b' : 'wf_crane_a', o.x, o.y, o.z, o.a, 1, o.q || 0);
    if (!lod)
      for (const u of [-4.2, 4.2])
        for (const v of [-5.25, 5.25])
          out.block({
            x: o.x + u * Math.cos(o.a) + v * Math.sin(o.a),
            z: o.z - u * Math.sin(o.a) + v * Math.cos(o.a),
            yaw: o.a,
            w: 1.6,
            d: 1,
            y0: o.y,
            y1: o.y + 9,
          });
    return;
  }
  const f = K[o.k];
  if (!f) return;
  const mb = out.mesh('city'),
    rng = new Rng(hashN(Math.round(o.x * 10), Math.round(o.z * 10), 743)),
    c = Math.cos(o.a),
    s = Math.sin(o.a);
  const w = {
    t,
    lod,
    out,
    o,
    rng,
    mb,
    h: (x, z) => t.h.at(o.x + x * c + z * s, o.z - x * s + z * c),
    W: (x, y, z) => [o.x + x * c + z * s, y, o.z - x * s + z * c],
    box: (L, x0, y0, z0, x1, y1, z1, F = SIDE) => {
      mb.use(L[0], L[1]).box(x0, y0, z0, x1, y1, z1, F);
    },
    beam: (L, a, b, th, e = false) => {
      mb.use(L[0], L[1]);
      beam(mb, a, b, th, th, e);
    },
    inst: (id, x, y, z, turn = 0, sc = 1) => {
      const p = w.W(x, y, z);
      out.inst(id, p[0], y, p[2], o.a + turn, sc, rng.i(0, 9999));
    },
    walk: (x0, z0, x1, z1, y0, y1 = y0) => {
      if (!lod) out.walk([w.W(x0, y0, z0), w.W(x0, y1, z1), w.W(x1, y1, z1), w.W(x1, y0, z0)]);
    },
    block: (x0, y0, z0, x1, y1, z1) => {
      if (lod) return;
      const p = w.W((x0 + x1) / 2, 0, (z0 + z1) / 2);
      out.block({ x: p[0], z: p[2], yaw: o.a, w: x1 - x0, d: z1 - z0, y0, y1 });
    },
  };
  mb.setSeed(rng.i(0, 255));
  mb.push().translate(o.x, 0, o.z).rotateY(o.a);
  f(w);
  mb.pop();
}
/** Straight railing between two points: posts, two or three bars. */
function rail(w, a, b, L = STEEL, step = 2, h = 1.1) {
  if (w.lod) {
    if (w.lod === 1) w.beam(L, [a[0], a[1] + h, a[2]], [b[0], b[1] + h, b[2]], 0.09);
    return;
  }
  const l = Math.hypot(b[0] - a[0], b[2] - a[2]),
    n = Math.max(1, Math.round(l / step));
  for (const y of [h * 0.5, h]) w.beam(L, [a[0], a[1] + y, a[2]], [b[0], b[1] + y, b[2]], y === h ? 0.07 : 0.04);
  for (let i = 0; i <= n; i++) {
    const t = 0.01 + (0.98 * i) / n,
      x = a[0] + (b[0] - a[0]) * t,
      y = a[1] + (b[1] - a[1]) * t,
      z = a[2] + (b[2] - a[2]) * t;
    w.beam(L, [x, y - 0.05, z], [x, y + h - 0.03, z], 0.055);
  }
}

const K = {
  // -------------------------------------------------------------- steps of the river bed: the body stands exactly where the level changes
  weir(w) {
    const { o, lod } = w,
      H = o.w / 2,
      up = o.l1,
      dn = o.l2,
      bed = o.bed - 1,
      side = (k) => (k > 0 ? o.gl : o.gr);
    if (o.w <= 40 || o.lo) {
      w.box(CON, -H - 0.6, bed, -1.25, H + 0.6, up - 0.12, 1.3, 'YzZ');
      const n = Math.max(3, Math.round(o.w / 3.4));
      if (lod < 2)
        for (let i = 0; i < n; i++) {
          const x = -H + ((i + 0.5) * o.w) / n;
          w.box(DARK, x - 0.32, bed, -0.9, x + 0.32, up + (i % 2 ? 0.28 : 0.42), 1.9);
        }
      if (!lod)
        for (let i = 0; i < n; i++) {
          const x = -H + ((i + 0.98) * o.w) / n;
          if (x < H - 0.8) w.box(DARK, x - 0.35, bed, 4.6, x + 0.35, dn + 0.22, 5.5);
        }
      for (const k of [1, -1]) {
        const y = Math.min(side(k) - 0.05, up + 1.6),
          a = k > 0 ? H - 0.75 : -H - 0.5,
          b = k > 0 ? H + 0.5 : -H + 0.75;
        w.box(CON, a, bed, -3.4, b, y, 6.6);
      }
      if (o.w > 20) ladderPass(w, H - 0.75, bed);
      return;
    }
    const n = Math.max(2, Math.round(o.w / 19)),
      sp = (o.w - 3) / n,
      top = up + 5.6,
      G = GATE[w.rng.i(0, 3)];
    w.box(CON, -H - 0.6, bed, -1.6, H + 0.6, up - 1.5, 2.2, 'YzZ');
    w.box(DARK, -H - 0.4, bed, 2.2, H + 0.4, dn - 0.5, 11, 'YZ');
    for (let i = 0; i <= n; i++) {
      const x = -H + 1.5 + i * sp,
        e = i === 0 || i === n,
        a = x - (i === 0 ? 2.1 : 1.05),
        b = x + (i === n ? 2.1 : 1.05);
      w.box(CON, a, bed, -4.6, b, up + (lod === 2 ? 2.3 : 1.9), 7.4);
      /* far away the terrace walls are drawn 0.35 m higher, up to just 1.9 m above the water */ w.box(
        CON2,
        x - 0.95,
        up + 1.9,
        -1.5,
        x + 0.95,
        top,
        1.7,
        lod ? SIDE : 'xXzZ',
      );
      if (lod < 2) {
        w.box([0xeef0ee, M.PLASTER], x - 1.7, top, -2, x + 1.7, top + 2.3, 2.2, 'xXyzZ');
        w.box([G[0], M.PLAIN], x - 1.95, top + 2.3, -2.3, x + 1.95, top + 2.55, 2.5, ALL);
        if (!lod) {
          w.box([0x9fcfe6, M.GLASS], x - 1.1, top + 0.9, 2.2, x + 1.1, top + 1.7, 2.24, 'xXyYZ');
          w.box([0x9fcfe6, M.GLASS], x - 1.1, top + 0.9, -2.04, x + 1.1, top + 1.7, -2, 'xXyYz');
        }
      }
      if (!e || lod) void e;
      w.block(a, bed, -4.6, b, up + 1.9, 7.4);
    }
    for (let i = 0; i < n; i++) {
      const a = -H + 1.5 + i * sp + 1.05,
        b = a + sp - 2.1,
        open = i % 3 === 1 ? 1.5 : 0;
      w.box(G, a, up - 1.6 + open * 0.9, -0.62, b, up + 0.28 + open, 0.1, ALL);
      if (!lod) {
        for (let x = a + 1.4; x < b - 0.7; x += 2.6)
          w.box(G, x - 0.09, up - 1.4 + open * 0.9, 0.1, x + 0.09, up + 0.2 + open, 0.42, 'xXYZ');
        for (const x of [a + 0.5, b - 0.5])
          w.beam([0x55606e, M.PLAIN], [x, up + 0.2 + open, -0.25], [x, top - 0.6, -0.25], 0.07);
      }
    }
    w.box(CON2, -H + 0.45, up + 1.9 + 1.45, 3.4, H - 0.45, up + 3.85, 6, ALL);
    for (let i = 0; i <= n; i++) {
      const x = -H + 1.5 + i * sp;
      w.box(CON, x - 0.7, up + 1.9, 3.9, x + 0.7, up + 3.35, 5.5, 'xXzZ');
    }
    for (const z of [3.52, 5.88]) rail(w, [-H + 0.5, up + 3.85, z], [H - 0.5, up + 3.85, z], WHITE, 2.4);
    w.walk(-H + 0.6, 3.5, H - 0.6, 5.9, up + 3.86);
    if (lod < 2) {
      for (let i = 0; i < n; i++) {
        const a = -H + 1.5 + i * sp + 1.4,
          b = a + sp - 2.8;
        w.box(STEEL, a, top - 0.62, -0.62, b, top - 0.2, 0.12, ALL);
      }
    }
    ladderPass(w, H + 0.2, bed, 1);
  },
  drop(w) {
    const { o, lod } = w,
      H = o.w / 2,
      up = o.l1,
      bed = o.bed - 0.8;
    if (lod === 2) return;
    w.box(STONE, -H - 0.5, bed, -1.1, H + 0.5, up - 0.1, 1.1, 'YzZ');
    const n = Math.max(4, Math.round(o.w / 1.5));
    for (let i = 0; i < n; i++) {
      const x = -H + ((i + 0.5) * o.w) / n,
        g = i % 3 === 1 ? -0.05 : 0.2 + (i % 2) * 0.16;
      if (g > 0) w.box(STONE, x - 0.42, bed, -0.75, x + 0.42, up + g, 0.8 + (i % 2) * 0.35);
    }
    for (const k of [1, -1]) {
      const y = Math.min((k > 0 ? o.gl : o.gr) - 0.04, up + 1.3);
      w.box(STONE, k > 0 ? H - 0.6 : -H - 0.6, bed, -2, k > 0 ? H + 0.6 : -H + 0.6, y, 2.6);
    }
    if (!lod)
      for (let i = 0; i < 5; i++)
        w.inst('wf_rock_c', w.rng.f(-H + 1.2, H - 1.2), o.l2 - 0.15, w.rng.f(3, 6.5), i * 1.3, w.rng.f(0.5, 0.9));
  },
  sabo(w) {
    const { o, lod } = w,
      H = o.w / 2,
      up = o.l1,
      bed = Math.min(o.bed, o.l2) - 1.2,
      n = H * 0.62,
      wing = up + 1.9;
    w.box([0xc6cac8, M.WALL_STAIN], -n, bed, -1.2, n, up - 0.1, 1.25, 'YzZ');
    for (const k of [1, -1]) {
      let e = H + 1;
      while (e < H + 16 && w.h(k * e, 0) < wing + 0.4) e += 1;
      const a = Math.min(k * n, k * (e + 1)),
        b = Math.max(k * n, k * (e + 1));
      w.box([0xc6cac8, M.WALL_STAIN], a, bed, -1.35, b, wing, 1.45);
      if (!lod) {
        w.box(CON2, a, wing, -1.45, b, wing + 0.16, 1.55, ALL);
        w.box(CON, k > 0 ? H - 0.3 : -H - 0.6, bed, 1.45, k > 0 ? H + 0.6 : -H + 0.3, o.l2 + 1.5, 9);
      }
      w.block(a, bed, -1.35, b, wing, 1.45);
    }
    if (lod < 2)
      for (let i = 0; i < 9; i++)
        w.inst(
          ['wf_rock_a', 'wf_rock_b', 'wf_rock_c'][i % 3],
          w.rng.f(-H, H),
          Math.max(o.l2 - 0.3, w.h(0, 5) - 0.3),
          w.rng.f(4, 13),
          i,
          w.rng.f(0.6, 1.2),
        );
  },
  fall(w) {
    const { o, lod, rng } = w,
      H = o.w / 2,
      d = o.l1 - o.l2,
      N = Math.round(d / 2.6);
    for (const k of [1, -1])
      for (let i = 0; i <= N; i++) {
        const y = o.l2 + (d * i) / N;
        for (let j = 0; j < (lod ? 1 : 2); j++) {
          const x = k * (H + 1.9 + j * 3.4 + rng.f(-0.5, 2.2)),
            Y = y + rng.f(-1.6, 1.6);
          if (rng.chance(0.3)) continue;
          let z = -3;
          while (z < 16 && w.h(x, z) > Y) z += 0.5;
          w.inst('wf_rock_big', x, Y - 1, z - 1.1, rng.f(0, 6), rng.f(0.45, 1.35));
        } /* half inside the cliff */
      }
    for (let i = 0; i < 12; i++)
      w.inst(i % 2 ? 'wf_rock_b' : 'wf_rock_a', rng.f(-H * 1.4, H * 1.4), o.l2 - 0.3, rng.f(6, 18), i, rng.f(0.9, 1.7));
  },
  stones(w) {
    const { o, lod } = w;
    if (lod === 2) return;
    const n = Math.floor((o.w + 0.6) / 1.15),
      bed = Math.min(o.bed, o.l1 - 1) - 0.4;
    for (let i = 0; i < n; i++) {
      const x = -((n - 1) / 2) * 1.15 + i * 1.15,
        y = o.l1 + 0.2 + (i % 3) * 0.012,
        dz = i % 2 ? 0.08 : -0.08;
      w.mb.use(STONE[0], STONE[1]);
      w.mb.cyl(x, bed, dz, 0.46, y - bed, lod ? 5 : 8, { r1: 0.42 });
    }
    w.walk(-o.w / 2 - 0.6, -0.45, o.w / 2 + 0.6, 0.45, o.l1 + 0.22);
  },
  // -------------------------------------------------------------- gates and locks
  floodgate(w) {
    const { o, lod } = w;
    if (o.lo) {
      if (lod === 2) return;
      for (const k of [1, -1])
        w.box(
          CON,
          k > 0 ? o.w / 2 - 0.55 : -o.w / 2 - 0.4,
          o.bed - 1,
          -2,
          k > 0 ? o.w / 2 + 0.4 : -o.w / 2 + 0.55,
          Math.min(o.gl, o.gr) - 0.06,
          2,
        );
      return;
    }
    const H = o.w / 2,
      y = o.y,
      G = GATE[w.rng.i(0, 3)],
      n = Math.max(1, Math.round(o.w / 15)),
      sp = o.w / n,
      top = y + 7.6,
      bed = o.bed - 1;
    for (let i = 0; i <= n; i++) {
      const x = -H + i * sp,
        a = i === 0 ? x - 1.5 : x - 0.75,
        b = i === n ? x + 1.5 : x + 0.75;
      w.box(CON, a, bed, -3.2, b, y + 0.35, 3.2, SIDE);
      for (const z of [-1.55, 0.75]) w.box(CON2, x - 0.6, y + 0.35, z, x + 0.6, top, z + 0.8, 'xXzZ');
      w.block(a, bed, -3.2, b, top, 3.2);
      if (lod < 2) for (const h of [2.6, 5]) w.box(CON2, x - 0.45, y + h, -0.76, x + 0.45, y + h + 0.4, 0.76, 'xXyY');
    }
    w.box(CON2, -H - 1.3, top, -2.3, H + 1.3, top + 0.5, 2.3, ALL);
    w.box([0xeef0ec, M.PLASTER], -H - 0.9, top + 0.5, -1.7, H + 0.9, top + 3, 1.7, 'xXzZ');
    w.box(G, -H - 1.5, top + 3, -2.4, H + 1.5, top + 3.3, 2.4, ALL);
    if (!lod)
      for (let x = -H + 1; x < H - 0.8; x += 2.4)
        for (const k of [1, -1])
          w.box(
            [0x9fcfe6, M.GLASS],
            x,
            top + 1.4,
            k > 0 ? 1.7 : -1.74,
            x + 1.3,
            top + 2.3,
            k > 0 ? 1.74 : -1.7,
            k > 0 ? 'xXyYZ' : 'xXyYz',
          );
    for (let i = 0; i < n; i++) {
      const a = -H + i * sp + (i ? 0.78 : 0.78),
        b = -H + (i + 1) * sp - 0.78;
      w.box(G, a, y + 3.2, -0.25, b, y + 6.6, 0.2, ALL);
      if (!lod) {
        for (let q = 0; q < 4; q++)
          w.box(G, a + 0.1, y + 3.5 + q * 0.85, 0.2, b - 0.1, y + 3.68 + q * 0.85, 0.55, 'yYZxX');
        for (const x of [a + 0.6, b - 0.6]) w.beam([0x55606e, M.PLAIN], [x, y + 6.5, 0], [x, top + 0.05, 0], 0.08);
      }
    }
    rail(w, [-H - 1.2, top + 0.5, 2.18], [H + 1.2, top + 0.5, 2.18], WHITE, 1.8);
    rail(w, [-H - 1.2, top + 0.5, -2.18], [H + 1.2, top + 0.5, -2.18], WHITE, 1.8);
  },
  lock(w) {
    const { o, lod } = w,
      H = o.w / 2,
      y = o.lo ? Math.min(o.gl, o.gr) - 0.06 : o.y + 0.25,
      bed = o.bed - 1,
      G = GATE[2],
      i0 = H - 1.4,
      E = o.lo ? 4 : o.z1 || 24,
      A = o.lo ? -5 : o.z0 || -5;
    if (o.lo && lod === 2) return;
    /* no top of the chamber walls lies in the level of the paving beside it or of the walkway on the gates */ const rim =
      (k) => {
        const g = (k > 0 ? o.gl : o.gr) - 0.03;
        return o.lo || g >= o.l1 + 0.94 ? g : Math.max(o.l1 + 0.94, g + 0.1);
      };
    let foot = o.l1 + 0.9;
    while ([1, -1].some((k) => Math.abs(rim(k) - foot - 0.1) < 0.03)) foot += 0.04;
    for (const k of [1, -1]) {
      const yy = rim(k),
        a = k > 0 ? i0 : -H - 0.4,
        b = k > 0 ? H + 0.4 : -i0;
      w.box(CON, a, bed, A, b, yy, E);
      if (!lod) {
        rail(w, [k * (i0 + 0.2), yy, A + 0.2], [k * (i0 + 0.2), yy, E - 0.2], WHITE, 2.2);
        for (let z = A + 4; z < E - 1; z += 7) w.inst('wf_ladder', k * i0, yy, z, k > 0 ? -PI / 2 : PI / 2);
      }
      w.block(a, bed, A, b, yy, E);
    }
    if (o.lo) return;
    const leaf = (z, open, hi) => {
      for (const k of [1, -1]) {
        const p = [k * i0, z],
          q = open ? [k * (i0 - 0.35), z + i0 * 0.95] : [0, z - i0 * 0.32],
          dx = q[0] - p[0],
          dz = q[1] - p[1],
          l = Math.hypot(dx, dz) - (open ? 0 : 0.06);
        w.mb
          .push()
          .translate(p[0] - k * (open ? 0.35 : 0), 0, p[1])
          .rotateY(Math.atan2(-dz, dx));
        w.box(G, 0, bed + 0.5, -0.22, l, hi, 0.22);
        if (!lod) {
          w.box(CON2, 0.05, hi, -0.45, l, hi + 0.1, 0.45, ALL);
          for (let e = 1; e < l - 0.4; e += 1.8)
            for (const s of [1, -1])
              w.box(
                G,
                e,
                o.l2 + 0.2,
                s > 0 ? 0.22 : -0.4,
                e + 0.16,
                hi - 0.1,
                s > 0 ? 0.4 : -0.22,
                s > 0 ? 'xXyYZ' : 'xXyYz',
              );
        }
        w.mb.pop();
      }
    };
    leaf(0.3, false, foot);
    if (E > 22) leaf(11.5, true, foot);
    else if (A < -22) leaf(-22.5, true, foot);
    if (!o.tw) return;
    const x = o.tw * (H + 3.6),
      z = o.tz,
      g = w.h(x, z),
      b = Math.max(g, y - 0.2) + 0.1,
      f = o.tw > 0 ? -1 : 1;
    if (g < y - 3 || g > y + 2) return; // control tower on the bank
    w.box([0xf1efe8, M.TILE_SMALL], x - 1.8, g - 1, z - 1.8, x + 1.8, b + 4.2, z + 1.8, 'xXzZ');
    w.box([0x9fcfe6, M.GLASS], x - 2.1, b + 4.2, z - 2.1, x + 2.1, b + 6, z + 2.1, 'xXyzZ');
    w.box(G, x - 2.4, b + 6, z - 2.4, x + 2.4, b + 6.3, z + 2.4, ALL);
    w.block(x - 1.8, g - 1, z - 1.8, x + 1.8, b + 6, z + 1.8);
    if (!lod)
      w.box(
        [0x5f7f9c, M.PLAIN],
        f > 0 ? x + 1.8 : x - 1.84,
        b,
        z - 0.5,
        f > 0 ? x + 1.84 : x - 1.8,
        b + 2.1,
        z + 0.5,
        f > 0 ? 'XYzZ' : 'xYzZ',
      );
  },
  pump(w) {
    const { o, lod } = w,
      H = o.w / 2,
      D = o.d / 2,
      y = o.y,
      h = o.w > 18 ? 8.4 : 6.2,
      fh = h / 2;
    w.box(CON, -H - 0.35, o.y0 - 1, -D - 0.35, H + 0.35, y + 0.12, D + 0.35);
    w.mb.facadeBox(
      -H,
      -D,
      H,
      D,
      y + 0.12,
      y + h,
      M.WIN_INDUSTRIAL,
      3.4,
      fh,
      [0xe9e3d6, 0xd9e4e8, 0xe6d3c2][w.rng.i(0, 2)],
    );
    w.mb.flatRoof(-H, -D, H, D, y + h, { ph: 0.7 });
    w.block(-H, y, -D, H, y + h, D);
    if (lod === 2) return;
    const n = o.w > 18 ? 4 : o.w > 12 ? 3 : 2;
    if (o.e < 2.2)
      for (let i = 0; i < n; i++) {
        const x = -H + ((i + 0.5) * o.w) / n;
        w.mb
          .use(STEEL[0], STEEL[1])
          .push()
          .translate(x, o.lv + 1.3, D + 0.2)
          .rotateX(PI / 2)
          .cyl(0, 0, 0, 0.62, o.e + 0.75, lod ? 6 : 12, { r1: 0.62 })
          .pop();
      }
    if (lod) return;
    w.box([0x8294a6, M.SHUTTER], -1.6, y + 0.12, -D - 0.06, 1.6, y + 3.4, -D, 'xXYz');
    w.box(CON2, -2, y + 3.55, -D - 1.2, 2, y + 3.72, -D, 'xXyYz');
    w.box(STEEL, H - 3, y + h + 0.05, -D + 1.4, H - 1.4, y + h + 1.5, D - 1.6, 'xXYzZ');
  },
  // -------------------------------------------------------------- stairs and landings at walls: o.y wall top, water in front (+z)
  wstair(w) {
    const { o, lod } = w;
    if (lod === 2) return;
    flight(w, FACE[o.st] || CON, o.lv + 0.35, o.lv - 2.2, 1.5, true);
  },
  tstair(w) {
    if (w.lod === 2) return;
    flight(w, FACE[w.o.st] || CON, w.o.lv + 1.5, w.o.lv + 1, 1.5, false);
  },
  bstair(w) {
    const { o, lod } = w;
    if (lod === 2) return;
    const H = o.w / 2,
      C = FACE[o.st] || CON,
      D = o.len,
      n = Math.round((D - 0.4) / 0.36),
      y0 = o.y - 0.15,
      top = (i) => y0 - i * 0.17; // wide steps that go on below the water
    if (lod) {
      const e = top(n);
      w.mb
        .use(C[0], C[1])
        .quad([-H, e, D], [H, e, D], [H, y0, -0.3], [-H, y0, -0.3])
        .quad([H, o.bed, D], [H, o.bed, -0.3], [H, y0, -0.3], [H, e, D])
        .quad([-H, o.bed, -0.3], [-H, o.bed, D], [-H, e, D], [-H, y0, -0.3]);
      w.box(C, -H, o.bed, D - 0.01, H, e, D + 0.01, 'Z');
      return;
    }
    for (let i = 0; i <= n; i++) {
      const z0 = i ? 0.02 + i * 0.36 : -0.3 /* into the wall, which may bend a little */,
        z1 = i === n ? D + 0.02 : 0.02 + (i + 1) * 0.36;
      w.box(C, -H, i === n ? o.bed : top(i + 1) - 0.04, z0, H, top(i), z1, 'YZ');
      w.box(C, -H, o.bed, z0, H, top(i), z1, 'xX');
    }
    const dry = Math.max(1, (y0 - o.lv - 0.1) / 0.17) * 0.36;
    for (const x of o.w > 13 ? [-H * 0.45, H * 0.45] : [0])
      rail(w, [x, y0 - 0.02, 0.35], [x, y0 - (dry / 0.36) * 0.17, dry], WHITE, 1.8, 0.95);
    w.walk(-H, 0, H, dry, y0 + 0.02, y0 - (dry / 0.36) * 0.17 + 0.02);
  },
  dstair(w) {
    const { o, lod } = w,
      n = Math.max(3, Math.round((o.y - o.y1) / 0.17)),
      Z0 = Math.max(1.86, o.e0),
      L = o.e1 - Z0,
      y = (z) => o.y - 0.02 + o.up + ((o.y1 - o.y) * (Math.max(z, Z0) - Z0)) / L;
    if (lod === 2) return;
    const C = [0xdfe1df, M.CONCRETE];
    w.mb.use(C[0], C[1]);
    if (lod) {
      w.mb.quad([-0.9, o.y1, o.e1], [0.9, o.y1, o.e1], [0.9, o.y + o.up, Z0], [-0.9, o.y + o.up, Z0]);
    } else
      for (let i = 0; i < n; i++) {
        const z0 = Z0 + (L * i) / n,
          z1 = Z0 + (L * (i + 1)) / n,
          a = y(z0) - 0.0,
          b = y(z1);
        w.mb.quad([-0.9, a, z1], [0.9, a, z1], [0.9, a, z0], [-0.9, a, z0]);
        w.mb.quad([-0.9, b, z1], [0.9, b, z1], [0.9, a, z1], [-0.9, a, z1]);
      }
    w.box(C, -1.1, o.y - 1.2, 1.85, 1.1, o.y - 0.02 + o.up, Z0 + 0.02, 'xXYzZ');
    for (const k of [1, -1]) {
      const a = k > 0 ? 0.9 : -1.12,
        b = a + 0.22,
        t0 = y(Z0) + 0.12,
        t1 = y(o.e1) + 0.12,
        u0 = Math.min(o.y, w.h(k, Z0)) - 1.4,
        u1 = o.y1 - 0.9;
      w.mb
        .use(0xcfd3d2, M.CONCRETE)
        .quad([a, t1, o.e1 + 0.15], [b, t1, o.e1 + 0.15], [b, t0, Z0], [a, t0, Z0])
        .quad([b, u1, o.e1 + 0.15], [b, u0, Z0], [b, t0, Z0], [b, t1, o.e1 + 0.15])
        .quad([a, u0, Z0], [a, u1, o.e1 + 0.15], [a, t1, o.e1 + 0.15], [a, t0, Z0])
        .quad([a, u1, o.e1 + 0.15], [b, u1, o.e1 + 0.15], [b, t1, o.e1 + 0.15], [a, t1, o.e1 + 0.15]);
    }
    if (!lod) {
      const zr = Z0 > 2.8 ? Z0 + 0.1 : 2.1;
      if (zr > 2.1) rail(w, [1.01, y(2.1) + 0.05, 2.1], [1.01, y(2.1) + 0.05, zr - 0.25], STEEL, 2.6, 0.95);
      rail(w, [1.01, y(zr) + 0.1, zr], [1.01, y(o.e1) + 0.1, o.e1], STEEL, 2.6, 0.95);
      w.walk(-0.9, 1.7, 0.9, Z0, o.y + o.up);
      w.walk(-0.9, Z0, 0.9, o.e1, o.y + o.up, o.y1 + o.up);
    }
  },
  jetty(w) {
    const { o, lod } = w;
    if (lod === 2) return;
    const H = o.w / 2,
      d = o.lv + (o.big ? 0.95 : 0.6),
      drop = o.y - d,
      L = Math.max(0.6, drop * 2.1),
      Z = Math.max(o.len, L + 2),
      P = o.big ? CON2 : WOOD,
      bed = Math.min(o.bed ?? o.lv - 2, o.lv - 1.5) - 0.5,
      gw = Math.min(1.5, o.w); // gangway from the wall top, then the deck
    w.mb.use(P[0], P[1]);
    const g = [
        [-gw / 2, o.y + 0.16, -0.32],
        [gw / 2, o.y + 0.16, -0.32],
        [gw / 2, d + 0.06, L + 0.1],
        [-gw / 2, d + 0.06, L + 0.1],
      ],
      u = g.map((v) => [v[0], v[1] - 0.14, v[2]]);
    w.mb
      .quad(g[3], g[2], g[1], g[0])
      .quad(u[0], u[1], u[2], u[3])
      .quad(u[1], g[1], g[2], u[2])
      .quad(u[0], u[3], g[3], g[0])
      .quad(u[1], u[0], g[0], g[1])
      .quad(u[3], u[2], g[2], g[3]);
    w.box(P, -H, d - (o.big ? 0.75 : 0.18), L - 0.2, H, d, Z, ALL);
    const st = o.big ? 5 : 2.4;
    for (let z = L + 0.4; z <= Z - 0.3; z += Math.max(1.6, Math.min(st, Z - 0.6 - L)))
      for (const k of [1, -1]) {
        w.mb
          .use(WOOD2[0], WOOD2[1])
          .cyl(
            k * (H + (o.big ? 0.02 : -0.06)),
            bed,
            z,
            o.big ? 0.2 : 0.12,
            (o.big ? d + 1.1 : d + 0.85) - bed,
            lod ? 4 : 7,
            {},
          );
      }
    if (lod) return;
    for (const k of [1, -1])
      rail(w, [k * (gw / 2 - 0.05), o.y + 0.14, -0.2], [k * (gw / 2 - 0.05), d + 0.05, L], WHITE, 1.6, 0.95);
    if (o.big) {
      rail(w, [-H + 0.1, d, L + 0.3], [-H + 0.1, d, Z - 0.4], WHITE, 2.4);
      w.inst('wf_bollard', H - 0.4, d, Z - 1, PI / 2, 0.75);
      w.inst('wf_bollard', H - 0.4, d, L + 3, PI / 2, 0.75);
      w.inst('wf_tyre', H, d, (L + Z) / 2, PI / 2, 0.9);
      w.inst('wf_lifebuoy', -H + 0.45, d, L + 2, PI / 2);
    } else if (w.rng.chance(0.5)) w.inst('wf_catch', 0, d, Z - 0.6, 0, 0.42);
    w.walk(-gw / 2, -0.4, gw / 2, L, o.y + 0.16, d + 0.05);
    w.walk(-H, L - 0.1, H, Z, d);
  },
  boathouse(w) {
    const { o, lod } = w;
    if (lod === 2) return;
    const H = o.w / 2,
      D = o.d,
      f = Math.max(o.lv + 0.55, o.y - 0.4),
      e = f + 2.7,
      C = [
        [0xc8a27c, M.WOOD],
        [0x8fb0c4, M.CORRUGATED],
        [0xe6ddca, M.WOOD],
        [0xb98f78, M.CORRUGATED],
      ][o.q % 4];
    w.box(C, -H, f - 0.5, 0.12, H, e, D, lod ? 'xXz' : 'xXz');
    if (!lod) {
      w.mb
        .use(0x8f7a66, M.WOOD)
        .quad([-H + 0.02, f - 0.5, D], [-H + 0.02, f - 0.5, 0.2], [-H + 0.02, e, 0.2], [-H + 0.02, e, D]);
      w.mb.quad([H - 0.02, f - 0.5, 0.2], [H - 0.02, f - 0.5, D], [H - 0.02, e, D], [H - 0.02, e, 0.2]);
      w.mb.quad([-H + 0.02, f - 0.5, 0.2], [H - 0.02, f - 0.5, 0.2], [H - 0.02, e, 0.2], [-H + 0.02, e, 0.2]);
    }
    w.mb.color(C[0]).mat(C[1]);
    w.mb.gable(-H, 0.12, H, D, e, H * 0.55, { axis: 'z', over: 0.35, th: 0.14, gableHex: C[0], gableMat: C[1] });
    for (const x of [-H + 0.12, H - 0.12])
      for (const z of [0.5, D / 2, D - 0.2])
        w.box(WOOD2, x - 0.11, o.lv - 2.6, z - 0.11, x + 0.11, f - 0.4, z + 0.11, 'xXzZ');
    if (!lod) {
      w.box(WOOD, H - 1.3, f - 0.45, 0.22, H - 0.04, f - 0.3, D + 1.1, ALL);
      w.box(CON2, -H, e - 0.35, D - 0.02, H, e - 0.05, D + 0.1, ALL);
      w.inst('boat_row', -0.55, o.lv, D * 0.55, 0);
      w.inst('wf_tyre', -H, o.lv + 1.6, D * 0.5, -PI / 2, 0.8);
    }
    w.block(-H, f, 0, H, e, D);
  },
  // -------------------------------------------------------------- coast
  pier(w) {
    const { o, lod } = w,
      H = o.w / 2,
      L = o.len,
      y = o.y + 0.16,
      bed = Math.min(o.bed, -2) - 2,
      K0 = L - 16,
      E = H + 4;
    w.box(WOOD, -H, y - 0.45, -0.45, H, y, K0, lod === 2 ? 'xXY' : 'xXyYz');
    w.box(WOOD, -E, y - 0.45, K0, E, y, L, ALL);
    w.walk(-H, -0.4, H, K0, y);
    w.walk(-E, K0, E, L, y);
    for (let z = 5; z < L; z += 6)
      for (const x of z > K0 ? [-E + 0.8, 0, E - 0.8] : [-H + 0.6, H - 0.6]) {
        w.mb.use(0xa9b4b2, M.CONCRETE).cyl(x, bed, z, 0.32, y - 0.4 - bed, lod ? 4 : 8, { cap: false });
      }
    if (lod === 2) return;
    const R = o.q % 2 ? WHITE : [0xb98a5e, M.WOOD];
    for (const k of [1, -1]) {
      rail(w, [k * (H - 0.12), y, 0.5], [k * (H - 0.12), y, K0 + 0.1], R);
      rail(w, [k * (E - 0.12), y, K0 + 0.12], [k * (E - 0.12), y, L - 0.12], R);
      rail(w, [k * (H - 0.1), y, K0 + 0.12], [k * (E - 0.14), y, K0 + 0.12], R);
    }
    rail(w, [-E + 0.14, y, L - 0.12], [E - 0.14, y, L - 0.12], R);
    w.box([0xf4f1ea, M.WOOD], -2.2, y, L - 9.5, 2.2, y + 2.8, L - 5.5, 'xXzZ');
    w.mb.color(0xffffff);
    w.mb.hip(-2.2, L - 9.5, 2.2, L - 5.5, y + 2.8, 1.5, { over: 0.7 });
    w.block(-2.2, y, L - 9.5, 2.2, y + 3, L - 5.5);
    if (lod) return;
    w.box([0x6fc0c8, M.PLAIN], -1.6, y + 1.05, L - 9.62, 1.6, y + 2.3, L - 9.5, 'xXyYz');
    w.box(WOOD, -1.8, y + 0.95, L - 9.95, 1.8, y + 1.05, L - 9.5, 'xXyYz');
    for (let z = 8; z < K0 - 2; z += 12) {
      w.inst('lamp_globe', H - 0.55, y, z, -PI / 2);
      w.inst('bench_stone', -H + 0.9, y, z + 4, PI / 2);
    }
    w.inst('wf_telescope', E - 0.8, y, L - 1.1);
    w.inst('wf_telescope', -E + 0.8, y, L - 1.1);
    w.inst('wf_lifebuoy', H - 0.5, y, K0 - 1, -PI / 2);
  },
  slip(w) {
    const { o, lod } = w;
    if (lod === 2) return;
    const H = o.w / 2,
      L = o.len,
      a = o.y + 0.16,
      b = o.lv - 1.6,
      bed = b - 3;
    w.mb
      .use(DARK[0], M.CONCRETE)
      .quad([-H, b, L], [H, b, L], [H, a, 0.02], [-H, a, 0.02])
      .quad([H, bed, L], [H, bed, 0.02], [H, a, 0.02], [H, b, L])
      .quad([-H, bed, 0.02], [-H, bed, L], [-H, b, L], [-H, a, 0.02]);
    if (!lod) {
      for (const x of [-1.6, 1.6]) w.beam(WOOD2, [x, a + 0.05, 0.6], [x, b + 0.05, L], 0.24);
      const dry = Math.min(1, Math.max(0.1, (a - o.lv - 0.15) / (a - b)));
      w.walk(-H, 0, H, L * dry, a, a - (a - b) * dry);
      for (const k of [1, -1]) w.inst('wf_bollard', k * (H + 0.9), o.y + 0.12, -0.35, 0, 0.8);
      w.inst('boat_skiff', 0, a - ((a - b) * 4) / L + 0.35, 4, PI);
    }
  },
  groyne(w) {
    const { o, lod, rng } = w,
      L = o.len,
      bed = o.bed - 1.5;
    let z = o.e0;
    while (z < 6 && w.h(0, z) > 1.55) z += 1;
    w.box(CON, -1.3, bed, z, 1.3, 1.6, L);
    w.walk(-1.3, z, 1.3, L, 1.6);
    if (lod === 2) return;
    for (let q = 1; q < L + 2; q += lod ? 5 : 3.1)
      for (const k of [1, -1])
        w.inst(
          q > L - 9 ? 'wf_tetra' : 'wf_rock_big',
          k * rng.f(2.6, 3.4),
          Math.max(w.h(k * 3, q), -1.1) - 0.1,
          q,
          rng.f(0, 6),
          q > L - 9 ? 1 : rng.f(0.6, 0.85),
        );
    w.inst('wf_tetra', 0, 0.1, L + 2.6, 1);
  },
  // Long wharf of the bay, one piece of up to 60 m: only the plate over the wall is drawn here, the wharf itself is a prop of the ship system (src/props/boats.harbour.js) that is seen over the whole bay.
  // The pieces carry the ground to walk on and the bodies of the houses (so: x0, z0, x1, z1, height ...).
  wharf(w) {
    const { o, lod } = w,
      H = o.w / 2,
      y = o.y;
    if (o.r && lod < 2) w.box([0xdde2e5, M.CONCRETE], -H, y - 0.45, -0.45, H, y, 0.35, 'xXYz');
    if (lod) return;
    const head = o.hw ? o.len - o.hl : o.len;
    if (head > 0) w.walk(-H, o.r ? -0.4 : 0, H, head, y);
    if (o.hw) w.walk(-o.hw / 2, Math.max(0, head), o.hw / 2, o.len, y);
    const q = o.so || [];
    for (let i = 0; i + 4 < q.length; i += 5) w.block(q[i], y, q[i + 1], q[i + 2], y + q[i + 4], q[i + 3]);
  },
  reef(w) {
    const { o, lod, rng } = w,
      L = o.len / 2;
    w.box([0xb9c3c4, M.CONCRETE], -L + 3, o.bed - 1, -2.4, L - 3, 0.35, 2.4, 'xXYzZ');
    if (lod === 2) {
      w.box([0xc6cdd0, M.PLAIN], -L, -0.6, -4, L, 1.3, 4, SIDE);
      return;
    }
    for (let x = -L; x <= L; x += 5.2)
      for (const [z, y] of [
        [-3.7, -0.35],
        [3.7, -0.35],
        [0, 0.95],
      ])
        w.inst(
          rng.chance(0.5) ? 'wf_tetra' : 'wf_tetra_b',
          x + rng.f(-0.4, 0.4),
          y + rng.f(-0.1, 0.15),
          z + rng.f(-0.4, 0.4),
          rng.f(0, 6.28),
          rng.f(1.4, 1.58),
        );
  },
  mole(w) {
    const { o, lod, mb, rng } = w,
      P = [];
    for (let i = 0; i + 1 < o.p.length; i += 2) P.push([o.p[i], o.p[i + 1]]);
    const bed = o.bed - 1.5,
      y = o.y,
      side = o.red ? 1 : -1; // red harbour: outer side to the left or right of the line
    const N = P.map((p, i) => {
        const a = P[Math.max(0, i - 1)],
          b = P[Math.min(P.length - 1, i + 1)],
          l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
        return [(b[1] - a[1]) / l, -(b[0] - a[0]) / l];
      }),
      V = (i, e, h) => [P[i][0] + N[i][0] * e, h, P[i][1] + N[i][1] * e];
    for (let i = 1; i < P.length; i++) {
      const a = i - 1,
        l = Math.hypot(P[i][0] - P[a][0], P[i][1] - P[a][1]),
        S = (e0, y0, e1, y1, L) => {
          mb.use(L[0], L[1]).quad(V(a, e0, y0), V(i, e0, y0), V(i, e1, y1), V(a, e1, y1));
        };
      const q = side > 0 ? [1.9, 2.8] : [-2.8, -1.9];
      S(-2.8, bed, -2.8, y, CON);
      S(2.8, y, 2.8, bed, CON);
      if (side > 0) {
        S(-2.8, y, q[0], y, CON2);
        S(q[0], y, q[0], y + 1.6, CON);
        S(q[0], y + 1.6, q[1], y + 1.6, CON2);
        S(q[1], y + 1.6, q[1], y, CON);
      } else {
        S(-2.8, y, -2.8, y + 1.6, CON);
        S(-2.8, y + 1.6, q[1], y + 1.6, CON2);
        S(q[1], y + 1.6, q[1], y, CON);
        S(q[1], y, 2.8, y, CON2);
      }
      if (!lod) w.out.walk([w.W(...V(a, -2.6, y)), w.W(...V(i, -2.6, y)), w.W(...V(i, 2.6, y)), w.W(...V(a, 2.6, y))]);
      if (lod < 2)
        for (let s = 2; s < l; s += 5.1)
          for (const [e, h] of [
            [4.6, 0.55],
            [7.6, -0.7],
          ]) {
            const f = s / l,
              x = P[a][0] + (P[i][0] - P[a][0]) * f + N[i][0] * e * side,
              z = P[a][1] + (P[i][1] - P[a][1]) * f + N[i][1] * e * side;
            if (w.h(x, z) < 1.4) w.inst('wf_tetra', x, h, z, rng.f(0, 6.28), rng.f(1.2, 1.38));
          }
      if (!lod)
        for (let s = 8; s < l - 3; s += 15) {
          const f = s / l,
            e = -side * 2.35;
          w.inst(
            'wf_bollard',
            P[a][0] + (P[i][0] - P[a][0]) * f + N[i][0] * e,
            y,
            P[a][1] + (P[i][1] - P[a][1]) * f + N[i][1] * e,
            0,
            0.85,
          );
        }
    }
    const e = P.length - 1,
      q = P[e],
      C = o.red ? [0xd8473a, M.PLAIN] : [0xf5f5f1, M.PLAIN],
      C2 = o.red ? WHITE : [0xd8473a, M.PLAIN];
    for (const [i, st] of [
      [0, 1],
      [e, 0],
    ]) {
      const A = V(i, -2.8, bed),
        B = V(i, 2.8, bed),
        T1 = V(i, 2.8, y),
        T0 = V(i, -2.8, y);
      mb.use(CON[0], CON[1]);
      if (st) mb.quad(B, A, T0, T1);
      else mb.quad(A, B, T1, T0);
    }
    mb.use(CON2[0], CON2[1]).cyl(q[0], bed, q[1], 5, y + 0.4 - bed, lod ? 8 : 16, {});
    mb.use(C[0], C[1]).cyl(q[0], y + 0.4, q[1], 1.15, 3, lod ? 6 : 12, { r1: 0.98, cap: false });
    mb.use(C2[0], C2[1]).cyl(q[0], y + 3.4, q[1], 0.98, 1.6, lod ? 6 : 12, { r1: 0.88, cap: false });
    mb.use(C[0], C[1])
      .cyl(q[0], y + 5, q[1], 0.88, 2.4, lod ? 6 : 12, { r1: 0.74, cap: false })
      .cyl(q[0], y + 7.4, q[1], 1.35, 0.22, lod ? 6 : 12, { capBottom: true });
    mb.use(o.red ? 0xff6a55 : 0x7ff0c0, M.EMISSIVE, 150).cyl(q[0], y + 7.62, q[1], 0.5, 1, 8, { cap: false });
    mb.use(C[0], C[1]).cyl(q[0], y + 8.6, q[1], 0.78, 0.6, 8, { r1: 0.06, capBottom: true });
  },
  market(w) {
    const { o, lod } = w,
      H = o.w / 2,
      D = o.d / 2,
      y = o.y;
    w.box(CON, -H - 1, Math.min(o.y0 ?? y - 2, y - 0.4) - 0.8, -D - 1, H + 1, y + 0.05, D + 2.2);
    w.walk(-H - 1, -D - 1, H + 1, D + 2.2, y + 0.06);
    w.box([0xdfe8ea, M.CORRUGATED], -H, y + 0.05, -D, H, y + 5, -D + 0.25, 'xXzZ');
    w.mb.color(0x8fb8cc).mat(M.CORRUGATED);
    w.mb.gable(-H, -D, H, D, y + 5, 1.7, {
      axis: 'x',
      over: 1.1,
      th: 0.16,
      gableHex: 0xdfe8ea,
      gableMat: M.CORRUGATED,
    });
    for (let x = -H + 0.3; x <= H; x += (o.w - 0.6) / 5)
      w.box(STEEL, x - 0.15, y + 0.05, D - 0.5, x + 0.15, y + 5, D - 0.2, 'xXzZ');
    w.box(STEEL, -H, y + 4.6, D - 0.55, H, y + 5, D - 0.15, 'xXyzZ');
    w.block(-H, y, -D, H, y + 5, -D + 0.25);
    if (lod) return;
    for (let i = 0; i < 7; i++)
      w.inst('wf_catch', -H + 3 + i * 3.7, y + 0.05, w.rng.f(-D + 1.5, D - 2), w.rng.f(-0.3, 0.3));
    for (let i = 0; i < 4; i++)
      w.box([0xf4f6f6, M.PLAIN], -H + 2 + i * 6.4, y + 0.05, -1.2, -H + 6 + i * 6.4, y + 0.75, 0.2, SIDE);
  },
  golf(w) {
    const { o, lod } = w,
      P = [];
    for (let i = 0; i + 2 < o.p.length; i += 3)
      P.push([
        o.p[i] * Math.cos(o.a) - o.p[i + 1] * Math.sin(o.a),
        o.p[i] * Math.sin(o.a) + o.p[i + 1] * Math.cos(o.a),
        o.p[i + 2],
      ]);
    if (lod === 2) return;
    const h = 13;
    for (const [x, z, g] of P) w.box([0x6f9a86, M.PLAIN], x - 0.14, g - 0.6, z - 0.14, x + 0.14, g + h, z + 0.14);
    for (let i = 1; i < P.length; i++) {
      const a = P[i - 1],
        b = P[i];
      w.mb
        .use(0x6fae8c, M.MESH)
        .quad(
          [a[0], a[2] + 0.1, a[1]],
          [b[0], b[2] + 0.1, b[1]],
          [b[0], b[2] + h - 0.1, b[1]],
          [a[0], a[2] + h - 0.1, a[1]],
        )
        .quad(
          [b[0], b[2] + 0.1, b[1]],
          [a[0], a[2] + 0.1, a[1]],
          [a[0], a[2] + h - 0.1, a[1]],
          [b[0], b[2] + h - 0.1, b[1]],
        );
      w.beam([0x6f9a86, M.PLAIN], [a[0], a[2] + h, a[1]], [b[0], b[2] + h, b[1]], 0.1);
    }
    const L = o.w / 2 - 3,
      y = o.y0 + 0.2;
    w.box(CON2, -L, y - 1.8, o.v - 4, L, y, o.v + 2.6);
    w.box([0xeef0ec, M.CORRUGATED], -L, y, o.v - 4, L, y + 3, o.v - 3.8, 'xXzZ');
    w.mb.use(0x4f9a7c, M.CORRUGATED).box(-L - 0.4, y + 3, o.v - 4.4, L + 0.4, y + 3.18, o.v + 3, ALL);
    for (let x = -L + 0.1; x <= L; x += (2 * L - 0.2) / 8)
      w.box(STEEL, x - 0.07, y, o.v + 2.2, x + 0.07, y + 3, o.v + 2.34, 'xXzZ');
    if (!lod)
      for (let x = -L + 3.4; x < L; x += (2 * L - 0.2) / 8)
        w.box([0x6fbf7f, M.PLAIN], x - 0.8, y, o.v, x + 0.8, y + 0.06, o.v + 1.6, SIDE);
    w.walk(-L, o.v - 4, L, o.v + 2.6, y);
    w.block(-L, y, o.v - 4, L, y + 3, o.v - 3.7);
  },
};

/** Fish ladder: a stepped channel beside the bank, pools 2.2 m long. */
function ladderPass(w, x1, bed, big = 0) {
  const { o, lod } = w;
  if (lod) return;
  const x0 = x1 - (big ? 3.4 : 2.6),
    d = o.l1 - o.l2,
    n = Math.max(3, Math.min(9, Math.round(d / 0.24))),
    z0 = 1.3,
    l = 2.1;
  for (let i = 0; i < n; i++) {
    const y = o.l1 - 0.05 - (d * (i + 0.6)) / n,
      z = z0 + i * l;
    w.box(CON, x0 + 0.3, bed, z, x1, y - 0.12, z + l, 'Y');
    w.box(DARK, x0 + 0.3, bed, z + l - 0.2, x1 - 0.7, y + 0.14, z + l, 'XYzZ');
  }
  w.box(CON, x0, bed, 1.25, x0 + 0.3, o.l1 + 0.45, z0 + n * l + 0.3);
}
/** Stairs along a wall: landing at the top, steps to the side, landing below. */
function flight(w, L, y1, bed, W, wet) {
  const { o, lod, mb } = w,
    m = o.m ? 1 : -1,
    H = o.y - y1,
    n = Math.max(2, Math.round(H / 0.18)),
    run = n * 0.29,
    F = (x0, x1) => [Math.min(m * x0, m * x1), Math.max(m * x0, m * x1)],
    b = (l, x0, y0, z0, x3, y3, z1, f) => {
      const [p, q] = F(x0, x3);
      w.box(l, p, y0, z0, q, y3, z1, m > 0 ? f : f.replace(/[xX]/g, (c) => (c === 'x' ? 'X' : 'x')));
    };
  b(L, -0.65, bed, 0.02, 0.65, o.y - 0.02, W, 'xYZ' + 'X');
  if (lod) {
    mb.use(L[0], L[1]);
    const A = [m * 0.65, o.y - 0.02],
      B = [m * (0.65 + run), y1],
      q = [
        [A[0], A[1], 0.02],
        [A[0], A[1], W],
        [B[0], B[1], W],
        [B[0], B[1], 0.02],
      ],
      s = [
        [A[0], bed, W],
        [B[0], bed, W],
        [B[0], B[1], W],
        [A[0], A[1], W],
      ];
    if (m < 0) {
      q.reverse();
      s.reverse();
    }
    mb.quad(...q).quad(...s);
  } else
    for (let i = 0; i < n; i++) {
      const x = 0.65 + i * 0.29,
        y = o.y - 0.02 - ((i + 1) * (H - 0.02)) / n;
      if (i < n - 1 || !wet) b(L, x, bed, 0.02, x + 0.29, y, W, 'YZ' + 'X');
    }
  const e = 0.65 + run;
  if (wet) b(L, e - 0.29, bed, 0.02, e + 1.7, y1, W + 0.0, 'XYZ');
  if (lod) return;
  const R = [0x8fa3b5, M.PLAIN],
    z = W - 0.1;
  rail(w, [m * -0.6, o.y - 0.02, z], [m * 0.6, o.y - 0.02, z], R, 1.2);
  rail(w, [m * 0.7, o.y - 0.02, z], [m * (e - 0.1), y1 + 0.02, z], R, 1.6);
  rail(w, [m * -0.58, o.y - 0.02, 0.1], [m * -0.58, o.y - 0.02, z - 0.1], R, 1.2);
  const wk = (x0, x3, a, c) => w.out.walk([w.W(m * x0, a, 0), w.W(m * x3, c, 0), w.W(m * x3, c, W), w.W(m * x0, a, W)]);
  wk(-0.65, 0.65, o.y, o.y);
  wk(0.65, e, o.y, y1);
  if (wet) wk(e, e + 1.7, y1, y1);
}
