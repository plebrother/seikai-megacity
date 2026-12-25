// Fallback street pattern: closed blocks by recursive cutting. The table gives block length, depth and character per pattern name.
import { ROADS as R } from '../../core/constants.js';
const T = {
  // tu, tv, regular, jitter, bend
  grid_cbd: [112, 82, 1, 0, 0],
  grid_commercial: [78, 46, 1, 0.05, 0],
  organic_tokyo: [76, 38, 0.2, 0.25, 0.75],
  grid_shitamachi: [72, 34, 1, 0.06, 0.05],
  hillside_contour: [92, 44, 0, 0.2, 0.8],
  danchi_estate: [200, 135, 0.6, 0.1, 0.4],
  industrial_super: [330, 210, 1, 0.05, 0],
  port_yard: [480, 260, 1, 0, 0],
  suburb_loop: [104, 42, 0.2, 0.15, 0.8],
  radial_garden: [92, 46, 0.2, 0.1, 0.9],
  vertical_ladder: [86, 42, 1, 0.05, 0.1],
  waterfront_canal: [120, 78, 1, 0.05, 0.1],
  campus: [240, 170, 0.4, 0.15, 0.6],
  temple_town: [92, 58, 0.6, 0.15, 0.3],
  slum_maze: [50, 27, 0, 0.35, 0.5],
  farm_rural: [420, 240, 0.7, 0.15, 0.2],
  resort_loop: [240, 160, 0.3, 0.1, 0.8],
  london_crescent: [132, 62, 0.3, 0.12, 0.8],
};
export function generate(sb, kit) {
  const [tu, tv, regular, jitter, bend] = T[sb.pat] || [90, 45, 0.5, 0.1, 0.4],
    big = sb.pat === 'industrial_super' || sb.pat === 'port_yard',
    A = tu * tv;
  const cls = big ? () => R.INDUSTRIAL : (a) => (a > 26 * A ? R.COLLECTOR : a > 5 * A || tu > 100 ? R.STREET : R.LANE);
  return { lines: kit.subdivide(sb, { tu, tv, ang: sb.ang, regular, jitter, bend, cls }).lines };
}
