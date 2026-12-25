// Street character: everything that makes a street for people more than its paving. Roofed arcades, shopping streets, markets, bar alleys, approaches to temples, greenways,
// promenades, mews and ladder streets, and the places that belong to them (squares, station forecourts, green belts, pipe racks and sidings of the works).
//   streetscape-geom.js    facts for everybody (which edges are ours, clear zones), the class Street
//   streetscape-kit.js     placing with all checks, merged trees          streetscape-gates.js   gates with the street name
//   streetscape-arcade.js  roofs          streetscape-streets.js  the other kinds          streetscape-places.js  squares, hedges, pipes, sidings
// Data: gen/stages/79-streetscape.mjs. Without it the streets still get their furniture, only without what the neighbour tile would have to tell.
import { ROADS as R } from '../../core/constants.js';
import { Street, lotsOf, ownStreet, recordOf } from './streetscape-geom.js';
import { Kit } from './streetscape-kit.js';
import { arcade } from './streetscape-arcade.js';
import { mall, market, yokocho, sando, greenway, promenade, mews, ladder } from './streetscape-streets.js';
import { places } from './streetscape-places.js';

export { ownStreet, streetClear } from './streetscape-geom.js';
const BUILD = { arcade, mall, market, yokocho, sando, greenway, promenade, mews };
export default {
  lods: [0, 1, 2],
  build(t, lod, out) {
    const lots = lotsOf(t),
      K = new Kit(t, lod, out);
    for (const e of t.edges) {
      if (!(e?.p?.length > 1) || !(e.w > 1) || e.st !== 'G' || e.lvl || (e.cls !== R.STAIR && !ownStreet(e))) continue;
      const r = recordOf(t, e);
      if (!r) continue;
      const S = new Street(t, e, r, lots);
      if (!S.F || S.L < 2.5) continue;
      S.lots = lots;
      K.focus(S);
      (S.stair ? ladder : BUILD[e.kind] || (() => {}))(K);
    }
    places(K, lots);
    K.done();
  },
};
