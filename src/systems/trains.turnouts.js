// Crossovers at the terminals: the rails on which turning trains change to the other track. The rail layer draws the plain tracks,
// this file adds the connection exactly where core/railops.js sends the trains (crossovers(op)).
//   turnout(op, x) -> MeshBuilder, origin at turnoutOrigin(op, x)
// Nothing lies on the existing track: the connecting rails are DEEP metres lower than the running rails they cross, timbers and slabs
// only fill the space between the sleepers (slabs) of the two tracks and keep a joint to them.
import { MeshBuilder } from '../../core/meshbuilder.js';
import { M } from '../../core/matids.js';
import { kindOf } from '../layers/rail-geom.js';
import { railLift } from '../../core/railops.js';

const HEAD = 0.045,
  DEEP = 0.016,
  SLEEPER = 1.0,
  SLAB = 1.22; // half rail head; half length of the sleepers and half width of the slabs in rail-track.js
const COL = {
  steel: 0xdfe6ec,
  rust: 0xa58a78,
  sleeper: 0xd6d6d2,
  slab: 0xe2e6e8,
  beam: 0xe6eaec,
  paving: 0xcfc9c0,
  box: 0x8d9aa6,
  lamp: 0xf2c33c,
};
const smooth = (t) => {
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  return t * t * (3 - 2 * t);
};

export function turnoutOrigin(op, x) {
  const o = [0, 0, 0];
  op.path.at((x.s0 + x.s1) / 2, 0, o);
  return o;
}
/** x: one entry of crossovers(op). */
export function turnout(op, x) {
  const { path, kind, tracks } = op,
    k = kindOf(kind);
  const mb = new MeshBuilder(4096),
    O = turnoutOrigin(op, x),
    p = [0, 0, 0],
    L = x.s1 - x.s0,
    g = k.g / 2,
    slab = kind === 'hsr',
    bed = slab ? -0.19 : -0.145;
  const A = (s) => tracks[x.from].off(s),
    B = (s) => tracks[x.to].off(s),
    D = (s) => A(s) + (B(s) - A(s)) * smooth((s - x.s0) / L),
    pt = (s, d, y) => {
      path.at(s, d, p);
      return [p[0] - O[0], p[1] + y - O[1], p[2] - O[2]];
    };
  /** Sweeps faces [[d0, y0, d1, y1], ...] (seen from above or outside when the line runs towards +s) from a to b. */
  const sweep = (a, b, off, faces, step = 1.5) => {
    const n = Math.max(1, Math.ceil((b - a) / step));
    for (let i = 0; i < n; i++) {
      const s = a + ((b - a) * i) / n,
        t = a + ((b - a) * (i + 1)) / n,
        u = off(s),
        v = off(t);
      for (const [d0, y0, d1, y1] of faces)
        mb.quad(pt(s, u + d0, y0), pt(t, v + d0, y0), pt(t, v + d1, y1), pt(s, u + d1, y1));
    }
  };
  /** Arc position where the connection has moved r metres away from the track it leaves (end = 0) or joins (end = 1). */
  const clear = (end, r) => {
    let s = end ? x.s1 : x.s0;
    const f = end ? B : A,
      e = end ? -0.25 : 0.25;
    while (Math.abs(D(s) - f(s)) < r && s > x.s0 - 1 && s < x.s1 + 1) s += e;
    return s;
  };
  if (kind === 'monorail') {
    // beam switch: a curved beam between the two straight ones
    const a = clear(0, 0.1),
      b = clear(1, 0.1);
    mb.use(COL.beam, M.CONCRETE);
    sweep(
      a,
      b,
      D,
      [
        [-0.42, -1.4, -0.42, -DEEP],
        [-0.42, -DEEP, 0.42, -DEEP],
        [0.42, -DEEP, 0.42, -1.4],
        [0.42, -1.4, -0.42, -1.4],
      ],
      2.5,
    );
    return mb;
  }
  if (kind === 'tram') {
    // rails flush in the paving: a strip between the two paved tracks, rails with gaps where they cross the running rails
    const mid = (s) => (A(s) + B(s)) / 2,
      h = Math.abs(A(x.s0) - B(x.s0)) / 2 - 1.15,
      Y = (s, y) => railLift(op, s) + y,
      strip = (s, t, off, faces) => {
        for (const [d0, y0, d1, y1] of faces)
          mb.quad(
            pt(s, off(s) + d0, Y(s, y0)),
            pt(t, off(t) + d0, Y(t, y0)),
            pt(t, off(t) + d1, Y(t, y1)),
            pt(s, off(s) + d1, Y(s, y1)),
          );
      };
    const free = (s, d) => [A(s), B(s)].every((t) => [g, -g].every((r) => Math.abs(d - t - r) > 0.15));
    if (h > 0.1) {
      mb.use(COL.paving, M.PAVING);
      for (let s = x.s0; s < x.s1 - 1; s += 2) strip(s, Math.min(x.s1, s + 2), mid, [[-h, -0.02, h, -0.02]]);
    }
    for (const r of [g, -g])
      for (let s = x.s0; s < x.s1; s += 0.25) {
        if (!free(s, D(s) + r) || !free(s + 0.25, D(s + 0.25) + r)) continue;
        mb.use(COL.steel, M.PLAIN);
        strip(s, s + 0.25, D, [[r - 0.04, 0, r + 0.04, 0]]);
      }
    return mb;
  }
  const a = clear(0, 0.05),
    b = clear(1, 0.05);
  for (const r of [g, -g]) {
    mb.use(COL.steel, M.PLAIN);
    sweep(a, b, D, [[r - HEAD, -DEEP, r + HEAD, -DEEP]]);
    mb.use(COL.rust, M.PLAIN);
    sweep(a, b, D, [
      [r - HEAD, bed, r - HEAD, -DEEP],
      [r + HEAD, -DEEP, r + HEAD, bed],
    ]);
  }
  const near = Math.abs(x.from - x.to) === 1;
  if (near) {
    // floor between the two tracks
    const mid = (s) => (A(s) + B(s)) / 2,
      w = (s) => Math.abs(A(s) - B(s)) / 2 - (slab ? SLAB : SLEEPER) - 0.03,
      up = Math.sign(B(x.s0) - A(x.s0)) || 1,
      on = (s) => {
        const d = (D(s) - mid(s)) * up;
        return d + g + 0.3 > -w(s) && d - g - 0.3 < w(s);
      };
    if (slab) {
      let s0 = null;
      for (let s = x.s0; s <= x.s1; s += 1)
        if (on(s)) {
          s0 ??= s;
          mb.s1 = s;
        }
      if (s0 !== null) {
        const s1 = mb.s1,
          h = w((s0 + s1) / 2);
        mb.use(COL.slab, M.CONCRETE);
        sweep(s0, s1, mid, [[-h, -0.19, h, -0.19]], 5);
        for (const [s, f] of [
          [s0, 1],
          [s1, -1],
        ]) {
          const m = mid(s),
            q = [pt(s, m + h * f, -0.5), pt(s, m - h * f, -0.5), pt(s, m - h * f, -0.19), pt(s, m + h * f, -0.19)];
          mb.quad(...q);
        }
      }
      delete mb.s1;
    } else {
      mb.use(COL.sleeper, M.PLAIN);
      for (let s = x.s0 + 0.34; s < x.s1; s += 0.68)
        if (on(s)) {
          const m = mid(s),
            h = w(s),
            t = 0.12;
          if (h < 0.2) continue;
          mb.quad(
            pt(s - t, m - h, -0.145),
            pt(s + t, m - h, -0.145),
            pt(s + t, m + h, -0.145),
            pt(s - t, m + h, -0.145),
          );
          mb.quad(pt(s + t, m + h, -0.21), pt(s + t, m + h, -0.145), pt(s + t, m - h, -0.145), pt(s + t, m - h, -0.21));
          mb.quad(pt(s - t, m - h, -0.21), pt(s - t, m - h, -0.145), pt(s - t, m + h, -0.145), pt(s - t, m + h, -0.21));
        }
    }
  }
  for (const [s, f, o] of [
    [x.s0 + 2, A, B],
    [x.s1 - 2, B, A],
  ]) {
    // point machine beside each switch, on the side away from the other track
    const sd = Math.sign(f(s) - o(s)) || 1,
      d = f(s) + sd * 1.27,
      c = pt(s, d, 0),
      e = pt(s + 1, d, 0);
    mb.push()
      .translate(c[0], c[1], c[2])
      .rotateY(Math.atan2(e[0] - c[0], e[2] - c[2]));
    mb.use(COL.box, M.PLAIN).box(-0.17, slab ? -0.5 : -0.24, -0.55, 0.17, -0.02, 0.55, 'xXYzZ');
    mb.use(COL.lamp, M.PLAIN).box(-0.06, -0.02, -0.4, 0.06, 0.03, -0.1, 'xXYzZ');
    mb.pop();
  }
  return mb;
}
