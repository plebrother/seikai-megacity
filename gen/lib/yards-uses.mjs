// What stands on the free land: every rectangle of yards-find.mjs gets a type, the largest first. Types: archetypes of src/buildings that make open lots and the own ones of src/layers/yards-*.js.
import { loadRegistry } from '../../src/buildings/index.js';
import { archetypes as HEAVY } from '../../src/layers/yards-heavy.js';
import { archetypes as CITY } from '../../src/layers/yards-city.js';
import { Rng, hashN } from '../../core/rng.js';
/** group: { heavy, city, estate: weight, water / rail: factor beside water or tracks, min / max: square metres, ids } */
const U = {
  containers: {
    heavy: 1.5,
    water: 4,
    min: 2200,
    ids: ['port_containers_depot', 'port_containers_rtg', 'port_containers_straddle'],
  },
  trucks: { heavy: 1.2, min: 1300, ids: ['port_trucks_chassis', 'port_trucks_stop', 'port_trucks_terminal'] },
  bulk: { heavy: 0.9, water: 3, min: 1700, ids: ['port_bulk_heaps', 'port_bulk_silo', 'port_bulk_domes'] },
  tanks: { heavy: 0.9, water: 2, min: 1800, ids: ['ind_tanks', 'ind_tanks_gas'] },
  scrap: { heavy: 0.8, min: 500, max: 4200, ids: ['ind_scrap', 'ind_breaker'] },
  substation: { heavy: 0.35, min: 420, max: 2600, ids: ['ind_substation'] },
  busdepot: { heavy: 0.4, min: 1900, ids: ['ind_depot', 'ind_depot_solar'] },
  site: {
    heavy: 0.55,
    city: 0.5,
    min: 500,
    max: 5000,
    ids: ['con_prep_lot', 'con_hall_lot', 'con_piling_lot', 'con_steel_lot', 'con_pit_lot'],
  },
  cars: { heavy: 1.2, water: 3, min: 700, max: 4600 },
  timber: { heavy: 0.9, water: 1.5, min: 400 },
  steel: { heavy: 1, water: 1.6, min: 500 },
  rail: { heavy: 0.35, rail: 9, min: 1300 },
  solar: { heavy: 1.1, min: 700 },
  stuff: { heavy: 1.1, max: 3600 },
  vacant: { heavy: 0.5, city: 0.12, max: 5200 },
  trailers: { heavy: 1.2, max: 4600 },
  grove: { heavy: 0.8, city: 0.3, estate: 0.5, max: 1700 },
  lockers: { heavy: 1.2, max: 3400 },
  bays: { heavy: 0.9, water: 1.6, min: 330 },
  sorting: { heavy: 0.8, min: 330, max: 4200 },
  sports: { heavy: 0.12, city: 0.6, estate: 0.5, min: 800, ids: ['open_sports_field', 'open_sports_tennis'] },
  allot: { city: 0.35, estate: 1, max: 1900, ids: ['open_allot_huts', 'open_allot_plots'] },
  park: {
    heavy: 0.04,
    city: 0.35,
    estate: 0.35,
    max: 1100,
    ids: ['open_gated', 'open_coin', 'open_monthly', 'open_stacker'],
  },
  coach: { city: 0.7, min: 350 },
  market: { city: 0.9, estate: 0.5, min: 260 },
  farm: { city: 0.5, estate: 0.9 },
  cage: { heavy: 0.03, city: 0.8, estate: 0.8, max: 1200 },
  play: { city: 0.9, estate: 2 },
  square: { city: 1.6, estate: 2.4 },
  bikes: { city: 0.8, estate: 0.7, max: 620 },
  pvpark: { city: 0.8, estate: 0.7, min: 330 },
  trucksq: { city: 0.7, min: 260, own: 'trucks' },
  skate: { city: 0.4, estate: 0.4, min: 330 },
};
/** Yards where people walk in: no solid box. */
export const OPEN = new Set(['grove', 'market', 'farm', 'play', 'square', 'trucksq', 'skate', 'bikes']);
export async function assign(list, { zoneAt, intAt }) {
  const reg = await loadRegistry(),
    own = new Map([...HEAVY, ...CITY].map((a) => [a.id, a])),
    T = Object.entries(U)
      .flatMap(([g, u]) =>
        (u.ids || ['yard_' + (u.own || g)]).map((id) => ({
          g,
          u,
          id,
          a: own.get(id) || reg.byId.get(id),
          n: (u.ids || [0]).length,
        })),
      )
      .filter((t) => t.a),
    D = 250,
    seen = new Map(),
    out = [],
    count = {},
    missed = [];
  const near = (x, z, fn) => {
    for (let i = Math.floor(x / D) - 3; i <= Math.floor(x / D) + 3; i++)
      for (let j = Math.floor(z / D) - 3; j <= Math.floor(z / D) + 3; j++)
        for (const q of seen.get(i * 4099 + j) || []) fn(q);
  };
  const touch = (y, q) => {
    for (const t of [y.yaw, y.yaw + Math.PI / 2, q.yaw, q.yaw + Math.PI / 2]) {
      const ux = Math.cos(t),
        uz = -Math.sin(t),
        half = (r) =>
          (Math.abs(Math.cos(r.yaw) * ux - Math.sin(r.yaw) * uz) * r.w) / 2 +
          (Math.abs(Math.sin(r.yaw) * ux + Math.cos(r.yaw) * uz) * r.d) / 2;
      if (Math.abs((y.x - q.x) * ux + (y.z - q.z) * uz) > half(y) + half(q) + 0.3) return false;
    }
    return true;
  };
  for (const y of list.slice().sort((a, b) => b.w * b.d - a.w * a.d || a.x - b.x || a.z - b.z)) {
    const A = y.w * y.d,
      rng = new Rng(hashN(Math.round(y.x * 10), Math.round(y.z * 10), 7710)),
      cls = ['', 'heavy', 'city', 'estate'][y.h],
      N = [];
    near(y.x, y.z, (q) => N.push([Math.hypot(q.x - y.x, q.z - y.z), q]));
    if (N.some(([d, q]) => d < 130 && touch(y, q.y))) continue;
    /* two places next to each other claim the same corner */ const items = [],
      wt = [];
    // a yard may stand with either side to the street only where its gate can be reached: the frame is fixed, so the sizes must fit as they are
    for (const t of T) {
      let w = (t.u[cls] || 0) / t.n;
      if (
        !w ||
        A < (t.u.min || 0) ||
        A > (t.u.max || 1e9) ||
        y.w < t.a.w[0] ||
        y.w > t.a.w[1] ||
        y.d < t.a.d[0] ||
        y.d > t.a.d[1]
      )
        continue;
      if (y.water && t.u.water) w *= t.u.water;
      if (t.u.rail) w *= y.rail ? t.u.rail : 0.4;
      if (y.open < 0 && OPEN.has(t.g) && t.g !== 'grove') w *= 0.3;
      for (const [d, q] of N) {
        if (q.id === t.id) w *= d < 160 ? 0.004 : d < 420 ? 0.04 : 0.4;
        else if (q.g === t.g) w *= d < 130 ? 0.1 : d < 300 ? 0.5 : 1;
      }
      items.push(t);
      wt.push(w);
    }
    if (!items.length) {
      missed.push(y);
      continue;
    }
    const t = rng.weighted(items, wt),
      zn = zoneAt(y.x, y.z),
      base = y.hi + 0.07,
      floors = Math.round(rng.f(...t.a.floors.map((v) => Math.min(v, 4)))),
      k = Math.floor(y.x / D) * 4099 + Math.floor(y.z / D),
      r2 = (v) => Math.round(v * 100) / 100;
    (seen.get(k) || seen.set(k, []).get(k)).push({ x: y.x, z: y.z, id: t.id, g: t.g, y });
    count[t.g] = (count[t.g] || 0) + 1;
    out.push({
      x: r2(y.x),
      z: r2(y.z),
      y: r2(base),
      a: Math.round(y.yaw * 1e5) / 1e5,
      w: r2(y.w),
      d: r2(y.d),
      p: r2(y.hi - y.lo + 0.35),
      r: Math.min(0, r2(y.fy + 0.07 - base)),
      g: r2(y.gate),
      k: t.id,
      s: rng.uint(),
      f: floors,
      zn,
      i: Math.round(intAt(y.x, y.z) * 100) / 100,
      o: y.open >= 0 ? 1 : 0,
      ...(OPEN.has(t.g) ? { v: 1 } : {}),
    });
  }
  return { out, count, missed };
}
