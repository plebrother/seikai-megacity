// Single footbridges and pedestrian underpasses from t.meta.footbridges (gen/stages/72-footbridges.mjs, format in footbridges-geom.js).
// Nine designs share the same deck, stairs and ramps: each adds its own girders, arches, trusses, stays, roofs and railings.
import { footbridge } from './footbridges-deck.js';
import { underpass } from './footbridges-under.js';
export default {
  lods: [0, 1, 2],
  build(t, lod, out) {
    for (const r of t.meta.footbridges || [])
      if (r && Number.isFinite(r.x + r.z) && t.inCell(r.x, r.z)) {
        if (r.k === 'under') {
          if (r.rm?.length && r.en?.length) underpass(r, lod, out);
        } else if (r.o?.length > 2) footbridge(r, lod, out);
      }
  },
};
