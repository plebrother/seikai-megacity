// Worker part of verify/checks/traffic.mjs. 'lanes': the lane network of a block of tiles, 'sim': the car simulation of one area, judged from outside: by the drawn positions of the
// vehicles (sim.pose) and the raw roads of the tiles. From the simulation only its state is read, none of its helpers.
import fs from 'node:fs';
import path from 'node:path';
import { TILE, TILES, ROADS as R, ROAD_LIST } from '../../core/constants.js';
import { decodePack } from '../../core/pack.js';
import { LaneGraph, validateLanes, driveable } from '../../core/lanegraph.js';
import { laneOffset, laneTurns, withObstacles } from '../../core/lanes.js';
import { signalState, walkState } from '../../core/signals.js';
import { hash01 } from '../../core/rng.js';
import { TrafficSim, DT } from '../../src/systems/traffic-sim.js';
import { TYPES, busStops, zones } from '../traffic-test.mjs';

const T = (v) => Math.max(0, Math.min(TILES - 1, Math.floor((v + 24000) / TILE))),
  len2 = (p) => {
    let s = 0;
    for (let i = 1; i < p.length; i++) s += Math.hypot(p[i][0] - p[i - 1][0], p[i][2] - p[i - 1][2]);
    return s;
  };
export function load(data, i0, j0, i1, j1) {
  const E = [],
    N = [],
    C = [],
    B = [];
  for (let j = Math.max(0, j0); j <= Math.min(TILES - 1, j1); j++)
    for (let i = Math.max(0, i0); i <= Math.min(TILES - 1, i1); i++) {
      const f = path.join(data, 'tiles', `${i}_${j}.skt`);
      if (!fs.existsSync(f)) continue;
      const m = decodePack(fs.readFileSync(f)).meta;
      E.push(...m.edges);
      N.push(...m.nodes);
      C.push(...(m.lane_closed || []));
      B.push(...(m.kerb_busy || []));
    }
  if (process.env.SG) {
    const S = (globalThis.SGX ||= JSON.parse(fs.readFileSync(process.env.SG)));
    for (const n of N) if (S[n.id]) n.sg = S[n.id];
  }
  /* offsets of the signals from a file, for tests of the planner */ return withObstacles({ edges: E, nodes: N }, C, B);
}

/** Distance of a point from the middle of a road: [sideways (+ = left of a -> b), metres beyond the ends, heading x, z]. */
export function beside(p, x, z) {
  let m = 1e18,
    r = null;
  for (let i = 0; i + 1 < p.length; i++) {
    const a = p[i],
      b = p[i + 1],
      ex = b[0] - a[0],
      ez = b[2] - a[2],
      L = Math.hypot(ex, ez) || 1e-9,
      u = ((x - a[0]) * ex + (z - a[2]) * ez) / L,
      over = u < 0 ? (i ? 0 : -u) : u > L ? (i + 2 < p.length ? 0 : u - L) : 0,
      c = Math.max(0, Math.min(L, u)),
      d = (a[0] + (ex * c) / L - x) ** 2 + (a[2] + (ez * c) / L - z) ** 2;
    if (d < m) {
      m = d;
      const s = ((x - a[0]) * ez - (z - a[2]) * ex) / L;
      r = [Math.sign(s) * Math.sqrt(over ? s * s : d), over, ex / L, ez / L];
    }
  }
  return r;
}
/** Has the road an opening to the carriageway beside it (merging and diverging lanes: record op = [side, from, to])? Vehicles that change over stand on both for a while. */
const open = (e) => Array.isArray(e.op) && e.op.length > 0;
/** Metres by which a point lies outside a polygon, 0 inside. */
function outside(g, x, z) {
  let inn = false,
    m = 1e18;
  for (let i = 0, j = g.length - 1; i < g.length; j = i++) {
    const a = g[i],
      b = g[j];
    if (a[1] > z !== b[1] > z && x < ((b[0] - a[0]) * (z - a[1])) / (b[1] - a[1]) + a[0]) inn = !inn;
    const ex = b[0] - a[0],
      ez = b[1] - a[1],
      t = Math.max(0, Math.min(1, ((x - a[0]) * ex + (z - a[1]) * ez) / (ex * ex + ez * ez || 1)));
    m = Math.min(m, (a[0] + ex * t - x) ** 2 + (a[1] + ez * t - z) ** 2);
  }
  return inn ? 0 : Math.sqrt(m);
}
/** Metres by which a point of a vehicle in junction n lies off every carriageway. */
function offRoad(n, edges, x, z) {
  let m = n.poly ? outside(n.poly, x, z) : 1e9;
  if (m > 0)
    for (const a of n.arms) {
      const e = edges.get(a.e);
      if (!e) return 0;
      const q = beside(e.p, x, z),
        behind = q[1] > 0 && Math.hypot(x - n.x, z - n.z) > (a.t || 0) + 2;
      /* a long vehicle whose tail is still on the road before this one */ m = Math.min(
        m,
        Math.max(0, Math.abs(q[0]) - e.w / 2, behind ? 0 : q[1]),
      );
      if (m === 0) break;
    }
  return m;
}

export async function job(o, sh) {
  return o.kind === 'lanes' ? lanes(o, sh) : simulate(o, sh);
}

// ---------------------------------------------------------------- the lane network of the whole city
export function lanes({ i0, j0, n }, { data }, net = load(data, i0 - 1, j0 - 1, i0 + n, j0 + n)) {
  const g = LaneGraph.from(net),
    bad = [],
    mine = (q) => {
      const i = T(q.x),
        j = T(q.z);
      return i >= i0 && i < i0 + n && j >= j0 && j < j0 + n;
    },
    edges = new Map(net.edges.map((e) => [e.id, e])),
    m = { nodes: 0, connectors: 0, edges: 0, km: 0, noCars: 0, narrow: 0, shut: 0 },
    spots = { ramp: [], lc: [] },
    fail = (what, at, value, limit) => bad.push({ what, at, value, limit });
  const M = new Map(net.nodes.filter(mine).map((q) => [q.id, q]));
  for (const q of validateLanes(g).list) if (M.has(q.node)) fail('lanes: ' + q.what, q.at, q.v ?? 1, 'legal');
  for (const e of net.edges) {
    if (!M.has(e.a) || !(e.lf || e.lb)) continue;
    const L = len2(e.p),
      c = ROAD_LIST[e.cls],
      at = [Math.round(e.p[0][0]), Math.round(e.p[0][2])];
    m.edges++;
    m.km += L / 1000;
    {
      const q = e.p[e.p.length >> 1];
      if (e.cls === R.RAMP) spots.ramp.push([Math.round(q[0]), Math.round(q[2]), Math.round(L)]);
      if (Array.isArray(e.lc) && e.lc.some(Array.isArray))
        spots.lc.push([Math.round(q[0]), Math.round(q[2]), e.lc.length]);
    }
    const E = g.edges.get(e.id);
    if (!E || !E.F.length === !!e.lf || !E.B.length === !!e.lb) {
      m.noCars++;
      if (driveable(e)) m.shut++;
    }
    if (e.lf && e.lb && e.w < 5.5) m.narrow++;
    else if (e.lf && e.lb) {
      const gap = laneOffset(e, 1, e.lf - 1) - laneOffset(e, -1, e.lb - 1);
      if (gap < 2.15)
        fail(
          'lanes of both directions lie on each other',
          at,
          +gap.toFixed(2),
          '>= 2.15 m',
        ); /* two cars of 1.85 m with 0.3 m between them; lorries do not use lanes this narrow. No reference: own bound */
    } else if ((e.lf + e.lb) * c.lw > e.w + 0.3 && e.lf + e.lb > 1)
      fail('more lanes than the road is wide', at, e.w, (e.lf + e.lb) * c.lw);
  }
  for (const [id, n] of M) {
    const N = g.nodes.get(id);
    if (!N?.built || !N.conns.length) continue;
    m.nodes++;
    if (!n.poly) {
      if (
        n.arms.filter((a) => a.li || a.lo).length > 2 &&
        N.conns.some((c) => c.turn && c.turn < 3) &&
        n.arms.every((a) => !(a.t > 0.6))
      ) {
        let v = 99;
        for (const c of N.conns)
          if (c.turn && c.turn < 3)
            for (let k = 1; k + 1 < c.np; k++) {
              const h = Math.abs(
                Math.atan2(
                  c.T[k * 2 - 2] * c.T[k * 2 + 1] - c.T[k * 2 - 1] * c.T[k * 2],
                  c.T[k * 2 - 2] * c.T[k * 2] + c.T[k * 2 - 1] * c.T[k * 2 + 1],
                ),
              );
              if (h > 0.02) v = Math.min(v, (c.S[k] - c.S[k - 1]) / h);
            }
        fail(
          'junction without an area: cars turn on the spot',
          [Math.round(n.x), Math.round(n.z)],
          n.arms.map((a) => ROAD_LIST[a.cls].key).join('+') + ` radius ${v.toFixed(1)} m`,
          'trimmed arms',
        );
      }
      continue;
    }
    const big = (c) => Math.min(c.from.e.w, c.to.e.w) < 5.5;
    for (const c of N.conns) {
      m.connectors++;
      if (c.from.e === c.to.e) continue;
      let w = 0;
      for (let s = 0; s <= c.len; s += 1.5) {
        let k = 1;
        while (k < c.np - 1 && c.S[k] < s) k++;
        const t = (s - c.S[k - 1]) / (c.S[k] - c.S[k - 1] || 1),
          a = k * 3,
          x = c.P[a - 3] + (c.P[a] - c.P[a - 3]) * t,
          z = c.P[a - 1] + (c.P[a + 2] - c.P[a - 1]) * t,
          hx = c.T[k * 2 - 2],
          hz = c.T[k * 2 - 1];
        for (const d of [0.85, -0.85]) w = Math.max(w, offRoad(n, edges, x + hz * d, z - hx * d));
      }
      if (w > (big(c) ? 0.6 : 0.35))
        fail('path of a car leaves the junction area', [Math.round(n.x), Math.round(n.z)], +w.toFixed(2), 0.35);
    }
    // painted arrows: does the lane serve the way that the cars take out of it?
    for (const c of N.conns) {
      const f = c.from;
      if (f.n < 2 || c.from.e === c.to.e) continue;
      const A = n.arms,
        u = A[c.arm],
        dev = (b) => (Math.atan2(u.dx * b.dz - u.dz * b.dx, -(u.dx * b.dx + u.dz * b.dz)) * 180) / Math.PI,
        S = A.map((b, i) => [i, dev(b), b.lo]).filter((q) => q[0] !== c.arm && q[2] > 0 && Math.abs(q[1]) < 166),
        str = S.filter((q) => Math.abs(q[1]) < 37.2).sort((p, q) => Math.abs(p[1]) - Math.abs(q[1]))[0],
        bit = (q) => (str && q[0] === str[0] ? 2 : q[1] > (str ? str[1] : 0) ? 1 : 4),
        way = S.find((q) => q[0] === c.outArm),
        turns = S.reduce((s, q) => s | bit(q), 0);
      if (way && !(laneTurns(f.n, f.idx, turns) & bit(way)))
        fail(
          'turn from a lane whose arrow shows another way',
          [Math.round(n.x), Math.round(n.z)],
          `lane ${f.idx + 1} of ${f.n}, ${Math.round(way[1])} deg`,
          'arrow',
        );
    }
  }
  return { m, bad, spots };
}

// ---------------------------------------------------------------- one area, some city minutes
export const DAMAGE = { ghost: 1, wrongway: 2 }; // self test: faults put into the state of the simulation
export function simulate({ name, x, z, r, minutes, hour, seed, damage = 0, inspect }, { data }) {
  const net = load(data, T(x - r - 300), T(z - r - 300), T(x + r + 300), T(z + r + 300)),
    edges = new Map(net.edges.map((e) => [e.id, e])),
    nodes = new Map(net.nodes.map((n) => [n.id, n])),
    zone = zones(data),
    cap = 2500,
    g = LaneGraph.from(net),
    sim = new TrafficSim(g, { cap, radius: r, seed, zoneAt: zone, types: TYPES }),
    F = new Map();
  const fail = (what, at, value, limit) => {
    const q = F.get(what);
    if (!q) F.set(what, { what, at, value, limit, n: 1 });
    else {
      q.n++;
      if (typeof value === 'number' && value > q.value) {
        q.value = value;
        q.at = at;
      }
    }
  };
  for (const l of [...g.lanes]) sim.laneAdded(l);
  busStops(sim, net.edges);
  // level crossings with a timetable: shut 45 of every 150 s
  const gates = [];
  for (const e of net.edges)
    if (Array.isArray(e.lc) && Math.hypot(e.p[0][0] - x, e.p[0][2] - z) < r)
      for (const v of e.lc)
        if (Array.isArray(v)) {
          const id = gates.length;
          gates.push({
            id,
            e: e.id,
            s: (v[0] + v[1]) / 2,
            r: Math.abs(v[1] - v[0]) / 2 + 2,
            at: [Math.round(e.p[0][0]), Math.round(e.p[0][2])],
          });
          sim.addGate(e.id, id, gates[id].s, gates[id].r);
        }
  const shut = (id, t) => (t + id * 37) % 150 < 45;
  sim.gateClosed = (id) => shut(id, sim.time);
  // people on the crossings: at signals while the lamp shows green, elsewhere when no car is near (as the crowd asks)
  const zeb = [],
    on = new Map();
  for (const N of g.nodes.values()) {
    const d = Math.hypot(N.x - x, N.z - z);
    if (!N.built || d > r * 0.75 || !N.conns.length || N.raw.arms.length < 3) continue;
    if (!N.plan && !(N.raw.arms.some((a) => a.cls <= R.COLLECTOR) && zeb.length < 500)) continue;
    N.raw.arms.forEach((a, k) => {
      const w = g.zebra(N, k);
      if (w > 0)
        zeb.push({
          N,
          k,
          w,
          key: N.id * 16 + k,
          cross: a.w / 1.2 + 1,
          C: N.conns.filter((c) => c.arm === k || c.outArm === k),
        });
    });
  }
  sim.walkers = (n, k) => on.get(n * 16 + k) > sim.time;
  sim.clock = hour;
  sim.setCentre(x, z, r);
  sim.scan();
  const filled = sim.count;
  for (let k = 0; k < 300; k++) sim.step(); // half a minute until everybody has settled
  const steps = Math.round((minutes * 60) / DT),
    alive = new Uint8Array(cap),
    gen = new Uint32Array(cap),
    L0 = new Array(cap).fill(null),
    S0 = new Float64Array(cap),
    stand = new Float64Array(cap),
    P = sim.pose,
    X = new Float64Array(cap * 7),
    last = new Float64Array(cap * 2),
    cell = new Map(),
    near = new Map(),
    pass = new Map(),
    cls = ROAD_LIST.map(() => [0, 0]);
  let ms = 0,
    maxStand = 0,
    crossed = 0,
    walks = 0,
    yields = 0,
    minGap = 9,
    vkm = 0,
    sumN = 0,
    long = 0,
    births = 0,
    deaths = 0;
  const put = (i) => {
    const o = i * 12,
      fx = P[o + 6],
      fz = P[o + 8],
      rx = P[o + 9],
      rz = P[o + 11],
      d = Math.hypot(fx - rx, fz - rz) || 1,
      ux = (fx - rx) / d,
      uz = (fz - rz) / d,
      k = i * 7;
    X[k] = (fx + rx) / 2;
    X[k + 1] = (fz + rz) / 2;
    X[k + 2] = ux;
    X[k + 3] = uz;
    X[k + 4] = sim.lenA[i] / 2;
    X[k + 5] = sim.wid[i] / 2;
    X[k + 6] = P[o + 7];
  };
  for (let i = 0; i < cap; i++)
    if ((alive[i] = sim.alive[i])) {
      gen[i] = sim.gen[i];
      put(i);
      L0[i] = sim.lane[i];
      S0[i] = sim.s[i];
    }
  for (let q = 0; q < steps; q++) {
    for (const w of zeb) {
      const t = on.get(w.key) || -1;
      if (t > sim.time) continue;
      if (w.N.plan) {
        if (walkState(w.N.plan, w.k, sim.time) === 'W' && hash01(w.key, q, 5) < 0.02 && sim.zebraClear(w.N.id, w.k)) {
          on.set(w.key, sim.time + w.cross);
          walks++;
        }
      } else if (hash01(w.key, q, 5) < 0.004 && sim.zebraClear(w.N.id, w.k)) {
        on.set(w.key, sim.time + w.cross);
        walks++;
      }
    }
    const t0 = performance.now();
    sim.step();
    ms += performance.now() - t0;
    sumN += sim.count;
    if (damage === DAMAGE.ghost && q === 51) {
      let a = -1;
      for (let i = 0; i < cap; i++)
        if (sim.alive[i] && sim.v[i] > 3) {
          if (a < 0) a = i;
          else {
            for (let k = 0; k < 12; k++) P[i * 12 + k] = P[a * 12 + k] + 0.3;
            break;
          }
        }
    }
    for (let i = 0; i < cap; i++) {
      const was = alive[i] && gen[i] === sim.gen[i],
        now = sim.alive[i];
      if (!now && !alive[i]) continue;
      const k = i * 7;
      if (alive[i] && (!now || gen[i] !== sim.gen[i])) {
        deaths++;
        const l = L0[i],
          d = Math.hypot(X[k] - x, X[k + 1] - z);
        if (d < r - 20 && !(l.sink && l.len - S0[i] < 6))
          fail(
            'vehicle vanishes in view',
            [Math.round(X[k]), Math.round(X[k + 1])],
            Math.round(d),
            `beyond ${r} m or at the end of the map`,
          );
      }
      alive[i] = now;
      if (!now) continue;
      const l = sim.lane[i];
      if (!(was && gen[i] === sim.gen[i])) {
        gen[i] = sim.gen[i];
        put(i);
        L0[i] = l;
        S0[i] = sim.s[i];
        stand[i] = 0;
        births++;
        const d = Math.hypot(X[k] - x, X[k + 1] - z);
        if (d < r * 0.8 && !l.source)
          fail('vehicle appears in view', [Math.round(X[k]), Math.round(X[k + 1])], Math.round(d), Math.round(r * 0.8));
        continue;
      }
      const ox = X[k],
        oz = X[k + 1];
      put(i);
      const at = [Math.round(X[k]), Math.round(X[k + 1])],
        mx = X[k] - ox,
        mz = X[k + 1] - oz,
        v = sim.v[i],
        a = mx * X[k + 2] + mz * X[k + 3],
        b = Math.abs(mx * X[k + 3] - mz * X[k + 2]);
      if (!Number.isFinite(mx + mz)) {
        fail('position is not a number', at, 1, 0);
        continue;
      }
      vkm += a / 1000;
      if (!l.conn) {
        cls[l.cls][0] += a;
        cls[l.cls][1] += DT;
      }
      if (Math.hypot(mx, mz) > v * DT + 0.6)
        fail('jumps', at, +Math.hypot(mx, mz).toFixed(2), +(v * DT + 0.6).toFixed(2));
      if (a < -0.03) fail('drives backwards', at, +(-a).toFixed(2), 0.03);
      if (b > 0.06 + 0.5 * Math.max(0, a))
        fail('slides sideways', at, +b.toFixed(2), +(0.06 + 0.5 * Math.max(0, a)).toFixed(2));
      if (v < 0.1 && !(sim.dwell[i] > 0)) {
        stand[i] += DT;
        if (stand[i] > maxStand) maxStand = stand[i];
        if (stand[i] > 180) {
          long++;
          const g2 = l.gates && l.gates.some((u) => shut(u.id, sim.time));
          if (!g2) fail('stands longer than 180 s', at, Math.round(stand[i]), 180);
        }
      } else stand[i] = 0;
      const p = L0[i];
      if (p.B?.plan && !p.conn && !(p.len < 4 && p.A?.plan)) {
        const w0 = p.len - p.stop - S0[i],
          w1 = l === p ? p.len - p.stop - sim.s[i] : l.from === p ? -1 : 1;
        if (w0 > -0.02 && w1 < -0.02) {
          crossed++;
          if (signalState(p.B.plan, p.arm, sim.time) === 'R' && signalState(p.B.plan, p.arm, sim.time - 0.25) === 'R')
            fail('drives over the stop line at red', at, p.B.id, 'green');
        }
      }
      if (l !== p && !l.conn && Math.hypot(at[0] - x, at[1] - z) < r * 0.7 && l.e !== p.e) {
        const c = l.e.id * 2 + (l.dir > 0 ? 1 : 0);
        pass.set(c, (pass.get(c) || 0) + 1);
      }
      L0[i] = l;
      S0[i] = sim.s[i];
      if ((q + i) % 5 === 0) {
        if (l.conn) {
          if (l.turn !== 3) {
            const n = l.node.raw;
            let w = 0;
            for (let c = 0; c < 4; c++) {
              const u = (c & 1 ? 1 : -1) * (X[k + 4] - 0.25),
                s = (c & 2 ? 1 : -1) * X[k + 5],
                d = offRoad(n, edges, X[k] + X[k + 2] * u + X[k + 3] * s, X[k + 1] + X[k + 3] * u - X[k + 2] * s);
              if (d > w) w = d;
            }
            const lim = sim.lenA[i] > 6 ? 0.9 : 0.5;
            if (w > lim)
              fail(
                sim.lenA[i] > 6 ? 'long vehicle cuts the corner of a junction' : 'car leaves the junction area',
                at,
                +w.toFixed(2),
                lim,
              );
          }
        } else if (sim.s[i] > sim.lenA[i]) {
          const e = l.e,
            c = beside(e.p, X[k], X[k + 1]),
            fwd = X[k + 2] * c[2] + X[k + 3] * c[3];
          if (Math.abs(fwd) > 0.5 && (fwd > 0 ? e.lf : e.lb) === 0)
            fail('drives against a one-way street', at, e.id, 'with the arrow');
          else if (e.lf && e.lb && e.w >= 5.5 && !e.ob && (fwd > 0 ? c[0] : -c[0]) < -0.35)
            fail('on the wrong side of the road', at, +Math.abs(c[0]).toFixed(2), 0.35);
          let w = 0;
          for (let s = -1; s < 2; s += 2)
            for (let u = -1; u < 2; u += 2) {
              const y = beside(
                e.p,
                X[k] + X[k + 2] * u * X[k + 4] + X[k + 3] * s * X[k + 5],
                X[k + 1] + X[k + 3] * u * X[k + 4] - X[k + 2] * s * X[k + 5],
              );
              if (!y[1]) w = Math.max(w, Math.abs(y[0]) - e.w / 2);
            }
          if (w > 0.3 && !open(e))
            fail(sim.lenA[i] > 6 ? 'long vehicle over the kerb' : 'car over the kerb', at, +w.toFixed(2), 0.3);
        }
      }
    }
    if (damage === DAMAGE.wrongway && q === 60)
      for (let i = 0; i < cap; i++)
        if (sim.alive[i] && !sim.lane[i].conn && sim.lane[i].e.lf && sim.lane[i].e.lb && sim.lane[i].e.w > 8) {
          sim.lane[i] = { ...sim.lane[i] };
          sim.latG[i] = -6;
          sim.latL[i] = sim.latR[i] = 200;
          break;
        }
    // bodies that overlap: every third step, a touch lasts longer than that
    if (q % 3 === 0) {
      cell.clear();
      for (let i = 0; i < cap; i++)
        if (alive[i]) {
          const h = Math.floor(X[i * 7] / 20) * 8192 + Math.floor(X[i * 7 + 1] / 20);
          let b = cell.get(h);
          if (!b) cell.set(h, (b = []));
          b.push(i);
        }
      for (const [h, b] of cell)
        for (const dh of [0, 1, 8191, 8192, 8193]) {
          const c = dh ? cell.get(h + dh) : b;
          if (!c) continue;
          for (let u = 0; u < b.length; u++)
            for (let w = dh ? 0 : u + 1; w < c.length; w++) {
              const i = b[u] * 7,
                j = c[w] * 7;
              if (
                Math.abs(X[i + 6] - X[j + 6]) > 2.5 ||
                (X[i] - X[j]) ** 2 + (X[i + 1] - X[j + 1]) ** 2 > (X[i + 4] + X[j + 4] + 2) ** 2
              )
                continue;
              const d = apart(X, i, j);
              if (d < minGap) minGap = d;
              if (d < -0.05) {
                const key = Math.min(b[u], c[w]) * cap + Math.max(b[u], c[w]),
                  n = near.get(key) || 0;
                near.set(key, n + 1);
                if (!n) fail('vehicles overlap', [Math.round(X[i]), Math.round(X[i + 1])], +(-d).toFixed(2), 0.05);
              }
            }
        }
    }
    // crossings with people on them
    for (const w of zeb) {
      const until = on.get(w.key);
      if (!(until > sim.time) || until - w.cross > sim.time - 0.35) continue;
      for (const c of w.C)
        for (let n = c.first; n >= 0; n = sim.behind[n]) {
          if (n >= cap) continue;
          const from = c.arm === w.k ? 0.05 : c.len - w.w,
            s = sim.s[n],
            v = sim.v[n];
          if (s >= from && s - v * DT < from && v > 0.3)
            fail(
              'drives over a crossing with people on it',
              [Math.round(w.N.x), Math.round(w.N.z)],
              +(v * 3.6).toFixed(0),
              w.N.plan ? 'signals' : 'gives way',
            );
          else if (s < from && from - s < 6 && v < 0.3) yields++;
        }
    }
    if (q % 5 === 0)
      for (const w of gates)
        if (shut(w.id, sim.time) && shut(w.id, sim.time - 8)) {
          const E = g.edges.get(w.e);
          if (E)
            for (const l of [...E.F, ...E.B])
              for (const u of l.gates || [])
                if (u.id === w.id)
                  for (let n = l.first; n >= 0; n = sim.behind[n])
                    if (n < cap && sim.s[n] > u.s + 0.5 && sim.s[n] - sim.lenA[n] < u.s1 - 2)
                      fail('on the railway while the barriers are down', w.at, +(sim.s[n] - u.s).toFixed(1), 0);
        }
  }
  inspect?.(sim, stand); // for tools that look at the state of the simulation at the end
  // queues that no longer move
  const S = [];
  for (let i = 0; i < cap; i++) if (alive[i] && stand[i] > 170) S.push(i);
  if (S.length > 3)
    fail(
      'deadlock: vehicles that stand since three minutes',
      [Math.round(X[S[0] * 7]), Math.round(X[S[0] * 7 + 1])],
      S.length,
      3,
    );
  const flow = (f) => {
      const o = [];
      for (const e of net.edges) {
        if (!f(e)) continue;
        const a = pass.get(e.id * 2 + 1) || 0,
          b = pass.get(e.id * 2) || 0,
          m = e.p[e.p.length >> 1];
        if (Math.hypot(m[0] - x, m[2] - z) > r * 0.6 || !g.edges.get(e.id)?.F.concat(g.edges.get(e.id).B).length)
          continue;
        o.push([((a + b) * 60) / minutes, e.lf + e.lb]);
      }
      o.sort((p, q) => p[0] - q[0]);
      return o;
    },
    two = flow((e) => e.cls >= R.TRUNK && e.cls <= R.AVENUE),
    exp = flow((e) => e.cls === R.EXPRESSWAY),
    kmh = (c) => (cls[c][1] > 600 ? +((cls[c][0] / cls[c][1]) * 3.6).toFixed(1) : null),
    at = (o, q) => (o.length ? Math.round(o[Math.floor(q * (o.length - 1))][0]) : null);
  return {
    name,
    bad: [...F.values()],
    m: {
      name,
      filled,
      vehicles: Math.round(sumN / steps),
      target: Math.round(sim.target),
      vehicleKm: Math.round(vkm),
      stopLines: crossed,
      walks,
      yields,
      gates: gates.length,
      merges: sim.log.merges,
      laneChanges: sim.log.changes,
      births,
      deaths,
      longestStop: Math.round(maxStand),
      standingOver180: long ? Math.round(long * DT) : 0,
      minGap: +minGap.toFixed(2),
      hardStopsPer1000km: +((sim.log.hard / Math.max(1, vkm)) * 1000).toFixed(1),
      kmh: Object.fromEntries(ROAD_LIST.map((c) => [c.key, kmh(c.id)]).filter((q) => q[1] !== null)),
      mainRoadFlow: [at(two, 0.1), at(two, 0.5), at(two, 1)],
      perLane: two.length ? Math.round(Math.max(...two.map((q) => q[0] / q[1]))) : null,
      expresswayFlowPerLane: exp.length ? Math.round(exp.reduce((s, q) => s + q[0] / q[1], 0) / exp.length) : null,
      msPerStep: +(ms / steps).toFixed(2),
    },
  };
}
/** Distance between two boxes, negative when they overlap (separating axes). */
function apart(B, a, b) {
  const dx = B[b] - B[a],
    dz = B[b + 1] - B[a + 1];
  let m = -1e9;
  for (let q = 0; q < 4; q++) {
    const s = q < 2 ? a : b,
      x = q & 1 ? -B[s + 3] : B[s + 2],
      z = q & 1 ? B[s + 2] : B[s + 3],
      ra = B[a + 4] * Math.abs(B[a + 2] * x + B[a + 3] * z) + B[a + 5] * Math.abs(-B[a + 3] * x + B[a + 2] * z),
      rb = B[b + 4] * Math.abs(B[b + 2] * x + B[b + 3] * z) + B[b + 5] * Math.abs(-B[b + 3] * x + B[b + 2] * z);
    m = Math.max(m, Math.abs(dx * x + dz * z) - ra - rb);
  }
  return m;
}
