// The people. 1. The walking network of an eighth of the city: 32 of the 256 squares of 3 x 3 km, spread evenly, so that every district has its share (building the ways of all
// 9216 tiles takes ten minutes, every tile needs its eight neighbours; PEOPLE_ALL=1 does it): sidewalks, corners, stairs and park paths lie beside the carriageways and outside of the buildings, crossings at signals obey the lamp.
// 2. The crowd of the browser (src/systems/pedestrians-sim.js, 350 m around the camera) at eleven places and hours: where people stand and walk, what they do at red, how many they are.
//    Not covered: decks and stations that only exist in the streamed cells (skywalks, platforms): their ways come from the geometry and have the tests of the layers (skywalks-test, footbridges-test).
import fs from 'node:fs';
import path from 'node:path';
import { parallel } from '../../gen/lib/parallel.mjs';
import { TILES } from '../../core/constants.js';
import { links, simulate } from '../lib/people-kernel.mjs';
export const title = 'people: ways beside the roads, red lights, density by place and hour';

const kernel = new URL('../lib/people-kernel.mjs', import.meta.url),
  N = 6;
const PLACES = [
  ['cbd', -1300, 5000, 8.5],
  ['cbd', -1300, 5000, 3.5],
  ['cbd', -1300, 5000, 13],
  ['cbd', -1300, 5000, 22],
  ['station', -9450, 4900, 18],
  ['vertical', -16400, 8750, 19],
  ['oldtown', 3700, -400, 13],
  ['suburb', 19600, -3000, 8],
  ['suburb', 19600, -3000, 13],
  ['suburb', 19600, -3000, 3.5],
  ['port', 9300, 12600, 10],
];
// Own bounds (docs/reference has none): share of links at fault that is left to odd corners of the old town, relations between places and hours
const OWN = { odd: 0.0005, night: 0.2, suburb: 0.5, port: 0.3, red: 0.002, touch: 0.0008 };

export async function check({ data, ref, log }) {
  const P = ref('pedestrian-vertical').values,
    have = new Set(fs.readdirSync(path.join(data, 'tiles'))),
    jobs = [],
    failures = [];
  for (let j = 0; j < TILES; j += N)
    for (let i = 0; i < TILES; i += N) {
      let any = false;
      for (let b = j; b < j + N; b++) for (let a = i; a < i + N; a++) any ||= have.has(`${a}_${b}.skt`);
      if (any && (process.env.PEOPLE_ALL || (i / N + 3 * (j / N)) % 8 === 0))
        jobs.push({ kind: 'links', i0: i, j0: j, n: N });
    }
  const S = await parallel(kernel, jobs, { shared: { data }, threads: 6 }),
    net = {},
    kinds = {},
    faults = {};
  for (const s of S) {
    for (const k in s.m) net[k] = (net[k] || 0) + s.m[k];
    for (const k in s.kinds) kinds[k] = (kinds[k] || 0) + s.kinds[k];
    for (const b of s.bad) {
      const f = (faults[b.what] ||= { n: 0, worst: [] });
      f.n += b.n;
      f.worst.push(...b.worst);
    }
  }
  net.km = Math.round(net.km);
  log(
    JSON.stringify(net),
    Object.entries(faults)
      .map(([k, f]) => `${k}: ${f.n}`)
      .join(', '),
  );
  for (const [what, f] of Object.entries(faults))
    if (f.n > OWN.odd * net.links)
      failures.push(
        ...f.worst
          .sort((a, b) => b.value - a.value)
          .slice(0, 40)
          .map((w, i) => ({ what, ...w, ...(i ? {} : { n: f.n }) })),
      );
  const A = await parallel(
      kernel,
      PLACES.map(([name, x, z, hour]) => ({ kind: 'sim', name, x, z, hour, minutes: 2 })),
      { shared: { data }, threads: 6 },
    ),
    by = (n, h) => A[PLACES.findIndex((p) => p[0] === n && p[3] === h)].m,
    sum = [];
  for (const a of A) {
    const m = a.m,
      looks = m.people * 600;
    sum.push({ ...m, faults: Object.fromEntries(a.bad.map((b) => [b.what, b.n])) });
    for (const b of a.bad)
      if (
        b.n >
        (b.what.startsWith('on the roadway')
          ? OWN.red * Math.max(1, m.onCrossings)
          : /not a number/.test(b.what)
            ? 0
            : OWN.touch * looks)
      )
        failures.push({ ...b, what: `${m.name} ${m.hour} h: ${b.what}` });
    if (m.flowPerMin.max > P.footway_flow_very_busy_ped_per_min.max)
      failures.push({
        what: `${m.name} ${m.hour} h: more people on a sidewalk than the busiest streets have, per minute`,
        at: m.at,
        value: m.flowPerMin.max,
        limit: P.footway_flow_very_busy_ped_per_min.max,
      });
    if (
      m.people > 30 &&
      (m.kmh / 3.6 > P.walking_speed_signal_design_m_s.max * 1.25 ||
        m.kmh / 3.6 < P.walking_speed_signal_design_m_s.min * 0.6)
    )
      failures.push({
        what: `${m.name} ${m.hour} h: mean speed with all stops, m/s`,
        at: m.at,
        value: +(m.kmh / 3.6).toFixed(2),
        limit: `${(P.walking_speed_signal_design_m_s.min * 0.6).toFixed(2)} to ${(P.walking_speed_signal_design_m_s.max * 1.25).toFixed(2)}`,
      });
  }
  const rel = (what, a, b, k) => {
    if (a.people > b.people * k)
      failures.push({ what, at: a.at, value: +(a.people / Math.max(1, b.people)).toFixed(2), limit: k });
  };
  rel('centre at half past three in the night against the morning', by('cbd', 3.5), by('cbd', 8.5), OWN.night);
  rel('suburb at night against the morning', by('suburb', 3.5), by('suburb', 8), OWN.night);
  rel('suburb against the centre at noon', by('suburb', 13), by('cbd', 13), OWN.suburb);
  rel('port against the centre', by('port', 10), by('cbd', 13), OWN.port);
  if (by('cbd', 8.5).people < 500)
    failures.push({
      what: 'empty centre in the morning',
      at: by('cbd', 8.5).at,
      value: by('cbd', 8.5).people,
      limit: 500,
    });
  const T = (v) => Math.floor((v + 24000) / 500),
    has = (l, re) => l.some((b) => re.test(b.what)),
    i0 = T(-1300),
    j0 = T(5000); // the same places with ways moved over the kerb, into the houses, and people put on the road
  if (!has(links({ i0, j0, n: 1, damage: 1 }, { data }).bad, /carriageway/))
    failures.push({ what: 'SELF TEST: ways on the carriageway were not noticed' });
  if (!has(links({ i0, j0, n: 1, damage: 2 }, { data }).bad, /building/))
    failures.push({ what: 'SELF TEST: ways through houses were not noticed' });
  if (!has(simulate({ name: 't', x: -1300, z: 5000, hour: 8.5, minutes: 0.3, damage: 1 }, { data }).bad, /carriageway/))
    failures.push({ what: 'SELF TEST: people on the road were not noticed' });
  return {
    pass: !failures.length,
    failures: failures.slice(0, 200),
    metrics: {
      network: { ...net, kinds, faults: Object.fromEntries(Object.entries(faults).map(([k, f]) => [k, f.n])) },
      places: sum,
    },
  };
}
