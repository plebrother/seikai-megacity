// Track, ground formation, viaducts, bridges, monorail beams, overhead line. Everything between two stations.
import { M } from '../../core/matids.js';
import { hash01, hashN, hashStr } from '../../core/rng.js';
import { sweep, bar, rail, cap, frame } from './rail-path.js';
import { playground } from './rail-extra.js';
import { railPiers, strongSpans, lowWall } from './rail-track-piers.js';

export const C = {
  ballast: 0xc2bab0,
  ballastD: 0xb1a9a2,
  sleeper: 0xd6d6d2,
  steel: 0xdfe6ec,
  rust: 0xa58a78,
  conc: 0xdde2e5,
  concD: 0xcbd3da,
  concS: 0xbcc6cf,
  slab: 0xe2e6e8,
  trough: 0xd2d8da,
  brick: 0xc77f66,
  brickD: 0xb9705a,
  stone: 0xeadfcb,
  pole: 0xb4c0ca,
  wire: 0x7f8d9e,
  fence: 0xdfe9e4,
  gravel: 0xcfc8bb,
  dark: 0x55637c,
};
const PAINT = [0x8fbdd6, 0x9cc7a4, 0xcf7a62, 0xe9e2cf, 0x7fa6d6, 0xd9a05c];
export const pick = (a, ...s) => a[hashN(...s) % a.length];

/** Style decisions that must be the same on every piece of a line. */
export function lineStyle(line, kind) {
  const h = hashStr('rail:' + line),
    via =
      kind === 'hsr' || kind === 'monorail'
        ? 'single'
        : kind === 'loop'
          ? 'arch'
          : kind === 'main'
            ? pick(['frame', 'single'], h, 1)
            : pick(['single', 'frame', 'frame'], h, 2);
  return {
    h,
    via,
    paint: pick(PAINT, h, 3),
    bridge:
      kind === 'hsr'
        ? 'girder'
        : kind === 'monorail'
          ? 'mono'
          : pick(['warren', 'arch', 'warren', 'camel', 'girder'], h, 4),
    portal: kind === 'loop' || kind === 'main' || (kind !== 'hsr' && kind !== 'mountain' && h % 3 === 0),
    pole: pick([0xb4c0ca, 0xc3cdc4, 0xd3d6d6], h, 5),
  };
}
/** Height of the structure under the rail: top of deck or formation, underside of the main girders. */
export const deckTop = (kind) => (kind === 'hsr' ? -0.5 : kind === 'monorail' ? -1.95 : -0.62);
export const deckLow = (kind) => (kind === 'hsr' ? -2.5 : kind === 'monorail' ? -2.9 : -2.25);

const plus = (f, c) => (typeof f === 'function' ? (r) => f(r) + c : f + c);
/** Lateral geometry of a stretch: track offset functions and half widths; numbers where nothing changes. */
export function lateral(P, s0, s1) {
  const pass = P.pass(s0, s1),
    loop = P.loop(s0, s1),
    n = pass ? 2 : P.tracks + (loop ? 1 : 0),
    bend = pass || loop || P.bends(s0, s1),
    o = pass || Array.from({ length: P.tracks }, (_, i) => (bend ? (r) => P.offI(i, r.s) : P.offI(i, (s0 + s1) / 2))),
    out = P.k.out,
    lim = P.pc.lim,
    f = (g) => (r) => (typeof g === 'function' ? g(r) : g);
  if (loop) o.push(loop);
  const L0 = f(o[0]),
    R0 = f(o[n - 1]),
    wl = bend || lim ? (r) => Math.min(L0(r) + out, r.L) : L0() + out,
    wr = bend || lim ? (r) => Math.min(-R0(r) + out, r.R) : -R0() + out,
    m = P.at((s0 + s1) / 2, false);
  return {
    o,
    n,
    wl,
    wr,
    neg: (g) => (typeof g === 'function' ? (r) => -g(r) : -g),
    openL: m.L >= L0(m) + out - 0.05,
    openR: m.R >= -R0(m) + out - 0.05,
    step: bend ? 6 : 0,
  };
}

// ------------------------------------------------------------------------------------------------ track
/** Rails, sleepers and bed on top of a deck or the formation. bed: 'ballast' | 'slab'. */
export function track(mb, P, s0, s1, lod, lat, kind, { shoulderL = true, shoulderR = true, ends } = {}) {
  if (kind === 'monorail') return beams(mb, P, s0, s1, lod, lat, ends);
  const R = P.run(s0, s1, lat.step),
    g = P.k.g / 2,
    n = lat.n,
    a = lat.o[0],
    z = lat.o[n - 1],
    slab = kind === 'hsr',
    dt = deckTop(kind);
  if (lod === 2) return;
  if (slab)
    for (const o of lat.o) {
      // track slab of precast panels
      mb.use(C.slab, M.CONCRETE);
      rail(mb, R, plus(o, -1.22), plus(o, 1.22), dt, lod ? -0.22 : -0.19, 'tlr');
      if (lod === 0) {
        mb.use(C.concS, M.PLAIN);
        panels(
          mb,
          P,
          s0,
          s1,
          5,
          (q, d) => {
            frame(mb, q, d);
            mb.box(-1.0, -0.19, -0.06, 1.0, -0.165, 0.06, 'YzZ');
            mb.pop();
          },
          o,
        );
      }
    }
  else {
    const w = 1.45,
      e = 2.0,
      top = lod ? -0.26 : -0.2;
    mb.use(C.ballast, M.GRAVEL); // one ballast bed under all tracks
    const lo = shoulderR
        ? [
            [plus(z, -e), dt],
            [plus(z, -w), top],
          ]
        : [[plus(z, -w), top]],
      hi = shoulderL
        ? [
            [plus(a, w), top],
            [plus(a, e), dt],
          ]
        : [[plus(a, w), top]];
    sweep(mb, R, [...lo, ...hi]);
  }
  if (lod === 1) {
    mb.use(slab ? 0xc6ccd1 : 0xa89f98, M.PLAIN);
    for (const o of lat.o)
      sweep(mb, R, [
        [plus(o, -1.0), -0.1],
        [plus(o, 1.0), -0.1],
      ]);
    mb.use(C.steel, M.PLAIN);
    return;
  }
  if (!slab) {
    mb.use(C.sleeper, M.PLAIN);
    for (const o of lat.o)
      panels(
        mb,
        P,
        s0,
        s1,
        0.68,
        (q, d) => {
          // sleeper: top and the two long sides
          const y = q.y - 0.145,
            hx = q.hx * 0.12,
            hz = q.hz * 0.12,
            lx = q.hz,
            lz = -q.hx,
            cx = q.x + q.nx * d,
            cz = q.z + q.nz * d,
            c = (u, v, h) => [cx + lx * u + hx * v, y - h, cz + lz * u + hz * v];
          mb.quad(c(1, -1, 0), c(-1, -1, 0), c(-1, 1, 0), c(1, 1, 0), UV4);
          mb.quad(c(-1, 1, 0.06), c(1, 1, 0.06), c(1, 1, 0), c(-1, 1, 0), UV4);
          mb.quad(c(1, -1, 0.06), c(-1, -1, 0.06), c(-1, -1, 0), c(1, -1, 0), UV4);
        },
        o,
      );
  }
  for (const o of lat.o)
    for (const sd of [g, -g]) {
      const b = slab ? -0.19 : -0.145;
      mb.use(C.steel, M.PLAIN);
      sweep(mb, R, [
        [plus(o, sd - 0.045), 0],
        [plus(o, sd + 0.045), 0],
      ]);
      mb.use(C.rust, M.PLAIN);
      sweep(mb, R, [
        [plus(o, sd - 0.045), b],
        [plus(o, sd - 0.045), 0],
      ]);
      sweep(mb, R, [
        [plus(o, sd + 0.045), 0],
        [plus(o, sd + 0.045), b],
      ]);
    }
}
const UV4 = [
  [0, 0],
  [1, 0],
  [1, 0.2],
  [0, 0.2],
];
/** Calls f(point, offset) every `step` metres between s0 and s1, evenly fitted. */
export function panels(mb, P, s0, s1, step, f, o = 0) {
  const n = Math.max(1, Math.round((s1 - s0) / step));
  for (let i = 0; i < n; i++) {
    const q = P.at(s0 + ((i + 0.5) * (s1 - s0)) / n);
    f(q, typeof o === 'function' ? o(q) : o, i, n);
  }
}

// ------------------------------------------------------------------------------------------------ ground
/** Formation of ground track between two stations or crossings. The walls and fences beside it come from sides(). */
export function ground(mb, gr, P, s0, s1, lod, lat, env, { platL = false, trough = true } = {}) {
  const R = P.run(s0, s1, lat.step || (lod < 2 ? 12.5 : 0)),
    y = -0.62,
    h = env.h,
    tr = (d) => (r) => h(r.x + r.nx * d(r), r.z + r.nz * d(r)) - r.y,
    fn = (g) => (r) => (typeof g === 'function' ? g(r) : g);
  if (lod === 2) {
    gr.use(0xb9b0a6, M.GRAVEL);
    sweep(gr, R, [
      [lat.neg(lat.wr), -0.3],
      [lat.wl, -0.3],
    ]);
    gr.use(C.concD, M.CONCRETE);
    sweep(gr, R, [
      [lat.wl, -0.3],
      [lat.wl, (r) => Math.min(-0.8, tr(fn(lat.wl))(r) - 0.6)],
    ]);
    sweep(gr, R, [
      [lat.neg(lat.wr), (r) => Math.min(-0.8, tr((q) => -fn(lat.wr)(q))(r) - 0.6)],
      [lat.neg(lat.wr), -0.3],
    ]);
    return;
  }
  const e = 2.0,
    oL = plus(lat.o[0], e),
    oR = plus(lat.o[lat.n - 1], -e);
  if (P.pc.kind === 'hsr') {
    mb.use(C.concS, M.CONCRETE);
    rail(mb, R, oR, oL, y, -0.5, 'tlr');
  }
  gr.use(C.gravel, M.GRAVEL);
  sweep(gr, R, [
    [oL, y],
    [lat.wl, y],
  ]);
  sweep(gr, R, [
    [lat.neg(lat.wr), y],
    [oR, y],
  ]);
  if (lod === 0 && trough && lat.openL && !platL) {
    mb.use(C.trough, M.CONCRETE);
    rail(mb, R, plus(lat.o[0], 2.12), plus(lat.o[0], 2.5), y, -0.42, 'tlr');
  }
}
/** Edge wall and fence on side sd (1 left, -1 right) of ground track between two gaps. ends: 'a' / 'b' = close the wall there. fence: wire mesh on the wall. */
export function sides(mb, P, sd, s0, s1, lod, lat, env, ends, fence = true) {
  const R = P.run(s0, s1, lat.step || 12.5),
    y = -0.62,
    h = env.h,
    tr = (d) => (r) => h(r.x + r.nx * d(r), r.z + r.nz * d(r)) - r.y,
    fn = (g) => (r) => (typeof g === 'function' ? g(r) : g);
  {
    const w = fn(sd > 0 ? lat.wl : lat.wr),
      D = (t) => (r) => sd * (w(r) + t),
      lay = (a) => (sd > 0 ? a : a.slice().reverse()),
      hi = (r) => Math.max(tr(D(0.5))(r), tr(D(2.5))(r));
    // edge wall: a low kerb on level ground, a retaining wall on embankments, a cutting wall where the ground rises
    const top = (r) => Math.max(-0.36, P.pc.st === 'U' || hi(r) > -0.5 ? hi(r) + 0.35 : -0.36),
      low = (r) => Math.min(-1.1, Math.min(tr(D(0.24))(r), tr(D(2))(r)) - 0.7);
    mb.use(C.concD, R.some((r) => top(r) - low(r) > 3) ? M.WALL_STAIN : M.CONCRETE);
    sweep(
      mb,
      R,
      lay([
        [D(0), y],
        [D(0), top],
        [D(0.24), top],
        [D(0.24), low],
      ]),
    );
    for (const [c, e] of [
      ['a', 0],
      ['b', 1],
    ])
      if (ends.includes(c))
        cap(mb, R, e, [
          [D(0), low],
          [D(0), top],
          [D(0.24), top],
          [D(0.24), low],
        ]);
    if (fence) {
      const f0 = (r) => top(r) + 0.05,
        f1 = (r) => top(r) + 1.25;
      mb.use(C.fence, M.MESH);
      sweep(
        mb,
        R,
        lay([
          [D(0.12), f0],
          [D(0.12), f1],
        ]),
      );
      sweep(
        mb,
        R,
        lay([
          [D(0.12), f1],
          [D(0.12), f0],
        ]),
      );
      if (lod === 0) {
        mb.use(0xc4d2cc, M.PLAIN);
        panels(mb, P, s0, s1, 2.5, (q) => {
          const t = Math.min(top(q), top(P.at(q.s - 0.05 > P.s0 ? q.s - 0.05 : q.s))) - 0.05;
          frame(mb, q, sd * (w(q) + 0.12));
          mb.box(-0.035, t, -0.035, 0.035, t + 1.35, 0.035);
          mb.pop();
        });
      }
    }
  }
}

// ------------------------------------------------------------------------------------------------ viaduct
const natural = (P, w) => (r) => (typeof w === 'function' ? w(r) : w);
/** Deck between s0 and s1. gapL / gapR: a platform takes the place of the parapet on that side. */
export function deck(
  mb,
  P,
  s0,
  s1,
  lod,
  lat,
  kind,
  style,
  { gapL = false, gapR = false, noL = false, noR = false, capA = false, capB = false, brick = false } = {},
) {
  const R = P.run(s0, s1, lat.step),
    dt = deckTop(kind),
    lowY = brick ? dt - 0.75 : deckLow(kind),
    nz = kind === 'hsr',
    wl = natural(P, lat.wl),
    wr = natural(P, lat.wr),
    ph = nz ? 1.5 : 0.72,
    side = -1.06 + (kind === 'monorail' ? -0.98 : 0);
  if (lod === 2) {
    const y = kind === 'monorail' ? -1.8 : 0.35,
      b = kind === 'monorail' ? -2.9 : -1.6,
      m = 0.7;
    mb.use(nz ? 0xe4e9ec : C.conc, M.CONCRETE);
    sweep(mb, R, [
      [(r) => -wr(r), b],
      [(r) => -wr(r), y],
      [(r) => -wr(r) + m, y],
    ]);
    sweep(mb, R, [
      [(r) => wl(r) - m, y],
      [wl, y],
      [wl, b],
    ]);
    mb.use(nz ? 0xcfd5da : 0xb9b1a8, M.PLAIN);
    sweep(mb, R, [
      [(r) => -wr(r) + m, y],
      [(r) => wl(r) - m, y],
    ]);
    return;
  }
  const o0 = lat.o[0],
    oz = lat.o[lat.n - 1],
    e = nz ? 1.22 : 2.0,
    t = 0.22;
  mb.use(C.concS, M.CONCRETE);
  if (nz)
    for (let i = 0; i <= lat.n; i++) {
      const a = i === lat.n ? (gapR ? null : (r) => -wr(r) + t) : plus(lat.o[i], 1.22),
        b = i === 0 ? (gapL ? null : (r) => wl(r) - t) : plus(lat.o[i - 1], -1.22);
      if (a !== null && b !== null)
        sweep(mb, R, [
          [a, dt],
          [b, dt],
        ]);
    }
  else if (kind !== 'monorail') {
    if (!gapL)
      sweep(mb, R, [
        [plus(o0, e), dt],
        [(r) => wl(r) - (lat.openL && !noL ? t : 0), dt],
      ]);
    if (!gapR)
      sweep(mb, R, [
        [(r) => -wr(r) + (lat.openR && !noR ? t : 0), dt],
        [plus(oz, -e), dt],
      ]);
  } else
    sweep(mb, R, [
      [(r) => -wr(r), dt],
      [wl, dt],
    ]);
  // underside: edge slab, sloping cantilever, girder; mirrored on both sides
  const gw = (f) => (r) => f(r) * 0.6,
    und = [
      [wl, side],
      [(r) => gw(wl)(r) + 0.45, side - 0.28],
      [(r) => gw(wl)(r) + 0.1, lowY],
      [(r) => -gw(wr)(r) - 0.1, lowY],
      [(r) => -gw(wr)(r) - 0.45, side - 0.28],
      [(r) => -wr(r), side],
    ];
  mb.use(C.concS, M.CONCRETE);
  sweep(
    mb,
    R,
    brick
      ? [
          [wl, side],
          [(r) => -wr(r), side],
        ]
      : und,
  );
  mb.use(nz ? 0xe6eaed : C.conc, M.CONCRETE);
  for (const sd of [1, -1]) {
    const w = sd > 0 ? wl : wr,
      open = sd > 0 ? lat.openL : lat.openR,
      gap = sd > 0 ? gapL : gapR,
      no = sd > 0 ? noL : noR,
      D = (x) => (r) => sd * (w(r) + x),
      lay = (a) => (sd > 0 ? a : a.slice().reverse());
    if (gap) continue;
    if (!open || no || kind === 'monorail') {
      sweep(
        mb,
        R,
        lay([
          [D(0), dt],
          [D(0), side],
        ]),
      );
      continue;
    } // border shared with a neighbouring line: no parapet
    sweep(
      mb,
      R,
      lay([
        [D(-t), dt],
        [D(-t), ph],
        [D(0), ph],
        [D(0), side],
      ]),
    );
    if (lod === 0) {
      mb.use(nz ? 0xf0f2f2 : 0xe8ebeb, M.CONCRETE);
      rail(mb, R, sd > 0 ? D(0) : D(0.1), sd > 0 ? D(0.1) : D(0), dt - 0.18, dt + 0.06, sd > 0 ? 'tlb' : 'trb');
      mb.use(C.concS, M.PLAIN);
      panels(mb, P, s0, s1, 5, (q) => {
        frame(mb, q, sd * w(q), 0, sd > 0 ? Math.PI / 2 : -Math.PI / 2);
        mb.box(-0.06, dt + 0.12, 0, 0.06, ph - 0.08, 0.035, 'xXYZ');
        mb.pop();
      }); // panel joints of the parapet
      if (!nz && sd > 0) {
        mb.use(C.trough, M.CONCRETE);
        rail(mb, R, D(-0.75), D(-0.35), dt, dt + 0.24, 'tlr');
      }
    }
    if (nz) {
      // noise wall: steel posts, absorbing panels, glazed top
      const f = sd * 0.11,
        a = (r) => sd * w(r) - f;
      mb.use(0xb9d9ea, M.PLAIN);
      const q = lay([
        [a, ph],
        [a, ph + 0.95],
      ]);
      sweep(mb, R, q);
      sweep(mb, R, q.slice().reverse());
      if (lod === 0) {
        mb.use(0xf4f6f6, M.PLAIN);
        panels(mb, P, s0, s1, 4, (p) => {
          frame(mb, p, sd * w(p) - f);
          mb.box(-0.085, ph, -0.088, 0.085, ph + 1.05, 0.088);
          mb.pop();
        });
      }
    }
    mb.use(nz ? 0xe6eaed : C.conc, M.CONCRETE);
  }
  // open end where a line was cut off or goes over into another structure
  mb.use(C.concS, M.CONCRETE);
  for (const [on, end] of [
    [capA, 0],
    [capB, 1],
  ])
    if (on) {
      const y = brick ? dt - 0.42 : side;
      cap(mb, R, end, [
        [(r) => -wr(r), y],
        [(r) => -wr(r), dt],
        [wl, dt],
        [wl, y],
      ]);
      if (!brick) cap(mb, R, end, [und[1], und[2], und[3], und[4]]);
    }
}
/** Round column with a flared head (or a plain round one). Base plinth on the ground, top under the girder. */
export function column(mb, x, z, yTop, yG, r, lod, { flare = 1.75, head = 1.5, hex = C.conc, foot = true } = {}) {
  if (yTop - yG < 0.6) return;
  const seg = lod === 0 ? 16 : lod === 1 ? 8 : 4,
    y0 = yG - 1.2,
    hd = Math.min(head, (yTop - yG) * 0.4),
    yh = yTop - hd;
  mb.use(hex, M.CONCRETE);
  mb.cyl(x, y0, z, r, yh - y0, seg, { cap: false });
  if (lod === 2) {
    mb.cyl(x, yh, z, r, hd, seg, { r1: r * 1.4, cap: false });
    return;
  }
  const n = lod === 0 ? 5 : 2;
  let pr = r,
    py = yh;
  for (let i = 1; i <= n; i++) {
    const a = (i / n) * Math.PI * 0.5,
      nr = r + (flare - 1) * r * (1 - Math.cos(a)),
      ny = yh + hd * Math.sin(a);
    mb.cyl(x, py, z, pr, ny - py, seg, { r1: nr, cap: false });
    pr = nr;
    py = ny;
  }
  if (lod === 0 && foot) {
    mb.use(C.concS, M.CONCRETE);
    mb.cyl(x, y0, z, r + 0.32, yG + 0.28 - y0, seg, { cap: false });
    mb.cyl(x, yG + 0.28, z, r + 0.32, 0.1, seg, { r1: r + 0.02, cap: false });
  }
}
const box4 = 'xXzZ';
/** Piers, arches and what stands underneath. style: 'single' | 'frame' | 'arch'. sp: the piers of this piece from gen stage 65, last: the stretch ends the piece. */
export function supports(mb, out, P, s0, s1, lod, lat, kind, style, env, stObj = null, sp = null, last = false) {
  const L = s1 - s0,
    wl = natural(P, lat.wl),
    wr = natural(P, lat.wr),
    mode = stObj ? 'frame' : style.via;
  if (L < 2) return;
  if (mode === 'arch') {
    arches(mb, out, P, s0, s1, lod, lat, kind, style, env);
    return;
  }
  if (sp) {
    const S = railPiers(mb, out, P, s0, s1, lod, style, sp, last, env.meta);
    if (stObj) return;
    strongSpans(mb, P, s0, s1, lod, lat, kind, style, sp);
    lowWall(mb, P, s0, s1, lod, lat, kind, env);
    if (lod < 2 && kind !== 'monorail') bays(mb, out, P, S, lod, lat, kind, style, env);
    return;
  }
  const step = mode === 'single' ? (kind === 'hsr' ? 25 : kind === 'monorail' ? 20 : 21) : 10,
    S = [];
  if (lod === 2) {
    if (stObj) return;
  }
  const e = lod === 2 ? 25 : step;
  let list;
  if (stObj) {
    list = [];
    for (let u = Math.ceil((s0 - stObj.c - 5) / e) * e + 5; u + stObj.c < s1; u += e)
      if (u + stObj.c >= s0) list.push(u + stObj.c);
  } else {
    const n = Math.max(1, Math.round(L / e));
    list = Array.from({ length: n }, (_, i) => s0 + ((i + 0.5) * L) / n);
  }
  const lowY = deckLow(kind);
  for (const s of list) {
    const q0 = P.at(s),
      a = wl(q0),
      b = wr(q0),
      wide = a + b > 14,
      D =
        mode === 'single'
          ? wide
            ? [a * 0.42, -b * 0.42]
            : [(a - b) / 2]
          : wide
            ? [a - 1.45, (a - b) / 2, -b + 1.45]
            : [a - 1.45, -b + 1.45],
      rad = mode === 'single' ? (wide ? 0.95 : 1.02) : 0.48;
    let ok = null;
    for (const t of [0, 1.5, -1.5, 3, -3, 4.5, -4.5, 6.5, -6.5, 9, -9]) {
      if (Math.abs(t) > step * 0.45 || s + t < s0 + 0.8 || s + t > s1 - 0.8) continue;
      if (
        D.every((d) => {
          const p = P.pt(s + t, d);
          return (
            !env.road(p[0], p[2], rad + 0.5, p[1] - 2, rad) && !env.track(p[0], p[2], p[1] - 3, rad + 1.9, P.pc.line)
          );
        })
      ) {
        ok = s + t;
        break;
      }
    }
    if (ok === null) continue;
    const q = P.at(ok),
      top = q.y + lowY,
      gs = D.map((d) => env.h(q.x + q.nx * d, q.z + q.nz * d));
    if (top - Math.max(...gs) < 0.5) continue;
    S.push({ s: ok, q });
    if (lod === 2) {
      mb.use(C.concD, M.CONCRETE);
      frame(mb, q);
      mb.box(-1.0, Math.min(...gs) - q.y - 1, -0.8, 1.0, -1.6, 0.8, box4);
      mb.pop();
      continue;
    }
    if (mode === 'single')
      D.forEach((d, i) => {
        const p = P.pt(ok, d);
        column(mb, p[0], p[2], top + 0.03, gs[i], rad, lod);
        if (lod === 0 && i === 0 && hash01(style.h, Math.round(q.x), 3) < 0.5) {
          mb.use(0xb6c2c8, M.PLAIN);
          mb.cyl(p[0] + q.hx * (rad + 0.11), gs[i] - 0.3, p[2] + q.hz * (rad + 0.11), 0.07, top - 1.5 - gs[i], 6, {
            cap: false,
          });
        }
      });
    else {
      frame(mb, q);
      mb.use(C.concD, M.CONCRETE);
      const bl = -b + 0.75,
        br = a - 0.75;
      if (lod < 2) mb.box(bl, lowY - 0.75, -0.42, br, lowY + 0.02, 0.42, 'xXyzZ'); // cross beam on square columns with haunches
      D.forEach((d, i) => {
        mb.use(C.conc, M.CONCRETE).box(d - 0.45, gs[i] - q.y - 1.2, -0.45, d + 0.45, lowY - 0.72, 0.45, box4);
        if (lod === 0 && !stObj) {
          mb.use(C.concS, M.CONCRETE).box(
            d - 0.62,
            gs[i] - q.y - 1.2,
            -0.62,
            d + 0.62,
            gs[i] - q.y + 0.22,
            0.62,
            'xXYzZ',
          );
        }
        if (lod === 0) {
          const dir = d > (a - b) / 2 + 0.1 ? -1 : d < (a - b) / 2 - 0.1 ? 1 : 0;
          if (dir) {
            const x0 = d + dir * 0.45,
              x1 = d + dir * 1.35,
              yb = lowY - 0.75;
            mb.use(C.concD, M.CONCRETE);
            const A = [x0, yb - 0.9],
              B = [x1, yb],
              f = (z) => [
                [A[0], A[1], z],
                [B[0], B[1], z],
                [A[0], B[1], z],
              ];
            const F = f(0.3),
              K = f(-0.3);
            if (dir > 0) {
              mb.tri(F[0], F[1], F[2]);
              mb.tri(K[1], K[0], K[2]);
              mb.quad(K[0], K[1], F[1], F[0]);
            } else {
              mb.tri(F[1], F[0], F[2]);
              mb.tri(K[0], K[1], K[2]);
              mb.quad(F[0], F[1], K[1], K[0]);
            }
          }
        }
      });
      mb.pop();
    }
  }
  if (!stObj && lod < 2 && kind !== 'monorail') bays(mb, out, P, S, lod, lat, kind, style, env);
}
/** The strip of ground, shops, bicycles and cars between two piers. */
function bays(mb, out, P, S, lod, lat, kind, style, env) {
  const wl = natural(P, lat.wl),
    wr = natural(P, lat.wr);
  for (let i = 1; i < S.length; i++) {
    const a = S[i - 1].s + 0.75,
      b = S[i].s - 0.75;
    if (b - a < 6 || b - a > 26) continue;
    const m = P.at((a + b) / 2),
      low = deckLow(kind) - 0.8,
      W = Math.min(wl(m), wr(m)) - 1.0;
    let hi = -1e9,
      lo = 1e9,
      bad = false;
    for (let u = 0; u <= 6 && !bad; u++)
      for (const d of [-W, -W / 2, 0, W / 2, W]) {
        const p = P.pt(a - 0.5 + ((b - a + 1) * u) / 6, d);
        if (
          !env.inside(p[0], p[2]) ||
          env.road(p[0], p[2], 1.2, 1e9) ||
          env.track(p[0], p[2], p[1] - 3, 2.5, P.pc.line) ||
          env.water(p[0], p[2])
        ) {
          bad = true;
          break;
        }
        const g = env.h(p[0], p[2]);
        hi = Math.max(hi, g);
        lo = Math.min(lo, g);
      }
    const H = m.y + low - hi;
    if (bad || H < 2.6 || H > 16 || hi - lo > 1.6) continue;
    const z = env.zone(m.x, m.z),
      town = ['CBD', 'COMMERCIAL', 'MIXED', 'OLDTOWN', 'VERTICAL', 'RES_HIGH', 'WATERFRONT', 'RESORT'].includes(z),
      rural = ['FOREST', 'FARM', 'PARK', 'RIVERSIDE', 'NONE'].includes(z),
      close = P.sta.some((q) => Math.abs(m.s - q.c) < q.len / 2 + 130),
      r = hash01(style.h, Math.round(m.x), Math.round(m.z), 5);
    let use = rural
      ? r < 0.5
        ? 'grass'
        : 'none'
      : close && H < 9
        ? r < 0.5
          ? 'shop'
          : r < 0.7
            ? 'bikes'
            : r < 0.84
              ? 'store'
              : r < 0.94
                ? 'cars'
                : 'play'
        : town && H < 9
          ? r < 0.22
            ? 'shop'
            : r < 0.4
              ? 'store'
              : r < 0.62
                ? 'cars'
                : r < 0.76
                  ? 'bikes'
                  : 'yard'
          : r < 0.26
            ? 'cars'
            : r < 0.38
              ? 'bikes'
              : r < 0.55
                ? 'yard'
                : r < 0.7 && z.startsWith('RES')
                  ? 'play'
                  : 'gravel';
    if (use === 'none') continue;
    if (b - a < 8 && use === 'cars') use = 'bikes';
    if (use === 'play' && (b - a < 9 || W < 3.2 || H < 3)) use = 'gravel';
    const g0 = hi + 0.1,
      Y = (r2) => g0 - r2.y,
      R = P.run(a, b);
    mb.use(
      use === 'grass'
        ? 0xa6d27c
        : use === 'shop' || use === 'store'
          ? 0xd0d0cc
          : use === 'cars'
            ? 0xa4a9b0
            : use === 'play'
              ? 0xe2d3b6
              : 0xcfcabd,
      use === 'grass' ? M.GRASS : use === 'cars' ? M.ASPHALT : use === 'gravel' || use === 'yard' ? M.GRAVEL : M.PAVING,
    );
    rail(mb, R, -W, W, (q) => lo - 0.5 - q.y, Y, 'tlrae');
    if (use === 'shop' || use === 'store') room(mb, out, P, a + 0.15, b - 0.15, W - 0.25, g0, m, H, lod, use, style);
    else if (lod === 0)
      if (use === 'play') playground(mb, m, g0, W, b - a, hashN(style.h, Math.round(m.x)));
      else yard(mb, out, P, a, b, W, g0, m, use, style);
  }
}
/** Shop or store room between two piers, both long sides are fronts. */
export function room(mb, out, P, a, b, W, g0, m, H, lod, use, style, name) {
  const h = Math.min(H - 0.25, 4.3),
    full = H - h < 0.4,
    sd0 = hashN(style.h, Math.round(m.x * 2), Math.round(m.z * 2)),
    wall = pick([0xf4ede0, 0xe9d9c3, 0xd98b66, 0xdce6e2, 0xf2e4d0, 0xb98a5e], sd0, 1);
  mb.setSeed(sd0 & 255);
  for (const sd of [1, -1]) {
    const n = Math.max(1, Math.round((b - a) / 6));
    for (let i = 0; i < n; i++) {
      const s0 = a + ((b - a) * i) / n,
        s1 = a + ((b - a) * (i + 1)) / n,
        A = P.pt(s0, sd * W),
        B = P.pt(s1, sd * W),
        f = sd > 0 ? [B, A] : [A, B],
        k = hashN(sd0, i, sd),
        shut = use === 'store' || k % 7 === 0;
      mb.facade(
        f[0][0],
        f[0][2],
        f[1][0],
        f[1][2],
        g0,
        g0 + 2.9,
        shut ? M.SHUTTER : k % 5 === 1 ? M.WOOD_LATTICE : M.SHOPFRONT,
        shut ? 3 : 2.4,
        2.9,
        shut ? pick([0xb9c7cf, 0xc9c3b4, 0xa9c4b4], k) : wall,
      );
      mb.use(wall, M.PLASTER);
      mb.quad(
        [f[0][0], g0 + 2.9, f[0][2]],
        [f[1][0], g0 + 2.9, f[1][2]],
        [f[1][0], g0 + h, f[1][2]],
        [f[0][0], g0 + h, f[0][2]],
      );
      if (lod === 0 && !shut) {
        const q = P.at((s0 + s1) / 2),
          t = sd > 0 ? Math.PI / 2 : -Math.PI / 2;
        frame(mb, q, sd * W, g0 - q.y, t);
        const w = Math.min(5.2, s1 - s0 - 0.5);
        mb.use(0xf2f0ea, M.PLAIN).box(
          -w / 2,
          3.02,
          0,
          w / 2,
          3.02 + w / 4 > h - 0.05 ? h - 0.05 : 3.02 + Math.min(1.05, w / 4),
          0.1,
          'xXyYZ',
        );
        mb.sign(
          'h',
          k % 128,
          0,
          3.02 + Math.min(1.05, w / 4, h - 3.07) / 2,
          0.13,
          Math.min(w - 0.1, 4 * Math.min(0.95, h - 3.2)),
          Math.min(0.95, h - 3.2),
        );
        if (k % 3) {
          const c = pick([0xe8604f, 0x3f86c9, 0x4fae78, 0xf2c33c, 0xf6f2ea], k, 7);
          mb.use(c, M.PLAIN);
          mb.quad([-w / 2, 2.35, 1.2], [w / 2, 2.35, 1.2], [w / 2, 2.85, 0.03], [-w / 2, 2.85, 0.03]);
          mb.quad([w / 2, 2.32, 1.2], [-w / 2, 2.32, 1.2], [-w / 2, 2.82, 0.03], [w / 2, 2.82, 0.03]);
          mb.box(-w / 2, 2.14, 1.17, w / 2, 2.35, 1.2, 'zZ');
        } else {
          mb.use(0xf0503c, M.EMISSIVE, 90);
          for (let j = -1; j <= 1; j++) mb.cyl(j * w * 0.3, 1.95, 0.32, 0.16, 0.42, 8, { capBottom: true });
        }
        mb.pop();
        const v = P.pt(s0 + 0.7, sd * (W + 0.55));
        if (k % 4 === 2) out.inst('vending_machine', v[0], g0 - 0.1, v[2], q.yaw + t, 1, k);
      }
    }
  }
  const R = P.run(a, b);
  mb.use(wall, M.PLASTER);
  cap(mb, R, 0, [
    [-W, (r) => g0 - r.y],
    [-W, (r) => g0 + h - r.y],
    [W, (r) => g0 + h - r.y],
    [W, (r) => g0 - r.y],
  ]);
  cap(mb, R, 1, [
    [-W, (r) => g0 - r.y],
    [-W, (r) => g0 + h - r.y],
    [W, (r) => g0 + h - r.y],
    [W, (r) => g0 - r.y],
  ]);
  if (!full) {
    mb.use(0xb9c2c6, M.ROOF_FLAT);
    sweep(mb, R, [
      [-W, (r) => g0 + h - r.y],
      [W, (r) => g0 + h - r.y],
    ]);
  }
}
function yard(mb, out, P, a, b, W, g0, m, use, style) {
  const k = hashN(style.h, Math.round(m.x), Math.round(m.z), 9),
    at = (s, d, id, yaw = 0, seed = 0) => {
      const p = P.pt(s, d),
        q = P.at(s);
      out.inst(id, p[0], g0, p[2], q.yaw + yaw, 1, seed);
    };
  if (use === 'bikes') {
    for (const d of W > 4 ? [-W + 1.3, -0.95, 0.95, W - 1.3] : [-W + 1.3, W - 1.3])
      for (let s = a + 0.6; s < b - 0.5; s += 0.62)
        if (hash01(k, Math.round(s * 10), Math.round(d * 10)) < 0.82)
          at(s, d, 'bicycle_parked', d > 0 ? Math.PI / 2 : -Math.PI / 2, hashN(k, Math.round(s * 10)));
  } else if (use === 'cars') {
    const n = Math.floor((b - a) / 2.7);
    for (let i = 0; i < n; i++)
      for (const sd of W > 5 ? [1, -1] : [k & 1 ? 1 : -1]) {
        const s = a + ((b - a) * (i + 0.5)) / n;
        if (hash01(k, i, sd) < 0.68)
          at(
            s,
            sd * (W - 2.7),
            pick(['car_kei', 'car_compact', 'car_wagon', 'car_sedan', 'car_kei'], k, i, sd),
            sd > 0 ? Math.PI / 2 : -Math.PI / 2,
            hashN(k, i, sd),
          );
      }
    mb.use(0xf8f8f4, M.PLAIN);
    for (let i = 0; i <= n; i++)
      for (const sd of W > 5 ? [1, -1] : [k & 1 ? 1 : -1]) {
        const q = P.at(Math.min(b - 0.1, Math.max(a + 0.1, a + ((b - a) * i) / n)));
        frame(mb, q, sd * (W - 2.6), g0 - q.y);
        mb.box(-2.3, 0, -0.05, 2.3, 0.028, 0.05, 'Y');
        mb.pop();
      }
  } else if (use === 'yard') {
    mb.use(C.fence, M.MESH);
    const R = P.run(a + 0.1, b - 0.1);
    for (const d of [W - 0.1, -W + 0.1]) {
      const q = [
        [d, (r) => g0 - r.y + 0.05],
        [d, (r) => g0 - r.y + 1.8],
      ];
      sweep(mb, R, q);
      sweep(mb, R, q.slice().reverse());
    }
    for (let i = 0; i < 4; i++) {
      const q = P.at(a + (b - a) * (0.14 + 0.24 * i)),
        w = Math.min(0.09 * (b - a), 0.8 + hash01(k, i, 2) * 1.2),
        h = 0.6 + hash01(k, i, 3) * 1.4;
      frame(mb, q, (hash01(k, i, 1) - 0.5) * (W * 2 - 4), g0 - q.y, hash01(k, i, 4) * 0.6);
      mb.use(pick([0xd9a05c, 0x7fb2e0, 0xc3ccd2, 0x9cc7a4, 0xe2a77a], k, i), M.CORRUGATED).box(
        -w,
        0,
        -w * 0.6,
        w,
        h,
        w * 0.6,
      );
      mb.pop();
    }
  } else if (use === 'grass')
    for (let i = 0; i < 5; i++)
      at(
        a + hash01(k, i) * (b - a),
        (hash01(k, i, 1) - 0.5) * 2 * (W - 0.8),
        hash01(k, i, 2) < 0.5 ? 'bush_a' : 'bush_b',
        hash01(k, i, 3) * 6,
        i,
      );
}
/** Brick arch viaduct of the old loop line: arcades with shops, steel girders over streets. */
function arches(mb, out, P, s0, s1, lod, lat, kind, style, env) {
  const wl = natural(P, lat.wl),
    wr = natural(P, lat.wr),
    L = s1 - s0,
    n = Math.max(1, Math.round(L / 12.5)),
    w = L / n,
    top = deckTop(kind) - 0.42,
    cell = [];
  // cells -1 and n belong to the neighbouring stretch: they only tell whether an arch goes on there
  for (let i = -1; i <= n; i++) {
    const a = s0 + i * w,
      b = a + w,
      m = P.at((a + b) / 2),
      WL = wl(m) - 0.35,
      WR = wr(m) - 0.35;
    let road = false,
      hi = -1e9,
      lo = 1e9,
      ins = true,
      wet = false;
    for (let u = 0; u <= 8; u++)
      for (const v of [0, 0.25, 0.5, 0.75, 1]) {
        const p = P.pt(a + (w * u) / 8, -WR + (WL + WR) * v);
        if (env.road(p[0], p[2], 0.6, p[1] - 2) || env.track(p[0], p[2], p[1] - 3, 3.2, P.pc.line)) road = true;
        if (!env.inside(p[0], p[2])) ins = false;
        if (env.water(p[0], p[2])) wet = true;
        const g = env.h(p[0], p[2]);
        hi = Math.max(hi, g);
        lo = Math.min(lo, g);
      }
    cell[i] = { a, b, m, WL, WR, road, hi, lo, ins, wet, H: m.y + top - hi };
  }
  const solid = (c) => !c.road && c.H < 4.0,
    tall = (c) => !c.road && c.H > 13.5; // low: plain wall; very tall: columns
  cell.slice(0, n).forEach((c, i) => {
    const D = { 1: (r) => wl(r) - 0.35, [-1]: (r) => wr(r) - 0.35 },
      R = P.run(c.a, c.b, lod === 0 ? 0 : 0),
      F = (sd, s, y) => {
        const q = P.at(s, false);
        return [q.x + q.nx * sd * D[sd](q), y, q.z + q.nz * sd * D[sd](q)];
      },
      topY = (s) => P.at(s, false).y + top;
    const quadF = (sd, sa, ya, sb, yb, yc, yd) => {
      const p = [F(sd, sa, ya), F(sd, sb, yb), F(sd, sb, yc), F(sd, sa, yd)],
        uv = [
          [sa, ya],
          [sb, yb],
          [sb, yc],
          [sa, yd],
        ];
      if (sd > 0) mb.quad(p[1], p[0], p[3], p[2], [uv[1], uv[0], uv[3], uv[2]]);
      else mb.quad(...p, uv);
    }; // wall quad facing outwards
    const base = c.lo - 1,
      endWall = (s, dir) => {
        mb.use(C.brickD, M.BRICK);
        const r0 = P.run(Math.min(s, s - dir * 0.5), Math.max(s, s - dir * 0.5));
        cap(mb, r0, dir > 0 ? 1 : 0, [
          [(r) => -D[-1](r), (r) => base - r.y],
          [(r) => -D[-1](r), top],
          [D[1], top],
          [D[1], (r) => base - r.y],
        ]);
      };
    if (c.road || tall(c)) {
      // steel girders span the gap between the brick abutments
      mb.use(style.paint, M.METAL_PANEL);
      for (const sd of [1, -1]) {
        const d0 = (r) => sd * (D[sd](r) - 0.15),
          d1 = (r) => sd * (D[sd](r) + 0.15);
        rail(mb, R, sd > 0 ? d0 : d1, sd > 0 ? d1 : d0, top - 1.1, top + 0.0, 'lrb');
        if (lod === 0)
          panels(mb, P, c.a, c.b, 2.1, (q) => {
            frame(mb, q, sd * D[sd](q), 0, sd > 0 ? Math.PI / 2 : -Math.PI / 2);
            mb.box(-0.05, top - 1.04, 0.15, 0.05, top - 0.02, 0.27, 'xXyZ');
            mb.pop();
          });
      }
      if (lod === 0) {
        mb.use(C.concS, M.CONCRETE);
        rail(
          mb,
          R,
          (r) => -D[-1](r) + 1.5,
          (r) => -D[-1](r) + 1.8,
          top - 0.7,
          top,
          'lrb',
        );
        rail(
          mb,
          R,
          (r) => D[1](r) - 1.8,
          (r) => D[1](r) - 1.5,
          top - 0.7,
          top,
          'lrb',
        );
      }
      if (tall(c))
        for (const sd of [1, -1]) {
          const p = P.pt((c.a + c.b) / 2, sd * (D[sd](c.m) - 1.6));
          column(mb, p[0], p[2], c.m.y + top - 1.1, env.h(p[0], p[2]), 0.8, lod, { flare: 1.5 });
        }
      return;
    }
    const nb = (j) => cell[j].road || tall(cell[j]);
    if (nb(i - 1) || (i === 0 && (!P.archA || s0 > P.s0 + 0.1))) endWall(c.a, -1);
    if (nb(i + 1) || (i === n - 1 && (!P.archB || s1 < P.s1 - 0.1))) endWall(c.b, 1);
    mb.use(C.brick, M.BRICK);
    if (solid(c) || lod === 2) {
      for (const sd of [1, -1]) quadF(sd, c.a, base, c.b, base, topY(c.b), topY(c.a));
      if (lod < 2 || c.H < 4.2) return;
      mb.use(0x7d86a0, M.PLAIN);
      for (const sd of [1, -1]) {
        const d = sd * (D[sd](c.m) + 0.3),
          A = P.pt(c.a + 2, d),
          B = P.pt(c.b - 2, d),
          y = c.hi + Math.min(6, c.H - 1.6),
          f = sd > 0 ? [B, A] : [A, B];
        mb.quad([f[0][0], c.lo, f[0][2]], [f[1][0], c.lo, f[1][2]], [f[1][0], y, f[1][2]], [f[0][0], y, f[0][2]]);
      }
      return;
    }
    const k = hashN(style.h, Math.round(c.m.x), Math.round(c.m.z)),
      pr = 1.0,
      A = c.a + pr,
      B = c.b - pr,
      mid = (A + B) / 2,
      hw = (B - A) / 2,
      rise = Math.min(hw, Math.max(1.2, (c.H - 0.9) * 0.48)),
      spring = c.hi + Math.min(c.H - 0.9 - rise, 6.5),
      seg = lod === 0 ? 14 : 6,
      arc = (j, e = 0) => {
        const t = (j / seg) * Math.PI;
        return [mid - (hw + e) * Math.cos(t), spring + (rise + e) * Math.sin(t)];
      };
    for (const sd of [1, -1]) {
      mb.use(C.brick, M.BRICK);
      quadF(sd, c.a, base, A, base, topY(A), topY(c.a));
      quadF(sd, B, base, c.b, base, topY(c.b), topY(B));
      for (let j = 0; j < seg; j++) {
        const p = arc(j),
          q = arc(j + 1);
        quadF(sd, p[0], p[1], q[0], q[1], topY(q[0]), topY(p[0]));
      }
      if (lod === 0) {
        mb.use(C.stone, M.STONE);
        const Fo = (s, y) => {
          const q = P.at(s, false),
            d = sd * (D[sd](q) + 0.035);
          return [q.x + q.nx * d, y, q.z + q.nz * d];
        };
        for (let j = 0; j < seg; j++) {
          const p = arc(j, 0.02),
            q = arc(j + 1, 0.02),
            p2 = arc(j, 0.46),
            q2 = arc(j + 1, 0.46),
            K = [Fo(...p), Fo(...q), Fo(...q2), Fo(...p2)];
          if (sd > 0) mb.quad(K[1], K[0], K[3], K[2]);
          else mb.quad(...K);
        } // voussoirs
        for (const s of [c.a + 0.02, B + 0.06]) {
          const K = [
            Fo(s, spring - 0.32),
            Fo(s + pr - 0.08, spring - 0.32),
            Fo(s + pr - 0.08, spring - 0.03),
            Fo(s, spring - 0.03),
          ];
          if (sd > 0) mb.quad(K[1], K[0], K[3], K[2]);
          else mb.quad(...K);
        }
      }
    }
    // opening: jambs and barrel, open right through or closed by a shop front one metre inside
    const r = (k >>> 8) % 100,
      near = P.sta.some((q) => Math.abs(c.m.s - q.c) < q.len / 2 + 220),
      use =
        !c.ins || c.wet
          ? 'open'
          : near
            ? r < 74
              ? 'shop'
              : r < 90
                ? 'store'
                : 'bikes'
            : r < 40
              ? 'shop'
              : r < 62
                ? 'store'
                : r < 80
                  ? 'bikes'
                  : 'open',
      deep = use === 'shop' || use === 'store' ? 1.1 : null,
      g0 = c.hi + 0.1;
    const inner = (d0, d1) => {
      const Q = (s, d, y) => {
        const q = P.at(s, false),
          f = d(q);
        return [q.x + q.nx * f, y, q.z + q.nz * f];
      };
      mb.use(0xb8745f, M.BRICK);
      mb.quad(Q(A, d1, base), Q(A, d0, base), Q(A, d0, spring), Q(A, d1, spring));
      mb.quad(Q(B, d0, base), Q(B, d1, base), Q(B, d1, spring), Q(B, d0, spring));
      for (let j = 0; j < seg; j++) {
        const p = arc(j),
          q = arc(j + 1);
        mb.quad(Q(p[0], d1, p[1]), Q(p[0], d0, p[1]), Q(q[0], d0, q[1]), Q(q[0], d1, q[1]));
      }
    };
    const RG = P.run(A, B);
    if (c.ins && !c.wet) {
      mb.use(use === 'open' ? 0xcfcabd : 0xd6d3cb, M.PAVING);
      rail(
        mb,
        RG,
        (q) => -D[-1](q) + 0.05,
        (q) => D[1](q) - 0.05,
        (q) => c.lo - 0.5 - q.y,
        (q) => g0 - q.y,
        'tlr',
      );
    }
    if (deep === null) {
      inner((q) => -D[-1](q), D[1]);
      if (use === 'bikes' && lod === 0)
        for (const d of [-c.WR + 1.4, 0, c.WL - 1.4])
          for (let s = A + 0.6; s < B - 0.4; s += 0.62)
            if (hash01(k, Math.round(s * 10), Math.round(d)) < 0.8) {
              const p = P.pt(s, d);
              out.inst(
                'bicycle_parked',
                p[0],
                g0,
                p[2],
                c.m.yaw + (d > 0 ? Math.PI / 2 : -Math.PI / 2),
                1,
                hashN(k, Math.round(s * 10)),
              );
            }
      return;
    }
    for (const sd of [1, -1]) {
      const W = D[sd](c.m) - deep,
        h = Math.min(2.9, spring + rise * 0.6 - g0),
        kk = hashN(k, sd);
      if (sd > 0) inner((q) => D[1](q) - deep, D[1]);
      else
        inner(
          (q) => -D[-1](q),
          (q) => -D[-1](q) + deep,
        );
      mb.setSeed(kk & 255);
      const A0 = P.pt(A, sd * W),
        B0 = P.pt(B, sd * W),
        f = sd > 0 ? [B0, A0] : [A0, B0],
        hex = pick([0xf4ede0, 0xe9d9c3, 0x8f6a4a, 0xdce6e2, 0xf2e4d0, 0xb98a5e, 0x5e7f9f], kk);
      mb.facade(
        f[0][0],
        f[0][2],
        f[1][0],
        f[1][2],
        g0,
        g0 + h,
        use === 'store' ? M.SHUTTER : kk % 3 ? M.SHOPFRONT : M.WOOD_LATTICE,
        2.4,
        h,
        hex,
      );
      const Q = (s, y) => {
          const q = P.pt(s, sd * W);
          return [q[0], y, q[2]];
        },
        face = (...p) => {
          for (let j = 1; j < p.length - 1; j++) sd > 0 ? mb.tri(p[0], p[j + 1], p[j]) : mb.tri(p[0], p[j], p[j + 1]);
        };
      mb.use(use === 'store' ? 0xd8d2c6 : 0xb9d3e4, use === 'store' ? M.PLASTER : M.GLASS);
      const poly = [Q(A, g0 + h), Q(B, g0 + h)];
      if (spring > g0 + h) poly.push(Q(B, spring));
      for (let j = seg - 1; j > 0; j--) {
        const p = arc(j);
        if (p[1] > g0 + h + 0.02) poly.push(Q(p[0], p[1]));
      }
      if (spring > g0 + h) poly.push(Q(A, spring));
      if (poly.length > 2) face(...poly);
      if (lod === 0 && use === 'shop') {
        const q = c.m,
          t = sd > 0 ? Math.PI / 2 : -Math.PI / 2;
        frame(mb, q, sd * W, g0 - q.y, t);
        const sw = Math.min(5.6, hw * 1.2);
        mb.use(0xf2f0ea, M.PLAIN).box(-sw / 2, h + 0.1, 0.02, sw / 2, h + 0.2 + sw / 4, 0.2, 'xXyYZ');
        mb.sign('h', kk % 128, 0, h + 0.15 + sw / 8, 0.23, sw - 0.12);
        if (kk % 2) {
          mb.use(0xf0503c, M.EMISSIVE, 90);
          for (let j = -2; j <= 2; j++) mb.cyl(j * hw * 0.36, 2.15, 0.5, 0.17, 0.44, 8, { capBottom: true });
        }
        mb.pop();
        if (kk % 5 === 2) {
          const v = P.pt(A + 0.8, sd * (W + 0.5));
          out.inst('vending_machine', v[0], g0, v[2], q.yaw + t, 1, kk);
        }
      }
    }
  });
}

// ------------------------------------------------------------------------------------------------ monorail
export function beams(mb, P, s0, s1, lod, lat, ends = []) {
  const R = P.run(s0, s1, lat.step);
  for (const o of lat.o) {
    if (lod === 2) {
      mb.use(C.conc, M.CONCRETE);
      rail(mb, R, plus(o, -0.5), plus(o, 0.5), -1.5, 0, 'tlr');
      continue;
    }
    for (const e of [0, 1])
      if (ends[e]) {
        mb.use(C.concS, M.CONCRETE);
        cap(mb, R, e, [
          [plus(o, -0.42), -1.42],
          [plus(o, -0.42), 0],
          [plus(o, 0.42), 0],
          [plus(o, 0.42), -1.42],
        ]);
      }
    mb.use(0xe6eaec, M.CONCRETE);
    sweep(mb, R, [
      [plus(o, -0.42), -1.42],
      [plus(o, -0.42), 0],
      [plus(o, 0.42), 0],
      [plus(o, 0.42), -1.42],
      [plus(o, -0.42), -1.42],
    ]);
    if (lod === 0) {
      mb.use(0x8f9fb2, M.PLAIN);
      for (const sd of [1, -1]) {
        rail(mb, R, plus(o, sd > 0 ? 0.42 : -0.5), plus(o, sd > 0 ? 0.5 : -0.42), -0.78, -0.62, sd > 0 ? 'tbl' : 'tbr');
      }
    }
  }
}
/** T-shaped columns under the beams. */
export function monoPiers(mb, out, P, s0, s1, lod, lat, env, style, sp = null, last = false) {
  if (sp) {
    railPiers(mb, out, P, s0, s1, lod, style, sp, last, env.meta);
    strongSpans(mb, P, s0, s1, lod, lat, 'monorail', style, sp);
    return;
  }
  const n = Math.max(1, Math.round((s1 - s0) / (lod === 2 ? 40 : 20))),
    L = (s1 - s0) / n;
  for (let i = 0; i < n; i++) {
    const s = s0 + (i + 0.5) * L;
    let ok = null;
    for (const t of [0, 2, -2, 4, -4, 6, -6, 8, -8]) {
      if (Math.abs(t) > L * 0.45) continue;
      const p = P.pt(s + t, 0);
      if (!env.road(p[0], p[2], 1.3, p[1] - 2, 0.86) && !env.track(p[0], p[2], p[1] - 3, 2.8, P.pc.line)) {
        ok = s + t;
        break;
      }
    }
    if (ok === null) continue;
    const q = P.at(ok),
      g = env.h(q.x, q.z),
      top = q.y - 1.46;
    if (top - g < 1) continue;
    const o = P.off(ok),
      a = o[0] + 0.95,
      b = o[o.length - 1] - 0.95;
    frame(mb, q);
    mb.use(C.conc, M.CONCRETE);
    if (lod === 2) {
      mb.box(-0.8, g - q.y - 1, -0.7, 0.8, -1.5, 0.7, box4);
      mb.pop();
      continue;
    }
    const w = 0.85,
      d = 0.75,
      yb = -1.46,
      ym = yb - 0.55,
      yl = yb - 1.7;
    mb.box(-w, g - q.y - 1.2, -d, w, yl, d, box4); // shaft, then a crosshead that tapers to its tips
    for (const z of [1, -1]) {
      const p = [
        [-w, yl],
        [w, yl],
        [a, ym],
        [a, yb],
        [b, yb],
        [b, ym],
      ].map(([x, y]) => [x, y, z * d]);
      for (let j = 1; j < 5; j++) z > 0 ? mb.tri(p[0], p[j], p[j + 1]) : mb.tri(p[0], p[j + 1], p[j]);
    }
    mb.quad([w, yl, d], [w, yl, -d], [a, ym, -d], [a, ym, d]);
    mb.quad([a, ym, d], [a, ym, -d], [a, yb, -d], [a, yb, d]);
    mb.quad([-w, yl, -d], [-w, yl, d], [b, ym, d], [b, ym, -d]);
    mb.quad([b, ym, -d], [b, ym, d], [b, yb, d], [b, yb, -d]);
    mb.quad([b, yb, d], [a, yb, d], [a, yb, -d], [b, yb, -d]);
    if (lod === 0) {
      mb.use(C.concS, M.CONCRETE).box(-w - 0.35, g - q.y - 1.2, -d - 0.35, w + 0.35, g - q.y + 0.3, d + 0.35);
      mb.use(style.paint, M.PLAIN);
      for (const x of [1, -1])
        mb.box(
          x > 0 ? w : -w - 0.025,
          g - q.y + 1.5,
          -0.35,
          x > 0 ? w + 0.025 : -w,
          g - q.y + 2.2,
          0.35,
          x > 0 ? 'XYyzZ' : 'xYyzZ',
        );
    }
    mb.pop();
  }
}

// ------------------------------------------------------------------------------------------------ bridges
/** Rail bridge over water: spans of about 60 m on river piers. The end piers are drawn half by each neighbour. */
export function bridge(mb, out, P, s0, s1, lod, lat, kind, style, env, ends, sp = null, last = false) {
  const L = s1 - s0,
    wl = natural(P, lat.wl),
    wr = natural(P, lat.wr),
    type = style.bridge,
    mono = kind === 'monorail',
    n = Math.max(1, Math.round(L / (type === 'girder' || mono ? 38 : type === 'arch' ? 75 : 60))),
    w = L / n,
    steel = !(kind === 'hsr' || mono),
    dt = deckTop(kind),
    bot = kind === 'hsr' ? -3.0 : mono ? -2.0 : type === 'girder' ? -2.5 : -1.65;
  const R = P.run(s0, s1, lat.step);
  if (mono) {
    if (lod < 2) {
      mb.use(style.paint, M.METAL_PANEL);
      for (const o of lat.o) rail(mb, R, plus(o, -0.6), plus(o, 0.6), -2.5, -1.42, 'tlrb');
    }
  } else if (kind === 'hsr') deck(mb, P, s0, s1, lod, lat, kind, style, { capA: ends[0], capB: ends[1] });
  else {
    // steel trough with walkways
    if (lod === 2) deck(mb, P, s0, s1, 2, lat, kind, style);
    else {
      const e = 2.0;
      mb.use(C.concS, M.METAL_PANEL);
      sweep(mb, R, [
        [plus(lat.o[0], e), dt],
        [wl, dt],
      ]);
      sweep(mb, R, [
        [(r) => -wr(r), dt],
        [plus(lat.o[lat.n - 1], -e), dt],
      ]);
      mb.use(style.paint, M.METAL_PANEL);
      sweep(mb, R, [
        [wl, dt],
        [wl, bot],
        [(r) => -wr(r), bot],
        [(r) => -wr(r), dt],
      ]);
      if (ends[0])
        cap(mb, R, 0, [
          [(r) => -wr(r), bot],
          [(r) => -wr(r), dt],
          [wl, dt],
          [wl, bot],
        ]);
      if (ends[1])
        cap(mb, R, 1, [
          [(r) => -wr(r), bot],
          [(r) => -wr(r), dt],
          [wl, dt],
          [wl, bot],
        ]);
      if (lod === 0) {
        mb.use(style.paint, M.PLAIN);
        if (type === 'girder') {
          panels(mb, P, s0, s1, 2.6, (q) => {
            for (const sd of [1, -1]) {
              frame(mb, q, sd * (sd > 0 ? wl(q) : wr(q)), 0, sd > 0 ? Math.PI / 2 : -Math.PI / 2);
              mb.box(-0.06, bot + 0.08, 0, 0.06, dt - 0.06, 0.14, 'xXYyZ');
              mb.pop();
            }
          });
        }
        for (const sd of [1, -1]) {
          const f = sd > 0 ? wl : wr;
          if (type !== 'girder') continue;
          mb.use(0xe8ecee, M.PLAIN);
          for (const y of [0.0, 0.45])
            rail(
              mb,
              R,
              (r) => sd * f(r) - 0.1 - (sd > 0 ? 0.03 : -0.13),
              (r) => sd * f(r) - 0.1 + (sd > 0 ? 0.03 : 0.19),
              y - 0.03,
              y + 0.03,
              'tlrb',
            );
          panels(mb, P, s0, s1, 2.6, (q) => {
            frame(mb, q, sd * f(q) + (sd > 0 ? -0.1 : 0.06));
            mb.box(-0.04, dt, -0.04, 0.04, 0.42, 0.04, box4);
            mb.pop();
          });
        }
      }
    }
  }
  if (steel && type !== 'girder') {
    const K = sp
      ? [s0, ...(sp.d || []).map((p) => p.s).filter((s) => s > s0 + 4 && s < s1 - 4), s1]
      : Array.from({ length: n + 1 }, (_, i) => s0 + i * w);
    for (let i = 1; i < K.length; i++) truss(mb, P, K[i - 1] + 0.35, K[i] - 0.35, lod, wl, wr, type, style);
  }
  if (lod === 2 && mono) return;
  const K = sp ? (sp.d || []).filter((p) => p.s >= s0 && (p.s < s1 || last)).map((p) => p.s) : null,
    dry = K ? K.length - 1 : n; // river piers
  for (let i = 0; i <= dry; i++) {
    const s = K ? K[i] : s0 + i * w,
      end = K ? 0 : i === 0 ? 1 : i === n ? -1 : 0,
      q = P.at(Math.min(s1, Math.max(s0, s))),
      a = mono ? 2.6 : wl(q) - 0.9,
      b = mono ? 2.6 : wr(q) - 0.9,
      bed = env.h(q.x, q.z),
      yt = mono ? -2.52 : bot - 0.02;
    if (q.y + yt - bed < 0.8) continue;
    if (!K && env.road(q.x, q.z, 1.5, q.y - 2)) continue;
    if (K && lod === 0)
      out.block({
        x: q.x + (q.nx * (a - b)) / 2,
        z: q.z + (q.nz * (a - b)) / 2,
        yaw: q.yaw,
        w: a + b + 0.6,
        d: 2.9,
        y0: bed - 1,
        y1: q.y + yt,
      });
    const half = 1.15,
      arcN = lod === 0 ? 5 : 2,
      prof = (g, w0) => {
        const p = [];
        const z0 = end > 0 ? 0 : -g,
          z1 = end < 0 ? 0 : g;
        if (end >= 0) {
          for (let j = 0; j <= arcN; j++) {
            const t = (j / arcN) * Math.PI * 0.5;
            p.push([a + w0 - g + g * Math.cos(t), g * Math.sin(t)]);
          }
          for (let j = 0; j <= arcN; j++) {
            const t = Math.PI / 2 + (j / arcN) * Math.PI * 0.5;
            p.push([-(b + w0) + g + g * Math.cos(t), g * Math.sin(t)]);
          }
        } else p.push([a + w0, 0], [-(b + w0), 0]);
        if (end <= 0) {
          for (let j = end < 0 ? 1 : 0; j <= arcN; j++) {
            const t = Math.PI + (j / arcN) * Math.PI * 0.5;
            p.push([-(b + w0) + g + g * Math.cos(t), g * Math.sin(t)]);
          }
          for (let j = 0; j <= arcN - (end < 0 ? 1 : 0); j++) {
            const t = Math.PI * 1.5 + (j / arcN) * Math.PI * 0.5;
            p.push([a + w0 - g + g * Math.cos(t), g * Math.sin(t)]);
          }
        }
        void z0;
        void z1;
        return p.filter((v, j) => j === 0 || Math.hypot(v[0] - p[j - 1][0], v[1] - p[j - 1][1]) > 0.01);
      };
    frame(mb, q);
    mb.use(C.concD, M.CONCRETE);
    const shaft = prof(half, 0),
      head = prof(half + 0.25, 0.25),
      sides = (p, y0, y1) => {
        const m = p.length;
        for (let j = 0; j < m; j++) {
          const u = p[j],
            v = p[(j + 1) % m];
          if (end && Math.abs(u[1]) < 1e-6 && Math.abs(v[1]) < 1e-6) continue;
          mb.quad([v[0], y0, v[1]], [u[0], y0, u[1]], [u[0], y1, u[1]], [v[0], y1, v[1]]);
        }
      };
    sides(shaft, bed - q.y - 2, yt - 0.7);
    mb.use(C.conc, M.CONCRETE);
    sides(head, yt - 0.7, yt);
    mb.poly(head, yt, true);
    mb.poly(head, yt - 0.7, false);
    mb.pop();
  }
}
/** One through truss or tied arch from a to b. */
function truss(mb, P, a, b, lod, wl, wr, type, style) {
  const L = b - a,
    n = Math.max(4, Math.round(L / 7.2)),
    low = -1.2,
    H = 7.1,
    m2 = P.at((a + b) / 2),
    hex = style.paint;
  mb.use(hex, M.PLAIN);
  const top = (t) =>
      type === 'arch'
        ? low + 0.4 + Math.max(9.5, L / 6.2) * (1 - (2 * t - 1) ** 2)
        : type === 'camel'
          ? H + 2.6 * (1 - (2 * t - 1) ** 2)
          : H,
    X = (sd, t, y) => {
      const s = a + L * t,
        q = P.at(s, false),
        d = sd * ((sd > 0 ? wl(q) : wr(q)) + 0.32);
      return [q.x + q.nx * d, q.y + y, q.z + q.nz * d];
    };
  if (lod === 2) {
    for (const sd of [1, -1])
      for (let i = 1; i < 4; i++)
        if (type === 'arch' || i < 3) {
          const t0 = type === 'arch' ? (i - 1) / 3 : i === 1 ? 0.08 : 0.5,
            t1 = type === 'arch' ? i / 3 : i === 1 ? 0.5 : 0.92;
          mb.beam(X(sd, t0, top(t0)), X(sd, t1, top(t1)), 0.8, 0.8, false);
        }
    return;
  }
  const th = lod ? 0.6 : 0.5;
  for (const sd of [1, -1]) {
    mb.beam(X(sd, 0, low), X(sd, 0.5, low), th, 0.75, false);
    mb.beam(X(sd, 0.5, low), X(sd, 1, low), th, 0.75, false);
    if (type === 'arch') {
      const k = lod ? 8 : n * 2;
      for (let i = 0; i < k; i++)
        mb.beam(X(sd, i / k, top(i / k)), X(sd, (i + 1) / k, top((i + 1) / k)), 0.56, 0.95, i === 0 || i === k - 1);
      if (lod === 0)
        for (let i = 1; i < n; i++)
          mb.beam(X(sd, i / n, low + 0.36), X(sd, i / n, top(i / n) - 0.4), 0.16, 0.16, false);
      continue;
    }
    for (let i = 0; i < n; i++) {
      const t0 = i / n,
        t1 = (i + 1) / n;
      if (i > 0 && i < n - 1) mb.beam(X(sd, t0, top(t0)), X(sd, t1, top(t1)), th, 0.55, false);
      const up = i % 2 === 0,
        w = up ? 0.36 : 0.3,
        first = i === 0,
        last = i === n - 1; // Warren diagonals, inclined end posts
      if (first) mb.beam(X(sd, 0, low + 0.2), X(sd, t1, top(t1)), 0.46, 0.5, false);
      else if (last) mb.beam(X(sd, t0, top(t0)), X(sd, 1, low + 0.2), 0.46, 0.5, false);
      else if (up) mb.beam(X(sd, t0, low + 0.3), X(sd, t1, top(t1) - 0.2), w, w, false);
      else mb.beam(X(sd, t0, top(t0) - 0.2), X(sd, t1, low + 0.3), w, w, false);
      if (lod === 0 && i > 0) mb.beam(X(sd, t0, low + 0.36), X(sd, t0, top(t0) - 0.26), 0.24, 0.24, false);
    }
  }
  const st = lod ? 2 : 1;
  for (let i = 1; i < n; i += st) {
    const t = i / n,
      y = top(t);
    if (y < 6.6) continue;
    mb.beam(X(1, t, y), X(-1, t, y), 0.32, 0.4, false);
    if (lod === 0 && i < n - 1 && top((i + 1) / n) > 6.6) {
      const t1 = (i + 1) / n;
      mb.beam(X(1, t, y + 0.02), X(-1, t1, top(t1) + 0.02), 0.18, 0.18, false);
      mb.beam(X(-1, t, y - 0.16), X(1, t1, top(t1) - 0.16), 0.18, 0.18, false);
    }
  }
  void m2;
}

// ------------------------------------------------------------------------------------------------ overhead line
const HC = 5.1,
  HM = 6.05,
  HB = 6.75,
  HP = 7.35;
export const wireSeg = (mb, a, b, r) => {
  let dx = b[0] - a[0],
    dz = b[2] - a[2];
  const l = Math.hypot(dx, dz);
  if (l < 1e-3) {
    const q = [
      [r, 0],
      [-r * 0.5, r * 0.87],
      [-r * 0.5, -r * 0.87],
    ];
    for (let i = 0; i < 3; i++) {
      const u = q[i],
        v = q[(i + 1) % 3],
        y0 = Math.min(a[1], b[1]),
        y1 = Math.max(a[1], b[1]);
      mb.quad(
        [a[0] + v[0], y0, a[2] + v[1]],
        [a[0] + u[0], y0, a[2] + u[1]],
        [a[0] + u[0], y1, a[2] + u[1]],
        [a[0] + v[0], y1, a[2] + v[1]],
      );
    }
    return;
  }
  dx /= l;
  dz /= l;
  const q = [
      [0, r],
      [-0.87 * r, -0.5 * r],
      [0.87 * r, -0.5 * r],
    ],
    P = (p, k) => [p[0] - dz * q[k][0], p[1] + q[k][1], p[2] + dx * q[k][0]];
  for (let i = 0; i < 3; i++) {
    const j = (i + 1) % 3;
    mb.quad(P(a, i), P(a, j), P(b, j), P(b, i));
  }
};
/** Masts every 45 to 50 m with portals or cantilevers, contact wire, messenger wire and droppers.
 *  skip(s) tells where a roof carries the wires instead. */
export function overhead(
  mb,
  P,
  lod,
  kind,
  style,
  { base, roofed, bridgeType, skip = () => false, trussed = () => false },
) {
  if (!P.k.wire || lod === 2) return;
  const has = (s) => P.has(s) && (!P.wire || (s > P.wire[0] && s < P.wire[1]));
  const L = P.len,
    n = Math.max(1, Math.round(L / 48)),
    S = Array.from({ length: n }, (_, i) => {
      const s = ((i + 0.5) * L) / n;
      for (const q of P.sta)
        if (Math.abs(s - q.c) < q.len / 2) {
          const r = ((((s - q.c) % 10) + 10) % 10) - 5;
          if (Math.abs(r) < 0.4) return s - r + (r < 0 ? -0.5 : 0.5);
        }
      /* beside the ribs and columns of a hall */ for (const q of P.sta)
        for (const e of [-1, 1]) {
          const z = q.c + (e * q.len) / 2;
          if (Math.abs(s - z) < 0.8) return z + e * 0.9;
        }
      return s;
    }) /* no mast in the railing at the end of a platform */,
    nT = P.tracks,
    tall = kind === 'hsr' ? 0.35 : 0;
  for (const s of S) {
    if (!has(s) || skip(s)) continue;
    const q = P.at(s),
      o = P.off(s),
      st = P.station(s),
      out = P.k.out,
      truss = trussed(s) || (bridgeType && bridgeType !== 'girder' && bridgeType !== 'mono');
    if (roofed(s)) {
      if (lod === 0)
        for (const d of o) {
          frame(mb, q, d);
          mb.use(style.pole, M.PLAIN).box(-0.05, HM + 0.03, -0.05, 0.05, roofed(s), 0.05, box4);
          arm(mb, 0);
          mb.pop();
        }
      continue;
    }
    const plat = (sd) => (st ? base(s, sd) : null),
      dl = plat(1)?.d ?? Math.min(o[0] + out - 0.5, q.L),
      dr = plat(-1)?.d ?? Math.min(-o[nT - 1] + out - 0.5, q.R),
      hasL = q.L > o[0] + 2.4,
      hasR = q.R > -o[nT - 1] + 2.4;
    if (truss) {
      if (lod === 0)
        for (const d of o) {
          frame(mb, q, d);
          mb.use(style.pole, M.PLAIN).box(-0.04, HC - 0.02, -0.04, 0.04, HM, 0.04, box4);
          mb.pop();
        }
      continue;
    }
    const w = lod ? 0.2 : kind === 'hsr' ? 0.17 : 0.14,
      single = nT === 1,
      yb = (sd) => plat(sd)?.y ?? base(s, sd)?.y ?? -0.62;
    frame(mb, q);
    mb.use(style.pole, M.METAL_PANEL);
    const poleL = hasL,
      poleR = hasR && !single;
    const clr = (d, E) =>
        d +
        ([0, -0.055, 0.055, -0.11, 0.11].find((k) =>
          [E, E - 0.22, E - 0.35, E - 0.75].every(
            (f) => Math.min(Math.abs(d + k + w - f), Math.abs(d + k - w - f)) > 0.025,
          ),
        ) ?? 0),
      pl = clr(dl, q.L),
      pr = clr(dr, q.R);
    /* never in one plane with the parapet or the cable trough behind it */ if (poleL)
      mb.box(pl - w, yb(1), -w, pl + w, HP + tall, w);
    if (poleR) mb.box(-pr - w, yb(-1), -w, -pr + w, HP + tall, w);
    mb.use(style.pole, M.PLAIN);
    if (style.portal && !single && (hasL || hasR)) {
      const x0 = hasR ? -dr + w : -Math.min(q.R, dr + 0.6),
        x1 = hasL ? dl - w : Math.min(q.L, dl + 0.6);
      if (nT > 2) {
        for (const y of [HB - 0.28, HB + 0.28]) mb.box(x0, y - 0.05, -0.05, x1, y + 0.05, 0.05, 'yYzZ');
        if (lod === 0) {
          const k = Math.round((x1 - x0) / 0.95);
          for (let i = 0; i < k; i++)
            mb.beam(
              [x0 + ((x1 - x0) * i) / k, HB + (i % 2 ? 0.24 : -0.24), 0],
              [x0 + ((x1 - x0) * (i + 1)) / k, HB + (i % 2 ? -0.24 : 0.24), 0],
              0.05,
              0.05,
              false,
            );
        }
      } else mb.box(x0, HB - 0.09, -0.09, x1, HB + 0.09, 0.09, 'yYzZ');
      if (lod === 0)
        for (const d of o) {
          mb.box(d - 0.04, HM + 0.02, -0.04, d + 0.04, HB - (nT > 2 ? 0.33 : 0.09), 0.04, box4);
          arm(mb, d);
        }
    } else if (lod === 0 || single)
      o.forEach((d, i) => {
        const left = single || i < nT / 2,
          on = left ? poleL : poleR,
          x = left ? dl - w : -dr + w;
        if (!on) return;
        const c = [d, HM, 0];
        mb.beam([x, HM + 0.45, 0], c, 0.07, 0.07, false);
        mb.beam([x, HC + 0.25, 0], [d + (x - d) * 0.25, HM + 0.1, 0], 0.07, 0.07, false);
        arm(mb, d);
      });
    mb.pop();
  }
  if (lod) return; // wires run along the track centre; each piece ends half way between two masts at the lowest point of the messenger
  mb.use(C.wire, M.PLAIN);
  const X = [-L / n / 2, ...S, L + L / n / 2],
    gap = L / n;
  for (let i = 0; i < nT; i++)
    for (let k = 0; k < X.length - 1; k++) {
      const a = Math.max(0, X[k]),
        b = Math.min(L, X[k + 1]),
        m = Math.max(2, Math.round((b - a) / 8));
      let pc = null,
        pm = null;
      for (let j = 0; j <= m; j++) {
        const s = a + ((b - a) * j) / m,
          t = (s - X[k]) / gap,
          d = P.offI(i, s),
          sag = HM - 0.62 * 4 * t * (1 - t),
          q = P.at(s, false),
          c = [q.x + q.nx * d, q.y + HC, q.z + q.nz * d],
          g = [c[0], q.y + sag, c[2]];
        const ok = has(Math.min(s, L - 1e-3));
        if (pc && ok) {
          wireSeg(mb, pc, c, 0.022);
          wireSeg(mb, pm, g, 0.018);
          if (j < m) wireSeg(mb, c, g, 0.012);
        }
        pc = ok ? c : null;
        pm = g;
      }
    }
  const fd = (sd) => {
    let p = null;
    for (let k = 0; k <= n * 4; k++) {
      const s = (L * k) / (n * 4),
        t = (((s / gap + 0.5) % 1) + 1) % 1,
        q = P.at(s, false),
        o = P.off(s),
        w = sd > 0 ? Math.min(o[0] + P.k.out - 0.5, q.L) : -Math.min(-o[nT - 1] + P.k.out - 0.5, q.R),
        st = P.station(s),
        d = st ? sd * (base(s, sd)?.d ?? Math.abs(w)) : w,
        ok =
          has(Math.min(s, P.s1 - 0.01)) &&
          !roofed(s) &&
          !trussed(s) &&
          (sd > 0 ? q.L > o[0] + 2.4 : q.R > -o[nT - 1] + 2.4),
        y = HP + tall + 0.08 - 0.7 * 4 * t * (1 - t) + 0.0,
        c = ok ? [q.x + q.nx * d, q.y + y, q.z + q.nz * d] : null;
      if (p && c) wireSeg(mb, p, c, 0.02);
      p = c;
    }
  };
  if (!bridgeType || bridgeType === 'girder') {
    fd(1);
    if (nT > 1) fd(-1);
  }
}
/** Registration arm that holds the contact wire over a track. */
function arm(mb, d) {
  mb.beam([d + 0.55, HM - 0.05, 0], [d, HC + 0.05, 0], 0.045, 0.045, false);
}

// ------------------------------------------------------------------------------------------------ trackside equipment
/** Colour light signals, speed boards, kilometre posts and relay boxes. */
export function trackside(mb, P, kind, style, floor) {
  const L = P.len,
    k = hashN(style.h, P.pc.i0);
  if (kind === 'monorail' || kind === 'tram' || kind === 'funicular' || L < 60) return;
  const o = P.off(L / 2),
    nT = o.length;
  const put = (s, sd, f) => {
    if (!P.has(s) || P.station(s)) return;
    const q = P.at(s),
      of = P.off(s),
      d = sd > 0 ? of[0] + 2.2 : of[nT - 1] - 2.2;
    if ((sd > 0 ? q.L : q.R) < Math.abs(d) + 0.5) return;
    frame(mb, q, d, 0, 0);
    f();
    mb.pop();
  };
  const signal = (dir) => {
    mb.use(0x8f9aa8, M.PLAIN).box(-0.06, floor, -0.06, 0.06, 4.35, 0.06);
    mb.use(0x46536b, M.PLAIN).box(-0.26, 2.9, -0.12, 0.26, 4.2, 0.12, 'xXyYzZ');
    const z = dir * 0.125;
    for (let i = 0; i < 4; i++) {
      const on = i === 1;
      mb.use(on ? 0x35d08a : [0xd89a3a, 0, 0x9c4a42, 0x8a7a3c][i], on ? M.EMISSIVE : M.PLAIN, 160);
      const y = 3.98 - i * 0.29,
        r = 0.095,
        p = [];
      for (let j = 0; j < 8; j++) {
        const a = (j / 8) * Math.PI * 2;
        p.push([Math.cos(a) * r, y + Math.sin(a) * r, z + dir * 0.03]);
      }
      for (let j = 1; j < 7; j++) dir > 0 ? mb.tri(p[0], p[j], p[j + 1]) : mb.tri(p[0], p[j + 1], p[j]);
    }
    mb.use(0xf4f4f0, M.PLAIN).box(-0.2, 2.45, -0.02, 0.2, 2.8, 0.02, 'xXyYzZ');
  };
  if (kind !== 'hsr' && L > 120) {
    put(L * 0.36, 1, () => signal(-1));
    if (nT > 1) put(L * 0.64, -1, () => signal(1));
  }
  put(L * 0.18, 1, () => {
    mb.use(0xf4f4f0, M.PLAIN).box(-0.09, floor, -0.09, 0.09, floor + 0.9, 0.09);
    mb.use(0x46536b, M.PLAIN).box(-0.06, floor + 0.45, -0.125, 0.06, floor + 0.75, -0.115, 'z');
  }); // distance post
  put(L * 0.82, -1, () => {
    mb.use(pick([0xdfe4e2, 0xc9d8d2, 0xe6dfcf], k), M.METAL_PANEL).box(-0.35, floor, -0.55, 0.35, floor + 1.35, 0.55);
    mb.use(C.concS, M.PLAIN).box(-0.42, floor + 1.35, -0.62, 0.42, floor + 1.43, 0.62, 'xXyYzZ');
  }); // relay box
  if (k % 3 === 0)
    put(L * 0.55, 1, () => {
      mb.use(0x8f9aa8, M.PLAIN).box(-0.04, floor, -0.04, 0.04, 1.5, 0.04);
      mb.use(0xf2c33c, M.PLAIN).box(-0.28, 1.5, -0.03, 0.28, 2.0, 0.03, 'xXyYzZ');
    }); // speed board
}
