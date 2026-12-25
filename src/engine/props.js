// Prop library: small repeated objects drawn as instances (trees, lamps, cars, people...).
//   src/props/<file>.js exports `props = { id: { build(mb, lod, rng), cast?: true, tint?: [hex...], maxLod?: 1 } }`
//   lod 0 near, 1 up to ~1.3 km, 2 up to ~4 km. Return without geometry to skip a lod.
import { MeshBuilder } from '../../core/meshbuilder.js';
import { Rng, hashStr } from '../../core/rng.js';
export const PROP_FILES = [
  'trees',
  'plants',
  'street',
  'signals',
  'vehicles',
  'trucks',
  'people',
  'boats',
  'aircraft',
  'trains',
  'yard',
  'park',
  'signs3d',
  'walkway',
  'waterfront',
  'country',
  'streetscape',
  'roadworks',
  'construction',
  'tollgates',
];
let cache = null;
export function loadProps() {
  return (cache ||= (async () => {
    const defs = new Map(),
      errors = [];
    const mods = await Promise.allSettled(PROP_FILES.map((f) => import(`../props/${f}.js`)));
    mods.forEach((r, i) => {
      if (r.status === 'fulfilled') {
        for (const [k, d] of Object.entries(r.value.props)) {
          if (defs.has(k)) errors.push(`duplicate prop ${k} in ${PROP_FILES[i]}`);
          else defs.set(k, { ...d, file: PROP_FILES[i] });
        }
      } else {
        const m = String(r.reason?.message || r.reason);
        if (!/Cannot find module|Failed to fetch|ERR_MODULE_NOT_FOUND|error loading/i.test(m))
          errors.push(`${PROP_FILES[i]}: ${m}`);
      }
    });
    return { defs, errors };
  })());
}
export function buildProp(def, id, lod) {
  const mb = new MeshBuilder(2048);
  def.build(mb, lod, new Rng(hashStr(id)));
  return mb.finish();
}
