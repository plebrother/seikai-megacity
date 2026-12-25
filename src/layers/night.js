// The light of a cell after dark: pools and halos of the street lamps, shop fronts, vending machines, bus stops, station entrances, lit
// crossings, porch lights, lantern strings and the red lights on tall roofs. Everything but the lanterns themselves goes into the bucket 'glow', which is not drawn by day.
// Lamps come from the furniture layer (extra 'lamps': x, y, z of every light source), so light and lamp are always at the same place.
// Pools are strips on the road axis between the walls on both sides: they follow slopes and bends and never reach into a building.
//   lod 0 and 1: as described.   lod 2: one ribbon per street and a point per lamp. Lamps are of the kinds GLOW.LAMP..: from afar they are the same points of light on every level and outside the tiles.
import { ROAD_LIST, ROADS as R, ZONE_LIST, NODE_CTRL, NODE_KIND } from '../../core/constants.js';
import { M } from '../../core/matids.js';
import { MeshBuilder } from '../../core/meshbuilder.js';
import { hash01, hashN } from '../../core/rng.js';
import { triangulate } from '../../core/geo.js';
import { districtAt } from '../../core/districts.js';
import { GLOW, LIFT, halo, disc, area, axis, patch, pool } from './night.kit.js';
import { ownStreet } from './streetscape-geom.js';
import { shims } from './structures-shim.js';

let FURN = null,
  entrances = null;
try {
  FURN = (await import('./furniture.js')).default;
} catch {
  /* no lamps without the furniture layer */
}
try {
  entrances = (await import('./extras.js')).stationEntrances;
} catch {
  /* no metro entrances */
}
const num = (v, d = 0) => (Number.isFinite(v) ? v : d),
  setOf = (s) => new Set(s.split(' '));
const zoneKey = (t, x, z) => ZONE_LIST[t.zone(x, z)]?.key || 'NONE';

// ------------------------------------------------------------------------------------------------ colours
const WHITE = 0xfff0d8,
  SOFT = 0xfff0c4,
  AMBER = 0xffc96e,
  SODIUM = 0xffbe4a,
  PAPER = 0xffbd62,
  SHOP = [0xffe0ae, 0xffe9c8, 0xf3f4ff, 0xffd294],
  NEON = [0xff6fb4, 0x62ccff, 0xffb24a, 0xb58bff, 0xff7a68, 0x7af0d0];
/** Kinds of lamps by the height of the light above the ground: colour, radius of the pool along and across the road, strength of pool and halo, radius of the halo. */
const LAMPS = [
  [2.6, PAPER, 5, 4, 0.66, 0.5, 0.9],
  [3.7, 0xffdc8c, 8, 6.4, 0.62, 0.55, 1.1],
  [4.3, 0xffde98, 8.6, 7, 0.64, 0.55, 1.35],
  [4.62, 0xffd684, 8, 6.4, 0.58, 0.55, 1.0],
  [4.9, WHITE, 9, 7.5, 0.5, 0.42, 1.2],
  [5.9, 0xfff1c8, 10.5, 7.5, 0.5, 0.5, 1.0],
  [8, 0xffeec0, 14, 10, 0.54, 0.5, 1.25],
  [1e9, 0xffecbc, 18, 13.5, 0.56, 0.55, 1.6],
];
const HOT = setOf('INDUSTRIAL PORT RAILYARD');
/** Shop light by zone: chance that a front is lit, strength. */
const SPILL = {
  COMMERCIAL: [0.9, 0.62],
  VERTICAL: [0.85, 0.6],
  OLDTOWN: [0.6, 0.52],
  MIXED: [0.55, 0.5],
  RESORT: [0.75, 0.6],
  CBD: [0.55, 0.42],
  WATERFRONT: [0.5, 0.48],
  HERITAGE: [0.4, 0.46],
  RES_MID: [0.1, 0.4],
  DANCHI: [0.06, 0.4],
  RES_HIGH: [0.3, 0.36],
  TECH: [0.2, 0.36],
  POOR: [0.1, 0.3],
  CIVIC: [0.15, 0.34],
};
const PORCH = {
  RES_LOW: 0.62,
  SUBURB: 0.5,
  HILLSIDE: 0.58,
  FARM: 0.4,
  OLDTOWN: 0.3,
  HERITAGE: 0.35,
  RES_MID: 0.35,
  POOR: 0.12,
};
const NEON_D = new Set([6, 15, 17, 25, 41, 56, 57]),
  PARTY_D = new Set([17, 57, 60]),
  PAPER_D = new Set([5, 9, 49, 54]); // districts: neon signs, lantern strings in bar streets, paper lanterns in temple towns
const districtId = (t, x, z) => districtAt(t, x, z)?.id ?? 0;

// ------------------------------------------------------------------------------------------------ road axes of the whole tile, shared by its cells
const cache = new WeakMap();
const good = (e) =>
  e &&
  Array.isArray(e.p) &&
  e.p.length > 1 &&
  e.w > 0 &&
  ROAD_LIST[e.cls] &&
  e.st !== 'T' &&
  e.p.every((q) => Array.isArray(q) && Number.isFinite(q[0] + q[1] + q[2]));
function roads(t) {
  let f = cache.get(t.meta);
  if (f) return f;
  const list = [],
    byId = new Map(),
    nodes = new Map((t.meta.nodes || []).map((n) => [n.id, n]));
  for (const e of t.meta.edges || []) {
    if (!good(e)) continue;
    const l = e.w / 2 + num(e.swL),
      r = e.w / 2 + num(e.swR),
      m = Math.max(l, r) + 4;
    let x0 = 1e9,
      z0 = 1e9,
      x1 = -1e9,
      z1 = -1e9;
    for (const q of e.p) {
      x0 = Math.min(x0, q[0]);
      x1 = Math.max(x1, q[0]);
      z0 = Math.min(z0, q[2]);
      z1 = Math.max(z1, q[2]);
    }
    const o = { e, l, r, x0: x0 - m, z0: z0 - m, x1: x1 + m, z1: z1 + m, ax: null, s0: 0 };
    list.push(o);
    byId.set(e.id, o);
  }
  cache.set(t.meta, (f = { list, byId, nodes }));
  return f;
}
/** Axis of an edge, continued by up to 14 m into the next one where the road simply goes on (joints), so that pools are not cut there. s0 = arc length added in front. */
function axisOf(f, o) {
  if (o.ax) return o;
  const e = o.e,
    next = (id, rev) => {
      // points beyond the end, nearest first
      const n = f.nodes.get(id);
      if (!n || n.k !== NODE_KIND.JOINT || n.arms?.length !== 2) return [];
      const q = f.byId.get(n.arms.find((a) => a.e !== e.id)?.e);
      if (!q || q.e.cls !== e.cls || Math.abs(q.l + q.r - o.l - o.r) > 1.5) return [];
      const p = q.e.a === id ? q.e.p : q.e.b === id ? q.e.p.slice().reverse() : null,
        end = rev ? e.p[0] : e.p[e.p.length - 1];
      if (!p || Math.hypot(p[0][0] - end[0], p[0][2] - end[2]) > 0.3 || Math.abs(p[0][1] - end[1]) > 0.1) return [];
      const r = [];
      let acc = 0;
      for (let i = 1; i < p.length && acc < 14; i++) {
        const l = Math.hypot(p[i][0] - p[i - 1][0], p[i][2] - p[i - 1][2]);
        if (l < 1e-3) continue;
        const k = Math.min(1, (14 - acc) / l);
        r.push(p[i - 1].map((v, d) => v + (p[i][d] - v) * k));
        acc += l;
      }
      return r;
    };
  const pre = next(e.a, true),
    post = next(e.b, false),
    p = [...pre.reverse(), ...e.p, ...post];
  o.ax = axis(p, pre.length ? null : e.ja, post.length ? null : e.jb);
  o.s0 = o.ax.s[pre.length];
  if (e.ta > 0) o.ax.lo = Math.max(0, o.s0 + e.ta - 7);
  if (e.tb > 0) o.ax.hi = o.ax.L - Math.max(0, e.tb - 7);
  return o; // light of an arm fades out within the first 7 m of the junction, whose area has its own patch
}
function project(p, x, z) {
  let acc = 0,
    bd = 1e18,
    r = null;
  for (let i = 1; i < p.length; i++) {
    const a = p[i - 1],
      b = p[i],
      dx = b[0] - a[0],
      dz = b[2] - a[2],
      l = Math.hypot(dx, dz);
    if (l < 1e-6) continue;
    const u = Math.max(0, Math.min(l, ((x - a[0]) * dx + (z - a[2]) * dz) / l)),
      px = x - a[0] - (dx / l) * u,
      pz = z - a[2] - (dz / l) * u,
      d = px * px + pz * pz;
    if (d < bd) {
      bd = d;
      r = {
        s: acc + u,
        d: (px * dz - pz * dx) / l,
        y: a[1] + (b[1] - a[1]) * (u / l),
        off: Math.sqrt(d),
        dx: dx / l,
        dz: dz / l,
      };
    }
    acc += l;
  }
  return r;
}
/** Road under a point: { o, q } with q.s on the axis of o. up: how far above the road the point may be. */
function roadAt(f, x, y, z, up = 11.5) {
  let best = null,
    bd = 1e9;
  for (const o of f.list) {
    if (x < o.x0 || x > o.x1 || z < o.z0 || z > o.z1) continue;
    const q = project(o.e.p, x, z);
    if (!q || y - q.y > up || y - q.y < -1.2) continue;
    const side = q.d > 0 ? o.l : o.r,
      over = Math.max(0, q.off - side);
    if (over > 2.5) continue;
    const m = over * 4 + q.off / (side + 1) + Math.abs(y - q.y) * 0.02;
    if (m < bd) {
      bd = m;
      best = { o, q };
    }
  }
  if (best) {
    axisOf(f, best.o);
    best.q.s += best.o.s0;
  }
  return best;
}

// ------------------------------------------------------------------------------------------------ street lamps
/** Light sources of the cell. When the furniture layer has not run (?layers=night) it is asked directly, its other output is dropped. */
function lampList(t, lod, out) {
  let l = out.ex?.lamps;
  if (!l && FURN) {
    const got = [],
      sink = {
        i: new Map(),
        ex: {},
        mesh: () => new MeshBuilder(64),
        inst() {},
        walk() {},
        block() {},
        extra(k, o) {
          if (k === 'lamps') got.push(o);
        },
      };
    try {
      FURN.build(t, lod, sink);
    } catch {
      /* then this cell has no lamps */
    }
    l = got;
  }
  const a = [];
  for (const q of l || [])
    for (let i = 0; i + 2 < (q.d?.length || 0); i += 3)
      if (Number.isFinite(q.d[i] + q.d[i + 1] + q.d[i + 2])) a.push([q.d[i], q.d[i + 1], q.d[i + 2]]);
  return a;
}
const lampKind = (cls) => (cls <= R.RAMP ? GLOW.LAMP_FAST : cls <= R.AVENUE ? GLOW.LAMP_MAIN : GLOW.LAMP);
function lamps(t, f, lod, out, glow) {
  const used = new Map();
  for (const [x, y, z] of lampList(t, lod, out)) {
    const w = roadAt(f, x, y, z),
      high = w ? y - w.q.y : 6.8,
      K = LAMPS.find((k) => high < k[0]),
      zone = zoneKey(t, x, z),
      fast = w && w.o.e.cls <= R.RAMP,
      poor = zone === 'POOR',
      [, c0, rs, rd, kp, kh, rh] = K,
      hex = HOT.has(zone) && !fast ? SODIUM : fast ? AMBER : poor ? 0xffd27c : c0,
      dim = poor ? 0.75 : 1;
    halo(glow, x, y - 0.06, z, rh * 1.25, hex, kh * dim, w ? lampKind(w.o.e.cls) : GLOW.LAMP);
    if (!w) continue;
    const { o, q } = w;
    pool(glow, o.ax, q.s, q.d, rs, rd, -o.r + 0.02, o.l - 0.02, hex, kp * dim, lod === 0, 1);
    if (high > 3.2 && high < 8) {
      let a = used.get(o);
      if (!a) used.set(o, (a = []));
      a.push({ x, y, z, s: q.s, d: q.d, ground: q.y });
    }
  }
  return used;
}

// ------------------------------------------------------------------------------------------------ shops, doors, machines
/** Light that falls out of a wall on lateral position `from` (signed) onto the footway, `deep` metres far. */
function spill(glow, o, s0, s1, side, from, deep, hex, k) {
  const a = Math.max(0.05, s0),
    b = Math.min(o.ax.L - 0.05, s1);
  if (b - a < 0.8) return;
  const u = (s) => ((s - s0) / (s1 - s0)) * 2 - 1,
    near = side * from,
    far = side * (from - deep);
  patch(
    glow,
    o.ax,
    a,
    b,
    side > 0
      ? [
          [near, 0, 1],
          [far, 1, 1],
        ]
      : [
          [far, 1, 1],
          [near, 0, 1],
        ],
    u(a),
    u(b),
    hex,
    GLOW.SPILL,
    k,
  );
}
function fronts(t, f, lod, glow) {
  for (const b of t.buildings) {
    const sh = SPILL[b.zone],
      po = PORCH[b.zone];
    if (!sh && !po) continue;
    const fam = t.reg?.byId?.get(b.arch)?.family,
      shop = fam === 'shopstreet' || fam === 'commercial';
    if (fam === 'openlots' || !(b.h > 2.2)) continue;
    const h1 = hash01(b.seed, 71),
      h2 = hash01(b.seed, 72),
      h3 = hash01(b.seed, 73),
      lit = sh && h1 < (shop ? Math.max(0.94, sh[0]) : sh[0]),
      porch = !lit && po && h2 < po;
    if (!lit && !porch) continue;
    const c = Math.cos(b.yaw),
      s = Math.sin(b.yaw),
      fx = b.x + (s * b.d) / 2,
      fz = b.z + (c * b.d) / 2,
      w = roadAt(f, fx, b.y + num(b.front), fz, 3);
    if (!w) continue;
    const { o, q } = w,
      side = q.d > 0 ? 1 : -1,
      sw = num(side > 0 ? o.e.swL : o.e.swR),
      edge = o.e.w / 2 + sw;
    if (Math.abs(q.d) > edge + 2.2 || o.e.cls <= R.RAMP || (s * -q.dz + c * q.dx) * side < 0.8) continue;
    if (lit) {
      // the light ends at the kerb, on streets without a footway in the first quarter of the road
      const D = NEON_D.has(districtId(t, b.x, b.z)),
        neon = D && h3 < 0.42,
        hex = neon ? NEON[Math.floor(h2 * NEON.length)] : SHOP[Math.floor(h2 * SHOP.length)],
        m = b.w * (0.04 + 0.08 * h3),
        deep = sw > 1 ? Math.min(4.2, sw + (D ? 1.2 : 0.2)) : Math.min(2.6, o.e.w * 0.36);
      spill(
        glow,
        o,
        q.s - b.w / 2 + m,
        q.s + b.w / 2 - m,
        side,
        edge - 0.03,
        deep,
        hex,
        sh[1] * (0.7 + 0.5 * h3) * (neon ? 0.95 : 1),
      );
    } else {
      const k = (h1 - 0.5) * Math.max(0, b.w - 4),
        sign = side * (h3 < 0.5 ? 1 : -1),
        hw = 1.5 + h1;
      spill(
        glow,
        o,
        q.s + k * sign - hw,
        q.s + k * sign + hw,
        side,
        edge - 0.03,
        Math.min(2.2, sw > 1 ? sw : o.e.w * 0.34),
        0xffc07a,
        0.34 + 0.16 * h3,
      );
      halo(
        glow,
        b.x + k * c + s * (b.d / 2 - Math.min(3, b.d * 0.2)),
        b.y + 2.3,
        b.z - k * s + c * (b.d / 2 - Math.min(3, b.d * 0.2)),
        1.0,
        0xffbd74,
        0.42,
        GLOW.HALO_FAR,
      );
    }
  }
}
function machines(t, f, lod, out, glow) {
  for (const [id, a] of out.i || []) {
    if (!id.startsWith('vending')) continue;
    const wide = { vending_pair: 1.5, vending_trio: 2, vending_blue: 1.1, vending_old: 1.5 }[id] || 0.9;
    for (let i = 0; i + 5 < a.length; i += 6) {
      const x = a[i] + t.ox,
        y = a[i + 1],
        z = a[i + 2] + t.oz,
        yaw = a[i + 3],
        X = x + Math.sin(yaw) * 0.95,
        Z = z + Math.cos(yaw) * 0.95,
        w = roadAt(f, X, y, Z, 3);
      halo(glow, X, y + 1.25, Z, 0.75 + wide * 0.45, 0xd6e8ff, 0.2);
      if (w) pool(glow, w.o.ax, w.q.s, w.q.d, 1.2 + wide, 2.0, -w.o.r + 0.02, w.o.l - 0.02, 0xd6e8ff, 0.42, true);
    }
  }
  for (const b of out.ex?.busstops || []) {
    if (!Number.isFinite(b.x + b.y + b.z)) continue;
    const w = roadAt(f, b.x, b.y, b.z, 3);
    if (w) pool(glow, w.o.ax, w.q.s, w.q.d, 4.2, 2.6, -w.o.r + 0.02, w.o.l - 0.02, WHITE, 0.4, lod === 0);
  }
  if (entrances) {
    let G = [];
    try {
      G = entrances(t) || [];
    } catch {
      /* odd station data */
    }
    for (const g of G)
      for (const i of g.items || []) {
        if (!t.inCell(i.x, i.z)) continue;
        const w = roadAt(f, i.x, num(i.y), i.z, 4);
        if (w)
          pool(
            glow,
            w.o.ax,
            w.q.s,
            w.q.d,
            num(i.l, 5) / 2 + 4.5,
            4.4,
            -w.o.r + 0.02,
            w.o.l - 0.02,
            0xf2f5ff,
            0.55,
            lod === 0,
          );
        halo(glow, i.x, num(i.y) + 2.6, i.z, 2.4, 0xeaf2ff, 0.22, GLOW.HALO_FAR);
      }
  }
}
function crossings(t, f, lod, glow) {
  for (const n of t.nodes) {
    const sig = n.c === NODE_CTRL.SIGNAL,
      arms = (n.arms || []).filter((a) => a.cls > R.RAMP);
    if (
      !(sig || arms.filter((a) => a.cls <= R.STREET).length > 2) ||
      !(n.poly?.length > 2) ||
      !Number.isFinite(n.y) ||
      !n.poly.every((q) => Number.isFinite(q[0] + q[1]))
    )
      continue;
    const hex = sig ? 0xf6efe2 : SOFT,
      k = sig ? 0.5 : zoneKey(t, n.x, n.z) === 'POOR' ? 0.14 : 0.26;
    if (!area(glow, n.poly, n.y + LIFT, n.x, n.z, hex, k)) {
      let r = 0;
      for (const q of n.poly) r = Math.max(r, Math.hypot(q[0] - n.x, q[1] - n.z));
      let tri = null;
      try {
        tri = triangulate(n.poly);
      } catch {
        continue;
      }
      if (tri?.length)
        disc(
          glow,
          n.poly,
          Array.isArray(tri[0]) ? tri : Array.from({ length: tri.length / 3 }, (_, i) => tri.slice(i * 3, i * 3 + 3)),
          n.y + LIFT,
          n.x,
          n.z,
          Math.max(5, r * 0.85),
          hex,
          k * 0.7,
        );
    }
    if (!sig) continue;
    for (const a of arms) {
      const o = f.byId.get(a.e);
      if (!o || a.w < 5 || o.e.a === o.e.b) continue;
      axisOf(f, o);
      const e = o.e,
        back = e.b === n.id;
      if (o.ax.hi - o.ax.lo < 12) continue;
      pool(
        glow,
        o.ax,
        back ? o.ax.hi - 9 : o.ax.lo + 9,
        0,
        9,
        o.e.w / 2 + 5,
        -o.r + 0.02,
        o.l - 0.02,
        0xfff3dc,
        0.34,
        lod === 0,
      );
    } // zebra crossings
  }
}

// ------------------------------------------------------------------------------------------------ lantern strings
/** Sagging cable for the material of the overhead wires: bucket 'wire', p0 = radius in mm. */
function wire(mb, a, b, sag, n = 7) {
  const dx = b[0] - a[0],
    dz = b[2] - a[2],
    l = Math.hypot(dx, dz) || 1,
    sx = dz / l,
    sz = -dx / l,
    r = 0.009,
    V = [];
  mb.color(0x566079).mat(M.PLAIN, 9, 0);
  for (let i = 0; i <= n; i++) {
    const u = i / n;
    for (const [s, c] of [
      [0, 1],
      [0.866, -0.5],
      [-0.866, -0.5],
    ])
      V.push(
        mb.v(
          a[0] + dx * u + sx * s * r,
          a[1] + (b[1] - a[1]) * u - sag * 4 * u * (1 - u) + c * r,
          a[2] + dz * u + sz * s * r,
          sx * s,
          c,
          sz * s,
        ),
      );
  }
  for (let i = 0; i < n; i++)
    for (let k = 0; k < 3; k++) {
      const p = i * 3 + k,
        q = i * 3 + ((k + 1) % 3);
      mb.i3(V[p], V[q], V[p + 3]);
      mb.i3(V[q], V[q + 3], V[p + 3]);
    }
}
const LANTERN = {
  party: [0xf2543f, 0xf2543f, 0xfff0d2, 0xf7a23c, 0xf2543f, 0xf28fb0],
  paper: [0xfff0cf, 0xfff0cf, 0xf0604a],
};
function string(t, lod, out, glow, a, b, set, o, seed) {
  const L = Math.hypot(b[0] - a[0], b[2] - a[2]),
    sag = Math.min(0.55, L * 0.03),
    n = Math.max(2, Math.round(L / 1.55)),
    off = hashN(seed, 3) % set.length,
    P = (u) => [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u - sag * 4 * u * (1 - u), a[2] + (b[2] - a[2]) * u];
  if (lod === 0) wire(out.mesh('wire'), a, b, sag);
  const mb = lod === 0 ? out.mesh() : null;
  for (let i = 0; i < n; i++) {
    if (lod && i % 2) continue;
    const [x, y, z] = P((i + 0.5) / n),
      hex = set[(i + off) % set.length];
    if (mb) {
      mb.use(hex, M.EMISSIVE, 60).sphere(x, y - 0.25, z, 0.15, 7, 4, { sy: 1.2 });
      mb.use(0x4a4a5c, M.PLAIN)
        .cyl(x, y - 0.085, z, 0.06, 0.06, 5)
        .cyl(x, y - 0.475, z, 0.05, 0.05, 5, { capBottom: true, cap: false });
    }
    halo(glow, x, y - 0.25, z, lod ? 1.5 : 0.8, hex, lod ? 0.5 : 0.42);
  }
  const w = roadAt(roads(t), (a[0] + b[0]) / 2, o.y, (a[2] + b[2]) / 2, 2);
  if (w)
    pool(
      glow,
      w.o.ax,
      w.q.s,
      w.q.d,
      Math.max(3, L * 0.55),
      3.6,
      -w.o.r + 0.02,
      w.o.l - 0.02,
      0xffb458,
      0.32,
      lod === 0,
    );
}
function lanterns(t, f, used, lod, out, glow) {
  const NARROW = new Set([R.PEDESTRIAN, R.LANE, R.ALLEY]);
  for (const e of t.edges) {
    const o = f.byId.get(e.id);
    if (!o || e.st !== 'G' || !(NARROW.has(e.cls) || e.cls === R.STREET) || e.w > 9 || ownStreet(e)) continue;
    const m = e.p[e.p.length >> 1],
      d = districtId(t, m[0], m[2]),
      zone = zoneKey(t, m[0], m[2]),
      party = PARTY_D.has(d) || (zone === 'RESORT' && e.cls === R.PEDESTRIAN),
      paper = !party && PAPER_D.has(d) && (zone === 'HERITAGE' || zone === 'OLDTOWN' || zone === 'HILLSIDE');
    if (!party && !paper) continue;
    if (hash01(e.id, 41) > (party ? 0.7 : 0.55)) continue;
    axisOf(f, o);
    const set = party ? LANTERN.party : LANTERN.paper,
      posts = (used.get(o) || []).filter((q) => q.s > o.s0 + 0.5 && q.s < o.ax.L - 0.5).sort((a, b) => a.s - b.s);
    let k = 0;
    for (let i = 1; i < posts.length; i++) {
      // from lamp to lamp; a string that crosses the street needs 3.4 m of clear height at its lowest lantern
      const a = posts[i - 1],
        b = posts[i],
        L = Math.hypot(a.x - b.x, a.z - b.z);
      if (L < 5 || L > 30) continue;
      const cross = a.d * b.d < 0,
        ya = a.y - 0.12,
        yb = b.y - 0.12,
        low = Math.min(ya - a.ground, yb - b.ground) - Math.min(0.55, L * 0.03) - 0.5;
      if (low < (cross && e.cls !== R.PEDESTRIAN ? 3.4 : 2.5)) continue;
      string(
        t,
        lod,
        out,
        glow,
        [a.x, ya, a.z],
        [b.x, yb, b.z],
        set,
        { y: (a.ground + b.ground) / 2 },
        hashN(e.id, k++),
      );
    }
  }
}

// ------------------------------------------------------------------------------------------------ obstacle lights
/** Red lights on lots above 70 m, set on the highest corners of the finished mesh, so they sit on the roof whatever the archetype built. */
function obstacles(t, out, glow) {
  const tall = t.buildings.filter((b) => b.h >= 70);
  if (!tall.length) return;
  const m = out.m?.get('city');
  if (!m) return;
  const low = Math.min(...tall.map((b) => b.y + 60)),
    G = new Map(),
    C = 32;
  for (const b of tall) {
    const o = { b, c: Math.cos(b.yaw), s: Math.sin(b.yaw), y: -1e9, a: null, z: null },
      r = Math.hypot(b.w, b.d) / 2 + 1;
    for (let i = Math.floor((b.x - r) / C); i <= Math.floor((b.x + r) / C); i++)
      for (let j = Math.floor((b.z - r) / C); j <= Math.floor((b.z + r) / C); j++) {
        const k = i * 8192 + j;
        if (!G.has(k)) G.set(k, []);
        G.get(k).push(o);
      }
  }
  const all = new Set(),
    each = (f) => {
      for (let i = 0, p = m.pos; i < m.nv; i++) {
        const y = p[i * 3 + 1];
        if (y < low) continue;
        const x = p[i * 3] + t.ox,
          z = p[i * 3 + 2] + t.oz;
        for (const o of G.get(Math.floor(x / C) * 8192 + Math.floor(z / C)) || []) {
          const u = x - o.b.x,
            v = z - o.b.z;
          if (
            y > o.b.y + 60 &&
            Math.abs(u * o.c - v * o.s) < o.b.w / 2 + 0.7 &&
            Math.abs(u * o.s + v * o.c) < o.b.d / 2 + 0.7
          )
            f(o, x, y, z);
        }
      }
    };
  each((o, x, y) => {
    all.add(o);
    if (y > o.y) o.y = y;
  });
  each((o, x, y, z) => {
    if (y < o.y - 3) return;
    if (!o.a || x + z * 0.3 < o.a[0] + o.a[2] * 0.3) o.a = [x, y, z];
    if (!o.z || x + z * 0.3 > o.z[0] + o.z[2] * 0.3) o.z = [x, y, z];
  });
  for (const o of all) {
    const ph = o.b.h >= 140 ? hash01(o.b.seed, 5) * 250 : 255;
    for (const p of Math.hypot(o.a[0] - o.z[0], o.a[2] - o.z[2]) > 7 ? [o.a, o.z] : [o.a]) {
      halo(glow, p[0], p[1] + 0.6, p[2], ph / 20, 0xff5a44, 0.8, GLOW.BEACON);
    }
  }
}

// ------------------------------------------------------------------------------------------------ from afar
const STEP = {
  [R.EXPRESSWAY]: 34,
  [R.RAMP]: 34,
  [R.TRUNK]: 31,
  [R.BOULEVARD]: 31,
  [R.AVENUE]: 31,
  [R.COLLECTOR]: 42,
  [R.STREET]: 48,
  [R.LANE]: 62,
  [R.ALLEY]: 62,
  [R.MOUNTAIN]: 85,
  [R.INDUSTRIAL]: 46,
  [R.PEDESTRIAN]: 34,
  [R.STAIR]: 40,
  [R.SERVICE]: 60,
};
function far(t, f, glow) {
  for (const e of t.edges) {
    const o = f.byId.get(e.id);
    if (!o || e.st === 'U' || e.lvl < 0) continue;
    axisOf(f, o);
    const m = e.p[e.p.length >> 1],
      zone = zoneKey(t, m[0], m[2]),
      big = e.cls <= R.AVENUE,
      fast = e.cls <= R.RAMP,
      open = zone === 'FARM' || zone === 'FOREST' || zone === 'POOR',
      hex = fast ? AMBER : HOT.has(zone) ? SODIUM : big ? 0xffc684 : 0xffc27c,
      l = o.s0,
      L = o.ax.s[o.ax.s.length - 1],
      end = l + e.p.reduce((s, q, i) => (i ? s + Math.hypot(q[0] - e.p[i - 1][0], q[2] - e.p[i - 1][2]) : 0), 0);
    if (!open || big)
      patch(
        glow,
        o.ax,
        l,
        Math.min(L, end),
        [
          [o.l, 0, 1],
          [-o.r, 0, 1],
        ],
        0,
        0,
        hex,
        GLOW.PLAIN,
        big ? 0.36 : 0.2,
        { lift: 0.45 },
      );
    const step = (STEP[e.cls] || 50) * (open ? 1.8 : 1),
      n = Math.floor((end - l) / step + hash01(e.id, 77));
    for (let k = 0; k < n; k++) {
      const s = l + ((k + 0.5) / n) * (end - l);
      let i = 1;
      while (i < o.ax.s.length - 1 && o.ax.s[i] < s) i++;
      const a = o.ax.p[i - 1],
        b = o.ax.p[i],
        u = (s - o.ax.s[i - 1]) / (o.ax.s[i] - o.ax.s[i - 1] || 1),
        sd = (k & 1 ? 1 : -1) * (fast ? 0.2 : 0.9) * (e.w / 2),
        dx = b[0] - a[0],
        dz = b[2] - a[2],
        q = Math.hypot(dx, dz) || 1;
      for (const v of big && !fast ? [sd, -sd] : [sd])
        halo(
          glow,
          a[0] + dx * u + (dz / q) * v,
          a[1] + (b[1] - a[1]) * u + (big ? 9.5 : 5.6),
          a[2] + dz * u - (dx / q) * v,
          big ? 3.2 : 2.5,
          hex,
          open && !big ? 0.42 : 0.55,
          lampKind(e.cls),
        );
    }
  }
}

/**
 * Lamps beside the roads at lod 2: what the layers before this one have reported (promenades, bridges) and the lamps standing in the plans of the parks. And on every
 * level garden lights in squares and greens, along the outline every 24 m (resort) to 40 m: they are only seen from afar, near by the real lamps of the park take over. The same for the yards of the works and the port, two to four lights per lot.
 */
const PARK_LAMP = /^(lamp_|park_lantern)/;
/** Lamps along a promenade or river terrace, at the places where the layer waterfront puts them close by (one every 29 m along the shore). r: record of extras `wfront`. */
function quay(glow, r) {
  const p = r.p,
    X = (i) => r.x + p[i] / 100,
    Z = (i) => r.z + p[i + 1] / 100;
  let s0 = (12.4 - (r.o || 0)) % 29;
  while (s0 < 0.8) s0 += 29;
  for (let i = 8, s = 0; i + 7 < p.length; i += 8) {
    const x = X(i - 8),
      z = Z(i - 8),
      l = Math.hypot(X(i) - x, Z(i) - z);
    for (; s0 < s + l; s0 += 29) {
      const u = (s0 - s) / l,
        v = (k) => p[i - 8 + k] + (p[i + k] - p[i - 8 + k]) * u,
        a = p[i - 6] / 1000,
        e = r.t === 'W' ? 4.5 : Math.min(5, v(6) / 100 - 0.5);
      if (e >= 2)
        halo(
          glow,
          x + (X(i) - x) * u + Math.cos(a) * e,
          v(5) / 100 + 4.7,
          z + (Z(i) - z) * u + Math.sin(a) * e,
          1.8,
          SOFT,
          0.62,
          GLOW.LAMP,
        );
    }
    s += l;
  }
}
function greens(t, lod, out, glow) {
  if (lod === 2) {
    for (const q of out.ex?.lamps || [])
      for (let i = 0; i + 2 < (q.d?.length || 0); i += 3)
        if (Number.isFinite(q.d[i] + q.d[i + 1] + q.d[i + 2]))
          halo(glow, q.d[i], q.d[i + 1], q.d[i + 2], 1.4, SOFT, 0.55, GLOW.LAMP);
    for (const r of t.meta.wfront || [])
      if ((r.t === 'W' || (r.t === 'P' && r.zo !== 15 && r.zo !== 20)) && r.p && t.inCell(r.x, r.z)) quay(glow, r);
    for (const c of t.meta.parkland || []) {
      if (!t.inCell(c.x, c.z)) continue;
      for (const [id, P] of Object.entries(c.p || {}))
        if (PARK_LAMP.test(id))
          for (let i = 0; i + 1 < P.length; i += 4) {
            const x = c.x + P[i] / 100,
              z = c.z + P[i + 1] / 100;
            halo(glow, x, t.h.at(x, z) + 4.2, z, 1.4, SOFT, 0.5, GLOW.LAMP);
          }
    }
  }
  for (const b of t.buildings) {
    if (!HOT.has(b.zone) || b.w * b.d < 260) continue;
    const c = Math.cos(b.yaw),
      s = Math.sin(b.yaw),
      n = b.w * b.d > 2500 ? 4 : 2,
      o = hash01(b.seed, 91) < 0.5 ? 1 : -1;
    for (const [u, v] of [
      [o, 1],
      [-o, -1],
      [-o, 1],
      [o, -1],
    ].slice(0, n)) {
      const x = u * (b.w / 2 - 1.5),
        z = v * (b.d / 2 - 1.5);
      halo(glow, b.x + x * c + z * s, b.y + 8, b.z - x * s + z * c, 2, SODIUM, 0.5, GLOW.LAMP_FAR);
    }
  }
  for (const p of t.meta.pocket || []) {
    if (!t.inCell(p.x, p.z) || !(p.ring?.length > 2)) continue;
    const resort = ZONE_LIST[p.zn]?.key === 'RESORT',
      step = resort ? 24 : 40;
    if (!resort && lod < 2) continue;
    let L = 0,
      at = step * hash01(Math.round(p.x), Math.round(p.z), 3),
      k = 0;
    for (let i = 0; i < p.ring.length; i++) {
      const a = p.ring[i],
        b = p.ring[(i + 1) % p.ring.length],
        dx = b[0] - a[0],
        dz = b[1] - a[1],
        l = Math.hypot(dx, dz);
      for (; at < L + l && k < 120; at += step, k++) {
        const u = (at - L) / l,
          x = a[0] + dx * u,
          z = a[1] + dz * u,
          r = Math.hypot(p.x - x, p.z - z) || 1,
          m = Math.min(4, r * 0.3) / r;
        halo(
          glow,
          x + (p.x - x) * m,
          (a[2] ?? t.h.at(x, z)) + 3.4,
          z + (p.z - z) * m,
          1.6,
          0xffd9a0,
          0.42,
          GLOW.LAMP_FAR,
        );
      }
      L += l;
    }
  }
}

export default {
  lods: [0, 1, 2],
  build(t, lod, out) {
    shims(t, lod, out);
    const glow = out.mesh('glow'),
      f = roads(t);
    obstacles(t, out, glow);
    greens(t, lod, out, glow);
    if (lod === 2) {
      far(t, f, glow);
      return;
    }
    const used = lamps(t, f, lod, out, glow);
    fronts(t, f, lod, glow);
    machines(t, f, lod, out, glow);
    crossings(t, f, lod, glow);
    lanterns(t, f, used, lod, out, glow);
  },
};
