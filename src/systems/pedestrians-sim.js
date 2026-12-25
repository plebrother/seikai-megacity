// The crowd. Pure JS on the links of pedestrians-nav.js; every person is one slot in typed arrays. The decisions of a person are made about 9 times a
// second (a share of the slots per frame), in between he moves on with constant velocity, so all frames are smooth and cheap. No allocation per frame.
import { walkState } from '../../core/signals.js';
import { ZONE_LIST } from '../../core/constants.js';
import { Rng, hash01 } from '../../core/rng.js';
import { KIND, PS } from './pedestrians-nav.js';
import { PEOPLE, ARMS } from '../props/people.js';

export const ST = { WALK: 0, GOTO: 1, STAND: 2, SIT: 3, QUEUE: 4, FOLLOW: 5 };
const TICK = 0.11,
  HB = 14,
  HN = 1 << HB,
  CELL = 1.6,
  SLOT_W = 0.62,
  ROWS = 3,
  { hypot, abs, min, max, floor, sin, cos, atan2, PI } = Math;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v),
  hash = (x, z) => ((Math.imul(x, 73856093) ^ Math.imul(z, 19349663)) >>> 0) & (HN - 1);
// --- who is where and when
const GROUPS = ['office', 'shop', 'home', 'station', 'civic', 'old', 'park', 'sight', 'fun', 'water', 'ind', 'air'];
const WHERE = {
  CBD: { office: 5, shop: 2, station: 1 },
  COMMERCIAL: { shop: 6, fun: 2, office: 0.8, sight: 0.6, station: 0.8 },
  MIXED: { shop: 2, home: 2, office: 1.2, old: 0.6 },
  RES_HIGH: { home: 4, park: 1 },
  RES_MID: { home: 4, old: 0.5 },
  RES_LOW: { home: 5, old: 0.6 },
  DANCHI: { home: 3, old: 2, park: 1 },
  OLDTOWN: { old: 5, home: 1, sight: 0.8, shop: 0.5 },
  POOR: { old: 3, home: 1, ind: 0.5 },
  INDUSTRIAL: { ind: 5, home: 0.2 },
  PORT: { ind: 5 },
  AIRPORT: { air: 4, station: 1 },
  PARK: { park: 6, water: 1, sight: 0.6 },
  CIVIC: { civic: 4, office: 1.5, sight: 0.8 },
  HILLSIDE: { home: 4, sight: 0.5, old: 0.5 },
  VERTICAL: { shop: 4, old: 2, fun: 1, office: 1 },
  WATERFRONT: { water: 4, fun: 2, shop: 1, sight: 1 },
  SUBURB: { home: 6 },
  RESORT: { fun: 6, sight: 2, shop: 1 },
  HERITAGE: { sight: 6, old: 1 },
  TECH: { civic: 2, office: 3, shop: 0.4 },
  RIVERSIDE: { park: 4, water: 3 },
};
// share of a kind of people on the street by hour, linear between the points
const WHEN = {
  work: [
    [0, 0.08],
    [4, 0.02],
    [6, 0.3],
    [7.5, 1],
    [9.3, 0.9],
    [10.5, 0.4],
    [12.3, 1],
    [13.5, 0.5],
    [16.5, 0.45],
    [18, 1],
    [20, 0.75],
    [22.5, 0.4],
    [24, 0.1],
  ],
  school: [
    [0, 0],
    [6.5, 0],
    [7.6, 1.2],
    [8.6, 0.5],
    [9.2, 0.06],
    [12, 0.12],
    [14.8, 0.3],
    [15.6, 1.2],
    [18, 0.8],
    [20, 0.25],
    [21.5, 0.06],
    [24, 0],
  ],
  elder: [
    [0, 0],
    [4.5, 0.1],
    [6, 0.9],
    [10, 1.1],
    [16, 1],
    [18.5, 0.4],
    [20, 0.1],
    [24, 0],
  ],
  leisure: [
    [0, 0.22],
    [2, 0.08],
    [6, 0.06],
    [9, 0.35],
    [11, 0.85],
    [14, 1.1],
    [18.5, 1.1],
    [20.5, 1],
    [22.5, 0.6],
    [24, 0.22],
  ],
  sport: [
    [0, 0.02],
    [4.8, 0.1],
    [6, 1],
    [9, 0.5],
    [12, 0.15],
    [16, 0.5],
    [18.5, 0.9],
    [21, 0.35],
    [24, 0.02],
  ],
  shop: [
    [0, 0.2],
    [4, 0.1],
    [8, 0.5],
    [11, 1],
    [21, 1],
    [24, 0.2],
  ],
  day: [
    [0, 0],
    [7, 0.1],
    [9.5, 0.9],
    [11.5, 1],
    [16.5, 1.2],
    [18.5, 0.7],
    [20.5, 0.1],
    [24, 0],
  ],
  any: [
    [0, 0.5],
    [24, 0.5],
  ],
};
// how full the streets are by hour: business and shopping quarters, homes, bar alleys
const FULL = {
  city: [
    [0, 0.2],
    [2, 0.06],
    [4.5, 0.03],
    [6, 0.18],
    [7.5, 0.75],
    [8.5, 1],
    [10, 0.62],
    [12.3, 1],
    [14, 0.8],
    [17.5, 1],
    [19.5, 1],
    [21, 0.8],
    [22.5, 0.5],
    [24, 0.2],
  ],
  home: [
    [0, 0.05],
    [2, 0.015],
    [5, 0.04],
    [6.5, 0.4],
    [7.8, 1],
    [9, 0.6],
    [12, 0.6],
    [15.5, 0.95],
    [18, 1],
    [20, 0.55],
    [21.5, 0.28],
    [23, 0.1],
    [24, 0.05],
  ],
  eve: [
    [0, 0.7],
    [1.5, 0.15],
    [4, 0.02],
    [10, 0.08],
    [12, 0.35],
    [14, 0.2],
    [17, 0.5],
    [18.5, 1],
    [22.5, 1],
    [24, 0.7],
  ],
};
const CITY = new Set(['CBD', 'COMMERCIAL', 'VERTICAL', 'RESORT', 'MIXED', 'WATERFRONT', 'TECH', 'CIVIC', 'AIRPORT']);
const curve = (T, h) => {
  let i = 1;
  while (i < T.length - 1 && T[i][0] < h) i++;
  const a = T[i - 1],
    b = T[i];
  return a[1] + (b[1] - a[1]) * clamp((h - a[0]) / (b[0] - a[0]), 0, 1);
};
/** Rest of the time in which people may be on crossing arm i, blinking included; 0 when they have to wait. Follows walkState, so that it always agrees with the lamps. */
function openLeft(plan, arm, t) {
  if (walkState(plan, arm, t) === 'D') return 0;
  const q = (((t + plan.offset) % plan.cycle) + plan.cycle) % plan.cycle;
  for (let k = 0; k < plan.phases.length; k++) {
    const p = plan.phases[k],
      u = q - p.start;
    if (u >= 0 && u < p.green) return p.green - u;
  }
  return 0;
}
/** The same for somebody who has not started yet: 0 while it blinks. */
export function walkLeft(plan, arm, t) {
  return walkState(plan, arm, t) === 'W' ? openLeft(plan, arm, t) : 0;
}

/** Distance across to somebody who stands: counted towards the side on which he is passed. */
const sideOf = (ac, mid) => (mid > 0 ? -ac : ac);

export class Crowd {
  constructor({ cap = 3000, radius = 350, seed = 11 } = {}) {
    this.cap = cap;
    this.R = radius;
    this.rng = new Rng(seed);
    const F = (n = cap) => new Float64Array(n),
      I = (n = cap, v = -1) => new Int32Array(n).fill(v);
    this.alive = new Uint8Array(cap);
    this.type = new Uint8Array(cap);
    this.state = new Uint8Array(cap);
    this.mode = new Uint8Array(cap);
    this.seed = F();
    this.pal = new Float32Array(cap * 5);
    this.scale = F();
    this.k = F();
    this.r = F();
    this.des = F();
    this.x = F();
    this.y = F();
    this.z = F();
    this.vx = F();
    this.vy = F();
    this.vz = F();
    this.yaw = F();
    this.vyaw = F();
    this.phase = F();
    this.w = F();
    this.amp = F();
    this.sit = F();
    this.fade = F();
    this.dfade = F();
    this.umb = F();
    this.v = F();
    this.link = new Array(cap).fill(null);
    this.s = F();
    this.lat = F();
    this.pref = F();
    this.dir = new Int8Array(cap);
    this.exL = new Array(cap).fill(null);
    this.exS = F();
    this.exAt = F();
    this.wait = I();
    this.go = new Uint8Array(cap);
    this.timer = F();
    this.tx = F();
    this.ty = F();
    this.tz = F();
    this.tyaw = F();
    this.hx = F();
    this.hz = F();
    this.mate = I();
    this.side = F();
    this.pairs = new Uint8Array(cap);
    this.seat = I();
    this.queue = new Array(cap).fill(null);
    this.qi = I();
    this.stuck = F();
    this.off = F();
    this.cul = new Uint8Array(cap);
    this.skip = new Uint8Array(cap);
    this.head = I(HN);
    this.nx = I();
    this.pv = I();
    this.cell = I();
    this.free = [];
    for (let i = cap - 1; i >= 0; i--) this.free.push(i);
    for (let i = cap - 1; i > 0; i--) {
      const j = floor(this.rng.next() * (i + 1)),
        v = this.free[i];
      this.free[i] = this.free[j];
      this.free[j] = v;
    } // neighbours get distant slots, so that every frame has its share of the costly ones near the camera
    this.passes = 0;
    this.count = 0;
    this.cursor = 0;
    this.links = new Map();
    this.list = [];
    this.ports = new Map();
    this.join = new Map();
    this.onArm = new Map();
    this.seats = [];
    this.queues = [];
    this.scan = this.si = this.ui = 0;
    this.sum = 0;
    this.gs = 1;
    this.goal = Infinity;
    this.time = 0;
    this.hour = 12;
    this.rain = 0;
    this.warm = 0;
    this.demand = 1;
    this.limit = cap;
    this.cx = this.cy = this.cz = 0;
    this.fx = 0;
    this.fz = -1;
    this.cone = 0.5;
    this.clear = null;
    this.carNear = null;
    /* (edge id, share of its length) -> a car comes or passes there */ this.tabH = -1;
    this.tab = new Map();
    this.p = { x: 0, y: 0, z: 0, nx: 0, nz: 0, dx: 0, dz: 0 };
    this.log = { born: 0, gone: 0, crossed: 0, late: 0, turned: 0 };
  }

  // ---------------------------------------------------------------- network
  addTile(key, links, joins = []) {
    this.passes = 2;
    for (const l of links) this.addLink(l, key);
    for (const [a, b] of joins) this.join.set(a, b);
  }
  addLink(l, key) {
    if (this.links.has(l.id)) return;
    l.tile = key;
    l.n = l.P.length / PS;
    l.cnt = 0;
    l.on = 0;
    l.obs = null;
    l.gone = false;
    l.h = hash01(l.id, 3);
    const P = l.P,
      e = P.length - PS;
    l.mx = (P[0] + P[e]) / 2;
    l.mz = (P[2] + P[e + 2]) / 2;
    l.ux = (P[e] - P[0]) / (l.len || 1);
    l.uz = (P[e + 2] - P[2]) / (l.len || 1);
    l.rad = l.len / 2;
    l.fresh = this.warm > 0;
    l.br.sort((a, b) => a[0] - b[0]);
    if (l.kind === KIND.CROSS) {
      l.cols = max(1, floor((l.hi - l.lo) / SLOT_W) + 1);
      const rows = (b) => clamp(1 + floor((b - 0.42 + (l.back ?? 0)) / 0.62), 1, l.scr ? 5 : ROWS);
      l.r0 = rows(l.k0 + l.back0);
      l.r1 = rows(l.len - l.k1 + l.back1);
      l.q0 = new Int32Array(l.cols * l.r0).fill(-1);
      l.q1 = new Int32Array(l.cols * l.r1).fill(-1);
      if (l.arm >= 0) this.onArm.set(l.node * 16 + l.arm, l);
    }
    this.links.set(l.id, l);
    this.list.push(l);
    for (const k of ['ia', 'ia2']) if (l[k]) this.ports.set(l[k], [l, 0]);
    for (const k of ['ib', 'ib2']) if (l[k]) this.ports.set(l[k], [l, l.len]);
  }
  addCell(key, r) {
    this.passes = max(this.passes, 1);
    for (const l of r.links) this.addLink(l, key);
    for (const [a, s, id, at] of r.br) {
      const l = this.links.get(a);
      if (l) {
        l.br.push([s, id, at]);
        l.br.sort((p, q) => p[0] - q[0]);
      }
    }
    for (let o = 0; o < r.obs.length; o += 5) {
      const l = this.links.get(r.obs[o]);
      if (l) (l.obs ||= []).push(r.obs[o + 1], r.obs[o + 2], r.obs[o + 3], r.obs[o + 4]);
    }
    for (const [x, y, z, yaw, id, s, lat] of r.seats) {
      const l = this.links.get(id);
      if (l) {
        const q = { x, y, z, yaw, l, s, lat, by: -1, tile: key };
        this.seats.push(q);
        (l.seats ||= []).push(q);
      }
    }
    for (const q of r.queues) {
      const l = this.links.get(q.link);
      if (l) {
        const o = { ...q, l, by: new Int32Array(q.spots.length).fill(-1), tile: key };
        this.queues.push(o);
        (l.queues ||= []).push(o);
      }
    }
  }
  dropTile(key) {
    const L = this.list;
    let k = 0;
    for (const l of L) {
      if (l.tile !== key) {
        L[k++] = l;
        continue;
      }
      l.gone = true;
      this.links.delete(l.id);
      for (const p of ['ia', 'ib', 'ia2', 'ib2']) if (l[p] && this.ports.get(l[p])?.[0] === l) this.ports.delete(l[p]);
      if (l.arm >= 0 && this.onArm.get(l.node * 16 + l.arm) === l) this.onArm.delete(l.node * 16 + l.arm);
    }
    L.length = k;
    for (let i = 0; i < this.cap; i++) if (this.alive[i] && this.link[i]?.gone) this.kill(i);
    this.seats = this.seats.filter((q) => q.tile !== key);
    this.queues = this.queues.filter((q) => q.tile !== key);
  }
  follow(l, end, alt) {
    const p = end ? (alt ? l.ob2 : l.ob) : alt ? l.oa2 : l.oa;
    if (!p) return null;
    const j = this.join.get(p);
    return this.ports.get(j ?? p) || null;
  }
  /** Place on a link: fills this.p with the point, the left normal and the direction. */
  place(l, s) {
    const P = l.P,
      n = l.n,
      p = this.p;
    let i = 1;
    if (n > 2) {
      if (n < 8) while (i < n - 1 && P[i * PS + 5] < s) i++;
      else {
        let a = 1,
          b = n - 1;
        while (a < b) {
          const m = (a + b) >> 1;
          if (P[m * PS + 5] < s) a = m + 1;
          else b = m;
        }
        i = a;
      }
    }
    const a = (i - 1) * PS,
      b = i * PS,
      d = P[b + 5] - P[a + 5],
      u = (s - P[a + 5]) / d,
      c = u < 0 ? 0 : u > 1 ? 1 : u;
    p.dx = (P[b] - P[a]) / d;
    p.dz = (P[b + 2] - P[a + 2]) / d;
    p.x = P[a] + (P[b] - P[a]) * u;
    p.z = P[a + 2] + (P[b + 2] - P[a + 2]) * u;
    p.y = P[a + 1] + (P[b + 1] - P[a + 1]) * c;
    p.nx = P[a + 3] + (P[b + 3] - P[a + 3]) * c;
    p.nz = P[a + 4] + (P[b + 4] - P[a + 4]) * c;
    return p;
  }
  /** Is somebody on the roadway of this crossing? For cars that want to turn into the street. */
  onCrossing(node, arm) {
    const l = this.onArm.get(node * 16 + arm);
    return !!l && l.on > 0;
  }

  // ---------------------------------------------------------------- life and death
  table(zone) {
    if (abs(this.hour - this.tabH) > 0.2) {
      this.tabH = this.hour;
      this.tab.clear();
      this.fullC = curve(FULL.city, this.hour);
      this.fullH = curve(FULL.home, this.hour);
      this.fullE = curve(FULL.eve, this.hour);
      this.when = Object.fromEntries(Object.entries(WHEN).map(([k, v]) => [k, curve(v, this.hour)]));
    }
    let t = this.tab.get(zone);
    if (!t) {
      const W = WHERE[ZONE_LIST[zone]?.key] || { home: 1 };
      let a = 0;
      t = new Float64Array(PEOPLE.length);
      PEOPLE.forEach((q, i) => {
        let w = 0;
        for (const g of GROUPS) w += (W[g] || 0) * (q.w[g] || 0);
        a += w * this.when[q.t];
        t[i] = a;
      });
      if (!(a > 0)) t.fill(1);
      this.tab.set(zone, t);
    }
    return t;
  }
  full(l) {
    this.table(l.zone);
    return l.eve ? this.fullE : CITY.has(ZONE_LIST[l.zone]?.key) ? this.fullC : this.fullH;
  }
  pick(zone) {
    const t = this.table(zone),
      v = this.rng.next() * t[t.length - 1];
    let i = 0;
    while (i < t.length - 1 && t[i] < v) i++;
    return i;
  }
  /** Nobody can see a person appear at this place. */
  hidden(x, z) {
    const dx = x - this.cx,
      dz = z - this.cz,
      d = hypot(dx, dz);
    return d > this.R - 25 || (d > 6 && dx * this.fx + dz * this.fz < d * this.cone - 3);
  }
  born(l, s, lat, ty) {
    if (!this.free.length || this.count >= this.limit) return -1;
    const i = this.free.pop(),
      T = PEOPLE[ty],
      r = this.rng,
      o = i * 5;
    this.alive[i] = 1;
    this.count++;
    this.log.born++;
    this.type[i] = ty;
    this.seed[i] = r.next();
    this.k[i] = T.k;
    this.scale[i] = r.f(0.95, 1.055);
    this.r[i] = T.r;
    this.des[i] = T.speed * r.f(0.86, 1.14);
    this.mode[i] = T.arms;
    if (T.arms === ARMS.WALK && T.items.includes('phone') && r.chance(0.22)) this.mode[i] = ARMS.PHONE;
    const sk = [0xf8dac0, 0xf4cfae, 0xf0c8a4, 0xe6b48c, 0xc98f68, 0xa57452][min(5, floor(r.next() ** 1.6 * 6))];
    this.pal[o] = r.pick(T.hairs);
    const top = (this.pal[o + 1] = r.pick(T.tops));
    this.pal[o + 2] = T.match && r.next() < T.match ? top : r.pick(T.bottoms);
    this.pal[o + 3] = r.pick(T.accents);
    this.pal[o + 4] = sk;
    this.state[i] = ST.WALK;
    this.link[i] = l;
    l.cnt++;
    this.s[i] = s;
    this.lat[i] = lat;
    this.dir[i] = r.chance(0.5) ? 1 : -1;
    this.pref[i] = r.f(-0.35, 1);
    this.v[i] = this.des[i];
    this.exL[i] = null;
    this.wait[i] = -1;
    this.go[i] = 0;
    this.timer[i] = 0;
    this.mate[i] = -1;
    this.side[i] = 0;
    this.pairs[i] = 0;
    this.seat[i] = -1;
    this.queue[i] = null;
    this.stuck[i] = 0;
    this.off[i] = 0;
    this.cul[i] = 0;
    this.sit[i] = 0;
    this.phase[i] = r.f(0, 6.28);
    this.w[i] = 0;
    this.amp[i] = 0.35;
    this.skip[i] = 0;
    this.umb[i] = this.rain > 0.3 && !l.roof && this.wants(i) ? 1 : 0;
    this.vyaw[i] = 0;
    const p = this.place(l, s);
    this.x[i] = p.x + p.nx * lat;
    this.y[i] = p.y;
    this.z[i] = p.z + p.nz * lat;
    this.vx[i] = p.dx * this.dir[i] * this.v[i];
    this.vz[i] = p.dz * this.dir[i] * this.v[i];
    this.vy[i] = 0;
    this.yaw[i] = atan2(this.vx[i], this.vz[i]);
    this.hx[i] = p.dx * this.dir[i];
    this.hz[i] = p.dz * this.dir[i];
    const near = !this.hidden(this.x[i], this.z[i]);
    this.fade[i] = this.warm > 0 && !near ? 1 : 0;
    this.dfade[i] = this.warm > 0 ? 4 : near ? 0.8 : 2;
    if (this.warm > 0) this.fade[i] = 1;
    this.cell[i] = -1;
    this.enter(i);
    this.plan(i);
    return i;
  }
  kill(i) {
    if (!this.alive[i]) return;
    this.alive[i] = 0;
    this.count--;
    this.log.gone++;
    this.leaveLink(i);
    this.release(i);
    this.leaveSeat(i);
    const c = this.cell[i];
    if (c >= 0) this.unhash(i, c);
    this.cell[i] = -1;
    this.free.push(i);
    this.exL[i] = null;
    this.queue[i] = null;
    if (this.pairs[i]) for (let j = 0; j < this.cap; j++) if (this.alive[j] && this.mate[j] === i) this.freeMate(j);
    this.pairs[i] = 0;
    this.mate[i] = -1;
  }
  freeMate(j) {
    this.mate[j] = -1;
    if (this.state[j] === ST.FOLLOW) {
      this.state[j] = ST.WALK;
      if (!this.link[j] || this.link[j].gone) {
        this.kill(j);
        return;
      }
      this.exL[j] = null;
      this.plan(j);
    }
  }
  leaveSeat(i) {
    const q = this.seat[i] >= 0 ? this.seatOf[i] : null;
    if (q && q.by === i) q.by = -1;
    this.seat[i] = -1;
    const u = this.queue[i];
    if (u && this.qi[i] >= 0 && u.by[this.qi[i]] === i) u.by[this.qi[i]] = -1;
    this.queue[i] = null;
    this.qi[i] = -1;
  }
  get seatOf() {
    return (this._seat ||= new Array(this.cap).fill(null));
  }
  leaveLink(i) {
    const l = this.link[i];
    if (!l) return;
    l.cnt--;
    if (this.go[i] === 2) l.on--;
    this.go[i] = 0;
    this.link[i] = null;
  }
  toLink(i, l) {
    this.leaveLink(i);
    this.link[i] = l;
    l.cnt++;
  }
  unhash(i, c) {
    const p = this.pv[i],
      n = this.nx[i];
    if (p >= 0) this.nx[p] = n;
    else this.head[c] = n;
    if (n >= 0) this.pv[n] = p;
  }
  enter(i) {
    const c = hash(floor(this.x[i] / CELL), floor(this.z[i] / CELL)),
      o = this.cell[i];
    if (c === o) return;
    if (o >= 0) this.unhash(i, o);
    this.cell[i] = c;
    const h = this.head[c];
    this.nx[i] = h;
    this.pv[i] = -1;
    if (h >= 0) this.pv[h] = i;
    this.head[c] = i;
  }
  wants(i) {
    const T = PEOPLE[this.type[i]];
    return T.rain > 0 && this.seed[i] < T.rain * 0.92;
  }
  /** Nobody within d metres? */
  empty(x, z, d, but = -1) {
    const gx = floor(x / CELL),
      gz = floor(z / CELL),
      R = Math.ceil(d / CELL);
    for (let a = -R; a <= R; a++)
      for (let b = -R; b <= R; b++)
        for (let j = this.head[hash(gx + a, gz + b)]; j >= 0; j = this.nx[j])
          if (j !== but && (this.x[j] - x) ** 2 + (this.z[j] - z) ** 2 < d * d) return false;
    return true;
  }

  // ---------------------------------------------------------------- choice of the way
  /** Chooses where to leave the current link: its end or a branch on the way. */
  plan(i) {
    // who has entered a crossing keeps his waiting place until he walks
    const l = this.link[i],
      d = this.dir[i],
      s = this.s[i],
      r = this.rng;
    if (this.wait[i] >= 0 && l.kind !== KIND.CROSS) this.release(i);
    this.exL[i] = null;
    this.exS[i] = d > 0 ? l.len : 0;
    if (l.kind === KIND.CROSS) {
      const t = d > 0 ? l.tb : l.ta,
        q = t && this.links.get(t[0]);
      if (q) {
        this.exL[i] = q;
        this.exAt[i] = t[1];
      }
      return;
    }
    const pair = this.pairs[i] > 0;
    let end = this.follow(l, d > 0 ? 1 : 0, l.ob2 && r.chance(0.5));
    if (!end && l.ob2) end = this.follow(l, d > 0 ? 1 : 0, false) || this.follow(l, d > 0 ? 1 : 0, true);
    const M = d > 0 ? l.mb : l.ma;
    let tot = 0;
    if (end) {
      const q = end[0],
        w = 0.35 + max(0, this.towards(i, q, end[1])) * (l.kind === KIND.CORNER ? 1.5 : 3);
      tot += w;
      this.exL[i] = q;
      this.exAt[i] = end[1];
    }
    if (M)
      for (let k = 0; k < M.length; k++) {
        const q = this.links.get(M[k][0]);
        if (!q) continue;
        const at = M[k][1],
          w = 0.3 + max(0, this.towards(i, q, at));
        tot += w;
        if (r.next() * tot < w) {
          this.exL[i] = q;
          this.exAt[i] = at;
          this.exS[i] = d > 0 ? l.len : 0;
        }
      }
    for (let k = 0; k < l.br.length; k++) {
      const b = l.br[k];
      if ((b[0] - s) * d < 0.15) continue;
      const q = this.links.get(b[1]);
      if (!q) continue;
      let w = l.kind === KIND.CORNER ? 1 : q.kind === KIND.PARK ? 0.25 : 0.3;
      if (this.cul[i] === 1 && q.kind === KIND.CROSS) continue;
      w *= 0.2 + 1.8 * max(0, this.towards(i, q, b[2]));
      if (q.scr) w = w * 3 + 0.8; /* a scramble crossing is where everybody wants to go */
      tot += w;
      if (r.next() * tot < w) {
        this.exL[i] = q;
        this.exS[i] = b[0];
        this.exAt[i] = b[2];
      }
    }
    const q = this.exL[i];
    if (q?.kind === KIND.CROSS && !this.claim(i, q, this.exAt[i] > q.len / 2, pair)) {
      if (end) {
        this.exL[i] = end[0];
        this.exAt[i] = end[1];
        this.exS[i] = d > 0 ? l.len : 0;
      } else {
        this.exL[i] = null;
        this.exS[i] = d > 0 ? l.len : 0;
      }
    }
  }
  /** How well does entering link q at arc position `at` fit the general heading of i? -1..1, longer memory than one street. */
  towards(i, q, at) {
    const f = at > q.len / 2 ? -1 : 1;
    return (q.ux * this.hx[i] + q.uz * this.hz[i]) * f;
  }
  /** Waiting places at a crossing, in rows behind the kerb. */
  claim(i, q, far, pair) {
    const Q = far ? q.q1 : q.q0,
      rows = far ? q.r1 : q.r0,
      n = q.cols,
      c0 = floor(this.rng.next() * n);
    for (let r = 0; r < rows; r++)
      for (let c = 0; c < n; c++) {
        const k = r * n + ((c + c0) % n);
        if (Q[k] >= 0) continue;
        if (pair && n > 1) {
          const m = (c + c0) % n;
          if (m + 1 >= n || Q[k + 1] >= 0) continue;
          Q[k + 1] = i;
        }
        Q[k] = i;
        this.wait[i] = k;
        (this.wl ||= new Array(this.cap).fill(null))[i] = q;
        return true;
      }
    return false;
  }
  release(i) {
    const q = this.wl?.[i];
    if (q) {
      for (const Q of [q.q0, q.q1]) for (let k = 0; k < Q.length; k++) if (Q[k] === i) Q[k] = -1;
      this.wl[i] = null;
    }
    this.wait[i] = -1;
  }
  /** Step over to the planned link. */
  pass(i) {
    const o = this.link[i];
    let q = this.exL[i],
      at = this.exAt[i];
    if (!q || q.gone) {
      this.turn(i);
      return;
    }
    const d = this.dir[i];
    let nd = at < 0.3 ? 1 : at > q.len - 0.3 ? -1 : 0;
    const p0 = this.place(o, this.s[i]),
      hx = p0.dx * d,
      hz = p0.dz * d;
    this.toLink(i, q);
    this.s[i] = at;
    const p = this.place(q, at);
    if (!nd) {
      const f = (p.dx * hx + p.dz * hz) * 0.8 + (p.dx * this.hx[i] + p.dz * this.hz[i]) * 0.7;
      nd = f + this.rng.f(-0.35, 0.35) > 0 ? 1 : -1;
    }
    this.dir[i] = nd;
    const n2 = p.nx * p.nx + p.nz * p.nz;
    this.lat[i] = clamp(((this.x[i] - p.x) * p.nx + (this.z[i] - p.z) * p.nz) / n2, q.elo - 2.2, q.ehi + 2.2);
    const e = 0.97;
    this.hx[i] = this.hx[i] * e + hx * (1 - e);
    this.hz[i] = this.hz[i] * e + hz * (1 - e);
    const m = hypot(this.hx[i], this.hz[i]) || 1;
    this.hx[i] /= m;
    this.hz[i] /= m;
    if (q.kind !== KIND.CROSS) this.cul[i] = 0;
    if (this.rng.chance(0.3)) this.pref[i] = this.rng.f(-0.35, 1);
    this.plan(i);
  }
  turn(i) {
    this.release(i);
    this.dir[i] = -this.dir[i];
    this.hx[i] = -this.hx[i];
    this.hz[i] = -this.hz[i];
    this.log.turned++;
    this.plan(i);
  }

  // ---------------------------------------------------------------- one decision step
  step(i, T) {
    const dx = this.x[i] - this.cx,
      dz = this.z[i] - this.cz,
      d2 = dx * dx + dz * dz,
      R = this.R + 18;
    if (d2 > R * R) {
      this.kill(i);
      return;
    }
    const near = d2 < 90 * 90,
      st = this.state[i],
      U = PEOPLE[this.type[i]];
    const open = this.rain > 0.3 && st !== ST.SIT && !this.link[i]?.roof && this.wants(i) ? 1 : 0;
    this.umb[i] += clamp(open - this.umb[i], -T * 1.5, T * 1.5);
    this.r[i] = U.r + this.umb[i] * 0.16;
    let sitT = 0;
    if (this.fade[i] < 1 || this.dfade[i] < 0) {
      this.fade[i] += this.dfade[i] * T;
      if (this.fade[i] >= 1) this.fade[i] = 1;
      else if (this.dfade[i] < 0 && this.fade[i] <= 0) {
        this.kill(i);
        return;
      }
    }
    if (st === ST.WALK) this.walk(i, T, near);
    else if (st === ST.FOLLOW) this.trail(i, T);
    else if (st === ST.STAND || st === ST.SIT) {
      this.vx[i] = (this.tx[i] - this.x[i]) / T;
      this.vy[i] = (this.ty[i] - this.y[i]) / T;
      this.vz[i] = (this.tz[i] - this.z[i]) / T;
      this.v[i] = 0;
      this.face(i, this.tyaw[i], T, 4);
      if (st === ST.SIT) sitT = 1;
      this.timer[i] -= T;
      if (this.timer[i] < 0) {
        if (st === ST.SIT) {
          this.timer[i] = 0;
          sitT = 0;
          if (this.sit[i] < 0.05) this.up(i);
        } else this.up(i);
      }
    } else if (st === ST.QUEUE) this.line(i, T);
    else if (st === ST.GOTO) this.gotoStep(i, T);
    if (!this.alive[i]) return;
    this.sit[i] += clamp(sitT - this.sit[i], -T * 2, T * 2);
    const sp = hypot(this.vx[i], this.vz[i]),
      k = this.k[i] * this.scale[i],
      run = U.arms === ARMS.RUN,
      a =
        sp < 0.12
          ? 0
          : clamp(run ? 0.32 + (0.17 * sp) / k : 0.13 + (0.165 * sp) / k, 0, U.top === 'kimono' ? 0.3 : 0.85);
    this.amp[i] += clamp(a - this.amp[i], -T * 2.4, T * 2.4);
    this.w[i] =
      this.amp[i] > 0.04 ? min(19, (2 * PI * sp) / (3.6 * k * sin(max(0.12, this.amp[i])) * (run ? 1.45 : 1))) : 0;
    this.enter(i);
  }
  face(i, yaw, T, rate) {
    let d = yaw - this.yaw[i];
    d -= 2 * PI * Math.round(d / (2 * PI));
    this.vyaw[i] = clamp(d / T, -rate, rate);
  }
  /** Velocity that leads to the point within this step, limited so that nobody jumps. */
  head2(i, x, y, z, T, vm) {
    let vx = (x - this.x[i]) / T,
      vz = (z - this.z[i]) / T;
    const v = hypot(vx, vz);
    if (v > vm) {
      vx *= vm / v;
      vz *= vm / v;
    }
    this.vx[i] = vx;
    this.vz[i] = vz;
    this.vy[i] = clamp((y - this.y[i]) / T, -3, 3);
    if (v > 0.2) this.face(i, atan2(vx, vz), T, 5.5);
    else this.vyaw[i] *= 0.5;
    return v > vm ? v - vm : 0;
  }
  walk(i, T, near) {
    let l = this.link[i];
    if (!l || l.gone) {
      this.kill(i);
      return;
    }
    let v = this.des[i],
      d = this.dir[i],
      stop = Infinity;
    const U = PEOPLE[this.type[i]],
      cross = l.kind === KIND.CROSS;
    let hold = false;
    const pl = max(0.05, l.hi - l.lo);
    let want = clamp((l.lo + l.hi) / 2 + (d * this.pref[i] * pl) / 2, l.lo, l.hi);
    if (this.pairs[i]) want = clamp(want, l.elo + 0.66, max(l.elo + 0.66, l.ehi - 0.66));
    if (cross) {
      const kin = d > 0 ? l.k0 : l.len - l.k1,
        along = d > 0 ? this.s[i] : l.len - this.s[i],
        road = l.k1 - l.k0;
      if (this.go[i] === 0) {
        // still on the pavement
        const k = this.wait[i],
          row = k >= 0 ? floor(k / l.cols) : 0,
          col = k >= 0 ? k % l.cols : 0;
        if (k >= 0) want = l.cols > 1 ? l.lo + ((l.hi - l.lo) * (col + 0.5)) / l.cols : 0;
        const need = (road + max(0, kin - along)) / max(v, 1.85) + (l.arm < 0 ? 3 : 2),
          left = l.sig ? this.leftOf(l) : 1e9,
          ok = l.sig
            ? left > need && (!this.clear || this.clear(l, d > 0))
            : !l.yield || !this.clear || this.clear(l, d > 0);
        if (ok) {
          if (along >= kin - 0.05) {
            this.go[i] = 2;
            l.on++;
            this.release(i);
            this.log.crossed++;
          }
        } else {
          hold = true;
          const at = kin - U.front - 0.12 - row * 0.62;
          stop = max(0, at - along);
          this.timer[i] += T;
          if (this.timer[i] > (l.scr ? 125 : 75) + this.seed[i] * 50 && !this.pairs[i]) {
            this.timer[i] = 0;
            this.cul[i] = 1;
            this.release(i);
            const t = d > 0 ? l.ta : l.tb,
              q = t && this.links.get(t[0]);
            if (q) {
              this.exL[i] = q;
              this.exAt[i] = t[1];
              this.dir[i] = -d;
              this.exS[i] = d > 0 ? 0 : l.len;
              d = -d;
              hold = false;
              stop = Infinity;
            }
          }
        }
      }
      if (this.go[i] === 2) {
        const rest = d > 0 ? l.k1 - this.s[i] : this.s[i] - l.k0;
        if (rest <= 0) {
          this.go[i] = 1;
          l.on--;
          this.timer[i] = 0;
        } else if (l.sig) {
          const left = this.leftAll(l);
          v = clamp(rest / max(0.3, left - 0.6), v, left > 0 ? 2.3 : 2.6);
          if (left <= 0 && rest > 0.5) this.log.late += T;
        }
      }
    }
    // --- people and things in the way
    if (near) {
      const p = this.place(l, this.s[i]),
        hx = p.dx * d,
        hz = p.dz * d,
        nl = 1 / (hypot(p.nx, p.nz) || 1),
        lx = p.nx * nl,
        lz = p.nz * nl,
        X = this.x[i],
        Z = this.z[i],
        r = this.r[i],
        gx = floor(X / CELL),
        gz = floor(Z / CELL),
        Y = this.y[i],
        me = this.mate[i];
      let push = 0,
        lim = Infinity,
        low = -Infinity,
        high = Infinity;
      for (let a = -1; a <= 1; a++)
        for (let b = -1; b <= 1; b++)
          for (
            let j = this.head[hash(gx + a + Math.round(hx * 0.9), gz + b + Math.round(hz * 0.9))];
            j >= 0;
            j = this.nx[j]
          ) {
            if (j === i || j === me || this.mate[j] === i) continue;
            const ex = this.x[j] - X,
              ez = this.z[j] - Z,
              al = ex * hx + ez * hz,
              ac = ex * lx + ez * lz,
              rr = r + this.r[j];
            if (al < -rr || al > 3 || abs(ac) > rr + 0.25 || abs(this.y[j] - Y) > 1.5) continue;
            const va = this.vx[j] * hx + this.vz[j] * hz,
              gap = al - U.front - PEOPLE[this.type[j]].front * 0.8,
              ov =
                rr +
                0.1 +
                (this.state[j] === ST.STAND || this.state[j] === ST.QUEUE
                  ? -sideOf(ac, (l.lo + l.hi) / 2 - this.lat[i] - ac)
                  : -abs(ac)),
              still = this.state[j] === ST.STAND || this.state[j] === ST.QUEUE,
              sg = still
                ? (l.lo + l.hi) / 2 > this.lat[i] + ac
                  ? 1
                  : -1
                : abs(ac) < 0.12
                  ? va < -0.2
                    ? d
                    : this.seed[i] > 0.5
                      ? 1
                      : -1
                  : ac > 0
                    ? -1
                    : 1;
            if (ov <= -0.15) continue;
            if (still) {
              const y = this.lat[i] + ac + sg * (rr + 0.12);
              if (sg > 0) low = max(low, y);
              else high = min(high, y);
            }
            if (ov <= 0) continue; // round somebody who stands: a fixed line past him
            if (still) {
              /* see above */
            } else if (al < rr * 0.7) push += sg * ov * 0.9;
            else if (va < v - 0.12) push += sg * ov * (1.35 - al / 3);
            if (al > 0.12 && ov > 0.16) {
              if (va > -0.2) lim = min(lim, max(0, va + gap * 1.3));
              else if (gap < 0.5) lim = min(lim, 0.45);
            }
          }
      if (l.obs && !hold) {
        const O = l.obs,
          s = this.s[i],
          y = this.lat[i];
        for (let o = 0; o < O.length; o += 4) {
          const a = d > 0 ? O[o] - s : s - O[o + 1],
            b = d > 0 ? O[o + 1] - s : s - O[o];
          if (b < -0.1 || a > 3.4) continue;
          const l0 = O[o + 2] - r,
            l1 = O[o + 3] + r;
          if (want < l0 || want > l1) {
            if (y <= l0 || y >= l1) continue;
          }
          const up = l1 <= l.ehi - 0.05,
            dn = l0 >= l.elo + 0.05;
          let t = want;
          if (up && (!dn || abs(l1 - y) < abs(l0 - y))) t = l1 + 0.04;
          else if (dn) t = l0 - 0.04;
          else t = l1 - l.ehi < l.elo - l0 ? l.ehi : l.elo;
          want = t;
        }
      }
      want += clamp(push, -1.1, 1.1);
      if (low > want) want = low;
      if (high < want) want = high;
      want = clamp(want, l.elo, l.ehi);
      if (
        l.kind === KIND.LANE &&
        this.carNear &&
        (want < l.lo || want > l.hi || this.lat[i] < l.lo - 0.1 || this.lat[i] > l.hi + 0.1) &&
        this.carNear(l.edge, this.s[i] / l.len)
      ) {
        if (want < l.lo || want > l.hi) lim = 0;
        want = clamp(want, l.lo, l.hi);
      }
      /* narrow street: a car comes, so nobody walks round anything; he steps to the edge and waits until it has passed */ if (
        lim < v &&
        !(cross && this.go[i] === 2 && lim < 0.8)
      ) {
        v = max(lim, 0);
        this.stuck[i] += T;
        if (this.stuck[i] > 5) {
          v = max(v, 0.5);
          if (this.stuck[i] > 7) this.stuck[i] = 0;
        }
      } else this.stuck[i] = max(0, this.stuck[i] - T);
    }
    if (hold) {
      v = min(v, stop * 2.2);
      if (stop < 0.06) v = 0;
    }
    const dv = v - this.v[i];
    this.v[i] += clamp(dv, -4 * T, 2.2 * T);
    v = this.v[i];
    const sl = v * T;
    this.s[i] += d * sl;
    this.lat[i] += clamp(want - this.lat[i], -(0.25 + 0.55 * v) * T, (0.25 + 0.55 * v) * T);
    if (near) {
      const p = this.place(l, this.s[i]),
        nl = 1 / (hypot(p.nx, p.nz) || 1);
      this.apart(i, p.nx * nl, p.nz * nl);
      this.lat[i] = clamp(this.lat[i] + this.ax * T, l.elo, l.ehi);
      if (!hold) this.s[i] = clamp(this.s[i] + d * clamp(this.al * d, -v * 0.8, 0.5) * T, 0, l.len);
    }
    if (!hold && (this.s[i] - this.exS[i]) * d >= 0) {
      this.pass(i);
      l = this.link[i];
      if (!l) return;
    }
    const p = this.place(l, this.s[i]),
      late = this.head2(i, p.x + p.nx * this.lat[i], p.y, p.z + p.nz * this.lat[i], T, max(v, 0.3) * 1.3 + 0.35);
    if (late > 0.5 && this.s[i] - d * late * T - 0.02 > 0 && this.s[i] - d * late * T < l.len)
      this.s[i] -= this.dir[i] * min(late * T, sl);
    if (hold && v < 0.1) this.face(i, atan2(p.dx * d, p.dz * d), T, 4);
    if (l.seats && near && U.sit && !this.pairs[i] && this.umb[i] < 0.1 && this.rng.chance(0.004 * U.sit * T * 9))
      for (const q of l.seats)
        if (q.by < 0 && abs(q.s - this.s[i]) < 1.2) {
          this.take(i, q, false);
          break;
        }
  }
  /** Bodies that touch are moved apart: writes the push across and along the way (metres per second) to ax, al. */
  apart(i, nx, nz) {
    this.ax = this.al = 0;
    const X = this.x[i],
      Z = this.z[i],
      gx = floor(X / CELL),
      gz = floor(Z / CELL);
    for (let a = -1; a <= 1; a++)
      for (let b = -1; b <= 1; b++)
        for (let j = this.head[hash(gx + a, gz + b)]; j >= 0; j = this.nx[j]) {
          if (j === i) continue;
          const ex = X - this.x[j],
            ez = Z - this.z[j],
            m = this.r[i] + this.r[j] - 0.06,
            d2 = ex * ex + ez * ez;
          if (d2 >= m * m || abs(this.y[j] - this.y[i]) > 1.2) continue;
          const d = Math.sqrt(d2),
            f = (1 - d / m) * 2.6,
            ux = d > 0.02 ? ex / d : i < j ? nx : -nx,
            uz = d > 0.02 ? ez / d : i < j ? nz : -nz;
          this.ax += (ux * nx + uz * nz) * f;
          this.al += (uz * nx - ux * nz) * f;
        }
    this.ax = clamp(this.ax, -1, 1);
    this.al = clamp(this.al, -0.7, 0.7);
  }
  leftOf(l) {
    const S = l.sig;
    if (S.arm >= 0) return walkLeft(S.plan, S.arm, this.time);
    let m = 1e9;
    for (let k = 0; k < S.n; k++) m = min(m, walkLeft(S.plan, k, this.time));
    return m;
  }
  /** Rest of the green time including the blinking part, 0 when red. */
  leftAll(l) {
    const S = l.sig;
    if (S.arm >= 0) return openLeft(S.plan, S.arm, this.time);
    let m = 1e9;
    for (let k = 0; k < S.n; k++) m = min(m, openLeft(S.plan, k, this.time));
    return m;
  }
  /** Companion: keeps beside the leader, behind him where the way is narrow. */
  trail(i, T) {
    const m = this.mate[i],
      l = m >= 0 && this.alive[m] ? this.link[m] : null;
    if (!l || (this.x[m] - this.x[i]) ** 2 + (this.z[m] - this.z[i]) ** 2 > 64) {
      this.freeMate(i);
      return;
    }
    if (l !== this.link[i]) this.toLink(i, l);
    if ((this.x[i] - this.cx) ** 2 + (this.z[i] - this.cz) ** 2 < 8100) {
      const p = this.place(l, this.s[i]),
        nl = 1 / (hypot(p.nx, p.nz) || 1);
      this.apart(i, p.nx * nl, p.nz * nl);
      this.off[i] = clamp(this.off[i] * (1 - 0.7 * T) + this.ax * T, -0.8, 0.8);
    }
    const d = this.dir[m],
      beside = l.ehi - l.elo > 1.25,
      side =
        l.cols > 1 && this.wait[m] >= 0
          ? abs(this.side[i])
          : this.side[i] /* at the kerb pairs hold places k and k + 1 */,
      lat = beside
        ? clamp(this.lat[m] + side + this.off[i], l.elo, l.ehi)
        : clamp(this.lat[m] + this.off[i], l.elo, l.ehi),
      s = this.s[m] - (beside && abs(lat - this.lat[m]) > 0.52 ? 0.12 : 0.85) * d;
    this.dir[i] = d;
    this.s[i] = clamp(s, 0, l.len);
    this.lat[i] = lat;
    const p = this.place(l, s);
    this.v[i] = this.v[m];
    this.head2(i, p.x + p.nx * lat, p.y, p.z + p.nz * lat, T, this.des[m] * 1.25 + 0.5);
    if (this.v[m] < 0.1) this.face(i, this.yaw[m], T, 4);
  }

  // ---------------------------------------------------------------- standing, sitting, queueing
  take(i, q, now) {
    q.by = i;
    this.seat[i] = 1;
    this.seatOf[i] = q;
    this.release(i);
    this.tx[i] = q.x + sin(q.yaw) * 0.04;
    this.ty[i] = q.y;
    this.tz[i] = q.z + cos(q.yaw) * 0.04;
    this.tyaw[i] = q.yaw;
    this.timer[i] = this.rng.f(50, 260);
    this.s[i] = q.s;
    this.lat[i] = q.lat;
    if (this.mode[i] === ARMS.CARRY || this.mode[i] === ARMS.BAG) this.mode[i] = ARMS.WALK;
    if (now) {
      this.state[i] = ST.SIT;
      this.sit[i] = 1;
      this.settle(i);
    } else this.state[i] = ST.GOTO;
  }
  settle(i) {
    this.x[i] = this.tx[i];
    this.y[i] = this.ty[i];
    this.z[i] = this.tz[i];
    this.yaw[i] = this.tyaw[i];
    this.vx[i] = this.vy[i] = this.vz[i] = this.v[i] = 0;
    this.amp[i] = 0;
    this.enter(i);
  }
  /** Back to the stream of walkers. */
  up(i) {
    this.leaveSeat(i);
    const U = PEOPLE[this.type[i]],
      l = this.link[i];
    if (!l || l.gone) {
      this.kill(i);
      return;
    }
    this.mode[i] = U.arms;
    this.state[i] = ST.GOTO;
    const p = this.place(l, this.s[i]);
    this.lat[i] = clamp(this.lat[i], l.lo, l.hi);
    this.tx[i] = p.x + p.nx * this.lat[i];
    this.ty[i] = p.y;
    this.tz[i] = p.z + p.nz * this.lat[i];
  }
  gotoStep(i, T) {
    const dx = this.tx[i] - this.x[i],
      dz = this.tz[i] - this.z[i],
      d = hypot(dx, dz),
      v = min(this.des[i] * 0.8, 1.1);
    if (d < v * T + 0.02) {
      const q = this.seat[i] >= 0 ? this.seatOf[i] : null;
      if (q) {
        this.state[i] = ST.SIT;
        return;
      }
      this.state[i] = ST.WALK;
      this.timer[i] = 0;
      this.v[i] = v;
      if (this.link[i] && !this.link[i].gone) this.plan(i);
      else this.kill(i);
      return;
    }
    this.vx[i] = (dx / d) * v;
    this.vz[i] = (dz / d) * v;
    this.vy[i] = clamp((this.ty[i] - this.y[i]) / max(T, d / v), -2, 2);
    this.face(i, atan2(dx, dz), T, 6);
    this.v[i] = v;
  }
  line(i, T) {
    const q = this.queue[i];
    let k = this.qi[i];
    if (!q || q.l.gone) {
      this.kill(i);
      return;
    }
    if (k > 0 && q.by[k - 1] < 0) {
      q.by[k] = -1;
      this.qi[i] = --k;
      q.by[k] = i;
    }
    this.timer[i] -= T;
    if (k === 0 && this.timer[i] < 0) {
      q.by[0] = -1;
      this.queue[i] = null;
      this.qi[i] = -1;
      this.s[i] = q.spots[0];
      this.lat[i] = 0;
      this.up(i);
      return;
    }
    const p = this.place(q.l, q.spots[k]),
      x = p.x + p.nx * q.lat,
      z = p.z + p.nz * q.lat,
      dx = p.dx,
      dz = p.dz;
    this.head2(i, x, p.y, z, T, 0.8);
    this.v[i] = 0;
    if (hypot(x - this.x[i], z - this.z[i]) < 0.1)
      this.face(i, atan2(dx * q.dir, dz * q.dir) + (this.seed[i] - 0.5) * 0.5, T, 3);
  }
  /** Two to four people talking beside the stream (where two can still pass each other next to them), or one alone with a phone at the back of the sidewalk. */
  chat(l, s, n) {
    const back = l.kind === KIND.WALK || l.kind === KIND.LANE ? l.side : this.rng.sign(),
      room = l.ehi - l.elo;
    if (
      room < (n > 1 ? 2.62 + 0.14 * n : 1.9) ||
      l.kind === KIND.STAIR ||
      l.kind === KIND.CROSS ||
      l.kind === KIND.CORNER ||
      l.kind === KIND.LANE
    )
      return 0;
    const R = n > 1 ? 0.36 + 0.07 * n : 0,
      lat = back > 0 ? l.ehi - 0.18 - R : l.elo + 0.18 + R;
    if (this.blocked(l, s, lat, R + 0.4) || this.blocked(l, s, lat - back * (R + 1.05), 0.75)) return 0;
    const p = this.place(l, s),
      x = p.x + p.nx * lat,
      z = p.z + p.nz * lat,
      y = p.y,
      nx = p.nx,
      nz = p.nz;
    if (!this.empty(x, z, R + 0.75)) return 0;
    const a0 = this.rng.f(0, 6.28),
      t = this.rng.f(40, 240);
    let m = 0;
    for (let k = 0; k < n; k++) {
      let ty = this.pick(l.zone);
      for (let g = 0; g < 6 && (PEOPLE[ty].arms === ARMS.RUN || PEOPLE[ty].front > 0.6); g++) ty = this.pick(l.zone);
      const i = this.born(l, s, lat, ty);
      if (i < 0) return m;
      m++;
      this.release(i);
      const a = a0 + (k * 2 * PI) / n;
      this.state[i] = ST.STAND;
      this.exL[i] = null;
      this.tx[i] = x + sin(a) * R;
      this.tz[i] = z + cos(a) * R;
      this.ty[i] = y;
      this.tyaw[i] = n > 1 ? a + PI + this.rng.f(-0.25, 0.25) : atan2(-nx * back, -nz * back) + this.rng.f(-0.7, 0.7);
      this.timer[i] = t + this.rng.f(0, 3);
      const T = PEOPLE[ty];
      if (n > 1) {
        if (T.arms === ARMS.WALK || T.arms === ARMS.BAG) this.mode[i] = k % 2 ? ARMS.FOLD : ARMS.TALK;
      } else if (T.items.includes('camera')) this.mode[i] = ARMS.CAMERA;
      else if (T.items.includes('phone')) this.mode[i] = ARMS.PHONE;
      this.settle(i);
    }
    return m;
  }
  blocked(l, s, lat, r) {
    const O = l.obs;
    if (O)
      for (let o = 0; o < O.length; o += 4)
        if (s > O[o] - r && s < O[o + 1] + r && lat > O[o + 2] - r && lat < O[o + 3] + r) return true;
    return false;
  }

  // ---------------------------------------------------------------- how many people
  dist(l) {
    const dx = l.mx - this.cx,
      dz = l.mz - this.cz,
      u = clamp(-(dx * l.ux + dz * l.uz), -l.rad, l.rad);
    return hypot(dx + l.ux * u, dz + l.uz * u);
  }
  /** How many people link l should have, before the limit of the whole crowd is applied (gs). */
  target(l) {
    if (l.kind === KIND.CROSS || !(l.dens > 0)) return 0;
    const d = this.dist(l);
    if (d > this.R) return 0;
    const w = d < 110 ? 1 : 1 - (0.55 + 0.4 * (1 - this.gs)) * ((d - 110) / (this.R - 110)),
      inside = l.len > 60 ? min(1, (this.R - d + 40) / l.len) : 1;
    return l.dens * l.len * inside * this.full(l) * w * this.demand * (this.rain > 0.3 && !l.roof ? 0.7 : 1);
  }
  ration(sum) {
    this.gs = sum > 0 ? min(1, (this.limit * 0.93) / sum) : 1;
    this.goal = sum * this.gs * 1.12 + 20;
  }
  /** Looks at n links and corrects the number of people on them. */
  populate(n) {
    const L = this.list;
    if (!L.length) return;
    for (; n > 0; n--) {
      if (this.scan >= L.length) {
        this.scan = 0;
        this.ration(this.sum);
        this.sum = 0;
      }
      const l = L[this.scan++],
        t = this.target(l);
      if (!(t > 0)) continue;
      this.sum += t;
      const want = floor(t * this.gs + l.h);
      if (l.cnt < want && (this.count < this.goal || this.warm > 0)) {
        let k = this.warm > 0 ? want - l.cnt : min(3, want - l.cnt);
        while (k-- > 0) k -= this.seedOn(l);
      } else if (l.cnt > want * (this.count > this.goal ? 1.1 : 1.7) + 3 && !(this.warm > 0)) this.thin(l);
    }
  }
  /** New place or new streets while nobody looks: measure first, take away what is too much, then fill up. */
  refill() {
    const L = this.list;
    for (let g = 0; g < 3; g++) {
      let s = 0;
      for (const l of L) s += this.target(l);
      this.ration(s);
    }
    for (let i = 0; i < this.cap; i++) {
      if (!this.alive[i]) continue;
      const l = this.link[i],
        far = (this.x[i] - this.cx) ** 2 + (this.z[i] - this.cz) ** 2 > (this.R + 18) ** 2;
      if (
        far ||
        (l &&
          this.state[i] === ST.WALK &&
          !this.pairs[i] &&
          l.kind !== KIND.CROSS &&
          l.cnt > this.target(l) * this.gs * 1.15 + 1)
      )
        this.kill(i);
    }
    this.scan = 0;
    this.sum = 0;
    this.populate(L.length);
    this.furnish(max(this.seats.length, this.queues.length * 5));
  }
  seedOn(l) {
    const r = this.rng;
    let s = 0,
      ok = false;
    for (let g = 0; g < 5 && !ok; g++) {
      s = r.f(0, l.len);
      const p = this.place(l, s),
        d = hypot(p.x - this.cx, p.z - this.cz);
      ok = d < this.R + 8 && (this.warm > 0 ? d > 1.6 : this.hidden(p.x, p.z) || (d > 230 && r.chance(0.3)));
    }
    if (!ok) return 0;
    const u = r.next();
    if (u > 0.86) {
      const n = u > 0.955 ? 1 : 2 + floor(r.next() * r.next() * 3),
        m = this.chat(l, s, n);
      if (m) return m - 1;
    }
    const lat = r.f(l.lo, l.hi),
      p = this.place(l, s),
      x = p.x + p.nx * lat,
      z = p.z + p.nz * lat;
    if (this.blocked(l, s, lat, 0.3) || !this.empty(x, z, 0.75)) return 0;
    const ty = this.pick(l.zone),
      i = this.born(l, s, lat, ty);
    if (i < 0) return 0;
    const T = PEOPLE[ty];
    if (
      r.chance(T.id.includes('child') || T.id === 'person_kid_play' ? 0.75 : 0.24) &&
      T.arms !== ARMS.RUN &&
      T.front < 0.6 &&
      T.back < 0.6
    ) {
      let mt = T.k < 0.8 ? this.adult(l.zone) : this.pick(l.zone);
      if (PEOPLE[mt].arms === ARMS.RUN || PEOPLE[mt].front > 0.6 || PEOPLE[mt].back > 0.6) return 0;
      const side = (lat > (l.lo + l.hi) / 2 ? -1 : 1) * 0.64,
        own = clamp(lat + side, l.elo, l.ehi),
        beside = abs(own - lat) > 0.52,
        j = this.born(l, beside ? s : clamp(s - 0.85 * this.dir[i], 0, l.len), beside ? own : lat, mt),
        a = i;
      if (j < 0) return 0;
      this.release(i);
      this.release(j);
      this.state[j] = ST.FOLLOW;
      this.mate[j] = a;
      this.side[j] = side;
      this.pairs[a] = 1;
      this.des[a] = min(this.des[a], this.des[j]) * 0.95;
      this.exL[j] = null;
      this.plan(a);
      return 1;
    }
    return 0;
  }
  /** Benches and bus stops: looks at n of them and fills the places that should be taken. */
  furnish(n) {
    const S = this.seats,
      Q = this.queues,
      r = this.rng,
      dry = this.rain < 0.3;
    for (let g = 0; g < n && S.length && dry; g++) {
      const q = S[(this.si = (this.si + 1) % S.length)];
      if (
        q.by >= 0 ||
        q.l.gone ||
        hash01(q.x * 10, q.z * 10, this.time / 240) > 0.45 * this.full(q.l) * this.demand ||
        hypot(q.x - this.cx, q.z - this.cz) > this.R ||
        !(this.warm > 0 || this.hidden(q.x, q.z))
      )
        continue;
      let ty = this.pick(q.l.zone);
      for (let k = 0; k < 6 && !PEOPLE[ty].sit; k++) ty = this.pick(q.l.zone);
      if (!PEOPLE[ty].sit) continue;
      const i = this.born(q.l, q.s, q.lat, ty);
      if (i >= 0) this.take(i, q, true);
    }
    for (let g = 0; g < n && Q.length; g++) {
      const q = Q[(this.ui = (this.ui + 1) % Q.length)],
        l = q.l;
      let k = 0;
      while (k < q.by.length && q.by[k] >= 0) k++;
      if (
        l.gone ||
        k >= q.by.length ||
        k >= (1 + 6 * hash01(l.id, this.time / 90)) * this.full(l) * this.demand * (0.5 + min(1, l.dens * 3))
      )
        continue;
      const p = this.place(l, q.spots[k]),
        x = p.x + p.nx * q.lat,
        y = p.y,
        z = p.z + p.nz * q.lat,
        yaw = atan2(p.dx * q.dir, p.dz * q.dir);
      if (hypot(x - this.cx, z - this.cz) > this.R || !(this.warm > 0 || this.hidden(x, z))) continue;
      const i = this.born(l, q.spots[k], q.lat, this.pick(l.zone));
      if (i < 0) return;
      this.release(i);
      q.by[k] = i;
      this.queue[i] = q;
      this.qi[i] = k;
      this.state[i] = ST.QUEUE;
      this.exL[i] = null;
      this.timer[i] = r.f(8, 60);
      if (PEOPLE[this.type[i]].items.includes('phone')) this.mode[i] = ARMS.PHONE;
      this.tx[i] = x;
      this.ty[i] = y;
      this.tz[i] = z;
      this.tyaw[i] = yaw;
      this.settle(i);
    }
  }
  adult(zone) {
    for (let g = 0; g < 8; g++) {
      const t = this.pick(zone);
      if (PEOPLE[t].k > 0.85 && PEOPLE[t].front < 0.6 && PEOPLE[t].back < 0.6 && PEOPLE[t].arms !== ARMS.RUN) return t;
    }
    return PEOPLE.length - 2;
  }
  /** Takes one person off a crowded link where nobody sees it. */
  thin(l) {
    for (let g = 0; g < 12; g++) {
      const i = floor(this.rng.next() * this.cap);
      if (this.alive[i] && this.link[i] === l && this.hidden(this.x[i], this.z[i])) {
        this.kill(i);
        return;
      }
    }
  }

  // ---------------------------------------------------------------- frame
  view(x, y, z, fx, fz, cone) {
    const jump = hypot(x - this.cx, z - this.cz) > 70;
    this.cx = x;
    this.cy = y;
    this.cz = z;
    this.fx = fx;
    this.fz = fz;
    this.cone = cone;
    if (jump) {
      this.warm = max(this.warm, 1.2);
      this.passes = 2;
    }
    return jump;
  }
  update(dt, time) {
    this.time = time;
    if (this.warm > 0) {
      if (this.passes > 0) {
        this.passes--;
        this.refill();
      } else this.populate(200);
      this.warm -= max(dt, 0.004);
    } else if (dt > 0) {
      this.populate(24);
      this.furnish(2);
    }
    if (!(dt > 0)) return;
    const n = this.cap,
      A = this.alive;
    for (let i = 0; i < n; i++) {
      if (!A[i]) continue;
      this.x[i] += this.vx[i] * dt;
      this.y[i] += this.vy[i] * dt;
      this.z[i] += this.vz[i] * dt;
      this.yaw[i] += this.vyaw[i] * dt;
      this.phase[i] += this.w[i] * dt;
    }
    const T = max(TICK, dt),
      m = Math.ceil((n * dt) / T);
    for (let k = 0; k < m; k++) {
      const i = this.cursor;
      this.cursor = i + 1 >= n ? 0 : i + 1;
      if (!A[i]) continue;
      if (this.skip[i]) {
        this.skip[i] = 0;
        continue;
      }
      const far = (this.x[i] - this.cx) ** 2 + (this.z[i] - this.cz) ** 2 > 22500;
      this.skip[i] = far ? 1 : 0;
      this.step(i, far ? T * 2 : T);
    } // far people decide half as often
  }
}
