// Road traffic. Left-hand traffic that obeys the lane network of the streamed tiles.
//   core/lanegraph.js    lanes and junction paths, kept in step with the visible tiles
//   traffic-sim.js       the drivers: following, signals, priority, lane changes, bus stops, level crossings (pure JS, tested in node)
//   traffic-cars.js      drawing of the vehicles      traffic-lights.js  lamps after dark
//   traffic-far.js       flow on expressways and main roads beyond the simulated radius, to 8 km
//   traffic-ride.js      ride-along camera
// For other systems:
//   app.traffic.near(x, z, r, n)      vehicles within r metres, nearest first: { slot, id, x, y, z, yaw, speed (m/s), len, wid, hgt, state, d }
//   app.traffic.info(slot)            the same record for one vehicle
//   app.traffic.yieldTo(fn)           fn(nodeId, arm) -> true while somebody is on the zebra of that arm: turning vehicles wait
//   app.traffic.zebraClear(nodeId, arm)  false while a vehicle is too close to stop, for people at crossings without signals
//   app.traffic.signalLeft(nodeId, arm)  seconds until the arm turns red (<= 3 yellow, 0 red), null when the node has no signals
//   app.traffic.follow(what, mode)    what: 'near' (default), a vehicle id such as 'bus_city', a slot or a record; mode: chase | driver | side | above. null ends it
//   app.traffic.stats()               counts, mean speed, milliseconds per frame
//   app.traffic.visible / .density    switch and factor for the amount of traffic (1 = normal)
// Level crossings: the barriers decide (app.railways.closed), where there are none the timetable does (app.trains.crossing).
import * as THREE from 'three';
import { G } from '../engine/globals.js';
import { LaneGraph } from '../../core/lanegraph.js';
import { pointOn, withObstacles } from '../../core/lanes.js';
import { RANGE } from '../../core/constants.js';
import { TrafficSim, typesFrom } from './traffic-sim.js';
import { CarPool, LOD } from './traffic-cars.js';
import { CarLights } from './traffic-lights.js';
import { FarFlow } from './traffic-far.js';
import { CarRide } from './traffic-ride.js';

const CAP = 2500,
  RADIUS = 900,
  KEEP = 2,
  SHIFT = 1200,
  REAL = 60,
  CLOSE = 22; // KEEP: seconds a tile stays after its last cell was hidden; REAL: metres with exact shadows; CLOSE: seconds before a train when nobody may enter a level crossing
/** Arc position of the point of polyline p next to (x, z). */
function arcOf(p, x, z) {
  let s = 0,
    best = 0,
    m = 1e18;
  for (let i = 1; i < p.length; i++) {
    const a = p[i - 1],
      b = p[i],
      dx = b[0] - a[0],
      dz = b[2] - a[2],
      l = Math.hypot(dx, dz),
      t = l ? Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[2]) * dz) / (l * l))) : 0,
      d = (a[0] + dx * t - x) ** 2 + (a[2] + dz * t - z) ** 2;
    if (d < m) {
      m = d;
      best = s + l * t;
    }
    s += l;
  }
  return best;
}

export async function create(app) {
  if (!app.tiles) return null;
  const get = (n) => app.json(n).catch(() => null),
    [ds, mj] = await Promise.all([get('districts.json'), get('majors.json')]),
    list = (q) => (Array.isArray(q) ? q : q?.edges || []);
  return new Traffic(app, list(ds?.districts || ds), list(mj), []);
}

export class Traffic {
  constructor(app, districts, majors, arteries) {
    this.app = app;
    this.visible = true;
    this.density = 1;
    this.tiles = new Map();
    this.gates = new Map();
    this.barred = new Set();
    this.clock = 0;
    this.ms = this.simMs = 0;
    this.P = { x: 0, y: 0, z: 0, fx: 0, fy: 0, fz: 1 };
    this.drawn = [0, 0, 0];
    this.org = new THREE.Vector3(1e9, 0, 0);
    this.fr = new THREE.Frustum();
    this.pm = new THREE.Matrix4();
    this.pl = new Float64Array(24);
    const D = districts.filter((d) => d && Number.isFinite(d.x + d.z + d.r)),
      zoneAt = (this.zoneAt = (x, z) => {
        let b = null,
          m = 1e9;
        for (let k = 0; k < D.length; k++) {
          const d = D[k],
            q = Math.hypot(d.x - x, d.z - z) / (d.r || 1);
          if (q < m) {
            m = q;
            b = d;
          }
        }
        return b ? { zone: b.zone, int: Number.isFinite(b.p) ? b.p : 0.6 } : { zone: 'MIXED', int: 0.6 };
      });
    const defs = app.props?.defs,
      types = typesFrom(defs);
    this.graph = new LaneGraph();
    this.sim = new TrafficSim(this.graph, {
      cap: CAP,
      radius: RADIUS,
      seed: 20261222,
      zoneAt,
      types,
      hidden: (x, y, z) => this.unseen(x, y, z),
    });
    this.sim.gateClosed = (id) => !!this.gates.get(id)?.shut;
    this.sim.distant = (x, z) => {
      const c = this.app.camera.position;
      return Math.hypot(x - c.x, z - c.z) > 600;
    }; // a vehicle that has stood there for minutes may fade out of the picture unnoticed
    this.group = new THREE.Group();
    this.group.name = 'traffic';
    app.scene.add(this.group);
    this.cars = new CarPool(this.group, types, defs, CAP);
    for (const e of this.cars.errors) console.warn('[traffic]', e);
    this.lights = new CarLights(this.group, CAP);
    const have = new Set(arteries.map((e) => e?.id));
    this.far = new FarFlow(app.scene, [...majors.filter((e) => !have.has(e?.id)), ...arteries], zoneAt);
    this.ride = new CarRide(this);
    app.tiles.onCell((ev, c) => {
      if (ev === 'show' && c.lod <= 1) this.show(c);
    });
  }
  // ---------------------------------------------------------------- lane graph and tiles
  /** A cell came into view. Cells may vanish without an event, so sweep() looks at the cells themselves. */
  show(c) {
    const k = `${c.tx}_${c.tz}`;
    let t = this.tiles.get(k);
    if (!t) this.tiles.set(k, (t = { cells: new Set(), gone: 0, on: false }));
    t.cells.add(c);
    const X = c.data?.extra || {};
    if (!t.on && c.data?.net) {
      t.on = true;
      const O = X.road_obstacles?.[0];
      this.graph.addTile(k, withObstacles(c.data.net, O?.closed, O?.busy));
      /* src/layers/kerbside.js puts the list of the whole tile into every cell */ for (const e of c.data.net.edges ||
        [])
        if (Array.isArray(e.lc) && Array.isArray(e.p))
          for (const v of e.lc)
            if (Array.isArray(v) && Number.isFinite(v[0] + v[1])) {
              const s = (v[0] + v[1]) / 2,
                q = pointOn(e.p, s);
              this.addGate(
                `lc|${e.id}|${Math.round(s)}`,
                { id: null, line: null, edge: e.id, x: q.x, z: q.z },
                s,
                Math.abs(v[1] - v[0]) / 2 + 2,
              );
            }
    }
    for (const b of X.busstops || []) if (b && Number.isFinite(b.s)) this.sim.addStop(b.edge, b.side, b.s);
    for (const g of X.railx || []) {
      const e = g && c.data?.net?.edges?.find((q) => q.id === g.edge);
      if (e) this.addGate(`${g.id}|${Math.round(g.x)}|${Math.round(g.z)}`, g, arcOf(e.p, g.x, g.z), g.r || 9);
    }
  }
  /** A level crossing s metres along its edge, stop lines r metres before and behind it. g.id: number for app.railways, null for one that is only known from the road (edge field lc): it counts until the barriers of the same edge are here. */
  addGate(key, g, s, r) {
    if (this.gates.has(key)) return;
    if (g.id !== null) this.barred.add(g.edge);
    this.gates.set(key, { id: g.id, line: g.line, edge: g.edge, x: g.x, z: g.z, shut: false });
    this.sim.addGate(g.edge, key, s, r);
  }
  sweep(dt) {
    for (const [k, t] of this.tiles) {
      for (const c of t.cells) if (c.dead || !c.g?.visible) t.cells.delete(c);
      t.gone = t.cells.size ? 0 : t.gone + dt;
      if (t.gone > KEEP) {
        this.tiles.delete(k);
        this.graph.removeTile(k);
      }
    }
  }
  watchGates() {
    const { railways: rw, trains } = this.app,
      c = this.sim;
    for (const g of this.gates.values()) {
      if (Math.abs(g.x - c.cx) > RADIUS || Math.abs(g.z - c.cz) > RADIUS) continue;
      if (g.id === null && this.barred.has(g.edge)) {
        g.shut = false;
        continue;
      }
      const q = g.id === null ? undefined : rw?.closed?.(g.id);
      g.shut =
        q ??
        (trains?.crossing
          ? (g.id === null ? trains.crossing(g.x, g.z) : trains.crossing(g.line, g.x, g.z)) < CLOSE
          : false);
    }
  }
  /** The crowd starts after the traffic and leaves a place for the question whether a car is coming (Crowd.clear in pedestrians-sim.js). */
  meetPeople() {
    const p = this.app.pedestrians;
    if (p?.crowd && p.crowd.clear === null) {
      p.crowd.clear = (l) => !(l.arm >= 0) || this.sim.zebraClear(l.node, l.arm);
      p.crowd.carNear = (edge, u) => this.sim.passes(edge, u);
    }
  }
  /** Places where a vehicle may appear: out of the picture and not next to the camera, or in a tunnel while the camera is above ground. */
  unseen(x, y, z) {
    const c = this.app.camera.position,
      g = this.app.ground(x, z);
    if (!this.below && Number.isFinite(g) && y < g - 4) return true;
    if (Math.abs(x - c.x) + Math.abs(z - c.z) < 200) return false;
    return !this.inView(x, y + 1, z, 12);
  }
  inView(x, y, z, r) {
    const p = this.pl;
    for (let k = 0; k < 24; k += 4) if (p[k] * x + p[k + 1] * y + p[k + 2] * z + p[k + 3] < -r) return false;
    return true;
  }
  pending() {
    return this.graph.busy || this.cars.queue.length ? 1 : 0;
  }

  // ---------------------------------------------------------------- frame
  update(dt, time) {
    const t0 = performance.now(),
      { sim, app } = this,
      cam = app.camera,
      c = cam.position;
    this.clock += dt;
    if (this.clock > 0.5 || !dt) {
      this.sweep(this.clock);
      this.watchGates();
      this.meetPeople();
      this.clock = 0;
    }
    if (this.graph.busy) this.graph.work(dt ? 0.7 : 4);
    this.cars.buildNext(1.5);
    const s = app.tiles.scale || 1,
      gy = app.ground(c.x, c.z),
      below = (this.below = c.y < gy - 2),
      alt = below ? 0 : Math.max(0, c.y - (Number.isFinite(gy) ? gy : 0)) * 0.9,
      r = this.visible ? Math.min(RADIUS, Math.sqrt(Math.max(0, (RANGE.lod1 * s) ** 2 - alt * alt)) - 120) : 0;
    sim.setCentre(c.x, c.z, r < 60 ? 0 : r);
    sim.clock = app.tod?.hour ?? 12;
    sim.demand = this.density;
    if (dt) {
      sim.time = (time % 3600) - dt;
      sim.advance(dt);
    } else if (!sim.count && sim.rg) sim.scan();
    const t1 = performance.now();
    if (this.ride.on) this.ride.update(dt);
    cam.updateMatrixWorld();
    this.fr.setFromProjectionMatrix(
      this.pm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse),
      cam.coordinateSystem,
      cam.reversedDepth,
    );
    for (let k = 0; k < 6; k++) {
      const p = this.fr.planes[k],
        j = k * 4;
      this.pl[j] = p.normal.x;
      this.pl[j + 1] = p.normal.y;
      this.pl[j + 2] = p.normal.z;
      this.pl[j + 3] = p.constant;
    }
    if (Math.abs(c.x - this.org.x) > SHIFT || Math.abs(c.z - this.org.z) > SHIFT) {
      this.org.set(Math.round(c.x / 500) * 500, 0, Math.round(c.z / 500) * 500);
      this.group.position.copy(this.org);
    }
    this.group.visible = this.visible;
    this.far.group.visible = this.visible;
    if (this.visible) {
      this.draw(cam);
      this.far.update(time, sim.clock, cam, c.x, c.z, sim.rg, this.fr);
    }
    const t2 = performance.now();
    this.simMs += (t1 - t0 - this.simMs) * 0.05;
    this.ms += (t2 - t0 - this.ms) * 0.05;
  }
  draw(cam) {
    const { sim, cars, lights, org } = this,
      c = cam.position,
      zoom = Math.tan((cam.fov * Math.PI) / 360) / 0.4663,
      l0 = LOD[0] / zoom,
      l1 = LOD[1] / zoom,
      p = this.P,
      N = this.drawn,
      night = G.uLamp.value > 0.02,
      me = this.ride.on && this.ride.mode === 'driver' && sim.hgt[this.ride.i] <= 2.4 ? this.ride.i : -1;
    cars.begin();
    N[0] = N[1] = N[2] = 0;
    for (let i = 0, left = sim.count; i < CAP && left > 0; i++) {
      if (!sim.alive[i]) continue;
      left--;
      const f = sim.fade[i];
      if (f <= 0) continue;
      this.locate(i, p);
      const dx = p.x - c.x,
        dy = p.y - c.y,
        dz = p.z - c.z,
        d = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (!this.inView(p.x, p.y + 1, p.z, d < 300 ? 22 : 12)) continue; // the margin keeps shadows and light cones of vehicles beside the picture
      const lod = d < l0 ? 0 : d < l1 ? 1 : 2,
        x = p.x - org.x,
        z = p.z - org.z,
        t = sim.type[i],
        b = sim.blink[i];
      N[lod]++;
      if (i !== me)
        cars.put(
          t,
          lod,
          d < REAL,
          x,
          p.y,
          z,
          p.fx,
          p.fy,
          p.fz,
          sim.seed[i],
          f,
          sim.brake[i],
          b === 3 ? 2 : b === 2 ? -1 : b,
        );
      if (night)
        lights.put(
          x,
          p.y,
          z,
          p.fx,
          p.fy,
          p.fz,
          sim.seed[i],
          f,
          sim.brake[i],
          b === 3 ? 2 : b === 2 ? -1 : b,
          cars.lamps,
          t * 6,
        );
    }
    cars.end();
    lights.flush();
  }
  /** Centre on the road and heading of slot i, between its last two simulated poses. */
  locate(i, o) {
    const P = this.sim.pose,
      k = i * 12,
      a = this.sim.alpha(i),
      b = 1 - a,
      fx = P[k] * b + P[k + 6] * a,
      fy = P[k + 1] * b + P[k + 7] * a,
      fz = P[k + 2] * b + P[k + 8] * a,
      rx = P[k + 3] * b + P[k + 9] * a,
      ry = P[k + 4] * b + P[k + 10] * a,
      rz = P[k + 5] * b + P[k + 11] * a,
      dx = fx - rx,
      dy = fy - ry,
      dz = fz - rz,
      l = 1 / (Math.sqrt(dx * dx + dy * dy + dz * dz) || 1);
    o.x = (fx + rx) * 0.5;
    o.y = (fy + ry) * 0.5;
    o.z = (fz + rz) * 0.5;
    o.fx = dx * l;
    o.fy = dy * l;
    o.fz = dz * l;
    return o;
  }

  // ---------------------------------------------------------------- queries
  info(i) {
    const S = this.sim;
    if (!S.alive[i]) return null;
    const p = this.locate(i, {});
    return {
      slot: i,
      id: S.types[S.type[i]].id,
      x: p.x,
      y: p.y,
      z: p.z,
      yaw: Math.atan2(p.fx, p.fz),
      speed: S.v[i],
      len: S.lenA[i],
      wid: S.wid[i],
      hgt: S.hgt[i],
      state: S.dwell[i] > 0 ? 'dwell' : S.v[i] < 0.1 ? 'wait' : 'drive',
    };
  }
  near(x, z, r = 60, n = 16) {
    const S = this.sim,
      P = S.pose,
      a = [];
    for (let i = 0; i < CAP; i++) {
      if (!S.alive[i]) continue;
      const k = i * 12,
        d = Math.hypot((P[k + 6] + P[k + 9]) / 2 - x, (P[k + 8] + P[k + 11]) / 2 - z);
      if (d < r) a.push([d, i]);
    }
    return a
      .sort((p, q) => p[0] - q[0])
      .slice(0, n)
      .map(([d, i]) => ({ ...this.info(i), d }));
  }
  yieldTo(fn) {
    this.sim.walkers = typeof fn === 'function' ? fn : null;
  }
  zebraClear(node, arm) {
    return this.sim.zebraClear(node, arm);
  }
  signalLeft(node, arm) {
    const N = this.graph.nodes.get(node);
    return N?.plan ? this.sim.sig(N, arm) : null;
  }
  /** Slot of the vehicle that is meant by what, best one in front of the camera (or near the place o), -1 when there is none. */
  pick(what, o) {
    const S = this.sim,
      cam = this.app.camera,
      c = o || cam.position,
      p = {},
      v = o ? { x: Math.sin(o.yaw), z: Math.cos(o.yaw) } : cam.getWorldDirection(new THREE.Vector3());
    let best = -1,
      m = 1e9;
    for (let i = 0; i < CAP; i++) {
      if (!S.alive[i] || S.fade[i] < 1 || (what !== 'near' && S.types[S.type[i]].id !== what)) continue;
      this.locate(i, p);
      const x = p.x - c.x,
        z = p.z - c.z,
        d = Math.hypot(x, z, o ? 0 : p.y - c.y),
        w =
          d * (1.6 - (o ? p.fx * v.x + p.fz * v.z : (x * v.x + z * v.z) / (Math.hypot(x, z) || 1))) +
          (S.v[i] < 1 ? 60 : 0);
      if (w < m) {
        m = w;
        best = i;
      }
    }
    return best;
  }
  follow(what = 'near', mode = 'chase') {
    if (what === null) {
      this.ride.stop();
      return null;
    }
    const i = Number.isInteger(what) ? what : Number.isInteger(what?.slot) ? what.slot : this.pick(what);
    if (!(i >= 0) || !this.sim.alive[i]) return null;
    this.ride.start(i, mode);
    this.ride.update(0);
    return this.info(i);
  }
  stats() {
    const S = this.sim;
    let v = 0,
      w = 0,
      k = 0;
    for (let i = 0; i < CAP; i++)
      if (S.alive[i]) {
        v += S.v[i];
        if (S.v[i] < 0.1) w++;
        if (S.stuck[i] > 60) k++;
      }
    const r = (x) => Math.round(x * 100) / 100;
    return {
      cars: S.count,
      target: Math.round(S.target),
      standing: w,
      stuck: k,
      kmh: r((v / Math.max(1, S.count)) * 3.6),
      radius: Math.round(S.rg),
      lod: [...this.drawn],
      far: this.far.cars,
      lanes: this.graph.lanes.length,
      gates: this.gates.size,
      stops: S.stopsAt.size,
      ms: r(this.ms),
      simMs: r(this.simMs),
      ...S.log,
    };
  }
}
