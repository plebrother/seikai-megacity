// Works in the streets and standing vehicles (stage 80, layers roadworks and kerbside): measured on tile files.
//   node verify/streetlife-test.mjs [--data public/dev/x] [--max 400 tiles] [--minutes 3] [--at x,z] [--r 700] [--world dir with world.json and districts.json] [--records build/dev/x]
// records: the traffic scenario takes lane_closed and kerb_busy of that directory, for a run of stage 80 that is not baked into tiles yet
// 1 records: edge there, inside the drawable part, metres to the junctions, width that remains, slides that fit, no overlaps, bus stops, doors
// 2 things: real outlines of everything the two layers place against the lines the cars drive on (with the way round), lots, height above the road; triangles
// 3 traffic: the scenario of verify/traffic-test.mjs with the obstacles in place; no vehicle may touch a closed part or a standing vehicle
import os from 'node:os';
try {
  os.setPriority(os.constants.priority.PRIORITY_LOW);
} catch {
  /* keep */
}
import fs from 'node:fs';
import path from 'node:path';
import { ROADS as R, ROAD_LIST } from '../core/constants.js';
import { MeshBuilder } from '../core/meshbuilder.js';
import { Rng } from '../core/rng.js';
import { LaneGraph } from '../core/lanegraph.js';
import { laneCount, laneOffset, pointOn, wayRound, withObstacles } from '../core/lanes.js';
import { len3 } from '../core/ribbon.js';
import { parseTile, tileView, buildCell } from '../src/engine/build.js';
import { loadProps } from '../src/engine/props.js';
import roadworks from '../src/layers/roadworks.js';
import kerbside from '../src/layers/kerbside.js';
import furniture from '../src/layers/furniture.js';
import { loadNet, runScenario, zones } from './traffic-test.mjs';

const arg = (k, d) => {
    const i = process.argv.indexOf('--' + k);
    return i > 0 ? process.argv[i + 1] : d;
  },
  data = arg('data', 'public/data'),
  dir = path.join(data, 'tiles'),
  files = fs
    .readdirSync(dir)
    .filter((f) => f.endsWith('.skt'))
    .sort(),
  most = +arg('max', 400),
  step = Math.max(1, Math.floor(files.length / most)),
  glob = arg('world', data),
  world = JSON.parse(fs.readFileSync(path.join(glob, 'world.json'), 'utf8'));
const bad = new Map(),
  fail = (w, at, v) => {
    const q = bad.get(w) || { n: 0, at, v };
    q.n++;
    bad.set(w, q);
  },
  xz = (p) => [Math.round(p[0] * 10) / 10, Math.round(p[1] * 10) / 10],
  { hypot, abs, min, max } = Math,
  num = { tiles: 0, works: 0, groups: 0, things: 0, closed: 0, busy: 0 },
  reached = { left: 9, junction: 99, drive: 9, floats: 0 };
const { defs } = await loadProps(),
  BB = new Map(),
  box = (id) => {
    let b = BB.get(id);
    if (b) return b;
    const m = new MeshBuilder(65536);
    defs.get(id)?.build(m, 0, new Rng(1));
    b = [9, 9, -9, -9, m.nv, m.ni / 3];
    for (let i = 0; i < m.nv; i++) {
      const y = m.pos[i * 3 + 1];
      if (y > 2.6) continue;
      const x = m.pos[i * 3],
        z = m.pos[i * 3 + 2];
      b[0] = min(b[0], x);
      b[1] = min(b[1], z);
      b[2] = max(b[2], x);
      b[3] = max(b[3], z);
    }
    BB.set(id, b);
    return b;
  };
/** Outline of an instance as { x, z, ux, uz (front), a (half along), b (half across) }. */
const outline = (id, x, z, yaw) => {
  const b = box(id),
    ux = Math.sin(yaw),
    uz = Math.cos(yaw),
    cx = (b[0] + b[2]) / 2,
    cz = (b[1] + b[3]) / 2;
  return { x: x + ux * cz + uz * cx, z: z + uz * cz - ux * cx, ux, uz, a: (b[3] - b[1]) / 2, b: (b[2] - b[0]) / 2 };
};
const reach = (q, x, z) => {
  const dx = x - q.x,
    dz = z - q.z;
  return hypot(max(0, abs(dx * q.ux + dz * q.uz) - q.a), max(0, abs(dx * q.uz - dz * q.ux) - q.b));
};
const tris = [];
for (let f = 0; f < files.length; f += step) {
  const T = parseTile(fs.readFileSync(path.join(dir, files[f]))),
    M = T.meta,
    C = M.lane_closed || [],
    B = M.kerb_busy || [];
  if (!C.length && !B.length && !M.kerbside?.length) continue;
  num.tiles++;
  num.closed += C.length;
  num.busy += B.length;
  num.works += M.roadworks?.length || 0;
  num.groups += M.kerbside?.length || 0;
  const byEdge = new Map();
  for (const [L, ctl] of [
    [C, 1],
    [B, 0],
  ])
    for (const o of L) {
      const e = T.edgeById.get(o.edge);
      if (!e) {
        fail('record without its edge', [o.x, o.z], o.edge);
        continue;
      }
      let l = byEdge.get(e);
      if (!l) byEdge.set(e, (l = []));
      l.push({ ...o, ctl });
    }
  for (const [e, L] of byEdge)
    for (const o of L) {
      const len = len3(e.p),
        p = pointOn(e.p, (o.s0 + o.s1) / 2),
        at = xz([p.x, p.z]),
        a = o.s0 - (e.ta || 0),
        b = len - (e.tb || 0) - o.s1,
        n = laneCount(e, o.side),
        w = wayRound(e, { ...o, lane: o.ctl ? o.lane : undefined }, (d, i) => laneOffset(e, d, i));
      reached.junction = min(reached.junction, a, b);
      if (!(o.s1 > o.s0)) fail('empty record', at);
      if (a < 5 || b < 5) fail('nearer than 5 m to a junction', at, min(a, b).toFixed(1));
      if (e.kind || e.tram || e.lc || e.st !== 'G') fail('on a street that must stay free', at, e.kind || e.st);
      if (n > 1) {
        const shut = new Set(
          L.filter((q) => q.side === o.side && q.s1 > o.s0 && q.s0 < o.s1).flatMap((q) =>
            q.ctl ? [q.lane] : wayRound(e, q, (d, i) => laneOffset(e, d, i)).shut.map((s) => s[1]),
          ),
        );
        if (shut.size >= n) fail('no lane left', at);
      } else {
        reached.left = min(reached.left, e.w - o.w);
        if (e.w - o.w < 3.2) fail('less than 3.2 m left', at, (e.w - o.w).toFixed(2));
        if (w.a < (e.ta || 0) || w.b > len - (e.tb || 0))
          fail(
            'way round begins in the junction',
            at,
            [w.a - e.ta, len - e.tb - w.b].map((v) => +v.toFixed(1)),
          );
      }
      for (const q of L)
        if (q !== o && !(o.ctl && q.ctl) && q.s0 < o.s1 + 10 && o.s0 < q.s1 + 10)
          fail('two obstacles beside each other', at);
    }
  const view = tileView(T, 0, -1, world.archetypes),
    got = { i: new Map(), stops: [] },
    probe = { ox: 0, oz: 0, i: got.i };
  void probe;
  const run = (l) =>
    buildCell(view, [{ id: l === roadworks ? 'roadworks' : 'kerbside', lods: [0], build: l.build }], null, {}); // builds with the real output class
  const F = buildCell(view, [{ id: 'furniture', lods: [0], build: furniture.build }], null, {}),
    stops = F.extra?.busstops || [];
  for (const s of stops)
    for (const [e, L] of byEdge)
      for (const o of L) {
        const a = pointOn(e.p, o.s0),
          b = pointOn(e.p, o.s1),
          c = pointOn(e.p, (o.s0 + o.s1) / 2, (o.side * e.w) / 2),
          l = hypot(b.x - a.x, b.z - a.z),
          ux = (b.x - a.x) / l,
          uz = (b.z - a.z) / l;
        if (
          ((s.x - a.x) * uz - (s.z - a.z) * ux) * o.side > 0 &&
          reach({ x: c.x, z: c.z, ux, uz, a: l / 2, b: 3 }, s.x, s.z) < 8
        )
          fail('at a bus stop', xz([s.x, s.z]), e.id);
      }
  // the lines the cars really drive on, shut pieces left out
  const g = LaneGraph.from(withObstacles({ edges: M.edges, nodes: M.nodes }, C, B)),
    line = new Map();
  for (const l of g.lanes) {
    if (l.conn) continue;
    const cells = l.P;
    let s = 0;
    for (let k = 0; k + 1 < l.np; k++) {
      const x = cells[k * 3],
        z = cells[k * 3 + 2],
        X = cells[k * 3 + 3],
        Z = cells[k * 3 + 5],
        d = hypot(X - x, Z - z),
        m = Math.ceil(d / 0.8) || 1;
      for (let j = 0; j < m; j++) {
        const t = s + (d * j) / m;
        if (l.shut?.some((q) => t > q[0] - 1.3 && t < q[1] + 1.3)) continue;
        const px = x + ((X - x) * j) / m,
          pz = z + ((Z - z) * j) / m,
          key = Math.floor(px / 8) + ',' + Math.floor(pz / 8);
        let c = line.get(key);
        if (!c) line.set(key, (c = []));
        c.push([px, pz, l, cells[k * 3 + 1]]);
      }
      s += d;
    }
  }
  for (const lay of [roadworks, kerbside]) {
    const out = run(lay);
    for (const e of out.errors) fail('layer throws', [T.ox, T.oz], e.split('\n').slice(0, 2).join(' '));
    const per = [0, 0, 0, 0],
      I = out.inst || out.instances || {};
    if (!Object.keys(I).length && (lay === kerbside ? M.kerbside?.length : M.roadworks?.length))
      fail('nothing drawn', [T.ox, T.oz]);
    for (const [id, A] of Object.entries(I)) {
      const a = A.length !== undefined ? A : A.data;
      for (let i = 0; i + 5 < a.length; i += 6) {
        const x = a[i] + T.ox,
          y = a[i + 1],
          z = a[i + 2] + T.oz,
          yaw = a[i + 3],
          q = outline(id, x, z, yaw),
          at = xz([x, z]);
        num.things++;
        per[(x - T.ox >= 250 ? 1 : 0) + (z - T.oz >= 250 ? 2 : 0)] += box(id)[5];
        if (!defs.has(id)) fail('unknown prop ' + id, at);
        const r = hypot(q.a, q.b) + 1.2;
        let m = 9;
        for (let u = Math.floor((q.x - r) / 8); u <= Math.floor((q.x + r) / 8); u++)
          for (let v = Math.floor((q.z - r) / 8); v <= Math.floor((q.z + r) / 8); v++)
            for (const p of line.get(u + ',' + v) || []) if (abs(p[3] - y) < 3.5) m = min(m, reach(q, p[0], p[1]));
        reached.drive = min(reached.drive, m);
        if (m < 0.98) fail('in the way of the cars: ' + id, at, +m.toFixed(2));
        for (const b of view.buildings) {
          const h = hypot(b.w, b.d) / 2 + r;
          if (abs(b.x - x) > h || abs(b.z - z) > h) continue;
          const s = Math.sin(b.yaw),
            c = Math.cos(b.yaw);
          for (const [i2, j2] of [
            [0, 0],
            [1, 1],
            [1, -1],
            [-1, 1],
            [-1, -1],
          ]) {
            const X = q.x + q.ux * q.a * i2 + q.uz * q.b * j2 - b.x,
              Z = q.z + q.uz * q.a * i2 - q.ux * q.b * j2 - b.z;
            if (abs(X * c - Z * s) < b.w / 2 - 0.05 && abs(X * s + Z * c) < b.d / 2 - 0.05) {
              fail('inside a lot: ' + id, at, b.arch);
              break;
            }
          }
          if (reach(q, b.x + (s * b.d) / 2, b.z + (c * b.d) / 2) < 0.6) fail('in front of a door: ' + id, at, b.arch);
        }
        let best = 9,
          top = null;
        for (const e of view.edges) {
          const p = e.p;
          if (e.lvl || e.st !== 'G') continue;
          for (let k = 1; k < p.length; k++) {
            const A0 = p[k - 1],
              B0 = p[k],
              dx = B0[0] - A0[0],
              dz = B0[2] - A0[2],
              t = max(0, min(1, ((x - A0[0]) * dx + (z - A0[2]) * dz) / (dx * dx + dz * dz || 1))),
              d = hypot(A0[0] + dx * t - x, A0[2] + dz * t - z) - e.w / 2;
            if (d < best) {
              best = d;
              top = A0[1] + (B0[1] - A0[1]) * t + (d > 0 ? 0.15 : 0);
            }
          }
        }
        if (best < 1.5) {
          const d = y - top;
          reached.floats = max(reached.floats, abs(d));
          if (d > 0.075 || d < -0.03) fail('not on the ground: ' + id, at, +d.toFixed(3));
        }
      }
    }
    tris.push(...per.map((n) => [n, lay === roadworks ? 'roadworks' : 'kerbside', files[f]]));
  }
}
tris.sort((a, b) => b[0] - a[0]);
const show = () => {
  for (const [w, q] of bad) console.log('FAIL', w, 'x' + q.n, JSON.stringify(q.at), JSON.stringify(q.v ?? ''));
};
console.log(JSON.stringify(num));
console.log(
  'smallest: width left',
  reached.left.toFixed(2),
  'to a junction',
  reached.junction.toFixed(1),
  'outline to a driving line',
  reached.drive.toFixed(2),
  '| largest distance from the ground',
  reached.floats.toFixed(3),
);
const used = tris.filter((q) => q[0]);
console.log(
  'instance triangles per 250 m cell: most',
  tris
    .slice(0, 3)
    .map((q) => q.join(' '))
    .join(', '),
  '| middle',
  used[used.length >> 1]?.[0],
);
let ok = !bad.size;
show();
const minutes = +arg('minutes', 3),
  at = arg('at')?.split(',').map(Number);
if (minutes > 0 && at) {
  const rad = +arg('r', 700),
    net = loadNet(data, at[0], at[1], rad + 300),
    C = [],
    B = [],
    own = arg('records');
  if (own)
    for (const [k, l] of [
      ['lane_closed', C],
      ['kerb_busy', B],
    ])
      l.push(
        ...JSON.parse(fs.readFileSync(path.join(own, `extras_${k}.json`), 'utf8')).filter(
          (o) => hypot(o.x - at[0], o.z - at[1]) < rad + 900,
        ),
      );
  else
    for (const f of files) {
      const [i, j] = f.split('.')[0].split('_').map(Number);
      if (abs(i * 500 - 23750 - at[0]) > rad + 600 || abs(j * 500 - 23750 - at[1]) > rad + 600) continue;
      const M = parseTile(fs.readFileSync(path.join(dir, f))).meta;
      C.push(...(M.lane_closed || []));
      B.push(...(M.kerb_busy || []));
    }
  const N = withObstacles(net, C, B),
    Q = [];
  for (const e of N.edges)
    for (const o of e.ob || []) {
      const a = pointOn(e.p, o.s0),
        b = pointOn(e.p, o.s1),
        h = e.w / 2,
        l = hypot(b.x - a.x, b.z - a.z),
        ux = (b.x - a.x) / l,
        uz = (b.z - a.z) / l,
        lw = ROAD_LIST[e.cls].lw / 2,
        n = laneCount(e, o.side);
      let v0 = h - o.w + (o.ctl || e.w - o.w < 3.255 ? 0 : 0.12) /* stage 80 writes the group 12 cm wider than it is */,
        v1 = h;
      if (o.ctl && n > 1) {
        const c = abs(laneOffset(e, o.side, o.lane));
        v0 = c - lw + 0.1;
        v1 = o.lane ? c + lw - 0.1 : h;
      }
      const m = (o.side * (v0 + v1)) / 2,
        x = (a.x + b.x) / 2 + uz * m,
        z = (a.z + b.z) / 2 - ux * m;
      Q.push({ x, z, ux, uz, a: l / 2, b: (v1 - v0) / 2, y: (a.y + b.y) / 2, e: e.id, n: 0 });
    }
  const grid = new Map();
  for (const q of Q)
    for (let u = Math.floor((q.x - q.a - 9) / 40); u <= Math.floor((q.x + q.a + 9) / 40); u++)
      for (let v = Math.floor((q.z - q.a - 9) / 40); v <= Math.floor((q.z + q.a + 9) / 40); v++) {
        const k = u * 4096 + v;
        let l = grid.get(k);
        if (!l) grid.set(k, (l = []));
        l.push(q);
      }
  let passed = 0;
  const seen = new Set(),
    tick = (sim, g, step, no) => {
      if (step % 3) return;
      for (let i = 0; i < sim.alive.length; i++) {
        if (!sim.alive[i]) continue;
        const o = i * 12,
          P = sim.pose,
          fx = P[o + 6],
          fz = P[o + 8],
          rx = P[o + 9],
          rz = P[o + 11],
          cx = (fx + rx) / 2,
          cz = (fz + rz) / 2,
          l = grid.get(Math.floor(cx / 40) * 4096 + Math.floor(cz / 40));
        if (!l) continue;
        const d = hypot(fx - rx, fz - rz) || 1,
          ux = (fx - rx) / d,
          uz = (fz - rz) / d,
          hl = sim.lenA[i] / 2,
          hw = sim.wid[i] / 2;
        for (const q of l) {
          if (abs(q.y - P[o + 7]) > 3) continue;
          const along = (cx - q.x) * q.ux + (cz - q.z) * q.uz,
            across = (cx - q.x) * q.uz - (cz - q.z) * q.ux;
          if (abs(along) < q.a + hl && abs(across) < 9) {
            const k = q.e + '|' + i + '|' + sim.gen[i];
            if (!seen.has(k)) {
              seen.add(k);
              passed++;
              q.n++;
            }
          }
          let gap = -9;
          const ax = [
            [ux, uz],
            [uz, -ux],
            [q.ux, q.uz],
            [q.uz, -q.ux],
          ];
          for (const [X, Z] of ax) {
            const s =
              abs((cx - q.x) * X + (cz - q.z) * Z) -
              (hl * abs(ux * X + uz * Z) + hw * abs(uz * X - ux * Z)) -
              (q.a * abs(q.ux * X + q.uz * Z) + q.b * abs(q.uz * X - q.ux * Z));
            gap = max(gap, s);
          }
          if (gap < -0.05)
            no('drives through works or a standing vehicle', [Math.round(cx), Math.round(cz)], +gap.toFixed(2));
        }
      }
    };
  for (const [name, NN, tk] of [
    ['with', N, tick],
    ['without', net, null],
  ]) {
    const r = runScenario(NN, { x: at[0], z: at[1], radius: rad, minutes, zoneAt: zones(glob), tick: tk }),
      m = r.metrics;
    console.log(
      `${name} obstacles:`,
      JSON.stringify({
        places: Q.length,
        cars: m.end,
        meanKmh: m.meanKmh,
        vehicleKm: m.vehicleKm,
        laneChanges: m.laneChanges,
        jam: m.jam,
        minGap: m.minGap,
        passed: tk ? passed : 0,
        usedPlaces: tk ? Q.filter((q) => q.n).length : 0,
      }),
    );
    for (const q of r.failures) {
      console.log(tk ? 'FAIL' : 'also without', JSON.stringify(q));
      if (tk && /works|jam|overlap|collid|drives|finite|number/i.test(q.what)) ok = false;
    }
  }
}
console.log(ok ? 'PASS' : 'FAILED');
process.exit(ok ? 0 : 1);
