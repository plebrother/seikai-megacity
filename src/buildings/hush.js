// Lod 2 of a building that is written as one long drawing: the small parts are drawn into a builder that nobody reads, only the parts that show in the outline (inside loud) go to the real one.
//   shell(mb, P, lod); mb = hush(mb, lod);   ... roofs(mb), signs(mb) ...      function roofs(mb, ...) { mb = loud(mb); ... }
// Same code path and same random numbers as the finer levels, so the parts of the outline stand where they stand up close.
import { MeshBuilder } from '../../core/meshbuilder.js';
const pool = [];
/** The builder for everything after the shell: mb itself up to lod 1, a silent one at lod 2. */
export function hush(mb, lod) {
  if (lod < 2 || mb.real) return mb;
  const q = pool.pop() || new MeshBuilder(2048);
  q.reset();
  q.stack.length = 0;
  q.m = mb.m.slice();
  q.setSeed(mb.seed);
  q.real = mb;
  q.lot = mb.lot;
  pool.push(q);
  return q;
}
/** The real builder behind a silent one, at the same place in the building. */
export function loud(mb) {
  if (!mb.real) return mb;
  mb.real.m = mb.m.slice();
  return mb.real;
}
