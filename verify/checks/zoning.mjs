// Is the land use sound? Whole city, from the zone raster (20 m), the lots, rail.json, the sea bed and the parks that were really laid out. Areas and densities: docs/reference/urban-form.json (zone_area_target_* are planning targets of low confidence, therefore the range min to max counts, not the typical value).
// Limits without a number in docs/reference are written here with their reason: parks within 400 m (Japanese neighbourhood parks serve 250 m, district parks 500 m), a school for 5,000 to 12,000 people (Tokyo wards: 9.7 million people, about 1,250 public primary and middle schools), shops within 500 m (seven minutes on foot),
// aircraft noise: homes keep out of a zone 700 m beside and 4 km behind a runway (about 62 dB Lden of a large airport), container terminals within 700 m of water of 12 m depth (port_container_water_depth_m, minus dredging), an office centre within 900 m of a hub station (station_core_radius_hub_m).
import { loadRegistry } from '../../src/buildings/index.js';
import { LANDMARKS } from '../../plan/masterplan.js';
import {
  reader,
  DN,
  cellOf,
  zoneKey,
  district,
  ZONE_LIST,
  unpackInfo,
  med,
  r1,
  r2,
  Faults,
} from '../lib/urban-data.mjs';
export const title = 'zoning: shares, neighbours, centres at stations, port, noise, parks, schools, shops, density';
const Zn = Object.fromEntries(zoneKey.map((k, i) => [k, i])),
  HOME = new Set(
    [
      'RES_HIGH',
      'RES_MID',
      'RES_LOW',
      'DANCHI',
      'OLDTOWN',
      'POOR',
      'HILLSIDE',
      'SUBURB',
      'HERITAGE',
      'MIXED',
      'VERTICAL',
    ].map((k) => Zn[k]),
  ),
  N = 960,
  R = 50,
  cx = (i) => i * R - 24000 + R / 2,
  ci = (v) => Math.min(N - 1, Math.max(0, Math.floor((v + 24000) / R)));
/** Distance in metres to the nearest marked cell of the 50 m grid (exact transform in two passes). */
export function distance(mark) {
  const f = new Float64Array(N * N);
  for (let k = 0; k < f.length; k++) f[k] = mark[k] ? 0 : 1e12;
  const line = (g, n) => {
    const v = new Int32Array(n),
      z = new Float64Array(n + 1),
      d = new Float64Array(n);
    let k = 0;
    z[0] = -1e18;
    z[1] = 1e18;
    for (let q = 1; q < n; q++) {
      let s;
      do {
        s = (g[q] + q * q - g[v[k]] - v[k] * v[k]) / (2 * q - 2 * v[k]);
      } while (s <= z[k] && --k >= 0);
      k++;
      v[k] = q;
      z[k] = s;
      z[k + 1] = 1e18;
    }
    k = 0;
    for (let q = 0; q < n; q++) {
      while (z[k + 1] < q) k++;
      d[q] = (q - v[k]) ** 2 + g[v[k]];
    }
    return d;
  };
  const c = new Float64Array(N);
  for (let i = 0; i < N; i++) {
    for (let j = 0; j < N; j++) c[j] = f[j * N + i];
    const d = line(c, N);
    for (let j = 0; j < N; j++) f[j * N + i] = d[j];
  }
  for (let j = 0; j < N; j++) f.set(line(f.slice(j * N, j * N + N), N), j * N);
  return Float32Array.from(f, (v) => Math.sqrt(v) * R);
}
export async function check({ build, ref, log }) {
  const X = reader(build),
    V = ref('urban-form').values,
    Z = X.arr('zones.u8'),
    D = X.arr('district.u16'),
    rail = X.json('rail.json'),
    relief = X.arr('relief.f32'),
    F0 = X.pack('buildings.skt'),
    F = F0.arrays.b_f32,
    U = F0.arrays.b_u32,
    n = U.length / 3,
    faults = new Faults(),
    M = {},
    reg = await loadRegistry(),
    A = F0.meta.archetypes.map((id) => reg.byId.get(id)),
    sp = X.has('special_lots.json') ? X.json('special_lots.json').lots : [],
    pocket = X.has('extras_pocket.json') ? X.json('extras_pocket.json') : [];
  log('read');
  // ---- areas
  const km = new Float64Array(32);
  for (const v of Z) km[v] += 4e-4;
  const urban = ZONE_LIST.reduce((s, z, i) => s + (z.urban ? km[i] : 0), 0);
  M.urban_km2 = r1(urban);
  M.areas = {};
  ZONE_LIST.forEach((z, i) => {
    const q = V[`zone_area_target_${z.key.toLowerCase()}_km2`];
    if (km[i]) M.areas[z.key] = r1(km[i]);
    if (q && z.key !== 'PARK' && (km[i] < q.min || km[i] > q.max))
      faults.add('area of a zone, km2', 0, 0, `${z.key} ${r1(km[i])}`, `${q.min} to ${q.max}`, 60);
  });
  let people = 0;
  const pop = zoneKey.map((k) => V[`population_density_${k.toLowerCase()}_per_km2`]?.typical || 0);
  pop.forEach((v, i) => {
    people += v * km[i];
  });
  M.people_million = r2(people / 1e6);
  // ---- neighbours: length of the common border, metres
  const border = new Map(),
    where = new Map();
  for (let j = 0; j < DN - 1; j++)
    for (let i = 0; i < DN - 1; i++) {
      const k = j * DN + i,
        a = Z[k];
      for (const q of [k + 1, k + DN]) {
        const b = Z[q];
        if (a === b) continue;
        const key = Math.min(a, b) * 32 + Math.max(a, b);
        border.set(key, (border.get(key) || 0) + 20);
        if (!where.has(key)) where.set(key, [i * 20 - 23990, j * 20 - 23990]);
      }
    }
  const len = (a, b) => border.get(Math.min(Zn[a], Zn[b]) * 32 + Math.max(Zn[a], Zn[b])) || 0,
    spot = (a, b) => where.get(Math.min(Zn[a], Zn[b]) * 32 + Math.max(Zn[a], Zn[b])) || [0, 0];
  M.borders_m = {};
  for (const [a, b, max] of [
    ['INDUSTRIAL', 'HILLSIDE', 200],
    ['INDUSTRIAL', 'HERITAGE', 400],
    ['INDUSTRIAL', 'RESORT', 400],
    ['INDUSTRIAL', 'CBD', 0],
    ['PORT', 'HILLSIDE', 0],
    ['PORT', 'RES_LOW', 1500],
    ['PORT', 'HERITAGE', 0],
    ['CBD', 'FARM', 0],
    ['CBD', 'SUBURB', 0],
    ['CBD', 'POOR', 0],
    ['COMMERCIAL', 'FARM', 600],
    ['RES_HIGH', 'FARM', 400],
  ]) {
    const l = len(a, b);
    if (l) M.borders_m[a + '/' + b] = l;
    if (l > max)
      faults.add('zones that do not go together', ...spot(a, b), `${a} / ${b}: ${l} m`, max + ' m', 40 + l / 200);
  }
  // yards with danger or dust: distance to villas and quiet homes
  const mark = (fn) => {
      const m = new Uint8Array(N * N);
      for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) if (fn(cx(i), cx(j))) m[j * N + i] = 1;
      return m;
    },
    zoneAt = (x, z) => Z[cellOf(x, z)],
    quiet = distance(
      mark((x, z) =>
        ['HILLSIDE', 'RES_LOW', 'RES_MID', 'SUBURB', 'HERITAGE', 'DANCHI', 'RES_HIGH'].includes(zoneKey[zoneAt(x, z)]),
      ),
    );
  const g50 = (x, z) => ci(z) * N + ci(x);
  const near = { tanks: [150, []], bulk: [100, []], containers: [80, []] };
  for (const [u, x, z] of sp)
    if (near[u]) {
      const d = quiet[g50(x, z)];
      near[u][1].push(d);
      if (d < near[u][0])
        faults.add('heavy works beside homes', x, z, `${u} ${Math.round(d)} m`, near[u][0] + ' m', 45 - d / 10);
    }
  M.heavy_works_to_homes_m = Object.fromEntries(
    Object.entries(near).map(([u, [, l]]) => [
      u,
      l.length ? `median ${Math.round(med(l))}, nearest ${Math.round(Math.min(...l))}` : 'none',
    ]),
  );
  // ---- patches: size of the quarters of one zone
  {
    const id = new Int32Array(DN * DN).fill(-1),
      S = {},
      st = new Int32Array(DN * DN);
    let small = 0,
      smallest = null;
    for (let k = 0; k < id.length; k++) {
      if (id[k] >= 0 || !ZONE_LIST[Z[k]].urban) continue;
      let p = 0,
        c = 0;
      const v = Z[k];
      st[p++] = k;
      id[k] = k;
      let sx = 0,
        sz = 0;
      while (p) {
        const q = st[--p],
          i = q % DN,
          j = (q / DN) | 0;
        c++;
        sx += i;
        sz += j;
        for (const r of [i ? q - 1 : -1, i < DN - 1 ? q + 1 : -1, j ? q - DN : -1, j < DN - 1 ? q + DN : -1])
          if (r >= 0 && id[r] < 0 && Z[r] === v) {
            id[r] = k;
            st[p++] = r;
          }
      }
      const ha = c * 0.04;
      if (ha < 1) {
        small++;
        faults.add(
          'scrap of a zone below 1 ha',
          (sx / c) * 20 - 23990,
          (sz / c) * 20 - 23990,
          `${zoneKey[v]} ${r2(ha)} ha`,
          '1 ha',
          12 - ha,
        );
        continue;
      }
      (S[zoneKey[v]] ||= []).push(ha);
      if (zoneKey[v] === 'CBD' && ha > 4) {
        let b = 1e9,
          nm = '';
        const x = (sx / c) * 20 - 23990,
          z = (sz / c) * 20 - 23990;
        for (const l of rail.lines)
          for (const s of l.stations)
            if (s.name && (s.rank ?? 0) >= 4) {
              const d = Math.hypot(s.x - x, s.z - z) - Math.sqrt((ha * 1e4) / Math.PI);
              if (d < b) {
                b = d;
                nm = s.name;
              }
            }
        (M.cbd_to_hub_m ||= []).push(`${Math.round(ha)} ha: ${nm} ${Math.round(Math.max(0, b))}`);
        if (b > 900) faults.add('office centre without a hub station', x, z, Math.round(b) + ' m', '900 m', 80);
      }
    }
    M.scraps_below_1_ha = small;
    M.patch_median_ha = Object.fromEntries(
      Object.entries(S).map(([k, l]) => [k, `${Math.round(med(l))} (${l.length})`]),
    );
  }
  // ---- port at deep water
  {
    const deep = distance(
        mark((x, z) => relief[Math.round((z + 24000) / 10) * 4801 + Math.round((x + 24000) / 10)] < -9),
      ),
      sea = distance(mark((x, z) => zoneAt(x, z) === Zn.WATER));
    let c = 0,
      bad = 0,
      w = [0, 0, 0];
    for (let j = 0; j < N; j++)
      for (let i = 0; i < N; i++)
        if (zoneAt(cx(i), cx(j)) === Zn.PORT) {
          c++;
          const d = sea[j * N + i];
          if (d > 2000) {
            bad++;
            if (d > w[0]) w = [d, cx(i), cx(j)];
          }
        }
    M.port_land_beyond_2_km_of_water_pct = r1((100 * bad) / (c || 1));
    if (bad / (c || 1) > 0.05)
      faults.add('port land far from the water', w[1], w[2], Math.round(w[0]) + ' m', '2000 m', 60);
    const L = sp.filter((q) => q[0] === 'containers').map((q) => [deep[g50(q[1], q[2])], q[1], q[2]]);
    M.container_yards_to_9_m_depth_m = L.length
      ? `median ${Math.round(med(L.map((q) => q[0])))}, farthest ${Math.round(Math.max(...L.map((q) => q[0])))}`
      : 'none';
    const inland = L.filter((q) => q[0] > 1500);
    M.inland_container_depots = `${inland.length} of ${L.length}`;
    /* depots for empty boxes lie away from the quay, terminals do not */ if (inland.length > L.length * 0.3)
      for (const q of inland)
        faults.add(
          'container yard far from deep water',
          q[1],
          q[2],
          Math.round(q[0]) + ' m',
          '1500 m, at most 30 % as inland depots',
          30 + q[0] / 200,
        );
  }
  // ---- noise of the airport
  {
    const air = LANDMARKS.filter((l) => /air(field|port)|terminal/i.test(l.id)),
      P = [];
    for (let k = 0; k < Z.length; k++)
      if (Z[k] === Zn.AIRPORT) P.push([(k % DN) * 20 - 23990, ((k / DN) | 0) * 20 - 23990]);
    if (P.length) {
      let mx = 0,
        mz = 0;
      for (const [x, z] of P) {
        mx += x / P.length;
        mz += z / P.length;
      }
      let a = 0,
        b = 0,
        c = 0;
      for (const [x, z] of P) {
        a += (x - mx) ** 2;
        b += (x - mx) * (z - mz);
        c += (z - mz) ** 2;
      }
      const t = 0.5 * Math.atan2(2 * b, a - c),
        ux = Math.cos(t),
        uz = Math.sin(t);
      let L = 0,
        W = 0;
      for (const [x, z] of P) {
        L = Math.max(L, Math.abs((x - mx) * ux + (z - mz) * uz));
        W = Math.max(W, Math.abs(-(x - mx) * uz + (z - mz) * ux));
      } // runways lie along the airfield
      let homes = 0,
        w = null;
      for (let i = 0; i < n; i++) {
        const x = F[i * 9],
          z = F[i * 9 + 2];
        if (!HOME.has(zoneAt(x, z)) || zoneAt(x, z) === Zn.MIXED) continue;
        const u = Math.abs((x - mx) * ux + (z - mz) * uz),
          v = Math.abs(-(x - mx) * uz + (z - mz) * ux);
        if ((u < L && v < W + 700) || (u < L + 4000 && v < 1000)) {
          homes++;
          w ||= [x, z];
        }
      }
      M.airport = { landmarks: air.map((l) => l.id), length_m: Math.round(2 * L), homes_in_noise_zone: homes };
      if (homes > 200) faults.add('homes in the noise zone of the airport', ...w, homes, 200, 60);
    }
  }
  // ---- parks, schools and shops for the homes
  const green = new Uint8Array(N * N);
  for (const p of pocket) if (p.area > 400) green[g50(p.x, p.z)] = 1;
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++)
      if ([Zn.PARK, Zn.RIVERSIDE, Zn.FOREST].includes(zoneAt(cx(i), cx(j)))) green[j * N + i] = 1;
  const dG = distance(green),
    school = new Uint8Array(N * N),
    shop = new Uint8Array(N * N);
  let schools = 0;
  const SHOPF = new Set(['shopstreet', 'commercial', 'station_front', 'vertical_podium']);
  for (let i = 0; i < n; i++) {
    const a = A[U[i * 3]];
    if (!a) continue;
    const k = g50(F[i * 9], F[i * 9 + 2]);
    if (a.use === 'school') {
      school[k] = 1;
      schools++;
    }
    if (
      SHOPF.has(a.family) ||
      a.use === 'market' ||
      /^su_(super|bakery|sushi|famires|home|electro)|konbini|market|shops/.test(a.id)
    )
      shop[k] = 1;
  }
  const dS = distance(school),
    dH = distance(shop);
  let H = 0,
    noG = 0,
    noS = 0,
    noH = 0;
  const byD = new Map(),
    pg = [],
    ps = [];
  for (let i = 0; i < n; i++) {
    const x = F[i * 9],
      z = F[i * 9 + 2];
    if (!HOME.has(zoneAt(x, z))) continue;
    H++;
    const k = g50(x, z),
      d = D[cellOf(x, z)];
    let q = byD.get(d);
    if (!q) byD.set(d, (q = [0, 0, 0, 0, 0, 0]));
    q[0]++;
    q[4] += x;
    q[5] += z;
    if (i % 50 === 0) {
      pg.push(dG[k]);
      ps.push(dS[k]);
    }
    if (dG[k] > 400) {
      noG++;
      q[1]++;
    }
    if (dS[k] > 1000) {
      noS++;
      q[2]++;
    }
    if (dH[k] > 500) {
      noH++;
      q[3]++;
    }
  }
  M.homes = {
    lots: H,
    park_median_m: Math.round(med(pg)),
    beyond_400_m_of_a_park_pct: r1((100 * noG) / H),
    school_median_m: Math.round(med(ps)),
    beyond_1000_m_of_a_school_pct: r1((100 * noS) / H),
    beyond_500_m_of_a_shop_pct: r1((100 * noH) / H),
    people_per_school: Math.round(people / (schools || 1)),
  };
  if (noG / H > 0.1) faults.add('homes more than 400 m from a park, %', 0, 0, r1((100 * noG) / H), 10, 75);
  if (noS / H > 0.12) faults.add('homes more than 1000 m from a school, %', 0, 0, r1((100 * noS) / H), 12, 75);
  if (noH / H > 0.08) faults.add('homes more than 500 m from a shop, %', 0, 0, r1((100 * noH) / H), 8, 75);
  if (people / (schools || 1) < 5000 || people / (schools || 1) > 12000)
    faults.add('people per school', 0, 0, Math.round(people / (schools || 1)), '5000 to 12000', 60);
  for (const [d, q] of byD) {
    if (q[0] < 400) continue;
    const nm = `${d} ${district.get(d)?.zh}`;
    for (const [k, w, lim] of [
      [1, 'district without parks nearby, % of homes', 40],
      [2, 'district without schools nearby, % of homes', 45],
      [3, 'district without shops nearby, % of homes', 40],
    ])
      if ((100 * q[k]) / q[0] > lim)
        faults.add(w, q[4] / q[0], q[5] / q[0], `${nm}: ${r1((100 * q[k]) / q[0])}`, lim, 20 + (30 * q[k]) / q[0]);
  }
  // ---- density: storeys around the centre and around the hubs
  {
    const hubs = [];
    for (const l of rail.lines)
      for (const s of l.stations)
        if (s.name && (s.rank ?? 0) >= 4 && !hubs.some((h) => Math.hypot(h[0] - s.x, h[1] - s.z) < 600))
          hubs.push([s.x, s.z, s.name]);
    const ce = LANDMARKS.find((l) => /central_station/.test(l.id)) || { x: -1000, z: 4900 },
      ring = new Float64Array(14),
      rn = new Float64Array(14),
      hs = hubs.map(() => [0, 0, 0, 0]);
    for (let i = 0; i < n; i++) {
      const x = F[i * 9],
        z = F[i * 9 + 2],
        zz = ZONE_LIST[zoneAt(x, z)];
      if (!zz.urban) continue;
      const fl = unpackInfo(U[i * 3 + 2]).floors,
        a = F[i * 9 + 4] * F[i * 9 + 5],
        r = Math.min(13, Math.floor(Math.hypot(x - ce.x, z - ce.z) / 2000));
      ring[r] += fl * a;
      rn[r] += a;
      if (i % 2 === 0)
        hubs.forEach((h, k) => {
          const d = Math.hypot(x - h[0], z - h[1]);
          if (d < 500) {
            hs[k][0] += fl;
            hs[k][1]++;
          } else if (d > 1100 && d < 1800) {
            hs[k][2] += fl;
            hs[k][3]++;
          }
        });
    }
    const S = Array.from(ring, (v, i) => (rn[i] ? r1(v / rn[i]) : 0));
    M.storeys_by_2_km_ring = S;
    if (!(S[0] > 1.6 * S[5] && S[1] > S[6]))
      faults.add('no density gradient from the centre', ce.x, ce.z, S.join(' '), 'falling', 70);
    let peak = 0;
    hs.forEach((q, k) => {
      if (q[1] < 60 || q[3] < 60) return;
      const a = q[0] / q[1],
        b = q[2] / q[3];
      if (a > b * 1.15) peak++;
      else
        faults.add(
          'hub without a peak of storeys',
          hubs[k][0],
          hubs[k][1],
          `${hubs[k][2]} ${r1(a)} against ${r1(b)}`,
          'higher by 15 %',
          30,
        );
    });
    M.hubs = hubs.length;
    M.hubs_with_peak = peak;
  }
  // storeys at the stations against the reference (low confidence: judged only as a list)
  {
    const st = [];
    for (const l of rail.lines)
      if (!['tram', 'freight', 'mountain', 'ropeway', 'funicular'].includes(l.kind))
        for (const s of l.stations) if (s.name) st.push([s.x, s.z, (s.rank ?? 0) >= 4]);
    const m = (f) => {
        const u = new Uint8Array(N * N);
        for (const s of st) if (f(s)) u[g50(s[0], s[1])] = 1;
        return distance(u);
      },
      hub = m((s) => s[2]),
      any = m(() => true),
      Q = {
        '0_to_150m_local': [0, 0],
        '150_to_400m_local': [0, 0],
        beyond_800m: [0, 0],
        '0_to_300m_hub': [0, 0],
        '300_to_800m_hub': [0, 0],
      };
    for (let i = 0; i < n; i++) {
      const x = F[i * 9],
        z = F[i * 9 + 2];
      if (!ZONE_LIST[zoneAt(x, z)].urban) continue;
      const k = g50(x, z),
        f = unpackInfo(U[i * 3 + 2]).floors,
        h = hub[k],
        d = any[k],
        t =
          h < 300
            ? '0_to_300m_hub'
            : h < 800
              ? '300_to_800m_hub'
              : d < 150
                ? '0_to_150m_local'
                : d < 400
                  ? '150_to_400m_local'
                  : d > 800
                    ? 'beyond_800m'
                    : '';
      if (t) {
        Q[t][0] += f;
        Q[t][1]++;
      }
    }
    M.storeys_at_stations = {};
    for (const [k, [f, c]] of Object.entries(Q)) {
      const v = r2(f / (c || 1)),
        q = V['station_mean_floors_' + k];
      M.storeys_at_stations[k] = `${v} (${q.min} to ${q.max})`;
      if (v < q.min || v > q.max)
        faults.add('mean storeys near stations', 0, 0, `${k} ${v}`, `${q.min} to ${q.max}`, 55);
    }
  }
  // self test: the distance grid, on which most rules rest, must be exact
  {
    const m = new Uint8Array(N * N);
    m[100 * N + 100] = 1;
    const d = distance(m);
    M.self_test = Math.abs(d[104 * N + 103] - 250) < 0.01 ? 'distances exact' : 'FAILED';
    if (M.self_test === 'FAILED') faults.add('distance grid wrong', 0, 0, d[104 * N + 103], 250, 999);
  }
  M.faults = faults.n;
  const soft = new Set([
    'container yard far from deep water',
    'scrap of a zone below 1 ha',
    'hub without a peak of storeys',
    'district without parks nearby, % of homes',
    'district without schools nearby, % of homes',
    'district without shops nearby, % of homes',
    'heavy works beside homes',
    'mean storeys near stations',
  ]);
  return { pass: !Object.keys(faults.n).some((k) => !soft.has(k)), metrics: M, failures: faults.list() };
}
