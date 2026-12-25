// Declining quarters (zone POOR): corrugated shacks, self-built upper floors, doya hotels, half closed shop rows, day-labour hostel, pawn shop, scrap yard, container bar,
// tarpaulin roofs, empty house, soup kitchen, small shrine, walk-up tenement, backyard workshop. Worn and patched, but cared for: flowers in cans, laundry, cats, handcarts.
// How a type works: plan(P, r, b) runs on every lod and in far(). It decides everything that is seen from afar (lot access, colours, volumes, roofs) and pushes volumes to P.vols.
// vol() draws them on every lod, far() takes the largest. draw(mb, P, lod) adds the parts on lod 0 and 1 with private streams sub(P, tag), so nothing depends on the lod.
//  - Wall frame as in core/buildkit.js: wall in the plane z = 0 looking towards +z, x to the right. face() fills one wall of a volume with doors, windows, patches, wall life and things at its foot.
//  - Slope frame (onSlope): x along the eave, z down the slope, y out of the roof. Area keeps rectangles on a wall or roof apart, which also keeps them free of flicker.
import { fitHouse } from './farhouse.js';
import { lotLife } from './houses_walls.js';
import { hush, loud } from './hush.js';
import { M, FAR } from '../../core/matids.js';
import { Rng, hashN, hashStr } from '../../core/rng.js';
import { mixHex, gardenTree, shrub } from '../../core/plantkit.js';
import * as K from '../../core/buildkit.js';
export const family = 'poor';

const PI = Math.PI,
  clamp = (v, a, b) => (v < a ? a : v > b ? b : v),
  lerp = (a, b, t) => a + (b - a) * t;
const dark = (h, k = 0.3) => mixHex(h, 0x3f4a63, k),
  light = (h, k = 0.3) => mixHex(h, 0xf8f4ea, k);
const sub = (P, tag) => new Rng(hashN(P.seed, hashStr(tag)));
const Q = (mb, x0, y0, x1, y1, z) => mb.box(x0, y0, z, x1, y1, z, 'Z');

// ------------------------------------------------------------------------------------------------ colours
const PAL = {
  tin: [0x9fb9cc, 0x86a9c2, 0x93b8ac, 0xc6cfd3, 0xc4826a, 0xd09a72, 0xdccba4, 0x86bcc6, 0xb9c4a4, 0xaec3d6],
  board: [0xb98a5e, 0xa87f58, 0x9a7354, 0xc79a6c, 0xa58a70, 0xb39a80],
  clap: [0xa87f58, 0x94705a, 0xb98f66, 0x8f7560, 0xc4a27c, 0x9fb0ac],
  mortar: [0xe9d9c3, 0xddd2c0, 0xd3dcd8, 0xe8d6bc, 0xdcc0ac, 0xcbd9d3, 0xeae2cd, 0xd3dfea, 0xf0dacb, 0xd0dfcf],
  stain: [0xd6d4cc, 0xcfd6d6, 0xded6c6, 0xc9d3da, 0xe0d2c2, 0xcfd8cb],
  block: [0xcdd2d2, 0xc6cecb, 0xd8d3c6],
  cont: [0xc9604a, 0x4f8fb0, 0x5f9a7c, 0xd9a441, 0xe3e0d6, 0x6f86b5, 0xd98a5a, 0x4aa0a0],
  tile: [0xdfe6e2, 0xc9dcd6, 0xe9dcc6, 0xcfdcea, 0xe6cfbf, 0xd9d0c0],
};
const MAT = {
  tin: M.CORRUGATED,
  board: M.WOOD,
  clap: M.WOOD,
  mortar: M.PLASTER,
  stain: M.WALL_STAIN,
  block: M.BRICK,
  tile: M.TILE_SMALL,
  cont: M.CORRUGATED,
};
const RUST = [0xc08a66, 0xb9745a, 0xcf9a74, 0xa97a64],
  ROOFS = [0x7f9db4, 0xc08a66, 0xb9745e, 0xa9b9c4, 0x5f938c, 0xc98a6a, 0x9a6a58, 0x9fae98],
  TILES = [0x5f6f88, 0x6b7a90, 0x4f6a72, 0x7a6a78, 0x8c5f4e, 0x6e8a78, 0x74839a];
const TARP = [0x4a96dc, 0x3f8ad2, 0x5aa6e4, 0x4a96dc, 0x3f9f8c],
  PAINT = [0x4f8fb0, 0x5f9a7c, 0xc9604a, 0xd9a441, 0x6f7fb5, 0x7ab0b0, 0xc98aa0, 0x8f6a4a, 0xb98a5e],
  BRIGHT = [0xe5522f, 0x3f8fd0, 0xf2b33c, 0x4fa87a, 0xd8688a, 0xef8a4a, 0x35a3a8];
const GREEN = [0x6fb45c, 0x5ba35a, 0x8cc66e, 0x7fbf63],
  BLOOM = [0xf2a9c0, 0xf6d25a, 0xffffff, 0xb79ae0, 0xe5627a, 0x7f8fe0, 0xef8a4a];
/** Wall style: k = key of MAT, hex main colour, c2 colour of the odd sheets, mix their share. */
const style = (r, kinds) => {
  const k = r.pick(kinds);
  return { k, hex: K.vary(r, r.pick(PAL[k])), c2: K.vary(r, r.pick(PAL[k])), mix: r.f(0.15, 0.55) };
};

// ------------------------------------------------------------------------------------------------ bookkeeping, volumes, roofs
/** Rectangles in use on a wall or roof. */
class Area {
  constructor(u0, v0, u1, v1) {
    this.b = [u0, v0, u1, v1];
    this.u = [];
  }
  free(a, b, c, d, g = 0.05) {
    const q = this.b;
    return (
      a >= q[0] &&
      b >= q[1] &&
      c <= q[2] &&
      d <= q[3] &&
      this.u.every((e) => a > e[2] + g || c < e[0] - g || b > e[3] + g || d < e[1] - g)
    );
  }
  take(a, b, c, d) {
    this.u.push([a, b, c, d]);
    return this;
  }
  /** Finds a free place of w x h with its lower edge between v0 and v1. */
  spot(r, w, h, v0 = this.b[1], v1 = this.b[3] - h, tries = 7) {
    for (let i = 0; i < tries; i++) {
      const x = r.f(this.b[0], Math.max(this.b[0], this.b[2] - w)),
        y = r.f(v0, Math.max(v0, v1));
      if (this.free(x, y, x + w, y + h)) {
        this.take(x, y, x + w, y + h);
        return [x, y];
      }
    }
    return null;
  }
}
/** Wall rectangle in the wall frame. Sheet metal and boards are made of single sheets of different age. */
function skin(mb, x0, x1, y0, y1, s, lod, r) {
  if (x1 - x0 < 0.02 || y1 - y0 < 0.02) return;
  mb.use(s.hex, MAT[s.k]);
  if (s.k === 'clap') {
    mb.quad(
      [x0, y0, 0],
      [x1, y0, 0],
      [x1, y1, 0],
      [x0, y1, 0],
      [
        [y0, x0],
        [y0, x1],
        [y1, x1],
        [y1, x0],
      ],
    );
    if (!lod) {
      mb.use(dark(s.hex, 0.16), M.PLAIN);
      const n = Math.max(1, Math.round((x1 - x0) / 0.95));
      for (let i = 0; i <= n; i++) {
        const x = clamp(lerp(x0, x1, i / n), x0 + 0.025, x1 - 0.025);
        Q(mb, x - 0.02, y0, x + 0.02, y1, 0.014);
      }
    }
    return;
  }
  if (lod || (s.k !== 'tin' && s.k !== 'board')) {
    Q(mb, x0, y0, x1, y1, 0);
    return;
  }
  let x = x0;
  while (x < x1 - 1e-3) {
    let e = x + r.f(0.8, 1.7);
    if (x1 - e < 0.5) e = x1;
    const t = r.next();
    mb.use(t < s.mix * 0.6 ? s.c2 : t < s.mix ? r.pick(RUST) : K.vary(r, s.hex, 0.04), MAT[s.k]);
    mb.quad(
      [x, y0, 0],
      [e, y0, 0],
      [e, y1, 0],
      [x, y1, 0],
      [
        [x, y0],
        [e, y0],
        [e, y1],
        [x, y1],
      ],
    );
    x = e;
  }
}
/**
 * Volume { x0,z0,x1,z1,y0,y1, s: style, m: { side: -1 left out | facade pattern on every lod }, p: { side: facade pattern on lod 2 }, bay, fh, under: overhanging bottom, near: side that draw() builds itself on lod 0 and 1, hole: { x0, x1, y1 } opening in the front (lod 0 and 1), roof, tarp }.
 * roof: { k: 'lean' | 'gable' | 'hip' | 'barrel' | 'flat', rise, high | axis, over, th, hex, mat, ph + edge (flat), cut: [boxes standing on a flat roof] }.
 */
function vol(mb, v, lod, P) {
  if (v.solid && lod > 1) v = { ...v, y0: 0, m: undefined, s: { ...v.s, hex: dark(v.s.hex, 0.25) } }; // open shed: a solid box from afar
  const low = v.y0 < 0.01,
    top = v.y1 + (lod > 1 && v.roof?.k === 'flat' ? v.roof.ph * 0.5 : 0);
  for (const side of 'frbl') {
    const m = v.m?.[side] ?? 0;
    if (m === -1 || (lod < 2 && v.near === side)) continue;
    const pat = m >= 40 ? m : lod > 1 ? (v.p?.[side] ?? 0) : 0;
    K.onSide(mb, v, side, (L) => {
      if (lod > 1 && low && P.drop > 0.01) {
        mb.use(v.s.hex, MAT[v.s.k]);
        Q(mb, 0, -P.drop, L, 0, 0);
      }
      if (pat) mb.use(v.s.hex).facade(0, 0, L, 0, v.y0, top, pat, v.bay ?? 2, v.fh ?? 2.6, v.s.hex);
      else if (v.hole && side === (v.hole.side || 'f') && lod < 2) {
        const h = v.hole,
          r = sub(P, 'hole' + v.x0);
        skin(mb, 0, h.x0, v.y0, v.y1, v.s, lod, r);
        skin(mb, h.x1, L, v.y0, v.y1, v.s, lod, r);
        skin(mb, h.x0, h.x1, h.y1, v.y1, v.s, lod, r);
        skin(mb, h.x0, h.x1, v.y0, h.y0 || v.y0, v.s, lod, r);
      } else skin(mb, 0, L, v.y0, top, v.s, lod, sub(P, side + v.x0 + v.y0 + v.z1));
    });
  }
  if (v.under && lod < 2) mb.use(dark(v.s.hex, 0.2), M.WOOD).box(v.x0, v.y0, v.z0, v.x1, v.y0, v.z1, 'y');
  const R = v.roof;
  if (!R) return;
  const q = [v.x0, v.z0, v.x1, v.z1, v.y1],
    o = { over: R.over, th: R.th, hex: R.hex, mat: R.mat };
  if (R.k === 'lean') K.leanTo(mb, ...q, { ...o, rise: R.rise, high: R.high, wall: v.s.hex, wallMat: MAT[v.s.k] }, lod);
  else if (R.k === 'gable')
    K.gableRoof(
      mb,
      ...q,
      R.rise,
      { ...o, axis: R.axis, gable: v.s.hex, gableMat: MAT[v.s.k], ridge: !v.tarp?.both, rafters: R.rafters },
      lod,
    );
  else if (R.k === 'saw') K.sawtooth(mb, ...q, { rise: R.rise, axis: R.axis, hex: R.hex, wall: v.s.hex, n: R.n }, lod);
  else if (R.k === 'hip') K.hipRoof(mb, ...q, R.rise, o, lod);
  else if (R.k === 'barrel')
    K.barrelRoof(
      mb,
      ...q,
      { rise: R.rise, axis: R.axis, hex: R.hex, mat: R.mat, wall: v.s.hex, over: R.over, ribs: 1.8 },
      lod,
    );
  else if (lod > 1) mb.use(R.hex, M.ROOF_FLAT).box(v.x0, top, v.z0, v.x1, top, v.z1, 'Y');
  else {
    K.yards(mb, v.x0, v.z0, v.x1, v.z1, v.y1, [], { hex: R.hex, mat: M.ROOF_FLAT }, R.cut || []);
    if (R.ph > 0.02)
      K.parapet(
        mb,
        v,
        v.y1,
        { kind: R.edge || 'plain', h: R.ph, t: 0.14, hex: v.s.hex, mat: MAT[v.s.k], surface: false, gates: R.gates },
        lod,
      );
  }
  if (v.tarp) tarp(mb, v, lod);
}
/** Slopes of a lean-to or gable roof as frames. */
function slopes(v, over = v.roof.over) {
  const R = v.roof,
    cx = (v.x0 + v.x1) / 2,
    cz = (v.z0 + v.z1) / 2,
    w = v.x1 - v.x0,
    d = v.z1 - v.z0,
    th = R.th,
    S = (yaw, W, zH, zL, yH, k) => ({ cx, cz, yaw, W, zH, zL, yH, k, S: (zL - zH) * Math.hypot(1, k) });
  if (R.k === 'lean') {
    const s = R.high === 'l' || R.high === 'r',
      W = (s ? d : w) / 2,
      D = (s ? w : d) / 2,
      k = R.rise / (2 * D);
    return [
      S(
        { b: 0, f: PI, l: PI / 2, r: -PI / 2 }[R.high],
        W + over,
        -D - over,
        D + over,
        v.y1 + (2 * D + over) * k + th,
        k,
      ),
    ];
  }
  if (R.k !== 'gable') return [];
  const X = R.axis === 'x',
    W = (X ? w : d) / 2,
    D = (X ? d : w) / 2,
    k = R.rise / D;
  return (X ? [0, PI] : [PI / 2, -PI / 2]).map((a) => S(a, W + over, 0, D + over, v.y1 + R.rise + th, k));
}
const onSlope = (mb, s, fn) => {
  mb.push().translate(s.cx, 0, s.cz).rotateY(s.yaw).translate(0, s.yH, s.zH).rotateX(Math.atan(s.k));
  fn(s.W, s.S);
  mb.pop();
};
/** Height of the roof surface of slope s at (x, z) of the lot, or null beside it. */
function heightAt(s, x, z) {
  const c = Math.cos(s.yaw),
    q = Math.sin(s.yaw),
    dx = x - s.cx,
    dz = z - s.cz,
    lx = dx * c - dz * q,
    lz = dx * q + dz * c;
  return Math.abs(lx) > s.W || lz < s.zH || lz > s.zL ? null : s.yH - s.k * (lz - s.zH);
}
const roofY = (v, x, z) => {
  for (const s of slopes(v)) {
    const y = heightAt(s, x, z);
    if (y !== null) return y;
  }
  return v.y1 + (v.roof?.rise ?? 0);
};
/** Blue tarpaulin with ropes and sandbags. v.tarp: { i slope, a, b part of the width, c part of the slope, hex, both: over the ridge }. */
const tarpRect = (t, W, S) => [lerp(-W, W, t.a) + 0.05, t.both ? 0 : 0.12, lerp(-W, W, t.b) - 0.05, S * t.c - 0.03];
function tarp(mb, v, lod) {
  const t = v.tarp,
    L = slopes(v, lod > 1 ? 0 : v.roof.over);
  L.forEach((s, i) => {
    if (!t.both && i !== t.i % L.length) return;
    onSlope(mb, s, (W, S) => {
      const [x0, z0, x1, z1] = tarpRect(t, W, S),
        r = new Rng(hashN(i, Math.round(t.a * 1e4), Math.round(t.b * 1e4)));
      mb.use(t.hex, M.PLAIN);
      if (lod) {
        mb.box(x0, lod > 1 ? 0.3 : 0.1, z0, x1, lod > 1 ? 0.3 : 0.1, z1, 'Y');
        return;
      }
      mb.box(x0, 0, z0, x1, 0.045, z1, 'xXYzZ');
      const n = Math.max(1, Math.round((x1 - x0) / 1.7));
      mb.use(light(t.hex, 0.22), M.PLAIN);
      for (let k = 0; k < n; k++) {
        const x = lerp(x0, x1, (k + r.f(0.25, 0.75)) / n),
          e = r.f(0.03, 0.09);
        mb.quad([x - e, 0.07, z1], [x + e, 0.07, z1], [x + e * 0.3, 0.07, z0], [x - e * 0.3, 0.07, z0]);
      }
      mb.use(0xf0ead8, M.PLAIN);
      for (const f of [0.38, 0.78]) mb.box(x0, 0.045, lerp(z0, z1, f), x1, 0.1, lerp(z0, z1, f) + 0.025, 'xXYzZ');
      const m = Math.max(2, Math.round((x1 - x0) / 0.8));
      for (let k = 0; k < m; k++) sack(mb, lerp(x0 + 0.2, x1 - 0.2, k / (m - 1)), 0.045, z1 - 0.24 - r.f(0, 0.1), r);
    });
  });
  if (t.both && !lod) {
    const s = L[0];
    mb.push().translate(s.cx, s.yH, s.cz).rotateY(s.yaw);
    K.beam(
      mb.use(light(t.hex, 0.12), M.PLAIN),
      [lerp(-s.W, s.W, t.a) + 0.01, 0.02, 0],
      [lerp(-s.W, s.W, t.b) - 0.01, 0.02, 0],
      0.2,
      0.14,
    );
    mb.pop();
  }
}
const sack = (mb, x, y, z, r) =>
  mb
    .use(r.pick([0xf0ead8, 0xe6dcc0, 0xd9e2e6]), M.PLAIN)
    .push()
    .translate(x, y, z)
    .rotateY(r.f(-0.4, 0.4))
    .scale(1, 0.55, 0.7)
    .sphere(0, 0.1, 0, 0.2, 6, 3)
    .pop();
/** What lies on a shed roof: odd sheets, weights, a clear plastic sheet. dense about 1. */
function roofLife(mb, v, r, dense = 1) {
  slopes(v).forEach((s, i) =>
    onSlope(mb, s, (W, S) => {
      const A = new Area(-W + 0.08, v.roof.k === 'gable' ? 0.32 : 0.08, W - 0.08, S - 0.1),
        t = v.tarp;
      if (t && (t.both || i === t.i % (v.roof.k === 'gable' ? 2 : 1))) A.take(...tarpRect(t, W, S));
      const n = Math.round(clamp(W * S * 0.24 * dense, 1, 6));
      if (v.roof.mat !== M.ROOF_TILE || dense > 1)
        for (let k = 0; k < n; k++) {
          const w = Math.min(r.pick([0.8, 0.9, 1.7]), W * 1.2),
            l = Math.min(r.f(0.9, 1.9), S * 0.7),
            q = A.spot(r, w, l);
          if (!q) continue;
          mb.use(r.pick([...ROOFS, ...RUST, 0xbfe0e6, 0xd9dcd8]), M.CORRUGATED).box(
            q[0],
            0,
            q[1],
            q[0] + w,
            0.03,
            q[1] + l,
            'xXYzZ',
          );
        }
      const m = Math.round(clamp(W * S * 0.5 * dense, 2, 9));
      for (let k = 0; k < m; k++) {
        const c = r.next();
        if (c < 0.5) {
          const q = A.spot(r, 0.3, 0.3);
          if (q)
            mb.use(r.pick([0xb9c0c4, 0xc9c4ba, 0xc98468, 0xa9b0b8]), M.PLAIN)
              .push()
              .translate(q[0] + 0.15, 0, q[1] + 0.15)
              .rotateY(r.f(0, 3))
              .cbox(0, 0, 0, r.f(0.16, 0.26), r.f(0.08, 0.14), 0.14)
              .pop();
        } else if (c < 0.72) {
          const q = A.spot(r, 0.62, 0.62);
          if (q) tyre(mb, q[0] + 0.31, 0, q[1] + 0.31, 0.29, 0.17);
        } else {
          const w = Math.min(r.f(1, 2.2), W * 1.3),
            q = A.spot(r, w, 0.14);
          if (q) mb.use(r.pick(PAL.board), M.WOOD).box(q[0], 0, q[1], q[0] + w, 0.05, q[1] + 0.12, 'xXYzZ');
        }
      }
    }),
  );
}

// ------------------------------------------------------------------------------------------------ small things
const ngon = (x, z, r, n, a = 0) =>
  Array.from({ length: n }, (_, i) => [x + Math.cos(a + (i / n) * 2 * PI) * r, z + Math.sin(a + (i / n) * 2 * PI) * r]);
const tyre = (mb, x, y, z, R = 0.3, h = 0.2) => {
  mb.use(0x5b667c, M.PLAIN)
    .cyl(x, y, z, R * 0.94, h * 0.5, 10, { r1: R, cap: false })
    .cyl(x, y + h * 0.5, z, R, h * 0.5, 10, { r1: R * 0.9 });
  mb.use(0x465069, M.PLAIN).poly(ngon(x, z, R * 0.52, 8), y + h + 0.021);
};
/** Wheel standing in the plane z = const, axle along z. */
const wheel = (mb, x, y, z, R, w = 0.07) => {
  mb.push()
    .translate(x, y, z - w / 2)
    .rotateX(PI / 2);
  mb.use(0x56617a, M.PLAIN).cyl(0, 0, 0, R, w, 12, { capBottom: true });
  mb.pop();
  mb.use(0xd3dade, M.PLAIN);
  K.disc(mb, x, y, z + w / 2 + 0.021, R * 0.76, 10);
  K.at(mb, x, 0, z, PI, () => K.disc(mb, 0, y, w / 2 + 0.021, R * 0.76, 10));
};
const leaf = (mb, x, y, z, r, hex, sy = 1) => mb.use(hex, M.LEAVES).sphere(x, y, z, r, 6, 3, { sy });
/** Something green in whatever holds earth: tin can, paint bucket, foam box, pot. Returns the width used. */
function plant(mb, x, y, z, r, low = false) {
  const g = r.pick(GREEN),
    f = r.pick(BLOOM),
    t = r.next() * (low ? 0.86 : 1),
    s = r.f(0.09, low ? 0.14 : 0.16);
  if (t < 0.22) {
    mb.use(0xeef1f0, M.PLAIN).cbox(x + 0.26, y, z, 0.5, 0.22, 0.32);
    for (let i = 0; i < 3; i++)
      leaf(mb, x + 0.1 + i * 0.16, y + 0.27, z + r.f(-0.05, 0.05), 0.11, i === 1 ? light(g, 0.15) : g);
    if (r.chance(0.5)) leaf(mb, x + 0.2, y + 0.4, z + 0.08, 0.05, f);
    return 0.54;
  }
  const h = Math.min(s * r.f(1.6, 2.4), low ? 0.28 : 1),
    c = r.pick([0xd3dade, 0xc98468, 0x5b8fd0, 0xe5836a, 0xf2d58a, 0xe6dfd2, 0x8fc6a8]),
    X = x + s;
  mb.use(c, M.PLAIN).cyl(X, y, z, t < 0.6 ? s : s * 0.75, h, 7, { r1: s });
  if (t < 0.6) {
    mb.use(light(c, 0.5), M.PLAIN).cyl(X, y + h * 0.35, z, s + 0.012, h * 0.3, 7, { cap: false });
  }
  if (t > 0.86) {
    mb.use(0xb98a5e, M.PLAIN).cyl(X, y + h, z, 0.012, 1.1, 3, { cap: false });
    leaf(mb, X, y + h + 0.45, z, s * 1.05, g, 3.2);
    for (let i = 0; i < 3; i++) leaf(mb, X + r.f(-0.1, 0.1), y + h + 0.25 + i * 0.3, z + s * 0.9, 0.06, f);
  } else if (t > 0.72)
    mb.use(g, M.LEAVES).cyl(X, y + h, z, s * 0.4, s * (low ? 2.5 : 3.4), 6, { r1: s * 1.5, cap: true });
  else {
    leaf(mb, X, y + h + s * 0.7, z, s * 1.25, g, r.f(0.8, 1.2));
    for (let i = 0; i < 2; i++) leaf(mb, X + (i ? 0.7 : -0.6) * s, y + h + s * 1.5, z + s * (i ? 0.5 : 0.8), 0.055, f);
  }
  return 2 * s + 0.05;
}
const plants = (mb, x0, x1, y, z, r, low) => {
  let x = x0;
  while (x < x1 - 0.5) x += plant(mb, x, y, z, r, low) + r.f(0, 0.08);
};
/** Cat, facing +z before yaw: sitting or curled up. */
function cat(mb, x, y, z, yaw, r) {
  const c = r.pick([0xf2ebdd, 0xe5a866, 0x7d8494, 0xd9c2a0, 0xfaf7ee, 0xb98a68]),
    c2 = r.pick([0xfaf7ee, c, 0xe5a866]),
    sit = r.chance(0.6);
  K.at(mb, x, y, z, yaw, () => {
    mb.use(c, M.PLAIN);
    const hy = sit ? 0.33 : 0.17,
      hz = sit ? 0.07 : 0.15;
    if (sit) {
      mb.push().translate(0, 0, -0.02).rotateX(-0.25).sphere(0, 0.14, 0, 0.1, 6, 4, { sy: 1.45 }).pop();
      for (const s of [-1, 1]) mb.cyl(s * 0.045, 0, 0.09, 0.025, 0.16, 4, { cap: false });
    } else mb.push().scale(1, 0.6, 1.5).sphere(0, 0.13, 0, 0.13, 7, 4).pop();
    mb.use(c2, M.PLAIN).sphere(0, hy, hz, 0.078, 7, 5);
    mb.use(c, M.PLAIN);
    for (const s of [-1, 1]) mb.cyl(s * 0.045, hy + 0.05, hz, 0.03, 0.065, 4, { r1: 0.002, cap: false });
    mb.tube(
      sit
        ? [
            [0.02, 0.05, -0.1],
            [0.12, 0.03, -0.12],
            [0.17, 0.04, 0.02],
            [0.13, 0.05, 0.1],
          ]
        : [
            [0, 0.06, -0.18],
            [0.14, 0.04, -0.14],
            [0.18, 0.04, 0.04],
          ],
      0.018,
      4,
    );
  });
}
const table = (mb, x, y, z, w, d, h, hex) => {
  mb.use(hex, M.WOOD).cbox(x, y + h - 0.04, z, w, 0.04, d, 'xXyYzZ');
  for (const a of [-1, 1])
    for (const b of [-1, 1]) mb.cbox(x + a * (w / 2 - 0.05), y, z + b * (d / 2 - 0.05), 0.045, h - 0.04, 0.045, 'xXzZ');
};
const stool = (mb, x, y, z, r) => {
  const c = r.pick([0xe5836a, 0x5b8fd0, 0xf2c33c, 0xb98a5e, 0x6fb48c]);
  mb.use(c, M.PLAIN).cyl(x, y + 0.38, z, 0.17, 0.05, 8, { capBottom: true });
  mb.use(0x8b99a8, M.PLAIN);
  for (let i = 0; i < 3; i++) {
    const a = i * 2.1;
    mb.cyl(x + Math.cos(a) * 0.12, y, z + Math.sin(a) * 0.12, 0.014, 0.38, 3, { cap: false });
  }
};
/** Things at the foot of a wall: [w, d, height, draw]; frame x from 0 to w, wall at z = 0, depth d. */
const ITEMS = {
  plants: [1.16, 0.42, 0.66, (mb, r) => plants(mb, 0, 1.1, 0, 0.22, r, true)],
  vine: [
    0.4,
    0.42,
    1.6,
    (mb, r) => {
      const s = 0.13,
        f = r.pick(BLOOM),
        g = r.pick(GREEN);
      mb.use(r.pick([0xc98468, 0xd3dade, 0x5b8fd0]), M.PLAIN).cyl(0.2, 0, 0.22, s * 0.8, 0.28, 7, { r1: s });
      mb.use(0xb98a5e, M.PLAIN).cyl(0.2, 0.28, 0.22, 0.012, 1.25, 3, { cap: false });
      leaf(mb, 0.2, 0.86, 0.22, 0.15, g, 3.6);
      for (let i = 0; i < 4; i++) leaf(mb, 0.2 + r.f(-0.1, 0.1), 0.5 + i * 0.27, 0.34, 0.06, f);
    },
  ],
  veg: [
    1.3,
    0.55,
    0.55,
    (mb, r) => {
      mb.use(r.pick([0x9fb4c4, 0xb98a5e, 0xeef1f0]), M.PLAIN).box(0.03, 0, 0.06, 1.25, 0.32, 0.5, 'xXzZ');
      mb.use(0x9a7a5c, M.SOIL).box(0.03, 0.32, 0.06, 1.25, 0.32, 0.5, 'Y');
      const g = r.pick(GREEN);
      for (let i = 0; i < 5; i++) leaf(mb, 0.16 + i * 0.24, 0.38, 0.28, 0.12, i % 2 ? g : light(g, 0.12));
    },
  ],
  crates: [
    1,
    0.45,
    0.95,
    (mb, r) => {
      const n = r.i(1, 2);
      for (let i = 0; i < n; i++) {
        const m = r.i(1, 3);
        for (let j = 0; j < m; j++) {
          const c = r.pick([0xf2b33c, 0xe5604a, 0x3f8fd0, 0x4fa87a, 0xf2d95c]),
            x = 0.02 + i * 0.5 + r.f(0, 0.03),
            y = j * 0.31;
          mb.use(c, M.PLAIN).box(x, y, 0.06, x + 0.44, y + 0.29, 0.4, 'xXYzZ');
          mb.use(dark(c, 0.35), M.PLAIN);
          Q(mb, x + 0.1, y + 0.17, x + 0.34, y + 0.23, 0.421);
        }
      }
    },
  ],
  drum: [
    0.7,
    0.68,
    0.92,
    (mb, r) => {
      const c = r.pick([0x5b8fd0, 0xc98a62, 0x6f9a94, 0xe5a24a, 0x8fa6c2]);
      mb.use(c, M.PLAIN).cyl(0.34, 0, 0.34, 0.29, 0.86, 10, { cap: false });
      mb.use(dark(c, 0.2), M.PLAIN);
      for (const y of [0.28, 0.57]) mb.cyl(0.34, y, 0.34, 0.305, 0.04, 10, { cap: false });
      if (r.chance(0.5)) mb.use(0x8fc4e0, M.WATER_STILL).poly(ngon(0.34, 0.34, 0.285, 10), 0.8);
      else mb.use(0xb98a5e, M.WOOD).cyl(0.34, 0.86, 0.34, 0.32, 0.04, 8, { capBottom: true });
    },
  ],
  gas: [
    0.85,
    0.42,
    1.18,
    (mb, r) => {
      const n = r.i(1, 2);
      for (let i = 0; i < n; i++) {
        const x = 0.2 + i * 0.4;
        mb.use(0xc9d2d8, M.PLAIN)
          .cyl(x, 0, 0.2, 0.16, 0.92, 9, { cap: false })
          .cyl(x, 0.92, 0.2, 0.16, 0.12, 9, { r1: 0.07 })
          .cyl(x, 1.04, 0.2, 0.07, 0.12, 6);
        mb.use(0xe5522f, M.PLAIN).cyl(x, 0.66, 0.2, 0.178, 0.09, 9, { cap: false });
      }
    },
  ],
  washer: [
    0.75,
    0.62,
    1.05,
    (mb, r) => {
      const c = r.pick([0xf0f1ee, 0xd9e8ec, 0xf0e8d6]);
      mb.use(c, M.PLAIN).box(0.06, 0.05, 0.05, 0.62, 0.88, 0.58, 'xXzZ');
      mb.use(dark(c, 0.12), M.PLAIN).box(0.06, 0.88, 0.05, 0.62, 0.92, 0.58, 'xXYzZ');
      mb.box(0.06, 0.92, 0.05, 0.62, 1.04, 0.16, 'xXYzZ');
      mb.use(0x9cc7ea, M.PLAIN).box(0.14, 0.945, 0.22, 0.54, 0.945, 0.52, 'Y');
      mb.use(0x7f93a8, M.PLAIN);
      K.disc(mb, 0.5, 0.98, 0.185, 0.03, 6);
      mb.tube(
        [
          [0.66, 0.5, 0.1],
          [0.7, 0.2, 0.14],
          [0.72, 0.03, 0.4],
        ],
        0.025,
        4,
      );
    },
  ],
  fridge: [
    0.75,
    0.65,
    1.45,
    (mb, r) => {
      const c = r.pick([0xe9ecec, 0xc9d9c4, 0xf0dcb8]);
      mb.use(c, M.PLAIN).box(0.06, 0.04, 0.06, 0.66, 1.42, 0.6);
      mb.use(dark(c, 0.3), M.PLAIN);
      Q(mb, 0.06, 0.98, 0.66, 1.0, 0.622);
      Q(mb, 0.12, 1.06, 0.15, 1.3, 0.622);
      Q(mb, 0.12, 0.6, 0.15, 0.92, 0.622);
    },
  ],
  tyres: [
    1.05,
    0.7,
    0.62,
    (mb, r) => {
      const n = r.i(1, 3);
      for (let i = 0; i < n; i++) tyre(mb, 0.33 + r.f(-0.03, 0.03), i * 0.2, 0.36, 0.3, 0.2);
      mb.push().translate(0.84, 0.29, 0.14).rotateX(0.24);
      wheel(mb, 0, 0, 0, 0.29, 0.16);
      mb.pop();
    },
  ],
  cart: [
    2.3,
    0.95,
    1.2,
    (mb, r) => {
      const c = r.pick([0x5b8fd0, 0x6fa88a, 0xc98a62, 0x8b99a8]),
        z0 = 0.14,
        z1 = 0.84;
      mb.use(0xb98a5e, M.WOOD).box(0.1, 0.5, z0, 1.5, 0.56, z1, 'xXyYzZ');
      mb.use(c, M.PLAIN);
      for (const z of [z0 - 0.02, z1 + 0.02]) {
        K.beam(mb, [0.08, 0.72, z], [1.52, 0.72, z], 0.035, 0.035);
        K.beam(mb, [1.5, 0.6, z], [2.2, 0.86, z], 0.035, 0.035);
        for (const x of [0.12, 0.8, 1.48]) mb.cbox(x, 0.45, z, 0.03, 0.25, 0.03, 'xXzZ');
      }
      K.beam(mb, [2.2, 0.86, z0 - 0.02], [2.2, 0.86, z1 + 0.02], 0.035, 0.035);
      K.beam(mb, [1.4, 0.5, 0.49], [1.46, 0.02, 0.49], 0.04, 0.04);
      wheel(mb, 0.75, 0.32, z1 + 0.1, 0.32);
      wheel(mb, 0.75, 0.32, z0 - 0.1, 0.32);
      load(mb, 0.16, 1.44, 0.56, 0.2, 0.78, r);
    },
  ],
  boxes: [
    1.1,
    0.6,
    1.3,
    (mb, r) => {
      let y = 0;
      const n = r.i(2, 4);
      for (let i = 0; i < n; i++) {
        const h = r.f(0.14, 0.32),
          e = r.f(0, 0.06),
          c = r.pick([0xd3ae82, 0xc79a6c, 0xe0c69c]);
        mb.use(c, M.PLAIN).box(0.06 + e, y, 0.06, 0.98 - e, y + h, 0.54 - e, 'xXYzZ');
        mb.use(0xf4efe0, M.PLAIN);
        Q(mb, 0.48, y, 0.52, y + h, 0.561 - e);
        y += h;
      }
    },
  ],
  bags: [
    1.2,
    0.7,
    0.94,
    (mb, r) => {
      const n = r.i(3, 5);
      for (let i = 0; i < n; i++) {
        const up = i > 2;
        mb.use(r.pick([0xcfe6f2, 0xe9f1f2, 0xbfe0c8, 0xf0ead6, 0x9cc7ea]), M.PLAIN)
          .push()
          .translate(up ? 0.42 + (i - 3) * 0.4 : 0.26 + i * 0.36, up ? 0.42 : 0, 0.34 + r.f(-0.05, 0.05))
          .rotateY(r.f(0, 3))
          .scale(1, 0.95, 0.9)
          .sphere(0, 0.21, 0, 0.23, 6, 4)
          .cyl(0, 0.38, 0, 0.03, 0.1, 5, { r1: 0.07 })
          .pop();
      }
    },
  ],
  wood: [
    1.3,
    0.5,
    0.8,
    (mb, r) => {
      const c = r.pick(PAL.board);
      for (let j = 0; j < 4; j++)
        for (let i = 0; i < 6 - (j % 2); i++) {
          mb.use(K.vary(r, c, 0.1), M.WOOD);
          mb.push()
            .translate(0.16 + i * 0.19 + (j % 2) * 0.095, 0.09 + j * 0.165, 0.05)
            .rotateX(PI / 2)
            .cyl(0, 0, 0, 0.088, 0.38, 6, { a0: 0.5, a1: 0.5 + 2 * PI })
            .pop();
        }
    },
  ],
  planks: [
    1,
    0.6,
    2.1,
    (mb, r) => {
      const n = r.i(3, 5);
      for (let i = 0; i < n; i++) {
        const x = 0.12 + i * 0.19,
          h = r.f(1.5, 2.1);
        K.beam(
          mb.use(K.vary(r, r.pick(PAL.board), 0.08), M.WOOD),
          [x, 0.02, r.f(0.36, 0.5)],
          [x + r.f(-0.08, 0.08), h, 0.05],
          0.15,
          0.03,
        );
      }
    },
  ],
  sheets: [
    1.3,
    0.5,
    1.75,
    (mb, r) => {
      for (let i = 0; i < 3; i++) {
        const z = 0.42 - i * 0.12,
          h = 1.7 - i * 0.12,
          x = 0.08 + i * 0.14;
        mb.use(r.pick([...PAL.tin, ...RUST]), M.CORRUGATED);
        const q = [
          [x, 0, z],
          [x + 0.9, 0, z],
          [x + 0.9, h, z - 0.3],
          [x, h, z - 0.3],
        ];
        mb.quad(...q);
        mb.quad(q[1], q[0], q[3], q[2]);
      }
    },
  ],
  broom: [
    0.6,
    0.45,
    1.42,
    (mb, r) => {
      mb.use(r.pick([0x5b8fd0, 0xe5836a, 0x8fc6a8]), M.PLAIN)
        .cyl(0.4, 0, 0.26, 0.11, 0.24, 8, { r1: 0.15, cap: false, capBottom: true })
        .poly(ngon(0.4, 0.26, 0.13, 8), 0.15);
      K.beam(mb.use(0xb98a5e, M.PLAIN), [0.12, 0.25, 0.24], [0.16, 1.4, 0.04], 0.025, 0.025);
      mb.use(0xe2c27e, M.PLAIN).cyl(0.11, 0.0, 0.26, 0.11, 0.28, 6, { r1: 0.03 });
    },
  ],
  rest: [
    1.7,
    1,
    0.6,
    (mb, r) => {
      table(mb, 0.85, 0, 0.5, 0.7, 0.55, 0.42, 0xb98a5e);
      mb.use(0xe6c98a, M.WOOD).cbox(0.85, 0.42, 0.5, 0.4, 0.07, 0.4);
      for (let i = 0; i < 7; i++)
        mb.use(i % 2 ? 0xf6f2e6 : 0xd9b98c, M.PLAIN).cbox(
          0.72 + (i % 4) * 0.09,
          0.49,
          0.36 + ((i * 0.13) % 0.3),
          0.05,
          0.025,
          0.05,
        );
      stool(mb, 0.24, 0, 0.5, r);
      stool(mb, 1.46, 0, 0.5, r);
    },
  ],
  sofa: [
    1.7,
    0.85,
    0.84,
    (mb, r) => {
      const c = r.pick([0xc9705a, 0x6f9a7c, 0x7f8fb8, 0xd9b070]),
        d = dark(c, 0.18);
      mb.use(c, M.PLAIN)
        .box(0.08, 0.1, 0.08, 1.58, 0.42, 0.78, 'xXYzZ')
        .box(0.08, 0.42, 0.08, 1.58, 0.82, 0.28, 'xXYzZ');
      mb.use(d, M.PLAIN).box(0.0, 0.08, 0.05, 0.18, 0.6, 0.82).box(1.48, 0.08, 0.05, 1.66, 0.6, 0.82);
      mb.use(light(c, 0.35), M.PLAIN).box(0.84, 0.42, 0.3, 1.4, 0.54, 0.72, 'xXYzZ');
    },
  ],
  shelf: [
    1.3,
    0.45,
    1.32,
    (mb, r) => {
      mb.use(0xa87f58, M.WOOD);
      for (const x of [0.05, 1.17]) mb.box(x, 0, 0.05, x + 0.04, 1.12, 0.4);
      for (const y of [0.15, 0.57, 1.0]) {
        mb.use(0xb98a5e, M.WOOD).box(0.09, y, 0.05, 1.17, y + 0.035, 0.4, 'yYzZ');
        let x = 0.12;
        while (x < 1.0) {
          const w = r.f(0.09, 0.2),
            h = r.f(0.09, 0.26);
          if (r.chance(0.8))
            mb.use(r.pick([...BRIGHT, 0xf4f1ea, 0xd3ae82]), M.PLAIN).box(x, y + 0.035, 0.1, x + w, y + 0.035 + h, 0.32);
          x += w + 0.04;
        }
      }
    },
  ],
  sink: [
    0.85,
    0.6,
    1.04,
    (mb) => {
      mb.use(0xc9d2d4, M.CONCRETE).box(0.08, 0, 0.08, 0.76, 0.62, 0.55, 'xXzZ');
      K.hollow(mb, 0.14, 0.42, 0.14, 0.7, 0.62, 0.49, 'xXyz');
      mb.box(0.14, 0.42, 0.49, 0.7, 0.62, 0.49, 'z');
      mb.use(0xe3e8e8, M.PLAIN);
      K.strip(
        mb,
        [
          [0.11, 0.52],
          [0.73, 0.52],
          [0.73, 0.11],
          [0.11, 0.11],
        ],
        0.06,
        0.62,
        0.64,
        { closed: true },
      );
      mb.use(0x9fb0bc, M.PLAIN).box(0.4, 0.62, 0.02, 0.44, 1.02, 0.06).box(0.4, 0.96, 0.06, 0.44, 1.0, 0.24, 'xXyYZ');
      mb.use(0x5b8fd0, M.PLAIN).cyl(0.6, 0.64, 0.12, 0.05, 0.12, 6);
    },
  ],
  cat: [
    0.7,
    0.55,
    0.45,
    (mb, r) => {
      cat(mb, 0.25, 0, 0.28, r.f(-0.7, 0.7), r);
      mb.use(0xf4f1ea, M.PLAIN).cyl(0.54, 0, 0.36, 0.05, 0.045, 7, { r1: 0.075 });
    },
  ],
  bike: [1.9, 0.62, 0.6, (mb, r) => K.prop(mb, 'bicycle_parked', 0.95, 0, 0.3, r.chance(0.5) ? PI / 2 : -PI / 2)],
  nets: [
    1.5,
    0.75,
    0.6,
    (mb, r) => {
      mb.use(r.pick([0x6fa8a0, 0x7fa8c8, 0x8fae7c]), M.PLAIN)
        .push()
        .translate(0.6, 0, 0.38)
        .scale(1.4, 0.75, 0.8)
        .sphere(0, 0.12, 0, 0.36, 7, 3, { half: true })
        .pop();
      for (let i = 0; i < 6; i++)
        mb.use(r.pick([0xe5692f, 0xf6f2e6, 0xf2b33c]), M.PLAIN).sphere(
          0.2 + i * 0.19,
          0.24 + 0.2 * Math.sin(i * 1.3 + 1),
          0.62 - (i % 2) * 0.2,
          0.09,
          6,
          4,
        );
    },
  ],
  fishrack: [
    1.8,
    0.6,
    1.7,
    (mb, r) => {
      mb.use(0xa87f58, M.WOOD);
      for (const x of [0.08, 1.7]) K.beam(mb, [x, 0, 0.4], [x, 1.65, 0.3], 0.06, 0.06);
      K.beam(mb, [0, 1.6, 0.3], [1.78, 1.6, 0.3], 0.04, 0.04);
      K.beam(mb, [0, 1.05, 0.34], [1.78, 1.05, 0.34], 0.04, 0.04);
      for (let i = 0; i < 12; i++) {
        const y = i % 2 ? 1.03 : 1.58,
          x = 0.18 + (i >> 1) * 0.27;
        mb.use(r.pick([0xc3d3dc, 0xe2c0a4, 0xaebfcc]), M.PLAIN).cbox(
          x,
          y - 0.3,
          i % 2 ? 0.34 : 0.3,
          0.09,
          0.27,
          0.03,
          'xXyYzZ',
        );
      }
    },
  ],
};
/** Load of a handcart: cardboard, cans in bags, a kettle on top. */
function load(mb, x0, x1, y, z0, z1, r) {
  let x = x0;
  const t = r.i(0, 2);
  while (x < x1 - 0.3) {
    const w = Math.min(r.f(0.34, 0.6), x1 - x - 0.01);
    if (t === 0) {
      let h = y;
      for (let i = 0; i < 3; i++) {
        const e = i * 0.02,
          k = r.f(0.1, 0.24);
        mb.use(r.pick([0xd3ae82, 0xc79a6c, 0xe0c69c]), M.PLAIN).box(x + e, h, z0 + e, x + w - e, h + k, z1 - e);
        h += k;
      }
    } else if (t === 1)
      mb.use(r.pick([0xcfe6f2, 0xe9f1f2, 0xbfe0c8]), M.PLAIN)
        .push()
        .translate(x + w / 2, y, (z0 + z1) / 2)
        .scale(1, 1.1, 1.05)
        .sphere(0, 0.24, 0, w * 0.52, 7, 4)
        .pop();
    else {
      const c = r.pick(GREEN);
      mb.use(0xc79a6c, M.WOOD).box(x, y, z0, x + w - 0.04, y + 0.2, z1);
      for (let i = 0; i < 4; i++)
        leaf(
          mb,
          x + w * (0.25 + 0.42 * (i % 2)),
          y + 0.24,
          lerp(z0, z1, i < 2 ? 0.3 : 0.7),
          0.12,
          i % 3 ? c : 0xf0ead6,
        );
    }
    x += w;
  }
}
/** Row of things along a wall between x0 and x1, avoiding the ranges in `keep`; low: [x0, x1, height] under windows. */
function row(mb, x0, x1, depth, r, list, { fill = 0.75, keep = [], y = 0, low = [] } = {}) {
  let L = r.shuffle(list.slice()),
    x = x0 + r.f(0, 0.3);
  while (x < x1 - 0.5 && L.length) {
    const hit = keep.find((k) => x > k[0] - 0.05 && x < k[1]);
    if (hit) {
      x = hit[1] + 0.05;
      continue;
    }
    const stop = Math.min(x1, ...keep.filter((k) => k[0] >= x).map((k) => k[0])),
      id = L.find(
        (k) =>
          ITEMS[k][0] <= stop - x &&
          ITEMS[k][1] <= depth &&
          !low.some((q) => x < q[1] && x + ITEMS[k][0] > q[0] && q[2] < ITEMS[k][2]),
      );
    if (!id) {
      x = stop + 0.06;
      if (stop >= x1) break;
      continue;
    }
    if (r.chance(fill)) K.at(mb, x, y, 0, 0, () => ITEMS[id][3](mb, r));
    if (id !== 'plants' || r.chance(0.5)) L = L.filter((k) => k !== id);
    x += ITEMS[id][0] + r.f(0.05, 0.5);
  }
}

// ------------------------------------------------------------------------------------------------ larger parts
const wire = (mb, a, b, sag = 0.3, n = 5, hex = 0x55617a) => {
  const p = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    p.push([lerp(a[0], b[0], t), lerp(a[1], b[1], t) - 4 * sag * t * (1 - t), lerp(a[2], b[2], t)]);
  }
  mb.use(hex, M.PLAIN).tube(p, 0.014, 3);
  return p;
};
const bulbs = (mb, a, b, sag, n) => {
  const p = wire(mb, a, b, sag, n + 1);
  for (let i = 1; i <= n; i++)
    mb.use(i % 3 ? 0xffe2a0 : 0xffc48a, M.EMISSIVE, 130).sphere(p[i][0], p[i][1] - 0.08, p[i][2], 0.065, 5, 4);
};
/** Leaning private service pole with cross arm, meter and a tangle of wires to the points in `to`. */
function mast(mb, x, z, h, to, r) {
  const lx = (x > 0 ? -1 : 1) * r.f(0, 0.03) * h,
    top = [x + lx, h, z];
  mb.use(r.pick([0xa58a70, 0x9a8f86, 0xb9c0c4]), M.WOOD).tube([[x, -0.1, z], top], 0.075, 7);
  mb.use(0x8f7a68, M.PLAIN).cbox(top[0], h - 0.42, z - 0.12, 0.066, 0.08, 0.95, 'xXyYzZ');
  mb.use(0xf4f1ea, M.PLAIN);
  for (const k of [-0.4, 0.4]) mb.cyl(top[0], h - 0.34, z - 0.12 + k, 0.04, 0.1, 6);
  mb.use(0xb9c4cc, M.PLAIN).cbox(x, 1.35, z + 0.16, 0.26, 0.4, 0.16);
  mb.use(0x7f93a8, M.PLAIN);
  K.disc(mb, x, 1.58, z + 0.262, 0.07, 7);
  if (r.chance(0.5)) mb.use(0x9fb0bc, M.PLAIN).cyl(top[0], h - 1.15, z + 0.24, 0.17, 0.5, 8, { capBottom: true });
  to.forEach((p, i) => {
    const k = [-0.4, 0.4, 0][i % 3];
    wire(mb, [top[0], h - (k ? 0.25 : 0.62), z + (k ? k - 0.12 : 0)], p, r.f(0.15, 0.45));
    if (r.chance(0.5))
      wire(
        mb,
        [top[0], h - (k ? 0.29 : 0.7), z + (k ? k - 0.12 : 0)],
        [p[0] + r.f(-0.3, 0.3), p[1] - 0.12, p[2]],
        r.f(0.4, 0.7),
      );
  });
  const c = [];
  for (let i = 0; i <= 10; i++) {
    const a = (i / 5) * 2 * PI;
    c.push([top[0] + 0.1 + Math.cos(a) * 0.17, h - 0.85 + Math.sin(a) * 0.17, z + 0.1 + i * 0.006]);
  }
  mb.use(0x55617a, M.PLAIN).tube(c, 0.013, 3);
}
/** Part of wall `side` of v that the volume q covers (with its roof), for `used` of face(). */
const leanRect = (v, q, side, up = 0.5) => {
  const [a, e] =
    side === 'f'
      ? [q.x0 - v.x0, q.x1 - v.x0]
      : side === 'b'
        ? [v.x1 - q.x1, v.x1 - q.x0]
        : side === 'r'
          ? [v.z1 - q.z1, v.z1 - q.z0]
          : [q.z0 - v.z0, q.z1 - v.z0];
  return [a - 0.3, q.y0 - 0.1, e + 0.3, q.y1 + (q.roof?.rise || 0) + up];
};
/** Steep steel or timber flight in a wall frame: climbs from (x0, y0) in direction dir to height y1 between z0 and z0 + w. Returns its length. */
function flight(mb, x0, y0, y1, dir, z0, w, hex, lod, { land = 0.9 } = {}) {
  const n = Math.max(3, Math.ceil((y1 - y0) / 0.21)),
    t = 0.235,
    run = n * t,
    X = (u) => x0 + dir * u,
    a = X(run),
    b = X(run + land);
  if (lod > 1) return run;
  if (lod) {
    K.beam(mb.use(hex, M.PLAIN), [x0, y0 + 0.1, z0 + w / 2], [a, y1, z0 + w / 2], w, 0.25, false);
    if (land) mb.box(a, y1 - 0.14, z0, b, y1, z0 + w);
    return run;
  }
  for (const z of [z0 + 0.04, z0 + w - 0.04])
    K.beam(mb.use(hex, M.PLAIN), [x0, y0 + 0.12, z], [a, y1 - 0.02, z], 0.05, 0.2);
  const wood = r2(hex) ? M.WOOD : M.METAL_PANEL;
  mb.use(light(hex, 0.35), wood);
  for (let i = 1; i < n; i++) {
    const u = (i - 0.5) * t,
      y = y0 + ((y1 - y0) * i) / n;
    mb.box(X(u - 0.13), y - 0.035, z0 + 0.07, X(u + 0.13), y, z0 + w - 0.07, 'xXyYzZ');
  }
  if (land) {
    mb.use(hex, M.PLAIN).box(a, y1 - 0.12, z0, b, y1, z0 + w, 'xXyYzZ');
    for (const x of [X(run + 0.06), X(run + land - 0.06)])
      mb.cbox(x, y0, z0 + w - 0.08, 0.06, y1 - y0 - 0.12, 0.06, 'xXzZ');
  }
  const z = z0 + w - 0.04;
  mb.use(hex, M.PLAIN);
  K.beam(mb, [X(0.1), y0 + 1.0, z], [a, y1 + 0.95, z], 0.04, 0.04);
  K.beam(mb, [a, y1 + 0.95, z], [b, y1 + 0.95, z], 0.04, 0.04);
  for (const u of [0.1, run * 0.5, run]) {
    const y = lerp(y0, y1, u / run);
    mb.cbox(X(u), y, z, 0.035, 0.95, 0.035, 'xXzZ');
  }
  if (land) mb.cbox(X(run + land - 0.03), y1, z, 0.035, 0.95, 0.035, 'xXzZ');
  return run;
}
const r2 = (hex) => ((hex >> 16) & 255) > (hex & 255) + 24; // warm colour = timber
/** Sheet on a light frame: slopes from height y at the wall down by `drop` over `depth`. Posts at the outer edge stand on the ground. */
function canopy(
  mb,
  x0,
  x1,
  y,
  z,
  depth,
  drop,
  hex,
  { posts = true, mat = M.CORRUGATED, foot = 0, pole = 0xa87f58 } = {},
  lod = 0,
) {
  if (lod > 1) return;
  const t = 0.05,
    D = z + depth,
    q = [
      [x0, y - drop, D],
      [x1, y - drop, D],
      [x1, y, z],
      [x0, y, z],
    ],
    u = q.map(([a, b, c]) => [a, b + t, c]);
  mb.use(hex, mat).quad(...u);
  mb.quad(q[3], q[2], q[1], q[0]);
  if (lod) return;
  mb.use(light(hex, 0.3), M.PLAIN).quad(q[0], q[1], u[1], u[0]);
  mb.quad(q[1], q[2], u[2], u[1]);
  mb.quad(q[3], q[0], u[0], u[3]);
  if (!posts) {
    mb.use(pole, M.PLAIN);
    for (const x of [x0 + 0.12, x1 - 0.12])
      K.beam(mb, [x, y - drop * 0.85 - 0.02, D - depth * 0.15], [x, y - drop - 0.45, z + 0.01], 0.035, 0.035, false);
    return;
  }
  mb.use(pole, M.WOOD);
  const n = Math.max(2, Math.round((x1 - x0) / 2.6) + 1);
  for (let i = 0; i < n; i++)
    mb.cbox(
      lerp(x0 + 0.1, x1 - 0.1, i / (n - 1)),
      foot,
      D - 0.16,
      0.08,
      y - drop + (0.16 * drop) / depth - foot,
      0.08,
      'xXzZ',
    );
  mb.box(x0 + 0.05, y - drop - 0.07 + (0.12 * drop) / depth, D - 0.1, x1 - 0.05, y - drop - 0.005, D - 0.05, 'xXyzZ');
}
/** Fence of old sheets and doors along a path (public side on the right), gates as in K.cutPath. */
function sheetFence(mb, pts, h, r, lod, gates = []) {
  if (lod > 1) return [];
  const c = K.cutPath(pts, gates),
    s = r.uint();
  if (lod) {
    const q = new Rng(s);
    for (const p of c.solid)
      for (let i = 1; i < p.length; i++)
        K.onWall(mb, ...p[i - 1], ...p[i], (L) => {
          const n = Math.max(1, Math.round(L / 2.2));
          for (let k = 0; k < n; k++)
            mb.use(q.pick([...PAL.tin, ...RUST]), M.CORRUGATED).box((L * k) / n, 0, 0, (L * (k + 1)) / n, h, 0, 'zZ');
        });
    return c.gates;
  }
  const q = new Rng(s);
  for (const p of c.solid)
    for (let i = 1; i < p.length; i++)
      K.onWall(mb, ...p[i - 1], ...p[i], (L) => {
        let x = 0;
        while (x < L - 0.02) {
          let e = x + q.f(0.7, 1.15);
          if (L - e < 0.4) e = L;
          const H = h * q.f(0.86, 1.1),
            t = q.next(),
            hex = t < 0.62 ? q.pick(PAL.tin) : t < 0.8 ? q.pick(RUST) : q.pick(PAL.board);
          mb.use(K.vary(q, hex), t < 0.8 ? M.CORRUGATED : M.WOOD).box(x, 0, -0.02, e, H, 0.02, 'xXYzZ');
          x = e;
        }
        mb.use(0x9a7354, M.WOOD).box(0.02, h * 0.7, -0.09, L - 0.02, h * 0.7 + 0.07, -0.02, 'xXyYz');
      });
  return c.gates;
}
/** Framed board with a sign of the atlas, back on the wall, centre (x, y). */
function board(mb, kind, slot, x, y, z, w, lod = 0, hex = 0xf0ece0) {
  const h = w / { h: 4, v: 0.25, s: 1 }[kind];
  if (lod > 1) return;
  if (lod) {
    mb.sign(kind, slot, x, y, z + 0.1, w, h);
    return;
  }
  mb.use(hex, M.PLAIN).box(
    x - w / 2 - 0.05,
    y - h / 2 - 0.05,
    z,
    x + w / 2 + 0.05,
    y + h / 2 + 0.05,
    z + 0.07,
    'xXyYZ',
  );
  mb.sign(kind, slot, x, y, z + 0.092, w, h);
}
/** Handwritten notes: white, yellow and pink sheets at distance z of the wall. */
const notes = (mb, x, y, z, w, n, r) => {
  mb.use(0xb98a5e, M.PLAIN).box(x, y, z, x + w, y + 0.62, z + 0.03, 'xXyYZ');
  for (let i = 0; i < n; i++) {
    const a = x + 0.05 + (i * (w - 0.1)) / n,
      e = r.f(0.02, 0.14);
    mb.use(r.pick([0xf8f6ee, 0xf6e7a8, 0xf7d3dc, 0xd3e8f2]), M.PLAIN);
    Q(mb, a, y + e, a + (w - 0.1) / n - 0.04, y + 0.58 - r.f(0, 0.12), z + 0.052);
  }
};
/** Window or what is left of it. o: board (nailed up), hood, grille, sill things. (x, y) = centre of the lower edge. */
function win(mb, x, y, w, h, o, r, lod) {
  if (o.board) {
    if (lod) {
      mb.use(0xb39a80, M.WOOD);
      Q(mb, x - w / 2, y, x + w / 2, y + h, 0.1);
      return;
    }
    mb.use(o.hex, M.PLAIN).box(x - w / 2 - 0.05, y - 0.05, 0, x + w / 2 + 0.05, y + h + 0.05, 0.05, 'xXyYZ');
    const n = Math.max(2, Math.round(h / 0.3));
    for (let i = 0; i < n; i++) {
      const Y = y + (h * (i + 0.5)) / n;
      K.beam(
        mb.use(K.vary(r, r.pick(PAL.board), 0.08), M.WOOD),
        [x - w / 2 - r.f(0, 0.1), Y + r.f(-0.05, 0.05), 0.075 + (i % 2) * 0.03],
        [x + w / 2 + r.f(0, 0.1), Y + r.f(-0.05, 0.05), 0.075 + (i % 2) * 0.03],
        0.05,
        h / n - 0.05,
      );
    }
    return;
  }
  const kind = w > 0.95 ? 'sliding' : r.pick(o.cloth ? ['fixed', 'casement'] : ['fixed', 'casement', 'sash']);
  K.windowGeo(
    mb,
    x,
    y,
    0,
    w,
    h,
    { kind, hex: o.hex, glass: o.glass, grille: o.grille, sill: o.sill, flowers: o.flowers },
    lod,
  );
  if (lod) return;
  if (o.hood)
    canopy(mb, x - w / 2 - 0.12, x + w / 2 + 0.12, y + h + 0.24, 0, 0.42, 0.13, o.hood, {
      posts: false,
      pole: 0x9a7354,
    });
  if (o.cloth) {
    mb.use(o.cloth, M.PLAIN);
    Q(mb, x - w / 2 + 0.07, y + h * 0.35, x + r.f(-0.05, 0.1), y + h - 0.07, 0.046);
  }
}
/** Look of the windows and doors of one building. */
const trimOf = (r) => ({
  frame: r.pick([0xf0eee6, 0xc3ccd4, 0x9a7354, 0xa87f58, 0x8fb0b8, 0xd9dcd8]),
  door: r.pick(PAINT),
  grille: r.chance(0.5) ? r.pick([0x8b99a8, 0xe3e6e6, 0x8fa89a]) : undefined,
  hood: r.pick(ROOFS),
  kind: r.pick(['lattice', 'panel', 'metal', 'panel', 'lattice']),
});
/**
 * Fills one wall of a volume. o: doors [{ x, w, h, kind, hex, canopy }], n windows per storey or list wins [{ x, y, w, h, ...win }], ww / wh ranges, sill, fh, board (share nailed up), hood, y1, x0, x1 (part of the wall that is free),
 * foot: list of ITEMS, depth: free ground in front, patch, life 0..1, keep [[x0, x1]] ground kept free, tag, fn(A, L, r) for more (lod 0).
 */
function face(mb, P, v, side, lod, o = {}) {
  const r = sub(P, `face${side}${o.tag || ''}${v.y0.toFixed(1)}${v.x0.toFixed(1)}`),
    T = P.trim,
    life = o.life ?? 0.6,
    room = side === 'l' ? v.x0 + P.X : side === 'r' ? P.X - v.x1 : side === 'b' ? v.z0 + P.Z : 9;
  if (lod > 1) return;
  const rails = (P.terr || [])
    .filter((t) => t.kind !== 'jetty' && Math.abs(t.y - v.y0) < 0.1 && t.up.x0 === v.x0 && t.up.z1 === v.z1)
    .flatMap((t) =>
      (side === 'f' || side === 'b'
        ? [t.lo.x0 + 0.16, t.lo.x1 - 0.16].map((x) => (side === 'f' ? x - v.x0 : v.x1 - x))
        : [t.lo.z0 + 0.16, t.lo.z1 - 0.16].map((z) => (side === 'l' ? z - v.z0 : v.z1 - z))
      ).map((u) => [u - 0.06, t.y - 0.05, u + 0.06, t.y + 1.05]),
    ); /* the railings of roof terraces end here */ // room: free depth up to the lot border, nothing may reach beyond it
  K.onSide(mb, v, side, (L) => {
    const x0 = o.x0 ?? 0,
      x1 = o.x1 ?? L,
      A = new Area(x0 + 0.08, v.y0 + 0.08, x1 - 0.08, (o.y1 ?? v.y1) - 0.06),
      g = o.ground ?? 0,
      keep = (o.keep || []).slice();
    for (const u of [...(o.used || []), ...rails]) A.take(...u);
    for (const d of o.doors || []) {
      const w = (d.w ?? (d.kind ?? T.kind) === 'lattice') ? (d.w ?? 1.5) : (d.w ?? 0.85),
        h = d.h ?? 1.98,
        y = d.y ?? v.y0;
      K.door(
        mb,
        d.x,
        y,
        0,
        w,
        h,
        {
          kind: d.kind ?? T.kind,
          hex: d.hex ?? T.door,
          frame: T.frame,
          lamp: d.lamp,
          canopy: d.canopy,
          canopyHex: d.canopy && T.hood,
          step: d.step,
        },
        lod,
      );
      A.take(
        d.x - w / 2 - 0.14,
        y - 0.2,
        d.x + w / 2 + (d.lamp ? 0.42 : 0.14),
        y + h + (d.canopy ? 0.42 : 0.16) + (d.step || 0),
      );
      if (y < 1) keep.push([d.x - w / 2 - 0.15, d.x + w / 2 + 0.15]);
    }
    const fh = o.fh ?? 2.6,
      rows = Math.max(1, Math.round(((o.y1 ?? v.y1) - v.y0) / fh)),
      W = o.wins ? o.wins.slice() : [];
    if (o.n)
      for (let j = o.from ?? 0; j < rows; j++)
        for (let i = 0; i < o.n; i++) {
          const w = r.f(...(o.ww || [0.7, 1.2])),
            h = r.f(...(o.wh || [0.7, 1])),
            k = [r.next(), r.next(), r.next(), r.next()],
            x =
              lerp(x0, x1, (i + 0.5) / o.n) +
              r.f(-0.5, 0.5) * Math.max(0, (x1 - x0) / o.n - w - 0.3) * (o.even ? 0 : 1);
          if (k[0] < (o.skip ?? 0.12) || room < 0.19) continue;
          W.push({ x, y: v.y0 + j * fh + (o.sill ?? 0.95), w, h, k });
        }
    for (const q of W) {
      const k = q.k || [r.next(), r.next(), r.next(), r.next()],
        w = Math.min(q.w, x1 - x0 - 0.4),
        s = r.uint();
      if (!A.free(q.x - w / 2 - 0.08, q.y - 0.1, q.x + w / 2 + 0.08, q.y + q.h + 0.06, 0.02)) continue;
      const hood =
          room > 0.48 &&
          !q.board &&
          k[2] < (o.hood ?? 0.3) &&
          !A.u.some(
            (e) => e[0] < q.x + w / 2 + 0.2 && e[2] > q.x - w / 2 - 0.2 && e[1] < q.y + q.h + 0.35 && e[3] > q.y + q.h,
          ) &&
          q.y + q.h + 0.35 < (o.y1 ?? v.y1),
        fl =
          room > 0.5 /* flower boxes keep clear of the fence */ &&
          !q.board &&
          !o.plain &&
          k[3] < 0.2 * life + 0.05 &&
          q.w > 0.6;
      win(
        mb,
        q.x,
        q.y,
        w,
        q.h,
        {
          hex: T.frame,
          board: q.board ?? k[1] < (o.board ?? 0.08),
          hood: hood && T.hood,
          grille: room > 0.27 ? (q.grille ?? (k[3] > 0.55 ? T.grille : undefined)) : undefined,
          glass: q.glass,
          flowers:
            fl && P.vols.some((u) => u !== v && Math.abs(u.y1 + (u.roof?.ph || 0) - q.y) < 0.6)
              ? false
              : fl && r2(s)
                ? 0xf2a9c0
                : fl, // none where a parapet of a lower roof meets the wall
          cloth: k[1] > 0.65 && w > 0.6 ? [0xf2e2c0, 0xf7d3d3, 0xd3e6f2, 0xe6ddf0][s & 3] : 0,
          sill: q.sill,
        },
        new Rng(s),
        lod,
      );
      A.take(q.x - w / 2 - 0.12, q.y - (fl ? 0.34 : 0.14), q.x + w / 2 + 0.12, q.y + q.h + (hood ? 0.32 : 0.1));
    }
    if (lod) {
      o.far?.(L);
      return;
    }
    const q = new Rng(r.uint()),
      H = A.b[3] - A.b[1];
    o.fn?.(A, L, q);
    const area = (x1 - x0) * H,
      ac = room < 0.47 ? 0 : clamp(Math.round(area * 0.05 * life * (o.ac ?? 1)), 0, 6),
      np = Math.round(area * 0.09 * (o.patch ?? 1) * P.worn);
    for (let i = 0; i < ac; i++) {
      const s = A.spot(q, 0.95, 0.75, v.y0 + 0.3);
      if (s) K.acUnit(mb, s[0] + 0.42, s[1] + 0.1, 0, { pipe: 0.06, hex: q.pick([0xe9ecec, 0xe6e0d0, 0xdde4e8]) });
    }
    for (let i = 0; i < np; i++) {
      const w = q.f(0.35, 1),
        h = q.f(0.3, 0.9),
        s = A.spot(q, w, h);
      if (!s) continue;
      const t = q.next();
      mb.use(
        t < 0.4 ? q.pick(PAL.tin) : t < 0.7 ? q.pick(PAL.board) : light(v.s.hex, 0.35),
        t < 0.4 ? M.CORRUGATED : t < 0.7 ? M.WOOD : M.PLAIN,
      ).box(s[0], s[1], 0, s[0] + w, s[1] + h, 0.03, 'xXyYZ');
    }
    if (room > 0.24 && q.chance(life)) {
      const s = A.spot(q, 0.4, 0.5, v.y0 + 1.1, v.y0 + 1.5);
      if (s) K.meterBoxes(mb, s[0] + 0.2, s[1] + 0.06, 0, 1);
    }
    if (room > 0.27 && q.chance(life * 0.7)) {
      const s = A.spot(q, 0.4, 0.4, v.y0 + 1.5);
      if (s) K.vent(mb, s[0] + 0.2, s[1], 0, { kind: q.pick(['hood', 'grille', 'round']) });
    }
    if (room > 0.34 && o.pipe !== false && q.chance(life * 0.7) && H > 2) {
      const X = q.chance(0.5) ? x0 + 0.21 : x1 - 0.21;
      if (A.free(X - 0.07, v.y0 + 0.1, X + 0.07, A.b[3])) {
        K.pipeRun(mb, X, v.y0 + 0.02, A.b[3], 0, {
          r: 0.04,
          shoe: v.y0 < 0.1,
          hex: q.pick([0xb9c4cc, 0xc9b8a0, 0x9fb4c4]),
        });
        if (v.y0 < 0.1) keep.push([X - 0.14, X + 0.14]);
        A.take(X - 0.1, v.y0, X + 0.1, A.b[3]);
      }
    }
    if (o.foot && v.y0 < 0.1)
      row(mb, x0 + 0.05, x1 - 0.05, o.depth ?? 0.6, q, o.foot, {
        fill: o.fill ?? 0.8,
        keep,
        y: g,
        low: A.u.map((e) => [e[0], e[2], e[1] - g]),
      });
  });
}
/** Stovepipe or bath chimney: leaves the wall at height y and rises to y1 (wall frame). */
const stove = (mb, x, y, y1, hex = 0xa9b4bc) => {
  mb.use(hex, M.METAL_PANEL)
    .box(x - 0.06, y - 0.06, 0, x + 0.06, y + 0.06, 0.2, 'xXyY')
    .cyl(x, y - 0.1, 0.24, 0.075, y1 - y, 7, { cap: false, capBottom: true });
  mb.use(dark(hex, 0.2), M.PLAIN).cyl(x, y1 - 0.02, 0.24, 0.15, 0.12, 7, { r1: 0.02, capBottom: true });
};
/** Plastic or steel drum tank on a timber or steel stand. */
function tank(mb, x, y, z, r, lod, s = 1) {
  const c = r.pick([0x5fa0dc, 0xf0c04a, 0xc9d2d8, 0x7f9ab8, 0x9fc4a8]),
    R = r.f(0.42, 0.58) * s,
    h = r.f(0.9, 1.25) * s,
    l = r.f(0.25, 0.7);
  if (lod > 1) return;
  if (lod) {
    mb.use(c, M.PLAIN).cyl(x, y + l, z, R, h, 6);
    return;
  }
  mb.use(0x9a8f86, M.PLAIN);
  for (const a of [-1, 1])
    for (const b of [-1, 1]) mb.cbox(x + a * R * 0.68, y, z + b * R * 0.68, 0.07, l, 0.07, 'xXzZ');
  mb.cbox(x, y + l, z, R * 1.7, 0.06, R * 1.7, 'xXyYzZ');
  mb.use(c, M.PLAIN)
    .cyl(x, y + l + 0.06, z, R, h, 11, { cap: false })
    .cyl(x, y + l + 0.06 + h, z, R, 0.14, 11, { r1: R * 0.35 });
  mb.use(dark(c, 0.15), M.PLAIN);
  for (const k of [0.3, 0.65]) mb.cyl(x, y + l + 0.06 + h * k, z, R + 0.02, 0.05, 11, { cap: false });
}
/** Poles with a line of washing between (x0, z) and (x1, z). */
const washing = (mb, x0, x1, y, z, r) => {
  mb.use(0x9fa8b2, M.PLAIN);
  for (const x of [x0, x1]) mb.cyl(x, y, z, 0.03, 1.95, 5);
  K.laundry(mb, x0, x1, y + 1.85, z, r);
};
/** Tuft of tall grass. */
const grass = (mb, x, y, z, h, r) => {
  const c = r.pick([0x8cc66e, 0xa6d27c, 0x7fbf63, 0xb9cf7a]),
    a0 = r.f(0, 6.28);
  for (let i = 0; i < 4; i++) {
    const a = a0 + i * 1.75 + r.f(-0.3, 0.3),
      dx = Math.cos(a),
      dz = Math.sin(a),
      w = 0.07,
      l = h * r.f(0.15, 0.4),
      H = h * r.f(0.7, 1),
      p = [x - dz * w, y, z + dx * w],
      q = [x + dz * w, y, z - dx * w],
      t = [x + dx * l, y + H, z + dz * l];
    mb.use(i % 2 ? c : dark(c, 0.12), M.LEAVES);
    mb.tri(p, q, t);
    mb.tri(q, p, t);
  }
};
/** Vegetable bed framed with old boards. */
function bed(mb, x0, z0, x1, z1, r) {
  mb.use(r.pick([0xa58a70, 0x9fb4c4, 0xb98a5e]), M.WOOD);
  K.strip(
    mb,
    [
      [x0, z1],
      [x1, z1],
      [x1, z0],
      [x0, z0],
    ],
    0.05,
    0,
    0.24,
    { closed: true },
  );
  mb.use(0x9a7a5c, M.SOIL).box(x0, 0.19, z0, x1, 0.19, z1, 'Y');
  const g = r.pick(GREEN),
    nz = Math.max(1, Math.floor((z1 - z0) / 0.42)),
    nx = Math.max(1, Math.floor((x1 - x0) / 0.36)),
    tall = r.chance(0.35);
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++)
      if (r.chance(0.86))
        leaf(
          mb,
          lerp(x0, x1, (i + 0.5) / nx),
          0.26,
          lerp(z0, z1, (j + 0.5) / nz),
          r.f(0.1, 0.15),
          j % 2 ? g : light(g, 0.14),
          tall && j % 2 ? 2.4 : 1,
        );
}
/** What people make of the land left over beside and behind the house: parked car, vegetable beds, shed, tree, washing. Stays 1.15 m away from the walls, where face() puts things. */
function leftover(mb, P, r, lod, gap = 1.15, mode = 2) {
  if (lod > 1) return;
  const V = P.vols.filter((v) => v.y0 < 0.1 && v.y1 > v.y0),
    x0 = Math.min(...V.map((v) => v.x0)),
    x1 = Math.max(...V.map((v) => v.x1)),
    z0 = Math.min(...V.map((v) => v.z0)),
    zs = mode < 2 ? Math.min(P.z1, P.vols[0].z1) : P.Z - (P.step ? P.step + 0.4 : 0.35),
    A = [
      { x0: -P.X + 0.25, x1: x0 - gap, z0, z1: zs, s: 1 },
      { x0: x1 + gap, x1: P.X - 0.25, z0, z1: zs, s: 1 },
      { x0: -P.X + 0.25, x1: P.X - 0.25, z0: -P.Z + 0.25, z1: z0 - gap },
    ];
  for (const q of A) {
    const k = [r.next(), r.uint()],
      t = new Rng(k[1]),
      w = q.x1 - q.x0;
    if (w < 1.05 || q.z1 - q.z0 < 1.05) continue;
    if (q.s && !mode) continue;
    if (q.s && mode > 1 && w > 1.7 && q.z1 - q.z0 > 4 && !P.step && k[0] < 0.65) {
      K.prop(
        mb,
        t.pick(['car_kei', 'truck_kei', 'car_kei', 'car_compact']),
        (q.x0 + q.x1) / 2,
        0,
        q.z1 - 2.1,
        t.chance(0.5) ? 0 : PI,
        1,
        t.i(1, 999),
      );
      q.z1 -= 4.5;
    }
    const X = w > q.z1 - q.z0,
      len = X ? w : q.z1 - q.z0,
      dep = X ? q.z1 - q.z0 : w;
    if (len < 1.05) continue;
    let u = 0;
    while (u < len - 1.05) {
      const l = Math.min(t.f(1.6, 2.6), len - u),
        c = t.next(),
        a = X ? q.x0 + u : q.x0,
        e = X ? q.x0 + u + l : q.x0 + Math.min(dep, 2.4),
        b0 = X ? q.z0 : q.z0 + u,
        b1 = X ? q.z0 + Math.min(dep, 2.4) : q.z0 + u + l,
        mx = (a + e) / 2,
        mz = (b0 + b1) / 2;
      u += l + 0.5;
      if (e - a < 1 || b1 - b0 < 1) continue;
      const sd = new Rng(t.uint());
      if (c < 0.42) {
        if (!lod) bed(mb, a + 0.06, b0 + 0.06, e - 0.06, b1 - 0.06, sd);
      } else if (c < 0.58)
        K.gardenShed(
          mb,
          a + 0.12,
          b0 + 0.12,
          Math.min(e - a - 0.24, 1.9),
          Math.min(b1 - b0 - 0.24, 1.5),
          0,
          { h: 1.9, hex: sd.pick(PAL.tin), wood: sd.chance(0.4) },
          lod,
        );
      else if (c < 0.72 && e - a > 1.5 && b1 - b0 > 1.5)
        K.yardTree(
          mb,
          clamp(mx, -P.X + 1.2, P.X - 1.2),
          0,
          clamp(mz, -P.Z + 1.2, P.Z - 1.3),
          sd.f(2.6, 3.8),
          { kind: sd.pick(['round', 'round', 'sakura', 'pine']) },
          sd,
          lod,
        );
      else if (lod) continue;
      else if (c < 0.86 && e - a > 1.5) washing(mb, a + 0.15, e - 0.15, 0, mz, sd);
      else
        K.at(mb, a, 0, b0 + 0.05, 0, () =>
          row(
            mb,
            0,
            e - a,
            b1 - b0 - 0.1,
            sd,
            ['drum', 'crates', 'tyres', 'wood', 'sofa', 'fridge', 'boxes', 'plants', 'sheets'],
            { fill: 0.95 },
          ),
        );
    }
  }
}
const LOWLIFE = [
  'plants',
  'vine',
  'veg',
  'crates',
  'drum',
  'gas',
  'washer',
  'boxes',
  'broom',
  'cat',
  'planks',
  'shelf',
  'sink',
  'bike',
];

// ------------------------------------------------------------------------------------------------ frame of a type
/** Steps from the street at x = gx and the depth the house keeps from the front edge. */
function access(P, b, want, gx, gw = 1.5) {
  gx = clamp(gx, -P.X + gw / 2 + 0.05, P.X - gw / 2 - 0.05);
  const front = { x0: gx - gw / 2, x1: gx + gw / 2, maxDepth: Math.min(1.9, b.d * 0.25) },
    t = K.lotBase(b, null, 2, { front });
  P.lot.front = front;
  P.gates = t.gates;
  P.step = t.depth;
  P.gx = gx;
  P.F = t.depth ? Math.max(want, t.depth + (t.stairs.some((g) => g.kind === 'side') ? 1.2 : 0.95)) : want;
  /* a stride of level ground between the door step and the flight */ P.z1 = P.Z - P.F;
  return P.F;
}
const roofLean = (r, o = {}) => ({
  k: 'lean',
  high: r.pick(['b', 'b', 'f', 'l', 'r']),
  rise: r.f(0.35, 0.8),
  over: 0.2,
  th: 0.09,
  hex: K.vary(r, r.pick(ROOFS)),
  mat: r.chance(0.6) ? M.CORRUGATED : M.ROOF_METAL,
  ...o,
});
const roofGable = (r, o = {}) => ({
  k: 'gable',
  axis: r.pick(['x', 'z']),
  rise: r.f(0.7, 1.3),
  over: 0.2,
  th: 0.09,
  hex: K.vary(r, r.pick(ROOFS)),
  mat: r.chance(0.6) ? M.CORRUGATED : M.ROOF_METAL,
  ...o,
});
const tarpOf = (r, o = {}) => {
  const a = r.f(0, 0.4);
  return { i: r.i(0, 1), a, b: Math.min(1, a + r.f(0.4, 0.75)), c: r.f(0.55, 0.96), hex: r.pick(TARP), ...o };
};
/** One archetype. plan returns nothing and fills P; P.fac = class of the far facade. */
function T(id, zh, o, plan, draw) {
  const make = (b, rng) => {
    const P = {
      seed: rng.uint(),
      X: b.w / 2,
      Z: b.d / 2,
      drop: b.drop || 0,
      worn: clamp(1.15 - (b.int ?? 0.3), 0.25, 1),
      fl: b.floors,
      fh: b.floorH,
      vols: [],
      lot: { kind: 'concrete' },
      fac: FAR.HOUSE,
      trim: trimOf(rng),
    };
    plan(P, rng, b);
    return P;
  };
  return {
    id: 'poor_' + id,
    zh,
    floorH: 2.6,
    ...o,
    build(b, mb, lod, rng) {
      const P = make(b, rng);
      if (lod < 2) lotLife(b, mb, lod, P.lot);
      for (const v of P.vols) vol(mb, v, lod, P);
      draw(hush(mb, lod), P, lod, b);
    },
    far(b, rng) {
      const P = make(b, rng),
        L = P.vols
          .filter((v) => v.y1 > v.y0)
          .sort(
            (p, q) => (q.x1 - q.x0) * (q.z1 - q.z0) * (q.y1 - q.y0) - (p.x1 - p.x0) * (p.z1 - p.z0) * (p.y1 - p.y0),
          ),
        v = L[0];
      return {
        color: v.s.hex,
        roof:
          v.tarp && v.tarp.b - v.tarp.a > 0.5
            ? mixHex(v.roof?.hex ?? 0xb5c0c8, v.tarp.hex, 0.6)
            : (v.roof?.hex ?? 0xb5c0c8),
        fac: P.fac,
        boxes: L.slice(0, 3).map((q) => [
          (q.x0 + q.x1) / 2,
          (q.z0 + q.z1) / 2,
          q.x1 - q.x0,
          q.z1 - q.z0,
          q.y0,
          q.y1 + (q.roof?.rise ?? q.roof?.ph ?? 0) * 0.6,
        ]),
      };
    },
  };
}
/** Front corner of the lot for the service pole, away from the gate. */
const poleAt = (P) => [P.gx > 0 ? -P.X + 0.3 : P.X - 0.3, P.Z - 0.3];

// ================================================================================================ types
const shack = T(
  'shack',
  '铁皮棚屋',
  { zones: { POOR: 1.2, OLDTOWN: 0.03 }, w: [4, 11.5], d: [7, 18], floors: [1, 1], int: [0, 0.75] },
  (P, r, b) => {
    P.theme = r.pick(['cans', 'fish', 'green', 'craft']);
    P.lot = { kind: r.pick(['soil', 'concrete', 'gravel']), hex: r.chance(0.5) ? 0xcbbfa8 : undefined };
    const gl = r.f(0.25, 0.6),
      gr = r.f(0.25, 0.6),
      wide = r.chance(0.45) && b.w > 6 ? r.f(0.9, Math.min(2.2, b.w - 5)) : 0,
      left = r.chance(0.5),
      x0 = -P.X + gl + (left ? wide : 0),
      x1 = P.X - gr - (left ? 0 : wide),
      two = x1 - x0 > 5.4,
      xs = two ? lerp(x0, x1, r.f(0.42, 0.62)) : x1,
      door = lerp(x0 + 0.75, xs - 0.75, r.pick([0.05, 0.5, 0.95]));
    access(P, b, r.f(0.8, clamp(b.d * 0.24, 1, 2.8)), door);
    const D = Math.min(b.d - P.F - 0.35, r.f(3.7, 6)),
      z0 = P.z1 - D,
      h = r.f(2.35, 2.75),
      kinds = ['tin', 'tin', 'board', 'clap', 'mortar'];
    const main = {
      x0,
      x1: xs,
      z0,
      z1: P.z1,
      y0: 0,
      y1: h,
      s: style(r, kinds),
      roof: r.chance(0.68) ? roofLean(r, two ? { high: r.pick(['b', 'f']) } : {}) : roofGable(r),
    };
    if (r.chance(0.38 + P.worn * 0.15)) main.tarp = tarpOf(r);
    P.vols.push(main);
    P.door = door - x0;
    if (two)
      P.vols.push({
        x0: xs,
        x1,
        z0: z0 + r.f(-0.05, 0.9),
        z1: P.z1 - r.f(0.25, 1.3),
        y0: 0,
        y1: h + r.pick([-0.32, 0.45, 0.75]),
        s: style(r, kinds),
        roof: r.chance(0.5)
          ? roofLean(r, { high: r.pick(['b', 'f', 'r']), over: 0.18 })
          : roofGable(r, { axis: 'z', over: 0.18 }),
      });
    P.rem = z0 + P.Z;
    if (P.rem > 1.7) {
      const e = Math.min(P.rem - 0.3, r.f(1.4, 2.4));
      P.shed = {
        x0: x0 + r.f(0.16, 0.5),
        x1: xs - r.f(0.16, 0.4),
        z0: z0 - e,
        z1: z0,
        y0: 0,
        y1: 1.9,
        s: style(r, ['tin', 'board']),
        m: { f: -1 },
        roof: roofLean(r, { high: 'f', rise: 0.28, over: 0.12 }),
      };
      P.vols.push(P.shed);
    }
    P.porch = P.F > 1.5 && r.chance(0.6);
    P.fence = P.F > 1.6 && !P.porch && r.chance(0.65);
    P.pole = r.chance(0.6);
    P.tank = r.chance(0.3);
  },
  (mb, P, lod, b) => {
    const [m, n2] = P.vols,
      r = sub(P, 'yard'),
      L = m.x1 - m.x0,
      side = L > 3.4 ? 1 : 0,
      foot = {
        cans: ['bags', 'bags', 'cart', 'boxes', 'crates', 'plants', 'bike', 'cat'],
        fish: ['nets', 'fishrack', 'crates', 'plants', 'sink', 'drum', 'cat'],
        green: ['plants', 'veg', 'plants', 'veg', 'sink', 'cat', 'broom'],
        craft: ['wood', 'planks', 'sheets', 'crates', 'rest', 'plants', 'drum'],
      }[P.theme];
    const deep = Math.max(0.5, P.F - (P.step ? P.step + 0.3 : 0.35));
    face(mb, P, m, 'f', lod, {
      doors: [{ x: P.door, lamp: true, step: 0.12 }],
      n: side + 1,
      ww: [0.8, 1.4],
      hood: P.porch ? 0 : 0.5,
      foot,
      depth: deep,
      y1: P.porch ? 2.2 : undefined,
      keep: [[P.door - 0.7, P.door + 0.7]],
    });
    if (P.vols[1] !== P.shed && n2) {
      face(mb, P, n2, 'f', lod, { n: 1, ww: [0.7, 1.3], hood: 0.5, foot, depth: deep + P.z1 - n2.z1, tag: 'b' });
      face(mb, P, n2, 'r', lod, { n: 1, skip: 0.4 });
      face(mb, P, n2, 'b', lod, { n: 1, skip: 0.4 });
    } else face(mb, P, m, 'r', lod, { n: 1, skip: 0.35, foot: LOWLIFE, depth: P.X - m.x1 - 0.1 });
    face(mb, P, m, 'l', lod, {
      n: 1,
      skip: 0.3,
      foot: LOWLIFE,
      depth: m.x0 + P.X - 0.1,
      fn: (A, l, q) => {
        if (m.x0 + P.X > 0.42 && q.chance(0.6) && A.free(l * 0.75 - 0.2, 1.5, l * 0.75 + 0.2, A.b[3]))
          (A.take(l * 0.75 - 0.2, 1.5, l * 0.75 + 0.2, A.b[3]),
            stove(mb, l * 0.75, 1.7, m.y1 + (m.roof.rise || 0) + 0.7));
      },
    });
    face(mb, P, m, 'b', lod, {
      n: 1,
      skip: 0.3,
      y0: P.shed ? 2.3 : 0,
      wins: [],
      used: P.shed ? [[0, 0, L, 3]] : [],
      foot: P.rem > 0.6 && !P.shed ? LOWLIFE : undefined,
      depth: P.rem - 0.15,
    });
    if (P.shed) {
      face(mb, P, P.shed, 'b', lod, { n: 1, wh: [0.45, 0.6], sill: 1.1, foot: LOWLIFE, depth: P.shed.z0 + P.Z - 0.15 });
      face(mb, P, P.shed, 'l', lod, { doors: [{ x: 0.75, kind: 'panel', w: 0.7, h: 1.7 }], patch: 0.5 });
    }
    if (P.porch)
      canopy(mb, m.x0 + 0.05, m.x1 - 0.05, m.y1 - 0.12, m.z1, Math.min(P.F - 0.35, 1.6), 0.28, P.trim.hood, {}, lod);
    if (P.fence) {
      const x = [P.gates.length ? P.gates[0][0] : P.gx - 0.6, P.gates.length ? P.gates[0][1] : P.gx + 0.6],
        z = P.Z - 0.12;
      const g = [x[0] + P.X - 0.15, x[1] + P.X - 0.15];
      if (r.chance(0.55))
        sheetFence(
          mb,
          [
            [-P.X + 0.15, z],
            [P.X - 0.15, z],
          ],
          r.f(0.9, 1.6),
          r,
          lod,
          [g],
        );
      else
        K.fence(
          mb,
          [
            [-P.X + 0.15, z],
            [P.X - 0.15, z],
          ],
          0,
          { kind: r.pick(['wood', 'mesh', 'picket', 'pipe']), h: r.f(0.8, 1.2), gates: [g] },
          lod,
        );
    } else r.next();
    leftover(mb, P, sub(P, 'left'), lod, P.shed ? 1.15 : 1.5, 1);
    if (P.tank) tank(mb, m.x0 + 0.62, P.shed ? 0 : 0, -P.Z + 0.75, r, P.rem > 1.4 && !P.shed ? lod : 2);
    if (lod) return;
    const q = sub(P, 'roof');
    for (const v of P.vols) roofLife(mb, v, q, v === P.shed ? 0.6 : 1);
    if (P.pole) {
      const [x, z] = poleAt(P),
        e = m.x0 + (x > 0 ? L - 0.3 : 0.3);
      mast(
        mb,
        x,
        z,
        q.f(4, 5.2),
        [
          [e, roofY(m, e, m.z1 - 0.3) + 0.03, m.z1 - 0.3],
          [lerp(m.x0, m.x1, 0.5), roofY(m, lerp(m.x0, m.x1, 0.5), m.z0 + 0.6) + 0.03, m.z0 + 0.6],
        ],
        q,
      );
    }
    {
      const x = m.x0 + L * q.f(0.2, 0.8),
        z = lerp(m.z0, m.z1, 0.25);
      if (q.chance(0.7)) K.antenna(mb, x, z, roofY(m, x, z) - 0.05, { h: q.f(1.4, 2.4), yaw: q.f(0, 3) });
      if (q.chance(0.3)) cat(mb, x + 0.5, roofY(m, x + 0.5, z + 0.7) - 0.02, z + 0.7, q.f(-1, 1), q);
    }
    if (P.rem > 1.5 && !P.shed && L > 2.4) washing(mb, m.x0 + 0.4, m.x1 - 0.3, 0, m.z0 - 0.8, q);
  },
);

const stack = T(
  'stack',
  '自行加盖的房子',
  { zones: { POOR: 1.15, OLDTOWN: 0.05 }, w: [4, 11.5], d: [7, 18], floors: [2, 4], floorH: 2.6, int: [0, 0.95] },
  (P, r, b) => {
    P.fac = FAR.HOUSE;
    P.lot = { kind: r.pick(['concrete', 'setts', 'paving', 'soil']) };
    const lane = b.w > 6.2 && r.chance(0.7),
      right = r.chance(0.5),
      g = r.f(0.3, 0.45),
      wide = Math.min(b.w - 2 * g - (lane ? 1.15 : 0), r.f(5.5, 8.5)),
      x0 = right || !lane ? -P.X + g : P.X - g - wide,
      x1 = x0 + wide;
    P.shop = r.chance(0.35);
    const door = lerp(x0 + 0.8, x1 - 0.8, r.pick([0, 0.5, 1]));
    access(P, b, r.f(0.5, clamp(b.d * 0.16, 0.7, 1.7)), door);
    P.door = door - x0;
    const D = Math.min(b.d - P.F - 0.35, r.f(5, 8.2));
    P.lane = lane && D > 4.8 && (right ? 'r' : 'l');
    P.stairZ = P.z1 - 3.75;
    let q = { x0, x1, z0: P.z1 - D, z1: P.z1 },
      y = 0;
    const kinds = [
      ['block', 'stain', 'mortar', 'mortar'],
      ['tin', 'clap', 'board', 'mortar'],
      ['tin', 'tin', 'board'],
      ['tin', 'board'],
    ];
    P.terr = [];
    for (let i = 0; i < P.fl; i++) {
      const h = i ? r.f(2.35, 2.6) : 2.7,
        v = {
          ...q,
          y0: y,
          y1: y + h,
          s: style(r, kinds[Math.min(i, 3)]),
          under: i > 0,
          p: { f: M.WIN_PUNCHED, b: M.WIN_SMALL },
          bay: 1.9,
        };
      P.vols.push(v);
      y += h;
      if (i === P.fl - 1) {
        v.roof = r.chance(0.6)
          ? roofLean(r, { rise: r.f(0.3, 0.6) })
          : roofGable(r, { axis: q.x1 - q.x0 > q.z1 - q.z0 ? 'z' : 'x' });
        if (r.chance(0.35 * P.worn + 0.08)) v.tarp = tarpOf(r);
        break;
      }
      const t = r.next(),
        w = q.x1 - q.x0,
        d = q.z1 - q.z0,
        n = { ...q },
        e = () => r.pick([-0.05, 0.05, 0.03, -0.09]);
      const kind =
          i === 0 && t < 0.42 ? 'jetty' : t < 0.62 ? 'front' : t < 0.8 && d > 5 ? 'back' : w > 4.4 ? 'side' : 'front',
        cut = r.f(1, Math.min(1.9, d * 0.32));
      n.x0 += e();
      n.x1 += e();
      n.z0 += Math.abs(e());
      if (kind === 'jetty') n.z1 += Math.min(0.4, P.F - 0.12);
      else n.z1 += -0.06;
      if (kind === 'front') n.z1 -= cut;
      if (kind === 'back') n.z0 += cut;
      if (kind === 'side') {
        const s = P.lane === 'l' ? 1 : P.lane === 'r' ? -1 : r.sign();
        if (s > 0) n.x0 += w * r.f(0.28, 0.42);
        else n.x1 -= w * r.f(0.28, 0.42);
        P.sideTerr = s;
      }
      v.roof = { k: 'flat', ph: 0, hex: K.vary(r, r.pick([0xc3ccd2, 0xb5c0c8, 0xd3d0c6, 0x9dbfa2])), cut: [n] };
      P.terr.push({ kind, y, lo: q, up: n });
      q = n;
    }
  },
  (mb, P, lod) => {
    const V = P.vols,
      g = V[0],
      L = g.x1 - g.x0,
      r = sub(P, 'stack'),
      lanew = P.lane === 'r' ? P.X - g.x1 : P.lane === 'l' ? g.x0 + P.X : 0.3;
    const sh = P.shop && L > 4.2,
      dx = P.door,
      hw = (P.trim.kind === 'lattice' ? 1.02 : 0.74) + (dx < L / 2 ? 0.26 : 0),
      far = dx < L / 2 ? [dx + hw, L - 0.15] : [0.15, dx - hw];
    face(mb, P, g, 'f', lod, {
      doors: [{ x: dx, lamp: true, step: 0.12 }],
      n: sh ? 0 : L > 4.4 ? 2 : 1,
      used: sh ? [[far[0] - 0.1, 0, far[1] + 0.1, 2.7]] : [],
      keep: sh ? [far] : [],
      hood: 0.4,
      foot: LOWLIFE,
      depth: P.F - (P.step ? P.step + 0.2 : 0.2),
    });
    if (sh)
      K.onSide(mb, g, 'f', () => {
        K.rollerDoor(
          mb,
          ...far,
          0,
          0,
          2.25,
          {
            hex: r.pick([0xb9c8c0, 0xd6cdb8, 0x9fb4c4, 0xc3ccd2]),
            open: r.chance(0.6) ? r.f(0.35, 0.85) : 0,
            graffiti: r.chance(0.3),
          },
          lod,
        );
      });
    V.forEach((v, i) => {
      if (i) {
        const w = v.x1 - v.x0,
          t = P.terr[i - 1],
          n = w > 4.2 ? 2 : 1;
        face(mb, P, v, 'f', lod, {
          doors: t.kind === 'front' ? [{ x: 0.75, kind: 'metal', w: 0.75, h: 1.9 }] : [],
          n: n + 1,
          ww: [0.8, 1.5],
          hood: 0.45,
          fh: 2.6,
          pipe: false,
        });
      }
      const T2 = i ? P.terr[i - 1] : 0,
        laneSide = (s) => P.lane === s && lanew > 1;
      for (const s of 'rl')
        face(mb, P, v, s, lod, {
          tag: s,
          doors:
            i === 1 && laneSide(s) && P.stairZ > v.z0 + 0.45 && P.stairZ < v.z1 - 0.45
              ? [{ x: s === 'r' ? v.z1 - P.stairZ : P.stairZ - v.z0, kind: 'panel', w: 0.75, h: 1.9 }]
              : T2 && T2.kind === 'side' && (s === 'l') === P.sideTerr > 0
                ? [{ x: (v.z1 - v.z0) / 2, kind: 'metal', w: 0.75, h: 1.9 }]
                : [],
          used:
            laneSide(s) && i < 2
              ? [s === 'r' ? [0.05, 0, 4.4, 3.8] : [v.z1 - v.z0 - 4.4, 0, v.z1 - v.z0 - 0.05, 3.8]]
              : [],
          n: i || laneSide(s) ? 1 : 0,
          skip: 0.35,
          patch: i ? 1 : 0.4,
          foot: i ? undefined : ['gas', 'planks', 'broom', 'boxes', 'plants'],
          depth: laneSide(s) ? 0.2 : (s === 'l' ? g.x0 + P.X : P.X - g.x1) - 0.1,
        });
      face(mb, P, v, 'b', lod, {
        tag: 'b',
        n: w2(v),
        skip: 0.3,
        doors: T2 && T2.kind === 'back' ? [{ x: 0.7, kind: 'metal', w: 0.75, h: 1.9 }] : [],
      });
    });
    if (P.lane && lanew > 1)
      K.onSide(mb, g, P.lane, (l) => {
        const hex = r.pick([0x8b99a8, 0xa87f58, 0xc08a66]),
          run = Math.ceil(2.7 / 0.21) * 0.235;
        if (P.lane === 'r') flight(mb, 0.25, 0, 2.7, 1, 0.16, 0.8, hex, lod, { land: Math.min(0.95, l - run - 0.3) });
        else flight(mb, l - 0.25, 0, 2.7, -1, 0.16, 0.8, hex, lod, { land: Math.min(0.95, l - run - 0.3) });
      });
    for (const t of P.terr) terrace(mb, P, t, sub(P, 'terr' + t.y.toFixed(1)), lod);
    if (lod) return;
    const top = V[V.length - 1];
    roofLife(mb, top, r, 0.9);
    if (P.terr[0].kind === 'jetty')
      K.onSide(mb, g, 'f', () => {
        const u = P.terr[0].up.z1 - g.z1;
        for (const x of [0.12, L - 0.12, L / 2])
          K.beam(mb.use(0x94705a, M.WOOD), [x, 2.12, 0.02], [x, 2.66, u - 0.08], 0.09, 0.09);
      });
    const x = lerp(top.x0, top.x1, r.f(0.25, 0.75)),
      z = lerp(top.z0, top.z1, 0.3);
    K.antenna(mb, x, z, roofY(top, x, z) - 0.05, { h: r.f(1.2, 2), yaw: r.f(0, 3) });
    if (r.chance(0.4))
      K.dish(mb, x + 0.7, z + 0.5, roofY(top, x + 0.7, z + 0.5) - 0.05, { r: 0.32, yaw: r.f(-0.5, 0.5), mast: 0.3 });
    leftover(mb, P, sub(P, 'left'), lod);
    const [px, pz] = poleAt(P),
      s = V[1],
      clear = V.every((v) => px < v.x0 - 0.3 || px > v.x1 + 0.3 || pz < v.z0 - 0.7 || pz > v.z1 + 0.7);
    if (r.chance(0.6) && clear)
      mast(
        mb,
        px,
        pz,
        r.f(5, 6.2),
        [
          [lerp(s.x0, s.x1, px > 0 ? 0.92 : 0.08), s.y1 - 0.25, s.z1 + 0.02],
          [lerp(s.x0, s.x1, 0.45), s.y1 - 0.3, s.z1 + 0.02],
        ],
        r,
      );
  },
);
const w2 = (v) => (v.x1 - v.x0 > 4.2 ? 2 : 1);
/** Roof terrace of a self-built house: railing of whatever was at hand, washing, plants, tank. */
function terrace(mb, P, t, r, lod) {
  const { lo, up, y, kind } = t,
    e = 0.16,
    k = r.pick(['bars', 'wood', 'mesh', 'pipe', 'panel']),
    hex = r.pick([undefined, undefined, 0x7fa3bd, 0xb9745e, 0x8fb0a6]);
  if (kind === 'jetty') return;
  const a = lo.x0 + e,
    b = lo.x1 - e,
    f = lo.z1 - e,
    k0 = lo.z0 + e;
  const path =
    kind === 'front'
      ? [
          [a, up.z1],
          [a, f],
          [b, f],
          [b, up.z1],
        ]
      : kind === 'back'
        ? [
            [b, up.z0],
            [b, k0],
            [a, k0],
            [a, up.z0],
          ]
        : up.x0 - lo.x0 > lo.x1 - up.x1
          ? [
              [up.x0 - 0.09, k0],
              [a, k0],
              [a, f],
              [up.x0 - 0.09, f],
            ]
          : [
              [up.x1 + 0.09, f],
              [b, f],
              [b, k0],
              [up.x1 + 0.09, k0],
            ];
  K.railing(mb, path, y, { kind: k, h: 0.98, hex: k === 'wood' ? undefined : hex }, lod);
  const q =
      kind === 'front'
        ? { x0: a, x1: b, z0: up.z1, z1: f }
        : kind === 'back'
          ? { x0: a, x1: b, z0: k0, z1: up.z0 }
          : up.x0 - lo.x0 > lo.x1 - up.x1
            ? { x0: a, x1: up.x0, z0: k0, z1: f }
            : { x0: up.x1, x1: b, z0: k0, z1: f },
    w = q.x1 - q.x0,
    d = q.z1 - q.z0;
  const tk = r.chance(0.4) && Math.min(w, d) > 1.25;
  tank(mb, q.x1 - 0.68, y, kind === 'front' ? q.z1 - 0.68 : q.z0 + 0.68, r, tk ? lod : 2, 0.9);
  if (lod) return;
  if (w > d) {
    if (w > 2.2) washing(mb, q.x0 + 0.2, q.x1 - (tk ? 1.35 : 0.2), y, q.z1 - 0.35 - (kind === 'back' ? d - 0.7 : 0), r);
    plants(mb, q.x0 + 0.1, q.x1 - (tk ? 1.4 : 0.1), y, kind === 'back' ? q.z0 + 0.25 : q.z1 - 0.24, r);
  } else {
    K.at(mb, (q.x0 + q.x1) / 2, y, q.z1 - 0.3, PI / 2, () =>
      washing(mb, 0.2, Math.min(d - (tk ? 1.7 : 0.6), 3.4), 0, 0, r),
    );
    plants(mb, q.x0 + 0.1, q.x1 - 0.1, y, q.z1 - 0.24, r);
  }
}

const doya = T(
  'doya',
  '简易旅馆',
  {
    zones: { POOR: 0.95, OLDTOWN: 0.03, MIXED: 0.02 },
    w: [4, 12],
    d: [7, 18],
    floors: [3, 5],
    floorH: 2.5,
    int: [0, 1],
  },
  (P, r, b) => {
    P.fac = FAR.PUNCHED;
    const s = style(r, ['tile', 'mortar', 'mortar', 'stain']),
      gl = r.f(0.18, 0.4),
      gr = r.f(0.18, 0.4),
      x0 = -P.X + gl,
      x1 = P.X - gr,
      W = x1 - x0;
    P.notch = W > 5.6 && b.d > 9 && r.chance(0.5) ? r.sign() : 0;
    P.look = r.pick(['grid', 'grid', 'band', 'bay']);
    P.stripe = r.pick([...PAINT, 0x5b6fb5]);
    P.sign = r.pick([74, 76, 43]);
    P.roofed = r.chance(0.4);
    P.f0 = 2.8;
    const door = P.notch
      ? x0 + (P.notch > 0 ? W - 1.95 : 0) + (P.notch > 0 ? -1 : 2.95)
      : lerp(x0 + 1, x1 - 1, r.pick([0, 0.5, 1]));
    access(P, b, r.f(0.45, clamp(b.d * 0.12, 0.6, 1.4)), door, 1.6);
    const z1 = P.z1,
      z0 = Math.max(-P.Z + r.f(0.25, 0.9), z1 - r.f(8, 12.5)),
      H = P.f0 + (P.fl - 1) * b.floorH,
      hex = K.vary(r, r.pick([0xc3ccd2, 0xb5c0c8, 0xd3d8d8, 0x9dbfa2, 0xa9c4d8])),
      edge = r.pick(['plain', 'coping', 'rail']);
    const p = { f: M.WIN_PUNCHED, b: M.WIN_SMALL },
      v = {
        x0,
        x1,
        z0,
        z1,
        y0: 0,
        y1: H,
        s,
        m: { l: r.chance(0.6) ? M.WIN_SMALL : 0, r: r.chance(0.4) ? M.WIN_SMALL : 0 },
        p,
        bay: 1.7,
        fh: b.floorH,
        roof: { k: 'flat', ph: r.f(0.6, 0.95), edge, hex },
      };
    if (P.notch) {
      const xs = P.notch > 0 ? x1 - 1.95 : x0 + 1.95,
        zs = z1 - 1.95,
        f = {
          ...v,
          x0: P.notch > 0 ? x0 : xs,
          x1: P.notch > 0 ? xs : x1,
          z0: zs,
          y1: H - 0.42,
          m: { b: -1 },
          roof: { ...v.roof },
        };
      v.z1 = zs;
      P.xs = xs;
      P.vols.push(v, f);
      P.front = f;
    } else {
      P.vols.push(v);
      P.front = v;
    }
    P.door = door - P.front.x0;
    const top = P.vols[0];
    if (P.roofed && P.fl < 5 && top.z1 - top.z0 > 4.4) {
      const w = Math.min(W - 1.2, r.f(2.8, 4)),
        a = r.chance(0.5) ? x0 + 0.35 : x1 - 0.35 - w,
        h = {
          x0: a,
          x1: a + w,
          z0: z0 + 0.35,
          z1: z0 + 0.35 + Math.min(3.4, top.z1 - z0 - 1.2),
          y0: H,
          y1: H + 2.15,
          s: style(r, ['tin', 'tin', 'board']),
          roof: roofLean(r, { rise: 0.35, high: 'b' }),
        };
      top.roof.cut = [h];
      P.hut = h;
      P.vols.push(h);
    }
  },
  (mb, P, lod, b) => {
    const v = P.front,
      L = v.x1 - v.x0,
      r = sub(P, 'doya'),
      fh = b.floorH,
      dx = clamp(P.door, 0.95, L - 0.95),
      grille = P.look === 'bay' ? undefined : P.trim.grille,
      wa = dx > L / 2 ? 0.75 : 0.06,
      wb = L + 0.06 - (dx > L / 2 ? 0.12 : 0.81),
      n = Math.max(2, Math.round((wb - wa) / (P.look === 'band' ? 1.15 : 1.35))),
      wins = [],
      wx = (i) => lerp(wa, wb, (i + 0.5) / n),
      top = P.fl;
    for (let j = 1; j < top; j++)
      for (let i = 0; i < n; i++)
        wins.push({
          x: wx(i),
          y: P.f0 + (j - 1) * fh + (P.look === 'band' ? 0.95 : 1.0),
          w: P.look === 'band' ? (wb - wa) / n - 0.12 : 0.62,
          h: P.look === 'band' ? 0.75 : 0.72,
          sill: P.look === 'grid',
          grille: j < 3 ? grille : undefined,
          board: r.chance(0.04),
          k: [1, r.next(), 1, r.next() * 0.6 + 0.12],
        });
    const vend = L > 4 && Math.abs(dx - L / 2) > 0.6;
    face(mb, P, v, 'f', lod, {
      doors: [
        {
          x: dx,
          kind: 'double',
          w: 1.5,
          h: 2.05,
          hex: r.pick([0x7d8b9c, 0x9a7354, 0xa9b4bc]),
          step: P.step ? 0 : 0.1,
          canopy: Math.min(0.7, P.F - 0.1),
        },
      ],
      used: [[dx > L / 2 ? 0 : L - 0.85, P.f0, dx > L / 2 ? 0.85 : L, P.f0 + 4.7]],
      wins: [
        ...wins,
        ...(L > 4.2 ? [{ x: dx > L / 2 ? 0.95 : L - 0.95, y: 1.05, w: 1.1, h: 0.8, grille: grille ?? 0x8b99a8 }] : []),
      ],
      hood: 0,
      foot: ['bike', 'plants', 'bags', 'plants', 'boxes', 'cat', 'bike'],
      depth: P.F - 0.12,
      patch: 0.25,
      life: 0.7,
      ac: 0.5,
      fn: (A, l) => {
        const px = dx > l / 2 ? dx - 1.35 : dx + 1.0;
        if (px > 0.1 && px + 0.35 < l && A.free(px, 1.1, px + 0.36, 1.75, 0)) {
          A.take(px, 1.1, px + 0.36, 1.75);
          mb.use(0xf8f6ee, M.PLAIN).box(px, 1.1, 0, px + 0.36, 1.75, 0.04, 'xXyYZ');
          mb.use(P.stripe, M.PLAIN);
          Q(mb, px + 0.03, 1.58, px + 0.33, 1.7, 0.062);
          mb.use(0x7d8894, M.PLAIN);
          for (let i = 0; i < 4; i++)
            Q(mb, px + 0.05, 1.18 + i * 0.09, px + 0.31 - (i % 3) * 0.06, 1.21 + i * 0.09, 0.062);
        }
      },
    });
    K.onSide(mb, v, 'f', () => {
      if (lod) return;
      mb.use(P.stripe, M.PLAIN);
      if (P.look === 'band')
        for (let j = 1; j < top; j++)
          mb.box(0, P.f0 + (j - 1) * fh + 0.42, 0, L, P.f0 + (j - 1) * fh + 0.62, 0.06, 'xXyYZ');
      if (P.look === 'bay')
        for (let j = 1; j < top; j++)
          for (let i = 0; i < n; i++) {
            const x = wx(i),
              y = P.f0 + (j - 1) * fh + 0.88;
            mb.use(light(v.s.hex, 0.4), M.PLAIN).box(x - 0.42, y - 0.05, 0, x + 0.42, y + 0.02, 0.32, 'xXyYZ');
            if (r.chance(0.35)) plants(mb, x - 0.36, x + 0.2, y + 0.045, 0.17, r, true);
          }
    });
    K.at(mb, v.x0 + (dx > L / 2 ? 0.45 : L - 0.45), 0, v.z1, 0, () => {
      const h = Math.min(4.2, (top - 1) * fh - 0.5, (Math.max(P.F, 0.2) + 0.15) * 4);
      if (lod < 2) {
        if (lod) mb.bladeSign('v', P.sign, 0, P.f0 + 0.35 + h / 2, 0.52, h / 4, h, 0.2);
        else {
          mb.bladeSign('v', P.sign, 0, P.f0 + 0.35 + h / 2, 0.16 + h / 8, h / 4, h, 0.2);
          mb.use(0x8b99a8, M.PLAIN);
          for (const y of [0.7, h - 0.2]) mb.cbox(0, P.f0 + 0.3 + y, 0.08, 0.06, 0.06, 0.16, 'xXyY');
        }
      }
    });
    if (vend) K.prop(mb, 'vending_old', v.x0 + (dx > L / 2 ? 1 : L - 1), 0, v.z1 + 0.42, 0);
    const bk = P.vols[0],
      wd = bk.x1 - bk.x0;
    face(mb, P, bk, 'b', lod, {
      n: Math.max(2, Math.round(wd / 1.8)),
      ww: [0.55, 0.75],
      wh: [0.6, 0.75],
      fh,
      from: 1,
      sill: 1.1,
      even: true,
      hood: 0,
      patch: 0.4,
      ac: 1.2,
      foot: LOWLIFE,
      depth: bk.z0 + P.Z - 0.1,
    });
    for (const s of 'lr')
      if (!bk.m[s]) face(mb, P, bk, s, lod, { n: 0, patch: 0.2, ac: 0.4, tag: s });
      else if (!lod)
        K.onSide(mb, bk, s, (l) => {
          if ((s === 'l' ? bk.x0 + P.X : P.X - bk.x1) > 0.36)
            K.pipeRun(mb, l * 0.5, 0.05, bk.y1 - 0.4, 0, { n: 2, shoe: true, hex: 0xb9c4cc });
          if ((s === 'l' ? bk.x0 + P.X : P.X - bk.x1) > 0.45)
            K.acColumn(mb, l * 0.5 + 1.1, 0, P.f0 + 0.35, top - 1, fh, { side: -1, skip: 0.45 }, r, lod);
        });
    if (P.notch) {
      const cx = P.notch > 0 ? v.x1 + 0.98 : v.x0 - 0.98,
        cz = bk.z1 + 1.17,
        hx = r.pick([0x8b99a8, 0x7fa3bd, 0xb9745e, 0x6f9a94]),
        H = P.f0 + (top - 2) * fh;
      K.spiralStair(mb, cx, cz, 0, H, { r: 0.78, hex: hx, a0: PI / 2 }, lod);
      K.at(mb, cx, 0, bk.z1, 0, () => {
        for (let j = 0; j < top; j++) {
          const y = j ? P.f0 + (j - 1) * fh : 0.02;
          K.door(mb, 0, y, 0, 0.75, 1.95, { kind: 'metal', hex: P.trim.door }, lod);
          if (j && !lod) mb.use(light(hx, 0.3), M.METAL_PANEL).box(-0.5, y - 0.09, 0, 0.5, y - 0.02, 0.36, 'xXyYZ');
        }
      });
    }
    if (P.hut) {
      face(mb, P, P.hut, 'f', lod, { doors: [{ x: 0.7, kind: 'metal', w: 0.75, h: 1.85 }], n: 2, ww: [0.6, 0.9] });
      face(mb, P, P.hut, 'l', lod, { n: 1 });
      face(mb, P, P.hut, 'r', lod, { n: 1, tag: 'r' });
      if (!lod) roofLife(mb, P.hut, r, 0.8);
    }
    leftover(mb, P, sub(P, 'left'), lod);
    const roofV = bk,
      y = bk.y1,
      used = P.hut ? [P.hut] : [];
    if (!lod && !P.hut && wd > 4) {
      const z = lerp(bk.z0, bk.z1, 0.66);
      washing(mb, bk.x0 + 0.8, Math.min(bk.x1 - 0.8, bk.x0 + 5.2), y, z, r);
      used.push({ x0: bk.x0 + 0.5, x1: Math.min(bk.x1, bk.x0 + 5.6), z0: z - 0.4, z1: z + 0.4 });
    }
    K.roofClutter(
      loud(mb),
      roofV.x0,
      roofV.z0,
      roofV.x1,
      roofV.z1,
      y,
      r,
      { density: 0.6, house: !P.hut && wd * (bk.z1 - bk.z0) > 34, home: true, avoid: used, hex: v.s.hex },
      lod,
    );
  },
);

const shut = T(
  'shut',
  '半数关门的商店排',
  { zones: { POOR: 0.85, OLDTOWN: 0.05 }, w: [4.6, 12], d: [8, 20], floors: [2, 2], floorH: 2.7, int: [0, 1] },
  (P, r, b) => {
    const gl = r.f(0.15, 0.4),
      gr = r.f(0.15, 0.4),
      x0 = -P.X + gl,
      x1 = P.X - gr,
      n = clamp(Math.round((x1 - x0) / r.f(2.5, 3.2)), 1, 4),
      W = (x1 - x0) / n;
    P.f0 = 2.85;
    const h = P.f0 + r.f(2.2, 2.6);
    P.lot = { kind: r.pick(['paving', 'concrete', 'setts']) };
    P.open = r.i(0, n - 1);
    P.eye = r.chance(0.7);
    access(P, b, r.f(0.8, clamp(b.d * 0.16, 1, 1.7)), x0 + (P.open + 0.5) * W, Math.min(W, 2));
    const D = Math.min(b.d - P.F - 0.35, r.f(5.8, 9)),
      s = style(r, ['mortar', 'board', 'clap', 'stain']),
      tile = r.chance(0.5);
    const v = {
      x0,
      x1,
      z0: P.z1 - D,
      z1: P.z1,
      y0: 0,
      y1: h,
      s,
      near: 'f',
      p: { f: M.SHUTTER, b: M.WIN_SMALL },
      bay: W,
      fh: h / 2,
      roof: roofGable(r, {
        axis: 'x',
        rise: D * r.f(0.13, 0.2),
        over: 0.13,
        ...(tile ? { hex: K.vary(r, r.pick(TILES)), mat: M.ROOF_TILE, th: 0.14 } : {}),
      }),
    };
    if (r.chance(0.3 + 0.2 * P.worn)) v.tarp = tarpOf(r, { i: 1 });
    P.vols.push(v);
    P.units = Array.from({ length: n }, (_, i) => ({
      a: x0 + i * W,
      b: x0 + (i + 1) * W,
      open: i === P.open || r.chance(0.18),
      crown: r.chance(0.55) ? r.f(0.5, 1.3) : r.f(0.12, 0.3),
      s: r.chance(0.45) ? s : style(r, ['mortar', 'tin', 'board', 'clap', 'tile']),
      sign: r.pick(['live', 'dead', 'frame']),
      slot: r.pick([11, 14, 16, 26, 35, 43, 48, 47, 58, 5, 33, 38, 27, 104, 12]),
    }));
    for (const u of P.units) if (u.open) u.sign = 'live';
    const rem = v.z0 + P.Z;
    if (rem > 2)
      P.vols.push(
        (P.back = {
          x0: x0 + r.f(0.2, 0.7),
          x1: x1 - r.f(0.2, 0.7),
          z0: v.z0 - Math.min(rem - 0.3, r.f(1.6, 3.4)),
          z1: v.z0,
          y0: 0,
          y1: 2.15,
          s: style(r, ['tin', 'board', 'block']),
          m: { f: -1 },
          roof: roofLean(r, { high: 'f', rise: 0.45, over: 0.15 }),
        }),
      );
  },
  (mb, P, lod) => {
    const v = P.vols[0],
      r = sub(P, 'shut'),
      z = v.z1,
      h = v.y1;
    P.units.forEach((u, i) => {
      const q = new Rng(hashN(P.seed, i, 77)),
        w = u.b - u.a,
        g = u.slot === 104 ? 'old' : 'food',
        top = h + u.crown;
      // every unit has its own signboard front, 0.16 before the house; the posts between them close the joints
      const e = lod ? 0 : 0.02;
      if (!lod)
        for (const x of i ? [u.b] : [u.a + 0.04, u.b])
          mb.use(dark(v.s.hex, 0.15), M.WOOD).box(
            Math.min(x, v.x1 - 0.04) - 0.078,
            0,
            z - 0.02,
            Math.min(x, v.x1 - 0.04) + 0.078,
            h + 0.06,
            z + 0.2,
            'xXYZ',
          );
      K.shopFront(
        mb,
        u.a + e,
        u.b - e,
        0,
        z + 0.16,
        P.f0,
        {
          kind: u.open ? q.pick(['old', 'restaurant', 'open', 'old', 'glass']) : 'closed',
          group: g,
          slot: u.slot,
          sign: false,
          front: 0,
          goods: false,
          awning: false,
          graffiti: q.chance(0.3),
          hex: u.s.hex,
        },
        q,
        lod,
      );
      mb.use(u.s.hex, MAT[u.s.k]);
      K.at(mb, u.a + e, 0, z + 0.16, 0, () => {
        const W = w - 2 * e;
        mb.push().translate(0, P.f0, 0);
        skin(mb, 0, W, 0, top - P.f0, u.s, lod, q);
        mb.pop();
        mb.use(light(u.s.hex, 0.25), MAT[u.s.k]);
        mb.box(0, 0, -0.14, 0, top, 0, 'x').box(W, 0, -0.14, W, top, 0, 'X').box(0, top, -0.14, W, top, 0, 'Y');
        mb.box(0, h, -0.14, W, top, -0.14, 'z');
        const nw = W > 2.6 ? 2 : 1,
          wy = P.f0 + 0.85,
          sy = top - 0.42,
          sw = Math.min(W - 0.4, 2.9);
        const signUp = u.crown > 0.45;
        for (let k = 0; k < nw; k++)
          win(
            mb,
            (W * (k + 0.5)) / nw,
            wy,
            Math.min(1.1, W / nw - 0.4),
            0.95,
            {
              hex: P.trim.frame,
              board: !u.open && q.chance(0.35),
              grille: q.chance(0.3) ? P.trim.grille : undefined,
              flowers: u.open && q.chance(0.5),
              hood: q.chance(0.3) && !signUp ? P.trim.hood : 0,
            },
            new Rng(q.uint()),
            lod,
          );
        const y = signUp ? sy : P.f0 + 0.1,
          H = sw / 4;
        if (u.sign === 'live')
          board(
            mb,
            'h',
            u.slot,
            W / 2,
            signUp ? sy - 0.02 : P.f0 + 0.02,
            0,
            Math.min(sw, 2.4),
            lod,
            light(u.s.hex, 0.4),
          );
        else if (!lod) {
          if (u.sign === 'dead') {
            mb.use(light(u.s.hex, 0.5), M.WALL_STAIN).box(
              W / 2 - sw / 2,
              y - H / 2,
              0,
              W / 2 + sw / 2,
              y + H / 2,
              0.06,
              'xXyYZ',
            );
          } else {
            mb.use(0xb08a72, M.PLAIN);
            for (const k of [-1, 1]) {
              mb.box(
                W / 2 - sw / 2,
                y + (k * H) / 2 - 0.02,
                0.1,
                W / 2 + sw / 2,
                y + (k * H) / 2 + 0.02,
                0.14,
                'xXyYzZ',
              );
              mb.box(W / 2 + k * sw * 0.4 - 0.02, y - H / 2, 0, W / 2 + k * sw * 0.4 + 0.02, y + H / 2, 0.09, 'xXyYZ');
            }
          }
        }
        if (lod) return;
        if (!u.open && q.chance(0.7)) {
          const x = q.f(0.4, Math.max(0.41, W - 1)),
            y2 = q.f(1.1, 1.4);
          mb.use(0xf8f6ee, M.PLAIN);
          Q(mb, x, y2, x + 0.3, y2 + 0.42, 0.13);
          mb.use(0xe5604a, M.PLAIN);
          Q(mb, x + 0.04, y2 + 0.3, x + 0.26, y2 + 0.36, 0.155);
        }
        if (q.chance(0.5) && signUp) K.acUnit(mb, q.chance(0.5) ? 0.55 : W - 0.55, P.f0 + 0.14, 0, { hex: 0xe6e0d0 });
      });
      if (lod) return;
      const D = Math.min(1.1, P.F - 0.4);
      if (P.eye && D > 0.5) {
        if (u.open)
          canopy(
            mb,
            u.a + 0.1,
            u.b - 0.1,
            P.f0 - 0.12,
            z + 0.16,
            D,
            0.3,
            q.pick([0x8fc6a8, 0xe5836a, 0x9cc7ea, 0xf2d9a0]),
            { posts: false, mat: M.PLAIN },
          );
        else if (q.chance(0.65)) {
          mb.use(0xa97a64, M.PLAIN);
          for (let k = 0; k <= 3; k++) {
            const x = lerp(u.a + 0.15, u.b - 0.15, k / 3);
            K.beam(mb, [x, P.f0 - 0.14, z + 0.17], [x, P.f0 - 0.42, z + 0.12 + D], 0.03, 0.03, false);
          }
          K.beam(mb, [u.a + 0.12, P.f0 - 0.43, z + 0.12 + D], [u.b - 0.12, P.f0 - 0.43, z + 0.12 + D], 0.035, 0.035);
        }
      }
      row2(
        mb,
        u.a + 0.1,
        u.b - 0.1,
        z + 0.31,
        P.F - 0.43 - (P.step ? P.step : 0),
        q,
        u.open
          ? ['plants', 'crates', 'veg', 'bike', 'boxes', 'cat']
          : ['bike', 'plants', 'rest', 'cat', 'boxes', 'sofa', 'broom'],
        0.6,
      );
    });
    for (const s of 'lr') face(mb, P, v, s, lod, { n: 1, skip: 0.6, tag: s, fh: 2.7, patch: 1.2, life: 0.5 });
    face(mb, P, v, 'b', lod, {
      n: P.units.length,
      from: P.back ? 1 : 0,
      fh: 2.7,
      board: 0.25,
      used: P.back ? [[0, 0, v.x1 - v.x0, 2.75]] : [],
      foot: P.back ? undefined : LOWLIFE,
      depth: v.z0 + P.Z - 0.15,
    });
    if (P.back) {
      face(mb, P, P.back, 'b', lod, {
        n: 2,
        wh: [0.5, 0.6],
        sill: 1.1,
        doors: [{ x: 0.7, kind: 'panel', w: 0.75, h: 1.8 }],
        foot: LOWLIFE,
        depth: P.back.z0 + P.Z - 0.15,
      });
      if (!lod) roofLife(mb, P.back, r, 0.8);
    }
    leftover(mb, P, sub(P, 'left'), lod);
    if (lod) return;
    roofLife(mb, v, r, v.roof.mat === M.ROOF_TILE ? 0.6 : 0.8);
    const x = lerp(v.x0, v.x1, r.f(0.2, 0.8)),
      zz = (v.z0 + v.z1) / 2 - 0.4;
    K.antenna(mb, x, zz, roofY(v, x, zz) - 0.05, { h: 2, yaw: r.f(0, 3) });
  },
);
/** row() for a line that is not in a wall frame: lot coordinates, foot of the wall at z. */
const row2 = (mb, x0, x1, z, depth, r, list, fill, keep) =>
  K.at(mb, x0, 0, z, 0, () =>
    row(mb, 0, x1 - x0, depth, r, list, { fill, keep: keep?.map(([a, b]) => [a - x0, b - x0]) }),
  );

const hostel = T(
  'hostel',
  '日工宿舍',
  { zones: { POOR: 0.75, INDUSTRIAL: 0.05 }, w: [4.6, 22], d: [8.5, 30], floors: [2, 3], floorH: 2.6, int: [0, 0.95] },
  (P, r, b) => {
    const g = r.f(0.35, 0.7),
      W = Math.min(b.w - 2 * g, 13),
      x0 = -P.X + g + (b.w - 2 * g - W) * r.pick([0, 1]),
      x1 = x0 + W;
    P.gal = W > 6.6 && b.d > 9;
    P.lot = { kind: r.pick(['concrete', 'gravel', 'asphalt']) };
    P.flip = r.chance(0.5);
    P.gd = 1.1;
    P.rail = r.pick(['wood', 'bars', 'panel', 'mesh']);
    P.sign = r.pick([76, 119, 76]);
    P.railHex = r.pick([0x7fa3bd, 0xb98a5e, 0x8fb0a6, 0xc08a66, 0xdfe3e5]);
    const door = P.gal ? (P.flip ? x1 - 0.6 : x0 + 0.6) : lerp(x0 + 1, x1 - 1, r.pick([0, 1]));
    access(P, b, P.gal ? 2.1 : r.f(0.7, 1.4), door);
    const zf = P.z1 - (P.gal ? P.gd : 0),
      D = Math.min(zf + P.Z - 0.35, r.f(4.4, 7.5)),
      s = style(r, ['clap', 'mortar', 'tin', 'mortar']),
      h = P.fl * b.floorH + 0.15;
    const v = {
      x0,
      x1,
      z0: zf - D,
      z1: zf,
      y0: 0,
      y1: h,
      s,
      p: { f: P.gal ? M.GALLERY : M.WIN_DOUBLE, b: M.WIN_SMALL },
      bay: 2.1,
      fh: b.floorH,
    };
    P.vols.push(v);
    P.door = door - x0;
    const dd = D + (P.gal ? P.gd : 0),
      hex = K.vary(r, r.pick(ROOFS)),
      mat = r.chance(0.5) ? M.ROOF_METAL : M.CORRUGATED;
    P.lid = {
      x0,
      x1,
      z0: zf - D,
      z1: P.gal ? P.z1 : zf,
      y0: h,
      y1: h,
      s,
      m: { f: -1, b: -1, l: -1, r: -1 },
      roof: { k: 'lean', high: 'b', rise: dd * r.f(0.13, 0.2), over: 0.3, th: 0.1, hex, mat },
    };
    if (r.chance(0.25 * P.worn)) P.lid.tarp = tarpOf(r);
    P.vols.push(P.lid);
    P.k = P.lid.roof.rise / dd;
  },
  (mb, P, lod, b) => {
    const v = P.vols[0],
      L = v.x1 - v.x0,
      fh = b.floorH,
      r = sub(P, 'hostel'),
      y1 = v.y1,
      stripes = () =>
        K.onSide(mb, v, 'f', () => {
          mb.push().translate(0, y1, 0);
          skin(mb, 0, L, 0, P.k * P.gd, v.s, lod, r);
          mb.pop();
        });
    if (P.gal) {
      stripes();
      const land = 1.0,
        len = L - land - 0.1,
        units = Math.max(1, Math.floor(len / 2.05)),
        run0 = Math.min(len, units * 2.59),
        a = P.flip ? L - land - 0.05 - run0 : land + 0.05,
        e = P.flip ? L - land - 0.05 : land + 0.05 + run0,
        col = 0xe3e0d6;
      K.onSide(mb, v, 'f', () => {
        K.galleryCorridor(
          mb,
          a,
          e,
          0,
          0,
          P.fl,
          fh,
          { depth: P.gd, units, rail: P.rail, hex: P.railHex, slab: col, roof: false, doorHex: P.trim.door },
          r,
          lod,
        );
        const X = P.flip ? L - land - 0.05 : 0.05,
          Xe = X + land;
        if (lod < 2)
          for (let j = 1; j < P.fl; j++)
            mb.use(col, M.CONCRETE).box(
              X + (P.flip ? 0 : 0),
              j * fh - 0.16,
              0,
              Xe,
              j * fh - 0.015,
              P.gd + 0.92,
              'xXyYZ',
            );
        for (let j = 0; j < P.fl - 1; j++) {
          const n = Math.ceil(fh / 0.21) * 0.235;
          if (L - land - 0.2 > n)
            flight(
              mb,
              P.flip ? Xe - land - n : X + land + n,
              j * fh,
              (j + 1) * fh - 0.02,
              P.flip ? 1 : -1,
              P.gd + 0.08,
              0.8,
              r2(P.railHex) ? 0xa87f58 : 0x8b99a8,
              lod,
              { land: 0 },
            );
        }
        if (lod) return;
        mb.use(0xa58a70, M.WOOD);
        const n = Math.max(2, Math.round(L / 2.4));
        for (let i = 0; i <= n; i++) {
          const x = lerp(0.17, L - 0.17, i / n);
          if (x > a + 0.26 && x < e - 0.26) mb.cbox(x, 0, P.gd - 0.32, 0.09, y1 + 0.02, 0.09, 'xXzZ');
        }
        for (const x of [X + 0.08, Xe - 0.08]) mb.cbox(x, 0, P.gd + 0.84, 0.08, (P.fl - 1) * fh - 0.16, 0.08, 'xXzZ');
        K.railing(
          mb,
          [
            [X + 0.05, P.gd + 0.86],
            [Xe - 0.05, P.gd + 0.86],
          ].slice(),
          (P.fl - 1) * fh - 0.015,
          { kind: 'pipe', h: 1, hex: P.railHex },
        );
      });
      if (!lod)
        K.onSide(mb, v, 'f', () => {
          for (let j = 1; j < P.fl; j++) {
            K.laundry(mb, a + 0.4, a + (e - a) * r.f(0.35, 0.6), j * fh + 1.9, P.gd - 0.55, r);
            for (let i = 0; i < 2; i++)
              if (r.chance(0.7)) {
                const x = lerp(a + 0.6, e - 1.2, i * 0.6 + r.f(0.02, 0.1));
                if (i && e - a < 4.1) continue;
                /* keeps the two futons apart */ mb.use(r.pick([0xf4f1ea, 0xd3e6f2, 0xf2dcd0, 0xe6e8c8]), M.PLAIN)
                  .box(x, j * fh + 0.42, P.gd + 0.03, x + 0.95, j * fh + 1.15, P.gd + 0.08, 'xXyYzZ')
                  .box(x, j * fh + 1.15, P.gd - 0.16, x + 0.95, j * fh + 1.21, P.gd + 0.08, 'xXyYzZ');
              }
          }
        });
      row2(
        mb,
        P.flip ? v.x0 + 0.1 : v.x0 + 5,
        P.flip ? v.x1 - 4.6 : v.x1 - 0.1,
        P.z1 + 0.02,
        P.F - 0.25,
        r,
        ['bike', 'bike', 'crates', 'rest', 'plants', 'shelf', 'cart'],
        0.7,
      );
    } else
      face(mb, P, v, 'f', lod, {
        doors: [{ x: P.door, kind: 'lattice', w: 1.6, canopy: 0.6 }],
        n: Math.max(2, Math.round(L / 1.9)),
        used: [
          [
            P.flip ? 0.05 : L - 1.95,
            y1 - fh * (P.fl - 1) - 0.65,
            P.flip ? 1.95 : L - 0.05,
            y1 - fh * (P.fl - 1) + 0.02,
          ],
        ],
        ww: [0.9, 1.2],
        even: true,
        hood: 0.3,
        foot: ['shelf', 'bike', 'rest', 'plants', 'crates', 'cat'],
        depth: P.F - 0.3 - (P.step || 0),
        fn: () => {
          for (let j = 1; j < P.fl; j++) K.laundry(mb, 0.4, L - 0.5, j * fh + 2.15, 0.56, r);
        },
      });
    for (const s of 'lr')
      face(mb, P, v, s, lod, {
        n: 2,
        skip: 0.45,
        tag: s,
        patch: 0.8,
        foot: ['gas', 'planks', 'broom', 'boxes', 'plants'],
        depth: (s === 'l' ? v.x0 + P.X : P.X - v.x1) - 0.1,
      });
    face(mb, P, v, 'b', lod, {
      n: Math.max(2, Math.round(L / 2.1)),
      even: true,
      wh: [0.6, 0.9],
      foot: LOWLIFE,
      depth: v.z0 + P.Z - 0.15,
    });
    // sign, then the job board with helmets on the fence side
    const s = v.x0 + (P.flip ? 1 : L - 1);
    board(mb, 'h', P.sign, s, y1 - fh * (P.fl - 1) + 0.0 - 0.32, P.gal ? P.z1 + 0.01 : v.z1, 1.7, lod);
    if (lod) return;
    const nb = clamp(P.flip ? -P.X + 0.2 : P.X - 1.9, -P.X + 0.2, P.X - 1.9);
    if (P.F > 1.8 && P.gal)
      K.at(mb, nb, 0, P.Z - 0.22, PI, () => {
        mb.translate(-1.7, 0, 0);
        mb.use(0x94705a, M.WOOD);
        for (const x of [0.05, 1.55]) mb.cbox(x + 0.05, 0, -0.02, 0.08, 1.75, 0.08);
        mb.use(0xb98a5e, M.WOOD).box(0.06, 0.85, 0.02, 1.64, 1.65, 0.05, 'xXyYzZ');
        notes(mb, 0.14, 0.94, 0.05, 1.4, 6, r);
        for (let i = 0; i < 5; i++)
          mb.use(r.pick([0xf2c33c, 0xf6f3ea, 0x3f8fd0, 0xe5604a]), M.PLAIN).sphere(
            0.25 + i * 0.28,
            1.65,
            -0.02,
            0.13,
            7,
            3,
            { half: true },
          );
      });
    leftover(mb, P, sub(P, 'left'), 0, 1.6);
    roofLife(mb, P.lid, r, 0.8);
    if (P.vols[0].z0 + P.Z > 2.4) washing(mb, v.x0 + 0.5, Math.min(v.x1 - 0.5, v.x0 + 5), 0, v.z0 - 1.2, r);
    if (P.gal) {
      const [x, z] = poleAt(P);
      if (r.chance(0.6))
        mast(
          mb,
          P.flip ? P.X - 0.3 : -P.X + 0.3,
          z,
          5.6,
          [
            [lerp(v.x0, v.x1, 0.3), y1 - 0.05, P.z1 + 0.28],
            [lerp(v.x0, v.x1, 0.7), y1 - 0.05, P.z1 + 0.28],
          ],
          r,
        );
      void x;
    }
  },
);

const pawn = T(
  'pawn',
  '当铺',
  { zones: { POOR: 0.3, OLDTOWN: 0.03 }, w: [4, 11], d: [7, 18], floors: [2, 3], floorH: 2.9, int: [0.1, 1] },
  (P, r, b) => {
    P.fac = FAR.HOUSE;
    P.kura = r.chance(0.5);
    const gl = r.f(0.2, 0.35),
      gr = r.f(0.2, 0.35),
      W = Math.min(b.w - gl - gr, r.f(5.4, 8.5)),
      right = r.chance(0.5),
      x0 = right ? P.X - gr - W : -P.X + gl,
      x1 = x0 + W;
    P.lot = { kind: r.pick(['setts', 'paving', 'stone']) };
    P.accent = r.pick([0x4f8a72, 0x5b6fb5, 0xb5614c, 0x3f7a8a]);
    const door = lerp(x0 + 1.0, x1 - 1.0, r.pick([0, 1]));
    access(P, b, r.f(0.9, 1.5), door);
    P.door = door - x0;
    const D = Math.min(b.d - P.F - 0.4, r.f(4.8, 8)),
      h = (P.fl - 0.12) * b.floorH,
      s = P.kura
        ? { k: 'mortar', hex: K.vary(r, r.pick([0xf2ede2, 0xeee4d2, 0xe6e8e6])), c2: 0, mix: 0 }
        : style(r, ['tile', 'stain', 'mortar']);
    const v = {
      x0,
      x1,
      z0: P.z1 - D,
      z1: P.z1,
      y0: 0,
      y1: h,
      s,
      p: { f: M.WIN_SMALL, b: M.WIN_SMALL },
      bay: 2.2,
      fh: b.floorH,
      roof: P.kura
        ? {
            k: 'gable',
            axis: W > D ? 'x' : r.pick(['x', 'z']),
            rise: r.f(1.1, 1.5),
            over: 0.18,
            th: 0.16,
            hex: K.vary(r, r.pick(TILES)),
            mat: M.ROOF_TILE,
          }
        : { k: 'flat', ph: 0.8, edge: r.pick(['crown', 'cornice', 'crenel', 'coping']), hex: 0xc3ccd2 },
    };
    P.vols.push(v);
    if (b.w - W > 3.4) {
      const a = right ? -P.X + 0.3 : x1,
        e = right ? x0 : P.X - 0.3;
      P.shed = {
        x0: a,
        x1: e,
        z0: v.z0 + 0.3,
        z1: P.z1 - r.f(0.8, 1.6),
        y0: 0,
        y1: 2.5,
        s: style(r, ['tin', 'board', 'clap']),
        m: right ? { r: -1 } : { l: -1 },
        roof: roofLean(r, { high: right ? 'r' : 'l', rise: 0.5, over: 0.16 }),
      };
      P.vols.push(P.shed);
    }
  },
  (mb, P, lod, b) => {
    const v = P.vols[0],
      L = v.x1 - v.x0,
      r = sub(P, 'pawn'),
      dx = P.door,
      out = dx > L / 2 ? 0.8 : L - 0.8,
      wins = [];
    for (let j = 0; j < P.fl; j++) {
      const n = Math.max(1, Math.round(L / 2.4));
      for (let i = 0; i < n; i++)
        wins.push({
          x: (L * (i + 0.5)) / n,
          y: j * b.floorH + 1.25,
          w: j ? 0.7 : 0.8,
          h: P.kura ? 0.85 : 0.95,
          grille: 0x6f7f92,
          k: [1, 0.5, 1, 1],
        });
    }
    face(mb, P, v, 'f', lod, {
      doors: [{ x: dx, kind: 'metal', w: 0.95, h: 2.1, hex: P.accent, canopy: 0.6, lamp: false }],
      wins,
      used: [
        [0, b.floorH * (P.fl - 1) - 0.2, L, b.floorH * (P.fl - 1) + 0.12],
        [
          L / 2 - Math.min(L * 0.31, 1.3) - 0.1,
          b.floorH * 0.98 - 0.05,
          L / 2 + Math.min(L * 0.31, 1.3) + 0.1,
          b.floorH * 0.98 + 0.8,
        ],
        [out + (out > L / 2 ? 0.5 : -0.5) - 0.4, 2.6, out + (out > L / 2 ? 0.5 : -0.5) + 0.4, 5.8],
      ],
      hood: 0,
      patch: 0.1,
      ac: 0.6,
      foot: ['plants', 'bike', 'cat', 'plants'],
      depth: 0.62,
      keep: [[dx - 1.1, dx + 1.1]],
    });
    K.onSide(mb, v, 'f', () => {
      if (P.kura && !lod) {
        mb.use(0x6f7d92, M.TILE_SMALL);
        for (const [a, e] of [
          [0, dx - 0.6],
          [dx + 0.6, L],
        ])
          if (e - a > 0.1) mb.box(a, 0, 0, e, 0.8, 0.04, 'xXYZ');
        K.bands(
          mb,
          { x0: 0, x1: L, z0: -(v.z1 - v.z0), z1: 0 },
          [b.floorH * (P.fl - 1) - 0.1],
          { h: 0.16, d: 0.04, hex: 0xf6f2e8 },
          lod,
        );
      }
      const px = dx + (dx > L / 2 ? -1.0 : 1.0),
        pz = 0.62;
      if (!lod) {
        mb.use(light(v.s.hex, 0.2), M.PLASTER).box(dx - 0.72, 0, pz, dx + 0.72, 1.75, pz + 0.12, 'xXYzZ');
        mb.use(P.accent, M.PLAIN).box(dx - 0.78, 1.75, pz - 0.05, dx + 0.78, 1.83, pz + 0.17, 'xXyYzZ');
        mb.sign('s', 25, dx, 1.12, pz + 0.145, 0.8);
      }
      void px;
      const top = Math.min(v.y1 - 0.4, 5.6),
        sh = Math.min(3, top - 2.75);
      if (lod < 2 && sh > 1) {
        mb.bladeSign(
          'v',
          r.chance(0.5) ? 34 : 79,
          out + (out > L / 2 ? 0.5 : -0.5),
          2.75 + sh / 2,
          (lod ? 0.1 : 0.06) + sh / 8,
          sh / 4,
          sh,
          0.18,
        );
      }
    });
    K.at(mb, v.x0 + L / 2, 0, v.z1, 0, () => {
      const sw = Math.min(L * 0.62, 3.1);
      board(mb, 'h', 104, 0, b.floorH * 0.98 + (P.kura ? 0.42 : 0.35), 0, Math.min(sw, 2.6), lod, P.accent);
    });
    for (const s of 'lr')
      face(mb, P, v, s, lod, {
        used: P.shed && (s === 'r') === P.shed.x0 > v.x0 ? [leanRect(v, P.shed, s)] : [],
        n: 1,
        tag: s,
        skip: 0.3,
        ww: [0.5, 0.7],
        hood: 0.4,
        patch: 0.2,
        foot: ['gas', 'boxes', 'broom'],
        depth: (s === 'l' ? v.x0 + P.X : P.X - v.x1) - 0.1,
        from: P.shed ? 1 : 0,
        fh: b.floorH,
      });
    face(mb, P, v, 'b', lod, { n: 2, patch: 0.2, hood: 0.3, fh: b.floorH, foot: LOWLIFE, depth: v.z0 + P.Z - 0.15 });
    if (P.shed) {
      face(mb, P, P.shed, 'f', lod, {
        doors: [{ x: (P.shed.x1 - P.shed.x0) / 2, kind: 'lattice', w: 1.5 }],
        foot: LOWLIFE,
        depth: 0.8,
      });
      face(mb, P, P.shed, 'b', lod, { n: 1 });
      if (!lod) roofLife(mb, P.shed, r);
    }
    leftover(mb, P, sub(P, 'left'), lod);
    if (P.kura) {
      if (!lod) {
        const z = v.z0 + (v.z1 - v.z0) * 0.3,
          x = v.x0 + L * 0.25;
        K.antenna(mb, x, z, roofY(v, x, z) - 0.05, { h: 1.6 });
      }
    } else K.roofClutter(loud(mb), v.x0, v.z0, v.x1, v.z1, v.y1, r, { density: 0.6, hex: v.s.hex }, lod);
  },
);

const tarpHouse = T(
  'tarp',
  '蓝布屋顶的木屋',
  {
    zones: { POOR: 1.05, OLDTOWN: 0.08, HILLSIDE: 0.02 },
    w: [4, 11.5],
    d: [7, 20],
    floors: [1, 2],
    floorH: 2.65,
    int: [0, 0.8],
  },
  (P, r, b) => {
    const g = r.f(0.3, 0.6),
      g2 = r.f(0.3, 0.6),
      W = Math.min(b.w - g - g2, r.f(5, 8.2)),
      x0 = -P.X + g + (b.w - g - g2 - W) * r.next(),
      x1 = x0 + W,
      door = lerp(x0 + 1, x1 - 1, r.pick([0, 0.5, 1]));
    P.lot = { kind: r.pick(['soil', 'gravel', 'paving', 'grass']) };
    access(P, b, r.f(0.7, clamp(b.d * 0.22, 0.9, 2.4)), door);
    const D = Math.min(b.d - P.F - 0.4, r.f(4.6, 7.5)),
      h = P.fl * b.floorH + 0.1,
      s = style(r, ['clap', 'clap', 'board', 'mortar']),
      hip = r.chance(0.15),
      axis = W > 5.5 ? r.pick(['x', 'x', 'z']) : r.pick(['x', 'z', 'z']);
    const v = {
      x0,
      x1,
      z0: P.z1 - D,
      z1: P.z1,
      y0: 0,
      y1: h,
      s,
      p: { f: M.WIN_DOUBLE, b: M.WIN_SMALL },
      bay: 2.4,
      fh: h / P.fl,
      roof: {
        k: 'gable',
        axis,
        rise: (axis === 'x' ? D : W) * r.f(0.2, 0.28),
        over: Math.min(0.28, g - 0.05, g2 - 0.05),
        th: 0.15,
        hex: K.vary(r, r.pick(TILES)),
        mat: M.ROOF_TILE,
      },
    };
    void hip;
    const both = r.chance(0.6),
      a = r.pick([0, 0, r.f(0.1, 0.35)]);
    v.tarp = { i: r.i(0, 1), a, b: a ? 1 : r.f(0.55, 1), c: r.f(0.6, 1), hex: r.pick(TARP), both };
    P.vols.push(v);
    P.door = door - x0;
    P.eave = P.fl > 1 && P.F > 0.9;
    const rem = v.z0 + P.Z;
    if (rem > 1.9 && r.chance(0.7))
      P.vols.push(
        (P.back = {
          x0: x0 + r.f(0.17, 0.4),
          x1: x0 + W * r.f(0.5, 0.9),
          z0: v.z0 - Math.min(rem - 0.3, r.f(1.5, 2.6)),
          z1: v.z0,
          y0: 0,
          y1: 2,
          s: style(r, ['tin', 'clap']),
          m: { f: -1 },
          roof: roofLean(r, { high: 'f', rise: 0.4, over: 0.12 }),
        }),
      );
    P.prop = Math.max(P.X - x1, x0 + P.X) > 0.55;
    P.tree = P.F > 1.7 && r.chance(0.45);
  },
  (mb, P, lod, b) => {
    const v = P.vols[0],
      L = v.x1 - v.x0,
      r = sub(P, 'tarp'),
      dp = P.F - 0.25 - (P.step ? P.step : 0);
    face(mb, P, v, 'f', lod, {
      doors: [{ x: P.door, kind: 'lattice', w: 1.6, step: P.step ? 0 : 0.12, lamp: true }],
      n: L > 4.6 ? 2 : 1,
      ww: [1.1, 1.7],
      wh: [0.95, 1.2],
      sill: 0.85,
      fh: b.floorH,
      hood: P.eave ? 0 : 0.6,
      used: P.eave ? [[0, 2.3, L, 2.98]] : [],
      foot: ['plants', 'veg', 'plants', 'bike', 'cat', 'rest', 'broom', 'washer', 'crates'],
      depth: dp,
      fill: 0.9,
    });
    if (P.eave) {
      K.onSide(mb, v, 'f', () =>
        canopy(
          mb,
          -0.02,
          L + 0.02,
          2.86,
          0,
          Math.min(0.85, P.F - 0.1),
          0.34,
          v.roof.hex,
          { posts: false, mat: M.ROOF_TILE },
          lod,
        ),
      );
    }
    for (const s of 'lr') {
      const gap = s === 'l' ? v.x0 + P.X : P.X - v.x1;
      face(mb, P, v, s, lod, {
        n: 2,
        skip: 0.5,
        tag: s,
        fh: b.floorH,
        patch: 1.6,
        foot: gap > 0.8 ? LOWLIFE : ['gas', 'planks', 'plants'],
        depth: gap - 0.12,
        fn: (A, l, q) => {
          if (gap > 0.55)
            for (let i = 0; i < 3; i++) {
              const x = l * (0.2 + 0.3 * i);
              if (!A.free(x - 0.06, 0.1, x + 0.06, Math.min(v.y1 - 0.35, 3.3))) continue;
              A.take(x - 0.06, 0, x + 0.06, 3.3);
              K.beam(
                mb.use(0xa58a70, M.WOOD),
                [x, 0.05, Math.min(gap - 0.1, 0.9)],
                [x, Math.min(v.y1 - 0.4, 3.2), 0.05],
                0.1,
                0.1,
              );
            }
          if (s === 'l' && gap > 0.42 && q.chance(0.5) && A.free(l * 0.85 - 0.2, 1.6, l * 0.85 + 0.2, A.b[3]))
            (A.take(l * 0.85 - 0.2, 1.6, l * 0.85 + 0.2, A.b[3]), stove(mb, l * 0.85, 1.8, v.y1 + 0.9));
        },
      });
    }
    face(mb, P, v, 'b', lod, {
      n: 2,
      tag: 'b',
      fh: b.floorH,
      board: 0.2,
      from: P.back ? 1 : 0,
      used: P.back ? [[0, 0, L, 2.6]] : [],
      foot: P.back ? undefined : LOWLIFE,
      depth: v.z0 + P.Z - 0.15,
    });
    if (P.back)
      face(mb, P, P.back, 'b', lod, { n: 1, wh: [0.5, 0.6], sill: 1.1, foot: LOWLIFE, depth: P.back.z0 + P.Z - 0.15 });
    leftover(mb, P, sub(P, 'left'), lod, 1.15, 1);
    if (P.tree)
      K.yardTree(
        mb,
        P.gx > 0 ? -P.X + 0.95 : P.X - 0.95,
        0,
        P.Z - 0.95,
        r.f(2.8, 3.8),
        { kind: r.pick(['round', 'sakura', 'pine', 'round']) },
        r,
        lod,
      );
    if (lod) return;
    if (P.back) roofLife(mb, P.back, r);
    roofLife(mb, v, r, 0.5);
    const x = v.x0 + L * (v.tarp.a > 0 ? 0.05 : 0.9),
      z = (v.z0 + v.z1) / 2 - 0.25;
    K.antenna(mb, x, z, roofY(v, x, z) - 0.06, { h: 1.7, yaw: r.f(0, 3) });
    if (!P.tree && r.chance(0.5)) {
      const [px, pz] = poleAt(P);
      mast(mb, px, pz, r.f(4.6, 5.6), [[lerp(v.x0, v.x1, px > 0 ? 0.9 : 0.1), v.y1 - 0.25, v.z1 + 0.02]], r);
    }
    if (P.fl > 1)
      K.onSide(mb, v, 'f', () => {
        if (r.chance(0.6)) K.laundry(mb, 0.4, Math.min(L - 0.3, 3.4), v.y1 - 0.45, 0.31, r);
      });
    if (P.F > 1.9 && !P.tree)
      washing(
        mb,
        P.gx > 0 ? -P.X + 0.5 : Math.max(P.gx + 1, 0),
        P.gx > 0 ? Math.min(P.gx - 1, 0) : P.X - 0.5,
        0,
        P.Z - 0.55,
        r,
      );
  },
);

// ------------------------------------------------------------------------------------------------ parts of the types below
/** Recess behind an opening h of a wall (wall frame): five inner faces, D deep. */
const recess = (mb, h, D, wall, floor) => {
  const y0 = h.y0 || 0.02;
  mb.use(wall, M.PLASTER);
  K.hollow(mb, h.x0, y0, -D, h.x1, h.y1, 0, 'xX');
  mb.use(mixHex(wall, 0xc98a4a, 0.35), M.EMISSIVE, 40);
  K.hollow(mb, h.x0, y0, -D, h.x1, h.y1, 0, 'z');
  mb.use(0xffe6b8, M.EMISSIVE, 90);
  K.hollow(mb, h.x0, y0, -D, h.x1, h.y1, 0, 'Y');
  mb.use(floor, M.CONCRETE).box(h.x0, y0, -D, h.x1, y0, 0, 'Y');
};
/** Board with bottles, jars or tools between x0 and x1, back at z. */
function rack(mb, x0, x1, y, z, r, what = 'bottles') {
  mb.use(0xa87f58, M.WOOD).box(x0, y, z, x1, y + 0.03, z + 0.2, 'xXyYZ');
  let x = x0 + 0.09;
  while (x < x1 - 0.08) {
    if (what === 'bottles') {
      const c = r.pick([0x6f9a6c, 0xb9745e, 0xd9a441, 0x5f86a8, 0xe9ecec]),
        h = r.f(0.14, 0.22);
      mb.use(c, M.PLAIN)
        .cyl(x, y + 0.03, z + 0.1, 0.04, h, 5, { cap: false })
        .cyl(x, y + 0.03 + h, z + 0.1, 0.04, 0.1, 5, { r1: 0.012 });
      x += r.f(0.11, 0.17);
    } else {
      const w = r.f(0.12, 0.26),
        h = r.f(0.1, 0.24);
      mb.use(r.pick([...BRIGHT, 0xd3ae82, 0xf0ead6, 0x9fb4c4]), M.PLAIN).box(
        x - 0.05,
        y + 0.03,
        z + 0.03,
        x - 0.05 + w,
        y + 0.03 + h,
        z + 0.18,
        'xXYZ',
      );
      x += w + 0.05;
    }
  }
}
/** Mound of scrap metal: rusty body with sheets, pipes, wheels and tins sticking out. */
function heap(mb, x, z, rx, rz, H, r, lod, hex = 0xb58a72) {
  if (lod > 1) return;
  mb.push().translate(x, 0, z).scale(rx, H, rz);
  mb.use(hex, M.RUST).sphere(0, 0, 0, 1, lod ? 6 : 9, lod ? 3 : 5, { half: true });
  mb.pop();
  if (lod) return;
  const n = Math.round(clamp(rx * rz * 11, 8, 26));
  for (let i = 0; i < n; i++) {
    const a = i * 2.4 + r.f(-0.4, 0.4),
      u = Math.sqrt((i + 0.5) / n) * 0.86,
      px = Math.cos(a) * u,
      pz = Math.sin(a) * u,
      y = H * Math.sqrt(Math.max(0.05, 1 - u * u)),
      t = r.next(),
      k = clamp((1.05 - u) * Math.min(rx, rz) + 0.14, 0.16, 0.5),
      c = r.pick([...RUST, ...PAL.tin, 0x8b99a8, 0xd3dade, 0x6f7f92]);
    mb.push()
      .translate(x + px * rx, y, z + pz * rz)
      .rotateY(r.f(0, 6))
      .rotateZ(r.f(-0.7, 0.7))
      .rotateX(r.f(-0.5, 0.5));
    if (t < 0.36) mb.use(c, M.CORRUGATED).cbox(0, 0.05, 0, k * r.f(1.4, 2.2), 0.04, k * r.f(1, 1.6));
    else if (t < 0.6) mb.use(c, M.PLAIN).cbox(0, -k * 0.5, 0, k * r.f(0.9, 1.4), k * r.f(0.8, 1.3), k);
    else if (t < 0.85) mb.use(c, M.PLAIN).cbox(0, 0, 0, k * r.f(2.4, 4), 0.07, 0.07);
    else mb.use(0x7f8fa6, M.PLAIN).cyl(0, -0.05, 0, k * 0.8, 0.12, 9);
    mb.pop();
  }
}
/** Pressed bale with straps. */
function bale(mb, x, y, z, w, h, d, hex) {
  mb.use(hex, M.PLAIN).cbox(x, y, z, w, h, d, 'xXYzZ');
  mb.use(light(hex, 0.45), M.PLAIN);
  for (const k of [-0.28, 0.28]) {
    mb.box(x + k * w - 0.02, y, z + d / 2, x + k * w + 0.02, y + h, z + d / 2 + 0.022, 'xXZ');
    mb.box(x + k * w - 0.02, y + h, z - d / 2, x + k * w + 0.02, y + h + 0.022, z + d / 2 + 0.022, 'xXYZ');
  }
}
/** Big white bag full of cans or bottles. */
function bigBag(mb, x, y, z, s, r) {
  mb.use(r.pick([0xeef1ee, 0xd9e6ee, 0xf0e8d4]), M.PLAIN).cbox(x, y, z, s, s * 0.95, s, 'xXzZ');
  const c = r.pick([
    [0xc9d2d8, 0xe5604a, 0xa9c4d8],
    [0x6fa87a, 0xa9cfa4, 0x7f9f6a],
    [0xd3e8f2, 0x9cc7ea, 0xf4f1ea],
  ]);
  mb.use(dark(c[0], 0.1), M.PLAIN).cbox(x, y + s * 0.9, z, s, 0, s, 'Y');
  for (let i = 0; i < 9; i++)
    mb.use(c[i % 3], M.PLAIN)
      .push()
      .translate(x + ((i % 3) - 1) * s * 0.3, y + s * 0.92, z + (Math.floor(i / 3) - 1) * s * 0.3)
      .rotateY(i)
      .rotateX(i * 0.7)
      .cbox(0, -0.05, 0, s * 0.24, s * 0.16, s * 0.2)
      .pop();
}
/** Edge frame and corner castings of a shipping container. */
function cage40(mb, v, lod) {
  if (lod) return;
  const c = dark(v.s.hex, 0.22),
    e = 0.07;
  mb.use(c, M.PLAIN);
  for (const x of [v.x0, v.x1])
    for (const z of [v.z0, v.z1]) mb.box(x - e, v.y0 - (v.y0 ? 0.03 : 0), z - e, x + e, v.y1 + 0.02, z + e, 'xXyYzZ');
  const P2 = K.outline(v).slice();
  for (const y of [v.y0 + 0.015, v.y1 - 0.13]) K.strip(mb, P2, 0.11, y, y + 0.12, { closed: true, bottom: true });
}
/** Rows of low stools along a counter. */
const stools = (mb, x0, x1, y, z, r) => {
  for (let x = x0 + 0.3; x < x1 - 0.1; x += 0.62) if (r.chance(0.85)) stool(mb, x, y, z + r.f(-0.05, 0.05), r);
};
/** Long table with benches on both sides, along x. */
function longTable(mb, x0, x1, y, z, r) {
  const c = (x0 + x1) / 2,
    w = x1 - x0;
  table(mb, c, y, z, w, 0.68, 0.72, 0xc79a6c);
  for (const s of [-1, 1]) {
    mb.use(0xa87f58, M.WOOD).cbox(c, y + 0.4, z + s * 0.62, w - 0.1, 0.045, 0.26, 'xXyYzZ');
    for (const k of [-1, 1]) mb.cbox(c + k * (w / 2 - 0.25), y, z + s * 0.62, 0.06, 0.4, 0.22, 'xXzZ');
  }
  for (let x = x0 + 0.25; x < x1 - 0.2; x += r.f(0.4, 0.8)) {
    mb.use(r.pick([0xf4f1ea, 0xd3e6f2, 0xf2c9a0]), M.PLAIN).cyl(x, y + 0.72, z + r.f(-0.2, 0.2), 0.05, 0.055, 7, {
      r1: 0.085,
    });
  }
}
/** Small red or wooden shrine gate. */
function torii(mb, x, z, w, h, hex, lod) {
  mb = loud(mb);
  mb.use(hex, M.PLAIN);
  for (const s of [-1, 1]) {
    mb.cyl(x + (s * w) / 2, 0, z, 0.095, h - 0.16, lod > 1 ? 3 : lod ? 5 : 9, { cap: false });
    if (!lod) {
      mb.use(0x55617a, M.PLAIN).cyl(x + (s * w) / 2, 0, z, 0.125, 0.22, 9);
      mb.use(hex, M.PLAIN);
    }
  }
  mb.cbox(x, h * 0.72, z, w + 0.5, 0.13, 0.09, 'xXyYzZ');
  mb.cbox(x, h - 0.16, z, w + 0.62, 0.13, 0.15, 'xXyzZ');
  if (!lod) {
    mb.cbox(x, h * 0.72 + 0.13, z, 0.13, h * 0.28 - 0.29, 0.07, 'xXzZ');
    mb.use(0x55617a, M.PLAIN);
    K.beam(mb, [x - w / 2 - 0.55, h + 0.09, z], [x, h + 0.02, z], 0.22, 0.09);
    K.beam(mb, [x, h + 0.02, z], [x + w / 2 + 0.55, h + 0.09, z], 0.22, 0.09);
  } else mb.use(0x55617a, M.PLAIN).cbox(x, h - 0.03, z, w + 1, 0.09, 0.2);
}
/** White fox on a stone. */
function fox(mb, x, y, z, yaw) {
  K.at(mb, x, y, z, yaw, () => {
    mb.use(0xc6ced2, M.STONE).cbox(0, 0, 0, 0.34, 0.42, 0.4, 'xXYzZ');
    mb.use(0xf6f3ea, M.PLAIN);
    mb.push().translate(0, 0.42, -0.02).rotateX(-0.2).sphere(0, 0.16, 0, 0.11, 7, 4, { sy: 1.6 }).pop();
    mb.sphere(0, 0.76, 0.07, 0.08, 7, 5);
    for (const s of [-1, 1]) {
      mb.cyl(s * 0.045, 0.8, 0.05, 0.03, 0.12, 4, { r1: 0.003, cap: false });
      mb.cyl(s * 0.05, 0.42, 0.1, 0.028, 0.24, 5, { cap: false });
    }
    mb.use(0xe5604a, M.PLAIN).cyl(0, 0.62, 0.05, 0.11, 0.06, 8, { r1: 0.09, cap: false });
    mb.use(0xf6f3ea, M.PLAIN)
      .push()
      .translate(0, 0.5, -0.17)
      .rotateX(-0.35)
      .sphere(0, 0.12, 0, 0.07, 6, 4, { sy: 2 })
      .pop();
  });
}
/** Stone lantern that glows at night. */
function stoneLamp(mb, x, y, z, h = 1.35) {
  mb.use(0xc6ced2, M.STONE)
    .cbox(x, y, z, 0.42, 0.16, 0.42, 'xXYzZ')
    .cyl(x, y + 0.16, z, 0.09, h * 0.42, 7, { cap: false })
    .cbox(x, y + 0.16 + h * 0.42, z, 0.36, 0.09, 0.36);
  mb.use(0xffe2a0, M.EMISSIVE, 90).cbox(x, y + 0.25 + h * 0.42, z, 0.22, 0.24, 0.22, 'xXzZ');
  mb.use(0xb9c2c8, M.STONE).cyl(x, y + 0.49 + h * 0.42, z, 0.36, 0.2, 4, {
    r1: 0.06,
    a0: PI / 4,
    a1: PI / 4 + 2 * PI,
    capBottom: true,
  });
}
/** Painted half rainbow with a sun on a wall, r = outer radius. */
function rainbow(mb, x, y, R) {
  const c = [0xe5735a, 0xf2b85c, 0xf2d95c, 0x7fbf83, 0x6fa8dc];
  for (let i = 0; i < 5; i++) {
    const a = R * (1 - i * 0.13),
      e = R * (1 - (i + 1) * 0.13);
    mb.use(c[i], M.PLAIN);
    for (let k = 0; k < 9; k++) {
      const p = (k / 9) * PI,
        q = ((k + 1) / 9) * PI;
      mb.quad(
        [x + Math.cos(p) * e, y + Math.sin(p) * e, 0.036],
        [x + Math.cos(p) * a, y + Math.sin(p) * a, 0.036],
        [x + Math.cos(q) * a, y + Math.sin(q) * a, 0.036],
        [x + Math.cos(q) * e, y + Math.sin(q) * e, 0.036],
      );
    }
  }
}
/** Fence of old sheets round the front yard: from depth zb on the left over the street side to the right, gate between x0 and x1 (lot coordinates). */
const yardFence = (P, zb, x0, x1) => {
  const X = P.X - 0.14,
    Z = P.Z - 0.14,
    l = Z - zb;
  return {
    path: [
      [-X, zb],
      [-X, Z],
      [X, Z],
      [X, zb],
    ],
    gate: [l + x0 + X, l + x1 + X],
  };
};

// ================================================================================================ more types
const yard = T(
  'yard',
  '废品回收小院',
  {
    zones: { POOR: 0.42, INDUSTRIAL: 0.06, OLDTOWN: 0.02 },
    w: [5, 13],
    d: [8.5, 22],
    floors: [1, 1],
    floorH: 3,
    int: [0, 0.8],
  },
  (P, r, b) => {
    P.fac = FAR.INDUSTRIAL;
    P.lot = { kind: r.pick(['concrete', 'soil', 'gravel']), hex: 0xc4bfb2 };
    P.m = r.chance(0.5) ? 1 : -1;
    const gw = Math.min(3, b.w - 2.6),
      gx = P.m * (P.X - gw / 2 - 0.4);
    access(P, b, clamp(b.d * 0.5, 3.6, 9), gx, gw);
    P.F = Math.max(P.F, b.d - 6.5);
    P.z1 = P.Z - P.F;
    P.gw = gw;
    const mir = (a, e) => (P.m > 0 ? [a, e] : [-e, -a]),
      hw = clamp(b.w * 0.42, 2.1, 3.8),
      z0 = -P.Z + 0.35,
      box = r.chance(0.35),
      [a, e] = mir(-P.X + 0.35, -P.X + 0.35 + hw),
      h = r.pick([2.4, 2.5, 4.4]);
    P.hut = {
      x0: a,
      x1: e,
      z0: box ? Math.max(z0, P.z1 - 5.8) : z0,
      z1: P.z1 - r.f(0, 0.5),
      y0: 0,
      y1: box ? 2.55 : h,
      s: box ? { ...style(r, ['cont']), mix: 0 } : style(r, ['tin', 'tin', 'board', 'mortar']),
      p: { f: h > 3 && !box ? M.WIN_DOUBLE : 0 },
      bay: hw / 2,
      fh: 2.3,
      roof: box ? { k: 'flat', ph: 0, hex: 0xb9c0c4 } : roofLean(r, { high: r.pick(['b', 'f']), over: 0.16 }),
    };
    P.box = box;
    P.vols.push(P.hut);
    const [c, d] = mir(-P.X + 0.35 + hw + 0.24, P.X - 0.45),
      lh = r.f(2.9, 3.4);
    P.lid = {
      solid: true,
      x0: c,
      x1: d,
      z0,
      z1: P.z1 + r.f(0.2, 0.8),
      y0: lh,
      y1: lh,
      s: style(r, ['tin']),
      m: { f: -1, b: -1, l: -1, r: -1 },
      roof: { ...roofLean(r, { high: 'b', rise: r.f(0.35, 0.7), over: 0.15 }) },
    };
    if (r.chance(0.35)) P.lid.tarp = tarpOf(r);
    P.vols.push(P.lid);
    P.fh = r.f(1.5, 2);
    P.heapHex = r.pick([0xb58a72, 0xa99488, 0xb39a86]);
  },
  (mb, P, lod) => {
    const h = P.hut,
      q = P.lid,
      L = h.x1 - h.x0,
      r = sub(P, 'yard'),
      D = Math.max(0.5, P.F - 0.8),
      lw = q.x1 - q.x0;
    face(mb, P, h, 'f', lod, {
      doors: [{ x: P.m > 0 ? L - 0.65 : 0.65, kind: 'metal', w: 0.8, lamp: L > 2.6 && P.m < 0 }],
      used: [[L / 2 - 0.85, 1.86, L / 2 + 0.85, 2.7]],
      n: 1,
      sill: 1,
      x0: P.m > 0 ? 0 : 1.1,
      x1: P.m > 0 ? L - 1.1 : L,
      ww: [0.7, 1],
      wh: [0.6, 0.72],
      hood: 0,
      patch: 0.5,
      foot: ['plants', 'drum', 'cat', 'gas'],
      depth: 0.6,
      fh: 2.3,
    });
    for (const s of P.m > 0 ? 'lb' : 'rb') face(mb, P, h, s, lod, { n: 1, skip: 0.4, tag: s, ac: 1.4 });
    if (P.box) cage40(mb, h, lod);
    if (L > 2)
      board(mb, 'h', 127, h.x0 + L / 2, h.y1 - 0.26 - (h.y1 > 3 ? 1.9 : 0), h.z1 + 0.13, Math.min(1.5, L - 0.5), lod);
    // open shed: sheets at the back and on the outer side, posts in front
    const ox = P.m > 0 ? q.x1 : q.x0,
      ix = ox - P.m * 0.05;
    mb.use(q.s.hex, M.CORRUGATED).box(q.x0, 0, q.z0, q.x1, q.y1, q.z0 + 0.05, 'xXzZ');
    mb.box(Math.min(ox, ix), 0, q.z0 + 0.05, Math.max(ox, ix), q.y1 - 0.02, q.z1 - 1, 'xXzZ');
    mb.use(0x9a7354, M.WOOD);
    const np = Math.max(2, Math.round(lw / 2.6) + 1);
    for (let i = 0; i < np; i++)
      mb.cbox(lerp(q.x0 + 0.12, q.x1 - 0.12, i / (np - 1)), 0, q.z1 - 0.14, 0.12, q.y1 + 0.02, 0.12, 'xXzZ');
    // stock below the roof: bales, bags of cans, sorted drums
    {
      let x = q.x0 + 0.3;
      const zz = q.z0 + 0.62,
        k = r.pick([0xd3ae82, 0xc79a6c, 0xb9c6d0]);
      while (x < q.x1 - 1.1) {
        const n = r.i(1, 3),
          w = r.f(0.85, 1.05);
        for (let i = 0; i < n; i++)
          if (!lod) bale(mb, x + w / 2 + i * 0.03, i * 0.72, zz + i * 0.02, w, 0.7, 0.8, K.vary(r, k, 0.08));
        if (lod) mb.use(k, M.PLAIN).cbox(x + w / 2, 0, zz, w, n * 0.72, 0.8, 'xXYzZ');
        x += w + 0.12;
      }
    }
    if (!lod) {
      const dz = q.z1 - q.z0;
      if (dz > 2.6)
        for (let x = q.x0 + 0.75, i = 0; x < q.x1 - 0.7 && i < 5; x += 1.12, i++)
          if (r.chance(0.8)) bigBag(mb, x, 0, q.z0 + 1.75, 0.86, r);
      if (dz > 4)
        K.at(mb, q.x0 + 0.25, 0, q.z0 + 2.45, 0, () =>
          row(mb, 0, lw - 0.6, 0.75, r, ['drum', 'drum', 'fridge', 'washer', 'tyres', 'crates'], { fill: 0.9 }),
        );
    }
    // yard: heap on the side of the hut, lane to the gate stays free
    const side = [P.m > 0 ? -P.X + 0.3 : P.gx + P.gw / 2 + 0.15, P.m > 0 ? P.gx - P.gw / 2 - 0.15 : P.X - 0.3],
      w = side[1] - side[0],
      za = h.z1 + 1.1,
      zb = P.Z - (P.step ? 0.35 : 0.3),
      len = zb - za;
    if (w > 1.1 && len > 1.3) {
      const n = len > 5.5 ? 2 : 1,
        l = len / n;
      for (let i = 0; i < n; i++)
        heap(
          mb,
          (side[0] + side[1]) / 2,
          za + l * (i + 0.5),
          w * 0.5 - 0.16,
          Math.min(l * 0.48, 2.4),
          r.f(0.9, 1.7),
          r,
          lod,
          i ? 0xa9aeb4 : P.heapHex,
        );
    }
    const g = yardFence(P, Math.max(h.z1, q.z1) + 0.12, P.gx - P.gw / 2, P.gx + P.gw / 2);
    if (g.path[1][1] - g.path[0][1] > 0.3) sheetFence(mb, g.path, P.fh, r, lod, [g.gate]);
    if (!P.step && P.Z - q.z1 > 4.4) K.prop(mb, 'truck_kei', P.gx, 0, q.z1 + 2.45, r.chance(0.5) ? 0 : PI);
    else if (!lod && !P.step) K.at(mb, P.gx + 0.5, 0, P.Z - 2.7, (PI / 2) * 0.95, () => ITEMS.cart[3](mb, r));
    if (lod) return;
    roofLife(mb, h, r, 0.8);
    roofLife(mb, q, r, 0.8);
    if (P.F > 4) {
      const [px, pz] = [P.m > 0 ? -P.X + 0.4 : P.X - 0.4, h.z1 + 0.75];
      mast(
        mb,
        px,
        pz,
        4.9,
        [
          [lerp(q.x0, q.x1, 0.5), q.y1 - 0.05, q.z1 - 0.1],
          [lerp(h.x0, h.x1, 0.5), roofY(h, lerp(h.x0, h.x1, 0.5), h.z1 - 0.2) + 0.03, h.z1 - 0.2],
        ],
        r,
      );
    }
  },
);

const bar = T(
  'bar',
  '集装箱小酒馆',
  {
    zones: { POOR: 0.4, OLDTOWN: 0.02, INDUSTRIAL: 0.03, WATERFRONT: 0.02 },
    w: [4, 13],
    d: [7, 20],
    floors: [1, 2],
    floorH: 2.65,
    int: [0.05, 1],
  },
  (P, r, b) => {
    P.fac = FAR.PLAIN;
    P.lot = { kind: r.pick(['gravel', 'concrete', 'paving']) };
    P.wide = b.w >= 7.4;
    const m = (P.m = r.chance(0.5) ? 1 : -1),
      g = 0.38,
      H = 2.6,
      C = () => ({ k: 'cont', hex: K.vary(r, r.pick(PAL.cont)), c2: 0, mix: 0 }),
      flat = (cut) => ({ k: 'flat', ph: 0, hex: K.vary(r, 0xb9c4c8), cut });
    let v, up;
    if (P.wide) {
      access(P, b, Math.max(clamp(b.d - 2.44 - 3, 2.2, 4.8), b.d - 2.44 - 4.5), r.f(-1, 1), 1.7);
      const L = Math.min(6.06, b.w - 2 * g),
        x0 = m > 0 ? -P.X + g : P.X - g - L;
      v = { x0, x1: x0 + L, z0: P.z1 - 2.44, z1: P.z1, y0: 0, y1: H, s: C() };
      if (P.fl > 1)
        up = {
          x0: m > 0 ? v.x0 + 0.11 : v.x1 - 0.11 - 2.44,
          z0: v.z0 + 0.11,
          z1: v.z1 + Math.min(1.7, P.F - 1),
          under: true,
        };
      if (up) up.x1 = up.x0 + 2.44;
      v.hole = { side: 'f', x0: m > 0 ? 0.5 : L - 3.4, x1: m > 0 ? 3.4 : L - 0.5, y0: 1.0, y1: 2.15 };
    } else {
      access(P, b, r.f(0.7, 1.3), m * (P.X - 0.75), 1.3);
      const x0 = m > 0 ? -P.X + g : P.X - g - 2.44,
        L = Math.min(6.06, P.z1 + P.Z - 0.35);
      v = { x0, x1: x0 + 2.44, z0: P.z1 - L, z1: P.z1, y0: 0, y1: H, s: C() };
      if (P.fl > 1) up = { x0: x0 + 0.11, x1: x0 + 2.33, z0: v.z0 + 0.11, z1: v.z1 - Math.max(1.2, L * 0.3) };
      const c = m > 0 ? 0.6 : L - 3;
      v.hole = { side: m > 0 ? 'r' : 'l', x0: c, x1: c + 2.4, y0: 1.0, y1: 2.15 };
    }
    if (up) {
      Object.assign(up, {
        y0: H,
        y1: H * 2,
        s: C(),
        p: { f: M.WIN_DOUBLE },
        bay: 1.2,
        roof: r.chance(0.4) ? roofGable(r, { axis: 'z', rise: 0.55 }) : flat(),
      });
      v.roof = flat([up]);
    } else v.roof = flat();
    v.p = { f: P.wide ? M.SHOPFRONT : 0 };
    v.bay = 2;
    P.vols.push(v);
    if (up) P.vols.push(up);
    P.up = up;
    P.top = !up && b.w > 5.2 && r.chance(0.55);
    P.slot = r.pick([47, 42, 59, 55, 47]);
    P.v = r.pick([3, 8, 16, 46, 8]);
    P.accent = r.pick([0xff8a5c, 0xff6fae, 0x7fd8e8, 0xf2d95c]);
    if (b.d - P.F - (v.z1 - v.z0) > 2.6)
      P.vols.push(
        (P.back = {
          x0: v.x0 + 0.4,
          x1: v.x0 + 0.4 + Math.min(v.x1 - v.x0 - 0.8, 2.4),
          z0: v.z0 - 1.5,
          z1: v.z0,
          y0: 0,
          y1: 2.1,
          s: style(r, ['board', 'tin']),
          m: { f: -1 },
          roof: roofLean(r, { high: 'f', rise: 0.25, over: 0.1 }),
        }),
      );
  },
  (mb, P, lod) => {
    const v = P.vols[0],
      up = P.up,
      h = v.hole,
      r = sub(P, 'bar'),
      L = P.wide ? v.x1 - v.x0 : v.z1 - v.z0,
      warm = r.pick([0xf0c890, 0xe6b48c, 0xc9dcc4, 0xe8d3a8]);
    cage40(mb, v, lod);
    if (up) cage40(mb, up, lod);
    const dz1 = P.Z - (P.step ? P.step + 0.12 : 0.35),
      dk = P.wide
        ? { x0: v.x0 + 0.05, x1: v.x1 - 0.05, z0: v.z1 + 0.05, z1: Math.min(dz1, v.z1 + 3.4) }
        : P.m > 0
          ? { x0: v.x1 + 0.06, x1: P.X - 0.2, z0: v.z0 + 0.1, z1: v.z1 }
          : { x0: -P.X + 0.2, x1: v.x0 - 0.06, z0: v.z0 + 0.1, z1: v.z1 },
      y = 0.12;
    if (dk.z1 - dk.z0 > 0.5)
      mb.use(r.pick([0xc79a6c, 0xb98a5e, 0xa58a70]), M.WOOD).box(dk.x0, 0, dk.z0, dk.x1, y, dk.z1, 'xXYzZ');
    K.onSide(mb, v, h.side, () => {
      recess(mb, h, 1.5, warm, 0xb9a48c);
      if (!lod) {
        for (const yy of [1.3, 1.68]) rack(mb, h.x0 + 0.12, h.x1 - 0.12, yy, -1.48, r);
        mb.use(0xffe2a0, M.EMISSIVE, 140);
        for (let i = 0; i < 3; i++) mb.sphere(lerp(h.x0, h.x1, (i + 0.5) / 3), 1.98, -0.6, 0.075, 6, 4);
        mb.use(0xa87f58, M.WOOD).box(h.x0 - 0.1, 0.95, 0.0, h.x1 + 0.1, 1.0, 0.36, 'xXyYZ');
        for (let i = 0; i < 4; i++)
          mb.use(r.pick([0xf2d27a, 0xf4f1ea, 0xc98468]), M.PLAIN).cyl(
            lerp(h.x0 + 0.2, h.x1 - 0.2, r.next() * 0.2 + i * 0.26),
            1.0,
            0.18,
            0.04,
            0.12,
            6,
          );
        for (let i = 0; i < 5; i++) {
          mb.use(i % 2 ? 0xf6f2e6 : 0xf6e7a8, M.PLAIN);
          const x = h.x0 + 0.25 + i * 0.3;
          Q(mb, x, 1.93, x + 0.12, 2.12, -1.47);
        }
        K.noren(mb, h.x0 + 0.15, h.x1 - 0.15, h.y1 - 0.05, 0.03, {
          h: 0.32,
          hex: r.pick([0x4a5a94, 0xb5473c, 0x3f7a6a]),
        });
      }
      if (!(P.wide && up))
        K.awning(
          mb,
          h.x0 - 0.15,
          h.x1 + 0.15,
          h.y1 + 0.26,
          0,
          { depth: 0.9, drop: 0.3, hex: r.pick([0xe5735a, 0x3f8fd0, 0x4fa87a, 0xf2b33c]) },
          lod,
        );
      else r.next();
      if (!lod) {
        stools(mb, h.x0, h.x1, y, 0.72, r);
        if (!(P.wide && up))
          for (let i = 0; i < 3; i++)
            K.lantern(mb, h.x0 + 0.35 + (i * (h.x1 - h.x0 - 0.7)) / 2, h.y1 - 0.02, 0.72, 0.13, {
              hex: r.pick([0xe5482f, 0xf2d9a0]),
            });
      }
    });
    const ds = {
      x: P.wide ? (P.m > 0 ? 4.25 : L - 4.25) : P.m > 0 ? 4 : L - 4,
      kind: 'panel',
      w: 0.8,
      h: 1.95,
      y,
      lamp: false,
    };
    for (const s of 'frbl') {
      const hs = s === h.side,
        l = s === 'f' || s === 'b' ? v.x1 - v.x0 : v.z1 - v.z0;
      face(mb, P, v, s, lod, {
        tag: s,
        doors: hs && L > 4.8 ? [ds] : [],
        used: [
          ...(hs ? [[h.x0 - 0.2, 0, h.x1 + 0.2, 2.6]] : []),
          ...(P.back && s === 'b' ? [leanRect(v, P.back, 'b')] : []),
          ...(s === 'f' ? [[0, P.wide ? 2.1 : 1.3, l, 2.6]] : []),
        ],
        n: hs || (s === 'f' && !P.wide) ? 0 : 1,
        skip: 0.4,
        patch: 0.1,
        ac: hs ? 0 : 1,
        foot:
          s === 'f' && !P.wide
            ? ['crates', 'plants', 'vine', 'cat']
            : hs
              ? undefined
              : ['gas', 'crates', 'crates', 'bags'],
        depth:
          s === 'f'
            ? P.F - 0.3 - (P.step || 0)
            : s === 'b'
              ? v.z0 + P.Z - 0.15
              : (s === 'l' ? v.x0 + P.X : P.X - v.x1) - 0.12,
      });
    }
    if (!P.wide) {
      K.onSide(mb, v, 'f', () => {
        board(mb, 'h', P.slot, 1.22, 2.05, 0.05, 1.9, lod);
        if (!lod)
          K.neonOutline(
            mb,
            [
              [0.3, 1.72, 0.12],
              [1.9, 1.72, 0.12],
              [1.9, 1.86, 0.12],
              [2.2, 1.63, 0.12],
              [1.9, 1.4, 0.12],
              [1.9, 1.54, 0.12],
              [0.3, 1.54, 0.12],
            ],
            { hex: P.accent, closed: true },
          );
      });
    }
    if (!up) {
      const x = (v.x0 + v.x1) / 2;
      if (P.wide && !lod)
        K.billboardFrame(
          mb,
          x + P.m * 0.6,
          v.z1 - 0.25,
          H0(v),
          2.6,
          0.7,
          { kind: 'sign', slot: P.slot, group: 'food', legs: 0.3 },
          r,
          lod,
        );
    } else {
      const Lu = up.x1 - up.x0;
      face(mb, P, up, 'f', lod, {
        doors: P.wide ? [] : [{ x: 0.7, kind: 'metal', w: 0.75, h: 1.9, y: up.y0 + 0.02 }],
        used: P.wide ? [[0, up.y1 - 0.75, 3, up.y1]] : [],
        n: P.wide ? 1 : 0,
        ww: [1.3, 1.7],
        wh: [0.95, 1.05],
        sill: 0.7,
        skip: 0,
        hood: 0,
        patch: 0,
        ac: 0,
      });
      const inner = P.wide ? (P.m > 0 ? 'r' : 'l') : 0;
      for (const s of 'lrb')
        face(mb, P, up, s, lod, {
          tag: s,
          n: 1,
          skip: 0.2,
          doors:
            s === inner
              ? [
                  {
                    x: s === 'r' ? up.z1 - v.z1 + 0.7 : v.z1 - 0.7 - up.z0,
                    kind: 'metal',
                    w: 0.75,
                    h: 1.9,
                    y: up.y0 + 0.02,
                  },
                ]
              : [],
          ww: [0.8, 1.2],
          patch: 0.1,
          ac: 0.6,
        });
      void Lu;
      if (P.wide) {
        mb.use(0x6f7f92, M.PLAIN);
        for (const x of [up.x0 + 0.1, up.x1 - 0.1])
          mb.cbox(
            x,
            dk.z1 - dk.z0 > 0.5 && up.z1 - 0.12 < dk.z1 ? y : 0,
            up.z1 - 0.12,
            0.1,
            up.y0 - 0.02 - (dk.z1 - dk.z0 > 0.5 && up.z1 - 0.12 < dk.z1 ? y : 0),
            0.1,
            'xXzZ',
          );
        K.onSide(mb, up, 'f', () => {
          board(mb, 'h', P.slot, 1.22, up.y1 - 0.42, 0.05, 1.8, lod);
        });
      }
    }
    // way up: spiral stair on the free end, a ladder on narrow lots; railing round the open part of the roof
    if (up || P.top) {
      const e = 0.16,
        R = { x0: v.x0 + e, x1: v.x1 - e, z0: v.z0 + e, z1: v.z1 - e },
        kind = r.pick(['pipe', 'bars', 'mesh', 'wood']);
      if (P.wide && dk.z1 - dk.z0 > 1.75) {
        const cx = P.m > 0 ? v.x1 - 0.75 : v.x0 + 0.75;
        K.spiralStair(
          mb,
          cx,
          v.z1 + 0.86,
          y,
          v.y1 - y,
          { r: 0.74, hex: 0x7f93a8, a0: PI * 0.5 + (P.m > 0 ? 0.5 : -0.5) },
          lod,
        );
        const g0 = cx - 0.45,
          g1 = cx + 0.45,
          a = up && P.m > 0 ? up.x1 + 0.17 : R.x0,
          c = up && P.m < 0 ? up.x0 - 0.17 : R.x1;
        for (const p of [
          [
            [a, R.z1],
            [g0, R.z1],
          ],
          [
            [g1, R.z1],
            [c, R.z1],
          ],
          P.m > 0
            ? [
                [c, R.z1 - 0.12],
                [c, R.z0],
                [a, R.z0],
              ]
            : [
                [c, R.z0],
                [a, R.z0],
                [a, R.z1 - 0.12],
              ],
        ])
          if (Math.hypot(p[0][0] - p[1][0], p[0][1] - p[1][1]) > 0.15)
            K.railing(mb, p[0][0] > p[1][0] + 0.01 && p.length < 3 ? p.reverse() : p, v.y1, { kind, h: 1 }, lod);
      } else {
        const zb = up && !P.wide ? up.z1 + 0.17 : R.z0,
          a = up && P.wide && P.m > 0 ? up.x1 + 0.17 : R.x0,
          c = up && P.wide && P.m < 0 ? up.x0 - 0.17 : R.x1;
        K.railing(
          mb,
          [
            [a, zb],
            [a, R.z1],
            [c - 0.7, R.z1],
          ],
          v.y1,
          { kind, h: 1 },
          lod,
        );
        if (!lod) {
          K.ladder(mb, c - 0.33, y, v.y1 + 0.9, v.z1 + 0.05);
        }
      }
      if (!lod && !up) {
        const cx = (v.x0 + v.x1) / 2,
          cz = (v.z0 + v.z1) / 2,
          px = P.wide ? cx - P.m * 1.2 : cx,
          pz = P.wide ? cz - 0.2 : cz - 0.9;
        mb.use(0xe3e6e6, M.PLAIN).cyl(px, v.y1, pz, 0.025, 2.2, 5);
        mb.use(r.pick([0xf2b33c, 0xe5735a, 0x5fa0dc]), M.PLAIN).cyl(px, v.y1 + 1.95, pz, 0.95, 0.35, 8, {
          r1: 0.03,
          capBottom: true,
        });
        mb.use(0xc79a6c, M.WOOD).cyl(px, v.y1 + 0.68, pz, 0.38, 0.04, 9, { capBottom: true });
        for (const s of [-1, 1]) stool(mb, px + s * 0.62, v.y1, pz, r);
        plants(mb, v.x0 + 0.35, v.x0 + 1.2, v.y1, v.z0 + 0.5, r, true);
      }
    }
    if (P.back) face(mb, P, P.back, 'b', lod, { doors: [{ x: 0.7, kind: 'panel', w: 0.7, h: 1.85 }], patch: 0.4 });
    leftover(mb, P, sub(P, 'left'), lod, 1.15, P.wide ? 2 : 0);
    if (lod) return;
    if (up?.roof.k === 'gable') roofLife(mb, up, r, 0.6);
    // deck life: strings of bulbs, barrel tables, planters
    const wd = dk.x1 - dk.x0,
      dd = dk.z1 - dk.z0;
    mb.use(0x9a7354, M.WOOD);
    if (P.wide && dd > 1.2) {
      const a = up && P.m > 0 ? up.x1 + 0.3 : dk.x0 + 0.1,
        c = up && P.m < 0 ? up.x0 - 0.3 : dk.x1 - 0.1,
        zp = dk.z1 - 0.1;
      for (const x of [a, c]) mb.use(0x9a7354, M.WOOD).cbox(x, y, zp, 0.08, 2.75, 0.08, 'xXYzZ');
      bulbs(mb, [a, y + 2.7, zp], [c, y + 2.7, zp], 0.18, 6);
      bulbs(mb, [a, y + 2.7, zp], [a, v.y1 + 0.02, v.z1 + 0.06], 0.1, 4);
      if (dd > 2.2) {
        let x = dk.x0 + 0.95;
        while (x < dk.x1 - 0.8) {
          if (!(Math.abs(x - P.gx) < 0.9) && !(up && x > up.x0 - 0.5 && x < up.x1 + 0.5 && up.z1 > zp - 1.2)) {
            mb.use(0x5b8fd0, M.PLAIN).cyl(x, y, zp - 0.75, 0.28, 0.72, 10, { cap: false });
            mb.use(0xc79a6c, M.WOOD).cyl(x, y + 0.72, zp - 0.75, 0.4, 0.04, 10, { capBottom: true });
            for (const s of [-1, 1]) stool(mb, x + s * 0.6, y, zp - 0.7, r);
          }
          x += 1.9;
        }
      }
      plants(
        mb,
        P.gx > 0 ? dk.x0 + 0.2 : Math.max(P.gx + 1, dk.x0 + 1),
        P.gx > 0 ? P.gx - 1 : dk.x1 - 0.2,
        y,
        zp - 0.22,
        r,
        true,
      );
    } else if (!P.wide) {
      const zz = dk.z1 - 0.15;
      mb.cbox(P.m > 0 ? dk.x1 - 0.1 : dk.x0 + 0.1, y, zz, 0.08, 2.8, 0.08, 'xXYzZ');
      mb.cbox(P.m > 0 ? dk.x1 - 0.1 : dk.x0 + 0.1, y, dk.z0 + 0.15, 0.08, 2.8, 0.08, 'xXYzZ');
      const X = P.m > 0 ? dk.x1 - 0.1 : dk.x0 + 0.1;
      bulbs(mb, [X, 2.85, zz], [X, 2.85, dk.z0 + 0.15], 0.2, 7);
      if (wd > 2)
        K.at(
          mb,
          P.m > 0 ? dk.x1 - 0.12 : dk.x0 + 0.12,
          y,
          P.m > 0 ? dk.z0 + 0.4 : dk.z1 - 1.6,
          P.m > 0 ? -PI / 2 : PI / 2,
          () => row(mb, 0.1, Math.min(dd - 2, 4), 0.6, r, ['plants', 'crates', 'vine', 'plants'], { fill: 0.9 }),
        );
    }
  },
);
const H0 = (v) => v.y1;

const empty = T(
  'empty',
  '空屋与荒园',
  {
    zones: { POOR: 0.5, OLDTOWN: 0.04, HILLSIDE: 0.03, SUBURB: 0.01 },
    w: [4.6, 14],
    d: [8, 22],
    floors: [1, 2],
    floorH: 2.7,
    int: [0, 0.7],
  },
  (P, r, b) => {
    P.lot = { kind: 'grass' };
    const g = r.f(0.5, 0.9),
      g2 = r.f(0.4, 0.8),
      W = Math.min(b.w - g - g2, r.f(5, 8)),
      x0 = -P.X + g + (b.w - g - g2 - W) * r.pick([0, 1, 0.5]),
      x1 = x0 + W,
      door = lerp(x0 + 1.1, x1 - 1.1, r.pick([0, 0.5, 1]));
    access(P, b, clamp(b.d * r.f(0.28, 0.42), 1.8, 7), door, 1.4);
    P.lot.rim = false;
    P.lot.front.rail = false;
    const D = Math.min(P.z1 + P.Z - 0.6, r.f(4.4, 7.5)),
      h = P.fl * b.floorH + 0.1,
      s = style(r, ['clap', 'clap', 'mortar', 'stain']),
      axis = W > 5.6 ? r.pick(['x', 'x', 'z']) : r.pick(['x', 'z']);
    const v = {
      x0,
      x1,
      z0: P.z1 - D,
      z1: P.z1,
      y0: 0,
      y1: h,
      s,
      p: { f: M.WIN_ABANDONED, b: M.WIN_SMALL, l: 0 },
      bay: 2.2,
      fh: h / P.fl,
      roof: {
        k: r.chance(0.25) ? 'hip' : 'gable',
        axis,
        rise: (axis === 'x' ? D : W) * r.f(0.2, 0.27),
        over: Math.min(0.34, g2 - 0.05),
        th: 0.15,
        hex: K.vary(r, dark(r.pick(TILES), 0.08)),
        mat: M.ROOF_TILE,
      },
    };
    P.vols.push(v);
    P.door = door - x0;
    P.porch = r.chance(0.55);
    P.wall = r.pick(['block', 'block', 'wood', 'hedge', 'mesh']);
    P.wh = r.f(0.95, 1.4);
    P.ivy = r.f(0.35, 0.8);
    P.tree = r.pick(['round', 'round', 'pine', 'sakura']);
    const rem = v.z0 + P.Z;
    if (rem > 2.4 && r.chance(0.6))
      P.vols.push(
        (P.back = {
          x0: x0 + 0.4,
          x1: x0 + W * 0.6,
          z0: v.z0 - 1.6,
          z1: v.z0,
          y0: 0,
          y1: 2,
          s: style(r, ['tin', 'clap']),
          m: { f: -1 },
          roof: roofLean(r, { high: 'f', rise: 0.35, over: 0.12 }),
        }),
      );
  },
  (mb, P, lod, b) => {
    const v = P.vols[0],
      L = v.x1 - v.x0,
      r = sub(P, 'empty'),
      dl = P.trim.kind,
      gx = P.gates.length ? (P.gates[0][0] + P.gates[0][1]) / 2 : P.gx;
    void dl;
    face(mb, P, v, 'f', lod, {
      doors: [{ x: P.door, kind: 'lattice', w: 1.6, step: 0.12, lamp: false }],
      n: L > 4.8 ? 3 : 2,
      ww: [1.1, 1.6],
      wh: [0.95, 1.2],
      fh: b.floorH,
      sill: 0.85,
      board: 0.6,
      hood: 0.3,
      patch: 0.8,
      ac: 0.25,
      life: 0.4,
      used: P.porch ? [[P.door - 1.3, 2.1, P.door + 1.3, 3]] : [],
    });
    for (const s of 'lrb')
      face(mb, P, v, s, lod, {
        tag: s,
        n: s === 'b' ? 2 : 1,
        skip: 0.3,
        board: 0.6,
        patch: 1.2,
        ac: 0.3,
        life: 0.3,
        fh: b.floorH,
        used: P.back && s === 'b' ? [leanRect(v, P.back, 'b')] : [],
      });
    if (P.back) face(mb, P, P.back, 'b', lod, { n: 1, board: 0.7, sill: 1, wh: [0.5, 0.6] });
    if (P.porch)
      K.onSide(mb, v, 'f', () => {
        const a = Math.max(-0.1, P.door - 1.15),
          e = Math.min(L + 0.1, P.door + 1.15),
          D = Math.min(1.1, P.F - 0.5);
        K.gableRoof(
          loud(mb),
          a + 0.1,
          0.04,
          e - 0.1,
          D,
          2.35,
          0.42,
          { axis: 'z', over: 0.1, hex: v.roof.hex, gable: 0xb98f66, gableMat: M.WOOD, th: 0.1 },
          lod,
        );
        mb.use(0x8f7560, M.WOOD);
        if (!lod) for (const x of [a + 0.2, e - 0.2]) mb.cbox(x, 0, D - 0.12, 0.1, 2.36, 0.1, 'xXzZ');
      });
    // climbing plants take one or two walls
    const green = r.pick([0x7fbf63, 0x8cc66e, 0x74b56a]),
      sides = r.chance(0.65) ? ['f', r.pick(['l', 'r'])] : r.shuffle(['l', 'r', 'b']).slice(0, 2);
    for (const s of sides)
      K.onSide(mb, v, s, (l) => {
        const w = l * r.f(0.5, 0.95),
          free =
            s === 'f'
              ? P.door > l / 2
                ? [0.05, P.door - 1.4]
                : [P.door + 1.4, l - 0.05]
              : s === 'b' && P.back
                ? [l * 0.62, l - 0.05]
                : [0.05, l - 0.05],
          a = free[0],
          e = Math.min(free[1], a + w);
        if (e - a > 0.7)
          K.ivy(
            mb,
            a,
            e,
            0.02,
            v.y1 * P.ivy + 0.8,
            0.16,
            { hex: green },
            r,
            (s === 'l' ? v.x0 + P.X : s === 'r' ? P.X - v.x1 : 1) < 0.74 ? 2 : lod,
          );
      });
    const fg = K.fenceLot(
      mb,
      b,
      {
        kind: P.wall,
        ...(P.wall === 'hedge' ? { inset: 0.34 } : {}),
        h: P.wall === 'hedge' && P.wh > 0.87 && P.wh < 1.035 ? 1.045 : P.wh /* not level with a window sill */,
        sides: 'frl',
        hex: P.wall === 'wood' ? 0xa58a70 : undefined,
        gates: P.gates,
      },
      lod,
    );
    if (P.wall !== 'hedge' && P.wall !== 'mesh')
      for (const o of fg || []) K.gate(mb, o, 0, { kind: 'bars', h: 1.05, hex: 0xa98a78, open: r.f(0.2, 0.8) }, lod);
    // garden gone wild around a swept path
    const zf = P.Z - (P.step ? P.step + 0.4 : 0.6),
      side = gx > 0 ? -1 : 1,
      tx = clamp(side * (P.X - 1.6), -P.X + 1.5, P.X - 1.5),
      tz = clamp(P.Z - 1.5, P.z1 + 0.9, P.Z - 1.1),
      roomy = P.F > 2.6 && Math.abs(tx - gx) > 1.5;
    if (roomy) K.yardTree(mb, tx, 0, tz, r.f(3.4, 5), { kind: P.tree }, r, lod);
    else r.next();
    if (v.z0 + P.Z > 2.2 && !P.back) K.yardTree(mb, v.x0 + 1, 0, -P.Z + 1.1, r.f(3, 4.5), { kind: 'round' }, r, lod);
    if (lod) return;
    {
      const a = [P.door + v.x0, P.z1 + 0.62],
        e = [gx, zf],
        n = Math.max(2, Math.round((e[1] - a[1]) / 0.62));
      mb.use(0xc9d0d2, M.STONE);
      if (e[1] - a[1] > 0.5)
        for (let i = 0; i < n; i++) {
          const t = i / (n - 1),
            x = lerp(a[0], e[0], t) + r.f(-0.08, 0.08),
            z = lerp(a[1], e[1], t);
          mb.cyl(x, 0, z, 0.25, 0.05, 7);
        }
    }
    const onPath = (x, z) => {
        const t = clamp((z - P.z1) / Math.max(0.1, zf - P.z1), 0, 1);
        return Math.abs(x - lerp(P.door + v.x0, gx, t)) < 0.75;
      },
      room = (x, z, m) =>
        !(x > v.x0 - m && x < v.x1 + m && z > v.z0 - m && z < v.z1 + m) &&
        !(P.back && x > P.back.x0 - m && x < P.back.x1 + m && z > P.back.z0 - m && z < v.z1);
    const n = clamp(Math.round((b.w * b.d - L * (v.z1 - v.z0)) * 1.7), 20, 80),
      bush = [];
    const tufts = [];
    /* two tufts never grow through each other */ for (let i = 0; i < n; i++) {
      const em = P.wall === 'hedge' ? 0.95 : 0.52,
        x = r.f(-P.X + em, P.X - em),
        z = r.chance(0.7) ? r.f(P.z1 + 0.2, P.Z - em) : r.f(-P.Z + 0.35, P.Z - 0.4),
        t = r.next(),
        k = [r.next(), r.uint()];
      if (
        !room(x, z, 0.14) ||
        tufts.some((o) => Math.abs(o[0] - x) + Math.abs(o[1] - z) < 0.2) ||
        (onPath(x, z) && z > P.z1 - 0.2) ||
        (P.step && z > P.Z - P.step - 0.2 && Math.abs(x - gx) < 1)
      )
        continue;
      tufts.push([x, z]);
      const q = new Rng(k[1]);
      if (t < 0.68) grass(mb, x, 0, z, q.f(0.4, 1.1), q);
      else if (t < 0.86) {
        const c = q.pick(BLOOM);
        for (let j = 0; j < 3; j++) {
          mb.use(0x7fbf63, M.LEAVES).cyl(x + (j - 1) * 0.13, 0, z + (j % 2) * 0.1, 0.012, 0.5 + j * 0.1, 3, {
            cap: false,
          });
          leaf(mb, x + (j - 1) * 0.13, 0.55 + j * 0.1, z + (j % 2) * 0.1, 0.07, c);
        }
      } else if (
        room(x, z, 0.5) &&
        Math.abs(x) < P.X - 0.7 &&
        z < P.Z - 0.7 &&
        !bush.some((o) => Math.hypot(o[0] - x, o[1] - z) < 1.05) &&
        bush.push([x, z])
      )
        shrub(mb, x, 0, z, q.f(0.3, 0.45), q, 0);
    }
    // someone still looks after it: flowers and a bowl for the cats at the gate, notice of the estate agent
    const gs = gx + (gx > 0 ? -1.15 : 1.15),
      zz = P.Z - 0.62;
    if (!P.step && Math.abs(gs) < P.X - 0.4 && P.F > 1.4) {
      plants(mb, gs - 0.35, gs + 0.4, 0, zz, r, true);
      cat(mb, gx + (gx > 0 ? 0.5 : -0.5), 0.0, zz - 0.45, r.f(-0.5, 0.5), r);
    }
    const px = P.door > L / 2 ? 0.95 : L - 0.95,
      up = P.fl > 1 ? b.floorH + 0.42 : 2.3;
    K.onSide(mb, v, 'f', () => {
      if (r.chance(0.7) && !sides.includes('f') && L > 4.6)
        board(mb, 'h', 65, px, Math.min(up, v.y1 - 0.35), 0.12, 1.3, 0);
    });
    if (v.roof.k === 'gable') {
      slopes(v).forEach((s, i) =>
        onSlope(mb, s, (W, S) => {
          const q = new Rng(hashN(P.seed, i, 5)),
            A = new Area(-W + 0.3, 0.45, W - 0.3, S - 0.3);
          for (let k = 0; k < 3; k++) {
            const w = q.f(0.6, 1.3),
              l = Math.min(q.f(0.5, 1), S * 0.4),
              p = A.spot(q, w, l);
            if (!p) continue;
            if (k < 2)
              mb.use(k ? 0xa58a70 : q.pick([0x4a96dc, 0xb9a48c]), k ? M.WOOD : M.PLAIN).box(
                p[0],
                0,
                p[1],
                p[0] + w,
                0.035,
                p[1] + l,
                'xXYzZ',
              );
            else for (let j = 0; j < 3; j++) leaf(mb, p[0] + 0.2 + j * 0.2, 0.04, p[1] + 0.25, 0.13, green, 0.7);
          }
        }),
      );
    }
  },
);

const kitchen = T(
  'kitchen',
  '街坊免费食堂',
  { zones: { POOR: 0.26, OLDTOWN: 0.02 }, w: [4.6, 14], d: [8, 22], floors: [1, 2], floorH: 3, int: [0, 1] },
  (P, r, b) => {
    P.fac = FAR.HOUSE;
    P.lot = { kind: r.pick(['paving', 'concrete', 'brick']) };
    const g = r.f(0.25, 0.45),
      W = Math.min(b.w - 2 * g, r.f(7, 11)),
      x0 = -P.X + g + (b.w - 2 * g - W) * r.pick([0, 1]),
      x1 = x0 + W;
    P.m = r.chance(0.5) ? 1 : -1;
    const door = P.m > 0 ? x1 - 0.95 : x0 + 0.95;
    access(P, b, clamp(b.d * r.f(0.32, 0.42), 2.1, 6.5), door, 1.5);
    P.door = door - x0;
    const D = Math.min(P.z1 + P.Z - 0.4, r.f(5, 8.5)),
      kind = r.pick(['barrel', 'gable', 'gable', 'saw', 'lean']),
      h = P.fl > 1 ? 5.3 : r.f(3.05, 3.5),
      hex = K.vary(r, r.pick([0xe9c98a, 0xa9cdb4, 0xf0dcc0, 0xa9c8dc, 0xe8b49a]));
    P.accent = r.pick([0xe5735a, 0x4fa87a, 0x3f8fd0, 0xef8a4a]);
    const roof =
      kind === 'barrel'
        ? {
            k: 'barrel',
            axis: 'z',
            rise: clamp(W * 0.18, 0.8, 1.6),
            over: 0.15,
            hex: K.vary(r, r.pick(ROOFS)),
            mat: M.ROOF_METAL,
          }
        : kind === 'saw' && D > 5
          ? { k: 'saw', axis: 'x', rise: 1.2, n: 2, hex: K.vary(r, r.pick(ROOFS)) }
          : kind === 'lean'
            ? roofLean(r, { high: 'f', rise: 0.8, over: 0.18 })
            : roofGable(r, { axis: r.pick(['z', 'z', 'x']), rise: r.f(1, 1.5), over: 0.18, mat: M.ROOF_METAL });
    const v = {
      x0,
      x1,
      z0: P.z1 - D,
      z1: P.z1,
      y0: 0,
      y1: h,
      s: { k: r.pick(['mortar', 'block', 'tin', 'clap']), hex, c2: light(hex, 0.3), mix: 0.3 },
      p: { f: M.SHOPFRONT, b: M.WIN_SMALL },
      bay: W / 2,
      fh: h / P.fl,
      roof,
    };
    const hw = Math.min(W - 2.5, 3.6);
    v.hole =
      P.m > 0 ? { x0: 0.45, x1: 0.45 + hw, y0: 0.92, y1: 2.3 } : { x0: W - 0.45 - hw, x1: W - 0.45, y0: 0.92, y1: 2.3 };
    P.vols.push(v);
    P.tent = [0x4a96dc, 0xf2d9a0, 0xe5836a, 0x8fc6a8][r.i(0, 3)];
    P.slot = r.pick([43, 43, 58]);
  },
  (mb, P, lod) => {
    const v = P.vols[0],
      h = v.hole,
      L = v.x1 - v.x0,
      r = sub(P, 'kitchen'),
      sy = P.vols[0].y1 > 4 ? 2.82 : Math.min(v.y1 - 0.42, 2.95);
    face(mb, P, v, 'f', lod, {
      doors: [{ x: P.door, kind: 'double', w: 1.3, h: 2.05, hex: P.accent, lamp: false }],
      used: [
        [h.x0 - 0.15, 0, h.x1 + 0.15, 2.6],
        [h.x0 - 0.2, 2.4, h.x1 + 0.2, 3.35],
      ],
      n: L > 5 ? 2 : 1,
      from: v.y1 > 4 ? 1 : 9,
      fh: 2.65,
      ww: [1.1, 1.6],
      patch: 0.1,
      ac: 0.4,
      hood: 0,
      keep: [[h.x0, h.x1]],
      foot: ['plants', 'vine', 'cat'],
      depth: 0.6,
    });
    K.onSide(mb, v, 'f', () => {
      recess(mb, h, 2, 0xf2dfb4, 0xc9b8a0);
      if (!lod) {
        mb.use(0xd3dade, M.METAL_PANEL).box(h.x0 - 0.12, 0.86, 0, h.x1 + 0.12, 0.92, 0.5, 'xXyYZ');
        mb.use(light(P.accent, 0.3), M.PLAIN);
        for (let i = 0; i < 6; i++) {
          const a = lerp(h.x0, h.x1, i / 6),
            e = lerp(h.x0, h.x1, (i + 1) / 6);
          mb.use(i % 2 ? 0xf8f4ea : light(P.accent, 0.2), M.PLAIN);
          Q(mb, a, 0.12, e, 0.84, 0.024);
        }
        const n = Math.max(2, Math.round((h.x1 - h.x0) / 0.95));
        for (let i = 0; i < n; i++) {
          const x = lerp(h.x0, h.x1, (i + 0.5) / n);
          if (i < 2) {
            mb.use(0xb9c4cc, M.PLAIN).cyl(x, 0.92, 0.0, 0.2, 0.36, 11, { cap: false });
            mb.use(r.pick([0xe5a24a, 0xd9804a, 0xf0dca0]), M.PLAIN).poly(ngon(x, 0, 0.195, 11), 1.22);
            for (const s of [-1, 1]) mb.use(0x7f93a8, M.PLAIN).cbox(x + s * 0.24, 1.14, 0, 0.08, 0.03, 0.03);
            K.beam(mb.use(0xd3dade, M.PLAIN), [x + 0.05, 1.18, 0.02], [x + 0.2, 1.62, 0.1], 0.02, 0.02);
          } else
            for (let j = 0; j < 4; j++)
              mb.use(j % 2 ? 0xf4f1ea : 0xd3e6f2, M.PLAIN).cyl(x, 0.92 + j * 0.05, 0.1, 0.07, 0.045, 7, { r1: 0.1 });
        }
        rack(mb, h.x0 + 0.1, h.x1 - 0.1, 1.45, -1.98, r, 'boxes');
        rack(mb, h.x0 + 0.1, h.x1 - 0.1, 1.85, -1.98, r, 'boxes');
        K.lampWall(mb, (h.x0 + h.x1) / 2, 2.26, -1.2, 'tube', { w: 1.4 });
      }
      board(mb, 'h', P.slot, (h.x0 + h.x1) / 2, sy, 0, Math.min(2.6, h.x1 - h.x0), lod, light(P.accent, 0.3));
      if (!lod && v.y1 > 4) rainbow(mb, P.door, 2.75, 0.85);
    });
    leftover(mb, P, sub(P, 'left'), lod);
    for (const s of 'lrb')
      face(mb, P, v, s, lod, {
        tag: s,
        n: s === 'b' ? 3 : 2,
        skip: 0.3,
        fh: v.y1 / P.fl,
        ww: [0.9, 1.4],
        patch: 0.2,
        foot: ['boxes', 'crates', 'gas', 'drum', 'bags'],
        depth: (s === 'l' ? v.x0 + P.X : s === 'r' ? P.X - v.x1 : v.z0 + P.Z) - 0.12,
        doors: s === 'b' ? [{ x: 0.8, kind: 'metal' }] : [],
        fn: (A, l) => {
          if (s === 'b' || (s === 'l' ? v.x0 + P.X : P.X - v.x1) < 0.5) return;
        },
      });
    // awning over the tables, wide enough for a queue
    const D = Math.min(P.F - 0.45 - (P.step || 0), 4),
      a = P.m > 0 ? v.x0 + 0.05 : v.x0 + 1.95,
      e = P.m > 0 ? v.x1 - 1.95 : v.x1 - 0.05,
      wt = e - a;
    if (D > 1.3)
      canopy(mb, a, e, Math.min(sy - 0.42, 2.52), v.z1 + 0.02, D, 0.32, P.tent, { mat: M.PLAIN, pole: 0x8b99a8 }, lod);
    if (lod) return;
    const z0 = v.z1 + 1.3,
      zmax = v.z1 + D - 0.35;
    for (let z = z0 + 0.55; z + 0.75 < zmax; z += 1.75) longTable(mb, a + 0.35, Math.min(e - 0.35, a + 4.2), 0, z, r);
    if (D > 1.3 && z0 + 1.3 > zmax)
      row2(mb, a + 0.3, e - 0.3, v.z1 + D - 0.85, 0.7, r, ['veg', 'crates', 'plants', 'rest'], 0.9);
    void wt;
    const nx = P.m > 0 ? v.x1 - 1.9 : v.x0 + 0.42;
    if (Math.abs(P.door - L / 2) > 0.5) {
      const st = P.m > 0 ? P.door - 1.32 : P.door + 1.02;
      if (st > 0 && st + 0.32 < L && (st + 0.32 < h.x0 - 0.15 || st > h.x1 + 0.13))
        K.onSide(mb, v, 'f', () => notes(mb, st, 1.1, 0, 0.32, 2, r));
    }
    void nx;
    if (!P.step && P.F > 3) K.nobori(mb, P.m > 0 ? v.x1 - 0.5 : v.x0 + 0.5, 0, P.Z - 0.6, { n: 1 }, r, lod);
    if (v.roof.k === 'lean' || v.roof.k === 'gable') {
      roofLife(mb, v, r, 0.35);
      const x = v.x0 + L * 0.7,
        z = v.z0 + 1;
      const y = roofY(v, x, z);
      mb.use(0xb9c4cc, M.METAL_PANEL).cyl(x, y - 0.2, z, 0.16, 1.3, 9, { cap: false });
      mb.use(0x8b99a8, M.PLAIN).cyl(x, y + 1.12, z, 0.27, 0.18, 9, { r1: 0.04, capBottom: true });
    }
  },
);

const shrine = T(
  'shrine',
  '巷口小祠',
  {
    zones: { POOR: 0.15, OLDTOWN: 0.05, HILLSIDE: 0.02 },
    w: [4, 12],
    d: [7, 18],
    floors: [1, 1],
    floorH: 3,
    int: [0, 1],
  },
  (P, r, b) => {
    P.fac = FAR.PLAIN;
    P.red = r.chance(0.65);
    P.lot = { kind: r.pick(['gravel', 'soil', 'setts']) };
    P.hut = b.w > 7.4;
    const m = (P.m = r.chance(0.5) ? 1 : -1),
      cx = P.hut ? -m * (P.X - 2.1) : r.f(-0.25, 0.25);
    access(P, b, 1, cx, 1.6);
    P.lot.rim = false;
    P.lot.front.rail = false;
    P.cx = cx;
    const s = r.f(1.15, 1.6),
      zc = clamp(-P.Z + 1.6 + (b.d - 7) * 0.3, -P.Z + 1.5, P.Z - 4.6),
      wood = P.red ? K.vary(r, 0xd8604a) : K.vary(r, r.pick([0xa87f58, 0x94705a]));
    const hall = {
        x0: cx - s / 2,
        x1: cx + s / 2,
        z0: zc - s * 0.45,
        z1: zc + s * 0.45,
        y0: 0.62,
        y1: 0.62 + s * 0.95,
        s: { k: 'board', hex: wood, c2: wood, mix: 0 },
        roof: {
          k: r.chance(0.3) ? 'hip' : 'gable',
          axis: r.pick(['x', 'z']),
          rise: s * 0.42,
          over: 0.42,
          th: 0.1,
          hex: K.vary(r, r.pick([0x5f6f88, 0x6f9a86, 0x7a6a78, 0x4f6a72])),
          mat: M.ROOF_METAL,
        },
      },
      base = {
        x0: cx - s / 2 - 0.45,
        x1: cx + s / 2 + 0.45,
        z0: hall.z0 - 0.3,
        z1: hall.z1 + 0.55,
        y0: 0,
        y1: 0.62,
        s: { k: 'block', hex: 0xc6ced0, c2: 0, mix: 0 },
        roof: { k: 'flat', ph: 0, hex: 0xcfd5d6, cut: [hall] },
      };
    P.vols.push(hall, base);
    P.hall = hall;
    P.base = base;
    P.hex = wood;
    if (P.hut) {
      const w = b.w - 5,
        x1 = m > 0 ? P.X - 0.65 : -P.X + 0.65 + Math.min(w, 5.2),
        x0 = x1 - Math.min(w, 5.2),
        zb = -P.Z + 0.7,
        D = Math.min(b.d * 0.5, 4.6);
      P.hall2 = {
        x0,
        x1,
        z0: zb,
        z1: zb + D,
        y0: 0,
        y1: 2.6,
        s: style(r, ['clap', 'mortar', 'board']),
        p: { f: M.WIN_DOUBLE },
        bay: 2,
        roof: roofGable(r, {
          axis: 'x',
          rise: 0.9,
          over: 0.25,
          mat: M.ROOF_TILE,
          hex: K.vary(r, r.pick(TILES)),
          th: 0.14,
        }),
      };
      P.vols.push(P.hall2);
    }
    P.fence = r.pick(['wood', 'stone', 'hedge', 'bamboo', 'block']);
    P.tree = r.pick(['round', 'round', 'round', 'sakura']);
    P.flags = r.i(2, 4);
    P.vs = r.pick([81, 83, 85, 95]);
  },
  (mb, P, lod, b) => {
    const h = P.hall,
      q = P.base,
      cx = P.cx,
      r = sub(P, 'shrine'),
      st = P.step || 0,
      zg = P.Z - Math.max(0.75, st + 0.35),
      white = 0xf6f3ea;
    torii(mb, cx, zg, 1.75, 2.75, P.red ? 0xe05a42 : 0xa58a70, lod);
    K.fenceLot(
      mb,
      b,
      {
        kind: P.fence,
        ...(P.fence === 'hedge' ? { inset: 0.34 } : {}),
        h: P.fence === 'hedge' ? 1.1 : 1.0,
        sides: 'frbl',
        hex: P.fence === 'wood' ? (P.red ? 0xd8705a : 0xa58a70) : undefined,
        gates: P.gates.length ? P.gates : [[cx - 0.8, cx + 0.8]],
      },
      lod,
    );
    const back = q.z0 + P.Z,
      tx = P.hut ? cx + (cx > 0 ? 1 : -1) * 0.0 : cx > 0 ? -P.X + 1.1 : P.X - 1.1;
    if (back > 1.95)
      K.yardTree(
        mb,
        clamp(cx + r.f(-0.4, 0.4), -P.X + 1.5, P.X - 1.5),
        0,
        -P.Z + 1.4,
        r.f(3.2, 4.2),
        { kind: P.tree },
        r,
        lod,
      );
    else {
      r.next();
      K.yardTree(mb, P.hut ? cx - P.m * 1.35 : tx, 0, lerp(q.z1, zg, 0.5), r.f(2.6, 3.4), { kind: P.tree }, r, lod);
    }
    if (P.hall2) {
      const v = P.hall2,
        L = v.x1 - v.x0;
      face(mb, P, v, 'f', lod, {
        doors: [{ x: L / 2, kind: 'lattice', w: 1.7, step: 0.14, lamp: true }],
        n: L > 4 ? 2 : 1,
        ww: [0.7, 1.1],
        foot: ['rest', 'plants', 'broom', 'cat', 'bike'],
        depth: 0.95,
        patch: 0.2,
      });
      for (const s of 'lrb') face(mb, P, v, s, lod, { tag: s, n: 1, skip: 0.4, patch: 0.4 });
      if (!lod) roofLife(mb, v, r, 0.3);
    }
    if (lod) return; // offering place: steps, box, rope with bell, white paper strips, foxes, lanterns
    mb.use(0xcfd5d6, M.STONE);
    mb.cbox(cx, 0, q.z1 + 0.14, 1.1, 0.42, 0.28, 'xXYZ');
    mb.cbox(cx, 0, q.z1 + 0.42, 1.1, 0.21, 0.28, 'xXYZ');
    K.onSide(mb, h, 'f', (L) => {
      K.door(mb, L / 2, h.y0, 0, Math.min(0.9, L - 0.3), h.y1 - h.y0 - 0.32, {
        kind: 'lattice',
        hex: P.red ? 0xf0d9b0 : 0x8f6a4a,
        frame: dark(P.hex, 0.15),
      });
      mb.use(0xe2c27e, M.PLAIN).tube(
        [
          [-0.02, h.y1 - 0.08, 0.2],
          [L / 2, h.y1 - 0.2, 0.22],
          [L + 0.02, h.y1 - 0.08, 0.2],
        ],
        0.05,
        6,
      );
      mb.use(white, M.PLAIN);
      for (let i = 0; i < 4; i++) {
        const x = L * (0.14 + 0.24 * i);
        mb.box(x - 0.045, h.y1 - 0.44, 0.22, x + 0.045, h.y1 - 0.2, 0.235, 'xXyYzZ');
      }
      mb.use(0xa87f58, M.WOOD).box(L / 2 - 0.36, h.y0, 0.3, L / 2 + 0.36, h.y0 + 0.3, 0.52, 'xXYzZ');
    });
    mb.use(P.hex, M.PLAIN);
    for (const s of [-1, 1])
      mb.cbox(cx + s * (h.x1 - h.x0) * 0.5, h.y0, h.z1 + 0.3, 0.08, h.y1 - h.y0 + 0.02, 0.08, 'xXzZ');
    for (const s of [-1, 1]) {
      const x = cx + s * ((q.x1 - q.x0) / 2 + 0.02),
        z = q.z1 + 0.32;
      if (Math.abs(x) < P.X - 0.35) {
        fox(mb, x, 0, z, -s * 0.3);
        if (z + 0.75 < zg - 0.3) stoneLamp(mb, x, 0, z + 0.75, 1.2);
      }
    }
    // paving, flags, water basin, ema board
    const z0 = q.z1 + 0.6,
      z1 = Math.min(zg - 0.2, P.Z - st - 0.15),
      n = Math.floor((z1 - z0) / 0.55);
    mb.use(0xd3d8d8, M.STONE);
    for (let i = 0; i < n; i++)
      mb.cbox(
        cx + (i % 2 ? 0.05 : -0.05),
        0,
        z0 + (i + 0.5) * ((z1 - z0) / n),
        0.95,
        0.04,
        (z1 - z0) / n - 0.08,
        'xXYzZ',
      );
    const run = zg - 0.55 - (q.z1 + 1.55);
    for (let i = 0; i < P.flags; i++)
      for (const s of [-1, 1]) {
        const z = q.z1 + 1.65 + (run * i) / Math.max(1, P.flags - 1),
          x = cx + s * 0.95;
        if (run < 0.5 * P.flags || Math.abs(x) > P.X - 0.35) continue;
        mb.use(0xe9ecec, M.PLAIN).cyl(x, 0, z, 0.018, 2.1, 5);
        const c = P.red ? 0xe05a42 : 0x5f7fb5;
        mb.use(c, M.PLAIN);
        mb.box(
          Math.min(x + s * 0.035, x + s * 0.37),
          0.62,
          z - 0.008,
          Math.max(x + s * 0.035, x + s * 0.37),
          2.05,
          z + 0.008,
          'xXyYzZ',
        );
        mb.use(white, M.PLAIN);
        const a = x + s * 0.2;
        for (const y of [1.65, 1.3, 0.95]) {
          mb.cbox(a, y, z + 0.03, 0.14, 0.16, 0, 'Z');
          mb.cbox(a, y, z - 0.03, 0.14, 0.16, 0, 'z');
        }
      }
    const free = P.hut ? cx + P.m * 1.9 : cx > 0 ? -P.X + 0.45 : P.X - 1.1;
    if (P.hut || b.w > 5.6)
      K.at(mb, free - (P.hut ? 0 : 0), 0, Math.min(zg - 1.4, q.z1 + 1.1), 0, () => {
        mb.use(0xb9c2c8, M.STONE).cbox(0.3, 0, 0, 0.62, 0.5, 0.42, 'xXzZ');
        mb.use(0xc9d2d6, M.STONE).cbox(0.3, 0.5, 0, 0.62, 0, 0.42, 'Y');
        mb.use(0x8fc4e0, M.WATER_STILL).cbox(0.3, 0.525, 0, 0.46, 0, 0.28, 'Y');
        K.beam(mb.use(0xc79a6c, M.PLAIN), [0.05, 0.56, 0.05], [0.5, 0.56, -0.08], 0.03, 0.03);
      });
    if (P.hut)
      K.at(mb, clamp(cx + P.m * 2.2, -P.X + 0.6, P.X - 1.9), 0, P.Z - st - 0.55, PI, () => {
        mb.translate(-1.2, 0, 0);
        mb.use(P.hex, M.WOOD);
        for (const x of [0, 1.2]) mb.cbox(x, 0, 0, 0.08, 1.7, 0.08);
        mb.box(0.04, 0.8, -0.02, 1.16, 0.85, 0.02);
        mb.box(0.04, 1.45, -0.02, 1.16, 1.5, 0.02);
        for (let i = 0; i < 12; i++)
          mb.use(r.pick([0xd9b98c, 0xe6c98a, 0xf0dcc0, 0xc79a6c]), M.WOOD).cbox(
            0.14 + (i % 6) * 0.18,
            i < 6 ? 1.2 : 0.9,
            0.045 + (i % 2) * 0.03,
            0.14,
            0.2,
            0.015,
          );
      });
    cat(mb, cx + 0.72, 0.62, q.z1 - 0.18, r.f(-0.4, 0.4), r);
  },
);

const tenement = T(
  'tenement',
  '补丁公寓楼',
  { zones: { POOR: 0.62, OLDTOWN: 0.03 }, w: [5, 15], d: [8, 24], floors: [3, 5], floorH: 2.6, int: [0, 0.95] },
  (P, r, b) => {
    P.fac = FAR.BALCONY;
    const g = r.f(0.2, 0.42),
      W = Math.min(b.w - 2 * g, 13),
      x0 = -P.X + g + (b.w - 2 * g - W) * r.pick([0, 1]),
      x1 = x0 + W,
      n = (P.n = clamp(Math.round(W / r.f(2.4, 3.1)), 2, 5)),
      D = (P.D = r.f(0.85, 1));
    P.f0 = 2.85;
    P.entry = r.pick([0, n - 1, r.i(0, n - 1)]);
    P.lot = { kind: r.pick(['concrete', 'setts', 'paving']) };
    access(P, b, r.f(0.35, clamp(b.d * 0.09, 0.5, 1.2)), x0 + ((P.entry + 0.5) * W) / n, Math.min(1.7, W / n));
    const s = style(r, ['stain', 'stain', 'mortar', 'block']),
      H = P.f0 + (P.fl - 1) * b.floorH,
      z1 = P.z1 - D,
      z0 = Math.max(-P.Z + r.f(0.35, 1), z1 - r.f(6, 10.5)),
      v = {
        x0,
        x1,
        z0,
        z1,
        y0: 0,
        y1: H,
        s,
        near: 'f',
        p: { f: M.WIN_TONGLAU, b: M.WIN_SMALL },
        bay: W / n,
        fh: b.floorH,
        roof: {
          k: 'flat',
          ph: r.f(0.7, 0.95),
          edge: r.pick(['plain', 'coping', 'plain']),
          hex: K.vary(r, r.pick([0xc3ccd2, 0xb5c0c8, 0x9dbfa2, 0xd3d0c6])),
          cut: [],
        },
      };
    P.vols.push(v);
    const flavour = r.pick([
      ['tin', 'tin', 'board', 'rail', 'cage'],
      ['rail', 'rail', 'cage', 'tin', 'rail'],
      ['cage', 'cage', 'tin', 'rail', 'board'],
      ['board', 'tin', 'glass', 'rail', 'glass'],
    ]);
    P.cells = [];
    for (let j = 1; j < P.fl; j++)
      for (let i = 0; i < n; i++)
        P.cells.push({
          i,
          j,
          t: r.pick(flavour),
          s: style(r, ['tin', 'board', 'mortar', 'tin']),
          ph: r.f(0.92, 1.1),
          seed: r.uint(),
          rail: r.pick(['bars', 'pipe', 'panel', 'wood', 'mesh', 'bars']),
        });
    const nh = b.d > 9 && W > 5 ? r.pick([0, 1, 1, 2]) : r.pick([0, 1]);
    let a = x0 + 0.45;
    for (let i = 0; i < nh; i++) {
      const w = Math.min(r.f(2.3, 3.6), x1 - 0.45 - a);
      if (w < 1.9 || z1 - z0 < 4) break;
      const h = {
        x0: a,
        x1: a + w,
        z0: z0 + 0.45 + i * 0.2,
        z1: z0 + 0.45 + Math.min(r.f(2.4, 3.6), z1 - z0 - 1.6),
        y0: H,
        y1: H + r.f(2, 2.35),
        s: style(r, ['tin', 'board', 'tin']),
        roof: roofLean(r, { rise: 0.35, over: 0.14, high: r.pick(['b', 'f']) }),
      };
      if (r.chance(0.3)) h.tarp = tarpOf(r);
      v.roof.cut.push(h);
      P.vols.push(h);
      a += w + 0.75;
    }
    P.huts = P.vols.slice(1);
    P.col = light(s.hex, 0.35);
    P.far = (mb) =>
      K.onSide(mb, v, 'f', () => {
        let k = 0;
        for (const c of P.cells)
          if (c.t !== 'rail' && c.t !== 'cage' && k++ < 14) {
            const y = P.f0 + (c.j - 1) * b.floorH;
            mb.use(c.t === 'glass' ? 0xb5d8f2 : c.s.hex, M.PLAIN);
            Q(mb, (c.i * W) / n + 0.12, y, ((c.i + 1) * W) / n - 0.12, y + 1.05, 0.34);
          }
      });
  },
  (mb, P, lod, b) => {
    const v = P.vols[0],
      L = v.x1 - v.x0,
      fh = b.floorH,
      n = P.n,
      D = P.D,
      r = sub(P, 'ten'),
      H = v.y1,
      bw = L / n,
      yf = (j) => (j ? P.f0 + (j - 1) * fh : 0),
      th = 0.13;
    K.onSide(mb, v, 'f', () => {
      if (lod) {
        mb.use(v.s.hex).facade(0, 0, L, 0, 0, H, M.WIN_TONGLAU, bw, H / P.fl, v.s.hex);
        for (let j = 1; j <= P.fl; j++)
          loud(mb)
            .use(P.col, M.CONCRETE)
            .box(0, yf(j) - th, 0, L, yf(j), D, 'xXyYZ');
        for (const c of P.cells) {
          if (c.t === 'rail') {
            mb.use(c.s.hex, M.PLAIN).box(
              c.i * bw + 0.15,
              yf(c.j),
              D - 0.1,
              (c.i + 1) * bw - 0.15,
              yf(c.j) + 0.95,
              D - 0.1,
              'zZ',
            );
            continue;
          }
          mb.use(c.t === 'cage' ? 0x9fb0bc : c.s.hex, c.t === 'glass' ? M.GLASS : MAT[c.s.k]).box(
            c.i * bw + 0.15,
            yf(c.j),
            0,
            (c.i + 1) * bw - 0.15,
            yf(c.j) + (c.t === 'cage' ? 1.1 : fh - th),
            D - 0.15,
            'xXYZ',
          );
        }
        return;
      }
      skin(mb, 0, L, 0, H, v.s, 0, r);
      mb.use(P.col, M.CONCRETE);
      for (let j = 1; j <= P.fl; j++) mb.box(0, yf(j) - th, 0, L, yf(j), D, j === P.fl ? 'xXyYZ' : 'xXyYZ');
      for (let i = 0; i <= n; i++) {
        const x = clamp(i * bw, 0.09, L - 0.09);
        mb.use(P.col, M.CONCRETE);
        for (let j = 0; j < P.fl; j++)
          mb.box(
            x - (j ? 0.05 : 0.11),
            yf(j),
            j ? 0 : D - 0.33,
            x + (j ? 0.05 : 0.11),
            yf(j + 1) - th,
            D - (j ? 0.09 : 0.06),
            j ? 'xXZ' : 'xXzZ',
          );
      }
      for (const c of P.cells) {
        const q = new Rng(c.seed),
          a = clamp(c.i * bw, 0.09, L) + 0.05,
          e = clamp((c.i + 1) * bw, 0, L - 0.09) - 0.05,
          w = e - a,
          y = yf(c.j),
          yt = y + fh - th,
          m = (a + e) / 2;
        if (c.t === 'tin' || c.t === 'board' || c.t === 'glass') {
          const Z = D - 0.13,
            k = c.t === 'glass' ? 0.35 : c.ph;
          mb.push().translate(0, y, Z);
          skin(mb, a, e, 0, k, c.t === 'board' ? { ...c.s, k: 'board', hex: q.pick(PAL.board) } : c.s, 0, q);
          mb.pop();
          const nx = Math.max(2, Math.round(w / 0.85));
          if (c.t === 'board' && q.chance(0.5)) {
            mb.push().translate(0, y, Z);
            skin(mb, a, e, k, fh - th, { ...c.s, k: 'board' }, 0, q);
            K.windowGeo(mb, m, k + 0.1, 0, Math.min(1.3, w - 0.5), 0.85, {
              kind: 'sliding',
              hex: P.trim.frame,
              grille: q.chance(0.4) ? P.trim.grille : undefined,
            });
            mb.pop();
          } else K.sash(mb, a, y + k, e, yt, Z, { nx, ny: 1, hex: q.pick([0xf0eee6, 0xc3ccd4, 0xa87f58, 0x8fb0b8]) });
          if (q.chance(0.4)) K.acUnit(mb, a + 0.5, y + 0.12, Z, { hex: 0xe6e0d0 });
          else if (q.chance(0.35)) {
            mb.use(0x9fa8b2, M.PLAIN);
            for (const x of [a + 0.15, e - 0.15])
              mb.box(x - 0.015, yt - 0.35, Z, x + 0.015, yt - 0.32, D + 0.42, 'xXyYZ');
            K.laundry(mb, a + 0.15, e - 0.15, yt - 0.34, D + 0.34, q);
          }
          continue;
        }
        K.windowGeo(mb, lerp(a + 0.85, e - 0.85, q.chance(0.5) ? 0 : 1), y + 0.06, 0, Math.min(1.45, w - 0.4), 1.85, {
          kind: 'sliding',
          hex: P.trim.frame,
          sill: false,
        });
        if (c.t === 'cage') {
          mb.use(q.pick([0x8b99a8, 0xdfe3e5, 0x7fa3bd]), M.PLAIN);
          const nb = Math.max(6, Math.round(w / 0.19));
          for (let i = 1; i < nb; i++)
            mb.cbox(lerp(a, e, i / nb), y + 0.05, D - 0.14, 0.018, fh - th - 0.1, 0.018, 'xXzZ');
          for (const yy of [y + 0.05, y + 0.95, y + 1.7, yt - 0.08])
            mb.box(a, yy, D - 0.165, e, yy + 0.035, D - 0.115, 'yYzZ');
          K.at(mb, a, y, 0.3, 0, () =>
            row(mb, 0, w - 0.1, 0.5, q, ['boxes', 'plants', 'crates', 'vine', 'broom'], { fill: 0.8 }),
          );
          if (q.chance(0.6)) K.laundry(mb, a + 0.1, e - 0.1, y + 2.05, 0.55, q);
        } else {
          K.railing(
            mb,
            [
              [a + 0.03, D - 0.16],
              [e - 0.03, D - 0.16],
            ],
            y,
            {
              kind: c.rail,
              h: 1,
              hex: c.rail === 'wood' ? undefined : q.pick([0x7d8b9c, 0x7fa3bd, 0xb9745e, 0xdfe3e5, 0x8fb0a6]),
            },
          );
          if (q.chance(0.7)) K.laundry(mb, a + 0.12, e - 0.12, y + 2.1, D - 0.36, q);
          if (q.chance(0.65)) plants(mb, a + 0.05, a + w * q.f(0.45, 0.95), y, D - 0.4, q, true);
          if (q.chance(0.35)) K.acUnit(mb, e - 0.5, y, 0.12, { foot: true });
          if (q.chance(0.25)) {
            mb.use(q.pick([0xf4f1ea, 0xd3e6f2, 0xf2dcd0]), M.PLAIN)
              .box(a + 0.2, y + 0.4, D - 0.1, a + 1.15, y + 1.04, D - 0.05, 'xXyYzZ')
              .box(a + 0.2, y + 1.04, D - 0.3, a + 1.15, y + 1.1, D - 0.05, 'xXyYzZ');
          }
        }
      }
      // ground floor: entrance with letter boxes, half open shutters, somebody's kitchen window
      for (let i = 0; i < n; i++) {
        const a = i * bw + 0.2,
          e = (i + 1) * bw - 0.2,
          m = (a + e) / 2,
          w = e - a,
          q = new Rng(hashN(P.seed, i, 31));
        if (i === P.entry) {
          K.door(mb, m + (w > 2 ? 0.35 : 0), 0, 0, 1.1, 2.05, { kind: 'metal', hex: P.trim.door });
          if (w > 2) K.mailboxes(mb, m - 0.75, 1.1, 0, 6, { cols: 3 });
          K.lampWall(mb, m, 2.4, 0, 'tube', { w: 0.7 });
          continue;
        }
        const t = q.next();
        if (t < 0.55) {
          const open = q.chance(0.5) ? q.f(0.4, 0.88) : 0;
          K.rollerDoor(mb, a, e, 0, 0, 2.35, {
            hex: q.pick([0xb9c8c0, 0xd6cdb8, 0x9fb4c4, 0xc3ccd2]),
            open,
            graffiti: !open && q.chance(0.5),
          });
          if (open || q.chance(0.3))
            board(
              mb,
              'h',
              q.pick([16, 12, 14, 43, 48, 11, 26, 107, 127, 115]),
              m,
              2.56,
              D,
              Math.min(w, 1.7),
              0,
              0xe9e2d2,
            );
        } else {
          K.windowGeo(mb, m + (w > 2 ? 0.55 : 0), 1, 0, Math.min(1.1, w - 0.4), 0.95, {
            kind: 'sliding',
            hex: P.trim.frame,
            grille: 0x8b99a8,
          });
          if (w > 2) K.door(mb, a + 0.5, 0, 0, 0.8, 1.98, { kind: 'panel', hex: q.pick(PAINT) });
        }
        K.at(mb, a, 0, 0.36, 0, () =>
          row(mb, 0, w, 0.66, q, ['plants', 'bike', 'crates', 'cat', 'plants', 'vine', 'broom'], { fill: 0.55 }),
        );
      }
    });
    for (const s of 'lr') {
      face(mb, P, v, s, lod, {
        tag: s,
        n: Math.round((v.z1 - v.z0) / 3),
        skip: 0.4,
        ww: [0.5, 0.75],
        wh: [0.5, 0.75],
        sill: 1.2,
        fh,
        hood: 0.2,
        patch: 0.35,
        ac: 0.4,
        board: 0.15,
        foot: undefined,
      });
    }
    const wd = Math.max(2, Math.round(L / 2.4));
    face(mb, P, v, 'b', lod, {
      tag: 'b',
      n: wd,
      ww: [0.6, 1.1],
      fh: H / P.fl,
      from: 0,
      sill: 1.05,
      hood: 0.3,
      patch: 0.4,
      ac: 0.9,
      foot: LOWLIFE,
      depth: v.z0 + P.Z - 0.12,
    });
    leftover(mb, P, sub(P, 'left'), lod);
    for (const h of P.huts) {
      face(mb, P, h, 'f', lod, {
        tag: 'h' + h.x0.toFixed(1),
        doors: [{ x: 0.65, kind: 'metal', w: 0.72, h: 1.8 }],
        n: 1,
        x0: 1.05,
        ww: [0.7, 1],
        wh: [0.6, 0.8],
        sill: 0.95,
        patch: 0.7,
        ac: 0.6,
      });
      face(mb, P, h, 'r', lod, { tag: 'r' + h.x0.toFixed(1), n: 1 });
      if (!lod) roofLife(mb, h, r, 0.7);
    }
    const used = P.huts.map((h) => ({ x0: h.x0 - 0.1, x1: h.x1 + 0.1, z0: h.z0, z1: h.z1 + 0.9 })),
      zz = v.z1 - 0.7;
    if (!lod && L > 4.4 && P.huts.every((h) => h.z1 < zz - 0.9)) {
      washing(mb, v.x0 + 0.8, Math.min(v.x1 - 0.8, v.x0 + 5.4), H, zz, r);
      used.push({ x0: v.x0 + 0.5, x1: Math.min(v.x1, v.x0 + 5.8), z0: zz - 0.4, z1: zz + 0.4 });
    }
    K.roofClutter(
      loud(mb),
      v.x0,
      v.z0,
      v.x1,
      v.z1,
      H,
      r,
      { density: 0.7, house: P.huts.length < 1 && L * (v.z1 - v.z0) > 34, home: true, avoid: used, hex: v.s.hex },
      lod,
    );
  },
);

const TRADE = {
  bikes: [16, 'bike'],
  tyre: [123, 'tyres'],
  motor: [115, 'tyres'],
  wood: [32, 'wood'],
  bamboo: [107, 'wood'],
  radio: [21, 'fridge'],
  cans: [127, 'drum'],
};
const work = T(
  'work',
  '敞门小作坊',
  {
    zones: { POOR: 0.6, INDUSTRIAL: 0.06, OLDTOWN: 0.05 },
    w: [4.4, 13],
    d: [7.5, 20],
    floors: [1, 2],
    floorH: 3,
    int: [0, 0.95],
  },
  (P, r, b) => {
    P.trade = r.pick(Object.keys(TRADE));
    P.fac = FAR.HOUSE;
    P.lot = { kind: r.pick(['concrete', 'concrete', 'setts', 'asphalt']) };
    const g = r.f(0.22, 0.45),
      g2 = r.f(0.22, 0.45),
      W = Math.min(b.w - g - g2, r.f(5.5, 9.5)),
      x0 = -P.X + g + (b.w - g - g2 - W) * r.pick([0, 1]),
      x1 = x0 + W,
      m = (P.m = r.chance(0.5) ? 1 : -1),
      hw = clamp(W * r.f(0.5, 0.66), 2.1, 5),
      hx = m > 0 ? 0.35 : W - 0.35 - hw;
    access(P, b, r.f(1.1, clamp(b.d * 0.26, 1.4, 4)), x0 + hx + hw / 2, Math.min(2.4, hw));
    const D = Math.min(P.z1 + P.Z - 0.35, r.f(5, 9)),
      h = P.fl > 1 ? 5.55 : r.f(3.2, 3.9),
      kind = r.pick(P.fl > 1 ? ['gable', 'lean', 'gable', 'front'] : ['saw', 'barrel', 'gable', 'lean', 'front']),
      hex = K.vary(r, r.pick(ROOFS));
    const v = {
      x0,
      x1,
      z0: P.z1 - D,
      z1: P.z1,
      y0: 0,
      y1: h,
      s: style(r, ['tin', 'tin', 'clap', 'mortar', 'block']),
      p: { f: P.fl > 1 ? M.WIN_DOUBLE : M.WIN_INDUSTRIAL, b: M.WIN_SMALL },
      bay: 2.3,
      fh: h / P.fl,
      hole: { x0: hx, x1: hx + hw, y1: 2.55 },
    };
    v.roof =
      kind === 'saw' && D > 5
        ? { k: 'saw', axis: r.pick(['x', 'x', 'z']), rise: 1.1, n: D > 7 ? 3 : 2, hex }
        : kind === 'barrel'
          ? { k: 'barrel', axis: r.pick(['x', 'z']), rise: 1.1, over: 0.12, hex, mat: M.CORRUGATED }
          : kind === 'gable'
            ? roofGable(r, { axis: r.pick(['x', 'z']), over: 0.18 })
            : roofLean(r, { high: r.pick(['f', 'b']), rise: 0.7, over: 0.18 });
    P.front = kind === 'front' ? r.f(0.8, 1.2) : 0;
    if (P.front) {
      v.roof = roofLean(r, { high: 'f', rise: 0.5, over: 0.16 });
    }
    if (v.roof.k === 'gable' || v.roof.k === 'lean') if (r.chance(0.2)) v.tarp = tarpOf(r);
    P.vols.push(v);
    P.balc = P.fl > 1 && r.chance(0.6) && P.F > 1;
    P.awn = r.chance(0.6);
    const rem = v.z0 + P.Z;
    if (rem > 2.2)
      P.vols.push(
        (P.back = {
          x0: x0 + r.f(0.2, 0.6),
          x1: x0 + W * r.f(0.5, 0.92),
          z0: v.z0 - Math.min(rem - 0.3, r.f(1.6, 3)),
          z1: v.z0,
          y0: 0,
          y1: 2.3,
          s: style(r, ['tin', 'board', 'block']),
          m: { f: -1 },
          roof: roofLean(r, { high: 'f', rise: 0.4, over: 0.14 }),
        }),
      );
  },
  (mb, P, lod) => {
    const v = P.vols[0],
      h = v.hole,
      L = v.x1 - v.x0,
      r = sub(P, 'work'),
      [slot, stock] = TRADE[P.trade],
      hw = h.x1 - h.x0,
      D = Math.min(2.4, v.z1 - v.z0 - 0.6),
      hl = r.pick([0xe9dcc0, 0xd9e2dc, 0xe6d3bc]),
      rest = P.m > 0 ? [h.x1 + 0.12, L] : [0, h.x0 - 0.12],
      rw = rest[1] - rest[0],
      y2 = 3.55,
      front = v.y1 + (P.front ? 0.5 + 0.3 : 0);
    const bal = P.balc ? (L > 5.5 ? (P.m > 0 ? [0.12, (L * 2) / 3] : [L / 3, L - 0.12]) : [0.12, L - 0.12]) : 0;
    face(mb, P, v, 'f', lod, {
      doors:
        rw > 1.3
          ? [
              {
                x: P.m > 0 ? L - 0.7 : 0.7,
                kind: P.trim.kind === 'lattice' ? 'panel' : P.trim.kind,
                w: 0.82,
                step: 0,
                lamp: false,
              },
            ]
          : [],
      used: [[h.x0 - 0.1, 0, h.x1 + 0.1, 3.35], ...(P.fl < 2 ? [[0, 2.6, L, 9]] : [[0, 2.3, L, 3.35]])],
      n: P.fl > 1 ? (L > 5.5 ? 3 : 2) : 1,
      from: P.fl > 1 ? 1 : 9,
      fh: 2.75,
      sill: bal ? 0.95 : 1.05,
      ww: [1, 1.5],
      wh: [1, 1.15],
      even: true,
      skip: 0,
      hood: bal ? 0 : 0.4,
      patch: 0.5,
      plain: !!bal,
      ac: bal ? 0 : 0.8,
      keep: [[h.x0, h.x1]],
      foot: ['plants', 'vine', 'gas', 'cat', stock],
      depth: P.F - 0.3 - (P.step || 0),
    });
    void y2;
    void front;
    K.onSide(mb, v, 'f', () => {
      recess(mb, h, D, hl, 0xb3b0a8);
      const sw = Math.min(hw, 3.4),
        sy = 2.98;
      if (!P.front) board(mb, 'h', slot, (h.x0 + h.x1) / 2, sy - 0.02, 0.0, Math.min(sw, 2.3), lod);
      if (lod) return;
      mb.use(0x8f9aa6, M.METAL_PANEL).box(h.x0 - 0.02, h.y1 - 0.06, 0, h.x1 + 0.02, h.y1 + 0.24, 0.26, 'xXyYZ'); // housing of the shutter
      // inside: bench, tool board, shelf, lamp, the work itself
      const a = h.x0 + 0.15,
        e = h.x1 - 0.15;
      table(mb, (a + e) / 2, 0.02, -D + 0.45, e - a, 0.6, 0.82, 0xb98a5e);
      for (let x = a + 0.15; x < e - 0.2; x += r.f(0.3, 0.6))
        mb.use(r.pick([...BRIGHT, 0x8b99a8, 0xd3dade]), M.PLAIN).cbox(
          x,
          0.84,
          -D + 0.45 + r.f(-0.15, 0.15),
          r.f(0.1, 0.24),
          r.f(0.06, 0.24),
          0.14,
        );
      mb.use(0xc79a6c, M.WOOD);
      Q(mb, a, 1.2, e, 2.05, -D + 0.03);
      for (let i = 0; i < Math.round((e - a) * 4.5); i++) {
        const x = a + 0.12 + (i * (e - a - 0.24)) / Math.max(1, Math.round((e - a) * 4.5) - 1),
          y = 1.3 + (i % 3) * 0.24;
        mb.use(r.pick([0x7f8fa6, 0xe5604a, 0xf2b33c, 0x5b8fd0]), M.PLAIN);
        Q(mb, x - 0.018, y, x + 0.018, y + r.f(0.13, 0.2), -D + 0.055);
      }
      K.lampWall(mb, (a + e) / 2, 2.3, -D, 'tube', { w: Math.min(1.8, e - a - 0.4) });
      if (P.trade === 'bikes')
        for (let i = 0; i < Math.floor((e - a) / 0.75); i++) wheel(mb, a + 0.45 + i * 0.75, 2.12, -0.9, 0.3, 0.04);
      else if (stock === 'wood')
        for (let i = 0; i < 4; i++)
          K.beam(
            mb.use(K.vary(r, r.pick(PAL.board), 0.08), M.WOOD),
            [a + 0.12 + i * 0.14, 0.03, -1.3],
            [a + 0.12 + i * 0.14, 2.3, -1.6],
            0.11,
            0.04,
          );
      else if (stock === 'tyres') for (let i = 0; i < 4; i++) tyre(mb, e - 0.32, 0.02 + i * 0.21, -0.85, 0.3, 0.2);
      else mb.use(0xe9ecec, M.PLAIN).cbox(e - 0.35, 0.02, -0.85, 0.58, 1.35, 0.55, 'xXYzZ');
      if (P.trade === 'motor') K.prop(mb, 'scooter', (a + e) / 2, 0.02, -0.95, PI / 2.4);
    });
    if (P.front) {
      const y1 = v.y1 + P.front,
        z = v.z1 + 0.16;
      if (lod)
        mb.use(v.s.hex, MAT[v.s.k]).box(v.x0 - 0.03, v.y1 - 0.5, v.z1 - 0.05, v.x1 + 0.03, y1, z + 0.2, 'xXyYzZ');
      else {
        K.at(mb, v.x0 - 0.03, 0, z + 0.14, 0, () => {
          mb.push().translate(0, v.y1 - 0.42, 0);
          skin(mb, 0, L + 0.06, 0, P.front + 0.42, v.s, 0, r);
          mb.pop();
          mb.use(dark(v.s.hex, 0.12), MAT[v.s.k]).box(0, v.y1 - 0.42, -0.28, L + 0.06, y1, 0, 'xXyYz');
          board(mb, 'h', slot, L / 2, y1 - 0.62, 0, Math.min(L - 0.6, 3.2), 0);
        });
      }
      if (lod) board(mb, 'h', slot, (v.x0 + v.x1) / 2, y1 - 0.62, z + 0.2, Math.min(L - 0.6, 3.2), 1);
    }
    if (bal)
      K.onSide(mb, v, 'f', () => {
        const y = 3.62;
        loud(mb)
          .use(0x9a7354, M.WOOD)
          .box(bal[0], y - 0.1, 0, bal[1], y, 0.72, 'xXyYZ');
        K.railing(
          mb,
          [
            [bal[0] + 0.05, 0.04],
            [bal[0] + 0.05, 0.66],
            [bal[1] - 0.05, 0.66],
            [bal[1] - 0.05, 0.04],
          ],
          y,
          { kind: r.pick(['wood', 'pipe', 'bars']), h: 0.9 },
          lod,
        );
        if (lod) return;
        for (const x of [bal[0] + 0.15, bal[1] - 0.15])
          K.beam(mb.use(0x94705a, M.WOOD), [x, y - 0.62, 0.02], [x, y - 0.1, 0.62], 0.07, 0.07);
        K.laundry(mb, bal[0] + 0.1, bal[1] - 0.1, Math.min(v.y1 - 0.12, y + 1.75), 0.5, r);
        plants(mb, bal[0] + 0.12, bal[0] + 1.3, y, 0.42, r, true);
      });
    else if (P.awn && P.F > 1.4)
      K.onSide(mb, v, 'f', () =>
        canopy(
          mb,
          h.x0 - 0.1,
          h.x1 + 0.1,
          2.66,
          0.28,
          Math.min(P.F - 0.6 - (P.step || 0), 1.7),
          0.3,
          P.trim.hood,
          {},
          lod,
        ),
      );
    for (const s of 'lr')
      face(mb, P, v, s, lod, {
        tag: s,
        n: 2,
        skip: 0.45,
        fh: v.y1 / P.fl,
        sill: 1.4,
        wh: [0.6, 0.8],
        patch: 0.9,
        foot: ['gas', 'planks', 'drum', 'plants', 'sheets'],
        depth: (s === 'l' ? v.x0 + P.X : P.X - v.x1) - 0.1,
      });
    face(mb, P, v, 'b', lod, {
      tag: 'b',
      n: 2,
      fh: v.y1 / P.fl,
      used: P.back ? [leanRect(v, P.back, 'b')] : [],
      foot: P.back ? undefined : LOWLIFE,
      depth: v.z0 + P.Z - 0.12,
    });
    if (P.back)
      face(mb, P, P.back, 'b', lod, { n: 2, wh: [0.5, 0.65], sill: 1.2, foot: LOWLIFE, depth: P.back.z0 + P.Z - 0.12 });
    if (lod) return;
    leftover(mb, P, sub(P, 'left'), 0);
    // goods before the door, beside the opening
    const dp = P.F - 0.4 - (P.step || 0),
      G = {
        bike: ['bike', 'bike', 'bike', 'tyres'],
        tyres: ['tyres', 'tyres', 'drum', 'cart'],
        wood: ['shelf', 'planks', 'wood', 'sofa'],
        fridge: ['fridge', 'washer', 'fridge', 'shelf'],
        drum: ['drum', 'cart', 'sheets', 'drum'],
      }[stock] || ['crates'];
    if (!P.awn || bal) row2(mb, v.x0 + h.x0 + hw * 0.45, v.x0 + h.x1, v.z1 + 0.32, dp - 0.3, r, G, 0.9);
    if (P.trade === 'motor' && !P.step && P.F > 2.1 && b2(P))
      K.prop(mb, 'scooter', P.m > 0 ? P.X - 0.7 : -P.X + 0.7, 0, P.Z - 1.1, 0.3);
    if (slopes(v).length) roofLife(mb, v, r, 0.8);
    if (P.back) roofLife(mb, P.back, r, 0.8);
    const x = v.x0 + L * 0.8,
      z = v.z0 + 0.8;
    if (slopes(v).length) {
      K.antenna(mb, x, z, roofY(v, x, z) - 0.05, { h: 1.8, yaw: r.f(0, 3) });
      stove2(mb, v.x0 + L * 0.2, z, roofY(v, v.x0 + L * 0.2, z));
    }
  },
);
const b2 = (P) => P.X > 2.8;
const stove2 = (mb, x, z, y) => {
  mb.use(0xa9b4bc, M.METAL_PANEL).cyl(x, y - 0.15, z, 0.09, 1.1, 8, { cap: false });
  mb.use(0x7f8fa6, M.PLAIN).cyl(x, y + 0.93, z, 0.17, 0.13, 8, { r1: 0.03, capBottom: true });
};

export const archetypes = [
  shack,
  stack,
  doya,
  shut,
  hostel,
  pawn,
  tarpHouse,
  yard,
  bar,
  empty,
  kitchen,
  shrine,
  tenement,
  work,
];
archetypes.forEach(fitHouse); // far boxes and the colours of the simpler levels follow the mesh
