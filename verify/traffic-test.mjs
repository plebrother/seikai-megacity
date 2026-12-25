// Road traffic, headless: runs the simulation for 5 minutes on real tiles and on a test interchange and checks every step.
//   node verify/traffic-test.mjs [--data public/data] [--at x,z] [--at x,z ...] [--minutes 5] [--radius 700] [--seed 7] [--narrow] [--demand 1]
// Scenarios: four places of the city, the interchange, the interchange with level crossings and people on the zebras, a camera that moves while tiles stream.
// Checks: no two vehicles overlap, nobody crosses a stop line on red, everybody stays on the lane (or slides between two
// neighbouring lanes), only forward on every lane and ramp, all connectors legal, every signal arm where somebody waits lets vehicles through.
import fs from 'node:fs';
import path from 'node:path';
import { TILE, TILES, ROADS as R, NODE_CTRL } from '../core/constants.js';
import { LaneGraph, TURN, validateLanes } from '../core/lanegraph.js';
import { len3 } from '../core/ribbon.js';
import { hash01 } from '../core/rng.js';
import { signalState } from '../core/signals.js';
import { parseTile } from '../src/engine/build.js';
import { loadProps } from '../src/engine/props.js';
import { TrafficSim, typesFrom, inner, DT, ease } from '../src/systems/traffic-sim.js';
import { interchange, repair } from './traffic-test-net.mjs';

/** Loads the tiles around a point. Rough data without node records or signals is repaired (reported in the title). */
export function loadNet(data, x, z, r) {
  const E = [],
    N = [];
  let rough = false;
  const t = (v) => Math.floor((v + 24000) / TILE);
  for (let j = t(z - r); j <= t(z + r); j++)
    for (let i = t(x - r); i <= t(x + r); i++) {
      if (i < 0 || j < 0 || i >= TILES || j >= TILES) continue;
      const f = path.join(data, 'tiles', `${i}_${j}.skt`);
      if (!fs.existsSync(f)) continue;
      const m = parseTile(fs.readFileSync(f)).meta;
      E.push(...m.edges);
      N.push(...m.nodes);
    }
  const have = new Set(N.map((n) => n.id)),
    miss = new Set();
  for (const e of E) for (const n of [e.a, e.b]) if (!have.has(n)) miss.add(n);
  if (miss.size > have.size * 0.5 || !N.some((n) => n.c === 1)) {
    rough = true;
    return { edges: E, nodes: repair(E), rough };
  }
  return { edges: E, nodes: N, rough };
}
/** Zone and intensity at a place, from the nearest district. */
export function zones(data) {
  const D = JSON.parse(fs.readFileSync(path.join(data, 'districts.json'), 'utf8'));
  return (x, z) => {
    let b = null,
      m = 1e9;
    for (const d of D) {
      const q = Math.hypot(d.x - x, d.z - z) / d.r;
      if (q < m) {
        m = q;
        b = d;
      }
    }
    return { zone: b.zone, int: b.p };
  };
}
export const TYPES = typesFrom((await loadProps()).defs);
/** Bus stops where the furniture layer would put them (rough copy of its rule). */
export function busStops(sim, edges) {
  let n = 0;
  for (const e of edges) {
    const L = len3(e.p) - (e.ta || 0) - (e.tb || 0);
    if (e.cls < R.TRUNK || e.cls > R.COLLECTOR || L < 60) continue;
    for (const side of [1, -1])
      if ((side > 0 ? e.swL : e.swR) >= 2.4 && hash01(e.id, side, 17) < L / 420) {
        sim.addStop(e.id, side, (e.ta || 0) + (side > 0 ? 17 : L - 17));
        n++;
      }
  }
  return n;
}
/** The same network with old town streets: most residential lanes become narrow two-way or one-way lanes, alleys, market streets and footpaths, some of them with odd records. */
export function narrowed(net) {
  const by = new Map(),
    edges = net.edges.map((e) => {
      if (e.cls !== R.LANE && !(e.cls === R.STREET && hash01(e.id, 61) < 0.4)) return e;
      const h = hash01(e.id, 62),
        u = hash01(e.id, 63),
        o = { ...e, swL: 0, swR: 0, na: undefined, nb: undefined },
        one = () => {
          if (hash01(e.id, 64) < 0.5) {
            o.lf = 1;
            o.lb = 0;
          } else {
            o.lf = 0;
            o.lb = 1;
          }
        };
      if (h < 0.4) o.w = 3.95 + u;
      else if (h < 0.62) {
        o.w = 3 + u * 1.4;
        one();
      } else if (h < 0.72) {
        o.cls = R.ALLEY;
        o.w = 2.2 + u * 1.6;
        one();
      } else if (h < 0.76) o.w = 3 + u * 0.9;
      else if (h < 0.8) {
        o.cls = R.PEDESTRIAN;
        if (u > 0.5) o.lf = o.lb = 0;
      } else if (h < 0.82) o.kind = 'market';
      else if (h < 0.83) o.w = undefined;
      else return e;
      by.set(e.id, o);
      return o;
    });
  return {
    ...net,
    edges,
    nodes: net.nodes.map((n) =>
      n.arms.some((a) => by.has(a.e))
        ? {
            ...n,
            arms: n.arms.map((a) => {
              const e = by.get(a.e);
              return e
                ? { ...a, cls: e.cls, w: e.w, li: a.end ? e.lf : e.lb, lo: a.end ? e.lb : e.lf, swL: 0, swR: 0 }
                : a;
            }),
          }
        : n,
    ),
  };
}
/** Lanes of roads that do not meet anywhere: vehicles can only touch there when the data lays two roads into each other. */
const apart = (a, b) => (a.e !== b.e || a.conn ? ![a.A, a.B].some((n) => n && (n === b.A || n === b.B)) : false);
/** Junctions that no lane geometry can save: two arms almost on top of each other, or a trim longer than any real junction. */
const broken = (g, id) => {
  const A = g.nodes.get(id).raw.arms;
  return A.some((a, i) => a.t > 45 || A.some((b, j) => j > i && a.dx * b.dx + a.dz * b.dz > 0.97));
};
/** Every list and counter of the simulation must agree with the others. */
function audit(sim, g) {
  let n = 0,
    bad = '';
  const seen = new Set();
  for (const l of g.lanes) {
    let c = 0,
      last = 1e9;
    for (let k = l.first; k >= 0; k = sim.behind[k]) {
      const i = k < sim.cap ? k : k - sim.cap;
      if (!sim.alive[i]) bad ||= 'dead vehicle on a lane';
      if (sim.sOf(k) > last + 1e-6) bad ||= 'lane list out of order';
      last = sim.sOf(k);
      if (k < sim.cap) {
        if (sim.lane[i] !== l) bad ||= 'vehicle on two lanes';
        seen.add(i);
      }
      c++;
      if (c > 999) return 'endless lane list';
    }
    if (c !== l.cnt) bad ||= 'wrong lane counter';
    for (let q = l.g; q >= 0; q = sim.gN[q])
      if (sim.gL[q] !== l || !sim.alive[(q / 3) | 0]) bad ||= 'lost junction right';
  }
  for (let i = 0; i < sim.cap; i++)
    if (sim.alive[i]) {
      n++;
      if (!seen.has(i)) bad ||= 'vehicle without a lane';
    }
  if (n !== sim.count) bad ||= 'wrong count';
  return bad;
}
/** Runs one scenario. setup(sim, g) before the start, tick(sim, g, step) before every step. Returns { pass, metrics, failures }. */
export function runScenario(
  net,
  {
    x = 0,
    z = 0,
    radius = 700,
    minutes = 5,
    seed = 7,
    zoneAt,
    hour = 9,
    cap = 2500,
    demand = 1,
    trace,
    setup,
    tick,
    tail,
  } = {},
) {
  const fail = new Map(),
    bad = (what, at, v) => {
      const q = fail.get(what) || { what, n: 0, at, v };
      q.n++;
      fail.set(what, q);
      if (trace) trace(what, at, v, sim);
    };
  const g = LaneGraph.from(net),
    sim = new TrafficSim(g, { cap, radius, seed, zoneAt, types: TYPES });
  for (const l of [...g.lanes]) sim.laneAdded(l);
  setup?.(sim, g);
  sim.clock = hour;
  sim.demand = demand;
  sim.setCentre(x, z, radius);
  const v = validateLanes(g);
  const faults = new Set();
  for (const q of v.list)
    if (broken(g, q.node)) faults.add(q.node);
    else bad('lanes: ' + q.what, q.at, q.v);
  sim.scan();
  const filled = sim.count;
  for (let k = 0; k < 200; k++) sim.step();
  const steps = Math.round((minutes * 60) / DT),
    n = cap,
    L0 = new Array(n).fill(null),
    S0 = new Float64Array(n),
    G0 = new Uint32Array(n),
    arm = new Map(),
    cell = 24,
    hash = new Map();
  let ms = 0,
    kmh = 0,
    km = 0,
    peak = 0,
    minGap = 9,
    hard = sim.log.hard,
    dec = 0,
    crossings = 0,
    onRamp = 0,
    slides = 0,
    slim = 0,
    stood = new Map(),
    served = 0,
    overlap = null;
  const hit = new Set(),
    box = new Float64Array(n * 8);
  for (let q = 0; q < steps; q++) {
    for (let i = 0; i < n; i++) {
      if (!sim.alive[i]) {
        L0[i] = null;
        continue;
      }
      L0[i] = sim.lane[i];
      S0[i] = sim.s[i];
      G0[i] = sim.gen[i];
    }
    tick?.(sim, g, q, bad);
    const t0 = performance.now();
    sim.step();
    const e = performance.now() - t0;
    ms += e;
    peak = Math.max(peak, e);
    hash.clear();
    for (let i = 0; i < n; i++) {
      if (!sim.alive[i]) continue;
      const l = sim.lane[i],
        s = sim.s[i],
        o = i * 12,
        P = sim.pose,
        fx = P[o + 6],
        fz = P[o + 8],
        rx = P[o + 9],
        rz = P[o + 11],
        d = Math.hypot(fx - rx, fz - rz) || 1,
        ux = (fx - rx) / d,
        uz = (fz - rz) / d,
        hl = sim.lenA[i] / 2,
        hw = sim.wid[i] / 2,
        k = i * 8;
      km += sim.v[i] * DT;
      kmh += sim.v[i];
      if (sim.acc[i] < dec) dec = sim.acc[i];
      box[k] = (fx + rx) / 2;
      box[k + 1] = (fz + rz) / 2;
      box[k + 2] = ux;
      box[k + 3] = uz;
      box[k + 4] = hl;
      box[k + 5] = hw;
      box[k + 6] = P[o + 7];
      const h = Math.floor(box[k] / cell) * 4096 + Math.floor(box[k + 1] / cell);
      let b = hash.get(h);
      if (!b) hash.set(h, (b = []));
      b.push(i);
      if (!Number.isFinite(fx + fz + rx + rz + s)) bad('not a number', [0, 0]);
      if (sim.wait[i] > 0 && l.B?.plan && !l.conn && l.first === i) {
        const k2 = l.B.id + '|' + l.arm;
        stood.set(k2, (stood.get(k2) || 0) + 1);
      }
      const p = L0[i],
        at = [Math.round(fx), Math.round(fz)];
      if (sim.dwell[i] > 0 && sim.types[sim.type[i]].bus && sim.v[i] === 0) served++;
      if (l.cls <= R.RAMP && !l.conn) {
        onRamp += l.cls;
        const E = l.e.p,
          m = sim.seg[i],
          w = m + 1 < l.np ? m : l.np - 2,
          lx = l.P[w * 3 + 3] - l.P[w * 3],
          lz = l.P[w * 3 + 5] - l.P[w * 3 + 2];
        let a = 0,
          b = 1e9;
        for (let j = 0; j + 1 < E.length; j++) {
          const e2 = Math.hypot((E[j][0] + E[j + 1][0]) / 2 - fx, (E[j][2] + E[j + 1][2]) / 2 - fz);
          if (e2 < b) {
            b = e2;
            a = j;
          }
        }
        if (l.dir !== 1 || lx * (E[a + 1][0] - E[a][0]) + lz * (E[a + 1][2] - E[a][2]) < 0)
          bad('wrong way on a one-way road', at, l.e.id);
      }
      if (!l.conn && (l.e.cls === R.PEDESTRIAN || l.e.cls === R.STAIR || (l.e.cls === R.ALLEY && l.e.w < 2.98)))
        bad('drives in a street for people', at, l.e.id);
      if (!l.conn && l.e.w < 5 && s > sim.lenA[i] + 0.5) {
        slim++;
        const E = l.e.p;
        for (let q2 = 0; q2 < 4; q2++) {
          const a = q2 & 1 ? hl : -hl,
            b = q2 & 2 ? hw : -hw,
            x = box[k] + ux * a - uz * b,
            z = box[k + 1] + uz * a + ux * b;
          let m = 1e9;
          for (let j = 0; j + 1 < E.length; j++) {
            const ex = E[j + 1][0] - E[j][0],
              ez = E[j + 1][2] - E[j][2],
              t = Math.max(0, Math.min(1, ((x - E[j][0]) * ex + (z - E[j][2]) * ez) / (ex * ex + ez * ez || 1)));
            m = Math.min(m, Math.hypot(E[j][0] + ex * t - x, E[j][2] + ez * t - z));
          }
          if (m > l.e.w / 2 + 0.4) {
            bad('leaves a narrow street', at, +(m - l.e.w / 2).toFixed(2));
            break;
          }
        }
      }
      if (p && G0[i] === sim.gen[i]) {
        // forward only, and red lights
        if (p === l && s < S0[i] - 1e-6) bad('drives backwards', at);
        const moved = Math.hypot(P[o + 6] - P[o], P[o + 8] - P[o + 2]);
        if (
          moved > 0.05 &&
          l.turn !== TURN.U &&
          p.turn !== TURN.U &&
          sim.h1[i]?.turn !== TURN.U &&
          ((P[o + 6] - P[o]) * ux + (P[o + 8] - P[o + 2]) * uz) / moved <
            (l.turn || sim.h1[i]?.turn || sim.h2[i]?.turn ? 0 : 0.5)
        )
          bad('moves sideways or back', at, moved);
        if (moved > sim.v[i] * DT * 1.6 + 0.9) bad('jumps', at, +moved.toFixed(2));
        if (
          p !== l &&
          p.next.indexOf(l) < 0 &&
          p.left !== l &&
          p.right !== l &&
          p.merge === null &&
          !(p.next.length && p.next[0].next.indexOf(l) >= 0)
        )
          bad('leaves the lane graph', at);
        if (p.B?.plan && !p.conn && !inner(p)) {
          const was = p.len - p.stop - S0[i],
            now = l === p ? p.len - p.stop - s : l.from === p || (l !== p.left && l !== p.right) ? -1 : 1;
          if (was > -0.02 && now < -0.02) {
            crossings++;
            const st = signalState(p.B.plan, p.arm, sim.time);
            let a = arm.get(p.B.id + '|' + p.arm);
            if (!a) arm.set(p.B.id + '|' + p.arm, (a = { n: 0 }));
            a.n++;
            if (st === 'R') bad('crosses on red', at, +sim.v[i].toFixed(1));
          }
        }
      }
      // on the lane: both axles on the lane line, or on the slide between two lanes; body inside the lane width
      const lat = sim.latR[i] > -sim.lenA[i] ? 1 : 0;
      if (lat) slides++;
      if (!lat && s > sim.lenA[i] && l.turn !== TURN.U && p?.turn !== TURN.U) {
        sim.point(i, sim.lenA[i] * 0.5);
        const off = Math.hypot(box[k] - sim.t[0], box[k + 1] - sim.t[2]);
        if (off > Math.max(0.35, sim.lenA[i] ** 2 / (7 * Math.max(5, l.minR || 1e3))))
          bad('leaves its lane', at, +off.toFixed(2));
        if (sim.wid[i] > l.lw + 0.05) bad('wider than its lane', at, sim.wid[i]);
      } else if (lat && Math.abs(sim.latG[i] * ease(sim.latR[i] / sim.latL[i])) > 9.5)
        bad('slides too far', at, sim.latG[i]);
    }
    for (const [h, b] of hash)
      for (const dh of [0, 1, 4096, 4097, 4095]) {
        const c = dh ? hash.get(h + dh) : b;
        if (!c) continue;
        for (let u = 0; u < b.length; u++)
          for (let w = dh ? 0 : u + 1; w < c.length; w++) {
            const i = b[u],
              j = c[w];
            if (Math.abs(box[i * 8 + 6] - box[j * 8 + 6]) > 2.5) continue;
            const gp = obb(box, i * 8, j * 8);
            if (gp < minGap) minGap = gp;
            if (gp < -0.04) {
              const key =
                i < j
                  ? i + '_' + sim.gen[i] + '_' + j + '_' + sim.gen[j]
                  : j + '_' + sim.gen[j] + '_' + i + '_' + sim.gen[i];
              if (!hit.has(key)) {
                hit.add(key);
                if (apart(sim.lane[i], sim.lane[j]) && apart(sim.h1[i] || sim.lane[i], sim.h1[j] || sim.lane[j])) {
                  overlap ||= [Math.round(box[i * 8]), Math.round(box[i * 8 + 1])];
                  continue;
                }
                bad('collision', [Math.round(box[i * 8]), Math.round(box[i * 8 + 1])], { d: +gp.toFixed(2), i, j });
              }
            }
          }
      }
  }
  const au = audit(sim, g);
  if (au) bad('books do not balance: ' + au, [0, 0]);
  const tl = tail?.(sim);
  if (tl) bad(tl, [Math.round(sim.cx), Math.round(sim.cz)]);
  if (!filled) bad('no traffic at all', [x, z], g.lanes.length);
  // every signal arm that had vehicles waiting for one and a half cycles must have moved some; arms that should have seen vehicles but did not are counted as empty
  let arms = 0,
    dry = 0,
    empty = 0;
  for (const N of g.nodes.values()) {
    if (!N.plan || Math.hypot(N.x - x, N.z - z) > radius * 0.8) continue;
    for (const a of N.raw.arms) {
      const q = g.armLanes(a);
      if (!q || !q.ins.length || q.ins.every((l) => l.dead) || !N.conns.some((c) => q.ins.includes(c.from))) continue;
      arms++;
      if (!arm.has(N.id + '|' + q.ins[0].arm) && q.ins.some((l) => l.dens * l.len * minutes > 0.8)) empty++;
      if (
        !(arm.get(N.id + '|' + q.ins[0].arm)?.n > 0) &&
        (stood.get(N.id + '|' + q.ins[0].arm) || 0) * DT > N.plan.cycle * 1.5
      ) {
        dry++;
        bad('no flow at a signal arm', [Math.round(N.x), Math.round(N.z)], a.cls);
      }
    }
  }
  let jam = 0,
    worst = 0,
    wa = null;
  for (let i = 0; i < n; i++)
    if (sim.alive[i] && sim.stuck[i] > 130) {
      jam++;
      if (sim.stuck[i] > worst) {
        worst = sim.stuck[i];
        wa = [Math.round(sim.pose[i * 12 + 6]), Math.round(sim.pose[i * 12 + 8])];
      }
    }
  if (jam > sim.count * 0.03 || worst > 280) bad('traffic jam', wa, { cars: jam, seconds: Math.round(worst) });
  const failures = [...fail.values()],
    m = {
      lanes: g.lanes.length,
      connectors: v.connectors,
      filled,
      end: sim.count,
      target: Math.round(sim.target),
      meanKmh: +(kmh / Math.max(1, km / 1) ? ((km / (steps * DT)) * 3.6) / (sim.count || 1) : 0).toFixed(1),
      vehicleKm: Math.round(km / 1000),
      stopLineCrossings: crossings,
      signalArms: arms,
      dryArms: dry,
      emptyArms: empty,
      jam,
      laneChanges: sim.log.changes,
      merges: sim.log.merges,
      busStopSeconds: Math.round(served * DT),
      rampSteps: onRamp,
      narrowSteps: slim,
      minGap: +minGap.toFixed(2),
      hardStops: sim.log.hard - hard,
      ...(overlap ? { dataFaultRoadsOverlapAt: overlap } : {}),
      ...(faults.size ? { dataFaultJunctions: [...faults].slice(0, 9) } : {}),
      msPerStep: +(ms / steps).toFixed(3),
      peakMs: +peak.toFixed(2),
    };
  return { pass: !failures.length, metrics: m, failures, sim, g };
}
/** Signed distance between two oriented boxes (negative = overlap depth), separating axis test. */
function obb(B, a, b) {
  const dx = B[b] - B[a],
    dz = B[b + 1] - B[a + 1];
  let m = -1e9;
  for (let q = 0; q < 4; q++) {
    const s = q < 2 ? a : b,
      x = q & 1 ? -B[s + 3] : B[s + 2],
      z = q & 1 ? B[s + 2] : B[s + 3];
    const ra = B[a + 4] * Math.abs(B[a + 2] * x + B[a + 3] * z) + B[a + 5] * Math.abs(-B[a + 3] * x + B[a + 2] * z),
      rb = B[b + 4] * Math.abs(B[b + 2] * x + B[b + 3] * z) + B[b + 5] * Math.abs(-B[b + 3] * x + B[b + 2] * z);
    m = Math.max(m, Math.abs(dx * x + dz * z) - ra - rb);
  }
  return m;
}

/** Interchange with a barrier on each side street (shut 40 of every 100 s) and people on the zebras: with signals a third of the time, without them whenever zebraClear() lets them go. */
function crossingScenario(o) {
  const net = interchange(),
    E = net.edges.filter((e) => e.cls === R.COLLECTOR || e.cls === R.STREET).slice(0, 4),
    shut = (id, t) => (t + id * 23) % 100 < 40,
    gates = E.map((e, i) => ({ id: i, e: e.id, s: len3(e.p) / 2, r: 7 })),
    free = new Set(
      net.nodes
        .filter((n) => n.arms.length > 2 && n.c !== NODE_CTRL.SIGNAL && n.arms.every((a) => a.cls > R.RAMP))
        .map((n) => n.id),
    ),
    on = new Map();
  let zebras = 0;
  if (!free.size) throw new Error('no crossing without signals in the scenario');
  return runScenario(net, {
    ...o,
    radius: 1700,
    tail: () => (zebras ? null : 'no crossings in the scenario'),
    setup: (sim) => {
      for (const q of gates) sim.addGate(q.e, q.id, q.s, q.r);
      sim.gateClosed = (id) => shut(id, sim.time);
      sim.walkers = (n, a) =>
        free.has(n) ? on.get(n * 16 + a) > sim.time : hash01(n, a, Math.floor(sim.time / 9)) < 0.33;
      busStops(sim, net.edges);
    },
    tick: (sim, g, q, bad) => {
      for (const n of net.nodes)
        if (free.has(n.id))
          n.arms.forEach((a, k) => {
            const key = n.id * 16 + k,
              busy = on.get(key) > sim.time;
            if (!busy && hash01(key, q, 3) < 0.012 && sim.zebraClear(n.id, k)) on.set(key, sim.time + 6);
            if (!(on.get(key) > sim.time)) return;
            const N = g.nodes.get(n.id),
              z = g.zebra(N, k);
            zebras += z > 0 ? 1 : 0;
            for (const c of N.conns)
              if (c.arm === k || c.outArm === k)
                for (let i = c.last; i >= 0; i = sim.ahead[i]) {
                  const at = c.arm === k ? 0 : c.len - z,
                    s = i < sim.cap ? sim.s[i] : -1;
                  if (s >= at && s - sim.v[i] * DT < at && sim.v[i] > 0.3)
                    bad('drives over a zebra with people on it', [n.x, n.z], sim.v[i].toFixed(1));
                }
          });
      for (const w of gates)
        if (shut(w.id, sim.time) && shut(w.id, sim.time - 8)) {
          const X = g.edges.get(w.e);
          for (const l of [...X.F, ...X.B])
            for (const u of l.gates || [])
              for (let k = l.first; k >= 0; k = sim.behind[k])
                if (k < sim.cap && sim.s[k] > u.s + 0.5 && sim.s[k] - sim.lenA[k] < u.s1 - 2)
                  bad(
                    'on the railway while the barriers are down',
                    [w.id, Math.round(sim.time)],
                    +(sim.s[k] - u.s).toFixed(1),
                  );
        }
    },
  });
}
/** Jump to another district while its tiles stream in and the old ones go: the new place must fill and stay full. Uses the node records as they are, even misplaced ones. */
export function jump(data, x0, z0, x, z, o) {
  const t = (v) => Math.floor((v + 24000) / TILE),
    all = (cx, cz) => {
      const l = [];
      for (let j = t(cz - 1250); j <= t(cz + 1250); j++)
        for (let i = t(cx - 1250); i <= t(cx + 1250); i++) {
          const f = path.join(data, 'tiles', `${i}_${j}.skt`);
          if (fs.existsSync(f))
            l.push([
              `${i}_${j}`,
              parseTile(fs.readFileSync(f)).meta,
              Math.hypot((i + 0.5) * TILE - 24000 - cx, (j + 0.5) * TILE - 24000 - cz),
            ]);
        }
      return l.sort((a, b) => a[2] - b[2]);
    },
    A = all(x0, z0),
    B = all(x, z),
    stay = new Set(B.map((q) => q[0]));
  return runScenario(
    { edges: [], nodes: [] },
    {
      ...o,
      x,
      z,
      tail: (sim) =>
        sim.count > sim.target * 0.8 ? null : `only ${sim.count} of ${Math.round(sim.target)} vehicles left`,
      setup: (sim, g) => {
        for (const [k, m] of A) g.addTile(k, m);
        g.flush();
        sim.setCentre(x0, z0, o.radius);
        for (let i = 0; i < 30; i++) sim.step();
        sim.setCentre(x, z, o.radius);
      },
      tick: (sim, g, q) => {
        if (q % 3 === 0 && B.length) {
          const [k, m] = B.shift();
          g.addTile(k, m);
        }
        if (q === 20) for (const [k] of A) if (!stay.has(k)) g.removeTile(k);
        g.work(1.5);
      },
    },
  );
}
/** The camera flies across the city at 45 m/s: tiles come and go like in the renderer. */
function flight(data, x, z, dx, dz, o) {
  const net = new Map(),
    key = (i, j) => i + '_' + j,
    t = (v) => Math.floor((v + 24000) / TILE),
    tile = (i, j) => {
      const k = key(i, j);
      if (!net.has(k)) {
        const f = path.join(data, 'tiles', k + '.skt');
        let m = null;
        if (fs.existsSync(f)) {
          m = parseTile(fs.readFileSync(f)).meta;
          if (!m.nodes.some((n) => n.arms?.length)) m = { edges: m.edges, nodes: [] };
        }
        net.set(k, m);
      }
      return net.get(k);
    };
  const want = (cx, cz) => {
    const w = new Set();
    for (let j = t(cz - 950); j <= t(cz + 950); j++)
      for (let i = t(cx - 950); i <= t(cx + 950); i++)
        if (i >= 0 && j >= 0 && i < TILES && j < TILES && tile(i, j)) w.add(key(i, j));
    return w;
  };
  return runScenario(
    { edges: [], nodes: [] },
    {
      ...o,
      x,
      z,
      tail: (sim) =>
        sim.count > sim.target * 0.8 ? null : `only ${sim.count} of ${Math.round(sim.target)} vehicles left`,
      setup: (sim, g) => {
        for (const k of want(x, z)) g.addTile(k, net.get(k));
        g.flush();
      },
      tick: (sim, g, q) => {
        const cx = x + dx * q * DT,
          cz = z + dz * q * DT;
        sim.setCentre(cx, cz, o.radius);
        if (q % 10 === 0) {
          const w = want(cx, cz);
          for (const k of [...g.tiles.keys()]) if (!w.has(k)) g.removeTile(k);
          for (const k of w) g.addTile(k, net.get(k));
        }
        g.work(1);
      },
    },
  );
}

if (process.argv[1] && path.basename(process.argv[1]) === 'traffic-test.mjs') {
  const A = process.argv,
    all = (k) => A.flatMap((v, i) => (v === '--' + k ? [A[i + 1]] : [])),
    arg = (k, d) => all(k)[0] ?? d,
    data = arg('data', 'public/data'),
    minutes = +arg('minutes', 5),
    radius = +arg('radius', 700),
    seed = +arg('seed', 7),
    demand = +arg('demand', 1);
  let badN = 0;
  const show = (name, r) => {
    if (!r.pass) badN++;
    console.log(`${r.pass ? 'PASS' : 'FAIL'} ${name}\n     ${JSON.stringify(r.metrics)}`);
    for (const f of r.failures.slice(0, 12)) console.log('     -', JSON.stringify(f));
  };
  const zoneAt = zones(data),
    at = all('at');
  if (!at.length) {
    show('interchange', runScenario(interchange(), { radius: 1700, minutes, seed }));
    show('level crossings and people', crossingScenario({ minutes, seed }));
    show(
      'jump to another district',
      jump(data, -1300, 5000, -9450, 4950, { minutes: Math.min(minutes, 2), seed, zoneAt, radius: 700 }),
    );
    show(
      'moving camera, streamed tiles',
      flight(data, -3000, 5000, 45, 6, { minutes: Math.min(minutes, 2), seed, zoneAt, radius: 600 }),
    );
  }
  for (const [name, x, z] of at.length
    ? at.map((s) => [s, ...s.split(',').map(Number)])
    : [
        ['cbd', -1300, 5000],
        ['sakaya', -9450, 4900],
        ['highway', 8200, 11500],
        ['suburb', 19500, -3300],
      ]) {
    const net = loadNet(data, x, z, radius + 250);
    show(
      `${name} ${x},${z}${net.rough ? ' (rough data: node records rebuilt, signals added)' : ''}`,
      runScenario(net, { x, z, radius, minutes, zoneAt, seed, demand, setup: (sim) => busStops(sim, net.edges) }),
    );
  }
  if (!at.length || A.includes('--narrow'))
    for (const [x, z] of at.length ? at.map((s) => s.split(',').map(Number)) : [[19500, -3300]])
      show(
        `narrow and one-way streets ${x},${z}`,
        runScenario(narrowed(loadNet(data, x, z, radius + 250)), { x, z, radius, minutes, zoneAt, seed, demand }),
      );
  console.log(badN ? `\n${badN} scenario(s) failed` : '\nall good');
  process.exitCode = badN ? 1 : 0;
}
