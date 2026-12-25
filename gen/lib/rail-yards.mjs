// Depots and freight yards beside a line: a level rectangle with storage tracks. A lead branches off the outer track of the line, climbs or falls to the level of
// the yard and splits into two ladders; yards at the height of the line are joined at both ends. Track polylines are rail tops [x, y, z]; the first point of
// every track lies on the track it branches from.
import { trackOffsets } from '../../src/layers/rail-geom.js';
import { at, project, openHalf, staHalf } from './rail-align.mjs';
const hyp = Math.hypot,
  r2 = (v) => +v.toFixed(2);
export const BED = 0.62,
  GAP = 4.5,
  LADDER = { tan: 0.35, turn: 42 },
  LEAD = { r: 170, grade: 0.026 }; // rail top above the ground of the yard; track distance; slope of the ladders and length of their curves (radius 120 m)
/** Rectangle of a yard from its plan entry { line, side (1 left, -1 right of the line), at: [x km, z km] close to its middle, w (along the line), d }. */
export function yardRect(l, q) {
  const s = q.s ?? project(l, q.at[0] * 1000, q.at[1] * 1000).s,
    c = at(l, s),
    near = l.sta.filter((t) => Math.abs(t.s - s) < q.w / 2 + t.len / 2 + 60),
    h = Math.max(openHalf(l.kind, l.tracks), ...near.map((t) => staHalf(l.kind, l.tracks, t))) + 1.5,
    o = q.side * (h + q.d / 2);
  return { s, c, h, x: c.x + c.dz * o, z: c.z - c.dx * o, yaw: Math.atan2(-c.dz, c.dx) };
}
/** S-curve between two parallel tracks: lateral part 0..1 at 0..1 of its length, and the length it needs. */
const S = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t < 0.5 ? 2 * t * t : 1 - 2 * (1 - t) ** 2),
  curveLen = (w, r) => Math.sqrt(4 * r * Math.abs(w));
const lad = (s) => (s < LADDER.turn ? (LADDER.tan * s * s) / (2 * LADDER.turn) : LADDER.tan * (s - LADDER.turn / 2));
/** Where a storage track at lateral distance w leaves the ladder, and where it runs parallel. */
const leave = (w) => {
  const k = LADDER.tan * LADDER.turn;
  if (w < k) {
    const h = Math.sqrt((w * LADDER.turn) / LADDER.tan);
    return [h, 2 * h];
  }
  return [w / LADDER.tan, w / LADDER.tan + LADDER.turn];
};
/** Level and tracks of a yard. l: line with y (rail top per dense point), H: terrain. */
export function buildYard(l, q, H) {
  const r = yardRect(l, q),
    { c } = r,
    W = q.w / 2,
    off = trackOffsets(l.kind, l.tracks),
    out = off[0],
    ys = (u) => l.y[Math.max(0, Math.min(l.P.length - 1, Math.round(((r.s + u) / l.L) * (l.P.length - 1))))];
  // u runs with the line, v from the inner edge of the rectangle away from it
  const p = (u, v, y) => {
      const o = q.side * (r.h + v);
      return [r2(c.x + c.dx * u + c.dz * o), r2(y), r2(c.z + c.dz * u - c.dx * o)];
    },
    smp = [];
  for (let u = -W + 20; u <= W - 20; u += 40)
    for (let v = 10; v < q.d; v += 25) {
      const t = p(u, v, 0);
      smp.push(H.at(t[0], t[2]));
    }
  smp.sort((a, b) => a - b);
  let y = smp[smp.length >> 1] + BED + 0.15;
  const e = q.end ?? -1,
    both = Math.abs(ys(0) - y) < 1.6 && Math.abs(ys(-W) - ys(W)) < 1.2 && Math.abs(ys(-W) - ys(0)) < 0.8;
  if (both) y = (ys(0) + ys(-W) + ys(W)) / 3;
  const box = q.kind === 'container',
    vs = (
      box
        ? [4, 8.5, 13, 17.5, 62.5, 67, 71.5, 116.5, 121]
        : Array.from({ length: Math.min(24, Math.floor((q.d - 22) / GAP)) }, (_, i) => 4 + i * GAP + (i > 9 ? 9 : 0))
    ).filter((v) => v < q.d - 14),
    vm = vs[vs.length >> 1],
    v0 = -(r.h - out);
  const tracks = [],
    add = (a) => {
      const o = [];
      for (const t of a) {
        const b = o[o.length - 1];
        if (!b || hyp(t[0] - b[0], t[2] - b[2]) > 0.6) o.push(t);
      }
      if (o.length > 1) tracks.push(o);
    };
  // lead: leaves the line 10 m inside the rectangle; d = distance from the end where it comes in
  const U = (d) => e * (W - d),
    ya = ys(U(36)),
    dy = y - ya,
    len = Math.max(curveLen(vm - v0, LEAD.r) * 1.05, Math.abs(dy) / LEAD.grade + 30),
    lead = [],
    n = Math.ceil(len / 10);
  for (let i = 0; i <= n; i++) {
    const t = i / n,
      k = Math.max(0, Math.min(1, (t * len - 25) / (len - 45))),
      g = k * k * (3 - 2 * k);
    lead.push(
      p(U(10 + len * t), v0 + (vm - v0) * S(t), t * len < 26 ? ys(U(10 + len * t)) : ya + dy * (g * 0.3 + k * 0.7)),
    );
  }
  const d1 = 10 + len,
    F = q.w - 16,
    run = (d, v, far) => {
      const o = [];
      for (let u = d; ; u += 50) {
        const g = Math.min(u, far);
        o.push(p(U(g), v, y));
        if (g >= far) break;
      }
      return o;
    };
  const back = both ? curveLen(vs[0] - v0, LEAD.r) + 10 : 0,
    far = (v) => (v === vs[0] && both ? q.w - back : v < 30 && both ? Math.min(F, q.w - back - 4) : F);
  add([...lead, ...run(d1 + 10, vm, far(vm))]);
  for (const sg of [1, -1]) {
    const V = vs.filter((v) => (v - vm) * sg > 0.1).sort((a, b) => (a - b) * sg);
    let from = 0;
    for (const v of V) {
      const w = Math.abs(v - vm),
        [s1, s2] = leave(w),
        pts = [];
      for (let s = from; ; s += 8) {
        const g = Math.min(s, s2),
          rest = s2 - g,
          k = LADDER.tan / (2 * LADDER.turn),
          vv = g <= s1 ? lad(g) : w - k * rest * rest;
        pts.push(p(U(d1 + 6 + g), vm + sg * vv, y));
        if (g >= s2) break;
      }
      const f = far(v),
        a = d1 + 6 + s2;
      from = s1;
      if (f - a < 60) break;
      add([...pts, ...run(a + 10, v, f)]);
      if (v === vs[0] && both) {
        const m = Math.ceil(back / 10),
          o = [];
        for (let i = 0; i <= m; i++) {
          const t = i / m,
            d = q.w - back + (back - 10) * t;
          o.push(p(U(d), vs[0] + (v0 - vs[0]) * S(t), y + (ys(U(d)) - y) * S(t)));
        }
        add(o.reverse());
      }
    }
  }
  const pad = box
    ? [
        [22, 58],
        [76, 112],
      ]
        .filter((v) => v[1] < q.d)
        .map(([a, b]) => {
          const s = d1 + 6 + leave(Math.max(Math.abs(a - vm), Math.abs(b - vm)))[1] + 20,
            w = Math.round(F - s - 10),
            m = p(U(s + w / 2), (a + b) / 2, y);
          return { x: m[0], z: m[2], yaw: +r.yaw.toFixed(4), w, d: b - a };
        })
    : [];
  return {
    id: q.id,
    zh: q.zh,
    line: l.id,
    kind: q.kind || 'depot',
    x: r2(r.x),
    z: r2(r.z),
    yaw: +r.yaw.toFixed(4),
    w: q.w,
    d: q.d,
    y: r2(y - BED),
    joined: both ? 2 : 1,
    platforms: pad,
    tracks,
  };
}
/** Pieces for the tiles: { x, z, yard, line, i (track), p, pre, post, end }, at most about 200 m long. */
export function yardPieces(y) {
  const o = [];
  y.tracks.forEach((t, k) => {
    for (let i = 0; i < t.length - 1;) {
      let j = i + 1,
        s = 0;
      while (j < t.length - 1 && s < 170) {
        s += hyp(t[j][0] - t[j - 1][0], t[j][2] - t[j - 1][2]);
        j++;
      }
      const m = t[(i + j) >> 1];
      o.push({
        x: m[0],
        z: m[2],
        yard: y.id,
        line: y.line,
        i: k,
        p: t.slice(Math.max(0, i - 1), Math.min(t.length, j + 2)),
        pre: i > 0 ? 1 : 0,
        post: j < t.length - 1 ? 1 : 0,
        end: j === t.length - 1 ? 1 : 0,
      });
      i = j;
    }
  });
  return o;
}
