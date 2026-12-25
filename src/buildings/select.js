// Chooses an archetype for a lot. Used by stage 60 (node) and by previews.
/** lot: { zone key, w, d, int (0..1), corner, slope, style, inner, fl, maxH, step, use }. Returns an archetype or null.
 *  use: special lot (src/buildings/uses.js), only archetypes with the same `use` stand there; without any the lot is treated as an ordinary one.
 *  Archetypes with `style` only appear in quarters of that style, where they outweigh everything else.
 *  fl: wished number of floors; archetypes that cannot reach it are taken only when nothing else fits. maxH: height the law allows there in metres. step: the road plane cuts the
 *  building, stepped massings (archetypes with `step: true`, or known ones) are preferred. inner: no street in front.
 *  avoid: optional Set of archetype ids used by the neighbours; they get a quarter of their weight, those in lot.beside (Set, houses next door in the same row) a fiftieth. ban: ids that are out of the question.
 *  prefer: Map of factors per id (stage 60: how much of its lot a type covers, for dense quarters).  dist: id of the district; every district has its own favourites (weights times 0.4 to 2.5), so that two quarters of one zone are not built with the same houses. No type gets more than CAP of the choice where others fit as well. */
export function pickArchetype(reg, lot, rng, avoid, ban) {
  const no = (a) =>
    (lot.at && banned(a, lot.at)) ||
    (lot.rise > 2.2 && lot.d < 14 && SHALLOW.has(a.id)) ||
    (lot.cross > 0.4 && LEVEL.has(a.id)) ||
    (lot.rise > 1.2 && PIT.has(a.id));
  const use = lot.use || '',
    ix = index(reg);
  if (use && !ix.uses.has(use)) return pickArchetype(reg, { ...lot, use: '' }, rng, avoid, ban);
  const items = [],
    wt = [],
    maxH = lot.maxH ?? 1e9,
    L = use ? ix.uses.get(use) : ix.zones.get(lot.zone) || [];
  for (const a of L) {
    const z = a.zones?.[lot.zone] ?? (use ? 0.3 : 0);
    if (!z || (a.style && a.style !== lot.style) || no(a)) continue;
    if (lot.w < a.w[0] || lot.w > a.w[1] || lot.d < a.d[0] || lot.d > a.d[1]) continue;
    const I = a.int;
    if (I && (lot.int < I[0] - 0.08 || lot.int > I[1] + 0.08)) continue;
    if (lot.inner && a.inner === false) continue; // needs a street front
    if (a.corner === 'only' ? !lot.corner : a.corner === 'never' && lot.corner) continue;
    if ((lot.slope && a.slope === false) || ban?.has(a.id) || a.floors[0] * a.floorH > maxH + 0.6) continue;
    let w =
      z *
      (a.style ? 25 : 1) *
      taste(lot.dist, a) ** (lot.zone === 'HERITAGE' ? 1.5 : lot.zone === 'POOR' ? 1.7 : 1) *
      (lot.prefer?.get(a.id) ?? 1) *
      (lot.share ? rare(lot.share, a.id) : 1) *
      (lot.beside?.has(a.id) ? 0.02 : avoid?.has(a.id) ? 0.25 : 1);
    if (lot.fl) w *= floorFit(a, lot.fl);
    if (lot.step && stepped(a)) w *= 5;
    if (lot.inner && a.family === 'openlots') w *= 4;
    items.push(a);
    wt.push(w);
  }
  if (!items.length && use) return pickArchetype(reg, { ...lot, use: '' }, rng, avoid, ban);
  // few houses fit: related zones lend some of theirs, at less than half of their weight
  if (!use && lot.dist && items.length < 9)
    for (const k of KIN[lot.zone] || [])
      for (const a of ix.zones.get(k) || []) {
        if (
          a.use ||
          a.style ||
          a.zones[lot.zone] ||
          a.family === 'openlots' ||
          a.family === 'gaps' ||
          items.includes(a) ||
          no(a) ||
          lot.w < a.w[0] ||
          lot.w > a.w[1] ||
          lot.d < a.d[0] ||
          lot.d > a.d[1] ||
          ban?.has(a.id) ||
          (lot.inner && a.inner === false) ||
          a.corner === 'only' ||
          (lot.slope && a.slope === false) ||
          a.floors[0] * a.floorH > maxH + 0.6
        )
          continue;
        items.push(a);
        wt.push(
          a.zones[k] *
            0.4 *
            taste(lot.dist, a) *
            (lot.share ? rare(lot.share, a.id) : 1) *
            (avoid?.has(a.id) ? 0.25 : 1) *
            (lot.fl ? floorFit(a, lot.fl) : 1),
        );
      }
  if (lot.dist && !use) level(wt);
  return items.length ? rng.weighted(items, wt) : null;
}
/** Families that make no sense in a quarter, whatever table the lot was drawn from (lot.at: zone of the block and zone of the raster at the lot). Special lots are not asked. */
const HOMES = ['RES_LOW', 'RES_MID', 'HILLSIDE', 'HERITAGE', 'SUBURB', 'DANCHI', 'RES_HIGH', 'RESORT'],
  NO_HOUSE = new Set(['CBD', 'VERTICAL', 'INDUSTRIAL', 'PORT']),
  WORKS = new Set(HOMES),
  BAN = {
    industrial: WORKS,
    port: WORKS,
    houses: NO_HOUSE,
    suburb: NO_HOUSE,
    hillside: NO_HOUSE,
    rural: new Set([
      'CBD',
      'COMMERCIAL',
      'VERTICAL',
      'MIXED',
      'RES_HIGH',
      'WATERFRONT',
      'RES_MID',
      'OLDTOWN',
      'INDUSTRIAL',
      'PORT',
      'DANCHI',
      'CIVIC',
    ]),
    poor: new Set([
      'CBD',
      'COMMERCIAL',
      'CIVIC',
      'HILLSIDE',
      'RESORT',
      'TECH',
      'WATERFRONT',
      'SUBURB',
      'RES_HIGH',
      'RES_LOW',
      'HERITAGE',
    ]),
    vertical_hk: new Set(['RES_LOW', 'SUBURB', 'HERITAGE', 'OLDTOWN', 'CIVIC', 'INDUSTRIAL', 'PORT', 'FARM']),
  };
export const banned = (a, at) => {
  const n = !a.use && BAN[a.family];
  return !!n && at.some((z) => n.has(z)) && !(a.family === 'poor' && /empty|shrine/.test(a.id));
};
/** Need 14 m of depth for the stairs where the lot lies more than 2.2 m above its street (lot.rise). */
const SHALLOW = new Set(['com_pencil', 'cbo_pencil_glass', 'cbo_pencil_stair']);
/** Garages and doors along the whole front at street level: not where the street climbs more than 0.4 m from the middle of the lot to its corner (lot.cross), the upper ones would lie in the ground. */
const LEVEL = new Set([
  'mid_deco',
  'mid_garage',
  'hs_garage',
  'london_mews',
  'rt_round',
  'sf_arches',
  'sf_arches_sq',
  'vhk_market',
  'onsen_shop',
  'london_corner',
  'old_corner',
  'open_fire_tank',
]);
/** A garage at street level deep under the house: not on a lot more than 1.2 m above the street, the slope would fill its drive. */
const PIT = new Set(['house_narrow3']);
/** A type that already has more than a twelfth of the houses of its district becomes rare. share: Map id -> number of houses, n: all of them. */
function rare(share, id) {
  if (share.n < 80) return 1;
  const p = (share.get(id) || 0) / share.n;
  return p > 0.08 ? Math.max(0.05, (0.08 / p) ** 4) : 1;
}
/** Largest share of the choice one type may have on a lot. */
const CAP = 0.12;
/** Lowers the weights that take more than CAP of the sum, but to no less than a twelfth: what does not fit well stays rare. */
function level(wt) {
  for (let k = 0; k < 5; k++) {
    const s = wt.reduce((a, b) => a + b, 0),
      top = CAP * s;
    for (let i = 0; i < wt.length; i++) if (wt[i] > top) wt[i] = Math.max(top, wt[i] * 0.6);
  }
}
/** Liking of a district for a type: 0.33 to 3, always the same, and one type in fourteen is its speciality with three times as much. Types of a style belong to one quarter anyway. */
const tastes = new Map();
function taste(d, a) {
  if (!d || a.style) return 1;
  let m = tastes.get(d);
  if (!m) tastes.set(d, (m = new Map()));
  let v = m.get(a.id);
  if (v === undefined) {
    let h = Math.imul(d + 77, 0x9e3779b1);
    for (let i = 0; i < a.id.length; i++) h = Math.imul(h ^ a.id.charCodeAt(i), 0x01000193);
    h ^= h >>> 15;
    h = Math.imul(h, 0x85ebca6b);
    h ^= h >>> 13;
    m.set(a.id, (v = Math.exp((((h >>> 0) % 1000) / 500 - 1) * 1.1) * ((h >>> 12) % 14 === 0 ? 3 : 1)));
  }
  return v;
}
/** 1 when the archetype can have fl floors, falling quickly with every missing or surplus floor. */
function floorFit(a, fl) {
  const d = Math.max(0, a.floors[0] - fl, fl - a.floors[1]);
  if (!d) return 1;
  const r = d / Math.max(0.45, fl * 0.13);
  return Math.exp(-Math.min(60, r * r));
}
export const stepped = (a) => a.step ?? /_(slant|step|terrace|terraced|stack|stone|cubes|garden|wedge)$/.test(a.id);
/** Quarters that lend each other buildings when a lot finds none of its own. */
const KIN = {
  PORT: ['INDUSTRIAL', 'CIVIC'],
  INDUSTRIAL: ['PORT', 'MIXED', 'CIVIC'],
  TECH: ['CIVIC', 'CBD'],
  VERTICAL: ['COMMERCIAL', 'MIXED', 'CBD'],
  POOR: ['OLDTOWN', 'RES_LOW'],
  CIVIC: ['TECH', 'CBD'],
  RESORT: ['WATERFRONT', 'COMMERCIAL', 'CIVIC'],
  FARM: ['SUBURB', 'RES_LOW'],
  HILLSIDE: ['SUBURB', 'RES_LOW'],
  HERITAGE: ['OLDTOWN', 'MIXED'],
  OLDTOWN: ['HERITAGE', 'MIXED'],
  SUBURB: ['RES_LOW', 'RES_MID', 'MIXED'],
  RES_LOW: ['SUBURB', 'RES_MID', 'MIXED'],
  RES_MID: ['MIXED', 'RES_LOW', 'WATERFRONT'],
  MIXED: ['RES_MID', 'COMMERCIAL', 'CBD'],
  COMMERCIAL: ['MIXED', 'CBD'],
  CBD: ['COMMERCIAL', 'CIVIC'],
  WATERFRONT: ['MIXED', 'RES_MID', 'CBD'],
  DANCHI: ['RES_HIGH', 'RES_MID'],
  RES_HIGH: ['WATERFRONT', 'CBD', 'DANCHI'],
};
/** For lots nothing fits: the archetype of the zone or a related one that uses most of the lot. Returns { a, w, d } with the part of the lot it needs, or null. */
export function fitArchetype(reg, lot, rng, ban) {
  const ix = index(reg),
    items = [],
    wt = [],
    no = (a) =>
      (lot.at && banned(a, lot.at)) ||
      (lot.rise > 2.2 && lot.d < 14 && SHALLOW.has(a.id)) ||
      (lot.cross > 0.4 && LEVEL.has(a.id)) ||
      (lot.rise > 1.2 && PIT.has(a.id));
  [lot.zone, ...(KIN[lot.zone] || [])].forEach((zone, k) => {
    for (const a of ix.zones.get(zone) || []) {
      if (
        (a.style && a.style !== lot.style) ||
        lot.w < a.w[0] ||
        lot.d < a.d[0] ||
        a.floors[0] * a.floorH > (lot.maxH ?? 1e9) + 0.6 ||
        (a.corner === 'only' && !lot.corner) ||
        (lot.slope && a.slope === false) ||
        ban?.has(a.id) ||
        no(a)
      )
        continue;
      const w = Math.min(lot.w, a.w[1]),
        d = Math.min(lot.d, a.d[1]),
        c = (w * d) / (lot.w * lot.d);
      items.push({ a, w, d });
      wt.push(
        a.zones[zone] *
          c ** 3 *
          0.12 ** k *
          (lot.beside?.has(a.id) ? 0.02 : 1) *
          (lot.fl ? Math.max(0.002, floorFit(a, lot.fl)) : 1),
      );
    }
  });
  return items.length ? rng.weighted(items, wt) : null;
}
/** Archetypes by zone and by use, made once per registry. */
const cache = new WeakMap();
export function index(reg) {
  let c = cache.get(reg);
  if (c && c.n === reg.list.length) return c;
  c = { n: reg.list.length, zones: new Map(), uses: new Map() };
  const add = (m, k, a) => {
    let l = m.get(k);
    if (!l) m.set(k, (l = []));
    l.push(a);
  };
  for (const a of reg.list) {
    if (a.use) add(c.uses, a.use, a);
    else for (const z of Object.keys(a.zones || {})) if (a.zones[z] > 0) add(c.zones, z, a);
  }
  cache.set(reg, c);
  return c;
}
