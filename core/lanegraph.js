// Lane graph for left-hand traffic, built from tile edges and nodes (or a RoadGraph). Pure JS: node, workers, browser.
//   const g = new LaneGraph(); g.addTile('45_58', { edges, nodes }); g.flush();   g.lanes, g.nodes, g.removeTile(key)
//   validateLanes(g) checks every connector; netFromGraph(roadGraph, junctions) gives the same format for generator checks.
// Edge lanes run from trim to trim. Junctions get connectors (curves inside the junction polygon) with their conflict
// zones, plain joints link lane to lane, MERGE / DIVERGE nodes link the ramp with the lane beside it.
// Narrow streets: two-way traffic keeps to the kerbs, bends where two cars would touch are passed one after the other (Lane.pinch), and what is
// too narrow, stepped or a pedestrian street gets no lanes at all (driveable()).
// Tiles may come and go in any order: a node is built when all its driveable arms are there and torn down with them.
import { ROAD_LIST, ROADS as R, roadWidth, NODE_KIND as K, NODE_CTRL as C } from './constants.js';
import { junctionLayout } from './junction.js';
import { laneOffset, laneSize, wayRound } from './lanes.js';
import { edgeRibbon, cut3, lefts, len3 } from './ribbon.js';
import { signalPlan } from './signals.js';

export const TURN = { S: 0, L: 1, R: 2, U: 3 };
/** Does motor traffic use this edge at all? Alleys below 3 m, two-way streets in which two cars can not pass, market streets and footpaths belong to the people. */
export function driveable(e) {
  const w = e.w - (e.pl || 0) - (e.pr || 0);
  return (
    !!ROAD_LIST[e.cls] &&
    ((e.lf | 0) > 0 || (e.lb | 0) > 0) &&
    e.cls !== R.PEDESTRIAN &&
    e.cls !== R.STAIR &&
    !(w < (e.cls === R.ALLEY ? 2.99 : 2.6)) &&
    !(e.lf > 0 && e.lb > 0 && w < 3.94) &&
    !WALK.has(e.kind)
  );
}
const WALK = new Set(['arcade', 'mall', 'market', 'yokocho', 'greenway', 'promenade']),
  CAR = [4.7, 1.85]; // CAR: length and width that must get past each other in a narrow street
/** Lateral place (left +) and width of lane i in direction dir. As painted (core/lanes.js), except where the road is narrower than its class: two directions
 *  hug the kerbs, a single lane stays on the road. */
export function laneAt(e, dir, i) {
  const c = ROAD_LIST[e.cls],
    d = laneOffset(e, dir, i),
    n = (dir > 0 ? e.lf : e.lb) | 0,
    m = (dir > 0 ? e.lb : e.lf) | 0,
    h = (e.w - (e.pl || 0) - (e.pr || 0)) / 2,
    mid = ((e.pr || 0) - (e.pl || 0)) / 2;
  if (n > 1 || m > 1 || h >= c.sh + c.lw || !(h > 0)) return [d, laneSize(e)[0]];
  const q = m
    ? Math.max(h - c.sh - c.lw / 2, Math.min(h / 2, h - 0.12 - CAR[1] / 2))
    : Math.max(0, h - c.sh - c.lw / 2);
  return [mid + dir * q, Math.min(c.lw, 2 * (m ? Math.min(q, h - q) : h - q))];
}
const ONEWAY = (c) => c === R.EXPRESSWAY || c === R.RAMP;
const finite = (...v) => v.every(Number.isFinite),
  clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

/** Ribbon points that lanes can follow: drops inner points that sit right beside the next one (the generator puts one on every trim line)
 *  and those where the inside of a bend would run backwards hw beside the centre line (the outermost lane), because short pieces have a random direction once they are moved sideways. */
function tidy(rb, hw, kerb) {
  const p = rb.p.slice(),
    n = rb.n.slice(),
    dist = (a, b) => Math.hypot(p[b][0] - p[a][0], p[b][2] - p[a][2]),
    back = (a, b) => {
      const x = p[b][0] - p[a][0],
        z = p[b][2] - p[a][2],
        l = x * x + z * z;
      for (const d of [hw, -hw])
        if (
          x * (n[b][0] * n[b][2] - n[a][0] * n[a][2]) * d + z * (n[b][1] * n[b][2] - n[a][1] * n[a][2]) * d <
          -0.75 * l
        )
          return true;
      return false;
    };
  const bulge = (i) => {
    const a = p[i - 1],
      b = p[i],
      c = p[i + 1],
      x = c[0] - a[0],
      z = c[2] - a[2];
    return Math.abs((b[0] - a[0]) * z - (b[2] - a[2]) * x) / (Math.hypot(x, z) || 1);
  };
  for (let i = 1; i < p.length - 1;) {
    const a = dist(i - 1, i),
      end = Math.min(i === 1 ? a : 9, i === p.length - 2 ? dist(i, i + 1) : 9);
    if (
      a < 0.6 ||
      end < 1 ||
      (Math.min(end, a) < 2.5 && bulge(i) < 0.1) ||
      back(i - 1, i) ||
      (i === p.length - 2 && back(i, i + 1))
    ) {
      p.splice(i, 1);
      n.splice(i, 1);
      if (i > 1) i--;
    } else i++;
  }
  // points in the straight legs beside a sharp corner would keep its arc small
  const turn = (i) => {
      const a = p[i - 1],
        b = p[i],
        c = p[i + 1],
        ax = b[0] - a[0],
        az = b[2] - a[2],
        bx = c[0] - b[0],
        bz = c[2] - b[2];
      return Math.abs(Math.atan2(ax * bz - az * bx, ax * bx + az * bz));
    },
    sag = (i) => {
      const l = dist(i - 1, i),
        m = dist(i, i + 1);
      return Math.abs(p[i][1] - (p[i - 1][1] * m + p[i + 1][1] * l) / (l + m || 1));
    };
  for (let i = 1; i < p.length - 1; i++) {
    if (turn(i) < 0.5) continue;
    for (let j = i - 1; j > 0 && dist(j, i) < 8 && turn(j) < 0.1 && bulge(j) < 0.1 && sag(j) < 0.3; j--, i--) {
      p.splice(j, 1);
      n.splice(j, 1);
    }
    while (i + 2 < p.length && dist(i, i + 1) < 8 && turn(i + 1) < 0.1 && bulge(i + 1) < 0.1 && sag(i + 1) < 0.3) {
      p.splice(i + 1, 1);
      n.splice(i + 1, 1);
    }
  }
  const o = round({ p, n }, hw, kerb);
  return o.p.length === rb.p.length ? o : settle(o, rb.p);
}
/** Heights of the moved points: those of the road beside them. */
function settle(o, r) {
  for (let i = 1; i < o.p.length - 1; i++) {
    const q = o.p[i];
    let m = 1e9,
      y = q[1];
    for (let k = 1; k < r.length; k++) {
      const a = r[k - 1],
        b = r[k],
        x = b[0] - a[0],
        z = b[2] - a[2],
        t = clamp(((q[0] - a[0]) * x + (q[2] - a[2]) * z) / (x * x + z * z || 1), 0, 1),
        d = (a[0] + x * t - q[0]) ** 2 + (a[2] + z * t - q[2]) ** 2;
      if (d < m) {
        m = d;
        y = a[1] + (b[1] - a[1]) * t;
      }
    }
    o.p[i] = [q[0], y, q[2]];
  }
  return o;
}
/** Sharp bends of the centre line become arcs, as wide as the kerb at the inside allows. kerb: for left and right bends [distance from the innermost lane to its kerb, distance from the centre line to that lane]. */
function round({ p, n }, hw, kerb) {
  const free = (i) => {
    if (i < 1 || i > p.length - 2) return 0.95;
    const a = p[i - 1],
      b = p[i],
      c = p[i + 1],
      ax = b[0] - a[0],
      az = b[2] - a[2],
      bx = c[0] - b[0],
      bz = c[2] - b[2];
    return Math.abs(Math.atan2(ax * bz - az * bx, ax * bx + az * bz)) < 0.22 ? 0.9 : 0.45;
  }; // share of a leg that an arc may take
  const P = [p[0]],
    N = [n[0]];
  for (let i = 1; i < p.length - 1; i++) {
    const a = p[i - 1],
      b = p[i],
      c = p[i + 1],
      la = Math.hypot(b[0] - a[0], b[2] - a[2]),
      lc = Math.hypot(c[0] - b[0], c[2] - b[2]),
      ux = (b[0] - a[0]) / la,
      uz = (b[2] - a[2]) / la,
      vx = (c[0] - b[0]) / lc,
      vz = (c[2] - b[2]) / lc,
      th = Math.atan2(ux * vz - uz * vx, ux * vx + uz * vz),
      q = Math.abs(th),
      [hk, dc] = kerb(th < 0, q),
      c2 = 1 / Math.max(0.2, Math.cos(q / 2)),
      ri = clamp((hk * c2 - 1.35) / (c2 - 1 || 1), 0.8, 10),
      t = Math.min(
        Math.max(
          ((q > 0.9 ? 0.65 : 0.5) + 0.35 * Math.max(0, hw - 1.6)) / Math.tan(q / 4 || 1),
          (ri + dc) * Math.tan(q / 2),
        ),
        la * free(i - 1),
        lc * free(i + 1),
      );
    if (q < 0.22 || q > 2.6 || t < 0.5) {
      P.push(b);
      N.push(n[i]);
      continue;
    }
    const r = t / Math.tan(q / 2),
      m = Math.max(2, Math.ceil(q / 0.2)),
      sg = Math.sign(th),
      y0 = b[1] + ((a[1] - b[1]) * t) / la,
      y1 = b[1] + ((c[1] - b[1]) * t) / lc,
      ox = b[0] - ux * t,
      oz = b[2] - uz * t;
    for (let k = 0; k <= m; k++) {
      const f = (q * k) / m,
        x = Math.sin(f) * r,
        w = (1 - Math.cos(f)) * r * sg,
        hx = ux * Math.cos(f) - uz * Math.sin(f) * sg,
        hz = uz * Math.cos(f) + ux * Math.sin(f) * sg;
      P.push([ox + ux * x - uz * w, y0 + ((y1 - y0) * k) / m, oz + uz * x + ux * w]);
      N.push([hz, -hx, 1]);
    }
  }
  P.push(p[p.length - 1]);
  N.push(n[n.length - 1]);
  if (P.length === p.length) return { p: P, n: N };
  for (let i = 1; i < P.length - 1;) {
    const x = P[i][0] - P[i - 1][0],
      z = P[i][2] - P[i - 1][2],
      l = x * x + z * z,
      g = (d) =>
        x * (N[i][0] * N[i][2] - N[i - 1][0] * N[i - 1][2]) * d +
          z * (N[i][1] * N[i][2] - N[i - 1][1] * N[i - 1][2]) * d <
        -0.85 * l;
    if (g(hw) || g(-hw)) {
      P.splice(i, 1);
      N.splice(i, 1);
      if (i > 1) i--;
    } else i++;
  } // the inside of a bend tighter than the road is wide
  return { p: P, n: N };
}
/** Narrow two-way streets: around a sharp bend both directions use the middle of the road. Adds rb.k (share of the lane offset per point) and returns the bends [[from, to]] in metres. */
function swing(rb) {
  const { p, n } = rb,
    S = [0],
    A = [0],
    Z = [];
  for (let i = 1; i < p.length; i++) S.push(S[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][2] - p[i - 1][2]));
  for (let i = 1; i < p.length - 1; i++) {
    const a = p[i - 1],
      b = p[i],
      c = p[i + 1],
      ax = b[0] - a[0],
      az = b[2] - a[2],
      bx = c[0] - b[0],
      bz = c[2] - b[2];
    A.push(Math.atan2(ax * bz - az * bx, ax * bx + az * bz));
  }
  for (let i = 1; i < p.length - 1; i++) {
    let w = 0;
    for (let j = i; j > 0 && S[i] - S[j] <= 2.5; j--) w += A[j];
    for (let j = i + 1; j < p.length - 1 && S[j] - S[i] <= 2.5; j++) w += A[j];
    if (Math.abs(w) < 0.35) continue;
    const z = Z[Z.length - 1];
    if (z && S[i] < z[1] + 12) z[1] = S[i];
    else Z.push([S[i], S[i]]);
  }
  if (!Z.length) return Z;
  const P = [],
    N = [],
    F = [],
    k = (s) => {
      let m = 1;
      for (const z of Z) {
        const d = s < z[0] ? z[0] - s : s > z[1] ? s - z[1] : 0,
          t = Math.min(1, d / 6);
        m = Math.min(m, t * t * (3 - 2 * t));
      }
      return m;
    };
  for (let i = 0; i < p.length; i++) {
    if (i) {
      const L = S[i] - S[i - 1],
        m = Math.ceil(L / 1.5);
      for (let j = 1; j < m; j++) {
        const s = S[i - 1] + (L * j) / m;
        if (k(s) >= 1) continue;
        const t = j / m,
          a = p[i - 1],
          b = p[i],
          dx = (b[0] - a[0]) / L,
          dz = (b[2] - a[2]) / L;
        P.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]);
        N.push([dz, -dx, 1]);
        F.push(k(s));
      }
    }
    P.push(p[i]);
    N.push(n[i]);
    F.push(k(S[i]));
  }
  rb.p = P;
  rb.n = N;
  rb.k = F;
  return Z;
}
/** Takes out points next to the ends of a lane from which it would run backwards (or nearly across) to the trim line: moved sideways, the inside of a bend right before a junction folds over. a, b: normals at both ends. */
function ends(p, a, b, dir) {
  for (const [end, n] of [
    [0, a],
    [1, b],
  ]) {
    const hx = -n[1] * dir,
      hz = n[0] * dir;
    while (p.length > 2) {
      const u = end ? p[p.length - 2] : p[0],
        v = end ? p[p.length - 1] : p[1],
        x = v[0] - u[0],
        z = v[2] - u[2],
        l = Math.hypot(x, z);
      if (l > 6 || x * hx + z * hz > (l > 2.5 ? 0.5 : 0.8) * l) break;
      p.splice(end ? p.length - 2 : 1, 1);
    }
  }
  return p;
}
/** Heading at a lane end: square to the trim line; half way to the road where that bends off at once. */
const mid = (hx, hz, cx, cz) => {
  if (hx * cx + hz * cz > 0.99) return [hx, hz];
  const x = hx + cx,
    z = hz + cz,
    l = Math.hypot(x, z);
  return l > 0.3 ? [x / l, z / l] : [hx, hz];
};

/** One lane: a directed 3D polyline. Edge lanes have `e`, connectors inside a junction have `conn` = true. */
export class Lane {
  constructor(id, pts) {
    this.id = id;
    this.li = -1;
    this.gone = false;
    this.conn = false;
    this.e = null;
    this.dir = 1;
    this.idx = 0;
    this.n = 1;
    this.cls = 0;
    this.lw = 3;
    const n = pts.length,
      P = (this.P = []),
      S = (this.S = [0]),
      T = (this.T = []); // plain arrays: thousands of short ones are built while tiles stream in
    for (let i = 0; i < n; i++) {
      const q = pts[i];
      P.push(q[0], q[1], q[2]);
      if (i) S.push(S[i - 1] + Math.hypot(q[0] - pts[i - 1][0], q[2] - pts[i - 1][2]));
    }
    for (let i = 0; i < n; i++) {
      const a = pts[i ? i - 1 : 0],
        b = pts[i < n - 1 ? i + 1 : i],
        l = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1;
      T.push((b[0] - a[0]) / l, (b[2] - a[2]) / l);
    }
    this.np = n;
    this.len = S[n - 1];
    this.minR = minRadius(P, S, n);
    this.mx = P[(n >> 1) * 3];
    this.mz = P[(n >> 1) * 3 + 2];
    if (n === 2) {
      this.mx = (P[0] + P[3]) / 2;
      this.mz = (P[2] + P[5]) / 2;
    }
    // speed limit v holds between arc vs and ve, vHi applies outside (speed change lanes of ramps)
    this.v = 10;
    this.vHi = 10;
    this.vs = 0;
    this.ve = Infinity;
    this.slow = null;
    this.bend = 1e3; // slow: bends [from, to, speed, ...], bend: radius of the tightest one
    this.next = [];
    this.gap = [];
    this.prev = [];
    this.left = null;
    this.right = null; // gap[k]: lateral offset of this lane's end seen from next[k], + = left of it
    this.merge = null;
    this.mergeZone = 0;
    this.sink = false;
    this.source = false;
    this.trap = false;
    this.pinch = this.shut = null; // merge: lane beside the end that must be joined before the end, trap: a one-way street into nowhere, pinch: [from, to, opposite lane, from, to there, 1 = guards let one direction through after the other], shut: [[from, to]...] closed by works or standing vehicles
    this.A = null;
    this.B = null;
    this.arm = -1;
    this.armA = -1;
    this.stop = 0.5;
    this.tight = false;
    this.role = 0; // node at start / end, arm index at the end node, stop line before the end (tight: no place to wait clear of the others), 0 major 1 yield 2 stop
    this.node = null;
    this.from = null;
    this.to = null;
    this.turn = 0;
    this.conf = NONE;
    this.hold = 0;
    this.outArm = -1;
    this.shared = false; // connectors only
    // simulation state, owned by the user of the graph
    this.first = -1;
    this.last = -1;
    this.cnt = 0;
    this.out = -1;
    this.g = -1;
    this.pend = 0;
    this.dens = 0;
    this.zone = '';
    this.on = 0;
    this.dead = false;
    this.inQ = false;
    this.hv = 3;
    this.stops = null;
    this.gates = null;
    this.wt = 1;
    this.far = 0;
    this.reqI = -1;
    this.reqX = 0;
    this.reqT = 0;
  }
}
const NONE = [],
  SMALL = new Set([R.LANE, R.ALLEY, R.SERVICE]);
function minRadius(P, S, n) {
  let r = 1e4;
  for (let i = 1; i < n - 1; i++) {
    const a = i * 3,
      ax = P[a] - P[a - 3],
      az = P[a + 2] - P[a - 1],
      bx = P[a + 3] - P[a],
      bz = P[a + 5] - P[a + 2],
      la = Math.hypot(ax, az),
      lb = Math.hypot(bx, bz);
    if (la < 1e-6 || lb < 1e-6) continue;
    const th = Math.abs(Math.atan2(ax * bz - az * bx, ax * bx + az * bz));
    if (th > 1e-4) r = Math.min(r, (la + lb) / 2 / th);
  }
  return r;
}
const comfort = (r) => Math.sqrt(2.4 * r); // speed for 2.4 m/s2 of lateral acceleration
/** Places of a lane where a bend asks for less than speed v: flat list [from, to, speed, ...] or null. Single small kinks between short pieces do not count. */
function bends(l, v) {
  const S = l.S,
    P = l.P,
    n = l.np,
    A = [0];
  for (let i = 1; i < n - 1; i++) {
    const a = i * 3,
      ax = P[a] - P[a - 3],
      az = P[a + 2] - P[a - 1],
      bx = P[a + 3] - P[a],
      bz = P[a + 5] - P[a + 2];
    A.push(Math.atan2(ax * bz - az * bx, ax * bx + az * bz));
  }
  let o = null;
  for (let i = 1; i < n - 1; i++) {
    const q = Math.abs(A[i]);
    if (q < 0.02) continue;
    let w = 0;
    for (let j = i; j > 0 && S[i] - S[j] <= 3; j--) w += A[j];
    for (let j = i + 1; j < n - 1 && S[j] - S[i] <= 3; j++) w += A[j];
    const u = comfort(
      Math.max(
        3.5,
        (Math.min(25, S[i] - S[i - 1]) + Math.min(25, S[i + 1] - S[i])) / 2 / q,
        6 / Math.max(1e-3, Math.abs(w)),
      ),
    );
    if (u > v * 0.92) continue;
    o ||= [];
    const k = o.length - 3;
    if (k >= 0 && S[i] - 2 < o[k + 1] + 6) {
      o[k + 1] = S[i] + 2;
      o[k + 2] = Math.min(o[k + 2], u);
    } else o.push(S[i] - 2, S[i] + 2, u);
  }
  return o;
}

/** Right of way per arm of an unsignalled node: 0 major road, 1 give way, 2 stop. All 0 = whoever comes first.
 *  The two best arms (class, then width, then straightness, then edge id) are the major road when the classes differ or the node has a STOP / YIELD control. */
export function armRoles(n) {
  const A = n.arms,
    pr = A.map((a) => (a.li || a.lo ? (ROAD_LIST[a.cls]?.pr ?? 0) * 100 + (a.w || 0) : -1)),
    top = Math.max(...pr),
    out = A.map(() => 0);
  if (n.c === C.SIGNAL) return out;
  const minor = n.c === C.STOP ? 2 : 1,
    cls = A.map((a) => ROAD_LIST[a.cls]?.pr ?? 0),
    best = Math.max(...cls.filter((_, i) => pr[i] >= 0), 0),
    nb = cls.filter((c, i) => c === best && pr[i] >= 0).length;
  if (n.c === C.NONE || n.c === undefined || n.c === null) {
    if (nb < A.length)
      A.forEach((a, i) => {
        if (cls[i] < best) out[i] = 1;
      });
    return out;
  }
  let bi = -1,
    bj = -1,
    bs = -1e9;
  for (let i = 0; i < A.length; i++)
    for (let j = i + 1; j < A.length; j++) {
      if (pr[i] < 0 || pr[j] < 0) continue;
      const s = pr[i] + pr[j] - (A[i].dx * A[j].dx + A[i].dz * A[j].dz) * 20 - Math.min(A[i].e, A[j].e) * 1e-7;
      if (s > bs) {
        bs = s;
        bi = i;
        bj = j;
      }
    }
  A.forEach((a, i) => {
    if (i !== bi && i !== bj && (pr[i] < top || nb > 1)) out[i] = minor;
  });
  return out;
}
/** Place of the front bumper of a waiting vehicle, metres before the trim line. junctionLayout paints the stop line 0.12 m inside the trim and the crossing beyond it. */
export function stopOffset(n, i) {
  const a = n.arms[i];
  return Number.isFinite(a.stop) ? a.stop : 0.6;
}

/** Tile node record made from edge records only (used when a node record is missing). */
export function nodeFromEdges(id, edges) {
  const arms = [];
  let x = 0,
    y = 0,
    z = 0,
    w = 0;
  for (const e of edges)
    for (const end of [0, 1]) {
      if ((end ? e.b : e.a) !== id) continue;
      const p = e.p,
        a = end ? p[p.length - 1] : p[0],
        b = end ? p[p.length - 2] : p[1],
        l = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1,
        k = ONEWAY(e.cls) && e.cls === R.RAMP ? 0.001 : 1;
      x += a[0] * k;
      y += a[1] * k;
      z += a[2] * k;
      w += k;
      arms.push({
        e: e.id,
        end,
        dx: (b[0] - a[0]) / l,
        dz: (b[2] - a[2]) / l,
        w: e.w,
        swL: end ? e.swR : e.swL,
        swR: end ? e.swL : e.swR,
        t: (end ? e.tb : e.ta) || 0,
        cls: e.cls,
        li: end ? e.lf : e.lb,
        lo: end ? e.lb : e.lf,
        med: e.med,
        st: e.st,
      });
    }
  return {
    id,
    x: x / w,
    y: y / w,
    z: z / w,
    k: arms.length > 2 ? K.JUNCTION : arms.length === 1 ? K.END : K.JOINT,
    c: C.NONE,
    poly: null,
    arms,
    made: true,
  };
}
/** Tile format { edges, nodes } from a RoadGraph; junctions = { nodeId: [[x,z]...] } (build/junctions.json). */
export function netFromGraph(g, junctions = {}) {
  const edges = g.edges
      .filter((e) => !e.dead)
      .map((e) => ({
        id: e.id,
        a: e.a,
        b: e.b,
        cls: e.cls,
        lf: e.lf,
        lb: e.lb,
        w: e.w,
        swL: e.swL,
        swR: e.swR,
        med: e.med,
        st: e.st,
        lvl: e.lvl,
        ta: e.ta,
        tb: e.tb,
        ...(e.x || {}),
        p: e.pts,
      })),
    at = new Map();
  for (const e of edges) {
    (at.get(e.a) || at.set(e.a, []).get(e.a)).push(e);
    if (e.b !== e.a) (at.get(e.b) || at.set(e.b, []).get(e.b)).push(e);
  }
  return {
    edges,
    nodes: [...at].map(([id, l]) => {
      const n = nodeFromEdges(id, l),
        q = g.nodes[id];
      return { ...n, k: q.kind, c: q.ctrl, poly: junctions[id] || null, made: false };
    }),
  };
}

// ------------------------------------------------------------------ connector curves
/** Plan curve from p0 (heading h0) to p1 (heading h1): straight, circular arc, straight; an S curve when the lines do not meet ahead. */
export function connectorCurve(p0, h0, p1, h1, tight = 1, soft = 0) {
  const dx = p1[0] - p0[0],
    dz = p1[2] - p0[2],
    cr = h0[0] * h1[1] - h0[1] * h1[0],
    dt = h0[0] * h1[0] + h0[1] * h1[1],
    dist = Math.hypot(dx, dz),
    out = [[p0[0], p0[2]]],
    end = [p1[0], p1[2]];
  if (!soft && Math.abs(cr) > 0.07 && dt > -0.985) {
    const u = (dx * h1[1] - dz * h1[0]) / cr,
      v = (h0[0] * dz - h0[1] * dx) / cr;
    if (u > 0.25 && v > 0.25) {
      const T = Math.min(u, v) * tight,
        th = Math.acos(clamp(dt, -1, 1)),
        rad = T / Math.tan(th / 2);
      if (!(dt > 0.8 && rad < 14 && dist > 12)) {
        const q = Math.sign(cr),
          nx = -h0[1] * q,
          nz = h0[0] * q,
          ax = p0[0] + h0[0] * (u - T),
          az = p0[2] + h0[1] * (u - T),
          n = Math.max(3, Math.ceil(Math.max((rad * th) / 1.4, th / 0.14)));
        if (u - T > 0.3) out.push([ax, az]);
        for (let i = 1; i < n; i++) {
          const f = (th * i) / n,
            s = Math.sin(f) * rad,
            c = (1 - Math.cos(f)) * rad;
          out.push([ax + h0[0] * s + nx * c, az + h0[1] * s + nz * c]);
        }
        if (v - T > 0.3) out.push([p1[0] - h1[0] * (v - T), p1[2] - h1[1] * (v - T)]);
        out.push(end);
        return out;
      }
    }
  }
  const lat = Math.abs(dx * h0[1] - dz * h0[0]);
  if (dt > 0.9995 && lat < 0.05) {
    out.push(end);
    return out;
  }
  const k = soft ? dist * soft : dt < -0.5 ? Math.max(dist * 0.72, 2.5) : dist * 0.4,
    n = Math.max(6, Math.ceil(dist / 1.5)),
    b = [p0[0] + h0[0] * k, p0[2] + h0[1] * k],
    c = [p1[0] - h1[0] * k, p1[2] - h1[1] * k];
  for (let i = 1; i <= n; i++) {
    const t = i / n,
      m = 1 - t,
      w0 = m * m * m,
      w1 = 3 * m * m * t,
      w2 = 3 * m * t * t,
      w3 = t * t * t;
    out.push([p0[0] * w0 + b[0] * w1 + c[0] * w2 + p1[0] * w3, p0[2] * w0 + b[1] * w1 + c[1] * w2 + p1[2] * w3]);
  }
  return out;
}
/** Metres by which a car (1.9 m wide) on plan curve c leaves the area of junction n; the ends lie on its border. */
function leaves(n, c) {
  const g = n.poly;
  let w = 0;
  for (let i = 1; i + 1 < c.length; i++) {
    const dx = c[i + 1][0] - c[i - 1][0],
      dz = c[i + 1][1] - c[i - 1][1],
      l = Math.hypot(dx, dz) || 1;
    for (const d of [0.95, -0.95]) {
      const x = c[i][0] + (dz / l) * d,
        z = c[i][1] - (dx / l) * d;
      if (
        n.arms.some((a) => {
          const s = (x - n.x) * a.dx + (z - n.z) * a.dz,
            q = Math.abs((x - n.x) * a.dz - (z - n.z) * a.dx);
          return s > (a.t || 0) - 1.5 && q < a.w;
        })
      )
        continue;
      let inn = false,
        m = 1e18;
      for (let p = 0, q = g.length - 1; p < g.length; q = p++) {
        const A = g[p],
          B = g[q],
          ex = B[0] - A[0],
          ez = B[1] - A[1],
          t = clamp(((x - A[0]) * ex + (z - A[1]) * ez) / (ex * ex + ez * ez || 1), 0, 1);
        if (A[1] > z !== B[1] > z && x < (ex * (z - A[1])) / ez + A[0]) inn = !inn;
        m = Math.min(m, (A[0] + ex * t - x) ** 2 + (A[1] + ez * t - z) ** 2);
      }
      if (!inn && m > w * w) w = Math.sqrt(m);
    }
  }
  return w;
}
/** Curve around the middle of a roundabout: clockwise on the map. */
function circleCurve(n, r, p0, h0, p1, h1) {
  const a0 = Math.atan2(p0[2] - n.z, p0[0] - n.x) + 0.35,
    e1 = Math.atan2(p1[2] - n.z, p1[0] - n.x) - 0.35;
  let sw = (e1 - a0) % (2 * Math.PI);
  if (sw < 0) sw += 2 * Math.PI;
  const on = (a) => [n.x + Math.cos(a) * r, 0, n.z + Math.sin(a) * r],
    tan = (a) => [-Math.sin(a), Math.cos(a)],
    c = connectorCurve(p0, h0, on(a0), tan(a0)),
    m = Math.max(1, Math.ceil((sw * r) / 1.4));
  for (let i = 1; i <= m; i++) {
    const q = on(a0 + (sw * i) / m);
    c.push([q[0], q[2]]);
  }
  return c.concat(connectorCurve(on(e1), tan(e1), p1, h1).slice(1));
}
/** Adds heights: the junction polygon is flat at the node height, lane ends may differ a little. */
function lift(c, y0, y1, ny) {
  const S = [0];
  for (let i = 1; i < c.length; i++) S.push(S[i - 1] + Math.hypot(c[i][0] - c[i - 1][0], c[i][1] - c[i - 1][1]));
  const L = S[S.length - 1];
  if (ny === null || L < 5 || (Math.abs(y0 - ny) < 0.02 && Math.abs(y1 - ny) < 0.02))
    return c.map((q, i) => [q[0], y0 + (y1 - y0) * (L ? S[i] / L : 0), q[1]]);
  const Y = (s) => (s < 1.5 ? y0 + ((ny - y0) * s) / 1.5 : s > L - 1.5 ? y1 + ((ny - y1) * (L - s)) / 1.5 : ny),
    out = [];
  let br = [1.5, L - 1.5];
  for (let i = 0; i < c.length; i++) {
    while (i && br.length && br[0] < S[i]) {
      const s = br.shift();
      if (s - S[i - 1] > 0.05 && S[i] - s > 0.05) {
        const t = (s - S[i - 1]) / (S[i] - S[i - 1]);
        out.push([c[i - 1][0] + (c[i][0] - c[i - 1][0]) * t, Y(s), c[i - 1][1] + (c[i][1] - c[i - 1][1]) * t]);
      }
    }
    out.push([c[i][0], Y(S[i]), c[i][1]]);
  }
  return out;
}
const startOf = (l) => [l.P[0], l.P[1], l.P[2]],
  endOf = (l) => {
    const i = l.np * 3 - 3;
    return [l.P[i], l.P[i + 1], l.P[i + 2]];
  };
const h0Of = (l) => [l.T[0], l.T[1]],
  h1Of = (l) => [l.T[l.np * 2 - 2], l.T[l.np * 2 - 1]]; // headings at the ends: square to the trim line, as the junction polygon is
const chord = (l, i) => {
  const P = l.P,
    k = i * 3,
    d = Math.hypot(P[k + 3] - P[k], P[k + 5] - P[k + 2]) || 1;
  return [(P[k + 3] - P[k]) / d, (P[k + 5] - P[k + 2]) / d];
};
/** Lateral offset (left +) of the end of lane a in the frame of the start of lane b, and how far the end lies before it. */
function endGap(a, b) {
  const p = endOf(a),
    q = startOf(b),
    h = h0Of(b),
    x = p[0] - q[0],
    z = p[2] - q[2];
  return { lat: x * h[1] - z * h[0], lon: x * h[0] + z * h[1], cos: h[0] * h1Of(a)[0] + h[1] * h1Of(a)[1] };
}

function pointAt(l, s) {
  let k = 1;
  while (k < l.np - 1 && l.S[k] < s) k++;
  const t = (s - l.S[k - 1]) / (l.S[k] - l.S[k - 1] || 1),
    a = k * 3;
  return [l.P[a - 3] + (l.P[a] - l.P[a - 3]) * t, l.P[a - 1] + (l.P[a + 2] - l.P[a - 1]) * t];
}
function samples(l) {
  const o = [],
    n = Math.max(1, Math.ceil(l.len / 0.8));
  let k = 1;
  for (let i = 0; i <= n; i++) {
    const s = (l.len * i) / n;
    while (k < l.np - 1 && l.S[k] < s) k++;
    const t = (s - l.S[k - 1]) / (l.S[k] - l.S[k - 1] || 1),
      a = k * 3;
    o.push(l.P[a - 3] + (l.P[a] - l.P[a - 3]) * t, l.P[a - 1] + (l.P[a + 2] - l.P[a - 1]) * t, s);
  }
  return o;
}
/** Overlap of two connector curves closer than D: [a0, a1, b0, b1, smallest distance] in arc metres, or null. */
function zone(A, B, D) {
  let a0 = 1e9,
    a1 = -1,
    b0 = 1e9,
    b1 = -1,
    m = 1e9;
  const D2 = D * D;
  for (let i = 0; i < A.length; i += 3)
    for (let j = 0; j < B.length; j += 3) {
      const x = A[i] - B[j],
        z = A[i + 1] - B[j + 1];
      const d = x * x + z * z;
      if (d < D2) {
        if (d < m) m = d;
        const s = A[i + 2],
          t = B[j + 2];
        if (s < a0) a0 = s;
        if (s > a1) a1 = s;
        if (t < b0) b0 = t;
        if (t > b1) b1 = t;
      }
    }
  return a1 < 0 ? null : [a0, a1, b0, b1, Math.sqrt(m)];
}

export class LaneGraph {
  /** onRemove(lane) is called before a lane disappears, onAdd(lane) after it was created. */
  constructor({ onAdd, onRemove } = {}) {
    this.lanes = [];
    this.edges = new Map();
    this.nodes = new Map();
    this.tiles = new Map();
    this.pending = new Set();
    this.queue = [];
    this.byNode = new Map();
    this.id = 1;
    this.version = 0;
    this.onAdd = onAdd || null;
    this.onRemove = onRemove || null;
    this.odd = 0;
  }
  static from(net, opt) {
    const g = new LaneGraph(opt);
    g.addTile('all', net);
    g.flush();
    return g;
  }
  get busy() {
    return this.queue.length;
  }
  addTile(key, net) {
    if (this.tiles.has(key)) return;
    const t = { key, edges: [], nodes: [] };
    this.tiles.set(key, t);
    for (const e of net.edges || []) this.queue.push([0, t, e]);
    for (const n of net.nodes || []) this.queue.push([1, t, n]);
    this.queue.push([2, t, null]);
  }
  /** Works through queued tiles for at most ms milliseconds. */
  work(ms) {
    if (!this.queue.length) return;
    const t0 = performance.now(),
      Q = this.queue;
    let i = 0;
    while (i < Q.length) {
      this.task(Q[i++]);
      if ((i & 3) === 0 && performance.now() - t0 > ms) break;
    }
    Q.splice(0, i);
  }
  flush() {
    for (const q of this.queue) this.task(q);
    this.queue.length = 0;
    return this;
  }
  /** Node made from the edges that are here, for places without a node record. */
  make(id) {
    const l = this.byNode.get(id);
    if (!l || this.nodes.has(id)) return;
    const o = nodeFromEdges(id, new Set(l.map((q) => q.e))),
      N = {
        raw: o,
        id,
        built: false,
        conns: [],
        plan: null,
        roles: null,
        sv: -1,
        svT: 0,
        svLast: -1,
        state: null,
        stamp: -1,
        x: o.x,
        z: o.z,
        y: o.y,
      };
    this.nodes.set(id, N);
    this.tryNode(N);
  }
  task([k, t, o]) {
    if (k === 3) return this.make(o);
    if (!this.tiles.has(t.key)) return;
    if (k === 0) {
      if (!this.edges.has(o.id)) {
        const E = this.addEdge(o);
        if (E) {
          this.edges.set(o.id, E);
          t.edges.push(o.id);
          for (const id of [o.a, o.b]) {
            let l = this.byNode.get(id);
            if (!l) this.byNode.set(id, (l = []));
            l.push(E);
            const N = this.nodes.get(id);
            if (N?.built && N.raw.made) {
              this.unbuild(N);
              this.nodes.delete(id);
            }
          }
        }
      }
    } else if (k === 1) {
      const old = this.nodes.get(o.id);
      if (old && !old.raw.made) return;
      if (old) this.unbuild(old);
      const N = {
        raw: o,
        id: o.id,
        built: false,
        conns: [],
        plan: null,
        roles: null,
        sv: -1,
        svT: 0,
        svLast: -1,
        state: null,
        stamp: -1,
        x: o.x,
        z: o.z,
        y: o.y,
      };
      this.nodes.set(o.id, N);
      t.nodes.push(o.id);
      this.pending.add(N);
    } else {
      for (const N of this.pending) this.tryNode(N); // nodes without a record: made from the edges that are here
      for (const id of t.edges) {
        const E = this.edges.get(id);
        if (E) {
          this.make(E.e.a);
          this.make(E.e.b);
        }
      }
    }
  }
  removeTile(key) {
    const t = this.tiles.get(key);
    if (!t) return;
    this.tiles.delete(key);
    this.version++;
    const redo = new Set(t.nodes);
    for (const id of t.nodes) {
      const N = this.nodes.get(id);
      if (!N) continue;
      this.unbuild(N);
      this.pending.delete(N);
      this.nodes.delete(id);
    }
    for (const id of t.edges) {
      const E = this.edges.get(id);
      if (!E) continue;
      for (const n of [E.e.a, E.e.b]) {
        const N = this.nodes.get(n),
          l = this.byNode.get(n);
        if (N) {
          this.unbuild(N);
          if (N.raw.made) {
            this.nodes.delete(n);
            redo.add(n);
          } else this.pending.add(N);
        }
        if (l) {
          const i = l.indexOf(E);
          if (i >= 0) l.splice(i, 1);
          if (!l.length) this.byNode.delete(n);
        }
      }
      this.edges.delete(id);
      for (const l of E.F) this.drop(l);
      for (const l of E.B) this.drop(l);
    }
    for (const id of redo) if (this.byNode.has(id) && !this.nodes.has(id)) this.queue.push([3, null, id]); // other tiles still use the node
  }
  add(l) {
    l.li = this.lanes.length;
    this.lanes.push(l);
    this.onAdd?.(l);
    return l;
  }
  drop(l) {
    if (l.gone) return;
    this.onRemove?.(l);
    l.gone = true;
    const q = this.lanes.pop();
    if (q !== l) {
      this.lanes[l.li] = q;
      q.li = l.li;
    }
    for (const p of l.prev) {
      const i = p.next.indexOf(l);
      if (i >= 0) {
        p.next.splice(i, 1);
        p.gap.splice(i, 1);
      }
    }
    for (const q2 of l.next) {
      const i = q2.prev.indexOf(l);
      if (i >= 0) q2.prev.splice(i, 1);
    }
    l.next = [];
    l.gap = [];
    l.prev = [];
  }
  link(a, b, gap = 0) {
    a.next.push(b);
    a.gap.push(gap);
    b.prev.push(a);
  }

  addEdge(e) {
    const c = ROAD_LIST[e.cls],
      lf = e.lf | 0,
      lb = e.lb | 0,
      none = { e, F: [], B: [], L: 0 };
    if (!lf && !lb) return null;
    if (!Number.isFinite(e.w)) e = { ...e, w: c ? roadWidth(e.cls, lf, lb, e.med) : 6 };
    if (!driveable(e)) return none;
    if (!Array.isArray(e.p) || e.p.length < 2 || !e.p.every((q) => finite(q[0], q[1], q[2]))) {
      this.odd++;
      return none;
    }
    const ed = { ...e, ta: e.ta || 0, tb: e.tb || 0 },
      slim = lf === 1 && lb === 1 && e.w - (e.pl || 0) - (e.pr || 0) < 5;
    let swung = [],
      rb = edgeRibbon(ed);
    if (!rb || rb.L < 2.5) {
      const L = len3(e.p);
      if (L < 0.7) {
        this.odd++;
        return none;
      }
      const m = clamp((ed.ta + L - ed.tb) / 2, 0.35, L - 0.35),
        q = rb ? rb.p : cut3(e.p, m - 0.3, m + 0.3),
        p = [q[0], q[q.length - 1]];
      rb = { p, n: lefts(p, ed.ta ? null : e.ja, ed.tb ? null : e.jb) };
    } else {
      const O = [0];
      for (let i = 0; i < lf; i++) O.push(laneAt(e, 1, i)[0]);
      for (let i = 0; i < lb; i++) O.push(laneAt(e, -1, i)[0]);
      O.shift();
      const dl = Math.max(...O),
        dr = Math.min(...O),
        h = e.w / 2;
      rb = tidy(rb, Math.max(Math.abs(dl), Math.abs(dr)) + 0.2, (left, q) =>
        slim && q > 0.35 ? [h, 0] : left ? [h - (e.pl || 0) - dl, dl] : [h - (e.pr || 0) + dr, -dr],
      );
      if (slim) {
        swung = swing(rb);
        for (const [i, j] of [
          [0, 1],
          [rb.p.length - 1, rb.p.length - 2],
        ]) {
          const a = rb.p[i],
            b = rb.p[j],
            q = rb.n[i],
            l = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1,
            c = Math.abs(q[0] * (b[2] - a[2]) - q[1] * (b[0] - a[0])) / l;
          rb.n[i] = [q[0], q[1], q[2] / Math.max(0.8, c)];
        }
      }
    } // trims meet: a straight stub keeps the graph connected
    const W = Array.isArray(e.ob) && e.ob.length ? this.detour(e, ed.ta, rb) : null;
    if (W) rb = W.rb;
    const E = { e, F: [], B: [], L: 0 },
      base = Math.min(c.v, e.v || 200, slim ? 15 : 200) / 3.6,
      N0 = rb.n[0],
      N1 = rb.n[rb.n.length - 1];
    for (const dir of [1, -1]) {
      const n = dir > 0 ? lf : lb,
        out = dir > 0 ? E.F : E.B;
      for (let i = 0; i < n; i++) {
        const [d, lw] = laneAt(e, dir, i);
        let p = rb.p.map((q, k) => {
          const u = (W ? W.place(dir, d, k) : d) * rb.n[k][2] * (rb.k ? rb.k[k] : 1);
          return [q[0] + rb.n[k][0] * u, q[1], q[2] + rb.n[k][1] * u];
        });
        if (dir < 0) p.reverse();
        p = ends(p, dir > 0 ? N0 : N1, dir > 0 ? N1 : N0, dir);
        p = p.filter((q, k) => !k || Math.hypot(q[0] - p[k - 1][0], q[2] - p[k - 1][2]) > 1e-4);
        if (p.length < 2) continue;
        const l = new Lane(this.id++, p),
          T = l.T,
          k = l.np * 2 - 2,
          [a, b] = dir > 0 ? [N0, N1] : [N1, N0];
        [T[0], T[1]] = mid(-a[1] * dir, a[0] * dir, T[0], T[1]);
        [T[k], T[k + 1]] = mid(-b[1] * dir, b[0] * dir, T[k], T[k + 1]);
        l.e = e;
        l.dir = dir;
        l.idx = i;
        l.n = n;
        l.cls = e.cls;
        l.lw = lw;
        l.v = l.vHi = base;
        l.slow = bends(l, base);
        if (l.slow) for (let k = 2; k < l.slow.length; k += 3) l.bend = Math.min(l.bend, l.slow[k] ** 2 / 2.4);
        out.push(this.add(l));
      }
      for (let i = 0; i < out.length; i++) {
        out[i].left = out[i - 1] || null;
        out[i].right = out[i + 1] || null;
      }
    }
    if (slim && E.F[0] && E.B[0]) this.pinch(E, swung);
    if (W) W.mark(E);
    return E;
  }
  /** Road works and standing vehicles (e.ob, see core/lanes.js): lanes slide past them, share one track by turns (Lane.pinch) or are shut (Lane.shut). ta: trim at the a end. */
  detour(e, ta, rb) {
    const Q = e.ob.map((o) => ({ o, r: wayRound(e, o, (dir, i) => laneAt(e, dir, i)[0]) })),
      P = [],
      N = [],
      K0 = [],
      S = [],
      cuts = Q.filter((q) => q.r.t > 0).map(({ r }) => [r.a - ta, r.b - ta]);
    let s = 0;
    for (let i = 0; i < rb.p.length; i++) {
      if (i) {
        const a = rb.p[i - 1],
          b = rb.p[i],
          x = b[0] - a[0],
          z = b[2] - a[2],
          L = Math.hypot(x, z) || 1e-6,
          m = cuts.some((c) => c[1] > s && c[0] < s + L) ? Math.ceil(L / 1.6) : 1;
        for (let j = 1; j < m; j++) {
          const t = j / m;
          P.push([a[0] + x * t, a[1] + (b[1] - a[1]) * t, a[2] + z * t]);
          N.push([z / L, -x / L, 1]);
          S.push(s + L * t);
          if (rb.k) K0.push(rb.k[i - 1] + (rb.k[i] - rb.k[i - 1]) * t);
        }
        s += L;
      }
      P.push(rb.p[i]);
      N.push(rb.n[i]);
      S.push(s);
      if (rb.k) K0.push(rb.k[i]);
    }
    const T = s,
      out = { ...rb, p: P, n: N, ...(rb.k ? { k: K0 } : {}) };
    /** Lateral place of a lane at point k: the obstacle that asks for the largest step aside decides. */
    const place = (dir, d, k) => {
      let v = d;
      for (const { r } of Q) {
        const to = r.to[dir];
        if (to === undefined) continue;
        const u = Math.min(S[k] - (r.a - ta), r.b - ta - S[k]) / r.t;
        if (u <= 0) continue;
        const f = u >= 1 ? 1 : u * u * (3 - 2 * u),
          q = d + (to - d) * f;
        if (Math.abs(q - d) > Math.abs(v - d)) v = q;
      }
      return v;
    };
    const mark = (E) => {
      for (const [dir, A] of [
        [1, E.F],
        [-1, E.B],
      ])
        for (const l of A) {
          const Z = [];
          for (const { o, r } of Q)
            if (r.shut.some(([d, i]) => d === dir && i === l.idx)) {
              const a = ((dir > 0 ? o.s0 - ta : T - o.s1 + ta) * l.len) / T,
                b = ((dir > 0 ? o.s1 - ta : T - o.s0 + ta) * l.len) / T;
              if (b > 0 && a < l.len) Z.push([a, b]);
            }
          if (Z.length) l.shut = Z.sort((p, q) => p[0] - q[0]);
        }
      const f = E.F[0],
        b = E.B[0],
        M = [],
        Z = Q.filter((q) => q.r.pinch).map(({ o, r }) => [r.a - ta, r.b - ta, o.ctl]);
      if (!f || !b || !Z.length) return;
      const kf = f.len / T,
        kb = b.len / T;
      for (const y of f.pinch || []) Z.push([y[0] / kf, y[1] / kf, 0]);
      Z.sort((p, q) => p[0] - q[0]);
      for (const z of Z) {
        const y = M[M.length - 1];
        if (y && z[0] < y[1] + 18) {
          y[1] = Math.max(y[1], z[1]);
          y[2] = Math.max(y[2], z[2]);
        } else M.push(z);
      } // between two narrow places there has to be room for some vehicles, or they are one

      f.pinch = M.map(([a, c, t]) => [a * kf, c * kf, b, (T - c) * kb, (T - a) * kb, t]);
      b.pinch = M.map(([a, c, t]) => [(T - c) * kb, (T - a) * kb, f, a * kf, c * kf, t]).reverse();
    };
    return { rb: out, place, mark };
  }
  /** Bends of a narrow two-way street in which two cars would touch: only one direction at a time. Where there is no place to wait before such a bend, no cars at all. */
  pinch(E, swung) {
    const f = E.F[0],
      b = E.B[0],
      P = f.P,
      S = f.S,
      n = f.np,
      sep = Math.max(0, Math.abs(laneAt(E.e, 1, 0)[0] - laneAt(E.e, -1, 0)[0]) - CAR[1] - 0.05),
      A = [0],
      X = swung.map(([a, c]) => [a - 5.5, c + 5.5]),
      Z = [];
    for (let i = 1; i < n - 1; i++) {
      const a = i * 3,
        ax = P[a] - P[a - 3],
        az = P[a + 2] - P[a - 1],
        bx = P[a + 3] - P[a],
        bz = P[a + 5] - P[a + 2];
      A.push(Math.atan2(ax * bz - az * bx, ax * bx + az * bz));
    }
    for (let i = 1; i < n - 1; i++) {
      let w = 0;
      for (let j = i; j > 0 && S[i] - S[j] <= 2.5; j--) w += A[j];
      for (let j = i + 1; j < n - 1 && S[j] - S[i] <= 2.5; j++) w += A[j];
      if (0.53 * Math.abs(w) > sep) X.push([S[i] - 4, S[i] + 4]);
    } // 0.53 = 2.65 / 5: what the bodies need more on a radius of 5 / w metres
    if (!X.length) return;
    X.sort((p, q) => p[0] - q[0]);
    for (const x of X) {
      const z = Z[Z.length - 1];
      if (z && x[0] < z[1] + 18) z[1] = Math.max(z[1], x[1]);
      else Z.push(x);
    }
    const k = b.len / f.len;
    if (Z[0][0] < 8 || Z[Z.length - 1][1] > f.len - 8) {
      for (const l of [f, b]) this.drop(l);
      E.F = [];
      E.B = [];
      return;
    }
    f.pinch = Z.map(([a, c]) => [a, c, b, (f.len - c) * k, (f.len - a) * k]);
    b.pinch = Z.map(([a, c]) => [(f.len - c) * k, (f.len - a) * k, f, a, c]).reverse();
  }
  /** Lanes that end (ins) and start (outs) at arm a. */
  armLanes(a) {
    const E = this.edges.get(a.e);
    if (!E) return null;
    return a.end ? { ins: E.F, outs: E.B, a, E } : { ins: E.B, outs: E.F, a, E };
  }
  tryNode(N) {
    const arms = N.raw.arms || [],
      A = [];
    for (let i = 0; i < arms.length; i++) {
      const a = arms[i];
      if (!(a.li || a.lo)) continue;
      const q = this.armLanes(a);
      if (!q) return;
      q.i = i;
      if (q.ins.length || q.outs.length) A.push(q);
    } // wait for the missing tile
    if (A.length && !N.raw.made) {
      const p = A[0].E.e.p,
        e = A[0].a.end ? p[p.length - 1] : p[0];
      if (!(Math.hypot(e[0] - N.raw.x, e[2] - N.raw.z) < 60)) {
        this.odd++;
        N.raw = { ...nodeFromEdges(N.id, new Set(this.byNode.get(N.id).map((q) => q.e))), c: N.raw.c, made: true };
        return this.tryNode(N);
      }
    } // record with a wrong place
    this.pending.delete(N);
    N.built = true;
    for (const q of A) {
      for (const l of q.ins) {
        l.B = N;
        l.arm = q.i;
      }
      for (const l of q.outs) {
        l.A = N;
        l.armA = q.i;
      }
    }
    if (!A.length) return;
    const n = N.raw,
      trim = A.some((q) => (q.a.t || 0) > 0.6);
    if (n.c === C.SIGNAL && arms.length > 1 && n.arms.length > 2) {
      N.plan = signalPlan(n);
      N.state = new Array(arms.length).fill('R');
    }
    N.roles = armRoles(n);
    this.painted(N, A);
    if (A.length === 1) this.deadEnd(N, A[0]);
    else if (A.length === 2 && !trim && !n.poly) this.joint(N, A[0], A[1]);
    else if (
      A.length >= 3 &&
      !trim &&
      !(n.poly && n.k !== K.MERGE && n.k !== K.DIVERGE) &&
      (n.k === K.MERGE || n.k === K.DIVERGE || A.every((q) => ONEWAY(q.a.cls)))
    )
      this.ramps(N, A);
    else this.junction(N, A);
  }
  /** Right of way as it is painted on the road: the generator writes it into the edges (na, nb: approachCodes of junction.js, 32 = gives way). */
  painted(N, A) {
    const n = N.raw;
    if (N.plan || n.k === K.ROUNDABOUT || n.arms.length < 3) return;
    const code = (q) => (q.a.end ? q.E.e.nb : q.E.e.na) | 0;
    if (A.every((q) => code(q) >> 2)) for (const q of A) N.roles[q.i] = code(q) & 32 ? (n.c === C.STOP ? 2 : 1) : 0;
  }
  /** Metres from the trim line of arm i back to the inner edge of the place where people cross it (painted crossing or the mouth of a small street), 0 when there is none. */
  zebra(N, i) {
    if (!N.zeb) {
      const n = N.raw;
      N.zeb = n.arms.map(() => 0);
      if (n.arms.length > 2 && n.poly)
        try {
          const L = junctionLayout(n, n.arms);
          for (const a of L.arms) {
            const c = L.cross.find((q) => q.arm === a.i);
            N.zeb[a.i] = c
              ? a.t - c.s0
              : SMALL.has(a.cls)
                ? Math.max(0.05, a.t - Math.max(a.soft + 0.5, a.g + 0.3)) + 0.35
                : 0;
          }
        } catch {
          /* odd node record: no crossings */
        }
    }
    return N.zeb[i] || 0;
  }
  unbuild(N) {
    if (!N.built) return;
    N.built = false;
    this.version++;
    for (const c of N.conns) this.drop(c);
    N.conns = [];
    N.plan = N.zeb = null;
    N.sv = -1;
    for (const a of N.raw.arms) {
      const E = this.edges.get(a.e);
      if (!E) continue;
      for (const l of [...E.F, ...E.B]) {
        if (l.B === N) {
          l.B = null;
          l.merge = null;
          l.sink = l.trap = false;
          for (const q of l.next) {
            const i = q.prev.indexOf(l);
            if (i >= 0) q.prev.splice(i, 1);
          }
          l.next = [];
          l.gap = [];
          l.ve = Infinity;
        }
        if (l.A === N) {
          l.A = null;
          l.source = false;
          l.vs = 0;
          for (const p of l.prev) {
            const i = p.next.indexOf(l);
            if (i >= 0) {
              p.next.splice(i, 1);
              p.gap.splice(i, 1);
            }
          }
          l.prev = [];
        }
      }
    }
  }

  /** End of a road: cars turn around where there is a lane back, otherwise the lane is an exit (or entry) of the network. */
  deadEnd(N, q) {
    if (q.a.cls <= R.AVENUE && q.outs.length && q.ins.length) {
      for (const l of q.ins) l.sink = true;
      for (const l of q.outs) l.source = true;
      return;
    } // a main road never ends in the city: this is the edge of the map
    const edge = q.a.cls <= R.AVENUE;
    if (!q.outs.length) {
      for (const l of q.ins) {
        l.sink = true;
        l.trap = !edge;
      }
      return;
    }
    if (!q.ins.length) {
      for (const l of q.outs) l.source = edge;
      return;
    }
    const o = q.outs[0];
    for (const l of q.ins) {
      const c = this.connect(N, l, o, q.i, q.i, TURN.U, null);
      if (c) {
        c.v = Math.min(c.v, 2);
        c.vHi = c.v;
      }
    }
    this.conflicts(N);
  }
  joint(N, a, b) {
    this.through(a.ins, b.outs);
    this.through(b.ins, a.outs);
  }
  /** Links lanes that go straight on at a plain joint; where lanes end, the outer one has to merge, where lanes begin, they are fed from beside. */
  through(ins, outs, max = 2.4) {
    if (!ins.length) {
      for (const l of outs) if (!l.prev.length) l.source = l.cls <= R.AVENUE;
      return;
    }
    if (!outs.length) {
      for (const l of ins)
        if (!l.next.length) {
          l.sink = true;
          l.trap = l.cls > R.AVENUE;
        }
      return;
    }
    const used = new Set(),
      left = [],
      C2 = [];
    for (const i of ins)
      for (const o of outs) {
        const g = endGap(i, o);
        C2.push([Math.abs(g.lat), i, o, g.lat]);
      }
    C2.sort((p, q) => p[0] - q[0]);
    const done = new Set();
    for (const [d, i, o, lat] of C2) {
      if (done.has(i) || used.has(o) || (d > max && done.size)) continue;
      done.add(i);
      used.add(o);
      this.link(i, o, lat);
    }
    for (const i of ins) if (!done.has(i)) left.push(i);
    for (const i of left) {
      const nb = [i.right, i.left].filter((q) => q && q.next.length);
      if (nb.length) {
        i.merge = nb[0];
        i.mergeZone = Math.min(120, i.len * 0.8);
      } else {
        let b = null;
        for (const c of C2) if (c[1] === i && (!b || c[0] < b[0])) b = c;
        this.link(i, b[2], b[3]);
      }
    }
    for (const o of outs)
      if (!used.has(o)) {
        let b = null;
        for (const c of C2) if (c[2] === o && c[0] < 4.6 && (!b || c[0] < b[0])) b = c;
        if (b) this.link(b[1], o, b[3]);
      }
  }
  /** Ramp leaving or joining a road that runs through. The ramp edge ends beside the carriageway. */
  ramps(N, A) {
    const n = N.raw,
      off = (q) => {
        const p = q.E.e.p,
          e = q.a.end ? p[p.length - 1] : p[0];
        return Math.hypot(e[0] - n.x, e[2] - n.z);
      },
      fit = (a, b) => {
        let s = 0,
          c = 0;
        for (const i of a.ins) {
          let m = 1e9;
          for (const o of b.outs) {
            const g = endGap(i, o);
            if (g.cos > 0.5) m = Math.min(m, Math.abs(g.lat));
          }
          s += m;
          c++;
        }
        return c ? s / c : 1e9;
      };
    let best = null;
    const rk = (q) => (q.a.cls === R.RAMP ? 4 : 0) + off(q) * 2;
    for (const a of A)
      for (const b of A) {
        if (a === b || !(a.ins.length && b.outs.length)) continue;
        const f = fit(a, b) + rk(a) + rk(b) - (a.ins.length + b.outs.length) * 0.1;
        if (f < 1e5 && (!best || f < best.f)) best = { f, a, b };
      }
    if (!best) return this.junction(N, A);
    const { a, b } = best;
    this.through(a.ins, b.outs);
    if (b.ins.length && a.outs.length) this.through(b.ins, a.outs);
    for (const q of A) {
      if (q === a || q === b) continue;
      if (q.outs.length) {
        const src = [...a.ins, ...b.ins];
        let m = null;
        for (const i of src)
          for (const o of q.outs) {
            const g = endGap(i, o);
            if (g.cos > 0.5 && (!m || Math.abs(g.lat) < Math.abs(m.g.lat))) m = { i, o, g };
          }
        if (m) {
          this.link(m.i, m.o, m.g.lat);
          const z = Math.min(this.beside(q.E.e, m.o.dir > 0, m.o.len), m.o.len);
          for (const o of q.outs) {
            o.vs = Math.min(z, 90);
            o.vHi = Math.max(o.v, m.i.v * 0.92);
            o.far = Math.max(25, Math.min(z, 80));
          }
        } else for (const o of q.outs) o.source = true;
      }
      if (q.ins.length) {
        for (const i of q.ins) {
          let m = null;
          for (const o of [...b.outs, ...a.outs]) {
            const g = endGap(i, o);
            if (g.cos > 0.5 && (!m || Math.abs(g.lat) < Math.abs(m.g.lat))) m = { o, g };
          }
          if (!m) {
            i.sink = true;
            continue;
          }
          const fed = m.o.prev.filter((p) => p !== i && !p.conn);
          if (!fed.length || (Math.abs(m.g.lat) < 0.6 && !fed.length)) {
            this.link(i, m.o, m.g.lat);
            continue;
          }
          if (i.right && i.dir > 0 && i !== q.ins[q.ins.length - 1] && m.g.lat > 0) {
            i.merge = i.right;
            i.mergeZone = Math.min(150, i.len * 0.8);
            continue;
          }
          if (i.left && i !== q.ins[0] && m.g.lat < 0) {
            i.merge = i.left;
            i.mergeZone = Math.min(150, i.len * 0.8);
            continue;
          } // two lane ramp: the outer lane joins the inner one first
          const z = Math.min(this.beside(q.E.e, i.dir < 0, i.len), i.len);
          i.merge = fed[0];
          i.mergeZone = clamp(z, Math.min(40, i.len * 0.7), 260);
          i.ve = Math.max(0, i.len - Math.max(z, 60));
          i.vHi = Math.max(i.v, m.o.v * 0.95);
        }
      }
    }
  }
  /** Metres at the start (or end) of an edge that border another carriageway (e.op). 60 when unknown. */
  beside(e, atStart, L) {
    const op = Array.isArray(e.op) ? e.op : [];
    let z = 0;
    const T = len3(e.p);
    for (const [, s0, s1] of op) {
      if (atStart ? s0 < 5 : s1 > T - 5) z = Math.max(z, s1 - s0);
    }
    return z > 5 ? z : Math.min(60, L * 0.6);
  }

  connect(N, from, to, i, j, turn, ny, circle) {
    const p0 = endOf(from),
      p1 = startOf(to),
      a = h1Of(from),
      b = h0Of(to);
    if (Math.hypot(p1[0] - p0[0], p1[2] - p0[2]) < 0.05) {
      if (turn === TURN.S && a[0] * b[0] + a[1] * b[1] > 0.5 && !from.next.includes(to)) this.link(from, to);
      return null;
    } // junction without an area (in a tunnel): the lane simply goes on
    let c = circle ? circleCurve(N.raw, circle, p0, a, p1, b) : connectorCurve(p0, a, p1, b);
    if (!circle && N.raw.poly && (turn === TURN.L || turn === TURN.R)) {
      let w = leaves(N.raw, c);
      for (let k = 0.85; w > 0.05 && k > 0.2; k -= 0.13) {
        const d = connectorCurve(p0, a, p1, b, k),
          v = leaves(N.raw, d);
        if (v < w - 0.02) {
          w = v;
          c = d;
        }
      }
    } // a tighter bend where the widest one would cut the corner of the junction
    const l = new Lane(this.id++, lift(c, p0[1], p1[1], ny));
    if (!(l.len > 0.05)) return null;
    l.T[0] = a[0];
    l.T[1] = a[1];
    l.T[l.np * 2 - 2] = b[0];
    l.T[l.np * 2 - 1] = b[1];
    l.conn = true;
    l.node = N;
    l.from = from;
    l.to = to;
    l.arm = i;
    l.outArm = j;
    l.turn = turn;
    l.cls = Math.max(from.cls, to.cls);
    l.lw = Math.min(from.lw, to.lw);
    l.A = l.B = N;
    l.v = l.vHi = Math.max(1.5, Math.min(from.v, to.v, comfort(l.minR)));
    N.conns.push(this.add(l));
    this.link(from, l);
    this.link(l, to);
    return l;
  }
  junction(N, A) {
    const n = N.raw,
      ny = n.poly && Number.isFinite(n.y) ? n.y : null,
      circle = n.k === K.ROUNDABOUT ? n.r || Math.max(4.5, Math.min(...A.map((q) => q.a.t || 12)) * 0.62) : 0;
    for (const q of A) {
      const role = N.roles[q.i],
        st = stopOffset(n, q.i);
      for (const l of q.ins) {
        l.role = circle ? 1 : role;
        l.stop = Math.min(st, Math.max(0.3, l.len * 0.4));
      }
    }
    for (const X of A) {
      const I = X.ins,
        m = I.length;
      if (!m) continue;
      const h = h1Of(I[0]),
        ex = [];
      for (const Y of A) {
        if (Y === X || !Y.outs.length) continue;
        const o = h0Of(Y.outs[0]);
        ex.push({ Y, d: Math.atan2(-(h[0] * o[1] - h[1] * o[0]), h[0] * o[0] + h[1] * o[1]) });
      } // d > 0 is a left turn
      const fwd = ex.filter((e) => Math.abs(e.d) < 2.8),
        use = fwd.length ? fwd : ex;
      if (!use.length) {
        if (X.outs.length) this.deadEnd(N, X);
        else
          for (const l of I) {
            l.sink = true;
            l.trap = l.cls > R.AVENUE;
          }
        continue;
      }
      use.sort((p, q) => q.d - p.d);
      let s = null;
      for (const e of use) if (Math.abs(e.d) < (m > 1 ? 0.65 : 0.87) && (!s || Math.abs(e.d) < Math.abs(s.d))) s = e;
      const k = s ? use.indexOf(s) : -1,
        L = s ? use.slice(0, k) : use.filter((e) => e.d > 0),
        Rt = s ? use.slice(k + 1) : use.filter((e) => e.d <= 0);
      const go = (i, e, o, t) =>
          this.connect(N, I[i], e.Y.outs[clamp(o, 0, e.Y.outs.length - 1)], X.i, e.Y.i, t, ny, circle),
        all = (i, l, t) => {
          for (const e of l) go(i, e, t === TURN.L ? 0 : 99, t);
        };
      if (s) {
        const O = s.Y.outs,
          w = O.length;
        let a = 0,
          b = m > 2 && Rt.length ? m - 1 : m;
        /* as the arrows say (laneTurns): from three lanes on the last one only turns right */ while (b - a > w) {
          if (Rt.length && b - a > 1) b--;
          else if (L.length && b - a > 1) a++;
          else break;
          if (b - a > w && L.length && b - a > 1) a++;
        }
        const cnt = b - a;
        let sh = 0;
        if (cnt < w) {
          let bs = 1e9;
          for (let t = 0; t <= w - cnt; t++) {
            let e = 0;
            for (let i = 0; i < cnt; i++) e += Math.abs(endGap(I[a + i], O[t + i]).lat);
            if (e < bs - 0.01) {
              bs = e;
              sh = t;
            }
          }
        }
        for (let i = a; i < b; i++) go(i, s, Math.min(w - 1, i - a + sh), TURN.S);
        all(0, L, TURN.L);
        all(m - 1, Rt, TURN.R);
        for (let i = 1; i < a; i++) go(i, L[L.length - 1], i, TURN.L);
        for (let i = b; i < m - 1; i++) go(i, Rt[0], Rt[0].Y.outs.length - (m - i), TURN.R);
      } else if (m === 1) {
        all(0, L, TURN.L);
        all(0, Rt, TURN.R);
      } else {
        const near = L[L.length - 1],
          nr = Rt[0];
        let nl = L.length && Rt.length ? 1 : L.length ? m : 0;
        if (L.length && Rt.length) {
          nl = Math.min(nl, near.Y.outs.length);
          nl = Math.max(nl, m - nr.Y.outs.length, 1);
          nl = Math.min(nl, m - 1);
        }
        for (let i = 0; i < nl; i++) {
          if (i === 0) all(0, L, TURN.L);
          else go(i, near, i, TURN.L);
        }
        for (let i = nl; i < m; i++) {
          if (i === m - 1) all(i, Rt, TURN.R);
          else go(i, nr, nr.Y.outs.length - (m - i), TURN.R);
        }
      }
    }
    for (const c of N.conns)
      if (c.turn === TURN.S && c.from.idx > 0) c.shared = c.from.next.some((o) => o.turn === TURN.R); // straight on from the lane in which right turns wait: drivers avoid it
    for (const q of A)
      for (const l of q.outs)
        if (!l.prev.length) l.source = l.cls <= R.AVENUE && !A.some((p) => p !== q && p.ins.length);
    this.conflicts(N);
    if (!circle) this.unweave(N, ny);
  }
  /** Ways out of neighbouring lanes of one approach that come too close in the middle of the junction (long junctions of roads that meet at an acute angle) get other curves: the pair of shapes with the most room between them. */
  unweave(N, ny, round = 0) {
    const near = (c, o) => c.conf.find((f) => f.o === o && !f.wide && f.a0 > 1.2 && f.a1 < c.len - 1.2),
      Q = [];
    for (const c of N.conns)
      for (const f of c.conf)
        if (
          f.o.from.e === c.from.e &&
          f.o.from.dir === c.from.dir &&
          f.o.from.idx > c.from.idx &&
          f.o.to !== c.to &&
          near(c, f.o)
        )
          Q.push([c, f.o]);
    if (!Q.length) return;
    const forms = (c) => {
      const a = endOf(c.from),
        b = startOf(c.to),
        h = h1Of(c.from),
        k = h0Of(c.to),
        o = [null];
      for (const t of [1, 0.85, 0.7, 0.55, 0.4]) o.push(connectorCurve(a, h, b, k, t));
      for (const t of [0.25, 0.33, 0.42, 0.5]) o.push(connectorCurve(a, h, b, k, 1, t));
      return o.map((p, i) => {
        const l = i ? new Lane(0, lift(p, a[1], b[1], ny)) : c;
        return {
          l,
          S: samples(l),
          out: N.raw.poly ? leaves(N.raw, i ? p : l.S.map((_, j) => [l.P[j * 3], l.P[j * 3 + 2]])) : 0,
        };
      });
    };
    const gap = (A, B) => {
        let m = 1e9;
        for (let i = 6; i < A.length - 6; i += 3)
          for (let j = 6; j < B.length - 6; j += 3) m = Math.min(m, (A[i] - B[j]) ** 2 + (A[i + 1] - B[j + 1]) ** 2);
        return Math.min(3, Math.sqrt(m));
      },
      others = (c, o) =>
        N.conns
          .filter(
            (q) =>
              q !== c &&
              q !== o &&
              q.from.e === c.from.e &&
              q.from.dir === c.from.dir &&
              q.to !== c.to &&
              q.from !== c.from,
          )
          .map(samples);
    for (const [c, o] of Q) {
      const A = forms(c),
        B = forms(o),
        ca = others(c, o),
        cb = others(o, c),
        own = (f, L) => {
          let v = -4 * Math.max(0, f.out - 0.1) - 0.02 * Math.max(0, 8 - f.l.minR);
          for (const s of L) v += 1.5 * Math.min(0, gap(f.S, s) - 2.6);
          return v;
        },
        va = A.map((f) => own(f, ca)),
        vb = B.map((f) => own(f, cb));
      let bs = -1e9,
        best = null;
      A.forEach((x, i) =>
        B.forEach((y, j) => {
          const v = va[i] + vb[j] + gap(x.S, y.S) - (i ? 0.03 : 0) - (j ? 0.03 : 0);
          if (v > bs) {
            bs = v;
            best = [x.l, y.l];
          }
        }),
      );
      for (const [q, n] of [
        [c, best[0]],
        [o, best[1]],
      ]) {
        if (q === n) continue;
        for (const k of ['P', 'S', 'T', 'np', 'len', 'minR', 'mx', 'mz']) q[k] = n[k];
        const a = h1Of(q.from),
          b = h0Of(q.to);
        q.T[0] = a[0];
        q.T[1] = a[1];
        q.T[q.np * 2 - 2] = b[0];
        q.T[q.np * 2 - 1] = b[1];
        q.v = q.vHi = Math.max(1.5, Math.min(q.from.v, q.to.v, comfort(q.minR)));
      }
    }
    this.conflicts(N);
    if (round < 3) this.unweave(N, ny, round + 1);
  }
  /** Conflict zones between the connectors of a node: conf = [{ o, a0, a1, b0, b1, a0w, b1w, sib, wide, yield }], a on this connector, b on the other.
   *  a0w, b1w: start and end when one of the two is a long vehicle, whose body cuts the corner. */
  conflicts(N) {
    const L = N.conns,
      n = L.length,
      S = L.map(samples),
      box = S.map((s) => {
        let x0 = 1e9,
          z0 = 1e9,
          x1 = -1e9,
          z1 = -1e9;
        for (let i = 0; i < s.length; i += 3) {
          x0 = Math.min(x0, s[i]);
          x1 = Math.max(x1, s[i]);
          z0 = Math.min(z0, s[i + 1]);
          z1 = Math.max(z1, s[i + 1]);
        }
        return [x0, z0, x1, z1];
      }),
      plan = N.plan,
      arms = N.raw.arms,
      round = N.raw.k === K.ROUNDABOUT;
    for (const c of L) c.conf = [];
    for (let i = 0; i < n; i++)
      for (let j = i + 1; j < n; j++) {
        const a = L[i],
          b = L[j],
          D = Math.min(2.7, Math.max((a.lw + b.lw) * 0.46, a.turn || b.turn ? 2.15 : 0)),
          W = D + (a.turn || b.turn ? 1.1 : 0.5),
          p = box[i],
          q = box[j];
        if (p[0] > q[2] + W || q[0] > p[2] + W || p[1] > q[3] + W || q[1] > p[3] + W) continue;
        const sib = a.from === b.from;
        let wide = false,
          z = zone(S[i], S[j], sib ? 2.4 : D);
        const y = sib ? z : zone(S[i], S[j], W);
        if (!z) {
          z = y;
          if (!z) continue;
          wide = true;
        } // wide: only long vehicles get in each other's way
        a.conf.push({
          o: b,
          a0: sib ? 0 : z[0] - 0.4,
          a1: z[1] + 0.4,
          b0: sib ? 0 : z[2] - 0.4,
          b1: z[3] + 0.4,
          a0w: sib ? 0 : y[0] - 0.4,
          b1w: y[3] + 0.4,
          sib,
          wide,
          yield: !sib && this.yields(a, b, plan, arms, N, round),
        });
        b.conf.push({
          o: a,
          a0: sib ? 0 : z[2] - 0.4,
          a1: z[3] + 0.4,
          b0: sib ? 0 : z[0] - 0.4,
          b1: z[1] + 0.4,
          a0w: sib ? 0 : y[2] - 0.4,
          b1w: y[1] + 0.4,
          sib,
          wide,
          yield: !sib && this.yields(b, a, plan, arms, N, round),
        });
      }
    // stop lines keep clear of every path through the junction and of the first metres of the roads behind it
    const own = new Set(L.map((c) => c.from));
    for (const l of own) {
      l.tight = false;
      const hit = (b) => {
        const p = pointAt(l, l.len - b),
          D = 2.35;
        for (let k = 0; k < n; k++) {
          const c = L[k],
            s = S[k],
            q = box[k];
          if (c.from === l || p[0] < q[0] - 7 || p[0] > q[2] + 7 || p[1] < q[1] - 7 || p[1] > q[3] + 7) continue;
          const d = (c.turn || c.minR < 40) && l.lw < 2.4 ? 2.4 : Math.min(D, (l.lw + c.lw) * 0.45);
          for (let i = 0; i < s.length; i += 3) if ((s[i] - p[0]) ** 2 + (s[i + 1] - p[1]) ** 2 < d * d) return true;
          for (let t = 1.2; t < 6 && t < c.to.len; t += 1.2) {
            const o = pointAt(c.to, t);
            if ((o[0] - p[0]) ** 2 + (o[1] - p[1]) ** 2 < d * d) return true;
          }
        }
        return false;
      };
      let b = l.stop;
      while (b < l.stop + 8 && b < l.len - 0.15 && hit(b)) b += 0.7;
      if (b >= l.stop + 8 || b >= l.len - 0.15) l.tight = true;
      else l.stop = b;
    }
    // a road that kinks right behind the junction presses its two directions together there: one vehicle at a time
    for (const l of own) {
      if (l.idx < l.n - 1) continue;
      const o = L.find((c) => c.outArm === l.arm && c.to.idx === c.to.n - 1),
        u = o && o.to;
      if (!u) continue;
      const lim = Math.min(2.15, (l.lw + u.lw) / 2 - 0.35);
      let r = -1;
      for (let b = 0; b < 8 && b < l.len - 1; b++) {
        const p = pointAt(l, l.len - b);
        for (let t = 0; t < 8 && t < u.len; t++) {
          const q = pointAt(u, t);
          if ((q[0] - p[0]) ** 2 + (q[1] - p[1]) ** 2 < lim * lim) r = b;
        }
      }
      if (r < 0) continue;
      if (r + 1 < l.len - 1) l.stop = Math.max(l.stop, r + 1);
      else l.tight = true;
      for (const a of L)
        if (a.from === l)
          for (const b of L) {
            if (b.to !== u || b.from === l) continue;
            const e = b.len + 0.5,
              put = (c, d, a0, a1, b0, b1) => {
                const f = c.conf.find((x) => x.o === d);
                if (f) {
                  f.a0 = Math.min(f.a0, a0);
                  f.a0w = Math.min(f.a0w, a0);
                  f.a1 = Math.max(f.a1, a1);
                  f.b0 = Math.min(f.b0, b0);
                  f.b1 = Math.max(f.b1, b1);
                  f.b1w = Math.max(f.b1w, b1);
                  f.wide = false;
                } else
                  c.conf.push({
                    o: d,
                    a0,
                    a1,
                    b0,
                    b1,
                    a0w: a0,
                    b1w: b1,
                    sib: false,
                    wide: false,
                    yield: this.yields(c, d, plan, arms, N, round),
                  });
              };
            put(a, b, -r - 0.4, 0.5, b.len - 1, e);
            put(b, a, b.len - 1, e, -r - 0.4, 0.5);
          }
    }
    // right turns may pull forward and wait in front of the oncoming stream, if nothing crosses the way to that place
    for (const c of L) {
      c.hold = 0;
      if (c.turn !== TURN.R || !plan) continue;
      let h = 1e9;
      for (const f of c.conf) if (f.yield && !f.wide) h = Math.min(h, f.a0 - 0.8);
      if (h > c.len || h < 2.5) continue;
      if (c.conf.some((f) => !f.sib && !f.yield && f.a0 < h + 0.5 && plan.arm[f.o.arm] === plan.arm[c.arm])) continue;
      c.hold = h;
    }
  }
  yields(a, b, plan, arms, N, round) {
    if (a.arm === b.arm) return false;
    if (plan) return plan.arm[a.arm] === plan.arm[b.arm] && a.turn >= TURN.R && b.turn < TURN.R;
    if (round) return true;
    const ra = N.roles[a.arm],
      rb = N.roles[b.arm];
    if (ra !== rb) return ra > rb;
    const p = arms[a.arm],
      q = arms[b.arm];
    return a.turn >= TURN.R && b.turn < TURN.R && p.dx * q.dx + p.dz * q.dz < -0.4;
  }
}

/** Checks every built node. Returns { connectors, links, list: [{ what, node, at:[x,z] }] }; an empty list means all legal. */
export function validateLanes(g) {
  const list = [];
  let connectors = 0,
    links = 0;
  const bad = (what, N, v) => list.push({ what, node: N.id, at: [Math.round(N.x), Math.round(N.z)], v });
  for (const N of g.nodes.values()) {
    if (!N.built) continue;
    const n = N.raw,
      ends = new Set();
    for (const a of n.arms) {
      const q = g.armLanes(a);
      if (q) for (const l of q.ins) ends.add(l);
    }
    for (const l of ends) {
      if (!l.next.length && !l.merge && !l.sink) bad('lane leads nowhere', N, l.e.id);
      for (let k = 0; k < l.next.length; k++) {
        const q = l.next[k];
        if (q.conn) continue;
        links++;
        const d = endGap(l, q);
        if (d.cos < 0.7) bad('plain link with a kink', N, +d.cos.toFixed(2));
        if (Math.abs(d.lon) > 3) bad('plain link with a gap', N, +d.lon.toFixed(1));
        if (Math.abs(d.lat) > 9) bad('plain link jumps sideways', N, +d.lat.toFixed(1));
      }
    }
    const exits = new Map();
    for (const c of N.conns)
      exits.set(c.from.e.id + '|' + c.from.dir, (exits.get(c.from.e.id + '|' + c.from.dir) || new Set()).add(c.turn));
    for (const c of N.conns) {
      connectors++;
      const { from: f, to: t } = c,
        T = exits.get(f.e.id + '|' + f.dir),
        p = startOf(c),
        q = endOf(c),
        a = endOf(f),
        b = startOf(t);
      if (!ends.has(f)) bad('connector starts at the wrong end of a lane', N);
      if (f.idx >= (f.dir > 0 ? f.e.lf : f.e.lb) || t.idx >= (t.dir > 0 ? t.e.lf : t.e.lb))
        bad('connector uses a lane that does not exist', N);
      if (Math.hypot(p[0] - a[0], p[2] - a[2]) > 0.05 || Math.hypot(q[0] - b[0], q[2] - b[2]) > 0.05)
        bad('connector does not meet its lanes', N);
      const h0 = chord(c, 0),
        h1 = chord(c, c.np - 2),
        i0 = h1Of(f),
        i1 = h0Of(t),
        u0 = chord(f, f.np - 2),
        u1 = chord(t, 0);
      if (u0[0] * i0[0] + u0[1] * i0[1] < 0.8 || u1[0] * i1[0] + u1[1] * i1[1] < 0.8) bad('lane ends askew', N);
      if (h0[0] * i0[0] + h0[1] * i0[1] < 0.95 || h1[0] * i1[0] + h1[1] * i1[1] < 0.95)
        bad('connector has a kink', N, c.turn);
      if (c.turn === TURN.U && f.e === t.e && n.arms.some((x) => x.e !== f.e.id && g.armLanes(x)?.outs.length))
        bad('u-turn at a junction with other exits', N);
      if (T.has(TURN.S)) {
        if (c.turn === TURN.L && f.idx !== 0 && T.size > 1 && f.n <= 2) bad('left turn from the wrong lane', N, f.idx);
        if (c.turn === TURN.R && f.idx !== f.n - 1 && f.n <= 2) bad('right turn from the wrong lane', N, f.idx);
      }
      for (const o of N.conns)
        if (o !== c && o.from.e === f.e && o.from.dir === f.dir && o.from.idx > f.idx && o.to !== t) {
          const z = c.conf.find((x) => x.o === o && !x.wide);
          if (z && z.a0 > 1.2 && z.a1 < c.len - 1.2) bad('turns of the same approach cross', N, [c.turn, o.turn]);
        }
    }
  }
  return { connectors, links, list };
}
