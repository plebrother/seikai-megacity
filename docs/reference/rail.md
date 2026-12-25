# Railways: how the numbers should shape the generator

Values, ranges and sources: `rail.json` (`values.<key>.min/typical/max`). Heights are measured from the rail top. Main source: the
Japanese technical standards for railways; line facts of Tokyo, London and Hong Kong for spacing, speed and size.

## The dozen numbers that matter
| | min. radius open line (m) | radius at platforms | max. grade (permil) | platform (m) | station spacing (m) | rail height or depth |
|---|---|---|---|---|---|---|
| loop, main line | 400, sharp corner 200 to 300 | 400, better straight | 25, ramps 35 | 220 x 9 island | 1150 loop, 1500 main | +8 |
| private line | 200 | 400 | 33 | 170 to 210 | 1200 | 0 or +8 |
| high speed | 4000, near the terminal 400 to 1000 | 1000 | 15 to 25 | 410 x 11 | 6000 in town, 20000+ outside | +10 to +16 |
| metro | 160, single corners 100 | 400 (300 short cars) | 35 | 150 x 10 | 800 to 1200 | -10 old, -20 to -30 newer |
| monorail | 120 | 300 | 60 | 95 | 1000 to 1800 | beam top +10 |
| tram | 25 | straight | 60 | 30 x 2 | 300 to 500 | street level |
| mountain railway | 100 | straight | 80 | 45 to 60 | 1500 | on the slope |
| freight | 300, sidings 100 | - | 10 to 15 | 600 x 40 yard | - | 0 or +8 |

Track centres: 3.8 (conventional), 4.3 (high speed), 3.7 (monorail beams), 3.2 (tram), 5 between pairs of tracks. Double track decks:
9.8 conventional, 11.0 high speed; four tracks 19. Platforms 1.1 above the rail (high speed 1.25, tram 0.3). At platforms the grade is
at most 5 permil (3 on high speed lines). Vertical curves 3000, high speed 10000, monorail 1000.

## Building the alignment
1. **Straights, arcs and transition curves, not splines through the stations.** A spline puts its tightest bend exactly at the station.
   Reality is the opposite: platform + 50 m on a straight, the curve between the stations. Place each station as a straight of platform
   length + 100 m, choose its bearing between the bearings to the two neighbours, join the straights with fillets (radius first, then speed).
2. **Speed follows radius**: 75 km/h needs 290 m, 90 km/h 410 m, 110 km/h 615 m, 130 km/h 860 m (narrow gauge, with cant). Trains slow down in curves.
3. **Vertical profile second, with long lines**: one grade over 300 m and more, rounded with the vertical curve, level at stations. Do not copy the terrain.
   Where rail minus terrain is above 6 m build a viaduct, from 0 to 6 m an embankment or walls, below -1 m a cutting, below about -12 m a tunnel with portals.
   A change from ground to viaduct takes 8 m / 0.025 = 320 m plus rounding.
4. **Bundles**: lines that serve the same two hubs run in parallel at 3.8 m (5 m between pairs) in one corridor with one viaduct. They never weave across each other.
   Lines cross once, far from platforms, at 45 to 90 degrees, with 6.8 m from rail to road level, 7.2 m from road to rail below, 7.5 m rail over rail (8.3 m over a high speed line).
5. **Levels in a hub**: ground = road and concourse, +8 conventional lines, +16 the line that crosses them, -10 / -20 / -30 metro. Crossing metro tubes need 10 m between rail levels
   and one tunnel diameter (6.7 m) of soil below rivers and tall buildings.
6. **Structure**: ordinary viaducts are rigid frames in blocks of 24 m with columns every 6 to 10 m in two rows 5 m apart, 0.6 to 1 m thick. Over roads single girders
   of 20 to 40 m. Monorails: beams 0.85 x 1.5 m, piers every 20 to 22 m, steel girders of 30 to 60 m over junctions. Column rows avoid carriageways; shift the joint, not the road.
7. **Masts** every 50 m on straights, 30 to 40 m on curves, 2.9 m from the track centre, on viaducts above a column; portals across the bundle with more than two tracks.
   Contact wire 5.0 m above the rail. No masts on Ginza-type metro lines with third rail, none on monorails.
8. **Fences and access**: a surface line is 12 m wide between its fences (four tracks 22 m). Streets end at the fence. They cross at a level crossing (private lines, every 200 to 400 m in
   dense quarters, at least 45 degrees), a bridge or an underpass, otherwise they turn and run along the line as a narrow street.
9. **Yards** are parallel to a line and joined to it at both ends or one end by ladders of 150 to 250 m; they are level; tracks 4.2 m apart; depot at least 500 m long, container yard with platforms of 600 x 40 m.
10. **Trains**: loop 11 x 20 m every 150 s, 50 s at a platform; metro 6 to 10 cars every 135 to 180 s; high speed 16 x 25 m every 3 to 5 minutes; averages with stops 35 km/h (loop), 33 (metro), 14 (tram).

## Mistakes that make generated railways look fake
- Lines that follow every hill, or a constant height above the terrain; ramps that start at once with a kink.
- Curved platforms with straight trains, platforms shorter than the train, stations without room for stairs (island platforms under 6 m).
- Curves like streets: a 90 degree bend of a main line takes at least 600 m of space, a high speed line several kilometres.
- Two lines in one place at one height, or a line through a building, a pier in a lane, a column in the river bank path.
- A viaduct so low that a bus cannot pass (rail less than 6.2 m above the road), or a uniform 9 m deck without any ground level line: the level crossing is the Tokyo picture.
- Tracks that end in nothing: every line ends in a buffer stop with a station, a turnback track or a depot, or leaves the map in a tunnel or on open track.
- Too few stations: walking distance in the inner city is 300 to 700 m, one line has 12 to 25 stations, not 5.
- The same station box everywhere. Tokyo has side platforms on a viaduct, islands in cuttings, ground level stops with a crossing at the platform end, terminals below department stores.
- Straight lines without the short straight between two opposite curves (at least 20 to 30 m), turnouts inside curves, scissors in platforms.

Not confirmed on the web (marked `low`): metro dwell times, viaduct girder depth, mast offset and height, tram mast spacing, depot sizes, some train lengths.
