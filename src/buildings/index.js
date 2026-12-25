// Registry of building archetypes. One file per family: src/buildings/<family>.js
//   export const family = 'houses';
//   export const archetypes = [ { id, zh, zones, w, d, floors, floorH, int, build, far }, ... ];
// See docs/ARCHITECTURE.md "Building archetypes". A family that fails to load is skipped and reported.
export const FAMILIES = [
  'generic',
  'cbd_towers',
  'cbd_offices',
  'commercial',
  'shopstreet',
  'res_tower',
  'res_mid',
  'houses',
  'houses_modern',
  'danchi',
  'oldtown',
  'poor',
  'industrial',
  'port',
  'vertical_hk',
  'vertical_podium',
  'hillside',
  'civic',
  'waterfront',
  'suburb',
  'rural',
  'construction',
  'tech',
  'london',
  'temples',
  'openlots',
  'hotels',
  'station_front',
  'gaps',
  'lowrise',
];
let cache = null;
export function loadRegistry() {
  return (cache ||= (async () => {
    const list = [],
      byId = new Map(),
      errors = [];
    const mods = await Promise.allSettled(FAMILIES.map((f) => import(`./${f}.js`)));
    mods.forEach((r, i) => {
      if (r.status !== 'fulfilled') {
        const m = String(r.reason?.message || r.reason);
        if (!/Cannot find module|Failed to fetch|ERR_MODULE_NOT_FOUND|error loading/i.test(m))
          errors.push({ family: FAMILIES[i], error: m });
        return;
      }
      if (!Array.isArray(r.value.archetypes)) {
        errors.push({ family: FAMILIES[i], error: 'exports no archetypes' });
        return;
      }
      for (const a of r.value.archetypes) {
        if (byId.has(a.id)) {
          errors.push({ family: FAMILIES[i], error: 'duplicate id ' + a.id });
          continue;
        }
        a.family = FAMILIES[i];
        const build = a.build;
        if (build)
          a.build = function (b, mb, ...rest) {
            mb.lot = { X: b.w / 2, Z: b.d / 2, drop: b.drop || 0, m: mb.m.slice() };
            return build.call(this, b, mb, ...rest);
          };
        byId.set(a.id, a);
        list.push(a);
      }
    });
    return { list, byId, errors };
  })());
}
