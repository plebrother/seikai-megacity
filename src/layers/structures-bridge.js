// Bridges: girder, arch, truss, stone, cable, suspension (parapets only), canal and wood. One edge = one complete bridge.
import { ROADS as R, ZONES as Z } from '../../core/constants.js';
import { M } from '../../core/matids.js';
import { hash01, hashN } from '../../core/rng.js';
import {
  C,
  clamp,
  at,
  pos,
  cut,
  sweep,
  bar,
  mirror,
  cap,
  local,
  extrude,
  octa,
  member,
  frame,
  endOf,
  free,
  nearTo,
  isFast,
  runs,
  levelled,
} from './structures-util.js';
import { planned, drawPier } from './structures-viaduct-piers.js';
import { LIP, styleOf, viaduct, abutment, rails, sideRanges, edgeWall, walk } from './structures-viaduct.js';

const STEEL = [0x8fb8dc, 0xa9c4d8, 0xe9eef1, 0xc8705a, 0x9dbfa2, 0x7fa3c8, 0xd98b66];
const CURB = 0.42; // width of the curb outside the sidewalk

/** Type when the data leaves it open: by span, class and surroundings. */
export function typeOf(e, L, A, f) {
  if (['arch', 'truss', 'cable'].includes(e.br) && blocked(e, f) > 0.5) return 'girder'; // no room for ribs and pylons where blocks border the road
  if (['girder', 'arch', 'truss', 'stone', 'cable', 'suspension', 'canal', 'wood'].includes(e.br)) return e.br;
  const m = at(f, f.L / 2),
    z = A.zone(m.x, m.z),
    h = hash01(e.id, 31),
    wat = A.water(m.x, m.z);
  if (!wat) return 'girder';
  if (z === Z.HERITAGE) return L < 40 ? (h < 0.5 ? 'wood' : 'stone') : 'girder';
  if (z === Z.PARK && L < 45) return 'stone';
  if (L < 45) return e.cls <= R.TRUNK ? 'girder' : 'canal';
  if (L > 260 && e.cls <= R.AVENUE) return h < 0.5 ? 'cable' : 'arch';
  if (L > 70 && !isFast(e)) return h < 0.4 ? 'arch' : h < 0.6 ? 'truss' : 'girder';
  return 'girder';
}
/** Share of the bridge that has a levelled block right beside it (the worse side). */
const blocked = (e, f) =>
  Math.max(...[1, -1].map((side) => runs(f.L, 2, (s) => levelled(e, side, s)).reduce((a, q) => a + q[1] - q[0], 0))) /
  f.L;
/** The parts of a side that need a curb and a railing: everywhere except where a levelled block begins. */
const edges = (x, side) =>
  (x.side[side] ||= !(side > 0 ? x.e.gl : x.e.gr)
    ? [x.f]
    : runs(x.f.L, 1, (s) => !levelled(x.e, side, s), 1.5).map(([a, b]) => cut(x.f, a, b)));
/** The bridge that goes on beyond an end of e: long crossings come as several edges in a row. */
const mate = (A, e, end) => {
  const n = (end ? e.jb : e.ja) && A.node.get(end ? e.b : e.a),
    a = n?.arms.length === 2 && n.arms.find((q) => q.e !== e.id);
  return a && a.st === 'B' ? a.e : -1;
};
/** Common number of all bridges in a row: they share colours and details. */
function rowOf(A, e) {
  let m = e.id;
  for (const end of [0, 1]) {
    let c = e,
      k = end,
      i = 0;
    while (i++ < 6) {
      const id = mate(A, c, k);
      if (id < 0) break;
      m = Math.min(m, id);
      const nx = A.byId.get(id),
        nd = k ? c.b : c.a;
      if (!nx) break;
      k = nx.a === nd ? 1 : 0;
      c = nx;
    }
  }
  return m;
}
export function bridge(t, A, e, out, lod) {
  const f = frame(e);
  if (!f) return;
  const type = typeOf(e, f.L, A, f),
    mb = out.mesh(),
    id = rowOf(A, e),
    x = {
      t,
      A,
      e,
      f,
      mb,
      out,
      lod,
      side: {},
      crown: !e.under && !A.across(at(f, f.L / 2), 12).some((o) => o.e !== e && o.y > at(f, f.L / 2).y + 4),
      on: [mate(A, e, 0) >= 0, mate(A, e, 1) >= 0],
      h: (k) => hash01(id, 5, k),
      st: styleOf(e),
      paint: STEEL[hashN(id, 9) % STEEL.length],
    };
  x.sp = type === e.br ? planned(t.meta, 'e', e.id) : null; // piers from gen stage 65, unless the layer had to choose another type
  mb.setSeed(e.id & 255);
  if (type === 'girder' && isFast(e)) return viaduct(t, A, e, out, lod);
  TYPES[type](x);
  if (x.sp) for (const p of x.sp.d || []) drawPier(mb, out, p, lod, A);
  if (lod === 0) walk(out, f, e);
}

/** Short slab bridge where a ground road runs over a trench (f = the part above the trench). */
export function overpass(A, e, f, out, lod) {
  const x = {
    A,
    e,
    f,
    mb: out.mesh(),
    out,
    lod,
    side: { 1: [f], [-1]: [f] },
    h: (k) => hash01(e.id, 5, k),
    st: styleOf(e),
    paint: C.concrete,
  };
  girders(x, () => 0.95, { solid: true, hex: C.concrete });
  guards(x);
}

// ------------------------------------------------------------------------------------------------ parts
/** Abutments at the ends that lie on land. */
function ends(x, D, o) {
  for (const [s, dir, k] of [
    [0, 1, 0],
    [x.f.L, -1, 1],
  ]) {
    const n = endOf(x.A, x.e, k),
      q = at(x.f, s);
    if (n !== 'land' && !(n === 'end' && q.y - x.A.ground(q.x, q.z).y < 4)) continue;
    abutment(x.mb, x.A, x.f, x.e, s, dir, D, { a: CURB - 0.12, ...o });
  }
}
/** Concrete slab edge with a curb, along the outer edge of the sidewalk or shoulder. */
function curbs(x, { top = 0.22, w = CURB, lip = LIP, hex = C.parapet, mat = M.CONCRETE } = {}) {
  const { e, mb } = x;
  mb.use(hex, mat);
  for (const side of [1, -1])
    for (const f of edges(x, side)) {
      const h = side > 0 ? e.hL : e.hR,
        y = side > 0 ? e.yL : e.yR,
        p = [
          [0, y - 0.05],
          [0, y + top],
          [w, y + top],
          [w, -lip],
          [0, -lip],
        ];
      sweep(mb, f, mirror(p, side, h));
      if (x.lod < 2)
        for (const [i, d] of [
          [0, -1],
          [f.p.length - 1, 1],
        ])
          cap(mb, f, i, mirror(p, side, h), d);
    }
}
/** Railings of street bridges. kind: bars, panel, glass; pillars with lamps every `lamp` metres. */
function railing(x, kind, { top = 0.22, w = CURB, hex = 0xe6ebee, lamp = 0 } = {}) {
  const { e, mb, lod } = x;
  if (lod === 2) return;
  for (const side of [1, -1])
    for (const f of edges(x, side)) {
      const h = side > 0 ? e.hL : e.hR,
        y = (side > 0 ? e.yL : e.yR) + top,
        c = w / 2,
        line = (o, hw, y0, y1, faces = 'lrtb') => {
          const a = side * (h + o);
          bar(mb, f, a - hw, a + hw, y0, y1, faces);
        };
      if (lod === 1) {
        mb.use(hex, M.PLAIN);
        line(c, 0.05, y + 0.3, y + 0.95, 'lrt');
        continue;
      }
      mb.use(hex, M.PLAIN);
      line(c, 0.055, y + 0.92, y + 1.02);
      const n = Math.max(2, Math.round(f.L / 2));
      if (kind === 'bars') {
        line(c, 0.03, y + 0.1, y + 0.16);
        line(c, 0.025, y + 0.5, y + 0.55);
        line(c, 0.025, y + 0.72, y + 0.77);
      }
      if (kind === 'panel') {
        line(c, 0.035, y + 0.1, y + 0.62);
        line(c, 0.025, y + 0.74, y + 0.79);
      }
      if (kind === 'glass') {
        mb.use(C.glass, M.GLASS);
        line(c, 0.02, y + 0.12, y + 0.8);
        mb.use(hex, M.PLAIN);
      }
      for (let i = 0; i <= n; i++) {
        const s = f.s[0] + clamp((i * f.L) / n, 0.1, f.L - 0.1);
        local(mb, at(f, s), () => {
          const X = side * (h + c);
          mb.box(X - 0.065, y, -0.055, X + 0.065, y + 0.92, 0.055, 'xXzZ');
        });
      }
      if (lamp) lamps({ f, mb }, side, h + c, y, lamp);
    }
}
/** Lamp on a pillar of the railing: slim post with a globe or a lantern box. */
function lamps(x, side, d, y, step, { globe = true, hgt = 3.4, col = 0x4f6a72 } = {}) {
  const { f, mb } = x,
    n = Math.max(1, Math.round(f.L / step));
  for (let i = 0; i < n; i++) {
    const s = f.s[0] + ((i + 0.5) * f.L) / n;
    local(mb, at(f, s), () => {
      const X = side * d;
      mb.use(col, M.PLAIN)
        .cyl(X, y - 0.02, 0, 0.13, 0.5, 8, { r1: 0.08, cap: false })
        .cyl(X, y + 0.48, 0, 0.06, hgt - 0.5, 8, { cap: false });
      if (globe)
        mb.cyl(X, y + hgt - 0.03, 0, 0.13, 0.12, 8, { r1: 0.2 })
          .use(0xfff3d6, M.EMISSIVE, 60)
          .sphere(X, y + hgt + 0.32, 0, 0.27, 12, 8);
      else
        mb.box(X - 0.2, y + hgt, -0.2, X + 0.2, y + hgt + 0.08, 0.2, 'xXyYzZ')
          .box(X - 0.25, y + hgt + 0.52, -0.25, X + 0.25, y + hgt + 0.62, 0.25, 'xXyYzZ')
          .use(0xffe9bd, M.EMISSIVE, 60)
          .box(X - 0.15, y + hgt + 0.08, -0.15, X + 0.15, y + hgt + 0.52, 0.15, 'xXzZ');
    });
  }
}
/** Steel or concrete girders under a street bridge. depth(s) gives the haunch. */
function girders(x, depth, { hex = x.paint, solid = false } = {}) {
  const { f, e, mb, lod } = x,
    a = e.hL,
    b = e.hR,
    W = a + b,
    c = (a - b) / 2,
    g = cut(f, 0, f.L, lod ? 9 : 4.5),
    last = g.p.length - 1,
    D = (i) => depth(g.s[i]);
  if (lod === 2) {
    mb.use(C.soffit, M.CONCRETE);
    sweep(mb, g, (i) => [
      [a + CURB, -LIP],
      [a + CURB * 0.5, -D(i)],
      [-b - CURB * 0.5, -D(i)],
      [-b - CURB, -LIP],
    ]);
    return;
  }
  mb.use(C.soffit, M.CONCRETE);
  sweep(mb, f, [
    [a, -LIP],
    [-b, -LIP],
  ]);
  for (const [i, d] of [
    [0, -1],
    [f.p.length - 1, 1],
  ])
    cap(
      mb,
      f,
      i,
      [
        [a, 0],
        [a, -LIP],
        [-b, -LIP],
        [-b, 0],
      ],
      d,
    );
  if (f.L < 3) return; // the two abutments fill it
  mb.use(hex, solid ? M.CONCRETE : M.PLAIN);
  const n = solid ? 1 : clamp(Math.round(W / 3), 2, 7),
    hw = solid ? W * 0.36 : lod ? 0.22 : 0.13,
    X = Array.from({ length: n }, (_, i) => c + (i - (n - 1) / 2) * ((W - 1) / n)),
    used = lod && n > 3 ? [X[0], X[n >> 1], X[n - 1]] : X;
  for (const q of used) {
    const p = (i) => [
      [q + hw, -LIP],
      [q + hw * (solid ? 0.8 : 1), -D(i)],
      [q - hw * (solid ? 0.8 : 1), -D(i)],
      [q - hw, -LIP],
    ];
    sweep(mb, g, p);
    cap(mb, g, 0, p(0), -1);
    cap(mb, g, last, p(last), 1);
    if (!lod && !solid) {
      const k = (i) => [
        [q - 0.3, -D(i) - 0.08],
        [q - 0.3, -D(i) - 0.002],
        [q + 0.3, -D(i) - 0.002],
        [q + 0.3, -D(i) - 0.08],
        [q - 0.3, -D(i) - 0.08],
      ];
      sweep(mb, g, k);
      cap(mb, g, 0, k(0).slice(0, 4), -1);
      cap(mb, g, last, k(last).slice(0, 4), 1);
    }
  }
  if (lod || solid) return;
  const m = Math.max(1, Math.round(f.L / 6));
  for (let k = 0; k < m; k++) {
    const s = ((k + 0.5) * f.L) / m,
      d = depth(s);
    local(mb, at(f, s), () => {
      for (let i = 1; i < n; i++) mb.box(X[i - 1] + hw, -LIP - (d - LIP) * 0.6, -0.1, X[i] - hw, -LIP, 0.1, 'yzZ');
      for (const [q, sg] of [
        [X[0] - hw, -1],
        [X[n - 1] + hw, 1],
      ])
        mb.box(Math.min(q, q + sg * 0.17), -d, -0.05, Math.max(q, q + sg * 0.17), -LIP, 0.05, sg < 0 ? 'xzZ' : 'XzZ');
    });
  }
}
/** Pier positions: equal spans, moved off roads, tracks and river edges. */
function places(x, n, r = 1.1) {
  if (x.sp) return (x.sp.p || []).map((p) => p[0]).filter((s) => s > 1 && s < x.f.L - 1);
  const { A, f, e } = x,
    o = [],
    sp = f.L / n;
  for (let k = 1; k < n; k++) {
    const s0 = k * sp,
      q0 = at(f, s0),
      { near, polys } = nearTo(A, q0.x, q0.z, 60),
      lim = sp * 0.25;
    let hit = null;
    for (let d = 0; d <= lim && hit === null; d += 1.5)
      for (const s of d ? [s0 + d, s0 - d] : [s0]) {
        const q = at(f, s);
        let ok = true;
        for (const w of [-e.hR * 0.75, 0, e.hL * 0.75])
          if (!free(near, polys, q.x + q.vx * w, q.z + q.vz * w, r, q.y)) {
            ok = false;
            break;
          }
        if (ok) {
          hit = s;
          break;
        }
      }
    if (hit !== null) o.push(hit);
  }
  return o;
}
/** All wall piers of a bridge. D: depth of the girder there. With planned data this includes the piers under the joints of a row of bridges, each drawn by one of them. */
function walls(x, P, D, o = {}) {
  const d = typeof D === 'function' ? D : () => D;
  if (!x.sp) for (const s of P) wallPier(x, s, d(s), o);
  else
    for (const [s, own, yaw, len] of x.sp.p || [])
      if (own) wallPier(x, clamp(s, 0, x.f.L), d(clamp(s, 0, x.f.L)), { ...o, plan: [yaw, len] });
}
/** Wall pier. In water it is turned into the stream and gets pointed noses, on land it is a plain oblong. */
function wallPier(x, s, D, { hex = C.pier, mat = M.CONCRETE, th = 1.7, top = 0.24, plan: given = null } = {}) {
  const { A, f, e, mb, lod, out } = x,
    q = at(f, s),
    n = Math.hypot(q.vx, q.vz),
    nx = q.vx / n,
    nz = q.vz / n,
    gr = A.ground(q.x, q.z),
    w = A.water(q.x, q.z),
    W = e.hL + e.hR,
    c = (e.hL - e.hR) / 2,
    yT = q.y - D - top;
  let yaw = q.yaw,
    len = W * 0.86;
  if (given) [yaw, len] = given;
  else if (w && (w.dx || w.dz)) {
    let cs = w.dx * nx + w.dz * nz,
      dx = w.dx,
      dz = w.dz;
    if (cs < 0) {
      cs = -cs;
      dx = -dx;
      dz = -dz;
    }
    if (cs > 0.62) {
      yaw = Math.atan2(dx, dz) - Math.PI / 2;
      len = (W * 0.84) / cs;
    }
  } // local x runs with the stream
  const cx = q.x + q.vx * c,
    cz = q.z + q.vz * c,
    yb = Math.min(gr.y, q.y - D - 2) - (gr.sure ? 1.2 : 6),
    h = th / 2,
    wl = w ? w.level : null;
  if (yT - yb < 0.6) return;
  mb.push().translate(cx, 0, cz).rotateY(yaw).use(hex, mat);
  const nose = w ? th * 0.95 : 0.35,
    plan = (L, k, g) => [
      [-L / 2 - g, 0],
      [-L / 2, k],
      [L / 2, k],
      [L / 2 + g, 0],
      [L / 2, -k],
      [-L / 2, -k],
    ],
    ring = (P, y0, y1) => {
      for (let i = 0; i < P.length; i++) {
        const a = P[i],
          b = P[(i + 1) % P.length];
        mb.quad([a[0], y0, a[1]], [b[0], y0, b[1]], [b[0], y1, b[1]], [a[0], y1, a[1]]);
      }
    };
  if (w && lod < 2) {
    const ym = Math.min(yT - 0.9, wl + 1.5),
      P = plan(len * 0.92, h, nose);
    ring(P, yb, ym);
    mb.use(C.foot, mat);
    fan(mb, plan(len * 0.92 + 0.3, h + 0.15, nose), ym, ym + 0.22);
    mb.use(hex, mat);
    const B = plan(len * 0.86, h * 0.8, 0.3);
    ring(B, ym + 0.22, yT);
    if (!lod) {
      mb.use(C.foot, mat);
      fan(mb, plan(len + 1.6, h + 1, nose + 0.6), yb, wl - 0.25);
    }
  } else ring(plan(len * 0.9, h * 0.85, 0.35), yb, yT);
  mb.pop();
  if (lod === 2) return;
  local(mb, { ...q, vx: nx, vz: nz }, () => {
    const a = W * 0.47,
      k = th * 0.62,
      y = yT - q.y;
    mb.use(C.parapet, mat);
    extrude(
      mb,
      [
        [c - a, y],
        [c - a, y - 0.5],
        [c - a + 0.8, y - 0.95],
        [c + a - 0.8, y - 0.95],
        [c + a, y - 0.5],
        [c + a, y],
      ],
      -k,
      k,
    );
    if (!lod) {
      mb.use(0x8794a3, M.PLAIN);
      for (const d of [-0.38, -0.13, 0.13, 0.38])
        mb.box(c + W * d - 0.35, y, -0.3, c + W * d + 0.35, y + top + 0.01, 0.3, 'xXzZ');
    }
  });
  if (!lod) out.block({ x: cx, z: cz, yaw, w: len + 1, d: th + 0.6, y0: gr.y - 1, y1: gr.y + 4 });
}
/** Solid of a convex plan with a flat top. */
function fan(mb, P, y0, y1) {
  for (let i = 0; i < P.length; i++) {
    const a = P[i],
      b = P[(i + 1) % P.length];
    mb.quad([a[0], y0, a[1]], [b[0], y0, b[1]], [b[0], y1, b[1]], [a[0], y1, a[1]]);
    if (i > 0 && i < P.length - 1) mb.tri([P[0][0], y1, P[0][1]], [a[0], y1, a[1]], [b[0], y1, b[1]]);
  }
}

// ------------------------------------------------------------------------------------------------ types
/** Vehicle barrier or pedestrian railing, whichever fits the class. */
function guards(x, o = {}) {
  const { e, f, mb, lod } = x;
  if (isFast(e)) {
    for (const side of [1, -1])
      for (const r of sideRanges(x.A, e, f, side)) edgeWall(mb, f, e, side, r, x.st, x.A, lod, { housing: false });
    return;
  }
  curbs(x, o);
  if (e.swL || e.swR || e.cls >= R.PEDESTRIAN)
    railing(x, ['bars', 'panel', 'bars', 'glass'][Math.floor(x.h(1) * 4)], o);
  else if (lod < 2)
    for (const side of [1, -1])
      for (const g of edges(x, side)) rails(mb, g, side, side > 0 ? e.hL : e.hR, 0, () => 0, lod);
}
const TYPES = {
  girder(x) {
    const { f, e, lod } = x,
      n = Math.max(1, Math.round(f.L / 42)),
      P = places(x, n),
      all = x.sp?.p?.length ? x.sp.p.map((p) => p[0]) : P,
      K = [...(all[0] < 0.5 ? [] : [0]), ...all, ...(all[all.length - 1] > f.L - 0.5 ? [] : [f.L])],
      span = x.sp?.m || Math.max(4, ...K.slice(1).map((s, i) => s - K[i])),
      foot = e.cls >= R.PEDESTRIAN && e.cls <= R.STAIR,
      d0 = clamp(span * 0.034, foot ? 0.62 : 0.8, 1.5),
      d1 = Math.min(clamp(span * 0.058, 0.8, 2.7), all.length ? 9 : d0),
      solid = x.h(2) < 0.35;
    const depth = (s) => {
      if (!all.length) return d0;
      let m = 1e9;
      for (const p of all) m = Math.min(m, Math.abs(s - p));
      const u = clamp(1 - m / (span * 0.5), 0, 1);
      return d0 + (d1 - d0) * u * u;
    };
    girders(x, depth, { solid, hex: solid ? C.concrete : x.paint });
    guards(x);
    ends(x, d0 + 0.1);
    walls(x, P, d1 + (solid ? 0 : 0.08));
    if (lod === 0 && !isFast(e)) nameposts(x);
  },
  arch(x) {
    const { f, e, mb, lod, paint } = x,
      n = Math.max(1, Math.round(f.L / 92)),
      P = places(x, n, 1.4),
      K = [0, ...P, f.L],
      hw = 0.42,
      D = 1.25;
    girders(x, () => D, { hex: paint });
    guards(x);
    ends(x, D + 0.1);
    walls(x, P, D + 0.08, { th: 2.4 });
    const dl = e.hL + CURB + 0.62,
      dr = -e.hR - CURB - 0.62;
    for (let k = 1; k < K.length; k++) {
      const a = K[k - 1] + (k > 1 ? 0.7 : 0.3),
        b = K[k] - (k < K.length - 1 ? 0.7 : 0.3),
        L = b - a,
        rise = clamp(L * 0.19, 4, 26),
        m = lod === 2 ? 8 : lod ? 14 : Math.max(18, Math.round(L / 3)),
        arc = (u) => 0.75 + rise * (1 - (2 * u - 1) ** 2),
        path = Array.from({ length: m + 1 }, (_, i) => [a + (L * i) / m, arc(i / m)]),
        th = clamp(L * 0.013, 0.8, 1.5);
      mb.use(paint, M.PLAIN);
      for (const d of [dl, dr]) {
        member(mb, f, path, d - hw, d + hw, (i) => th * (1 + 0.35 * Math.abs((2 * i) / m - 1)), {
          faces: lod === 2 ? 'lrt' : 'lrtb',
        });
        bar(mb, cut(f, a, b), d - hw * 0.92, d + hw * 0.92, -0.75, 0.72, 'lrtbe');
        if (lod === 2) continue;
        const nh = Math.max(2, Math.round(L / (lod ? 12 : 6))),
          w = lod ? 0.16 : 0.075;
        for (let i = 1; i < nh; i++) {
          const u = i / nh,
            y = arc(u) - th / 2;
          if (y < 1.7) continue;
          local(mb, at(f, a + L * u), () => mb.box(d - w, 0.7, -w, d + w, y + 0.1, w, 'xXzZ'));
        }
      }
      if (lod === 2 || !x.crown) continue;
      const step = lod ? 18 : 9,
        nb = Math.floor(L / step);
      let prev = null;
      for (let i = 0; i <= nb; i++) {
        const u = i / nb,
          y = arc(u);
        if (y < 6.6) {
          prev = null;
          continue;
        }
        const s = a + L * u,
          l = pos(f, s, dl - hw, y),
          r = pos(f, s, dr + hw, y);
        mb.beam(l, r, 0.45, 0.5, false);
        if (prev && !lod) {
          mb.beam([prev.l[0], prev.l[1], prev.l[2]], r, 0.22, 0.2, false);
          mb.beam([prev.r[0], prev.r[1] + 0.24, prev.r[2]], [l[0], l[1] + 0.24, l[2]], 0.22, 0.2, false);
        }
        prev = { l, r };
      }
    }
    if (!lod) floorbeams(x, dr, dl, D);
    if (!lod) nameposts(x);
  },
  truss(x) {
    const { f, e, mb, lod, paint } = x,
      n = Math.max(1, Math.round(f.L / 75)),
      P = places(x, n, 1.3),
      K = [0, ...P, f.L],
      D = 1.15,
      dl = e.hL + CURB + 0.5,
      dr = -e.hR - CURB - 0.5,
      hw = 0.26;
    girders(x, () => D);
    guards(x);
    ends(x, D + 0.1);
    walls(x, P, D + 0.08, { th: 2.2 });
    for (let k = 1; k < K.length; k++) {
      const a = K[k - 1] + 0.5,
        b = K[k] - 0.5,
        L = b - a,
        m = Math.max(4, 2 * Math.round(L / 14)),
        H = clamp(L * 0.1, 6.6, 8.5),
        y0 = 0.35,
        top = (i) => y0 + H + (L > 60 ? 0.12 * L * 0.35 * (1 - ((2 * i) / m - 1) ** 2) : 0),
        S = (i) => a + (L * i) / m;
      mb.use(paint, M.PLAIN);
      for (const d of [dl, dr]) {
        bar(mb, cut(f, a, b), d - hw, d + hw, y0 - 0.95, y0 + 0.28, 'lrtbe');
        const chord = [];
        for (let i = 1; i < m; i++) chord.push([S(i), top(i)]);
        member(
          mb,
          f,
          [
            [a + 0.2, y0 + 0.2],
            [S(1), top(1)],
          ],
          d - hw * 0.98,
          d + hw * 0.98,
          0.5,
          { ends: false },
        );
        member(
          mb,
          f,
          [
            [S(m - 1), top(m - 1)],
            [b - 0.2, y0 + 0.2],
          ],
          d - hw * 0.98,
          d + hw * 0.98,
          0.5,
          { ends: false },
        );
        member(mb, f, chord, d - hw, d + hw, 0.5);
        if (lod === 2) continue;
        for (let i = 1; i < m; i++) {
          const w = lod ? 0.18 : 0.14;
          local(mb, at(f, S(i)), () => mb.box(d - w, y0 + 0.25, -0.13, d + w, top(i) - 0.2, 0.13, 'xXzZ'));
          if (i < m - 1)
            member(
              mb,
              f,
              i % 2
                ? [
                    [S(i), top(i) - 0.1],
                    [S(i + 1), y0 + 0.2],
                  ]
                : [
                    [S(i), y0 + 0.2],
                    [S(i + 1), top(i + 1) - 0.1],
                  ],
              d - w * 0.9,
              d + w * 0.9,
              0.3,
              { ends: false },
            );
        }
      }
      if (lod === 2 || !x.crown) continue;
      for (let i = 1; i < m; i++) {
        const y = top(i),
          l = pos(f, S(i), dl - hw, y),
          r = pos(f, S(i), dr + hw, y);
        mb.beam(l, r, 0.3, 0.42, false);
        if (!lod && i < m - 1) {
          const l2 = pos(f, S(i + 1), dl - hw, top(i + 1) - 0.05),
            r2 = pos(f, S(i + 1), dr + hw, top(i + 1) + 0.17);
          mb.beam([l[0], l[1] + 0.17, l[2]], r2, 0.18, 0.14, false);
          mb.beam([r[0], r[1] - 0.05, r[2]], l2, 0.18, 0.14, false);
        }
        if (!lod && (i === 1 || i === m - 1)) {
          const l3 = pos(f, S(i), dl - hw, y - 1.15),
            r3 = pos(f, S(i), dr + hw, y - 1.15);
          mb.beam(l3, r3, 0.24, 0.3, false);
        }
      }
    }
    if (!lod) floorbeams(x, dr, dl, D);
  },
  cable(x) {
    const { f, e, mb, lod, A } = x,
      L = f.L,
      two = L > 230,
      S = x.sp?.t?.length === (two ? 2 : 1) ? x.sp.t : two ? [L * 0.23, L * 0.77] : [L * (x.h(3) < 0.5 ? 0.5 : 0.4)],
      main = two ? L * 0.54 : L * 0.5,
      H = clamp(main * (two ? 0.27 : 0.4), 16, 95),
      D = 1.9,
      dl = e.hL + CURB + 0.95,
      dr = -e.hR - CURB - 0.95,
      col = [0xf1f3f2, 0xdfe8ee, 0xe9e2d6][Math.floor(x.h(4) * 3)],
      cc = [0xf4f6f6, 0xe5522f, 0xa9d3e8][Math.floor(x.h(5) * 3)];
    girders(x, () => D, { solid: true, hex: C.concrete });
    guards(x);
    ends(x, D + 0.1);
    mb.use(col, M.CONCRETE);
    if (lod < 2) for (const d of [dl, dr]) bar(mb, f, d - 0.45, d + 0.45, -0.7, 0.32, 'lrtbe');
    const lean = x.crown && x.h(6) < 0.5,
      lw = clamp(H * 0.03, 0.9, 1.9),
      xl = dl + 0.55 + lw,
      xr = dr - 0.55 - lw,
      mid = (xl + xr) / 2;
    for (const s of S) {
      const q = at(f, s),
        n = Math.hypot(q.vx, q.vz),
        Q = { ...q, vx: q.vx / n, vz: q.vz / n },
        g = A.ground(q.x, q.z),
        w = A.water(q.x, q.z),
        yb = g.y - q.y - (g.sure ? 1.2 : 7),
        top = H,
        tilt = lean ? 0.78 : 0.12,
        X = (d, y) => (y <= 0 ? d : d + (mid - d) * tilt * (y / top)),
        lx = lw * 0.62;
      mb.use(col, M.CONCRETE);
      local(mb, Q, () => {
        for (const d of [xl, xr])
          for (const [y0, y1] of [
            [yb, 0],
            [0, top],
          ]) {
            const a0 = X(d, y0),
              a1 = X(d, y1),
              p = [
                [a0 - lx, y0],
                [a0 + lx, y0],
                [a1 + lx * (y1 ? 0.8 : 1), y1],
                [a1 - lx * (y1 ? 0.8 : 1), y1],
              ];
            extrude(mb, p, -lw, lw, { skip: (k) => k === 0 || (k === 2 && y1 === 0) });
          }
        const beam = (y, h) => {
          const a = X(xr, y) + lx * 0.6,
            b = X(xl, y) - lx * 0.6;
          if (b - a > 0.3) mb.box(a, y - h / 2, -lw * 0.7, b, y + h / 2, lw * 0.7, 'yYzZ');
        };
        beam(-D - 1.35, 2.1);
        beam(top * 0.62, 1.5);
        beam(top - 1.4, 1.6);
        if (lod < 2) {
          mb.use(C.foot, M.CONCRETE);
          const yf = w ? w.level + 1.2 - q.y : g.y - q.y + 0.3;
          for (const d of [xl, xr]) octa(mb, d, 0, lw * 1.9, lw * 2.2, 1, yb, yf, { top: true });
        }
      });
      const nc = lod === 2 ? 3 : lod ? 6 : Math.round(clamp(main / 13, 6, 13)),
        r = lod === 2 ? 0.2 : lod ? 0.15 : 0.085,
        reach = two ? [s, main / 2] : [s, L - s];
      mb.use(cc, M.PLAIN);
      for (const [dir, R0] of [
        [-1, reach[0]],
        [1, reach[1]],
      ])
        for (let i = 1; i <= nc; i++) {
          const u = i / nc,
            s1 = s + dir * (R0 * 0.96 * u),
            y = top * (0.6 + 0.36 * u);
          for (const d of [xl, xr]) {
            const n1 = Math.hypot(at(f, s).vx, at(f, s).vz),
              a = pos(f, s, X(d, y) / n1, y),
              b = pos(f, clamp(s1, 1, L - 1), d > mid ? dl : dr, 0.3);
            if (lod) mb.beam(a, b, r * 2, r * 2, false);
            else mb.tube([a, b], r, 6);
          }
        }
    }
    if (x.sp) return walls(x, [], D);
    const side = places(x, Math.max(1, Math.round(L / 60)), 1.2).filter(
      (s) => S.every((p) => Math.abs(p - s) > 38) && (!two || s < S[0] || s > S[1]),
    );
    for (const s of side) if (!two || L * 0.23 > 70) wallPier(x, s, D);
  },
  suspension(x) {
    const { f, e, mb, lod } = x;
    for (const side of [1, -1])
      for (const r of sideRanges(x.A, e, f, side))
        if (r.t !== 'none')
          edgeWall(
            mb,
            f,
            e,
            side,
            { ...r, t: r.t === 'slot' ? 'slot' : 'inner' },
            { ...x.st, rail: 'steel' },
            x.A,
            lod,
            { housing: false },
          );
  },
  stone(x) {
    const { f, e, mb, lod, A } = x,
      hex = [0xcfcabd, 0xc3c2ba, 0xd6cdb9][Math.floor(x.h(1) * 3)],
      w = 0.5,
      mL = at(f, f.L / 2),
      wat = A.water(mL.x, mL.z),
      base = Math.min(wat ? wat.level + 0.25 : 1e9, A.ground(mL.x, mL.z).y + (wat ? 9 : 0.4)),
      air = Math.max(1.3, mL.y - base),
      n = Math.max(1, Math.round((f.L - 2) / clamp(air * 2.6, 6, 15))) | (f.L > 24 ? 1 : 0),
      a0 = 1,
      sp = (f.L - 2 * a0) / n,
      pw = n > 1 ? clamp(sp * 0.13, 0.8, 1.7) : 0.4,
      r = (sp - pw) / 2,
      rise = Math.min(r * 0.92, air - 0.62),
      seg = lod === 2 ? 4 : lod ? 7 : 14,
      L = e.hL + w,
      Rr = -e.hR - w,
      bot = (s) => {
        const q = at(f, s),
          g = A.ground(q.x, q.z);
        return Math.min(g.y - q.y - (g.sure ? 1.3 : 6), -air - 1);
      };
    mb.use(hex, M.STONE);
    const faces = (s0, y0, s1, y1) => {
        const F = cut(f, s0, s1),
          Y = (i) => y0 + ((y1 - y0) * (F.s[i] - s0)) / Math.max(0.01, s1 - s0);
        sweep(mb, F, (i) => [
          [L, 0.1],
          [L, Y(i)],
        ]);
        sweep(mb, F, (i) => [
          [Rr, Y(i)],
          [Rr, 0.1],
        ]);
      },
      soffit = (s0, y0, s1, y1) => {
        const p = (s, d, y) => pos(f, s, d, y);
        mb.quad(p(s0, L, y0), p(s1, L, y1), p(s1, Rr, y1), p(s0, Rr, y0));
      };
    for (let k = 0; k < n; k++) {
      const c = a0 + (k + 0.5) * sp,
        y0 = -0.62 - rise,
        sL = c - sp / 2,
        b = bot(c); // pier halves, then the ring
      faces(sL, b, c - r, b);
      faces(c + r, b, c + sp / 2, b);
      soffit(c - r, b, c - r, y0);
      soffit(c + r, y0, c + r, b);
      const P = Array.from({ length: seg + 1 }, (_, i) => {
        const an = Math.PI * (1 - i / seg);
        return [c + Math.cos(an) * r, y0 + Math.sin(an) * rise];
      });
      for (let i = 1; i <= seg; i++) {
        faces(P[i - 1][0], P[i - 1][1], P[i][0], P[i][1]);
        mb.use(C.stoneD, M.STONE);
        soffit(...P[i - 1], ...P[i]);
        mb.use(hex, M.STONE);
      }
      if (!lod) {
        mb.use(0xe0dccf, M.STONE);
        const q = P.map(([s, y], i) => {
          const an = Math.PI * (1 - i / seg),
            m = Math.hypot(Math.cos(an) / r, Math.sin(an) / rise) || 1;
          return [s + (Math.cos(an) / r / m) * 0.24, y + (Math.sin(an) / rise / m) * 0.24];
        });
        for (const d of [
          [L + 0.0, L + 0.07],
          [Rr - 0.07, Rr - 0.0],
        ])
          member(mb, f, q, d[0], d[1], 0.46, { faces: d[0] > 0 ? 'ltb' : 'rtb' });
        mb.use(hex, M.STONE);
      }
      if (k && lod < 2)
        for (const [d, sg] of [
          [L, 1],
          [Rr, -1],
        ])
          local(mb, at(f, sL), () => {
            const h = pw / 2 + 0.12,
              yT = y0 + rise * 0.35,
              tip = d + sg * (pw * 0.62 + 0.3),
              A1 = [d, h],
              T = [tip, 0],
              B1 = [d, -h],
              W = (u, v) =>
                sg > 0
                  ? mb.quad([u[0], b, u[1]], [v[0], b, v[1]], [v[0], yT, v[1]], [u[0], yT, u[1]])
                  : mb.quad([v[0], b, v[1]], [u[0], b, u[1]], [u[0], yT, u[1]], [v[0], yT, v[1]]);
            W(A1, T);
            W(T, B1);
            const cp = [d, yT + 0.75, 0],
              ta = [d, yT, h],
              tb = [tip, yT, 0],
              tc = [d, yT, -h];
            if (sg > 0) {
              mb.tri(ta, tb, cp);
              mb.tri(tb, tc, cp);
            } else {
              mb.tri(tb, ta, cp);
              mb.tri(tc, tb, cp);
            }
          });
    }
    for (const [a, b, dir] of [
      [0, a0, -1],
      [f.L - a0, f.L, 1],
    ]) {
      const y = bot(a);
      faces(a, y, b, y);
      const s = dir < 0 ? a : b,
        p = (d, v) => pos(f, s, d, v);
      if (lod < 2) {
        if (dir < 0) mb.quad(p(L, y), p(Rr, y), p(Rr, -0.02), p(L, -0.02));
        else mb.quad(p(Rr, y), p(L, y), p(L, -0.02), p(Rr, -0.02));
      }
    }
    for (const side of [1, -1]) {
      const h = side > 0 ? e.hL : e.hR,
        y = side > 0 ? e.yL : e.yR;
      mb.use(hex, M.STONE);
      const p = [
        [0, y - 0.05],
        [0, y + 0.86],
        [w, y + 0.86],
        [w, 0.1],
      ];
      sweep(mb, f, mirror(p, side, h));
      if (lod === 2) continue;
      for (const [i, d] of [
        [0, -1],
        [f.p.length - 1, 1],
      ])
        cap(
          mb,
          f,
          i,
          mirror(
            [
              [0, y - 0.05],
              [0, y + 0.86],
              [w, y + 0.86],
              [w, 0.1 < y ? y - 0.05 : 0.1],
            ],
            side,
            h,
          ),
          d,
        );
      mb.use(0xe0dccf, M.STONE);
      const c = side > 0 ? [h - 0.07, h + w + 0.07] : [-h - w - 0.07, -h + 0.07];
      bar(mb, f, c[0], c[1], y + 0.862, y + 1.02, 'lrtbe');
      if (!lod)
        for (const s of [x.on[0] ? -1 : 0.45, x.on[1] ? -1 : f.L - 0.45])
          if (s > 0)
            local(mb, at(f, s), () => {
              const X = side * (h + w / 2);
              mb.box(X - 0.4, y - 0.05, -0.4, X + 0.4, y + 1.35, 0.4, 'xXzZ').box(
                X - 0.47,
                y + 1.35,
                -0.47,
                X + 0.47,
                y + 1.5,
                0.47,
                'xXyYzZ',
              );
            });
      if (!lod && f.L > 14) lamps(x, side, h + w / 2, y + 1.02, Math.max(f.L / 2, 12), { globe: false, hgt: 1.9 });
    }
  },
  canal(x) {
    const { f, e, mb, lod } = x,
      n = f.L > 46 ? Math.round(f.L / 30) : 1,
      P = n > 1 ? places(x, n) : [],
      K = [0, ...P, f.L],
      tone = [0xdfe5e6, 0xd8cdb8, 0xcfdce0, 0xe3d3c2][Math.floor(x.h(1) * 4)],
      iron = [0x4f6f7f, 0x3f7f74, 0x5f6f98, 0x9a5b4a][Math.floor(x.h(2) * 4)],
      sp = Math.max(...K.slice(1).map((s, i) => s - K[i])),
      D = (s) => {
        let i = 1;
        while (i < K.length - 1 && K[i] < s) i++;
        const u = (s - K[i - 1]) / Math.max(1, K[i] - K[i - 1]);
        return 0.62 + clamp(sp * 0.045, 0.3, 1.1) * (2 * u - 1) ** 2;
      };
    girders(x, D, { solid: true, hex: C.soffit });
    curbs(x, { top: 0.3, w: 0.5, hex: tone, mat: M.STONE });
    ends(x, D(0) + 0.05, { a: 0.34, hex: 0xc3c2ba, mat: M.STONE });
    walls(x, P, D, { hex: 0xc9c9c2, mat: M.STONE });
    if (lod === 2) return;
    mb.use(tone, M.STONE);
    for (const side of [1, -1])
      for (const g of edges(x, side).map((p) => cut(f, p.s[0], p.s[0] + p.L, 3))) {
        const h = side > 0 ? e.hL : e.hR;
        const q = (i) => [
          [0.5 - 0.08, -LIP + 0.001],
          [0.5 - 0.08, -D(g.s[i]) - 0.12],
          [0.18, -D(g.s[i]) - 0.12],
          [0.18, -LIP],
        ];
        sweep(mb, g, (i) => mirror(q(i), side, h));
        for (const [i, d] of [
          [0, -1],
          [g.p.length - 1, 1],
        ])
          cap(mb, g, i, mirror(q(i), side, h), d);
      } // curved fascia
    for (const side of [1, -1])
      for (const f of edges(x, side)) {
        const f0 = f.s[0],
          h = side > 0 ? e.hL : e.hR,
          y = (side > 0 ? e.yL : e.yR) + 0.3,
          X = side * (h + 0.25),
          m = Math.max(1, Math.round(f.L / 6));
        mb.use(iron, M.PLAIN);
        if (lod) {
          bar(mb, f, X - 0.05, X + 0.05, y + 0.15, y + 0.95, 'lrt');
        } else {
          bar(mb, f, X - 0.06, X + 0.06, y + 0.86, y + 0.98);
          bar(mb, f, X - 0.035, X + 0.035, y + 0.1, y + 0.17);
          bar(mb, f, X - 0.03, X + 0.03, y + 0.66, y + 0.71);
          const k = Math.round(f.L / 0.62);
          for (let i = 0; i < k; i++) {
            const s = f0 + ((i + 0.5) * f.L) / k;
            local(mb, at(f, s), () => {
              mb.box(X - 0.03, y + 0.17, -0.03, X + 0.03, y + 0.66, 0.03, 'xXzZ');
              if (i % 2) mb.box(X - 0.05, y + 0.3, -0.12, X + 0.05, y + 0.54, 0.12, 'xXyYzZ');
            });
          }
        }
        if (lod) continue;
        for (let i = x.on[0] ? 1 : 0; i <= m; i++) {
          const s = f0 + clamp((i * f.L) / m, 0.34, f.L - 0.34),
            end = i === 0 || (i === m && !x.on[1]),
            r = end ? 0.32 : 0.19,
            H = end ? 1.45 : 1.12;
          mb.use(tone, M.STONE);
          local(mb, at(f, s), () => {
            mb.box(X - r, y - 0.002 - 0.3, -r, X + r, y + H, r, 'xXzZ').box(
              X - r - 0.06,
              y + H,
              -r - 0.06,
              X + r + 0.06,
              y + H + 0.12,
              r + 0.06,
              'xXyYzZ',
            );
            if (end)
              mb.use(0x4f6a72, M.PLAIN)
                .cyl(X, y + H + 0.12, 0, 0.07, 0.75, 8, { cap: false })
                .cyl(X, y + H + 0.85, 0, 0.1, 0.1, 8, { r1: 0.17 })
                .use(0xfff3d6, M.EMISSIVE, 60)
                .sphere(X, y + H + 1.17, 0, 0.25, 12, 8);
          });
        }
      }
  },
  wood(x) {
    const { f, e, mb, lod, A } = x,
      red = 0xcc5a45,
      dk = 0x9a5a3c,
      w = 0.34,
      D = 0.75,
      n = Math.max(1, Math.round(f.L / 7));
    mb.use(dk, M.WOOD);
    if (lod === 2) {
      sweep(mb, f, [
        [e.hL + w, -LIP],
        [e.hL + w, -D],
        [-e.hR - w, -D],
        [-e.hR - w, -LIP],
      ]);
      curbs(x, { top: 0.9, w, hex: red, mat: M.WOOD });
      return;
    }
    sweep(mb, f, [
      [e.hL, -0.3],
      [-e.hR, -0.3],
    ]);
    curbs(x, { top: 0.12, w, lip: 0.3, hex: red, mat: M.WOOD });
    const W = e.hL + e.hR,
      c = (e.hL - e.hR) / 2;
    for (const d of [-0.42, -0.14, 0.14, 0.42]) {
      mb.use(dk, M.WOOD);
      bar(mb, f, c + d * W - 0.16, c + d * W + 0.16, -D, -0.3, 'lrbe');
    }
    for (let k = 1; k < n; k++) {
      const s = (k * f.L) / n,
        q = at(f, s),
        g = A.ground(q.x, q.z),
        nr = nearTo(A, q.x, q.z, 40);
      if (!free(nr.near, nr.polys, q.x, q.z, W * 0.4, q.y)) continue;
      local(mb, q, () => {
        mb.use(red, M.WOOD).box(c - W * 0.5, -D - 0.36, -0.2, c + W * 0.5, -D - 0.002, 0.2, 'xXyYzZ');
        for (const d of [-0.4, 0, 0.4])
          mb.cyl(c + d * W, g.y - q.y - (g.sure ? 1 : 5), 0, 0.2, q.y - g.y - D - 0.34 + (g.sure ? 1 : 5), 10, {
            cap: false,
          });
        if (!lod)
          mb.box(
            c - W * 0.46,
            Math.max(-D - 2, g.y - q.y + 0.6),
            -0.1,
            c + W * 0.46,
            Math.max(-D - 2, g.y - q.y + 0.6) + 0.26,
            0.1,
            'xXyYzZ',
          );
      });
    }
    ends(x, D, { hex: 0xc3c2ba, mat: M.STONE });
    for (const side of [1, -1])
      for (const f of edges(x, side)) {
        const h = side > 0 ? e.hL : e.hR,
          y = (side > 0 ? e.yL : e.yR) + 0.12,
          X = side * (h + w / 2);
        mb.use(red, M.WOOD);
        if (lod) {
          bar(mb, f, X - 0.07, X + 0.07, y + 0.35, y + 0.95, 'lrt');
          continue;
        }
        bar(mb, f, X - 0.085, X + 0.085, y + 0.84, y + 0.97);
        bar(mb, f, X - 0.055, X + 0.055, y + 0.52, y + 0.62);
        bar(mb, f, X - 0.055, X + 0.055, y + 0.2, y + 0.3);
        const m = Math.max(1, Math.round(f.L / 2.3));
        for (let i = 0; i <= m; i++) {
          const s = f.s[0] + clamp((i * f.L) / m, 0.18, f.L - 0.18),
            big = i % 3 === 0 || i === m;
          local(mb, at(f, s), () => {
            const r = big ? 0.15 : 0.08;
            mb.use(red, M.WOOD);
            if (big)
              mb.cyl(X, y, 0, r, 1.18, 12, { cap: false })
                .use(0xc9a24a, M.PLAIN)
                .cyl(X, y + 1.16, 0, 0.175, 0.13, 12)
                .cyl(X, y + 1.29, 0, 0.09, 0.07, 10, { r1: 0.15, cap: false })
                .cyl(X, y + 1.36, 0, 0.15, 0.14, 10, { r1: 0.12, cap: false })
                .cyl(X, y + 1.5, 0, 0.12, 0.15, 10, { r1: 0.01, cap: false });
            else mb.box(X - r, y, -r, X + r, y + 0.84, r, 'xXzZ');
          });
        }
      }
  },
};
/** Cross beams that hang the deck of an arch or truss bridge between its two walls. */
function floorbeams(x, dr, dl, D) {
  const { f, mb, paint } = x,
    n = Math.round(f.L / 6);
  mb.use(paint, M.PLAIN);
  for (let k = 0; k < n; k++)
    local(mb, at(f, ((k + 0.5) * f.L) / n), () =>
      mb.box(dr + 0.2, -D * 0.72, -0.17, dl - 0.2, -LIP - 0.01, 0.17, 'yzZ'),
    );
}
/** Granite end posts with a bronze name plate, on every street bridge. */
function nameposts(x) {
  const { f, e, mb } = x;
  if (isFast(e) || f.L < 12) return;
  for (const s0 of [x.on[0] ? -1 : 0.42, x.on[1] ? -1 : f.L - 0.42])
    for (const side of s0 < 0 ? [] : [1, -1]) {
      let s = s0;
      const m = at(f, s0),
        D = side * ((side > 0 ? e.hL : e.hR) + CURB / 2);
      for (const q of edges(x, side))
        for (const i of [0, q.p.length - 1]) {
          const u =
            (q.p[i][0] + q.v[i][0] * D - m.x - m.dz * D) * m.dx + (q.p[i][2] + q.v[i][1] * D - m.z + m.dx * D) * m.dz;
          if (Math.abs(Math.abs(u) - 0.32) < 0.05) s += u < 0 === Math.abs(u) > 0.32 ? 0.1 : -0.1;
        }
      /* never flush with the (mitred) end of the curb */ if (levelled(e, side, s)) continue;
      const h = side > 0 ? e.hL : e.hR,
        y = side > 0 ? e.yL : e.yR;
      local(mb, at(f, s), () => {
        const X = side * (h + CURB / 2),
          z = s < 1 ? -1 : 1;
        mb.use(0xd5d3cc, M.STONE)
          .box(X - 0.32, y - 0.05, -0.32, X + 0.32, y + 1.42, 0.32, 'xXzZ')
          .box(X - 0.38, y + 1.42, -0.38, X + 0.38, y + 1.55, 0.38, 'xXyYzZ')
          .use(0xb08a4a, M.PLAIN);
        mb.box(
          X - 0.15,
          y + 0.55,
          z > 0 ? 0.32 : -0.35,
          X + 0.15,
          y + 1.2,
          z > 0 ? 0.35 : -0.32,
          z > 0 ? 'xXyYZ' : 'xXyYz',
        );
      });
    }
}
