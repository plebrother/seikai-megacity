// Plan geometry of ramps: the lane beside the carriageway, the nose, and the free path between two poses. Every merge and diverge is on the left.
import { roadWidth, ROADS as R } from '../../core/constants.js';
import { resample } from '../../core/geo.js';
import { alignment } from '../../plan/expressways.js';
export const RAMP_W = roadWidth(R.RAMP, 1, 0, 0),
  TAPER = 75,
  NOSE = 48,
  OPEN = 2.4; // width of one lane ramps, length of the taper, of the nose, gap at its end
export const LANE_OFF = 100,
  LANE_ON = 130; // lengths of the lane beside the carriageway before leaving and after joining
const GRID = 25,
  SLOPE = (2 * OPEN) / NOSE,
  ANG = Math.atan(SLOPE),
  turn = (dx, dz, a) => {
    const c = Math.cos(a),
      s = Math.sin(a);
    return [dx * c - dz * s, dx * s + dz * c];
  };
/** Connection with a carriageway. off: leaves (true) or joins it, s: station of the DIVERGE / MERGE node, dir: carriageway, lane: length of the lane beside it. */
export class Link {
  constructor(route, dir, s, off, lane = off ? LANE_OFF : LANE_ON, w = RAMP_W) {
    this.r = route;
    this.dir = dir;
    this.s = s;
    this.off = off;
    this.lane = lane;
    this.w = w;
    this.k = off ? 1 : -1;
    this.d = (route.wAt(s) + w) / 2;
  }
  /** The link whose nose ends (starts) at station s. Its node lies on a 25 m grid, the lane takes up the rest: nodes of both carriageways are equal or well apart. */
  static tip(route, dir, s, off, lane, w) {
    const l = new Link(route, dir, 0, off, lane, w),
      k = l.k * dir,
      u = (s - k * (l.lane + NOSE)) / GRID,
      v = (k > 0 ? Math.floor(u + 1e-6) : Math.ceil(u - 1e-6)) * GRID;
    l.lane = (s - v) * k - NOSE;
    l.s = route.wrap(v);
    l.d = (route.wAt(l.s) + l.w) / 2;
    return l;
  }
  /** station t metres from the node towards the ramp */
  st(t) {
    return this.r.wrap(this.s + this.k * this.dir * t);
  }
  gap(t) {
    const u = Math.max(0, t - this.lane);
    return (OPEN * u * u) / (NOSE * NOSE);
  }
  /** middle of the lane; before the node it moves in with the outer edge of the taper */
  at(t) {
    return this.r.car(this.st(t), this.dir, this.d + this.gap(t) + (Math.min(0, t) / TAPER) * this.w);
  }
  /** end of the nose: { x, z, dx, dz, y, g } with the heading of the traffic and the grade in its direction */
  tip() {
    const t = this.lane + NOSE,
      q = this.at(t),
      [dx, dz] = turn(q.dx, q.dz, -ANG * this.k),
      a = this.r.car(this.st(t - 6), this.dir).y,
      b = this.r.car(this.st(t + 6), this.dir).y;
    return { x: q.x, z: q.z, dx, dz, y: q.y, g: ((b - a) / 12) * this.k };
  }
  /** stations of the carriageway that are taken by taper, lane and nose, as a range along the route */
  range(more = 0) {
    const a = this.s - this.k * this.dir * (TAPER + more),
      b = this.s + this.k * this.dir * (this.lane + NOSE + more);
    return a < b ? [a, b] : [b, a];
  }
}
/** Loose end of a carriageway that goes on as a ramp (radial routes at a T): start = true when the ramp begins here. */
export class Tail {
  constructor(route, dir, s, start) {
    this.r = route;
    this.dir = dir;
    this.s = s;
    this.start = start;
    this.w = RAMP_W;
  }
  tip() {
    const q = this.r.car(this.s, this.dir),
      a = this.r.car(this.s - 6 * this.dir, this.dir).y,
      b = this.r.car(this.s + 6 * this.dir, this.dir).y;
    return { ...q, g: (b - a) / 12 };
  }
}
const ang = (a, b) => Math.atan2(a.dx * b.dz - a.dz * b.dx, a.dx * b.dx + a.dz * b.dz);
/** One bend between two poses, as wide as possible up to Rmax: points [x, z, R] for alignment(), or null. */
export function oneBend(a, b, Rmax, Rmin = 50) {
  const den = a.dx * b.dz - a.dz * b.dx;
  if (Math.abs(den) < 0.05) return null;
  const qx = b.x - a.x,
    qz = b.z - a.z,
    u = (qx * b.dz - qz * b.dx) / den,
    v = (qx * a.dz - qz * a.dx) / den,
    t = Math.abs(Math.tan(ang(a, b) / 2)); // a + u*da = b + v*db, v has to be negative
  const r = Math.min(Rmax, (u - 12) / t, (-v - 12) / t);
  return u < 15 || v > -15 || r < Rmin
    ? null
    : {
        pi: [
          [a.x, a.z],
          [a.x + a.dx * u, a.z + a.dz * u, r],
          [b.x, b.z],
        ],
        R: r,
      };
}
/** Free path through intersection points mid = [[x, z, R]...]; the ends keep the direction of the poses over `lead` metres. */
export const through = (a, mid, b, lead = 25, r = 260) => ({
  pi: [
    [a.x, a.z],
    [a.x + a.dx * lead, a.z + a.dz * lead, r],
    ...mid,
    [b.x - b.dx * lead, b.z - b.dz * lead, r],
    [b.x, b.z],
  ],
});
export const RSTEP = 7;
/** A ramp from one end to the other. a, b: Link, Tail or a pose { x, z, dx, dz, y, g } (street side). line: ready free path instead of pi; wide: [s0, s1, width], a part of the
 *  free path with parking bays on both sides. */
export class Ramp {
  constructor(o) {
    Object.assign(this, { w: RAMP_W, lanes: 1, name: '', kind: 'ramp', ...o });
    this.A = this.a.tip ? this.a.tip() : this.a;
    this.B = this.b.tip ? this.b.tip() : this.b;
    this.lay();
  }
  lay() {
    const p = resample(this.line || alignment(this.pi, false, RSTEP, 34), RSTEP),
      n = p.length;
    this.F = p;
    this.h = 0;
    for (let i = 1; i < n; i++) this.h += Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]);
    this.len = this.h;
    this.h /= n - 1;
    let rm = 1e9,
      turnSum = 0;
    for (let i = 2; i < n - 2; i++) {
      const a = p[i - 2],
        b = p[i],
        c = p[i + 2],
        x = b[0] - a[0],
        z = b[1] - a[1],
        u = c[0] - b[0],
        v = c[1] - b[1],
        t = Math.abs(Math.atan2(x * v - z * u, x * u + z * v));
      rm = Math.min(rm, (Math.hypot(x, z) + Math.hypot(u, v)) / 2 / (t || 1e-9));
      turnSum += t / 2;
    }
    this.rmin = rm;
    this.turn = turnSum;
  }
  /** half the width of the deck at point i of the free path */
  hw(i) {
    const s = i * this.h;
    return (this.wide && s > this.wide[0] - this.h && s < this.wide[1] + this.h ? this.wide[2] : this.w) / 2;
  }
  /** centre points with heights of the tapers, lanes and noses beside the carriageways: { head, tail } lists of [x, z, y, station] in driving direction */
  sides(step = 12) {
    const f = (l) => {
      const m = Math.round((l.lane + NOSE) / step);
      return [-68, -45, -22, ...Array.from({ length: m + 1 }, (_, i) => ((l.lane + NOSE) * i) / m)].map((t) => {
        const q = l.at(t);
        return [q.x, q.z, q.y, t];
      });
    };
    return { head: this.a instanceof Link ? f(this.a) : [], tail: this.b instanceof Link ? f(this.b).reverse() : [] };
  }
}
