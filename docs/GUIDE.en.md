# Guide

[中文](GUIDE.md)

This guide explains how the project works, how to generate the city again, where to start when you want to change something, and how to check and package it. Data formats and the contracts between the parts are in [ARCHITECTURE.md](ARCHITECTURE.md), the visual rules in [STYLE.md](STYLE.md).

## How it works

The project has two halves. The generator runs offline, works out the whole city and stores about 1 GB of data. The browser side reads this data, loads it as you move and draws it in real time.

```mermaid
flowchart LR
  plan["plan/<br>master plan"] --> gen["gen/<br>generator"]
  core["core/<br>shared code"] --> gen
  gen --> build["build/<br>intermediate results"]
  build --> data["public/data/<br>city data"]
  data --> src["src/<br>browser side"]
  core --> src
  build --> verify["verify/<br>checks"]
  data --> verify
```

**The generator** has 24 stages, each of them reads the results of the earlier ones. The order is much like the one in which real cities grow:

1. terrain, then rivers, lakes and coast
2. zoning, main roads, railways, expressways
3. a street network of its own for every district, junctions, gradients, signals
4. blocks are cut into lots, every lot gets a building
5. extras: elevated walkways, footbridges, promenades, parks, countryside, street furniture, roadworks, toll gates
6. everything is packed into tiles

**The browser side** loads tiles of 500 m at three levels of detail and draws a simplified city beyond them. The data holds no building models, only the size, storeys, type and random seed of every lot. The code in `src/buildings/` builds the models on the spot in background threads of the browser. That is why 2.73 million buildings fit into 1 GB.

## Run from source

You need Node.js 22 or newer, Chrome or Edge, and a dedicated graphics card.

```
npm ci
npm start
```

The city data has to be there first, see "Run from source" in the README. Useful parameters of the address:

| Parameter | Effect |
|---|---|
| `?view=x,y,z,yaw,pitch,fov` | start at this place. Metres, x east, z south, y up; yaw 0 looks north, 90 east; a negative pitch looks down |
| `?data=dev/<name>` | use the data in `public/dev/<name>`, for example a single district |
| `?layers=roads,terrain` | draw only these layers |

`lab.html` is the show room for a family of buildings, props or a landmark. It needs no city data:

```
http://127.0.0.1:8660/lab.html?family=houses
http://127.0.0.1:8660/lab.html?props=trees
http://127.0.0.1:8660/lab.html?landmark=castle
```

## Generate the city again

```
npm run rebuild
```

- The generation takes about 20 minutes and needs 32 GB of memory or more.
- Then every tile is searched for faces that share a plane (z-fighting). Houses that have some get another variant, overlapping works are moved by a few centimetres, ground that covers a road is lowered, and the tiles are checked again. This takes about 40 minutes. For a quick look leave it out with `node tools/rebuild.mjs --clean 0`.
- The new city is made in folders of its own and replaces the present one only when everything went well. `node tools/rebuild.mjs --undo 1` brings the former city back.

A single district takes about 20 seconds, which is the right way to try things out. It builds on a complete city, so `build/` must hold the results of one full run:

```
node tools/district.mjs
node tools/district.mjs test --d 15
```

Without arguments it lists the numbers of all districts. Then open `http://127.0.0.1:8660/?data=dev/test`.

## Where to change what

| What | Where |
|---|---|
| place and character of districts, landmarks, railways, expressways, rivers | `plan/` |
| a street pattern | `gen/streets/<pattern>.mjs` |
| lot sizes, which building goes on which lot | `gen/lib/lot-table.mjs`, `gen/lib/parcel-kernel.mjs`, `src/buildings/select.js` |
| buildings | `src/buildings/<family>.js`, section 5 of ARCHITECTURE.md explains how to write one |
| landmarks | `src/landmarks/<name>.js` |
| street lamps, trees, vehicles and other small things | `src/props/` |
| how roads, railways, parks and other static things are drawn | `src/layers/` |
| traffic, trains, pedestrians, ships, aircraft, weather, sound | `src/systems/` |
| light, outlines, materials | `src/materials/` |
| interface | `src/ui/` |

A change in `src/` shows after a reload of the page. Only changes in `plan/` and `gen/` need a new city.

One rule matters most: two faces must never overlap in the same plane, or the picture flickers. Section 2 of ARCHITECTURE.md says how to avoid it.

## Checks

| Command | What it checks |
|---|---|
| `node verify/module.mjs --family houses` | one family of buildings: z-fighting, number of triangles, nothing outside the lot |
| `node verify/tiles.mjs --data public/data --n 20` | 20 tiles: flicker between layers, ground above roads |
| `node verify/tiles-all.mjs --data public/data --out build/lint --lods 0,1,2 --threads 24` | all tiles, about 25 minutes |
| `node tools/zfight.mjs --views all` | z-fighting in rendered pictures |
| `node tools/accept.mjs --build build --data public/data` | the whole acceptance, 64 checks; `--list 1` only lists them |
| `node tools/perf.mjs` | frame times along a fixed path |
| `node tools/shot.mjs index.html shots/a.png --cam "x,y,z,yaw,pitch"` | a screenshot |

Checks that read `build/` need a city that you generated yourself: the release package has no intermediate results. Tools that open the page use the Chrome or Edge installed on the computer; so far they have only been used on Windows.

Prettier formats the code, the settings are in `.prettierrc.json`.

## Package

```
node tools/release.mjs --name SEIKAI-1.0-windows
```

This writes a folder and a zip file into `release/` with the city data, the browser side and the Node.js program. Whoever unpacks it only has to double-click.

## The promo film

The camera path, the recording, the music and the ambience of the promo film are code as well, see [promo/README.md](../promo/README.md).
