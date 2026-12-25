// Structures: everything that carries or cuts a road. The asphalt itself comes from the roads layer, this layer never puts a
// face on the plane of the road surface. Helpers: -util (frames, sweeps, surroundings), -viaduct, -bridge, -cut, -earth.
import { around } from './structures-util.js';
import { viaduct, gores, nodeDeck, abutNode, openEnd } from './structures-viaduct.js';
import { bridge } from './structures-bridge.js';
import { tunnel, portals, tunnelNode, trench, deckCut } from './structures-cut.js';
import { ground, groundNode } from './structures-earth.js';

const both =
  (fn) =>
  (...a) => {
    fn(...a);
    deckCut(...a);
  };
const BUILD = { V: both(viaduct), B: both(bridge), T: tunnel, U: trench, G: ground },
  NODE = [gores, nodeDeck, abutNode, openEnd, portals, tunnelNode, groundNode];
export default {
  build(t, lod, out) {
    const A = around(t);
    let first = null;
    const safe = (fn) => {
      try {
        fn();
      } catch (e) {
        first ||= e;
      }
    }; // one odd record must not cost the whole tile
    for (const r of t.edges) {
      const e = A.byId.get(r.id);
      if (e && BUILD[e.st]) safe(() => BUILD[e.st](t, A, e, out, lod));
    }
    for (const q of t.nodes) {
      const n = A.node.get(q.id);
      if (n) for (const fn of NODE) safe(() => fn(A, n, out, lod, t));
    }
    if (first) throw first;
  },
};
