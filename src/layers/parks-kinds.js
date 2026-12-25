// What the ground of the parks is made of. Shared by the generator (gen/lib/park-*.mjs) and the layer (parks.js).
// Every kind lies on a level of its own above the terrain. Kinds of one level never overlap (the generator cuts them), so parallel surfaces always keep their distance.
import { M } from '../../core/matids.js';
/** Height above the drawn terrain in metres per level of detail. */
export const LIFT = [(l) => 0.04 + l * 0.025, (l) => 0.13 + l * 0.11, (l) => 0.42 + l * 0.35];
const K = (id, lv, hex, mat, far, mark, o = {}) => ({ id, lv, hex, mat, far, mark, ...o });
/** id, level, colours, material, level on lod 2 (-1: not drawn), kind on the city map. up: thickness of beds, w: lane of the path graph */
export const KINDS = [
  K('lawn', 0, [0xa9d880, 0xa3d47a, 0xb0dc88], M.GRASS, 0, 'lawn'),
  K('meadow', 0, [0xb9d98a, 0xb3d684, 0xc1dd90], M.GRASS, 0, 'lawn'),
  K('fairway', 0, [0x9ed877, 0x98d372, 0xa4dc7e], M.GRASS, 0, 'lawn'),
  K('moss', 0, [0x86b967, 0x7fb262, 0x8cbf6d], M.GRASS, -1, ''),
  K('gravel', 0, [0xe0d4b8, 0xdccfb2, 0xe4d9c0], M.GRAVEL, 0, 'plaza'),
  K('grave', 0, [0xd3d2c8, 0xcfcfc8, 0xd8d5ca], M.GRAVEL, 0, 'grave'),
  K('sand', 1, [0xf0e1bb, 0xeddcb4, 0xf3e6c5], M.SAND, 1, 'sand'),
  K('green', 1, [0x86d08a, 0x80cc84, 0x8cd590], M.COURT, 1, 'lawn'),
  K('turf', 1, [0x83cb70, 0x7cc66a, 0x8ad077], M.COURT, 1, 'pitch'),
  K('clay', 1, [0xd09a70, 0xcb946b, 0xd6a27a], M.COURT, 1, 'pitch'),
  K('court', 1, [0x6db08c, 0x5f9fcb, 0xcf8068], M.COURT, 1, 'pitch'),
  K('track', 1, [0xd2715c, 0xcd6c58, 0xd87a64], M.COURT, 1, 'pitch'),
  K('iris', 1, [0x9fb7d9, 0xb3a4dc, 0x9ccf9a], M.GRASS, 1, 'lawn'),
  K('soil', 1, [0xa98c66, 0xa08460, 0xb1946d], M.SOIL, 1, ''),
  K('trail', 2, [0xcdb88f, 0xc7b189, 0xd3c098], M.SOIL, -1, 'path', { w: 1 }),
  K('bike', 3, [0xdb9a86, 0x8fb7d8, 0xd9937e], M.COURT, 2, 'path', { w: 1 }),
  K('cart', 3, [0xb9bfc7, 0xb5bbc3, 0xbec3ca], M.ASPHALT, 2, 'path', { w: 1 }),
  K('side', 4, [0xe3d6b4, 0xdfd1ae, 0xe8dcbe], M.GRAVEL, 2, 'path', { w: 1 }),
  K('main', 5, [0xe9e2d2, 0xe5ddcb, 0xede7da], M.PAVING, 2, 'path', { w: 1 }),
  K('approach', 5, [0xe2dccd, 0xded8c8, 0xe6e1d3], M.GRAVEL, 2, 'path', { w: 1 }),
  K('plaza', 6, [0xe7dccb, 0xe3d7c4, 0xdfdedb], M.PAVING, 3, 'plaza'),
  K('plazab', 7, [0xd2a78c, 0xcaa189, 0xb9c4cc], M.BRICK, 3, 'plaza'),
  K('line', 2, [0xf8f8f4, 0xf8f8f4, 0xf8f8f4], M.PLAIN, -1, ''),
  K('mark', 4, [0xf8f8f4, 0xf8f8f4, 0xf8f8f4], M.PLAIN, -1, ''),
  K('pool', 2, [0x7fc4e8, 0x79bfe5, 0x86c9ea], M.WATER_STILL, 2, 'water'),
  K('bedred', 1, [0xf07f8f, 0xec7286, 0xf48c98], M.LEAVES, 1, 'lawn', { up: 0.3 }),
  K('bedyel', 1, [0xf6d458, 0xf3cd4c, 0xf8dc6c], M.LEAVES, 1, 'lawn', { up: 0.3 }),
  K('bedwhi', 1, [0xf6f2ea, 0xf3efe6, 0xf7f4ee], M.LEAVES, 1, 'lawn', { up: 0.3 }),
  K('bedvio', 1, [0xb59ae0, 0xac90da, 0xbfa6e6], M.LEAVES, 1, 'lawn', { up: 0.3 }),
  K('bedpin', 1, [0xf5aecb, 0xf2a4c3, 0xf8bad3], M.LEAVES, 1, 'lawn', { up: 0.3 }),
  K('bedgre', 1, [0x7dbb63, 0x76b45d, 0x86c36c], M.LEAVES, 1, 'lawn', { up: 0.45 }),
];
export const KIND = Object.fromEntries(KINDS.map((k, i) => [k.id, i]));
/** Plants by code. big: crown radius in metres at scale 1, bush: only drawn close by. */
export const PLANTS = [
  ['tree_zelkova', 4.6],
  ['tree_ginkgo', 2.9],
  ['tree_sakura', 4.4],
  ['tree_camphor', 6.2],
  ['tree_round_s', 1.8],
  ['tree_pine', 3],
  ['tree_cedar', 2.8],
  ['tree_palm', 2.6],
  ['tree_bamboo', 2.4],
  ['forest_tree', 4.4],
  ['forest_cedar', 2.4],
  ['forest_bamboo', 2.2],
  ['bush_a', 0.8, 1],
  ['bush_b', 0.7, 1],
  ['hedge_m', 0.9, 1],
  ['flowerbed', 1, 1],
  ['park_reeds', 0.8, 1],
  ['park_iris', 0.8, 1],
  ['park_topiary', 0.7, 1],
  ['park_tulips', 1, 1],
];
export const PLANT = Object.fromEntries(PLANTS.map((p, i) => [p[0], i]));
/** Lines along the ground: [height, width, colour, kind of drawing]. */
export const LINES = {
  hedge: [1.05, 0.8, 0x6fae58],
  low: [0.55, 0.6, 0x7cba62],
  stone: [0.55, 0.45, 0xcfcdc4],
  wall: [1.9, 0.35, 0xefe9dc],
  fence: [1.15, 0.06, 0x8b99a8],
  iron: [1.7, 0.06, 0x47605c],
  net: [6, 0.05, 0x8fa39a],
  rail: [1.0, 0.06, 0xb98a5e],
  golfnet: [22, 0.08, 0x7f9a90],
  bamboo: [1.3, 0.1, 0xc9b277],
  rope: [0.55, 0.05, 0xb98a5e],
  bleach: [1.2, 1.6, 0xdfe3e4],
};
