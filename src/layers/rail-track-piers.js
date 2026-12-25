// Draws the piers of railways and monorails that gen stage 65 has placed, and the stronger girders of their long spans.
import { M } from '../../core/matids.js';
import { hashN } from '../../core/rng.js';
import { bar, sweep, frame } from './rail-path.js';
import { C, column, deckLow } from './rail-track.js';
import { guard } from './structures-viaduct-piers.js';
import { skyTop } from './skywalks-clear.js';

const plus = (f, c) => (typeof f === 'function' ? (r) => f(r) + c : f + c),
  fn = (f) => (r) => (typeof f === 'function' ? f(r) : f);
/** Piers of the stretch a..b of a piece. Returns their places [{ s, q }]. */
export function railPiers(mb, out, P, a, b, lod, style, sp, last, meta) {
  const S = [];
  for (const p of sp.d || [])
    if (p.s >= a && (p.s < b || (last && p.s <= b + 0.01))) {
      if (p.k !== 'river') draw(mb, out, p, lod, style, meta);
      S.push({ s: p.s, q: P.at(p.s) });
    }
  return S;
}
/** Ends of a crosshead: drawn back to the outer columns where the door of a walkway in the wall of a station would be cut. */
function ends(meta, p, cols, ux, uz, hd, yb, top) {
  const o = [-p.w / 2, p.w / 2];
  if (meta?.sky_clear?.length && p.h)
    for (const [i, s] of [
      [0, -1],
      [1, 1],
    ]) {
      const c = s < 0 ? Math.min(...cols.map((q) => q.d - q.r)) : Math.max(...cols.map((q) => q.d + q.r)),
        n = Math.ceil((o[i] - c) * s * 2);
      for (let k = n; k > 0; k--) {
        const d = c + ((o[i] - c) * k) / n;
        if (skyTop(meta, p.x + ux * d, p.z + uz * d, yb, top - 0.1, hd) > yb) {
          o[i] = c + s * 0.05;
          break;
        }
      }
    }
  return o;
}
function draw(mb, out, p, lod, style, meta) {
  const ux = Math.cos(p.yaw),
    uz = -Math.sin(p.yaw),
    top = p.y1,
    yb = top - (p.h || 0),
    seed = hashN(Math.round(p.x), Math.round(p.z)),
    cols = p.legs.map(([dx, dz, r, y, f, b]) => ({ d: dx * ux + dz * uz, r, y, f: f || 0, b: b || 0 })),
    wet = (c) => c.f & 4 && p.wl !== undefined;
  for (const c of cols)
    if (lod === 0)
      out.block({
        x: p.x + ux * c.d,
        z: p.z + uz * c.d,
        yaw: p.yaw,
        w: 2 * c.r + 0.6,
        d: 2 * c.r + 0.6,
        y0: c.y - 1,
        y1: Math.min(c.y + 3, yb),
      });
  if (p.k === 'column') {
    for (const c of cols) {
      column(mb, p.x + ux * c.d, p.z + uz * c.d, top + 0.03, c.y - (wet(c) ? 1 : 0) - c.b, c.r, lod);
      if (wet(c) && !lod)
        mb.use(C.concS, M.CONCRETE).cyl(p.x + ux * c.d, c.y - 2, p.z + uz * c.d, c.r + 0.95, p.wl + 0.7 - c.y + 2, 20);
    }
  }
  mb.push().translate(p.x, 0, p.z).rotateY(p.yaw);
  const hd = p.k === 'frame' ? 0.42 : p.k === 'mono' ? 0.75 : Math.max(0.62, p.d * 0.5 + 0.06),
    [x0, x1] = ends(meta, p, cols, ux, uz, hd, yb, top);
  if (p.k === 'mono') {
    const c = cols[0],
      w = c.r,
      ym = top - 0.55,
      yl = top - 1.7;
    mb.use(C.conc, M.CONCRETE);
    if (lod === 2) mb.box(c.d - 0.8, c.y - 1 - c.b, -0.7, c.d + 0.8, top - 0.04, 0.7, 'xXzZ');
    else {
      mb.box(c.d - w, c.y - 1.2 - c.b, -hd, c.d + w, yl, hd, 'xXzZ');
      const Q = [
        [c.d - w, yl],
        [c.d + w, yl],
        [x1, ym],
        [x1, top],
        [x0, top],
        [x0, ym],
      ];
      for (const z of [1, -1])
        for (let j = 1; j < 5; j++) {
          const [u, v, t] = [Q[0], Q[j], Q[j + 1]].map(([x, y]) => [x, y, z * hd]);
          if (z > 0) mb.tri(u, v, t);
          else mb.tri(u, t, v);
        }
      const side = (u, v) => mb.quad([u[0], u[1], hd], [u[0], u[1], -hd], [v[0], v[1], -hd], [v[0], v[1], hd]);
      side(Q[1], Q[2]);
      side(Q[2], Q[3]);
      side(Q[3], Q[4]);
      side(Q[4], Q[5]);
      side(Q[5], Q[0]);
    }
  } else if (p.h) {
    mb.use(p.mono ? C.conc : C.concD, M.CONCRETE);
    if (lod === 2) mb.box(x0, yb, -hd, x1, top + 0.02, hd, 'xXyzZ');
    else {
      mb.box(x0, yb, -hd, x1, top + (p.mono ? 0 : 0.02), hd, p.mono ? 'xXyYzZ' : 'xXyzZ');
    }
    for (const c of cols) {
      const r = c.r,
        y0 = c.y - (wet(c) ? 2 : 1.2) - c.b;
      mb.use(C.conc, M.CONCRETE);
      if (p.k === 'frame') mb.box(c.d - r, y0, -r, c.d + r, yb + 0.03, r, 'xXzZ');
      else mb.cyl(c.d, y0, 0, r, yb + 0.03 - y0, lod === 0 ? 16 : lod === 1 ? 8 : 4, { cap: false });
    }
    if (lod === 0 && p.k === 'frame')
      for (const c of cols) {
        const mid = (x0 + x1) / 2,
          dir = c.d > mid + 0.3 ? -1 : c.d < mid - 0.3 ? 1 : 0;
        if (!dir) continue;
        const a = c.d + dir * c.r,
          b = a + dir * 0.9,
          F = [
            [a, yb - 0.9, 0.3],
            [b, yb, 0.3],
            [a, yb, 0.3],
          ],
          K = F.map(([x, y, z]) => [x, y, -z]);
        mb.use(C.concD, M.CONCRETE);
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
  if (lod === 0)
    cols.forEach((c, i) => {
      const r = c.r,
        sq = p.k === 'frame' || p.k === 'mono',
        b = p.k === 'mono' ? hd : r,
        y = c.y;
      if (wet(c)) {
        if (p.k !== 'column') {
          mb.use(C.concS, M.CONCRETE);
          if (sq) mb.box(c.d - r - 0.7, y - 2, -b - 0.7, c.d + r + 0.7, p.wl + 0.7, b + 0.7, 'xXYzZ');
          else mb.cyl(c.d, y - 2, 0, r + 0.9, p.wl + 0.7 - y + 2, 20);
        }
        return;
      }
      if (p.k !== 'column' && p.k !== 'frame') {
        mb.use(C.concS, M.CONCRETE);
        if (sq) mb.box(c.d - r - 0.2, y - 1.2, -b - 0.2, c.d + r + 0.2, y + 0.24, b + 0.2, 'xXYzZ');
        else {
          mb.cyl(c.d, y - 1.2, 0, r + 0.3, 1.46, 16, { cap: false }).cyl(c.d, y + 0.26, 0, r + 0.3, 0.1, 16, {
            r1: r + 0.02,
            cap: false,
          });
        }
      }
      if (c.f & 1 && yb - y > 3) {
        mb.use(0xf2c33c, M.PLAIN);
        for (let k = 0; k < 3; k++) {
          const u = y + 1.0 + k * 0.42;
          if (sq) mb.box(c.d - r - 0.03, u, -b - 0.03, c.d + r + 0.03, u + 0.2, b + 0.03, 'xXyYzZ');
          else mb.cyl(c.d, u, 0, r + 0.03, 0.2, 16, { cap: false });
        }
      } // warning bands beside a road
      for (const [bit, s] of [
        [16, 1],
        [32, -1],
      ])
        if (c.f & bit)
          for (const e of [-1, 1]) {
            const x = c.d + e * Math.max(0.2, r * 0.6),
              z = s * (b + 0.85);
            mb.use(0xf2c33c, M.PLAIN)
              .cyl(x, y - 0.3, z, 0.1, 1.15, 8)
              .use(0x3a4660, M.PLAIN)
              .cyl(x, y + 0.4, z, 0.125, 0.16, 8, { cap: false });
          }
      if (c.f & 8 && p.k !== 'frame') guard(mb, c.d, y, r + 0.5, b + 0.5, seed + i);
      if (p.k === 'mono' && !(c.f & 1)) {
        mb.use(style.paint, M.PLAIN);
        for (const x of [1, -1])
          mb.box(
            x > 0 ? c.d + r : c.d - r - 0.025,
            y + 1.5,
            -0.35,
            x > 0 ? c.d + r + 0.025 : c.d - r,
            y + 2.2,
            0.35,
            x > 0 ? 'XYyzZ' : 'xYyzZ',
          );
      }
      if (i === 0 && p.k !== 'mono' && p.k !== 'frame' && yb - y > 3.2 && seed % 2) {
        mb.use(0xb6c2c8, M.PLAIN).cyl(c.d, y + 0.1, r + 0.11, 0.07, yb - 1.6 - y, 6, { cap: false });
        mb.use(0xf4f5f3, M.PLAIN).box(c.d - 0.25, y + 1.95, -r - 0.05, c.d + 0.25, y + 2.3, -r + 0.12, 'xXyYz');
      }
    });
  mb.pop();
}
/** Where the deck runs too low above the ground for piers it lies on a wall. */
export function lowWall(mb, P, a, b, lod, lat, kind, env) {
  if (lod === 2 || b - a < 2) return;
  const wl = fn(lat.wl),
    wr = fn(lat.wr),
    n = Math.max(1, Math.ceil((b - a) / 4)),
    low = deckLow(kind);
  let run = null;
  const gr = (q) => [-wr(q) * 0.5, 0, wl(q) * 0.5].map((d) => env.h(q.x + q.nx * d, q.z + q.nz * d) - q.y),
    close = (e) => {
      if (run === null || e - run < 1) {
        run = null;
        return;
      }
      const R = P.run(run, e, 4),
        y = (q) => Math.min(...gr(q)) - 0.8;
      mb.use(C.concS, M.CONCRETE);
      bar(mb, R, [
        [(q) => -wr(q) * 0.5, y],
        [(q) => -wr(q) * 0.5, low + 0.03],
        [(q) => wl(q) * 0.5, low + 0.03],
        [(q) => wl(q) * 0.5, y],
      ]);
      run = null;
    };
  for (let i = 0; i <= n; i++) {
    const s = a + ((b - a) * i) / n,
      q = P.at(Math.min(s, P.s1 - 1e-3)),
      g = gr(q),
      on = low - Math.max(...g) < 0.95 && low - Math.min(...g) > -0.3;
    if (on && run === null) run = s;
    if (!on) close(s);
  }
  close(b);
}
const LONG = 62;
/** Is arc s inside a span that hangs in a truss? The masts stand outside of it. */
export const inTruss = (sp, s) => !!sp?.g?.some(([a, b, A, B]) => B - A > LONG && s > a - 3 && s < b + 3);
/** The part a..b of a through truss from A to B beside the deck: bottom chord below the deck, posts and diagonals, wind bracing above the wires. */
function truss(mb, P, A, B, a, b, lod, wl, wr, style) {
  const L = B - A,
    n = Math.max(6, 2 * Math.round(L / 16)),
    low = -1.35,
    H = Math.min(15, Math.max(8.6, L / 11)),
    top = (t) => 8.6 + (H - 8.6) * (1 - (2 * t - 1) ** 2),
    X = (sd, t, y) => {
      const s = A + L * t,
        q = P.at(Math.max(P.s0, Math.min(P.s1 - 1e-3, s)), false),
        d = sd * ((sd > 0 ? wl(q) : wr(q)) + 0.42);
      return [q.x + q.nx * d, q.y + y, q.z + q.nz * d];
    },
    inside = (t) => A + L * t >= a - 1e-3 && A + L * t < b - 1e-3;
  mb.use(style.paint, M.PLAIN);
  for (let i = 0; i < n; i++) {
    const t0 = i / n,
      t1 = (i + 1) / n;
    if (!inside((t0 + t1) / 2)) continue;
    const first = i === 0,
      last = i === n - 1;
    for (const sd of [1, -1]) {
      mb.beam(X(sd, t0, low), X(sd, t1, low), 0.5, 0.95, true);
      if (first) mb.beam(X(sd, t0, low + 0.3), X(sd, t1, top(t1)), 0.46, 0.55, true);
      else if (last) mb.beam(X(sd, t0, top(t0)), X(sd, t1, low + 0.3), 0.46, 0.55, true);
      else {
        mb.beam(X(sd, t0, top(t0)), X(sd, t1, top(t1)), 0.5, 0.6, true);
        mb.beam(
          X(sd, t0, i % 2 ? top(t0) - 0.25 : low + 0.4),
          X(sd, t1, i % 2 ? low + 0.4 : top(t1) - 0.25),
          0.34,
          0.36,
          false,
        );
      }
      if (i > 0 && !lod) mb.beam(X(sd, t0, low + 0.45), X(sd, t0, top(t0) - 0.3), 0.26, 0.26, false);
    }
    if (i > 0) {
      mb.beam(X(1, t0, top(t0)), X(-1, t0, top(t0)), 0.34, 0.42, false);
      if (!lod && !last) {
        mb.beam(X(1, t0, top(t0) + 0.03), X(-1, t1, top(t1) + 0.03), 0.18, 0.18, false);
        mb.beam(X(-1, t0, top(t0) - 0.2), X(1, t1, top(t1) - 0.2), 0.18, 0.18, false);
      }
    }
  }
}
/** Girders of spans that are longer than usual: plate girders outside the parapets, for a monorail a steel box that deepens towards the middle. */
export function strongSpans(mb, P, s0, s1, lod, lat, kind, style, sp) {
  if (lod === 2) return;
  const mono = kind === 'monorail';
  for (const [a0, b0, A, B, dep] of sp.g || []) {
    const a = Math.max(a0, s0),
      b = Math.min(b0, s1),
      L = B - A;
    if (b - a < 0.5) continue;
    const n = Math.max(2, Math.round((b - a) / 5)),
      S = Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n),
      R = S.map((s) => P.at(Math.min(s, P.s1 - 1e-3))),
      u = (r) => 1 - ((2 * (r.s - A)) / L - 1) ** 2,
      own = [a0 >= s0 && a0 <= A + 0.3, b0 <= s1 && b0 >= B - 0.3];
    if (mono) {
      const D = dep || 0;
      if (D < 0.25) continue;
      mb.use(style.paint, M.PLAIN);
      for (const o of lat.o) {
        const l = plus(o, 0.36),
          r = plus(o, -0.36),
          y = (q) => -1.5 - D * Math.max(0, u(q));
        sweep(
          mb,
          R,
          [
            [r, -1.4],
            [r, y],
            [l, y],
            [l, -1.4],
          ].reverse(),
        );
      }
      continue;
    }
    if (L > LONG) {
      truss(mb, P, A, B, a, b, lod, fn(lat.wl), fn(lat.wr), style);
      continue;
    }
    const up = Math.min(1.9, Math.max(0.95, L / 15 - 2.1)),
      bot = deckLow(kind) + 0.05;
    mb.use(style.paint, M.PLAIN);
    for (const sd of [1, -1]) {
      if (sd > 0 ? !lat.openL : !lat.openR) continue;
      const w = fn(sd > 0 ? lat.wl : lat.wr),
        D = (x) => (r) => sd * (w(r) + x),
        t = (r) => up * (0.55 + 0.45 * Math.max(0, u(r))),
        [d0, d1] = sd > 0 ? [D(0.175), D(0.3)] : [D(0.3), D(0.175)];
      bar(
        mb,
        R,
        [
          [d0, bot],
          [d0, t],
          [d1, t],
          [d1, bot],
        ],
        (own[0] ? 'a' : '') + (own[1] ? 'b' : ''),
      );
      if (lod === 0) {
        const m = Math.max(1, Math.round((b - a) / 2.4));
        for (let i = 0; i < m; i++) {
          const q = P.at(a + ((i + 0.5) * (b - a)) / m),
            y1 = t(q) - 0.06;
          frame(mb, q, sd * (w(q) + 0.3));
          if (sd > 0) mb.box(0, bot + 0.08, -0.05, 0.12, y1, 0.05, 'XYyzZ');
          else mb.box(-0.12, bot + 0.08, -0.05, 0, y1, 0.05, 'xYyzZ');
          mb.pop();
        }
      }
    }
    // the deck hangs on cross girders between the two plates
    if (lod === 0 && lat.openL && lat.openR) {
      const m = Math.max(2, Math.round((b - a) / 6));
      mb.use(style.paint, M.PLAIN);
      for (let i = 0; i < m; i++) {
        const q = P.at(a + ((i + 0.5) * (b - a)) / m),
          wl = fn(lat.wl)(q),
          wr = fn(lat.wr)(q);
        frame(mb, q);
        mb.box(-wr - 0.12, bot + 0.02, -0.16, wl + 0.12, bot + 0.42, 0.16, 'yYzZ');
        mb.pop();
      }
    }
  }
}
