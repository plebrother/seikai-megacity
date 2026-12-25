// Counts what a generated world contains, for the README and for comparing two worlds.
//   node --max-old-space-size=8000 tools/numbers.mjs --build build/<w> [--data public/<w>] [--json out.json]     about 20 seconds
import fs from 'node:fs';
import { makeCtx } from '../gen/lib/ctx.mjs';
import { ROAD_LIST, ZONE_LIST, ROADS as R, NODE_CTRL } from '../core/constants.js';
import { LANDMARKS, DISTRICTS } from '../plan/masterplan.js';
const arg = (k, d) => {
    const i = process.argv.indexOf('--' + k);
    return i > 0 ? process.argv[i + 1] : d;
  },
  build = arg('build', 'build'),
  data = arg('data', ''),
  c = makeCtx({ build, base: null }),
  O = {},
  n0 = (v) => Math.round(v).toLocaleString('en-US'),
  km = (v) => +(v / 1000).toFixed(1),
  J = (f, d = null) => (c.has(f) ? c.readJSON(f) : d);
// ---- streets
{
  const g = c.readGraph('net.skt'),
    by = {},
    st = {};
  let all = 0,
    stairs = 0,
    foot = 0,
    big = 0,
    lc = 0;
  for (const e of g.edges) {
    const L = g.length(e);
    by[ROAD_LIST[e.cls].key] = (by[ROAD_LIST[e.cls].key] || 0) + L;
    const s = (st[e.st] ||= [0, 0]);
    s[0]++;
    s[1] += L;
    if (e.cls === R.STAIR) stairs++;
    if (e.cls === R.PEDESTRIAN || e.x?.foot) foot += L;
    else if (e.cls !== R.STAIR) all += L;
    if (e.st === 'B') big = Math.max(big, L);
    if (e.x?.lc) lc += e.x.lc.length || 1;
  }
  O.streets = {
    carKm: km(all),
    footKm: km(foot),
    stairs,
    byClassKm: Object.fromEntries(Object.entries(by).map(([k, v]) => [k, km(v)])),
    structuresKm: Object.fromEntries(Object.entries(st).map(([k, v]) => [k, { pieces: v[0], km: km(v[1]) }])),
    junctions: g.nodes.filter((n) => n.edges.length > 2).length,
    signals: g.nodes.filter((n) => n.ctrl === NODE_CTRL.SIGNAL).length,
    levelCrossings: lc,
    names: new Set(g.edges.filter((e) => e.name >= 0).map((e) => e.name)).size,
  };
}
// ---- railways
{
  const r = J('rail.json'),
    len = (p) => p.reduce((s, q, i) => (i ? s + Math.hypot(q[0] - p[i - 1][0], q[2] - p[i - 1][2]) : 0), 0),
    kinds = {};
  let L = 0,
    S = 0;
  for (const l of r.lines) {
    const k = (kinds[l.kind] ||= { lines: 0, km: 0, stations: 0 }),
      v = len(l.pts);
    k.lines++;
    k.km += v / 1000;
    k.stations += l.stations?.length || 0;
    L += v;
    S += l.stations?.length || 0;
  }
  for (const k of Object.values(kinds)) k.km = +k.km.toFixed(1);
  O.rail = { lines: r.lines.length, km: km(L), stops: S, yards: r.yards?.length || 0, kinds };
}
// ---- buildings
{
  const p = c.readPack('buildings.skt'),
    F = p.arrays.b_f32,
    U = p.arrays.b_u32,
    A = p.meta.archetypes,
    N = F.length / 9,
    used = new Map(),
    hs = [0, 0, 0, 0, 0],
    k = U.length / N;
  let top = 0;
  for (let i = 0; i < N; i++) {
    const h = F[i * 9 + 6];
    top = Math.max(top, h);
    hs[h < 12 ? 0 : h < 31 ? 1 : h < 60 ? 2 : h < 150 ? 3 : 4]++;
    const a = U[i * k] & 0xffff;
    used.set(a, (used.get(a) || 0) + 1);
  }
  O.buildings = {
    count: N,
    typesKnown: A.length,
    typesUsed: used.size,
    below12m: hs[0],
    to31m: hs[1],
    to60m: hs[2],
    to150m: hs[3],
    above150m: hs[4],
    tallestLot: +top.toFixed(0),
  };
}
// ---- water
{
  const w = J('rivers.json'),
    len = (p) => p.reduce((s, q, i) => (i ? s + Math.hypot(q.x - p[i - 1].x, q.z - p[i - 1].z) : 0), 0),
    kinds = {};
  for (const r of w.rivers) {
    const k = (kinds[r.kind] ||= { n: 0, km: 0 });
    k.n++;
    k.km += len(r.pts) / 1000;
  }
  for (const k of Object.values(kinds)) k.km = +k.km.toFixed(1);
  const sk = {};
  for (const s of w.structures) sk[s.kind] = (sk[s.kind] || 0) + 1;
  O.water = { kinds, lakes: w.lakes.length, islands: w.islands.length, structures: sk };
}
// ---- land, add-ons
{
  const Z = c.readArr('zones.u8'),
    n = {};
  for (const v of Z) n[v] = (n[v] || 0) + 1;
  O.zonesKm2 = Object.fromEntries(
    Object.entries(n).map(([k, v]) => [ZONE_LIST[k]?.key || k, +((v * 400) / 1e6).toFixed(1)]),
  );
  const cnt = (f) => {
    const q = J(`extras_${f}.json`);
    return Array.isArray(q) ? q.length : q ? Object.keys(q).length : 0;
  };
  O.addons = {
    footbridges: cnt('footbridges'),
    piers: cnt('piers'),
    walkwayPieces: cnt('skywalks'),
    walkwayNetworks:
      (J('skywalks.json') || {}).nets?.length ?? (Array.isArray(J('skywalks.json')) ? J('skywalks.json').length : 0),
    stations: cnt('stations'),
    roadworks: cnt('roadworks'),
    kerbGroups: cnt('kerbside'),
    tolls: cnt('tolls'),
    smallParks: cnt('pocket'),
    pylons: cnt('powerlines'),
  };
  O.plan = { landmarks: LANDMARKS.length, districts: DISTRICTS.length };
}
if (data && fs.existsSync(data)) {
  const w = JSON.parse(fs.readFileSync(data + '/world.json', 'utf8'));
  O.world = Object.fromEntries(
    Object.entries(w)
      .filter(([, v]) => typeof v !== 'object' || (Array.isArray(v) && v.length < 5))
      .slice(0, 30),
  );
}
if (arg('json')) fs.writeFileSync(arg('json'), JSON.stringify(O, null, 1));
console.log(JSON.stringify(O, null, 1).replace(/\n\s{3,}/g, ' '));
void n0;
