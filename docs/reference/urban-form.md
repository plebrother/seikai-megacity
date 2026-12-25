# Urban form: how the numbers should shape the generator

Values, ranges and sources: `urban-form.json` (`values.<key>.min/typical/max`; keys end with the zone name, e.g. `lot_area_res_low_m2`). Main source:
the Tokyo Fire Department survey of 1.77 million buildings in the 23 wards (floors, coverage, counts per ward), checked against the Tokyo land use survey
(mean floors 2.58 and 2.6) and Setagaya (179,907 and 180,022 buildings). London and Hong Kong from their own studies. Rows for poor, port, waterfront, resort, heritage, tech, farm are estimates.

## The numbers that matter (typical district means)
| zone | block, clear of streets (m) | lot (m) | lot area (m2) | coverage % | floor area % | mean floors | buildings per km2 | people per km2 |
|---|---|---|---|---|---|---|---|---|
| CBD | 110 x 85 | 30 x 33, up to a whole block | 1000 | 70 | 900 | 10 | 550 | 3,000 |
| COMMERCIAL | 60 x 35 | 9.5 x 19 | 180 | 78 | 550 | 5.5 | 2,800 | 14,000 |
| MIXED | 75 x 38 | 10 x 17 | 170 | 60 | 260 | 3.4 | 3,300 | 20,000 |
| RES_HIGH | 160 x 110 | 90 x 65 | 6000 | 28 | 500 | 20 | 90 | 35,000 |
| RES_MID | 75 x 38 | 11 x 15 | 165 | 52 | 160 | 2.8 | 3,500 | 18,500 |
| RES_LOW | 75 x 32 | 10 x 14.5 | 145 | 45 | 95 | 2.15 | 3,700 | 15,000 |
| SUBURB | 100 x 33 | 12.5 x 16 | 200 | 38 | 75 | 2.05 | 2,200 | 7,500 |
| OLDTOWN | 65 x 32 | 7 x 14.5 | 110 | 65 | 160 | 2.35 | 4,700 | 22,000 |
| DANCHI | 200 x 130 | slab 55 x 10, 25 to 30 apart | 1800 per slab | 18 | 90 | 5.5 | 300 | 15,000 |
| VERTICAL | 65 x 40 | 4.6 x 15 old, 25 x 25 merged | 300 | 80 | 750 | 10 | 1,600 | 90,000 |
| INDUSTRIAL | 250 x 150 | 35 x 43, works 200 x 200 | 1500 | 48 | 95 | 1.9 | 400 | 1,500 |

**Floors of all buildings by count (23 wards):** 1 floor 8.5 %, 2 floors 57.2, 3 floors 24.5, 4 to 5 floors 5.8, 6 to 9 floors 2.8, 10 to 14 floors 1.07, 15 and more 0.15.
That is 1,072 buildings of 20 floors and more, 398 of 30, 139 of 40, 36 of 50. **Whole city:** 2,810 buildings per km2 in Tokyo, 2,290 in London, 1,580 in Mong Kok.
**Land, Tokyo wards:** building land 59 %, roads 16.6 %, parks 6.7 %, farmland 0.8 %, empty lots 2.1 %; about 31 % of all land is under a roof, in London 14 %.

## Rules for the generator
1. **Draw floors from a distribution, not from a range.** Shares per zone are in `floor_share_<zone>_*` (RES_LOW: 8 / 70 / 21 / 1 % for 1 / 2 / 3 / 4 to 5 floors).
   They add up to the real city. The two-storey house is the default building of the city; one-storey houses are old or small.
2. **Lot first, height second.** Height follows from lot size, zone floor area and street width: floors = floor area / coverage. On roads under 12 m the floor area is capped at
   40 % (homes) or 60 % (others) per metre of width: a 4 m lane allows 160 %, that is three floors; it can never carry a tower. Towers need lots of 1000 m2 and more on wide roads.
3. **Cut the envelope with planes; this is what makes Tokyo look like Tokyo.** Road plane: from the far edge of the street, 1.25 (homes) or 1.5 (others) times the distance, up to 20 to 30 m
   (homes) or 50 m. On a 6 m street the wall may be 7.5 m high at the boundary; every metre of setback adds 2.5 m. North plane: 5 m (low-rise) or 10 m at the north boundary, then 1.25.
   Low-rise zones stop at 10 m. Result: terraces and sloped top floors on the street side and on the **north** side, balconies on the south side.
4. **Shadow rule**: in residential zones buildings over 10 m keep 3 to 5 hours of winter sun at 5 m beyond the lot. Slabs run east to west or are slim; commercial zones have no such rule and no stepping to the north.
5. **Heights gather at legal steps**: 10 m houses, 31 m old office cornice (still the podium line of new towers), 45 m (14 floors: more buildings than with 13), 60 m, 100 m. Ginza stops at 56 m.
6. **Tall edge, low interior.** Along avenues one row of lots (25 m deep) has 5 to 14 floors, directly behind it stand two-storey houses. This contrast is stronger than any gradient from the centre.
7. **Stations** (own proposal, no measured curve found): local stations: mean 4.5 floors up to 150 m away, 3 floors from 150 to 400 m, base level beyond 800 m; hubs: 9 floors up to 300 m, 5.5 floors from 300 to 800 m.
8. **Blocks differ by age.** Kanda, measured: length 30 to 89 m, depth 17 to 45 m, median 1,000 m2; Marunouchi 103 x 87 m; Otemachi 177 x 88 m; Kasumigaseki 178 x 149 m. Depth is two lot rows (30 to 36 m).
   Blocks deeper than 45 m in housing need a lane, a dead end or flag lots with a 2 to 3 m strip. City mean 0.4 ha net. London blocks are 60 to 90 m deep with gardens inside.
9. **Streets are narrow**: ward roads have a mean width of 6.6 m; 65 % of their length has a carriageway under 5.5 m or below standard. Street lights every 24 m.
10. **Gaps**: houses 0.5 to 2 m apart, shops 0.1 to 0.8 m, never 0 and never one common wall plane (flicker). Danchi slabs stand 1.8 times their height apart, all with the same bearing, long side facing south.
11. **Green and voids**: 10 parks per km2, most of 300 to 2500 m2, a district park of 5 to 50 ha every 2 to 3 km. 2 % of the lots empty, mostly coin parking with 3 to 12 cars. Street trees 1,000 per km2 only on
    avenues; London 5,400 trees per km2, most in gardens.
12. **London quarters**: terraces of 5.5 x 27 m lots, 3 to 4 floors, one design per row of 40 to 200 m, back walls about 21 m apart, a 56 m2 front garden, 150 m2 at the back; squares of 110 x 60 m. Semi-detached 8 x 30 m.
13. **Hong Kong quarters**: 4.6 m shop fronts, 6 to 15 floors, 65 % of buildings older than 50 years, streets over 40 % of the land, slim towers on merged lots; right behind them empty green hills.

## Mistakes that make generated cities look fake
- Floors spread evenly between a minimum and a maximum; too many towers, too few two-storey houses, or a sea of one-storey boxes.
- Height falling smoothly from the centre like a cone. Real skylines are flat with sharp clusters at hubs and walls along avenues.
- Towers without podium, forecourt or wide road; tall buildings in lanes; one tower per lot everywhere.
- Every lot the same width, every lot filled, no corner lots, no flag lots, no parking gaps, no building twice as wide as its neighbours.
- Large blocks with an empty middle in Tokyo quarters, or tiny blocks in the port and on campuses.
- Whole districts of one type: real danchi, slums and campuses are islands of 5 to 60 ha inside ordinary housing.
- No parks, schools, temples and cemeteries inside housing; trees along every lane.

Not confirmed: campus and port densities, height curve around stations, house gaps, storey heights (only The Tokyo Towers, 3.3 m), London lot sizes, share of flag lots. These carry `low` or `medium`.
