// PORT AND LOGISTICS: warehouses, container and truck yards, silos, tanks, market, customs, ship repair. Zone PORT, a few in INDUSTRIAL; special lots `containers`, `trucks`, `bulk`.
//
// How it works: every archetype has a plan(s) that cuts the lot into rectangles (so nothing on the ground can overlap) and registers volumes and parts on a Site `s`.
// All decisions fall in plan(); each part draws from a private stream, therefore lod 0, 1, 2 and far() describe the same place.
//  - s.vol(...) is a building with walls and roof; Face keeps the list of what hangs on one wall, knows the volumes that lean on it and the room to the border.
//  - s.put(q, back, fn) draws inside rectangle q in a frame whose back is the side `back` (fn gets width and depth, +z is the open side).
//  - containers are drawn face by face: only faces that can be seen exist (stacks()).
import { fitFar } from './farfit.js';
import { M, FAR } from '../../core/matids.js';
import { LAYER } from '../../core/constants.js';
import { Rng } from '../../core/rng.js';
import * as K from '../../core/buildkit.js';
import { mixHex } from '../../core/plantkit.js';
export const family = 'port';

const PI = Math.PI,
  TAU = PI * 2,
  clamp = (v, a, b) => (v < a ? a : v > b ? b : v),
  lerp = (a, b, t) => a + (b - a) * t,
  MARK = LAYER.MARKING;
const WALL = [0xf1eee6, 0xdde6ec, 0xe9ecee, 0xe9dcc6, 0xcfdce8, 0xdce6e2, 0xf2e8da, 0xd8e2ea],
  ROOF = [0x7fa3c0, 0x6f9a94, 0xa9c4d8, 0xb9745e, 0x9fb4c4, 0x8fb59a, 0xc3ccd2, 0x8fa6c2];
const ACC = [0xe5522f, 0x2f7fc9, 0xf2b33c, 0x3f9a78, 0x35a3a8, 0xef8a4a, 0x5b6fb5, 0xc8505a],
  BRICK = [0xc8705a, 0xb9695a, 0xcd8464, 0xbf7358];
const STEEL = 0x8b99a8,
  PALE = 0xe9ecee,
  CONC = 0xcbd3da,
  YEL = 0xf2c33c,
  WHITE = 0xf6f5f0,
  DARK = 0x55657e,
  LINE = 0xf8f8f4,
  TYRE = 0x475368;
/** Colours of shipping lines. */
const REEF = [0xe9ecee, 0xc3d3dc, 0xdfe3e4, 0x9fc0d6, 0xd5dbd6, 0x6fa3c8];
const BOX = [
  0xc9543f, 0x3f78b5, 0x4f9a78, 0xe0a23a, 0xdfe3e4, 0x9a5f52, 0x2f5f9c, 0xd9743c, 0x6fa3c8, 0xb5495a, 0x5fb3a8,
  0xc9ced2,
];
const CW = 2.44,
  CH = 2.59,
  L40 = 12.19,
  L20 = 6.06;
/** Names on boards that fit the trade (atlas slots of kind h). */
const NAME = {
  logi: [112, 114, 122],
  box: [120, 114, 112],
  cold: [116],
  fuel: [121],
  fish: [125],
  ship: [117, 113],
  truck: [115, 123, 112],
  bulk: [118, 112, 113],
  bond: [114],
};
/** Length of trucks. */
const TR = {
  truck_kei: 3.4,
  van_delivery: 4.7,
  truck_box: 6.4,
  truck_fridge: 6.4,
  truck_flatbed: 8,
  truck_dump: 8,
  truck_wing: 11.9,
  truck_trailer: 16.5,
  truck_container: 16.5,
  truck_tanker: 16.5,
  truck_carrier: 16.5,
};

// ================================================================================================ rectangles
const rect = (a, b, c, d) => ({ x0: Math.min(a, c), z0: Math.min(b, d), x1: Math.max(a, c), z1: Math.max(b, d) });
const wx = (q) => q.x1 - q.x0,
  dz = (q) => q.z1 - q.z0,
  mx = (q) => (q.x0 + q.x1) / 2,
  mz = (q) => (q.z0 + q.z1) / 2;
const grow = (q, e) => ({ x0: q.x0 - e, z0: q.z0 - e, x1: q.x1 + e, z1: q.z1 + e });
/** Cuts a strip of thickness t off side f|b|l|r of q: [strip, rest]; gap metres stay free between them. */
function cut(q, side, t, gap = 0) {
  const g = t + gap;
  return {
    f: [
      { ...q, z0: q.z1 - t },
      { ...q, z1: q.z1 - g },
    ],
    b: [
      { ...q, z1: q.z0 + t },
      { ...q, z0: q.z0 + g },
    ],
    l: [
      { ...q, x1: q.x0 + t },
      { ...q, x0: q.x0 + g },
    ],
    r: [
      { ...q, x0: q.x1 - t },
      { ...q, x1: q.x1 - g },
    ],
  }[side];
}
/** n equal parts along x or z with gaps between them. */
const parts = (q, axis, n, gap = 0) =>
  Array.from({ length: n }, (_, i) => {
    const X = axis === 'x',
      L = ((X ? wx(q) : dz(q)) - gap * (n - 1)) / n,
      a = (X ? q.x0 : q.z0) + i * (L + gap);
    return X ? { ...q, x0: a, x1: a + L } : { ...q, z0: a, z1: a + L };
  });
const YAW = { b: 0, f: PI, l: PI / 2, r: -PI / 2 },
  OPP = { f: 'b', b: 'f', l: 'r', r: 'l' };
/** True while a very big lot is drawn: small things get rarer. */
let coarse = false;

// ================================================================================================ the lot
class Site {
  constructor(b, r) {
    Object.assign(this, {
      b,
      r,
      W: b.w,
      D: b.d,
      X: b.w / 2,
      Z: b.d / 2,
      int: b.int ?? 0.5,
      fl: b.floors,
      fh: b.floorH,
      drop: b.drop || 0,
      F: Math.min(0, b.front || 0),
      list: [],
      areas: [],
      vols: [],
      solids: [],
      gates: [],
      kind: 'asphalt',
    });
    this.wall = K.vary(r, r.pick(WALL), 0.03);
    this.roof = K.vary(r, r.pick(ROOF), 0.04);
    this.acc = r.pick(ACC);
    this.acc2 = r.pick(ACC);
    this.old = r.next() > this.int + 0.3;
    if (this.old) {
      this.wall = mixHex(this.wall, 0xb9ab98, 0.2);
      this.roof = mixHex(this.roof, 0xa07f6c, 0.22);
    }
    const H = -this.F;
    this.ramp = H > 0.3 ? clamp(H / 0.15, Math.min(H / 0.3, b.d * 0.7), Math.max(Math.min(8, b.d * 0.45), H / 0.3)) : 0; // depth of the ramp lotBase makes
    this.fence = {
      kind: r.weighted(['mesh', 'wall', 'panel', 'low'], this.old ? [4, 1.5, 1, 0.6] : [3, 1.2, 1.4, 1.5]),
      h: r.f(1.9, 2.3),
      sides: 'frbl',
    };
  }
  /** Drawing with a private stream; max = last lod that shows it. */
  part(fn, max = 1) {
    const sd = this.r.uint();
    this.list.push([max, (mb, lod) => fn(mb, lod, new Rng(sd))]);
    return this;
  }
  /** The same in the frame of a rectangle: fn(mb, lod, r, w, d). */
  put(q, back, fn, max = 1) {
    if (wx(q) > 0.3 && dz(q) > 0.3)
      this.part(
        (mb, lod, r) =>
          K.at(mb, mx(q), 0, mz(q), YAW[back], () =>
            back === 'l' || back === 'r' ? fn(mb, lod, r, dz(q), wx(q)) : fn(mb, lod, r, wx(q), dz(q)),
          ),
        max,
      );
    return this;
  }
  area(q, kind, hex) {
    if (wx(q) > 0.2 && dz(q) > 0.2) this.areas.push({ ...q, kind, hex });
    return this;
  }
  solid(q, y1, hex, roof = this.roof) {
    this.solids.push({ q, y1, hex, roof });
    return this;
  }
  draw(mb, lod) {
    const { b } = this;
    mb.setSeed(b.seed);
    coarse = b.w * b.d > 8000;
    const g = K.lotBase(b, mb, lod, {
      open: true,
      kind: this.kind,
      hex: this.hex,
      yards: this.areas.filter((a) => !lod || wx(a) * dz(a) > 80),
      front: this.gates.map(([x0, x1]) => ({ kind: 'ramp', x0, x1, maxDepth: 8 })),
    });
    if (!lod && this.fence) drawFence(this, mb, g.gates);
    for (const [max, fn] of this.list) if (lod <= max) fn(mb, lod);
  }
  far() {
    const L = this.solids
      .map((o) => ({ ...o, v: wx(o.q) * dz(o.q) * (o.y1 + 3) }))
      .sort((a, b) => b.v - a.v)
      .slice(0, 3);
    return {
      color: L[0]?.hex ?? this.wall,
      roof: L[0]?.roof ?? this.roof,
      fac: FAR.INDUSTRIAL,
      boxes: L.map(({ q, y1 }) => [mx(q), mz(q), wx(q), dz(q), 0, y1]),
    };
  }
}
/** Security fence of the lot, 0.3 inside the border, with openings at the gates and a sliding gate beside each. */
function drawFence(s, mb, gates) {
  const { kind, h, sides } = s.fence,
    e = 0.3,
    X = s.X - e,
    Z = s.Z - e,
    P = [
      [-X, Z],
      [X, Z],
      [X, -Z],
      [-X, -Z],
    ],
    step = Math.max(2.8, (X + Z) / 24),
    hex = 0x9db0b8;
  const run = (a, b, cuts) => K.cutPath([a, b], cuts, false).solid,
    lines = [];
  [...'frbl'].forEach((k, i) => {
    if (sides.includes(k))
      lines.push(...run(P[i], P[(i + 1) % 4], k === 'f' ? gates.map(([u, v]) => [u + X - 0.2, v + X + 0.2]) : []));
  });
  const base = kind === 'wall' ? h * 0.55 : kind === 'low' ? 0.55 : kind === 'panel' ? 0.2 : 0;
  for (const p of lines) {
    if (base)
      K.strip(mb.use(kind === 'low' ? 0xd9d4c8 : CONC, kind === 'low' ? M.STONE : M.CONCRETE), p, 0.18, 0, base, {});
    if (kind === 'panel') K.strip(mb.use(mixHex(s.wall, 0x9fb4c4, 0.4), M.CORRUGATED), p, 0.06, base, h, {});
    else {
      mb.use(hex, M.MESH);
      K.sheet(mb, p, base + 0.03, h - 0.05);
      K.strip(mb.use(mixHex(hex, 0xffffff, 0.3), M.PLAIN), p, 0.05, h - 0.05, h, { bottom: true });
    }
    const [a, b] = p,
      L = Math.hypot(b[0] - a[0], b[1] - a[1]),
      n = Math.max(1, Math.round(L / step)),
      dx = (b[0] - a[0]) / L,
      dzz = (b[1] - a[1]) / L;
    mb.use(kind === 'panel' ? STEEL : 0xb5c2c9, M.PLAIN);
    for (let j = 0; j <= n; j++) {
      const t = clamp((j / n) * L, 0.12, L - 0.12);
      mb.cyl(
        a[0] + dx * t,
        base ? base - 0.02 : 0,
        a[1] + dzz * t,
        0.05,
        h + (kind === 'mesh' || kind === 'wall' ? 0.25 : 0.04) - base,
        4,
        { cap: true },
      );
    }
    if (kind === 'mesh' || kind === 'wall') K.sheet(mb.use(0xb5c2c9, M.PLAIN), p, h + 0.19, h + 0.215); // wire on top
  }
  if (!sides.includes('f')) return;
  for (const [x0, x1] of gates) {
    mb.use(CONC, M.CONCRETE);
    for (const x of [x0 - 0.02, x1 + 0.02]) mb.cbox(x, 0, Z, 0.42, h + 0.3, 0.42);
    const w = x1 - x0 - 0.5,
      S = s.S || 1,
      a = S > 0 ? x0 - w - 0.25 : x1 + 0.25;
    if (a < -X + 0.3 || a + w > X - 0.3) continue;
    K.at(mb, a, 0, Z - 0.42, 0, () => {
      mb.use(0x6f8396, M.PLAIN);
      for (const y of [0.14, h - 0.22]) mb.box(0, y, -0.03, w, y + 0.09, 0.03, 'xXyYzZ');
      const n = clamp(Math.round(w / 0.35), 5, 20);
      for (let i = 0; i <= n; i++) mb.cbox(lerp(0.03, w - 0.03, i / n), 0.23, 0, 0.04, h - 0.45, 0.03, 'xXzZ');
    });
  }
}
/** Common ground plan: strip along the street with the gate on side s.S, `main` behind it. */
function lay(s, { strip = 5.6, gw = 9, m = 0.9 } = {}) {
  const { r, W, D, X, Z } = s,
    S = (s.S = r.sign()),
    U = rect(-X + m, -Z + m, X - m, Z - m),
    g = clamp(W * 0.13 * r.f(0.9, 1.1), 5.6, gw),
    sd = Math.max(D < 48 ? 2.3 : strip * r.f(0.95, 1.15), s.ramp + 0.6),
    [st, main] = cut(U, 'f', sd);
  const gate = S > 0 ? { ...st, x0: st.x1 - g } : { ...st, x1: st.x0 + g };
  s.gates.push([gate.x0, gate.x1]);
  return {
    U,
    st: S > 0 ? { ...st, x1: gate.x0 - 0.9 } : { ...st, x0: gate.x1 + 0.9 },
    gate,
    main,
    S,
    near: S > 0 ? 'r' : 'l',
    away: S > 0 ? 'l' : 'r',
  };
}
/** Furnishes the strip along the street: guard house with barrier, name board in a green bed, car bays, bicycles, machines. */
function frontage(s, L, { names = NAME.logi, cars = true, guard = s.W > 48, flags = 0 } = {}) {
  let a = L.st;
  const { r } = s;
  if (dz(a) > 7) a = { ...a, z0: a.z1 - 7 };
  const deep = dz(a) > 5,
    ok = s.ramp < 1;
  if (guard) {
    let g;
    [g, a] = cut(a, L.near, 2.6, 0.6);
    g = { ...g, z0: Math.max(g.z0, g.z1 - 3.4) };
    if (dz(g) > 2.4)
      s.put(g, 'b', (mb, lod, q, w, d) => guardHouse(mb, lod, w, d, ok ? L.S * (wx(L.gate) + 0.7) : 0, s));
  }
  if (wx(a) < 3) return;
  let g;
  const gw = deep ? clamp(wx(a) * r.f(0.16, 0.5), 3, 34) : wx(a);
  [g, a] = cut(a, r.chance(0.5) ? 'l' : 'r', gw, 0.7);
  const name = r.pick(names),
    trees = r.chance(0.6 + s.int * 0.3);
  s.put(g, 'b', (mb, lod, q, w, d) => {
    if (lod) {
      if (lod === 1 && w > 8 && trees)
        for (let i = 0; i < Math.min(5, w / 6); i++)
          K.yardTree(
            mb,
            lerp(-w / 2 + 2, w / 2 - 3, (i + 0.5) / Math.ceil(Math.min(5, w / 6))),
            0,
            -0.3,
            d > 4 ? 4 : 2.9,
            {},
            q,
            1,
          );
      return;
    }
    const sg = w > 7 ? 4.4 : 0;
    K.plantBed(
      mb,
      -w / 2,
      -d / 2,
      w / 2 - sg,
      d / 2,
      0,
      {
        trees: trees ? clamp(Math.round(w / 7), 1, 5) : 0,
        kind: q.pick(['round', 'round', 'sakura', 'pine']),
        h: [3.5, 5.5],
        hedge: q.chance(0.5),
      },
      q,
      lod,
    );
    if (sg) {
      const x = w / 2 - 2.05;
      mb.use(0xd3d8da, M.STONE).box(x - 2, 0, -0.18, x + 2, 1.55, 0.18);
      mb.sign('h', name, x, 0.92, 0.205, 3.6);
    }
  });
  if (flags && wx(a) > flags * 1.5 + 0.2) {
    const n = flags;
    let f;
    [f, a] = cut(a, L.near, n * 1.5, 0.6);
    s.put(f, 'b', (mb, lod, q, w) => {
      for (let i = 0; i < n; i++) flag(mb, lod, -w / 2 + 0.7 + i * 1.5, 0, 0, 8, [0x2f7fc9, WHITE, s.acc][i % 3]);
    });
  }
  if (!deep || !cars || wx(a) < 2.6) return;
  if (wx(a) > 9 && r.chance(0.6)) {
    let c;
    [c, a] = cut(a, 'l', r.f(3.4, 5.4), 0.6);
    s.put({ ...c, z0: c.z1 - 2.1 }, 'b', (mb, lod, q, w, d) => K.bikeShed(mb, -w / 2, w / 2, -d / 2, 0, {}, q, lod));
  }
  const n = Math.floor(wx(a) / 2.5);
  s.put({ x0: mx(a) - n * 1.25, x1: mx(a) + n * 1.25, z0: a.z1 - 5.05, z1: a.z1 }, 'f', (mb, lod, q, w, d) =>
    K.parkedCars(mb, -w / 2, w / 2, -d / 2, 0, { fill: 0.7 }, q, lod),
  );
}
function flag(mb, lod, x, z, y, h, hex) {
  if (lod) return;
  mb.use(PALE, M.PLAIN).cyl(x, y, z, 0.06, h, 5, { r1: 0.035 });
  mb.use(hex, M.PLAIN);
  const Y = y + h - 1.15,
    p = (i) => [x + 0.06 + i * 0.5, 0, z + Math.sin(i * 1.7) * 0.12];
  for (let i = 0; i < 3; i++) {
    const a = p(i),
      b = p(i + 1),
      A = [a[0], Y - i * 0.05, a[2]],
      B = [b[0], Y - i * 0.05 - 0.05, b[2]],
      C = [b[0], Y + 1 - i * 0.05, b[2]],
      D = [a[0], Y + 1.05 - i * 0.05, a[2]];
    mb.quad(A, B, C, D);
    mb.quad(B, A, D, C);
  }
}
/** Guard house, windows all round, with a barrier arm reaching `reach` metres to the side. */
function guardHouse(mb, lod, w, d, reach, s) {
  const x = Math.min(1.1, w / 2 - 0.1),
    z = Math.min(1.35, d / 2 - 0.15);
  if (lod > 1) return;
  mb.use(mixHex(s.wall, WHITE, 0.5), M.METAL_PANEL).box(-x, 0, -z, x, 2.5, z, 'xXzZ');
  mb.use(s.acc, M.PLAIN).box(-x - 0.3, 2.5, -z - 0.3, x + 0.3, 2.72, z + 0.3, 'xXyYzZ');
  if (lod) return;
  mb.use(0xbfe0ee, M.GLASS);
  for (const e of [-1, 1])
    mb.box(
      e * x + (e > 0 ? 0 : -0.03),
      1,
      -z + 0.25,
      e * x + (e > 0 ? 0.03 : 0),
      2.1,
      z - 0.25,
      e > 0 ? 'XyYzZ' : 'xyYzZ',
    );
  mb.box(-x + 0.2, 1, z, x - 0.2, 2.1, z + 0.03, 'xXyYZ');
  K.at(mb, 0, 0, -z, PI, () => K.door(mb, 0, 0, 0, 0.85, 2.05, { kind: 'metal' }));
  K.acUnit(mb, -0.2, 2.74, 0, { foot: true });
  if (reach) {
    const S = Math.sign(reach),
      q = S * (w / 2 + 0.12),
      zb = d / 2 - 0.4;
    mb.use(YEL, M.PLAIN).cbox(q, 0, zb, 0.3, 1.05, 0.3);
    const n = 6,
      L = Math.abs(reach) - 1.3;
    for (let i = 0; i < n; i++) {
      const a = q + S * (0.16 + (L * i) / n),
        b = q + S * (0.16 + (L * (i + 1)) / n);
      mb.use(i % 2 ? WHITE : 0xe5522f, M.PLAIN).box(
        a,
        0.86,
        zb - 0.05,
        b,
        0.96,
        zb + 0.05,
        'yYzZ' + (i === n - 1 ? (S > 0 ? 'X' : 'x') : ''),
      );
    }
  }
}
const arch = (id, zh, zones, w, d, floors, floorH, plan, o = {}) => {
  const site = (b, r) => {
    const s = new Site(b, r);
    plan(s);
    return s;
  };
  return {
    id: 'port_' + id,
    zh,
    zones,
    w,
    d,
    floors,
    floorH,
    int: [0, 1],
    ...o,
    build: (b, mb, lod, rng) => site(b, rng).draw(mb, lod),
    far: (b, rng) => site(b, rng).far(),
  };
};

// ================================================================================================ walls and roofs
const ends = (q, s) =>
  ({
    f: [q.x0, q.z1, q.x1, q.z1],
    r: [q.x1, q.z1, q.x1, q.z0],
    b: [q.x1, q.z0, q.x0, q.z0],
    l: [q.x0, q.z0, q.x0, q.z1],
  })[s];
function wall(mb, q, k, y0, y1, mat, hex, bay = 5, fh = y1 - y0) {
  if (y1 - y0 < 0.05) return;
  const [a, b, c, d] = ends(q, k);
  if (mat >= 40) mb.facade(a, b, c, d, y0, y1, mat, bay, fh, hex);
  else mb.use(hex, mat).quad([a, y0, b], [c, y0, d], [c, y1, d], [a, y1, b]);
}
/** One wall of a volume with the list of what hangs on it. Coordinates: u along the wall, y up. */
class Face {
  constructor(s, mb, lod, v, k) {
    const X = k === 'f' || k === 'b',
      o = { f: 'x0', r: 'z1', b: 'x1', l: 'z0' }[k],
      inv = k === 'r' || k === 'b',
      p = v.q[{ f: 'z1', r: 'x1', b: 'z0', l: 'x0' }[k]],
      out = k === 'f' || k === 'r',
      c = (a) => (inv ? v.q[o] - a : a - v.q[o]);
    Object.assign(this, {
      s,
      mb,
      lod,
      v,
      k,
      L: X ? wx(v.q) : dz(v.q),
      H: v.H,
      used: [],
      room: { f: s.Z - p, b: p + s.Z, r: s.X - p, l: p + s.X }[k] - 0.45,
      acc: s.acc,
    });
    for (const w of s.vols) {
      if (w === v) continue;
      const near = out
        ? w.q[X ? 'z0' : 'x0'] < p + 2.6 && w.q[X ? 'z1' : 'x1'] > p + 0.05
        : w.q[X ? 'z1' : 'x1'] > p - 2.6 && w.q[X ? 'z0' : 'x0'] < p - 0.05;
      if (!near) continue;
      const a = c(w.q[X ? 'x0' : 'z0']),
        e = c(w.q[X ? 'x1' : 'z1']);
      this.used.push([Math.min(a, e) - 0.3, Math.max(a, e) + 0.3, 0, w.H + 1.6]);
    }
  }
  free(a, b, y0, y1) {
    return (
      a > 0.1 &&
      b < this.L - 0.1 &&
      y1 < this.H - 0.05 &&
      !this.used.some((q) => q[0] < b + 0.06 && q[1] > a - 0.06 && q[2] < y1 + 0.06 && q[3] > y0 - 0.06)
    );
  }
  claim(a, b, y0, y1) {
    this.used.push([a, b, y0, y1]);
    return this;
  }
  put(x, w, y0, y1, d, fn) {
    if (d > this.room || !this.free(x - w / 2, x + w / 2, y0, y1)) return false;
    this.claim(x - w / 2, x + w / 2, y0, y1);
    fn(this.mb, x);
    return true;
  }
  /** Free stretches of the wall between heights y0 and y1, at least `min` wide. */
  gaps(y0, y1, min) {
    const c = this.used
        .filter((q) => q[2] < y1 && q[3] > y0)
        .map((q) => [q[0], q[1]])
        .sort((a, b) => a[0] - b[0]),
      o = [];
    let x = 0.6;
    for (const [a, b] of [...c, [this.L - 0.6, this.L]]) {
      if (a - x >= min) o.push([x, a]);
      x = Math.max(x, b);
    }
    return o;
  }
}
/** Painted digits (seven segments), h high, lower left corner at x, y. */
const SEG = ['abcdef', 'bc', 'abged', 'abgcd', 'fgbc', 'afgcd', 'afgedc', 'abc', 'abcdefg', 'abcdfg'];
function number(mb, n, x, y, z, h, hex) {
  const t = h * 0.17,
    w = h * 0.56,
    m = h / 2;
  mb.use(hex, M.PLAIN);
  for (const c of String(n)) {
    const g = SEG[+c];
    const S = {
      a: [t, h - t, w - t, h],
      g: [t, m - t / 2, w - t, m + t / 2],
      d: [t, 0, w - t, t],
      f: [0, m, t, h],
      e: [0, 0, t, m],
      b: [w - t, m, w, h],
      c: [w - t, 0, w, m],
    };
    for (const k of g) {
      const q = S[k];
      mb.box(x + q[0], y + q[1], z, x + q[2], y + q[3], z, 'Z');
    }
    x += w + t;
  }
}
/** Things on walls: fn(f, r, o). They look for free places themselves. */
const ON = {
  /** Truck docks between u = a and b. style: 'seal' (doors with rubber cushions) or 'deck' (platform with stairs). apron: free depth in front, ids: trucks. */
  docks(
    f,
    r,
    {
      a = 1.4,
      b = f.L - 1.4,
      style = 'seal',
      apron = 14,
      ids = ['truck_box', 'truck_wing', 'truck_trailer'],
      fill = 0.5,
      lines = true,
      canopy = true,
      num = 1,
      pitch = 4.3,
    } = {},
  ) {
    const { mb, lod, s } = f,
      deck = style === 'deck';
    if (deck) b -= 1.9;
    const n = Math.floor((b - a) / pitch),
      H = f.H;
    if (n < 1 || H < 4.9) return;
    const w = (b - a) / n,
      dp = deck ? 1.8 : 0,
      cd = canopy && H > 6.4 ? Math.min(4.2, apron * 0.5) : 0,
      cy = 5,
      T = ids.filter((i) => TR[i] < apron - dp - 0.3);
    f.claim(a - 0.3, b + (deck ? 1.9 : 0.3), 0, cd ? cy + 1.2 : 4.7);
    if (lod > 1) return;
    const sd = new Rng(r.uint());
    if (deck) K.loadingDock(mb, a, b, 0, 0, { n, depth: dp, dockH: 1.1, doorH: 2.9, canopy: false }, sd, lod);
    else
      for (let i = 0; i < n; i++) {
        const c = a + (i + 0.5) * w,
          op = sd.chance(0.3) ? sd.f(0.4, 0.95) : 0,
          hx = sd.pick([0xd3dade, 0xc3ccd2, mixHex(s.acc, WHITE, 0.45)]);
        K.rollerDoor(mb, c - 1.3, c + 1.3, 1.1, 0, 2.9, { hex: hx, open: op }, lod);
        if (lod) continue;
        mb.use(TYRE, M.PLAIN);
        for (const e of [-1, 1]) {
          const x = c + e * 1.72;
          mb.box(x - 0.24, 0.95, 0, x + 0.24, 4.2, 0.5, 'xXyZ');
          if (!coarse) mb.box(c + e * 0.95 - 0.13, 0.5, 0, c + e * 0.95 + 0.13, 0.82, 0.2, 'xXyYZ');
        }
        mb.box(c - 1.96, 4.2, 0, c + 1.96, 4.62, 0.5, 'xXyYZ');
        mb.use(YEL, M.PLAIN);
        for (const e of [-1, 1]) mb.box(c + e * 1.72 - 0.07, 1.2, 0.525, c + e * 1.72 + 0.07, 3.4, 0.525, 'Z');
        if (!coarse || i % 3 === 0) number(mb, num + i, c - 0.2, 4.27, 0.525, 0.28, WHITE);
      }
    if (cd) {
      mb.use(mixHex(f.v.roof ?? s.roof, WHITE, 0.25), M.METAL_PANEL).box(
        a - 0.2,
        cy,
        0,
        b + 0.2,
        cy + 0.35,
        cd,
        'xXyYZ',
      );
      if (!lod) {
        mb.use(STEEL, M.PLAIN);
        for (let i = 0; i <= n; i += Math.max(2, Math.ceil(n / 6))) {
          const x = clamp(a + i * w, a + 0.1, b - 0.1);
          K.beam(mb, [x, cy + 0.33, cd * 0.85], [x, cy + 1.1, 0.02], 0.07, 0.07, false);
        }
        mb.use(0xfff0cc, M.EMISSIVE, 110);
        for (let i = 0; i < n; i += coarse ? 3 : 2)
          mb.box(
            a + (i + 0.5) * w - 0.5,
            cy - 0.03,
            cd * 0.6,
            a + (i + 0.5) * w + 0.5,
            cy - 0.03,
            cd * 0.6 + 0.16,
            'y',
          );
      }
    }
    for (let i = 0; i < n; i++) {
      const on = r.chance(fill),
        id = T.length ? r.pick(T) : 0,
        t = r.i(1, 999),
        c = a + (i + 0.5) * w;
      if (on && id) K.prop(mb, id, c, 0, (deck ? dp : 0.5) + 0.12 + TR[id] / 2, 0, 1, t);
      else if (!lod && deck && r.chance(0.6)) K.at(mb, c - 0.9, 1.1, 0.85, 0, () => pallet(mb, r, 0, 0));
    }
    if (!lod && lines) {
      mb.use(LINE, M.PLAIN);
      const z1 = Math.min(apron - 0.4, 12.5);
      for (let i = 0; i <= n; i++) {
        const x = a + i * w;
        mb.box(x - 0.07, MARK, dp + 0.7, x + 0.07, MARK, z1, 'Y');
      }
    }
  },
  /** Doors for fork lifts at ground level. */
  gates(f, r, { n = Math.max(1, Math.round(f.L / 16)), w = 4.2, h = 4.4, awn = r.chance(0.5) } = {}) {
    h = Math.min(h, f.H - 1);
    for (let i = 0; i < n; i++) {
      const x = (f.L * (i + 0.5)) / n + r.f(-0.5, 0.5),
        hx = r.pick([0xc3ccd2, 0xd9dfe4, f.acc, 0x9fb4c4]),
        op = r.chance(0.35) ? r.f(0.4, 0.92) : 0;
      f.put(x, w + 0.9, 0, h + 0.6, 0.8, (mb) => {
        if (f.lod > 1) return;
        K.rollerDoor(mb, x - w / 2, x + w / 2, 0, 0, h, { hex: hx, open: op }, f.lod);
        if (f.lod) return;
        mb.use(YEL, M.PLAIN);
        for (const e of [-1, 1]) mb.cyl(x + e * (w / 2 + 0.25), 0, 0.5, 0.09, 1, 5);
      });
      if (awn && f.room > 2.6 && !f.lod && f.free(x - w / 2 - 0.4, x + w / 2 + 0.4, h + 0.7, h + 0.95)) {
        f.claim(x - w / 2 - 0.4, x + w / 2 + 0.4, h + 0.7, h + 0.95);
        f.mb
          .use(mixHex(f.s.roof, WHITE, 0.2), M.CORRUGATED)
          .box(x - w / 2 - 0.4, h + 0.72, 0, x + w / 2 + 0.4, h + 0.88, 1.6, 'xXyYZ');
      }
    }
  },
  /** Small service things, spread over the free wall. */
  life(f, r, { n = clamp(Math.round(f.L / 7), 2, coarse ? 7 : 11) } = {}) {
    if (f.lod) return;
    const H = f.H;
    for (let i = 0; i < n; i++) {
      const x = ((i + 0.5) * f.L) / n + r.f(-0.8, 0.8),
        k = r.i(0, 8),
        t = r.f(0, 1);
      if (k < 2)
        f.room > 0.75 &&
          f.put(x, 1.9, 0, 2.8, 0.2, (mb) =>
            K.door(mb, x, 0, 0, 0.95, 2.1, { kind: 'metal', hex: t > 0.5 ? 0x9fb4c4 : f.acc, lamp: true }),
          );
      else if (k === 2) f.put(x, 0.5, 0, H - 0.3, 0.25, (mb) => K.pipeRun(mb, x, 0.1, H - 0.4, 0, { shoe: true }));
      else if (k === 3) {
        const w = lerp(1.4, 3, t),
          y = Math.min(H - 2, 2.9);
        f.put(x, w + 0.2, y - 0.1, y + 1.3, 0.1, (mb) => {
          mb.use(0xc3ccd2, M.PLAIN).box(x - w / 2, y, 0, x + w / 2, y + 1.2, 0.06, 'xXyY');
          mb.facade(x - w / 2, 0.06, x + w / 2, 0.06, y, y + 1.2, M.LOUVER, w, 1.2, 0xc9d2d8);
        });
      } else if (k === 4)
        f.put(x, 2.3, 0, 0.9, 0.55, (mb) => {
          for (const e of [-0.55, 0.55]) K.acUnit(mb, x + e, 0.12, 0, { foot: true });
        });
      else if (k === 5) f.put(x, 0.7, 0.5, 2.9, 0.22, (mb) => K.cableBox(mb, x, 0.7, 0));
      else if (k === 6) {
        const y = Math.min(H - 1.6, 4.2);
        f.put(x, 1.4, y, y + 1.3, 0.45, (mb) => {
          mb.use(0xb9c4cc, M.PLAIN).box(x - 0.55, y + 0.1, 0, x + 0.55, y + 1.2, 0.32, 'xXyYZ');
          K.disc(mb.use(DARK, M.PLAIN), x, y + 0.65, 0.345, 0.42, 8);
        });
      } else if (k === 7)
        f.put(x, 1.7, 0.95, 2.45, 0.2, (mb) => K.windowGeo(mb, x, 1.05, 0, 1.5, 1.1, { kind: 'sliding' }));
      else if (H < 14) f.put(x, 0.7, 0.2, H - 0.2, 0.3, (mb) => K.ladder(mb, x, 0.4, H - 0.3, 0));
    }
  },
  lamps(f, r, { y = Math.min(f.H - 0.6, 6.2), n = clamp(Math.round(f.L / 14), 1, 8) } = {}) {
    if (!f.lod)
      for (let i = 0; i < n; i++) {
        const x = ((i + 0.5) * f.L) / n + 0.3;
        f.put(x, 0.5, y - 0.15, y + 0.3, 0.6, (mb) => K.lampWall(mb, x, y, 0, 'arm'));
      }
  },
  windows(f, r, { y = 1.1, n = Math.round(f.L / 5), w = 1.8, h = 1.2 } = {}) {
    if (!f.lod)
      for (let i = 0; i < n; i++) {
        const x = ((i + 0.5) * f.L) / n;
        f.put(x, w + 0.24, y - 0.12, y + h + 0.05, 0.18, (mb) => K.windowGeo(mb, x, y, 0, w, h, { kind: 'sliding' }));
      }
  },
  /** Name board high on the wall. */
  sign(f, r, { names = NAME.logi, at = r.f(0.2, 0.8), w = clamp(f.L * 0.28, 3, 14), y } = {}) {
    const slot = r.pick(names);
    for (let k = 0; k < 3 && w >= 2.4; k++, w *= 0.72) {
      const h = w / 4,
        Y = y ?? f.H - h - 0.55,
        x = clamp(at * f.L, w / 2 + 0.7, f.L - w / 2 - 0.7);
      if (Y < 2.5 || w > f.L - 1.6) continue;
      if (
        f.put(x, w + 0.2, Y - 0.08, Y + h + 0.08, 0.3, (mb) => {
          if (f.lod > 1) mb.use(mixHex(f.acc, WHITE, 0.5), M.PLAIN).box(x - w / 2, Y, 0.3, x + w / 2, Y + h, 0.3, 'Z');
          else K.at(mb, 0, 0, f.lod ? 0.1 : 0, 0, () => K.fasciaSign(mb, x, Y, 0, w, h, { slot }, null, f.lod));
        })
      )
        return;
    }
  },
  /** Big number of the shed. */
  number(f, r, { n = r.i(1, 9), h = clamp(f.H * 0.26, 1.2, 4), at = r.pick([0.12, 0.88]), hex = f.acc } = {}) {
    if (f.lod > 1) return;
    for (let k = 0; k < 4; k++, h *= 0.75) {
      const w = h * 0.73 * String(n).length,
        x = clamp(at * f.L, w / 2 + 0.8, f.L - w / 2 - 0.8),
        y = f.H - h - 0.55,
        g = h;
      if (
        f.put(x, w + 0.2, y - 0.1, y + h + 0.1, 0.1, (mb) =>
          number(mb, n, x - w / 2 + 0.05, y, f.lod ? 0.1 : 0.03, g, hex),
        )
      )
        return;
    }
  },
  /** Coloured panels over the free wall. */
  stripes(f, r, { n = r.i(2, 4), w = r.f(1.6, 4), y0 = 0.4, hex = f.acc } = {}) {
    if (f.lod > 1) return;
    const c = r.next(),
      e = f.lod ? 0.1 : 0.04;
    for (let i = 0; i < n; i++) {
      const x = lerp(w, f.L - w, (c + i / n) % 1),
        ww = w * (1 - i * 0.16);
      f.put(x, ww, y0, f.H - 0.12, 0.1, (mb) =>
        mb
          .use(i % 2 ? mixHex(hex, WHITE, 0.35) : hex, M.METAL_PANEL)
          .box(x - ww / 2, y0, 0, x + ww / 2, f.H - 0.15, e, f.lod ? 'Z' : 'xXyYZ'),
      );
    }
  },
};
/**
 * Row of n gable roofs, ridges along `axis`, flush with the walls of q. under: also seen from below (open halls); lights = roof lights per slope, vents = turbine vents per ridge, solar = share of slopes with panels.
 */
function spans(
  mb,
  lod,
  q,
  y,
  {
    axis = 'x',
    n = 1,
    rise = 2,
    hex = ROOF[0],
    gable = WALL[0],
    gableMat = M.CORRUGATED,
    mat = M.ROOF_METAL,
    lights = 5,
    vents = 2,
    solar = 0,
    under = false,
    trim = PALE,
  } = {},
  r,
) {
  K.at(mb, mx(q), 0, mz(q), axis === 'x' ? 0 : PI / 2, () => {
    const [w, d] = axis === 'x' ? [wx(q), dz(q)] : [dz(q), wx(q)];
    if (lod > 1) n = Math.min(n, 4);
    const X = w / 2,
      s = d / n,
      k = rise / (s / 2),
      top = y + rise;
    for (let i = 0; i < n; i++) {
      const z0 = -d / 2 + i * s,
        zm = z0 + s / 2,
        z1 = z0 + s,
        sun = r.chance(solar),
        v0 = r.next();
      mb.use(hex, mat).quad([-X, y, z1], [X, y, z1], [X, top, zm], [-X, top, zm]);
      mb.quad([X, y, z0], [-X, y, z0], [-X, top, zm], [X, top, zm]);
      mb.use(gable, gableMat).tri([X, y, z1], [X, y, z0], [X, top, zm]);
      mb.tri([-X, y, z0], [-X, y, z1], [-X, top, zm]);
      if (under && lod < 2) {
        mb.use(mixHex(hex, WHITE, 0.5), M.CORRUGATED).quad([-X, top, zm], [X, top, zm], [X, y, z1], [-X, y, z1]);
        mb.quad([X, top, zm], [-X, top, zm], [-X, y, z0], [X, y, z0]);
        if (axis === 'z') {
          mb.use(gable, gableMat).tri([X, top, zm], [X, y, z0], [X, y, z1]);
          mb.tri([-X, top, zm], [-X, y, z1], [-X, y, z0]);
        }
      }
      if (lod > 1) continue;
      const e = lod ? 0.12 : 0.05,
        pan = (a, b, t0, t1, c) => {
          const f = (t) => lerp(c > 0 ? z1 : z0, zm, t),
            Y = (t) => y + rise * t + e,
            p = [
              [a, Y(t0), f(t0)],
              [b, Y(t0), f(t0)],
              [b, Y(t1), f(t1)],
              [a, Y(t1), f(t1)],
            ];
          mb.quad(...(c > 0 ? p : p.reverse()));
        };
      const m = lights ? clamp(Math.round(w / (lod ? 14 : 7)), 1, Math.min(lights, lod ? 4 : 12)) : 0;
      if (sun) {
        mb.use(0x5f86b8, M.SOLAR);
        const c = Math.max(1, Math.round(w / 16));
        for (let j = 0; j < c; j++)
          pan(-X + 0.8 + ((w - 1.6) * j) / c, -X + 0.3 + ((w - 1.6) * (j + 1)) / c, 0.12, 0.88, 1);
      }
      mb.use(0xcfe6f0, M.GLASS);
      for (let j = 0; j < m; j++) {
        const c = -X + (w * (j + 0.5)) / m,
          l = 0.55;
        if (!sun) pan(c - l, c + l, 0.14, 0.86, 1);
        pan(c - l, c + l, 0.14, 0.86, -1);
      }
      if (lod) continue;
      mb.use(trim, M.PLAIN);
      for (const c of [-1, 1])
        for (const z of [z0, z1])
          K.beam(mb, [c * (X + 0.085), y + 0.03, z], [c * (X + 0.085), top + 0.03, zm], 0.22, 0.24, false);
      K.sweep(
        mb.use(mixHex(hex, WHITE, 0.35)),
        [
          [-X - 0.1, zm],
          [X + 0.1, zm],
        ],
        [
          [-0.3, top - 0.3 * k + 0.07],
          [0, top + 0.08],
          [0.3, top - 0.3 * k + 0.07],
        ],
        { caps: false },
      );
      for (let j = 0; j < vents; j++) {
        const x = -X + (w * (j + 0.3 + v0 * 0.4)) / vents;
        mb.use(0xc9d2d8, M.PLAIN).cyl(x, top - 0.1, zm, 0.3, 0.6, 7, { cap: false });
        mb.use(0xe3e8ec, M.METAL_PANEL).cyl(x, top + 0.5, zm, 0.36, 0.3, 8, { r1: 0.48, cap: false, capBottom: true });
        mb.cyl(x, top + 0.8, zm, 0.48, 0.24, 8, { r1: 0.1 });
      }
    }
    if (!lod)
      for (const c of [0, PI])
        K.at(mb, 0, 0, 0, c, () =>
          mb.use(trim, M.PLAIN).box(-X + 0.07, y - 0.22, d / 2, X - 0.07, y + 0.04, d / 2 + 0.22, 'xXyYZ'),
        );
  });
}
/** Rows of solar panels on a flat roof. */
function solar(mb, lod, q, y) {
  const n = clamp(Math.floor(dz(q) / 2.8), 1, lod ? 4 : 13),
    p = dz(q) / n,
    l = Math.min(p * 0.7, 4.5);
  for (let i = 0; i < n; i++) {
    const a = q.z0 + i * p + 0.1,
      b = a + l,
      t = y + 0.3 + l * 0.2,
      u = y + 0.3;
    mb.use(0x5f86b8, M.SOLAR).quad([q.x0, u, b], [q.x1, u, b], [q.x1, t, a], [q.x0, t, a]);
    if (lod) continue;
    mb.use(0xb9c4cc, M.PLAIN).box(q.x0, y, a, q.x1, t, a, 'z');
    mb.box(q.x0, y, b, q.x1, u, b, 'Z');
    for (const [x, e] of [
      [q.x0, -1],
      [q.x1, 1],
    ]) {
      const P = [
        [x, y, b],
        [x, y, a],
        [x, t, a],
        [x, u, b],
      ];
      mb.quad(...(e > 0 ? P : P.reverse()));
    }
  }
}
/** Flat roof with edge and what stands on it: gear = list of 'solar' | 'plant' | 'sky' | 'cool' | 'none', laid out side by side. */
function flat(
  mb,
  lod,
  q,
  y,
  { edge = 'coping', h = 1.1, hex, mat = M.METAL_PANEL, roof = 0xc3ccd2, gear = ['solar', 'plant'] } = {},
  r,
) {
  K.parapet(mb, q, y, { kind: edge, h, hex, mat, roof }, lod);
  if (lod > 1) return;
  let I = grow(q, -1.5);
  for (let i = 0; i < gear.length; i++) {
    let c = I;
    const X = wx(I) > dz(I),
      L = X ? wx(I) : dz(I),
      f = r.f(0.35, 0.62);
    if (i < gear.length - 1) [c, I] = cut(I, X ? r.pick(['l', 'r']) : r.pick(['f', 'b']), L * f, 1.2);
    if (wx(c) < 2.5 || dz(c) < 2.5) continue;
    const g = gear[i],
      w = wx(c),
      d = dz(c);
    if (g === 'solar') {
      const m = Math.max(1, Math.round(w / 22));
      for (const p of parts(c, 'x', m, 1.4)) solar(mb, lod, p, y);
    } else if (g === 'sky') {
      const a = clamp(Math.floor(w / 9), 1, lod ? 3 : 7),
        b = clamp(Math.floor(d / 10), 1, lod ? 2 : 4);
      for (let u = 0; u < a; u++)
        for (let v = 0; v < b; v++) {
          const x = lerp(c.x0, c.x1, (u + 0.5) / a),
            z = lerp(c.z0, c.z1, (v + 0.5) / b);
          if (lod) mb.use(0xcfe6f0, M.GLASS).cbox(x, y, z, 1.8, 0.7, 4);
          else K.skylight(mb, x, z, y, { w: 1.8, d: 4, h: 0.6, kind: 'ridge' }, lod);
        }
    } else if (g === 'cool') {
      const a = clamp(Math.floor(w / 4.6), 1, 6),
        b = clamp(Math.floor(d / 5), 1, 2);
      for (let u = 0; u < a; u++)
        for (let v = 0; v < b; v++)
          condenser(mb, lod, lerp(c.x0, c.x1, (u + 0.5) / a), lerp(c.z0, c.z1, (v + 0.5) / b), y);
    } else if (g === 'plant') {
      if (!lod || w * d > 150)
        K.roofClutter(
          mb,
          c.x0,
          c.z0,
          c.x1,
          c.z1,
          y,
          r,
          { rig: false, big: w * d > 90, density: 0.6, home: false, hex: hex ?? PALE, margin: 0.3, max: 5 },
          lod,
        );
    }
  }
}
/** Evaporative condenser of a cold store. */
function condenser(mb, lod, x, z, y) {
  mb.use(0xc9d6dc, M.METAL_PANEL).cbox(x, y + 0.5, z, 2.6, 2.6, 3.4, 'xXzZY' + (lod ? '' : 'y'));
  if (lod) return;
  mb.use(STEEL, M.PLAIN);
  for (const a of [-1, 1]) for (const c of [-1, 1]) mb.cbox(x + a * 1.1, y, z + c * 1.4, 0.16, 0.5, 0.16, 'xXzZ');
  mb.facade(x - 1.2, z + 1.73, x + 1.2, z + 1.73, y + 0.7, y + 1.7, M.LOUVER, 2.4, 1, 0xb5c4d0);
  for (const c of [-0.8, 0.8]) {
    mb.use(0xb5c4d0, M.PLAIN).cyl(x, y + 3.1, z + c, 0.68, 0.4, 10, { cap: false });
    mb.use(DARK, M.PLAIN).cyl(x, y + 3.1, z + c, 0.62, 0.22, 10);
  }
}
/** Wall build-ups: [y0, y1, material, colour, bay, storey]. */
const SKIN = {
  metal: (s, H) => [
    [0, 0.9, M.CONCRETE, CONC],
    [0.9, H, M.CORRUGATED, s.wall],
  ],
  panel: (s, H) => [
    [0, 0.5, M.CONCRETE, CONC],
    [0.5, H, M.METAL_PANEL, mixHex(s.wall, 0xf8f6f0, 0.4)],
  ],
  strip: (s, H) => [
    [0, 0.9, M.CONCRETE, CONC],
    [0.9, H - 2.2, M.CORRUGATED, s.wall],
    [H - 2.2, H - 0.9, M.WIN_INDUSTRIAL, s.wall, 4, 1.3],
    [H - 0.9, H, M.CORRUGATED, s.wall],
  ],
  two: (s, H) => [
    [0, 0.5, M.CONCRETE, CONC],
    [0.5, H * 0.42, M.CORRUGATED, mixHex(s.acc, s.wall, 0.45)],
    [H * 0.42, H, M.CORRUGATED, s.wall],
  ],
  cap: (s, H) => [
    [0, 0.5, M.CONCRETE, CONC],
    [0.5, H - 1.7, M.METAL_PANEL, mixHex(s.wall, 0xf8f6f0, 0.4)],
    [H - 1.7, H, M.METAL_PANEL, s.acc],
  ],
  conc: (s, H) => [
    [0, H - 1.6, M.WALL_STAIN, 0xd9dcd8],
    [H - 1.6, H - 0.5, M.LOUVER, 0xd3d8da, 4, 1.1],
    [H - 0.5, H, M.CONCRETE, 0xdde2e5],
  ],
  office: (s, H, fh) => [
    [0, 0.4, M.STONE, 0xd3d8da],
    [
      0.4,
      H,
      s.r2.pick([M.WIN_RIBBON, M.WIN_PUNCHED, M.WIN_RIBBON, M.CURTAIN_GRID]),
      s.r2.pick([0xf1eee6, 0xe3e8ec, 0xf2e4d0]),
      3.2,
      fh,
    ],
  ],
  tiles: (s, H, fh) => [
    [0, 0.4, M.STONE, 0xd3d8da],
    [0.4, H, M.WIN_BAND_BRICK, 0xe2a77a, 3.2, fh],
  ],
  brick: (s, H, fh) => [
    [0, 0.7, M.STONE, 0xc9ced0],
    [0.7, H, M.WIN_ARCH, s.brick, 3.4, fh],
  ],
  godown: (s, H, fh) => [[0, H, M.WIN_INDUSTRIAL, s.wall, 5, fh]],
  slot: (s, H, fh) => [
    [0, 0.5, M.CONCRETE, CONC],
    [0.5, H, M.WIN_SMALL, mixHex(s.wall, 0xf8f6f0, 0.4), 6, fh],
  ],
};
/**
 * A building on rectangle q. skin: key of SKIN or list, roof: { kind: 'span' | 'flat' | 'barrel', ... }, on: { f: [[name of ON, options], ...], ... } what hangs on each wall in this order.
 */
function vol(s, q, { H = 7, skin = 'metal', fh = H, roof = {}, on = {}, blind = '' } = {}) {
  if (!q || wx(q) < 2 || dz(q) < 2) return null;
  s.r2 = new Rng(s.r.uint());
  const B = Array.isArray(skin) ? skin : SKIN[skin](s, H, fh),
    R = { kind: 'span', hex: s.roof, ...roof },
    top = B[B.length - 1],
    main = B.reduce((a, c) => (c[1] - c[0] > a[1] - a[0] ? c : a)),
    rise = R.rise ?? 1.6,
    v = { q, H, roof: R.hex };
  s.vols.push(v);
  s.solid(q, H + (R.kind === 'flat' ? 0.9 : rise * 0.6), main[3], R.kind === 'flat' ? (R.roof ?? 0xc3ccd2) : R.hex);
  const gm = top[2] >= 40 ? (top[2] === M.WIN_ARCH ? M.BRICK : M.PLASTER) : top[2];
  s.part((mb, lod, r) => {
    if (R.kind === 'flat') {
      R.h ??= 1.1;
      for (
        let n = 0;
        n < 9 &&
        s.vols.some((o) => o !== v && (Math.abs(H + R.h - o.H) < 0.04 || (o.top && Math.abs(H + R.h - o.top) < 0.04)));
        n++
      )
        R.h += 0.05;
      v.top = H + R.h;
    }
    for (const k of 'frbl') {
      const bl = blind.includes(k),
        pl = (m) => (bl && m >= 40 ? (m === M.WIN_ARCH || m === M.WIN_BAND_BRICK ? M.BRICK : M.PLASTER) : m);
      if (lod > 1) wall(mb, q, k, -s.drop, H, pl(main[2]), main[3], main[4] ?? 5, main[5] ?? 5);
      else for (const [y0, y1, m, h, by, f] of B) wall(mb, q, k, y0, y1, pl(m), h, by, f ?? y1 - y0);
    }
    if (R.kind === 'flat') flat(mb, lod, q, H, { hex: top[3], mat: gm, ...R }, r);
    else if (R.kind === 'barrel')
      K.barrelRoof(
        mb,
        q.x0,
        q.z0,
        q.x1,
        q.z1,
        H,
        {
          rise,
          axis: R.axis || 'x',
          hex: R.hex,
          wall: main[3],
          over: lod ? 0 : 0.25,
          seg: lod > 1 ? 4 : lod ? 6 : 12,
          ribs: lod ? 0 : 6,
        },
        lod,
      );
    else spans(mb, lod, q, H, { gable: top[3], gableMat: gm, ...R, rise }, r);
  }, 2);
  s.part((mb, lod, r) => {
    for (const k of 'frbl') {
      const sd = r.uint();
      if (!on[k] || (lod > 1 && !on[k].some(([n]) => n === 'sign'))) continue;
      const q2 = new Rng(sd);
      K.onSide(mb, q, k, () => {
        const f = new Face(s, mb, lod, v, k);
        for (const [n, o] of on[k])
          if (typeof n === 'function') n(f, new Rng(q2.uint()));
          else ON[n](f, new Rng(q2.uint()), o || {});
      });
    }
  }, 2);
  return v;
}
/** Office block with an entrance on side `face`. */
function office(s, q, floors, { face = 'f', fh = 3.4, skin = 'office', names, blind = '', y0 = 0, room = 2 } = {}) {
  const H = floors * fh + 0.4 + y0,
    v = vol(s, q, {
      H,
      skin,
      fh,
      blind,
      roof: { kind: 'flat', edge: s.r.pick(['coping', 'curb', 'rail']), h: 0.8, gear: ['plant'] },
      on: {
        [face]: [
          [
            (f, r) => {
              if (f.lod) return;
              const w = f.L > 9 ? 3 : 2.2,
                x = clamp(f.L * r.f(0.3, 0.7), w / 2 + 0.8, f.L - w / 2 - 0.8);
              if (f.room > 1.4 && f.free(x - w / 2 - 0.5, x + w / 2 + 0.5, 0, 3.6)) {
                f.claim(x - w / 2 - 0.5, x + w / 2 + 0.5, 0, 3.6);
                K.entrance(
                  f.mb,
                  x,
                  0,
                  0,
                  {
                    kind: f.L > 9 && room > 1.9 ? 'lobby' : 'apartment',
                    w,
                    h: 3,
                    depth: Math.min(room, f.room, 2),
                    accent: s.acc,
                    group: 'industry',
                    sign: true,
                  },
                  r,
                  0,
                );
              }
            },
          ],
          ...(names ? [['sign', { names, w: Math.min(5, wx(q) * 0.6) }]] : []),
        ],
        [OPP[face]]: [['life', { n: 3 }]],
      },
    });
  return v;
}

// ================================================================================================ yard furniture (local frames, origin on the ground)
const SACK = [0xf4f1ea, 0xe9dcc6, 0xb5d8f2, 0xf2e4d0, 0xcfe0c8, 0xd9b98c];
function pallet(mb, r, x, z, y = 0) {
  const h = r.f(0.7, 1.5),
    c = r.pick(SACK),
    empty = r.chance(0.2);
  mb.use(0xd3ae82, M.WOOD).cbox(x, y, z, 1.2, empty ? h : 0.15, 1);
  if (!empty) mb.use(c, r.chance(0.5) ? M.PLAIN : M.WOOD).cbox(x, y + 0.15, z, 1.1, h, 0.92);
}
/** Rows of pallets, drums and crates that fill a rectangle loosely. */
function goodsYard(mb, lod, r, w, d, dens = 0.6) {
  if (lod) return;
  const nx = clamp(Math.floor(w / 1.9), 1, coarse ? 14 : 20),
    nz = clamp(Math.floor(d / 1.8), 1, 4),
    px = w / nx,
    pz = d / nz;
  let k = 0;
  for (let i = 0; i < nx; i++) {
    if (i % 5 === 0) k = r.i(0, 3);
    for (let j = 0; j < nz; j++) {
      const on = r.chance(dens),
        x = -w / 2 + (i + 0.5) * px,
        z = -d / 2 + (j + 0.5) * pz,
        sd = new Rng(r.uint());
      if (!on) continue;
      if (k < 2) pallet(mb, sd, x, z);
      else if (k === 2) {
        const c = sd.pick([0x3f78b5, 0xc9543f, 0x4f9a78]);
        for (const a of [-0.32, 0.32])
          for (const b of [-0.32, 0.32]) {
            mb.use(c, M.METAL_PANEL).cyl(x + a, 0, z + b, 0.29, 0.88, 7);
          }
      } else {
        mb.use(0xb98a5e, M.WOOD).cbox(x, 0, z, 1.3, sd.f(0.8, 1.6), 1.2);
      }
    }
  }
}
/** Flood light mast of ports. */
function mast(mb, lod, x, z, h = 24) {
  if (lod > 1) return;
  mb.use(0xc9d2d8, M.PLAIN).cyl(x, 0, z, 0.32, h, lod ? 3 : 7, { r1: 0.15, cap: false });
  if (lod) {
    mb.use(PALE, M.PLAIN).cbox(x, h - 0.6, z, 2.2, 0.5, 2.2);
    return;
  }
  mb.use(CONC, M.CONCRETE).cbox(x, 0, z, 1.3, 0.6, 1.3);
  mb.use(YEL, M.PLAIN).cbox(x, 0.6, z, 0.8, 0.5, 0.8);
  mb.use(STEEL, M.PLAIN).cyl(x, h - 0.5, z, 1, 0.12, 8, { capBottom: true });
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU;
    K.at(mb, x + Math.cos(a) * 1.15, h - 0.45, z - Math.sin(a) * 1.15, a + PI / 2, () => {
      mb.use(DARK, M.PLAIN).cbox(0, 0, 0, 0.6, 0.45, 0.3, 'xXYzZ');
      mb.use(0xfff0cc, M.EMISSIVE, 120).quad(
        [0.26, -0.02, -0.12],
        [0.26, -0.02, 0.16],
        [-0.26, -0.02, 0.16],
        [-0.26, -0.02, -0.12],
      );
    });
  }
}
const masts = (s, q, n = clamp(Math.round(wx(q) / 55), 1, 4), h = 24) => {
  for (let i = 0; i < n; i++) {
    const x = lerp(q.x0, q.x1, (i + 0.5) / n),
      z = mz(q),
      hh = h * s.r.f(0.9, 1.1);
    s.part((mb, lod) => mast(mb, lod, x, z, hh));
  }
};
const wheels = (mb, x, zs, r = 0.75, w = 0.6) => {
  mb.use(TYRE, M.PLAIN);
  for (const z of zs) {
    mb.push()
      .translate(x + w / 2, r, z)
      .rotateZ(PI / 2);
    mb.cyl(0, 0, 0, r, w, 9, { capBottom: true });
    mb.pop();
  }
};
/** One container with its long side along x, base centre at x, y, z. */
function box(mb, x, y, z, L, hex, faces = 'fbrlt') {
  const q = rect(x - L / 2, z - CW / 2, x + L / 2, z + CW / 2);
  for (const k of faces)
    if (k !== 't') wall(mb, q, k, y, y + CH, M.CONTAINER, hex, k === 'f' || k === 'b' ? L : CW, CH);
  if (faces.includes('t'))
    mb.use(mixHex(hex, WHITE, 0.16), M.CORRUGATED).box(q.x0, y + CH, q.z0, q.x1, y + CH, q.z1, 'Y');
}
/** Container chassis, long side along x (front at +x), loaded or empty. */
function chassis(mb, lod, x, z, L, hex) {
  if (lod > 1) return;
  const h = 1.15;
  if (!lod) {
    mb.use(0x6f8396, M.PLAIN);
    for (const e of [-0.5, 0.5]) mb.box(x - L / 2, h - 0.35, z + e - 0.09, x + L / 2, h - 0.02, z + e + 0.09, 'xXyYzZ');
    for (const e of [-0.46, -0.1, 0.46])
      mb.box(x + e * L - 0.12, h - 0.3, z - 1.2, x + e * L + 0.12, h - 0.045, z + 1.2, 'xXyYzZ');
    mb.box(x + L * 0.3, 0, z - 0.75, x + L * 0.3 + 0.16, h - 0.35, z - 0.62);
    mb.box(x + L * 0.3, 0, z + 0.62, x + L * 0.3 + 0.16, h - 0.35, z + 0.75);
    K.at(mb, x, 0, z, PI / 2, () => {
      for (const e of [-0.95, 0.95]) wheels(mb, e, [-L * 0.4, -L * 0.4 + 1.3], 0.5, 0.3);
    });
  }
  if (hex) box(mb, x, h, z, L, hex, 'fbrlt');
}
/**
 * Block of containers: nx bays of length L along x, nz rows along z, from corner (x0, z0), heights hf[i][j]. pal: colours; lines like to stand together.
 */
function stacks(mb, lod, r, x0, z0, nx, nz, L, hf, pal = BOX) {
  const col = [];
  let last = r.pick(pal);
  for (let i = 0; i < nx; i++)
    for (let j = 0; j < nz; j++)
      for (let k = 0; k < 7; k++) {
        if (r.chance(0.62)) last = r.pick(pal);
        col.push(last);
      }
  const C = (i, j, k) => col[(i * nz + j) * 7 + k],
    h = (i, j) => (i < 0 || j < 0 || i >= nx || j >= nz ? 0 : hf[i][j]);
  if (lod > 1) {
    let sum = 0;
    for (const a of hf) for (const b of a) sum += b;
    const t = Math.max(1, Math.round(sum / (nx * nz))) * CH,
      q = rect(x0, z0, x0 + nx * L, z0 + nz * CW);
    if (!sum) return;
    for (const k of 'fbrl') wall(mb, q, k, 0, t, M.CONTAINER, C(0, 0, 0), k === 'f' || k === 'b' ? L : CW, CH);
    const m = clamp(Math.round(nx / 3), 1, 3);
    for (let i = 0; i < m; i++)
      mb.use(mixHex(C(Math.floor(((i + 0.5) * nx) / m), nz >> 1, 1), 0xb5bcc6, 0.45), M.CORRUGATED).box(
        lerp(q.x0, q.x1, i / m),
        t,
        q.z0,
        lerp(q.x0, q.x1, (i + 1) / m),
        t,
        q.z1,
        'Y',
      );
    return;
  }
  if (lod) {
    // one body per bay
    const H = hf.map((a) => Math.round(a.reduce((u, v) => u + v, 0) / nz));
    for (let i = 0; i < nx; i++) {
      const t = H[i],
        q = rect(x0 + i * L, z0, x0 + (i + 1) * L, z0 + nz * CW);
      if (!t) continue;
      for (const k of 'fb') wall(mb, q, k, 0, t * CH, M.CONTAINER, C(i, k === 'f' ? nz - 1 : 0, 0), L, CH);
      const g = Math.min(2, nz);
      for (let j = 0; j < g; j++)
        mb.use(mixHex(C(i, Math.floor(((j + 0.5) * nz) / g), t - 1), WHITE, 0.16), M.CORRUGATED).box(
          q.x0,
          t * CH,
          lerp(q.z0, q.z1, j / g),
          q.x1,
          t * CH,
          lerp(q.z0, q.z1, (j + 1) / g),
          'Y',
        );
      for (const [k, o] of [
        ['l', H[i - 1] || 0],
        ['r', H[i + 1] || 0],
      ])
        if (o < t) wall(mb, q, k, o * CH, t * CH, M.CONTAINER, C(i, 0, 0), CW, CH);
    }
    return;
  }
  for (let i = 0; i < nx; i++)
    for (let j = 0; j < nz; j++) {
      const n = h(i, j),
        x = x0 + (i + 0.5) * L,
        z = z0 + (j + 0.5) * CW;
      for (let k = 0; k < n; k++) {
        let f = '';
        if (h(i, j + 1) <= k) f += 'f';
        if (h(i, j - 1) <= k) f += 'b';
        if (h(i + 1, j) <= k) f += 'r';
        if (h(i - 1, j) <= k) f += 'l';
        if (k === n - 1) f += 't';
        if (f) box(mb, x, k * CH, z, L, C(i, j, k), f);
      }
    }
}
/** Heights of a block: `top` boxes at most, full 0..1, holes = share of empty bays. */
function heights(r, nx, nz, top, full = 0.75, holes = 0.06) {
  return Array.from({ length: nx }, () => {
    const m = r.chance(holes) ? 0 : clamp(Math.round(top * r.f(full - 0.3, full + 0.35)), 1, top);
    return Array.from({ length: nz }, () => clamp(m - (r.chance(0.35) ? r.i(1, 2) : 0), 0, top));
  });
}
/** Rubber tyred gantry crane: legs at z0 and z1, girders along z at height h. */
function rtg(mb, lod, r, x, z0, z1, h, hex) {
  const a = 3.6,
    t = r.f(0.25, 0.75),
    tz = lerp(z0 + 2, z1 - 2, t),
    load = r.chance(0.7),
    c = r.pick(BOX),
    ly = h > 14.5 ? r.f(4 * CH + 0.25, h - CH - 1) : r.f(0.35, 0.62) * h;
  mb.use(hex, M.PLAIN);
  if (lod > 1) {
    mb.box(x - 1.6, h, z0 - 0.6, x + 1.6, h + 1.5, z1 + 0.6, 'xXyYzZ');
    for (const z of [z0, z1]) mb.box(x - a, 0, z - 0.3, x + a, h, z + 0.3, 'zZ');
    return;
  }
  for (const z of [z0, z1]) {
    for (const e of [-1, 1]) {
      if (lod) mb.cbox(x + e * a, 0.9, z, 0.7, h - 0.9, 0.6, 'xXzZ');
      else {
        K.beam(mb, [x + e * a, 1.7, z], [x + e * 1.5, h + 0.2, z], 0.55, 0.7, false);
        K.beam(mb, [x + e * a * 0.8, h * 0.4, z], [x - e * a * 0.34, h * 0.82, z + e * 0.02], 0.18, 0.18, false);
      }
    }
    mb.use(hex, M.PLAIN).cbox(x, 1.2, z, a * 2 + 2.4, 0.7, 0.7, 'xXyYzZ');
    if (!lod)
      K.at(mb, x, 0, z, PI / 2, () => {
        wheels(mb, 0, [-a - 0.5, -a + 1.1, a - 1.1, a + 0.5], 0.78, 0.6);
      });
    mb.use(hex, M.PLAIN);
  }
  for (const e of [-1.5, 1.5]) mb.box(x + e - 0.35, h, z0 - 1.6, x + e + 0.35, h + 1.5, z1 + 1.6, 'xXyYzZ');
  mb.use(PALE, M.METAL_PANEL).cbox(x, h + 1.5, tz, 4.4, 1.7, 3.2, 'xXyYzZ');
  if (lod) {
    if (load) box(mb, x, ly, tz, L40, c);
    return;
  }
  for (const z of [z0 - 1.5, z1 + 1.5])
    mb.use(hex, M.PLAIN).box(x - 1.15, h + 0.3, z - 0.3, x + 1.15, h + 1.2, z + 0.3, 'yYzZ');
  mb.use(0xb9c4cc, M.METAL_PANEL).cbox(x + 2.9, 1.9, z1 + 0.05, 2.2, 2.3, 1.5, 'xXyYzZ'); // engine house
  mb.use(0x9fd0e8, M.GLASS).cbox(x - 1.2, h - 2.3, tz + 2.6, 1.5, 2.1, 1.7, 'xXyYzZ');
  mb.use(PALE, M.PLAIN).cbox(x - 1.2, h - 0.2, tz + 2.6, 1.9, 0.2, 2, 'xXyYzZ');
  const y = load ? ly + CH + 0.35 : h * 0.72;
  mb.use(DARK, M.PLAIN);
  for (const u of [-1.2, 1.2])
    for (const v of [-0.66, 0.66]) mb.cbox(x + u, y + 0.3, tz + v, 0.07, h + 1.5 - y - 0.3, 0.07, 'xXzZ');
  mb.use(YEL, M.PLAIN).cbox(x, y - 0.12, tz, 3, 0.45, 1.7, 'xXyYzZ');
  for (const v of [-0.8, 0.8]) mb.cbox(x, y - 0.32, tz + v, 12, 0.2, 0.3, 'xXyYzZ');
  if (load) box(mb, x, ly, tz, L40, c);
  K.at(mb, x - a, 0, z1 + 0.42, 0, () => K.ladder(mb, 0, 1.9, h * 0.6, 0, {}, 0));
}
/** Reach stacker (front +z) with a container held across. */
function reach(mb, lod, r, hex, load = true) {
  const c = r.pick(BOX),
    up = r.f(1.6, 4.6);
  if (lod > 1) return;
  mb.use(hex, M.PLAIN).box(-1.5, 0.95, -4, 1.5, 1.75, 2.8, 'xXyYzZ');
  mb.box(-1.6, 0.7, -5, 1.6, 2.4, -4, 'xXyYzZ');
  K.beam(mb, [0, 3.3, -3.6], [0, up + 3.4, 4.4], 0.8, 0.9);
  if (load) box(mb, 0, up, 5.6, L40, c);
  else mb.use(YEL, M.PLAIN).cbox(0, up + 2.5, 5.6, 11.8, 0.4, 1.4, 'xXyYzZ');
  if (lod) return;
  mb.use(DARK, M.PLAIN).box(-0.55, 1.75, -3.9, 0.55, 3.2, -3.2, 'xXzZ');
  for (const e of [-1, 1])
    K.beam(
      mb.use(0xc9d2d8, M.PLAIN),
      [e * 0.55, 1.9, 0.8],
      [e * 0.5, lerp(3.3, up + 3.4, 0.62), 1.35],
      0.24,
      0.24,
      false,
    );
  mb.use(YEL, M.PLAIN);
  if (load) for (const e of [-0.9, 0.9]) mb.cbox(0, up + CH + 0.12, 5.6 + e, 11.8, 0.25, 0.3, 'xXyYzZ');
  mb.cbox(0, up + CH + 0.37, 5.2, 2, 0.5, 2, 'xXyYzZ');
  mb.use(0x9fd0e8, M.GLASS).box(-0.95, 1.77, -2.7, 0.95, 3.1, -0.9, 'xXzZ');
  mb.use(PALE, M.PLAIN).box(-1.05, 3.1, -2.8, 1.05, 3.25, -0.8, 'xXyYzZ');
  for (const e of [-1, 1]) {
    wheels(mb, e * 1.75, [2.1], 0.9, 0.95);
    wheels(mb, e * 1.35, [-3.2], 0.8, 0.6);
  }
}
/** Straddle carrier over one row (row along z), carrying a box or not. */
function straddle(mb, lod, r, hex) {
  if (lod > 1) return;
  const h = 9.6,
    w = 2.05,
    l = 4.4,
    c = r.pick(BOX),
    load = r.chance(0.6),
    y = r.f(5.4, 6.4);
  mb.use(hex, M.PLAIN);
  for (const e of [-1, 1]) {
    mb.box(e * w - 0.32, 0.9, -l - 0.5, e * w + 0.32, 1.7, l + 0.5, 'xXyYzZ');
    for (const z of [-l, l]) mb.box(e * w - 0.25, 1.7, z - 0.4, e * w + 0.25, h, z + 0.4, 'xXzZ');
    mb.box(e * w - 0.35, h, -l - 0.6, e * w + 0.35, h + 0.8, l + 0.6, 'xXyYzZ');
    if (!lod) wheels(mb, e * w, [-l + 0.3, -1.6, 1.6, l - 0.3], 0.75, 0.55);
  }
  mb.use(PALE, M.METAL_PANEL).box(-1.5, h + 0.1, -2, 1.5, h + 1.8, 2.4, 'xXyYzZ');
  if (load) K.at(mb, 0, 0, 0, PI / 2, () => box(mb, 0, y, 0, L40 * 0.62, c));
  if (lod) return;
  mb.use(0x9fd0e8, M.GLASS).box(-0.8, h - 1.5, l + 0.6, 0.8, h + 0.6, l + 1.9, 'xXzZ');
  mb.use(PALE).box(-0.95, h + 0.6, l + 0.6, 0.95, h + 0.8, l + 2, 'xXyYzZ');
  mb.box(-0.95, h - 1.62, l + 0.6, 0.95, h - 1.5, l + 2, 'xXyYzZ');
  mb.use(YEL, M.PLAIN).box(-1.1, y + CH + 0.1, -3.6, 1.1, y + CH + 0.4, 3.6, 'xXyYzZ');
  mb.use(DARK, M.PLAIN);
  for (const a of [-0.8, 0.8])
    for (const b of [-1.4, 1.4]) mb.cbox(a, y + CH + 0.4, b, 0.07, h + 0.1 - y - CH - 0.4, 0.07, 'xXzZ');
}
/** Heap of bulk goods, ridge along x. */
function heap(mb, lod, seed, x, z, rx, rz, h, hex, mat = M.SOIL) {
  const m = lod ? 1 : clamp(Math.round((rx / rz) * 1.5), 1, 4);
  if (m > 1) {
    const q = new Rng(seed),
      a = Math.max(rz, rx * 0.5),
      g = ((rx - a) * 2) / (m - 1);
    for (let i = 0; i < m; i++)
      cone(
        mb,
        0,
        q.uint(),
        x - rx + a + i * g,
        z + q.f(-0.04, 0.04) * rz,
        a * (i % (m - 1) ? 0.98 : 1),
        rz * q.f(0.86, 0.95),
        h * q.f(0.78, 1.04),
        hex,
        mat,
      );
    return;
  }
  cone(mb, lod, seed, x, z, rx, rz, h, hex, mat);
}
function cone(mb, lod, seed, x, z, rx, rz, h, hex, mat) {
  const r = new Rng(seed),
    n = lod > 1 ? 6 : lod ? 9 : 16,
    ring = (k, y, j) =>
      Array.from({ length: n }, (_, i) => {
        const a = (i / n) * TAU,
          o = 1 + r.f(-j, j),
          e = Math.max(0, rx - rz) * (1 - k);
        return [
          x +
            Math.cos(a) * (rx - e) * k * o +
            Math.sign(Math.cos(a)) * e * Math.min(1, Math.abs(Math.cos(a)) * 3) * (k < 0.05 ? 0.8 : 0.98),
          y * (k < 0.9 ? 1 + r.f(-0.06, 0.06) : 1),
          z - Math.sin(a) * rz * k * o,
        ];
      }),
    R =
      lod > 1
        ? [ring(1, 0, 0), ring(0.3, h * 0.86, 0)]
        : [ring(1, 0, 0.03), ring(0.52, h * 0.58, 0.05), ring(0.07, h, 0)],
    t = R.length - 1;
  mb.use(hex, mat);
  for (let k = 0; k < t; k++)
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      mb.quad(R[k][i], R[k][j], R[k + 1][j], R[k + 1][i]);
    }
  for (let i = 1; i < n - 1; i++) mb.tri(R[t][0], R[t][i], R[t][i + 1]);
}
/** Enclosed belt conveyor from a to b on trestles. */
function belt(mb, lod, a, b, { w = 2, h = 2.1, hex = 0xc7d8e4, legs = true, y0 = 0 } = {}) {
  const L = Math.hypot(b[0] - a[0], b[2] - a[2]),
    n = legs ? clamp(Math.floor(L / 13), 0, lod ? 3 : 8) : 0;
  mb.use(hex, lod > 1 ? M.PLAIN : M.CORRUGATED);
  K.beam(mb, a, b, w, h);
  if (lod > 1) return;
  const dx = (b[0] - a[0]) / (L || 1),
    dy = (b[2] - a[2]) / (L || 1);
  if (!lod && L > 1) {
    const u = [-dy, dx];
    mb.use(0xb5d8f2, M.GLASS);
    const p = (t, v) => [
        lerp(a[0], b[0], t) + u[0] * (w / 2 + 0.03),
        lerp(a[1], b[1], t) + v,
        lerp(a[2], b[2], t) + u[1] * (w / 2 + 0.03),
      ],
      m = clamp(Math.round(L / 5), 1, 9);
    for (let i = 0; i < m; i++) {
      const s = (i + 0.25) / m,
        t = (i + 0.75) / m;
      mb.quad(p(t, -0.1), p(s, -0.1), p(s, 0.5), p(t, 0.5));
    }
  }
  mb.use(STEEL, M.PLAIN);
  for (let i = 0; i < n; i++) {
    const t = (i + 0.6) / (n + 0.2),
      x = lerp(a[0], b[0], t),
      y = lerp(a[1], b[1], t) - h / 2 + 0.1,
      z = lerp(a[2], b[2], t);
    if (y < y0 + 1.6) continue;
    for (const e of [-1, 1])
      K.beam(
        mb,
        [x - dy * e * (w * 0.5 + y * 0.04), y0, z + dx * e * (w * 0.5 + y * 0.04)],
        [x - dy * e * w * 0.42, y, z + dx * e * w * 0.42],
        0.3,
        0.3,
        false,
      );
    if (!lod && y > 6)
      for (let k = 1; k < y / 5; k++) {
        const yy = y0 + k * 5 - 1;
        K.beam(
          mb,
          [x - dy * w * 0.5, yy, z + dx * w * 0.5],
          [x + dy * w * 0.5, yy, z - dx * w * 0.5],
          0.16,
          0.16,
          false,
        );
      }
  }
}
/** Upright tank with a stair round it. */
function tank(
  mb,
  lod,
  x,
  z,
  R,
  h,
  { hex = 0xf1f3f2, roof = 'cone', stripe, no = 0, few = true, seg, drop = 0, y = 0 } = {},
) {
  const n = lod > 1 ? 5 : lod ? 7 : (seg ?? clamp(Math.round(R * 2.6), 14, 30)),
    rr = roof === 'dome' ? R * 0.32 : R * 0.14,
    y0 = lod > 1 ? -drop : y;
  mb.use(hex, M.METAL_PANEL).cyl(x, y0, z, R, y + h - y0, n, { cap: lod > 1 || (roof === 'float' && lod > 0) });
  if (roof === 'float') {
    if (!lod) {
      mb.use(mixHex(hex, 0x9fb4c4, 0.35), M.METAL_PANEL).cyl(x, y + h - 1.8, z, R - 0.12, 0.05, n);
      const P = (a, q, v) => [x + Math.cos(a) * q, v, z - Math.sin(a) * q];
      mb.use(mixHex(hex, DARK, 0.25), M.PLAIN);
      for (let i = 0; i < n; i++) {
        const a = (i / n) * TAU,
          b = ((i + 1) / n) * TAU;
        mb.quad(P(b, R - 0.1, y + h - 1.8), P(a, R - 0.1, y + h - 1.8), P(a, R - 0.1, y + h), P(b, R - 0.1, y + h));
        mb.quad(P(a, R, y + h), P(b, R, y + h), P(b, R - 0.1, y + h), P(a, R - 0.1, y + h));
      }
    }
  } else if (lod > 1) return;
  else if (roof === 'dome')
    mb.use(mixHex(hex, WHITE, 0.4), M.METAL_PANEL).sphere(x, y + h, z, R, n, lod ? 2 : 4, { half: true, sy: 0.32 });
  else mb.use(mixHex(hex, WHITE, 0.4), M.METAL_PANEL).cyl(x, y + h, z, R, rr, n, { r1: 0.3 });
  if (lod > 1) return;
  if (no && !lod && R > 5) {
    const g = clamp(h * 0.2, 1.4, 2.6);
    number(mb, no, x - g * 0.36 * String(no).length, y + h * 0.45, z + R + 0.06, g, stripe || STEEL);
  }
  if (stripe && (!lod || few))
    mb.use(stripe, M.PLAIN).cyl(x, y + h * 0.72, z, R + (lod ? 0.12 : 0.04), Math.min(1.4, h * 0.12), n, {
      cap: false,
    });
  if (lod) return;
  mb.use(mixHex(hex, STEEL, 0.4), M.PLAIN);
  K.at(mb, x, 0, z, 0, () => {
    const N = coarse ? 11 : 16,
      a0 = -2.7,
      a1 = a0 + Math.min(3.4, (h * 1.5) / R),
      P = (a, q) => [Math.cos(a) * q, -Math.sin(a) * q];
    for (let i = 0; i < N; i++) {
      const a = lerp(a0, a1, i / N),
        b = lerp(a0, a1, (i + 0.94) / N),
        v = y + 0.3 + ((h - 0.36) * (i + 1)) / N,
        A = P(a, R),
        B = P(b, R),
        C = P(b, R + 0.8),
        D = P(a, R + 0.8);
      mb.quad([A[0], v, A[1]], [D[0], v, D[1]], [C[0], v, C[1]], [B[0], v, B[1]]);
      mb.quad([B[0], v - 0.05, B[1]], [C[0], v - 0.05, C[1]], [D[0], v - 0.05, D[1]], [A[0], v - 0.05, A[1]]);
      K.sheet(
        mb,
        [
          [C[0], C[1]],
          [D[0], D[1]],
        ],
        v + 0.9,
        v + 0.98,
      );
      mb.cyl(D[0] * 0.995, v - 0.02, D[1] * 0.995, 0.025, 0.95, 3, { cap: false });
    }
    if (roof !== 'float')
      K.sheet(
        mb,
        Array.from({ length: 14 }, (_, i) => {
          const a = -(i / 14) * TAU;
          return [Math.cos(a) * (R - 0.12), -Math.sin(a) * (R - 0.12)];
        }),
        y + h + 0.92,
        y + h + 1,
        true,
      );
    for (let i = 0; i < (coarse ? 0 : 14); i++) {
      const a = (i / 14) * TAU;
      mb.cyl(Math.cos(a) * (R - 0.12), y + h, Math.sin(a) * (R - 0.12), 0.025, 0.95, 3, { cap: false });
    }
  });
}
/** Yellow hatched area with border. */
function hatch(mb, x0, z0, x1, z1, hex = YEL) {
  const t = 0.14,
    y = MARK;
  mb.use(hex, M.PLAIN).box(x0, y, z0, x1, y, z0 + t, 'Y');
  mb.box(x0, y, z1 - t, x1, y, z1, 'Y');
  mb.box(x0, y, z0 + t, x0 + t, y, z1 - t, 'Y');
  mb.box(x1 - t, y, z0 + t, x1, y, z1 - t, 'Y');
  const n = clamp(Math.round((x1 - x0) / 1.6), 2, 14),
    g = (x1 - x0 - 0.8) / n;
  for (let i = 0; i < n; i++) {
    const a = x0 + 0.4 + i * g,
      k = Math.min(g * 0.6, 0.9);
    mb.quad([a, y, z1 - 0.35], [a + 0.18, y, z1 - 0.35], [a + 0.18 + k, y, z0 + 0.35], [a + k, y, z0 + 0.35]);
  }
}
/** Dashed centre line and arrows along x in the frame of a lane. */
function laneMarks(mb, lod, w, d) {
  if (lod) return;
  mb.use(LINE, M.PLAIN);
  if (d > 6) for (let x = -w / 2 + 2; x < w / 2 - 5; x += 8) mb.box(x, MARK, -0.07, x + 4, MARK, 0.07, 'Y');
  for (let x = -w / 2 + 10; x < w / 2 - 8; x += 30)
    for (const [z, S] of d > 6
      ? [
          [-d / 4, 1],
          [d / 4, -1],
        ]
      : [[0, 1]]) {
      mb.box(x - 1.4, MARK, z - 0.09, x + 1.4, MARK, z + 0.09, 'Y');
      const e = x + S * 1.4,
        P = [
          [e, MARK, z + 0.4],
          [e + S * 1.3, MARK, z],
          [e, MARK, z - 0.4],
        ];
      mb.tri(...(S > 0 ? P : P.reverse()));
    }
}
/** Trucks side by side in marked bays, backs at the back of the frame. */
function truckRow(mb, lod, r, w, d, { ids, fill = 0.65, pitch = 3.6, lines = true, flip = 0.3 } = {}) {
  const T = ids.filter((i) => TR[i] <= d - 0.4),
    n = Math.floor(w / pitch + 0.01),
    g = w / Math.max(1, n);
  if (!n) return;
  for (let i = 0; i < n; i++) {
    const on = r.chance(fill),
      id = T.length ? r.pick(T) : 0,
      t = r.i(1, 999),
      j = r.f(0.1, 0.4),
      o = r.chance(flip);
    if (on && id) K.prop(mb, id, -w / 2 + (i + 0.5) * g, 0, -d / 2 + j + TR[id] / 2, o ? PI : 0, 1, t);
  }
  if (lod || !lines) return;
  mb.use(LINE, M.PLAIN);
  for (let i = 0; i <= n; i++) {
    const x = clamp(-w / 2 + i * g, -w / 2 + 0.07, w / 2 - 0.07);
    mb.box(x - 0.07, MARK, -d / 2 + 0.05, x + 0.07, MARK, d / 2 - 0.05, 'Y');
  }
}
/** Canopy slab on two rows of posts, lamps below. */
function canopy(mb, lod, w, d, y, { hex = WHITE, acc = 0xe5522f, th = 0.6, posts = true, roof = 0xc3ccd2 } = {}) {
  mb.use(hex, M.METAL_PANEL).box(-w / 2, y, -d / 2, w / 2, y + th * 0.55, d / 2, lod > 1 ? 'xXzZ' : 'xXyzZ');
  mb.use(acc, M.PLAIN).box(-w / 2, y + th * 0.55, -d / 2, w / 2, y + th, d / 2, 'xXzZ');
  mb.use(roof, M.ROOF_FLAT).box(-w / 2, y + th, -d / 2, w / 2, y + th, d / 2, 'Y');
  if (lod > 1) {
    if (!posts) mb.use(PALE, M.PLAIN).cbox(0, 0, 0, w * 0.8, y, 0.5, 'xXzZ');
    return;
  }
  const n = Math.max(2, Math.round(w / 8) + 1),
    m = d > 9 ? 2 : 1;
  mb.use(PALE, M.PLAIN);
  if (posts)
    for (let i = 0; i < n; i++)
      for (let j = 0; j < m; j++)
        mb.cbox(
          lerp(-w / 2 + 1, w / 2 - 1, i / (n - 1)),
          0,
          m > 1 ? (j ? 1 : -1) * (d / 2 - 1.4) : 0,
          0.35,
          y,
          0.35,
          'xXzZ',
        );
  if (lod) return;
  mb.use(0xfff0cc, M.EMISSIVE, 120);
  for (let i = 0; i < n - 1; i++)
    for (const z of d > 5 ? [-d / 4, d / 4] : [d / 4])
      mb.box(
        lerp(-w / 2 + 1, w / 2 - 1, (i + 0.5) / (n - 1)) - 0.6,
        y - 0.03,
        z - 0.15,
        lerp(-w / 2 + 1, w / 2 - 1, (i + 0.5) / (n - 1)) + 0.6,
        y - 0.03,
        z + 0.15,
        'y',
      );
}
/** Little crowd of working props in a rectangle: fork lifts and people. */
const workers = (s, q, n = 2) =>
  s.part((mb, lod, r) => {
    for (let i = 0; i < n; i++) {
      const x = lerp(q.x0 + 1.5, q.x1 - 1.5, (i + r.f(0.2, 0.8)) / n),
        z = r.f(q.z0 + 1.6, Math.max(q.z0 + 1.7, q.z1 - 1.6)),
        a = r.f(0, TAU),
        k = r.chance(0.55),
        t = r.i(1, 99);
      if (k) K.prop(mb, 'forklift', x, 0, z, a, 1, t);
      else if (!lod) K.prop(mb, 'person_worker', x, 0, z, a, 1, t);
    }
  });

// ================================================================================================ plans: warehouses
const pickSkin = (s, H) =>
  s.r.pick(H > 9 ? ['panel', 'cap', 'cap', 'two', 'strip', 'metal'] : ['metal', 'strip', 'two', 'panel', 'conc']);
/** Long warehouses: one along the back, two facing each other, or split into bays of different height. */
function planLong(s) {
  const { r } = s,
    L = lay(s),
    D = dz(L.main),
    two = D > 74 && r.chance(0.75),
    style = r.pick(['seal', 'deck']),
    ids = r.pick([
      ['truck_box', 'truck_wing', 'truck_trailer'],
      ['truck_container', 'truck_wing', 'truck_trailer'],
      ['truck_box', 'truck_fridge', 'truck_wing'],
    ]);
  let num = r.i(1, 9);
  frontage(s, L);
  const shed = (q, face, apron, H, sk, rf) => {
    const cols = wx(q) > 95 && r.chance(0.6) ? parts(q, 'x', 2, 0) : [q];
    cols.forEach((c, i) => {
      const h = H + (i ? 1.4 : 0),
        away = i === 0 ? 'l' : 'r';
      vol(s, c, {
        H: h,
        skin: sk,
        roof: { ...rf },
        on: {
          [face]: [
            ['docks', { style, apron, ids, num: 1 + i * 20 }],
            ['number', { n: num++ }],
            ['sign'],
            ['stripes', { n: 1 }],
            ['lamps'],
          ],
          [away]: [['gates', { n: 1 }], ['sign', { at: 0.5 }], ['life']],
          ...(cols.length < 2 ? { [OPP[away]]: [['number', { n: num }], ['life']] } : {}),
          [OPP[face]]: [['life'], ['windows', { y: 2.9, n: 4 }]],
        },
      });
    });
  };
  const roof = () => {
    const k = r.weighted(['span', 'flat', 'barrel'], [3, 2, 0.8]);
    return k === 'span'
      ? {
          kind: k,
          axis: 'x',
          n: r.i(1, 3),
          rise: r.f(1.4, 2.6),
          lights: r.pick([0, 6, 10]),
          vents: r.i(0, 5),
          solar: s.int * 0.5,
        }
      : k === 'flat'
        ? {
            kind: k,
            gear: r.pick([['solar'], ['solar', 'plant'], ['sky', 'solar'], ['sky', 'plant']]),
            h: r.f(0.9, 1.6),
          }
        : { kind: k, axis: 'x', rise: r.f(2.5, 4) };
  };
  const H = Math.max(6.4, s.fl * s.fh + r.f(-0.6, 1.2)),
    sk = pickSkin(s, H),
    rf = roof();
  let m = L.main;
  if (two) {
    const yard = clamp(D * 0.34, 25, 36),
      t = (D - yard) / 2,
      k = r.f(0.88, 1.12),
      [a, rest] = cut(m, 'b', t * k);
    let b = { ...rest, z0: rest.z0 + yard };
    b = cut(b, L.near, wx(L.gate) + 1.2)[1];
    shed(a, 'f', yard / 2 + 2, H, sk, rf);
    shed(b, 'b', yard / 2 + 2, H + r.f(-1, 1), r.chance(0.6) ? sk : pickSkin(s, H), r.chance(0.6) ? rf : roof());
    const y = { ...m, z0: a.z1, z1: a.z1 + yard };
    s.put({ ...y, z0: mz(y) - 3.4, z1: mz(y) + 3.4 }, 'b', (mb, lod, q, w, d) => laneMarks(mb, lod, w, d));
  } else {
    const ap = clamp(D * 0.42, Math.min(11, D * 0.45), 27),
      rest = cut(m, 'f', ap)[1];
    let h = rest;
    if (wx(m) > 60 && r.chance(0.6)) {
      let of;
      [of, h] = cut(rest, L.away, clamp(wx(m) * 0.13, 7, 13));
      office(
        s,
        { ...of, z0: of.z1 - Math.min(dz(of), r.f(9, 14)), z1: of.z1 + r.f(0.8, 2.4) },
        Math.min(4, Math.max(2, Math.floor(H / 3.5))),
        { blind: OPP[L.away] },
      );
      const g = { ...of, z1: of.z1 - Math.min(dz(of), 14) - 1 };
      if (dz(g) > 4)
        s.put({ ...g, x0: g.x0 + 0.3, x1: g.x1 - 0.8 }, 'b', (mb, lod, q, w, d) =>
          goodsYard(mb, lod, q, w, Math.min(d, 8), 0.7),
        );
    }
    shed(h, 'f', ap, H, sk, rf);
    const a = { ...m, z0: h.z1 + Math.max(0, ap - 6) };
    if (ap > 18) {
      s.put({ ...a, z0: a.z1 - 6 }, 'b', (mb, lod, q, w, d) => laneMarks(mb, lod, w, d));
    }
  }
}
/** Row of old transit sheds, gables to the street, lanes between them. */
function planSheds(s) {
  const { r } = s,
    L = lay(s, { strip: 4 }),
    m = L.main;
  s.kind = s.old ? 'concrete' : 'asphalt';
  frontage(s, L, { cars: false });
  const side = cut(m, L.near, wx(L.gate)),
    W = wx(side[1]),
    n = clamp(Math.round(W / r.f(19, 26)), 1, 7),
    gap = n > 1 ? r.f(4.4, 7) : 0,
    ap = clamp(dz(m) * 0.2, 4.5, 14),
    Q = parts(cut(side[1], 'f', ap)[1], 'x', n, gap),
    kind = r.pick(['span', 'span', 'barrel']),
    brick = r.chance(0.25),
    H = clamp(s.fl * s.fh * 0.8, 5.2, 9),
    rise = r.f(2.4, 4),
    cols = [s.wall, mixHex(s.wall, s.acc, 0.25), K.vary(r, r.pick(WALL), 0.04)],
    mixd = r.chance(0.5),
    first = r.i(1, 40);
  s.brick = r.pick(BRICK);
  Q.forEach((q, i) => {
    const back = r.f(0, dz(q) * 0.12),
      c = { ...q, z0: q.z0 + back };
    s.wall = mixd ? cols[i % 3] : cols[0];
    const rf = mixd && r.chance(0.4) ? K.vary(r, r.pick(ROOF), 0.04) : s.roof;
    vol(s, c, {
      H: H * r.f(0.94, 1.06),
      skin: brick ? 'brick' : r.pick(['metal', 'metal', 'conc', 'two']),
      fh: 4.4,
      roof: { kind, axis: 'z', rise, hex: rf, vents: r.i(2, 6), lights: r.pick([0, 6]) },
      on: {
        f: [
          ['number', { n: first + i, at: 0.5, h: 1.5 }],
          ['gates', { n: wx(c) > 17 ? 2 : 1, w: 4.6 }],
          ['life', { n: 3 }],
        ],
        l: [['gates', { n: Math.max(1, Math.round(dz(c) / 20)), awn: true }], ['life']],
        r: [['gates', { n: Math.max(1, Math.round(dz(c) / 24)), awn: true }], ['life']],
        b: [['life']],
      },
    });
    if (i < n - 1 && gap > 5) {
      const g = { x0: q.x1 + 1.75, x1: q.x1 + gap - 1.75, z0: c.z0 + 1, z1: q.z1 - 3 };
      s.put({ ...g, z1: Math.min(g.z1, g.z0 + 14) }, 'l', (mb, lod, t, w, d) => goodsYard(mb, lod, t, w, d, 0.5));
    }
  });
  const yard = { x0: side[1].x0, x1: side[1].x1, z0: Q[0].z1 + 1, z1: m.z1 };
  if (dz(yard) > 7) {
    const p = parts(yard, 'x', 3, 2);
    s.put({ ...p[0], z0: p[0].z1 - 3.4 }, 'f', (mb, lod, t, w, d) => goodsYard(mb, lod, t, w, d, 0.7));
    workers(s, p[1], 3);
    s.part((mb, lod, t) => {
      K.prop(mb, t.pick(['truck_box', 'truck_wing']), mx(p[2]), 0, p[2].z1 - 1.6, PI / 2, 1, 7);
    });
  }
}
/** Compact multi-storey warehouse with docks at the foot; old ones are concrete godowns with cargo balconies. */
function planTower(s) {
  const { r } = s,
    L = lay(s, { strip: 5.4 }),
    god = r.chance(0.35 + (s.int < 0.4 ? 0.35 : 0)),
    m = L.main,
    ap = clamp(dz(m) * 0.32, 9, 19),
    body = cut(m, 'f', ap)[1],
    H = s.fl * s.fh + 0.6,
    side = r.chance(0.5) ? L.away : L.near,
    narrow = wx(body) > 60 && r.chance(0.5);
  let q = body,
    ow = clamp(wx(body) * 0.18, 6, 13);
  frontage(s, L);
  let of;
  [of, q] = cut(body, side, ow);
  if (narrow) q = cut(q, OPP[side], 8)[1];
  const core = { ...of, z0: of.z1 - clamp(dz(of) * r.f(0.3, 0.6), 8, 22), z1: of.z1 + r.f(0.6, 1.8) },
    sg = r.chance(0.5);
  vol(s, q, {
    H,
    skin: god ? 'godown' : r.pick(['slot', 'slot', 'cap']),
    fh: s.fh,
    roof: { kind: 'flat', h: r.f(1, 2), gear: r.pick([['solar', 'plant'], ['solar'], ['plant', 'sky']]) },
    on: {
      f: [
        ['docks', { apron: ap, style: god ? 'deck' : 'seal', fill: 0.6 }],
        ['sign', { w: Math.min(13, wx(q) * 0.34) }],
        [(f, t) => (god ? cargo(f, t, s) : bandsOn(f, t, s, sg))],
      ],
      b: [['gates', { n: 1 }], ['life']],
      l: [['number', { h: Math.min(4.5, H * 0.2) }], ['life'], ...(god ? [] : [['stripes', { n: 1 }]])],
      r: [['number', { h: Math.min(4.5, H * 0.2) }], ['life'], ...(god ? [] : [['stripes', { n: 1 }]])],
    },
  });
  const oh = Math.max(2, Math.round((H + r.f(0.8, 3)) / 3.6));
  office(s, core, oh, {
    fh: 3.6,
    skin: god
      ? 'tiles'
      : r.pick([
          [
            [0, 0.4, M.STONE, 0xd3d8da],
            [0.4, oh * 3.6 + 0.4, M.CURTAIN_GRID, 0xb5d8f2, 3, 3.6],
          ],
          'office',
          'office',
        ]),
    blind: OPP[side],
    names: r.chance(0.4) ? NAME.logi : null,
  });
  const g = { ...of, z1: core.z0 - 1.2 };
  if (dz(g) > 5)
    s.put({ ...g, z0: g.z1 - Math.min(dz(g), 9) }, 'f', (mb, lod, t, w, d) => {
      if (lod) return;
      K.at(mb, 0, 0, -d / 2 + 0.6, 0, () => K.bikeShed(mb, -w / 2 + 0.6, Math.min(w / 2 - 0.6, 3), 0, 0, {}, t, 0));
    });
  if (narrow) {
    const g2 = cut(body, OPP[side], 8)[0];
    s.put({ ...g2, z1: g2.z1 - 1 }, 'b', (mb, lod, t, w, d) => {
      if (d > 16) truckRow(mb, lod, t, 7.2, 9, { ids: ['truck_box', 'truck_kei', 'truck_flatbed'], lines: true });
    });
  }
}
/** Loading balconies with hoist beams above each other. */
function cargo(f, r, s) {
  const { mb, lod } = f,
    n = Math.max(1, Math.round(f.L / 22)),
    hx = r.pick([0x7f93a8, s.acc, 0x8fb59a]);
  if (lod > 1) return;
  for (let i = 0; i < n; i++) {
    const x = (f.L * (i + 0.5)) / n;
    for (let k = 1; k < s.fl; k++) {
      const y = k * s.fh + 0.05;
      f.put(x, 5.4, y - 0.25, y + 4.2, 1.7, () => {
        mb.use(CONC, M.CONCRETE).box(x - 2.6, y - 0.22, 0, x + 2.6, y, 1.5, 'xXyYZ');
        K.rollerDoor(mb, x - 1.6, x + 1.6, y, 0, 3, { hex: hx }, lod);
        if (lod) return;
        mb.use(YEL, M.PLAIN);
        for (const v of [0.5, 1])
          K.sheet(
            mb,
            [
              [x - 2.55, 0.02],
              [x - 2.55, 1.45],
              [x + 2.55, 1.45],
              [x + 2.55, 0.02],
            ],
            y + v,
            y + v + 0.06,
          );
        for (const e of [-2.55, 0, 2.55]) mb.cyl(x + e, y, 1.45, 0.03, 1, 4);
      });
    }
    const y = f.H - 0.55;
    f.put(x, 0.5, y, y + 0.35, 1.9, () => {
      if (!lod) mb.use(YEL, M.PLAIN).box(x - 0.15, y, 0, x + 0.15, y + 0.3, 1.8, 'xXyYZ');
    });
  }
}
/** Light coloured bands between the storeys, or a coloured frame. */
function bandsOn(f, r, s, fr) {
  if (f.lod > 1) return;
  const e = f.lod ? 0.1 : 0.05;
  for (let k = 1; k < s.fl; k++) {
    const y = k * s.fh + 0.5;
    if (y < 6.4) continue;
    for (const [a, b] of f.gaps(y - 0.5, y + 0.3, 2)) {
      f.claim(a, b, y - 0.45, y + 0.2);
      f.mb.use(fr && k === 2 ? s.acc : PALE, M.PLAIN).box(a, y - 0.4, 0, b, y + 0.1, e, 'xXyYZ');
    }
  }
}
/** Multi-storey logistics centre: truck berths on every level behind an open front, reached by a spiral ramp. */
function planRamp(s) {
  const { r } = s,
    L = lay(s, { strip: 6 }),
    m = L.main,
    S = L.S,
    n = s.fl,
    fh = s.fh,
    R = clamp(Math.min(wx(m) * 0.12, dz(m) * 0.24), 11, 16),
    bd = 0.79 * R + 1.2,
    H = n * fh + 0.4,
    set = Math.max(3, R - bd / 2 + 0.4),
    z1 = m.z1 - set,
    rc = { x: S > 0 ? m.x1 - R - 0.7 : m.x0 + R + 0.7, z: z1 - bd / 2 },
    gap = 1.6,
    ex = rc.x - S * (R + gap),
    q = S > 0 ? { ...m, x1: ex, z1 } : { ...m, x0: ex, z1 },
    ow = clamp(wx(q) * 0.13, 7, 14),
    [oq, bq] = cut(q, L.away, ow),
    back = { ...bq, z1: z1 - bd },
    wh = mixHex(s.wall, 0xf8f6f0, 0.45),
    deck = 0xd9dee0;
  frontage(s, L, { flags: r.chance(0.6) ? 3 : 0 });
  const name = r.pick([112, 114]),
    nc = clamp(Math.round(wx(bq) / 10.5), 3, 16),
    fillT = r.f(0.35, 0.6),
    louv = r.chance(0.4),
    rail = r.pick([s.acc, wh, mixHex(s.acc, WHITE, 0.5)]);
  vol(s, back, {
    H,
    skin: r.pick(['panel', 'slot', 'cap']),
    fh,
    roof: {
      kind: 'flat',
      edge: 'plain',
      h: 1.2,
      gear: r.pick([
        ['solar', 'plant'],
        ['solar', 'solar', 'plant'],
      ]),
    },
    on: { b: [['gates', { n: 2 }], ['life']], [L.near]: [['number', { h: 4.5 }], ['stripes', { n: 2 }], ['life']] },
  });
  office(s, { ...oq, z1: oq.z1 + r.f(0.8, 1.8) }, Math.round((H + 1.5) / 3.7), {
    fh: 3.7,
    skin: [
      [0, 0.4, M.STONE, 0xd3d8da],
      [
        0.4,
        Math.round((H + 1.5) / 3.7) * 3.7 + 0.4,
        r.pick([M.CURTAIN_GRID, M.WIN_RIBBON, M.CURTAIN_BLUE]),
        r.pick([0xb5d8f2, 0xc9e4f4, 0xe9ecee]),
        3.2,
        3.7,
      ],
    ],
    blind: OPP[L.away],
  });
  s.solid({ ...bq, z0: back.z1 }, H, wh, 0xc3ccd2);
  s.part((mb, lod, t) => {
    // open front with a deck for trucks on every level
    const z0 = back.z1,
      x0 = bq.x0,
      x1 = bq.x1,
      near = S > 0 ? 'X' : 'x',
      w = x1 - x0;
    if (lod > 1) {
      const Q = { ...bq, z0 };
      for (const k of ['f', L.near]) wall(mb, Q, k, -s.drop, H + 1, M.PARKING_DECK, wh, 9, fh);
      mb.use(0xc3ccd2, M.ROOF_FLAT).box(x0, H + 1, z0, x1, H + 1, z1, 'Y');
      return;
    }
    for (let k = 0; k <= n; k++) {
      const y = k * fh,
        Y = y + (k === n ? 0.4 : 0);
      if (k) {
        mb.use(deck, M.CONCRETE).box(x0, y - 0.7, z0, x1, Y, z1, 'yY');
        mb.use(wh, M.METAL_PANEL).box(x0, y - 0.7, z1, x1, Y + 1.15, z1, 'Z');
        mb.use(k === n ? wh : rail, M.PLAIN).box(x0, Y, z1 - 0.2, x1, Y + 1.15, z1 - 0.2, 'z');
        mb.box(x0, Y + 1.15, z1 - 0.2, x1, Y + 1.15, z1, 'Y');
        const e = S > 0 ? x1 : x0;
        mb.use(wh, M.PLAIN).box(e, y - 0.7, z0, e, Y, z1, near);
      }
      if (k === n) {
        const e = S > 0 ? x1 : x0;
        mb.use(wh, M.METAL_PANEL).box(e, Y, z0, e - S * 0.2, Y + 1.15, z1 - 0.2, 'xXY');
        continue;
      }
      mb.use(0xb9c2c8, M.CONCRETE).box(x0, y + (k ? 0 : 0.0), z0 + 0.05, x1, y + 1.1, z0 + 0.05, 'Z');
      mb.facade(
        x0 + 0.5,
        z0 + 0.05,
        x1 - 0.5,
        z0 + 0.05,
        y + 1.1,
        y + 4.1,
        M.SHUTTER,
        4.4,
        3,
        mixHex(rail, WHITE, 0.5),
      );
      if (lod) continue;
      const nb = Math.floor((w - 1) / 4.4),
        p = (w - 1) / nb;
      mb.use(TYRE, M.PLAIN);
      for (let i = 0; i <= nb; i++)
        mb.cbox(x0 + 0.5 + i * p + (i ? (i === nb ? -0.2 : 0) : 0.2), y + 0.3, z0 + 0.2, 0.3, 4, 0.3, 'xXyYZ');
      mb.use(0xfff0cc, M.EMISSIVE, 100);
      for (let i = 1; i < nb; i += 3)
        mb.box(x0 + i * p, y + fh - 0.73, z0 + 4, x0 + i * p + 1.4, y + fh - 0.73, z0 + 4.2, 'y');
    }
    for (let k = 0; k < n; k++) {
      const nb = Math.floor((w - 1) / 4.4),
        p = (w - 1) / nb,
        T = ['truck_box', 'truck_fridge', 'truck_wing'].filter((i) => TR[i] < bd - 1.2);
      for (let i = 0; i < nb; i++) {
        const on = t.chance(fillT),
          id = t.pick(T.length ? T : ['truck_box']),
          sd = t.i(1, 99);
        if (on && (S > 0 ? i < nb - 1 : i > 0))
          K.prop(mb, id, x0 + 0.5 + (i + 0.5) * p, k * fh, z0 + 0.6 + TR[id] / 2, 0, 1, sd);
      }
    }
    mb.use(wh, M.CONCRETE);
    const e = lod ? 0.5 : 0.42;
    if (!lod || nc < 9)
      for (let i = 0; i <= nc; i++) {
        const x = lerp(x0 + 0.8, x1 - 0.8, i / nc);
        for (let k = 0; k < n; k++)
          mb.box(
            x - e,
            k * fh + (k ? 1.15 : 0),
            z1 - 1.1,
            x + e,
            (k + 1) * fh - 0.7,
            z1 - 0.12,
            'xXZ' + (k ? 'z' : 'z'),
          );
      }
    if (louv)
      for (let i = 0; i < nc; i += 2) {
        const a = lerp(x0 + 0.8, x1 - 0.8, i / nc) + 0.7,
          b = lerp(x0 + 0.8, x1 - 0.8, (i + 1) / nc) - 0.7;
        for (let k = 1; k < n; k++) {
          const y0 = k * fh + 1.15 + 0.35,
            y1 = (k + 1) * fh - 1.2;
          mb.facade(a, z1 - 0.3, b, z1 - 0.3, y0, y1, M.LOUVER, b - a, y1 - y0, PALE);
          mb.facade(b, z1 - 0.34, a, z1 - 0.34, y0, y1, M.LOUVER, b - a, y1 - y0, PALE);
        }
      }
    const sw = Math.min(16, w * 0.3);
    if (sw / 4 + 0.3 < 5)
      K.at(mb, S > 0 ? x0 + sw / 2 + 2 : x1 - sw / 2 - 2, 0, z1, 0, () => {
        mb.use(s.acc, M.PLAIN).box(-sw / 2 - 0.2, H + 1.3, -0.5, sw / 2 + 0.2, H + 1.7 + sw / 4, -0.2, 'xXyYzZ');
        mb.sign('h', name, 0, H + 1.5 + sw / 8, -0.17 + (lod ? 0.1 : 0), sw);
        mb.use(STEEL, M.PLAIN);
        if (!lod) for (const a of [-0.4, 0, 0.4]) mb.cbox(a * sw, H + 0.4, -0.35, 0.2, 0.9, 0.2, 'xXzZ');
      });
  }, 2);
  s.part((mb, lod) => spiral(mb, lod, rc.x, rc.z, R, n - 1, fh, S, ex, { hex: wh, rail, drop: s.drop, acc: s.acc }), 2);
  s.solid(rect(rc.x - R, rc.z - R, rc.x + R, rc.z + R), (n - 1) * fh + 1.2, wh, 0xc3ccd2);
  const rear = { x0: S > 0 ? ex + 1 : m.x0, x1: S > 0 ? m.x1 : ex - 1, z0: m.z0, z1: rc.z - R - 3 };
  if (dz(rear) > 9)
    s.put({ ...rear, z1: rear.z0 + Math.min(dz(rear), 14) }, 'b', (mb, lod, t, w, d) =>
      truckRow(mb, lod, t, w, d, { ids: ['truck_box', 'truck_wing', 'truck_fridge'], fill: 0.55 }),
    );
  if (dz(rear) > 26)
    s.put({ ...rear, z0: rear.z0 + 20, z1: rear.z0 + 25.1 }, 'f', (mb, lod, t, w, d) =>
      K.parkedCars(mb, -w / 2, w / 2, -d / 2, 0, { fill: 0.7 }, t, lod),
    );
  const fc = { ...bq, z0: z1 + 0.6, z1: m.z1 };
  if (dz(fc) > 6) s.put({ ...fc, z0: fc.z1 - 5 }, 'b', (mb, lod, q2, w, d) => laneMarks(mb, lod, w, d));
}
/** Helical truck ramp: `turns` full turns of height fh, landing towards the building at side -S, joined to the wall at x = ex. */
function spiral(mb, lod, cx, cz, R, turns, fh, S, ex, { hex, rail, drop }) {
  const top = turns * fh;
  if (lod > 1) {
    const P = Array.from({ length: 12 }, (_, i) => [
      cx + Math.cos((i / 12) * TAU) * R,
      cz + Math.sin((i / 12) * TAU) * R,
    ]);
    mb.use(hex, M.CONCRETE).prism(P, -drop, top + 1.1, {
      sideMat: M.PARKING_DECK,
      bay: 6,
      floorH: fh,
      topHex: 0xc3ccd2,
      topMat: M.ROOF_FLAT,
    });
    return;
  }
  const n = lod ? 11 : 24,
    ld = lod ? 1 : 1.5,
    q = Math.min(R - 4, 0.4 * R),
    da = TAU / n,
    wA = ld * da,
    hh = (a) => {
      const t = Math.floor((a + 1e-6) / TAU),
        f = a - t * TAU;
      return (t + clamp((f - wA) / (TAU - 2 * wA), 0, 1)) * fh;
    },
    P = (a, r, y) => [cx - S * Math.cos(a) * r, y, cz + Math.sin(a) * r],
    Q = (a, b, c, d) => (S > 0 ? mb.quad(a, b, c, d) : mb.quad(d, c, b, a)),
    th = 0.55,
    pw = 0.25;
  for (let i = 0; i < turns * n; i++) {
    const o = (i + 0.5) * da,
      a = o,
      b = o + da,
      ya = hh(a),
      yb = hh(b);
    if (yb < 0.02) continue;
    const open = Math.abs((((((a + b) / 2 + PI) % TAU) + TAU) % TAU) - PI) < wA && ya === yb && ya > 0,
      gr = ya < 3.2,
      ba = gr ? 0 : ya - th,
      bb = gr ? 0 : yb - th,
      dark = 0xb9c0c6;
    mb.use(dark, M.CONCRETE);
    Q(P(a, R, ya), P(b, R, yb), P(b, q, yb), P(a, q, ya));
    if (!gr) {
      mb.use(0xc9d0d4, M.CONCRETE);
      Q(P(a, q, ya - th), P(b, q, yb - th), P(b, R, yb - th), P(a, R, ya - th));
    }
    const po = open ? 0 : 1.1;
    mb.use(hex, M.CONCRETE);
    Q(P(a, R, ba), P(b, R, bb), P(b, R, yb), P(a, R, ya));
    if (po) {
      mb.use(rail, M.PLAIN);
      Q(P(a, R, ya), P(b, R, yb), P(b, R, yb + po), P(a, R, ya + po));
      mb.use(hex, M.PLAIN);
      Q(P(b, R - pw, yb), P(a, R - pw, ya), P(a, R - pw, ya + po), P(b, R - pw, yb + po));
      Q(P(a, R, ya + po), P(b, R, yb + po), P(b, R - pw, yb + po), P(a, R - pw, ya + po));
    }
    mb.use(hex, M.CONCRETE);
    Q(P(b, q, bb), P(a, q, ba), P(a, q, ya + 1), P(b, q, yb + 1));
    if (!lod) {
      Q(P(a, q + pw, ya), P(b, q + pw, yb), P(b, q + pw, yb + 1), P(a, q + pw, ya + 1));
      Q(P(a, q + pw, ya + 1), P(b, q + pw, yb + 1), P(b, q, yb + 1), P(a, q, ya + 1));
    }
    if (open) {
      const A = P(a, R, ya),
        B = P(b, R, yb);
      mb.use(dark, M.CONCRETE);
      Q([ex, ya, A[2]], [ex, yb, B[2]], B, A);
      mb.use(0xc9d0d4, M.CONCRETE);
      Q([A[0], ya - th, A[2]], [B[0], yb - th, B[2]], [ex, yb - th, B[2]], [ex, ya - th, A[2]]);
    }
  }
  for (let k = 1; k <= turns; k++)
    for (const e of [-1, 1]) {
      const A = P(e * wA, R, 0),
        y = k * fh,
        x0 = Math.min(ex, A[0]),
        x1 = Math.max(ex, A[0]);
      if (x1 - x0 > 0.3)
        mb.use(rail, M.PLAIN).box(
          x0 + 0.02,
          y - th,
          A[2] + (e < 0 ? -0.24 : 0),
          x1 - 0.02,
          y + 1.1,
          A[2] + (e < 0 ? 0 : 0.24),
          'xXyYzZ',
        );
    }
  mb.use(hex, M.CONCRETE).cyl(cx, 0, cz, 1.5, top + 3.4, lod ? 6 : 12);
  if (lod) return;
  mb.use(PALE, M.PLAIN);
  for (const a of [1.1, 1.85, 2.6, 3.68, 4.43, 5.18]) {
    const p = P(a, R + 0.48, 0);
    mb.cyl(p[0], 0, p[2], 0.34, top + 0.2, 7);
  }
}
/** Container freight station: open cross-dock shed with containers on chassis at one side, trucks at the other, office on top of one end. */
function planCfs(s) {
  const { r } = s,
    L = lay(s, { strip: 4.6 }),
    m = L.main,
    D = dz(m),
    H = clamp(s.fl * s.fh, 6.6, 8.4),
    ap = clamp(D * 0.33, 9, 22),
    bk = D > 46 ? clamp(D * 0.27, 14, 20) : 1,
    ow = clamp(wx(m) * 0.14, 6, 13),
    body = { ...m, z1: m.z1 - ap, z0: m.z0 + bk },
    [of, hall] = cut(body, L.away, ow),
    half = r.f(0.35, 0.6),
    axis = r.pick(['x', 'z']);
  frontage(s, L);
  const closed = cut(hall, L.near, wx(hall) * half)[0],
    open = cut(hall, L.near, wx(hall) * half)[1],
    fl = 1.1,
    rf = {
      kind: 'span',
      axis,
      n: axis === 'x' ? r.i(1, 2) : Math.max(1, Math.round(wx(closed) / 18)),
      rise: 1.7,
      lights: 6,
      vents: 2,
    };
  vol(s, closed, {
    H,
    skin: pickSkin(s, H),
    roof: rf,
    on: {
      f: [['docks', { apron: ap, style: 'seal' }], ['number', {}], ['sign']],
      b:
        bk > 9
          ? [
              ['docks', { apron: bk, ids: ['truck_box', 'truck_wing'], num: 21, canopy: false }],
              ['life', { n: 3 }],
            ]
          : [['life']],
      [L.near]: [['gates', { n: 1 }], ['life'], ['stripes', { n: 1 }]],
    },
  });
  office(s, of, Math.max(2, Math.round((H + 3) / 3.4)), { blind: OPP[L.away], names: NAME.logi });
  s.solid(open, H, mixHex(s.roof, WHITE, 0.3));
  s.part((mb, lod, t) => {
    spans(
      mb,
      lod,
      open,
      H,
      {
        ...rf,
        n: axis === 'x' ? rf.n : Math.max(1, Math.round(wx(open) / 18)),
        hex: s.roof,
        gable: s.wall,
        under: true,
      },
      t,
    );
    if (lod > 1) {
      for (const k of 'fb') wall(mb, open, k, -s.drop, H, M.SHUTTER, mixHex(s.wall, STEEL, 0.4), 6, H);
      return;
    }
    mb.use(CONC, M.CONCRETE).box(open.x0, 0, open.z0, open.x1, fl, open.z1, 'zZY');
    if (!lod) mb.use(YEL, M.PLAIN).box(open.x0, fl - 0.22, open.z1 + 0.025, open.x1, fl - 0.05, open.z1 + 0.025, 'Z');
    const n = Math.max(2, Math.round(wx(open) / 9)),
      k = Math.max(1, Math.round(dz(open) / 14));
    mb.use(s.acc, M.PLAIN);
    for (let i = 0; i <= n; i++)
      for (let j = 0; j <= k; j++) {
        const x = lerp(open.x0 + 0.4, open.x1 - 0.4, i / n),
          z = lerp(open.z0 + 0.4, open.z1 - 0.4, j / k);
        mb.cbox(x, fl, z, 0.36, H - fl + 0.05, 0.36, 'xXzZ');
      }
    for (const z of [open.z0 + 0.05, open.z1 - 0.05])
      mb.use(PALE, M.CORRUGATED).box(open.x0 + 0.05, H - 1.1, z - 0.05, open.x1 - 0.05, H - 0.02, z + 0.05, 'yzZ');
    if (lod) return;
    const gx = clamp(Math.floor(wx(open) / 2.3), 2, 16),
      gz = clamp(Math.floor((dz(open) - 6) / 2.2), 1, 6);
    for (let i = 0; i < gx; i++)
      for (let j = 0; j < gz; j++)
        if (i % 4 !== 3 && t.chance(coarse ? 0.2 : 0.5)) {
          const x = lerp(open.x0 + 1.4, open.x1 - 1.4, (i + 0.5) / gx),
            z = lerp(open.z0 + 3, open.z1 - 3, (j + 0.5) / gz);
          if (Math.abs(((i + 0.5) / gx) * n - Math.round(((i + 0.5) / gx) * n)) > 0.12) pallet(mb, t, x, z, fl);
        }
  }, 2);
  const row = (z, S, dep) =>
    s.part((mb, lod, t) => {
      const p = 3.7,
        n = Math.floor((wx(open) - 1) / p);
      for (let i = 0; i < n; i++) {
        const on = t.chance(coarse ? 0.4 : 0.6),
          c = t.pick(BOX),
          kind = t.chance(0.35),
          len = dep > 13.5 && t.chance(0.6) ? L40 : L20,
          sd = t.i(1, 99);
        if (!on || dep < 7.4) continue;
        const x = open.x0 + 0.5 + (i + 0.5) * p;
        if (kind || dep < 7.6)
          K.prop(
            mb,
            dep > 13 ? 'truck_wing' : 'truck_box',
            x,
            0,
            z + S * ((dep > 13 ? 11.9 : 6.4) / 2 + 0.4),
            S > 0 ? 0 : PI,
            1,
            sd,
          );
        else K.at(mb, x, 0, z + S * (len / 2 + 0.35), S > 0 ? -PI / 2 : PI / 2, () => chassis(mb, lod, 0, 0, len, c));
      }
    });
  row(open.z1, 1, ap - 1);
  if (bk > 9) row(open.z0, -1, bk - 1);
}
/** Cold store: tall insulated box, plant rooms, condensers on the roof, narrow sealed doors. */
function planReefer(s) {
  const { r } = s,
    L = lay(s),
    m = L.main,
    H = Math.max(10, s.fl * s.fh + r.f(0, 4)),
    ap = clamp(dz(m) * 0.36, 10, 22),
    body = cut(m, 'f', ap)[1],
    cold = r.pick([0x5f9fd0, 0x2f7fc9, 0x4fb0b8, 0x6fb7dc]),
    wh = 0xeef2f3,
    low = clamp(wx(body) * 0.2, 6, 16),
    [eng, box0] = cut(body, L.away, low),
    hi = wx(box0) > 70 && r.chance(0.6),
    pat = r.i(0, 2),
    hm = H * r.f(0.55, 0.72);
  s.acc = cold;
  frontage(s, L, { names: NAME.cold });
  const skin = (h) =>
      pat === 0
        ? [
            [0, 0.6, M.CONCRETE, CONC],
            [0.6, h - 3, M.METAL_PANEL, wh],
            [h - 3, h, M.METAL_PANEL, cold],
          ]
        : pat === 1
          ? [
              [0, 0.6, M.CONCRETE, CONC],
              [0.6, 5.6, M.METAL_PANEL, mixHex(cold, WHITE, 0.25)],
              [5.6, h, M.METAL_PANEL, wh],
            ]
          : [
              [0, 0.6, M.CONCRETE, CONC],
              [0.6, h, M.METAL_PANEL, wh],
            ],
    dockH = 6.2,
    dd = clamp(ap * 0.28, 3, 5.5);
  const P = hi ? cut(box0, L.near, wx(box0) * r.f(0.35, 0.5)) : [box0];
  P.forEach((q, i) => {
    const h = hi && i ? hm : H,
      dq = { ...q, z0: q.z1 - dd },
      bq = { ...q, z1: q.z1 - dd };
    vol(s, bq, {
      H: h,
      skin: skin(h),
      roof: {
        kind: 'flat',
        edge: 'plain',
        h: 0.7,
        gear: r.pick([
          ['cool', 'solar'],
          ['cool', 'none'],
          ['solar', 'cool'],
        ]),
        roof: 0xd3dde2,
      },
      on: {
        b: [['life', { n: 4 }]],
        [L.near]: [['number', { h: 3.6 }], ...(pat === 2 ? [['stripes', { n: 3, w: 3 }]] : []), ['life', { n: 3 }]],
        f: [[(f) => f.claim(0, f.L, 0, dockH + 1.4)], ['sign', { names: NAME.cold, w: Math.min(16, wx(q) * 0.45) }]],
      },
    });
    vol(s, dq, {
      H: dockH,
      skin: [
        [0, 0.6, M.CONCRETE, CONC],
        [0.6, dockH, M.METAL_PANEL, pat === 1 ? wh : mixHex(cold, WHITE, 0.55)],
      ],
      blind: 'b',
      roof: { kind: 'flat', edge: 'plain', h: 0.4, gear: ['none'], roof: 0xd3dde2 },
      on: {
        f: [
          [
            'docks',
            {
              apron: ap - 0.5,
              canopy: false,
              ids: ['truck_fridge', 'truck_fridge', 'truck_wing', 'truck_trailer'],
              fill: 0.6,
              num: 1 + i * 20,
            },
          ],
        ],
      },
    });
  });
  const [eb, ef] = cut(eng, 'b', dz(eng) * 0.52);
  office(s, { ...ef, z1: ef.z1 - r.f(0.12, 1.5) }, clamp(Math.round(H / 4.6), 2, 4), { blind: OPP[L.away] + 'b' });
  vol(s, eb, {
    H: hm * 0.8,
    skin: 'conc',
    blind: OPP[L.away],
    roof: { kind: 'flat', gear: ['cool'], h: 0.5 },
    on: {
      [L.away]: [
        ['gates', { n: 1, w: 3 }],
        ['life', { n: 5 }],
      ],
      b: [['life', { n: 3 }]],
    },
  });
  s.part((mb, lod) => {
    if (lod) return;
    const S = L.away === 'l' ? 1 : -1,
      x = S > 0 ? eng.x1 : eng.x0,
      z = mz(eb);
    mb.use(0xb9d3de, M.METAL_PANEL);
    for (const o of [-1, 0, 1])
      mb.tube(
        [
          [x - S * 1, hm * 0.8 + 0.8, z + o],
          [x + S * 1.4, hm * 0.8 + 0.8, z + o],
          [x + S * 1.4, hm * 0.8 + 0.8, z + o + 0.01],
        ],
        0.22,
        6,
      );
  });
}
/** Customs and harbour office: public building with flags and an inspection lane with canopies and a scanner. */
function planCustoms(s) {
  const { r } = s,
    L = lay(s, { strip: 6.2 }),
    m = L.main,
    big = dz(m) > 40,
    tower = r.chance(0.45),
    fh = 3.7,
    n = s.fl,
    H = n * fh + 0.5,
    bw = clamp(wx(m) * r.f(0.42, 0.6), 16, 62),
    bd = clamp(dz(m) * 0.42, 11, 20),
    [a0, yard] = cut(m, L.away, bw, 2),
    q = { ...a0, z1: a0.z1 - Math.max(1.6, Math.min(6, dz(m) * 0.08)) },
    main = { ...q, z0: q.z1 - bd },
    skin = r.pick([
      [M.WIN_RIBBON, 0xf1eee6],
      [M.WIN_PUNCHED, 0xf2e4d0],
      [M.WIN_BAND_BRICK, 0xe2a77a],
      [M.CURTAIN_FINS, 0xd8e8f2],
    ]),
    mid = r.chance(0.5);
  s.acc = r.pick([0x2f5f9c, 0x3f78b5, 0x35718f]);
  s.area({ ...q, z0: main.z1, z1: m.z1 + 0.1 }, 'plaza');
  frontage(s, L, { flags: 3, names: [114, 112] });
  vol(s, main, {
    H,
    fh,
    skin: [
      [0, 4.2, M.STONE, 0xdedbd2],
      [4.2, H, ...skin, 3.2, fh],
    ],
    roof: { kind: 'flat', edge: r.pick(['cornice', 'coping', 'rail']), h: 1.1, gear: ['plant', 'solar'] },
    on: {
      f: [
        [
          (f, t) => {
            const x = f.L * (mid ? 0.5 : 0.3),
              w = Math.min(9, f.L * 0.45);
            f.claim(x - w / 2 - 0.4, x + w / 2 + 0.4, 0, 5.4);
            if (f.lod > 1) return;
            K.at(f.mb, x, 0, 0, 0, () => {
              if (f.lod) {
                f.mb.use(PALE, M.PLAIN).box(-w / 2, 3.8, 0, w / 2, 4.5, 3, 'xXyYZ');
                return;
              }
              K.entrance(
                f.mb,
                0,
                0,
                0,
                { kind: 'lobby', w: Math.min(4.4, w - 1), h: 3, depth: 1.5, accent: s.acc, sign: false },
                t,
                0,
              );
              const d = Math.min(3.6, f.room);
              f.mb.use(PALE, M.METAL_PANEL).box(-w / 2, 4.3, 0, w / 2, 4.75, d, 'xXyYZ');
              f.mb.use(0xdedbd2, M.STONE);
              for (const e of [-1, 1]) f.mb.cbox(e * (w / 2 - 0.45), 0, d - 0.45, 0.5, 4.3, 0.5, 'xXzZ');
            });
          },
        ],
        [
          (f) => {
            if (f.lod) return;
            for (const [a, b] of f.gaps(0.5, 3.9, 2.6)) {
              const k = Math.floor((b - a) / 2.6);
              for (let i = 0; i < k; i++) {
                const x = lerp(a, b, (i + 0.5) / k);
                f.put(x, 1.9, 0.8, 3.75, 0.18, (mb) => K.windowGeo(mb, x, 1, 0, 1.6, 2.5, { kind: 'grid' }));
              }
            }
          },
        ],
      ],
      b: [['life', { n: 3 }]],
      [L.away]: [['life', { n: 2 }]],
      [L.near]: [['life', { n: 2 }]],
    },
  });
  if (big) {
    const ann = { ...q, z1: main.z0, z0: Math.max(q.z0, main.z0 - r.f(12, 22)) };
    const A = r.chance(0.5) ? { ...ann, x1: ann.x0 + wx(ann) * 0.6 } : { ...ann, x0: ann.x1 - wx(ann) * 0.6 };
    if (dz(A) > 6)
      vol(s, A, {
        H: Math.min(H - 3, 8.2),
        fh: 3.7,
        blind: 'f',
        skin: [[0, Math.min(H - 3, 8.2), ...skin, 3.4, 3.8]],
        roof: { kind: 'flat', gear: ['solar'] },
        on: { b: [['life']] },
      });
    const c = { ...q, z1: A.z0 - 6 };
    if (dz(c) > 5.3)
      s.put({ ...c, z1: c.z0 + 5.05 }, 'b', (mb, lod, t, w, d) => {
        const k = Math.floor(w / 2.5);
        K.parkedCars(mb, -k * 1.25, k * 1.25, -d / 2, 0, { fill: 0.7 }, t, lod);
      });
  }
  if (tower) {
    const x = lerp(main.x0 + 4.5, main.x1 - 4.5, r.f(0.3, 0.7)),
      z = main.z0 + 4,
      R = 2.4,
      h = H + r.f(9, 17);
    s.solid(rect(x - 3.5, z - 3.5, x + 3.5, z + 3.5), h + 4, PALE);
    s.part((mb, lod) => {
      mb.use(0xe9ecee, M.CONCRETE).cyl(x, H, z, R, h - H, lod > 1 ? 6 : lod ? 8 : 14, { cap: false });
      const c = lod > 1 ? 6 : lod ? 8 : 14;
      mb.use(PALE, M.METAL_PANEL).cyl(x, h, z, R, 1, c, { r1: 4, cap: false });
      mb.use(0x7fc0e4, M.GLASS).cyl(x, h + 1, z, 4, 2.4, c, { r1: 4.5, cap: false });
      mb.use(s.acc, M.PLAIN).cyl(x, h + 3.4, z, 4.9, 0.5, c, { capBottom: true });
      if (lod) return;
      K.sheet(
        mb.use(STEEL, M.PLAIN),
        Array.from({ length: 12 }, (_, i) => [
          x + Math.cos((-i / 12) * TAU) * 4.5,
          z - Math.sin((-i / 12) * TAU) * 4.5,
        ]),
        h + 4.8,
        h + 4.88,
        true,
      );
      K.antenna(mb, x, z, h + 3.9, { kind: 'cell', h: 6 }, 0);
      K.dish(mb, x + 2, z - 1.5, h + 3.9, { r: 0.7 }, 0);
    }, 2);
  }
  // inspection lanes
  const ln = { ...yard, z0: yard.z0 + Math.max(0, dz(yard) * 0.2), z1: yard.z1 - Math.min(9, dz(yard) * 0.22) },
    w2 = wx(ln),
    nl = clamp(Math.floor((w2 - 1.2) / 5.2), 1, 6),
    cw = nl * 5.2 + 1.2,
    cd = clamp(dz(ln) * 0.4, 7, 15);
  if (w2 > 7) {
    const cz = ln.z1 - cd / 2,
      cq = rect(mx(ln) - cw / 2, cz - cd / 2, mx(ln) + cw / 2, cz + cd / 2);
    s.solid(cq, 6.4, PALE);
    s.put(
      cq,
      'b',
      (mb, lod, t, w, d) => {
        canopy(mb, lod, w, d, 5.4, { hex: PALE, acc: s.acc, th: 1.1, posts: false });
        if (lod > 1) return;
        for (let i = 0; i <= nl; i++) {
          const x = -w / 2 + 0.6 + i * 5.2;
          mb.use(CONC, M.CONCRETE).cbox(x, 0, 0, 0.9, 0.18, d - 0.6);
          mb.use(YEL, M.PLAIN);
          mb.cbox(x, 0.18, d / 2 - 1, 0.5, 0.9, 0.5);
          mb.use(PALE, M.PLAIN);
          for (const z of [-d / 2 + 1.6, d / 2 - 1.9]) mb.cbox(x, 0.18, z, 0.36, 5.25, 0.36, 'xXzZ');
          if (lod) continue;
          if (i < nl && i % 2 === 0) {
            mb.use(mixHex(s.acc, WHITE, 0.6), M.METAL_PANEL).cbox(x, 0.18, 0.2, 0.86, 2.3, 2.2, 'xXzZY');
            mb.use(0xbfe0ee, M.GLASS).box(x + 0.45, 1.15, -0.6, x + 0.45, 2.1, 1, 'X');
          }
          if (i < nl) {
            mb.use(t.chance(0.7) ? 0x4fc08a : 0xe5522f, M.EMISSIVE, 130).cbox(
              x + 2.6,
              5.62,
              d / 2 + 0.03,
              0.8,
              0.5,
              0.05,
              'Z',
            );
            const on = t.chance(0.5),
              sd = t.i(1, 99);
            if (on) K.prop(mb, t.pick(['truck_box', 'car_wagon', 'van_delivery']), x + 2.6, 0, 0.4, 0, 1, sd);
          }
        }
      },
      2,
    );
    const sc = { ...ln, z1: cq.z0 - 4 };
    if (dz(sc) > 9)
      s.put({ ...sc, z0: Math.max(sc.z0, sc.z1 - 18) }, 'b', (mb, lod, t, w, d) => {
        if (lod > 1) return;
        const x = 0,
          W = Math.min(7.4, w - 1);
        mb.use(0xdfe6e8, M.METAL_PANEL);
        for (const e of [-1, 1]) mb.cbox(x + e * (W / 2 - 0.7), 0, 0, 1.4, 5.4, 3, 'xXzZ');
        mb.box(x - W / 2, 5.4, -1.5, x + W / 2, 6.8, 1.5, 'xXyYzZ');
        if (lod) return;
        hatch(mb, -W / 2 + 1.6, -d / 2 + 0.3, W / 2 - 1.6, -1.7);
        mb.use(YEL, M.PLAIN).box(-W / 2 + 0.2, 5.5, 1.53, W / 2 - 0.2, 5.8, 1.53, 'Z');
      });
    const im = { ...yard, z1: Math.min(ln.z0, Math.max(sc.z0, sc.z1 - 18)) - 5 };
    if (dz(im) > 5) {
      const L4 = wx(im) > 15,
        nz = clamp(Math.floor((dz(im) - 0.5) / CW), 1, 4),
        LL = L4 ? L40 : L20,
        nx = clamp(Math.floor((wx(im) * 0.55) / LL), 1, 3),
        hf = heights(r, nx, nz, 3, 0.7),
        x0 = L.near === 'r' ? im.x1 - nx * LL : im.x0;
      s.part((mb, lod, t) => stacks(mb, lod, t, x0, im.z0 + 0.2, nx, nz, LL, hf), 2);
      const tr = L.near === 'r' ? { ...im, x1: x0 - 3 } : { ...im, x0: x0 + nx * LL + 3 };
      if (wx(tr) > 5)
        s.put({ ...tr, z1: tr.z0 + Math.min(dz(tr), 9) }, 'b', (mb, lod, t, w, d) =>
          truckRow(mb, lod, t, w, d, { ids: ['truck_box', 'van_delivery', 'truck_flatbed'], pitch: 3.4 }),
        );
    }
  }
}
/** Fish market: wide hall with an open ground floor, ice tower, delivery bays and a row of eateries. */
function planFish(s) {
  const { r } = s,
    L = lay(s, { strip: 4.8 }),
    m = L.main,
    D = dz(m),
    ap = clamp(D * 0.24, 8, 15),
    eat = D > 42 && wx(m) > 46,
    body0 = cut(m, 'f', ap)[1],
    bk = D > 60 ? 12 : 1.2,
    body = { ...body0, z0: body0.z0 + bk },
    axis = r.pick(['z', 'z', 'x']),
    H = clamp(s.fl * s.fh, 8.2, 11),
    kind = r.pick(['waves', 'span', 'flat']),
    blue = r.pick([0x3f8fd0, 0x4fb0b8, 0x5f9fd0, 0x2f7fc9]),
    wh = mixHex(s.wall, WHITE, 0.5);
  s.acc = blue;
  frontage(s, L, { names: NAME.fish, cars: true });
  const [tw, hall0] = cut(body, L.near, 7),
    hall = eat ? cut(hall0, L.away, clamp(wx(hall0) * 0.18, 8, 14), 0)[1] : hall0,
    shops = eat ? cut(hall0, L.away, clamp(wx(hall0) * 0.18, 8, 14))[0] : null,
    n = kind === 'flat' ? 1 : clamp(Math.round((axis === 'z' ? wx(hall) : dz(hall)) / r.f(12, 17)), 1, 9),
    fh0 = 4.4;
  s.solid(hall, H + 1.5, wh, kind === 'flat' ? 0xc3ccd2 : s.roof);
  s.part((mb, lod, t) => {
    const q = hall;
    if (lod > 1) for (const k of 'frbl') wall(mb, q, k, -s.drop, H, M.SHUTTER, wh, 7, H);
    else {
      for (const k of 'frbl') {
        wall(mb, q, k, fh0, H, M.METAL_PANEL, wh);
        if (k === 'b') wall(mb, q, k, 0, fh0, M.PLASTER, wh);
      }
      mb.use(mixHex(wh, 0x9fb4c4, 0.3), M.PLAIN).box(q.x0, fh0, q.z0, q.x1, fh0, q.z1, 'y');
    }
    if (kind === 'flat') flat(mb, lod, q, H, { hex: wh, h: 1, gear: ['solar', 'sky'] }, t);
    else if (kind === 'waves') {
      const P = parts(q, axis === 'z' ? 'x' : 'z', lod > 1 ? Math.min(n, 4) : n, 0);
      P.forEach((p) =>
        K.barrelRoof(
          mb,
          p.x0,
          p.z0,
          p.x1,
          p.z1,
          H,
          { rise: 2, axis, hex: s.roof, wall: wh, over: 0, seg: lod > 1 ? 3 : lod ? 5 : 9 },
          lod,
        ),
      );
    } else
      spans(
        mb,
        lod,
        q,
        H,
        { axis, n, rise: 2.4, hex: s.roof, gable: wh, gableMat: M.METAL_PANEL, lights: 6, vents: 2 },
        t,
      );
    if (lod > 1) return;
    mb.use(blue, M.PLAIN);
    K.bands(mb, q, [fh0 + 0.02], { h: 0.5, d: lod ? 0.14 : 0.09, hex: blue, mat: M.PLAIN }, 0);
    const cx = clamp(Math.round(wx(q) / 7), 2, 16),
      cz = clamp(Math.round(dz(q) / 8), 1, 6);
    mb.use(0xdfe6e8, M.PLAIN);
    for (let i = 0; i <= cx; i++)
      for (let j = 0; j <= cz; j++)
        if (!lod || j === cz)
          mb.cbox(
            lerp(q.x0 + 0.4, q.x1 - 0.4, i / cx),
            0,
            lerp(q.z0 + 0.4, q.z1 - 0.4, j / cz),
            0.55,
            fh0,
            0.55,
            'xXzZ',
          );
    if (lod) return;
    mb.use(0xfff0cc, M.EMISSIVE, 120);
    for (let i = 0; i < cx; i++)
      for (let j = 0; j < cz; j++)
        mb.cbox(
          lerp(q.x0 + 0.4, q.x1 - 0.4, (i + 0.5) / cx),
          fh0 - 0.12,
          lerp(q.z0 + 0.4, q.z1 - 0.4, (j + 0.5) / cz),
          2.6,
          0.08,
          0.3,
          'xXyzZ',
        );
    for (let i = 0; i < cx; i++)
      if (t.chance(0.22))
        K.rollerDoor(
          mb,
          lerp(q.x0 + 0.4, q.x1 - 0.4, i / cx) + 0.3,
          lerp(q.x0 + 0.4, q.x1 - 0.4, (i + 1) / cx) - 0.3,
          0,
          q.z1 - 0.4,
          fh0 - 0.5,
          { hex: 0xc3ccd2, open: t.f(0, 0.5) },
          0,
        ); // stalls: boxes on trestles, tubs, rows of tuna
    for (let i = 0; i < cx; i++)
      for (let j = 0; j < Math.min(cz, coarse ? 2 : 3); j++) {
        const x0 = lerp(q.x0 + 0.4, q.x1 - 0.4, i / cx) + 0.7,
          x1 = lerp(q.x0 + 0.4, q.x1 - 0.4, (i + 1) / cx) - 0.7,
          z = lerp(q.z1 - 0.4, q.z0 + 0.4, (j + 0.5) / cz),
          k = t.i(0, 4),
          g = Math.floor((x1 - x0) / 1.3);
        if (k === 0) continue;
        for (let u = 0; u < g; u++) {
          const x = x0 + (u + 0.5) * ((x1 - x0) / g),
            hh = t.f(0.5, 1.5),
            on = t.chance(0.8);
          if (!on) continue;
          if (k === 1) mb.use(WHITE, M.PLAIN).cbox(x, 0, z, 1, hh, 1.3);
          else if (k === 2) {
            mb.use(blue, M.PLAIN).cbox(x, 0, z, 1.05, 0.75, 1.2, 'xXzZ');
            mb.use(0xcfe9f4, M.PLAIN).cbox(x, 0.6, z, 1.05, 0, 1.2, 'Y');
          } else if (k === 3) {
            mb.use(0xd3ae82, M.WOOD).cbox(x, 0, z, 1.05, 0.2, 1.7);
            mb.use(0x6f86a6, M.PLAIN).sphere(x, 0.38, z, 0.22, 6, 4, { sy: 1 });
            K.beam(mb, [x, 0.4, z - 0.7], [x, 0.4, z + 0.7], 0.34, 0.34);
          } else {
            mb.use(0x8fb59a, M.PLAIN).cbox(x, 0, z, 1.1, 0.85, 1);
            mb.use(t.pick([0xf2a98a, 0xe5795f, 0xb5d8f2, 0xf2c98a]), M.PLAIN).cbox(x, 0.85, z, 0.9, 0.16, 0.8);
          }
        }
      }
  }, 2);
  s.part(
    (mb, lod, t) =>
      K.onSide(mb, hall, 'f', (W) => {
        const w = clamp(W * 0.36, 5, 15),
          h = Math.min(w / 4, H - fh0 - 0.85),
          y = fh0 + 0.55 + (H - fh0 - 0.55 - h) / 2;
        K.at(mb, 0, 0, lod > 1 ? 0.3 : lod ? 0.1 : 0, 0, () => {
          if (lod > 1) mb.use(mixHex(blue, WHITE, 0.4), M.PLAIN).box(W / 2 - h * 2, y, 0, W / 2 + h * 2, y + h, 0, 'Z');
          else K.fasciaSign(mb, W / 2, y, 0, h * 4, h, { slot: 125 }, t, lod);
        });
      }),
    2,
  );
  const T = {
      ...tw,
      z0: tw.z1 - Math.min(9, dz(tw)),
      x0: tw.x0 + (L.near === 'r' ? 0.8 : 0),
      x1: tw.x1 - (L.near === 'r' ? 0 : 0.8),
    },
    Ht = H + r.f(4, 9);
  vol(s, T, {
    H: Ht,
    skin: [
      [0, 0.5, M.CONCRETE, CONC],
      [0.5, Ht - 3, M.METAL_PANEL, wh],
      [Ht - 3, Ht, M.METAL_PANEL, blue],
    ],
    roof: { kind: 'flat', gear: ['cool'], h: 0.6 },
    on: { f: [['gates', { n: 1, w: 2.8, h: 3, awn: false }]], [L.near]: [['life', { n: 2 }]] },
  });
  const gb = { ...tw, z1: T.z0 - 1.5 };
  if (dz(gb) > 5)
    s.put({ ...gb, z0: Math.max(gb.z0, gb.z1 - 16) }, OPP[L.near] === 'l' ? 'r' : 'l', (mb, lod, t, w, d) => {
      if (lod) return;
      const n2 = clamp(Math.floor(w / 1.3), 2, 12);
      for (let i = 0; i < n2; i++) {
        const x = -w / 2 + 0.7 + i * ((w - 1.4) / Math.max(1, n2 - 1)),
          h = t.i(2, 6) * 0.32;
        if (t.chance(0.75))
          mb.use(t.pick([blue, WHITE, 0xe5795f, 0xf2c33c]), M.PLAIN).cbox(x, 0, -d / 2 + 0.8, 1, h, 0.8);
      }
    });
  if (shops) {
    const sh = {
      ...shops,
      z0: shops.z0 + 0.6,
      x0: shops.x0 + (L.away === 'r' ? 0.4 : 0),
      x1: shops.x1 - (L.away === 'l' ? 0.4 : 0),
    };
    vol(s, sh, {
      H: 7.2,
      skin: [
        [0, 3.6, M.PLASTER, 0xf2e4d0],
        [3.6, 7.2, M.WIN_DOUBLE, 0xf2e4d0, 3, 3.6],
      ],
      fh: 3.6,
      blind: OPP[L.away],
      roof: { kind: 'flat', gear: ['plant'] },
      on: { [L.away]: [['life', { n: 3 }]] },
    });
    s.put({ ...sh, z0: sh.z1, z1: sh.z1 + 2.4 }, 'b', (mb, lod, t, w, d) => {
      const n2 = Math.max(1, Math.round(w / 5));
      for (let i = 0; i < n2; i++) {
        const a = -w / 2 + 0.4 + (i * (w - 0.8)) / n2,
          b = a + (w - 0.8) / n2 - 0.3;
        if (lod) {
          mb.facade(a, -d / 2 + 0.12, b, -d / 2 + 0.12, 0, 3.3, M.SHOPFRONT, 4, 3.3, 0xf2e4d0);
          continue;
        }
        K.awning(mb, a + 0.04, b - 0.04, 3.1, -d / 2, { depth: 1.5, hex: i % 2 ? blue : 0xe5522f }, 0);
        const D2 = -d / 2;
        mb.use(0xb98a5e, M.WOOD).box(a, 0, D2, b, 2.5, D2 + 0.1, 'xXYZ');
        for (let u = 0; u < 3; u++)
          K.sash(
            mb,
            lerp(a + 0.15, b - 0.15, u / 3),
            0.05,
            lerp(a + 0.15, b - 0.15, (u + 1) / 3) - 0.08,
            2.35,
            D2 + 0.12,
            { t: 0.05, rec: 0, hex: 0x8c5f4e, glass: 'store' },
          );
        K.lantern(mb, a + 0.4, 2.15, D2 + 0.75, 0.2, {}, 0);
      }
    });
  }
  s.put({ ...hall, z0: hall.z1 + 0.9, z1: hall.z1 + ap - 0.8 }, 'b', (mb, lod, t, w, d) =>
    truckRow(mb, lod, t, w, Math.min(d, 9), {
      ids: ['truck_fridge', 'truck_kei', 'truck_box', 'truck_kei', 'van_delivery'],
      pitch: 3,
      fill: 0.55,
    }),
  );
  if (bk > 9)
    s.put({ ...hall, z0: hall.z0 - bk + 0.5, z1: hall.z0 - 0.9 }, 'f', (mb, lod, t, w, d) =>
      truckRow(mb, lod, t, w, d, { ids: ['truck_fridge', 'truck_box'], pitch: 3.2, fill: 0.4 }),
    );
}
/** Wrapped new car, 34 triangles, front +z. */
const CARS = [0xf4f4f0, 0xdfe5ea, 0xb9c4cf, 0xd9534a, 0x3f7fc4, 0x64748c, 0x8fc0d8, 0xf0c24a, 0x7fae90];
function newCar(mb, lod, x, z, hex, wrap) {
  if (lod) {
    mb.use(hex, M.PLAIN).box(x - 0.85, 0.35, z - 2.1, x + 0.85, 1.2, z + 2.1, 'xXYzZ');
    return;
  }
  const P = [
      [-2.1, 0.3],
      [2.1, 0.3],
      [2.1, 0.78],
      [1.05, 0.95],
      [0.35, 1.45],
      [-1.2, 1.45],
      [-1.85, 0.98],
      [-2.1, 0.9],
    ],
    w = 0.85;
  for (let i = 1; i < P.length; i++) {
    const a = P[i],
      b = P[(i + 1) % P.length],
      gl = i === 3 || i === 5;
    mb.use(gl ? 0x7fa8c4 : wrap && (i === 2 || i === 4) ? WHITE : hex, gl ? M.GLASS : M.PLAIN).quad(
      [x - w, a[1], z + a[0]],
      [x + w, a[1], z + a[0]],
      [x + w, b[1], z + b[0]],
      [x - w, b[1], z + b[0]],
    );
  }
  for (const e of [-1, 1]) {
    const X = x + e * w,
      T = (i, j, k, c, m = M.PLAIN) => {
        mb.use(c, m);
        const A = [X, P[i][1], z + P[i][0]],
          B = [X, P[j][1], z + P[j][0]],
          C = [X, P[k][1], z + P[k][0]];
        e > 0 ? mb.tri(A, C, B) : mb.tri(A, B, C);
      };
    T(0, 1, 2, hex);
    T(0, 2, 7, hex);
    T(7, 2, 3, hex);
    T(7, 3, 6, hex);
    T(6, 3, 4, 0x7fa8c4, M.GLASS);
    T(6, 4, 5, 0x7fa8c4, M.GLASS);
    mb.use(TYRE, M.PLAIN);
    for (const c of [-1.3, 1.3]) K.at(mb, X + e * 0.02, 0.33, z + c, (e * PI) / 2, () => K.disc(mb, 0, 0, 0, 0.33, 7));
  }
}
/** Yard full of new cars waiting for the ship, with inspection hall and light masts; or a parking deck beside it. */
function planCars(s) {
  const { r } = s,
    L = lay(s, { strip: 4.5 }),
    m = L.main,
    deck = s.fl > 1 && wx(m) > 58,
    H = 6.4,
    [hw, r1] = cut(m, L.near, clamp(wx(m) * 0.2, 13, 26), 1.6),
    hall = { ...hw, z0: hw.z0 + dz(hw) * 0.35, z1: hw.z1 - Math.min(9, dz(hw) * 0.2) };
  frontage(s, L, { names: [115, 112] });
  vol(s, hall, {
    H,
    skin: pickSkin(s, H),
    roof: { kind: r.pick(['span', 'flat', 'barrel']), axis: 'z', rise: 1.8, gear: ['solar'] },
    on: {
      f: [
        ['gates', { n: 2, w: 3.4, h: 3.4 }],
        ['sign', { names: [115, 112] }],
      ],
      [L.away]: [
        ['gates', { n: 2, w: 3.4, h: 3.2 }],
        ['windows', {}],
      ],
      [L.near]: [['life']],
      b: [['gates', { n: 1 }]],
    },
  });
  let yard = r1;
  if (deck) {
    let dq;
    const sd = r.chance(dz(r1) > 44 ? 0.5 : 0) ? 'b' : L.away;
    [dq, yard] = cut(r1, sd, Math.min(34, (sd === 'b' ? dz(r1) : wx(r1)) * 0.45), 6);
    if (dz(dq) < 16 || wx(dq) < 16) yard = r1;
    else carDeck(s, dq, clamp(s.fl, 2, 6));
  }
  const rowD = 4.75,
    pair = rowD * 2,
    aisle = 5.6,
    wide = 2.15;
  s.put(
    yard,
    'b',
    (mb, lod, t, w, d) => {
      const n = Math.floor((d - 1) / (pair + aisle)),
        rows = [];
      let z = -d / 2 + 0.6;
      for (let i = 0; i < n; i++) {
        rows.push([z, pair]);
        z += pair + aisle;
      }
      if (d / 2 - z > pair + 0.2) rows.push([z, pair]);
      else if (d / 2 - z > rowD + 0.2) rows.push([z, rowD]);
      let left = lod ? (lod > 1 ? 0 : 70) : 330,
        props = 34;
      const nx = Math.floor((w - 1) / wide),
        cross = nx > 26 ? [Math.floor(nx * 0.33), Math.floor(nx * 0.66)] : nx > 14 ? [nx >> 1] : [];
      for (const [z0, dd] of rows.reverse())
        for (let j = dd > 6 ? 1 : 0; j >= 0; j--) {
          let c = t.pick(CARS),
            full = t.f(0.45, 1),
            id = t.pick(['car_suv', 'car_compact', 'car_sedan', 'car_kei', 'car_wagon', 'car_minivan']);
          for (let i = 0; i < nx; i++) {
            if (t.chance(0.16)) {
              c = t.pick(CARS);
              full = t.f(0.2, 1.1);
            }
            const x = -w / 2 + 0.5 + (i + 0.5) * wide,
              on = t.chance(full),
              wr = t.chance(0.7),
              sd = t.i(1, 999);
            if (cross.some((k) => i === k || i === k + 1 || i === k + 2) || !on) continue;
            const zc = z0 + (j + 0.5) * rowD;
            if (props > 0 && lod < 2) {
              props--;
              K.prop(mb, id, x, 0, zc, 0, 1, sd);
            } else if (left > 0) {
              left--;
              newCar(mb, lod, x, zc, c, wr);
            }
          }
        }
      if (lod) return;
      mb.use(LINE, M.PLAIN);
      for (const [z0, dd] of rows) {
        mb.box(-w / 2 + 0.4, MARK, z0 - 0.12, w / 2 - 0.4, MARK, z0 - 0.02, 'Y');
        mb.box(-w / 2 + 0.4, MARK, z0 + dd + 0.02, w / 2 - 0.4, MARK, z0 + dd + 0.12, 'Y');
      }
    },
    2,
  );
  if (dz(yard) > 26)
    s.part((mb, lod) => {
      const n = clamp(Math.round(wx(yard) / 45), 1, 4),
        z = yard.z0 + 0.6 + pair + aisle / 2;
      for (let i = 0; i < n; i++) mast(mb, lod, lerp(yard.x0, yard.x1, (i + 0.5) / n), z, 18);
    });
  s.solid(yard, 1.3, 0xb5c4d0, 0xb9c4cf);
  const fr = { ...hw, z0: hall.z1 + 1 };
  if (dz(fr) > 5) workers(s, fr, 2);
  const bh = { ...hw, z1: hall.z0 - 2 };
  if (dz(bh) > 14)
    s.put({ x0: mx(bh) - 1.6, x1: mx(bh) + 1.6, z0: bh.z0 + 0.5, z1: bh.z1 }, 'b', (mb, lod, t, w, d) => {
      if (d > 17.5) K.prop(mb, 'truck_carrier', 0, 0, 0, t.chance(0.5) ? 0 : PI, 1, 3);
    });
}
/** Open parking deck of steel and concrete. */
function carDeck(s, q, n) {
  const fh = 2.9,
    H = n * fh,
    hx = mixHex(s.wall, WHITE, 0.4);
  s.solid(q, H + 1, hx, 0xc3ccd2);
  s.vols.push({ q, H });
  s.part((mb, lod, t) => {
    if (lod > 1) {
      for (const k of 'frbl') wall(mb, q, k, -s.drop, H + 0.9, M.PARKING_DECK, hx, 7, fh);
      mb.use(0xb9c0c6, M.ROOF_FLAT).box(q.x0, H + 0.9, q.z0, q.x1, H + 0.9, q.z1, 'Y');
      return;
    }
    for (let k = 1; k <= n; k++) {
      const y = k * fh;
      mb.use(0xc9d0d4, M.CONCRETE).box(q.x0, y - 0.35, q.z0, q.x1, y, q.z1, 'xXyYzZ');
      mb.use(k % 2 ? hx : s.acc, M.METAL_PANEL);
      K.strip(
        mb,
        [
          [q.x0 + 0.16, q.z1 - 0.16],
          [q.x1 - 0.16, q.z1 - 0.16],
          [q.x1 - 0.16, q.z0 + 0.16],
          [q.x0 + 0.16, q.z0 + 0.16],
        ],
        0.12,
        y + 0.12,
        y + 1,
        { closed: true, bottom: !lod },
      );
    }
    const nx = clamp(Math.round(wx(q) / 8), 2, 7),
      nz = clamp(Math.round(dz(q) / 8), 2, 7);
    mb.use(0xb9c4cc, M.PLAIN);
    for (let i = 0; i <= nx; i++)
      for (let j = 0; j <= nz; j++)
        if (i === 0 || j === 0 || i === nx || j === nz) {
          if (lod && (i % 2 || j % 2)) continue;
          for (let k = 0; k < n; k++)
            mb.cbox(
              lerp(q.x0 + 0.55, q.x1 - 0.55, i / nx),
              k * fh,
              lerp(q.z0 + 0.55, q.z1 - 0.55, j / nz),
              0.32,
              fh - 0.35,
              0.32,
              'xXzZ',
            );
        }
    let left = lod ? 0 : 70;
    const nc = Math.floor((wx(q) - 2) / 2.3);
    for (let k = n; k >= 0; k--)
      for (const z of [q.z1 - 3, q.z0 + 3])
        for (let i = 0; i < nc; i++) {
          const on = t.chance(0.6),
            c = t.pick(CARS),
            at = Math.abs((((((i + 0.5) * 2.3 + 0.45) / (wx(q) - 1.1)) * nx) % 1) - 0.5) < 0.36;
          if (on && left > 0 && at) {
            left--;
            K.at(mb, 0, k * fh, 0, 0, () => newCar(mb, 0, q.x0 + 1 + (i + 0.5) * 2.3, z, c, true));
          }
        }
  }, 2);
}
/** Ship repair: slipway with a hull on blocks under a jib crane, tall hall with sliding doors, plate yard. */
function planShip(s) {
  const { r } = s,
    L = lay(s, { strip: 4.4 }),
    m = L.main,
    wide = wx(m) > 62,
    H = clamp(9 + s.fl * 3.4, 12, 22),
    hw = clamp(wx(m) * (wide ? 0.4 : 0.52), 16, 40),
    [hq0, r1] = cut(m, L.away, hw, 2),
    hq = { ...hq0, z1: hq0.z1 - clamp(dz(m) * 0.2, 5, 16) };
  s.kind = 'concrete';
  frontage(s, L, { names: NAME.ship });
  const n = wx(hq) > 28 ? 2 : 1;
  parts(hq, 'x', n, 0).forEach((q, i) =>
    vol(s, q, {
      H: H - i * 2.6,
      skin: 'strip',
      roof: { kind: 'span', axis: 'z', rise: 2.6, lights: 8, vents: 4 },
      on: {
        f: [
          [
            (f, t) => {
              const w = f.L * 0.74,
                h = f.H - 3.4,
                x = f.L / 2,
                op = t.chance(0.6);
              f.put(x, w + 0.5, 0, h + 0.6, 0.5, (mb) => {
                if (f.lod > 1) return;
                const p = w / 4;
                mb.use(STEEL, M.PLAIN).box(x - w / 2 - 0.2, h, 0, x + w / 2 + 0.2, h + 0.4, 0.5, 'xXyYZ');
                for (let j = 0; j < 4; j++) {
                  const o = op && (j === 1 || j === 2),
                    z = f.lod ? 0.14 : j % 2 ? 0.24 : 0.12;
                  if (o) {
                    mb.use(0x64748c, M.PLAIN).box(x - w / 2 + j * p, 0, 0.04, x - w / 2 + (j + 1) * p, h, 0.04, 'Z');
                    continue;
                  }
                  mb.use(j % 2 ? s.acc : mixHex(s.acc, WHITE, 0.25), M.CORRUGATED).box(
                    x - w / 2 + j * p + 0.02,
                    0.05,
                    0,
                    x - w / 2 + (j + 1) * p - 0.02,
                    h,
                    z,
                    'xXyZ',
                  );
                }
              });
            },
          ],
          ['sign', { names: NAME.ship, w: f0(wx(q)) }],
        ],
        l: [['life'], ['gates', { n: 1 }]],
        r: [['life'], ['gates', { n: 1 }]],
        b: [['gates', { n: 1 }], ['life']],
      },
    }),
  );
  const slip = { ...r1, z0: r1.z0 + 1, z1: r1.z1 - 3 },
    sw = Math.min(wx(slip), 30),
    Q = L.near === 'r' ? { ...slip, x1: slip.x0 + sw } : { ...slip, x0: slip.x1 - sw },
    len = clamp(dz(Q) - 4, 18, 62),
    rt = L.near === 'r',
    jx = rt ? Math.min(Q.x1 - 1.9, s.X - 5.3) : Math.max(Q.x0 + 1.9, -s.X + 5.3),
    fw = Math.abs(jx - (rt ? Q.x0 : Q.x1)) - 2.2,
    beam2 = clamp(Math.min(len * 0.17, (fw - 4.6) / 2), 2.2, 5.6),
    hh = clamp(beam2 * 1.7, 4, 9.5),
    cz = mz(Q),
    cx = rt ? Q.x0 + fw / 2 : Q.x1 - fw / 2,
    up = r.pick([0x2f5f9c, 0x3f78b5, 0x4f9a78, 0xf0eee8, 0x55657e, 0xc9543f]),
    bow = r.chance(0.6) ? 1 : -1;
  s.solid(rect(cx - beam2, cz - len / 2, cx + beam2, cz + len / 2), hh + 1.5, up, 0xc98a6a);
  s.part((mb, lod, t) => hull(mb, lod, t, cx, cz, len, beam2, hh, up, bow, s.drop), 2);
  s.area(Q, 'concrete', 0xc6cbcd);
  const jz = cz + r.f(-0.2, 0.2) * len,
    jh = r.f(20, 30),
    ja = r.f(-0.7, 0.7) + (rt ? -PI / 2 : PI / 2),
    jc = r.pick([0xf2b33c, 0xe5522f, 0x3f8fc4]),
    jr = Math.min(
      28,
      (s.X - 1 + (rt ? jx : -jx)) / Math.abs(Math.sin(ja)),
      (s.Z - 1 - Math.abs(jz)) / Math.max(0.05, Math.abs(Math.cos(ja))),
    );
  s.part((mb, lod) => jib(mb, lod, jx, jz, jh, jr, ja, jc));
  const left = L.near === 'r' ? { ...slip, x0: Q.x1 + 1.5 } : { ...slip, x1: Q.x0 - 1.5 };
  if (wx(left) > 8) {
    const [a, b] = cut(left, 'b', dz(left) * 0.45, 5);
    s.put(a, 'b', (mb, lod, t, w, d) => plateYard(mb, lod, t, w, d));
    s.put({ ...b, z1: b.z0 + Math.min(dz(b), 14) }, 'b', (mb, lod, t, w, d) => sections(mb, lod, t, w, d, up));
  }
  const fr = { ...hq, z0: hq.z1 + 1.5, z1: m.z1 };
  if (dz(fr) > 4)
    s.put(
      { ...fr, x0: fr.x0 + 1, x1: fr.x0 + Math.min(wx(fr) * 0.35, 9), z1: fr.z0 + Math.min(3, dz(fr)) },
      'b',
      (mb, lod, t, w, d) => goodsYard(mb, lod, t, w, d, 0.8),
    );
}
const f0 = (w) => clamp(w * 0.5, 4, 12);
/** Ship's hull on keel blocks: length along z, bow towards +z (bow = 1) or -z. */
function hull(mb, lod, r, cx, cz, len, B, H, up, bow, drop) {
  const n = lod > 1 ? 4 : lod ? 6 : 12,
    y0 = lod > 1 ? -drop : 1.3,
    prof = [
      [0.05, 0],
      [0.62, 0.05],
      [0.93, 0.3],
      [1, 0.52],
      [1.02, 0.56],
      [1.05, 1],
    ],
    K1 = lod > 1 ? [0, 3, 5] : [0, 1, 2, 3, 4, 5],
    hb = (t) => B * Math.min(1, t < 0.12 ? 0.72 + t * 2.3 : 1, Math.pow(Math.max(0, (1 - t) * 2.6), 0.62)),
    sheer = (t) => H * (1 + Math.max(0, t - 0.55) * 0.42);
  const P = (i, k, e) => {
    const t = i / n,
      q = prof[k],
      w = Math.max(0.05, hb(t) * (q[0] * (t > 0.7 ? lerp(1, 0.35 + 0.65 * q[1], (t - 0.7) / 0.3) : 1))),
      rake = t > 0.7 ? ((t - 0.7) / 0.3) * q[1] * len * 0.045 : 0;
    return [e * w, y0 + q[1] * sheer(t), -len / 2 + t * len * 0.955 + rake];
  };
  K.at(mb, cx, 0, cz, bow > 0 ? 0 : PI, () => {
    for (const e of [-1, 1])
      for (let i = 0; i < n; i++)
        for (let a = 0; a + 1 < K1.length; a++) {
          const k = K1[a],
            l = K1[a + 1],
            A = P(i, k, e),
            B2 = P(i + 1, k, e),
            C = P(i + 1, l, e),
            D = P(i, l, e);
          mb.use(l <= 3 ? 0xb9584a : k === 3 && l === 4 ? WHITE : up, M.PLAIN);
          e > 0 ? mb.quad(B2, A, D, C) : mb.quad(A, B2, C, D);
        }
    for (let a = 0; a + 1 < K1.length; a++) {
      const k = K1[a],
        l = K1[a + 1];
      mb.use(l <= 3 ? 0xb9584a : up, M.PLAIN).quad(P(0, k, 1), P(0, k, -1), P(0, l, -1), P(0, l, 1));
      mb.quad(P(n, k, -1), P(n, k, 1), P(n, l, 1), P(n, l, -1));
    }
    mb.use(0xc98a6a, M.PLAIN);
    for (let i = 0; i < n; i++) {
      const dn = lod ? 0 : 0.7,
        f = (p) => [p[0] * 0.985, p[1] - dn, p[2]];
      mb.quad(f(P(i, 5, -1)), f(P(i, 5, 1)), f(P(i + 1, 5, 1)), f(P(i + 1, 5, -1)));
      if (lod) continue;
      mb.use(PALE, M.PLAIN);
      for (const e of [-1, 1]) {
        const A = P(i, 5, e),
          C = P(i + 1, 5, e),
          a = f(A),
          c = f(C);
        e > 0
          ? mb.quad(a, c, [C[0] * 0.985, C[1], C[2]], [A[0] * 0.985, A[1], A[2]])
          : mb.quad(c, a, [A[0] * 0.985, A[1], A[2]], [C[0] * 0.985, C[1], C[2]]);
      }
      mb.use(0xc98a6a, M.PLAIN);
    }
    const d = y0 + H - (lod ? 0 : 0.7),
      z = -len * 0.3,
      sw = B * 1.15,
      sl = clamp(len * 0.16, 3.5, 9);
    mb.use(WHITE, M.PLAIN);
    if (lod > 1) {
      mb.cbox(0, d, z, sw, H * 0.62, sl);
      return;
    }
    mb.facadeBox(-sw / 2, z - sl / 2, sw / 2, z + sl / 2, d, d + 2.5, M.WIN_SMALL, 2, 2.5, WHITE);
    mb.use(PALE, M.PLAIN).cbox(0, d + 2.5, z, sw + 0.6, 0.12, sl + 0.8, 'xXyYzZ');
    mb.facadeBox(-sw * 0.4, z - sl * 0.2, sw * 0.4, z + sl * 0.42, d + 2.62, d + 4.8, M.WIN_RIBBON, 1.6, 2.2, WHITE);
    mb.use(up, M.PLAIN).cbox(0, d + 4.8, z + sl * 0.11, sw * 0.9, 0.15, sl * 0.75, 'xXyYzZ');
    if (lod) return;
    mb.use(YEL, M.PLAIN).cyl(0, d + 2.62, z - sl * 0.36, 0.55, 2.4, 10);
    mb.use(PALE, M.PLAIN).cyl(0, d + 4.95, z + sl * 0.1, 0.09, 4, 5);
    mb.cbox(0, d + 7, z + sl * 0.1, 1.8, 0.1, 0.1, 'xXyYzZ');
    mb.use(0xd3a93a, M.PLAIN).cyl(0, d, len * 0.12, 0.2, 5, 6);
    K.beam(mb, [0, d + 4.4, len * 0.12], [0, d + 3.2, len * 0.12 - Math.min(9, len * 0.2)], 0.2, 0.25);
    mb.use(0xb98a5e, M.WOOD);
    for (let i = 0; i < 9; i++) mb.cbox(0, 0, lerp(-len * 0.42, len * 0.3, i / 8), 1.2, 1.3, 0.6, 'xXzZ');
    mb.use(STEEL, M.PLAIN);
    for (let i = 0; i < 7; i++)
      for (const e of [-1, 1]) {
        const zz = lerp(-len * 0.36, len * 0.22, i / 6);
        K.beam(mb, [e * (B + 0.9), 0, zz], [e * B * 0.96, y0 + H * 0.34, zz], 0.16, 0.16, false);
      }
    if (H > 4.5)
      for (const e of r.chance(0.5) ? [-1] : [1, -1]) {
        const x = e * (B * 1.05 + 1.3),
          z0 = -len * 0.2,
          m = clamp(Math.round((len * 0.4) / 2.4), 3, 9),
          t = Math.floor((y0 + H) / 2);
        mb.use(0xc9d2d8, M.PLAIN);
        for (let i = 0; i <= m; i++)
          for (const a of [0, 0.95]) mb.cbox(x + e * a, 0, z0 + i * 2.4, 0.07, t * 2 + 1, 0.07, 'xXzZ');
        for (let j = 1; j <= t; j++) {
          mb.use(0xd3ae82, M.WOOD).box(
            x + (e < 0 ? -1 : 0.05),
            j * 2 - 0.08,
            z0 + 0.05,
            x + (e < 0 ? -0.05 : 1),
            j * 2,
            z0 + m * 2.4 - 0.05,
            'xXyYzZ',
          );
          mb.use(0xc9d2d8, M.PLAIN).cbox(x + e * 0.98, j * 2 + 0.9, z0 + m * 1.2, 0.05, 0.06, m * 2.4, 'xXyYzZ');
        }
      }
  });
}
/** Level luffing jib crane on a portal. */
function jib(mb, lod, x, z, h, reach2, yaw, hex) {
  K.at(mb, x, 0, z, 0, () => {
    mb.use(hex, M.PLAIN);
    for (const a of [-1.3, 1.3])
      for (const b of [-1.9, 1.9])
        if (lod) mb.cbox(a, 0, b, 0.5, h * 0.35, 0.5, 'xXzZ');
        else {
          K.beam(mb, [a, 0.9, b], [a * 0.75, h * 0.35, b * 0.65], 0.42, 0.42, false);
          mb.use(DARK, M.PLAIN).cbox(a, 0, b, 0.6, 0.9, 1.4, 'xXzZY');
          mb.use(hex, M.PLAIN);
        }
    mb.cbox(0, h * 0.35, 0, 2.9, 0.7, 3.4, 'xXyYzZ');
    mb.use(PALE, M.PLAIN).cyl(0, h * 0.35 + 0.7, 0, 1, h * 0.2, lod ? 6 : 12, { cap: false });
    K.at(mb, 0, h * 0.55 + 0.7, 0, yaw, () => {
      mb.use(hex, M.METAL_PANEL).box(-1.3, 0, -3.6, 1.3, 2.6, 1.4, 'xXyYzZ');
      mb.use(hex, M.PLAIN);
      for (const e of [-0.6, 0.6]) K.beam(mb, [e, 2.6, -1.4], [e * 0.3, h * 0.45, -0.4], 0.3, 0.3, false);
      const T = [0, h * 0.42, reach2];
      for (const e of lod ? [0] : [-0.7, 0.7]) K.beam(mb, [e, 1.2, 1.5], [e * 0.3, T[1], T[2]], 0.28, 0.4);
      if (lod) return;
      K.beam(mb, [0, h * 0.45, -0.4], [0, T[1] + 0.3, T[2] - 0.4], 0.14, 0.14, false);
      for (let i = 1; i < 6; i++) {
        const t = i / 6;
        mb.cbox(0, lerp(1.2, T[1], t) - 0.08, lerp(1.5, T[2], t), 1.4 - t * 0.9, 0.14, 0.14, 'yYzZ');
      }
      mb.use(0x9fd0e8, M.GLASS).box(1.3, 0.4, 0, 2.3, 2.2, 1.7, 'XyYzZ');
      mb.use(DARK, M.PLAIN).box(-1.4, 0.2, -4.6, 1.4, 1.8, -3.6, 'xXyYzZ');
      const hk = h * 0.2;
      mb.cbox(0, T[1] - hk, T[2], 0.07, hk, 0.07, 'xXzZ');
      mb.use(YEL, M.PLAIN).cbox(0, T[1] - hk - 0.6, T[2], 0.5, 0.6, 0.4, 'xXyYzZ');
    });
  });
}
function plateYard(mb, lod, r, w, d) {
  if (lod) return;
  const n = clamp(Math.floor(w / 3.4), 1, 8),
    m = clamp(Math.floor(d / 7), 1, 5);
  for (let i = 0; i < n; i++)
    for (let j = 0; j < m; j++) {
      const h = r.f(0.2, 1.1),
        on = r.chance(0.75),
        x = -w / 2 + (i + 0.5) * (w / n),
        z = -d / 2 + (j + 0.5) * (d / m);
      if (!on) continue;
      mb.use(r.pick([0xb98a6a, 0xb5705a, 0x8fa6b8]), M.RUST).cbox(x, 0.2, z, 2.4, h, 6, 'xXyYzZ');
      mb.use(0xb98a5e, M.WOOD);
      for (const e of [-2, 2]) mb.cbox(x, 0, z + e, 2.6, 0.2, 0.25, 'xXzZ');
    }
}
/** Hull sections waiting on trestles. */
function sections(mb, lod, r, w, d, hex) {
  const n = clamp(Math.floor(w / 9), 1, 4);
  for (let i = 0; i < n; i++) {
    const x = -w / 2 + (i + 0.5) * (w / n),
      a = Math.min(6.4, w / n - 1.6),
      h = r.f(2.4, 4.4),
      b = Math.min(d - 2, r.f(5, 8)),
      c = r.chance(0.5) ? hex : 0xb9695a;
    mb.use(c, M.PLAIN).box(x - a / 2, 0.8, -b / 2, x - a / 2 + 0.3, 0.8 + h, b / 2, 'xXyYzZ');
    mb.box(x - a / 2 + 0.3, 0.8, -b / 2, x + a / 2, 1.1, b / 2, 'XyYzZ');
    if (lod) continue;
    mb.use(mixHex(c, WHITE, 0.25), M.PLAIN);
    for (let k = 0; k < 5; k++) {
      const z = lerp(-b / 2 + 0.3, b / 2 - 0.3, k / 4);
      mb.box(x - a / 2 + 0.3, 1.1, z - 0.06, x + a / 2 - 0.2, 1.75, z + 0.06, 'XYzZ');
      mb.box(x - a / 2 + 0.3, 1.75, z - 0.06, x - a / 2 + 0.9, 0.7 + h, z + 0.06, 'XYzZ');
    }
    mb.use(STEEL, M.PLAIN);
    for (const u of [-1, 1]) for (const v of [-1, 1]) mb.cbox(x + u * a * 0.38, 0, v * b * 0.36, 0.3, 0.8, 0.3, 'xXzZ');
  }
}
/** Brick bonded warehouses with gables, iron doors above each other and hoists; in better times cafes move in. */
function planBrick(s) {
  const { r } = s,
    L = lay(s, { strip: 5 }),
    m = L.main;
  s.kind = 'setts';
  s.hex = 0xc3bfb8;
  s.brick = K.vary(r, r.pick(BRICK), 0.05);
  s.fence = r.chance(0.6) ? { kind: 'low', h: 1.7, sides: 'rbl' } : null;
  const cafe = s.int > 0.45 && r.chance(0.7),
    fl = s.fl,
    fh = s.fh,
    H = fl * fh + 0.4,
    slate = K.vary(r, r.pick([0x5f6f88, 0x6d7a8c, 0x7a6a78, 0x4f6a72, 0x8c5f4e]), 0.04),
    axis = r.pick(['z', 'z', 'x']),
    D = dz(m),
    two = axis === 'x' && D > 48,
    fr = clamp(D * 0.16, 3, 12),
    body = cut(cut(m, L.near, wx(L.gate) * 0.9)[1], 'f', fr)[1];
  frontage(s, L, { names: NAME.bond, cars: !cafe });
  const band = 0xf0e6d2,
    on = (n, gable) => [[(f, t) => ironDoors(f, t, s, n, gable, cafe)]];
  const Q =
    axis === 'z'
      ? parts(body, 'x', clamp(Math.round(wx(body) / r.f(13, 18)), 1, 10), 0)
      : two
        ? parts(body, 'z', 2, 9)
        : [cut(body, 'b', Math.min(D * 0.75, 26))[0]];
  const gapped = axis === 'z' && Q.length > 3 && r.chance(0.6) ? Q.length >> 1 : -1;
  Q.forEach((q0, i) => {
    let q = q0;
    if (i === gapped) return;
    const h = axis === 'z' ? H + (i % 3 === 1 ? 0.0 : 0) : H,
      w = axis === 'z' ? wx(q) : dz(q),
      rise = w * r.f(0.2, 0.26);
    if (axis === 'z') q = { ...q, z1: q.z1 - (i % 2 ? 0.0 : 0) };
    const solo =
      axis === 'z'
        ? (i === 0 || i - 1 === gapped ? 'l' : '') + (i === Q.length - 1 || i + 1 === gapped ? 'r' : '')
        : 'lr';
    s.brick = K.vary(r, s.brick, 0.012);
    vol(s, q, {
      H: h,
      skin: 'brick',
      fh,
      roof: {
        kind: 'span',
        mat: M.ROOF_SHINGLE,
        axis,
        rise,
        hex: slate,
        lights: r.pick([0, 0, 5]),
        vents: 0,
        trim: band,
      },
      on: {
        f: on(axis === 'z' ? 1 : Math.max(1, Math.round(wx(q) / 15)), axis === 'z'),
        b: on(axis === 'z' ? 1 : Math.max(1, Math.round(wx(q) / 20)), axis === 'z'),
        ...(solo.includes('l') ? { l: [['life', { n: 2 }]] } : {}),
        ...(solo.includes('r') ? { r: [['life', { n: 2 }]] } : {}),
      },
    });
    s.part((mb, lod) => {
      if (lod) return;
      for (const k of 'frbl') {
        if (axis === 'z' && 'lr'.includes(k) && !solo.includes(k)) continue;
        K.onSide(mb, q, k, (W) => {
          mb.use(band, M.STONE);
          const a = axis === 'z' && (k === 'f' || k === 'b');
          for (let j = 1; j < fl; j++)
            mb.box(a ? 0.36 : 0, j * fh + 0.62, 0, a ? W - 0.36 : W, j * fh + 0.8, 0.07, 'xXyYZ');
          if (a) {
            mb.use(s.brick, M.BRICK);
            for (const x of [0.02, W - 0.36]) mb.box(x, 0.7, 0, x + 0.34, H - 0.3, 0.12, 'xXYZ');
            K.disc(mb.use(band, M.STONE), W / 2, H + rise * 0.42, 0.03, 0.9, 14);
            K.disc(mb.use(DARK, M.PLAIN), W / 2, H + rise * 0.42, 0.06, 0.66, 14);
          }
        });
      }
    });
  });
  if (gapped >= 0) {
    const g = Q[gapped];
    s.vols.push({ q: { ...g, z0: g.z1 - 3 }, H: 5.6 });
    s.part((mb, lod) => {
      const z0 = g.z1 - 3,
        z1 = g.z1 - 0.4;
      if (lod > 1) {
        mb.use(s.brick, M.BRICK).box(g.x0, -s.drop, z0, g.x1, 6, z1, 'YzZ');
        return;
      }
      const c = mx(g),
        w = Math.min(5, wx(g) - 3);
      mb.use(s.brick, M.BRICK).box(g.x0, 0, z0, c - w / 2, 6, z1, 'XYzZ');
      mb.box(c + w / 2, 0, z0, g.x1, 6, z1, 'xYzZ');
      mb.box(c - w / 2, 4.4, z0, c + w / 2, 6, z1, 'yYzZ');
      mb.use(band, M.STONE).box(c - w / 2 - 0.3, 6, z0 - 0.15, c + w / 2 + 0.3, 6.35, z1 + 0.15, 'xXyYzZ');
      if (!lod) mb.sign('h', 114, c, 5.2, z1 + 0.03, Math.min(4.4, w), Math.min(1.1, w / 4));
    }, 2);
    const yd = { ...g, x0: g.x0 + 1.6, x1: g.x1 - 1.6, z1: g.z1 - 6, z0: g.z0 + 1 };
    if (dz(yd) > 6)
      s.put(yd, 'b', (mb, lod, t, w, d) => {
        if (!lod) {
          for (const z of [-0.25, 0.25]) K.yardTree(mb, 0, 0, z * d, t.f(4, 6), {}, t, 0);
          if (cafe) K.cafeTables(mb, -w / 2, d * 0.32, w / 2, d / 2, 0, {}, t, 0);
          else goodsYard(mb, 0, t, w, 3, 0.4);
        }
      });
  }
  const ry = { ...body, z0: Q[0].z1 + (cafe ? 4 : 1.6), z1: m.z1 };
  if (dz(ry) > 1.8)
    s.part((mb, lod) => {
      if (lod) return;
      mb.use(0x8f9aa6, M.PLAIN);
      const z = lerp(ry.z0, ry.z1, 0.5);
      for (const e of [-0.72, 0.72]) mb.box(ry.x0, MARK, z + e - 0.05, ry.x1, MARK, z + e + 0.05, 'Y');
    });
}
/** Iron shutter doors one above the other with hoist beam (gable) and small balconies. */
function ironDoors(f, r, s, n, gable, cafe) {
  const { mb, lod } = f,
    fh = s.fh,
    col = r.pick([0x4f7a72, 0x5f6f88, 0x7a5a50, 0x3f6f8c]);
  for (let i = 0; i < n; i++) {
    const x = (f.L * (i + 0.5)) / n;
    for (let k = 0; k < s.fl; k++) {
      const y = k ? k * fh + 0.85 : 0,
        w = k ? 1.9 : 2.6,
        h = k ? 2.5 : 3;
      f.put(x, w + 1.7, Math.max(0, y - 0.24), y + h + 0.55, k ? 1.2 : 0.25, () => {
        if (lod > 1) return;
        if (lod) {
          mb.use(col, M.PLAIN).box(x - w / 2, y, 0.1, x + w / 2, y + h, 0.1, 'Z');
          return;
        }
        if (!k && cafe && f.k === 'f') {
          mb.use(col, M.PLAIN).box(x - w / 2 - 0.1, y, 0, x + w / 2 + 0.1, y + h + 0.1, 0.1, 'xXYZ');
          for (let u = 0; u < 2; u++)
            K.sash(mb, x + ((u - 1) * w) / 2 + 0.05, y + 0.05, x + (u * w) / 2 - 0.05, y + h - 0.05, 0.12, {
              t: 0.06,
              rec: 0,
              hex: col,
              glass: 'store',
            });
          K.awning(mb, x - w / 2 - 0.5, x + w / 2 + 0.5, y + h + 0.45, 0, { depth: 1.1, hex: col, drop: 0.35 }, 0);
          return;
        }
        const op = r.chance(0.4) && k ? 1 : 0;
        mb.use(0xd9cdb8, M.STONE).box(x - w / 2 - 0.25, y, 0, x + w / 2 + 0.25, y + h + 0.3, 0.05, 'xXYZ');
        mb.use(op ? 0x64748c : col, M.PLAIN).box(x - w / 2, y, 0.07, x + w / 2, y + h, 0.07, 'Z');
        if (op)
          for (const e of [-1, 1]) {
            mb.use(col, M.PLAIN).box(
              x + e * (w / 2 + 0.04),
              y + 0.05,
              0.05,
              x + e * (w / 2 + 0.75),
              y + h - 0.05,
              0.13,
              'xXyYZ',
            );
          }
        else {
          mb.use(mixHex(col, 0x3a4660, 0.3), M.PLAIN);
          for (const q of [0.3, 0.7])
            mb.box(x - w / 2 + 0.1, y + h * q, 0.07, x + w / 2 - 0.1, y + h * q + 0.12, 0.11, 'xXyYZ');
          mb.box(x - 0.03, y + 0.05, 0.07, x + 0.03, y + h * 0.3 - 0.05, 0.1, 'xXYZ');
        }
        if (k) {
          mb.use(0xc9ced0, M.STONE).box(x - w / 2 - 0.7, y - 0.2, 0, x + w / 2 + 0.7, y - 0.001, 1.05, 'xXyYZ');
          K.railing(
            mb,
            [
              [x - w / 2 - 0.62, 0.02],
              [x - w / 2 - 0.62, 0.98],
              [x + w / 2 + 0.62, 0.98],
              [x + w / 2 + 0.62, 0.02],
            ]
              .reverse()
              .reverse(),
            y,
            { kind: 'bars', h: 0.95, hex: 0x55657e, step: 0.3 },
            0,
          );
        }
      });
    }
    if (gable && !lod && f.room > 1.9) {
      const y = f.H - 0.35;
      f.mb.use(0x55657e, M.PLAIN).box(x - 0.12, y, 0.13, x + 0.12, y + 0.28, 1.7, 'xXyYzZ');
      f.mb.cbox(x, y - 1.2, 1.45, 0.05, 1.2, 0.05, 'xXzZ');
    }
  }
  if (!lod) f.put(f.L * 0.2, 0.5, 3.2, 3.8, 0.8, () => K.lampWall(mb, f.L * 0.2, 3.4, 0, 'globe'));
}

// ================================================================================================ plans: bulk goods and liquids
/** Battery of silos with headhouse, elevator tower, truck loading and belts. */
function planSilo(s) {
  const { r } = s,
    L = lay(s, { strip: 4.6 }),
    m = L.main,
    steel = r.chance(0.4),
    D = dz(m),
    W = wx(m);
  frontage(s, L, { names: NAME.bulk });
  const along = W >= D * 0.8,
    R = clamp(Math.min(W, D) * (steel ? 0.12 : 0.085), 3, steel ? 7.5 : 5),
    p = steel ? R * 2 + 1.2 : R * 2 - 0.02,
    h = steel ? r.f(11, 18) : clamp(s.fl * s.fh * r.f(1.1, 1.4), 20, 40);
  const tw = clamp(R * 1.9, 6.5, 11),
    LL = (along ? W : D) - tw - 4,
    WW = along ? D : W,
    rows = clamp(Math.floor((WW * 0.5) / p), 1, steel ? 2 : 3),
    n = clamp(Math.floor((LL * (steel ? 0.9 : 0.72)) / p), 2, 11),
    bl = n * p,
    bw = rows * p,
    hex = steel ? 0xd9e2e6 : K.vary(r, r.pick([0xf0ece0, 0xe3e8ec, 0xe9dcc6, 0xdce6e2]), 0.02),
    top = mixHex(s.roof, WHITE, 0.2);
  const S = L.S,
    q = along
      ? { x0: S > 0 ? m.x0 + 0.6 : m.x1 - 0.6 - bl, z0: m.z0 + 1 }
      : { x0: S > 0 ? m.x0 + 0.6 : m.x1 - 0.6 - bw, z0: m.z0 + 1 };
  q.x1 = q.x0 + (along ? bl : bw);
  q.z1 = q.z0 + (along ? bw : bl);
  const T = along
      ? S > 0
        ? rect(q.x1 + 0.7, q.z0, q.x1 + 0.7 + tw, q.z0 + Math.max(tw, Math.min(bw, tw * 1.3)))
        : rect(q.x0 - 0.7 - tw, q.z0, q.x0 - 0.7, q.z0 + Math.max(tw, Math.min(bw, tw * 1.3)))
      : rect(q.x0, q.z1 + 0.7, q.x0 + Math.max(tw, Math.min(bw, tw * 1.3)), q.z1 + 0.7 + tw),
    th = h + r.f(7, 13),
    stripe = r.chance(0.6) ? s.acc : 0,
    gal = steel ? 0 : 3.4,
    sg = r.pick(NAME.bulk);
  s.solid(q, h + gal, hex, top).solid(T, th, hex, top);
  s.part((mb, lod) => {
    if (lod > 1 && !steel) {
      for (const k of 'frbl') wall(mb, q, k, -s.drop, h, M.CONCRETE, hex);
      mb.use(top, M.ROOF_FLAT).box(q.x0, h, q.z0, q.x1, h, q.z1, 'Y');
      return;
    }
    const seg = lod > 1 ? 6 : lod ? 9 : 18;
    for (let i = 0; i < n; i++)
      for (let j = 0; j < rows; j++) {
        const x = along ? q.x0 + (i + 0.5) * p : q.x0 + (j + 0.5) * p,
          z = along ? q.z0 + (j + 0.5) * p : q.z0 + (i + 0.5) * p;
        if (!steel) {
          mb.use(hex, M.CONCRETE).cyl(x, 0, z, R, h, seg, { cap: false });
          if (stripe && !lod && (j === rows - 1 || i === 0 || i === n - 1))
            mb.use(stripe, M.PLAIN).cyl(x, h * 0.86, z, R + 0.04, h * 0.05, seg, { cap: false });
          continue;
        }
        mb.use(hex, M.METAL_PANEL).cyl(x, lod > 1 ? -s.drop : 0.5, z, R, h - 0.5 + (lod > 1 ? s.drop : 0), seg, {
          cap: false,
        });
        mb.use(mixHex(hex, WHITE, 0.4), M.METAL_PANEL).cyl(x, h, z, R + (lod ? 0 : 0.12), R * 0.5, seg, {
          r1: 0.5,
          capBottom: !lod,
        });
        if (lod) continue;
        mb.use(CONC, M.CONCRETE).cyl(x, 0, z, R + 0.35, 0.5, 18);
        mb.use(STEEL, M.PLAIN);
        for (let k = 1; k < 5; k++) mb.cyl(x, 0.5 + (h * k) / 5, z, R + 0.06, 0.18, 18, { cap: false });
      }
  }, 2);
  if (!steel)
    s.part((mb, lod, t) => {
      const g = grow(q, 0.35);
      if (lod < 2) mb.use(PALE, M.CONCRETE).box(g.x0, h, g.z0, g.x1, h + 0.5, g.z1, 'xXyYzZ');
      const gw = Math.min(bw - 1, 6),
        G = along
          ? rect(q.x0 + 0.6, mz(q) - gw / 2, q.x1 + (S > 0 ? 0.7 : -0.6), mz(q) + gw / 2)
          : rect(mx(q) - gw / 2, q.z0 + 0.6, mx(q) + gw / 2, q.z1 + 0.7);
      if (along && S < 0) {
        G.x0 = q.x0 - 0.7;
        G.x1 = q.x1 - 0.6;
      }
      mb.facadeBox(
        G.x0,
        G.z0,
        G.x1,
        G.z1,
        lod > 1 ? h : h + 0.5,
        h + gal + 0.5,
        M.WIN_SMALL,
        5,
        3,
        mixHex(hex, WHITE, 0.3),
      );
      mb.use(top, M.ROOF_METAL).box(
        G.x0 - 0.2,
        h + gal + 0.5,
        G.z0 - 0.2,
        G.x1 + 0.2,
        h + gal + 0.75,
        G.z1 + 0.2,
        lod ? 'xXzZY' : 'xXyYzZ',
      );
      if (lod) return;
      K.sheet(
        mb.use(0xd3a93a, M.PLAIN),
        [
          [g.x0 + 0.1, g.z0 + 0.1],
          [g.x0 + 0.1, g.z1 - 0.1],
          [g.x1 - 0.1, g.z1 - 0.1],
          [g.x1 - 0.1, g.z0 + 0.1],
        ],
        h + 1.4,
        h + 1.47,
        true,
      );
      mb.use(mixHex(hex, STEEL, 0.25), M.CONCRETE);
      for (let i = 1; i < n; i++) {
        const c = (along ? q.x0 : q.z0) + i * p;
        if (along) mb.box(c - 0.5, 0, q.z1 - R - 0.1, c + 0.5, h, q.z1 - R * 0.52, 'xXZ');
        else mb.box(q.x1 - R - 0.1, 0, c - 0.5, q.x1 - R * 0.52, h, c + 0.5, 'zZX');
      }
    }, 2);
  vol(s, T, {
    H: th,
    skin: [
      [0, 0.6, M.CONCRETE, CONC],
      [0.6, th, steel ? M.CORRUGATED : M.WIN_SMALL, steel ? s.wall : mixHex(hex, WHITE, 0.2), 4, 4],
    ],
    fh: 4,
    roof: { kind: 'flat', gear: ['none'], h: 0.8 },
    on: {
      f: [
        ['sign', { names: [sg], w: wx(T) * 0.8 }],
        ['gates', { n: 1, w: 3.2, h: 3.6, awn: false }],
      ],
    },
  });
  if (steel)
    s.part((mb, lod) => {
      if (lod > 1) return;
      for (let j = 0; j < rows; j++) {
        const y = h + R * 0.5 + 1.2,
          A = along ? [S > 0 ? T.x0 : T.x1, y, q.z0 + (j + 0.5) * p] : [q.x0 + (j + 0.5) * p, y, T.z0],
          B = along ? [S > 0 ? q.x0 + p * 0.4 : q.x1 - p * 0.4, y, A[2]] : [A[0], y, q.z0 + p * 0.4];
        if (along ? A[2] > T.z1 - 1 : A[0] > T.x1 - 1) A[along ? 2 : 0] -= 0;
        belt(mb, lod, A, B, { w: 1.2, h: 1.1, hex: YEL, legs: false });
        for (let i = 0; i < n; i++) {
          const c = along ? q.x0 + (i + 0.5) * p : q.z0 + (i + 0.5) * p;
          mb.use(STEEL, M.PLAIN).cbox(
            along ? c : A[0],
            h + R * 0.42,
            along ? A[2] : c,
            0.8,
            y - 0.55 - h - R * 0.42,
            0.8,
            'xXzZ',
          );
        }
      }
    });
  // yard in front: intake shed, truck loading, small store
  const yd = along
    ? { ...m, z0: Math.max(q.z1, T.z1) + 3 }
    : { x0: S > 0 ? Math.max(q.x1, T.x1) + 3 : m.x0, x1: S > 0 ? m.x1 : m.x0 + 0, z0: m.z0, z1: m.z1 };
  if (!along && S < 0) {
    yd.x0 = m.x0;
    yd.x1 = Math.min(q.x0, T.x0) - 3;
  }
  if (wx(yd) > 9 && dz(yd) > 9) {
    const [a, b] =
        wx(yd) > dz(yd)
          ? cut(yd, S > 0 ? 'r' : 'l', Math.min(13, wx(yd) * 0.4), 3)
          : cut(yd, 'f', Math.min(17, dz(yd) * 0.4), 3),
      iw = Math.min(7, wx(a) - 1),
      id = Math.min(15, dz(a) - 1),
      I = rect(mx(a) - iw / 2, mz(a) - id / 2, mx(a) + iw / 2, mz(a) + id / 2);
    s.solid(I, 6.6, s.wall);
    s.part((mb, lod, t) => {
      if (lod > 1) {
        for (const k of 'frbl') wall(mb, I, k, -s.drop, 6, M.CORRUGATED, s.wall);
        mb.use(s.roof, M.ROOF_METAL).box(I.x0, 6, I.z0, I.x1, 6, I.z1, 'Y');
        return;
      }
      for (const k of 'lr') {
        wall(mb, I, k, 0, 6, M.CORRUGATED, s.wall);
        wall(mb, { x0: I.x0 + 0.1, x1: I.x1 - 0.1, z0: I.z0, z1: I.z1 }, k, 0, 6, M.CORRUGATED, s.wall);
        const e = k === 'l' ? [I.x0 + 0.1, I.x1 - 0.1] : null;
        if (e) {
          mb.use(s.wall, M.CORRUGATED).box(I.x0 + 0.1, 0, I.z0, I.x0 + 0.1, 6, I.z1, 'X');
          mb.box(I.x1 - 0.1, 0, I.z0, I.x1 - 0.1, 6, I.z1, 'x');
        }
      }
      spans(
        mb,
        lod,
        I,
        6,
        { axis: 'z', n: 1, rise: 1.2, hex: s.roof, gable: s.wall, under: true, vents: 1, lights: 0 },
        t,
      );
      K.prop(mb, 'truck_dump', mx(I), 0, mz(I), 0, 1, 3);
    }, 2);
    s.part((mb, lod) => {
      const tx = mx(T),
        tz = mz(T),
        e = Math.abs(mx(I) - tx) > Math.abs(mz(I) - tz);
      if (Math.hypot(mx(I) - tx, mz(I) - tz) < 9) return;
      const a = [mx(I), 6.6, I.z0 + 1.2],
        b = e
          ? [
              mx(I) > tx ? T.x1 + 0.02 : T.x0 - 0.02,
              Math.min(th - 4, 6.6 + Math.hypot(a[0] - tx, a[2] - tz) * 0.42),
              clamp(a[2], T.z0 + 1.5, T.z1 - 1.5),
            ]
          : [
              clamp(a[0], T.x0 + 1.5, T.x1 - 1.5),
              Math.min(th - 4, 6.6 + Math.hypot(a[0] - tx, a[2] - tz) * 0.42),
              T.z1 + 0.02,
            ];
      belt(mb, lod, a, b, { hex: mixHex(s.wall, s.acc, 0.2) });
    }, 2);
    if (wx(b) > 8 && dz(b) > 6) {
      const [o, tr] = cut(b, S > 0 ? 'l' : 'r', clamp(wx(b) * 0.3, 7, 13), 3);
      if (wx(tr) > 7 && dz(b) > 9) {
        office(s, { ...o, z0: o.z1 - Math.min(dz(o), 11), z1: o.z1 - 2.7 }, 2, {});
        s.put({ ...tr, z0: tr.z1 - Math.min(dz(tr), 17) }, 'b', (mb, lod, t, w, d) =>
          truckRow(mb, lod, t, w, d, { ids: ['truck_dump', 'truck_tanker', 'truck_flatbed'], fill: 0.45, pitch: 4 }),
        );
      } else
        s.put({ ...b, z0: b.z1 - Math.min(dz(b), 9) }, 'b', (mb, lod, t, w, d) =>
          truckRow(mb, lod, t, w, d, { ids: ['truck_dump', 'truck_flatbed'], fill: 0.5, pitch: 4 }),
        );
    }
  }
}
/** Open bulk terminal: stockpiles between concrete walls, reclaimer, transfer towers, wheel loaders. */
function planHeaps(s) {
  const { r } = s,
    L = lay(s, { strip: 4.4 }),
    m = L.main;
  s.kind = 'concrete';
  s.hex = 0xc2c5c4;
  frontage(s, L, { names: NAME.bulk });
  const [svc, ar] = cut(m, L.near, clamp(wx(m) * 0.16, 8, 17), 1.5),
    n = clamp(Math.round(dz(ar) / r.f(20, 28)), 1, 4),
    P = parts(ar, 'z', n, n > 1 ? 5.4 : 0),
    goods = r.pick([
      [
        [0x64748c, M.SOIL],
        [0x5b6880, M.SOIL],
      ],
      [
        [0xb5654e, M.SOIL],
        [0xa87650, M.SOIL],
        [0x8c5f4e, M.SOIL],
      ],
      [
        [0xdccfae, M.SAND],
        [0xc3ccd2, M.GRAVEL],
        [0xb9b2a4, M.GRAVEL],
      ],
      [
        [0xf2f0e8, M.SAND],
        [0xe9dfc0, M.SAND],
      ],
    ]),
    walls = r.chance(0.5),
    wh = 3.2,
    crane = wx(ar) > 34 && dz(ar) > 26;
  P.forEach((q, i) => {
    const w = walls ? { ...q, z0: q.z0 + 0.7, x0: q.x0 + 0.7, x1: q.x1 - 0.7 } : q,
      k = clamp(Math.round(wx(w) / (dz(w) * r.f(1.2, 2.4))), 1, 5),
      C = parts(w, 'x', k, walls ? 0.8 : 2);
    if (walls)
      s.part((mb, lod) => {
        if (lod > 1) return;
        mb.use(0xd3d8da, M.CONCRETE).box(q.x0, 0, q.z0, q.x1, wh, q.z0 + 0.6, 'xXzZY');
        C.forEach((c, j) => {
          if (j) mb.box(c.x0 - 0.7, 0, q.z0 + 0.6, c.x0 - 0.1, wh - 0.4, q.z1 - 1, 'xXZY');
        });
      });
    C.forEach((c) => {
      const g = r.pick(goods),
        h = clamp(Math.min(wx(c), dz(c)) * r.f(0.24, 0.36), 1.8, 11),
        sd = r.uint(),
        f = r.f(0.7, 1);
      if (r.chance(0.08)) return;
      s.solid(grow(c, -Math.min(wx(c), dz(c)) * 0.18), h * 0.8, g[0], g[0]);
      s.part((mb, lod) => heap(mb, lod, sd, mx(c), mz(c), (wx(c) / 2 - 0.3) * f, dz(c) / 2 - 0.4, h, g[0], g[1]), 2);
    });
    if (i < n - 1) {
      const z = q.z1 + 2.7;
      s.part((mb, lod) => {
        if (lod > 1) return;
        mb.use(0x7f8c98, M.PLAIN).box(q.x0, 0.9, z - 0.8, q.x1, 1.15, z + 0.8, 'xXyYzZ');
        if (lod) return;
        mb.use(STEEL, M.PLAIN);
        const c = clamp(Math.round(wx(q) / 6), 2, 14);
        for (let j = 0; j <= c; j++) mb.cbox(lerp(q.x0 + 0.4, q.x1 - 0.4, j / c), 0, z, 1.3, 0.9, 0.2, 'xXzZ');
        for (const e of [-2.1, 2.1])
          mb.use(0x8b99a8, M.PLAIN).box(q.x0, 0, z + e - 0.06, q.x1, 0.12, z + e + 0.06, 'xXYzZ');
      });
    }
  });
  if (crane && n > 1) {
    const i = r.i(0, n - 2),
      z = P[i].z1 + 2.7,
      al = Math.min(30, wx(ar) / 2 - 4.5),
      x = lerp(ar.x0 + al * 0.38 + 1.7, ar.x1 - al * 0.38 - 1.7, r.next()),
      hx = r.pick([0xf2b33c, 0x3f8fc4, 0xe5522f, 0x6fb45c]),
      dirx = x > mx(ar) ? -1 : 1;
    s.part((mb, lod) => reclaimer(mb, lod, x, z, al, dirx, hx));
  }
  const [a, b] = cut(svc, 'b', Math.min(11, dz(svc) * 0.28), 3),
    th = r.f(13, 20),
    T = { ...a, x1: a.x0 + Math.min(wx(a), 8), z1: a.z0 + Math.min(dz(a), 8) };
  vol(s, T, {
    H: th,
    skin: 'two',
    roof: { kind: 'span', axis: 'x', rise: 1.2, vents: 0, lights: 0 },
    on: { f: [['gates', { n: 1, w: 3 }]] },
  });
  s.part((mb, lod) => {
    const x = L.near === 'r' ? T.x0 : T.x1,
      S = L.near === 'r' ? -1 : 1;
    if (n > 1)
      belt(
        mb,
        lod,
        [x + S * 0.02, th - 3, mz(T)],
        [lerp(x, S < 0 ? ar.x0 : ar.x1, 0.35), clamp(th * 0.8, 10, 12.5), mz(T) + 0.01],
        { hex: s.wall },
      );
    if (n > 1) {
      const e = lerp(x, S < 0 ? ar.x0 : ar.x1, 0.35),
        y = clamp(th * 0.8, 10, 12.5);
      if (lod < 2)
        mb.use(STEEL, M.PLAIN).cyl(e - S * 1.1, y - 3.6, mz(T), 0.55, 2.7, lod ? 5 : 9, { r1: 0.8, cap: false });
      for (const c of [-1, 1])
        if (lod < 2)
          K.beam(mb, [e - S * 2.4, 0, mz(T) + c * 1.7], [e - S * 2.4, y - 1, mz(T) + c * 0.8], 0.32, 0.32, false);
    }
    const zz = b.z1 - 6;
    if (zz - T.z1 > 12)
      belt(mb, lod, [mx(T), th - 5, T.z1 + 0.02], [mx(T), 2.6, Math.min(zz, T.z1 + (th - 5) * 2.4)], {
        hex: mixHex(s.wall, s.acc, 0.25),
      });
  }, 2);
  const o = {
    ...b,
    z0: b.z1 - Math.min(9, dz(b) * 0.4),
    x0: L.near === 'r' ? b.x1 - Math.min(wx(b) - 0.5, 7) : b.x0,
    x1: L.near === 'r' ? b.x1 : b.x0 + Math.min(wx(b) - 0.5, 7),
  };
  if (dz(o) > 5 && L.near) {
    const free = { ...o, z1: o.z1 - 1 };
    if (wx(svc) > 14)
      office(s, L.near === 'r' ? { ...free, x0: free.x1 - 5.5 } : { ...free, x1: free.x0 + 5.5 }, 2, { room: 1 });
  }
  s.part((mb, lod, t) => {
    for (let i = 0; i < Math.min(3, n); i++) {
      const q = P[i];
      K.prop(
        mb,
        t.pick(['truck_dump', 'truck_dump', 'forklift']),
        L.near === 'r' ? svc.x0 + 2 : svc.x1 - 2,
        0,
        clamp(q.z1 - 4, T.z1 + 5 > svc.z1 - 12 ? svc.z1 - 5 : T.z1 + 5, svc.z1 - 5),
        t.chance(0.5) ? 0 : PI,
        1,
        i + 1,
      );
      break;
    }
  });
}
/** Bucket wheel reclaimer on rails, boom along +-x. */
function reclaimer(mb, lod, x, z, L, S, hex) {
  mb.use(hex, M.PLAIN);
  for (const a of [-2.6, 2.6]) for (const b of [-2.1, 2.1]) mb.cbox(x + a, 0.12, z + b, 0.6, 5.4, 0.5, 'xXzZ');
  mb.cbox(x, 5.52, z, 6.4, 0.9, 5, 'xXyYzZ');
  mb.use(PALE, M.PLAIN).cyl(x, 6.42, z, 1.5, 1.6, lod ? 6 : 12);
  mb.use(hex, M.PLAIN);
  const A = [x + S * 1.2, 8.4, z],
    B = [x + S * L, 6.6, z],
    C = [x - S * L * 0.38, 9.6, z],
    Tp = [x, 15, z];
  for (const e of lod ? [0] : [-0.9, 0.9]) {
    const o = (p) => [p[0], p[1], z + e];
    K.beam(mb, o(A), o(B), 0.3, 0.9);
    K.beam(mb, o([x, 8.4, z]), o(C), 0.3, 0.8);
    K.beam(mb, o([x, 8.6, z]), o(Tp), 0.35, 0.35);
    K.beam(mb, o(Tp), o([x + S * L * 0.72, 7.4, z]), 0.12, 0.12, false);
    K.beam(mb, o(Tp), o([C[0] + S, 9.9, z]), 0.12, 0.12, false);
  }
  mb.use(DARK, M.CONCRETE).cbox(C[0], 8.4, z, 2.4, 2.6, 2.6, 'xXyYzZ');
  K.at(mb, B[0] + S * 1.2, 6.4, z, 0, () => {
    mb.use(YEL, M.PLAIN);
    mb.push().rotateX(PI / 2);
    mb.cyl(0, -0.5, 0, 2.3, 1, lod ? 8 : 16, { capBottom: true });
    mb.pop();
    if (lod) return;
    mb.use(DARK, M.PLAIN);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU;
      mb.cbox(Math.cos(a) * 2.45, Math.sin(a) * 2.45 - 0.35, 0, 0.7, 0.7, 1.3, 'xXyYzZ');
    }
  });
  if (!lod) {
    mb.use(0x9fd0e8, M.GLASS).cbox(x + S * 2.4, 6.6, z + 2.4, 1.8, 2, 1.5, 'xXyYzZ');
    for (let i = 1; i < 9; i++) {
      const t = i / 9;
      mb.use(hex, M.PLAIN).cbox(lerp(A[0], B[0], t), lerp(A[1], B[1], t) - 0.1, z, 0.12, 0.2, 1.5, 'xXyY');
    }
  }
}
/** Domes and tent roofed stores for sugar, salt, cement and grain, fed by a belt along the ridge. */
function planDomes(s) {
  const { r } = s,
    L = lay(s, { strip: 4.6 }),
    m = L.main;
  frontage(s, L, { names: NAME.bulk });
  const [side, ar] = cut(m, L.near, clamp(wx(m) * 0.15, 8, 14), 1.5),
    domes = r.chance(0.55),
    ap = clamp(dz(ar) * 0.2, 5, 16),
    Z = cut(ar, 'f', ap)[1],
    hx = r.pick([0xf4f1ea, 0xe9ecee, 0xdce6e2, 0xf2e4d0]);
  let ty = 14,
    zc = mz(Z),
    xr = L.near === 'r' ? ar.x1 : ar.x0;
  if (domes) {
    const n = clamp(Math.floor(wx(Z) / Math.min(dz(Z), 46)), 1, 4),
      R = Math.min(wx(Z) / n / 2 - 0.8, dz(Z) / 2 - 0.5, 24),
      b = R * r.f(0.14, 0.3),
      ky = r.f(0.62, 0.86),
      X = parts(Z, 'x', n, 0).map(mx),
      c = r.chance(0.4) ? s.acc : 0;
    ty = b + R * ky + 1.4;
    X.forEach((x) => {
      s.solid(rect(x - R * 0.88, zc - R * 0.88, x + R * 0.88, zc + R * 0.88), b + R * ky * 0.8, hx, hx);
      s.part((mb, lod) => {
        const sg = lod > 1 ? 9 : lod ? 14 : 30;
        mb.use(mixHex(hx, CONC, 0.5), M.CONCRETE).cyl(x, lod > 1 ? -s.drop : 0, zc, R, b + (lod > 1 ? s.drop : 0), sg, {
          cap: false,
        });
        mb.use(hx, M.METAL_PANEL).sphere(x, b, zc, R, sg, lod > 1 ? 3 : lod ? 5 : 9, { half: true, sy: ky });
        if (lod > 1) return;
        if (c) mb.use(c, M.PLAIN).cyl(x, b - 0.9, zc, R + (lod ? 0.13 : 0.06), 0.7, sg, { cap: false });
        mb.use(PALE, M.METAL_PANEL).cyl(x, b + R * ky - 0.5, zc, 2, 1, lod ? 6 : 12);
        if (lod) return;
        K.at(mb, x, 0, zc + R + 0.02, 0, () => {
          mb.use(CONC, M.CONCRETE).box(-3, 0, -2.6, 3, 4.53, 0.5, 'xXYZ');
          K.rollerDoor(mb, -2, 2, 0, 0.5, 3.8, { hex: 0xc3ccd2, open: 0.3 }, 0);
        });
        mb.use(mixHex(hx, 0x9fb4c4, 0.4), M.PLAIN);
        for (let c2 = 0; c2 < 12; c2++)
          for (let i = 0; i < 9; i++) {
            const a = ((c2 + 0.5) / 12) * TAU,
              p = (u, o) => {
                const t = (u / 9) * 1.42;
                return [
                  x + Math.sin(a) * Math.cos(t) * (R + 0.05) + Math.cos(a) * o,
                  b + Math.sin(t) * (R + 0.05) * ky,
                  zc + Math.cos(a) * Math.cos(t) * (R + 0.05) - Math.sin(a) * o,
                ];
              },
              w = 0.16;
            mb.quad(p(i, -w), p(i, w), p(i + 1, w * (1 - i / 14)), p(i + 1, -w * (1 - i / 14)));
          }
        const N = 20;
        mb.use(STEEL, M.PLAIN);
        for (let i = 0; i < N; i++) {
          const a = (i / N) * 1.35,
            a2 = ((i + 1) / N) * 1.35,
            P = (t, o) => [x, b + Math.sin(t) * (R + o) * ky, zc + Math.cos(t) * (R + o)],
            p = P(a, 0.12),
            q = P(a2, 0.12);
          mb.box(x - 0.5, p[1], q[2], x + 0.5, q[1], p[2], 'xXYZ');
        }
      }, 2);
    });
    zc = mz(Z);
    s.part((mb, lod) => {
      const far = L.near === 'r' ? X[0] : X[n - 1];
      belt(mb, lod, [xr + (L.near === 'r' ? 1.5 : -1.5), ty, zc], [far, ty, zc + 0.01], {
        hex: mixHex(s.wall, WHITE, 0.3),
        legs: false,
      });
      if (!lod) {
        mb.use(STEEL, M.PLAIN);
        X.forEach((x) => mb.cbox(x, b + R * ky + 0.4, zc, 1.4, 0.4, 1.4, 'xXzZ'));
      }
    }, 2);
  } else {
    const n = dz(Z) > 56 ? 2 : 1,
      Q = parts(Z, 'z', n, 6),
      rise = clamp((dz(Q[0]) / 2) * r.f(0.55, 0.72), 5, 17),
      hw = 3.4;
    ty = hw + rise + 1.3;
    zc = mz(Q[n - 1]);
    Q.forEach((q, i) => {
      vol(s, q, {
        H: hw,
        skin: [
          [0, hw - 0.5, M.CONCRETE, 0xd3d8da],
          [hw - 0.5, hw, M.CORRUGATED, s.wall],
        ],
        roof: { kind: 'span', axis: 'x', rise, vents: 0, lights: 8, trim: PALE },
        on: {},
      });
      s.part((mb, lod) => {
        const z = mz(q);
        mb.use(mixHex(s.roof, WHITE, 0.35), M.CORRUGATED).box(
          q.x0 + 2,
          hw + rise - 0.6,
          z - 1.5,
          q.x1 - 2,
          hw + rise + 2.2,
          z + 1.5,
          lod ? 'xXYzZ' : 'xXYzZ',
        );
        if (lod) return;
        for (const k of 'lr')
          if ((k === 'l' ? q.x0 + s.X : s.X - q.x1) > 3)
            K.onSide(mb, q, k, (W) => {
              K.rollerDoor(mb, W / 2 - 3, W / 2 + 3, 0.1, 0.12, 5.4, { hex: s.acc, open: i ? 0.6 : 0 }, 0);
            });
      }, 2);
    });
  }
  const tw = Math.min(wx(side) - 1.5, 7),
    T = { x0: mx(side) - tw / 2, x1: mx(side) + tw / 2, z0: zc - 3.4, z1: zc + 3.4 },
    tz = Math.max(m.z0 + 0.4, T.z0);
  T.z0 = tz;
  const th = ty + 4;
  vol(s, T, {
    H: th,
    skin: 'metal',
    roof: { kind: 'flat', gear: ['none'], h: 0.6 },
    on: { f: [['gates', { n: 1, w: 3, h: 3.6, awn: false }]] },
  });
  s.part((mb, lod) => {
    const x = L.near === 'r' ? T.x0 : T.x1,
      S = L.near === 'r' ? -1 : 1;
    const e = L.near === 'r' ? ar.x1 : ar.x0;
    if (!domes)
      belt(mb, lod, [x + S * 0.02, ty - 0.3, zc], [e + S * 2.02, ty - 0.3, zc + 0.01], {
        hex: mixHex(s.wall, WHITE, 0.3),
        legs: false,
        h: 1.8,
      });
    else
      belt(mb, lod, [x + S * 0.02, ty, zc], [e - S * 1.48, ty, zc + 0.01], {
        hex: mixHex(s.wall, WHITE, 0.3),
        legs: false,
      });
  }, 2);
  const fy = { ...side, z0: T.z1 + 3 };
  if (dz(fy) > 22)
    s.put({ ...fy, z0: fy.z1 - 17 }, 'b', (mb, lod, t, w, d) =>
      truckRow(mb, lod, t, w, d, { ids: ['truck_tanker', 'truck_dump'], pitch: 4 }),
    );
  const by = { ...side, z1: T.z0 - 2 };
  if (dz(by) > 7)
    s.put({ ...by, z0: by.z1 - Math.min(dz(by), 9) }, 'b', (mb, lod, t, w, d) => {
      if (lod > 1) return;
      const R = Math.min(w, d) / 2 - 0.6;
      if (R < 1.4) return;
      tank(mb, lod, 0, 0, Math.min(R, 3.4), 9, { hex: hx });
    });
  const fa = { ...ar, z0: Z.z1 + 2.5 };
  if (dz(fa) > 7)
    s.put({ ...fa, z0: fa.z1 - Math.min(dz(fa), 9) }, 'b', (mb, lod, t, w, d) =>
      truckRow(mb, lod, t, Math.min(w, 40), d, {
        ids: ['truck_dump', 'truck_flatbed', 'truck_box'],
        pitch: 4,
        fill: 0.4,
      }),
    );
  else workers(s, { ...ar, z0: Z.z1 + 0.8 }, 2);
}
/** Oil depot: tanks inside bund walls, pipe rack, pump house, loading gantry for tank trucks. */
function planTank(s) {
  const { r } = s,
    L = lay(s, { strip: 5 }),
    m = L.main;
  s.kind = 'concrete';
  frontage(s, L, { names: NAME.fuel });
  const side = clamp(wx(m) * 0.28, 11, 30),
    [sv, ar0] = cut(m, L.near, side, 2.4),
    ar = { ...ar0, z1: ar0.z1 - 1.5 },
    hex = r.pick([[0xf1f3f2], [0xf1f3f2, 0xe3ecec], [0xf2e4d0, 0xf1f3f2], [0xd8ecec, 0xf1f3f2]]),
    stripe = r.chance(0.6) ? s.acc : 0,
    cell = Math.max(dz(ar) > 58 ? dz(ar) / Math.round(dz(ar) / 40) : dz(ar), 14),
    nz = Math.max(1, Math.round(dz(ar) / cell)),
    roof = r.pick(['cone', 'float', 'dome']);
  let no = r.i(1, 9) * 10;
  parts(ar, 'z', nz, 0).forEach((row) => {
    const n = clamp(Math.round(wx(row) / (dz(row) * r.f(0.85, 1.3))), 1, 6);
    parts(row, 'x', n, 0).forEach((c0) => {
      const c = grow(c0, -0.7),
        w = wx(c),
        d = dz(c),
        bh = 1.3;
      s.part((mb, lod) => {
        if (lod > 1) return;
        K.strip(
          mb.use(0xd3d8da, M.CONCRETE),
          [
            [c.x0, c.z1],
            [c.x1, c.z1],
            [c.x1, c.z0],
            [c.x0, c.z0],
          ],
          0.3,
          0,
          bh,
          { closed: true, top: !lod },
        );
        if (!lod) {
          mb.use(YEL, M.PLAIN);
          K.at(mb, mx(c), 0, c.z1 + 0.2, 0, () => {
            for (let i = 0; i < 4; i++) mb.box(-0.6, 0, i * 0.28, 0.6, bh + 0.2 - i * 0.36, (i + 1) * 0.28, 'xXYZ');
          });
        }
      });
      s.area(grow(c, -0.15), 'gravel', 0xcfd3cf);
      const small = Math.min(w, d) > 17 && r.chance(nz * n > 5 ? 0.06 : 0.25),
        T = small
          ? [
              [-0.24, -0.24],
              [0.24, -0.24],
              [-0.24, 0.24],
              [0.24, 0.24],
            ]
          : w > d * 1.5
            ? [
                [-0.25, 0],
                [0.25, 0],
              ]
            : [[0, 0]],
        R =
          T.length === 4
            ? Math.min(w, d) * 0.24 - 1.1
            : T.length === 2
              ? Math.min(w * 0.25 - 1.1, d / 2 - 1.8)
              : Math.min(w, d) / 2 - 1.8,
        h = clamp(R * r.f(0.9, 1.7), 5, 18),
        rk = T.length === 1 ? roof : 'cone',
        hx = r.pick(hex);
      if (R < 1.5) return;
      for (const [u, v] of T) {
        const hh = h * r.f(0.9, 1.1),
          x = mx(c) + u * w,
          z = mz(c) + v * d,
          id = ++no;
        s.solid(rect(x - R * 0.9, z - R * 0.9, x + R * 0.9, z + R * 0.9), hh + 0.6, hx, hx);
        s.part(
          (mb, lod) =>
            tank(mb, lod, x, z, R, hh, {
              hex: hx,
              roof: rk,
              stripe,
              no: id,
              few: nz * n < 5 && T.length < 4,
              drop: s.drop,
            }),
          2,
        );
      }
      if (r.chance(0.8))
        s.part((mb, lod, t) => {
          if (lod) return;
          const x = c.x0 + 0.9,
            y = 0.5;
          mb.use(t.pick([0xb9c4cc, YEL, 0x8fb59a]), M.PLAIN);
          for (let i = 0; i < 2; i++)
            mb.tube(
              [
                [x + i * 0.4, y, c.z0 + 1],
                [x + i * 0.4, y, c.z1 - 0.9 - i * 0.4],
                [Math.min(mx(c), x + 4), y, c.z1 - 0.9 - i * 0.4],
              ],
              0.13,
              6,
            );
        });
    });
  });
  const [fr, bk] = cut(sv, 'f', dz(sv) * 0.62, 2),
    lanes = clamp(Math.floor((wx(fr) - 1) / 5.4), 1, 5),
    gw = lanes * 5.4 + 1,
    gd = clamp(dz(fr) * 0.6, 9, 18),
    g = rect(mx(fr) - gw / 2, mz(fr) - gd / 2, mx(fr) + gw / 2, mz(fr) + gd / 2);
  s.solid(g, 7, PALE);
  s.put(
    g,
    'b',
    (mb, lod, t, w, d) => {
      canopy(mb, lod, w, d, 6, { hex: PALE, acc: s.acc, th: 1, posts: false });
      if (lod > 1) return;
      for (let i = 0; i <= lanes; i++) {
        const x = -w / 2 + 0.5 + i * 5.4;
        mb.use(CONC, M.CONCRETE).cbox(x, 0, 0, 1, 0.2, d - 1);
        mb.use(PALE, M.PLAIN);
        for (const z of [-d / 2 + 1, d / 2 - 1]) mb.cbox(x, 0.2, z, 0.35, 5.83, 0.35, 'xXzZ');
        if (lod) continue;
        mb.use(0xb9c4cc, M.PLAIN).cbox(x, 3.4, 0, 0.9, 0.12, d - 3.4, 'xXyYzZ');
        for (const e of [-0.42, 0.42]) mb.use(YEL, M.PLAIN).cbox(x + e, 4.4, 0, 0.05, 0.06, d - 3.4, 'xXyYzZ');
        for (let k = 0; k < 4; k++) {
          const z = (k - 1.5) * 1.1;
          mb.use([0xe5522f, 0x3f8fc4, 0x4f9a78, YEL][k], M.PLAIN).cyl(x, 0.2, z, 0.1, 5.5, 6, { cap: false });
          if (i < lanes) K.beam(mb, [x + 0.1, 4.7, z], [x + 1.7, 4.2, z], 0.09, 0.09);
        }
        if (i < lanes) {
          const on = t.chance(0.6),
            sd = t.i(1, 99);
          if (on && d > 12) K.prop(mb, 'truck_tanker', x + 2.7, 0, 0, t.chance(0.5) ? 0 : PI, 1, sd);
        }
      }
    },
    2,
  );
  if (dz(bk) > 7 && wx(bk) > 7) {
    const [o, p] = cut(bk, L.near, Math.min(wx(bk) * 0.6, 13), 2.2);
    office(s, { ...o, z0: Math.max(o.z0, o.z1 - 10) }, 2, { fh: 3.2 });
    if (wx(p) > 3)
      s.put({ ...p, z0: p.z1 - Math.min(dz(p), 14) }, L.near === 'r' ? 'l' : 'r', (mb, lod, t, w, d) => {
        if (lod) return;
        for (let i = 0; i < Math.floor(w / 2.4); i++) {
          const x = -w / 2 + 1.2 + i * 2.4;
          mb.use(CONC, M.CONCRETE).cbox(x, 0, 0, 1.3, 0.3, 2);
          K.at(mb, x, 0.3, 0, 0, () => {
            mb.use(0x3f8fc4, M.PLAIN).cbox(0, 0.05, -0.4, 0.55, 0.6, 0.9);
            mb.use(0x4f9a78, M.PLAIN).cyl(0, 0.05, 0.45, 0.32, 0.6, 9);
            mb.use(0xb9c4cc, M.PLAIN).cyl(0, 0.65, 0.45, 0.12, 1, 6);
          });
        }
      });
  }
}

// ================================================================================================ plans: containers
/** Shared gate of a container yard: canopy with lanes over the gate side, office block at the other end. */
function terminalGate(s, L, m, { office: of = true } = {}) {
  const d = clamp(dz(m) * 0.16, 7, 15),
    [f, rest] = cut(m, 'f', d, dz(m) > 60 ? 2.5 : 1);
  if (of && wx(f) > 40 && d > 8) {
    const o = cut(f, L.away, clamp(wx(f) * 0.16, 9, 20))[0];
    office(s, { ...o, z0: o.z1 - Math.min(d - 0.5, 12), z1: o.z1 - 2.7 }, clamp(s.fl, 2, 4), { names: [120, 114] });
    const lw = clamp(wx(f) * 0.24, 9, 30),
      n = Math.max(1, Math.floor((lw - 1) / 4.6)),
      w = n * 4.6 + 1,
      x1 = L.near === 'r' ? f.x1 - 0.3 : f.x0 + 0.3 + w,
      G = { x0: x1 - w, x1, z0: mz(f) - 2.6, z1: mz(f) + 2.6 };
    s.solid(G, 7, PALE);
    s.put(G, 'b', (mb, lod, t, W, D) => {
      canopy(mb, lod, W, D, 5.6, { hex: PALE, acc: s.acc, th: 1.2, posts: false });
      if (lod > 1) return;
      for (let i = 0; i <= n; i++) {
        const x = -W / 2 + 0.5 + i * 4.6;
        mb.use(CONC, M.CONCRETE).cbox(x, 0, 0, 0.8, 0.2, D - 0.4);
        mb.use(PALE, M.PLAIN).cbox(x, 0.2, -1.5, 0.34, 5.43, 0.34, 'xXzZ');
        if (lod) continue;
        mb.use(YEL, M.PLAIN).cbox(x, 0.2, 2, 0.5, 0.8, 0.4);
        mb.use(mixHex(s.acc, WHITE, 0.5), M.METAL_PANEL).cbox(x, 0.2, 0.3, 0.76, 2.2, 1.7, 'xXzZY');
        if (i < n) {
          mb.use(t.chance(0.6) ? 0x4fc08a : 0xe5522f, M.EMISSIVE, 130).cbox(
            x + 2.3,
            5.85,
            D / 2 + 0.03,
            0.8,
            0.5,
            0.04,
            'Z',
          );
          if (t.chance(0.5)) K.prop(mb, 'truck_container', x + 2.3, 0, -1, i % 2 ? PI : 0, 1, i + 1);
        }
      }
    });
    const pk = L.near === 'r' ? { ...f, x0: o.x1 + 2, x1: G.x0 - 3 } : { ...f, x0: G.x1 + 3, x1: o.x0 - 2 };
    if (wx(pk) > 6 && s.D > 48)
      s.put({ ...pk, z0: pk.z1 - 5.1 }, 'f', (mb, lod, t, W, D) => {
        const k = Math.floor(W / 2.5);
        K.parkedCars(mb, -k * 1.25, k * 1.25, -D / 2, 0, { fill: 0.65 }, t, lod);
      });
    return rest;
  }
  return d > 8 ? cut(m, 'f', 3)[1] : m;
}
/** Terminal with rubber tyred gantries over long blocks. */
function planRtg(s) {
  const { r } = s,
    L = lay(s, { strip: 3.6 }),
    hex = r.pick([0xe5522f, 0x3f8fc4, 0xf2b33c, 0x4f9a78, 0x5b6fb5]);
  s.hex = r.chance(0.5) ? 0xa9aeb6 : undefined;
  frontage(s, L, { names: NAME.box, cars: false });
  const m = terminalGate(s, L, L.main),
    D = dz(m),
    nb = Math.max(1, Math.round((D - 1) / 26)),
    road = nb > 1 ? 4.4 : 0,
    P = parts(m, 'z', nb, road),
    pal = r.chance(0.35) ? [r.pick(BOX), r.pick(BOX), ...BOX.slice(0, 5)] : BOX,
    reef = nb > 1 ? r.i(0, nb - 1) : -1;
  P.forEach((q, bi) => {
    const lane = 4.2,
      nz = clamp(Math.floor((dz(q) - 3.2 - lane) / CW), 2, 7),
      tot = nz * CW + lane + 3,
      z0 = mz(q) - tot / 2,
      S = bi % 2 ? 1 : -1,
      zs = S > 0 ? z0 + 1.5 + lane : z0 + 1.5,
      h = 14.8,
      U = wx(q) - 1,
      ncol = Math.max(1, Math.floor((U + 5) / (L40 * 5 + 5))),
      per = Math.floor((U - (ncol - 1) * 5) / ncol / L40),
      w = per * L40,
      sp = ncol > 1 ? (U - ncol * w) / (ncol - 1) : 0,
      max = clamp(Math.floor((h - 4) / CH), 3, 4);
    if (per < 1) return;
    for (let c = 0; c < ncol; c++) {
      const x0 = q.x0 + 0.5 + c * (w + sp) + (ncol === 1 ? (U - w) / 2 : 0),
        rf = bi === reef && c === 0;
      let xa = x0;
      let left = per;
      while (left > 0) {
        const short = r.chance(0.28),
          nx = short ? 2 : Math.min(left, r.i(2, 6)),
          LL = short ? L20 : L40,
          use = short ? 1 : nx;
        const k = Math.min(use, left),
          hf = heights(r, short ? 2 : k, nz, max, r.f(0.55, 0.9)),
          xx = xa;
        s.part((mb, lod, t) => stacks(mb, lod, t, xx, zs, short ? 2 : k, nz, LL, hf, rf ? REEF : pal), 2);
        xa += k * L40;
        left -= k;
      }
      s.solid(rect(x0, zs, x0 + w, zs + nz * CW), CH * max * 0.75, 0xa9766c, 0xb5a8a4);
      if (r.chance(c === 0 ? 0.9 : 0.6)) {
        const cx = lerp(x0 + 6.6, x0 + w - 6.6, r.next());
        s.part((mb, lod, t) => rtg(mb, lod, t, cx, z0 + 0.6, z0 + tot - 0.6, h, hex), 2);
      }
    }
    s.part((mb, lod, t) => {
      const z = S > 0 ? z0 + 1.5 + lane / 2 : zs + nz * CW + lane / 2;
      if (!lod) {
        mb.use(YEL, M.PLAIN);
        for (const e of [-lane / 2 + 0.15, lane / 2 - 0.15])
          mb.box(q.x0 + 0.5, MARK, z + e - 0.06, q.x1 - 0.5, MARK, z + e + 0.06, 'Y');
      }
      const k = Math.floor(wx(q) / 45);
      for (let i = 0; i <= k; i++) {
        const x = lerp(q.x0 + 10, q.x1 - 10, (i + t.f(0.2, 0.8)) / (k + 1));
        if (t.chance(0.6)) K.prop(mb, 'truck_container', x, 0, z, (S * PI) / 2, 1, i + 1);
      }
    });
    if (bi < nb - 1) {
      const n = clamp(Math.round(wx(q) / 70), 1, 3);
      for (let i = 0; i < n; i++)
        s.part((mb, lod) => mast(mb, lod, lerp(q.x0, q.x1, (i + 0.5) / n), q.z1 + road / 2, 26));
    }
  });
}
/** Depot of empty boxes, stacked high by reach stackers, with a repair shed. */
function planDepot(s) {
  const { r } = s,
    L = lay(s, { strip: 3.6 });
  s.kind = r.pick(['asphalt', 'concrete']);
  frontage(s, L, { names: NAME.box, cars: false });
  let m = L.main;
  const hx = r.pick([0xe5522f, 0xf2b33c, 0x4f9a78, 0xef8a4a]),
    shed = wx(m) > 62;
  if (shed) {
    let sh;
    [sh, m] = cut(m, L.near, clamp(wx(m) * 0.16, 12, 24), 6);
    const q = { ...sh, z0: sh.z1 - Math.min(dz(sh) - 0.5, r.f(22, 36)) };
    vol(s, q, {
      H: 7.4,
      skin: pickSkin(s, 7),
      roof: { kind: r.pick(['span', 'barrel']), axis: 'z', rise: 2 },
      on: {
        [L.away]: [['gates', { n: Math.max(2, Math.round(dz(q) / 9)), w: 5, h: 5 }], ['lamps']],
        f: [['sign', { names: NAME.box }], ['life']],
        [L.near]: [['life']],
        b: [['life']],
      },
    });
    const rest = { ...sh, z1: q.z0 - 3 };
    if (dz(rest) > 7)
      s.put({ ...rest, z0: Math.max(rest.z0, rest.z1 - 30) }, 'b', (mb, lod, t, w, d) => {
        const k = Math.floor(d / 4),
          T = Math.min(w - 1, L40);
        for (let i = 0; i < Math.min(k, 7); i++)
          K.at(mb, 0, 0, -d / 2 + 2 + i * 4, 0, () => chassis(mb, lod, 0, 0, T, t.chance(0.35) ? t.pick(BOX) : 0));
      });
  }
  const top = s.fl > 2 ? 6 : 5,
    X = wx(m),
    D = dz(m),
    deepX = r.chance(0.5) && X > 40,
    aisle = Math.min(13.5, D * 0.36);
  const place = (x0, z0, nx, nz, LL, tp) => {
    if (nx < 1 || nz < 1) return;
    const hf = heights(r, nx, nz, tp, r.f(0.7, 1), 0.03),
      pal = r.chance(0.6) ? [r.pick(BOX), r.pick(BOX)] : BOX;
    s.part((mb, lod, t) => stacks(mb, lod, t, x0, z0, nx, nz, LL, hf, pal), 2);
    s.solid(rect(x0, z0, x0 + nx * LL, z0 + nz * CW), tp * CH * 0.85, pal[0], mixHex(pal[0], WHITE, 0.2));
  };
  let z = m.z0 + 0.3,
    k = 0;
  const zEnd = m.z1;
  while (zEnd - z > aisle + 3 * CW || k === 0) {
    const nz = clamp(Math.floor((zEnd - z - (k ? 0 : aisle)) / CW), 1, r.i(4, 8)),
      cols = deepX || X > 110 ? 2 + (X > 160 ? 1 : 0) : 1,
      gp = 9,
      cw = (X - (cols - 1) * gp) / cols;
    for (let c = 0; c < cols; c++) {
      const LL = r.chance(0.7) ? L40 : L20,
        nx = Math.floor((cw - 0.4) / LL);
      place(m.x0 + c * (cw + gp) + (cw - nx * LL) / 2, z, nx, nz, LL, k ? r.i(3, top) : top);
    }
    z += nz * CW;
    const za = z,
      ac = Math.min(aisle, zEnd - z);
    if (ac > 9) {
      const x = lerp(m.x0 + 8, m.x1 - 8, r.next()),
        up = r.chance(0.5) ? PI : 0;
      s.part((mb, lod, t) => K.at(mb, x, 0, za + ac / 2 + (up ? 0.9 : -0.9), up, () => reach(mb, lod, t, hx, ac > 13)));
      if (X > 70) {
        const x2 = x > mx(m) ? x - 28 : x + 28;
        s.part((mb) => K.prop(mb, 'truck_container', x2, 0, za + ac / 2, PI / 2, 1, 4));
      }
    }
    z += aisle;
    if (++k > 6) break;
  }
  masts(s, { ...m, z0: m.z1 - 1.6 }, undefined, 22);
}
/** Straddle carrier yard: single rows of boxes with narrow gaps, long side towards the street's depth. */
function planStraddle(s) {
  const { r } = s,
    L = lay(s, { strip: 3.6 }),
    hex = r.pick([0xe5522f, 0x3f8fc4, 0xf2b33c, 0xef8a4a]);
  s.hex = 0xa4a9b0;
  frontage(s, L, { names: NAME.box, cars: false });
  const m = terminalGate(s, L, L.main),
    nz = Math.max(1, Math.round(dz(m) / 58)),
    P = parts(m, 'z', nz, 13),
    pitch = 4.35,
    nr = Math.floor((wx(m) - 2) / pitch),
    ox = m.x0 + (wx(m) - nr * pitch) / 2;
  P.forEach((q, bi) => {
    const nb = Math.floor((dz(q) - 1) / (L40 + 0.3)),
      len = nb * (L40 + 0.3),
      z0 = mz(q) - len / 2;
    if (nb < 1) return;
    s.part((mb, lod, t) => {
      if (lod > 1) {
        const G = clamp(Math.round(nr / 6), 2, 7),
          pp = parts({ x0: ox + 0.95, x1: ox + nr * pitch - 0.95, z0, z1: z0 + len }, 'x', G, 2);
        pp.forEach((p, i) => {
          const h = CH * (1 + (i % 2)),
            c = BOX[(i * 5 + bi) % BOX.length];
          for (const k of 'frbl') wall(mb, p, k, 0, h, M.CONTAINER, c, 'fb'.includes(k) ? CW : L40, CH);
          mb.use(mixHex(c, 0xb5bcc6, 0.5), M.CORRUGATED).box(p.x0, h, p.z0, p.x1, h, p.z1, 'Y');
        });
        return;
      }
      let pal = BOX,
        last = t.pick(BOX);
      const cap = coarse ? 0.8 : 1;
      for (let i = 0; i < nr; i++) {
        if (t.chance(0.12)) {
          pal = t.chance(0.5) ? [t.pick(BOX), t.pick(BOX)] : BOX;
        }
        const x = ox + (i + 0.5) * pitch,
          full = t.f(0.4, 1) * cap;
        for (let j = 0; j < nb; j++) {
          const on = t.next(),
            two = t.next(),
            c1 = t.pick(pal),
            c2 = t.pick(pal),
            three = t.next();
          if (t.chance(0.6)) last = c1;
          if (on > full) continue;
          const zc = z0 + (j + 0.5) * (L40 + 0.3),
            n = two < 0.62 ? (three < 0.22 ? 3 : 2) : 1;
          K.at(mb, x, 0, zc, PI / 2, () => {
            if (lod) {
              const w = rect(-L40 / 2, -CW / 2, L40 / 2, CW / 2);
              for (const k of j === 0 ? 'fbr' : j === nb - 1 ? 'fbl' : 'fb')
                wall(mb, w, k, 0, n * CH, M.CONTAINER, last, 'fb'.includes(k) ? L40 : CW, CH);
              mb.use(mixHex(c2, WHITE, 0.16), M.PLAIN).box(w.x0, n * CH, w.z0, w.x1, n * CH, w.z1, 'Y');
              return;
            }
            for (let k = 0; k < n; k++)
              box(mb, 0, k * CH, 0, L40, k ? (k > 1 ? c1 : c2) : last, k === n - 1 ? 'fbrlt' : 'fbrl');
          });
        }
      }
      if (lod) return;
      mb.use(LINE, M.PLAIN);
      for (let i = 0; i <= nr; i++)
        mb.box(ox + i * pitch - 0.07, MARK, z0 - 1.5, ox + i * pitch + 0.07, MARK, z0 + len + 1.5, 'Y');
    }, 2);
    s.solid(rect(ox + 1, z0, ox + nr * pitch - 1, z0 + len), CH * 1.7, 0xa9766c, 0xb5a8a4);
    if (bi < nz - 1) {
      const n = clamp(Math.round(nr / 14), 1, 3);
      for (let i = 0; i < n; i++) {
        const x = ox + (Math.floor(((i + r.f(0.2, 0.8)) / n) * nr) + 0.5) * pitch,
          a = r.chance(0.5) ? 0 : PI / 2;
        s.part((mb, lod, t) => K.at(mb, x, 0, q.z1 + 6.5, a, () => straddle(mb, lod, t, hex)));
      }
    }
  });
  P.slice(0, -1).forEach((q) => s.part((mb, lod) => mast(mb, lod, q.x0 + 1.4, q.z1 + 6.5, 26)));
}

// ================================================================================================ plans: truck lots
/** Truck terminal: long dock building with doors on both sides and trucks on both sides, office tower at one end. */
function planTerminal(s) {
  const { r } = s,
    L = lay(s, { strip: 4 }),
    m = L.main,
    W = wx(m),
    D = dz(m),
    X = W >= D * 0.9,
    q0 = m,
    across = X ? D : W,
    two = across > 32,
    t = clamp(across * 0.3, 8, 24),
    ap = two ? (across - t) / 2 : across - t - 1,
    oL = clamp((X ? W : D) * 0.16, 7, 14),
    H = clamp(6.6 + r.f(0, 1.6), 6.6, 8.4),
    ids = ['truck_box', 'truck_box', 'truck_wing', 'truck_trailer', 'truck_fridge'],
    hx = r.pick([s.acc, s.wall, mixHex(s.acc, WHITE, 0.5)]);
  frontage(s, L, { names: [112, 122], cars: D > 60 });
  const bar = X
    ? { ...q0, z0: q0.z0 + (two ? ap : 1), z1: q0.z0 + (two ? ap : 1) + t }
    : L.S > 0
      ? { ...q0, x0: q0.x0 + (two ? ap : 1), x1: q0.x0 + (two ? ap : 1) + t }
      : { ...q0, x1: q0.x1 - (two ? ap : 1), x0: q0.x1 - (two ? ap : 1) - t };
  if (!X) bar.z1 -= 2.7;
  const end = X ? L.away : 'f',
    [of, dk] = cut(bar, end, oL),
    inn = X ? (L.near === 'r' ? { ...dk, x1: dk.x1 - 7 } : { ...dk, x0: dk.x0 + 7 }) : { ...dk, z0: dk.z0 + 7 };
  const A = X ? 'f' : L.near,
    B = OPP[A],
    sk = r.pick(['two', 'cap', 'metal', 'panel']);
  s.wall = mixHex(hx, WHITE, 0.55);
  vol(s, inn, {
    H,
    skin: sk,
    roof: {
      kind: r.pick(['span', 'flat', 'span']),
      axis: X ? 'x' : 'z',
      n: 1,
      rise: 1.5,
      lights: 10,
      vents: 2,
      gear: ['solar'],
    },
    on: {
      [A]: [
        ['docks', { apron: ap - 0.5, ids, style: 'seal', fill: 0.62, pitch: 3.9 }],
        ['number', { n: r.i(1, 6), h: 1.5 }],
      ],
      [B]: two ? [['docks', { apron: ap - 0.5, ids, style: 'seal', fill: 0.55, pitch: 3.9, num: 30 }]] : [['life']],
      [X ? L.near : 'b']: [
        ['gates', { n: 1 }],
        ['sign', { names: [112] }],
      ],
    },
  });
  office(s, of, clamp(s.fl + 1, 2, 5), { blind: X ? OPP[end] : 'b', names: [112], fh: 3.4 });
  if (X && D > 52) s.put({ ...m, z0: m.z1 - 3 }, 'b', (mb, lod, t2, w, d) => laneMarks(mb, lod, w, 5));
  masts(
    s,
    X
      ? { ...m, z0: m.z1 - 1, x0: m.x0 + 8, x1: m.x1 - 8 }
      : { ...m, x0: L.S > 0 ? m.x0 : m.x1 - 2, x1: L.S > 0 ? m.x0 + 2 : m.x1, z0: m.z1 - 3 },
    1,
    16,
  );
}
/** Truck stop: fuel canopy, diner with baths and laundry, long parking bays. */
function planStop(s) {
  const { r } = s,
    L = lay(s, { strip: 3.4 }),
    m = L.main,
    W = wx(m),
    D = dz(m);
  frontage(s, L, { names: [121, 123], cars: false, guard: false });
  s.fence = { kind: 'low', h: 1.5, sides: 'rbl' };
  const bw = clamp(W * r.f(0.34, 0.46), 11, 36),
    [bs, rest] = cut(m, L.away, bw, 3.4),
    bd = clamp(D * 0.36, 8, 15),
    q = { ...bs, z1: bs.z0 + bd + (D > 50 ? D * 0.12 : 0.4), z0: bs.z0 + (D > 50 ? D * 0.12 : 0.4) },
    fh = 3.9,
    fl = clamp(s.fl, 1, 3),
    H = fl * fh + 0.3;
  vol(s, q, {
    H,
    skin: [
      [0, fh, M.PLASTER, s.wall],
      ...(fl > 1 ? [[fh, H, M.WIN_DOUBLE, s.wall, 3.2, fh]] : [[fh, H, M.PLASTER, s.wall]]),
    ],
    fh,
    blind: L.away,
    roof:
      r.chance(0.5) && fl < 3
        ? { kind: 'span', axis: 'x', rise: 2.2, mat: M.ROOF_TILE, lights: 0, vents: 0 }
        : { kind: 'flat', gear: ['solar', 'plant'], h: 1 },
    on: { b: [['life', { n: 4 }]], [L.away]: [['life', { n: 3 }]] },
  });
  s.put({ ...q, z0: q.z1, z1: q.z1 + 3 }, 'b', (mb, lod, t, w, d) => {
    const z = -d / 2;
    if (lod > 1) return;
    const n = Math.max(1, Math.round(w / 6.5)),
      g = (w - 0.8) / n;
    for (let i = 0; i < n; i++) {
      const a = -w / 2 + 0.4 + i * g,
        b = a + g - 0.3,
        acc = [s.acc, 0xc8505a, 0x3f7fc4][i % 3];
      if (lod) {
        mb.facade(a, z + 0.12, b, z + 0.12, 0, 3.4, M.SHOPFRONT, 4, 3.4, 0xf2e4d0);
        continue;
      }
      mb.use(0x8b99a8, M.PLAIN).box(a, 0, z, b, 2.7, z + 0.1, 'xXYZ');
      const k = Math.max(2, Math.round(g / 1.6));
      for (let u = 0; u < k; u++)
        K.sash(
          mb,
          lerp(a + 0.1, b - 0.1, u / k),
          u === 1 ? 0.05 : 0.7,
          lerp(a + 0.1, b - 0.1, (u + 1) / k) - 0.08,
          2.5,
          z + 0.12,
          { t: 0.05, rec: 0, glass: 'store' },
        );
      K.fasciaSign(
        mb,
        (a + b) / 2,
        2.85,
        z,
        Math.min(3.4, g - 0.8),
        Math.min(0.85, (g - 0.8) / 4),
        { slot: i === 0 ? t.pick([43, 40, 48, 49]) : t.pick([20, 36, 100, 19]), hex: acc },
        t,
        0,
      );
      if (i !== 1) K.awning(mb, a + 0.04, b - 0.04, 2.8, z, { depth: 1.2, hex: acc, drop: 0.3 }, 0);
    }
    if (!lod) {
      K.prop(mb, 'vending_trio', w / 2 - 1.8, 0, z + 0.85, 0);
      K.prop(mb, 'bench', -w / 2 + 2, 0, z + 1.6, 0);
    }
  });
  const cq = { ...bs, z0: q.z1 + 7, z1: bs.z1 - 2 };
  if (dz(cq) > 7) {
    const w = Math.min(wx(cq), 22),
      d = Math.min(dz(cq), 11);
    s.solid(rect(mx(cq) - w / 2, mz(cq) - d / 2, mx(cq) + w / 2, mz(cq) + d / 2), 7, WHITE);
    s.put(
      rect(mx(cq) - w / 2, mz(cq) - d / 2, mx(cq) + w / 2, mz(cq) + d / 2),
      'b',
      (mb, lod, t, W2, D2) => {
        canopy(mb, lod, W2, D2, 5.4, { acc: s.acc, th: 1.2, posts: false });
        if (lod > 1) return;
        const n = Math.max(1, Math.floor(W2 / 7));
        for (let i = 0; i < n; i++) {
          const x = lerp(-W2 / 2, W2 / 2, (i + 0.5) / n);
          mb.use(PALE, M.PLAIN).cbox(x, 0, 0, 0.5, 5.43, 0.5, 'xXzZ');
          if (lod) continue;
          mb.use(CONC, M.CONCRETE).cbox(x, 0, 0, 1.2, 0.18, Math.min(7, D2 - 2));
          for (const z of [-1.9, 1.9]) {
            mb.use(WHITE, M.PLAIN).cbox(x, 0.18, z, 0.6, 1.9, 1);
            mb.use(s.acc, M.PLAIN).cbox(x, 2.08, z, 0.66, 0.3, 1.06, 'xXyYzZ');
            for (const e of [-1, 1])
              mb.use(0x7fc0e4, M.GLASS).box(x + e * 0.33, 1.2, z - 0.3, x + e * 0.33, 1.7, z + 0.3, e > 0 ? 'X' : 'x');
          }
          if (t.chance(0.5)) K.prop(mb, 'truck_box', x + 2.3, 0, 0, 0, 1, i + 1);
        }
      },
      2,
    );
  }
  const along = wx(rest) >= dz(rest) * 0.62;
  const ids = [
    'truck_wing',
    'truck_trailer',
    'truck_box',
    'truck_container',
    'truck_tanker',
    'truck_flatbed',
    'truck_fridge',
  ];
  if (along) {
    const D3 = dz(rest),
      rows = D3 > 58 ? 2 : 1,
      dep = clamp((D3 - rows * 7) / rows, 7, 18.5);
    for (let i = 0; i < rows; i++) {
      const z0 = rest.z0 + 0.4 + i * (dep + 9);
      s.put({ ...rest, z0, z1: z0 + dep }, i ? 'f' : 'b', (mb, lod, t, w, d) =>
        truckRow(mb, lod, t, w, d, { ids, fill: 0.62, pitch: 3.7, flip: 0.15 }),
      );
    }
  } else
    s.put(
      {
        ...rest,
        x0: L.near === 'r' ? rest.x1 - Math.min(wx(rest) - 5, 18) : rest.x0,
        x1: L.near === 'r' ? rest.x1 : rest.x0 + Math.min(wx(rest) - 5, 18),
        z1: rest.z1 - 2,
      },
      L.near,
      (mb, lod, t, w, d) => truckRow(mb, lod, t, w, d, { ids, fill: 0.6, pitch: 3.8 }),
    );
  if (D > 44) {
    const cb = { ...rest, z0: rest.z1 - 6.6, z1: rest.z1 - 0.6 },
      k = Math.floor((wx(cb) - 9) / 2.5);
    if (
      k > 2 &&
      dz(rest) - (dz(rest) > 58 ? 2 * clamp((dz(rest) - 14) / 2, 7, 18.5) + 9 : clamp(dz(rest) - 7, 7, 18.5)) > 13
    ) {
      const xs = L.near === 'r' ? cb.x0 + 3 : cb.x1 - 3 - k * 2.5;
      s.put({ x0: xs, x1: xs + k * 2.5, z0: cb.z0 + 0.5, z1: cb.z0 + 5.55 }, 'f', (mb, lod, t, w, d) =>
        K.parkedCars(mb, -w / 2, w / 2, -d / 2, 0, { fill: 0.6 }, t, lod),
      );
    }
  }
  const sx = L.near === 'r' ? rest.x0 - 1.7 : rest.x1 + 1.7,
    sz = m.z1 - 1.6;
  s.part((mb, lod, t) => {
    if (lod > 1) return;
    const h = 11;
    mb.use(PALE, M.PLAIN).cbox(sx, 0, sz, 0.5, h, 0.5, 'xXzZ');
    const pl = [121, t.pick([43, 48]), 115];
    pl.forEach((n, i) => {
      const y = h - i * 1.15;
      mb.use([s.acc, WHITE, 0x3f7fc4][i], M.PLAIN).cbox(sx, y, sz, 4.2 - 0.02 * i, 1.08, 0.7, 'xXyYzZ');
      if (!lod) {
        mb.sign('h', n, sx, y + 0.54, sz + 0.38, 3.9, 0.96);
        mb.sign('h', n, sx, y + 0.54, sz - 0.38, 3.9, 0.96, PI);
      }
    });
  });
}
/** Chassis and trailer yard with workshop and wash arch. */
function planChassis(s) {
  const { r } = s,
    L = lay(s, { strip: 3.4 }),
    m = L.main,
    W = wx(m),
    D = dz(m);
  frontage(s, L, { names: NAME.truck, cars: false });
  s.kind = r.pick(['asphalt', 'concrete']);
  const ww = clamp(W * 0.36, 11, 34),
    [ws, rest] = cut(m, L.away, ww, 4),
    H = 7.6,
    q = { ...ws, z0: ws.z0 + 0.6, z1: ws.z0 + 0.6 + clamp(D * 0.42, 9, 24) },
    bays = Math.max(1, Math.floor((wx(q) - 1) / 5.6));
  vol(s, q, {
    H,
    skin: r.pick(['two', 'metal', 'strip', 'cap']),
    roof: { kind: r.pick(['flat', 'span', 'span']), axis: 'x', rise: 1.7, gear: ['solar', 'plant'] },
    on: {
      f: [
        ['gates', { n: bays, w: 4.2, h: 4.8, awn: false }],
        ['sign', { names: [115, 123] }],
      ],
      [L.away]: [['life']],
      [L.near]: [['life'], ['windows', { n: 2 }]],
      b: [['life']],
    },
  });
  const f = { ...ws, z0: q.z1 + 7 };
  if (dz(f) > 8) {
    const [wa, ty] = cut(f, L.away, Math.min(6.5, wx(f)), 1.5);
    s.put(
      { ...wa, z0: mz(wa) - Math.min(5, dz(wa) / 2 - 0.3), z1: mz(wa) + Math.min(5, dz(wa) / 2 - 0.3) },
      'b',
      (mb, lod, t, w, d) => {
        if (lod > 1) return;
        const h = 4.9,
          hw = Math.min(2.6, w / 2 - 0.5);
        mb.use(0x4fb0d8, M.METAL_PANEL);
        for (const e of [-1, 1]) mb.cbox(e * (hw + 0.25), 0, 0, 0.4, h, d, 'xXzZ');
        mb.box(-hw - 0.6, h, -d / 2 - 0.1, hw + 0.6, h + 0.6, d / 2 + 0.1, 'xXyYzZ');
        if (lod) return;
        for (const z of [-d * 0.25, d * 0.25])
          for (const e of [-1, 1]) {
            mb.use(t.chance(0.5) ? 0xe5522f : 0x3f7fc4, M.PLAIN).cyl(e * (hw - 0.35), 0.2, z, 0.4, 4.2, 8, {
              capBottom: true,
            });
          }
        K.prop(mb, 'truck_box', 0, 0, 0, 0, 1, 5);
      },
    );
    if (wx(ty) > 5)
      s.put({ ...ty, z0: ty.z1 - Math.min(dz(ty), 12) }, 'b', (mb, lod, t, w, d) => {
        if (lod) return;
        for (let i = 0; i < Math.min(8, w / 1.3); i++)
          for (let j = 0; j < 2; j++) {
            const n = t.i(2, 7),
              x = -w / 2 + 0.8 + i * 1.3,
              z = -d / 2 + 0.8 + j * 1.3;
            if (t.chance(0.7)) mb.use(TYRE, M.PLAIN).cyl(x, 0, z, 0.5, n * 0.3, 8);
          }
      });
  }
  // trailers side by side, two rows back to back when deep enough
  const dep = 13.4,
    rows = clamp(Math.floor((dz(rest) + 5) / (dep + 5)), 1, 4),
    LL = dz(rest) < dep ? L20 : L40,
    dd = LL + 1.2,
    step = rows > 1 ? (dz(rest) - dd) / (rows - 1) : 0;
  for (let i = 0; i < rows; i++) {
    const z0 = rest.z0 + i * step;
    s.put(
      { ...rest, z0, z1: z0 + dd },
      i % 2 ? 'f' : 'b',
      (mb, lod, t, w, d) => {
        const n = Math.floor(w / 3.3),
          g = w / Math.max(n, 1),
          run = [];
        for (let u = 0; u < n; u++) {
          const k = t.next(),
            c = t.pick(BOX),
            sd = t.i(1, 99),
            x = -w / 2 + (u + 0.5) * g;
          if (lod > 1) {
            if (k > 0.24) run.push([x, c]);
            if (run.length && (run.length > 5 || (k <= 0.24 && run.length > 3) || u === n - 1)) {
              const [a, b] = [run[0][0] - 1.2, run[run.length - 1][0] + 1.2];
              if (b - a > 3) mb.use(run[1][1], M.PLAIN).box(a, 0.3, -LL / 2, b, 3.6, LL / 2, 'xXzZY');
              run.length = 0;
            }
            continue;
          }
          /* far away the row is a few long boxes */ if (k < 0.24) continue;
          if (k < 0.36 && d > 12.4) {
            K.prop(mb, 'truck_wing', x, 0, 0, 0, 1, sd);
            continue;
          }
          K.at(mb, x, 0, 0, -PI / 2, () => chassis(mb, lod, 0, 0, LL, k > 0.55 ? c : 0));
        }
        if (lod) return;
        mb.use(LINE, M.PLAIN);
        for (let u = 0; u <= n; u++) {
          const x = clamp(-w / 2 + u * g, -w / 2 + 0.06, w / 2 - 0.06);
          mb.box(x - 0.05, MARK, -d / 2, x + 0.05, MARK, d / 2, 'Y');
        }
      },
      2,
    );
  }
  masts(
    s,
    { ...rest, x0: L.near === 'r' ? rest.x0 - 3 : rest.x1 + 1, x1: L.near === 'r' ? rest.x0 - 1 : rest.x1 + 3 },
    1,
    18,
  );
}

export const archetypes = [
  arch('ramp', '螺旋坡道多层物流中心', { PORT: 0.75, INDUSTRIAL: 0.25 }, [78, 200], [58, 150], [3, 6], 6.2, planRamp, {
    int: [0.25, 1],
  }),
  arch('tower', '多层仓库', { PORT: 0.7, INDUSTRIAL: 0.3 }, [40, 130], [35, 110], [3, 7], 5.2, planTower),
  arch('long', '长条物流仓', { PORT: 1, INDUSTRIAL: 0.35 }, [40, 200], [35, 150], [1, 2], 7, planLong),
  arch('sheds', '码头联排货棚', { PORT: 0.8, INDUSTRIAL: 0.15 }, [40, 200], [35, 120], [1, 1], 7.5, planSheds),
  arch('cfs', '集装箱拆拼箱站', { PORT: 0.7 }, [44, 200], [35, 110], [1, 1], 7.2, planCfs),
  arch('silo', '谷物筒仓', { PORT: 0.4, INDUSTRIAL: 0.12 }, [40, 150], [35, 120], [4, 6], 6, planSilo),
  arch('tank', '围堰油库', { PORT: 0.4, INDUSTRIAL: 0.12 }, [46, 200], [36, 130], [1, 2], 6, planTank),
  arch('reefer', '冷藏仓库', { PORT: 0.7, INDUSTRIAL: 0.15 }, [40, 180], [35, 120], [2, 5], 5.6, planReefer),
  arch('customs', '海关与港务大楼', { PORT: 0.35 }, [40, 120], [35, 95], [3, 9], 3.7, planCustoms, { int: [0.2, 1] }),
  arch('fish', '鱼市场', { PORT: 0.35 }, [40, 160], [35, 120], [1, 2], 5.6, planFish),
  arch('cars', '待运汽车堆场', { PORT: 0.55 }, [48, 200], [38, 120], [1, 5], 3, planCars),
  arch('ship', '修船厂', { PORT: 0.45 }, [46, 160], [40, 120], [1, 4], 5, planShip),
  arch('brick', '红砖保税仓库', { PORT: 0.6, WATERFRONT: 0.15 }, [38, 170], [32, 110], [2, 4], 4.2, planBrick),
  arch('containers_rtg', '轮胎吊集装箱堆场', {}, [50, 200], [35, 120], [2, 5], 3.4, planRtg, { use: 'containers' }),
  arch('containers_depot', '空箱堆场', {}, [50, 200], [35, 120], [1, 4], 3.4, planDepot, { use: 'containers' }),
  arch('containers_straddle', '跨运车集装箱堆场', {}, [50, 200], [35, 120], [2, 5], 3.4, planStraddle, {
    use: 'containers',
  }),
  arch('trucks_terminal', '卡车货运站', {}, [35, 120], [30, 90], [1, 4], 4, planTerminal, { use: 'trucks' }),
  arch('trucks_stop', '卡车服务区', {}, [35, 120], [30, 90], [1, 3], 3.9, planStop, { use: 'trucks' }),
  arch('trucks_chassis', '挂车场与维修站', {}, [35, 120], [30, 90], [1, 2], 5, planChassis, { use: 'trucks' }),
  arch('bulk_silo', '散粮筒仓码头', {}, [40, 150], [35, 110], [4, 6], 6, planSilo, { use: 'bulk' }),
  arch('bulk_heaps', '散货堆场', {}, [40, 150], [35, 110], [1, 2], 5, planHeaps, { use: 'bulk' }),
  arch('bulk_domes', '穹顶散料仓', {}, [40, 150], [35, 110], [2, 4], 5, planDomes, { use: 'bulk' }),
];
archetypes.forEach(fitFar); // far boxes follow the mesh of lod 2
