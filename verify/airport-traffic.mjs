// Plays the timetable of the airport (core/airport.traffic.js) through whole cycles: aircraft on the ground keep clear of each other, of parked ones and of buildings, one aircraft at a time
// uses a runway, aircraft in the air keep 1500 m or 300 m of height. --from s --to s limits the clock.
import * as T from '../core/airport.traffic.js';
import * as A from '../core/airport.js';
import { segSegDist, inPoly } from '../core/geo.js';
const arg = (k, d) => {
  const i = process.argv.indexOf('--' + k);
  return i > 0 ? +process.argv[i + 1] : d;
};
let bad = 0;
const seen = new Set(),
  fail = (k, s) => {
    bad++;
    if (!seen.has(k) && seen.size < 25) {
      seen.add(k);
      console.log('FAIL ' + s);
    }
  };
const F = T.flights(),
  fly = new Set(F.map((f) => f.stand.id)),
  miss = T.flying.filter((s) => !fly.has(s.id));
if (miss.length) fail('miss', `stands without times: ${miss.map((s) => s.id)}`);
const body = (ty, x, y, psi) => {
  const g = A.TYPES[ty],
    c = Math.cos(psi),
    s = Math.sin(psi),
    n = g.nose,
    m = g.len - n,
    w = g.span / 2 - 3;
  return {
    x,
    y,
    r: g.len / 2 + 6,
    L: [
      [
        [x + c * n, y + s * n],
        [x - c * m, y - s * m],
      ],
      [
        [x - c * 4 - s * w, y - s * 4 + c * w],
        [x - c * 4 + s * w, y - s * 4 - c * w],
      ],
    ],
  };
};
const dist = (P, Q) => {
  if (Math.hypot(P.x - Q.x, P.y - Q.y) > P.r + Q.r + 25) return 99;
  let d = 99;
  for (const [a, b] of P.L) for (const [c, e] of Q.L) d = Math.min(d, segSegDist(a, b, c, e));
  return d;
};
const still = A.STANDS.filter((s) => !s.off && !fly.has(s.id)).map((s) => {
  const t = A.TYPES[s.type];
  return { id: s.id, b: body(s.type, s.u - s.d[0] * t.nose, s.v - s.d[1] * t.nose, Math.atan2(s.d[1], s.d[0])) };
});
const P0 = A.PAD,
  boxes = [
    ...A.SITES.filter((b) => b.kind !== 'solar').map((b) => A.siteBox(b)),
    [
      [P0.u0 + 60, P0.v0 + 232],
      [P0.u1 - 60, P0.v0 + 232],
      [P0.u1 - 60, P0.v1],
      [P0.u0 + 60, P0.v1],
    ],
    ...[-380, 0, 380].map((x) => [
      [P0.u + x - 19, P0.v0 + 14],
      [P0.u + x + 19, P0.v0 + 14],
      [P0.u + x + 19, P0.v1],
      [P0.u + x - 19, P0.v1],
    ]),
  ];
const o = {},
  end = arg('to', (24 * 26 * T.SLOT) / 2),
  use = {};
let moving = 0,
  steps = 0,
  low = 99,
  vmax = 0,
  air = 1e9;
for (let t = arg('from', 0); t < end; t += 2) {
  const G = [],
    U = [];
  steps++;
  for (const f of F) {
    const k = T.locate(f, t, o);
    if (!k) continue;
    const [x, y] = T.origin(f, o),
      e = { f, k, x, y, h: o.y, b: o.y < 2 ? body(f.type, x, y, o.psi) : null, psi: o.psi };
    if (![x, y, o.y, o.psi].every(Number.isFinite)) fail('nan', `${f.stand.id}: NaN at ${t}`);
    if (k !== 2) moving++;
    if (o.y < 2) {
      G.push(e);
      vmax = Math.max(vmax, o.w);
    } else U.push(e);
  }
  for (let i = 0; i < G.length; i++) {
    const a = G[i];
    for (let j = i + 1; j < G.length; j++) {
      const b = G[j];
      if (a.k === 2 && b.k === 2) continue;
      const d = dist(a.b, b.b);
      low = Math.min(low, d);
      if (d < 7.5)
        fail(
          a.f.stand.id + b.f.stand.id,
          `t ${t}: ${a.f.stand.id} (${a.k}) and ${b.f.stand.id} (${b.k}) ${d.toFixed(1)} m at ${a.x.toFixed(0)}, ${a.y.toFixed(0)}`,
        );
    }
    if (a.k !== 2) {
      for (const s of still) {
        const d = dist(a.b, s.b);
        if (d < 5) fail(a.f.stand.id + s.id, `t ${t}: ${a.f.stand.id} ${d.toFixed(1)} m from parked ${s.id}`);
      }
      for (const B of boxes)
        for (const [p, q] of a.b.L)
          if (Math.abs(p[0] - B[0][0]) < 900 && (inPoly(B, ...p) || inPoly(B, ...q)))
            fail(a.f.stand.id + 'box', `t ${t}: ${a.f.stand.id} in a building at ${p.map(Math.round)}`);
    }
  }
  for (const r of A.RUNWAYS) {
    const on = [...G, ...U].filter((e) => e.h < 40 && Math.abs(e.y - r.v) < 32 && e.x > r.u0 - 500 && e.x < r.u1 + 60),
      run = on.filter((e) => Math.abs(Math.cos(e.psi)) > 0.95 && (e.h > 1 || r.use === 'land'));
    if (on.length > 1 && run.length && r.use === 'land')
      fail(r.id + 'rw', `t ${t}: ${on.length} aircraft on runway ${r.id}: ${on.map((e) => e.f.stand.id)}`);
    use[r.id] ||= new Set();
    on.forEach((e) => use[r.id].add(e.f.stand.id));
  }
  for (const g of G)
    if (Math.abs(Math.abs(g.y) - 920) < 40 && g.k === 1)
      for (const d of [...G, ...U])
        if (
          d.k === 3 &&
          Math.sign(d.y) === Math.sign(g.y) &&
          Math.abs(Math.abs(d.y) - 920) < 40 &&
          d.x > -1900 &&
          d.x < g.x + 20 &&
          d.h < 30
        )
          fail('cross', `t ${t}: ${g.f.stand.id} crosses in front of ${d.f.stand.id}`);
  for (let i = 0; i < U.length; i++)
    for (let j = i + 1; j < U.length; j++) {
      const a = U[i],
        b = U[j],
        d = Math.hypot(a.x - b.x, a.y - b.y);
      air = Math.min(air, Math.max(d, Math.abs(a.h - b.h) * 5));
      if (d < 1500 && Math.abs(a.h - b.h) < 300 && !(Math.abs(a.y - b.y) > 370 && a.k !== b.k))
        fail('air' + a.f.stand.id, `t ${t}: ${a.f.stand.id} and ${b.f.stand.id} ${d.toFixed(0)} m apart in the air`);
    }
}
console.log(
  `${F.length} aircraft, ${(moving / steps).toFixed(1)} moving on average, runway use ${Object.entries(use)
    .map(([k, s]) => k + ' ' + s.size)
    .join(', ')}, smallest gap on the ground ${low.toFixed(1)} m, top speed on the ground ${vmax.toFixed(0)} m/s`,
);
console.log(bad ? `\n${bad} problem(s)` : '\nall good');
process.exitCode = bad ? 1 : 0;
