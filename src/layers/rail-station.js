// Stations: platforms, roofs, stairs, concourses, footbridges, name boards. u = arc distance from the station centre, so the
// pieces of a line that meet inside a station continue each other exactly. A part at one place belongs to the piece that holds it.
import { M } from '../../core/matids.js';
import { hashN, hashStr, hash01 } from '../../core/rng.js';
import { cell, rectUV, canWrite } from '../../core/roadsignatlas.js';
import { platforms } from './rail-geom.js';
import { footbridge } from './rail-extra.js';
import { sweep, rail, cap, frame } from './rail-path.js';
import { C, deckTop, deckLow, pick } from './rail-track.js';

export const slabLow = (kind) => (kind === 'monorail' ? -2.04 : -1.06); // underside of the deck edge and of the platform wings
const ROOFS = [0xb9d7e6, 0xf2f4f6, 0xa9c4d8, 0x9dbfa2, 0xc3ccd2, 0xd8e2ea];
/** All decisions about a station, the same on every piece and level of detail. */
export function design(P, st, kind, line) {
  const h = hashStr(line + '/' + st.name),
    n = P.tracks,
    big = st.rank >= 4 || st.width >= 30,
    el = P.pc.st === 'V' || P.pc.st === 'B',
    top = P.k.pf;
  const small =
      (kind === 'private' || kind === 'main') && !el && n === 2 && st.rank < 2 && st.platform !== 'island' && h % 5 < 2,
    roof = small
      ? 'gable'
      : kind === 'tram' || kind === 'funicular'
        ? 'none'
        : kind === 'mountain'
          ? 'gable'
          : kind === 'hsr'
            ? pick(['hall', 'vault'], h, 1)
            : kind === 'monorail'
              ? 'vault'
              : big
                ? pick(['vault', 'hall', 'canopy', 'hall'], h, 1)
                : 'canopy',
    half = st.len / 2,
    wide = roof === 'vault' || roof === 'hall';
  const cov = wide
    ? half - (kind === 'hsr' ? half * 0.25 : 4)
    : roof === 'gable'
      ? Math.min(half, 22)
      : Math.max(24, half * (0.55 + 0.4 * hash01(h, 2)));
  return {
    h,
    el,
    top,
    roof,
    wide,
    half,
    cov,
    big,
    cc: el ? Math.min(half - 12, 20 + 10 * Math.min(4, st.rank)) : 0,
    doors: kind === 'loop' || kind === 'hsr' || kind === 'monorail' || (kind === 'main' && h % 2 === 0),
    hexRoof: pick(ROOFS, h, 3),
    frameHex: pick([0xf2f4f6, 0xe4eaee, 0xcfe0e6, 0xdfe6da], h, 4),
    floor: pick([0xd6d5cf, 0xcfd3d6, 0xdcd3c6, 0xd3d8d4], h, 5),
    wall: pick([0xf4f1ea, 0xe3e8ec, 0xede7db, 0xdce6e2, 0xe9d9c3], h, 6),
    spring: top + 4.3,
    bridge: !el && kind !== 'tram' && kind !== 'mountain' && kind !== 'funicular' && n > 1,
    small,
  };
}
/** Platforms with the free width of this piece taken into account. */
export function layout(P, st, kind) {
  let L = 60,
    R = 60;
  for (const q of P.v)
    if (Math.abs(q.s - st.c) < st.len / 2 + 25) {
      L = Math.min(L, q.L);
      R = Math.min(R, q.R);
    }
  const p = platforms(kind, P.pc.tracks, st, L, R);
  return { p, L: p.find((q) => q.side === 1), R: p.find((q) => q.side === -1), lim: [L, R] };
}
const vaultY = (D, c, w, d) => {
  const r = Math.min(7.2, w * 0.44),
    t = Math.max(-1, Math.min(1, (d - c) / w));
  return D.spring + r * Math.sqrt(1 - t * t * 0.96) - r * 0.2;
};
const span = (Y, wl, wr) => {
  const a = (Y.L ? Y.L.hi : wl) + 0.35,
    b = (Y.R ? -Y.R.lo : wr) + 0.35;
  return { a, b, c: (a - b) / 2, w: (a + b) / 2 };
};
/** Height that can carry the wires at arc s, or 0 where no big roof covers the tracks. */
export function roofOver(P, kind, line, designs, layouts, wl, wr) {
  return (s, d = 0) => {
    const st = P.station(s);
    if (!st) return 0;
    const D = designs.get(st.id);
    if (!D.wide || Math.abs(s - st.c) > D.cov) return 0;
    if (D.roof === 'hall') return D.top + 6.6;
    const g = span(layouts.get(st.id), wl, wr);
    return vaultY(D, g.c, g.w, d) - 0.35;
  };
}

const steps = (mb, W, x0, z0, dir, y1, y0, hex, { from = 0, land = true } = {}) => {
  // stair in a local frame: from height y1 at z0 down to y0 while z moves in direction dir. from = 1: the first riser belongs to the wall above, land = false: the lowest step is the floor
  const n = Math.max(2, Math.ceil((y1 - y0) / 0.18)),
    r = (y1 - y0) / n,
    t = 0.3;
  mb.use(hex, M.CONCRETE);
  for (let i = 0; i < n; i++) {
    const y = y1 - r * (i + 1),
      a = z0 + dir * t * i,
      b = a + dir * t;
    if (i < n - 1 || land)
      mb.box(x0, y - 0.1, Math.min(a, b), x0 + W, y + (i === n - 1 ? 0.056 : 0), Math.max(a, b), 'Y');
    if (i >= from) mb.box(x0, y, dir > 0 ? a - 0.1 : a, x0 + W, y + r, dir > 0 ? a : a + 0.1, dir > 0 ? 'Z' : 'z');
  }
  return n * t;
};
const quad2 = (mb, a, b, c, d) => {
  mb.quad(a, b, c, d);
  mb.quad(d, c, b, a);
};
/** Characters of a name as a row of blue plates, centred, facing +z of the current frame. Returns the width. */
export function nameRow(mb, name, size, y, end = '站') {
  const s = name + end,
    w = size * s.length;
  if (!canWrite(s)) {
    if (!end) return 0;
    mb.sign('h', hashStr(name) % 128, 0, y, 0, w, size);
    return w;
  }
  mb.use(0xffffff, M.ROADSIGN);
  [...s].forEach((ch, i) => {
    const [u0, v0, u1, v1] = rectUV(cell.glyph(ch)),
      x = -w / 2 + i * size;
    mb.quad(
      [x, y - size / 2, 0],
      [x + size, y - size / 2, 0],
      [x + size, y + size / 2, 0],
      [x, y + size / 2, 0],
      [
        [u0, v1],
        [u1, v1],
        [u1, v0],
        [u0, v0],
      ],
    );
  });
  return w;
}
function strip(mb, name, x, y, z, w) {
  const r = name && cell.station(name);
  if (!r) return false;
  const [u0, v0, u1, v1] = rectUV(r, 2),
    h = w * 0.375;
  mb.use(0xffffff, M.ROADSIGN);
  mb.quad(
    [x - w / 2, y - h / 2, z],
    [x + w / 2, y - h / 2, z],
    [x + w / 2, y + h / 2, z],
    [x - w / 2, y + h / 2, z],
    [
      [u0, v1],
      [u1, v1],
      [u1, v0],
      [u0, v0],
    ],
  );
  return true;
}
/** Platform name board, front = +z, y = lower edge. Name, line colour, previous and next station. */
export function board(mb, st, y, w, hex, faces = 'xXyYZ') {
  const h = w * 0.375,
    b = w * 0.13;
  mb.use(0xf6f6f2, M.PLAIN).box(-w / 2 - 0.06, y, -0.05, w / 2 + 0.06, y + h + b + 0.12, 0, faces);
  mb.use(hex, M.PLAIN);
  mb.quad(
    [-w / 2, y + 0.05, 0.022],
    [w / 2, y + 0.05, 0.022],
    [w / 2, y + 0.05 + b, 0.022],
    [-w / 2, y + 0.05 + b, 0.022],
  );
  if (!strip(mb, st.name, 0, y + 0.07 + b + h / 2, 0.022, w))
    mb.sign('h', hashStr(st.name) % 128, 0, y + 0.07 + b + h / 2, 0.022, w * 0.9);
  strip(mb, st.prev, -w * 0.36, y + 0.05 + b / 2, 0.044, w * 0.24);
  strip(mb, st.next, w * 0.36, y + 0.05 + b / 2, 0.044, w * 0.24);
}

/** Everything of station st between arcs a and b of path P. */
export function station(mb, out, P, st, a, b, lod, lat, kind, style, env, D, Y, color, head = null) {
  const c = st.c,
    dt = deckTop(kind),
    low = slabLow(kind),
    top = D.top,
    h = D.half,
    inU = (u) => u + c >= a && u + c < b,
    fn = (g) => (r) => (typeof g === 'function' ? g(r) : g),
    wl = fn(lat.wl),
    wr = fn(lat.wr),
    first = Math.abs(a - (c - h)) < 0.6,
    last = Math.abs(b - (c + h)) < 0.6,
    tram = kind === 'tram';
  const mid = P.at((a + b) / 2, false),
    cen = P.at(Math.max(P.s0, Math.min(P.s1, c)));
  mb.setSeed(D.h & 255);
  if (lod === 2) {
    coarse(mb, P, a, b, D, Y, kind, wl, wr, dt, low, env, mid);
    return;
  }
  // stairs: on elevated side platforms they run down to the street under the wing, on islands into the concourse
  const holes = [];
  if (!tram && kind !== 'mountain')
    for (const p of Y.p) {
      if (D.bridge) continue;
      const sd = p.side || 1,
        w = p.hi - p.lo;
      for (const dir of D.half >= 70 ? [1, -1] : [1])
        if (p.side && D.el) {
          const wing = p.side > 0 ? p.hi - wl(mid) : -p.lo - wr(mid),
            edge = p.side > 0 ? p.hi : -p.lo;
          if (wing < 3.2) {
            if (w > 4.4)
              holes.push({ p, dir, u0: 7, len: 6.8, d0: sd * (edge - 2.9), d1: sd * (edge - 0.6), pit: true });
          } else {
            const d0 = Math.max(edge - 3.3 - (wing > 5.2 ? 1.5 : 0), edge - w + 1.3);
            if (edge - 1.05 - d0 > 0.9)
              holes.push({
                p,
                dir,
                u0: 7,
                len: 7.8,
                d0: sd * d0,
                d1: sd * (edge - 1.05),
                esc: wing > 5.2 && w > 5.4,
                sd,
              });
          }
        } /* never into the yellow line at the track */ else if (D.el && w > 4.6) {
          const m = (p.lo + p.hi) / 2,
            q = Math.min(1.9, w / 2 - 1.5);
          holes.push({ p, dir, u0: 10, len: 7.4, d0: m - q, d1: m + q, pit: true, esc: q > 1.7 });
        }
    }
  for (const q of holes) {
    if (q.d0 > q.d1) [q.d0, q.d1] = [q.d1, q.d0];
    q.a = c + Math.min(q.dir * q.u0, q.dir * (q.u0 + q.len));
    q.b = q.a + q.len;
  }
  const cutsAt = (lo, hi, xs) => [lo, ...xs.filter((x) => x > lo + 0.05 && x < hi - 0.05).sort((x, y) => x - y), hi];

  for (const p of Y.p) {
    const S = cutsAt(
        a,
        b,
        holes.filter((q) => q.p === p).flatMap((q) => [q.a, q.b]),
      ),
      isl = p.side === 0,
      x = (t) => (p.side >= 0 ? p.lo + t : p.hi - t),
      out1 = p.side >= 0 ? p.hi : p.lo;
    for (let i = 1; i < S.length; i++) {
      const R = P.run(S[i - 1], S[i]),
        m = (S[i - 1] + S[i]) / 2,
        hole = holes.find((q) => q.p === p && m > q.a && m < q.b),
        flat = (d0, d1, hex, mat, y = top) => {
          const l = Math.min(d0, d1),
            r = Math.max(d0, d1);
          if (r - l > 0.02) {
            mb.use(hex, mat);
            sweep(mb, R, [
              [l, y],
              [r, y],
            ]);
          }
        };
      const E = isl
        ? [
            [p.lo, 1],
            [p.hi, -1],
          ]
        : [[x(0), p.side]];
      for (const [e, s] of E) {
        if (lod === 0) {
          flat(e, e + s * 0.3, 0xf1f1ec, M.CONCRETE);
          flat(e + s * 0.3, e + s * 0.85, D.floor, M.PAVING);
          flat(e + s * 0.85, e + s * 1.15, 0xf0ce4a, M.PLAIN);
        }
        mb.use(tram ? 0xdcdcd6 : C.concD, M.CONCRETE);
        const w = [
          [e, tram ? -0.2 : dt],
          [e, top],
        ];
        sweep(mb, R, s > 0 ? w : w.slice().reverse());
      }
      const i0 = lod === 0 ? 1.15 : 0,
        m0 = isl ? p.lo + i0 : p.side > 0 ? p.lo + i0 : p.lo,
        m1 = isl ? p.hi - i0 : p.side > 0 ? p.hi : p.hi - i0;
      if (hole) {
        if (hole.d0 > m0) flat(m0, hole.d0, D.floor, M.PAVING);
        if (m1 > hole.d1) flat(hole.d1, m1, D.floor, M.PAVING);
      } else flat(m0, m1, D.floor, M.PAVING);
      if (!isl) {
        // outer edge: fascia down to the wing soffit or to the ground
        const w = p.side > 0 ? wl : wr,
          o = (t) => out1 + p.side * t,
          lay = (q) => (p.side > 0 ? q : q.slice().reverse()),
          bot = D.el
            ? low
            : (r) => Math.min(tram ? -0.3 : -1, env.h(r.x + r.nx * o(0.1), r.z + r.nz * o(0.1)) - r.y - 0.6);
        mb.use(tram ? 0xdcdcd6 : D.wall, M.CONCRETE);
        sweep(
          mb,
          R,
          lay([
            [out1, top],
            [out1, bot],
          ]),
        );
        if (D.el && Math.abs(out1) > w(mid) + 0.05) {
          mb.use(C.concS, M.CONCRETE);
          const s0 = (r) => p.side * w(r);
          if (hole && !hole.pit) {
            const n0 = p.side > 0 ? hole.d0 : hole.d1,
              n1 = p.side > 0 ? hole.d1 : hole.d0;
            sweep(
              mb,
              R,
              lay([
                [n0, low],
                [s0, low],
              ]),
            );
            sweep(
              mb,
              R,
              lay([
                [out1, low],
                [n1, low],
              ]),
            );
          } else
            sweep(
              mb,
              R,
              lay([
                [out1, low],
                [s0, low],
              ]),
            );
        }
        if (D.el && lod === 0) {
          mb.use(color, M.PLAIN);
          const q = [o(0), o(0.03)];
          rail(mb, R, Math.min(...q), Math.max(...q), top - 0.62, top - 0.3, p.side > 0 ? 'tlb' : 'trb');
        }
        if (!D.el && !tram && lod < 2 && P.pc.st === 'U') {
          const hi = (r) =>
            Math.max(env.h(r.x + r.nx * o(0.6), r.z + r.nz * o(0.6)), env.h(r.x + r.nx * o(2.5), r.z + r.nz * o(2.5))) -
            r.y +
            0.35;
          if (R.some((r) => hi(r) > top + 0.4)) {
            const t = (r) => Math.max(top + 0.02, hi(r));
            mb.use(0xcbd3da, M.WALL_STAIN);
            sweep(
              mb,
              R,
              lay([
                [o(0.05), top - 0.05],
                [o(0.05), t],
                [o(0.32), t],
                [o(0.32), (r) => t(r) - 1.5],
              ]),
            );
          }
        }
        if (!tram) screen(mb, P, R, S[i - 1], S[i], p, D, lod, kind, out1, st, c, env);
      }
      if (lod === 0)
        out.walk([P.pt(S[i - 1], p.lo, top), P.pt(S[i], p.lo, top), P.pt(S[i], p.hi, top), P.pt(S[i - 1], p.hi, top)]);
    }
    const R = P.run(a, b);
    for (const [on, e] of [
      [first, 0],
      [last, 1],
    ])
      if (on) {
        mb.use(D.el ? D.wall : C.concD, M.CONCRETE);
        const w = p.side > 0 ? wl : (r) => -wr(r),
          y0 = D.el ? dt : tram ? -0.3 : -1.6;
        cap(mb, R, e, [
          [p.lo, y0],
          [p.lo, top],
          [p.hi, top],
          [p.hi, y0],
        ]);
        if (D.el && !isl && Math.abs(out1) > Math.abs(w(mid)) + 0.05)
          cap(mb, R, e, [
            [out1, low],
            [out1, dt],
            [w, dt],
            [w, low],
          ]);
        if (lod === 0 && !tram && head !== e) {
          const q = P.at(e ? b - 0.25 : a + 0.25);
          frame(mb, q);
          railing(mb, p.lo + 0.4, p.hi - (isl ? 0.4 : 0.2), top);
          mb.pop();
        }
      }
    if (kind === 'hsr' && p.side) {
      mb.use(C.concS, M.CONCRETE);
      sweep(
        mb,
        R,
        p.side > 0
          ? [
              [p.lo - 0.62, dt],
              [p.lo + 0.03, dt],
            ]
          : [
              [p.hi - 0.03, dt],
              [p.hi + 0.62, dt],
            ],
      );
    }
    if (D.doors && !tram) edgeDoors(mb, P, a, b, c, p, top, lod, color, h);
  }
  for (const q of holes)
    if (lod === 0 && inU(q.dir * (q.u0 + q.len / 2))) stairs(mb, out, P, q, D, st, kind, env, color, low);
  if (D.wide) bigRoof(mb, P, a, b, c, D, Y, lod, wl, wr, kind, color, st, dt);
  else if (D.roof === 'canopy' || D.roof === 'gable')
    for (const p of Y.p) canopy(mb, P, a, b, c, D, p, lod, D.bridge ? 9 : 0);
  if (lod === 0 && !tram) furniture(mb, out, P, a, b, c, D, Y, st, kind, color, holes);
  if (tram) {
    tramStop(mb, out, P, a, b, c, D, Y, st, color, lod);
    return;
  }
  if (D.el) concourse(mb, out, P, a, b, c, D, Y, st, kind, lod, wl, wr, env, color, low, style);
  else if (D.small) {
    if (inU(0)) {
      footbridge(mb, out, P, D, Y, cen, lod);
      house(mb, out, P, D, Y, st, lod, color, env, cen);
    }
  } else if (D.bridge) {
    if (inU(0)) overbridge(mb, out, P, D, Y, st, lod, wl, wr, color, env, cen);
  } else if (inU(0)) house(mb, out, P, D, Y, st, lod, color, env, cen);
}
/** lod 2: platforms and roof as plain solids. */
function coarse(mb, P, a, b, D, Y, kind, wl, wr, dt, low, env, mid) {
  const R = P.run(a, b);
  for (const p of Y.p) {
    mb.use(D.floor, M.PLAIN);
    const y0 = D.el ? low : (r) => Math.min(-1, env.h(r.x + r.nx * p.lo, r.z + r.nz * p.lo) - r.y - 0.6);
    rail(mb, R, p.lo, p.hi, y0, D.top, 'tlrae');
    if (!D.wide && D.roof === 'canopy') {
      const s = Math.max(a, P.sta.find((q) => Math.abs(q.c - (a + b) / 2) < q.len / 2 + 1)?.c - D.cov || a),
        e = Math.min(b, P.sta.find((q) => Math.abs(q.c - (a + b) / 2) < q.len / 2 + 1)?.c + D.cov || b);
      if (e - s > 4) {
        mb.use(D.hexRoof, M.PLAIN);
        rail(mb, P.run(s, e), p.lo + 0.1, p.hi + 0.1, D.top + 3, D.top + 3.6, 'tlrbae');
      }
    }
  }
  if (!D.wide) return;
  const st = P.sta.find((q) => Math.abs(q.c - (a + b) / 2) < q.len / 2 + 1);
  if (!st) return;
  const s = Math.max(a, st.c - D.cov),
    e = Math.min(b, st.c + D.cov);
  if (e - s < 4) return;
  const g = span(Y, wl(mid), wr(mid)),
    Q = P.run(s, e),
    n = D.roof === 'hall' ? 1 : 5,
    y = (d) => (D.roof === 'hall' ? D.top + 7.2 : vaultY(D, g.c, g.w, d)),
    pr = [[-g.b, D.el ? D.top : -0.3]];
  for (let i = 0; i <= n; i++) {
    const d = -g.b + ((g.a + g.b) * i) / n;
    pr.push([d, y(d)]);
  }
  pr.push([g.a, D.el ? D.top : -0.3]);
  mb.use(D.hexRoof, M.PLAIN);
  sweep(mb, Q, pr);
  const cp = pr.map((q) => [q[0], Math.max(q[1], D.top + 3.4)]);
  cap(mb, Q, 0, cp);
  cap(mb, Q, 1, cp);
}
export function railing(mb, x0, x1, y, z = 0) {
  mb.use(0xe8ecee, M.PLAIN);
  for (const v of [0.55, 1.1]) mb.box(x0, y + v - 0.03, z - 0.03, x1, y + v + 0.03, z + 0.03, 'xXyYzZ');
  const n = Math.max(1, Math.round((x1 - x0) / 1.4));
  for (let i = 0; i <= n; i++) {
    const x = x0 + 0.05 + ((x1 - x0 - 0.1) * i) / n;
    mb.box(x - 0.025, y, z - 0.025, x + 0.025, y + 1.07, z + 0.025, 'xXzZ');
  }
}
/** Wind screen along the outer platform edge: solid parapet, glass above, posts. */
function screen(mb, P, R, a, b, p, D, lod, kind, o, st, c) {
  const s = p.side,
    top = D.top,
    y1 = top + 1.1,
    y2 = D.wide ? D.spring - 0.1 : top + 2.55,
    in1 = o - s * 0.14,
    l = Math.min(o, in1),
    r = Math.max(o, in1);
  mb.use(D.wall, M.METAL_PANEL);
  if (lod) {
    sweep(mb, R, [
      [l, top],
      [l, y1],
      [r, y1],
      [r, top],
    ]);
    if (Math.abs((a + b) / 2 - c) < D.cov) {
      mb.use(0xbfdcec, M.GLASS);
      const q = [
        [(l + r) / 2, y1],
        [(l + r) / 2, y2],
      ];
      sweep(mb, R, q);
      sweep(mb, R, q.slice().reverse());
    }
    return;
  }
  sweep(mb, R, [
    [l, top],
    [l, y1],
    [r, y1],
    [r, top],
  ]);
  const e0 = Math.max(a, c - D.cov),
    e1 = Math.min(b, c + D.cov);
  if (e1 - e0 < 1) return;
  const Q = P.run(e0, e1),
    m = (l + r) / 2;
  mb.use(0xbfdcec, M.GLASS);
  const q = [
    [m, y1],
    [m, y2],
  ];
  sweep(mb, Q, q);
  sweep(mb, Q, q.slice().reverse());
  mb.use(D.frameHex, M.PLAIN);
  rail(mb, Q, m - 0.05, m + 0.05, y2, y2 + 0.1, 'tlrb');
  if (D.wide) rail(mb, Q, m - 0.04, m + 0.04, y1 + 1.5, y1 + 1.58, 'tlrb');
  for (let u = Math.ceil((e0 - c) / 2.5) * 2.5; u + c < e1 - 0.05; u += 2.5)
    if (u + c > e0 + 0.05) {
      frame(mb, P.at(u + c), m);
      mb.box(-0.045, y1, -0.045, 0.045, y2, 0.045, 'xXzZ');
      mb.pop();
    }
}
/** Half height platform doors, 5 m modules. */
function edgeDoors(mb, P, a, b, c, p, top, lod, color, h) {
  for (const s of p.side ? [p.side] : [1, -1]) {
    const e = p.side >= 0 && s > 0 ? p.lo : p.side <= 0 && s < 0 ? p.hi : p.lo,
      d = e + s * 0.21;
    if (lod) {
      mb.use(0xe6ebee, M.PLAIN);
      const R = P.run(
        Math.max(a, c - h + 6),
        Math.max(a, c - h + 6) + Math.max(0.1, Math.min(b, c + h - 6) - Math.max(a, c - h + 6)),
      );
      rail(mb, R, d - 0.08, d + 0.08, top, top + 1.3, 'tlr');
      continue;
    }
    for (let u = Math.ceil((a - c - 2.5) / 5) * 5; u + c < b; u += 5) {
      if (u + c < a || Math.abs(u) > h - 7) continue;
      frame(mb, P.at(u + c), d);
      mb.use(0xeef1f2, M.METAL_PANEL);
      for (const z of [-1.8, 1.8]) mb.box(-0.1, top, z - 0.7, 0.1, top + 1.32, z + 0.7);
      mb.use(color, M.PLAIN);
      for (const z of [-1.8, 1.8]) mb.box(-0.124, top + 1.05, z - 0.62, 0.124, top + 1.18, z + 0.62, 'xXyY');
      mb.use(0xa9d3e8, M.PLAIN).box(-0.05, top, -1.1, 0.05, top + 1.24, 1.1, 'xXY');
      mb.use(0xf2f4f6, M.PLAIN).box(-0.074, top + 0.02, -0.05, 0.074, top + 1.2, 0.05, 'xXYzZ');
      mb.pop();
    }
  }
}
/** Open canopy over one platform. */
function canopy(mb, P, a, b, c, D, p, lod, gapU) {
  const top = D.top,
    isl = p.side === 0,
    y = D.roof === 'gable' ? top + 3 : top + 3.5,
    th = lod ? 0.3 : 0.18,
    e0 = p.side >= 0 ? p.lo + 0.12 : p.lo - 0.3,
    e1 = p.side <= 0 && !isl ? p.hi - 0.12 : p.side > 0 ? p.hi + 0.3 : p.hi - 0.12,
    m = (e0 + e1) / 2;
  const Y =
      D.roof === 'gable'
        ? (d) => y + 0.95 - Math.abs(d - m) * 0.42
        : isl
          ? (d) => y - 0.42 + Math.abs(d - m) * 0.14
          : (d) => y + (p.side > 0 ? e0 - d : d - e1) * 0.075,
    seg = [[c - D.cov, c + D.cov]].flatMap(([s, e]) =>
      gapU
        ? [
            [s, c - gapU],
            [c + gapU + 11, e],
          ]
        : [[s, e]],
    );
  for (const [s, e] of seg) {
    const s0 = Math.max(a, s),
      s1 = Math.min(b, e);
    if (s1 - s0 < 1) continue;
    const R = P.run(s0, s1),
      ds = isl || D.roof === 'gable' ? [e0, m, e1] : [e0, e0 + (e1 - e0) * 0.36, e0 + (e1 - e0) * 0.62, e1];
    for (let i = 1; i < ds.length; i++) {
      const gl = ds.length === 4 && i === 2;
      mb.use(
        gl ? 0xbfe0f0 : D.roof === 'gable' ? 0x8c5f4e : D.hexRoof,
        gl ? M.GLASS_ROOF : D.roof === 'gable' ? M.ROOF_TILE : M.ROOF_METAL,
      );
      sweep(mb, R, [
        [ds[i - 1], Y(ds[i - 1]) + th],
        [ds[i], Y(ds[i]) + th],
      ]);
      mb.use(gl ? 0xbfe0f0 : 0xf4f4f0, gl ? M.GLASS_ROOF : M.PLAIN);
      sweep(mb, R, [
        [ds[i], Y(ds[i])],
        [ds[i - 1], Y(ds[i - 1])],
      ]);
    }
    mb.use(D.roof === 'gable' ? 0xd3ae82 : 0xf6f6f2, M.PLAIN);
    sweep(mb, R, [
      [e0, Y(e0)],
      [e0, Y(e0) + th],
    ]);
    sweep(mb, R, [
      [e1, Y(e1) + th],
      [e1, Y(e1)],
    ]);
    for (const [on, k] of [
      [s0 === s, 0],
      [s1 === e, 1],
    ])
      if (on)
        for (let i = 1; i < ds.length; i++)
          cap(mb, R, k, [
            [ds[i - 1], Y(ds[i - 1])],
            [ds[i - 1], Y(ds[i - 1]) + th],
            [ds[i], Y(ds[i]) + th],
            [ds[i], Y(ds[i])],
          ]);
    const st = lod ? 16 : 8,
      col = isl || D.roof === 'gable' ? [m] : [p.side > 0 ? p.hi - 0.95 : p.lo + 0.95];
    for (let u = Math.ceil((s0 - c - st / 2) / st) * st + st / 2; u + c < s1; u += st) {
      if (u + c < s0 + 0.3 || u + c > e - 0.2) continue;
      frame(mb, P.at(u + c));
      mb.use(D.roof === 'gable' ? 0xb98a5e : D.frameHex, M.PLAIN);
      for (const d of col) {
        mb.box(d - 0.11, top, -0.11, d + 0.11, Y(d) - (lod ? 0 : 0.14), 0.11, 'xXzZ');
        if (lod) continue;
        mb.beam([e0 + 0.15, Y(e0 + 0.15) - 0.17, 0], [m, Y(m) - 0.17, 0], 0.13, 0.3);
        mb.beam([m, Y(m) - 0.17, 0], [e1 - 0.15, Y(e1 - 0.15) - 0.17, 0], 0.13, 0.3);
        for (const s2 of [1, -1]) {
          const x = d + s2 * 1.1;
          if (x > e0 + 0.2 && x < e1 - 0.2) mb.beam([d, Y(d) - 1.25, 0], [x, Y(x) - 0.3, 0], 0.09, 0.09, false);
        }
      }
      mb.pop();
      if (!lod) {
        const q = P.at(Math.min(s1 - 0.8, u + c + 4));
        if (u + c + 4 < s1 - 0.8) {
          frame(mb, q, m);
          mb.use(0xfffbe8, M.EMISSIVE, 70).box(-0.09, Y(m) - 0.42, -0.75, 0.09, Y(m) - 0.32, 0.75, 'xXyzZ');
          mb.use(D.frameHex, M.PLAIN).box(-0.12, Y(m) - 0.32, -0.8, 0.12, Y(m) - 0.25, 0.8, 'xXyYzZ');
          mb.pop();
        }
      }
    }
  }
}
/** Barrel vault or flat hall over all tracks and platforms. */
function bigRoof(mb, P, a, b, c, D, Y, lod, wl, wr, kind, color, st, dt) {
  const s0 = Math.max(a, c - D.cov),
    s1 = Math.min(b, c + D.cov);
  if (s1 - s0 < 1) return;
  const R = P.run(s0, s1),
    m = P.at((s0 + s1) / 2, false),
    g = span(Y, wl(m), wr(m)),
    hall = D.roof === 'hall',
    ends = [
      [Math.abs(s0 - (c - D.cov)) < 0.01, 0],
      [Math.abs(s1 - (c + D.cov)) < 0.01, 1],
    ],
    base = (d) => (Y.p.some((p) => d >= p.lo - 0.4 && d <= p.hi + 0.4) ? D.top : dt);
  if (hall) {
    const y0 = D.top + 6.6,
      y1 = y0 + 0.7,
      n = Math.max(2, Math.round((g.a + g.b) / 7)),
      w = (g.a + g.b) / n;
    mb.use(0xf4f6f6, M.PLAIN);
    sweep(mb, R, [
      [g.a, y0],
      [-g.b, y0],
    ]);
    mb.use(D.wall, M.METAL_PANEL);
    sweep(mb, R, [
      [-g.b, y0],
      [-g.b, y1],
      [-g.b + 0.4, y1],
    ]);
    sweep(mb, R, [
      [g.a - 0.4, y1],
      [g.a, y1],
      [g.a, y0],
    ]);
    for (const [on, e] of ends)
      if (on)
        cap(mb, R, e, [
          [-g.b, y0],
          [-g.b, y1],
          [g.a, y1],
          [g.a, y0],
        ]);
    for (let i = 0; i < n; i++) {
      const l = -g.b + i * w + (i ? 0 : 0.4),
        r = -g.b + (i + 1) * w - (i === n - 1 ? 0.4 : 0),
        x = (l + r) / 2,
        q = Math.min(1.6, w * 0.24);
      mb.use(D.hexRoof, M.ROOF_METAL);
      sweep(mb, R, [
        [l, y1],
        [x - q, y1],
      ]);
      sweep(mb, R, [
        [x + q, y1],
        [r, y1],
      ]);
      mb.use(0xeef2f4, M.PLAIN);
      sweep(mb, R, [
        [x - q, y1],
        [x - q, y1 + 0.5],
      ]);
      sweep(mb, R, [
        [x + q, y1 + 0.5],
        [x + q, y1],
      ]);
      mb.use(0xbfe0f0, M.GLASS_ROOF);
      sweep(mb, R, [
        [x - q, y1 + 0.5],
        [x, y1 + 1.05],
        [x + q, y1 + 0.5],
      ]);
      mb.use(0xeef2f4, M.PLAIN);
      for (const [on, e] of ends)
        if (on)
          cap(mb, R, e, [
            [x - q, y1],
            [x - q, y1 + 0.5],
            [x, y1 + 1.05],
            [x + q, y1 + 0.5],
            [x + q, y1],
          ]);
    }
    if (lod === 0) {
      mb.use(color, M.PLAIN);
      rail(mb, R, g.a, g.a + 0.035, y0 + 0.2, y0 + 0.5, 'tlb');
      rail(mb, R, -g.b - 0.035, -g.b, y0 + 0.2, y0 + 0.5, 'trb');
    }
  } else {
    const n = lod ? 6 : 14,
      pr = Array.from({ length: n + 1 }, (_, i) => {
        const t = -Math.cos((i / n) * Math.PI),
          d = g.c + g.w * t;
        return [d, vaultY(D, g.c, g.w, d)];
      }),
      inn = pr.map(([d, y], i) => [g.c + (d - g.c) * (1 - 0.16 / g.w), y - (i === 0 || i === n ? 0 : 0.16)]);
    for (let i = 1; i <= n; i++) {
      const gl = lod ? i === 3 || i === 4 : [4, 5, 10, 11].includes(i) || i === 7 || i === 8;
      mb.use(gl ? 0xbfe0f0 : D.hexRoof, gl ? M.GLASS_ROOF : M.ROOF_METAL);
      sweep(mb, R, [pr[i - 1], pr[i]]);
      mb.use(gl ? 0xcfe8f4 : 0xf2f4f4, gl ? M.GLASS_ROOF : M.PLAIN);
      sweep(mb, R, [inn[i], inn[i - 1]]);
    }
    for (const [on, e] of ends)
      if (on) {
        mb.use(0xf2f4f6, M.PLAIN);
        for (let i = 1; i <= n; i++) cap(mb, R, e, [inn[i - 1], pr[i - 1], pr[i], inn[i]]);
        const yb = D.spring + 1.5,
          k = P.at(e ? s1 : s0),
          F = (d, y, o = e ? -0.12 : 0.12) => [k.x + k.nx * d + k.hx * o, k.y + y, k.z + k.nz * d + k.hz * o];
        for (let i = 1; i <= n; i++) {
          const p = inn[i - 1],
            q = inn[i],
            a1 = Math.max(yb, p[1]),
            b1 = Math.max(yb, q[1]);
          if (a1 <= yb + 0.01 && b1 <= yb + 0.01) continue;
          mb.use(0xc9e6f4, M.GLASS_ROOF);
          quad2(mb, F(p[0], yb), F(q[0], yb), F(q[0], b1), F(p[0], a1));
        }
        if (lod === 0) {
          const x = inn.filter((q) => q[1] > yb);
          if (x.length > 1) {
            mb.use(0xf2f4f6, M.PLAIN);
            mb.beam(F(x[0][0], yb), F(x[x.length - 1][0], yb), 0.2, 0.3, false);
          }
        }
      }
    if (lod === 0)
      for (let u = Math.ceil((s0 - c - 5) / 10) * 10 + 5; u + c < s1; u += 10) {
        if (u + c < s0) continue;
        const q = P.at(u + c);
        frame(mb, q);
        mb.use(D.frameHex, M.PLAIN);
        for (let i = 1; i <= n; i++) {
          const p0 = inn[i - 1],
            p1 = inn[i],
            z = 0.13,
            l0 = [p0[0], p0[1] - 0.42],
            l1 = [p1[0], p1[1] - 0.42];
          mb.quad([l0[0], l0[1], -z], [l1[0], l1[1], -z], [l1[0], l1[1], z], [l0[0], l0[1], z]);
          mb.quad([l0[0], l0[1], z], [l1[0], l1[1], z], [p1[0], p1[1] - 0.01, z], [p0[0], p0[1] - 0.01, z]);
          mb.quad([l1[0], l1[1], -z], [l0[0], l0[1], -z], [p0[0], p0[1] - 0.01, -z], [p1[0], p1[1] - 0.01, -z]);
        }
        mb.pop();
      }
  }
  const yTop = hall ? D.top + 6.6 : D.spring - 0.05,
    st2 = lod ? 20 : 10;
  for (let u = Math.ceil((s0 - c - 5) / st2) * st2 + 5; u + c < s1; u += st2) {
    if (u + c < s0) continue;
    const q = P.at(u + c);
    frame(mb, q);
    mb.use(D.frameHex, M.PLAIN);
    for (const d of [g.a - 0.62, -g.b + 0.62]) {
      mb.box(d - 0.15, base(d), -0.15, d + 0.15, yTop, 0.15, 'xXzZ');
      if (hall && lod === 0) {
        const s2 = d > g.c ? -1 : 1;
        mb.beam([d, yTop - 1.6, 0], [d + s2 * 1.9, yTop - 0.75, 0], 0.12, 0.12, false);
      }
    }
    if (hall && lod === 0) {
      for (const y of [yTop - 0.75, yTop - 0.1])
        mb.box(-g.b + 0.78, y - 0.06, -0.06, g.a - 0.78, y + 0.06, 0.06, 'yYzZ');
      const k = Math.round((g.a + g.b) / 1.1);
      for (let i = 0; i < k; i++) {
        const x0 = -g.b + 0.8 + ((g.a + g.b - 1.6) * i) / k,
          x1 = x0 + (g.a + g.b - 1.6) / k;
        mb.beam([x0, yTop - (i % 2 ? 0.16 : 0.7), 0], [x1, yTop - (i % 2 ? 0.7 : 0.16), 0], 0.06, 0.06, false);
      }
      for (const p of Y.p) {
        mb.use(0xfffbe8, M.EMISSIVE, 70).box(
          (p.lo + p.hi) / 2 - 0.12,
          yTop - 0.98,
          1.2,
          (p.lo + p.hi) / 2 + 0.12,
          yTop - 0.88,
          3.4,
          'xXyzZ',
        );
      }
    }
    mb.pop();
  }
}
/** Stairs in a platform opening: down to the street under the wing, or into a pit that leads to the concourse. */
function stairs(mb, out, P, q, D, st, kind, env, color, low) {
  const s0 = st.c + q.dir * q.u0,
    e = P.at(s0),
    top = D.top,
    x0 = q.d0,
    x1 = q.d1,
    yl = q.pit ? Math.min(low - 1.2, deckLow(kind) - 0.12) : low,
    dir = q.dir,
    L = q.len;
  frame(mb, P.at((q.a + q.b) / 2));
  const z0 = -L / 2,
    z1 = L / 2;
  mb.use(0xe6e6e0, M.TILE_SMALL);
  if (q.pit) {
    mb.box(x0, yl, z0, x1, yl + 0.1, z1, 'Y');
    mb.use(C.concS, M.CONCRETE).box(x0 - 0.12, yl - 0.12, z0 - 0.12, x1 + 0.12, low, z1 + 0.12, 'xXyzZ');
    mb.use(0xe6e6e0, M.TILE_SMALL);
  }
  for (const f of [
    [
      [x0, yl, z1],
      [x0, yl, z0],
      [x0, top, z0],
      [x0, top, z1],
    ],
    [
      [x1, yl, z0],
      [x1, yl, z1],
      [x1, top, z1],
      [x1, top, z0],
    ],
    [
      [x0, yl, z0],
      [x1, yl, z0],
      [x1, top, z0],
      [x0, top, z0],
    ],
    [
      [x1, yl, z1],
      [x0, yl, z1],
      [x0, top, z1],
      [x1, top, z1],
    ],
  ])
    mb.quad(...f);
  const zt = dir > 0 ? z0 : z1;
  for (const x of [x0 - 0.03, x1 + 0.03]) {
    mb.use(0xbfdcec, M.PLAIN).box(x - 0.03, top, z0, x + 0.03, top + 1.05, z1, 'xXYzZ');
  }
  const zf = dir > 0 ? z1 + 0.05 : z0 - 0.05;
  mb.box(x0, top, zf - 0.03, x1, top + 1.05, zf + 0.03, 'zZY');
  mb.pop();
  const W = x1 - x0,
    ew = q.esc ? 1.3 : 0,
    inner = q.sd ? q.sd > 0 : true,
    sx = inner ? x0 + ew + (ew ? 0.15 : 0) : x0,
    sw = W - ew - (ew ? 0.15 : 0),
    g = q.pit
      ? null
      : (() => {
          let r = -1e9;
          for (let i = 0; i <= 4; i++) {
            const p = P.pt(s0 + dir * i * 5, (x0 + x1) / 2);
            r = Math.max(r, env.h(p[0], p[2]));
          }
          return r - e.y + 0.27;
        })();
  let y0 = q.pit ? yl + 0.1 : g,
    H = top - y0;
  const far = P.pt(s0 + dir * (H / 0.6), (x0 + x1) / 2),
    okS =
      q.pit ||
      (H < 13.5 &&
        H > 1 &&
        !env.road(far[0], far[2], 0.8, 1e9) &&
        !env.road((far[0] + e.x) / 2, (far[2] + e.z) / 2, 0.8, 1e9));
  if (!okS) y0 = low - 0.3;
  void zt;
  frame(mb, e);
  const run = steps(mb, sw, sx, 0, dir, top, y0, 0xd9d9d4, { from: 1, land: !q.pit });
  const t = run / 0.3,
    sl = (top - y0) / run,
    hand = (x, s) => {
      mb.use(0xdfe7ea, M.PLAIN);
      mb.beam([x, top + 0.92, 0], [x, y0 + 0.92, dir * run], 0.05, 0.05);
      void s;
    };
  hand(sx + 0.06);
  hand(sx + sw - 0.06);
  void t;
  if (!q.pit && okS) {
    // closed sides and soffit of the flight below the platform
    mb.use(0xe9ebe8, M.CONCRETE);
    const zA = dir * 0.0,
      zB = dir * run,
      th = 0.34;
    for (const x of [sx, sx + sw]) {
      const o = x === sx ? -1 : 1,
        p = [
          [x, top - th - 0.2, zA],
          [x, y0 - 0.12, zB - dir * 0.7],
          [x, y0 - 0.12, zB],
          [x, top + 0.02, zA],
        ];
      const f = o * dir > 0;
      f ? mb.quad(p[0], p[3], p[2], p[1]) : mb.quad(p[0], p[1], p[2], p[3]);
    }
    const s = [
      [sx, top - th - 0.2, zA],
      [sx + sw, top - th - 0.2, zA],
      [sx + sw, y0 - 0.12, zB - dir * 0.7],
      [sx, y0 - 0.12, zB - dir * 0.7],
    ];
    dir > 0 ? mb.quad(...s) : mb.quad(s[3], s[2], s[1], s[0]);
    out.walk([
      P.pt(s0, sx, top),
      P.pt(s0, sx + sw, top),
      P.pt(s0 + dir * run, sx + sw, y0),
      P.pt(s0 + dir * run, sx, y0),
    ]);
  }
  if (q.esc) {
    const ex = inner ? x0 : x1 - ew;
    mb.use(0x7f8b99, M.CORRUGATED);
    const A = [ex + 0.18, top, 0],
      B = [ex + ew - 0.18, top, 0],
      B2 = [ex + ew - 0.18, y0, dir * run],
      A2 = [ex + 0.18, y0, dir * run];
    dir > 0 ? mb.quad(A2, B2, B, A) : mb.quad(A, B, B2, A2);
    for (const x of [ex + 0.09, ex + ew - 0.09]) {
      mb.use(0xd4dde3, M.METAL_PANEL);
      mb.beam([x, top + 0.32, 0], [x, y0 + 0.32, dir * run], 0.16, 1.0);
      mb.use(0x46536b, M.PLAIN);
      mb.beam([x, top + 0.93, 0], [x, y0 + 0.93, dir * run], 0.12, 0.1);
    }
    if (!q.pit && okS) {
      mb.use(0xe9ebe8, M.CONCRETE);
      mb.beam([ex + ew / 2, top - 0.62, 0], [ex + ew / 2, y0 - 0.62, dir * run], ew - 0.05, 0.7);
    }
  }
  void sl;
  mb.pop();
  if (!q.pit) {
    // hanging sign at the foot of the stairs
    const s = s0 + dir * 9.5,
      p = P.at(s);
    frame(mb, p, q.sd > 0 ? x1 + 1.02 : x0 - 1.02, 0, q.sd > 0 ? Math.PI / 2 : -Math.PI / 2);
    board(mb, st, low - 1.42, 2.6, color);
    mb.use(0xe8ecee, M.PLAIN);
    for (const x of [-1, 1]) mb.box(x - 0.03, low - 0.05, -0.05, x + 0.03, low, 0, 'xXzZ');
    mb.pop();
  }
}
/** Lifts, benches, name boards, vending machines and displays on the platforms. */
function furniture(mb, out, P, a, b, c, D, Y, st, kind, color, holes) {
  const top = D.top;
  for (const p of Y.p) {
    const isl = p.side === 0,
      w = p.hi - p.lo,
      back = isl ? (p.lo + p.hi) / 2 : p.side > 0 ? p.hi - 0.2 : p.lo + 0.2,
      k = hashN(D.h, p.side + 5, Math.round(p.lo)),
      free = (u, m) =>
        u + c > a &&
        u + c < b &&
        Math.abs(u) < D.half - 5 &&
        !holes.some((q) => q.p === p && u + c > q.a - m && u + c < q.b + m) &&
        !(D.bridge && u > -10 && u < 20),
      face = p.side > 0 ? -Math.PI / 2 : Math.PI / 2;
    for (let i = -6; i <= 6; i++) {
      const u = i * 36 + 18;
      if (!free(u, 1.6)) continue;
      const q = P.at(u + c);
      if (isl) {
        frame(mb, q, back, 0, Math.PI / 2);
        board(mb, st, top + 1.35, 2.5, color, 'xXyYZz');
        mb.use(0xe8ecee, M.PLAIN);
        for (const x of [-1.15, 1.15]) mb.box(x - 0.04, top, -0.16, x + 0.04, top + 2.5, -0.08);
        mb.pop();
        frame(mb, q, back, 0, -Math.PI / 2);
        mb.translate(0, 0, 0.17);
        board(mb, st, top + 1.35, 2.5, color, 'xXyYZz');
        mb.pop();
      } else {
        frame(mb, q, back - p.side * 0.06, 0, face);
        board(mb, st, top + 1.32, 2.5, color);
        mb.pop();
      }
    }
    for (let u = Math.ceil((a - c) / 9) * 9; u + c < b; u += 9) {
      const r = hashN(k, Math.round(u));
      if (!free(u + 2, 2)) continue;
      const q = P.at(Math.min(b - 0.01, u + 2 + c)),
        d = isl ? back + (r & 1 ? 0.55 : -0.55) : back - p.side * 0.5,
        yaw = q.yaw + (isl ? (r & 1 ? Math.PI / 2 : -Math.PI / 2) : face),
        id = r % 5 === 0 ? 'vending_machine' : r % 5 === 4 ? 'bin' : 'bench';
      if (Math.abs(((u + 2 - 18) / 36) % 1) < 0.06) continue;
      if (w > 3) out.inst(id, q.x + q.nx * d, q.y + top, q.z + q.nz * d, yaw, 1, r);
    }
    for (const u of [-34, -6, 30]) {
      if (!free(u, 0.5) || Math.abs(u) > D.cov - 2) continue;
      const q = P.at(u + c),
        d = isl ? back : p.side > 0 ? p.lo + Math.min(2.6, w * 0.5) : p.hi - Math.min(2.6, w * 0.5),
        y = top + 2.55;
      frame(mb, q, d);
      mb.use(0x3f4d66, M.PLAIN).box(-0.95, y, -0.1, 0.95, y + 0.46, 0.1, 'xXyYzZ');
      for (const [z, f] of [
        [0.123, 1],
        [-0.123, -1],
      ]) {
        mb.use(color, M.PLAIN);
        const r = (x0, y0, x1, y1) =>
          f > 0
            ? mb.quad([x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z])
            : mb.quad([x1, y0, z], [x0, y0, z], [x0, y1, z], [x1, y1, z]);
        r(-0.88, y + 0.06, -0.72, y + 0.4);
        mb.use(0xffb84a, M.EMISSIVE, 200);
        r(-0.62, y + 0.26, 0.1, y + 0.34);
        r(0.3, y + 0.26, 0.8, y + 0.34);
        mb.use(0x8fe07a, M.EMISSIVE, 200);
        r(-0.62, y + 0.1, -0.1, y + 0.18);
        r(0.3, y + 0.1, 0.62, y + 0.18);
      }
      out.extra('railboard', {
        x: +(q.x + q.nx * d).toFixed(3),
        y: +(q.y + y + 0.23).toFixed(3),
        z: +(q.z + q.nz * d).toFixed(3),
        yaw: +q.yaw.toFixed(4),
        name: st.name,
        line: P.pc.line,
      });
      mb.use(0x8f9aa8, M.PLAIN);
      for (const x of [-0.7, 0.7]) mb.box(x - 0.02, y + 0.46, -0.02, x + 0.02, y + (D.wide ? 3.3 : 0.62), 0.02, 'xXzZ');
      mb.pop();
    }
    if (kind !== 'funicular')
      for (const sg of isl ? [-1, 1] : [p.side > 0 ? -1 : 1])
        waiting(out, P, a, b, c, st, D.h, top, sg > 0 ? p.hi : p.lo, sg, w / (isl ? 2 : 1), free);
    // lift: glass shaft from the street or the concourse to the platform
    if (D.el || D.bridge ? free(-2.2, 0.5) || (D.bridge && -12.5 + c > a && -12.5 + c < b) : false) {
      const u = D.bridge ? -12.5 : -2.2,
        q = P.at(u + c),
        d = isl ? back : p.side > 0 ? p.hi - 1.75 : p.lo + 1.75,
        y1 = D.bridge ? 9.4 : top + 2.75;
      if (w < 3.6) continue;
      frame(mb, q, d);
      mb.use(0xbfe0f0, M.GLASS_ROOF).box(-1.0, top, -1.05, 1.0, y1, 1.05, 'xXzZ');
      mb.use(0xf0f3f4, M.METAL_PANEL).box(-1.08, y1, -1.13, 1.08, y1 + 0.22, 1.13, 'xXyYzZ');
      for (const [x, z] of [
        [1, 1],
        [1, -1],
        [-1, 1],
        [-1, -1],
      ])
        mb.box(x * 1.04 - 0.07, top, z * 1.09 - 0.07, x * 1.04 + 0.07, y1, z * 1.09 + 0.07, 'xXzZ');
      mb.use(0x9fb0c0, M.METAL_PANEL).box(-0.55, top + 0.02, 1.05, 0.55, top + 2.15, 1.1, 'xXYZ');
      mb.use(color, M.PLAIN).box(-0.55, top + 2.2, 1.05, 0.55, top + 2.42, 1.12, 'xXyYZ');
      mb.pop();
    }
  }
}
/** Passengers who wait for the train: they stand behind the yellow line in loose groups and look at the track, more of them the bigger the station is. The crowd (systems/pedestrians) walks round them.
 *  edge: lateral place of the platform edge, sg: side of the platform on which the track lies (1 = towards +n). */
const WAIT = [
  'salaryman',
  'officeman',
  'officelady',
  'officelady_b',
  'sailor',
  'gakuran',
  'boyblazer',
  'blazer',
  'youth',
  'casual_f',
  'polo',
  'shopper',
  'traveler',
  'tourist',
  'oldman',
  'housewife',
  'summergirl',
  'officeman',
  'salaryman',
  'casual_f',
];
function waiting(out, P, a, b, c, st, h, top, edge, sg, room, free) {
  if (room < 2.5) return;
  const share = Math.min(0.42, 0.2 + 0.085 * (st.rank || 1));
  for (let i = Math.ceil((a - c) / 1.35); i * 1.35 + c < b; i++) {
    const u0 = i * 1.35,
      g = hash01(h, Math.floor(i / 4), sg + 3);
    if (hash01(h, i, sg + 7) > share * (g < 0.42 ? 0.18 : 1.45)) continue;
    const u = u0 + (hash01(h, i, sg + 11) - 0.5) * 0.5,
      back = 1.6 + hash01(h, i, sg + 13) * Math.min(0.9, room - 2.4);
    if (!(u + c > a && u + c < b) || !free(u, 0.8) || Math.abs(((((u - 2) % 9) + 9) % 9) - 0) < (back > 1.7 ? 1.1 : 0))
      continue; /* benches stand every 9 m */
    const q = P.at(u + c),
      d = edge - sg * back,
      k = hashN(h, i, sg + 17),
      r = hash01(h, i, sg + 19),
      yaw = q.yaw + sg * (Math.PI / 2) + (r < 0.72 ? (r - 0.36) * 0.9 : r < 0.86 ? 1.5 : -1.5);
    out.inst('person_' + WAIT[k % WAIT.length], q.x + q.nx * d, q.y + top, q.z + q.nz * d, yaw, 1, k & 255);
  }
}
/** Shops, ticket hall and arcade below an elevated station. */
function concourse(mb, out, P, a, b, c, D, Y, st, kind, lod, wl, wr, env, color, low, style) {
  const lo = Math.max(a, c - D.cc),
    hi = Math.min(b, c + D.cc);
  if (hi - lo > 0.5)
    for (let u = Math.floor((lo - c) / 10) * 10; u + c < hi; u += 10) {
      const s0 = Math.max(lo, u + c),
        s1 = Math.min(hi, u + 10 + c);
      if (s1 - s0 < 0.4) continue;
      const m = P.at((s0 + s1) / 2),
        WL = wl(m) - 1.2,
        WR = wr(m) - 1.2,
        oL = Y.L ? Y.L.hi - 0.15 : WL + 0.4,
        oR = Y.R ? -Y.R.lo - 0.15 : WR + 0.4;
      let g = -1e9,
        gl = 1e9,
        bad = false;
      for (const k of [0, 0.33, 0.67, 1])
        for (const d of [oL, WL, 0, -WR, -oR]) {
          const p = P.pt(u + c + 10 * k < P.s0 || u + c + 10 * k > P.s1 ? s0 + (s1 - s0) * k : u + c + 10 * k, d);
          if (env.road(p[0], p[2], 0.4, 1e9) || env.water(p[0], p[2])) bad = true;
          const y = env.h(p[0], p[2]);
          g = Math.max(g, y);
          gl = Math.min(gl, y);
        }
      const y0 = g - m.y + 0.152,
        H = low - y0;
      if (bad || H < 2.9 || g - gl > 2.5) continue;
      const G = (r) => g + 0.152 - r.y,
        R = P.run(s0, s1),
        k = hashN(D.h, Math.round(u)),
        door = u === -10 || u === 0,
        yh = Math.min(3.3, H - 0.1);
      mb.use(0xd9d7d0, M.PAVING);
      rail(mb, R, -oR, oL, (r) => gl - 0.7 - r.y, G, 'tlrae');
      if (lod === 0)
        out.walk(
          [P.pt(s0, -oR, 0), P.pt(s1, -oR, 0), P.pt(s1, oL, 0), P.pt(s0, oL, 0)].map((p) => [p[0], g + 0.152, p[2]]),
        );
      for (const sd of [1, -1]) {
        const W = sd > 0 ? WL : WR,
          wallTop = low - 0.03,
          A = P.pt(s0, sd * W),
          B = P.pt(s1, sd * W),
          f = sd > 0 ? [B, A] : [A, B],
          gy = g + 0.152,
          yt = m.y + wallTop;
        mb.setSeed(k & 255);
        if (door) {
          // recessed entrance with ticket gates, one half in each of the two middle bays
          const zi = 4.2,
            q0 = u === 0 ? s0 : Math.max(s0, s1 - zi),
            q1 = u === 0 ? Math.min(s1, s0 + zi) : s1,
            S = u === 0 ? [q1, s1] : [s0, q0],
            W2 = W - 3.2;
          if (S[1] - S[0] > 0.3) {
            const A2 = P.pt(S[0], sd * W),
              B2 = P.pt(S[1], sd * W),
              f2 = sd > 0 ? [B2, A2] : [A2, B2];
            mb.facade(f2[0][0], f2[0][2], f2[1][0], f2[1][2], gy, gy + yh, M.STORE_GLASS, 2.4, yh, D.wall);
          }
          const V = (s, d, y) => {
              const p = P.pt(s, d);
              return [p[0], y, p[2]];
            },
            wq = (s2, s3, d2, d3, y2, y3) => {
              const p = [V(s2, d2, y2), V(s3, d3, y2), V(s3, d3, y3), V(s2, d2, y3)];
              return p;
            };
          mb.use(0xf2efe6, M.PLASTER);
          const bk = wq(q0, q1, sd * W2, sd * W2, gy, gy + yh);
          sd > 0 ? mb.quad(bk[1], bk[0], bk[3], bk[2]) : mb.quad(...bk);
          const js = u === 0 ? q1 : q0,
            j = wq(js, js, sd * W2, sd * W, gy, gy + yh),
            jf = (u === 0) === sd > 0;
          jf ? mb.quad(...j) : mb.quad(j[1], j[0], j[3], j[2]);
          mb.use(0xfff6dc, M.EMISSIVE, 60);
          const cl = [V(q0, sd * W2, gy + yh), V(q1, sd * W2, gy + yh), V(q1, sd * W, gy + yh), V(q0, sd * W, gy + yh)];
          sd > 0 ? mb.quad(...cl) : mb.quad(cl[3], cl[2], cl[1], cl[0]);
          if (lod === 0)
            for (let i = 0; i < 4; i++) {
              const s = q0 + 0.5 + i * 1.05;
              if (s > q1 - 0.2) break;
              frame(mb, P.at(s), sd * (W2 + 1.5), gy - m.y);
              mb.use(0xc9d4da, M.METAL_PANEL).box(-0.7, 0, -0.13, 0.7, 0.98, 0.13);
              mb.use(0x35c08a, M.EMISSIVE, 120);
              const x = sd * 0.712;
              sd > 0
                ? mb.quad([x, 0.6, 0.07], [x, 0.6, -0.07], [x, 0.82, -0.07], [x, 0.82, 0.07])
                : mb.quad([x, 0.6, -0.07], [x, 0.6, 0.07], [x, 0.82, 0.07], [x, 0.82, -0.07]);
              mb.pop();
            }
        } else
          mb.facade(
            f[0][0],
            f[0][2],
            f[1][0],
            f[1][2],
            gy,
            gy + yh,
            k % 4 === 0 ? M.STORE_GLASS : M.SHOPFRONT,
            2.5,
            yh,
            k % 4 === 0 ? D.wall : pick([0xf4ede0, 0xdce6e2, 0xe9d9c3, 0xf2e4d0], k),
          );
        if (yt - gy - yh > 0.05) {
          const hi2 = yt - gy - yh > 2.6;
          if (hi2 && lod === 0)
            mb.facade(f[0][0], f[0][2], f[1][0], f[1][2], gy + yh, yt, M.WIN_RIBBON, 3.3, 3.2, D.wall);
          else {
            mb.use(D.wall, M.PLASTER);
            mb.quad(
              [f[0][0], gy + yh, f[0][2]],
              [f[1][0], gy + yh, f[1][2]],
              [f[1][0], yt, f[1][2]],
              [f[0][0], yt, f[0][2]],
            );
          }
        }
        if (lod === 0 && !door && s1 - s0 > 6) {
          frame(mb, m, sd * W, gy - m.y, sd > 0 ? Math.PI / 2 : -Math.PI / 2);
          const w = (P.sp?.d || []).some((p) =>
            [0.42, 0.45].some((f) => Math.abs(Math.abs(Math.abs(p.s - m.s) - 2.26) - f) < 0.03),
          )
            ? 4.28
            : 4.4;
          /* its ends never in one plane with a column */ mb.use(0xf2f0ea, M.PLAIN).box(
            -w / 2 - 0.06,
            yh - 0.25,
            0.02,
            w / 2 + 0.06,
            yh + 0.87,
            0.21,
            'xXyYZ',
          );
          mb.sign('h', (k >>> 5) % 128, 0, yh + 0.31, 0.235, w, 1.04);
          mb.pop();
        }
      }
      for (const [d, on] of [
        [oL - 0.55, Y.L && oL - wl(m) > 1.2],
        [-oR + 0.55, Y.R && oR - wr(m) > 1.2],
      ])
        if (on && u + 5 + c >= s0 && u + 5 + c < s1) {
          frame(mb, P.at(u + 5 + c), d);
          mb.use(C.conc, M.CONCRETE).box(-0.25, gl - m.y - 0.6, -0.25, 0.25, low, 0.25, 'xXzZ');
          if (lod === 0) mb.use(D.frameHex, M.STONE).box(-0.33, gl - m.y - 0.5, -0.33, 0.33, g + 0.9 - m.y, 0.33);
          mb.pop();
        }
    }
  // wing columns outside the concourse
  for (let u = Math.ceil((a - c - 5) / 10) * 10 + 5; u + c < b; u += 10) {
    if (Math.abs(u) < D.cc || u + c < a) continue;
    const q = P.at(u + c);
    for (const [d, on] of [
      [(Y.L?.hi ?? 0) - 0.7, Y.L && Y.L.hi - wl(q) > 1.6],
      [(Y.R?.lo ?? 0) + 0.7, Y.R && -Y.R.lo - wr(q) > 1.6],
    ]) {
      if (!on) continue;
      const x = q.x + q.nx * d,
        z = q.z + q.nz * d,
        g = env.h(x, z);
      if (q.y + low - g < 0.8 || env.road(x, z, 0.5, 1e9) || env.track(x, z, q.y - 3, 2.2, P.pc.line)) continue;
      frame(mb, q, d);
      mb.use(C.conc, M.CONCRETE).box(-0.28, g - q.y - 1, -0.28, 0.28, low, 0.28, 'xXzZ');
      mb.pop();
    }
  }
  // big name sign on the outside of the platform or hall
  if (c >= a && c < b) {
    const q = P.at(c),
      size = D.big ? 1.5 : 1.0;
    for (const sd of [1, -1]) {
      const p = sd > 0 ? Y.L : Y.R;
      if (!p) continue;
      const d = sd > 0 ? p.hi : p.lo;
      frame(mb, q, d, 0, sd > 0 ? Math.PI / 2 : -Math.PI / 2);
      const y = D.top + 0.62,
        w = size * (st.name.length + 1);
      mb.use(0x2f6fb5, M.PLAIN).box(
        -w / 2 - 0.15,
        y - size / 2 - 0.12,
        0.05,
        w / 2 + 0.15,
        y + size / 2 + 0.12,
        0.22,
        'xXyYZ',
      );
      mb.push().translate(0, 0, 0.25);
      nameRow(mb, st.name, size, y);
      mb.pop();
      mb.pop();
    }
  }
}
/** Station building across the tracks of a ground station, with covered stairs to every platform. */
function overbridge(mb, out, P, D, Y, st, lod, wl, wr, color, env, q) {
  const y0 = 6.9,
    y1 = y0 + 4.2,
    hu = 7.5,
    g = span(Y, wl(q), wr(q)),
    a = g.a + 0.5,
    b = g.b + 0.5;
  frame(mb, q);
  mb.setSeed(D.h & 255);
  mb.use(D.wall, M.METAL_PANEL);
  mb.box(-b, y0 - 0.55, -hu, a, y0, hu, 'xXyzZ');
  mb.facadeBox(
    -b + 0.12,
    -hu + 0.12,
    a - 0.12,
    hu - 0.12,
    y0,
    y1,
    { f: M.WIN_RIBBON, b: M.WIN_RIBBON, l: M.STORE_GLASS, r: M.STORE_GLASS },
    3.2,
    4.2,
    D.wall,
  );
  mb.use(D.hexRoof, M.ROOF_METAL);
  mb.box(-b - 0.35, y1, -hu - 0.35, a + 0.35, y1 + 0.35, hu + 0.35, 'xXyYzZ');
  mb.use(D.wall, M.PLAIN);
  mb.box(-b, y0 - 0.001, -hu, a, y0, hu, 'Y');
  if (lod === 0) {
    mb.use(color, M.PLAIN);
    for (const z of [1, -1])
      mb.box(-b, y0 - 0.4, z > 0 ? hu : -hu - 0.03, a, y0 - 0.15, z > 0 ? hu + 0.03 : -hu, z > 0 ? 'yYZ' : 'yYz');
    for (const [x, t] of [
      [a, Math.PI / 2],
      [-b, -Math.PI / 2],
    ]) {
      mb.push().translate(x, 0, 0).rotateY(t);
      const w = st.name.length + 1;
      mb.use(0x2f6fb5, M.PLAIN).box(-w / 2 - 0.12, y1 - 1.35, 0.0, w / 2 + 0.12, y1 - 0.11, 0.12, 'xXyYZ');
      mb.translate(0, 0, 0.15);
      nameRow(mb, st.name, 1, y1 - 0.73);
      mb.pop();
    }
    mb.use(0xc9d4da, M.METAL_PANEL);
    for (const x of [-g.w * 0.4 + g.c, g.w * 0.4 + g.c]) mb.box(x - 1.2, y1 + 0.35, -1.6, x + 1.2, y1 + 1.5, 0.4);
  }
  mb.use(C.conc, M.CONCRETE);
  for (const p of Y.p) {
    const d = p.side ? (p.side > 0 ? p.hi - 0.7 : p.lo + 0.7) : (p.lo + p.hi) / 2;
    for (const z of [-hu + 1, hu - 1]) mb.box(d - 0.3, D.top, z - 0.3, d + 0.3, y0 - 0.55, z + 0.3, 'xXzZ');
  }
  for (const p of Y.p) {
    const w = Math.min(2.5, p.hi - p.lo - 1.9);
    if (w < 1.3) continue;
    const x0 = p.side > 0 ? p.hi - w - 0.35 : p.side < 0 ? p.lo + 0.35 : (p.lo + p.hi) / 2 - w / 2;
    flight(mb, out, P, q, x0, w, hu, 1, y0, D.top, D, lod);
  }
  // stairs to the street on both sides, outside the platforms
  for (const sd of [1, -1]) {
    const d = sd > 0 ? a + 0.35 : -b - 0.35 - 2.3,
      m = P.pt(Math.max(P.s0, st.c - 13), d + 1.15),
      gy = env.h(m[0], m[2]) - q.y + 0.1;
    if (
      !env.inside(m[0], m[2]) ||
      env.road(m[0], m[2], 1, 1e9) ||
      y0 - gy > 13 ||
      env.track(m[0], m[2], q.y + 1, 3.4, P.pc.line)
    )
      continue;
    mb.use(D.wall, M.METAL_PANEL);
    const x0 = Math.min(d, sd > 0 ? a : -b),
      x1 = Math.max(d + 2.3, sd > 0 ? a : -b);
    mb.box(x0, y0 - 0.55, -5.5, x1, y0 + 2.7, -2.2, sd > 0 ? 'XyYzZ' : 'xyYzZ');
    flight(mb, out, P, q, d, 2.3, 5.5, -1, y0, gy, D, lod);
    mb.use(C.conc, M.CONCRETE);
    const px = d + 1.15;
    mb.box(px - 0.3, gy - 1.5, -4.3, px + 0.3, y0 - 0.55, -3.7, 'xXzZ');
  }
  mb.pop();
}
/** Enclosed flight of stairs in the frame of the station centre: from z0 at height y1 down to y0. */
export function flight(mb, out, P, q, x0, w, z0, dir, y1, y0, D, lod) {
  const H = y1 - y0,
    run = H / 0.58,
    za = dir * z0,
    zb = dir * (z0 + run),
    h = 2.5,
    x1 = x0 + w,
    wall = (x, o) => {
      const p = [
        [x, y1 - 0.55, za],
        [x, y0, zb - dir * 0.95],
        [x, y0, zb],
        [x, y0 + h, zb],
        [x, y1 + h, za],
      ];
      for (let i = 1; i < 4; i++) o * dir > 0 ? mb.tri(p[0], p[i + 1], p[i]) : mb.tri(p[0], p[i], p[i + 1]);
    };
  mb.use(D.wall, M.METAL_PANEL);
  wall(x1, 1);
  wall(x0, -1);
  const Q = (a, b, c, d) => (dir > 0 ? mb.quad(a, b, c, d) : mb.quad(d, c, b, a));
  Q([x0, y1 - 0.55, za], [x1, y1 - 0.55, za], [x1, y0, zb - dir * 0.95], [x0, y0, zb - dir * 0.95]);
  mb.use(D.hexRoof, M.ROOF_METAL);
  const o = 0.15,
    t = 0.16;
  Q(
    [x0 - o, y0 + h + t, zb + dir * 0.3],
    [x1 + o, y0 + h + t, zb + dir * 0.3],
    [x1 + o, y1 + h + t, za],
    [x0 - o, y1 + h + t, za],
  );
  mb.use(0xf4f4f0, M.PLAIN);
  Q([x0 - o, y1 + h, za], [x1 + o, y1 + h, za], [x1 + o, y0 + h, zb + dir * 0.3], [x0 - o, y0 + h, zb + dir * 0.3]);
  for (const [x, s] of [
    [x0 - o, -1],
    [x1 + o, 1],
  ]) {
    const p = [
      [x, y0 + h, zb + dir * 0.3],
      [x, y1 + h, za],
      [x, y1 + h + t, za],
      [x, y0 + h + t, zb + dir * 0.3],
    ];
    s * dir > 0 ? mb.quad(...p) : mb.quad(p[3], p[2], p[1], p[0]);
  }
  const f = [
    [x0 - o, y0 + h, zb + dir * 0.3],
    [x1 + o, y0 + h, zb + dir * 0.3],
    [x1 + o, y0 + h + t, zb + dir * 0.3],
    [x0 - o, y0 + h + t, zb + dir * 0.3],
  ];
  Q(...f);
  if (lod === 0) {
    for (const [x, s] of [
      [x0 - 0.03, -1],
      [x1 + 0.03, 1],
    ]) {
      mb.use(0xbfe0f0, M.GLASS);
      const p = [
        [x, y1 + 1.0, za + dir * 0.4],
        [x, y0 + 1.0 + H * 0.06, zb - dir * run * 0.06],
        [x, y0 + 2.1 + H * 0.06, zb - dir * run * 0.06],
        [x, y1 + 2.1, za + dir * 0.4],
      ];
      s * dir > 0 ? mb.quad(p[1], p[0], p[3], p[2]) : mb.quad(...p);
    }
    mb.push().translate(x0 + 0.08, 0, za);
    steps(mb, w - 0.16, 0, 0, dir, y1, y0, 0xd9d9d4, { from: 1, land: y0 !== D.top });
    mb.pop();
    const g = (x, z, y) => [q.x + q.hz * x + q.hx * z, q.y + y, q.z - q.hx * x + q.hz * z];
    out.walk([g(x0, za, y1), g(x1, za, y1), g(x1, zb, y0), g(x0, zb, y0)]);
  }
}
/** Small country station: a house on the platform. */
function house(mb, out, P, D, Y, st, lod, color, env, q) {
  const p = Y.p[0];
  if (!p) return;
  const sd = p.side || 1,
    top = D.top,
    w = 9,
    dp = Math.min(3.4, p.hi - p.lo - 1.7),
    d0 = sd > 0 ? p.hi - dp - 0.3 : p.lo + 0.3,
    hex = pick([0xefe4cf, 0xd3ae82, 0xe8ddc6], D.h, 9),
    u = D.cov + 7;
  const s = st.c + (u + st.c + w / 2 < P.s1 ? u : -u);
  if (s - w / 2 < P.s0 || s + w / 2 > P.s1 || dp < 1.8 || u + w / 2 > D.half) return;
  const f = P.at(s);
  frame(mb, f);
  mb.setSeed(D.h & 255);
  mb.facadeBox(
    d0,
    -w / 2,
    d0 + dp,
    w / 2,
    top,
    top + 2.9,
    {
      f: M.PLASTER,
      b: M.PLASTER,
      l: sd > 0 ? M.WOOD_LATTICE : M.WIN_DOUBLE,
      r: sd > 0 ? M.WIN_DOUBLE : M.WOOD_LATTICE,
    },
    1.8,
    2.9,
    hex,
  );
  mb.use(0x5f6f88, M.ROOF_TILE);
  mb.gable(d0, -w / 2, d0 + dp, w / 2, top + 2.9, 1.4, { axis: 'z', over: 0.5, gableHex: hex });
  if (lod === 0) {
    mb.push()
      .translate(sd > 0 ? d0 - 0.03 : d0 + dp + 0.03, 0, 0)
      .rotateY(sd > 0 ? -Math.PI / 2 : Math.PI / 2);
    board(mb, st, top + 1.9, 2.1, color);
    mb.pop();
  }
  mb.pop();
  void out;
  void q;
  void env;
}
/** Tram stop island: railing against the traffic, shelter, name board, ramps at both ends. */
function tramStop(mb, out, P, a, b, c, D, Y, st, color, lod) {
  const top = D.top;
  for (const p of Y.p) {
    const sd = p.side,
      o = sd > 0 ? p.hi : p.lo,
      h = D.half;
    if (lod === 0) {
      const R = P.run(Math.max(a, c - h + 0.5), Math.min(b, c + h - 0.5));
      mb.use(0x4fae90, M.PLAIN);
      for (const y of [0.5, 1.0])
        rail(mb, R, o - sd * 0.12 - 0.03, o - sd * 0.12 + 0.03, top + y - 0.03, top + y + 0.03, 'tlrb');
      for (let u = Math.ceil((a - c) / 2) * 2; u + c < b; u += 2)
        if (Math.abs(u) < h - 0.4 && u + c > a) {
          frame(mb, P.at(u + c), o - sd * 0.12);
          mb.box(-0.03, top, -0.03, 0.03, top + 0.97, 0.03, 'xXzZ');
          mb.pop();
        }
    }
    if (c < a || c >= b) continue;
    const q = P.at(c),
      m = (p.lo + p.hi) / 2;
    frame(mb, q);
    mb.use(0x4a7f74, M.PLAIN);
    for (const z of [-4.4, 0, 4.4])
      mb.box(o - sd * 0.32 - 0.05, top, z - 0.05, o - sd * 0.32 + 0.05, top + 2.5, z + 0.05, 'xXzZ');
    mb.use(D.hexRoof, M.ROOF_METAL);
    mb.box(p.lo + (sd > 0 ? 0.35 : 0.1), top + 2.5, -5, p.hi - (sd > 0 ? 0.1 : 0.35), top + 2.62, 5, 'xXyYzZ');
    if (lod === 0) {
      mb.use(0xbfe0f0, M.GLASS);
      const x = o - sd * 0.32;
      quad2(mb, [x, top + 0.3, -4.3], [x, top + 0.3, 4.3], [x, top + 2.2, 4.3], [x, top + 2.2, -4.3]);
      mb.push()
        .translate(x - sd * 0.1, 0, 2.2)
        .rotateY(sd > 0 ? -Math.PI / 2 : Math.PI / 2);
      board(mb, st, top + 1.25, 1.7, color);
      mb.pop();
      const y = q.yaw + (sd > 0 ? -Math.PI / 2 : Math.PI / 2),
        bx = P.pt(c - 2.2 < P.s0 ? c : c - 2.2, x - sd * 0.42);
      out.inst('bench', bx[0], q.y + top, bx[2], y, 1, D.h & 255);
    }
    if (lod === 0)
      for (let i = 0; i < 9; i++) {
        const u = -11 + i * 2.3,
          k = hashN(D.h, i, sd + 23);
        if (k % 10 > 3 || Math.abs(u) > h - 1.5 || u + c < a || u + c >= b || (u > -4.6 && u < 0.2)) continue;
        const w = P.at(u + c),
          l = m - sd * 0.35;
        out.inst(
          'person_' + WAIT[(k >>> 4) % WAIT.length],
          w.x + w.nx * l,
          w.y + top,
          w.z + w.nz * l,
          w.yaw + (sd > 0 ? -Math.PI / 2 : Math.PI / 2) + (((k >>> 9) % 10) - 4.5) * 0.16,
          1,
          k & 255,
        );
      }
    mb.pop();
    void m;
  }
}
