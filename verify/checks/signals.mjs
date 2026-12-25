// Traffic signals of the whole city: every signalled junction of the tiles, its phases against the real paths of the cars and the painted crossings, and the green wave between neighbours.
import fs from 'node:fs';
import path from 'node:path';
import { parallel } from '../../gen/lib/parallel.mjs';
import { signalPlan } from '../../core/signals.js';
import { ROAD_LIST, ROADS as R } from '../../core/constants.js';
import { MAIN, testNode } from '../lib/signal-kernel.mjs';
export const title = 'signals: phases, times, crossings, lamps, green waves';

const kernel = new URL('../lib/signal-kernel.mjs', import.meta.url),
  chunk = (L, n) => {
    const o = [];
    for (let i = 0; i < L.length; i += n) o.push(L.slice(i, i + n));
    return o;
  };
const pct = (L, q) => {
    const s = [...L].sort((a, b) => a - b);
    return s.length ? +s[Math.min(s.length - 1, Math.floor(s.length * q))].toFixed(2) : null;
  },
  share = (L, f) => (L.length ? +(L.filter(f).length / L.length).toFixed(3) : null);

export async function check({ data, ref, log }) {
  const P = ref('pedestrian-vertical').values,
    W = ref('roads').values,
    dir = path.join(data, 'tiles'),
    files = fs.readdirSync(dir).filter((f) => f.endsWith('.skt')),
    threads = 6;
  const lim = {
    cycle: P.signal_cycle_s,
    scrambleCycle: P.scramble_cycle_s,
    scrambleWalk: P.scramble_walk_time_s,
    steady: P.pedestrian_green_steady_min_s.min,
    clear: P.pedestrian_clearance_s_per_m.min,
    refuge: P.crossing_refuge_width_m.min,
    yellow: 3,
    green: 8,
  }; // yellow 3 s and at least 8 s of green for cars: not in the reference files, the usual values in Japan up to 50 km/h
  const S = await parallel(
      kernel,
      chunk(files, 120).map((list) => ({ what: 'scan', list })),
      { shared: { dir }, threads },
    ),
    N = S.flatMap((s) => s.N),
    M = S.flatMap((s) => s.M);
  log(files.length, 'tiles,', N.length, 'signalled junctions,', M.length, 'main road pieces');
  let top = 0;
  for (const n of N) top = Math.max(top, n.id);
  const ids = new Uint8Array(new SharedArrayBuffer((top >> 3) + 1024));
  for (const n of N) ids[n.id >> 3] |= 1 << (n.id & 7);
  const big = { length: ids.length };
  void big;
  const E = (
      await parallel(
        kernel,
        chunk(files, 120).map((list) => ({ what: 'edges', list })),
        { shared: { dir, ids: Object.assign(ids) }, threads },
      )
    ).flat(),
    at = new Map();
  for (const e of E)
    for (const v of new Set([e.a, e.b])) {
      let l = at.get(v);
      if (!l) at.set(v, (l = []));
      l.push(e);
    }
  const res = (
    await parallel(
      kernel,
      chunk(N, 60).map((l) => ({ what: 'test', list: l.map((n) => [n, at.get(n.id) || []]) })),
      { shared: { lim }, threads },
    )
  ).flat();
  const failures = [];
  for (const r of res) for (const [what, value, limit] of r.bad) failures.push({ what, at: r.at, value, limit });
  const kinds = {};
  for (const f of failures) kinds[f.what] = (kinds[f.what] || 0) + 1;
  const Q = res.map((r) => r.m).filter(Boolean),
    sum = (k) => Q.reduce((s, q) => s + q[k], 0);

  // ---- neighbours: from every signal along the main road to the next one
  const w = waves(N, M),
    near = w.filter((q) => q.d <= W.signal_spacing_m.max && q.cls <= R.AVENUE),
    r2 = near.map((q) => (q.a + q.b) / 2),
    best = near.map((q) => Math.max(q.a, q.b)),
    RP = { good: 1.15, bad: 0.85 }; // platoon ratio of the Highway Capacity Manual: share of cars that arrive in the green / share of green. 1 = by chance, from 1.15 on favourable, below 0.85 against the wave. Not in docs/reference
  const med = pct(best, 0.5),
    worse = share(r2, (v) => v < RP.bad),
    same = share(near, (q) => q.same),
    pass2 = near.length === 0 || (med >= RP.good && worse < 0.1 && same > 0.9);
  if (near.length && med < RP.good)
    failures.push({
      what: 'neighbours are not coordinated: platoon ratio of the better direction, median',
      value: med,
      limit: RP.good,
    });
  if (worse >= 0.1)
    failures.push({ what: 'share of links where both directions run against the wave', value: worse, limit: 0.1 });
  if (same <= 0.9)
    failures.push({ what: 'share of neighbours with cycles that fit each other', value: same, limit: 0.9 });
  for (const q of near
    .filter((q) => (q.a + q.b) / 2 < 0.4)
    .sort((a, b) => a.a + a.b - b.a - b.b)
    .slice(0, 40))
    if (worse >= 0.1)
      failures.push({
        what: 'nobody gets a green after a green',
        at: q.at,
        value: +((q.a + q.b) / 2).toFixed(2),
        limit: RP.bad,
      });
  const proof = plant(N, at, lim, M);
  if (proof) failures.push({ what: 'SELF TEST: ' + proof });
  const cyc = {};
  for (const q of Q) cyc[q.C] = (cyc[q.C] || 0) + 1;
  return {
    pass: !failures.length && pass2,
    failures: failures.slice(0, 200),
    metrics: {
      junctions: N.length,
      scramble: sum('scr'),
      faultyJunctions: res.filter((r) => r.bad.length).length,
      kinds,
      cycles: cyc,
      cycle: [
        pct(
          Q.map((q) => q.C),
          0.1,
        ),
        pct(
          Q.map((q) => q.C),
          0.5,
        ),
        pct(
          Q.map((q) => q.C),
          0.9,
        ),
      ],
      pathPairs: sum('pairs'),
      crossingPairs: sum('crossing'),
      rightTurnsThatWait: sum('permit'),
      opposedRightTurns: sum('opposed'),
      oncomingInNarrowLanes: sum('narrow'),
      junctionsWhereTurnsMeetPeople: sum('turnWalk'),
      crossings: sum('walkers'),
      longestRedForPeople: {
        median: pct(
          Q.map((q) => q.waits),
          0.5,
        ),
        worst: pct(
          Q.map((q) => q.waits),
          1,
        ),
      },
      steadyGreenPeople: {
        worst: pct(
          Q.filter((q) => q.steady !== null).map((q) => q.steady),
          0,
        ),
        median: pct(
          Q.filter((q) => q.steady !== null).map((q) => q.steady),
          0.5,
        ),
      },
      clearingReserve: {
        worst: pct(
          Q.filter((q) => q.slack !== null).map((q) => q.slack),
          0,
        ),
        median: pct(
          Q.filter((q) => q.slack !== null).map((q) => q.slack),
          0.5,
        ),
      },
      greenShare: pct(
        Q.map((q) => q.share / Math.max(1, q.phases - q.scr)),
        0.5,
      ),
      neighbours: {
        links: w.length,
        mainRoadsTo400m: near.length,
        nearerThan100m: share(near, (q) => q.d < W.signal_spacing_m.min),
        fittingCycles: same,
        platoonRatioBetterDirection: med,
        platoonRatioBoth: pct(r2, 0.5),
        againstTheWave: worse,
      },
    },
  };
}

/** Pairs of neighbouring signals: { d, cls, a, b: platoon ratio there and back, same: cycles equal or 1 : 2, at }. */
export function waves(N, M) {
  const node = new Map(N.map((n) => [n.id, { n, p: signalPlan(n) }])),
    E = new Map(),
    adj = new Map();
  for (const m of M) {
    const [id, a, b] = m;
    E.set(id, m);
    for (const v of [a, b]) {
      let l = adj.get(v);
      if (!l) adj.set(v, (l = []));
      l.push(m);
    }
  }
  const out = (m, v) => (m[1] === v ? m[7] : m[8]),
    far = (m, v) => (m[1] === v ? m[2] : m[1]),
    runs = (m, v) => (m[1] === v ? m[5] : m[6]),
    o = []; // runs: lanes leaving v
  for (const { n, p } of node.values())
    for (let k = 0; k < n.arms.length; k++) {
      const e0 = E.get(n.arms[k].e);
      if (!e0) continue;
      let e = e0,
        v = n.id,
        d = 0,
        t = 0,
        back = runs(e, far(e, v)) > 0,
        fwd = runs(e, v) > 0,
        cls = e[3];
      for (let h = 0; h < 40; h++) {
        d += e[4];
        t += e[4] / ((ROAD_LIST[e[3]].v / 3.6) * 0.85);
        const u = far(e, v),
          dir = out(e, u);
        v = u;
        if (node.has(v) || d > 900) break;
        let b = null,
          bd = -0.7;
        for (const q of adj.get(v) || []) {
          if (q === e) continue;
          const h2 = out(q, v),
            c = h2[0] * dir[0] + h2[1] * dir[1];
          if (c < bd) {
            bd = c;
            b = q;
          }
        }
        if (!b) break;
        back &&= runs(b, far(b, v)) > 0;
        fwd &&= runs(b, v) > 0;
        cls = Math.max(cls, b[3]);
        e = b;
      }
      const B = node.get(v);
      if (!B || v === n.id || v < n.id) continue;
      const j = B.n.arms.findIndex((a) => a.e === e[0]),
        feed = (X, i) => {
          let b = -1,
            bd = -0.7;
          X.arms.forEach((a, q) => {
            const c = a.dx * X.arms[i].dx + a.dz * X.arms[i].dz;
            if (q !== i && a.li && c < bd) {
              bd = c;
              b = q;
            }
          });
          return b;
        };
      if (j < 0) continue;
      const fa = feed(n, k),
        fb = feed(B.n, j),
        r = [];
      if (fwd && fa >= 0) r.push(ratio(p, fa, B.p, j, t));
      if (back && fb >= 0) r.push(ratio(B.p, fb, p, k, t));
      if (!r.length) continue;
      const c1 = Math.max(p.cycle, B.p.cycle),
        c2 = Math.min(p.cycle, B.p.cycle);
      o.push({
        d,
        cls,
        a: r[0],
        b: r[1] ?? r[0],
        same: c1 === c2 || c1 === 2 * c2,
        at: [Math.round(n.x), Math.round(n.z)],
        to: [Math.round(B.n.x), Math.round(B.n.z)],
      });
    }
  return o;
}
/** Share of the cars leaving signal P during the green of arm i that reach arm j of Q (t seconds away) in its green, divided by the share of green there. */
function ratio(P, i, Q, j, t) {
  const a = P.phases[P.arm[i]],
    b = Q.phases[Q.arm[j]],
    full = P.cycle === Q.cycle ? P.cycle : 3600;
  let hit = 0,
    all = 0;
  for (let c = 0; c < full; c += P.cycle)
    for (let u = 0.5; u < a.green; u++) {
      const T = c + a.start - P.offset + u + 2 + t,
        x = ((((T + Q.offset) % Q.cycle) + Q.cycle) % Q.cycle) - b.start;
      all++;
      if (x >= 0 && x < b.green + 1) hit++;
    } // 2 s to get going
  return hit / all / Math.min(1, (b.green + 1) / Q.cycle);
}

/** Does the check find faults? Two junctions are damaged in memory. */
function plant(N, at, lim, M) {
  const n = N.find(
    (q) =>
      q.arms.length === 4 &&
      !q.scramble &&
      testNode(q, at.get(q.id), lim).bad.every((b) => !/green together|straight over/.test(b[0])),
  );
  if (!n) return 'no sound junction to damage';
  const E = at.get(n.id),
    order = n.arms
      .map((a, i) => [Math.atan2(a.dz, a.dx), i])
      .sort((a, b) => a[0] - b[0])
      .map((q) => q[1]),
    k = order[0],
    j = order[1],
    arms = n.arms.map((a) => ({ ...a }));
  [arms[k].dx, arms[k].dz, arms[j].dx, arms[j].dz] = [arms[j].dx, arms[j].dz, arms[k].dx, arms[k].dz]; // the clock believes that two arms have changed places
  const seen = testNode({ ...n, arms }, E, lim).bad.map((b) => b[0]);
  if (!seen.some((s) => /green together|cars with green|straight over/.test(s)))
    return 'swapped arms were not noticed: ' + seen.join(', ');
  const lone = { ...n, arms: n.arms.map((a, i) => (i < 2 ? a : { ...a, li: 0, lo: 0 })) };
  if (!testNode(lone, E, lim).bad.some((b) => /no roads meet/.test(b[0])))
    return 'signal without a junction was not noticed';
  void M;
  return null;
}
