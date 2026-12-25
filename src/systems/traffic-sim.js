// Microscopic traffic on a LaneGraph. Pure JS (no three.js), used by traffic.js and by verify/traffic-test.mjs.
// Every vehicle is one slot in typed arrays. Each slot is updated once per DT; advance(dt) spreads the slots over the
// frames, the renderer blends between the last two poses (alpha(i)).
// Following: intelligent driver model. Junctions: a car needs a GRANT for its connector before it crosses the stop line.
// Grants are ordered; inside the junction a car waits before a conflict zone until every earlier grant has left it, so
// paths never cross at the same moment and waiting can not become circular. Lane changes keep a ghost in the old lane.
import { ROADS as R } from '../../core/constants.js';
import { TURN } from '../../core/lanegraph.js';
import { len3 } from '../../core/ribbon.js';
import { Rng, hashN } from '../../core/rng.js';

export const DT = 0.1,
  SHOW_IN = 0.6,
  AX0 = [0.18, 0.16, 0.15, 0.1],
  AX1 = [0.8, 0.82, 0.85, 0.9]; // AX: places of the two steering points of the body, by weight class (share of the length behind the front)
const K = 8,
  S0 = 1.9,
  INF = 1e9,
  clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
/** Vehicle kinds: id, size [width, height, length] (replaced by the model's own size), acceleration, weight class (0 goes everywhere, 1 not into residential lanes, 2 needs wide lanes and turns, 3 only main and industrial roads), bus. */
export const TYPES = [
  ['car_kei', [1.48, 1.72, 3.4], 1.5],
  ['car_compact', [1.7, 1.5, 4.1], 1.7],
  ['car_sedan', [1.8, 1.45, 4.7], 1.7],
  ['car_wagon', [1.78, 1.55, 4.7], 1.6],
  ['car_suv', [1.85, 1.72, 4.6], 1.7],
  ['car_minivan', [1.73, 1.88, 4.8], 1.6],
  ['car_retro', [1.62, 1.44, 3.75], 1.4],
  ['car_sport', [1.85, 1.25, 4.4], 2.4],
  ['car_open', [1.73, 1.22, 3.95], 2.2],
  ['taxi', [1.75, 1.65, 4.5], 1.7],
  ['taxi_sedan', [1.8, 1.45, 4.7], 1.7],
  ['van_delivery', [1.9, 2.3, 5.2], 1.4],
  ['van_passenger', [1.88, 2.1, 5], 1.4],
  ['truck_kei', [1.48, 1.8, 3.4], 1.4],
  ['truck_box', [2.2, 3.1, 6.4], 1.1, 1],
  ['truck_fridge', [2.2, 3.15, 6.4], 1.1, 1],
  ['truck_flatbed', [2.5, 2.95, 8], 1, 2],
  ['truck_dump', [2.5, 3.1, 7.8], 1, 2],
  ['truck_mixer', [2.5, 3.6, 8.4], 0.9, 2],
  ['truck_wing', [2.5, 3.75, 11.9], 0.9, 3],
  ['truck_crane', [2.5, 3.5, 11.4], 0.8, 3],
  ['truck_trailer', [2.5, 3.8, 16.5], 0.8, 3],
  ['truck_container', [2.5, 3.9, 16.5], 0.8, 3],
  ['truck_tanker', [2.5, 3.32, 16.5], 0.8, 3],
  ['truck_carrier', [2.5, 3.65, 16.5], 0.8, 3],
  ['bus_city', [2.5, 3.1, 10.5], 1, 2, 1],
  ['bus_mini', [2.1, 2.8, 7], 1.1, 1, 1],
  ['bus_double', [2.5, 3.8, 10.2], 1, 2, 1],
  ['bus_coach', [2.5, 3.55, 12], 1, 3],
  ['ambulance', [1.9, 2.5, 5.65], 1.8, 1],
  ['firetruck', [2.35, 2.85, 7.4], 1.1, 2],
  ['police', [1.8, 1.6, 4.7], 2],
  ['garbage_truck', [2.15, 2.6, 6.6], 1, 1],
  ['motorbike', [0.8, 1.45, 2.1], 2.4],
  ['scooter', [0.72, 1.6, 1.85], 1.8],
  ['scooter_delivery', [0.7, 1.62, 1.95], 1.8],
].map(([id, size, a, big = 0, bus = 0]) => ({ id, size, a, big, bus }));
/** The vehicle table with the sizes of the models (defs: Map id -> prop with size). */
export const typesFrom = (defs) =>
  TYPES.map((t) => {
    const z = defs?.get(t.id)?.size;
    return z?.length === 3 && z.every((v) => v > 0.2 && v < 20) ? { ...t, size: z } : t;
  });
/** Share of every kind among the vehicles that start on lane l at hour h. */
function mix(l, h) {
  const c = l.cls,
    z = l.zone,
    ind = z === 'INDUSTRIAL' || z === 'PORT' ? 1 : 0,
    main = c <= R.AVENUE || c === R.INDUSTRIAL ? 1 : 0,
    mid = main || (c === R.COLLECTOR ? 0.5 : c === R.STREET ? 0.15 : 0),
    ex = c <= R.RAMP ? 1 : 0,
    dt = z === 'CBD' || z === 'COMMERCIAL' || z === 'VERTICAL' || z === 'RESORT' ? 1 : 0,
    night = h < 6 || h > 21,
    old = z === 'FARM' || z === 'OLDTOWN' || z === 'MOUNTAIN',
    taxi = (3 + 11 * dt) * (night ? 2 : 1) * (ex ? 0.4 : 1) * (z === 'FARM' ? 0.1 : 1),
    bus = ex || night ? 0 : c <= R.AVENUE ? 1 : 0,
    tour = z === 'RESORT' || z === 'AIRPORT' || z === 'HERITAGE' ? 1 : 0;
  return {
    car_kei: old ? 18 : ex ? 6 : 12,
    car_compact: 14,
    car_sedan: 14,
    car_wagon: 8,
    car_suv: 9,
    car_minivan: 9,
    car_retro: 1.6 + tour,
    car_sport: 1.2 + dt,
    car_open: 0.4 + tour * 2,
    taxi,
    taxi_sedan: taxi * 0.4,
    van_delivery: 7 + 4 * ind,
    van_passenger: 3,
    truck_kei: old ? 9 : 2.5 * (1 - ex),
    truck_box: (4 + 8 * ind + 3 * ex) * mid,
    truck_fridge: (2 + 3 * ind + ex) * mid,
    truck_flatbed: (0.6 + 4 * ind) * main,
    truck_dump: (0.7 + 4 * ind) * main,
    truck_mixer: (0.6 + 3 * ind) * main,
    truck_wing: (3 * ex + 6 * ind + 0.5) * main,
    truck_crane: 0.6 * ind * main,
    truck_trailer: (3 * ex + 5 * ind) * main,
    truck_container: (2 * ex + 6 * ind) * main,
    truck_tanker: (1.2 * ex + 3 * ind) * main,
    truck_carrier: (0.6 * ex + 0.6 * ind) * main,
    bus_city: 4.2 * bus,
    bus_mini: ex || night ? 0 : c === R.COLLECTOR ? 2.4 : c === R.STREET ? 0.5 : 0,
    bus_double: (z === 'VERTICAL' ? 5 : dt || tour ? 0.8 : 0) * bus,
    bus_coach: ex * 3 + bus * (0.4 + 3 * tour),
    ambulance: 0.25,
    firetruck: 0.12 * main,
    police: 0.5,
    garbage_truck: ex || night || h > 13 ? 0 : 0.8 * (mid || 1),
    motorbike: 2.6,
    scooter: ex ? 0 : 2 + (old || z === 'VERTICAL' ? 4 : 0),
    scooter_delivery: ex || h < 9 ? 0 : 1.2 + dt,
  };
}
const TURN_R = [0, 4.5, 8.5, 11.5]; // smallest turning radius that each weight class uses
const HV = {
  [R.EXPRESSWAY]: 3,
  [R.RAMP]: 3,
  [R.TRUNK]: 3,
  [R.BOULEVARD]: 3,
  [R.AVENUE]: 3,
  [R.INDUSTRIAL]: 3,
  [R.COLLECTOR]: 2,
  [R.MOUNTAIN]: 2,
  [R.STREET]: 1,
  [R.SERVICE]: 1,
}; // heaviest class per road
const TI = Object.fromEntries(TYPES.map((t, i) => [t.id, i]));

// vehicles per kilometre and lane at midday, middle of the scale
const DENS = {
  [R.EXPRESSWAY]: 15,
  [R.RAMP]: 8,
  [R.TRUNK]: 14.5,
  [R.BOULEVARD]: 12.5,
  [R.AVENUE]: 12.5,
  [R.COLLECTOR]: 9,
  [R.STREET]: 5,
  [R.LANE]: 1.5,
  [R.ALLEY]: 0.4,
  [R.MOUNTAIN]: 2.2,
  [R.INDUSTRIAL]: 8,
  [R.SERVICE]: 2,
};
const ZF = {
  CBD: 1.25,
  COMMERCIAL: 1.3,
  MIXED: 1.1,
  RES_HIGH: 0.95,
  RES_MID: 0.9,
  RES_LOW: 0.75,
  DANCHI: 0.75,
  OLDTOWN: 0.8,
  POOR: 0.65,
  INDUSTRIAL: 0.95,
  PORT: 0.9,
  CIVIC: 0.95,
  HILLSIDE: 0.65,
  VERTICAL: 1.2,
  SUBURB: 0.65,
  FARM: 0.4,
  FOREST: 0.35,
  PARK: 0.7,
  AIRPORT: 0.8,
  RESORT: 1,
  TECH: 0.85,
  HERITAGE: 0.7,
  WATERFRONT: 0.95,
};
const HOURS = [
  0.3, 0.2, 0.15, 0.13, 0.18, 0.35, 0.65, 1.0, 1.12, 1.06, 1.0, 0.97, 0.95, 0.97, 1.0, 1.02, 1.07, 1.14, 1.1, 1.0, 0.82,
  0.68, 0.55, 0.42, 0.3,
];
export const hourFactor = (h) => {
  h = ((h % 24) + 24) % 24;
  const i = Math.floor(h);
  return HOURS[i] + (HOURS[i + 1] - HOURS[i]) * (h - i);
};
/** Midday density of a lane in vehicles per metre. */
export const laneDensity = (cls, zone, int) =>
  ((DENS[cls] ?? 2) / 1000) * (cls <= R.RAMP ? 1 : (ZF[zone] ?? 0.7) * (0.65 + 0.6 * int));

export class TrafficSim {
  /** zoneAt(x, z) -> { zone, int }; hidden(x, y, z) -> true when nobody can see a vehicle appear there. */
  constructor(graph, { cap = 2500, radius = 900, seed = 7, zoneAt, hidden, types = TYPES } = {}) {
    this.G = graph;
    graph.onAdd = (l) => this.laneAdded(l);
    graph.onRemove = (l) => this.laneGone(l);
    this.cap = cap;
    this.R = radius;
    this.types = types;
    this.rng = new Rng(seed);
    this.zoneAt = zoneAt || (() => ({ zone: 'MIXED', int: 0.6 }));
    this.hidden = hidden || (() => false);
    const F = (n = cap) => new Float64Array(n),
      I = (n = cap, v = -1) => new Int32Array(n).fill(v);
    this.alive = new Uint8Array(cap);
    this.type = new Uint8Array(cap);
    this.seed = new Uint32Array(cap);
    this.gen = new Uint32Array(cap);
    this.lenA = F();
    this.wid = F();
    this.hgt = F();
    this.amax = F();
    this.fac = F();
    this.big = new Uint8Array(cap);
    this.s = F();
    this.v = F();
    this.acc = F();
    this.seg = I(cap, 0);
    this.lane = new Array(cap).fill(null);
    this.path = new Array(cap * K).fill(null);
    this.pn = new Uint8Array(cap);
    this.h1 = new Array(cap).fill(null);
    this.h2 = new Array(cap).fill(null);
    this.g1 = F();
    this.ver = new Uint32Array(cap);
    this.latG = F();
    this.latL = F();
    this.latR = F();
    this.pull = F();
    this.want = new Int8Array(cap);
    this.blink = new Int8Array(cap);
    this.brake = new Uint8Array(cap);
    this.age = F();
    this.fade = F();
    this.wait = F();
    this.stuck = F();
    this.full = new Int32Array(this.cap || cap).fill(-1e6);
    this.stopAt = F();
    this.dwell = F();
    this.stopped = new Uint8Array(cap);
    this.ahead = I(cap * 2);
    this.behind = I(cap * 2);
    this.gl = new Array(cap).fill(null);
    this.gs = F();
    this.gL = new Array(cap * 3).fill(null);
    this.gS = F(cap * 3);
    this.q1 = F(cap * 3);
    this.q2 = F(cap * 3);
    this.gH = F(cap * 3);
    this.gH0 = F(cap * 3);
    this.gN = I(cap * 3); // grants: connector, position on it, order number (before / after the waiting place), waiting place
    this.pose = F(cap * 12);
    this.free = [];
    let st = 1597;
    while (gcd(st, cap) > 1) st++;
    for (let i = cap - 1; i >= 0; i--) this.free.push((i * st) % cap); // scattered, so that the slots in use are spread evenly over the frames
    this.count = 0;
    this.cursor = 0;
    this.tick = 0;
    this.time = 0;
    this.seqN = 1;
    this.hour = 1;
    this.cx = 0;
    this.cz = 0;
    this.rg = radius;
    this.ring = [];
    this.src = [];
    this.rimT = this.rimN = 0;
    this.rimM = 1;
    this.target = 0;
    this.scale = 1;
    this.t = [0, 0, 0];
    this.log = { spawned: 0, removed: 0, crossed: 0, stuck: 0, changes: 0, merges: 0, hard: 0 };
    this.fast = false;
    this.lead = -1;
    this.leadGap = INF;
    this.mixes = new Map();
    this.stopsAt = new Map();
    this.gatesAt = new Map(); // edge id -> bus stops [{ side, s }], level crossings [{ id, s, r }] (s: metres from the a end along the centre line)
    this.near = [];
    this.nearX = new Float64Array(0);
    this.seen = -1;
    this.seenT = -99;
    this.gateClosed = null;
    this.walkers = null;
    this.distant = null; // optional: (crossing id) -> barriers down?   (node id, arm) -> somebody on the zebra of that arm?
  }
  // ---------------------------------------------------------------- lanes
  laneAdded(l) {
    if (l.conn) {
      l.dens = 0;
      return;
    }
    const z = l.e.st === 'T' && l.cls > R.RAMP ? { zone: 'MIXED', int: 0.6 } : this.zoneAt(l.mx, l.mz),
      k = l.e.dens;
    l.dens = Number.isFinite(k) ? k / 1000 : laneDensity(l.cls, z.zone, z.int) * (l.lw < 2.4 ? 0.6 : 1);
    l.zone = z.zone;
    if (this.stopsAt.size || this.gatesAt.size) this.fixtures(l);
    l.wt = Math.max(1e-4, l.dens * l.v * Math.sqrt(l.n));
  }
  laneGone(l) {
    for (let n = l.first; n >= 0;) {
      const b = this.behind[n];
      if (n < this.cap) this.remove(n);
      else this.dropGhost(n - this.cap);
      n = b;
    }
    if (l.conn)
      for (let q = l.g; q >= 0;) {
        const nx = this.gN[q];
        this.release(q);
        q = nx;
      }
  }
  /** Bus stops and level crossings of a lane, in metres along it. */
  fixtures(l) {
    const S = this.stopsAt.get(l.e.id),
      G = this.gatesAt.get(l.e.id),
      e = l.e;
    l.stops = l.gates = null;
    if (!S && !G) return;
    const T = len3(e.p),
      at = (s) => (l.dir > 0 ? s - (e.ta || 0) : T - s - (e.tb || 0));
    if (S && l.idx === 0) {
      const m = S.filter((q) => q.side > 0 === l.dir > 0)
        .map((q) => at(q.s) + 4)
        .filter((q) => q > 14 && q < l.len - l.stop - 3)
        .sort((a, b) => a - b);
      if (m.length) l.stops = m;
    }
    if (G) {
      const m = G.map((q) => ({ id: q.id, s: at(q.s) - q.r, s1: at(q.s) + q.r })).filter(
        (q) => q.s1 > 0 && q.s < l.len,
      );
      if (m.length) l.gates = m;
    }
  }
  addFixture(map, edge, o) {
    let l = map.get(edge);
    if (!l) map.set(edge, (l = []));
    if (l.some((q) => q.id === o.id && Math.abs(q.s - o.s) < 1)) return;
    l.push(o);
    const E = this.G.edges.get(edge);
    if (E) for (const a of [E.F, E.B]) for (const n of a) this.fixtures(n);
  }
  /** side: 1 on the left of a -> b, -1 on the right. s: metres from the a end. */
  addStop(edge, side, s) {
    this.addFixture(this.stopsAt, edge, { id: side, side, s });
  }
  /** r: distance from the crossing point to the stop line. */
  addGate(edge, id, s, r) {
    this.addFixture(this.gatesAt, edge, { id, s, r });
  }
  /** Distance to a closed level crossing on lane l, or to one that can not be left again because the queue behind it stands still. off: metres from the front bumper to the start of l. */
  gate(i, l, off, lead, gap) {
    let r = INF;
    const v = this.v[i];
    for (let k = 0; k < l.gates.length; k++) {
      const g = l.gates[k],
        e = off + g.s;
      if (e < -0.3 || v * v > 11 * Math.max(0, e) + 1) continue;
      if (
        (this.gateClosed && this.gateClosed(g.id)) ||
        (lead >= 0 && gap > e - 2 && gap < off + g.s1 + this.lenA[i] + 2 && this.v[lead] < 2) ||
        (e < 25 && this.behindFull(i, l, -off, g.s1))
      )
        r = Math.min(r, Math.max(0, e));
      else if (g.s > 0.5 && l.B && l.next.length && l.next[0].conn && l.len - l.stop - g.s1 < this.lenA[i] + 0.5) {
        let go = false;
        for (let q = i * 3; q < i * 3 + 3; q++) if (this.gL[q]?.from === l) go = true;
        if (!go) {
          r = Math.min(r, Math.max(0, e));
          this.far = off + l.len + 6;
        }
      }
    }
    return r;
  } // the last case: no place for this vehicle between the tracks and the next junction, it asks for its way from before the barriers
  /** Distance to a bend of a narrow street that an oncoming vehicle takes first: the one inside it, else the nearer one. off: metres from the front bumper to the start of l. */
  pinch(i, l, off) {
    const v = this.v[i],
      Z = l.pinch;
    let r = INF;
    for (let m = 0; m < Z.length; m++) {
      const z = Z[m],
        e = off + z[0] - 0.5;
      if (e < -0.3 || e > 45) continue;
      const o = z[2],
        ctl = z[5] === 1;
      if (ctl && !this.turn(l, z) && v * v < 9 * Math.max(0, e) + 0.5) {
        r = Math.min(r, Math.max(0, e));
        continue;
      }
      if (!ctl) {
        let full = false;
        for (let n = l.first; n >= 0 && this.sOf(n) > z[0] + 0.5; n = this.behind[n]) {
          const k = n < this.cap ? n : n - this.cap;
          if (k !== i && this.v[k] < 1 && this.sOf(n) - this.lenA[k] < z[1] + this.lenA[i] + 1) full = true;
        }
        if (!full) full = this.packed(i, l, z, Z[m + 1]);
        if (full && v * v < 9 * Math.max(0, e) + 0.5) {
          r = Math.min(r, Math.max(0, e));
          this.full[i] = this.tick;
          continue;
        }
      } // nobody drives into the narrow place who cannot leave it: the others would never get out
      for (let n = o.first; n >= 0; n = this.behind[n]) {
        const k = n < this.cap ? n : n - this.cap,
          t = this.sOf(n);
        if (t - this.lenA[k] > z[4] || (this.tick - this.full[k] < 4 && t <= z[3])) continue;
        const d = z[3] - 0.5 - t;
        if (
          (ctl && d > 0) ||
          d > Math.max(0, e) + 0.01 ||
          (d > 1.5 && this.v[k] < 0.2) ||
          (d > 0 && Math.abs(d - e) <= 0.01 && k > i)
        )
          break;
        if (v * v < 9 * Math.max(0, e) + 0.5) r = Math.min(r, Math.max(0, e));
        break;
      }
    }
    return r;
  }
  /** Would car i at place x of lane l have to stop on the tracks when the queue behind them comes to a stand? Everybody between it and the first one that stands (or the stop line) closes up. */
  behindFull(i, l, x, s1) {
    const f = l.first,
      F = f < this.cap ? f : f - this.cap;
    if (f < 0 || F === i || this.sOf(f) <= x) return false;
    let need = this.lenA[i] + 1.5,
      end = l.B?.conns.length ? l.len - l.stop : INF;
    for (let q = F * 3; q < F * 3 + 3; q++) if (this.gL[q]?.from === l) end = INF; // the first one may go on
    for (let n = l.first, m = 0; n >= 0; n = this.behind[n]) {
      const k = n < this.cap ? n : n - this.cap,
        s = this.sOf(n),
        t = s - this.lenA[k];
      if (k === i || (l === this.lane[i] && s <= this.s[i])) break;
      if (this.v[k] < 1.5 && t > s1 - this.lenA[k]) {
        end = Math.min(end, t - 1.9);
        need = this.lenA[i] + 1.5;
        m = 0;
      } else {
        need += this.lenA[k] + 1.9;
        m++;
      }
    }
    return end - s1 < need;
  }
  /** Is there no room between the narrow place z and the next one (or the junction) for car i and everybody on his way there? Two queues between two narrow places would wait for each other for ever. */
  packed(i, l, z, nx) {
    const end = nx ? nx[0] - 1 : l.len - l.stop,
      L = this.lenA[i];
    if (!l.B?.conns.length && !nx) return false;
    let r = end - z[1] - L - 1;
    if (r < 0) return false; // no room even for one: the older rule (nobody stands there) has to do
    for (let n = l.first; n >= 0; n = this.behind[n]) {
      const s = this.sOf(n);
      if (s <= z[0] + 0.5) break;
      const k = n < this.cap ? n : n - this.cap;
      if (k === i || n >= this.cap || s - this.lenA[k] > end || (!nx && s > z[1] && this.v[k] > 3)) continue;
      r -= this.lenA[k] + 2.1;
      if (r < 0) return true;
    }
    return false;
  }
  /** Road works on a two-way street: guards let one direction through after the other. Is it the turn of lane l? The time between lets the last car leave. */
  turn(l, z) {
    const len = z[1] - z[0],
      g = 13 + len * 0.12,
      c = 2 * g + len * 0.36,
      u = (this.time + (l.e.id % 97)) % c;
    return l.dir > 0 ? u < g : u >= c / 2 && u < c / 2 + g;
  }
  /** Closed stretch of lane l less than d metres ahead of place x, or beside a vehicle of length ln whose front is at x. */
  shutAt(l, x, ln, d) {
    if (l.shut) for (const z of l.shut) if (x - ln < z[1] + 1 && x > z[0] - d) return z;
    return null;
  }
  /** Distance to the place where vehicle i has to wait for a gap because its lane is closed ahead. Near that place it asks the car behind on the next lane to let it in. off: metres from the front bumper to the start of l. */
  closed(i, l, off) {
    const v = this.v[i];
    let r = INF;
    for (const z of l.shut) {
      if (off + z[1] < 0) continue;
      const e = off + z[0] - berth(this.big[i], this.lenA[i]);
      if (e > v * v * 0.2 + 7) break;
      if (l === this.lane[i] && e < 20) {
        const X = this.open(i, l);
        if (X && !(X.reqI >= 0 && X.reqI !== i && this.tick - X.reqT < 3)) {
          X.reqI = i;
          X.reqX = this.mapTo(i, X);
          X.reqT = this.tick;
        }
      }
      const q = off + z[0] - (this.big[i] ? this.lenA[i] * 1.4 : 7) - 0.85;
      r = Math.min(
        r,
        e > 0
          ? e
          : q > 0
            ? Math.min(q, v * v * 0.14) /* up to here it can still slide over */
            : Math.max(0, off + z[0] - 0.6),
      );
      break;
    }
    return r;
  }
  /** The lane beside l on which vehicle i gets past the closed stretch. */
  open(i, l) {
    for (const o of [l.right, l.left]) if (o && !this.shutAt(o, this.mapTo(i, o), this.lenA[i], 60)) return o;
    return null;
  }
  isTaxi(i) {
    return this.type[i] === TI.taxi || this.type[i] === TI.taxi_sedan;
  }
  sOf(n) {
    return n < this.cap ? this.s[n] : this.gs[n - this.cap];
  }
  insert(l, n, s) {
    let a = l.last;
    while (a >= 0 && this.sOf(a) < s) a = this.ahead[a];
    const b = a >= 0 ? this.behind[a] : l.first;
    this.ahead[n] = a;
    this.behind[n] = b;
    if (a >= 0) this.behind[a] = n;
    else l.first = n;
    if (b >= 0) this.ahead[b] = n;
    else l.last = n;
    l.cnt++;
  }
  unlink(l, n) {
    const a = this.ahead[n],
      b = this.behind[n];
    if (a >= 0) this.behind[a] = b;
    else l.first = b;
    if (b >= 0) this.ahead[b] = a;
    else l.last = a;
    this.ahead[n] = this.behind[n] = -1;
    l.cnt--;
  }
  dropGhost(i) {
    const l = this.gl[i];
    if (l) {
      this.unlink(l, i + this.cap);
      this.gl[i] = null;
    }
  }

  // ---------------------------------------------------------------- grants
  slotOf(i, c) {
    for (let q = i * 3; q < i * 3 + 3; q++) if (this.gL[q] === c) return q;
    return -1;
  }
  release(q) {
    const c = this.gL[q];
    if (!c) return;
    let p = -1,
      a = c.g;
    while (a >= 0 && a !== q) {
      p = a;
      a = this.gN[a];
    }
    if (a >= 0) {
      if (p >= 0) this.gN[p] = this.gN[q];
      else c.g = this.gN[q];
    }
    const i = (q / 3) | 0;
    if (this.gS[q] < c.len && c.to) this.settle(c.to, i);
    this.gL[q] = null;
  }
  /** Car i no longer needs the place that was kept for it on lane l. Rounds tiny rests off: they would close short lanes for ever. */
  settle(l, i) {
    const p = l.pend - this.lenA[i] - 2;
    l.pend = p < 0.5 ? 0 : p;
  }
  /** Gives back the right q that has not been used yet, and those for junctions behind it. */
  back(i, q) {
    const s = this.gS[q];
    for (let k = i * 3; k < i * 3 + 3; k++) if (this.gL[k] && this.gS[k] <= s) this.release(k);
  }
  give(i, c, pos, hold) {
    let q = i * 3;
    const e = q + 3;
    while (q < e && this.gL[q]) q++;
    if (q === e) return -1;
    this.gL[q] = c;
    this.gS[q] = pos;
    this.q1[q] = this.q2[q] = this.seqN++;
    this.gH[q] = hold || INF;
    this.gH0[q] = hold || INF;
    this.gN[q] = c.g;
    c.g = q;
    c.to.pend += this.lenA[i] + 2;
    if (c.node.sv === i) c.node.sv = -1;
    return q;
  }
  /** Seconds to cover dist from speed v, accelerating with a up to vm. */
  eta(dist, v, vm, a) {
    if (dist <= 0) return 0;
    if (v >= vm) return dist / Math.max(vm, 0.5);
    const p = Math.sqrt(v * v + 2 * a * dist);
    return p <= vm ? (p - v) / a : (vm - v) / a + (dist - (vm * vm - v * v) / (2 * a)) / vm;
  }
  /** Signal of an arm: seconds until it turns red (> 3 green, 0..3 yellow), 0 or less = red. */
  sig(N, arm) {
    const P = N.plan,
      p = P.phases[P.arm[arm]];
    if (!p) return 99;
    const u = ((((this.time + P.offset) % P.cycle) + P.cycle) % P.cycle) - p.start;
    return u < 0 || u >= p.green + 3 ? 0 : p.green + 3 - u;
  }
  /** Seconds until an arm turns green (0 while it is green or yellow). */
  redLeft(N, arm) {
    const P = N.plan,
      p = P.phases[P.arm[arm]];
    if (!p) return 0;
    const u = (((this.time + P.offset - p.start) % P.cycle) + P.cycle) % P.cycle;
    return u < p.green + 3 ? 0 : P.cycle - u;
  }
  /** Would a car now at gs on connector c meet an earlier grant that is not gone in time? from: only zones after this place. */
  met(i, c, gs, from, to) {
    const v = this.v[i],
      a = this.amax[i],
      L = c.conf;
    for (let m = 0; m < L.length; m++) {
      const f = L[m];
      if (f.sib || f.a1 < from || f.a0 > to) continue;
      for (let q = f.o.g; q >= 0; q = this.gN[q]) {
        const k = (q / 3) | 0;
        if (
          k === i ||
          (f.wide && !this.big[i] && !this.big[k]) ||
          this.gS[q] - this.lenA[k] > (this.big[i] || this.big[k] ? f.b1w : f.b1)
        )
          continue;
        const h = this.gH[q];
        if (h < INF) {
          const N = c.node;
          if (f.b0 > h && N.plan && this.sig(N, f.o.arm) > 0) continue;
          return true;
        }
        if (!this.clears(k, f.o, f.b1)) return true;
        const vk = this.v[k],
          tk = this.eta(f.b1 + this.lenA[k] - this.gS[q], vk, Math.max(f.o.v, 3), 1) + (vk < 0.5 ? 1 : 0.3),
          tm = this.eta(f.a0 - gs, v, Math.max(c.v, 3), a);
        if (tk > tm) return true;
      }
    }
    return false;
  }
  /** Will the tail of car k, which has the right to use connector o, leave the place b1 on it even if he has to stop at the end of the road behind? */
  clears(k, o, b1) {
    const E = o.to;
    if (E.len > 24 || !E.next.length || !E.next[0].conn || o.len - b1 + E.len - E.stop >= this.lenA[k]) return true;
    for (let q = k * 3; q < k * 3 + 3; q++) if (this.gL[q]?.from === E) return true;
    return this.lane[k] !== E && this.lane[k] !== o && this.h1[k] === E;
  }
  /** Is somebody with priority coming who would reach a shared zone before car i has left it? */
  coming(i, c, gs) {
    const v = this.v[i],
      a = this.amax[i],
      L = c.conf,
      N = c.node,
      block = this.wait[i] > 4 && this.stands(i);
    /* i stands in a junction already: who waits at a line lets him go */ for (let m = 0; m < L.length; m++) {
      const f = L[m];
      if (!f.yield || f.a1 < gs || (f.wide && !this.big[i])) continue;
      const o = f.o,
        F = o.from;
      let left = 99;
      if (N.plan && (left = this.sig(N, o.arm)) <= 0) continue;
      const tm = this.eta(f.a1 + this.lenA[i] - gs, v, Math.max(c.v, 3), a) + 0.7,
        hz = F.v * tm + 12;
      for (let n = F.first; n >= 0; n = this.behind[n]) {
        if (n >= this.cap) continue;
        const d = F.len - this.s[n];
        if (d > hz) break;
        if (this.path[n * K + 1] !== o || this.slotOf(n, o) >= 0) continue;
        const vk = this.v[n];
        if (left <= 3 && vk * vk < 6 * Math.max(0.1, d - F.stop)) continue;
        if (block && vk < 0.3 && !this.stands(n)) continue;
        if (this.eta(d + f.b0, vk, F.v, 1.6) < tm) return true;
      }
      if (F.len < hz)
        for (let u = 0; u < F.prev.length; u++) {
          const p = F.prev[u],
            n = p.first;
          if (n < 0 || n >= this.cap || this.path[n * K + 2] !== o) continue;
          if (this.eta(F.len + p.len - this.s[n] + f.b0, this.v[n], F.v, 1.6) < tm) return true;
        }
    }
    return false;
  }
  /** Is there a place for car i behind connector c? A piece of road shorter than the car, with a signal at its end, is entered when that signal is about to let it out, or after a long wait. */
  /** Few metres of road between two junctions: has everybody who is on it, or on his way there, the right to drive on as well? Then the next one may follow at once. */
  passing(E) {
    if (!(E.len < 8) || !E.next.length || !E.next[0].conn) return false;
    const on = (k) => {
      for (let q = k * 3; q < k * 3 + 3; q++) if (this.gL[q]?.from === E && this.gH[q] === INF) return true;
      return false;
    };
    for (let n = E.last; n >= 0; n = this.ahead[n]) if (n >= this.cap || !on(n)) return false;
    for (const p of E.prev)
      if (p.conn) for (let q = p.g; q >= 0; q = this.gN[q]) if (this.gS[q] < p.len && !on((q / 3) | 0)) return false;
    return true;
  }
  room(i, c) {
    if ((c.to.last >= 0 || c.to.pend > 0) && this.passing(c.to)) return true;
    const L = this.lenA[i],
      left = (t, at) => {
        const k = t < this.cap ? t : t - this.cap;
        let run = this.v[k] > 1.5 ? this.v[k] * 1.6 : 0;
        const f = run ? this.ahead[t] : -1;
        if (f >= 0) {
          const m = f < this.cap ? f : f - this.cap;
          run = Math.min(run, Math.max(0, this.sOf(f) - this.lenA[m] - (at - off) - 1.9 + this.v[m] * 1.2));
        }
        /* and not beyond the one before him */ if (run && E.next.length && E.next[0].conn && at < off + E.len) {
          let go = false;
          for (let q = k * 3; q < k * 3 + 3; q++) if (this.gL[q]?.from === E) go = true;
          if (!go) run = Math.min(run, Math.max(0, off + E.len - E.stop - at));
        }
        if (run && E.pinch) {
          const z = off + E.pinch[0][0] - 1 - at;
          if (z > -1) run = Math.min(run, Math.max(0, z));
        }
        /* he may have to wait in front of the narrow place */ return (
          at + run - this.lenA[k] - c.to.pend > L + 2.6
        ); /* his tail has to leave the junction completely, paths there reach 0.5 m into this road */
      };
    let E = c.to,
      off = 0;
    if (E.pinch) {
      const z = E.pinch[0];
      if (z[2].cnt > 0 && z[0] < 70) {
        let q = E.pend + L + 1.2;
        for (let n = E.last; n >= 0 && this.sOf(n) < z[0]; n = this.ahead[n])
          q += this.lenA[n < this.cap ? n : n - this.cap] + 2.1;
        if (q > z[0]) return false;
      }
    } /* before a narrow place there must be room for him even when nobody goes on */ // somebody who rolls makes room, but not beyond his stop line unless he may go on
    for (; ; off += E.len, E = E.next[0]) {
      if (E.last >= 0) return left(E.last, off + this.sOf(E.last));
      if (off + E.len > L + 6 || !E.next.length || E.next[0].conn) break;
    } // a short piece before a plain joint: look at the road behind it as well
    const o = E.out;
    if (o >= 0 && this.alive[o] && this.h1[o] === E && this.s[o] < this.lenA[o] && !left(o, off + E.len + this.s[o]))
      return false; // tail of somebody who is just leaving
    if (c.to.pend > 0) return off + E.len - c.to.pend > L + 2.6;
    if (off + E.len - E.stop > L + 0.6 || !E.B?.plan || this.wait[i] > 20) return true;
    return this.sig(E.B, E.arm) > 3 || this.redLeft(E.B, E.arm) < 5;
  }
  /** May somebody step on the zebra of an arm? Not in front of a vehicle that is too close to stop; without signals nor when one has been waiting there for long. */
  zebraClear(node, arm) {
    const N = this.G.nodes.get(node);
    if (!N) return true;
    const z = this.G.zebra(N, arm);
    for (let m = 0; m < N.conns.length; m++) {
      const c = N.conns[m];
      if (N.plan) {
        if (c.outArm === arm)
          for (let q = c.g; q >= 0; q = this.gN[q]) {
            const k = (q / 3) | 0,
              v = this.v[k],
              e = c.len - z - this.gS[q];
            if (e > -z - this.lenA[k] && (v > 1 ? e < 1.5 + (v * v) / 8 : this.stuck[k] > 5 && e < 9)) return false;
          }
        continue;
      } // people have green: only a car that is turning in just now matters, or one that has been waiting for them in the middle of the junction: every few seconds they let one go
      if (c.arm === arm) {
        const l = c.from,
          n = l.first;
        if (n >= 0) {
          const k = n < this.cap ? n : n - this.cap,
            v = this.v[k],
            d = l.len - this.sOf(n);
          if (v > 0.5 ? d < l.stop + 2 + v * v * 0.2 + v * 0.8 : this.wait[k] > 9 && d < l.stop + 4) return false;
        }
      }
      if (c.arm === arm || c.outArm === arm)
        for (let q = c.g; q >= 0; q = this.gN[q]) {
          const k = (q / 3) | 0,
            v = this.v[k],
            gs = this.gS[q];
          if (c.arm === arm ? gs - this.lenA[k] < z : c.len - z - gs < 3 + v * v * 0.2 + v * 0.8 || this.stuck[k] > 5)
            return false;
        }
    }
    return true;
  }
  /** Does a vehicle come towards the place at share u (from the a end) of an edge within about two seconds, or pass it just now? */
  passes(edge, u) {
    const E = this.G.edges.get(edge);
    if (!E) return false;
    for (const A of [E.F, E.B])
      for (const l of A) {
        const x = (l.dir > 0 ? u : 1 - u) * l.len;
        for (let n = l.first; n >= 0; n = this.behind[n]) {
          const k = n < this.cap ? n : n - this.cap,
            d = x - this.sOf(n),
            v = this.v[k];
          if (v > 0.3 && d > -this.lenA[k] - 0.5 && d < 3 + v * 2.2) return true;
        }
      }
    return false;
  }
  /** Does the tail of car i stand in a junction? */
  stands(i) {
    const l = this.lane[i];
    if (!l) return false;
    /* has just left the simulation */ return l.conn || (this.s[i] < this.lenA[i] && !!l.A && l.A.conns.length > 0);
  }
  /** Must car i let the one go first that is served at N? Not when it blocks a junction itself and the other one does not. */
  yields1st(i, N) {
    return !this.stands(i) || this.stands(N.sv);
  }
  /** Connector of the car that is served first at node N, null when it has gone, has chosen another way or had its time. */
  served(N) {
    const k = N.sv;
    if (this.alive[k] && this.tick - N.svT < (N.plan ? (N.plan.cycle + 30) / DT : 80))
      for (let j = 1; j < 5; j++) {
        const q = this.path[k * K + j];
        if (q?.conn && q.node === N) return q;
      }
    N.sv = -1;
    return null;
  }
  /** Car i has not come away during a whole cycle: it is served first at the signals before it, and at the next ones when there is no place to wait in between. */
  serve(i, Q) {
    if (Q.to.len < 8) return this.both(i, Q);
    let c = Q;
    for (let j = 1; c?.conn && j < 5; j += 2) {
      const N = c.node;
      if (!N.plan && !(this.sig(Q.node, Q.arm) > 3)) return;
      /* without signals there: only while we have green here */ if (N.sv >= 0 && N.sv !== i && this.served(N)) return;
      if (N.sv !== i) {
        if (N.svLast === i && this.tick - N.svT < 250) return;
        N.sv = N.svLast = i;
        N.svT = this.tick;
      }
      if (this.fits(i, c.to)) return;
      c = this.path[i * K + j + 2];
    }
  }
  /** The road behind connector Q is too short to wait on: car i is served first at the junction behind it as well. */
  both(i, Q) {
    const N = Q.node,
      my = (M) => M.sv < 0 || M.sv === i || !this.served(M);
    if (N.plan && !(this.sig(N, Q.arm) > 3)) return;
    let c = null;
    for (let j = 1; j < 5; j++) {
      const p = this.path[i * K + j];
      if (p?.conn && p.from === Q.to) c = p;
    }
    const M = c?.node;
    if (!M || (M.plan && !(this.sig(M, c.arm) > 5)) || !my(N) || !my(M)) return;
    for (const X of [N, M]) {
      if (X.sv === i) continue;
      X.sv = X.svLast = i;
      X.svT = this.tick;
    } // both or none: two cars that are each served at one end would wait for each other
  }
  /** Has waited at the line for a gap during the whole green: may still go in the yellow, when the opposite traffic stops. */
  late(i, dL, left) {
    return left > 1.6 && dL < 0.4 && this.wait[i] > 12;
  }
  /** Our way is c, the short lane l, nx. Somebody too long for the other side of that road stands there, or is about to, without the right to drive on: when his
   *  tail lies in our way and ours would lie in his, both would wait for ever. nx null: not known yet. */
  corked(c, l, nx) {
    const E = this.G.edges.get(l.e.id);
    if (!E) return false;
    const cross = (a, b) => {
      if (!a || !b) return true;
      const F = a.conf;
      for (let m = 0; m < F.length; m++) if (F[m].o === b && !F[m].sib) return true;
      return false;
    };
    const bad = (k, o, p) => {
      if (this.fits(k, o)) return false;
      for (let q = k * 3; q < k * 3 + 3; q++) if (this.gL[q] && this.gL[q].from === o) return false;
      let w = null;
      for (let j = 0; j < 4; j++) if (this.path[k * K + j] === o) w = this.path[k * K + j + 1];
      return cross(c, w) && cross(nx, p);
    };
    for (const o of l.dir > 0 ? E.B : E.F) {
      for (let n = o.last; n >= 0; n = this.ahead[n]) if (n < this.cap && bad(n, o, this.h1[n])) return true;
      for (const p of o.prev)
        if (p.conn)
          for (let q = p.g; q >= 0; q = this.gN[q]) if (this.gS[q] <= p.len && bad((q / 3) | 0, o, p)) return true;
    }
    return false;
  }
  /** Can car i wait on lane l without its tail in the junction behind it? */
  fits(i, l) {
    return l.len - l.stop > this.lenA[i] + 0.6;
  }
  /** Asks for the right to use connector c. dC metres to its start, dL to the stop line. far: number of junctions before c. */
  ask(i, c, dC, dL, far = 0) {
    const N = c.node,
      v = this.v[i],
      from = c.from;
    let hold = 0;
    if (N.sv >= 0 && N.sv !== i && N.plan && dL > (v * v) / 6 && this.yields1st(i, N)) {
      const w = this.served(N);
      if (w && (inner(w.from) || this.sig(N, w.arm) > 0) && (c.to === w.to || this.room(N.sv, w)))
        for (let m = 0; m < c.conf.length; m++) if (c.conf[m].o === w && !c.conf[m].sib) return false;
    } // somebody has missed a whole cycle: the others leave him a gap
    if (N.plan) {
      const left = inner(from) ? 99 : this.sig(N, c.arm);
      if (left <= 0 || (far && left < 3 + this.eta(dC, v, Math.max(c.v, 3), this.amax[i]))) return false;
      if (left <= 3 && dL > 0 && (v * v < 6.4 * dL || dL > v * left) && !this.late(i, dL, left)) return false;
    } else {
      if (this.walkers && dL > (v * v) / 9 && this.walkers(N.id, c.arm)) return false;
      if (from.role === 2 && this.wait[i] < 0.6) return false;
      if (N.sv >= 0 && N.sv !== i && dL > (v * v) / 6) {
        const w = this.served(N);
        if (!w || (this.wait[N.sv] < 40 && !this.room(N.sv, w))) N.sv = -1;
        else if (this.yields1st(i, N) && (c.to === w.to || this.room(N.sv, w))) {
          for (let m = 0; m < c.conf.length; m++) if (c.conf[m].o === w && !c.conf[m].sib) return false;
        }
      }
    }
    let mid = c.hold;
    for (let q = c.g; q >= 0; q = this.gN[q])
      if (this.gH[q] < INF) {
        mid = Math.min(mid, this.gH[q] - this.lenA[(q / 3) | 0] - 2.4);
        return false;
      } // somebody waits in the middle, on this path or on one beside it: stay behind the line, or close up to him where there is room for two
    for (let m = 0; m < c.conf.length; m++) {
      const f = c.conf[m];
      if (f.sib)
        for (let q = f.o.g; q >= 0; q = this.gN[q])
          if (this.gH[q] < INF && this.gS[q] - this.lenA[(q / 3) | 0] < f.b1) return false;
    }
    const G = c.to.gates;
    if (G && this.gateClosed)
      for (let m = 0; m < G.length; m++) if (G[m].s < this.lenA[i] + 2 && this.gateClosed(G[m].id)) return false; // no place to wait between the junction and the barriers
    if (!this.room(i, c)) return false;
    {
      const Z = c.to.pinch;
      if (Z && Z[0][0] < this.lenA[i] + 2.5 && this.pinch(i, c.to, dC + c.len) < INF) return false;
    }
    /* a narrow place right behind the junction: only when nobody comes out of it, or he waits with his tail in the junction */ if (
      this.met(i, c, -dC, -1, INF)
    )
      return false;
    if (N.sv !== i && this.coming(i, c, -dC)) {
      if (!(c.hold > 0) || far) return false;
      hold = mid;
    } else if (mid < c.hold) hold = mid;
    const E = c.to;
    if (E.tight || !this.fits(i, E)) {
      // no place to wait between this junction and the next one: through both at once. After a long wait the tail may stay in the first one
      this.extend(i, dC + c.len + E.len + 4);
      const b = i * K;
      let k = 1;
      while (k < this.pn[i] && this.path[b + k] !== c) k++;
      const nx = k + 2 < this.pn[i] ? this.path[b + k + 2] : null;
      if (nx?.conn && this.slotOf(i, nx) < 0) {
        let q = 0;
        for (let m = i * 3; m < i * 3 + 3; m++) if (!this.gL[m]) q++;
        const d = dC + c.len + E.len;
        if (
          (E.tight && (E.last >= 0 || E.pend > 0) && !this.passing(E)) ||
          q - far < 2 ||
          this.corked(c, E, nx) ||
          !this.ask(i, nx, d, d - E.stop, far + 1)
        ) {
          if (E.tight || E.len < 8 || this.wait[i] < 20 || this.corked(c, E, nx)) return false;
        } /* on a few metres between two junctions nobody stops at all: his body would block both */
      }
    }
    return this.give(i, c, -dC, hold) >= 0;
  }

  // ---------------------------------------------------------------- routes
  weight(i, l, q) {
    const t = q.conn ? q.to : q;
    let w = t.wt;
    if (q.conn) {
      w *= q.turn === TURN.S ? (q.shared ? 1.5 : 2.6) : q.turn === TURN.U ? 1e-6 : q.turn === TURN.R ? 0.4 : 1;
    } else if (t.cls !== l.cls) w *= 0.3;
    if (t.dead) w *= 0.004;
    if (t.shut) w *= 0.08;
    if (t.pinch) w *= 0.3;
    /* road works on that lane; streets with a place for one car only are avoided */ if (t.cnt * 7.5 > t.len * 0.7)
      w *= 0.1;
    /* full of cars: go another way */ const b = this.big[i];
    if (b && (t.hv < b || (q.conn && q.minR < TURN_R[b]))) w *= 1e-7;
    else if (b && q.conn && t.B && t.B.conns.length && !this.fits(i, t)) w *= 0.08;
    /* too short to wait on */ return w;
  }
  extend(i, look) {
    const b = i * K;
    let n = this.pn[i],
      d = -this.s[i];
    for (let j = 0; j < n; j++) d += this.path[b + j].len;
    while (n < K && d < look) {
      const l = this.path[b + n - 1],
        N = l.next,
        m = N.length;
      if (!m) break;
      let q = N[0];
      if (m > 1) {
        let t = 0;
        for (let k = 0; k < m; k++) t += this.weight(i, l, N[k]);
        let r = this.rng.next() * t;
        for (let k = 0; k < m; k++) {
          r -= this.weight(i, l, N[k]);
          if (r < 0) {
            q = N[k];
            break;
          }
        }
      }
      this.path[b + n++] = q;
      d += q.len;
    }
    this.pn[i] = n;
  }
  /** Has waited very long for a gap or for room on the road he wants: takes another way, straight on if he can. */
  giveUp(i, L, Q) {
    const b = i * K,
      E = Q.to;
    if (E.len < 8 && E.next.length > 1) {
      const c = this.pn[i] > 3 ? this.path[b + 3] : null;
      let o = null;
      for (const p of E.next)
        if (
          p !== c &&
          p.conn &&
          p.turn !== TURN.U &&
          p.to.hv >= this.big[i] &&
          !p.to.dead &&
          (!o || p.turn === TURN.S) &&
          this.room(i, p)
        )
          o = p;
      if (o) {
        this.path[b + 1] = Q;
        this.path[b + 2] = E;
        this.path[b + 3] = o;
        for (let j = 4; j < K; j++) this.path[b + j] = null;
        this.pn[i] = 4;
        this.wait[i] = 10;
        return;
      }
    } // two junctions close together: another way at the second one
    let q = null;
    for (let k = 0; k < L.next.length; k++) {
      const o = L.next[k];
      if (
        o === Q ||
        o.turn === TURN.U ||
        o.to.hv < this.big[i] ||
        o.to.dead ||
        o.minR < TURN_R[this.big[i]] ||
        !this.room(i, o)
      )
        continue;
      if (!q || o.turn === TURN.S) q = o;
    }
    this.wait[i] = 20;
    if (!q) return;
    this.path[b + 1] = q;
    for (let j = 2; j < K; j++) this.path[b + j] = null;
    this.pn[i] = 2;
  }
  setPath(i, l) {
    const b = i * K;
    for (let j = 1; j < K; j++) this.path[b + j] = null;
    this.path[b] = l;
    this.pn[i] = 1;
    this.ver[i] = this.G.version;
  }
  /** After tiles were removed: forget planned lanes that no longer exist or are no longer connected. */
  repath(i) {
    const b = i * K;
    this.ver[i] = this.G.version;
    for (let j = 1; j < this.pn[i]; j++) {
      const q = this.path[b + j];
      if (q.gone || this.path[b + j - 1].next.indexOf(q) < 0) {
        for (let m = j; m < K; m++) this.path[b + m] = null;
        this.pn[i] = j;
        break;
      }
    }
  }
  /** On entering a lane: which lane does the next turn need, is there a stop on the way. */
  enter(i, l) {
    this.want[i] = -1;
    this.stopAt[i] = -1;
    if (l.conn) return;
    const t = this.types[this.type[i]];
    if (t.bus && l.idx === 0 && l.stops)
      for (let k = 0; k < l.stops.length; k++)
        if (l.stops[k] > this.s[i] + 12) {
          this.stopAt[i] = l.stops[k];
          break;
        }
    if (
      this.isTaxi(i) &&
      l.idx === 0 &&
      l.n > 1 &&
      l.cls <= R.AVENUE &&
      l.cls > R.RAMP &&
      l.len > 70 &&
      this.rng.chance(
        l.zone === 'CBD' || l.zone === 'COMMERCIAL' || l.zone === 'VERTICAL' || l.zone === 'RESORT' ? 0.12 : 0.04,
      )
    )
      this.stopAt[i] = this.rng.f(30, l.len - 32);
    if (l.shut && this.stopAt[i] >= 0 && l.shut.some((z) => this.stopAt[i] > z[0] - 30 && this.stopAt[i] < z[1] + 22))
      this.stopAt[i] = -1;
    if (l.n < 2 || !l.B || l.len < 45) return;
    let best = l,
      r = -1; // own lane counts three times
    for (let p = 0; p < 2; p++) {
      let t2 = 0;
      for (let o = first(l); o; o = o.right) {
        let w = 0;
        for (let k = 0; k < o.next.length; k++) w += this.weight(i, o, o.next[k]);
        if (o.hv < this.big[i]) w = 0;
        if (o === l) w *= 3;
        else w *= 0.5 / Math.abs(o.idx - l.idx);
        if (p === 0) t2 += w;
        else {
          r -= w;
          if (r < 0) {
            best = o;
            break;
          }
        }
      }
      if (p === 0) r = this.rng.next() * t2;
    }
    if (best !== l) this.want[i] = best.idx;
  }

  // ---------------------------------------------------------------- lane changes and merging
  mapTo(i, X) {
    const L = this.lane[i],
      s = this.s[i];
    if (X.np !== L.np) return (s / L.len) * X.len;
    const k = this.seg[i],
      d = L.S[k + 1] - L.S[k] || 1;
    return X.S[k] + ((s - L.S[k]) / d) * (X.S[k + 1] - X.S[k]);
  }
  /** Place on lane X exactly beside the front of car i, x: nearly there. */
  square(i, X, x) {
    this.point(i, 0);
    const px = this.t[0],
      pz = this.t[2];
    for (let m = 0; m < 2; m++) {
      this.spot(X, x);
      const k = this.sg * 3,
        P = X.P,
        d = Math.hypot(P[k + 3] - P[k], P[k + 5] - P[k + 2]) || 1,
        e = ((px - this.t[0]) * (P[k + 3] - P[k]) + (pz - this.t[2]) * (P[k + 5] - P[k + 2])) / d;
      if (Math.abs(e) > 2) return x;
      x = clamp(x + e, 0.1, X.len - 0.1);
    }
    return x;
  }
  /** Free metres ahead of place x on lane l: list, tails that stick out over the end, the plain lane after it. Leaves the car in this.nk. */
  free1(l, x) {
    let n = l.last,
      g = INF;
    this.nk = -1;
    while (n >= 0 && this.sOf(n) < x) n = this.ahead[n];
    if (n >= 0) {
      const k = n < this.cap ? n : n - this.cap;
      this.nk = k;
      return this.sOf(n) - this.lenA[k] - x;
    }
    const o = l.out;
    if (o >= 0 && this.alive[o]) {
      const r =
        this.h1[o] === l
          ? this.s[o] - this.lenA[o]
          : this.h2[o] === l && this.h1[o]
            ? this.s[o] + this.h1[o].len - this.lenA[o]
            : 0;
      if (r < 0) {
        g = l.len - x + r;
        this.nk = o;
      }
    }
    const Q = l.next.length && !l.next[0].conn ? l.next[0] : null;
    if (Q && Q.last >= 0) {
      const k = Q.last < this.cap ? Q.last : Q.last - this.cap,
        h = l.len - x + this.sOf(Q.last) - this.lenA[k];
      if (h < g) {
        g = h;
        this.nk = k;
      }
    }
    return g;
  }
  /** Room for car i at position x of lane X, with safe distances to the cars before and behind it. */
  gapOk(i, X, x, soft) {
    const v = this.v[i],
      ln = this.lenA[i];
    const g = this.free1(X, x);
    let k = this.nk;
    if (k === i) return false;
    let b = X.first;
    while (b >= 0 && this.sOf(b) >= x) b = this.behind[b];
    if (g < INF) {
      const u = this.v[k];
      if (g < 2 + (soft ? 0.25 : 0.55) * v + Math.max(0, (v * v - u * u) / 5)) return false;
    }
    let d = x - ln;
    if (b >= 0) {
      k = b < this.cap ? b : b - this.cap;
      if (k === i) return false;
      return this.behindOk(k, d - this.sOf(b), v, soft);
    }
    for (let u = 0; u < X.prev.length; u++) {
      let p = X.prev[u],
        e = d;
      for (let h = 0; h < 4 && p; h++) {
        if (p.first >= 0) {
          k = p.first < this.cap ? p.first : p.first - this.cap;
          if (
            k !== i &&
            (p.conn || this.path[k * K + 1] === (h ? undefined : X) || h) &&
            !this.behindOk(k, e + p.len - this.sOf(p.first), v, soft)
          )
            return false;
          break;
        }
        e += p.len;
        p = e < 110 ? p.prev.find(plain) : null;
      }
    }
    return true;
  }
  behindOk(k, g, v, soft) {
    const u = this.v[k];
    return g > (soft ? 0.7 : 1.6) + (soft ? 0.4 : 0.75) * u + Math.max(0, (u * u - v * v) / (soft ? 6 : 4.4));
  }
  change(i, X, x, lat, L) {
    const l = this.lane[i],
      c = this.cap;
    this.dropGhost(i);
    this.unlink(l, i);
    this.gl[i] = l;
    this.gs[i] = this.s[i];
    this.insert(l, i + c, this.s[i]);
    this.insert(X, i, x);
    this.lane[i] = X;
    this.s[i] = x;
    let k = 0;
    while (k < X.np - 2 && X.S[k + 1] < x) k++;
    this.seg[i] = k;
    this.latG[i] = lat;
    this.latL[i] = this.latR[i] = L;
    this.g1[i] += lat;
    this.setPath(i, X);
    if (x < this.lenA[i]) {
      const p = X.prev.filter(plain),
        q = p.find((o) => o.e.cls === X.e.cls) || p[0] || null;
      this.h1[i] = q;
      this.h2[i] = q ? q.prev.find(plain) || null : null;
      this.g1[i] = q ? q.gap[q.next.indexOf(X)] || 0 : 0;
    }
    /* the tail follows on the road behind the new lane */ this.want[i] = this.want[i] === X.idx ? -1 : this.want[i];
    this.stopAt[i] = -1;
    this.log.changes++;
  }
  /** Wants another lane? Changes when there is room. Long vehicles need the whole slide before they reach the car ahead. */
  consider(i, L, v0) {
    const s = this.s[i],
      v = this.v[i],
      ln = this.lenA[i],
      Z = this.shutAt(L, s, 0, 150),
      end = L.len - s - (L.B && L.B.conns.length ? L.stop + 2 : 0);
    if (s < ln + 2 || (this.big[i] === 3 && L.cls > R.RAMP && this.want[i] < 0 && !Z)) return;
    const hv = this.big[i],
      least = hv ? ln * 1.4 : 7,
      room = Z ? Z[0] - s - 0.8 : INF,
      sh = Math.min(room, Math.max(least, Math.min(clamp(v * 2.7, 9, 75), Math.max(7, this.leadGap / 0.68))));
    if (room < least) return; // the slide has to end before the closed piece
    if (
      end < sh + (hv > 1 ? ln * 0.6 : 0) ||
      (this.lead >= 0 && this.leadGap < sh * (hv ? 1 : this.wid[this.lead] > 2.1 || this.v[this.lead] < 1 ? 0.8 : 0.62))
    )
      return;
    for (let q = i * 3; q < i * 3 + 3; q++) if (this.gL[q] && this.gS[q] < 0) return;
    let X = null,
      must = false;
    const w = this.want[i];
    if (Z) {
      X = this.open(i, L);
      must = true;
    } else if (w >= 0 && w !== L.idx) {
      X = w < L.idx ? L.left : L.right;
      must = true;
    } else if (
      this.lead >= 0 &&
      this.leadGap < 10 + v * 2.2 &&
      this.v[this.lead] < v0 * 0.72 &&
      (this.dwell[this.lead] > 0 || !L.B || !L.B.plan || end > 70)
    ) {
      let bg = Math.max(this.leadGap * 1.4, 12) + 8;
      for (const o of [L.left, L.right]) {
        if (!o) continue;
        const x = this.mapTo(i, o);
        let n = o.last;
        while (n >= 0 && this.sOf(n) < x) n = this.ahead[n];
        const g = n >= 0 ? this.sOf(n) - x : o.len - x + 40;
        if (g > bg) {
          bg = g;
          X = o;
        }
      }
    } else if (L.right && L.reqI >= 0 && this.tick - L.reqT < 10 && s < L.reqX && L.reqX - s < 90) X = L.right;
    else if (L.left && L.cls === R.EXPRESSWAY && ((this.tick + i) % 32 === 0 || (this.big[i] > 1 && L.idx > 0))) {
      const o = L.left,
        x = this.mapTo(i, o);
      let n = o.last;
      while (n >= 0 && this.sOf(n) < x) n = this.ahead[n];
      if (n < 0 || this.sOf(n) - x > 35 + v * 2) X = o;
    }
    if (
      !X ||
      X.gone ||
      X.merge ||
      (X.hv < this.big[i] && !Z) /* past a closed piece a lorry may use any lane */ ||
      (X.dead && !L.dead && !Z)
    )
      return;
    const x = this.square(i, X, this.mapTo(i, X));
    if (!Z && this.shutAt(X, x, ln, 110)) return;
    if (this.gapOk(i, X, x, must && (Z ? Z[0] - s < 70 : end < 60))) {
      this.change(i, X, x, (X.idx - L.idx) * L.lw, sh);
      if (X.hv < this.big[i]) this.want[i] = L.idx; /* and back again behind it */
    }
  }
  /** Ramp or ending lane: join the lane beside it, at the same distance from the end. Without a gap the request (reqI, reqX) asks the car behind to let us in. */
  merge(i, L, left) {
    let X = L.merge,
      back = left;
    const s = this.s[i];
    if (s < Math.min(this.lenA[i] + 1, L.len * 0.4)) return false;
    while (X && X.len < back + this.lenA[i] * 0.5) {
      const p = X.prev.find(plain);
      if (!p) break;
      back -= X.len;
      X = p;
    }
    let x = X.len - back;
    if (x < 1) return false;
    this.point(i, 0);
    const [mx, , mz] = this.t;
    for (let m = 0; ; m++) {
      this.spot(X, x);
      const hx = X.T[this.sg * 2],
        hz = X.T[this.sg * 2 + 1],
        dx = mx - this.t[0],
        dz = mz - this.t[2],
        e = dx * hx + dz * hz;
      if (Math.abs(e) < 0.3) {
        if (Math.abs(dx * hz - dz * hx) > 9) return false;
        break;
      }
      if (m > 7) return false;
      x += e;
      if (x < 0.1) {
        const l = X.prev.filter(plain),
          p = l.find((o) => o.e.cls === X.e.cls) || l[0];
        if (p) {
          X = p;
          x += p.len;
        }
        x = clamp(x, 0.1, X.len - 0.1);
      } else if (x > X.len - 0.1) {
        const q = X.next.find(plain);
        if (q) {
          x -= X.len;
          X = q;
        }
        x = clamp(x, 0.1, X.len - 0.1);
      }
    } // straight beside us, whatever the lengths of the two lanes are
    if (!this.gapOk(i, X, x, left < 45 || this.wait[i] > 4)) {
      X.reqI = i;
      X.reqX = x;
      X.reqT = this.tick;
      return false;
    }
    this.point(i, 0);
    const px = this.t[0],
      pz = this.t[2];
    let k = 0;
    while (k < X.np - 2 && X.S[k + 1] < x) k++;
    const P = X.P,
      a = k * 3,
      d = X.S[k + 1] - X.S[k] || 1,
      f = (x - X.S[k]) / d,
      hx = (P[a + 3] - P[a]) / d,
      hz = (P[a + 5] - P[a + 2]) / d,
      qx = P[a] + (P[a + 3] - P[a]) * f,
      qz = P[a + 2] + (P[a + 5] - P[a + 2]) * f;
    this.change(
      i,
      X,
      x,
      (px - qx) * hz - (pz - qz) * hx,
      clamp(this.v[i] * 3.2, Math.max(14, this.lenA[i] * 1.2), Math.max(16, left - 1)),
    );
    this.log.merges++;
    return true;
  }

  // ---------------------------------------------------------------- one vehicle, one step
  /** Speed that still allows for the bends of a lane which starts off metres ahead. */
  bend(Z, off, v0, fac) {
    for (let k = 0; k < Z.length; k += 3) {
      if (off + Z[k + 1] < 0) continue;
      const u = Z[k + 2] * fac,
        d = off + Z[k];
      if (u < v0) v0 = Math.min(v0, d > 0 ? Math.sqrt(u * u + 3 * d) : u);
    }
    return v0;
  }
  /** Car k left lane p for another one than Q (next on our way) and its tail is still in the way: distance of the tail beyond the end of p. */
  tail(p, Q) {
    const k = p.out;
    if (k < 0 || !this.alive[k]) return INF;
    const l = this.lane[k];
    let r;
    if (this.h1[k] === p) r = this.s[k] - this.lenA[k];
    else if (this.h2[k] === p && this.h1[k]) r = this.s[k] + this.h1[k].len - this.lenA[k];
    else return INF;
    if (!Q || l === Q || this.h1[k] === Q) return r < 0 ? r : INF;
    let sep = 0;
    const c = this.h1[k] === p ? l : this.h1[k];
    if (Q.conn && c.conn) {
      sep = 1.5;
      for (let m = 0; m < Q.conf.length; m++) if (Q.conf[m].o === c) sep = Q.conf[m].b1;
    }
    return r < sep ? r : INF;
  }
  update(i) {
    let L = this.lane[i];
    if (this.ver[i] !== this.G.version) this.repath(i);
    const b = i * K,
      path = this.path,
      ln = this.lenA[i],
      a = this.amax[i],
      fac = this.fac[i];
    let s = this.s[i],
      v = this.v[i];
    const look = v * v * 0.36 + v * 1.6 + 16;
    this.extend(i, L.gates && L.len - s >= look && L.len - s < 60 ? L.len - s + 0.1 : look); // from the barriers on the way beyond the next junction has to be known
    let v0 = (s < L.vs || s > L.ve ? L.vHi : L.v) * fac,
      gap = INF,
      vl = 0,
      lead = -1,
      obst = INF,
      waits = false;
    const n0 = this.ahead[i];
    if (n0 >= 0) {
      lead = n0 < this.cap ? n0 : n0 - this.cap;
      gap = this.sOf(n0) - this.lenA[lead] - s;
      vl = this.v[lead];
    }
    if (L.slow) v0 = this.bend(L.slow, -s, v0, fac);
    if (v > L.v * fac && L.vs > s) v0 = Math.min(v0, Math.sqrt((L.v * fac) ** 2 + 3 * (L.vs - s)));
    if (L.conn)
      for (let m = 0; m < L.conf.length; m++) {
        const f = L.conf[m];
        if (!f.sib || s > f.a1) continue;
        const o = f.o;
        let t = o.last;
        while (t >= 0 && this.sOf(t) <= s) t = this.ahead[t];
        let k = -1,
          r = 0;
        if (t >= 0) {
          k = t;
          r = this.s[t] - this.lenA[t];
        } else if (o.out >= 0 && this.alive[o.out] && this.h1[o.out] === o) {
          k = o.out;
          r = this.s[k] + o.len - this.lenA[k];
        }
        if (k >= 0 && k !== i && r < f.b1 && r - s < gap) {
          gap = r - s;
          lead = k;
          vl = this.v[k];
        }
      }
    let ga = INF,
      va = 0;
    if (this.gl[i]) {
      const n = this.ahead[i + this.cap];
      if (n >= 0) {
        const k = n < this.cap ? n : n - this.cap,
          G = Math.abs(this.latG[i]),
          off = G - G * ease(this.latR[i] / this.latL[i]);
        if (off < (this.wid[i] + this.wid[k]) / 2 + (this.stuck[i] > 4 ? 0.25 : 0.35)) {
          ga = this.sOf(n) - this.lenA[k] - this.gs[i];
          va = this.v[k];
        }
      }
    } // still beside the old lane
    this.far = 0;
    if (L.gates) obst = Math.min(obst, this.gate(i, L, -s, lead, gap));
    if (L.pinch) obst = Math.min(obst, this.pinch(i, L, -s));
    if (L.shut) obst = Math.min(obst, this.closed(i, L, -s));
    let d = L.len - s;
    this.blink[i] = L.conn ? (L.turn === TURN.L ? 1 : L.turn >= TURN.R ? 2 : 0) : 0;
    const n = this.pn[i];
    for (let j = 1; ; j++) {
      const p = path[b + j - 1],
        Q = j < n ? path[b + j] : null;
      if (lead < 0) {
        const r = this.tail(p, Q);
        if (r < INF) {
          gap = d + r;
          lead = p.out;
          vl = this.v[lead];
        }
      }
      if (!Q) {
        if (d < look && !p.next.length && !p.sink && !p.merge && p.B) obst = Math.min(obst, d - 0.5);
        break;
      }
      if (lead >= 0 && d > gap + 1 && !Q.conn) break;
      if (Q.gates) obst = Math.min(obst, this.gate(i, Q, d, lead, gap));
      if (Q.pinch) obst = Math.min(obst, this.pinch(i, Q, d));
      if (Q.shut) obst = Math.min(obst, this.closed(i, Q, d));
      const lim = (Q.vs > 0 ? Q.vHi : Q.v) * fac;
      if (lim < v0) v0 = Math.min(v0, Math.sqrt(lim * lim + 3 * Math.max(0, d)));
      if (Q.slow) v0 = this.bend(Q.slow, d, v0, fac);
      if (!Q.conn && !p.conn && p.B?.plan) {
        const left = this.sig(p.B, p.arm),
          dL = d - p.stop;
        if (dL > -0.4 && (left <= 0 || (left <= 3 && v * v < 6.4 * dL))) {
          obst = Math.min(obst, Math.max(0, dL));
          break;
        }
      } // signal at a plain joint
      if (Q.conn) {
        const q = this.slotOf(i, Q),
          dL = d - p.stop;
        if (d < 45 && Q.turn !== TURN.S && !this.blink[i]) this.blink[i] = Q.turn === TURN.L ? 1 : 2;
        if (n0 >= this.cap && gap < d && v < 0.5 && this.stuck[i] > 4) {
          if (q >= 0 && this.gS[q] < 0) this.back(i, q);
          break;
        } // behind somebody who is stuck between two lanes: no right to go for us, he may need the place
        if (lead >= 0 && gap < d && this.lane[lead] === p && n0 < this.cap) {
          const w = path[lead * K + 1];
          if (!(w && w.conn && this.slotOf(lead, w) >= 0)) {
            if (q >= 0 && this.gS[q] < 0) this.back(i, q);
            if (dL > -0.3) obst = Math.min(obst, Math.max(0, dL));
            break;
          }
        } // the car before us has no right to go yet
        if (q < 0) {
          if (
            (j > 1 ? p.pend < ln + 2.5 : (!this.gl[i] || this.wait[i] > 2) && this.stopAt[i] < 0) &&
            dL < Math.max(this.far, v * v * 0.24 + v * 1.2 + 5) &&
            this.ask(i, Q, d, dL)
          ) {
            /* go. Behind a short piece of road only when nobody else is about to enter that: he would have to go first */
          } else {
            const e = dL > -0.3 ? Math.max(0, dL) : Math.max(0, d - 0.4);
            if (e < obst) obst = e;
            if (v < 0.3 && (e < 6 || this.far > 0)) waits = true;
            if (waits && (j === 1 || this.far > 0)) {
              const near = e < 3 || this.far > 0,
                N = Q.node;
              if (N.plan && this.stuck[i] > (this.stands(i) ? 25 : N.plan.cycle * 0.8) && n0 < 0 && near)
                this.serve(i, Q);
              if (
                !N.plan &&
                s < ln &&
                L.A?.conns.length &&
                this.stuck[i] > 20 &&
                N.sv !== i &&
                (N.svLast !== i || this.tick - N.svT > 100)
              ) {
                N.sv = N.svLast = i;
                N.svT = this.tick;
              }
              /* his tail stands in the junction behind him and blocks it: goes before everybody else */ if (
                !N.plan &&
                Q.to.len >= 8 &&
                N.sv < 0 &&
                this.wait[i] > 14 + 6 * p.role &&
                n0 < 0 &&
                near &&
                ga > 3 &&
                (N.svLast !== i || this.tick - N.svT > 250) &&
                (this.wait[i] > 40 || this.room(i, Q))
              ) {
                N.sv = N.svLast = i;
                N.svT = this.tick;
              }
              if (j === 1 && near && n0 < 0 && Q.to.len < 8 && this.wait[i] > 14) this.both(i, Q);
              if (
                j === 1 &&
                this.wait[i] > (N.plan ? 90 : Q.to.len < 8 ? 24 : 60) &&
                !(N.plan && this.sig(N, Q.arm) <= 0)
              ) {
                this.giveUp(i, L, Q);
                break;
              }
            }
            break;
          }
        } else if (dL > -0.3 && this.gS[q] < 0 && Q.node.plan && !inner(p)) {
          const left = this.sig(Q.node, Q.arm);
          if (
            left <= 3 &&
            !this.late(i, dL, left) &&
            (left <= 0 || v * v < 6.4 * dL || dL > Math.min(v, lead >= 0 && gap < d ? vl + 1 : INF) * left)
          ) {
            this.back(i, q);
            obst = Math.min(obst, Math.max(0, dL));
            break;
          }
        } else if (
          this.walkers &&
          dL > 0 &&
          this.gS[q] < 0 &&
          !Q.node.plan &&
          v * v < 8 * dL &&
          this.walkers(Q.node.id, Q.arm)
        ) {
          this.back(i, q);
          obst = Math.min(obst, dL);
          break;
        } // somebody stepped on the zebra after we were given way
      }
      if (lead < 0 && Q.last >= 0) {
        const t = Q.last;
        lead = t < this.cap ? t : t - this.cap;
        if (lead === i) lead = -1;
        else {
          gap = d + this.sOf(t) - this.lenA[lead];
          vl = this.v[lead];
        }
      }
      d += Q.len;
      if (d > look) break;
    }
    // inside junctions: earlier grants first
    for (let q = i * 3; q < i * 3 + 3; q++) {
      const c = this.gL[q];
      if (!c) continue;
      const gs = this.gS[q];
      if (gs > c.len) continue;
      if (this.walkers && c.turn < TURN.U && c.len - gs < 20 + v * v * 0.3) {
        const e = c.len - this.G.zebra(c.node, c.outArm) - gs;
        if (e > 0 && v * v < 9 * e && e < 12 + v * v * 0.3 && this.walkers(c.node.id, c.outArm))
          obst = Math.min(obst, Math.max(0, e - 0.4));
      } // people on the zebra of the street we turn into
      if (this.gH[q] < INF) {
        const left = this.gH[q] - gs;
        if (left < 9 && !this.met(i, c, gs, Math.max(gs, this.gH0[q]), INF) && !this.coming(i, c, gs)) {
          this.gH[q] = INF;
          this.q2[q] = this.seqN++;
        } else if (left < obst) obst = Math.max(0, left);
      }
      for (let m = 0; m < c.conf.length; m++) {
        const f = c.conf[m];
        if (f.sib || f.a0 < gs) continue;
        const me = f.a0 < this.gH0[q] ? this.q1[q] : this.q2[q];
        for (let o = f.o.g; o >= 0; o = this.gN[o]) {
          const k = (o / 3) | 0;
          if (k === i || f.b0 > this.gH[o] || (f.wide && !this.big[i] && !this.big[k])) continue;
          if ((f.b0 < this.gH0[o] ? this.q1[o] : this.q2[o]) > me) continue;
          const big = this.big[i] || this.big[k];
          if (this.gS[o] - this.lenA[k] > (big ? f.b1w : f.b1)) continue;
          const e = (big ? f.a0w : f.a0) - gs - 0.2;
          if (e < obst) obst = Math.max(0, e);
        }
      }
    }
    // merging. end: where this lane stops; mk, mg: car on the other lane that we are going to follow, and the distance to it
    let end = INF,
      mg = INF,
      mk = -1;
    if (L.merge) {
      const left = L.len - s;
      if (left < L.mergeZone) {
        this.blink[i] =
          L.merge.e === L.e ? (L.merge.idx < L.idx ? 1 : 2) : L.prev.length && this.latG[i] ? this.blink[i] : 2;
        if (((this.tick + i) & 1) === 0 && this.latR[i] <= (left < 25 ? 0 : -0.85 * ln) && this.merge(i, L, left)) {
          L = this.lane[i];
          s = this.s[i];
          obst = INF;
          gap = Math.min(gap, 8 + v);
        }
      }
      if (L.merge) {
        const e = left - Math.max(Math.min(20, L.mergeZone * 0.4), ln * 1.25);
        end = e > 0 ? e : Math.max(0, left - 0.6);
        if (v < 0.3 && e < 5) waits = true;
        if (left < L.mergeZone && L.merge.len >= left + 1) {
          mg = this.free1(L.merge, L.merge.len - left);
          mk = this.nk;
        }
      }
    }
    // bus stops, taxis setting down
    let pullTo = 0;
    if (this.stopAt[i] >= 0) {
      const e = this.stopAt[i] - s;
      if (e < 22) pullTo = clamp((L.lw - this.wid[i]) / 2 + 0.35, 0, 0.75);
      if (e < -3) this.stopAt[i] = -1;
      else {
        obst = Math.min(obst, Math.max(0, e));
        if (v < 0.15 && e < 1.4) {
          if (this.dwell[i] <= 0) this.dwell[i] = this.isTaxi(i) ? 9 + (this.seed[i] % 24) : 7 + (this.seed[i] % 8);
          this.dwell[i] -= DT;
          if (this.dwell[i] <= 0) {
            this.stopAt[i] = -1;
            this.dwell[i] = 0;
          }
        }
        if (e < 30) this.blink[i] = this.dwell[i] > 0 && this.isTaxi(i) ? 3 : 1;
      }
    }
    this.lead = lead;
    this.leadGap = gap;
    if (
      ((this.tick + i) & 7) === 0 &&
      L.n > 1 &&
      !L.conn &&
      !L.merge &&
      this.latR[i] <= -0.85 * ln /* the tail has come over as well */ &&
      this.dwell[i] <= 0 &&
      this.stopAt[i] < 0
    ) {
      const o = L;
      this.consider(i, L, v0);
      L = this.lane[i];
      if (L !== o) {
        s = this.s[i];
      }
    }
    if (this.latR[i] > 0 && Math.abs(this.latG[i]) > 1) this.blink[i] = this.latG[i] < 0 ? 2 : 1;
    if (this.latR[i] > 0 && this.latG[i] < 0) this.blink[i] = 2;

    // intelligent driver model against the car ahead and against standing obstacles
    if (this.debug) this.debug[i] = { lead, gap, obst, ga };
    const T = 1.05 + (this.seed[i] & 7) * 0.05,
      r0 = v / Math.max(v0, 0.5);
    let acc = r0 < 1 ? a * (1 - r0 * r0 * r0 * r0) : Math.max(-2.6, (v0 - v) / 0.8);
    if (lead >= 0) {
      const w = S0 + Math.max(0, v * T + (v * (v - vl)) / (2 * Math.sqrt(a * 2))),
        r = w / Math.max(gap, 0.1);
      acc = Math.min(acc, a * (1 - r * r));
    }
    if (ga < INF) {
      const w = 1 + Math.max(0, v * 0.6 + (v * (v - va)) / (2 * Math.sqrt(a * 2.5))),
        r = w / Math.max(ga, 0.1);
      acc = Math.min(acc, a * (1 - r * r));
    }
    if (
      L.reqI >= 0 &&
      this.tick - L.reqT < 3 &&
      s < L.reqX &&
      this.alive[L.reqI] &&
      (n0 < 0 || L.reqX - this.lenA[L.reqI] - this.sOf(n0) <= 1)
    ) {
      /* the first one that is still wholly behind him */ const g = L.reqX - this.lenA[L.reqI] - s,
        zip = this.stuck[L.reqI] > 6 && v < 7,
        u2 = zip ? 0 : Math.max(this.v[L.reqI], 6),
        w = S0 + 2 + Math.max(0, v * T + (v * (v - u2)) / (2 * Math.sqrt(a * 2)));
      if (g > 1) acc = Math.min(acc, Math.max(v > 6 ? -2.8 : -0.6, a * (1 - (w / g) ** 2)));
    } // lets the other one in: without stopping for it, but in a queue one after the other
    if (obst < end) {
      const w = S0 + v * 0.8 + (v * v) / (2 * Math.sqrt(a * 2.2)),
        r = w / Math.max(obst + S0 - 0.35, 0.1);
      acc = Math.min(acc, a * (1 - r * r));
    }
    if (mk >= 0) {
      const w = S0 + Math.max(0, v * 0.8 + (v * (v - this.v[mk])) / (2 * Math.sqrt(a * 2)));
      acc = Math.min(acc, Math.max(-1.6, a * (1 - (w / Math.max(mg, 0.5)) ** 2)));
    }
    if (end < INF) {
      const w = S0 + v * 0.35 + (v * v) / (2 * Math.sqrt(a * 6)),
        r = w / Math.max(end + S0 - 0.35, 0.1);
      acc = Math.min(acc, a * (1 - r * r));
      obst = Math.min(obst, end);
    }
    if (acc < -8) acc = -8;
    let u = v + acc * DT;
    if (u < 0) u = 0;
    let ds = (v + u) * 0.5 * DT;
    const lim = Math.min(lead >= 0 ? gap - 0.5 : INF, obst, ga - 0.4);
    if (ds > lim) {
      ds = Math.max(0, lim);
      if (v - ds / DT > 1.2) this.log.hard++;
      u = Math.min(u, ds / DT);
    }
    if (ds < 0.002 && u < 0.03) {
      u = 0;
      ds = 0;
    }
    this.acc[i] = acc;
    this.v[i] = u;
    this.brake[i] = acc < -0.7 || u < 0.05 ? 1 : 0;
    s += ds;
    this.s[i] = s;
    this.wait[i] = waits ? this.wait[i] + DT : u > 1 ? 0 : this.wait[i];
    if (u > 0.4) this.stuck[i] = 0;
    else if (this.dwell[i] <= 0) this.stuck[i] += DT;
    for (let q = i * 3; q < i * 3 + 3; q++)
      if (this.gL[q]) {
        this.gS[q] += ds;
        if (this.gS[q] - ln > this.gL[q].len + 0.6) this.release(q);
      }
    this.latR[i] -= ds;
    if (this.gl[i]) {
      let g = this.gl[i];
      this.gs[i] += ds;
      const af = this.ahead[i + this.cap];
      if (af >= 0 && this.sOf(af) < this.gs[i]) this.dropGhost(i); /* already beside the car ahead in the old lane */
      else if (this.latR[i] + ln * 0.85 < this.latL[i] * (this.big[i] ? 0.12 : 0.25)) this.dropGhost(i);
      else if (this.gs[i] > g.len) {
        const e = this.gs[i] - g.len,
          nx = g.next.find(plain);
        this.dropGhost(i);
        if (nx && nx !== this.lane[i] && this.latR[i] > 0) {
          this.gl[i] = nx;
          this.gs[i] = e;
          this.insert(nx, i + this.cap, e);
        }
      }
    }
    this.pull[i] += clamp(pullTo - this.pull[i], -ds * 0.12, ds * 0.12);
    while (s >= L.len) {
      if (this.pn[i] < 2 && L.next.length && !L.next[0].conn) this.extend(i, 1);
      /* has just merged close to the end */ const Q = this.pn[i] > 1 ? path[b + 1] : null;
      if (!Q) {
        this.remove(i);
        return;
      }
      s -= L.len;
      this.cross(i, L, Q, s);
      L = Q;
    }
    let k = this.seg[i];
    while (k < L.np - 2 && L.S[k + 1] < s) k++;
    this.seg[i] = k;
    if (this.age[i] < 10) this.age[i] += DT;
    this.place(i, false);
    if (
      this.stuck[i] > 90 &&
      (this.hidden(this.t[0], this.t[1], this.t[2]) ||
        (this.stuck[i] > 150 && this.distant && this.distant(this.t[0], this.t[2])))
    ) {
      this.log.stuck++;
      this.remove(i);
    }
  }
  /** Front bumper passes from lane L to Q. */
  cross(i, L, Q, s) {
    const b = i * K,
      k = L.next.indexOf(Q),
      g = k >= 0 ? L.gap[k] : 0;
    this.unlink(L, i);
    L.out = i;
    this.h2[i] = this.h1[i];
    this.h1[i] = L;
    this.lane[i] = Q;
    this.s[i] = s;
    this.seg[i] = 0;
    this.g1[i] = g;
    this.insert(Q, i, s);
    if (L.conn) this.settle(Q, i);
    if (Q.conn) this.log.crossed++;
    if (Math.abs(g) > 0.08) {
      const cur = this.latG[i] * ease(this.latR[i] / (this.latL[i] || 1));
      this.latG[i] = cur + g;
      const D = Math.abs(cur + g) < 1.2 ? 14 : clamp(this.v[i] * 3, 22, Q.far || 75);
      this.latL[i] = this.latR[i] = D; // sideways step between two edges: slide over, and stay visible for the lane that goes on
      if (Math.abs(g) > 2) {
        let o = null;
        for (const q of L.next) if (q !== Q && !q.conn) o = q;
        if (o) {
          this.dropGhost(i);
          this.gl[i] = o;
          this.gs[i] = s;
          this.insert(o, i + this.cap, s);
        }
      }
    }
    for (let j = 1; j < K; j++) this.path[b + j - 1] = this.path[b + j];
    this.path[b + K - 1] = null;
    this.pn[i]--;
    this.enter(i, Q);
  }

  // ---------------------------------------------------------------- pose
  /** World position of the point `back` metres behind the front bumper, into this.t. */
  point(i, back) {
    let l = this.lane[i],
      s = this.s[i] - back,
      k = this.seg[i],
      lat = this.latR[i] + back > 0 ? this.latG[i] * ease((this.latR[i] + back) / (this.latL[i] || 1)) : 0;
    lat += this.pull[i];
    if (s < 0 && this.h1[i]) {
      l = this.h1[i];
      s += l.len;
      lat -= this.g1[i];
      k = l.np - 2;
      if (s < 0 && this.h2[i]) {
        l = this.h2[i];
        s += l.len;
        k = l.np - 2;
      }
    }
    const S = l.S,
      P = l.P,
      T = l.T;
    while (k > 0 && S[k] > s) k--;
    if (k > l.np - 2) k = l.np - 2;
    const d = S[k + 1] - S[k] || 1,
      f = (s - S[k]) / d,
      a = k * 3,
      o = this.t;
    o[0] = P[a] + (P[a + 3] - P[a]) * f;
    o[1] = P[a + 1] + (P[a + 4] - P[a + 1]) * clamp(f, 0, 1);
    o[2] = P[a + 2] + (P[a + 5] - P[a + 2]) * f;
    if (lat !== 0) {
      const g = clamp(f, 0, 1),
        tx = T[k * 2] + (T[k * 2 + 2] - T[k * 2]) * g,
        tz = T[k * 2 + 1] + (T[k * 2 + 3] - T[k * 2 + 1]) * g;
      o[0] += tz * lat;
      o[2] -= tx * lat;
    }
  }
  /** Moves the pose of a car on: 0..5 old front and rear axle, 6..11 new ones. */
  place(i, first) {
    const p = i * 12,
      o = this.pose,
      ln = this.lenA[i],
      t = this.t;
    if (!first) for (let k = 0; k < 6; k++) o[p + k] = o[p + 6 + k];
    this.point(i, ln * AX0[this.big[i]]);
    o[p + 6] = t[0];
    o[p + 7] = t[1];
    o[p + 8] = t[2];
    this.point(i, ln * AX1[this.big[i]]);
    o[p + 9] = t[0];
    o[p + 10] = t[1];
    o[p + 11] = t[2];
    if (first) for (let k = 0; k < 6; k++) o[p + k] = o[p + 6 + k];
    const x = o[p + 6] - this.cx,
      z = o[p + 8] - this.cz,
      d = Math.sqrt(x * x + z * z);
    this.fade[i] = clamp((this.rg + 25 - d) / 45, 0, 1) * clamp(this.age[i] / SHOW_IN, 0, 1);
    const l = this.lane[i];
    if (l.sink) this.fade[i] *= clamp((l.len - this.s[i]) / 15, 0, 1);
    if (d > this.rg + 25 && !first) this.remove(i);
  }
  /** Blend factor between the two stored poses of slot i. */
  alpha(i) {
    const a = this.cursor - i / this.cap;
    return a < 0 ? a + 1 : a;
  }

  // ---------------------------------------------------------------- birth and death
  remove(i) {
    if (!this.alive[i]) return;
    this.alive[i] = 0;
    this.dropGhost(i);
    for (let q = i * 3; q < i * 3 + 3; q++) if (this.gL[q]) this.release(q);
    const l = this.lane[i];
    if (l) this.unlink(l, i);
    for (let j = 0; j < K; j++) this.path[i * K + j] = null;
    this.lane[i] = this.h1[i] = this.h2[i] = null;
    this.gen[i]++;
    this.count--;
    this.free.push(i);
    this.log.removed++;
  }
  /** Kind of a new vehicle on lane l: tables per class, zone and hour are built once. */
  pickType(l) {
    const h = Math.floor(this.clock ?? 12),
      key = l.cls + '|' + l.zone + '|' + h;
    let W = this.mixes.get(key);
    if (!W) {
      if (this.mixes.size > 400) this.mixes.clear();
      const m = mix(l, h);
      W = Float64Array.from(this.types, (t) => m[t.id] ?? 0);
      this.mixes.set(key, W);
    }
    const ok = (k) => this.types[k].big <= l.hv && this.types[k].size[0] <= l.lw - (l.lw < 2.3 ? 0 : 0.25);
    let t = 0;
    for (let k = 0; k < W.length; k++) if (ok(k)) t += W[k];
    let q = this.rng.next() * t;
    for (let k = 0; k < W.length; k++)
      if (ok(k)) {
        q -= W[k];
        if (q < 0) return k;
      }
    return 1;
  }
  /** Puts a vehicle on lane l with its front bumper at s. Returns the slot or -1 when there is no safe room. */
  spawn(l, s, type, age = 10) {
    if (!this.free.length || l.gone || l.conn) return -1;
    const t = this.types[type],
      ln = t.size[2];
    if (s < ln + 0.5 || s > l.len - 0.5) return -1;
    if (l.merge && s > l.len - Math.max(30, l.mergeZone * 0.6)) return -1;
    if (l.gates) for (const g of l.gates) if (s > g.s && s - ln < g.s1) return -1;
    if (l.pinch) for (const z of l.pinch) if (s > z[0] - (z.length > 5 ? 26 : 8) && s - ln < z[1]) return -1;
    if (this.shutAt(l, s, ln, berth(t.big, ln) + 2)) return -1;
    const g = this.free1(l, s),
      vl = this.nk >= 0 ? this.v[this.nk] : 99;
    if (g < 4) return -1;
    let bk = l.first;
    while (bk >= 0 && this.sOf(bk) >= s) bk = this.behind[bk];
    if (bk >= 0) {
      const k = bk < this.cap ? bk : bk - this.cap;
      if (s - ln - this.sOf(bk) < 3 + this.v[k] * 1.1) return -1;
    } else
      for (const p of l.prev)
        if (p.first >= 0) {
          const k = p.first < this.cap ? p.first : p.first - this.cap;
          if (s - ln + p.len - this.sOf(p.first) < 3 + this.v[k] * 1.1) return -1;
        }
    const i = this.free.pop(),
      r = this.rng,
      rest = Math.max(0, l.len - s - l.stop);
    this.alive[i] = 1;
    this.count++;
    this.type[i] = type;
    this.seed[i] = hashN(this.seqN++, i, 5);
    this.lenA[i] = ln;
    this.wid[i] = t.size[0];
    this.hgt[i] = t.size[1];
    this.big[i] = t.big;
    this.amax[i] = t.a * r.f(0.9, 1.15);
    this.fac[i] = (t.big > 1 ? 0.88 : 0.95) * r.f(0.94, 1.14);
    const lim = (s < l.vs || s > l.ve ? l.vHi : l.v) * this.fac[i];
    this.v[i] = Math.min(
      lim * r.f(0.8, 1),
      Math.sqrt(Math.min(vl, 30) ** 2 * (g < 60 ? 1 : 9) + 3 * Math.max(0, g - 4)),
      l.B && !l.B.conns.length && l.next.length ? 99 : Math.sqrt(2.5 * rest),
    );
    this.acc[i] = 0;
    this.s[i] = s;
    this.lane[i] = l;
    this.h1[i] = this.h2[i] = null;
    this.g1[i] = 0;
    let k = 0;
    while (k < l.np - 2 && l.S[k + 1] < s) k++;
    this.seg[i] = k;
    this.latG[i] = this.latL[i] = 0;
    this.latR[i] = -INF;
    this.pull[i] = 0;
    this.want[i] = -1;
    this.blink[i] = 0;
    this.brake[i] = 0;
    this.age[i] = age;
    this.wait[i] = this.stuck[i] = this.dwell[i] = 0;
    this.stopAt[i] = -1;
    this.gl[i] = null;
    this.insert(l, i, s);
    this.setPath(i, l);
    this.enter(i, l);
    this.place(i, true);
    this.log.spawned++;
    return i;
  }
  /** Vehicles between s0 and s1 on lane l. */
  countIn(l, s0, s1) {
    let c = 0;
    for (let n = l.last; n >= 0; n = this.ahead[n]) {
      const s = this.sOf(n);
      if (s >= s1) break;
      if (s >= s0) c++;
    }
    return c;
  }
  /** Fills section j of m of a lane that has just come into range. */
  populate(l, age, j = 0, of = 1) {
    const w = l.len / of,
      m = l.dens * this.scale * w;
    let n = Math.floor(m) + (this.rng.chance(m % 1) ? 1 : 0) - (of > 1 ? this.countIn(l, w * j, w * (j + 1)) : l.cnt);
    if (n <= 0) return;
    const st = w / n;
    for (let k = 0; k < n; k++) {
      if (this.count > this.cap * 0.97) return;
      const s = w * j + st * (k + this.rng.f(0.15, 0.85)),
        ty = this.pickType(l);
      this.spawn(l, s, ty, age);
    }
  }
  /** Marks lanes that lead only into dead ends (nobody goes there by chance) and the heaviest weight class that gets round the bends and finds its way on from every lane (hv). Both only spread backwards, so a work list settles them. */
  relax() {
    const L = this.G.lanes,
      Q = this.todo || (this.todo = []);
    Q.length = 0;
    for (let k = 0; k < L.length; k++) {
      const l = L[k];
      if (l.conn) continue;
      l.dead = l.trap;
      l.hv = Math.min(HV[l.cls] ?? 0, l.bend < 6 ? 1 : l.bend < 11 ? 2 : 3, l.lw < 2.3 ? 0 : l.lw < 2.6 ? 1 : 3);
      if (l.next.length) {
        l.inQ = true;
        Q.push(l);
      }
    }
    for (let h = 0; h < Q.length && h < L.length * 12; h++) {
      const l = Q[h],
        N = l.next;
      l.inQ = false;
      let dead = true,
        hv = 0;
      for (let u = 0; u < N.length; u++) {
        const q = N[u],
          t = q.conn ? q.to : q;
        if (q.turn !== TURN.U && !t.dead) dead = false;
        const r = !q.conn
          ? 3
          : q.turn === TURN.U
            ? 0
            : q.minR >= TURN_R[3]
              ? 3
              : q.minR >= TURN_R[2]
                ? 2
                : q.minR >= TURN_R[1]
                  ? 1
                  : 0;
        if (Math.min(t.hv, r) > hv) hv = Math.min(t.hv, r);
      }
      if ((!dead || l.dead) && hv >= l.hv) continue;
      if (dead) l.dead = true;
      if (hv < l.hv) l.hv = hv;
      for (let u = 0; u < l.prev.length; u++) {
        const p = l.prev[u].conn ? l.prev[u].from : l.prev[u];
        if (!p.inQ) {
          p.inQ = true;
          Q.push(p);
        }
      }
    }
  }
  /** Lanes of edges and their places (x, z, in range?, section, sections) in one flat array, so that scan() does not have to visit thousands of objects. Long roads count in sections of about 180 m.
   *  New lanes stay empty until they are listed here. lane.on: one bit per section that has been filled. */
  index() {
    const L = this.G.lanes,
      N = (this.near = []),
      X = [];
    for (let k = 0; k < L.length; k++) {
      const l = L[k];
      if (l.conn) continue;
      const m = clamp(Math.round(l.len / 180), 1, 30);
      for (let j = 0; j < m; j++) {
        N.push(l);
        if (m === 1) X.push(l.mx, l.mz, 1, 0, 1);
        else {
          this.spot(l, ((j + 0.5) * l.len) / m);
          X.push(this.t[0], this.t[2], 1, j, m);
        }
      }
    }
    this.nearX = Float64Array.from(X);
  }
  /** Point of a lane s metres from its start, into this.t. */
  spot(l, s) {
    const S = l.S,
      P = l.P;
    let k = 0;
    while (k < l.np - 2 && S[k + 1] < s) k++;
    this.sg = k;
    const f = clamp((s - S[k]) / (S[k + 1] - S[k] || 1), 0, 1),
      a = k * 3;
    for (let d = 0; d < 3; d++) this.t[d] = P[a + d] + (P[a + 3 + d] - P[a + d]) * f;
  }
  /** Which lanes are in range? Call a few times per second. */
  scan() {
    if (this.seen !== this.G.id && (!this.G.busy || this.tick - this.seenT > 9)) {
      this.seen = this.G.id;
      this.seenT = this.tick;
      this.relax();
      this.index();
    }
    const L = this.near,
      X = this.nearX,
      r2 = this.rg * this.rg,
      i2 = Math.max(0, this.rg - 180) ** 2,
      o2 = (this.rg + 60) ** 2;
    let sum = 0,
      rt = 0,
      rc = 0,
      rm = 0;
    this.ring.length = this.src.length = 0;
    const fresh = this.fresh || (this.fresh = []);
    fresh.length = 0;
    for (let k = 0; k < L.length; k++) {
      const e = k * 5,
        x = X[e] - this.cx,
        z = X[e + 1] - this.cz,
        d = x * x + z * z;
      if (d > o2) {
        if (X[e + 2]) {
          X[e + 2] = 0;
          L[k].on &= ~(1 << X[e + 3]);
        }
        continue;
      }
      const l = L[k];
      if (l.gone || l.dead) continue;
      X[e + 2] = 1;
      if (d >= r2) continue;
      const j = X[e + 3],
        m = X[e + 4],
        w = (l.dens * l.len) / m;
      sum += w;
      if (!(l.on & (1 << j))) {
        l.on |= 1 << j;
        fresh.push(k);
      }
      if (l.source && j === 0) this.src.push(l);
      else if (d > i2) {
        this.ring.push(k);
        rt += w;
        rc += Math.min(
          m > 1 ? this.countIn(l, (j * l.len) / m, ((j + 1) * l.len) / m) : l.cnt,
          Math.max(1, w * this.scale * 1.5),
        );
        if (w > rm) rm = w;
      }
    } // a queue on one road must not use up the vehicles of the others
    const h = hourFactor(this.clock ?? 12) * (this.demand ?? 1);
    this.scale = sum > 0 ? Math.min(h, (this.cap * 0.94) / sum) : h;
    for (let k = 0; k < fresh.length; k++) {
      const e = fresh[k] * 5;
      this.populate(L[fresh[k]], 10, X[e + 3], X[e + 4]);
    }
    this.target = sum * this.scale;
    this.rimT = rt * this.scale;
    this.rimN = rc;
    this.rimM = rm || 1;
  }
  /** Keeps the density up at the rim and lets vehicles in where roads enter the map. */
  feed() {
    if (this.count > this.cap * 0.97) return;
    const r = this.rng;
    for (const l of this.src) {
      if (l.gone || !r.chance(l.dens * this.scale * l.v * DT)) continue;
      const ty = this.pickType(l);
      this.spawn(l, this.types[ty].size[2] + 0.6, ty, 0);
    }
    const Q = this.ring,
      m = Q.length;
    if (!m || r.next() > 11 - (10 * this.count) / this.target) return;
    /* thins out when queues inside hold more than the target, stops at 1.1 times */ let tries = Math.min(
      120,
      6 + (this.rimT - this.rimN) * 3,
    );
    while (tries-- > 0 && this.rimN < this.rimT) {
      const q = Q[(r.next() * m) | 0],
        l = this.near[q],
        j = this.nearX[q * 5 + 3],
        of = this.nearX[q * 5 + 4],
        w = l.len / of;
      if (
        l.gone ||
        !r.chance((l.dens * w) / this.rimM) ||
        (of > 1 ? this.countIn(l, w * j, w * (j + 1)) : l.cnt) >= Math.max(1, l.dens * w * this.scale)
      )
        continue;
      const ty = this.pickType(l),
        ln = this.types[ty].size[2],
        s = r.f(Math.max(ln + 0.6, w * j), w * (j + 1));
      if (s > l.len - 1) continue;
      this.spot(l, s);
      const x = this.t[0],
        z = this.t[2],
        d = Math.hypot(x - this.cx, z - this.cz);
      if (d > this.rg + 10 || (d < this.rg * 0.86 && !this.hidden(x, this.t[1], z))) continue;
      const e = l.np * 3 - 3;
      if ((l.P[e] - l.P[0]) * (x - this.cx) + (l.P[e + 2] - l.P[2]) * (z - this.cz) > 0 && r.chance(0.6)) continue;
      /* outward lanes are fed from the inside as well */ if (this.spawn(l, s, ty, 0) >= 0) this.rimN++;
    }
  }
  setCentre(x, z, rg) {
    this.cx = x;
    this.cz = z;
    this.rg = Math.max(0, rg);
  }
  /** Moves simulated time on by dt seconds. Cheap for small dt: only a share of the slots is updated. */
  advance(dt) {
    let left = dt / DT;
    while (left > 1e-9) {
      const to = Math.min(1, this.cursor + left),
        a = Math.ceil(this.cursor * this.cap - 1e-9),
        e = Math.ceil(to * this.cap - 1e-9);
      this.time += (to - this.cursor) * DT;
      for (let i = a; i < e; i++) if (this.alive[i]) this.update(i);
      left -= to - this.cursor;
      if (to >= 1 - 1e-12) {
        this.cursor = 0;
        this.tick++;
        this.feed();
        if (this.tick % 3 === 0) this.scan();
      } else this.cursor = to;
    }
  }
  step() {
    this.advance((1 - this.cursor) * DT);
  }
}
/** Piece of road between two junctions with signals on which nobody can wait: it belongs to them, whoever got the first green drives through. */
export const inner = (l) => l.len < 4 && !!l.A && !!l.A.plan && !!l.B && !!l.B.plan;
/** Metres before a closed piece of lane at which a vehicle has to stop if it finds no gap: it still has to slide over. */
const berth = (big, ln) => (big ? ln * 1.4 + 2.5 : 11.5);
const plain = (l) => !l.conn,
  first = (l) => {
    while (l.left) l = l.left;
    return l;
  };
export const ease = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
function gcd(a, b) {
  while (b) [a, b] = [b, a % b];
  return a;
}
