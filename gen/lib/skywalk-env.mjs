// What stands around a walkway: streets, junctions, lots, tracks, decks overhead, water. All questions of the planner about free space and
// heights are answered here from the plain data of one area (see `cutout` in gen/stages/70-skywalks.mjs), so that the check in
// verify/skywalks-test.mjs can ask the same questions about the finished bridges.
import { SpatialGrid, inPoly, obbHit, lotCorners } from '../../core/geo.js';
import { ROADS as R, HM, LU } from '../../core/constants.js';
import { junctionLayout } from '../../core/junction.js';
import { trackOffsets, kindOf } from '../../src/layers/rail-geom.js';
import { stationEntrances } from '../../src/layers/extras.js';

export const DECK = 0.8; // walking surface to soffit of a main deck
export const CLEAR = { road: 5.5, tram: 6.55, foot: 3.5 }; // free heights under the soffit; tram: the poles between the tracks are 6.5 m high
export const FRONT = 1.2; // distance of a deck from the building line
export const COL = 0.3; // half thickness of a column
export const ROOM = 3.55; // from the deck to the top of its roof
const { min, max, abs, hypot } = Math;
export const leftOf = (dx, dz) => [dz, -dx];
/** Closest point of segment a-b: [distance, t]. Points are [x, y, z]. */
export function onSeg(a, b, x, z) {
  const dx = b[0] - a[0],
    dz = b[2] - a[2],
    t = max(0, min(1, ((x - a[0]) * dx + (z - a[2]) * dz) / (dx * dx + dz * dz || 1)));
  return [hypot(x - a[0] - dx * t, z - a[2] - dz * t), t];
}
const segD = (p, x, z) => {
  let d = 1e9;
  for (let i = 0; i < p.length; i++) {
    const a = p[i],
      b = p[(i + 1) % p.length],
      dx = b[0] - a[0],
      dz = b[1] - a[1],
      t = max(0, min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1)));
    d = min(d, hypot(x - a[0] - dx * t, z - a[1] - dz * t));
  }
  return d;
};

export class Env {
  /** A: { nodes, edges, lots, rails, stations, pads }, S: shared arrays { T terrain, W water mask, Z zones, D districts }. */
  constructor(A, S) {
    this.A = A;
    this.S = S;
    this.edge = new Map(A.edges.map((e) => [e.id, e]));
    this.node = new Map(A.nodes.map((n) => [n.id, n]));
    this.lay = new Map();
    const box = (g, it, p, r) => {
      for (let i = 1; i < p.length; i++) {
        const a = p[i - 1],
          b = p[i];
        g.insert(
          { ...it, a, b, i },
          min(a[0], b[0]) - r,
          min(a[2], b[2]) - r,
          max(a[0], b[0]) + r,
          max(a[2], b[2]) + r,
        );
      }
    };
    this.roads = new SpatialGrid(40);
    this.over = new SpatialGrid(40);
    this.polys = new SpatialGrid(40);
    this.lots = new SpatialGrid(50);
    this.rails = new SpatialGrid(40);
    this.exits = [];
    for (const e of A.edges) {
      if (e.st === 'T' || e.p.length < 2) continue;
      const hw = e.w / 2,
        sw = max(e.swL, e.swR),
        up = e.lvl > 0 || e.st === 'V';
      box(
        up ? this.over : this.roads,
        up ? { e, hw: hw + sw + 0.4, dn: e.cls === R.RAMP ? 1.4 : 1.8 } : { e, hw },
        e.p,
        hw + sw + 4,
      );
    }
    for (const q of A.rails) {
      if (q.st === 'T' || q.kind === 'metro' || !q.p) continue;
      const hw = trackOffsets(q.kind, q.tracks)[0] + kindOf(q.kind).out,
        up = q.st === 'V' || q.st === 'B';
      box(up ? this.over : this.rails, { q, hw: hw + (up ? 0.6 : 0), dn: 3, rail: 1 }, q.p, hw + 6);
    }
    for (const s of A.stations) {
      if (s.kind === 'elevated' && s.lineKind !== 'tram') {
        const l = s.len / 2 + 2,
          x = Math.sin(s.yaw),
          z = Math.cos(s.yaw),
          a = [s.x - x * l, s.y, s.z - z * l],
          b = [s.x + x * l, s.y, s.z + z * l];
        box(this.over, { s, hw: s.width / 2 + 3.6, dn: 1.3, rail: 1 }, [a, b], s.width / 2 + 8);
      }
      for (const e of s.exits || []) this.exits.push([e.x, e.z]);
    }
    try {
      for (const g of stationEntrances({
        meta: { stations: A.stations, edges: A.edges, nodes: A.nodes, rail: A.rails },
      }))
        for (const i of g.items) this.exits.push([i.x, i.z]);
    } catch {
      /* the planned exits have to do */
    } // entrances, lifts and shafts where the drawing of the metro puts them
    for (const n of A.nodes)
      if (n.poly?.length > 2) {
        const X = n.poly.map((p) => p[0]),
          Z = n.poly.map((p) => p[1]);
        this.polys.insert(n, min(...X) - 2, min(...Z) - 2, max(...X) + 2, max(...Z) + 2);
      }
    for (const l of A.lots) {
      const r = hypot(l.w, l.d) / 2 + 3;
      this.lots.insert(l, l.x - r, l.z - r, l.x + r, l.z + r);
    }
    for (const p of A.pads) {
      const r = hypot(p.w, p.d) / 2 + 3,
        l = { ...p, pad: 1 };
      this.lots.insert(l, p.x - r, p.z - r, p.x + r, p.z + r);
    }
  }
  h(x, z) {
    const n = HM.n,
      u = (x + 24000) / HM.res,
      v = (z + 24000) / HM.res,
      i = max(0, min(n - 2, Math.floor(u))),
      j = max(0, min(n - 2, Math.floor(v))),
      a = u - i,
      b = v - j,
      T = this.S.T,
      k = j * n + i;
    return (T[k] * (1 - a) + T[k + 1] * a) * (1 - b) + (T[k + n] * (1 - a) + T[k + n + 1] * a) * b;
  }
  water(x, z) {
    const n = HM.n,
      i = Math.round((x + 24000) / HM.res),
      j = Math.round((z + 24000) / HM.res);
    return this.S.W[j * n + i] > 0;
  }
  cell(k, x, z) {
    return this.S[k][
      max(0, min(LU.n - 1, Math.floor((z + 24000) / LU.res))) * LU.n +
        max(0, min(LU.n - 1, Math.floor((x + 24000) / LU.res)))
    ];
  }
  layout(n) {
    let L = this.lay.get(n.id);
    if (L === undefined) {
      try {
        L = junctionLayout({ ...n, ...(n.ex || {}) }, n.arms);
      } catch {
        L = null;
      }
      this.lay.set(n.id, L);
    }
    return L;
  }
  /** Streets at a point: [{ e, d, y, side, s-share t }] with d <= half width + sidewalk + m. */
  at(x, z, m = 0) {
    const o = [];
    this.roads.query(x, z, x, z, (q) => {
      const [d, t] = onSeg(q.a, q.b, x, z),
        e = q.e,
        c = (q.b[0] - q.a[0]) * (z - q.a[2]) - (q.b[2] - q.a[2]) * (x - q.a[0]),
        sw = c > 0 ? e.swR : e.swL;
      if (d > q.hw + sw + m) return;
      const f = o.find((v) => v.e === e),
        y = q.a[1] + (q.b[1] - q.a[1]) * t;
      if (!f) o.push({ e, d, y, sw, i: q.i });
      else if (d < f.d) {
        f.d = d;
        f.y = y;
        f.sw = sw;
        f.i = q.i;
      }
    });
    return o;
  }
  /** Lowest allowed walking surface at a point (deck half width is the caller's business), -Infinity where nothing passes below. */
  need(x, z) {
    let y = -Infinity;
    for (const q of this.at(x, z, 0.3))
      y = max(
        y,
        q.y +
          (q.d < q.e.w / 2 + 0.3 && q.e.cls !== R.STAIR && q.e.cls !== R.PEDESTRIAN ? CLEAR.road : CLEAR.foot + 0.15) +
          DECK,
      );
    this.polys.query(x, z, x, z, (n) => {
      if (inPoly(n.poly, x, z)) y = max(y, n.y + CLEAR.road + DECK);
    });
    this.rails.query(x, z, x, z, (q) => {
      const [d, t] = onSeg(q.a, q.b, x, z);
      if (d < q.hw + 0.5) y = max(y, q.a[1] + (q.b[1] - q.a[1]) * t + (q.q.kind === 'tram' ? CLEAR.tram : 9) + DECK);
    });
    return y;
  }
  /** Ground below a point: sidewalk or street surface, otherwise terrain. */
  ground(x, z) {
    let y = null;
    for (const q of this.at(x, z, 0.4)) {
      const v = q.y + (q.d > q.e.w / 2 && q.sw > 0 ? 0.15 : 0);
      y = y === null ? v : max(y, v);
    }
    this.polys.query(x, z, x, z, (n) => {
      if (inPoly(n.poly, x, z)) y = max(y ?? -1e9, n.y);
    });
    return y ?? this.h(x, z);
  }
  /** Main line railway on the ground at a point: no bridge of ours goes over masts and wires. */
  track(x, z, m = 0) {
    return this.rails.query(x, z, x, z, (q) => q.q.kind !== 'tram' && onSeg(q.a, q.b, x, z)[0] < q.hw + m);
  }
  /** True when a deck with its surface at y (roof above, girder below) meets an elevated road, viaduct or station here. room: height it takes above the surface. */
  hitsDeck(x, z, y, m = 0.5, room = ROOM) {
    return this.over.query(x, z, x, z, (q) => {
      const [d, t] = onSeg(q.a, q.b, x, z);
      if (d > q.hw + m) return false;
      const Y = q.a[1] + (q.b[1] - q.a[1]) * t;
      return y + room > Y - q.dn && y - DECK < Y + (q.rail ? 7 : CLEAR.road);
    });
  }
  /** First lot that comes closer than m to the rectangle { x, z, yaw, w, d }. skip: lot ids that do not count. */
  lotAt(r, m = 0, skip = null) {
    const q = hypot(r.w, r.d) / 2 + max(0, m);
    let hit = null;
    this.lots.query(r.x - q, r.z - q, r.x + q, r.z + q, (l) => {
      if (skip?.includes(l.id) || !obbHit(r, l, m)) return false;
      hit = l;
      return true;
    });
    return hit;
  }
  /** Rectangle around the straight piece a-b ([x, z]) of a deck of width w. */
  static rect(a, b, w) {
    return {
      x: (a[0] + b[0]) / 2,
      z: (a[1] + b[1]) / 2,
      yaw: Math.atan2(b[0] - a[0], b[1] - a[1]),
      w,
      d: hypot(b[0] - a[0], b[1] - a[1]),
    };
  }
  /** Can a column of half thickness r stand here? 0 no, 1 yes, 2 in a median. kerb: distance from the carriageway, front: from the lots. */
  column(x, z, r = COL, kerb = 0.5, front = 0.8) {
    let med = false;
    for (const q of this.at(x, z, 1.5)) {
      const e = q.e,
        hw = e.w / 2;
      if (q.d >= hw + kerb + r) {
        if (q.sw > 0 || q.d > hw + 0.9) continue;
        return 0;
      }
      if (e.cls <= R.AVENUE && e.med >= 2 && e.st === 'G' && q.d < e.med / 2 - 0.35 - r && this.along(e, q.i, x, z)) {
        med = true;
        continue;
      }
      return 0;
    }
    if (this.polys.query(x - 1, z - 1, x + 1, z + 1, (n) => inPoly(n.poly, x, z) || segD(n.poly, x, z) < kerb + r))
      return 0;
    if (this.landing(x, z, r)) return 0;
    if (
      this.over.query(x, z, x, z, (q) => onSeg(q.a, q.b, x, z)[0] < q.hw + r + (q.s ? -3.3 : 0.4)) ||
      this.rails.query(x, z, x, z, (q) => onSeg(q.a, q.b, x, z)[0] < q.hw + r + 0.4)
    )
      return 0;
    if (
      this.water(x, z) ||
      this.lotAt({ x, z, yaw: 0, w: 2 * r, d: 2 * r }, front) ||
      this.exits.some((q) => hypot(q[0] - x, q[1] - z) < 4.5)
    )
      return 0;
    return med ? 2 : 1;
  }
  /** The straight part of a street between its junction areas. */
  along(e, i, x, z) {
    let s = 0,
      L = 0;
    for (let k = 1; k < e.p.length; k++) {
      const l = hypot(e.p[k][0] - e.p[k - 1][0], e.p[k][2] - e.p[k - 1][2]);
      if (k < i) s += l;
      L += l;
    }
    s += onSeg(e.p[i - 1], e.p[i], x, z)[1] * hypot(e.p[i][0] - e.p[i - 1][0], e.p[i][2] - e.p[i - 1][2]);
    return s > e.ta + 1.2 && s < L - e.tb - 1.2;
  }
  /** Where people wait at a pedestrian crossing. */
  landing(x, z, r = 0.3) {
    return this.roads.query(x, z, x, z, (q) => {
      for (const id of [q.e.a, q.e.b]) {
        const n = this.node.get(id);
        if (!n || n.arms.length < 3 || hypot(n.x - x, n.z - z) > 60) continue;
        const L = this.layout(n);
        for (const c of L?.cross || []) {
          const a = L.arms.find((v) => v.i === c.arm);
          if (!a) continue;
          const px = x - n.x,
            pz = z - n.z,
            s = px * a.dx + pz * a.dz,
            u = -px * a.dz + pz * a.dx;
          if (
            s > c.s0 - 0.3 - r &&
            s < c.s1 + 0.3 + r &&
            abs(u) > a.hw - 0.5 &&
            abs(u) < a.hw + (u > 0 ? a.swR : a.swL) + 0.3
          )
            return true;
        }
      }
      return false;
    });
  }
  corners(l) {
    return lotCorners(l.x, l.z, l.yaw, l.w, l.d);
  }
}
