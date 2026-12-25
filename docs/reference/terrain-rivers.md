# Landforms and rivers: how the numbers should shape the generator

Numbers, units and sources are in `terrain-rivers.json` (names in backticks below are its keys). Heights are metres above mean
sea level, which is y = 0 in the game. Tokyo river documents use A.P.; subtract 1.13 m. Values marked `confidence: low` are
estimates: use them as a hint, never as a failing check. `medium` means a single weak source or one seen only as a search extract.

## 1. Relief: a city of flat steps, not of soft hills
Tokyo is made of three almost flat floors with short steep edges between them.
- **Terrace**: 17 m at its eastern rim, 30 to 40 m in the western centre, 55 m 10 km further west, 84 m at 25 km, 198 m at the fan head
  below the mountains. The surface falls only 1.4 to 2 m per km, then 6.6 on the fan. It carries the high ground of the city.
- **Edge**: the drop to the lowland is 10 to 20 m (Ueno 13.6) and happens within some 20 to 60 m in plan. The scarps run as continuous
  lines for 25 to 40 km, up to 20 m high, and fade out slowly at their ends.
- **Valleys**: narrow flat-floored branches cut 5 to 24 m into the terrace. From plateau to valley floor is only 600 to 700 m (Shibuya
  16 m deep, Nezu 11 m). The heads are rounded hollows with springs and ponds.
- **Lowland**: -2 to +4 m, no visible relief. Only old river banks and beach ridges stand 0.5 to 2 m higher; the oldest streets and
  shrines sit there. About 124 km2 of real Tokyo lies below high tide, behind walls.
- **Reclaimed land**: level, 2.5 to 5.5 m, usually higher than the old lowland behind it.

Build it in this order: smooth fan surface, stepped terrace levels, valley network cut by a drainage simulation, lowland and natural
levees, reclaimed plates, then roads and lots. **A weighted average of control heights plus noise cannot make a scarp.** Give each
terrace a boundary line, choose the level by the side of the line and blend across 20 to 60 m (2 to 6 cells of the 10 m grid).

**Mountains**: slopes of one range share one angle. In the Japan Alps the most common slope is about 35 deg at every altitude; above 40 is
rock and rare. Ridges are sharp, valleys V-shaped, side valleys arrive every few hundred metres. Use drainage erosion with a slope limit,
not noise with height. The front of the range rises about 400 m in 2.5 km. In Hong Kong 75 % of the land is steeper than 15 deg and 30 %
steeper than 30; the inhabited slope below the Peak climbs 135 m in 800 m (17 %).

## 2. Rivers
**Long profile.** Concave, never uphill, steps only at weirs and dams. By reach: mountain 1/10 to 1/400, fan 1/200 to 1/400, middle 1/400 to
1/2000, tidal 1/2000 to 1/17000. The last 13 to 35 km are tidal: there the water surface is sea level. Where a tributary joins, both waters have
the same level. Canals are level; a different level needs a lock or a gate.

**Plan.** Wavelength 10 to 14 full-bank widths, bend radius 2 to 3 (regulated rivers up to 10). A 100 m river bends about every 550 m, one wave
per 1100 m, and wanders in a belt several widths wide. City rivers were straightened: sinuosity 1.05 to 1.2 for big dug or walled reaches, up to 1.6
for old ones, 1.5 and more in open country, with cut-off loops left as ponds, curved streets or strip parks. Tributaries meet at 40 to 90 deg
(mean 72) pointing downstream. Width grows with the square root of discharge: after two equal rivers join the new one is 1.4 times as wide, not 2.

**Four cross sections** (left to right, water in the middle):

| type | use | section |
|---|---|---|
| A levee river | Azuma, Sumikawa above the centre | levee crown 5 to 7 m wide, slopes 1:2 to 1:3, 5 to 10 m above the land; grass high-water bed 50 to 200 m on one or both sides with sports grounds and reeds; low-water channel 110 to 200 m. Levee to levee 330 m inland, 450 to 580 m near the sea |
| B walled river | Sumikawa in the centre | water 90 to 250 m, bed 4 to 7 m below sea level, terrace 8 m wide at +1.4, wall or super levee up to +6, path 5 m on top |
| C small urban river | Tsurukawa, side streams | vertical concrete trench 11 to 15.5 m wide and 4 to 7 m deep with 0.1 to 0.6 m of water, railing, 3 to 4 m path each side, corridor 19 to 23.5 m |
| D canal | lowland | 18 to 60 m, 1 to 3 m deep, wall 1 to 3 m above the water, gates and pumps at the ends |

Super levee: 30 times as wide as high (200 to 300 m), so buildings stand on it and it looks like a gentle rise. Put a few of them next to towers.
Freeboard and crown width by design flood: `levee_freeboard_q*`, `levee_crown_width_q*`; for the two big rivers take 2000 to 5000 m3/s: 1.2 m and 5 m.

**Bridges.** Road crossings every 0.6 to 1.3 km on the walled river, all crossings together every 0.65 km; every 1.2 km on a big levee river; every 100 to
300 m on small rivers. Decks 17 to 32 m wide. Type follows span: slab to 25 m, plate girder 30 to 60, box girder 40 to 150, truss 55 to 120, tied arch 60 to 150,
Nielsen arch 100 to 200, cable-stayed from 130, suspension from 150. Neighbouring bridges on a famous river differ in type on purpose. Piers in the
water stand at least 20 + 0.005 Q apart (35 m for 3000 m3/s, never needed above 50) and in line with the flow. On type A the underside clears the design flood by the
freeboard, so the road climbs on a ramp to the levee crown; it never dives through the levee.

## 3. Coast, dams
- Tide +0.97 to -1.08 m around y = 0. The sea is drawn at 0, so walls, piles and rocks need a dark wet band up to +1 and must reach down to at least -2.
- Quay for large ships +2 to +3, small ships and promenades +1.5 to +2.5. The flood wall (+3.5 to +6.9) stands behind the quay with gates in it.
- Beach: 1:6 to 1:12 at the water line on natural beaches, 1:20 to 1:50 on artificial ones, about 1:100 below low water. No step at the shore line.
- Gravity dam: downstream face 0.78:1, upstream nearly vertical, base 0.85 of the height, crest road 5.5 m, crest at least 2 m (usually 5) above
  normal level, about four gates of 10 m in the middle, stilling basin, valley walls that meet the crest. The river continues at the foot of the dam.

## 4. Building on slopes
Up to 15 deg ordinary lots, 10 to 30 deg only on terraces with walls, above 30 deg forest. Block walls lean back and end at 5 m (3 m when steeper than 70 deg); concrete
walls may be vertical, 10 m at most. Steps between neighbouring lots are 0.5 to 3 m. Slope streets rise 2 to 22 m over 70 to 430 m, mostly 3 to 7 %, the steepest 22 %.
Above that use stairs: riser 0.15, tread 0.32, landing after 3 m of height at most, width 1.5 to 6 m, handrail, drain at the side; mean gradient 25 to 50 %.

## 5. What makes generated cities look fake
1. Soft rolling ground everywhere, no scarps. Terraces and lowland then look the same and slopes have no reason.
2. Rivers as smooth ribbons with one long curve per 10 km, or with noise wiggles that ignore the width.
3. One river profile for all sizes: no levee, no high-water bed, water flush with the lawn.
4. Water that flows uphill, tributaries that hang above or below the main river or end short of it.
5. Roads and houses at river level right beside a big river. In reality the levee hides the water from the street.
6. Bridges that are flat, equal, evenly spaced, or have a pier every 10 m.
7. Mountains with 60 deg slopes and rounded valleys, or single cones without ridges and side valleys.
8. Lowland that slopes to the sea. It is flat; the edge is a wall.
9. Vertical 15 m retaining walls behind houses, streets of 30 %, stairs without landings.

## 6. Suggested checks for validators
River level never rises downstream; |tributary level - main level| < 0.05 m at the join; end point inside the main channel. Sinuosity > 1.05 and at
least one bend per 15 widths outside dug reaches. Terraces: 3 to 15 % of the area steeper than 8 deg, relief in 500 m cells 10 to 25 m. Lowland: median 1 to 3 m.
Mountains: mode 30 to 38 deg, below 3 % above 45 deg. Levee crown = high water + freeboard. No urban lot on more than 30 deg of natural slope.
Bridge count per river = length / spacing, +-30 %.
