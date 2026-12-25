// Ships, boats, buoys and landing stages. boats.kit.js: geometry tools, boats.ships.js: sea-going ships, boats.small.js: small craft,
// boats.dock.js: buoys, pontoons, piers, boats.harbour.js: wharves, breakwaters, fish farms. src/systems/boats.js places and moves them;
// other layers may use single props (origin at the waterline).
import { ships } from './boats.ships.js';
import { small } from './boats.small.js';
import { dock_props } from './boats.dock.js';
import { harbour_props } from './boats.harbour.js';
export const props = { ...ships, ...small, ...dock_props, ...harbour_props };
