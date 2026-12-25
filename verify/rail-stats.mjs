// Numbers of the finished railway (rail.json, mains.skt, extras) beside the ranges of docs/reference/rail.json and the clearances of core/constants.js.
//   node verify/rail-stats.mjs [--build build/dev/<name>] [--list <row>,...|all]     (--list prints the places behind a number, --lines 1 a table per line)
// Exits with 1 when a number is out of range (marked with !). About 10 s.
import fs from 'node:fs';
import { makeCtx } from '../gen/lib/ctx.mjs';
import { CLEAR, DECK, ROADS as R, ROAD_LIST, tileOf } from '../core/constants.js';
import { SpatialGrid, segInt } from '../core/geo.js';
import { trackOffsets, lineTrackOffset } from '../src/layers/rail-geom.js';
import { GLYPHS } from '../core/roadsignatlas.js';
import * as P from '../plan/masterplan.js';

const A = process.argv.slice(2),
  arg = (k, d) => {
    const i = A.indexOf('--' + k);
    return i >= 0 ? A[i + 1] : d;
  },
  build = arg('build', 'build'),
  show = (arg('list', '') || '').split(',');
const ctx = makeCtx({ build, base: arg('base', 'build'), data: 'build/.tmp-data' }),
  rail = ctx.readJSON('rail.json'),
  g = ctx.readGraph('mains.skt'),
  H = ctx.height('terrain_raw.f32'),
  W = ctx.readArr('water_mask.u8'),
  rivers = ctx.readJSON('rivers.json').rivers,
  REF = JSON.parse(fs.readFileSync('docs/reference/rail.json', 'utf8')).values;
const ref = (k) => {
    const v = Array.isArray(REF) ? REF.find((q) => q.key === k) : REF[k];
    if (!v) throw new Error('no reference ' + k);
    return v;
  },
  hyp = Math.hypot,
  clamp = (v, a, b) => Math.max(a, Math.min(b, v)),
  wet = (x, z) => W[clamp(Math.round((z + 24000) / 10), 0, 4800) * 4801 + clamp(Math.round((x + 24000) / 10), 0, 4800)];
let bad = 0;
const rows = [],
  places = (id, l) => {
    if ((show.includes(id) || show.includes('all')) && l.length)
      console.log(`  ${id}: ${l.slice(0, 30).join(' | ')}${l.length > 30 ? ` ... ${l.length}` : ''}`);
  };
const row = (id, name, v, lo, hi, unit = '') => {
  const ok = v >= lo - 1e-9 && v <= hi + 1e-9;
  if (!ok) bad++;
  const f = (q) => (Math.abs(q) > 1e8 ? '' : Number.isInteger(q) ? String(q) : q.toFixed(Math.abs(q) < 10 ? 2 : 1));
  rows.push([
    ok ? ' ' : '!',
    id.padEnd(16),
    name.padEnd(66),
    f(v).padStart(9),
    `${f(lo)} .. ${f(hi)}`.padStart(18),
    unit,
  ]);
};

// ------------------------------------------------------------------------------------------------ geometry of every line
const K1 = {
    loop: 'commuter',
    main: 'commuter',
    private: 'private',
    metro: 'metro',
    monorail: 'monorail',
    freight: 'freight',
    mountain: 'mountain',
    tram: 'tram',
  },
  L = rail.lines,
  at = (p) => `${p[0].toFixed(0)},${(p[2] ?? p[1]).toFixed(0)}`;
for (const l of L) {
  l.S = [0];
  for (let i = 1; i < l.pts.length; i++)
    l.S.push(l.S[i - 1] + hyp(l.pts[i][0] - l.pts[i - 1][0], l.pts[i][2] - l.pts[i - 1][2]));
  l.len = l.S[l.S.length - 1];
  l.off = trackOffsets(l.kind, l.tracks)[0];
}
const pos = (l, s) => {
  if (l.closed) s = ((s % l.len) + l.len) % l.len;
  s = clamp(s, 0, l.len);
  let a = 0,
    b = l.S.length - 1;
  while (b - a > 1) {
    const m = (a + b) >> 1;
    if (l.S[m] <= s) a = m;
    else b = m;
  }
  const t = (s - l.S[a]) / (l.S[b] - l.S[a] || 1),
    p = l.pts[a],
    q = l.pts[b],
    d = l.S[b] - l.S[a] || 1;
  return {
    x: p[0] + (q[0] - p[0]) * t,
    y: p[1] + (q[1] - p[1]) * t,
    z: p[2] + (q[2] - p[2]) * t,
    dx: (q[0] - p[0]) / d,
    dz: (q[2] - p[2]) / d,
    g: (q[1] - p[1]) / d,
    st: l.st[a],
  };
};
const per = [],
  kinds = {};
const worst = (k, f, v, l, p) => {
  const o = (kinds[k] ||= {});
  if (!o[f] || v < o[f][0]) o[f] = [v, `${l.id} ${at(p)}`];
};
for (const l of L) {
  const w = l.kind === 'tram' ? 12 : l.kind === 'mountain' || l.kind === 'monorail' || l.kind === 'metro' ? 30 : 50,
    o = { rmin: 1e9, gmax: 0, rv: 1e9 },
    end = l.closed ? l.len : l.len - w;
  for (let s = l.closed ? 0 : w; s < end; s += 10) {
    const a = pos(l, s - w),
      b = pos(l, s),
      c = pos(l, s + w),
      ab = Math.atan2(b.z - a.z, b.x - a.x),
      bc = Math.atan2(c.z - b.z, c.x - b.x);
    let d = bc - ab;
    d -= Math.round(d / (2 * Math.PI)) * 2 * Math.PI;
    const r =
      Math.abs(d) < 1e-4
        ? 1e9
        : (hyp(b.x - a.x, b.z - a.z) + hyp(c.x - b.x, c.z - b.z)) /
          2 /
          (2 * Math.sin(Math.min(Math.PI / 2, Math.abs(d) / 2)));
    const near = l.stations.some((q) => Math.abs(q.s - s) < 5500);
    if (l.kind === 'hsr') worst('hsr', near ? 'rnear' : 'r', r, l, [b.x, b.z]);
    else worst(l.kind, 'r', r, l, [b.x, b.z]);
    o.rmin = Math.min(o.rmin, r);
    const g1 = (b.y - a.y) / w,
      g2 = (c.y - b.y) / w,
      rv = Math.abs(g2 - g1) < 1e-5 ? 1e9 : w / Math.abs(g2 - g1);
    worst(l.kind, 'rv', rv, l, [b.x, b.z]);
    o.rv = Math.min(o.rv, rv);
    o.gmax = Math.max(o.gmax, Math.abs(g2));
    worst(l.kind, 'g', -Math.abs(g2), l, [b.x, b.z]);
  }
  const named = l.stations.filter((s) => s.name);
  o.gaps = named.slice(1).map((s, i) => s.s - named[i].s);
  if (l.closed) o.gaps.push(l.len - named[named.length - 1].s + named[0].s);
  o.letters = {};
  for (let i = 0; i < l.st.length; i++) o.letters[l.st[i]] = (o.letters[l.st[i]] || 0) + (l.S[i + 1] - l.S[i]) / 1000;
  per.push([l, o]);
}
const kmin = (k, f) => kinds[k]?.[f]?.[0] ?? 1e9,
  wh = (k, f) => [`${k} ${kinds[k]?.[f]?.[1]}`];
for (const k of ['loop', 'main', 'private', 'metro', 'monorail', 'freight', 'mountain', 'tram']) {
  if (!kinds[k]) continue;
  row('radius', `smallest radius, ${k}`, kmin(k, 'r'), ref(`curve_radius_min_${K1[k]}_m`).min, 1e9, 'm');
  places('radius', wh(k, 'r'));
}
row('radius', 'smallest radius, hsr on open line', kmin('hsr', 'r'), 1200, 1e9, 'm');
row(
  'radius',
  'smallest radius, hsr within 5.5 km of a station',
  kmin('hsr', 'rnear'),
  ref('curve_radius_min_hsr_station_approach_m').min,
  1e9,
  'm',
);
for (const [k, r] of [
  ['loop', 'commuter'],
  ['main', 'commuter'],
  ['private', 'private'],
  ['metro', 'metro'],
  ['hsr', 'hsr'],
  ['monorail', 'monorail'],
  ['tram', 'tram'],
  ['mountain', 'mountain_adhesion'],
  ['freight', 'freight'],
  ['funicular', 'funicular'],
])
  if (kinds[k]) {
    row('grade', `steepest grade, ${k}`, -kmin(k, 'g') * 1000, 0, ref(`grade_max_${r}_permil`).max, 'permil');
    places('grade', wh(k, 'g'));
  }
for (const [k, r] of [
  ['loop', 'commuter'],
  ['main', 'commuter'],
  ['private', 'commuter'],
  ['metro', 'metro'],
  ['hsr', 'hsr'],
  ['monorail', 'monorail'],
  ['freight', 'commuter'],
  ['tram', 'tram'],
])
  if (kinds[k]) {
    row(
      'vertical',
      `smallest vertical curve radius, ${k}`,
      kmin(k, 'rv'),
      ref(`vertical_curve_radius_min_${r}_m`).min,
      1e9,
      'm',
    );
    places('vertical', wh(k, 'rv'));
  }

// ------------------------------------------------------------------------------------------------ stations
const S = L.flatMap((l) => l.stations.filter((s) => s.name).map((s) => ({ l, s }))),
  names = new Map();
for (const q of S) {
  if (!names.has(q.s.name)) names.set(q.s.name, []);
  names.get(q.s.name).push(q);
}
const curved = [],
  sloped = [],
  off = [],
  short = [],
  dupl = [],
  odd = [],
  G = new Set(GLYPHS);
for (const { l, s } of S) {
  const h = s.len / 2,
    a = pos(l, s.s - h),
    b = pos(l, s.s + h),
    c = pos(l, s.s);
  let dv = 0;
  for (let u = -h; u <= h; u += h / 5) {
    const p = pos(l, s.s + u),
      m = hyp(b.x - a.x, b.z - a.z) || 1;
    dv = Math.max(dv, Math.abs((p.x - a.x) * (b.z - a.z) - (p.z - a.z) * (b.x - a.x)) / m);
  }
  const r = dv < 0.02 ? 1e9 : (h * h) / 2 / dv;
  if (r < (l.kind === 'hsr' ? 4000 : l.kind === 'tram' ? 300 : 2000))
    curved.push(`${l.id} ${s.name} R ${r.toFixed(0)}`);
  if (l.kind !== 'funicular' && l.kind !== 'tram' && Math.abs(a.y - b.y) / s.len > 0.001)
    sloped.push(`${l.id} ${s.name}`);
  if (hyp(c.x - s.x, c.z - s.z) > ref('target_station_to_line_offset_m').max) off.push(`${l.id} ${s.name}`);
  if ([...s.name].some((q) => !G.has(q))) odd.push(s.name);
  const k = {
    loop: 'commuter',
    main: 'commuter',
    private: 'private',
    metro: 'metro',
    hsr: 'hsr',
    monorail: 'monorail',
    tram: 'tram',
  }[l.kind];
  if (k && (s.len < ref(`platform_length_${k}_m`).min || s.len > ref(`platform_length_${k}_m`).max))
    short.push(`${l.id} ${s.name} ${s.len}`);
}
for (const [n, q] of names) {
  let d = 0;
  for (const a of q) for (const b of q) d = Math.max(d, hyp(a.s.x - b.s.x, a.s.z - b.s.z));
  if (d > 650) dupl.push(`${n} ${d.toFixed(0)}`);
}
const km = (f) => L.filter(f).reduce((s, l) => s + l.len, 0) / 1000,
  count = (f) => new Set(S.filter((q) => f(q.l)).map((q) => q.s.name)).size;
row(
  'stations',
  'stations with different names',
  names.size,
  ref('target_stations_total_n').min,
  ref('target_stations_total_n').max,
);
row(
  'stations',
  'stations of the loop',
  count((l) => l.kind === 'loop'),
  ref('target_loop_stations_n').min,
  ref('target_loop_stations_n').max,
);
row(
  'stations',
  'metro stations',
  count((l) => l.kind === 'metro'),
  ref('target_metro_stations_n').min,
  ref('target_metro_stations_n').max,
);
row(
  'stations',
  'stations where two or more lines meet',
  [...names.values()].filter((q) => new Set(q.map((v) => v.l.id)).size > 1).length,
  40,
  120,
);
row('platforms', 'platforms that are not straight', curved.length, 0, 0);
places('platforms', curved);
row('platforms', 'platforms that are not level', sloped.length, 0, 0);
places('platforms', sloped);
row('platforms', 'platform lengths out of range', short.length, 0, 0);
places('platforms', short);
row('platforms', 'stations beside their line (over 2 m)', off.length, 0, 0);
places('platforms', off);
row('names', 'one name for places over 650 m apart', dupl.length, 0, 0);
places('names', dupl);
row('names', 'names with characters that signs cannot write', odd.length, 0, 0);
places('names', odd);
for (const [k, r] of [
  ['loop', 'loop'],
  ['main', 'commuter'],
  ['private', 'private'],
  ['metro', 'metro'],
  ['monorail', 'monorail'],
  ['tram', 'tram'],
]) {
  const a = per.filter(([l]) => l.kind === k).flatMap(([, o]) => o.gaps),
    v = ref(`station_spacing_${r}_m`);
  if (!a.length) continue;
  row(
    'spacing',
    `mean station spacing, ${k}`,
    a.reduce((x, y) => x + y, 0) / a.length,
    v.min,
    k === 'main' ? 2700 : k === 'tram' ? 480 : v.typical * 1.45,
    'm',
  );
  row('spacing', `closest stations, ${k}`, Math.min(...a), v.min, 1e9, 'm');
  row('spacing', `farthest stations, ${k}`, Math.max(...a), 0, k === 'main' ? 5200 : v.max * 1.05, 'm');
}

// ------------------------------------------------------------------------------------------------ ground, water, pads
/** Height of a main road above a point, its slopes included (the ground is graded to it later). */
const RO = new SpatialGrid(80);
for (const e of g.edges)
  if (e.st === 'G' && e.lvl === 0)
    for (let i = 1; i < e.pts.length; i++) {
      const a = e.pts[i - 1],
        b = e.pts[i],
        w = e.w / 2 + 12;
      RO.insert(
        { a, b, w },
        Math.min(a[0], b[0]) - w,
        Math.min(a[2], b[2]) - w,
        Math.max(a[0], b[0]) + w,
        Math.max(a[2], b[2]) + w,
      );
    }
const roadOver = (x, z) => {
  let y = -1e9;
  RO.query(x, z, x, z, ({ a, b, w }) => {
    const dx = b[0] - a[0],
      dz = b[2] - a[2],
      t = clamp(((x - a[0]) * dx + (z - a[2]) * dz) / (dx * dx + dz * dz || 1), 0, 1);
    if (hyp(x - a[0] - dx * t, z - a[2] - dz * t) < w) y = Math.max(y, a[1] + (b[1] - a[1]) * t);
  });
  return y;
};
const atRoad = (x, y, z) => {
  let r = false;
  RO.query(x, z, x, z, ({ a, b, w }) => {
    const dx = b[0] - a[0],
      dz = b[2] - a[2],
      t = clamp(((x - a[0]) * dx + (z - a[2]) * dz) / (dx * dx + dz * dz || 1), 0, 1);
    if (hyp(x - a[0] - dx * t, z - a[2] - dz * t) < w && Math.abs(a[1] + (b[1] - a[1]) * t - y) < 2) r = true;
  });
  return r;
};
const hAt = (x, z) => H.at(x, z),
  low = [],
  deep = [],
  cover = [],
  flood = [],
  pad = [],
  ends = [],
  gBad = [],
  pads = P.LANDMARKS.filter((q) => q.w > 0 && q.id !== 'rainbow_bridge');
let gkm = 0,
  vh = [],
  hv = 0;
const RG = new SpatialGrid(200);
for (const r of rivers)
  for (let i = 1; i < r.pts.length; i++) {
    const a = r.pts[i - 1],
      b = r.pts[i],
      w = Math.max(a.w, b.w) / 2;
    RG.insert({ a, b }, Math.min(a.x, b.x) - w, Math.min(a.z, b.z) - w, Math.max(a.x, b.x) + w, Math.max(a.z, b.z) + w);
  }
const water = (x, z) => {
  const m = wet(x, z);
  if (!m) return null;
  let o = null,
    bd = 1e9;
  RG.query(x, z, x, z, ({ a, b }) => {
    const dx = b.x - a.x,
      dz = b.z - a.z,
      t = clamp(((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz || 1), 0, 1),
      d = hyp(x - a.x - dx * t, z - a.z - dz * t);
    if (d < bd) {
      bd = d;
      o = { level: a.level, bed: a.bed };
    }
  });
  return o || { level: m === 1 ? 0 : hAt(x, z) + 1, bed: hAt(x, z) };
};
for (const l of L)
  for (let s = 0; s <= l.len; s += 10) {
    const p = pos(l, s),
      w = water(p.x, p.z),
      h0 = Math.max(0, hAt(p.x, p.z)),
      h = p.y - (w ? w.level : h0);
    if (l.kind !== 'metro' && p.st === 'G') gkm += 0.01;
    if (l.kind === 'metro' || p.st === 'T') {
      const c = Math.max(hAt(p.x, p.z), roadOver(p.x, p.z)) - p.y - 7;
      if (c < (l.kind === 'metro' ? 3 : 0.1)) (w ? flood : cover).push(`${l.id} ${at([p.x, p.z])} ${c.toFixed(1)}`);
    } else if (w && l.kind !== 'tram') {
      if (p.y - w.level < CLEAR.river + DECK.rail - 0.35)
        flood.push(`${l.id} ${at([p.x, p.z])} ${(p.y - w.level).toFixed(1)}`);
    } else if (l.kind !== 'tram' && p.st === 'V') {
      vh.push(h);
      if (h > 40) hv++;
    }
    if (l.kind !== 'metro' && p.st !== 'T')
      for (const q of pads) {
        const c = Math.cos(q.yaw || 0),
          sn = Math.sin(q.yaw || 0),
          dx = p.x - q.x,
          dz = p.z - q.z;
        if (Math.abs(dx * c - dz * sn) < q.w / 2 + l.off + 2 && Math.abs(dx * sn + dz * c) < q.d / 2 + l.off + 2)
          pad.push(`${l.id} ${q.id}`);
      }
  }
// a letter stands for a span of 25 m, so the mean over the span counts; spans with a level crossing lie at the height of the road
for (const l of L) {
  if (['metro', 'tram', 'monorail'].includes(l.kind)) continue;
  for (let i = 0; i < l.st.length; i++) {
    const st = l.st[i];
    if (st === 'T' || st === 'B') continue;
    const a = l.pts[i],
      b = l.pts[i + 1];
    let h = 0,
      road = false;
    for (let k = 0; k <= 4; k++) {
      const x = a[0] + ((b[0] - a[0]) * k) / 4,
        y = a[1] + ((b[1] - a[1]) * k) / 4,
        z = a[2] + ((b[2] - a[2]) * k) / 4;
      h += (y - Math.max(0, hAt(x, z))) / 5;
      if (atRoad(x, y, z)) road = true;
    }
    if (road) continue;
    const w = `${l.id} ${at(a)} ${h.toFixed(1)}`;
    if (st === 'G' && Math.abs(h) > 2.8) gBad.push(w);
    if (st === 'U' && h > 0.3) low.push(w);
    if (st === 'V' && h < 0) deep.push(w);
  }
}
for (const l of L)
  if (!l.closed)
    for (const e of [0, 1]) {
      const p = l.pts[e ? l.pts.length - 1 : 0];
      if (Math.max(Math.abs(p[0]), Math.abs(p[2])) > 23400) continue;
      const q = l.stations[e ? l.stations.length - 1 : 0],
        d = q ? (e ? l.len - q.s : q.s) - q.len / 2 : 1e9;
      if (d < 0 || d > 130) ends.push(`${l.id} ${e ? 'end' : 'start'} ${d.toFixed(0)}`);
    }
row('ground', 'metro and tunnels with too little soil above, points of 10 m', cover.length, 0, 0);
places('ground', cover);
row('water', 'track too low above water or tubes too high below it', flood.length, 0, 0);
places('water', flood);
row('letters', 'track marked G that is over 2.9 m off the ground', gBad.length, 0, 0);
places('letters', gBad);
row('letters', 'cuttings above and viaducts below the ground', low.length + deep.length, 0, 0);
places('letters', [...low, ...deep]);
vh.sort((a, b) => a - b);
row(
  'height',
  'median height of viaducts above the ground',
  vh[vh.length >> 1] || 0,
  ref('viaduct_rail_height_above_ground_commuter_m').min,
  ref('viaduct_rail_height_above_ground_commuter_m').max,
  'm',
);
row('height', 'share of viaducts over 40 m high', vh.length ? hv / vh.length : 0, 0, 0.02);
row('pads', 'lines above ground through the place of a landmark', new Set(pad).size, 0, 0);
places('pads', [...new Set(pad)]);
row('ends', 'line ends without a station, a tail track or the map border', ends.length, 0, 0);
places('ends', ends);

// ------------------------------------------------------------------------------------------------ rail and rail
const RT = new SpatialGrid(80),
  clash = [],
  tight = [],
  tube = [];
for (const l of L)
  for (let i = 1; i < l.pts.length; i++) {
    const a = l.pts[i - 1],
      b = l.pts[i];
    RT.insert(
      { l, i, a, b },
      Math.min(a[0], b[0]) - 40,
      Math.min(a[2], b[2]) - 40,
      Math.max(a[0], b[0]) + 40,
      Math.max(a[2], b[2]) + 40,
    );
  }
const wide = (l, s) => {
  let m = l.off;
  for (let i = 0; i < l.tracks; i++) m = Math.max(m, Math.abs(lineTrackOffset(l, i, s, l.len)));
  return m;
};
let gmin = 1e9;
for (const l of L)
  for (let s = 0; s < l.len; s += 12.5) {
    const p = pos(l, s);
    RT.query(p.x, p.z, p.x, p.z, (t) => {
      if (t.l === l || t.l.id < l.id) return;
      const { a, b } = t,
        dx = b[0] - a[0],
        dz = b[2] - a[2],
        u = ((p.x - a[0]) * dx + (p.z - a[2]) * dz) / (dx * dx + dz * dz || 1);
      if (u < 0 || u > 1) return;
      const d = hyp(p.x - a[0] - dx * u, p.z - a[2] - dz * u),
        y = a[1] + (b[1] - a[1]) * u,
        dy = Math.abs(y - p.y),
        up = y > p.y ? l : t.l,
        mt = (l.kind === 'metro') + (t.l.kind === 'metro');
      if (l.kind === 'tram' && t.l.kind === 'tram') return;
      if (mt === 2) {
        if (d < 11 && dy < 9.2) tube.push(`${l.id}-${t.l.id} ${at([p.x, p.z])} ${dy.toFixed(1)}`);
        return;
      }
      if (mt === 1) {
        if (d < 12 && dy < 10) tube.push(`${l.id}-${t.l.id} ${at([p.x, p.z])} ${dy.toFixed(1)}`);
        return;
      }
      const o1 = wide(l, s),
        o2 = wide(t.l, t.l.S[t.i - 1] + (t.l.S[t.i] - t.l.S[t.i - 1]) * u),
        gap = d - o1 - o2,
        need = (up.kind === 'hsr' ? CLEAR.hsr : up.kind === 'tram' ? CLEAR.tram : CLEAR.rail) + DECK.rail;
      if (dy < 5) {
        gmin = Math.min(gmin, gap);
        if (gap < 3.4) clash.push(`${l.id}-${t.l.id} ${at([p.x, p.z])} ${gap.toFixed(1)}`);
      } else if (gap < 3 && dy < need - 0.15) tight.push(`${l.id}-${t.l.id} ${at([p.x, p.z])} ${dy.toFixed(1)}`);
    });
  }
row('rail', 'two lines in one place at one height (outer tracks under 3.4 m)', clash.length, 0, 0);
places('rail', clash);
row('rail', 'closest outer tracks of two lines side by side', gmin, 3.4, 1e9, 'm');
row('rail', 'lines above each other with too little height', tight.length, 0, 0);
places('rail', tight);
row('rail', 'metro tubes that touch another line', tube.length, 0, 0);
places('rail', tube);

// ------------------------------------------------------------------------------------------------ rail and roads
const RG2 = new SpatialGrid(80);
for (const e of g.edges)
  for (let i = 1; i < e.pts.length; i++) {
    const a = e.pts[i - 1],
      b = e.pts[i];
    RG2.insert({ e, a, b }, Math.min(a[0], b[0]), Math.min(a[2], b[2]), Math.max(a[0], b[0]), Math.max(a[2], b[2]));
  }
const roadLow = [],
  half = [],
  lcBad = [],
  lc = [],
  lcPer = {},
  kmG = {};
for (const l of L) {
  if (l.kind === 'tram' || l.kind === 'metro') continue;
  for (let i = 1; i < l.pts.length; i++) {
    const a = l.pts[i - 1],
      b = l.pts[i],
      st = l.st[i - 1];
    if (st === 'G') kmG[l.id] = (kmG[l.id] || 0) + (l.S[i] - l.S[i - 1]) / 1000;
    RG2.query(
      Math.min(a[0], b[0]),
      Math.min(a[2], b[2]),
      Math.max(a[0], b[0]),
      Math.max(a[2], b[2]),
      ({ e, a: p, b: q }) => {
        const r = segInt([a[0], a[2]], [b[0], b[2]], [p[0], p[2]], [q[0], q[2]]);
        if (!r) return;
        const y = a[1] + (b[1] - a[1]) * r.t,
          v = p[1] + (q[1] - p[1]) * r.u,
          dy = y - v,
          w = `${l.id} ${ROAD_LIST[e.cls].key} ${at([r.x, r.z])} ${dy.toFixed(1)}`;
        if (e.st === 'T' && e.lvl >= 0) return;
        if (Math.abs(dy) < 2.2 && e.lvl === 0) {
          const sin =
              Math.abs((b[0] - a[0]) * (q[2] - p[2]) - (b[2] - a[2]) * (q[0] - p[0])) /
              ((hyp(b[0] - a[0], b[2] - a[2]) || 1) * (hyp(q[0] - p[0], q[2] - p[2]) || 1)),
            s = l.S[i - 1] + (l.S[i] - l.S[i - 1]) * r.t;
          lc.push(w);
          lcPer[l.id] = (lcPer[l.id] || 0) + 1;
          if (
            st !== 'G' ||
            !e.x?.lc?.length ||
            sin < 0.7 ||
            e.cls === R.TRUNK ||
            l.kind === 'hsr' ||
            l.kind === 'loop' ||
            l.stations.some((t) => Math.abs(t.s - s) < t.len / 2 + 8)
          )
            lcBad.push(w + ' sin ' + sin.toFixed(2));
          return;
        }
        const need = dy > 0 ? CLEAR.road + DECK.rail : (l.kind === 'hsr' ? CLEAR.hsr : CLEAR.rail) + DECK.road;
        if (Math.abs(dy) < need - 0.1) (Math.abs(dy) < 2.2 ? half : roadLow).push(w);
      },
    );
  }
}
/** Underpasses below track on the ground; long tunnels that a street has for other reasons are not counted. */
const underTrack = (e) => {
  let r = false;
  for (let i = 1; i < e.pts.length; i++) {
    const p = e.pts[i - 1],
      q = e.pts[i];
    RT.query(Math.min(p[0], q[0]), Math.min(p[2], q[2]), Math.max(p[0], q[0]), Math.max(p[2], q[2]), (t) => {
      if (
        !r &&
        'GU'.includes(t.l.st[t.i - 1]) &&
        t.l.kind !== 'tram' &&
        segInt([t.a[0], t.a[2]], [t.b[0], t.b[2]], [p[0], p[2]], [q[0], q[2]])
      )
        r = true;
    });
  }
  return r;
};
const ug = [],
  ulen = [];
for (const e of g.edges)
  if (e.lvl < 0 && e.cls >= R.TRUNK) {
    if (e.st === 'T' && !underTrack(e)) continue;
    for (let i = 1; i < e.pts.length; i++) {
      const d = hyp(e.pts[i][0] - e.pts[i - 1][0], e.pts[i][2] - e.pts[i - 1][2]);
      if (d > 3) ug.push(Math.abs(e.pts[i][1] - e.pts[i - 1][1]) / d);
    }
    if (e.st === 'T' && underTrack(e)) {
      let s = g.length(e);
      for (const n of [e.a, e.b]) {
        let cur = e,
          v = n;
        for (let k = 0; k < 6; k++) {
          const nx = g.nodes[v].edges.map((i) => g.edges[i]).find((q) => q !== cur && q.lvl < 0);
          if (!nx) break;
          s += g.length(nx);
          v = g.other(nx, v);
          cur = nx;
        }
      }
      ulen.push(s);
    }
  }
row('roads', 'main roads with too little height below or above track', roadLow.length + half.length, 0, 0);
places('roads', [...roadLow, ...half]);
row('crossings', 'level crossings of main roads', lc.length, 30, 250);
row('crossings', 'crossings of trunks, below 45 degrees, in platforms or unmarked', lcBad.length, 0, 0);
places('crossings', lcBad);
row(
  'crossings',
  'main road crossings per km of ground track',
  lc.length / Object.values(kmG).reduce((a, b) => a + b, 0.001),
  0.2,
  3,
);
places(
  'crossings',
  Object.keys(kmG).map((k) => `${k} ${lcPer[k] || 0} on ${kmG[k].toFixed(1)} km`),
);
row('underpass', 'underpasses of main roads', ulen.length, 3, 80);
row('underpass', 'steepest underpass ramp', Math.max(0, ...ug) * 100, 0, 8.6, '%');
row('underpass', 'longest underpass with ramps', Math.max(0, ...ulen), 0, 460, 'm');
for (const f of ['net.skt', 'net_raw.skt'])
  if (fs.existsSync(`${build}/${f}`)) {
    const E = ctx.readGraph(f).edges,
      n = E.filter((e) => e.x?.lc?.length).length;
    if (E.length > 6 * g.edges.length)
      /* not a district run */ row(
        'crossings',
        'level crossings of the finished street network',
        n,
        ref('target_level_crossings_n').min,
        ref('target_level_crossings_n').max,
      );
    else continue;
    break;
  }

// ------------------------------------------------------------------------------------------------ trams, funiculars, exits, yards, pieces
const lost = [];
for (const l of L)
  if (l.kind === 'tram')
    for (let s = 5; s < l.len - 5; s += 15) {
      const p = pos(l, s);
      let d = 1e9,
        y = 0;
      RG2.query(p.x - 20, p.z - 20, p.x + 20, p.z + 20, ({ e, a, b }) => {
        if (!e.x?.tram) return;
        const dx = b[0] - a[0],
          dz = b[2] - a[2],
          t = clamp(((p.x - a[0]) * dx + (p.z - a[2]) * dz) / (dx * dx + dz * dz || 1), 0, 1),
          q = hyp(p.x - a[0] - dx * t, p.z - a[2] - dz * t);
        if (q < d) {
          d = q;
          y = a[1] + (b[1] - a[1]) * t;
        }
      });
      if (d > 13 || Math.abs(y - p.y) > 0.9) lost.push(`${l.id} ${at([p.x, p.z])} ${d.toFixed(1)}`);
    }
row('tram', 'tram track outside its street', lost.length, 0, 0);
places('tram', lost);
for (const l of L)
  if (l.kind === 'funicular') {
    row('funicular', `length of ${l.zh}`, l.len, ref('funicular_length_m').min, ref('funicular_length_m').max, 'm');
    row(
      'funicular',
      `height gained by ${l.zh}`,
      Math.abs(l.pts[0][1] - l.pts[l.pts.length - 1][1]),
      ref('funicular_height_gain_m').min,
      ref('funicular_height_gain_m').max,
      'm',
    );
  }
const nx = new Map(),
  farX = [],
  few = [];
for (const { l, s } of S) {
  if (l.kind === 'tram' || l.kind === 'freight') continue;
  nx.set(s.name, (nx.get(s.name) || 0) + (s.exits?.length || 0));
  for (const e of s.exits || [])
    if (hyp(e.x - s.x, e.z - s.z) > s.len / 2 + 280 || !Number.isFinite(e.yaw) || !e.name)
      farX.push(`${l.id} ${s.name}`);
}
for (const [n, c] of nx) if (c < 2 || c > 30) few.push(`${n} ${c}`);
row('exits', 'stations with fewer than 2 or more than 30 exits', few.length, 0, 0);
places('exits', few);
row('exits', 'exits too far from their station', farX.length, 0, 0);
places('exits', farX);
row('exits', 'most exits of a hub', Math.max(...nx.values()), 16, 30);
const yBad = [],
  yards = rail.yards || [];
for (const y of yards) {
  const l = L.find((q) => q.id === y.line),
    t0 = y.tracks[0],
    j = t0[0],
    c = Math.cos(y.yaw),
    sn = Math.sin(y.yaw);
  let d = 1e9;
  for (let s = 0; s < l.len; s += 5) {
    const p = pos(l, s);
    if (hyp(p.x - j[0], p.z - j[2]) < 60)
      for (let i = 0; i < l.tracks; i++) {
        const o = lineTrackOffset(l, i, s, l.len);
        d = Math.min(d, hyp(p.x + p.dz * o - j[0], p.z - p.dx * o - j[2]));
      }
  }
  if (d > 3) yBad.push(`${y.id} lead starts ${d.toFixed(1)} m beside the line`);
  let g0 = 0;
  for (const t of y.tracks)
    for (let i = 1; i < t.length; i++) {
      const e = hyp(t[i][0] - t[i - 1][0], t[i][2] - t[i - 1][2]);
      if (e > 2) g0 = Math.max(g0, Math.abs(t[i][1] - t[i - 1][1]) / e);
    }
  if (g0 > 0.036) yBad.push(`${y.id} lead ${(g0 * 1000).toFixed(0)} permil`);
  for (const t of y.tracks.slice(1))
    for (const p of t) {
      const dx = p[0] - y.x,
        dz = p[2] - y.z;
      if (Math.abs(dx * c - dz * sn) > y.w / 2 + 1 || Math.abs(dx * sn + dz * c) > y.d / 2 + 9) {
        yBad.push(`${y.id} track outside the yard`);
        break;
      }
    }
  const area = (y.w * y.d) / 1e4;
  if (area < 5 || area > 75) yBad.push(`${y.id} ${area.toFixed(1)} ha`);
  if (y.tracks.length < 6) yBad.push(`${y.id} has ${y.tracks.length} tracks`);
}
row('yards', 'yards', yards.length, 3, 15);
row('yards', 'faults of yards (junction, grade, size, tracks)', yBad.length, 0, 0);
places('yards', yBad);
const pc = ctx.has('extras_rail.json') ? ctx.readJSON('extras_rail.json') : [],
  pBad = [];
for (const p of pc) {
  const n = p.p.length - (p.pre ? 1 : 0) - (p.post ? 1 : 0) - 1,
    own = p.p.slice(p.pre ? 1 : 0, p.p.length - (p.post ? 1 : 0));
  if (
    n < 1 ||
    n > 8 ||
    !Array.isArray(p.sta) ||
    own.some((q, i) => i && tileOf((q[0] + own[i - 1][0]) / 2) !== tileOf(p.x)) ||
    own.some((q, i) => i && tileOf((q[2] + own[i - 1][2]) / 2) !== tileOf(p.z))
  )
    pBad.push(`${p.line} ${p.i0}`);
}
row('pieces', 'pieces over 8 spans, outside their tile or without notes', pBad.length, 0, 0);
places('pieces', pBad);
row(
  'pieces',
  'spans covered by pieces',
  pc.reduce((s, p) => s + p.p.length - (p.pre ? 1 : 0) - (p.post ? 1 : 0) - 1, 0) -
    L.reduce((s, l) => s + l.pts.length - 1, 0),
  0,
  0,
);
// the main station: every line above ground at one level along x = -700, no main road through the platforms on that level
{
  const c = P.LANDMARKS.find((q) => q.id === 'central_station'),
    ys = [],
    cut = [];
  for (const l of L)
    if (l.kind !== 'metro')
      for (let s = 0; s <= l.len; s += 5) {
        const p = pos(l, s);
        if (Math.abs(p.x + 700) < 95 && Math.abs(p.z - c.z) < 215) ys.push([p.y, l.id]);
      }
  for (const e of g.edges)
    for (const p of e.pts)
      if (
        Math.abs(p[0] + 700) < 75 &&
        Math.abs(p[2] - c.z) < 200 &&
        ys.length &&
        Math.abs(p[1] - ys[0][0]) < CLEAR.road + DECK.rail
      ) {
        cut.push(g.names[e.name] || 'road');
        break;
      }
  const h = ys.map((q) => q[0]);
  row('central', 'lines above ground at the main station', new Set(ys.map((q) => q[1])).size, 5, 12);
  row(
    'central',
    'height difference of the tracks along x = -700',
    h.length ? Math.max(...h) - Math.min(...h) : 99,
    0,
    0.3,
    'm',
  );
  row('central', 'main roads in the way of the platforms', cut.length, 0, 0);
  places('central', cut);
}

if (arg('lines'))
  for (const [l, o] of per)
    console.log(
      l.id.padEnd(11),
      l.kind.padEnd(9),
      (l.len / 1000).toFixed(1).padStart(5) + ' km',
      'R',
      String(Math.round(Math.min(99999, o.rmin))).padStart(5),
      'grade',
      (o.gmax * 1000).toFixed(0).padStart(3),
      'Rv',
      String(Math.round(Math.min(99999, o.rv))).padStart(5),
      'stations',
      String(l.stations.length).padStart(2),
      'gap',
      o.gaps.length
        ? `${Math.round(Math.min(...o.gaps))}/${Math.round(o.gaps.reduce((a, b) => a + b, 0) / o.gaps.length)}/${Math.round(Math.max(...o.gaps))}`
        : '-',
      Object.entries(o.letters)
        .map(([k, v]) => k + v.toFixed(1))
        .join(' '),
    );
console.log(
  `total ${km(() => true).toFixed(0)} km, metro ${km((l) => l.kind === 'metro').toFixed(0)}, on the ground ${gkm.toFixed(0)}, station names ${names.size}, stops ${S.length}`,
);
for (const r of rows) console.log(r.join(' '));
console.log(bad ? `${bad} numbers out of range` : 'all in range');
process.exit(bad ? 1 : 0);
