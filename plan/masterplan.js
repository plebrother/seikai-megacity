// 霁海都 SEIKAI: master plan. Hand made skeleton of the city; every generator stage refines it.
// Coordinates in metres: x east, z SOUTH, y up. Map is 48 x 48 km, [-24000, 24000]^2.
// Reading the map: mountains NW / N / W, terraces (20-45 m) in the west, flat alluvial lowland
// (1-5 m) in the east, bay in the south, steep ridge on the west cape, two big rivers, reclaimed
// land in the bay. Real-world models: Tokyo (terrace + lowland, loop line, bay), Hong Kong (west
// cape), London (crescents and garden squares in the north-west inner city).
// Parts: landform.js (coast, relief), water.js (rivers, lakes, canals), districts.js (districts, parks), expressways.js, rail.js, landmarks.js. Import everything from here.
export const CITY = { zh: '霁海都', en: 'SEIKAI', seed: 20261222, lat: 35.4 };
export * from './landform.js';
export * from './water.js';
export * from './districts.js';
export * from './expressways.js';
export * from './rail.js';
export * from './landmarks.js';
