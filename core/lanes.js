// Lane geometry shared by markings, traffic and validators. Left-hand traffic.
// Offsets are lateral, positive = left of the a->b direction (use with core/ribbon.js off3 / strip).
// Optional edge fields pl / pr: width of a parking strip along the left / right kerb (its width is part of e.w).
import { ROADS as R, ROAD_LIST } from './constants.js';
/** Width of a lane and of the shoulder as they are on this road: those of the class; where a road is too narrow for them, so that the two directions would lie on each other, the room is shared out. */
export function laneSize(e) {
  const c = ROAD_LIST[e.cls],
    lf = e.lf | 0,
    lb = e.lb | 0,
    n = lf + lb;
  if (n < 2 || !lf || !lb || (n === 2 && e.w < 5.5)) return [c.lw, c.sh];
  const free = e.w - (e.pl || 0) - (e.pr || 0);
  if (free - 2 * c.sh - (n - 1) * c.lw >= (n > 2 ? 2.4 : 2.15)) return [c.lw, c.sh];
  const sh = Math.min(c.sh, 0.3),
    med = e.med > 0 ? e.med + 0.4 : 0;
  return [Math.min(c.lw, Math.max(1.9, (free - med - 2 * sh) / n)), sh];
}
const side = (e, dir) => e.w / 2 - laneSize(e)[1] - ((dir > 0 ? e.pl : e.pr) || 0);
/** Centre of lane i (0 = next to the kerb) for travel direction dir (1 = a->b, -1 = b->a). */
export function laneOffset(e, dir, i) {
  return dir * (side(e, dir) - (i + 0.5) * laneSize(e)[0]);
}
export const laneCount = (e, dir) => (dir > 0 ? e.lf : e.lb);
/** Lateral offsets of painted longitudinal lines: { edge: [solid edge lines], lane: [dashed lane dividers], centre: [centre line(s)],
 *  median: [solid lines beside a raised median] } */
export function lineOffsets(e) {
  const c = ROAD_LIST[e.cls],
    [lw] = laneSize(e),
    a = side(e, 1),
    b = side(e, -1),
    o = { edge: [], lane: [], centre: [], median: [] };
  if (!e.lf && !e.lb) return o;
  if (e.cls === R.LANE) {
    // residential lanes: only the walking margin is marked, on narrow one-way lanes on the side away from the cars
    if (e.w >= 4.8) o.edge.push(e.w / 2 - 0.85, 0.85 - e.w / 2);
    else if (e.w >= 3.9 && !(e.lf && e.lb)) o.edge.push((e.lf ? -1 : 1) * (e.w / 2 - 0.8));
    return o;
  }
  if (c.sh >= 0.5) o.edge.push(a, -b);
  else {
    if (e.pl) o.edge.push(a);
    if (e.pr) o.edge.push(-b);
  }
  for (let i = 1; i < e.lf; i++) o.lane.push(a - i * lw);
  for (let i = 1; i < e.lb; i++) o.lane.push(-(b - i * lw));
  if (e.lb && e.lf) {
    const l = a - e.lf * lw,
      r = -(b - e.lb * lw);
    if (e.med > 0) o.median.push(e.med / 2 + 0.2, -e.med / 2 - 0.2);
    else if (l - r > 0.5) o.centre.push(l, r);
    else o.centre.push((l + r) / 2);
  }
  return o;
}
/** Which turns lane i of n arriving lanes serves (0 = kerb lane). turns: bits 1 left, 2 straight, 4 right (junction.js turnsFrom). */
export function laneTurns(n, i, turns) {
  if (n < 2) return turns;
  let m = 0;
  if (i === 0) m |= turns & 1;
  if (i === n - 1) m |= turns & 4;
  if (n === 2 || i < n - 1 || !(turns & 4)) m |= turns & 2;
  if (n === 2 && i === 1 && turns === 7) m = 6;
  return m || turns & (i ? 6 : 3) || turns;
}
/** Point on a polyline [[x,y,z]...] at arc position s (metres in plan) moved left by d. Returns {x,y,z,dx,dz} (dx,dz = heading a->b). */
export function pointOn(p, s, d = 0) {
  let i = 1,
    l = 0;
  for (; i < p.length; i++) {
    l = Math.hypot(p[i][0] - p[i - 1][0], p[i][2] - p[i - 1][2]);
    if (s <= l || i === p.length - 1) break;
    s -= l;
  }
  const a = p[i - 1],
    b = p[i],
    t = l ? Math.max(0, Math.min(1, s / l)) : 0,
    dx = (b[0] - a[0]) / (l || 1),
    dz = (b[2] - a[2]) / (l || 1);
  return {
    x: a[0] + (b[0] - a[0]) * t + dz * d,
    y: a[1] + (b[1] - a[1]) * t,
    z: a[2] + (b[2] - a[2]) * t - dx * d,
    dx,
    dz,
  };
}

// ---------------- works and standing vehicles in the carriageway
// Generator stage 80 writes per tile (x, z = middle of the edge, so they come with the edge; s in metres along e.p from the a end; side 1 = left of a -> b, -1 = right):
//   lane_closed [{ x, z, edge, side, lane, s0, s1, w }]   road works. lane counts from the kerb; w = closed width from the kerb where the direction has a single lane (both directions then use the rest by turns)
//   kerb_busy   [{ x, z, edge, side, s0, s1, w }]         vehicles at the kerb, w metres wide from it
/** Copies of the edges that are concerned, with the field ob = [{ side, s0, s1, w, lane?, ctl? }]. */
export function withObstacles(net, closed, busy) {
  if (!net || !(closed?.length || busy?.length)) return net;
  const m = new Map(),
    add = (q, ctl) => {
      if (!Number.isFinite(q?.s0 + q?.s1) || !(q.side === 1 || q.side === -1)) return;
      let l = m.get(q.edge);
      if (!l) m.set(q.edge, (l = []));
      l.push({
        side: q.side,
        s0: Math.min(q.s0, q.s1),
        s1: Math.max(q.s0, q.s1),
        w: Number.isFinite(q.w) ? q.w : 0,
        lane: ctl && Number.isInteger(q.lane) ? q.lane : undefined,
        ctl: ctl ? 1 : 0,
      });
    };
  for (const q of closed || []) add(q, true);
  for (const q of busy || []) add(q, false);
  return { ...net, edges: net.edges.map((e) => (m.has(e.id) ? { ...e, ob: m.get(e.id) } : e)) };
}
export const PASS = { hold: 3, side: 1.4, edge: 1.3 }; // metres: the way round is kept so far before and behind an obstacle; middle of a lane from the obstacle; middle of a lane from the other kerb
/** How cars get past one obstacle o of edge e. at(dir, i): lateral place of a lane (left +). Returns { t: length of the slide, a, b: where the way round begins and ends,
 *  to: { [dir]: new lateral place }, pinch: both directions share one track, shut: [[dir, lane]...] }. */
export function wayRound(e, o, at) {
  const h = e.w / 2,
    n = laneCount(e, o.side) | 0,
    m = laneCount(e, -o.side) | 0,
    c = h - o.w,
    r = { t: 0, a: o.s0, b: o.s1, to: {}, pinch: false, shut: [] },
    small = ROAD_LIST[e.cls].lw < 3;
  if (n > 1) {
    for (let i = 0; i < n; i++)
      if (o.lane === i || (o.lane === undefined && o.side * at(o.side, i) + 1 > c)) r.shut.push([o.side, i]);
    return r;
  }
  const my = n ? o.side : -o.side,
    d = o.side * at(my, 0),
    lim = Math.max(-(h - PASS.edge), Math.min(d, c - PASS.side));
  let slide = Math.abs(lim - d);
  if (slide > 0.05) r.to[my] = o.side * lim;
  if (n && m === 1) {
    const q = o.side * at(-o.side, 0),
      need = small ? 2.4 : 2.75;
    if (lim - q < need) {
      const out = Math.max(-(h - PASS.edge), lim - need);
      if (lim - out > need - 0.03) {
        r.to[-o.side] = o.side * out;
        slide = Math.max(slide, Math.abs(out - q));
      } else r.pinch = true;
    }
  }
  if (!slide && !r.pinch) return r;
  r.t = Math.max(7, Math.min(14, 5.5 * slide));
  r.a = o.s0 - PASS.hold - r.t;
  r.b = o.s1 + PASS.hold + r.t;
  return r;
}
