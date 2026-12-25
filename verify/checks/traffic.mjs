// The cars. 1. Lane network of the whole city: lanes legal, junction paths inside the junction, arrows and turns agree, no edge without cars that should have some.
// 2. The simulation of the browser (src/systems/traffic-sim.js) in areas of 2 x 2 km for 20 minutes of city time each at the morning peak, judged from outside by the drawn positions:
//    verify/lib/traffic-kernel.mjs. Whole city: impossible (the browser itself only simulates 900 m around the camera), so eight kinds of place and one with level crossings.
//    TRAFFIC_MINUTES=5 for a quick look, TRAFFIC_AREAS=cbd,port for some of them, TRAFFIC_HOUR=20.
import fs from 'node:fs';
import path from 'node:path';
import { parallel } from '../../gen/lib/parallel.mjs';
import { TILES } from '../../core/constants.js';
import { simulate, DAMAGE } from '../lib/traffic-kernel.mjs';
export const title = 'traffic: lanes of the whole city, nine areas simulated';

const kernel = new URL('../lib/traffic-kernel.mjs', import.meta.url),
  R = 1000;
/** Centre of the 2 x 2 km square that collects the most of a list of [x, z, amount]. */
function densest(L) {
  let b = null,
    m = 0;
  const G = new Map(),
    key = (i, j) => (i + 60) * 200 + j + 60;
  for (const [x, z, v] of L) {
    const k = key(Math.floor(x / 500), Math.floor(z / 500));
    G.set(k, (G.get(k) || 0) + v);
  }
  for (let i = -48; i <= 48; i++)
    for (let j = -48; j <= 48; j++) {
      let s = 0;
      for (let a = -2; a < 2; a++) for (let c = -2; c < 2; c++) s += G.get(key(i + a, j + c)) || 0;
      if (s > m) {
        m = s;
        b = [i * 500, j * 500];
      }
    }
  return b;
}

// Limits. From docs/reference/roads.json: two-way flow that makes a signal necessary, design speeds. No reference exists for these, they are own bounds:
const OWN = {
  leaves: 0.002, // share of junction paths that may leave the paved area: narrow old corners where a kerb is really driven over
  arrows: 0.002,
  noCars: 0.02, // driveable edges without lanes: dead stubs in front of buildings
  hard: 60, // emergency braking per 1000 vehicle-km: a rare event, not the normal way to stop
  share: 0.002, // share of the driving time (vehicle-seconds) spent standing longer than 180 s without a barrier
  touch: 0.0008, // looks per vehicle-second at small faults of the drawing (a corner of a lorry over the kerb)
};
export async function check({ data, ref, log }) {
  const Q = ref('roads').values,
    minutes = +(process.env.TRAFFIC_MINUTES || 20),
    hour = +(process.env.TRAFFIC_HOUR || 8.5),
    only = process.env.TRAFFIC_AREAS?.split(','),
    failures = [],
    n = 8,
    blocks = [];
  // ---- lanes, whole city
  const have = new Set(fs.readdirSync(path.join(data, 'tiles')));
  for (let j = 0; j < TILES; j += n)
    for (let i = 0; i < TILES; i += n) {
      let any = false;
      for (let b = j; b < j + n; b++) for (let a = i; a < i + n; a++) any ||= have.has(`${a}_${b}.skt`);
      if (any) blocks.push({ kind: 'lanes', i0: i, j0: j, n });
    }
  const S = await parallel(kernel, blocks, { shared: { data }, threads: 6 }),
    net = {},
    kinds = {};
  for (const s of S) {
    for (const k in s.m) net[k] = (net[k] || 0) + s.m[k];
    for (const b of s.bad) (kinds[b.what] ||= []).push(b);
  }
  net.km = Math.round(net.km);
  log(
    'lanes:',
    JSON.stringify(net),
    Object.entries(kinds)
      .map(([k, v]) => k + ' ' + v.length)
      .join(', '),
  );
  const some = {
    'path of a car leaves the junction area': OWN.leaves * net.connectors,
    'turn from a lane whose arrow shows another way': OWN.arrows * net.nodes,
  };
  for (const [k, L] of Object.entries(kinds))
    if (L.length > (some[k] ?? 0))
      failures.push(
        ...L.sort((a, b) => (+b.value || 0) - (+a.value || 0))
          .slice(0, 25)
          .map((b, i) => (i ? b : { ...b, n: L.length })),
      );
  if (net.noCars - net.shut > OWN.noCars * net.edges)
    failures.push({
      what: 'streets without cars',
      value: net.noCars - net.shut,
      limit: Math.round(OWN.noCars * net.edges),
    });
  // ---- areas
  const ic = densest(S.flatMap((s) => s.spots.ramp)) || [4000, -7500],
    lc = densest(S.flatMap((s) => s.spots.lc)),
    base = { r: R, minutes, hour, seed: 7 };
  let areas = [
    ['cbd', -1300, 5000],
    ['station', -9450, 4900],
    ['vertical', -16400, 8750],
    ['interchange', ...ic],
    ['port', 9300, 12600],
    ['suburb', 19600, -3000],
    ['hill', -17000, 7000],
    ['oldtown', 3700, -400],
  ];
  if (lc) areas.push(['crossings', ...lc]);
  if (only) areas = areas.filter((a) => only.includes(a[0]));
  const A = await parallel(
      kernel,
      areas.map(([name, x, z]) => ({ kind: 'sim', name, x, z, ...base })),
      { shared: { data }, threads: 6 },
    ),
    sum = {};
  let time = 0,
    long = 0,
    km = 0,
    hard = 0,
    ms = 0;
  // small faults of which a few are the price of a simulation of this size; everything else must not happen at all
  const rare = new Set([
      'long vehicle cuts the corner of a junction',
      'long vehicle over the kerb',
      'car leaves the junction area',
      'slides sideways',
      'car over the kerb',
    ]),
    STAND = 'stands longer than 180 s';
  A.forEach((a, i) => {
    const m = a.m,
      T = m.vehicles * minutes * 60;
    time += T;
    long += m.standingOver180;
    km += m.vehicleKm;
    hard += (m.hardStopsPer1000km * m.vehicleKm) / 1000;
    ms = Math.max(ms, m.msPerStep);
    sum[a.m.name] = {
      at: areas[i].slice(1),
      vehicles: m.vehicles,
      vehicleKm: m.vehicleKm,
      longestStop: m.longestStop,
      over180: +(m.standingOver180 / T).toFixed(5),
      kmh: m.kmh,
      mainRoadFlow: m.mainRoadFlow,
      perLane: m.perLane,
      expresswayPerLane: m.expresswayFlowPerLane,
      merges: m.merges,
      gates: m.gates,
      yields: m.yields,
      faults: Object.fromEntries(a.bad.map((b) => [b.what, b.n])),
    };
    for (const b of a.bad) {
      const lim = b.what === STAND ? (OWN.share * T) / 0.1 : rare.has(b.what) ? OWN.touch * T : 0;
      if (b.n > lim) failures.push({ ...b, what: `${m.name}: ${b.what}` });
    }
    const f = m.mainRoadFlow[2],
      w = Q.signal_two_way_flow_min_vehicles_per_hour;
    if (['cbd', 'station'].includes(m.name) && f !== null && f < w.min)
      failures.push({
        what: `${m.name}: busiest main road has less traffic than a signal needs, vehicles per hour`,
        value: f,
        limit: w.min,
      });
    const v = m.kmh.EXPRESSWAY,
      e = [Q.expressway_design_speed_inner_kmh.min, Q.expressway_design_speed_bay_and_outer_kmh.max];
    if (v && (v < e[0] || v > e[1]))
      failures.push({ what: `${m.name}: mean speed on the expressway`, value: v, limit: e.join(' to ') });
    if (m.kmh.TRUNK && (m.kmh.TRUNK < 10 || m.kmh.TRUNK > 60))
      failures.push({
        what: `${m.name}: mean speed on trunk roads (own bounds: crawling to the legal limit)`,
        value: m.kmh.TRUNK,
        limit: '10 to 60',
      });
  });
  if ((hard / Math.max(1, km)) * 1000 > OWN.hard)
    failures.push({
      what: 'emergency braking per 1000 vehicle-km',
      value: Math.round((hard / km) * 1000),
      limit: OWN.hard,
    });
  if (!only && !(A.find((a) => a.m.name === 'interchange')?.m.merges > 0))
    failures.push({ what: 'nobody merges at the interchange', value: 0, limit: 1 });
  const proof = selfTest(data, base);
  if (proof) failures.push({ what: 'SELF TEST: ' + proof });
  return {
    pass: !failures.length,
    failures: failures.slice(0, 200),
    metrics: {
      lanes: { ...net, faults: Object.fromEntries(Object.entries(kinds).map(([k, v]) => [k, v.length])) },
      minutes,
      hour,
      vehicleKm: km,
      vehicleHours: Math.round(time / 3600),
      longStopsShareOfTime: +(long / Math.max(1, time)).toFixed(5),
      hardStopsPer1000km: +((hard / Math.max(1, km)) * 1000).toFixed(1),
      msPerStepWorst: ms,
      areas: sum,
    },
  };
}
/** Two faults are put into a running simulation: a vehicle inside another one, and one that drives on the wrong side. */
function selfTest(data, base) {
  const o = { ...base, name: 'self test', x: 3700, z: -400, r: 500, minutes: 0.5 },
    has = (d, re) => simulate({ ...o, damage: d }, { data }).bad.some((b) => re.test(b.what));
  if (!has(DAMAGE.ghost, /overlap/)) return 'two vehicles in one place were not noticed';
  if (!has(DAMAGE.wrongway, /wrong side|kerb|one-way/)) return 'a vehicle on the wrong side was not noticed';
  return null;
}
