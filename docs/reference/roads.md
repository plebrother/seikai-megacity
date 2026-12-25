# Roads: how the numbers should shape the generator

Values, ranges and sources: `roads.json` (`values.<key>.min/typical/max`). Main sources: the Japanese Road Structure Ordinance, the Hong Kong
Transport Planning and Design Manual 2026, UK DMRB CD 109 and CD 122, road statistics of Tokyo wards, Boeing's street network study.

## Design speed decides the geometry
| km/h | radius (special case) m | sight m | max. grade (exception) % | crest / sag radius m | easing curve m | use |
|---|---|---|---|---|---|---|
| 80 | 280 (230) | 110 | 4 (7) | 3000 / 2000 | 70 | bay line, outer ring, motorways |
| 60 | 150 (120) | 75 | 5 (7 to 8) | 1400 / 1000 | 50 | inner expressways, trunk roads |
| 50 | 100 (80) | 55 | 6 (8 to 9) | 800 / 700 | 40 | boulevard, avenue |
| 40 | 60 (50) | 40 | 7 (9 to 10) | 450 / 450 | 35 | collector, ramps, mountain road |
| 30 | 30 | 30 | 8 (10 to 11) | 250 / 250 | 25 | street |
| 20 | 15 | 20 | 9 (11 to 12) | 100 / 100 | 20 | lane, hairpin |

Check for every class: `v*v / (127*r)` stays below 0.26. In `core/constants.js` EXPRESSWAY, TRUNK, BOULEVARD and SERVICE pass; RAMP, AVENUE, COLLECTOR, STREET, LANE, ALLEY, MOUNTAIN, INDUSTRIAL do not.

## Cross-sections (whole width between the lot lines)
- Trunk 30 to 40 m, avenue 18 to 25, collector 11 to 14, local street 5 to 8, lane 4 to 5.5, old alley 2.7 to 4.
- **Most local streets have no raised sidewalk.** Ward roads average 5.2 m (Suginami) to 7.2 m (Edogawa) over everything. A painted edge line on a 5 to 6 m
  street is the normal case; a 9.5 m street with two sidewalks is the exception: near stations, schools, on bus routes.
- A sidewalk is 2 m clear, 3.5 m where busy, plus 1.5 m for trees. A 3.5 m sidewalk with trees leaves 2 m to walk.
- Clearance below bridges 5.2 m above the road, 5.6 m above trams. With the girder that is 7 to 8 m from road surface to road surface.
- A pier stands at least 0.5 m behind the kerb, in the median or the sidewalk, never in a lane or in the sight line at a stop line.

## Network shape
1. **Density**: 23 km/km2 in low-rise quarters (18 to 30), 18 in the centre, about 9 in industry. The densest Tokyo ward has 25.7. A closed grid of blocks L x D has
   `1000/L + 1000/D` km/km2: 76 x 38 m gives 39, far too much; 110 x 62 m gives 25.
2. **Roads cover** 13 to 23 % of low-rise quarters and 20 to 32 % of the centre. More means too many streets or too wide ones.
3. **Dead ends are 12 % of the network nodes in Tokyo and 25 % in London.** They come for free from deeper blocks: a block 60 to 70 m deep needs a cul-de-sac of
   20 to 35 m or an L-shaped alley to reach the inner lots. This gives the right density and the right look in one step.
4. **Three-way junctions dominate**: four-way share 19 % in Tokyo, 29 % in Osaka, 7 % in London, 57 % only in Manhattan. Shift the cross streets of neighbouring
   blocks by 8 to 25 m. Keep true crossings for the main roads and for planned grids (`grid_cbd`, `grid_shitamachi`).
5. **Lengths**: local roads 85 to 93 % of the length and about 74 % of the area, trunk and avenue 6 to 12 % and 15 to 30 %, expressway 1 to 3 % and 3 to 8 %.
6. **Median segment** 50 m in Tokyo, 63 in Osaka, 70 in London. In housing quarters 30 % of the length is narrower than 4 m, more than half in the oldest quarters.
7. **Character per quarter**: Tokyo organic = many T junctions, slight bends (circuity 1.05). London = longer segments, 25 % dead ends, almost no crossings, crescents.
   Hong Kong hillside = along the contour, circuity 1.14, stairs across it. Manhattan-like = only where a plan says so.

## Junctions
- Main roads meet at 60 to 120 degrees. A flatter line bends in its last 30 to 40 m so that it arrives nearly square.
- Kerb radius 3 to 6 m on local streets, 8 to 12 m on main roads. `KERB_R` in `core/junction.js` fits.
- Junctions where a car can turn right: every 300 m on trunk roads, 200 m on avenues. Side streets in between join left in, left out, with a closed median and no signal.
- Signals at least 150 m apart. Closer pairs are one junction with one controller. About 12 per km2 in town.
- A right-turn lane is 3 m wide and 50 m long (25 to 80) and needs a median or a widened road. Crosswalks are 4 m wide, 3 m on small streets, 6 to 9 m at stations.

## Expressways
- Lanes 3.5 m at 80 km/h, 3.25 at 60. Shoulder 1.25 left, 0.75 right. Two viaducts for two lanes each are 9.0 to 9.5 m wide, for three lanes 12.5 to 13.
- **Inner routes follow canals, rivers and avenues**, with straights and arcs of 100 to 300 m. Smooth curves of 1 km and more belong to the bay and the suburbs.
- Deck 11 m above the street, 7.5 at least, over another viaduct 18 to 20. Spans 25 to 45 m, 60 and more over junctions. Single columns in the median of the street
  below (80 % on the Kobe Route), portal frames only where the street has no median.
- Ramps: inside the C2 ring one place with an on or off ramp every 0.9 to 1.7 km, outside every 2.5 km. Ramp 40 km/h, radius 50 m (35 at least), 6 to 7 %
  (8 at most), 6 m between barriers. From an 11 m deck to the street 220 m (170 to 300) plus the merge lane.
- Merge: taper 75 m, nose 40 to 50 m, parallel lane 100 to 160 m. Diverge: taper 75 to 90 m, lane 100 m. Everything on the left. The last ramp end lies 100 m or more
  before a signal, on the main road, never in a housing lane.
- Junction types: Y or T with direct ramps where a radial ends on a ring; a stack of 3 levels (4 with the street) or a turbine where both go on; a spiral where a deep
  tunnel meets a viaduct (Ohashi: oval 175 x 130 m, 400 m per turn, 7 %). No full cloverleaf in the city.

## Slopes, tunnels, underpasses
- A road has its own profile: long constant grades with vertical curves, cut and fill follow. It does not copy the height map.
- Mountain road: 5 to 7 % on average, 3 hairpins per km, 15 m centre radius, lane widened by 1 to 2 m and grade below 5 % in the bend.
- Steep streets of 14 to 20 % exist (Old Peak Road averages 16.5 %), but as single short streets. Above that: stairs.
- Tunnel when the cutting would be deeper than about 15 m. Main line grade in tunnels up to 4 %. Real length up to 18 km.
- Underpass at a rail line or a trunk junction: 5 to 8 % on both sides, 200 to 400 m in all, walls 0 to 7 m deep, side roads beside the walls keep the lots accessible.

## Mistakes that make generated cities look fake
- One mesh of equal small blocks everywhere, crossings where real cities have T junctions, no dead ends at all.
- Every street with two sidewalks and a centre line. Real back streets are narrow, shared and full of poles.
- Expressways as smooth ovals that ignore the streets below, without ramps, with piers in the lanes.
- Two expressways side by side for kilometres, or rings that miss each other by a few hundred metres without a link.
- A viaduct that climbs a mountain at the slope of the mountain instead of going through it.
- Kinks: polyline corners without arcs, steps of several metres on stubs of 1 m, ramps without vertical curves.
- Signals at every corner. Main roads that end in a housing lane. Trunk roads of the same width from end to end.
