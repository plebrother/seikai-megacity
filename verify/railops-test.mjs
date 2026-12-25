// Two simulated hours of railway operation.   node verify/railops-test.mjs [--data public/data] [--hours 2]
// Checks: free distance between trains on one track, stops on the mark, continuous motion, speed limits, crossing
// movements at terminals and on single track, dwell and headway, survival of broken data.
import fs from 'node:fs';
import {
  buildNetwork,
  position,
  lateral,
  carPose,
  trackGap,
  departures,
  crossovers,
  platformSide,
  approach,
  arcAt,
} from '../core/railops.js';
import { Path } from '../src/layers/rail-path.js';
const arg = (k, d) => {
    const i = process.argv.indexOf('--' + k);
    return i > 0 ? process.argv[i + 1] : d;
  },
  file = arg('data', 'public/data') + '/rail.json',
  HOURS = +arg('hours', 2);
let bad = 0;
const say = (ok, s) => {
  if (!ok) bad++;
  console.log((ok ? 'ok   ' : 'FAIL ') + s);
};
const net = buildNetwork(JSON.parse(fs.readFileSync(file, 'utf8')));
console.log(`${file}: ${net.lines.size} lines, ${net.trains.length} trains`);
for (const e of net.errors) say(false, e);
const HEAD = {
  loop: 180,
  main: 240,
  private: 300,
  metro: 210,
  hsr: 600,
  freight: 1500,
  tram: 300,
  monorail: 360,
  mountain: 1200,
  funicular: 480,
};
for (const op of net.lines.values()) {
  const q = op.q,
    P = [],
    o = {},
    end = HOURS * 3600,
    dt = 0.5;
  let gap = { gap: Infinity },
    stop = 0,
    stops = 0,
    jump = 0,
    over = 0,
    acc = 0,
    lat = 0,
    vmax = 0,
    dwellMin = 1e9,
    dwellMax = 0,
    opposed = 0,
    move = 0,
    side = 0,
    doors = 0;
  const L = op.path.L;
  if (!op.trains.length) {
    say(false, `${op.id} runs no trains`);
    continue;
  }
  const limAt = (i, s) =>
    (s < 0 || s > L) && !op.path.closed ? 1e9 : (op.tracks[i].limit[Math.round(op.path.wrap(s) / 5)] ?? 1e9);
  // independent of the timetable code: lateral acceleration on the path the train centre really takes
  const pull = (o, s) => {
    const w = q.w,
      g = (d) => {
        const x = [0, 0, 0];
        op.path.at(s + d, lateral(op, o.sv, o.dir, s + d), x);
        return x;
      },
      a = g(-w),
      b = g(0),
      c = g(w),
      h = Math.atan2(b[2] - a[2], b[0] - a[0]) - Math.atan2(c[2] - b[2], c[0] - b[0]);
    return (o.v * o.v * Math.abs(h - Math.round(h / 6.2831853) * 6.2831853)) / w;
  };
  for (let t = 0; t <= end; t += dt) {
    if (t % 2 === 0) {
      const g = trackGap(op, op.trains, t);
      if (g.gap < gap.gap) gap = { ...g, t };
    }
    op.trains.forEach((tr, i) => {
      if (t % 1 && i % 3) return;
      const p = (P[i] ||= { t: -1 }),
        h = tr.len / 2;
      position(op, tr, t, o);
      const off = lateral(op, o.sv, o.dir, o.s);
      if (p.t >= 0 && o.state !== 'off' && p.state !== 'off') {
        const d = t - p.t;
        let ds = o.s - p.s;
        if (op.path.closed) ds -= Math.round(ds / L) * L;
        const vm = Math.max(o.v, p.v) + 0.5 * q.b * d + 0.2;
        jump = Math.max(jump, Math.abs(ds) - vm * d);
        acc = Math.max(acc, Math.abs(o.v - p.v) / d);
        lat = Math.max(lat, Math.abs(off - p.off) - Math.abs(ds) * 0.35);
        move = Math.max(move, Math.abs(ds));
        if (ds * o.dir < -1e-6 && p.dir === o.dir) opposed++;
      }
      if (o.state === 'dwell' || o.state === 'turn') {
        stops++;
        const s0 = o.at.s;
        let e = Math.abs(o.s - s0);
        if (op.path.closed) e = Math.min(e % L, L - (e % L));
        stop = Math.max(stop, e);
        if (o.v !== 0) stop = 9;
      }
      if (o.state !== 'off') {
        vmax = Math.max(vmax, o.v);
        for (let k = -h; k <= h; k += Math.max(5, h / 6))
          over = Math.max(over, o.v - limAt(o.dir > 0 ? o.sv.up : o.sv.down, o.s + k));
        if (t % 10 === 0 && o.v > 6 && o.s > q.w && o.s < L - q.w) side = Math.max(side, pull(o, o.s));
        if (o.door > 0 && !platformSide(op, o)) doors++;
      }
      p.t = t;
      p.s = o.s;
      p.v = o.v;
      p.dir = o.dir;
      p.state = o.state;
      p.off = off;
    });
  }
  for (const v of op.services)
    for (const e of v.ev)
      if (e.kind === 'dwell') {
        dwellMin = Math.min(dwellMin, e.dt);
        dwellMax = Math.max(dwellMax, e.dt);
      }
  const f = [],
    s0 = op.services[0];
  if (gap.gap < q.block)
    f.push(`trains ${gap.a.id} and ${gap.b.id} only ${gap.gap.toFixed(1)} m apart at t=${gap.t} s=${gap.s.toFixed(0)}`);
  if (stop > 0.5) f.push(`stop off the mark by ${stop.toFixed(2)} m`);
  if (jump > 0.05) f.push(`position jumps by ${jump.toFixed(2)} m`);
  if (lat > 0.05) f.push(`sideways jump ${lat.toFixed(2)} m`);
  if (over > 0.35) f.push(`speeding by ${(over * 3.6).toFixed(1)} km/h`);
  if (vmax > q.v / 3.6 + 1e-6) f.push('above the line speed');
  if (acc > Math.max(q.a, q.b) * 1.02) f.push(`acceleration ${acc.toFixed(2)}`);
  if (opposed) f.push('runs backwards');
  if (side > q.lat * 1.6) f.push(`${side.toFixed(2)} m/s2 sideways in a curve`);
  if (op.kind !== 'freight' && dwellMax && (dwellMin < 24.9 || dwellMax > 115.1))
    f.push(`dwell ${dwellMin.toFixed(0)}..${dwellMax.toFixed(0)}`);
  if (Math.abs(s0.head / (HEAD[op.kind] || 240) - 1) > 0.25)
    f.push(`headway ${s0.head.toFixed(0)} s instead of ${HEAD[op.kind]}`);
  const moved = op.stations
    .filter((s, i) => op.services.some((v) => v.stops.some((x) => x.i === i && Math.abs(x.s - s.s) > 1)))
    .map((s) => s.name);
  say(
    !f.length,
    `${op.id.padEnd(9)} ${op.trains.length} trains, every ${s0.head.toFixed(0)} s, gap ${gap.gap.toFixed(0)} m (block ${q.block}), top ${(vmax * 3.6).toFixed(0)} km/h, side ${side.toFixed(2)} m/s2, stop error ${stop.toFixed(3)} m, crossovers ${crossovers(op).length} ${moved.length ? `[stop moved at track end: ${moved.join(' ')}] ` : ''}${f.join('; ')}`,
  );
}
{
  // cars of one train stay coupled and follow the track, also in curves and crossovers
  let worst = 0,
    at = '';
  const o = {},
    a = {},
    b = {};
  for (const tr of net.trains)
    for (let t = 0; t < 3600; t += 37) {
      position(tr.op, tr, t, o);
      if (o.state === 'off') continue;
      for (let i = 1; i < tr.cars.length; i++) {
        carPose(tr.op, tr, o, i - 1, a);
        carPose(tr.op, tr, o, i, b);
        if (!a.on || !b.on || Math.abs(a.fy) > 0.2) continue;
        const ha = tr.cars[i - 1].len / 2,
          hb = tr.cars[i].len / 2,
          d = Math.hypot(
            a.x - a.fx * ha - b.x - b.fx * hb,
            a.y - a.fy * ha - b.y - b.fy * hb,
            a.z - a.fz * ha - b.z - b.fz * hb,
          );
        if (d > worst) {
          worst = d;
          at = `${tr.id} car ${i} t=${t}`;
        }
      }
    }
  say(worst < 1.2, `couplers meet within ${worst.toFixed(2)} m (${at})`);
}
{
  // the bogies stand on the rails that src/layers/rail.js draws, everywhere but in the crossovers (src/systems/trains.turnouts.js)
  let worst = 0,
    at = '',
    n = 0;
  const o = {};
  for (const op of net.lines.values()) {
    if (op.kind === 'metro') continue;
    const l = op.line,
      P = new Path({
        kind: l.kind,
        tracks: l.tracks,
        p: l.pts,
        mid: l.kind === 'funicular' ? op.path.L / 2 : undefined,
        sta: (l.stations || [])
          .filter((q) => q.name)
          .flatMap((q) =>
            (op.path.closed ? [-1, 0, 1] : [0]).map((w) => ({
              ...q,
              c: q.s + w * op.path.L,
              len: Math.max(20, Math.min(440, q.len || 200)),
            })),
          ),
      }),
      X = crossovers(op);
    for (const tr of op.trains)
      for (let t = 0; t < 7200; t += 61) {
        position(op, tr, t, o);
        if (o.state === 'off') continue;
        for (const c of tr.cars)
          for (const e of [-0.5, 0.5]) {
            const u = op.path.wrap(o.s + c.off + c.base * e);
            if (u < 5 || u > op.path.L - 5 || X.some((x) => u > x.s0 && u < x.s1)) continue;
            const d = lateral(op, tr.sv, o.dir, u),
              D = Array.from({ length: P.tracks }, (_, i) => P.offI(i, u)),
              L = P.loop(u, u);
            if (L) D.push(L(P.at(u, false)));
            for (const p of P.pass?.(u, u) || []) D.push(p(P.at(u, false)));
            const m = Math.min(...D.map((v) => Math.abs(v - d)));
            n++;
            if (m > worst) {
              worst = m;
              at = `${tr.id} s=${u.toFixed(0)}`;
            }
          }
      }
  }
  say(worst < 0.05, `${n} bogies stand on drawn tracks, worst ${(worst * 1000).toFixed(0)} mm ${at}`);
}
{
  const o = {},
    t0 = performance.now();
  let c = 0;
  for (let k = 0; k < 200; k++) for (const tr of net.trains) c += position(tr.op, tr, k * 97.3, o).s;
  const us = ((performance.now() - t0) * 1000) / 200 / net.trains.length;
  say(us < 5 && Number.isFinite(c), `position() ${us.toFixed(2)} us`);
  const nm = [...net.lines.values()][0]?.stations[0]?.name,
    d = departures(net, nm, 5000, 8),
    bad2 = d.filter((x) => {
      const tr = net.byId.get(x.train),
        p = position(tr.op, tr, 5000 + x.in + 0.5, {}),
        q = position(tr.op, tr, 5000 + x.in - 0.5, {});
      return p.state !== 'run' || q.at?.name !== nm;
    });
  say(
    d.length === 8 && !bad2.length,
    `departure board of ${nm} agrees with the trains: ${d
      .slice(0, 4)
      .map((x) => `${x.zh}→${x.to} ${x.in.toFixed(0)}s`)
      .join(', ')}`,
  );
}
{
  // passengers need a platform wherever a train stops
  const no = new Map();
  for (const op of net.lines.values())
    if (op.kind !== 'freight')
      for (const sv of op.services)
        for (const e of sv.ev)
          if (e.at && e.kind !== 'run' && !platformSide(op, { at: e.at, sv, dir: e.dir })) {
            if (!no.has(op.id)) no.set(op.id, new Set());
            no.get(op.id).add(e.at.name);
          }
  const s = [...no].map(([k, v]) => `${k} ${[...v].join(' ')}`).join(', ');
  say(
    ![...no.keys()].some((k) => net.lines.get(k).tracks.length > 1),
    no.size ? `stops on a track without a platform, doors stay shut: ${s}` : 'every stop has a platform',
  );
}
{
  // the two cars of a funicular hang on one cable
  let off = 0,
    n = 0;
  for (const op of net.lines.values())
    if (op.kind === 'funicular')
      for (let t = 0; t < 7200; t += 3) {
        const [a, b] = op.trains.map((tr) => position(op, tr, t, {}));
        n++;
        off = Math.max(off, Math.abs(a.s + b.s - op.path.L));
        if (a.v > 0 && a.dir === b.dir) off = 99;
      }
  if (n) say(off < 0.05, `funicular cars mirror each other within ${off.toFixed(3)} m`);
}
{
  // level crossings: approach() against a second by second look at the bogies of every train
  let n = 0,
    wrong = [],
    closed = 0;
  const o = {};
  for (const op of net.lines.values())
    if (op.trains.length && op.kind !== 'metro')
      for (let k = 0; k < 6; k++) {
        const s = (op.path.L * (k + 0.37)) / 6.4,
          q = [0, 0, 0];
        op.path.at(s, 1.5, q);
        const u = arcAt(op, q[0], q[2]);
        if (Math.abs(u - s) > 1) wrong.push(`${op.id}: arcAt off by ${(u - s).toFixed(1)} m`);
        const on = (t) =>
          op.trains.some((tr) => {
            position(op, tr, t, o);
            if (o.state === 'off') return false;
            let d = o.s - s;
            if (op.path.closed) d -= Math.round(d / op.path.L) * op.path.L;
            return Math.abs(d) < tr.len / 2 + 8;
          });
        for (let t = 1000; t < 4000; t += 171) {
          const a = approach(op, s, t, 40);
          n++;
          let b = Infinity;
          for (let w = 0; w <= 40 && b === Infinity; w += 0.5) if (on(t + w)) b = w;
          if (a < 40) closed++;
          if (Math.abs(Math.min(a, 40) - Math.min(b, 40)) > 0.7)
            wrong.push(`${op.id} s=${s.toFixed(0)} t=${t}: ${a.toFixed(1)} instead of ${b}`);
        }
      }
  say(!wrong.length, `approach() right in ${n} cases, ${closed} with a train coming ${wrong.slice(0, 3).join(' | ')}`);
}
{
  // odd data: nothing may throw, broken lines are skipped
  const line = (o) => ({
    id: 'x',
    zh: 'x',
    kind: 'main',
    color: 1,
    tracks: 2,
    pts: Array.from({ length: 81 }, (_, i) => [i * 50, 5, Math.sin(i / 9) * 300]),
    st: 'G'.repeat(80),
    stations: [
      { name: 'a', s: 0 },
      { name: 'b', s: 1900 },
      { name: 'c', s: 3900, len: 200 },
    ],
    ...o,
  });
  const cases = {
    empty: { pts: [] },
    nopts: { pts: undefined },
    nan: {
      pts: [
        [0, 0, 0],
        [NaN, 1, 2],
        [100, 0, 0],
        [400, 0, 30],
        [2500, 0, 0],
      ],
    },
    nostations: { stations: undefined },
    one: { stations: [{ name: 'a', s: 100 }] },
    same: {
      stations: [
        { name: 'a', s: 100 },
        { name: 'b', s: 101 },
      ],
    },
    kind: { kind: 'funicular' },
    three: { tracks: 3 },
    six: { tracks: 6 },
    single: { tracks: 1 },
    cable: {
      tracks: 1,
      kind: 'funicular',
      stations: [
        { name: 'a', s: 60, len: 36 },
        { name: 'c', s: 3900, len: 36 },
      ],
    },
    single2: {
      tracks: 1,
      kind: 'mountain',
      stations: [
        { name: 'a', s: 60 },
        { name: 'c', s: 3900 },
      ],
    },
    closedopen: { closed: true, kind: 'loop' },
    island: {
      stations: [
        { name: 'a', s: 0, platform: 'island', width: 20 },
        { name: 'b', s: 1900, platform: 'island', len: 160 },
        { name: 'c', s: 3900, len: 200, platform: 'island' },
      ],
    },
    island4: {
      tracks: 4,
      stations: [
        { name: 'a', s: 0, platform: 'island', width: 34 },
        { name: 'b', s: 1900, platform: 'island', len: 160, width: 34 },
        { name: 'c', s: 3900, len: 200, platform: 'island', width: 34 },
      ],
    },
    nost: { st: undefined },
    short: {
      pts: [
        [0, 0, 0],
        [90, 0, 0],
      ],
      stations: [
        { name: 'a', s: 0 },
        { name: 'b', s: 90 },
      ],
    },
    notext: { stations: [{ s: 0 }, { name: 'b', s: 1900 }, { s: 3900 }] },
    open: { open0: 1, open1: 1 },
    four: { tracks: 4 },
    fourloop: { tracks: 4, closed: true, kind: 'loop' },
    fouropen: { tracks: 4, open1: 1 },
    four_mixed: {
      tracks: 4,
      stations: [
        { name: 'a', s: 0 },
        { name: 'b', s: 1300, platform: 'island', len: 160, width: 34 },
        { name: 'c', s: 2600 },
        { name: 'd', s: 3900, len: 200, platform: 'island', width: 34 },
      ],
    },
  };
  for (const [k, c] of Object.entries(cases)) {
    try {
      const n = buildNetwork({ lines: [line(c)] }),
        op = [...n.lines.values()][0];
      let g = Infinity,
        nan = 0;
      if (op)
        for (let t = 0; t < 3600; t += 5) {
          g = Math.min(g, trackGap(op, op.trains, t).gap);
          for (const tr of op.trains) {
            const o = position(op, tr, t, {});
            for (let i = 0; i < tr.cars.length; i++) {
              const p = carPose(op, tr, o, i, {});
              if (!Number.isFinite(p.x + p.y + p.z + p.fx)) nan++;
            }
          }
        }
      say(
        !nan && !(g < 30),
        `odd data "${k}": ${n.errors[0] || `${op.trains.length} trains, gap ${g.toFixed(0)}`}${nan ? ' NaN' : ''}`,
      );
    } catch (e) {
      say(false, `odd data "${k}" throws ${e.stack.split('\n').slice(0, 3).join(' ')}`);
    }
  }
  for (const r of [null, {}, [], { lines: [null] }])
    try {
      buildNetwork(r);
    } catch (e) {
      say(false, `buildNetwork(${JSON.stringify(r)}) throws ${e.message}`);
    }
}
console.log(bad ? `\n${bad} problem(s)` : '\nall good');
process.exitCode = bad ? 1 : 0;
