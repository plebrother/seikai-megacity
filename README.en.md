# SEIKAI 霁海都

[中文](README.md)

A 48 × 48 km anime-style megacity that runs in real time in the browser. Terrain, rivers, zoning, roads, railways and every single building, along with all textures and sounds, are made by code. No models or assets were downloaded. The same code always produces exactly the same city.

The project was made by Claude Opus 5.6 in Claude Code.

![Above the Marudai business district](docs/images/cbd_air.jpg)

| | |
|---|---|
| ![Seikai Tower at night](docs/images/tower_night.jpg) | ![Temple](docs/images/temple.jpg) |
| ![Elevated walkways above Marudai Road](docs/images/skywalks.jpg) | ![Market lane in the electronics quarter](docs/images/market.jpg) |
| ![Container port](docs/images/cranes.jpg) | ![Expressway interchange](docs/images/interchange.jpg) |
| ![Amusement park](docs/images/ferris.jpg) | ![Rice paddies](docs/images/paddies.jpg) |

## Download and play (Windows)

1. Get `SEIKAI-1.0-windows.zip` (about 500 MB) from [Releases](https://github.com/plebrother/seikai-megacity/releases/latest).
2. Unpack the whole file to your disk, about 1.2 GB.
3. Double-click `start.cmd`. Your browser opens the city. Keep the black window open: closing it stops the city.

There is nothing to install and no internet connection is needed. The first start compiles shaders and takes up to a minute longer, later starts are quick.

You need a computer with a dedicated graphics card, 16 GB of memory or more is recommended, and Chrome or Edge. If it runs slowly, set the quality at the top right to 中 (medium) or 低 (low). The package also holds `start-mac.sh` for the Mac, which has not been tried on a real one yet.

The interface is in Simplified Chinese.

## Controls

| View | | Keys | |
|---|---|---|---|
| Drag | turn around the cursor | `1` `2` `3` | day / evening / night |
| Right drag | pan | `T` | automatic tour |
| Wheel | zoom towards the cursor | `G` | walk in the streets |
| Double click | fly there | `C` | ride along with a car, again: other view |
| `W A S D` | fly, `Shift` is faster | `X` | see through the ground: metro lines and trains |
| `Q` / `E` | down / up | `Z` | zoning map |
| `R` | face north | `M` | big map, click to fly there |
| | | `/` | search for a place |
| | | `B` | weather: clear, cherry petals, overcast, rain, snow |
| | | `N` | ambient sound |
| | | `L` | names of landmarks and streets |
| | | `H` | hide the interface |

While walking: `W A S D` walk, `Shift` run, `E` get on and off vehicles and use stairs, `V` view from behind, `L` lock the mouse. `?` shows the complete help.

## What is in the city

- **Land and water**: a bay, two peninsulas, hills, and mountains in the north and west. The main river runs from a gorge past a dam and an alluvial fan through the bends of the plain to its mouth. Its level falls all the way. There are tributaries, canals, weirs and dikes.
- **98 districts with 17 street patterns**: business centre, shopping streets, old town, temple quarter, housing estates, suburban loops, shanty town, industry, port, campus, hillside homes, a Hong Kong style vertical quarter, canals, farmland and more.
- **Roads**: traffic drives on the left. Expressways have complete ramps, merges, diverges and toll gates. There are interchanges, underpasses, level crossings, footbridges and elevated walkways between buildings, hairpin bends and streets of stairs on steep slopes.
- **Railways**: 30 lines, among them a loop line, high-speed, main and private lines, freight, a mountain railway, cable cars, monorails, trams and 8 metro lines. Trains run to a timetable and stop at platforms.
- **33 landmarks**: Seikai Tower, a 634 m broadcasting tower, a castle, temples, a suspension bridge, an opera house, an amusement park, a dam, an international airport and more.
- **Things that move**: cars that obey the signals, pedestrians, trains, ships, aircraft that take off and land, a ferris wheel, weather, day and night.

## Size

| | |
|---|---|
| Area | 48 × 48 km (2,304 km²), about 1,103 km² of it urban; 98 districts, 33 landmarks |
| Buildings | 2,730,416 from 586 parametric types; 212 taller than 150 m |
| Roads | 29,173 km for cars, 1,225 km of pedestrian streets and paths, 8,808 stairs; 260,603 junctions, 7,536 of them with signals |
| Expressways and levels | 374 km of expressways (two carriageways each), 290 km of ramps, 883 km of viaducts, 976 bridges, 541 tunnels and underpasses, 204 toll gates, 530 footbridges |
| Railways | 30 lines, 661 km, 489 stops (8 metro lines with 225 km), 217 level crossings |
| Water | 4 rivers with 161 km, 29 streams with 141 km, 8 canals with 60 km, 15 lakes and reservoirs |
| Street life | 17 networks of elevated walkways, 13,745 pocket parks and greens, 873 roadworks |

Maps of the whole city with (Chinese) legends are in [docs/atlas](docs/atlas):

| Relief and water | Zoning | Roads | Railways |
|---|---|---|---|
| [![](docs/atlas/relief.jpg)](docs/atlas/relief.jpg) | [![](docs/atlas/zones.jpg)](docs/atlas/zones.jpg) | [![](docs/atlas/roads.jpg)](docs/atlas/roads.jpg) | [![](docs/atlas/rail.jpg)](docs/atlas/rail.jpg) |

## Run from source

You need Node.js 22 or newer.

```
git clone https://github.com/plebrother/seikai-megacity.git
cd seikai-megacity
npm ci
```

The repository holds the code only, not the 1 GB of city data. There are two ways to get it:

- **Take it from the release**: unpack the zip file from Releases and copy its folder `app/public` into the root of the repository.
- **Generate it**: `npm run rebuild` makes the whole city, starting with the terrain. The first part takes about 20 minutes, the check and repair of all tiles about 40 more. It needs 32 GB of memory or more.

The city in the release was made with a slightly earlier version of the generator. Terrain, zoning, main roads, railway lines and landmarks are the same as in a city generated now, but the streets differ in about 9 % of the blocks between the main roads.

Then run `npm start`. The browser opens `http://127.0.0.1:8660/`.

How to change the city, generate a single district, check and package it is described in the [guide](docs/GUIDE.en.md). Data formats and the contracts between the parts are in [ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Checks

The programs in `verify/` compare the generated city with numbers from the real world. Values and sources are in [docs/reference](docs/reference). Main results of version 1.0:

| | |
|---|---|
| Z-fighting | 0 places in all 7,235 tiles at three levels of detail; 0 in rendered pictures from 58 cameras |
| Road network | 99.985 % of the car roads can reach each other; a route was found for all 5,000 random trips |
| Signals | 7,536 junctions with signals, no conflicting greens |
| Crossings on two levels | 10,601, one of them too low |
| Rivers | 362 km of water, none runs uphill |
| Railway | 505 trains run for two hours without a conflict |
| Lots | 0 overlaps with other lots, roads, railways or rivers |

Of the 63 acceptance checks run on this version, 31 pass completely. The others still report a few single faults each.

## Known issues

The city still has plenty of faults. Some houses cannot be reached from any street, for example, and promenades break off at bridges. 26 of them are written down in [KNOWN_ISSUES.md](docs/KNOWN_ISSUES.md).

## Folders

| Folder | Content |
|---|---|
| `plan/` | the master plan: districts, landmarks, railways, expressways, water |
| `gen/` | the offline generator, 24 stages |
| `core/` | shared code: geometry, road graph, signals, train operation |
| `src/` | the browser side: rendering, buildings, landmarks, traffic, interface |
| `verify/` | checks |
| `tools/` | rebuild, screenshots, maps, packaging |
| `promo/` | the tools behind the promo film: camera path, recording, music and ambience |
| `docs/` | guide, architecture, style rules, reference data, maps |

## Licence

The code is released under the [MIT licence](LICENSE). Rendering uses [three.js](https://threejs.org/) (MIT). The release package contains the official Node.js program, its licence is in `runtime/LICENSE.txt`.

The city, its places, shops and signs are fictional.
