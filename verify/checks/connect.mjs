// Can a car get everywhere and back? Directed graph of all roads (one-way edges, lanes, legal turns of core/lanes.js), access of the lots, 5000 trips, and the
// same question once more for the lane graph that the traffic system builds. Reads net.skt, junctions.skt, buildings.skt, superblocks.json. Needs about 45 s with 6 threads.
// Limits: the largest strongly connected part has to hold 99.5 % of the length (task); detour 1.2 to 1.4 in town (task; street_circuity of roads.json is one street, not a trip).
// Patterns whose module does not exist yet, or named with --unfinished a,b, are counted apart: their small streets come from the stand-in pattern.
import { ROADS as R, ROAD_LIST, NODE_CTRL as C, BF, BFLAG, unpackInfo, ZONE_LIST } from '../../core/constants.js';
import { SpatialGrid, segInt } from '../../core/geo.js';
import { Rng } from '../../core/rng.js';
import { parallel, sharedCopy, sharedArr } from '../../gen/lib/parallel.mjs';
import { readNet, readPack, arcsOf, strong, cars, patterns, median, r1, Faults } from '../lib/roadnet.mjs';
import { gridOf } from '../lib/roadnet-kernel.mjs';
export const title = 'roads: every place can be reached and left by car';
const KERN = new URL('../lib/roadnet-kernel.mjs', import.meta.url),
  SHARE = 0.995,
  ISLAND = 0.3; // ISLAND: km of streets that may hang on stairs only, one small lane of a hill quarter
// people reach the last house on foot: a fire engine has to stand within 140 m of it (rule for "areas where fire fighting is difficult" of the Tokyo fire department; not in roads.json)
const FIRE = 140,
  KMH = {
    [R.EXPRESSWAY]: 78,
    [R.RAMP]: 40,
    [R.TRUNK]: 48,
    [R.BOULEVARD]: 42,
    [R.AVENUE]: 42,
    [R.COLLECTOR]: 34,
    [R.STREET]: 24,
    [R.LANE]: 16,
    [R.ALLEY]: 10,
    [R.MOUNTAIN]: 38,
    [R.INDUSTRIAL]: 38,
    [R.SERVICE]: 18,
  },
  TOLL = 150; // running speeds; a toll gate costs as much as 150 s
export function largest(A, comp, nc) {
  const L = new Float64Array(nc);
  let tot = 0;
  for (let i = 0; i < A.n; i++)
    if (A.use[i]) {
      L[comp[i]] += A.len[i >> 1];
      tot += A.len[i >> 1];
    }
  let b = 0;
  for (let i = 1; i < nc; i++) if (L[i] > L[b]) b = i;
  return { big: b, km: L[b] / 1000, tot: tot / 1000 };
}
/** arcs reached from the marked ones along the movements (back: against them) */
export function flood(A, mark, back = false) {
  let off = A.off,
    next = A.next;
  if (back) {
    off = new Uint32Array(A.n + 1);
    for (const j of A.next) off[j + 1]++;
    for (let i = 0; i < A.n; i++) off[i + 1] += off[i];
    next = new Uint32Array(A.next.length);
    const at = off.slice();
    for (let i = 0; i < A.n; i++) for (let k = A.off[i]; k < A.off[i + 1]; k++) next[at[A.next[k]]++] = i;
  }
  const s = Uint8Array.from(mark),
    q = [];
  for (let i = 0; i < A.n; i++) if (s[i]) q.push(i);
  while (q.length) {
    const v = q.pop();
    for (let k = off[v]; k < off[v + 1]; k++)
      if (!s[next[k]]) {
        s[next[k]] = 1;
        q.push(next[k]);
      }
  }
  return s;
}

/** Part 1, also used with planted faults: what hangs together. */
export function links(g, P, F, M) {
  const A = arcsOf(g),
    { comp, nc } = strong(A),
    W = largest(A, comp, nc),
    E = g.edges,
    mark = new Uint8Array(A.n);
  for (let i = 0; i < A.n; i++) mark[i] = comp[i] === W.big ? 1 : 0;
  const into = flood(A, mark),
    outof = flood(A, mark, true),
    soft = (e) => e.dist > 0 && P.open(P.of(e));
  let okLen = 0,
    all = 0;
  const rest = {},
    by = {},
    half = { n: 0, km: 0 }; // soft: small street of an unfinished pattern
  const up = new Int32Array(g.nodes.length).map((_, i) => i),
    find = (i) => {
      while (up[i] !== i) i = up[i] = up[up[i]];
      return i;
    };
  for (const e of E) if (cars(e)) up[find(e.a)] = find(e.b);
  const root = find(A.from[mark.indexOf(1)]),
    isl = new Map();
  for (const e of E) {
    const i = e.id * 2;
    if (!A.use[i] && !A.use[i + 1]) continue;
    const l = A.len[e.id] / 1000,
      n = A.use[i] + A.use[i + 1],
      good = mark[i] + mark[i + 1],
      s = soft(e);
    if (!s) {
      all += l * n;
      okLen += l * good;
    }
    if (good === n) continue;
    const r = find(e.a);
    if (r !== root) {
      const q = isl.get(r) || { km: 0, soft: 0, e, main: false };
      q.km += l;
      if (s) q.soft += l;
      if (!e.dist) q.main = true;
      if (e.cls < q.e.cls) q.e = e;
      isl.set(r, q);
    }
    const pat = e.dist > 0 ? P.of(e) : 'main roads';
    by[pat] = (by[pat] || 0) + (l * (n - good)) / n;
    if (r !== root) continue;
    if (good) {
      half.n++;
      half.km += l;
      continue;
    }
    /* two-way street that ends where only one-way streets lead away: cars turn in from the other end and drive on; the lane back is for those who park here */ const m =
      e.pts[e.pts.length >> 1];
    for (const k of [i, i + 1]) {
      if (!A.use[k] || mark[k]) continue;
      const what = into[k] ? 'way in but no way out' : outof[k] ? 'way out but no way in' : 'neither way in nor out';
      rest[what] = (rest[what] || 0) + l;
      if (!s)
        F.add(
          `street with ${what}`,
          m[0],
          m[2],
          r1(l * 1000, 0),
          0,
          (e.dist ? 0 : 1000) + l * 100,
          `${ROAD_LIST[e.cls].key} ${pat}`,
        );
    }
  }
  const small = [...isl.values()].filter((q) => q.km <= ISLAND),
    large = [...isl.values()].filter((q) => q.km > ISLAND && q.soft < q.km / 2),
    softIsl = [...isl.values()].filter((q) => q.km > ISLAND && q.soft >= q.km / 2);
  for (const q of large) {
    const m = q.e.pts[q.e.pts.length >> 1];
    F.add(
      'streets without any road to the rest of the city',
      m[0],
      m[2],
      r1(q.km, 2),
      ISLAND,
      q.km * 100 + (q.main ? 1e4 : 0),
      `km, best class ${ROAD_LIST[q.e.cls].key}, ${q.e.dist ? P.of(q.e) : 'main road'}`,
    );
  }
  Object.assign(M, {
    carRoadsKm: Math.round(E.reduce((s, e) => s + (cars(e) ? A.len[e.id] : 0), 0) / 1000),
    strongShare: r1((okLen / all) * 100, 3),
    strongShareWithUnfinished: r1((W.km / W.tot) * 100, 3),
    islands: {
      large: large.length,
      km: r1(large.reduce((s, q) => s + q.km, 0)),
      unfinished: r1(softIsl.reduce((s, q) => s + q.km, 0)),
      small: small.length,
      smallKm: r1(small.reduce((s, q) => s + q.km, 0)),
    },
    trapsKm: Object.fromEntries(Object.entries(rest).map(([k, v]) => [k, r1(v, 2)])),
    outsideKmByPattern: Object.fromEntries(
      Object.entries(by)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 10)
        .map(([k, v]) => [k, r1(v)]),
    ),
    turnsNoLaneServes: A.blocked.length,
    twoWayWithOneLaneInUse: { n: half.n, km: r1(half.km) },
  });
  return { A, mark, share: okLen / all, large: large.length, main: by['main roads'] || 0 };
}

/** Roads and paths that cross in plan have a junction there, or pass with the clearance of the lower one. */
export function crossings(g, V, F, M) {
  const N = g.nodes,
    G = new SpatialGrid(30),
    room = (e) =>
      e.cls === R.STAIR || e.cls === R.PEDESTRIAN || !cars(e)
        ? V.clearance_footway_m.min
        : e.dist > 0
          ? V.clearance_minor_road_m.min
          : V.clearance_road_m.min,
    seen = new Set();
  let n = 0,
    over = 0,
    same = 0;
  for (const e of g.edges) {
    const p = e.pts;
    let way = 0;
    for (let i = 1; i < p.length; i++) {
      const a = [p[i - 1][0], p[i - 1][2]],
        b = [p[i][0], p[i][2]],
        s0 = way;
      way += Math.hypot(b[0] - a[0], b[1] - a[1]);
      const x0 = Math.min(a[0], b[0]),
        z0 = Math.min(a[1], b[1]),
        x1 = Math.max(a[0], b[0]),
        z1 = Math.max(a[1], b[1]);
      G.query(x0, z0, x1, z1, (h) => {
        if (
          h.x0 > x1 ||
          h.x1 < x0 ||
          h.z0 > z1 ||
          h.z1 < z0 ||
          (h.e === e && (i - h.i < 2 || s0 - h.s1 < 0.5)) /* a point that is there twice is no crossing */
        )
          return;
        const r = segInt(a, b, h.a, h.b);
        if (!r) return;
        if (h.e !== e)
          for (const v of [e.a, e.b])
            if ((v === h.e.a || v === h.e.b) && Math.hypot(N[v].x - r.x, N[v].z - r.z) < 1.5) return;
        const y = p[i - 1][1] + (p[i][1] - p[i - 1][1]) * r.t,
          w = h.y0 + (h.y1 - h.y0) * r.u,
          d = Math.abs(y - w),
          key = e.id + '/' + h.e.id;
        if (seen.has(key)) return;
        seen.add(key);
        n++;
        const lim = room(y < w ? e : h.e);
        if (d >= lim) {
          over++;
          return;
        }
        if (d < 0.6) same++;
        F.add(
          d < 0.6
            ? 'roads cross at the same level without a junction'
            : 'too little height where a road crosses another',
          r.x,
          r.z,
          r1(d, 2),
          lim,
          (lim - d) * (e.dist && h.e.dist ? 5 : 20),
          `${ROAD_LIST[e.cls].key} and ${ROAD_LIST[h.e.cls].key}`,
        );
      });
      G.insert({ e, i, a, b, x0, z0, x1, z1, s1: way, y0: p[i - 1][1], y1: p[i][1] }, x0, z0, x1, z1);
    }
  }
  M.crossingsWithoutNode = { n, withRoom: over, tooLow: n - over - same, sameLevel: same };
  return n - over;
}

/** Part 3: links between the arcs as the traffic system builds them, in parts of 3 x 3 km. A part holds all roads of its nodes. */
export async function laneLinks(g, A, build, F) {
  const E = g.edges,
    N = g.nodes,
    J = readPack(build, 'junctions.skt').arrays,
    part = new Map();
  for (const q of N) {
    const k = Math.floor(q.x / 3000) * 1000 + Math.floor(q.z / 3000);
    (part.get(k) || part.set(k, []).get(k)).push(q.id);
  }
  const lj = [];
  for (const ids of part.values()) for (let i = 0; i < ids.length; i += 6000) lj.push(ids.slice(i, i + 6000));
  lj.sort((a, b) => b.length - a.length);
  const make = (ids) => {
    const es = [...new Set(ids.flatMap((i) => N[i].edges))].map((i) => E[i]),
      ns = new Set(es.flatMap((e) => [e.a, e.b])),
      poly = {};
    for (const i of ns) {
      const p = [];
      for (let k = J.off[i]; k < J.off[i + 1]; k++) p.push([J.P[k * 2], J.P[k * 2 + 1]]);
      if (p.length) poly[i] = p;
    }
    return { k: 'lanes', edges: es, nodes: [...ns].map((i) => ({ ...N[i] })), own: ids, poly };
  };
  const lo = [];
  for (let i = 0; i < lj.length; i += 30) lo.push(...(await parallel(KERN, lj.slice(i, i + 30).map(make)))); // in batches, because every part is a copy
  const use = Uint8Array.from(A.use),
    to = Array.from({ length: A.n }),
    odd = {};
  let narrow = 0,
    broken = 0,
    nl = 0,
    faults = 0;
  for (const o of lo) {
    nl += o.lanes;
    for (let k = 0; k < o.none.length; k += 2) {
      const e = E[o.none[k]];
      use[e.id * 2] = use[e.id * 2 + 1] = 0;
      if (cars(e)) {
        if (o.none[k + 1]) broken += A.len[e.id];
        else narrow += A.len[e.id];
      }
    }
    for (let k = 0; k < o.P.length; k += 2) (to[o.P[k]] ||= new Set()).add(o.P[k + 1]);
    for (const q of o.v) {
      faults++;
      odd[q.what] = (odd[q.what] || 0) + 1;
      if (odd[q.what] < 30) F.add('lane graph: ' + q.what, q.at[0], q.at[1], q.v, 0, 1);
    }
  }
  return { use, to, odd, narrow, broken, nl, faults };
}

export async function check({ build, ref, log }) {
  const g = readNet(build),
    P = patterns(build),
    F = new Faults(),
    M = {},
    E = g.edges,
    N = g.nodes;
  const L = links(g, P, F, M),
    { A, mark } = L;
  log('graph', M.strongShare, '%');
  const crossed = crossings(g, ref('roads').values, F, M);

  // ---- lots: a car street in front that belongs to the network, or the next one within reach of a fire engine
  const B = readPack(build, 'buildings.skt'),
    n = B.arrays.b_u32.length / 3,
    state = sharedArr(Uint8Array, E.length),
    seg = [],
    own = [];
  for (const e of E) {
    state[e.id] = !cars(e) ? 0 : mark[e.id * 2] || mark[e.id * 2 + 1] ? 1 : 2;
    if (e.cls < R.TRUNK || e.st === 'T') continue;
    const p = e.pts,
      h = e.w / 2 + Math.max(e.swL, e.swR);
    for (let i = 1; i < p.length; i++) {
      seg.push(p[i - 1][0], p[i - 1][2], p[i][0], p[i][2], h);
      own.push(e.id);
    }
  }
  const sg = sharedCopy(Float32Array.from(seg)),
    G = gridOf(sg),
    S1 = { F: sharedCopy(B.arrays.b_f32), seg: sg, own: sharedCopy(Int32Array.from(own)), state, ...G },
    jobs = [];
  for (let i = 0; i < n; i += 60000) jobs.push({ k: 'lots', from: i, to: Math.min(n, i + 60000), far: 400 });
  const out = await parallel(KERN, jobs, { shared: S1 }),
    front = new Int32Array(n),
    lot = { car: 0, foot: 0, cut: 0, inner: 0, none: 0 },
    far = [],
    farBy = {};
  let tooFar = 0,
    cutHard = 0;
  out.forEach((o, j) => front.set(o.front, jobs[j].from));
  const spots = new Map(),
    spot = (kind, i, v, lim, more) => {
      const x = B.arrays.b_f32[i * BF.N],
        z = B.arrays.b_f32[i * BF.N + BF.Z],
        k = kind + Math.floor(x / 200) + '_' + Math.floor(z / 200),
        q = spots.get(k);
      if (!q || v > q.v) spots.set(k, { kind, x, z, v, lim, more, n: (q?.n || 0) + 1 });
      else q.n++;
    }; // one entry per place of 200 m
  out.forEach((o, j) => {
    for (let i = 0; i < o.front.length; i++) {
      const k = jobs[j].from + i,
        e = o.front[i],
        q = unpackInfo(B.arrays.b_u32[k * 3 + 2]),
        st = e < 0 ? -1 : state[e];
      if (st === 1) {
        lot.car++;
        continue;
      }
      if (st === 2) lot.cut++;
      else if (q.flags & BFLAG.INNER) lot.inner++;
      else if (st === 0) lot.foot++;
      else lot.none++;
      const s = e >= 0 && E[e].dist > 0 && P.open(P.of(E[e])),
        z = ZONE_LIST[q.zone]?.key;
      if (st === 2 && !s) {
        cutHard++;
        spot('lots on a street without way in or out', k, 1, 0, z);
      }
      far.push(o.walk[i]);
      if (o.walk[i] > FIRE) {
        farBy[z] = (farBy[z] || 0) + 1;
        if (!s) {
          tooFar++;
          spot('lot too far from any road for cars', k, Math.round(o.walk[i]), FIRE, z);
        }
      }
    }
  });
  for (const q of spots.values())
    F.add(
      q.kind,
      q.x,
      q.z,
      q.kind[3] === 's' ? q.n : q.v,
      q.lim,
      q.kind[3] === 's' ? q.n : q.v / 10,
      q.more + (q.kind[3] === 's' ? '' : `, ${q.n} lots`),
    );
  M.lots = {
    n,
    ...lot,
    carShare: r1((lot.car / n) * 100, 2),
    distanceToCarRoad: {
      median: r1(median(far)),
      p95: r1(median(far, 0.95)),
      over140m: far.filter((v) => v > FIRE).length,
      byZone: farBy,
    },
  };
  log('lots', JSON.stringify(M.lots));

  // ---- trips between random lots: 250 starts with 20 goals each. Half of the goals lie within 8 km, because most trips do
  const cost = sharedArr(Float32Array, A.n),
    turn = sharedArr(Float32Array, A.next.length),
    xway = sharedArr(Uint8Array, E.length);
  for (let i = 0; i < A.n; i++) {
    const e = E[i >> 1],
      node = N[A.to[i]],
      v = (KMH[e.cls] || 15) * (e.cls === R.EXPRESSWAY && e.w < 8.5 + 1 ? 0.85 : 1);
    cost[i] = (A.len[i >> 1] / v) * 3.6;
    xway[i >> 1] = e.cls <= R.RAMP ? 1 : 0;
    const small = e.dist > 0;
    for (let k = A.off[i]; k < A.off[i + 1]; k++) {
      const a = A.kind[k],
        f = E[A.next[k] >> 1],
        deg = node.edges.length;
      let t = 0;
      if (deg > 2 && e.cls >= R.TRUNK)
        t = node.ctrl === C.SIGNAL ? (a < -37 ? 22 : 13) : node.ctrl === C.STOP ? (small ? 6 : a < -37 ? 5 : 0.5) : 1.2;
      if (a === 200) t += 12;
      if (e.cls > R.RAMP && f.cls === R.RAMP) t += TOLL;
      turn[k] = t;
    }
  }
  const rng = new Rng(20261223),
    T0 = [],
    D0 = [],
    pick = () => {
      for (;;) {
        const i = Math.floor(rng.next() * n);
        if (front[i] >= 0 && state[front[i]] === 1) return i;
      }
    },
    X = (i) => [B.arrays.b_f32[i * BF.N], B.arrays.b_f32[i * BF.N + BF.Z]],
    goal = [];
  for (let i = 0; i < 250; i++) {
    const a = pick(),
      l = [];
    while (l.length < 20) {
      const b = pick(),
        p = X(a),
        q = X(b),
        d = Math.hypot(p[0] - q[0], p[1] - q[1]);
      if (d < 500 || (l.length < 10 && d > 8000)) continue;
      l.push(b);
    }
    T0.push(front[a]);
    D0.push(l.map((b) => front[b]));
    goal.push(l);
  }
  const S2 = {
      off: sharedCopy(A.off),
      next: sharedCopy(A.next),
      cost,
      turn,
      len: sharedCopy(A.len),
      use: sharedCopy(A.use),
      xway,
    },
    tj = [];
  for (let i = 0; i < 250; i += 10) tj.push({ k: 'trips', o: T0.slice(i, i + 10), d: D0.slice(i, i + 10) });
  const res = (await parallel(KERN, tj, { shared: S2 })).flat(),
    mid = (e) => {
      const p = e.pts;
      let s = A.len[e.id] / 2,
        i = 1;
      for (; i < p.length - 1; i++) {
        const l = Math.hypot(p[i][0] - p[i - 1][0], p[i][2] - p[i - 1][2]);
        if (l > s) break;
        s -= l;
      }
      const l = Math.hypot(p[i][0] - p[i - 1][0], p[i][2] - p[i - 1][2]) || 1,
        t = Math.min(1, s / l);
      return [p[i - 1][0] + (p[i][0] - p[i - 1][0]) * t, p[i - 1][2] + (p[i][2] - p[i - 1][2]) * t];
    };
  let found = 0,
    trips = 0;
  const bins = [
      [0, 2],
      [2, 5],
      [5, 10],
      [10, 20],
      [20, 60],
    ].map(([a, b]) => ({ a, b, n: 0, det: [], x: 0, l: 0, v: [], use: 0 })),
    town = [];
  res.forEach((l, i) =>
    l.forEach((r, k) => {
      const a = mid(E[T0[i]]),
        b = mid(E[D0[i][k]]),
        d = Math.hypot(a[0] - b[0], a[1] - b[1]) / 1000;
      trips++;
      if (!r) {
        F.add('trip without a way', a[0], a[1], `to ${b.map(Math.round)}`, 'a way', 1e5);
        return;
      }
      found++;
      if (d < 0.3) return;
      const det = r[1] / 1000 / d,
        q = bins.find((t) => d >= t.a && d < t.b);
      q.n++;
      q.det.push(det);
      q.x += r[2];
      q.l += r[1];
      if (r[2] > 0) q.use++;
      q.v.push((r[1] / r[0]) * 3.6);
      if (d >= 1 && d < 10) town.push(det);
      if (det > 2.6 && d > 1)
        F.add('long way round', a[0], a[1], r1(det, 2), 2.6, det, `to ${b.map(Math.round)}, ${r1(d)} km apart`);
    }),
  );
  M.trips = {
    n: trips,
    found,
    detourTown: {
      median: r1(median(town), 3),
      p90: r1(median(town, 0.9), 2),
      p99: r1(median(town, 0.99), 2),
      over2: town.filter((v) => v > 2).length,
    },
    byKm: bins.map((q) => ({
      km: `${q.a}-${q.b}`,
      n: q.n,
      detour: r1(median(q.det), 2),
      kmh: r1(median(q.v)),
      expresswayLength: r1((q.x / (q.l || 1)) * 100, 0) + '%',
      useIt: r1((q.use / (q.n || 1)) * 100, 0) + '%',
    })),
  };
  log('trips', found, 'of', trips);

  // ---- the lane graph of core/lanegraph.js
  const { use, to, odd, narrow, broken, nl, faults } = await laneLinks(g, A, build, F);
  // main roads that end at the edge of the map are sinks there; the network goes on outside
  const off = new Uint32Array(A.n + 1),
    nx = [];
  for (let i = 0; i < A.n; i++) {
    off[i] = nx.length;
    if (!use[i]) continue;
    const l = to[i];
    if (l)
      for (const j of l) {
        if (use[j]) nx.push(j);
      }
    else
      for (let k = A.off[i]; k < A.off[i + 1]; k++)
        if (A.kind[k] >= 200 && E[i >> 1].cls <= R.AVENUE && use[A.next[k]]) nx.push(A.next[k]);
  }
  off[A.n] = nx.length;
  const LG = { n: A.n, use, off, next: Uint32Array.from(nx), len: A.len },
    c2 = strong(LG),
    W2 = largest(LG, c2.comp, c2.nc);
  let lk = 0,
    la = 0,
    miss = 0;
  const missBy = {};
  for (let i = 0; i < A.n; i++) {
    if (!use[i]) continue;
    const e = E[i >> 1],
      s = e.dist > 0 && P.open(P.of(e));
    if (!s) {
      la += A.len[i >> 1];
      if (c2.comp[i] === W2.big) lk += A.len[i >> 1];
      else if (mark[i]) {
        const m = e.pts[e.pts.length >> 1],
          k = `${ROAD_LIST[e.cls].key}${A.use[i ^ 1] ? '' : ' one-way'}`;
        missBy[k] = r1((missBy[k] || 0) + A.len[i >> 1] / 1000, 2);
        F.add(
          'traffic system finds no way here',
          m[0],
          m[2],
          r1(A.len[i >> 1], 0),
          0,
          (e.dist ? 0 : 500) + A.len[i >> 1] / 10,
          ROAD_LIST[e.cls].key,
        );
      }
    }
    if (mark[i])
      for (let k = A.off[i]; k < A.off[i + 1]; k++)
        if (use[A.next[k]] && A.kind[k] < 200 && !to[i]?.has(A.next[k])) miss++;
  }
  M.laneGraph = {
    lanes: nl,
    strongShare: r1((lk / la) * 100, 3),
    noLanesTooNarrowKm: r1(narrow / 1000),
    noLanesOtherKm: r1(broken / 1000, 2),
    movementsWithoutConnector: miss,
    faults,
    faultKinds: odd,
    cutOffKm: missBy,
  };
  log('lane graph', M.laneGraph.strongShare, '%');
  const pass =
    L.share >= SHARE &&
    L.main < 0.001 &&
    lk / la >= SHARE &&
    found === trips &&
    cutHard / n < 0.0005 &&
    tooFar / n < 0.001 &&
    M.trips.detourTown.median <= 1.4 &&
    L.large === 0 &&
    crossed === 0;
  M.lotsCutOffFinished = cutHard;
  M.lotsTooFarFinished = tooFar;
  return { pass, metrics: M, failures: F.list() };
}
