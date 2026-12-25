// Worker of the street walk: walls and floors of the lots around the walker, see walk.solids.js. Started with the first walk, answers in the order of the questions.
import { loadRegistry } from '../buildings/index.js';
import { loadProps } from '../engine/props.js';
import { lotSolids } from './walk.solids.js';
const ready = Promise.all([loadRegistry(), loadProps()]);
let last = Promise.resolve();
self.onmessage = ({ data }) => {
  last = last.then(async () => {
    const [reg, props] = await ready;
    for (const q of data) {
      let r = null;
      try {
        r = lotSolids(reg, props.defs, q.b);
      } catch (e) {
        console.warn('[walk] lot', q.b.arch, e.message);
      }
      self.postMessage({ k: q.k, r }, r ? [r.s.buffer, r.f.buffer] : []);
    }
  });
};
