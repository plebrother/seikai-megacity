// What grows on the fields: shared by the ground painter (src/layers/terrain.paint.js), the land outside the map (src/systems/backdrop.js)
// and whoever puts things on the fields (gen/stages/78-countryside.mjs). Early summer: young rice (some of it still under water), wheat
// before harvest, vegetables, tea. The index of a crop is what fieldAt(x, z, y, slope).crop returns.
import { M } from './matids.js';

// name, material, colour, weights in the three kinds of farmland (district option `crop`)
const LIST = [
  //                                    paddy field tea
  ['rice', M.GRASS, 0xa9d47c, [7.0, 1.0, 0.4]],
  ['rice', M.GRASS, 0x9acb70, [5.0, 1.6, 0.8]],
  ['rice', M.GRASS, 0xbadb8a, [4.0, 1.4, 0.5]],
  ['flooded', M.PLAIN, 0xadd8c2, [2.6, 0.2, 0.0]],
  ['wheat', M.GRASS, 0xdcd598, [0.8, 3.6, 0.6]],
  ['greens', M.GRASS, 0x82ba62, [1.2, 3.6, 1.2]],
  ['soil', M.SOIL, 0xccb89c, [0.5, 2.4, 0.7]],
  ['soil', M.SOIL, 0xbcab8f, [0.2, 1.4, 0.5]],
  ['fallow', M.GRASS, 0xc7dc97, [1.2, 3.0, 0.8]],
  ['tea', M.GRASS, 0x74b25f, [0.0, 0.0, 7.0]],
  ['tea', M.GRASS, 0x87c06a, [0.0, 0.0, 5.0]],
  ['rape', M.GRASS, 0xeade74, [0.3, 1.0, 0.2]],
  ['orchard', M.GRASS, 0x92c476, [0.0, 0.9, 2.6]],
  ['flowers', M.GRASS, 0xd9bbe0, [0.0, 0.35, 0.1]],
];
export const KINDS = ['paddy', 'field', 'tea'];
export const CROPS = LIST.map((c) => [c[1], c[2]]),
  CROP_NAMES = LIST.map((c) => c[0]);
/** kind index -> upper limits of the crops in 0..1 */
export const LIMITS = KINDS.map((_, k) => {
  const sum = LIST.reduce((s, c) => s + c[3][k], 0);
  let a = 0;
  return LIST.map((c) => (a += c[3][k] / sum));
});
export const kindOf = (d) => Math.max(0, KINDS.indexOf(d?.crop));
/** crop index for a random number 0..1 in a kind of farmland */
export const cropFor = (r, kind = 0) => {
  const l = LIMITS[kind] || LIMITS[0];
  for (let i = 0; i < l.length; i++) if (r < l[i]) return i;
  return 0;
};
