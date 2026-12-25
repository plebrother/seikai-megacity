// Everything painted on the drawable part of an edge: centre, lane and edge lines, arrows, words, bus and bicycle marks, parking bays,
// plus manholes, drains and asphalt patches. What waits at the ends comes from the approach codes (core/junction.js approachOf).
import { ROADS as R, ROAD_LIST, NODE_CTRL as K, LAYER } from '../../core/constants.js';
import { M } from '../../core/matids.js';
import { lineOffsets, laneOffset, laneCount, laneTurns } from '../../core/lanes.js';
import { Rng, hashN } from '../../core/rng.js';
import { Paint, WHITE, YELLOW, at, part, band, heading, pos, clamp, mix, tone, foot, streetHash } from './roads.kit.js';
import { gutterOf } from './roads.section.js';
import { word, column, arrow, bicycle, chevron } from './roads.glyphs.js';

const CITY = new Set(['CBD', 'COMMERCIAL', 'MIXED', 'VERTICAL', 'WATERFRONT', 'RESORT', 'CIVIC']),
  QUIET = new Set(['RES_LOW', 'RES_MID', 'SUBURB', 'HILLSIDE', 'OLDTOWN', 'DANCHI', 'HERITAGE', 'POOR']),
  BLUE = 0x6aa9d8,
  BUS = 0xb9968c,
  GREEN = 0x9cc3a0;
export const decode = (c) => ({ ctrl: c & 3, turns: (c >> 2) & 7, yields: !!(c & 32) });
/** Centre line of a class: [colour, width, dashed]. calm: far from junctions and bends. */
export function centreStyle(e, ctrl, calm) {
  const n = e.lf + e.lb;
  if (n > 3) return [WHITE, 0.2, false];
  if (e.cls === R.MOUNTAIN) return [YELLOW, 0.15, false];
  if (e.cls === R.STREET || e.cls === R.SERVICE) return [WHITE, 0.15, calm || ctrl !== K.SIGNAL];
  return !calm && ctrl === K.SIGNAL
    ? [YELLOW, 0.15, false]
    : streetHash(e, 5) < 0.5
      ? [YELLOW, 0.15, false]
      : [WHITE, 0.15, true];
}
/** Coloured lanes of an edge as [upper offset, lower offset, colour], from left to right. */
export function tints(e, C) {
  const c = ROAD_LIST[e.cls],
    h = e.w / 2,
    o = [];
  if (e.st === 'T' || foot(e.cls)) return o;
  const lane = (dir, i) => {
    const m = laneOffset(e, dir, i);
    return [m + c.lw / 2, m - c.lw / 2];
  };
  if (busLane(e, C))
    for (const dir of [1, -1]) if (laneCount(e, dir) > 2) o.push([...lane(dir, 0), mix(BUS, C.road, 0.35)]);
  if ((e.cls === R.LANE || e.cls === R.STREET) && e.w >= 5.4 && QUIET.has(C.key) && streetHash(e, 3) < 0.28) {
    const s = streetHash(e, 4) < 0.5 ? 1 : -1,
      g = gutterOf(e.cls, s > 0 ? e.swL : e.swR, e.st),
      a = h - g,
      b = e.cls === R.LANE ? h - 0.95 : 0;
    if (a - b > 0.4 && b > 0)
      o.push(s > 0 ? [a, b, mix(GREEN, C.road, 0.3 + C.old * 0.6)] : [-b, -a, mix(GREEN, C.road, 0.3 + C.old * 0.6)]);
  }
  return o.sort((p, q) => q[0] - p[0]);
}
const busLane = (e, C) => e.cls === R.TRUNK && (CITY.has(C.key) || streetHash(e, 1) < 0.3) && streetHash(e, 2) < 0.6;
/** Bay strip along a kerb: [outer, inner] offsets from the axis, null = no parking on this side. */
function bays(e, side) {
  const w = side > 0 ? e.pl : e.pr,
    h = e.w / 2;
  if (w > 1.5) return [h - 0.5, h - w];
  if (e.cls === R.BOULEVARD) return [h - 0.5, h - ROAD_LIST[e.cls].sh + 0.12];
  return null;
}

/** ends: [approach at a, approach at b] (decoded). gaps: arc ranges without paint. ban: lateral ranges [lo, hi] covered by tram tracks. stone: paved with setts, no lines. */
export function paintEdge(mb, e, F, C, lod, { ends, gaps, ban, stone = false }) {
  if (foot(e.cls)) return null;
  const P = new Paint(mb, F, lod, { road: C.road, wear: C.wear, gaps }),
    L = F.L,
    c = ROAD_LIST[e.cls],
    ln = stone ? { edge: [], lane: [], centre: [], median: [] } : lineOffsets(e),
    fast = e.cls <= R.RAMP,
    ok = (d) => !ban.some((b) => d > b[0] - 0.1 && d < b[1] + 0.1),
    rng = new Rng(hashN(e.id, 911));
  const [A, B] = ends,
    near = (q) => (q.ctrl === K.SIGNAL ? Math.min(32, L * 0.42) : 0),
    za = near(A),
    zb = near(B),
    op = (side) =>
      (Array.isArray(e.op) ? e.op : []).filter((o) => o[0] === side).map((o) => [o[1] - e.ta, o[2] - e.ta]);
  // edge lines; where another carriageway runs alongside, a row of thick short dashes takes their place
  for (const d of ln.edge) {
    if (!ok(d)) continue;
    const j = op(Math.sign(d));
    let s = 0;
    for (const [a, b] of j.sort((p, q) => p[0] - q[0])) {
      if (a > s) P.line(d, s, a, fast ? 0.2 : 0.15);
      if (e.cls !== R.RAMP) P.dash(Math.sign(d) * (e.w / 2 - 0.25), Math.max(a, 0), Math.min(b, L), 3, 3, 0.35);
      s = Math.max(s, b);
    }
    if (s < L) P.line(d, s, L, fast ? 0.2 : 0.15);
  }
  for (const d of ln.median) if (ok(d)) P.line(d, 0, L, 0.15);
  // centre line: solid near signals, in tight bends and on crests, dashed where overtaking is possible
  if (
    ln.centre.length &&
    ln.centre.every(ok) &&
    L > 1 &&
    !(e.cls === R.STREET && QUIET.has(C.key) && streetHash(e, 6) < 0.35) &&
    !(e.cls === R.SERVICE && L < 40)
  )
    for (const d of ln.centre) {
      const cuts = [0, L];
      if (za) cuts.push(za);
      if (zb) cuts.push(L - zb);
      const hard = bends(F);
      for (const r of hard) cuts.push(...r);
      cuts.sort((p, q) => p - q);
      let run = null;
      const flush = () => {
        if (!run) return;
        const [s0, s1, [col, w, dashed]] = run;
        if (dashed)
          P.dash(
            d,
            s0,
            s1,
            e.cls === R.STREET ? 3 : 5,
            e.cls === R.STREET ? 3 : 5,
            w,
            col,
            C.old > 0.3 ? () => rng.chance(0.12) : null,
          );
        else P.line(d, s0, s1, w, col);
      };
      for (let i = 1; i < cuts.length; i++) {
        const s0 = cuts[i - 1],
          s1 = cuts[i],
          m = (s0 + s1) / 2;
        if (s1 - s0 < 0.01) continue;
        const st =
          m < za
            ? centreStyle(e, K.SIGNAL, false)
            : m > L - zb
              ? centreStyle(e, K.SIGNAL, false)
              : hard.some((r) => m > r[0] && m < r[1]) && e.cls !== R.STREET && e.lf + e.lb < 4
                ? [YELLOW, 0.15, false]
                : centreStyle(e, 0, true);
        if (run && String(run[2]) === String(st)) run[1] = s1;
        else {
          flush();
          run = [s0, s1, st];
        }
      }
      flush();
    }
  // lane dividers: solid for the lanes that arrive at a signal
  const [on, off] = fast ? [8, 12] : [5, 5];
  for (const d of ln.lane) {
    if (!ok(d)) continue;
    const one = !e.lb || !e.lf,
      dir = one ? (e.lf ? 1 : -1) : d > (ln.centre[0] ?? 0) ? 1 : -1,
      z = dir > 0 ? zb : za,
      s0 = dir > 0 ? 0 : z,
      s1 = dir > 0 ? L - z : L;
    if (z) P.line(d, dir > 0 ? s1 : 0, dir > 0 ? L : s0, 0.15);
    if (s1 - s0 > 3)
      P.dash(
        d,
        s0 + (dir < 0 && z ? off * 0.6 : off * 0.3),
        s1 - (dir > 0 && z ? off * 0.6 : off * 0.3),
        on,
        off,
        fast ? 0.2 : 0.15,
      );
  }
  if (lod) return P;
  // arrows, words, digits, per travel direction. S(x): arc position x metres before the end of the lane
  for (const dir of [1, -1]) {
    const n = laneCount(e, dir),
      end = dir > 0 ? B : A,
      S = (x) => (dir > 0 ? L - x : x),
      D = (i) => laneOffset(e, dir, i),
      put = (G, x, i, col = WHITE, pad) => ok(D(i)) && P.sign(G, S(x), dir, D(i), col, pad);
    if (!n) continue;
    if (end.ctrl === K.SIGNAL && end.turns && (n > 1 || (e.cls <= R.COLLECTOR && end.turns !== 7)))
      for (let i = 0; i < n; i++)
        for (const x of n > 1 ? [8.5, 25, 48] : [8.5, 28])
          if (x < L - (x > 9 ? 14 : 1)) put(arrow(laneTurns(n, i, end.turns)), x, i);
    if (end.yields && end.ctrl === K.STOP && L > 7.5 && !fast) {
      const w = clamp(c.lw * 0.42, 0.9, 1.35),
        l = e.cls >= R.LANE ? 1.35 : 1.7,
        G = column('止まれ', w, l, 0.35);
      for (let i = 0; i < n; i++) put(G, 1 + 3 * l + 0.7, i);
    }
    const digits = String(c.v),
      fit = [...digits].every((q) => '01234568'.includes(q));
    if (fit && !fast && c.v >= 30 && e.st !== 'T' && L > 55 && (streetHash(e, 8) < 0.7 || c.v > 45)) {
      const big = c.v >= 50,
        G = word(digits, big ? 0.62 : 0.55, big ? 3.4 : 2.4);
      for (let x = L - 16 - rng.f(0, 8), k = 0; x > 60 && k < 3; x -= 170, k++)
        for (let i = 0; i < Math.min(n, 2); i++) put(G, x, i, YELLOW);
    }
    if (e.cls === R.LANE && QUIET.has(C.key) && L > 34 && streetHash(e, 9) < 0.4)
      put(word('30', 0.55, 2.2), L - 9, 0, YELLOW);
    if (busLane(e, C) && n > 2) {
      const G = column('バス専用', 1.5, 1.9, 0.5);
      for (let x = L - 26; x > 62; x -= 95) put(G, x, 0);
    }
    if (e.cls >= R.TRUNK && e.cls <= R.COLLECTOR && !busLane(e, C) && streetHash(e, 7) < 0.55) {
      const lw = c.lw,
        G = chevron(0.75, 1.5).map((q) => q.map((p) => [p[0] - lw / 2 + 0.55, p[1]])),
        bike = bicycle(1.1, 1.7).map((q) => q.map((p) => [p[0] - lw / 2 + 0.75, p[1]]));
      let k = 0;
      for (let x = L - 7; x > 4; x -= 10, k++) {
        const d0 = D(0) + dir * lw * 0.5 - dir * 0.55,
          w = k % 6 === 2 ? 0.62 : 0.4,
          a = S(x),
          s0 = dir > 0 ? a : a - 1.8;
        if (!ok(d0) || !P.take(s0 - 0.2, s0 + 2, Math.min(d0 - w, d0 + w), Math.max(d0 - w, d0 + w))) continue;
        for (const q of k % 6 === 2 ? bike : G)
          P.poly(
            q.map((p) => [a + dir * p[1], D(0) - dir * p[0]]),
            k % 6 === 2 ? WHITE : BLUE,
          );
      }
    }
  }
  for (const side of [1, -1]) {
    // parking bays, the raster of parked cars in layers/furniture.js
    const b = bays(e, side);
    if (!b || L < 30) continue;
    const c0 = za || e.ta > 0 ? (A.ctrl === K.SIGNAL ? 8 : 7) : 0.6,
      c1 = e.tb > 0 ? (B.ctrl === K.SIGNAL ? 8 : 7) : 0.6,
      R0 = Array.isArray(e.pk)
        ? e.pk.filter((q) => q[0] === side).map((q) => [q[1] - e.ta, q[2] - e.ta])
        : [[c0 + 6, L - c1 - 6]];
    for (const [s0, s1] of R0)
      for (let s = Math.max(0.2, s0); s <= Math.min(s1, L - 0.2) + 0.01; s += 6) {
        const d0 = side * b[0],
          d1 = side * b[1],
          lo = Math.min(d0, d1),
          hi = Math.max(d0, d1);
        if (P.take(s - 0.06, s + 0.06, lo, hi)) P.rect(s - 0.06, s + 0.06, lo, hi, WHITE);
      }
  }
  return P;
}
/** Arc ranges where the road bends too much to see far ahead. */
function bends(F) {
  const S = F.S,
    o = [];
  for (let i = 1; i < S.length - 1; i++) {
    const a = S[i - 1],
      b = S[i],
      c = S[i + 1],
      l0 = Math.hypot(b.x - a.x, b.z - a.z),
      l1 = Math.hypot(c.x - b.x, c.z - b.z),
      k = Math.abs((b.x - a.x) * (c.z - b.z) - (b.z - a.z) * (c.x - b.x)) / (l0 * l1),
      g = (b.y - a.y) / l0 - (c.y - b.y) / l1;
    if (k / ((l0 + l1) / 2) > 0.009 || g > 0.03) {
      const s0 = Math.max(0, b.s - 14),
        s1 = Math.min(F.L, b.s + 14),
        l = o[o.length - 1];
      if (l && s0 < l[1] + 12) l[1] = s1;
      else o.push([s0, s1]);
    }
  }
  return o;
}

/** How far a strip can come out of the surface of a road that climbs in a bend (its pieces are warped, their two triangles differ). */
function warp(S, h) {
  let m = 0;
  for (let i = 1; i < S.length; i++) {
    const a = S[i - 1],
      b = S[i],
      g = Math.abs(b.y - a.y) / (Math.hypot(b.x - a.x, b.z - a.z) || 1);
    m = Math.max(m, g * h * Math.abs(a.vx * b.vz - a.vz * b.vx));
  }
  return m;
}
/** Manholes, drain grates and repaired asphalt, all on LAYER.PATCH and never on top of each other. */
export function covers(mb, e, F, C, { gaps, ban }) {
  if (foot(e.cls) || e.st === 'T' || F.L < 6) return;
  const rng = new Rng(hashN(e.id, 733)),
    h = e.w / 2,
    Q = new Paint(mb, F, 0, { gaps, y: LAYER.PATCH }),
    free = (d) => !ban.some((b) => d > b[0] - 0.8 && d < b[1] + 0.8),
    fast = e.cls <= R.RAMP;
  if (!fast && e.st === 'G') {
    const n = clamp(Math.floor(F.L / 38 + rng.next()), 0, 8);
    for (let i = 0; i < n; i++) {
      const s = (F.L * (i + rng.f(0.2, 0.8))) / n,
        d = rng.sign() * (rng.chance(0.4) ? rng.f(0.3, 0.9) : h - rng.f(1.2, 1.9));
      if (
        Math.abs(d) > h - 0.9 ||
        Math.abs(d) < e.med / 2 + 0.6 ||
        !free(d) ||
        !Q.take(s - 0.45, s + 0.45, d - 0.45, d + 0.45)
      )
        continue;
      manhole(mb, F, s, d, C, rng);
    }
  }
  for (const side of [1, -1]) {
    const sw = side > 0 ? e.swL : e.swR,
      g = gutterOf(e.cls, sw, e.st);
    if (g < 0.3 || e.cls === R.MOUNTAIN) continue;
    const st = rng.f(17, 24);
    for (let s = rng.f(3, 12); s < F.L - 1.2; s += st) {
      const d1 = side * (h - 0.03),
        d0 = side * (h - g + 0.03);
      if (Q.take(s, s + 0.8, Math.min(d0, d1), Math.max(d0, d1)))
        grate(mb, F, s, Math.max(d0, d1), Math.min(d0, d1), C);
    }
  }
  const p = clamp(0.25 + C.old * 2, 0.2, 1.1) * (e.cls === R.INDUSTRIAL ? 1.5 : 1) * (fast ? 0.35 : 1),
    n = Math.floor((F.L / 55) * p + rng.next()),
    in0 = e.med / 2 + 0.25,
    out0 = h - 0.75;
  for (let i = 0; i < n; i++) {
    const trench = rng.chance(0.3),
      l = trench ? rng.f(7, 26) : rng.f(1.2, 5),
      w = trench ? rng.f(0.7, 1.1) : rng.f(0.9, 2.4),
      s = rng.f(0.5, Math.max(0.6, F.L - l - 0.5)),
      sd = rng.sign(),
      c = rng.f(in0 + w / 2, Math.max(in0 + w / 2, out0 - w / 2)) * sd,
      k = tone(C.road, rng.chance(0.6) ? rng.f(0.93, 0.965) : rng.f(1.03, 1.05));
    if (Math.abs(c) + w / 2 > out0 + 0.01 || !free(c)) continue;
    const S = part(F, s, s + l),
      up = warp(S, h);
    if (up > 0.008 || !Q.take(s, s + l, c - w / 2, c + w / 2)) continue;
    mb.use(k, M.ASPHALT);
    band(mb, S, c + w / 2, c - w / 2, LAYER.PATCH + Math.min(0.004, up)); // in the middle between road and markings
  }
}
function manhole(mb, F, s, d, C, rng) {
  const q = at(F, s),
    [hx, hz] = heading(F, s),
    a = at(F, Math.max(0, s - 0.4)),
    b = at(F, Math.min(F.L, s + 0.4)),
    l = Math.hypot(b.x - a.x, b.z - a.z) || 1,
    g = (b.y - a.y) / l,
    o = pos(q, d, LAYER.PATCH),
    n = 12,
    r1 = 0.33,
    r0 = 0.285,
    lid = rng.chance(0.12) ? rng.pick([0x7fa8bf, 0x9db58c, 0xc49a86]) : 0x7b8592,
    P = (r, i) => {
      const u = (i / n) * Math.PI * 2,
        x = Math.cos(u) * r,
        z = Math.sin(u) * r;
      return [o[0] + x, o[1] + (x * hx + z * hz) * g, o[2] + z];
    };
  const ring = (ra, rb, col) => {
    mb.use(col, M.PLAIN);
    const k = mb.nv;
    for (let i = 0; i < n; i++) {
      mb.v(...P(ra, i), -g * hx, 1, -g * hz);
      mb.v(...P(rb, i), -g * hx, 1, -g * hz);
    }
    for (let i = 0; i < n; i++) {
      const u = k + i * 2,
        v = k + ((i + 1) % n) * 2;
      mb.i3(u, u + 1, v + 1);
      mb.i3(u, v + 1, v);
    }
  };
  ring(r1, r0, mix(C.road, 0x5f6b7c, 0.55));
  ring(r0, 0.17, lid);
  ring(0.17, 0.0001, tone(lid, 1.12));
}
/** Drain grate in the gutter: bars and slots side by side. */
function grate(mb, F, s, d1, d0, C) {
  const n = 5,
    w = 0.8 / (2 * n + 1);
  for (let i = 0; i < 2 * n + 1; i++) {
    mb.use(i % 2 ? 0x59657a : mix(C.gutter, 0x8b96a3, 0.7), M.PLAIN);
    band(mb, part(F, s + i * w, s + (i + 1) * w), d1, d0, LAYER.PATCH);
  }
}
