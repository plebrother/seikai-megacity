# Architecture

This is the detailed reference for everybody who changes the code: rules, data formats, contracts between the parts. For an overview start with the
guide ([English](GUIDE.en.md), [中文](GUIDE.md)). What the city must look like is written in [STYLE.md](STYLE.md), the numbers from the real world and their
sources are in [reference/](reference/).

霁海都 SEIKAI is a 48 x 48 km anime city. An offline deterministic Node pipeline (`gen/`) produces binary data, a Three.js r188
WebGL2 renderer (`src/`) streams it. Native ES modules, no bundler, no TypeScript, no downloaded assets:
every mesh, texture and sound is made by code.

## 1. Ground rules
1. Everything is made by code. The program needs nothing but three.js, the tools also use playwright-core and pngjs.
2. Deterministic: never `Math.random()` or `Date`. Use the `rng` you are given or `new Rng(hashN(...))` from `core/rng.js`.
3. Units: metres, y up, x east, **z south**, sea level 0. Traffic drives on the **left**. Left of heading (dx,dz) is (dz,-dx).
4. Temporary output goes to `shots/` or to `--build` / `--data` folders of your own. Git ignores all of them.
5. Look at your work: take screenshots with the tools of section 8 and judge them like an art director: silhouette, colour, density of detail, variety, realism.
6. Before you commit, run the checks of section 8 for the files you changed.
7. Code: readable, a short comment where the reason is not obvious, no dead code. Prettier keeps the form (`.prettierrc.json`).

## 2. No flicker (the hard requirement)
Z fighting is the one defect that is never acceptable. The renderer uses a reversed 32-bit float depth buffer, which leaves these rules:
1. Two surfaces that face the same way must not overlap within `LAYER.MIN_GAP` (12 mm). Put details at least 20 mm in front of the
   wall they sit on (30 to 50 mm for anything larger than 2 m, 100 mm on lod 1, 300 mm on lod 2), or cut the wall.
2. Never emit faces that are hidden inside or against another solid. `box(..., faces)` lets you leave out sides: a box standing
   on a slab has no 'y', a box attached to a wall has no back face. Back-to-back faces looking in opposite directions are fine.
3. Two solids must not share a visible plane: a balcony slab 0.1 m wider or narrower than the wall, never exactly flush.
4. Ground: all heights come from `LAYER` in `core/constants.js`. Markings never overlap each other. Road ribbons, junction polygons,
   sidewalks and lots share borders and never overlap. Terrain stays at least 0.2 m below any paved surface that covers it.
5. A place is drawn by exactly one level of detail at a time. Never leave a far version visible under a near one.
6. Fine patterns shimmer: anything in a shader that is smaller than two pixels must fade to its average (`fwidth`).
   Thin geometry (wires, railings) needs a minimum on-screen width or must disappear at lod 1.
7. No alpha-blended surfaces lying on other surfaces. Use opaque geometry, or `glow` (additive, no depth write) for light.
`verify/module.mjs`, `verify/tiles.mjs` and `tools/flicker.mjs` measure this. All must pass.

## 3. Map of the code
| path | content |
|---|---|
| `plan/masterplan.js` | the city plan, collected from `landform.js`, `water.js`, `districts.js` (districts, parks), `expressways.js`, `rail.js`, `landmarks.js` |
| `core/` | pure JS shared by node, workers and browser: `constants` (zones, road classes, LAYER, records), `rng`, `noise`, `geo` (polygons, OBB, spatial grid), `planar` (noding, faces, cleaning of line networks), `polybool` (polygon booleans and robust insets), `ribbon` (sweeps along roads), `meshbuilder`, `matids`, `graph` (RoadGraph), `junction`, `lanes`, `signals`, `heightfield`, `pack`, `farpack`, `signatlas`, `plantkit` (small garden trees, shrubs, hedges, planters for building yards), `lint` |
| `gen/` | generator stages `gen/stages/NN-name.mjs`, artifacts in `build/`, output in `public/data/` |
| `src/engine/` | app, tiles (streaming), workers, frame pipeline, shared uniforms `globals.js` |
| `src/materials/` | uber shader `city.js`, `common.glsl.js` (toon light, shadows, haze), `facades.glsl.js` (window patterns), `signs.js` |
| `src/buildings/<family>.js` | building archetypes |
| `src/landmarks/<id>.js` | one file per landmark |
| `src/props/<file>.js` | small repeated objects, drawn as instances |
| `src/layers/<layer>.js` | builds the static content of a tile in workers (roads, furniture, vegetation, rail...) |
| `src/systems/<name>.js` | main-thread systems (sky, water, traffic, UI...) |
| `verify/`, `tools/` | checks and screenshot tools |
Files listed in `FAMILIES`, `LAYER_FILES`, `PROP_FILES`, `SYSTEMS` are loaded when they exist and skipped when they do not.

## 4. MeshBuilder in short (`core/meshbuilder.js`, read it once)
`mb.use(hex, M.X, p0, p1)` sets colour and material. `box(x0,y0,z0,x1,y1,z1,'xXYzZ')`, `cbox(cx,y0,cz,w,h,d,faces)`,
`facade(x0,z0,x1,z1,y0,y1,matId,bay,floorH,hex)` (outside is on the right when walking 0 to 1 seen from above: front wall goes from
-w/2 to +w/2 at z=+d/2), `facadeBox(x0,z0,x1,z1,y0,y1,mats|{f,b,l,r},bay,floorH,hex)`, `prism(poly,y0,y1,opts)`, `poly(points,y)`,
`cyl`, `sphere`, `beam(a,b,w,h)`, `tube(points,r)`, `gable`, `hip`, `flatRoof`, `sign(kind,slot,...)`, `bladeSign`, `tri`, `quad`
(counter-clockwise from outside), `push/pop/translate/rotateX/Y/Z/scale` (positive scales only). `setSeed(n)` drives per-object
variation and lit windows.
Materials: ids < 40 take uv in metres (automatic), ids >= 40 are facade patterns with uv in (bay, floor) units: **use them through
`facade`/`facadeBox`/`prism({sideMat})`** so windows are never cut. They light up at night on their own. Windows on lod 0 may be real
geometry on the lower floors when it adds something, the pattern is enough above.

## 5. Building archetypes (`src/buildings/<family>.js`)
```js
export const family = 'houses';
export const archetypes = [{
  id: 'house_gable_a', zh: '两层山墙住宅',          // id: unique, lower case, prefix with the family
  zones: { RES_LOW: 1, SUBURB: 0.4 },                 // zone key -> relative weight (1 = common, 0.1 = rare)
  w: [8, 13], d: [10, 18],                            // lot sizes it accepts: w along the street, d depth
  floors: [1, 3], floorH: 2.9,
  int: [0.2, 0.9],                                    // accepted intensity / prosperity 0..1
  corner: 'only' | 'never' | undefined, slope: false, // slope:false = refuses strongly sloping lots
  style: 'london',                                    // optional: appears only in the character quarter of that style
  use: 'school',                                      // optional: stands only on special lots of this use, see src/buildings/uses.js
  build(b, mb, lod, rng) { ... },
  far(b, rng) { return { color, roof, fac: FAR.X, boxes: [[cx, cz, w, d, y0, y1], ...] }; },  // 1 to 3 boxes, y0 = 0 on the ground
}];
```
`b`: { w, d, h, floors, floorH, drop, front, seed, zone (key), int, flags (BFLAG) }. The record is a **lot**. Local frame: origin at the
lot centre on the lot base plane, **+z faces the street**, y up. The lot rectangle is x in [-w/2, w/2], z in [-d/2, d/2].
- Fill the whole lot: building plus yard, parking, garden, wall, service area. Stay inside it; above 3 m things may overhang by 0.6 m.
- Lots on slopes: the ground around may be up to `b.drop` lower. On lod 0 and 1 draw a foundation or retaining wall around the lot
  from y = 0 down to `-b.drop` (see `lot()` in `src/buildings/generic.js`). `b.front` (<= 0) is the street level at the front relative
  to y = 0: when it is below -0.3 provide steps or a ramp inside the lot.
- `rng` is seeded per building. Draw the same random numbers in the same order on every lod (decide first, then build), so that the
  levels match in size, colour and roof shape. `far` gets a fresh rng with the same seed: make the first draws the colour and the roof.
- lod 0 (0 to 330 m): full detail, average <= 3000 triangles for ordinary buildings, <= 12000 for skyscrapers.
  lod 1 (to 1.3 km): <= 250 (towers 700), windows by facade pattern, main roof shapes, no small parts.
  lod 2 (to 4.2 km): <= 60, boxes with facade patterns, start walls at `-b.drop`, no lot slab, no overhangs.
- Variation: size, proportion, setbacks, facade material, colours, roof type, balconies, signs, extras. Two neighbours of the same
  archetype must look different. Give each family 6 to 12 archetypes that differ in massing, not only in colour.
- Zone and intensity matter: intensity 1 is tidy, tall, glossy; 0.1 is worn, patched, low.
- Neighbours touch at the sides in dense zones: side walls get few or no windows (M.WIN_SMALL, M.PLASTER, M.BRICK).

- **Lot sizes** the parcel stage produces per zone (w x d in metres) are listed in `LOTS` in `verify/coverage.mjs`. `node verify/coverage.mjs --zone X` shows
  sizes without choice. Give your archetypes wide `w`/`d` ranges and adapt the massing to the lot instead of refusing it.
- **Special lots**: `src/buildings/uses.js` lists the uses (school, temple, cemetery, containers, tanks, car park, building site...), their lot sizes and the family that draws them. If your family is named there,
  provide archetypes with that `use` for its whole size range (zones optional), filling the lot: they stand on such lots and nowhere else.
- **Building kit** `core/buildkit.js`: lot bases with steps, fences, balconies, stairs, roof clutter, awnings, shop fronts, air conditioners, signs... Read its header
  and use it, so that details are rich, cheap and flicker free. Special pieces of your own live in your family file.
- **Props in lots**: `prop(mb, id, x, y, z, yaw, scale)` from the kit places a shared prop (parked cars, trees, vending machines, bicycles) in lot coordinates on
  lod 0 and 1. The lab shows them. Origin on the ground, so pass the height of the surface it stands on.
- Night: every archetype shows light at night through facade patterns, M.EMISSIVE, M.SIGN, M.NEON. No own light sources.
- `M.EMISSIVE` p1 = flashing: 16 * period in half seconds + phase in sixteenths, 0 = steady, 255 = a painted wall in the light of a lamp at night. Kinds of glow in `src/layers/night.kit.js`: `GLOW.LAMP`, `LAMP_MAIN`, `LAMP_FAST` for street lamps, `GLOW.LAMP_FAR` for lights without a modelled fixture (seen only from about 60 m on). Lamps of the tiles and of the far city share one light model (`LAMPLIGHT` in `src/systems/nightlights.glow.js`).

## 6. Props, landmarks
Props: `export const props = { id: { build(mb, lod, rng), tint: [hex...], cast: true, maxLod: 1 } }`. Origin on the ground, front = +z.
Budget lod 0 <= 2500 triangles, usually 100 to 600; lod 1 <= 260; lod 2 <= 40 or nothing. Optional `mid`: a level between 0 and 1 (0.25) that build() draws with a third to a half of the triangles; instances more than 95 m away use it (street trees, `src/engine/props.pool.js`). `tint` multiplies the vertex colour per
instance (use white where the tint should show). Layers place them with `out.inst(id, x, y, z, yaw, scale, seed)`.
Shared prop ids (use them, missing ones are skipped): trees `tree_zelkova tree_ginkgo tree_sakura tree_camphor tree_round_s tree_pine tree_cedar tree_palm tree_bamboo
bush_a bush_b hedge_m flowerbed forest_clump`; vehicles `car_kei car_compact car_sedan car_wagon car_suv car_sport taxi van_delivery truck_kei truck_box truck_trailer truck_tanker
truck_mixer truck_dump bus_city bus_coach bus_double ambulance firetruck police garbage_truck motorbike scooter bicycle_rider` (length along z, front +z, each def has
`size: [width, height, length]`); street `lamp_street lamp_avenue lamp_alley lamp_expressway utility_pole vending_machine bench bin bollard bicycle_parked bus_stop postbox`.
Landmarks: `export default { build(mb, lod, rng, { out, landmark }) {} }`. Origin = pad centre at ground level, +z = `yaw` direction, plan
size w x d as in `LANDMARKS`. lod 0 <= 200k triangles (seen from close by), lod 1 <= 5k (seen from the whole city: silhouette and
colours must match). Fill the pad: forecourt, gardens, stairs, fences, not only the building. `out.mesh('glow')` for lights,
`out.inst` for props. The ground under the pad is flat at y = 0 (terrain 0.2 m lower), draw your own paving from y = 0 and a rim down to -2.

## 7. Runtime contracts
**Layers** (`src/layers/<name>.js`) run in workers: `export default { lods: [0, 1], build(t, lod, out) {} }`. `t` is the tile view of
`src/engine/build.js`: `t.x0,z0,x1,z1` cell bounds, `t.edges`, `t.nodes`, `t.edgeById`, `t.buildings`, `t.h.at(x,z)` terrain height,
`t.h.normal`, `t.zone(x,z)`, `t.meta` (raw tile meta, extras included), `t.inCell(x,z)`, `t.rng(tag)`. Emit only what belongs to this cell:
for point lists in `t.meta` test `t.inCell(item.x, item.z)`. **Work in world coordinates.** `out.mesh(bucket)` buckets: `city` (default),
`ground` (roads, terrain), `foliage`, `glow`. `out.inst`, `out.walk(poly3d)`, `out.block({x,z,yaw,w,d,y0,y1})`, `out.extra(key,obj)`.
`out.block` is only a rough box. Those of the buildings layer carry `lot: 1` and are left out by the walker, who uses the real walls of `src/systems/walk.solids.js`; the boxes of all other layers stop the walker.
`app.progress(share, text, to, ms)` and `app.step` drive the loading bar.
lod 0 and 1 are built per 250 m cell, lod 2 per 500 m tile.
**Edges** in a tile: `{ id, a, b, cls, lf, lb, w, swL, swR, med, st, lvl, nm, br, tw, ta, tb, ja, jb, p:[[x,y,z]..] }`. `p` runs a to b along the
centre line at road surface height. `ta/tb` are trimmed away by the junction polygon. Use `edgeRibbon(e)` from `core/ribbon.js` to get the
drawable part with correct joint normals. `st`: G ground, B bridge, V viaduct, T tunnel, U open trench. `lvl` 0 ground, 1 and 2 elevated, -1 below.
Inside a junction (node to trim) the surface is flat at the node height. Lanes: `core/lanes.js`. Signals: `core/signals.js`.
Ramps and expressways: at MERGE / DIVERGE nodes the ramp edge starts beside the mainline: its end point is offset sideways from the
node by half of both widths, so the two ribbons share a border exactly. `e.op = [[side, s0, s1], ...]` lists arc ranges where a side
(1 left, -1 right) borders another carriageway and must have no barrier. `n.gore = [[[x,z,y],...], ...]` (generator: `node.ex.gore`; extras of nodes live in `ex`, extras of edges in `x`) are deck polygons filling tapers and gores.
**Nodes**: `{ id, x, y, z, k (NODE_KIND), c (NODE_CTRL), poly:[[x,z]..], arms:[{ e, end, dx, dz, w, swL, swR, t, cls, li, lo, med, st }] }`; `dx,dz` point away from the node,
`swL/swR` are left and right of that outward direction, `t` is the trim length, `li/lo` lanes entering / leaving the node.
Land beside a road: `e.gl` / `e.gr` (left / right side) say where a levelled block starts right behind the sidewalk: `1` = along the whole edge, `[[from, to], ...]` = metres of the
centre line, missing = nowhere. `arm.g = 1`: the same for the corner between this arm and the next one (ascending angle atan2(dz, dx)). No retaining wall, bank, coping or guard rail
may be built there: the block ground (`src/layers/blocks.js`, extras `ground`) begins exactly on the outer line of the sidewalk, 0.08 above the road surface. The terrain under it is lower on purpose.
**Extras** in `t.meta`: `rail` (track pieces `{x,z,line,kind,tracks,st,p,pre,post}`: `pre`/`post` = 1 means the first / last point only gives the
tangent), `stations`, `banks` (river pieces), `coast`, later `skywalks` and more.
**Systems** (`src/systems/<name>.js`): `export async function create(app) { ...; return { update(dt, time) {}, pending() { return 0; } }; }`.
`dt` is 0 while frozen. `app`: `THREE, G, scene, camera, renderer, tiles, pool, props, materials, world, params, settings, ground(x,z), json(n), pack(n),
setView, tod, <other systems by name>`. `app.tiles.onCell((ev, cell) => ...)` tells which cells are shown (`cell.data.net` = edges and nodes,
`cell.data.walks`, `blocks`, `extra`). Moving things use InstancedMesh with `buildProp` + `toGeometry` geometry and `app.materials.city`.
Enable `mesh.layers.enable(1)` for objects that cast shadows. Everything time dependent reads `app.time` or `G.uTime`.
**Materials**: new materials must include `UNIFORMS` and `FUNCS` of `common.glsl.js`, use `toonLight` and `aerial`, take their uniforms from
`...G`, and write both outputs: `oColor` (linear) and `oNormal` (view normal * 0.5 + 0.5, w = outline id; same w on touching parts = no line).
No per-frame allocation in `update`. Main thread budget of all systems together: 4 ms.

## 8. Tools (run from the project root)
- `node tools/shot.mjs "lab.html?family=houses" out.png` archetypes in a row. Also `?arch=id,id`, `?prop=id`, `?props=trees`, `?landmark=id`, `?module=path`.
  Add `--cam "x,y,z,yaw,pitch[,fov[,hour]]"` (repeatable, writes out_1.png ...). yaw 0 looks north, 90 east; pitch negative looks down.
- City: `node tools/shot.mjs index.html out.png --cam "-9500,900,14500,38,-12,50"`. `&layers=roads,terrain` limits layers.
  `tools/views.json` has useful viewpoints. `--eval "js"` runs code in the page (`__app`).
- `node verify/module.mjs --family x | --arch id,id | --props file | --prop id | --landmark id` flicker lint, budgets, bounds, determinism. `--n 8` more samples; `--trace` (families, archetypes) names for every flicker pair the source lines that drew both faces.
- `node verify/at.mjs --tiles 55_47,61_55` the same for all real buildings of real tiles (also pairs between neighbours); `--at x,z` tells which building stands there.
- `node verify/whose.mjs --tiles 88_75,63_53 --layers roads --data public/data` names the source lines behind overlapping faces of any other layer (roads, parks, rail, street furniture ...).
- Lab: `lab.html?family=x&n=4&cols=3`; a negative `pitch` looks down.
- `node verify/tiles.mjs --data public/data --n 24 [--layers a,b]` builds real tiles, finds flicker between layers and terrain poking through.
- `node tools/zfight.mjs --views all | --cam x,y,z,yaw,pitch,fov,hour ... | $(node tools/places.mjs --d all --n 1 --kind street --cams)` the strict test for real z fighting: colour changes while the depth stays the same (picture before outlines). Limit 12 ppm, must be 0 in practice. Many places in one page load.
- `node tools/flicker.mjs --views bay,river | --cam ... [--cam ...]` the finished picture: jitter and slow glide, split into "solid" (inside surfaces, serious) and "edge" (thin lines); also finds crawling shadows and shimmering patterns.
- `node tools/map.mjs out.png --rect x0,z0,x1,z1 --px 1600 --layers relief,zones,roads,rail,buildings` top-down map of generator artifacts.
- `node tools/sheet.mjs out.png a.png b.png ...` contact sheet.
- `node tools/places.mjs --d 14 --kind street,junction,station,bridge,roof,air --n 3 [--cams]` finds camera places in any district (or `--at x,z,r`); with `--cams` the output goes straight into the other tools: `node tools/shot.mjs index.html out.png $(node tools/places.mjs --d 14 --cams)`, `node tools/flicker.mjs $(...)`. Many cameras in one call load the page only once.
- `--map src/a.js=src/a.dev.js` (shot and flicker tools) serves another file in place of a shared one: test new versions of files that every page and
  worker loads (engine, materials, core) this way, then replace the real file in one write, so it is never broken on disk.
- `tools/views.json`: 58 cameras of the finished city, seven values each: x, y, z, yaw, pitch, fov, hour. `node tools/gallery.mjs --hours 1` takes them all.
- `node verify/tiles-all.mjs --data public/<world> --out build/lint_x --lods 0,1,2 --threads 24` looks at every tile (about 25 minutes), `--tiles a_b,c_d` only at some; goes on where it stopped. Up to 16 threads the search for overlaps runs on the graphics card (`verify/lib/gpulint.mjs`: WebGPU finds candidates, `checkPairs()` in `core/lint.js` decides; `--gpu 0|1`), with the same result as on the processor. Three tools repair what it lists, `tools/rebuild.mjs` calls them after every generation:
  `node tools/unflicker.mjs --build build/<world> --data public/<world> --lint build/lint_x/lod012.jsonl --apply 1` gives houses with two faces in one plane another variant of their type or moves them by a few centimetres,
  `node tools/shims.mjs` (same arguments) moves one of two faces of independent works by 2 to 5 cm and writes `extras_shims.json`, applied by `src/layers/structures-shim.js`. Bake afterwards (`gen/run.mjs --only 90`). Its entries belong to one world and to the builders of that day, never copy them.
  `node tools/unpoke.mjs` (same arguments) lowers `terrain.f32` where the ground stands above a road (a dike that meets a ramp, the corner of a cutting); the path on the dike follows.
- `node tools/rebuild.mjs --name <n> --trial 1 --clean 1` generates a whole city into empty folders and runs both repairs until nothing is left; `--name <n> --swap 1` makes it live, `--undo 1` brings the former one back.
At most three city pages use the graphics card at the same time: a further call waits for its turn. Several cameras in one call load the page only once.

## 9. Generator (`gen/`)
`node gen/run.mjs --from 40 --to 90` runs stages in order; `GEN_THREADS=6` in the environment sets the number of threads. Whole city from stage 40: about 17 minutes. **Stages 00 to 25 always work on the whole city** and take 5 to 60 s each: `GEN_THREADS=6 node gen/run.mjs --only 20 --build build/dev/<name> --base build --data public/dev/<name>`. **While you work on something build one district instead** (about 20 s; `--from 0..90` chooses the first stage, artifacts missing in your directory are read from `build/`; `--base` takes several folders with commas between them, looked through in that order, e.g. `--base build/next,build`):
`GEN_THREADS=6 node tools/district.mjs <name> --d <district id>` (ids: call it without `--d`), artifacts in `build/dev/<name>`, data in `public/dev/<name>`, look at it with
`node tools/shot.mjs "index.html?data=dev/<name>" shots/<name>.png --cam ...`, `node tools/map.mjs shots/<name>.png --build build/dev/<name> --base build --rect x0,z0,x1,z1 --px 1500 --layers relief,roads,buildings`,
`node verify/tiles.mjs --data public/dev/<name> --n 20`. `build/` and `public/data` are the finished city: only `tools/rebuild.mjs` writes there.

| stage | in | out |
|---|---|---|
| 00 terrain | `plan/landform.js`, `riverLines()` of `gen/lib/riverlines.mjs` | `relief.f32` (4801², 10 m: land and sea bed, valleys but no channels), `sea.u8` (1 = sea), `coast.json` |
| 05 hydro | `plan/water.js`, relief, sea, coast | `terrain_raw.f32`, `water_mask.u8` (1 sea, 2 river or stream, 3 lake, 4 canal), `water_level.f32` (NaN on land), `rivers.json` (fields of a point: comment above `riverLines()` in `gen/lib/riverlines.mjs`; lakes have `poly`, `holes`, `causeways`), extras `banks` (all point fields), `hydroworks` (weirs, drops, falls, locks, floodgates, pump stations, jetties: `yaw` = direction of flow, for jetties from the bank into the water), `bars` (outlines of gravel bars), `coast` |
| 10 landuse | `plan/districts.js`, terrain | `zones.u8`, `intensity.u8`, `district.u16` (2400², 20 m) |
| 20 arterials | terrain, zones, rivers, plan | `arterials.skt` (road graph of `core/graph.js`). Joints of main roads are repaired by `gen/lib/arterial-joints.mjs` (V shapes, roads side by side, gaps at bays, wide arcs) |
| 22 rail | `plan/rail.js`, arterials | `rail.json`, extras `rail`, `stations`, `mains.skt` = arterials with everything the railway changes about them |
| 25 expressways | `plan/expressways.js`, mains, rail | `skeleton.skt` = mains plus expressways, ramps, interchanges |
| 40 streets | skeleton, rail, relief | `net_raw.skt`, `superblocks.json`. `clearTrack()` and `stationPaths()` of `gen/lib/rail-shut.mjs` close or move streets that touch the track bed and lead a footpath to stations without a street |
| 45 corners, 50 grade | net_raw, rail | `net_plan.skt`, then `net.skt` (heights, trims), `junctions.skt` (exact junction polygons and corner lines). Both solve the heights of the whole network with `solveHeights()` of `gen/lib/heights.mjs`; stage 50 takes dead ends back that reach into a ramp, a track bed or another street (`gen/lib/ground-ends.mjs`); stage 45 takes out side streets that nobody needs where a piece between two junctions would stay steeper than its class allows (`tooSteep()`), at most five rounds. Curves, corners and joints come from `gen/lib/curves.mjs`, roads on top of each other from `gen/lib/road-clash.mjs`; junction plates end before the range of a level crossing. Stage 45 also takes out streets beside another road without room for a house between them, joins like pieces of one street, runs `carLinks()` a second time and in its last three passes forces a decision for roads that still lie on each other. Water beside and below roads: `heights-water.mjs`, tunnels: `heights-profile.mjs` |
| 52 signals | net | `net.skt` with `ex.sg` = [cycle, offset] at the signals of the main roads (green waves, `gen/lib/signal-waves.mjs`) |
| 55 blocks | net, junctions, rail | `blocks.skt`, `terrain.f32` (graded), `pads.json` (landmark heights) |
| 60 buildings | blocks | `buildings.skt`, extras `ground`, `pocket` |
| 65 railnear | rail, net, blocks | tile extras for what stands beside the tracks |
| 66 to 89 | everything above | free for add-ons (piers 65, skywalks 70, footbridges 72, waterfront 74, parks 76, countryside 78, streetscape 79, streetlife 80), each writes extras |
| 90 bake | all | `public/data`: `tiles/*.skt` (tile meta `dg` runs of districts, `holes` in the terrain, `near` edges of neighbour tiles, `nb` + array `nb_f32`: what stands just behind the border), `world.json`, `mainroads.json` (ground main roads for the far lamp strings), `ground_marks.json`, minimap and far city |

**World backbone, stages 00 to 25: formats and rules.**
- `coast.json`: `{ line: [[x, z]...] west to east with the land on the north side, types: [per segment 'cliff' | 'rock' | 'beach' | 'wall' | 'reclaimed' | 'industrial'], islands: [{ id, zh, kind: 'reclaimed' | 'natural', h, poly }] }`.
- `rivers.json`: `{ rivers: [{ id, zh, kind: 'river' | 'stream' | 'canal', joins?, margin?, pts: [{ x, z, w, level, bed, bankL, bankR, ... }] }], lakes: [{ id, zh, kind, level, poly, holes? }], sea: { level: 0 }, coast, coastTypes, islands, structures: [{ kind, x, z, yaw, w, ... }] }`.
  Points run from the source to the mouth, at most 40 m apart. `w` = width of the water surface, `level` never rises downstream. Minor streets keep `margin` metres (default `MARGIN` in `gen/lib/waterpoly.mjs`) from the water.
- **Ground network** = edges with `lvl` 0, class TRUNK or lower rank and `st` 'G', 'B' or 'U'. Blocks, streets and junction polygons are made around it. Main roads carry `dist` 0. Junctions of main roads: arms at least 40 degrees apart, at least
  60 m from the next junction (120 m between signals of trunks), no edge shorter than 40 m between two junctions. Points at most 28 m apart, bends rounded with at least `rmin` of the class.
- **Everything else is not ground network**: expressways, ramps, underpasses (`lvl` -1, `st` 'U' open trench, 'T' covered) and overpasses (`lvl` 1, `st` 'V' or 'B'). Its land is kept free automatically where the deck is less than 6.6 m above the ground or in a trench
  (`wayStrips` in `gen/lib/strips.mjs`), blocks end there and streets run along or stop. The same holds for ground level track, cuttings and low viaducts (`railStrips`): 'G' and 'U' spans of rail.json and 'V' spans lower than 7 m.
- **Where a ground road meets a ramp, underpass or overpass** the two edges share a plain JOINT node (two edges, straight on, same width). Stage 50 may shift ground roads by a metre or two and fades that difference out along the adjoining edge.
- **Ramp foot**: a ramp does not run into the side of a main road. Its last 40 to 70 m are an ordinary ground edge (class COLLECTOR, one way: `lf` 1, `lb` 0 or the reverse, `w` 6, `swL` = `swR` = 0, `dist` 0, `x: { foot: 1, noside: 1 }`) that turns and meets the main road
  at a normal junction at 45 to 90 degrees. Beside a main road the ramp runs outside its sidewalk (centre at least half width + sidewalk + 4 m away). On-ramps start the same way.
- **Merges and diverges** on expressways: section 7. Entering and leaving always on the left. Carriageways are one-way edges (`lf` lanes, `lb` 0) that run in the direction of travel.
- `x.noside = 1`: no side streets and no lots front this stretch of a main road. `x.hold = 1`: stage 50 keeps the heights of this ground edge. `x.under = '<expressway id>'`: an expressway runs above, piers stand in the median (`med` at least 6).
- **Street character** (edge field `x`, optional, for main roads and minor streets): `x.kind` = 'arcade' (covered shopping street: PEDESTRIAN 5 to 8 m wide under a glass vault between the houses, gate arch with the street name at both ends),
  'mall' (open pedestrian shopping street), 'market' (stalls with canvas roofs on both sides, 2.5 to 3 m free in the middle), 'yokocho' (bar alley, 2 to 3.5 m, red lanterns), 'sando' (paved approach to a temple or shrine with stone lanterns and small shops),
  'mews' (cobbled back lane), 'greenway' (narrow path with trees and benches, for example over a covered stream), 'promenade' (walk along the water). Drawn by `src/layers/streetscape.js`.
  `x.tree` = 'zelkova' | 'ginkgo' | 'sakura' | 'camphor' | 'palm' | 'none': species of the street trees (otherwise the vegetation layer chooses by street name).
- **Level crossings**: minor streets get theirs automatically in stage 40. A main road may cross ground level track of a private or outer main line at 45 degrees or more; stage 50 brings its surface to rail level. Busy trunks go below ('U', 'T', 'U') or above.
- Free height and deck thickness: `CLEAR` and `DECK` in `core/constants.js` (surface to surface = both added). Priority of place: water, then rail, then ground roads, then expressways, which adapt to all others.
- Structure letters of rail.json spans are the same: G ground, U cutting, V viaduct, B bridge over water, T tunnel.

Context: `ctx.readArr / writeArr / readJSON / writeJSON / readGraph / writeGraph / readPack / writePack`, `ctx.writeExtras(key, [{x, z, ...}])` (lands in `t.meta[key]` of the tile that contains x, z;
pieces of at most 250 m), `ctx.writeGlobal(name, obj)`, `ctx.height(file)`, `ctx.lu(file)`, `ctx.region`, `ctx.inRegion(x0, z0, x1, z1)` (respect it, district runs depend on it), `ctx.log`.
Heavy loops go to worker threads with `gen/lib/parallel.mjs`. Everything is deterministic: random numbers only from `core/rng.js` seeded with ids or coordinates.

**Street patterns** `gen/streets/<pat>.mjs` (the names are in the `pat` column of `DISTRICTS`; `_default.mjs` stands in for missing ones). `export function generate(sb, kit)` returns
`{ lines: [{ cls, pts: [[x, z], ...], pr?, name?, lf?, lb?, sw?, med?, w?, x?, stairs? }], areas?, rounds?: [[x, z], ...], noEdge?, edgeCls?, minLen?, endSnap?, minDead?, acute?, minBlock?, minThick? }`. Lines may cross and overshoot: the
kernel (`gen/lib/street-kernel.mjs`) nodes them, joins them to the main roads at sensible places, cuts them at water and closed zones, turns stretches that are too steep into stairs and removes
slivers, stubs and unconnected pieces. `pr`: higher survives. `noEdge`: no automatic street along water, parks and pads. `areas`: free data for `layoutBlock`. `rounds`: places where at least three streets meet in a roundabout.
Superblocks above 60 ha that hold several kinds of land, and those above about 135 ha, are cut into parts by `gen/lib/land-split.mjs` (one part per street pattern, 50 to 130 ha). The new borders are sides `{ t: 'land', id: pattern on the other side or 'none' (forest, no streets), edge }`; `edge: true`: the kernel draws a STREET along that border for this part (as it does along water and parks), the part on the other side does not get one: its streets simply run up to the border, stage 40 joins every dead end within 26 m of the border to the next street behind it. Region runs (`tools/district.mjs`) take the superblocks of the last full run from `build/superjobs.json`, so a district looks exactly as in the whole city.
`sb` (superblock, the land between main roads): `id, pat, d` (district record), `zone, int` (0..1), `area, poly` (positive area, interior on the left in x, z), `holes, sides` (`{ t: 'road' | 'water' | 'park' | 'landmark'
| 'yard' | 'border', cls, w, open, pts }`), `inner` (main road spurs inside), `canals` (`{ pts, half }`), `gates` (`{ x, z, dx, dz, cls }`: places on the main roads where a side street should start, shared with the
superblock across the road; dx, dz points inwards), `u, v, ang` (axes of the district), `rng, box, h(x,z), hs(x,z)` (smoothed), `grad, slope, water(x,z), zoneAt, intAt, ok(x,z), inside(x,z)`.
`kit`: `gen/lib/street-kit.mjs` (`subdivide`, `traceField`, `ringStreet`, `hermite`, `arc`, `cutPoly`, `chords`, `insetParts`, `offsetLine`, `resample`...).

**Lots.** `gen/lib/parcel-kernel.mjs` arranges each block; a pattern module may take over with `export function layoutBlock(b, kit, { fill, voids, dims })` (return `false` to leave a block to the default).
`b` is a `Block` of `gen/lib/parcel-kit.mjs`: `zone, int, area, thick, style, rng, sides` (street fronts: `{ pts, s, L, cls, open, kind, weight }`), `row(side, dims, min, opt)`, `strip(side, a, b)`, `putStrip(strip, depth, opt)`,
`put({ x, z, yaw, w, d }, { side, a, b, flags, zone, use })` (`use`: special lot, names in `src/buildings/uses.js`), `voids(min, max, count)`, `free(x, z)`, `gaps(side, depth)`, `covered()`, `kind` (ground of the block, see `GROUND` in `src/layers/blocks.js`), `use`. Lots never overlap when made with these
calls. +z of a lot faces the street; a lot carries `y` (base), `front` (street level minus base, at most 0), `drop` (depth of the foundation). Flags `BFLAG`: CORNER with SIDE_L / SIDE_R (a street also
runs along the -x / +x side), SLOPE, INNER (no street in front). Sizes per zone: `gen/lib/lot-table.mjs` = `LOTS` of `verify/coverage.mjs`.

**blocks.skt**: per block `bi` [zone id, mode, district, first ring, end ring] (mode 0 levelled city block, 1 open land, 2 farmland), `bf` [x, z, area, intensity], `ro` ring offsets, `P` [x, z, road height] per point,
`L` label of the segment that starts there (>= 0 edge id, -1 street corner, -2 water, -3 park, -4 landmark, -5 yard, -6 canal, -7 railway, -8 ramp or trench), `go` / `gp` ground surface (`core/ground.js`: `openGround`, `groundAt`, `groundRange`),
`gi` / `gn` road sides and corners with a levelled block behind them.
The terrain is fitted under these surfaces by `gen/lib/ground-kernel.mjs`: `fit` (first guess per grid point: the height of the block triangle, followed outside of it no deeper than its lowest place within 20 m), then `settle` (exact last pass: grid corners are lowered until no triangle of the terrain comes within 0.15 m of a road, sidewalk or block; corners hidden under blocks first). `gen/lib/ground-ease.mjs` then keeps the ground out of low bridge decks and gives made cuts slopes of at most 1.22 : 1, banks and cuts in hillsides that are steep themselves at most 1.42 : 1, where nothing covers them; `gen/lib/ground-dikes.mjs` keeps the crest of the dikes beside roads.

**Main roads that end inside a superblock** (`inner`): every part of a split superblock gets the stretches of at least 25 m that cross it, with gates on both sides (`within()` in stage 40).
**What becomes a block**: stage 55 cuts faces at water, railway and expressways first and judges every piece by itself (`judge()` in `gen/lib/block-kernel.mjs`: city block, open land or farmland, zone, district, intensity).
Land between the outermost street and a shore, park or railway is no block of its own: a pattern has to lead a street along it.
**Rows of lots**: `row()` gives ground that is too narrow for the narrowest house (a bend in the front) to the next lot; what is still left between 1.9 and 4 m wide gets `open_sliver` (`src/buildings/gaps.js`). Houses of a terrace (`terrace` id of a lot) share type, storeys and seed.
Towers follow the building law of their own zone, not of the block they stand in.
**Never mix runs in one build folder**: a run with `--from 40 --base build` into a folder that still holds stage 20 to 30 artifacts of another run gives streets and rails of two different worlds. Start with an empty folder.

**One-way streets**: `openOneWays(g, minW)` of `gen/lib/street-flow.mjs` runs at the end of stages 40 and 45: a one-way street that no car can enter or leave is opened in both directions. `stitch()` in stage 40 joins dead ends on both sides of a land border, first those that face each other (up to 34 m), then the others with the next street behind the border.
**End of stage 40**, in this order: `dropTwins` (small street on top of another road between the same junctions goes), `openOneWays`, `widenAccess` (a group of streets of 300 m or more that hangs only on lanes below 5 m gets one way of 5 m, else the traffic never comes there), `evenNames` and `partNames` of `gen/lib/road-names.mjs` (main roads change their name at junctions only; two roads far apart never share a name). Where the end of a street moves to another place on a main road, `moveStart` of `gen/lib/street-bend.mjs` swings the street over instead of leaving a hook.
**Small bridges**: in `clip()` of the street kernel a bridge takes up to 20 m of closed or steep ground on each bank along; a pattern line with `bridge: 1` may span 90 m as a STREET, others 62 m.
