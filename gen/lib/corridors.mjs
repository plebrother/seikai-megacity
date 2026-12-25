// Plan view alignments shared by several stages. Pure function of the master plan.
import { catmull, resample } from '../../core/geo.js';
import * as P from '../../plan/masterplan.js';
/** Centre lines of the expressways: [{ id, zh, closed, elevated, lanes, tunnelWest, pts:[[x,z]..] about 40 m apart }]. Closed lines repeat the first point. */
export function expresswayLines(step = 40) {
  return P.EXPRESSWAYS.map((x) => {
    let c = catmull(x.pts, step, x.closed);
    if (x.closed) c.push(c[0].slice());
    return { ...x, pts: resample(c, step) };
  });
}
/** Rail alignments through the station list, same idea: [{ id, zh, kind, closed, tracks, color, stations, pts }] */
export function railLines(step = 25) {
  return P.RAIL.map((r) => {
    const c = r.stations.map((s) => [s[1] * 1000, s[2] * 1000]);
    let l = catmull(c, step * 1.6, r.closed);
    if (r.closed) l.push(l[0].slice());
    return { ...r, pts: resample(l, step) };
  });
}
export { obstacles, inBox } from './obstacles.mjs';
