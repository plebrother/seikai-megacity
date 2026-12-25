// Landside streets of the airport island: the fixed lines of core/airport.js. Runways, taxiways, aprons and the roads behind the fence are no streets, src/layers/airfield.js draws them.
// The kernel joins the lines to the main roads, cuts them at pads and water and drops what is not connected.
import { LANDSIDE, ROADS, wv } from '../../core/airport.js';
export function generate(sb) {
  const poly = sb?.poly || sb?.pts || [],
    xs = poly.map((p) => p[0]),
    zs = poly.map((p) => p[1]),
    b = poly.length ? [Math.min(...xs) - 60, Math.min(...zs) - 60, Math.max(...xs) + 60, Math.max(...zs) + 60] : null;
  const lines = [];
  for (const [cls, pts] of LANDSIDE) {
    const p = pts.map((q) => wv(q[0], q[1]));
    if (b) {
      const X = p.map((q) => q[0]),
        Z = p.map((q) => q[1]);
      if (Math.max(...X) < b[0] || Math.min(...X) > b[2] || Math.max(...Z) < b[1] || Math.min(...Z) > b[3]) continue;
    }
    lines.push({ cls: ROADS[cls], pts: p });
  }
  return { lines, noEdge: true };
}
