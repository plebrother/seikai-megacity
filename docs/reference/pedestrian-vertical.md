# Walkways, hillside city and crossings: how the numbers should shape the generator

Values, ranges, confidence and sources: `pedestrian-vertical.json` (`values.<key>.min/typical/max`). Main sources: the Hong Kong
transport and lighting manuals, the Japanese standard for pedestrian bridges, the operators' data on the Central to Mid-Levels escalator.
Metres unless stated. "Low" marks numbers that no readable source confirmed; rules without a number are practice, not quotations.

## The numbers that matter
| subject | build with | accepted range |
|---|---|---|
| clear height over a road / tram track / footway | 5.2 / 5.8 / 3.5 | 4.5 to 5.5 / from 5.6 / from 2.5 |
| walking surface above the road | 6.3 (over tram 6.8 to 7.2) | 5.2 to 7.5 |
| headroom on covered bridges and in passages | 2.6 | 2.3 (shorter than 23 m) to 3.5 |
| footbridge width: Japanese roadside / Hong Kong / main link | 1.5 / 4 / 5 (low) | 1.5 to 8 |
| footbridge span | 30 | 15 to 60 |
| stair: riser, going, risers per flight, landing | 0.15, 0.29, 12, 1.5 | 0.13 to 0.18, 0.20 to 0.35, up to 20, 1.0 to 2.0 |
| slope of a stair with landings | 0.40 | up to 0.55 |
| ramp | 1:12, 2.2 wide, landing every 10 m of run | up to 0.12 |
| hillside escalator | 800 long, 135 up, 21 units, 1.0 wide, 30 degrees | |
| underground mall: passage, ceiling, stairs to the street | 6, 3.0, every 60 | 5.2 to 20, 2.5 to 3.5, 30 to 95 |
| podium height, tower gap, tower storey | 15, 15, 3.15 | 4 to 20, 7.5 to 30, 2.7 to 3.5 |
| shophouse (tong lau): front, depth, storeys | 4.5, 11, 4 | 3.7 to 5, 9 to 18, 2 to 9 |
| footway: ordinary / busy / commercial with all zones | 2.0 / 3.5 / 7 | 1.5 to 9 |
| crossing width; scramble diagonal (low) | 4; 36 | 2.5 to 9; 25 to 40 |
| signals: cycle, walking speed | 100 s, 1.0 m/s | 60 to 150 s, 0.9 to 1.2 m/s |
| spacing: utility poles, avenue lamps, street trees, bins, bus stops | 30, 35, 8, 150, 400 | 25-40, 25-51, 5-12, 100-250, 300-600 |

## Walkway networks
1. **A network connects buildings, not kerbs.** Central links 21 buildings. Start from stations, malls and office podiums, join
   neighbours across the street, then drop stairs to the street at the ends and next to bus and tram stops. Every podium in the network gets a door at deck level.
   The total length is not reliably known (1 to 5 km, low), so validate connected buildings and dead ends, not kilometres.
2. **One datum per block.** The deck is about 6.3 above the road and level across several buildings. On a sloping street it stays level while the street falls away; when
   the clearance grows too large, put a short stair, escalator or ramp inside a building. Do not make the deck follow the road.
3. **Measure clear height from the highest road point below the soffit**, crossfall and grade included. Do not go above 5.5 without a tram or railway: every extra metre costs 2.5 m of stair.
4. **Landing pieces are big.** A straight stair for 6 m of height takes about 15 m; a ramp takes about 82 m and is always folded or wound around a pier. New Hong Kong bridges get
   lifts, old Japanese ones have only stairs along the kerb. Keep 1.5 m of footway (3 in Hong Kong) beside the stair foot. Where there is no room, land inside a building.
5. **Columns** stand in the furniture zone or the median, 0.5 from the kerb, never on a crossing, in front of a door or in a tram reserve. A 24 m carriageway is one span.
6. **Station decks** (Japan) are plazas over the bus terminal: 1100 to 14000 m2, branches 3 to 10 wide, several stairs, planting, benches. Let the deck meet the ticket hall floor level.
7. **Underground malls** follow the street grid above. What matters for the model is what shows at the surface: covered stair entrances about every 60 m, vents, a few light wells.

## Hillside city
8. **Four bands**: reclaimed shore, nearly flat, wide streets, offices and tram; the old shore road with shophouses; the slope with contour streets and stairs; the towers and villas above.
   Contour streets run level, 40 to 60 m apart (the escalator crosses 13 to 16 streets in 800 m). Lanes across the contours become stairs once the slope passes about 0.12.
9. **A ladder street is not one long stair.** It is a series of flights with a level crossing at every contour street, so the whole street averages only 0.1 to 0.2 (low), a single flight 0.5.
   Shops and doors open on the landings; width 2 to 8 (low); a middle handrail from 3 to 4 m of width.
10. **The escalator is a chain** of about 21 units at 30 to 60 m, one lane, roofed, with a stair beside it all the way and an exit at every street it crosses. It needs a mean slope of
    0.15 to 0.20 over 800 m and runs one way: down in the morning, up from 10 h to midnight.
11. **Every terrace has a wall.** Masonry 2.5 to 6 high, stepped along sloping streets, some with banyans growing out of the face; higher ones in ribbed concrete with drain holes.
    The wall stands on the lot line and replaces any steep bank between building and street.
12. **Podium and tower are two shapes.** The podium fills the lot and its shop front follows the street line; the tower covers 20 to 48 percent, stands back from the podium edge and leaves 15 m to the next tower.
    Walls longer than 60 m need a gap. The podium roof is a garden, a pool or plant rooms.
13. **Shophouses set the rhythm**: 4.5 m bays, 11 deep, a lane of 1.8 behind. Merge two to five bays for the later 6 to 9 storey blocks. In Wan Chai streets are 10 (side), 15 to 30 and 25 m
    from wall to wall, buildings 40 to 120 m high. The canyon, height two to three times the width and more, makes the look.

## Streets, crossings, signals
14. **Footways are three strips**: furniture 2, free walking 3.0 to 4.5, frontage 0.5. Everything that stands belongs to the first. On a narrow footway drop trees and shelters first and put the lamps at the back.
15. **Crossing width follows the flow**: 4 m for 2400 to 4800 people an hour, 9 m for about twice that. Dropped kerbs and tactile paving cover the full width. No second crossing or bridge within 15 m.
16. **The green must fit the road**: at least 5 s steady plus length / 1.2 (Japan 1.0) flashing. A 24 m road needs 25 s, or a refuge of at least 1.5 m and two halves.
17. **Scramble**: all cars stand, 37 to 55 s for people in all directions (low), cycle about 120 s, diagonals marked. Size the time for the diagonal, not for the straight crossing.
18. **Order along a kerb**: junction; 10 m free of trees with signal and sign posts; then trees with lamps in the gaps, 5 to 10 m from the trunks; bus stops with 5 m free of trees before them.
    Lamps: one side up to a road width of one mounting height, staggered up to 1.5, opposite above that. Poles with wires only in low residential quarters, not in the CBD or on avenues.

## Mistakes that make generated cities look fake
- Footbridges with 8 to 10 m of air below them; a deck that ends in mid-air or in a wall without a door; a stair that lands on the carriageway.
- Stairs at one even slope of 0.6 for 50 m without a landing; ramps as steep as stairs; steps of 0.25.
- The same bridge at every junction. Real ones cluster at stations and wide roads, and most junctions have none.
- Towers that meet the street without a podium; podiums that all have the same height and an empty roof.
- Buildings on a tilted ground plane instead of terraces with walls; streets draped over the terrain straight up the hill.
- Shophouses with 8 to 12 m bays. The narrow bay is the character of the type.
- Trees, lamps, poles and bins each at a constant step from the edge start, so that they collide or fall in line. Keep one ordered kerb list per street side.
- Public bins every 50 m in a Japanese quarter. There are almost none; vending machines stand there instead.
- People still in the road when the cars start, because the walk time does not know the road width.
