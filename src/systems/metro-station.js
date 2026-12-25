// Cut-away models of underground stations. Pure geometry (MeshBuilder), testable in node.
// Local frame of a station: origin on the line axis at rail height, +z along the line, +x left of it, y up; units metres.
// Doll-house principle: enclosing walls and vaults only have their INNER face, so whatever stands between the
// viewer and the inside disappears by back face culling, and the far side stays visible from every direction.
import { MeshBuilder } from '../../core/meshbuilder.js';
import { M } from '../../core/matids.js';
import { Rng, hashStr } from '../../core/rng.js';
import { bar } from '../layers/extras-metro.js';
export const W = 8.7,
  P = 1.1,
  HALL = 6.3,
  HALL_Z = 34,
  TAN = Math.tan(Math.PI / 6),
  GAL = W + 7.8; // GAL: outer wall of the gallery beside a ticket hall
const FLOOR = -0.95,
  CUT = 5.6,
  TOP = 9.7,
  EXIT = 2.6;
/** MeshBuilder whose bars face outwards. */
export class Shell extends MeshBuilder {
  beam(a, b, w, h, ends) {
    bar(this, a, b, w, h, ends);
    return this;
  }
}
const C = {
  wall: 0xf1eee6,
  wall2: 0xe3ebf1,
  cut: 0x55749c,
  floor: 0xd9dce0,
  plat: 0xece8df,
  hall: 0xf0e9dc,
  slab: 0xb9c6d3,
  steel: 0xc6d0d9,
  dark: 0x53657f,
  step: 0xaab6c3,
  glass: 0xb9dcf2,
  yellow: 0xf2c43c,
  white: 0xf8f6f0,
  light: 0xfff4d6,
  wood: 0xc99f6e,
};

class Kit {
  constructor(mb, len) {
    this.mb = mb;
    this.h = len / 2;
  }
  /** Calls f(a, b, first, last) for pieces of at most 8 m, so that long parts can follow a curved line. */
  long(z0, z1, f, step = 8) {
    const n = Math.max(1, Math.ceil((z1 - z0) / step));
    for (let i = 0; i < n; i++) f(z0 + ((z1 - z0) * i) / n, z0 + ((z1 - z0) * (i + 1)) / n, i === 0, i === n - 1);
  }
  bar(x0, y0, z0, x1, y1, z1, faces = 'xXY', ends = 'zZ') {
    this.long(z0, z1, (a, b, f, l) =>
      this.mb.box(
        x0,
        y0,
        a,
        x1,
        y1,
        b,
        faces + (f && ends.includes('z') ? 'z' : '') + (l && ends.includes('Z') ? 'Z' : ''),
      ),
    );
  }
  /** Enclosing wall along z at x = side * w, visible from inside only, with the dark cut edge on top. */
  wall(side, w, y0, y1, z0, z1, hex = C.wall, rim = true) {
    const mb = this.mb,
      x = side * w;
    mb.use(hex, M.TILE_SMALL);
    this.long(z0, z1, (a, b) => mb.box(x, y0, a, x, y1, b, side > 0 ? 'x' : 'X'));
    if (rim) {
      mb.use(C.cut, M.PLAIN);
      this.long(z0, z1, (a, b) => mb.box(x, y1, a, x + side * 0.45, y1, b, 'Y'));
    }
  }
  /** End wall across the line at z, visible from inside (end = 1: wall at +z). */
  end(e, z, x0, x1, y0, y1, hex = C.wall, rim = false) {
    const mb = this.mb;
    mb.use(hex, M.TILE_SMALL).box(x0, y0, z, x1, y1, z, e > 0 ? 'z' : 'Z');
    if (rim) mb.use(C.cut, M.PLAIN).box(x0, y1, z, x1, y1, z + e * 0.45, 'Y');
  }
  /** Coloured line band on the inner side of a wall. */
  band(side, w, y0, y1, z0, z1) {
    const x = side * (w - 0.05);
    this.mb.use(0xffffff, M.PLAIN, 1);
    this.long(z0, z1, (a, b) => this.mb.box(x, y0, a, x, y1, b, side > 0 ? 'x' : 'X'));
  }
  board(side, w, y, z, wid = 6.4, h = 1.6) {
    const x = side * (w - 0.11),
      mb = this.mb,
      a = z - wid / 2,
      b = z + wid / 2;
    mb.use(0xffffff, M.ROADSIGN);
    const uv = [
      [0, 1],
      [1, 1],
      [1, 0],
      [0, 0],
    ];
    if (side > 0) mb.quad([x, y, a], [x, y, b], [x, y + h, b], [x, y + h, a], uv);
    else mb.quad([x, y, b], [x, y, a], [x, y + h, a], [x, y + h, b], uv);
  }
  /** Stairs or escalator between two levels along z. (z0,y0) is the lower end. */
  flight(x0, x1, z0, y0, z1, y1, esc = false) {
    const mb = this.mb,
      n = Math.max(2, Math.round((y1 - y0) / (esc ? 0.2 : 0.165))),
      dz = (z1 - z0) / n,
      dy = (y1 - y0) / n,
      f = 'Y' + (z1 > z0 ? 'z' : 'Z');
    for (let i = 0; i < n; i++) {
      mb.use(esc ? (i & 1 ? 0x8593a5 : 0x8f9db0) : i & 1 ? 0xd6d3cb : 0xdedbd3, M.PLAIN);
      mb.box(x0, y0 + i * dy, z0 + i * dz, x1, y0 + (i + 1) * dy, z0 + (i + 1) * dz, f);
    }
    for (const x of [x0 - 0.12, x1 + 0.12]) {
      mb.use(esc ? C.steel : C.wall2, M.PLAIN).beam([x, y0 + 0.02, z0], [x, y1 + 0.02, z1], 0.2, 0.75);
      mb.use(C.glass, M.GLASS).beam([x, y0 + 0.68, z0], [x, y1 + 0.68, z1], 0.06, 0.56);
      mb.use(esc ? C.dark : 0xffffff, M.PLAIN, esc ? 0 : 1).beam([x, y0 + 1.02, z0], [x, y1 + 1.02, z1], 0.14, 0.11);
    }
  }
  fence(x0, z0, x1, z1, y) {
    const mb = this.mb,
      X = Math.abs(x1 - x0) > Math.abs(z1 - z0);
    mb.use(C.glass, M.GLASS).box(
      x0 - (X ? 0 : 0.03),
      y,
      z0 - (X ? 0.03 : 0),
      x1 + (X ? 0 : 0.03),
      y + 0.95,
      z1 + (X ? 0.03 : 0),
      'xXzZ',
    );
    mb.use(C.steel, M.PLAIN).box(
      x0 - (X ? 0 : 0.06),
      y + 0.95,
      z0 - (X ? 0.06 : 0),
      x1 + (X ? 0 : 0.06),
      y + 1.05,
      z1 + (X ? 0.06 : 0),
      'xXYzZ',
    );
  }
  /** Floor plate with rectangular holes [x0,z0,x1,z1]; top at y, thickness th. */
  plate(x0, z0, x1, z1, y, th, holes, hex, mat = M.PAVING) {
    const xs = [...new Set([x0, x1, ...holes.flatMap((h) => [h[0], h[2]])])].sort((a, b) => a - b),
      zs = [...new Set([z0, z1, ...holes.flatMap((h) => [h[1], h[3]])])].sort((a, b) => a - b);
    const zz = [];
    zs.forEach((z, i) => {
      if (i) {
        const n = Math.ceil((z - zs[i - 1]) / 8);
        for (let k = 1; k < n; k++) zz.push(zs[i - 1] + ((z - zs[i - 1]) * k) / n);
      }
      zz.push(z);
    });
    const full = (i, j) =>
      i >= 0 &&
      j >= 0 &&
      i < xs.length - 1 &&
      j < zz.length - 1 &&
      !holes.some(
        (h) =>
          (xs[i] + xs[i + 1]) / 2 > h[0] &&
          (xs[i] + xs[i + 1]) / 2 < h[2] &&
          (zz[j] + zz[j + 1]) / 2 > h[1] &&
          (zz[j] + zz[j + 1]) / 2 < h[3],
      );
    for (let j = 0; j < zz.length - 1; j++)
      for (let i = 0; i < xs.length - 1; i++) {
        if (!full(i, j)) continue;
        const b = [xs[i], y - th, zz[j], xs[i + 1], y, zz[j + 1]];
        this.mb.use(hex, mat).box(...b, 'Y');
        this.mb.use(C.slab, M.PLAIN).box(...b, 'y');
        this.mb
          .use(C.cut, M.PLAIN)
          .box(
            ...b,
            (full(i - 1, j) ? '' : 'x') +
              (full(i + 1, j) ? '' : 'X') +
              (full(i, j - 1) ? '' : 'z') +
              (full(i, j + 1) ? '' : 'Z'),
          );
      }
  }
  person(x, y, z, r) {
    const mb = this.mb,
      h = r.f(0.92, 1.08),
      top = r.pick([0xe86a5a, 0x4f8fd0, 0xf3c95a, 0x6fb58a, 0xf2f0ea, 0x7a6fb8, 0xf0a0b8, 0x5f6f88]),
      leg = r.pick([0x4d5f7d, 0x6a7890, 0xb99a78, 0x3f5270]);
    mb.push().translate(x, y, z).rotateY(r.f(0, 6.28)).scale(h);
    mb.use(leg).box(-0.17, 0, -0.1, 0.17, 0.8, 0.1, 'xXzZ');
    mb.use(top).box(-0.24, 0.8, -0.13, 0.24, 1.42, 0.13, 'xXyYzZ');
    mb.use(0xf2d2b8).box(-0.1, 1.44, -0.1, 0.1, 1.68, 0.1, 'xXzZ');
    mb.use(r.pick([0x5a4a48, 0x3f4a60, 0x8a6248])).box(-0.12, 1.6, -0.12, 0.12, 1.76, 0.12, 'xXyYzZ');
    mb.pop();
  }
}
/** Platform fittings on one platform between x0 and x1; edges = sides with a track (-1 / 1). */
function platform(k, x0, x1, edges, blocked, r) {
  const mb = k.mb,
    h = k.h,
    free = (z, m = 1) => !blocked.some((b) => z > b[0] - m && z < b[1] + m);
  mb.use(C.plat, M.PAVING);
  k.long(-h, h, (a, b) => mb.box(x0, P, a, x1, P, b, 'Y'));
  mb.use(C.wall2, M.TILE_SMALL);
  for (const e of edges) {
    const x = e < 0 ? x0 : x1;
    k.long(-h, h, (a, b) => mb.box(x, FLOOR, a, x, P, b, e < 0 ? 'x' : 'X'));
  }
  for (const e of edges) {
    const x = e < 0 ? x0 : x1,
      q = (d) => x - e * d;
    mb.use(C.yellow, M.PLAIN);
    k.long(-h, h, (a, b) => mb.box(q(1.15), P + 0.025, a, q(0.8), P + 0.025, b, 'Y'));
    mb.use(0xffffff, M.PLAIN, 1);
    k.long(-h, h, (a, b) => mb.box(q(1.75), P + 0.025, a, q(1.55), P + 0.025, b, 'Y'));
    // half height platform doors: solid white pockets with the line stripe, glass leaves between them
    const n = Math.floor((2 * h - 6) / 5),
      z0 = (-n * 5) / 2;
    for (let i = 0; i < n; i++) {
      const a = z0 + i * 5;
      mb.use(C.white, M.PLAIN).box(q(0.42), P, a, q(0.16), P + 1.32, a + 2.7, 'xXYzZ');
      mb.use(0xffffff, M.PLAIN, 1);
      mb.box(q(0.46), P + 0.86, a + 0.15, q(0.12), P + 1.1, a + 2.55, 'xX');
      mb.use(C.glass, M.GLASS).box(q(0.34), P + 0.05, a + 2.7, q(0.24), P + 1.2, a + 5, 'xXY');
      mb.use(C.steel, M.PLAIN).box(q(0.38), P, a + 3.78, q(0.2), P + 1.24, a + 3.92, 'xXYzZ');
    }
    mb.use(C.light, M.EMISSIVE);
    k.bar(q(1.65), 4.72, -h + 1, q(1.41), 4.84, h - 1, 'xXyY');
    mb.use(C.steel, M.PLAIN);
    for (let z = -h + 5; z < h; z += 12) mb.box(q(1.54), 4.84, z - 0.04, q(1.46), CUT, z + 0.04, 'xXzZ');
  }
  const one = edges.length === 1,
    xb = one ? (edges[0] < 0 ? x1 - 1.05 : x0 + 1.05) : 0;
  for (let z = -h + 9; z < h - 6; z += 13) {
    if (!free(z, 2)) continue;
    const q = r.next(); // benches, machines, information pillars
    if (q < 0.55) {
      mb.use(C.wood, M.WOOD).box(xb - 0.25, P + 0.4, z - 1.2, xb + 0.25, P + 0.48, z + 1.2, 'xXyYzZ');
      mb.use(C.dark)
        .box(xb - 0.16, P, z - 0.95, xb + 0.16, P + 0.4, z - 0.85, 'xXzZ')
        .box(xb - 0.16, P, z + 0.85, xb + 0.16, P + 0.4, z + 0.95, 'xXzZ');
    } else if (q < 0.8) {
      const hx = r.pick([0xe5533d, 0x3b8fd8, 0xf7f3ea, 0x58b089]);
      mb.use(hx, M.PLAIN).box(xb - 0.38, P, z - 0.55, xb + 0.38, P + 1.85, z + 0.55);
      mb.use(0xe8f6ff, M.EMISSIVE).box(xb - 0.42, P + 0.8, z - 0.45, xb + 0.42, P + 1.7, z + 0.45, 'xX');
    } else {
      mb.use(0xffffff, M.PLAIN, 1).box(xb - 0.2, P, z - 0.5, xb + 0.2, P + 2.1, z + 0.5);
      mb.use(C.white, M.PLAIN).box(xb - 0.24, P + 0.5, z - 0.42, xb + 0.24, P + 1.6, z + 0.42, 'xX');
    }
  }
  const nP = Math.round(k.h * 0.42),
    who = [];
  for (let i = 0; i < nP; i++) {
    const z = r.f(-h + 3, h - 3),
      x = r.f(x0 + 0.7 + (edges.includes(-1) ? 0.7 : 0), x1 - 0.7 - (edges.includes(1) ? 0.7 : 0));
    if (free(z) && !who.some((q) => Math.hypot(q[0] - x, q[1] - z) < 0.8)) {
      who.push([x, z]);
      k.person(x, P, z, r);
    }
  }
}
function column(k, x, z, top) {
  const mb = k.mb;
  mb.use(C.white, M.PLAIN).cyl(x, P, z, 0.36, top - P, 12, { cap: false });
  mb.use(0xffffff, M.PLAIN, 1).cyl(x, P + 1.7, z, 0.41, 0.42, 12, { cap: true });
  if (top <= CUT) mb.use(C.cut, M.PLAIN).cyl(x, top, z, 0.36, 0.001, 12, { cap: true });
}
function lift(k, x, z, y0, y1) {
  const mb = k.mb;
  mb.use(C.glass, M.GLASS).box(x - 1.05, y0, z - 1.05, x + 1.05, y1 + 2.7, z + 1.05, 'xXzZ');
  mb.use(C.steel, M.PLAIN);
  for (const a of [-1.08, 1.08])
    for (const b of [-1.08, 1.08]) mb.cbox(x + a, y0, z + b, 0.16, y1 + 2.85 - y0, 0.16, 'xXYzZ');
  mb.use(0xffffff, M.PLAIN, 1).cbox(x, y1 + 2.7, z, 2.05, 0.18, 2.05, 'xXYzZ');
  for (const y of [y0, y1])
    mb.use(C.dark, M.PLAIN).box(x - 1.12, y + 0.1, z - 0.55, x + 1.12, y + 2.15, z + 0.55, 'xX');
}
/** Ticket hall around the exits at x = +-W: gates, machines, booth. y = floor. */
function hallFittings(k, y, z0, z1, gates, r, holes = []) {
  const mb = k.mb;
  for (const g of gates) {
    for (let x = -5.2; x <= 5.21; x += 1.04) {
      mb.use(C.steel, M.PLAIN).box(x - 0.13, y, g - 0.85, x + 0.13, y + 1, g + 0.85);
      mb.use(0xffffff, M.PLAIN, 1).box(x - 0.09, y + 1, g - 0.6, x + 0.09, y + 1.06, g + 0.6);
    }
    for (const s of [-1, 1]) {
      const a = s < 0 ? -W + 0.02 : 5.36,
        b = s < 0 ? -5.36 : W - 0.02;
      k.fence(a, g, b, g, y);
    }
  }
  const zm = (z0 + z1) / 2;
  mb.use(C.white, M.PLAIN).cyl(0, y, zm, 1.5, 1.05, 16);
  mb.use(0xffffff, M.PLAIN, 1).cyl(0, y + 0.5, zm, 1.56, 0.3, 16, { cap: false });
  mb.use(C.white, M.PLAIN).cyl(0, y + 1.05, zm, 0.16, 1.5, 8, { cap: false });
  mb.use(0xffffff, M.PLAIN, 1).cyl(0, y + 2.4, zm, 1.0, 0.35, 16, { capBottom: true });
  for (const s of [-1, 1])
    for (const d of [-1, 1]) {
      const w = W - 0.42;
      for (let i = 0; i < 3; i++) {
        const z = zm + d * (EXIT + 1.4 + i * 1.15);
        if (Math.abs(z - zm) > (z1 - z0) / 2 - 0.6) continue;
        mb.use(0xffffff, M.PLAIN, 1).box(
          s * w,
          y,
          z - 0.5,
          s * (W - 0.02),
          y + 1.95,
          z + 0.5,
          (s > 0 ? 'x' : 'X') + 'YzZ',
        );
        mb.use(0xd8f0ff, M.EMISSIVE).box(
          s * (w - 0.07),
          y + 0.95,
          z - 0.36,
          s * (w - 0.07),
          y + 1.65,
          z + 0.36,
          s > 0 ? 'x' : 'X',
        );
      }
    }
  const who = [];
  for (let i = 0; i < 16; i++) {
    const x = r.f(-W + 1.6, W - 1.6),
      z = r.f(z0 + 0.8, z1 - 0.8);
    if (
      Math.hypot(x, z - zm) > 2 &&
      !who.some((q) => Math.hypot(q[0] - x, q[1] - z) < 0.8) &&
      gates.every((g) => Math.abs(z - g) > 1.3) &&
      !holes.some((h) => x > h[0] - 0.5 && x < h[2] + 0.5 && z > h[1] - 0.6 && z < h[3] + 0.6)
    ) {
      who.push([x, z]);
      k.person(x, y, z, r);
    }
  }
}
function hallWalls(k, y, z0, z1, ex) {
  // side walls with the exit openings at z = ex
  for (const s of [-1, 1]) {
    k.wall(s, W, y, y + 3.4, z0, ex - EXIT);
    k.wall(s, W, y, y + 3.4, ex + EXIT, z1);
    k.wall(s, W, y + 2.8, y + 3.4, ex - EXIT, ex + EXIT);
    k.band(s, W, y + 2.2, y + 2.55, z0, ex - EXIT - 0.3);
    k.band(s, W, y + 2.2, y + 2.55, ex + EXIT + 0.3, z1);
    k.mb
      .use(C.yellow, M.EMISSIVE)
      .box(s * (W - 0.1), y + 2.88, ex - 2.2, s * (W - 0.1), y + 3.3, ex + 2.2, s > 0 ? 'x' : 'X');
  }
}
function vault(k, z0, z1, spring, rise, w = W) {
  // elliptical lining: inner face, plus slim ribs that draw the shape from outside
  const mb = k.mb,
    n = 12,
    pt = (i) => {
      const a = (Math.PI * i) / n;
      return [Math.cos(a) * w, spring + Math.sin(a) * rise];
    };
  for (let i = 0; i < n; i++) {
    const a = pt(i),
      b = pt(i + 1);
    mb.use(i % 2 ? 0xe9eef2 : 0xf3f1ea, M.TILE_SMALL);
    k.long(z0, z1, (p, q) => mb.quad([a[0], a[1], p], [a[0], a[1], q], [b[0], b[1], q], [b[0], b[1], p]));
  }
  for (let z = z0; z <= z1 + 0.01; z += (z1 - z0) / Math.max(1, Math.round((z1 - z0) / 13)))
    for (let i = 0; i < n; i++) {
      const a = pt(i),
        b = pt(i + 1),
        o = 0.16;
      mb.use(i === 0 || i === n - 1 ? 0xffffff : C.steel, M.PLAIN, i === 0 || i === n - 1 ? 1 : 0);
      const f = (p) => {
        const nx = p[0] / w,
          ny = (p[1] - spring) / rise;
        return [p[0] + nx * o, p[1] + ny * o, z];
      };
      mb.beam(f(a), f(b), i === 0 || i === n - 1 ? 0.42 : 0.34, 0.22, false);
    }
  for (const s of [-1, 1])
    (mb.use(C.cut, M.PLAIN), k.long(z0, z1, (a, b) => mb.box(s * w, spring, a, s * (w + 0.4), spring, b, 'Y')));
}
/**
 * Builds a station. o: { type: 'side'|'island'|'deep'|'lower', len, depth, id, shafts: [[z0, dir, rise]...] (transfer escalators) }
 * Returns { mb, exits: [[x,y,z]...], hall: y of the ticket hall or null, hallZ: [z0,z1] }.
 */
export function buildStation(o) {
  const mb = new Shell(32768),
    k = new Kit(mb, o.len),
    h = k.h,
    r = new Rng(hashStr('station' + o.id)),
    side = o.type === 'side',
    deep = o.type === 'deep',
    lower = o.type === 'lower',
    shafts = o.shafts || [];
  mb.use(C.floor, M.CONCRETE);
  k.long(-h, h, (a, b) => mb.box(-W, FLOOR, a, W, FLOOR, b, 'Y'));
  const spring = 1.9,
    lowTop = lower || deep ? spring : CUT;
  for (const s of [-1, 1]) k.wall(s, W, FLOOR, lowTop, -h, h, C.wall, !(lower || deep));
  const plats = side
      ? [
          [-W, -3.5, [1]],
          [3.5, W, [-1]],
        ]
      : [[-4.75, 4.75, [-1, 1]]],
    stairs = [],
    blocked = [];
  let exits = [],
    hall = null,
    hallZ = null;
  if (!lower && !deep) {
    // shallow box: ticket hall as a mezzanine over the middle, stairs and escalators down to the platforms
    hall = HALL;
    hallZ = [-HALL_Z, HALL_Z];
    exits = [
      [-W, HALL, 0],
      [W, HALL, 0],
    ];
    const run = (HALL - P) / TAN,
      a = 14,
      b = a + run,
      hz = Math.min(HALL_Z, h - 2),
      holes = [];
    for (const cx of side ? [-6.15, 6.15] : [0])
      for (const d of [-1, 1]) {
        const w = side ? 1.75 : 2.3;
        holes.push([cx - w, d > 0 ? a : -b, cx + w, d > 0 ? b : -a]);
        stairs.push([cx, d * b, d * a, w]);
        k.fence(cx - w - 0.05, d > 0 ? a : -b, cx - w - 0.05, d > 0 ? b : -a, HALL + 0.0);
        k.fence(cx + w + 0.05, d > 0 ? a : -b, cx + w + 0.05, d > 0 ? b : -a, HALL);
        k.fence(cx - w, d * (b + 0.1), cx + w, d * (b + 0.1), HALL);
      }
    blocked.push([a, b + 1.5], [-b - 1.5, -a]);
    const lx = side ? 6.6 : 0,
      lz = hz - 3.4;
    for (const x of side ? [-lx, lx] : [0]) {
      lift(k, x, lz, P, HALL);
      holes.push([x - 1.05, lz - 1.05, x + 1.05, lz + 1.05]);
    }
    blocked.push([lz - 2, lz + 2]);
    k.plate(-W, -hz, W, hz, HALL, 0.55, holes, C.hall);
    for (const [cx, z0, z1, w] of stairs) {
      const m = 0.35;
      k.flight(cx - w + 0.25, cx - m / 2 - 0.2, z0, P, z1, HALL, true);
      k.flight(cx + m / 2 + 0.2, cx + w - 0.25, z0, P, z1, HALL, side ? true : r.chance(0.5));
    }
    hallWalls(k, HALL, -hz, hz, 0);
    for (const e of [-1, 1]) {
      k.end(e, e * hz, -W, W, HALL, HALL + 3.4, C.wall2, true);
      mb.use(0xffffff, M.PLAIN, 1).box(
        -W + 0.2,
        HALL + 2.2,
        e * (hz - 0.05),
        W - 0.2,
        HALL + 2.55,
        e * (hz - 0.05),
        e > 0 ? 'z' : 'Z',
      );
    }
    hallFittings(k, HALL, -hz, hz, [-10.5, 10.5], r, holes);
    mb.use(C.light, M.EMISSIVE);
    for (const x of [-4.4, 4.4]) k.bar(x - 0.12, HALL + 3.1, -hz + 1.5, x + 0.12, HALL + 3.2, hz - 1.5, 'xXyY');
    mb.use(C.white, M.PLAIN);
    for (const x of [-4.4, 4.4])
      for (const z of [-hz + 3, -5.5, 5.5, hz - 3]) mb.cbox(x, HALL, z, 0.5, 3.1, 0.5, 'xXzZ');
    for (let z = -h + 6; z <= h - 5; z += 12) {
      if (Math.abs(z) > b + 1 || Math.abs(z) < a - 1)
        for (const x of side ? [-5.3, 5.3] : [-2.9, 2.9]) column(k, x, z, Math.abs(z) < hz ? HALL - 0.55 : CUT);
    }
  } else {
    vault(k, -h, h, spring, 5.4);
    blocked.push(...shafts.map(([z0, d]) => [Math.min(z0, z0 + d * 12) - 1, Math.max(z0, z0 + d * 12) + 1]));
    if (deep) {
      // long escalators from the end of the platform up to a ticket hall close to the street
      const y1 = Math.max(P + 9, o.depth - 7.2),
        z0 = h - 36,
        z1 = z0 + (y1 - P) / TAN;
      blocked.push([z0 - 2, h]);
      for (const x of [-2.35, 0, 2.35]) k.flight(x - 0.62, x + 0.62, z0, P, z1, y1, true);
      const e = (t) => [0, P + (y1 - P) * t, z0 + (z1 - z0) * t],
        nn = Math.round((z1 - z0) / 6);
      for (let i = 1; i < nn; i++) {
        const c = e(i / nn);
        mb.use(C.light, M.EMISSIVE);
        for (const x of [-1.18, 1.18]) mb.sphere(x, c[1] + 2.05, c[2], 0.2, 8, 6);
        mb.use(C.steel, M.PLAIN);
        for (const x of [-1.18, 1.18]) mb.cyl(x, c[1] + 0.6, c[2], 0.05, 1.3, 6, { cap: false });
      }
      const seg = 9,
        R = 3.9,
        q = (i, c) => {
          const a = (Math.PI * i) / seg;
          return [Math.cos(a) * R, c[1] + 0.4 + Math.sin(a) * R * 0.95, c[2]];
        };
      for (let i = 0; i < seg; i++) {
        mb.use(i % 2 ? 0xe9eef2 : 0xf3f1ea, M.TILE_SMALL);
        for (let j = Math.ceil(nn * 0.28); j < nn; j++) {
          const A = e(j / nn),
            B = e((j + 1) / nn);
          mb.quad(q(i, A), q(i, B), q(i + 1, B), q(i + 1, A));
        }
      }
      for (let j = Math.ceil(nn * 0.28); j <= nn; j += 2)
        for (let i = 0; i < seg; i++) {
          const c = e(j / nn);
          mb.use(0xffffff, M.PLAIN, j % 4 === 0 ? 1 : 0).beam(
            q(i, c).map((v, a) => (a < 2 ? v * 1 + (a ? 0.15 : 0) : v)),
            q(i + 1, c).map((v, a) => (a < 2 ? v + (a ? 0.15 : 0) : v)),
            0.25,
            0.22,
            false,
          );
        }
      hall = y1;
      hallZ = [z1, z1 + 30];
      const ex = z1 + 17;
      exits = [
        [-W, y1, ex],
        [W, y1, ex],
      ];
      k.plate(-W, z1, W, z1 + 30, y1, 0.55, [], C.hall);
      hallWalls(k, y1, z1, z1 + 30, ex);
      for (const s of [-1, 1]) k.end(-1, z1, s < 0 ? -W : 3.95, s < 0 ? -3.95 : W, y1, y1 + 3.4, C.wall2, true);
      k.end(1, z1 + 30, -W, W, y1, y1 + 3.4, C.wall2, true);
      hallFittings(k, y1, z1 + 9, z1 + 25, [z1 + 8], r);
      mb.use(C.light, M.EMISSIVE);
      for (const x of [-4.4, 4.4]) k.bar(x - 0.12, y1 + 3.1, z1 + 2, x + 0.12, y1 + 3.2, z1 + 28, 'xXyY');
      lift(k, -3.1, -h + 12, P, P + 3.2);
    }
    for (const [z0, d, rise] of shafts) {
      const z1 = z0 + (d * rise) / TAN;
      for (const x of [-1.0, 1.0]) k.flight(x - 0.6, x + 0.6, z0, P, z1, P + rise, true);
      mb.use(C.light, M.EMISSIVE);
      for (let t = 0.15; t < 0.95; t += 0.14) mb.sphere(0, P + rise * t + 2.1, z0 + (z1 - z0) * t, 0.17, 8, 6);
    }
    for (let z = -h + 6; z <= h - 5; z += 12)
      if (!blocked.some((b) => z > b[0] - 1 && z < b[1] + 1)) for (const x of [-2.9, 2.9]) column(k, x, z, 5.2);
  }
  plats.forEach(([a, b, e]) => platform(k, a, b, e, blocked, r));
  // track walls: line band and name boards
  for (const s of [-1, 1]) {
    const y = lower || deep ? 0.55 : 3.5;
    if (lower || deep) k.band(s, W, y, y + 0.7, -h + 0.5, h - 0.5);
    else k.band(s, W, 3.55, 4.05, -h + 0.5, h - 0.5);
  }
  if (!(lower || deep))
    for (let z = -h + 18; z <= h - 14; z += (2 * h - 36) / 3)
      for (const s of [-1, 1]) k.board(s, W, side ? 1.95 : 1.75, z, 6.2, 1.55);
  for (const e of [-1, 1]) {
    // ends: solid above the platforms, open where the tracks leave
    const z = e * h,
      top = lower || deep ? spring : CUT;
    for (const [a, b] of plats) k.end(e, z, a, b, P, top, C.wall2, !(lower || deep));
    if (!(lower || deep)) {
      const gaps = side
        ? [[-3.5, 3.5]]
        : [
            [-W, -4.75],
            [4.75, W],
          ];
      for (const [a, b] of gaps) k.end(e, z, a, b, 4.5, top, C.wall2, true);
    }
    for (const [a, b] of plats) mb.use(C.wall2, M.TILE_SMALL).box(a, FLOOR, z, b, P, z, e > 0 ? 'Z' : 'z');
  }
  return { mb, exits, hall, hallZ };
}
/**
 * Gallery beside a ticket hall, in the station frame: a short link from the hall exit at z = zE and a corridor along the station from z0 to z1.
 * s: side (+-1), y: floor, gaps: [[z, half width]] openings in the outer wall where branch corridors leave.
 */
export function buildGallery({ s, y, zE, z0, z1, gaps }) {
  const mb = new Shell(4096),
    k = new Kit(mb, 0),
    xi = GAL - 4.6,
    h = 2.9,
    flat = (a, b, p, q) => {
      const x0 = Math.min(s * a, s * b),
        x1 = Math.max(s * a, s * b);
      mb.use(C.hall, M.PAVING);
      k.long(p, q, (u, v) => mb.box(x0, y, u, x1, y, v, 'Y'));
      return [x0, x1];
    };
  const [l0, l1] = flat(W, xi, zE - EXIT, zE + EXIT);
  for (const e of [-1, 1]) k.end(e, zE + e * EXIT, l0, l1, y, y + h, C.wall, true);
  const [g0, g1] = flat(xi, GAL, z0, z1);
  const run = (side, w, cuts) => {
    let a = z0;
    for (const [z, r] of [...cuts].sort((p, q) => p[0] - q[0]).concat([[z1 + 1, 1]])) {
      const b = Math.min(z1, z - r);
      if (b - a > 0.05) {
        k.wall(side, w, y, y + h, a, b);
        if (b - a > 0.8) k.band(side, w, y + 1.9, y + 2.2, a + 0.2, b - 0.2);
      }
      a = Math.max(a, z + r);
    }
  };
  run(-s, -xi, [[zE, EXIT]]);
  run(s, GAL, gaps);
  for (const [e, z] of [
    [-1, z0],
    [1, z1],
  ])
    k.end(e, z, g0, g1, y, y + h, C.wall2, true);
  mb.use(C.light, M.EMISSIVE);
  const xm = s * (GAL - 2.3);
  k.bar(xm - 0.1, y + 2.75, z0 + 1, xm + 0.1, y + 2.85, z1 - 1, 'xXyY');
  const r = new Rng(hashStr(`gallery${s}${z0.toFixed(1)}${z1.toFixed(1)}`));
  for (let z = z0 + 2; z < z1 - 1; z += r.f(5, 16)) k.person(xm + r.f(-1.6, 1.6), y, z, r);
  return mb;
}
/**
 * Underground corridor through world points [x,y,z] (relative to the builder); pieces with a height difference become escalators.
 * At a corner the level piece runs on by half a width, its wall opens towards the turn and the next piece starts outside of it.
 */
export function buildPassage(mb, pts, { w = 5, band = 1 } = {}) {
  const k = new Kit(mb, 0);
  let from = pts[0];
  pts.forEach((b, i) => {
    if (!i) return;
    const a = from,
      dx = b[0] - a[0],
      dz = b[2] - a[2],
      L = Math.hypot(dx, dz),
      dy = b[1] - a[1];
    from = b;
    if (L < 0.6) return;
    const c = pts[i + 1];
    let turn = 0;
    if (c && Math.abs(dy) <= 0.6) {
      const nx = c[0] - b[0],
        nz = c[2] - b[2],
        n = Math.hypot(nx, nz) || 1,
        q = (nx * dz - nz * dx) / (n * L);
      if (Math.abs(q) > 0.5 && n > w) {
        turn = Math.sign(q);
        from = [b[0] + (nx / n) * (w / 2), b[1], b[2] + (nz / n) * (w / 2)];
      }
    }
    mb.push()
      .translate(a[0], a[1] - 0.02 * (i % 3), a[2])
      .rotateY(Math.atan2(dx, dz));
    const hw = w / 2;
    if (Math.abs(dy) > 0.6) {
      const f = (x0, x1, e) => (dy > 0 ? k.flight(x0, x1, 0, 0, L, dy, e) : k.flight(x0, x1, L, dy, 0, 0, e));
      f(-hw + 0.35, -0.3, true);
      f(0.3, hw - 0.35, w < 4.5);
      const n = Math.ceil(L / 7),
        y = (t) => dy * t;
      for (let j = 0; j < n; j++)
        for (const s of [-1, 1]) {
          const z0 = (L * j) / n,
            z1 = (L * (j + 1)) / n,
            x = s * hw,
            A = [x, y(j / n) - 0.3, z0],
            B = [x, y((j + 1) / n) - 0.3, z1],
            up = 3.1;
          mb.use(C.wall, M.TILE_SMALL);
          const q = [A, B, [x, B[1] + up, z1], [x, A[1] + up, z0]];
          if (s > 0) mb.quad(...q);
          else mb.quad(q[1], q[0], q[3], q[2]);
          mb.use(C.cut).beam([x + s * 0.15, A[1] + up, z0], [x + s * 0.15, B[1] + up, z1], 0.24, 0.12, false);
        }
    } else {
      mb.use(C.hall, M.PAVING);
      const E = turn ? L + hw + 0.04 : L;
      k.long(0, E, (p, q) => mb.box(-hw, 0, p, hw, 0, q, 'Y'));
      for (const s of [-1, 1]) {
        const e = s === turn ? L - hw : E;
        if (e < 0.2) continue;
        k.wall(s, hw, 0, 2.9, 0, e);
        if (band && e > 1) k.band(s, hw, 1.9, 2.2, 0.3, e - 0.3);
      }
      if (turn) k.end(1, E, -hw, hw, 0, 2.9, C.wall2, true);
      mb.use(C.light, M.EMISSIVE);
      if (L > 4) k.bar(-0.1, 2.75, 1, 0.1, 2.85, L - 1, 'xXyY');
      if (L > 70)
        for (const x of [-1.1, 1.1]) {
          mb.use(0x7f8da0, M.PLAIN);
          k.bar(x - 0.55, 0, 8, x + 0.55, 0.08, L - 8, 'Y');
          mb.use(C.steel, M.PLAIN);
          for (const e of [-0.65, 0.65]) k.bar(x + e - 0.08, 0, 8, x + e + 0.08, 0.95, L - 8, 'xXY');
        }
    }
    mb.pop();
  });
}
/** Metro car, 19.2 m, origin on the rails at its centre. White surfaces with p0 = 1 take the line colour. lod 1: one box. */
export function buildCar(lod = 0, head = 0) {
  const mb = new Shell(1024),
    L = 9.55,
    w = 1.38;
  if (lod) {
    mb.use(0xf4f6f7).box(-w, 0.35, -L, w, 3.55, L, 'xXYzZ');
    mb.use(0xffffff, 0, 1)
      .box(-w - 0.04, 0.9, -L, w + 0.04, 1.7, L, 'xX')
      .box(-w * 0.6, 3.6, -L * 0.96, w * 0.6, 3.6, L * 0.96, 'Y');
    return mb;
  }
  mb.use(0x5b6b82).box(-1.15, 0.25, -L + 0.6, 1.15, 0.95, L - 0.6, 'xXzZ');
  mb.use(0xf3f5f7).box(-w, 0.95, -L, w, 3.3, L, 'xXzZ');
  mb.use(0xdfe6ec).beam([0, 3.42, -L], [0, 3.42, L], w * 2 - 0.3, 0.24);
  mb.use(0xdfe6ec);
  for (const s of [-1, 1])
    mb.quad(
      ...(s > 0
        ? [
            [w, 3.3, L],
            [w, 3.3, -L],
            [w - 0.15, 3.54, -L],
            [w - 0.15, 3.54, L],
          ]
        : [
            [-w, 3.3, -L],
            [-w, 3.3, L],
            [-w + 0.15, 3.54, L],
            [-w + 0.15, 3.54, -L],
          ]),
    );
  mb.use(0xffffff, 0, 1)
    .box(-w - 0.03, 1.05, -L + 0.05, w + 0.03, 1.55, L - 0.05, 'xX')
    .box(-w - 0.03, 2.98, -L + 0.05, w + 0.03, 3.16, L - 0.05, 'xX');
  mb.use(0xffffff, 0, 1).box(-0.7, 3.62, -5, 0.7, 3.62, 5, 'Y');
  for (let i = 0; i < 4; i++) {
    const z = -7.2 + i * 4.8;
    mb.use(0xe3e9ee).box(-w - 0.06, 1.0, z - 0.68, w + 0.06, 2.92, z + 0.68, 'xX');
    mb.use(0x9cc9ea, M.GLASS).box(-w - 0.09, 1.9, z - 0.52, w + 0.09, 2.75, z + 0.52, 'xX');
    if (i < 3) mb.use(0x8fc2e8, M.GLASS).box(-w - 0.05, 1.85, z + 1.0, w + 0.05, 2.8, z + 3.8, 'xX');
  }
  if (head) {
    const e = head,
      f = e > 0 ? 'Z' : 'z';
    mb.use(0x48617f, M.GLASS).box(-1.1, 1.95, e * (L + 0.04), 1.1, 3.05, e * (L + 0.04), f);
    mb.use(0xffffff, 0, 1).box(-1.36, 1.05, e * (L + 0.05), 1.36, 1.55, e * (L + 0.05), f);
    mb.use(0xfff6d8, M.EMISSIVE)
      .box(-1.1, 1.65, e * (L + 0.06), -0.75, 1.82, e * (L + 0.06), f)
      .box(0.75, 1.65, e * (L + 0.06), 1.1, 1.82, e * (L + 0.06), f);
  }
  return mb;
}
/** The open doorways of one side (local +x) of a car: warm light inside, the leaves slid apart; open 0..1. */
export function buildDoors(open = 1) {
  const mb = new Shell(256),
    w = 1.38,
    h = 0.62 * open;
  for (let i = 0; i < 4; i++) {
    const z = -7.2 + i * 4.8;
    mb.use(0xffe9b4, M.EMISSIVE).box(w, 1.0, z - h, w + 0.14, 2.86, z + h, 'X');
    mb.use(0xffffff, 0, 1);
    for (const s of [-1, 1]) mb.box(w, 1.0, z + s * (h + 0.3) - 0.3, w + 0.2, 2.86, z + s * (h + 0.3) + 0.3, 'XYyzZ');
  }
  return mb;
}
/** Moves a finished mesh from the station frame onto the (curved) line. y stays relative to y0; coordinates relative to (ox, 0, oz). */
export function bend(m, line, s0, y0, ox, oz) {
  const o = {},
    p = m.pos,
    n = m.nor;
  let x0 = 1e9,
    z0 = 1e9,
    x1 = -1e9,
    z1 = -1e9,
    a = 1e9,
    b = -1e9;
  for (let i = 0, k = 0; i < p.length; i += 3, k += 4) {
    line.at(s0 + p[i + 2], o);
    const x = p[i],
      u = n[k],
      v = n[k + 2],
      X = o.x + o.dz * x - ox,
      Z = o.z - o.dx * x - oz,
      Y = p[i + 1] + y0;
    p[i] = X;
    p[i + 1] = Y;
    p[i + 2] = Z;
    n[k] = Math.round(u * o.dz + v * o.dx);
    n[k + 2] = Math.round(-u * o.dx + v * o.dz);
    if (X < x0) x0 = X;
    if (X > x1) x1 = X;
    if (Z < z0) z0 = Z;
    if (Z > z1) z1 = Z;
    if (Y < a) a = Y;
    if (Y > b) b = Y;
  }
  m.box = [x0, a, z0, x1, b, z1];
  return m;
}
/** World position of a point of the station frame. */
export function place(line, s0, y0, q) {
  const o = line.at(s0 + q[2], {});
  return [o.x + o.dz * q[0], y0 + q[1], o.z - o.dx * q[0]];
}
/** Escalators from a lower platform to the hall above: finds start and direction that stay clear of every box in between. */
export function transferShafts(q, above, hallY) {
  const out = [],
    rise = hallY - q.y - P;
  if (!(rise > 2)) return out;
  const run = rise / TAN;
  for (const d of [-1, 1])
    for (const free of [GAL + 2.5, 0]) {
      if (out.some((o) => o[1] === d)) break;
      for (let z0 = 6; z0 <= q.len / 2 - 22; z0 += 4) {
        let ok = true;
        /* first choice: arrive outside the gallery */ for (let t = 0; t <= 1.001 && ok; t += 0.05) {
          const w = place(q.line, q.s, q.y, [0, P + rise * t, d * (z0 + run * t)]);
          for (const u of above) {
            const dx = w[0] - u.x,
              dz = w[2] - u.z,
              sn = Math.sin(u.yaw),
              cs = Math.cos(u.yaw),
              al = dx * sn + dz * cs,
              la = dx * cs - dz * sn,
              y = w[1] - u.y;
            if (
              (y > -4.2 &&
                y < (Math.abs(al) < HALL_Z ? 10 : 6) &&
                Math.abs(la) < W + 3 &&
                Math.abs(al) < u.len / 2 + 3) ||
              (t > 0.7 && Math.abs(la) < free && Math.abs(al) < u.len / 2)
            ) {
              ok = false;
              break;
            }
          }
        }
        if (ok) {
          out.push([d * z0, d, rise]);
          break;
        }
      }
    }
  return out;
}
