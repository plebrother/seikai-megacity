// Worker part of verify/checks/signals.mjs. Reads tiles, tests single junctions. Own geometry and own rules: from the runtime it only takes what is under test, the paths of the
// lane graph (core/lanegraph.js) and the answers of the signal clock (core/signals.js).
import fs from 'node:fs';
import path from 'node:path';
import { decodePack } from '../../core/pack.js';
import { ROADS as R, ROAD_LIST } from '../../core/constants.js';
import { LaneGraph } from '../../core/lanegraph.js';
import { junctionLayout } from '../../core/junction.js';
import { signalPlan, signalState, walkState, walkLeft, lampCode } from '../../core/signals.js';

const metaOf = (dir, f) => decodePack(fs.readFileSync(path.join(dir, f))).meta,
  len2 = (p) => {
    let s = 0;
    for (let i = 1; i < p.length; i++) s += Math.hypot(p[i][0] - p[i - 1][0], p[i][2] - p[i - 1][2]);
    return s;
  };
export const MAIN = (c) => (c >= R.TRUNK && c <= R.COLLECTOR) || c === R.INDUSTRIAL;
/** what = 'scan': signalled nodes and a short record of every main road. 'edges': whole records of the edges that touch a signalled node (ids: bitmap). 'test': [[node, edges]...]. */
export function job({ what, list }, { dir, ids, lim }) {
  if (what === 'scan') {
    const N = [],
      M = [];
    for (const f of list) {
      const m = metaOf(dir, f);
      for (const n of m.nodes)
        if (n.c === 1) {
          if (process.env.SG) {
            globalThis.SGX ||= JSON.parse(fs.readFileSync(process.env.SG));
            const q = globalThis.SGX[n.id];
            if (!q) continue;
            n.sg = q;
          }
          N.push(n);
        }
      for (const e of m.edges)
        if (MAIN(e.cls) && e.lvl === 0) {
          const p = e.p,
            q = p.length - 1,
            h = (a, b) => {
              const x = b[0] - a[0],
                z = b[2] - a[2],
                l = Math.hypot(x, z) || 1;
              return [x / l, z / l];
            };
          M.push([e.id, e.a, e.b, e.cls, len2(p), e.lf, e.lb, h(p[0], p[1]), h(p[q], p[q - 1])]);
        }
    }
    return { N, M };
  }
  if (what === 'edges') {
    const o = [],
      has = (i) => (ids[i >> 3] >> (i & 7)) & 1;
    for (const f of list) for (const e of metaOf(dir, f).edges) if (has(e.a) || has(e.b)) o.push(e);
    return o;
  }
  return list.map(([n, edges]) => testNode(n, edges, lim));
}

const STEP = 0.5,
  BODY = 1.85; // seconds between two looks at the clock; width of a car
const ang = (a, b) => (Math.atan2(a[1] * b[0] - a[0] * b[1], a[0] * b[0] + a[1] * b[1]) * 180) / Math.PI; // + = left, x east, z south
/** Points of a path every 0.7 m: [x, z, metres from its start, heading x, z]. */
function dots(l) {
  const o = [],
    P = l.P,
    S = l.S;
  let hx = 1,
    hz = 0;
  for (let i = 0; i + 1 < l.np; i++) {
    const d = S[i + 1] - S[i],
      n = Math.max(1, Math.ceil(d / 0.7));
    if (d > 1e-6) {
      hx = (P[i * 3 + 3] - P[i * 3]) / d;
      hz = (P[i * 3 + 5] - P[i * 3 + 2]) / d;
    }
    for (let k = 0; k < n; k++) {
      const t = k / n;
      o.push([
        P[i * 3] + (P[i * 3 + 3] - P[i * 3]) * t,
        P[i * 3 + 2] + (P[i * 3 + 5] - P[i * 3 + 2]) * t,
        S[i] + d * t,
        hx,
        hz,
      ]);
    }
  }
  const e = l.np * 3 - 3;
  o.push([P[e], P[e + 2], l.len, hx, hz]);
  return o;
}
/** One signalled junction. Returns { id, at, m: numbers for the statistics, bad: [[what, value, limit]...] }. lim: numbers from docs/reference. */
export function testNode(n, edges, lim) {
  const bad = [],
    fail = (what, value, limit) => {
      if (bad.length < 12 && !bad.some((q) => q[0] === what)) bad.push([what, value, limit]);
    },
    out = { id: n.id, at: [Math.round(n.x), Math.round(n.z)], bad, m: null },
    A = n.arms,
    drive = A.filter((a) => a.li || a.lo).length;
  if (drive < 3) {
    fail('signals where no roads meet', drive, 3);
    return out;
  }
  const g = LaneGraph.from({ nodes: [n], edges }),
    N = g.nodes.get(n.id);
  if (!N?.built || !N.conns.length) {
    fail('no paths through the junction', 0, 1);
    return out;
  }
  const plan = signalPlan(n),
    C = plan.cycle,
    T = Math.round(C / STEP),
    st = A.map((_, i) => Array.from({ length: T }, (_, k) => signalState(plan, i, k * STEP + 0.25))),
    wk = A.map((_, i) => Array.from({ length: T }, (_, k) => walkState(plan, i, k * STEP + 0.25)));
  const runs = (L, on) => {
      const o = [];
      let k0 = 0;
      while (k0 < T && on(L[k0])) k0++;
      if (k0 === T) return [[0, T]];
      for (let k = 1, a = -1; k <= T; k++) {
        const v = on(L[(k0 + k) % T]);
        if (v && a < 0) a = k;
        if ((!v || k === T) && a >= 0) {
          o.push([(k0 + a) % T, k - a + (v ? 1 : 0)]);
          a = -1;
        }
      }
      return o;
    },
    sec = (r) => r.reduce((s, q) => s + q[1], 0) * STEP;
  const scr = !!n.scramble,
    lc = scr ? lim.scrambleCycle : lim.cycle;
  if (C < lc.min || C > lc.max || 3600 % C)
    fail('cycle outside the reference', C, `${lc.min} to ${lc.max}, divides 3600`);
  // ---- paths: which way they turn, where two of them touch
  const V = N.conns
    .filter((c) => c.from.e !== c.to.e)
    .map((c) => {
      const k = c.np * 2 - 2,
        a = ang([c.T[0], c.T[1]], [c.T[k], c.T[k + 1]]);
      return { c, i: c.arm, j: c.outArm, a, turn: Math.abs(a) < 42 ? 0 : a > 0 ? 1 : 2, D: dots(c) };
    }); // turn: 0 straight on, 1 left, 2 right
  /** Do two paths come closer than a car is wide? need: seconds that the first of q may start before the last of p has left (and the reverse), taken where the paths cross; behind the place where they join one car follows the other. */
  const touch = (p, q) => {
    let r = null;
    const vp = p.turn ? 7 : 10,
      vq = q.turn ? 7 : 10,
      sp = p.c.from.stop,
      sq = q.c.from.stop;
    for (const a of p.D)
      for (const b of q.D) {
        if ((a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 >= BODY * BODY) continue;
        r ||= { pq: -9, qp: -9 };
        if (a[3] * b[3] + a[4] * b[4] > 0.87) continue;
        r.pq = Math.max(r.pq, (a[2] + sp + 6) / vp - (b[2] + sq) / 11.1);
        r.qp = Math.max(r.qp, (b[2] + sq + 6) / vq - (a[2] + sp) / 11.1);
      }
    return r;
  };
  /** Is p a right turn against the traffic of q? The arm he takes lies right of the arm that q comes from. */
  const right = (p, q) => {
    if (p.j === q.i) return false;
    const ahead = V.find((v) => v.i === p.i && v.j === q.i);
    return p.a < (ahead ? ahead.a : 0) - 8;
  };
  const face = (i, j) => A[i].dx * A[j].dx + A[i].dz * A[j].dz,
    together = (i, j) => st[i].some((s, k) => s !== 'R' && st[j][k] !== 'R');
  let pairs = 0,
    crossing = 0,
    permit = 0,
    opposed = 0,
    narrow = 0,
    slack = 1e9;
  const late = [];
  for (let x = 0; x < V.length; x++)
    for (let y = x + 1; y < V.length; y++) {
      const p = V[x],
        q = V[y];
      if (p.i === q.i) continue;
      pairs++;
      const z = touch(p, q);
      if (!z) continue;
      crossing++;
      if (together(p.i, q.i)) {
        // the only conflict that may share a green: a right turn that waits for the traffic from the other side
        const rp = right(p, q),
          rq = right(q, p);
        if (face(p.i, q.i) < -0.4 && rp !== rq) permit++;
        else if (face(p.i, q.i) < -0.4 && rp && rq) opposed++;
        else if (face(p.i, q.i) < -0.4 && Math.min(A[p.i].w, A[q.i].w) < 5.5)
          narrow++; /* lanes in which two cars pass each other with care, also at the lights */
        else fail('paths that cross have green together', `arms ${p.i}>${p.j} and ${q.i}>${q.j}`, 'never');
        continue;
      }
      // time between: the last car of one side (passes at the end of the yellow) must have left the shared place before the first of the other side gets there.
      // Not in docs/reference: the formula is the one of the German RiLSA and the Japanese handbook, 10 m/s straight on, 7 m/s in a turn, car 6 m, first car at 11.1 m/s without stopping
      for (const [f, t, by] of [
        [p, q, z.pq],
        [q, p, z.qp],
      ]) {
        const go = runs(st[f.i], (s) => s === 'G'),
          en = runs(st[t.i], (s) => s === 'G');
        let have = 1e9;
        for (const u of go) for (const w of en) have = Math.min(have, (((w[0] - u[0] - u[1]) % T) + T) % T);
        have *= STEP;
        if (have > C / 2) continue;
        const need = lim.yellow + by;
        slack = Math.min(slack, have - need);
        if (process.env.CALIB) (out.need ||= []).push([f.i, t.i, f.j, +need.toFixed(2), f.turn, t.turn]);
        if (have < need - 0.75)
          late.push([need - have, `${have} s, arms ${f.i}>${f.j} then ${t.i}>${t.j}`, '>= ' + need.toFixed(1)]);
      }
    }
  if (late.length) {
    late.sort((a, b) => b[0] - a[0]);
    fail('too little time to clear the junction', late[0][1], late[0][2]);
  }
  // ---- cars
  let gmin = 1e9,
    share = 0;
  for (let i = 0; i < A.length; i++) {
    const from = V.filter((v) => v.i === i);
    if (!from.length) continue;
    const G = runs(st[i], (s) => s === 'G'),
      Y = runs(st[i], (s) => s === 'Y');
    if (!G.length) {
      fail('arm that never gets a green', i, '>= 1 per cycle');
      continue;
    }
    const gs = sec(G);
    gmin = Math.min(gmin, gs);
    share += gs / C;
    if (Y.length !== G.length || Y.some((y) => Math.abs(y[1] * STEP - lim.yellow) > 0.6))
      fail('no yellow of the right length after the green', Y.map((y) => y[1] * STEP).join(' '), lim.yellow);
    if (gs < lim.green) fail('green for cars too short', gs, lim.green);
  }
  // ---- people: crossings where the road layer paints them
  let cross = [],
    waits = 0,
    steady = 1e9,
    walkers = 0,
    turnWalk = 0;
  try {
    cross = junctionLayout(n, A).cross.map((q) => q.arm);
  } catch {
    fail('no layout of the junction', 0, 1);
  }
  for (const i of new Set(cross)) {
    const a = A[i],
      w = runs(wk[i], (s) => s !== 'D'),
      s = sec(runs(wk[i], (q) => q === 'W')),
      b = sec(runs(wk[i], (q) => q === 'B')),
      wide = a.w,
      half = a.med >= lim.refuge ? (a.w + a.med) / 2 : a.w;
    walkers++;
    if (!w.length) {
      fail('crossing where people never get a green', i, '>= 1 per cycle');
      continue;
    }
    waits = Math.max(waits, C - sec(w));
    steady = Math.min(steady, s);
    if (s < lim.steady) fail('steady green for people too short', s, lim.steady);
    if (b < half * lim.clear - 0.51)
      fail('flashing time shorter than the walk across', b, '>= ' + (half * lim.clear).toFixed(1));
    if (s + b + 0.5 < lim.steady + wide * lim.clear)
      fail('green for people too short for the width', s + b, '>= ' + (lim.steady + wide * lim.clear).toFixed(1));
    for (let k = 0; k < T; k++) {
      if (wk[i][k] === 'D') continue;
      if (st[i][k] !== 'R') fail('people cross in front of cars with green', `arm ${i}`, 'never');
      for (const v of V)
        if (v.j === i && st[v.i][k] !== 'R') {
          if (Math.abs(v.a) >= 25) turnWalk = 1;
          else
            fail(
              'cars drive straight over a crossing where people have green',
              `arm ${v.i} to ${i}, ${Math.round(v.a)} deg`,
              'never',
            );
        }
      if (scr && st.some((q) => q[k] !== 'R')) fail('scramble: cars move while people cross', i, 'never');
    }
    if (scr && (s + b < lim.scrambleWalk.min || s + b > lim.scrambleWalk.max))
      fail('scramble: walking time outside the reference', s + b, `${lim.scrambleWalk.min} to ${lim.scrambleWalk.max}`);
  }
  // ---- the lamps count for themselves from their vertex colour (material 35 in src/materials/facades.glsl.js): same answer as the clock of cars and people?
  for (let i = 0; i < A.length; i++)
    for (let kind = 0; kind < 5; kind++) {
      if (kind > 2 ? !(plan.walk[i] >= 0) : !V.some((v) => v.i === i)) continue;
      const L = lampCode(plan, i, kind),
        s = L.color >> 16,
        gr = (L.color >> 8) & 255,
        cy = L.color & 255,
        bl = L.p1 > 0 ? L.p1 : 5;
      for (let k = 0; k < T; k += 3) {
        const t = k * STEP + 0.25,
          v = (((t - s) % cy) + cy) % cy,
          on =
            kind === 0
              ? v < gr
              : kind === 1
                ? v >= gr && v < gr + 3
                : kind === 2
                  ? v >= gr + 3
                  : kind === 3
                    ? v < gr
                    : v >= gr,
          is = kind < 3 ? st[i][k] === 'GYR'[kind] : (kind === 3) === (wk[i][k] !== 'D');
        if (on !== is || (kind === 3 && on && v < gr - bl !== (wk[i][k] === 'W')))
          fail('lamp shows something else than the clock', `arm ${i} lamp ${kind}`, 'equal');
      }
    }
  void walkLeft;
  out.m = {
    C,
    off: plan.offset,
    phases: plan.phases.length,
    pairs,
    crossing,
    permit,
    opposed,
    narrow,
    turnWalk,
    slack: slack > 1e8 ? null : slack,
    gmin,
    share,
    waits,
    steady: steady > 1e8 ? null : steady,
    walkers,
    scr: scr ? 1 : 0,
    top: Math.min(...A.map((a) => a.cls)),
    v: ROAD_LIST[Math.min(...A.map((a) => a.cls))].v,
  };
  return out;
}
