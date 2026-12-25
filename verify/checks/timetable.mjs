// Operation of the railways: two hours of the timetable of core/railops.js, followed second by second without a picture. Distances, stops, doors, curves and platforms are measured
// here on the tracks of rail.json; from core/railops.js come only the places of the trains. Numbers: docs/reference/rail.json.
// Low confidence in the reference: dwell times of metro, tram and high speed trains, mountain headway and speed. Own limits where the reference has none: turnaround at least 40 s
// (tram) or 45 s (driver walks one train length), lateral acceleration 1.8 m/s2 with cant (that is what the table of radii per speed amounts to, 1.64, and 2.4 for high speed trains
// below 200 km/h), service brake 0.8 m/s2. Special cases that are counted: level crossings closed for more than 40 minutes an hour (they exist: "akazu no fumikiri"), stops on
// a passing loop without a platform, freight trains (no headway, no platforms).
import * as K from '../rail-kit.mjs';
import { ROADS as R } from '../../core/constants.js';
import { segInt } from '../../core/geo.js';
import { parallel, THREADS } from '../../gen/lib/parallel.mjs';
export const title = 'railway operation: two hours of trains, distances, stops, doors, speeds';
const HOURS = 2,
  REF = {
    loop: 'commuter',
    main: 'commuter',
    private: 'private',
    metro: 'metro',
    hsr: 'hsr',
    monorail: 'monorail',
    tram: 'tram',
    mountain: 'mountain',
    funicular: 'funicular',
    freight: 'freight',
  };

export async function check({ build, ref, patch, hours = HOURS }) {
  const V = ref('rail').values,
    ctx = K.open(build),
    rep = new K.Report(),
    m = rep.m,
    rail = ctx.readJSON('rail.json'),
    end = hours * 3600;
  patch?.rail?.(rail);
  const L = rail.lines.map((l) => new K.Line(l)),
    g = ctx.readGraph('net.skt');
  // level crossings of the finished streets
  const RI = K.roadIndex(g, (e) => e.st === 'G' && e.cls >= R.TRUNK),
    lcs = new Map();
  let nlc = 0;
  for (const l of L) {
    const a = [];
    lcs.set(l.id, a);
    if (['metro', 'tram', 'monorail', 'funicular'].includes(l.kind)) continue;
    for (let i = 1; i < l.n; i++) {
      const p = l.pts[i - 1],
        q = l.pts[i];
      if (l.st[i - 1] !== 'G') continue;
      RI.query(
        Math.min(p[0], q[0]),
        Math.min(p[2], q[2]),
        Math.max(p[0], q[0]),
        Math.max(p[2], q[2]),
        ({ e, a: u, b: v }) => {
          const r = segInt([p[0], p[2]], [q[0], q[2]], [u[0], u[2]], [v[0], v[2]]);
          if (!r || Math.abs(p[1] + (q[1] - p[1]) * r.t - u[1] - (v[1] - u[1]) * r.u) > 2.5) return;
          nlc++;
          a.push({ s: l.S[i - 1] + (l.S[i] - l.S[i - 1]) * r.t, x: r.x, z: r.z, cls: e.cls });
        },
      );
    }
  }
  const shared = { rail, plant: patch?.plant || [] },
    jobs = L.map((l) => ({ k: 'line', id: l.id, end, lcs: lcs.get(l.id), w: l.L * l.tracks })).sort(
      (a, b) => b.w - a.w,
    ),
    parts = THREADS * 3;
  for (let i = 0; i < parts; i++)
    jobs.push({ k: 'hit', from: Math.round((end * i) / parts), to: Math.round((end * (i + 1)) / parts), step: 1 });
  const res = await parallel(new URL('../timetable-kernel.mjs', import.meta.url), jobs, { shared }),
    lines = res.filter((r) => r.m),
    hit = res.filter((r) => r.hits);
  m.trains = lines.reduce((s, r) => s + r.m.trains, 0);
  m.trainKm = Math.round(lines.reduce((s, r) => s + r.m.dist, 0) / 1000);
  m.simulatedHours = hours;
  const per = (m.lines = {}),
    X = [];
  for (const { m: q, bad, X: x } of lines) {
    const l = L.find((o) => o.id === q.id),
      G = REF[q.kind],
      at = [l.pts[0][0], l.pts[0][2]],
      kmh = q.vmax * 3.6;
    X.push(...x.map((c) => ({ ...c, id: q.id })));
    per[q.id] = {
      trains: q.trains,
      topKmh: Math.round(kmh),
      meanKmh: q.time ? Math.round((q.dist / q.time) * 3.6) : 0,
      dwell: q.dwell[1] ? `${Math.round(q.dwell[0])}..${Math.round(q.dwell[1])}` : '',
      turn: q.turn[1] ? `${Math.round(q.turn[0])}..${Math.round(q.turn[1])}` : '',
      wait: q.wait,
      gap: Math.round(q.minGap),
      lateral: K.r2(q.lat),
    };
    for (const b of bad)
      rep.fail(
        `${b.what.includes(':') ? b.what.replace(':', `: ${q.id}`) : `${b.what}: ${q.id}`}${b.n > 1 ? ` (${b.n} times)` : ''}`,
        b.at,
        b.v,
        b.lim,
        b.sev,
      );
    if (V[`speed_max_${G}_kmh`] && kmh > V[`speed_max_${G}_kmh`].max)
      rep.fail(`top speed: ${q.id}`, at, kmh, V[`speed_max_${G}_kmh`].max, 3);
    if (q.kind === 'freight') continue;
    const hw =
      q.kind === 'mountain'
        ? V.headway_mountain_s
        : q.kind === 'loop'
          ? V.headway_peak_loop_s
          : V[`headway_peak_${G}_s`];
    if (hw) {
      if (q.wait > hw.max + 3)
        rep.fail(`longest wait at a station: ${q.id}`, q.waitAt || at, q.wait, hw.max, q.wait / hw.max);
      if (q.services === 1 && q.wait < hw.min)
        rep.fail(`trains more often than any real line: ${q.id}`, at, q.wait, hw.min, 2);
    }
    const dw =
      q.kind === 'private' || q.kind === 'monorail' || q.kind === 'mountain'
        ? { min: V.dwell_time_metro_s.min, max: V.dwell_time_commuter_s.max }
        : V[`dwell_time_${G}_s`];
    if (dw && q.dwell[1]) for (const v of new Set(q.dwell)) rep.range(`dwell time: ${q.id}`, at, v, dw, 1);
    if (q.turn[1] && q.turn[0] < (q.kind === 'tram' ? 39 : 44))
      rep.fail(`turnaround too short: ${q.id}`, at, q.turn[0], q.kind === 'tram' ? 40 : 45, 3);
    const ve = V[`speed_average_${G}_kmh`];
    if (ve && per[q.id].meanKmh > ve.max * 1.6) rep.fail(`journey speed: ${q.id}`, at, per[q.id].meanKmh, ve.max, 1);
  }
  for (const id of L.map((l) => l.id)) if (!per[id]?.trains) rep.fail(`line without trains: ${id}`, null, 0, 1, 9);
  const seen = new Map();
  for (const h of hit.flatMap((r) => r.hits)) {
    const la = h.a.split(':')[0],
      lb = h.b.split(':')[0],
      k = la === lb ? [h.a, h.b].sort().join() : [la, lb].sort().join() + Math.round(h.x / 300) + Math.round(h.z / 300),
      o = seen.get(k); // one line: once per pair of trains; two lines: once per place
    if (o) {
      o.n += h.n;
      o.g = Math.min(o.g, h.g);
    } else seen.set(k, { ...h });
  }
  for (const h of seen.values())
    rep.fail(
      `trains run through each other: ${h.a} and ${h.b} at ${h.t} s (${h.n} car pairs)`,
      [h.x, h.z],
      h.g,
      0,
      20 - h.g,
    );
  m.nearestPassing = K.r2(Math.min(...hit.map((r) => r.least)));
  m.carPairsCompared = hit.reduce((s, r) => s + r.pairs, 0);
  const sh = X.map((x) => x.share).sort((a, b) => a - b);
  m.levelCrossings = nlc;
  m.levelCrossingClosedMedian = K.r2(K.median(sh));
  m.levelCrossingsClosedOver40minPerHour = X.filter((x) => x.share > 40 / 60).length;
  m.longestClosed = X.sort((a, b) => b.share - a.share)
    .slice(0, 5)
    .map((x) => `${x.id} ${Math.round(x.x)},${Math.round(x.z)} ${Math.round(x.share * 60)} min/h`);
  return rep.done();
}
