// BUILDING KIT: parts for the 26 building families. Pure JS on MeshBuilder; correct at any size, no hidden or fighting faces.
// See every part with its name: lab.html?module=/src/buildings/kit-lab.js        Test: node verify/buildkit-test.mjs [name]
//
// CONVENTIONS
//  - (mb, geometry..., { options }, rng, lod). rng and lod come last (roofClutter, roofGarden, splitBox: rng before the options). Parts take the lod and draw less on 1 and usually nothing on 2.
//    ALWAYS pass lod, and call the part on every lod: it takes the same draws from your rng each time (one, for a private stream), so all levels stay alike.
//  - WALL FRAME: wall parts sit on a wall in the plane z = `z` that looks towards +z, x to the right along it. For any other wall wrap them: onSide(mb, box, 'l', (L) => door(mb, L / 2, 0, 0, ...)).
//    x, y of windows, doors, signs = centre of the lower edge unless said otherwise. Parts stand on the wall and leave out their back, so the wall behind them must be closed. Exceptions that ARE the
//    wall: shopFront, sash. Leave the facade out there.
//  - ROOF AND YARD PARTS: centre (x, z), then y = height of the surface they stand on, yaw where it matters.
//  - Paths [[x,z],...] have the street or public side on the RIGHT of the heading. A loop round a lot: front left, front right, back right, back left. Boxes are { x0, z0, x1, z1 }.
//  - Keep what stands on one wall at least 20 mm apart (or 20 mm in front). Facade patterns: 3 cm in front of them is enough for trims, parts here already do that.
//
// FRAMES AND SWEEPS   onWall(mb, x0,z0,x1,z1, fn(L)) | onSide(mb, box, 'f'|'r'|'b'|'l', fn(L)) | at(mb, x,y,z, yaw, fn)
//  sweep(mb, path, [[out, y],...], { closed, caps, y })  profile along a path with mitres | strip(mb, path, w, y0, y1, { bottom, top, off, closed })  bar | sheet(mb, path, y0, y1, closed)  two-sided
//  hollow(mb, x0,y0,z0,x1,y1,z1, faces)  inner faces of a recess | beam(mb, a, b, w, h, ends)  bar between two points | disc | cutPath(path, gates, closed) | outline(box or polygon)
// COLOURS   wallColors(rng, group) -> { wall, wall2, trim, accent, dark, frame, door, base }, group: house apartment office glass shop old poor industrial brick civic pastel hk
//  roofColors(rng, group) -> { flat, tile, metal, garden } | vary(rng, hex, k)
// LOT   lotBase(b, mb, lod, { kind, hex, mat, yards, footprint, front: { kind: auto|steps|ramp|side|sunk|none, x0, x1, maxDepth }, rim, wall, wallMat }) -> { gateX, stairs, gates, depth, streetY }
//  yards(mb, x0,z0,x1,z1, y, areas, base, holes)  ground areas without overlaps; kinds in YARD: paving stone brick plaza setts concrete asphalt grass soil gravel sand wood water court tile
// FENCES, YARD   fenceLot(mb, b, { kind, h, hex, sides, inset, gates: lotBase(...).gates }, lod) and fence(mb, path, y, { ..., gates: metres along the path }, lod) -> openings for gate()
//  kinds: block brick stone plaster metal bars mesh wood bamboo picket hedge pipe
//  gate(mb, opening, y, { kind: bars|slats|wood|slide, h, open }) | carport(mb, x0,z0,x1,z1, y, { kind: arc|flat|wood }) | bikeShed(mb, x0,x1, z, y, { depth, fill }, rng) | mailboxes(mb, x,y,z, n, { free })
//  trashCorner(mb, x0,z0, w,d, y, {}, rng) | gardenShed(mb, x0,z0, w,d, y, { wood }) | plantBed(mb, x0,z0,x1,z1, y, { trees, kind, h: [a,b], kerb, hedge }, rng) | yardTree(mb, x,y,z, h, { kind: round|sakura|pine|column }, rng)
//  parkedCars(mb, x0,x1, z, y, { w, depth, dir: 1|-1, fill, lines, stops, cars }, rng)  bays from z towards dir * z -> number | prop(mb, id, x,y,z, yaw, scale)  any shared prop
// WINDOWS, DOORS   windowGeo(mb, x,y,z, w,h, { kind: sliding|casement|fixed|sash|grid|arch|round, hex, trim, sill, hood: flat|eyebrow|gable, shutters, grille, flowers, ac })
//  bayWindow(mb, x,y,z, w,h, { kind: canted|box, d, floors }) | dormer(mb, x,y,z, w,h, { kind: gable|shed|flat, k: slope of the roof }) | flowerBox | shutterBox(mb, x,y,z, w,h, { reach })
//  door(mb, x,y,z, w,h, { kind: panel|flat|glass|double|lattice|metal|garage, hex, canopy, lamp, step }) | rollerDoor(mb, x0,x1, y,z, h, { open, graffiti }) | loadingDock(mb, x0,x1, y,z, { n, dockH, depth }, rng)
//  entrance(mb, x,y,z, { kind: house|apartment|lobby|shop, w, h, depth, accent, group, sign }, rng) -> depth | awning(mb, x0,x1, y,z, { kind: slope|barrel|flat|glass, depth, drop, hex, hex2, stripes, rods })
//  pane / storePane(mb, x0,y0,x1,y1, z)  glass that lights up at night | sash(mb, x0,y0,x1,y1, z, { nx, ny, glass: colour|'store'|'display' })  fills an opening
// SHOPS   shopFront(mb, x0,x1, y,z, h, { kind: glass|cafe|restaurant|open|konbini|old|closed, group, awning, goods, front }, rng, lod)  whole ground floor wall
//  goods(mb, x0,x1, y,z, { kind: fruit|flowers|books|boxes|drinks|tables, d }, rng) | cafeTables(mb, x0,z0,x1,z1, y, {}, rng) | noren(mb, x0,x1, y,z, { hex, n }) | planterPot(mb, x,y,z, r, rng)
// BALCONIES   balconyStack(mb, x0,x1, z, y0, floors, floorH, { depth, units, rail, gap, life: 0..1, doors, fine, cover, skip(i,u) }, rng, lod) | balcony(mb, x0,x1, z, y, { depth, rail, curve })
//  railing(mb, path, y, { kind: bars|glass|wall|panel|slats|mesh|wood|pipe, h, closed }) | laundry(mb, x0,x1, y,z, rng)
// STAIRS   exteriorStair(mb, x,z, y0, floors, floorH, { w, rail: bars|mesh|panel, roof }) -> { w, d } | straightStair(mb, x,z, y0,y1, { w, rail: both|side|middle|false }) -> run, climbs to -z
//  spiralStair(mb, x,z, y0, h, { r }) | fireEscape(mb, x0, z, y0, floors, floorH, { w, depth }) | galleryCorridor(mb, x0,x1, z, y0, floors, floorH, { depth, units, rail, posts, first }, rng) | ladder(mb, x, y0,y1, z, { cage })
// WALL LIFE   acUnit(mb, x,y,z, { foot, pipe }) | acColumn(mb, x,z, y0, floors, floorH, { side, skip }, rng) | meterBoxes(mb, x,y,z, n) | pipeRun(mb, x, y0,y1, z, { r, n, shoe }) | ductRiser(mb, x,z, y0,y1)
//  cableBox(mb, x,y,z) | vent(mb, x,y,z, { kind: hood|grille|round }) | lampWall(mb, x,y,z, 'box'|'arm'|'globe'|'tube', {}, lod) | ivy(mb, x0,x1, y0,y1, z, { hang }, rng)
//  bands(mb, box, [heights], { h, d }) | pilasters(mb, L, y0,y1, z, { n, w, d }) | fins(mb, L, y0,y1, z, { dir: v|h, step, d })
// ROOFS   parapet(mb, box or polygon, y, { kind: plain|coping|cornice|rail|crenel|crown|curb|louver, h, hex, mat, roof, gates, surface }, lod)  = the flat roof with its edge
//  gableRoof(mb, x0,z0,x1,z1, y, rise, { axis, over, hex, mat, gable, rafters, ornament }) | hipRoof(..., rise, { over }) | mansard(..., y, { h, inset, dormers: 'fb' }) | sawtooth(..., y, { rise, axis, n })
//  barrelRoof(..., y, { rise, axis, mat, ribs }) | leanTo(..., y, { rise, high: 'b' }) | chimney(mb, x,z, y0, h, { pots }) | eaveRafters(mb, x0,x1, y,z, over, slope)
// ROOF EQUIPMENT   roofClutter(mb, x0,z0,x1,z1, y, rng, { density, big, garden, solar, helipad, house, home, avoid, margin, hex }, lod) -> used rectangles, fills a roof without overlaps. Or one by one:
//  stairHouse(mb, x,z,y, { w,d,h, tank }) waterTank({ kind: panel|round|wood, w,h, legs }) chiller({ w,d,h }) coolingTower({ r,h, kind: round|box }) hvacRow({ n }) ductRun(mb, path, y, { w }) antenna({ kind: tv|cell|whip, h })
//  dish({ r }) solarArray(mb, x0,z0,x1,z1, y) laundryFrame(mb, x0,x1, z, y, rng) helipad({ s }) gondola({ reach, drop }) lightningRod(mb, x,z,y, h) skylight({ w,d,h, kind: pyramid|ridge|dome }) ventPipes({ n }, rng) roofGarden
// SIGNS   group = SIGN_GROUPS key. Atlas slots: h boards 4:1, v blades 1:4, s square plates 1:1 (all groups use s 0-31)
//    group     shop poor  food    office clinic  fun     old      industry   hk (neon)
//    h slots   0-39       40-59   60-79          80-95   96-111   112-127    80-95
//    v slots   0-31       0-31    56-75          0-31    76-95    56-75      32-55
//  fasciaSign(mb, x,y,z, w,h, { group, slot, hex, lamps }, rng) | bladeSigns(mb, x, y0,y1, z, { group, w, one }, rng)  stack of flag signs | banner(mb, x,y,z, w, { vertical }, rng) | signSlot(kind, group, rng)
//  billboardFrame(mb, x,z,y, w,h, { yaw, kind: sign|screen|blank, legs, double }, rng) | roofSign(mb, x,z,y, w, {}, rng) | signTower(mb, x,z,y, { w,h, faces, neon }, rng)
//  standSign(mb, x,y,z, { kind: aboard|box|pole, yaw }, rng) | nobori(mb, x,y,z, { n, yaw }, rng) | lantern(mb, x,y,z, r, { arm }) | neonOutline(mb, [[x,y,z],...], { hex, closed })
// MASSING   podiumTower(box, { podH, H, inset }) | stepBack(box, { H, steps, step }) | lShape(box, { H, H2, side }) | courtyard(box, { H, t, open, gate }) | splitBox(x0,z0,x1,z1, rng, { n, H, var, setback })
//  all return boxes with .walls (visible parts only), .roofs and .gates; massing(boxes) does this for boxes of your own. drawMass(mb, boxes, { mats, bay, floorH, hex, ground: { h, mats }, edge: { kind } | false }, lod) draws them.
//  chamferedCorner(box, c, ['fr']) and roundedCorner(box, r, ['fr'], seg) -> polygon for mb.prism(poly, y0, y1, { sideMat, bay, floorH, top: false }) and parapet(mb, poly, y1, ...)
//
// EXAMPLE, a small block of flats with a shop (the test runs exactly this text). b, mb, lod, rng as in build(b, mb, lod, rng).
//   const col = wallColors(rng, 'apartment'), kind = rng.pick(['coping', 'rail', 'cornice']), rail = rng.pick(['wall', 'glass', 'bars']), fence = rng.pick(['block', 'metal', 'hedge']);   // 1. decide everything
//   const W = b.w - 2, H = b.floors * b.floorH, q = { x0: -W / 2, x1: W / 2, z0: -b.d / 2 + 1.5, z1: b.d / 2 - 3 }, f0 = 3.6, z = q.z1, top = f0 + H - b.floorH;
//   const lot = lotBase(b, mb, lod, { kind: 'paving', footprint: [q], front: { x0: -1.5, x1: 1.5, maxDepth: 1.8 }, yards: [{ x0: -b.w / 2, z0: -b.d / 2, x1: b.w / 2, z1: q.z0, kind: 'gravel' }] });   // 2. ground
//   for (const g of fenceLot(mb, b, { kind: fence, h: 1.3, sides: 'rbl' }, lod)) gate(mb, g, 0, {}, lod);
//   mb.facadeBox(q.x0, q.z0, q.x1, q.z1, lod > 1 ? -b.drop : 0, f0, { b: M.WIN_SMALL, l: M.PLASTER, r: M.PLASTER, f: lod > 1 ? M.SHOPFRONT : -1 }, 3, f0, col.base);   // 3. walls: ground floor without its front,
//   mb.facadeBox(q.x0, q.z0, q.x1, q.z1, f0, top, { f: M.PLASTER, b: M.WIN_DOUBLE, l: M.WIN_SMALL, r: M.WIN_SMALL }, 3, b.floorH, col.wall);                          //    upper floors
//   shopFront(mb, q.x0, q.x1 - 3.2, 0, z, f0, { group: 'food', front: 1 }, rng, lod);
//   if (lod < 2) mb.use(col.base, M.TILE_SMALL).box(q.x1 - 3.2, 0, z, q.x1, f0, z, 'Z'); entrance(mb, q.x1 - 1.6, 0, z, { kind: 'apartment', w: 2, accent: col.accent }, rng, lod);
//   balconyStack(mb, q.x0 + 0.3, q.x1 - 1.3, z, f0 + 0.1, b.floors - 1, b.floorH, { rail, hex: col.wall2, life: 0.8 }, rng, lod);   // 4. what makes it lived in
//   onSide(mb, q, 'r', (L) => { acColumn(mb, L * 0.3, 0, f0, b.floors - 1, b.floorH, {}, rng, lod); pipeRun(mb, L - 0.5, 0.1, top, 0, { shoe: true }, lod); });
//   onSide(mb, q, 'b', (L) => meterBoxes(mb, L / 2, 1.2, 0, 4, {}, lod));
//   parapet(mb, q, top, { kind, hex: col.wall }, lod); roofClutter(mb, q.x0, q.z0, q.x1, q.z1, top, rng, { density: 0.7, hex: col.wall }, lod);   // 5. roof
//   bladeSigns(mb, q.x1 - 0.5, f0 + 0.3, Math.min(top, 14), z, { group: 'food', w: 0.8 }, rng, lod);
import { M } from './matids.js';
import { LAYER } from './constants.js';
import { Rng, hashN } from './rng.js';
import { signedArea, triangulate } from './geo.js';
import { gardenTree, shrub, planter, mixHex } from './plantkit.js';

const TAU = Math.PI * 2,
  clamp = (v, a, b) => (v < a ? a : v > b ? b : v),
  lerp = (a, b, t) => a + (b - a) * t;
/** One draw from the caller's rng becomes a private stream: a part may then use as many numbers as it likes on any lod. */
const own = (rng, ...k) => new Rng(rng ? rng.uint() : hashN(...k.map((v) => Math.round(v * 16) || 0)));

// ================================================================================================ frames and small shapes
/** Runs fn(L) in a wall frame: x along the wall from (x0,z0) to (x1,z1), y up, +z out of the wall (outside on the right, as mb.facade). */
export function onWall(mb, x0, z0, x1, z1, fn) {
  mb.push()
    .translate(x0, 0, z0)
    .rotateY(Math.atan2(z0 - z1, x1 - x0));
  const r = fn(Math.hypot(x1 - x0, z1 - z0));
  mb.pop();
  return r;
}
/** onWall for a side of a box {x0,z0,x1,z1}: 'f' front +z, 'r' right +x, 'b' back -z, 'l' left -x. */
export function onSide(mb, q, side, fn) {
  const [a, b, c, d] = {
    f: [q.x0, q.z1, q.x1, q.z1],
    r: [q.x1, q.z1, q.x1, q.z0],
    b: [q.x1, q.z0, q.x0, q.z0],
    l: [q.x0, q.z0, q.x0, q.z1],
  }[side];
  return onWall(mb, a, b, c, d, fn);
}
/** Runs fn() with the origin moved to (x,y,z) and turned by yaw. */
export function at(mb, x, y, z, yaw, fn) {
  mb.push().translate(x, y, z);
  if (yaw) mb.rotateY(yaw);
  const r = fn();
  mb.pop();
  return r;
}
/** Inner faces of a box shaped hole. faces: x X side walls, y floor, Y ceiling, z back wall. */
export function hollow(mb, x0, y0, z0, x1, y1, z1, faces = 'xXyYz') {
  for (const f of faces) {
    if (f === 'x') mb.box(x0, y0, z0, x0, y1, z1, 'X');
    else if (f === 'X') mb.box(x1, y0, z0, x1, y1, z1, 'x');
    else if (f === 'y') mb.box(x0, y0, z0, x1, y0, z1, 'Y');
    else if (f === 'Y') mb.box(x0, y1, z0, x1, y1, z1, 'y');
    else mb.box(x0, y0, z0, x1, y1, z0, 'Z');
  }
  return mb;
}
const quadZ = (mb, x0, y0, x1, y1, z) => mb.box(x0, y0, z, x1, y1, z, 'Z');
/** Flat disc facing +z (n - 2 triangles). */
export function disc(mb, x, y, z, r, n = 8, a0 = 0) {
  const k = mb.nv;
  for (let i = 0; i < n; i++) {
    const a = a0 + (i / n) * TAU,
      c = x + Math.cos(a) * r,
      s = y + Math.sin(a) * r;
    mb.v(c, s, z, 0, 0, 1, c, s);
  }
  for (let i = 1; i < n - 1; i++) mb.i3(k, k + i, k + i + 1);
  return mb;
}
/** Flat horizontal disc looking up (or down). */
const lid = (mb, x, y, z, r, n = 10, up = true) => {
  const k = mb.nv;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU,
      c = Math.cos(a) * r,
      s = Math.sin(a) * r;
    mb.v(x + c, y, z - s, 0, up ? 1 : -1, 0, c, s);
  }
  for (let i = 1; i < n - 1; i++) up ? mb.i3(k, k + i, k + i + 1) : mb.i3(k, k + i + 1, k + i);
};
/** Rectangular bar between two points, w wide and h high; ends: with end faces. Seen from outside in every direction. */
export function beam(mb, a, b, w, h = w, ends = true) {
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]],
    L = Math.hypot(...d);
  if (L < 1e-5) return mb;
  const [x, y, z] = d.map((v) => v / L),
    l = Math.hypot(x, z),
    [sx, sz] = l < 1e-4 ? [1, 0] : [-z / l, x / l],
    up = [-sz * y, sz * x - sx * z, sx * y];
  const P = (p, s, u) => [
      p[0] + (sx * s * w + up[0] * u * h) / 2,
      p[1] + (up[1] * u * h) / 2,
      p[2] + (sz * s * w + up[2] * u * h) / 2,
    ],
    C = [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ],
    A = C.map((c) => P(a, ...c)),
    B = C.map((c) => P(b, ...c));
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4,
      t = i % 2 ? h : w;
    mb.quad(A[j], A[i], B[i], B[j], [
      [0, t],
      [0, 0],
      [L, 0],
      [L, t],
    ]);
  }
  if (ends) {
    mb.quad(A[0], A[1], A[2], A[3]);
    mb.quad(B[3], B[2], B[1], B[0]);
  }
  return mb;
}
/** Thin three-sided bar, 6 triangles. */
const rod = (mb, x, y0, y1, z, r = 0.014) => mb.cyl(x, y0, z, r, y1 - y0, 3, { cap: false });
/** Ring between two outlines with the same number of points ([x,y], counter-clockwise from outside), standing from z0 to z1. */
function outlineRing(mb, I, O, z0, z1, zi = z0, open = false) {
  const n = I.length;
  for (let i = 0; i < (open ? n - 1 : n); i++) {
    const j = (i + 1) % n,
      a = I[i],
      b = I[j],
      c = O[i],
      d = O[j];
    mb.quad([c[0], c[1], z1], [d[0], d[1], z1], [b[0], b[1], z1], [a[0], a[1], z1]);
    mb.quad([c[0], c[1], z0], [d[0], d[1], z0], [d[0], d[1], z1], [c[0], c[1], z1]);
    mb.quad([b[0], b[1], zi], [a[0], a[1], zi], [a[0], a[1], z1], [b[0], b[1], z1]);
  }
  return mb;
}
const rectO = (x0, y0, x1, y1) => [
  [x0, y0],
  [x1, y0],
  [x1, y1],
  [x0, y1],
];
const archO = (x, y, w, h, n = 8) => {
  const p = [
      [x - w / 2, y],
      [x + w / 2, y],
    ],
    r = w / 2,
    v = Math.min(r, h * 0.7);
  for (let i = 0; i <= n; i++) {
    const a = (Math.PI * i) / n;
    p.push([x + r * Math.cos(a), y + h - v + v * Math.sin(a)]);
  }
  return p;
};

const SHARP = Math.sqrt(3); // run-out of the outer side at sharp corners: twice the offset, measured from the corner
/**
 * Sweeps a profile along a path [[x,z],...] with mitred corners. prof = [[o, y], ...]: o = distance to the RIGHT of the heading (outside),
 * listed up on the left, over, down on the right. Every profile edge becomes a face, so leave out what is hidden. closed joins the ends.
 */
export function sweep(mb, pts, prof, { closed = false, caps = true, y = 0 } = {}) {
  const p = pts.filter((q, i) => !i || Math.hypot(q[0] - pts[i - 1][0], q[1] - pts[i - 1][1]) > 1e-3);
  if (closed && p.length > 2 && Math.hypot(p[0][0] - p[p.length - 1][0], p[0][1] - p[p.length - 1][1]) < 1e-3) p.pop();
  const n = p.length;
  if (n < 2) return mb;
  const N = closed ? n : n - 1,
    D = [];
  for (let i = 0; i < N; i++) {
    const a = p[i],
      b = p[(i + 1) % n],
      l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    D.push([(b[0] - a[0]) / l, (b[1] - a[1]) / l, l]);
  }
  // corners sharper than 60 degrees: the outer side is cut off at twice the offset (bevel), the inner side ends inside its neighbours, so a pointed corner never leaves the lot
  const sharp = [],
    mit = p.map((_, i) => {
      const a = D[closed ? (i + N - 1) % N : Math.max(0, i - 1)],
        b = D[Math.min(i, N - 1)],
        x = -a[1] - b[1],
        z = a[0] + b[0],
        q = x * x + z * z;
      if (q < 0.98 && (closed || (i && i < n - 1))) sharp[i] = [a, b, -a[1] * b[0] + a[0] * b[1]];
      return q < 1e-9 ? [-b[1], b[0]] : [(2 * x) / q, (2 * z) / q];
    });
  const P = (i, k, out = 1) => {
    const o = prof[k][0],
      c = sharp[i];
    let [x, z] = mit[i];
    if (c && o) {
      const [a, b, turn] = c;
      if (turn * o < 0) {
        const [d, s] = out ? [b, -SHARP] : [a, SHARP],
          w = Math.abs(o);
        x = -d[1] + (d[0] * s * w) / o;
        z = d[0] + (d[1] * s * w) / o;
      } else {
        const l = Math.hypot(b[0] - a[0], b[1] - a[1]),
          m = Math.min(Math.hypot(x, z), Math.min(a[2], b[2]) / Math.abs(o)),
          f = (m / l) * Math.sign(o);
        x = (b[0] - a[0]) * f;
        z = (b[1] - a[1]) * f;
      }
    }
    return [p[i][0] + x * o, y + prof[k][1], p[i][1] + z * o];
  };
  let s = 0;
  for (let i = 0; i < N; i++) {
    const j = (i + 1) % n,
      e = s + D[i][2];
    let w = 0;
    for (let k = 0; k < prof.length - 1; k++) {
      const a = prof[k],
        b = prof[k + 1],
        h = Math.abs(b[1] - a[1]),
        o = Math.abs(b[0] - a[0]),
        wall = h > o * 0.5,
        v0 = wall ? y + a[1] : w,
        v1 = wall ? y + b[1] : w + o;
      w += o;
      mb.quad(P(j, k, 0), P(i, k), P(i, k + 1), P(j, k + 1, 0), [
        [e, v0],
        [s, v0],
        [s, v1],
        [e, v1],
      ]);
      if (sharp[j]) {
        const A = P(j, k, 0),
          B = P(j, k),
          C = P(j, k + 1),
          E = P(j, k + 1, 0),
          ab = Math.hypot(A[0] - B[0], A[2] - B[2]) > 1e-3,
          ce = Math.hypot(C[0] - E[0], C[2] - E[2]) > 1e-3;
        if (ab && ce)
          mb.quad(B, A, E, C, [
            [e, v0],
            [e - 0.2, v0],
            [e - 0.2, v1],
            [e, v1],
          ]);
        else if (ab)
          mb.tri(B, A, C, [
            [e, v0],
            [e - 0.2, v0],
            [e, v1],
          ]);
        else if (ce)
          mb.tri(A, E, C, [
            [e, v0],
            [e - 0.2, v1],
            [e, v1],
          ]);
      }
    }
    s = e;
  }
  if (!closed && caps)
    for (const e of [0, 1]) {
      const i = e ? n - 1 : 0,
        q = prof.map((_, k) => P(i, k));
      if (Math.hypot(prof[0][0] - prof[prof.length - 1][0], prof[0][1] - prof[prof.length - 1][1]) < 1e-6) q.pop();
      for (const [a, b, c] of triangulate(prof.slice(0, q.length)))
        e ? mb.tri(q[a], q[b], q[c]) : mb.tri(q[a], q[c], q[b]);
    }
  return mb;
}
/** Rectangular bar of width w from y0 to y1 along a path (see sweep). bottom: also draw the underside. top: false when something covers it. off: shift to the right. */
export function strip(mb, pts, w, y0, y1, { bottom = false, top = true, off = 0, closed = false, caps = true } = {}) {
  const a = off - w / 2,
    b = off + w / 2,
    p = [
      [a, y0],
      [a, y1],
      [b, y1],
      [b, y0],
    ];
  if (!top) {
    sweep(mb, pts, [p[0], p[1]], { closed, caps: false });
    sweep(mb, pts, [p[2], p[3]], { closed, caps: false });
    if (caps && !closed) sweepCaps(mb, pts, w, y0, y1, off);
    return mb;
  }
  if (bottom) p.push([a, y0]);
  return sweep(mb, pts, p, { closed, caps });
}
function sweepCaps(mb, pts, w, y0, y1, off) {
  const n = pts.length;
  onWall(mb, ...pts[0], ...pts[1], () => mb.box(0, y0, off - w / 2, 0, y1, off + w / 2, 'x'));
  onWall(mb, ...pts[n - 2], ...pts[n - 1], (L) => mb.box(L, y0, off - w / 2, L, y1, off + w / 2, 'X'));
}
/** Two-sided sheet standing on a path (mesh, glass, cloth). */
export function sheet(mb, pts, y0, y1, closed = false) {
  sweep(
    mb,
    pts,
    [
      [0, y0],
      [0, y1],
    ],
    { closed, caps: false },
  );
  return sweep(
    mb,
    pts,
    [
      [0, y1],
      [0, y0],
    ],
    { closed, caps: false },
  );
}
/** Points on a path: all corners plus even steps of at most `step` between them. [{x,z,yaw,end}] */
function posts(pts, step, closed) {
  const o = [],
    n = pts.length,
    N = closed ? n : n - 1;
  for (let i = 0; i < N; i++) {
    const a = pts[i],
      b = pts[(i + 1) % n],
      l = Math.hypot(b[0] - a[0], b[1] - a[1]),
      k = Math.max(1, Math.ceil(l / step - 0.05)),
      yaw = Math.atan2(a[1] - b[1], b[0] - a[0]);
    for (let j = 0; j < k; j++) o.push({ x: lerp(a[0], b[0], j / k), z: lerp(a[1], b[1], j / k), yaw });
    if (!closed && i === N - 1) o.push({ x: b[0], z: b[1], yaw });
  }
  return o;
}
const post = (mb, q, y, h, w, d = w, faces = 'xXzZY') =>
  at(mb, q.x, y, q.z, q.yaw, () => mb.cbox(0, 0, 0, w, h, d, faces));
/** Cuts gates [[s0,s1],...] (metres along the path) out of a path: { solid: [path...], gates: [{x0,z0,x1,z1}] }. */
export function cutPath(pts, gates = [], closed = false) {
  const p = closed ? [...pts, pts[0]] : pts,
    S = [0];
  for (let i = 1; i < p.length; i++) S.push(S[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]));
  const L = S[S.length - 1];
  const P = (s) => {
    let i = 1;
    while (i < S.length - 1 && S[i] < s) i++;
    const t = (s - S[i - 1]) / (S[i] - S[i - 1] || 1);
    return [lerp(p[i - 1][0], p[i][0], t), lerp(p[i - 1][1], p[i][1], t)];
  };
  const g = gates
      .map(([a, b]) => [clamp(Math.min(a, b), 0, L), clamp(Math.max(a, b), 0, L)])
      .filter((q) => q[1] - q[0] > 0.05)
      .sort((a, b) => a[0] - b[0]),
    solid = [];
  if (!g.length) return { solid: [pts], gates: [], whole: true };
  const cut = (a, b) => {
    if (b - a < 0.08) return null;
    const o = [P(a)];
    S.forEach((s, i) => {
      if (s > a + 0.01 && s < b - 0.01) o.push(p[i]);
    });
    o.push(P(b));
    return o;
  };
  let s = 0;
  for (const [a, b] of g) {
    const c = cut(s, a);
    if (c) solid.push(c);
    s = Math.max(s, b);
  }
  const e = cut(s, L);
  if (e) {
    if (closed && solid.length && g[0][0] > 0.08) solid[0] = [...e, ...solid[0].slice(1)];
    else solid.push(e);
  }
  return {
    solid,
    gates: g.map(([a, b]) => {
      const q = P(a),
        r = P(b);
      return { x0: q[0], z0: q[1], x1: r[0], z1: r[1] };
    }),
    whole: false,
  };
}
/** Tiles a rectangle: areas [{u0,v0,u1,v1}] (later ones win) and holes are cut out of the base. Returns [{u0,v0,u1,v1,k}], k = index of the area, -1 = base. */
function tileRect(u0, v0, u1, v1, areas = [], holes = []) {
  const all = [...areas.map((a, k) => ({ ...a, k })), ...holes.map((a) => ({ ...a, k: -2 }))],
    uq = (L, a, b) => {
      const s = [a, b, ...L.map((v) => clamp(v, a, b))].sort((p, q) => p - q),
        o = [s[0]];
      for (const v of s) if (v - o[o.length - 1] > 1e-4) o.push(v);
      return o;
    };
  const U = uq(
      all.flatMap((a) => [a.u0, a.u1]),
      u0,
      u1,
    ),
    V = uq(
      all.flatMap((a) => [a.v0, a.v1]),
      v0,
      v1,
    ),
    nu = U.length - 1,
    nv = V.length - 1,
    K = new Int32Array(nu * nv).fill(-1),
    done = new Uint8Array(nu * nv),
    out = [];
  for (let j = 0; j < nv; j++)
    for (let i = 0; i < nu; i++) {
      const u = (U[i] + U[i + 1]) / 2,
        v = (V[j] + V[j + 1]) / 2;
      for (const a of all) if (u > a.u0 && u < a.u1 && v > a.v0 && v < a.v1) K[j * nu + i] = a.k;
    }
  for (let j = 0; j < nv; j++)
    for (let i = 0; i < nu; i++) {
      const k = K[j * nu + i];
      if (k === -2 || done[j * nu + i]) continue;
      let a = i + 1,
        b = j + 1;
      while (a < nu && K[j * nu + a] === k && !done[j * nu + a]) a++;
      grow: for (; b < nv; b++) for (let c = i; c < a; c++) if (K[b * nu + c] !== k || done[b * nu + c]) break grow;
      for (let y = j; y < b; y++) for (let x = i; x < a; x++) done[y * nu + x] = 1;
      out.push({ u0: U[i], v0: V[j], u1: U[a], v1: V[b], k });
    }
  return out;
}
/** Emits tiles without T-junctions (corners of neighbours are inserted as vertices, so no pixel can shine through). set(k) chooses the look, put(u,v) adds a vertex. */
function emitTiles(mb, T, set, put, flip = false) {
  for (const t of T) {
    set(t.k);
    const { u0, v0, u1, v1 } = t,
      e = 1e-5,
      E = [[], [], [], []];
    for (const q of T)
      if (q !== t)
        for (const [u, v] of [
          [q.u0, q.v0],
          [q.u1, q.v0],
          [q.u1, q.v1],
          [q.u0, q.v1],
        ]) {
          if (u > u0 + e && u < u1 - e) {
            if (Math.abs(v - v0) < e) E[0].push(u);
            if (Math.abs(v - v1) < e) E[2].push(u);
          }
          if (v > v0 + e && v < v1 - e) {
            if (Math.abs(u - u1) < e) E[1].push(v);
            if (Math.abs(u - u0) < e) E[3].push(v);
          }
        }
    const s = E.map((l) => [...new Set(l)].sort((a, b) => a - b)),
      B = [
        [u0, v0],
        ...s[0].map((u) => [u, v0]),
        [u1, v0],
        ...s[1].map((v) => [u1, v]),
        [u1, v1],
        ...s[2].reverse().map((u) => [u, v1]),
        [u0, v1],
        ...s[3].reverse().map((v) => [u0, v]),
      ],
      tri = (a, b, c) => (flip ? mb.i3(a, c, b) : mb.i3(a, b, c));
    if (B.length === 4) {
      const k = B.map((q) => put(...q));
      tri(k[0], k[1], k[2]);
      tri(k[0], k[2], k[3]);
    } else {
      const c = put((u0 + u1) / 2, (v0 + v1) / 2),
        k = B.map((q) => put(...q));
      k.forEach((a, i) => tri(c, a, k[(i + 1) % k.length]));
    }
  }
}

// ================================================================================================ colours
const PAL = {
  wall: [0xf4f1ea, 0xede7db, 0xe3e8ec, 0xd8e2ea, 0xf2e4d0, 0xe9d9c3, 0xdce6e2, 0xcfdce8],
  warm: [0xd98b66, 0xc8705a, 0xe2a77a, 0xb9695a, 0xebc49a],
  glass: [0x9cc7ea, 0xb5d8f2, 0x7fb2e0, 0xa9d3e8, 0xc9e4f4],
  pastel: [0xf6d9d2, 0xf7e6b8, 0xcfe6d6, 0xcfe0f2, 0xe4d8ee, 0xf3cfae, 0xbfe0e2],
  old: [0xb98a5e, 0xd3ae82, 0x9f7a56, 0xe6d6ba, 0xf0e6d2],
  worn: [0xd9d2c4, 0xc9cbc6, 0xd8c6ac, 0xc4d0cc, 0xd2b8a4, 0xe0d9cb],
  plant: [0xd5dbe0, 0xc6d3dd, 0xe4dfd2, 0xbfcfc8, 0xd9c6b0, 0xb9c9da],
  trim: [0xf6f4ee, 0xe9ecee, 0xd3dade, 0xf2ebdc],
  dark: [0x55657e, 0x6b5a50, 0x4a5a74, 0x7d6e60],
  accent: [0xe5522f, 0x2f7fc9, 0xf2b33c, 0x3f9a78, 0xd8688a, 0x5b6fb5, 0xef8a4a, 0x35a3a8],
  flat: [0xc3ccd2, 0xb5c0c8, 0xd3d8d8, 0x9dbfa2, 0xa9c4d8],
  tile: [0x5f6f88, 0x7a6a78, 0x4f6a72, 0xb5614c, 0x8c5f4e, 0x6e8a78],
  metal: [0x7f93a8, 0x9fb4c4, 0x6f9a94, 0xb9745e, 0xcdd6dc, 0x8fa6c2],
};
const WALLS = {
  house: ['wall', 'wall', 'wall', 'pastel'],
  apartment: ['wall', 'wall', 'warm', 'pastel'],
  office: ['wall', 'wall', 'glass'],
  glass: ['glass'],
  shop: ['wall', 'pastel', 'warm', 'pastel'],
  old: ['old', 'old', 'wall'],
  poor: ['worn', 'worn', 'pastel'],
  industrial: ['plant', 'plant', 'worn'],
  brick: ['warm'],
  civic: ['wall'],
  pastel: ['pastel'],
  hk: ['pastel', 'worn', 'wall'],
};
/** Small random variation of a colour; never brighter than F8F6F0. k = 0.05 is about +-6 %. */
export function vary(rng, hex, k = 0.05) {
  const m = rng.f(-k, k),
    c = (s, top) => clamp(Math.round(((hex >> s) & 255) * (1 + m + rng.f(-k, k) * 0.4)), 0, top) << s;
  return c(16, 248) | c(8, 246) | c(0, 240);
}
/** Colours of one building: { wall, wall2 (second volume or base), trim, accent, dark, frame, door, base }. 16 numbers from rng. */
export function wallColors(rng, group = 'apartment') {
  const g = WALLS[group] || WALLS.apartment,
    wall = vary(rng, rng.pick(PAL[rng.pick(g)])),
    alt = vary(rng, rng.pick(PAL[rng.pick(g)]));
  return {
    wall,
    wall2: mixHex(wall, alt, 0.6),
    trim: rng.pick(PAL.trim),
    accent: rng.pick(PAL.accent),
    dark: rng.pick(PAL.dark),
    frame: rng.pick([0xf4f4f0, 0xf4f4f0, 0xc3ccd4, 0x7d6e60, 0x55657e]),
    door: rng.pick([0x8f6a4a, 0x6f8aa6, 0x5f8a78, 0xb5614c, 0xd9d5cb, 0x5f6f88]),
    base: mixHex(wall, 0x9fa8b2, 0.45),
  };
}
/** Roof colours: { flat, tile, metal, garden }. 12 numbers from rng. */
export function roofColors(rng, group = 'any') {
  const t =
    group === 'old'
      ? [0x5f6f88, 0x5a6a7e, 0x4f6a72, 0x6b7484]
      : group === 'red'
        ? [0xb5614c, 0xc0705a, 0x8c5f4e]
        : PAL.tile;
  return {
    flat: vary(rng, rng.pick(PAL.flat), 0.04),
    tile: vary(rng, rng.pick(t)),
    metal: vary(rng, rng.pick(PAL.metal)),
  };
}

// ================================================================================================ ground, lot base
export const YARD = {
  paving: [0xd9d7d0, M.PAVING],
  stone: [0xc9ced0, M.STONE],
  brick: [0xcf9c80, M.PAVING, 1],
  plaza: [0xe2d8c8, M.PAVING, 2],
  setts: [0xc3c8cc, M.PAVING, 3],
  concrete: [0xcfd4d6, M.CONCRETE],
  asphalt: [0x9aa1ab, M.ASPHALT],
  grass: [0x9dcf76, M.GRASS],
  soil: [0xb39a7a, M.SOIL],
  gravel: [0xd3cfc4, M.GRAVEL],
  sand: [0xe8dcb8, M.SAND],
  wood: [0xc79a6c, M.WOOD],
  water: [0x7cc4e8, M.WATER_STILL],
  court: [0x7fb39a, M.COURT],
  tile: [0xe6ddd0, M.TILE_SMALL],
};
/** One colour for the whole ground of an open lot on lod 2 (lotBase with open: 'mix'): the mean of its yards, with the pattern of the largest. */
function mixGround(o, A) {
  const Y = (o.yards || []).map((y) => ({ ...y, w: Math.max(0, (y.x1 - y.x0) * (y.z1 - y.z0)) })),
    s = Y.reduce((a, y) => a + y.w, 0),
    L = [{ kind: o.kind, hex: o.hex, mat: o.mat, w: Math.max(0.05 * A, A - s) }, ...Y],
    T = L.reduce((a, y) => a + y.w, 0),
    c = [16, 8, 0].map((k) =>
      Math.round(L.reduce((a, y) => a + (((y.hex ?? (YARD[y.kind] || YARD.paving)[0]) >> k) & 255) * y.w, 0) / T),
    ),
    m = L.reduce((a, y) => (y.w > a.w ? y : a));
  return { kind: m.kind, mat: m.mat, hex: (c[0] << 16) | (c[1] << 8) | c[2] };
}
const ground = (mb, a) => {
  const k = YARD[a.kind] || YARD.paving;
  mb.use(a.hex ?? k[0], a.mat ?? k[1], a.p0 ?? k[2] ?? 0);
};
/**
 * Ground areas side by side in one plane at height y. areas: [{x0,z0,x1,z1, kind | hex + mat}], later ones win where they overlap; base fills the rest
 * (false = nothing). holes: rectangles that stay open, for example the footprint of the house.
 */
export function yards(mb, x0, z0, x1, z1, y, areas = [], base = { kind: 'paving' }, holes = []) {
  const uv = (a) => ({ u0: a.x0, v0: a.z0, u1: a.x1, v1: a.z1 }),
    T = tileRect(x0, z0, x1, z1, areas.map(uv), holes.map(uv)).filter((t) => t.k >= 0 || base);
  emitTiles(
    mb,
    T,
    (k) => ground(mb, k < 0 ? base : areas[k]),
    (x, z) => mb.v(x, y, z, 0, 1, 0, x, z),
    true,
  );
  return mb;
}
/** n steps climbing towards -z: first riser at z, height r, tread t. treads = number of treads drawn (n - 1 when the last one is the floor above). */
function steps(mb, x0, x1, z, y, n, r, t, treads = n) {
  for (let i = 0; i < n; i++) {
    mb.box(x0, y + i * r, z - i * t, x1, y + (i + 1) * r, z - i * t, 'Z');
    if (i < treads) mb.box(x0, y, z - (i + 1) * t, x1, y + (i + 1) * r, z - i * t, 'Y');
  }
}
const sideTri = (mb, x, dir, p) => {
  const q = p.map(([z, y]) => [x, y, z]);
  if (dir > 0) q.reverse();
  if (q.length === 3) mb.tri(...q);
  else mb.quad(...q);
}; // p counter-clockwise in (z to the right, y up) = seen from -x
/**
 * Lot slab at y = 0 with foundation down to -b.drop and access from the street inside the front edge. Draws nothing on lod 2 (see open).
 * o: hex, mat, kind (YARD key) of the slab; yards = areas as in yards(); footprint = [box] left open under buildings; wall / wallMat of the foundation;
 *    rim: kerb round the edge (default on when the foundation is higher than 1.2 m, false = never), front = one gate or an array:
 *    room: free depth before the porch behind the gate; stairs and ramps never start under it;
 *    { kind: 'auto' | 'steps' | 'ramp' | 'side' (flight along the street) | 'sunk' (area at street level, for shops) | 'none', x0, x1, depth, maxDepth, rail }.
 *    open: the lot is mostly open ground: its slab is drawn on lod 2 as well, else masts and heaps would hang in the air there.
 * Returns { gateX, stairs, gates, depth, streetY }: gates = [[x0,x1]] in lot x, ready for fenceLot(); keep the building behind d/2 - depth.
 */
export function lotBase(b, mb, lod = 0, o = {}) {
  const X = b.w / 2,
    Z = b.d / 2,
    F = Math.min(0, b.front || 0),
    drop = Math.max(b.drop || 0, F < -0.3 ? 0.2 - F : 0),
    H = -F,
    want = o.front === false ? [] : [].concat(o.front ?? {}),
    G = [];
  if (H > 0.3)
    for (const g of want) {
      let kind = g.kind || 'auto',
        w = g.x1 !== undefined ? g.x1 - g.x0 : Math.min(kind === 'ramp' ? 3.2 : 2.2, b.w * 0.5),
        x0 = clamp(g.x0 ?? -w / 2, -X + 0.02, X - 0.8),
        x1 = Math.min(x0 + w, X - 0.02);
      const room = g.room ?? Infinity,
        maxD = Math.max(0.9, Math.min(g.maxDepth ?? 4.5, b.d * 0.45, room)),
        n = Math.max(2, Math.ceil(H / 0.175)),
        ls = n * 0.27 + 1.1;
      if (kind === 'none') continue;
      if (kind === 'auto') kind = (n - 1) * 0.26 <= maxD ? 'steps' : ls <= b.w - 0.6 ? 'side' : 'steps';
      let most = maxD;
      if (kind === 'ramp') {
        const f = Math.min(
          room,
          Z -
            Math.max(
              -Z,
              ...(o.footprint || []).filter((e) => e.x0 < x1 - 0.3 && e.x1 > x0 + 0.3 && e.z1 < Z).map((e) => e.z1),
            ) -
            1.5,
        );
        if (H / 0.3 > b.d * 0.72) kind = 'steps';
        else if (H / 0.3 > f) {
          kind = 'steps';
          most = Math.max(0.9, f);
        }
      } // a ramp of 30 % would leave the lot at the back or run in under the porch
      if (kind === 'steps' && !g.fix && (n - 1) * (g.tmin ?? 0.2) > most + 0.15 && ls <= b.w - 0.6) {
        const c = clamp((x0 + x1) / 2 - ls / 2, -X + 0.02, X - 0.02 - ls);
        if (
          !G.some((e) => c < e.x1 + 0.05 && c + ls > e.x0 - 0.05) &&
          !want.some((e) => e !== g && e.x1 !== undefined && c < e.x1 + 0.05 && c + ls > e.x0 - 0.05)
        )
          kind = 'side';
      } // no room in front of the door: a flight along the street
      if (kind === 'side' && ls > b.w - 0.1) kind = 'steps';
      const q = { kind, n, r: H / n, t: 0.29, cx: (x0 + x1) / 2, rail: g.rail };
      if (kind === 'steps') {
        q.t = clamp(most / (n - 1), g.tmin ?? 0.2, 0.31);
        q.depth = (n - 1) * q.t;
      } else if (kind === 'ramp')
        q.depth = clamp(g.depth ?? H / 0.15, Math.min(H / 0.3, b.d * 0.7), Math.max(maxD, H / 0.3));
      else if (kind === 'sunk') q.depth = clamp(g.depth ?? 2, 0.3, b.d - 0.3);
      else {
        // the upper end lies beside the door, so that the way from the last step to it is free; on a narrow lot in the middle
        q.depth = g.depth ?? 1.2;
        q.t = 0.27;
        q.land = ls - n * 0.27;
        const a = x0 + 0.1 - ls,
          c = x1 - 0.1,
          free = (u) =>
            u >= -X + 0.02 &&
            u + ls <= X - 0.02 &&
            ![...G, ...want].some((e) => e !== g && e.x1 !== undefined && u < e.x1 + 0.05 && u + ls > e.x0 - 0.05),
          l = free(a),
          m = free(c);
        if (l || m) {
          q.dir = l && (!m || q.cx >= 0) ? 1 : -1;
          x0 = q.dir > 0 ? a : c;
        } else {
          q.dir = q.cx > 0 ? -1 : 1;
          x0 = clamp(q.cx - ls / 2, -X + 0.02, X - 0.02 - ls);
        }
        x1 = x0 + ls;
      }
      const hit = (u) =>
        u < -X + 0.019 || u + x1 - x0 > X - 0.019 || G.some((e) => u < e.x1 + 0.05 && u + x1 - x0 > e.x0 - 0.05);
      if (hit(x0)) {
        // the place is taken (a sunk parking bay in front of the door): beside it, as near as possible, down to 0.9 m wide
        if (kind === 'side') {
          kind = q.kind = 'steps';
          x0 = clamp(g.x0 ?? -w / 2, -X + 0.02, X - 0.8);
          x1 = Math.min(x0 + w, X - 0.02);
          q.cx = (x0 + x1) / 2;
          q.t = clamp(most / (n - 1), g.tmin ?? 0.2, 0.31);
          q.depth = (n - 1) * q.t;
          delete q.land;
          delete q.dir;
        } // no room for the flight along the street
        if (kind === 'steps' && hit(x0))
          for (const k of [x1 - x0, 1.1, 0.9]) {
            if (k > x1 - x0 + 1e-6) continue;
            const at = G.flatMap((e) => [e.x1 + 0.06, e.x0 - 0.06 - k])
              .filter(
                (u) => u >= -X + 0.02 && u + k <= X - 0.02 && !G.some((e) => u < e.x1 + 0.05 && u + k > e.x0 - 0.05),
              )
              .sort((a, c) => Math.abs(a - x0) - Math.abs(c - x0));
            if (at.length) {
              x0 = at[0];
              x1 = x0 + k;
              q.cx = x0 + k / 2;
              break;
            }
          }
        if (G.some((e) => x0 < e.x1 + 0.05 && x1 > e.x0 - 0.05)) continue;
      }
      q.x0 = x0;
      q.x1 = x1;
      G.push(q);
    }
  G.sort((a, c) => a.x0 - c.x0);
  const gx = want[0]?.x1 !== undefined ? (want[0].x0 + want[0].x1) / 2 : 0,
    ret = {
      gateX: G[0] ? (G[0].kind === 'side' ? G[0].cx : (G[0].x0 + G[0].x1) / 2) : gx,
      stairs: G,
      gates: G.length ? G.map((g) => [g.x0, g.x1]) : want.filter((g) => g.x1 !== undefined).map((g) => [g.x0, g.x1]),
      depth: Math.max(0, ...G.map((g) => g.depth)),
      streetY: F,
    };
  if (lod > 1) {
    if (o.open && drop > 0.35)
      (ground(mb, o.open === 'mix' ? mixGround(o, b.w * b.d) : { kind: o.kind, hex: o.hex, mat: o.mat }),
        mb.box(-X, -drop, -Z, X, 0, Z, 'xXzZY'));
    return ret;
  }
  yards(mb, -X, -Z, X, Z, 0, o.yards, { kind: o.kind, hex: o.hex, mat: o.mat }, [
    ...G.map((g) => ({ x0: g.x0, x1: g.x1, z0: Z - g.depth, z1: Z + 1 })),
    ...(o.footprint || []),
  ]);
  if (drop < 0.01) return ret;
  const big = drop > 1.2,
    wall = () =>
      mb.use(
        o.wall ?? (big ? 0xc4ccd0 : 0xc2c8cc),
        o.wallMat ?? (big ? (b.seed & 1 ? M.TATAMI_STONE : M.CONCRETE) : M.CONCRETE),
      ),
    dark = mixHex(o.wall ?? 0xcfd5d8, 0xffffff, 0.15);
  wall();
  mb.box(-X, -drop, -Z, X, 0, Z, 'xXz');
  let x = -X;
  for (const g of G) {
    if (g.x0 > x + 1e-3) mb.box(x, -drop, Z, g.x0, 0, Z, 'Z');
    x = g.x1;
    if (g.kind !== 'side' && drop > H + 0.01) mb.box(g.x0, -drop, Z, g.x1, F, Z, 'Z');
  }
  if (X > x + 1e-3) mb.box(x, -drop, Z, X, 0, Z, 'Z');
  for (const g of G) {
    const { x0, x1, n, r, t, depth } = g,
      zc = Z - depth;
    wall();
    if (g.kind === 'steps') {
      for (const e of [0, 1])
        sideTri(mb, e ? x1 : x0, e ? -1 : 1, [
          [zc, -r],
          [Z, F],
          [Z, 0],
          [zc, 0],
        ]);
      mb.use(dark, M.CONCRETE);
      if (lod) {
        mb.quad([x0, F, Z], [x1, F, Z], [x1, 0, zc], [x0, 0, zc]);
      } else steps(mb, x0, x1, Z, F, n, r, t, n - 1);
    } else if (g.kind === 'ramp') {
      for (const e of [0, 1])
        sideTri(mb, e ? x1 : x0, e ? -1 : 1, [
          [zc, 0],
          [Z, F],
          [Z, 0],
        ]);
      mb.use(o.rampHex ?? 0xb9c0c6, M.CONCRETE).quad([x0, F, Z], [x1, F, Z], [x1, 0, zc], [x0, 0, zc]);
    } else if (g.kind === 'sunk') {
      hollow(mb, x0, F, zc, x1, 0, Z, 'xXz');
      mb.use(o.hex ?? 0xd9d7d0, o.mat ?? M.PAVING).box(x0, F, zc, x1, F, Z, 'Y');
    } else {
      // flight along the street; built climbing towards +x, turned round for the other direction (then back and front swap)
      const U = g.dir > 0 ? (u) => x0 + u : (u) => x1 - u,
        bx = (u0, u1, y0, y1, z, f) => mb.box(Math.min(U(u0), U(u1)), y0, z, Math.max(U(u0), U(u1)), y1, z, f),
        L = x1 - x0,
        l = g.land,
        step = (i) => l + i * t;
      const q = [
        [U(0), F],
        [U(l), F],
        [U(L), -r],
        [U(L), 0],
        [U(0), 0],
      ].map(([a, y]) => [a, y, zc]);
      if (g.dir < 0) q.reverse();
      for (let k = 1; k < 4; k++) mb.tri(q[0], q[k], q[k + 1]);
      bx(0, l, -drop, F, Z, 'Z');
      for (let i = 0; i < n - 1; i++) bx(step(i), step(i + 1), -drop, F + (i + 1) * r, Z, 'Z');
      bx(step(n - 1), L, -drop, 0, Z, 'Z');
      mb.box(U(0), F, zc, U(0), 0, Z, g.dir > 0 ? 'X' : 'x');
      mb.use(dark, M.CONCRETE).box(Math.min(U(0), U(l)), F, zc, Math.max(U(0), U(l)), F, Z, 'Y');
      for (let i = 0; i < n; i++) {
        mb.box(U(step(i)), F + i * r, zc, U(step(i)), F + (i + 1) * r, Z, g.dir > 0 ? 'x' : 'X');
        mb.box(
          Math.min(U(step(i)), U(step(i + 1))),
          F + (i + 1) * r,
          zc,
          Math.max(U(step(i)), U(step(i + 1))),
          F + (i + 1) * r,
          Z,
          'Y',
        ); /* both heights the same: box() sorts them */
      }
    }
    if (!lod && g.rail !== false && H > 0.6 && g.kind !== 'sunk') {
      const c = o.railHex ?? 0x8b99a8,
        slope = (zz, xa, ya, xb, yb, along) => {
          const p = (k) => {
            const a = lerp(xa, xb, k),
              y = lerp(ya, yb, k);
            return along ? [a, y, zz] : [zz, y, a];
          };
          beam(
            mb.use(c, M.PLAIN),
            p(0.03).map((v, i) => (i === 1 ? v + 0.88 : v)),
            p(0.97).map((v, i) => (i === 1 ? v + 0.88 : v)),
            0.05,
            0.05,
          );
          const m = g.kind === 'side' ? n : n - 1;
          for (const e of [0, m >> 1, m - 1]) {
            const q = p((e + 0.5) / m);
            rod(mb, q[0], q[1] - 0.1, q[1] + 0.87, q[2], 0.022);
          }
        };
      if (g.kind === 'steps') {
        slope(x0 + 0.08, Z, F + r, zc, 0);
        if (x1 - x0 > 1.4) slope(x1 - 0.08, Z, F + r, zc, 0);
      } else if (g.kind === 'side') {
        const a = g.dir > 0 ? x0 + g.land : x1 - g.land,
          e = g.dir > 0 ? x1 : x0;
        slope(Z - 0.08, a, F + r, e, 0, true);
      }
    }
  }
  if (!lod && (o.rim ?? big)) {
    const w = 0.2,
      e = w / 2,
      p = [
        [-X + e, Z - e],
        [X - e, Z - e],
        [X - e, -Z + e],
        [-X + e, -Z + e],
      ],
      c = cutPath(
        p,
        G.map((g) => [g.x0 + X - e, g.x1 + X - e]),
        true,
      );
    mb.use(typeof o.rim === 'number' ? o.rim : 0xdde2e5, M.CONCRETE);
    for (const q of c.solid) strip(mb, q, w, 0, 0.085, { closed: c.whole });
  } // 85 mm: door steps are 100 mm high
  return ret;
}

// ================================================================================================ fences and yard furniture
/** An open path with both ends moved outwards by e: a coping stands out over the ends of its wall instead of sharing their plane. */ const longer =
  (p, e) => {
    const f = (a, b) => {
        const l = Math.hypot(a[0] - b[0], a[1] - b[1]) || 1;
        return [a[0] + ((a[0] - b[0]) / l) * e, a[1] + ((a[1] - b[1]) / l) * e];
      },
      n = p.length;
    return n < 2 ? p : [f(p[0], p[1]), ...p.slice(1, -1), f(p[n - 1], p[n - 2])];
  };
const FENCE = {
  block: 0xcdd2d2,
  brick: 0xc98468,
  metal: 0x8b99a8,
  bars: 0x6f7f92,
  wood: 0xb98a5e,
  bamboo: 0xd8be86,
  hedge: 0x5ba35a,
  mesh: 0x9db0b8,
  stone: 0xb9c0c2,
  pipe: 0xf2f2ee,
  picket: 0xf4f2ea,
  plaster: 0xf2ece0,
};
/**
 * Fence along [[x,z],...] standing on height y. The street or public side is on the right of the heading.
 * o: kind 'block' | 'brick' | 'stone' | 'plaster' (tiled coping) | 'metal' (slats) | 'bars' | 'mesh' | 'wood' | 'bamboo' | 'picket' | 'hedge' | 'pipe', h, hex, cap (coping colour),
 *    gates [[s0,s1]] metres along the path, closed, piers (gate posts, default on for walls). Returns the gate openings [{x0,z0,x1,z1}] for gate().
 */
export function fence(mb, pts, y, o = {}, lod = 0) {
  const kind = FENCE[o.kind] ? o.kind : 'block',
    hex = o.hex ?? FENCE[kind],
    h = o.h ?? { hedge: 1.3, pipe: 0.9, mesh: 1.8, stone: 1.1, picket: 0.95, metal: 1.2, bars: 1.4 }[kind] ?? 1.5,
    c = cutPath(pts, o.gates, o.closed),
    cl = o.closed && c.whole,
    S = { closed: cl };
  if (lod > 1) return c.gates;
  for (const p of c.solid) {
    const solid = (w, y1, mat, cap, cw, ch) => {
      mb.use(hex, mat);
      if (lod) return strip(mb, p, w, y, y + y1, S);
      strip(mb, p, w, y, y + y1 - ch, { ...S, top: false });
      mb.use(cap, M.CONCRETE);
      return strip(mb, p, cw, y + y1 - ch, y + y1, { ...S, bottom: true });
    };
    const run = (step, fn) => {
      for (const q of posts(p, step, cl)) fn(q);
    };
    const pw = kind === 'brick' || kind === 'stone' || kind === 'plaster' ? 0.42 : 0.28,
      piers = !c.whole && !cl && o.piers !== false && /block|brick|stone|metal|bars|plaster/.test(kind);
    if (piers && plen(p) < pw / 2 + 0.03) {
      /* a stump that ends inside or just at its gate post: the post alone */
    } else if (kind === 'block') solid(0.12, h, M.BRICK, o.cap ?? mixHex(hex, 0xffffff, 0.35), 0.18, 0.07);
    else if (kind === 'brick') solid(0.22, h, M.BRICK, o.cap ?? 0xe6dfd2, 0.32, 0.09);
    else if (kind === 'plaster') {
      mb.use(hex, M.PLASTER);
      if (lod) {
        strip(mb, p, 0.24, y, y + h, S);
        continue;
      }
      strip(mb, p, 0.24, y + 0.35, y + h - 0.235, { ...S, top: false });
      mb.use(0xb9c0c2, M.STONE);
      strip(mb, p, 0.34, y, y + 0.35, S);
      mb.use(o.cap ?? 0x5f6f88, M.ROOF_TILE);
      sweep(
        mb,
        cl ? p : longer(p, 0.025),
        [
          [-0.32, h - 0.2],
          [-0.32, h - 0.14],
          [0, h + 0.08],
          [0.32, h - 0.14],
          [0.32, h - 0.2],
          [0.12, h - 0.235],
          [-0.12, h - 0.235],
          [-0.32, h - 0.2],
        ],
        { ...S, y },
      );
    } // hollow underneath: no level face that could meet the one of a machine or a board
    else if (kind === 'stone') {
      mb.use(hex, M.TATAMI_STONE);
      sweep(
        mb,
        p,
        [
          [-0.26, 0],
          [-0.2, h],
          [0.2, h],
          [0.26, 0],
        ],
        { ...S, y },
      );
    } else if (kind === 'hedge') {
      mb.use(hex, M.LEAVES);
      const w = o.w ?? 0.32;
      sweep(
        mb,
        p,
        lod
          ? [
              [-w, 0],
              [-w, h],
              [w, h],
              [w, 0],
            ]
          : [
              [-w * 0.8, 0],
              [-w * 1.08, h * 0.3],
              [-w, h * 0.86],
              [-w * 0.6, h],
              [w * 0.6, h],
              [w, h * 0.86],
              [w * 1.08, h * 0.3],
              [w * 0.8, 0],
            ],
        { ...S, y },
      );
    } else if (lod) {
      if (kind === 'wood' || kind === 'bamboo' || kind === 'metal')
        strip(mb.use(hex, kind === 'metal' ? M.PLAIN : M.WOOD), p, 0.08, y, y + h, S);
    } else if (kind === 'wood') {
      mb.use(hex, M.WOOD);
      strip(mb, p, 0.05, y + 0.06, y + h - 0.05, { ...S, top: false, bottom: true });
      mb.use(mixHex(hex, 0x6b4f3a, 0.35), M.WOOD);
      strip(mb, p, 0.13, y + h - 0.05, y + h, { ...S, bottom: true });
      run(2, (q) => post(mb, q, y, h - 0.05, 0.1, 0.1, 'xXzZ'));
    } else if (kind === 'bamboo') {
      mb.use(hex, M.WOOD);
      strip(mb, p, 0.05, y + 0.05, y + h - 0.04, { ...S, top: false });
      mb.use(mixHex(hex, 0x8f6a4a, 0.3));
      for (const k of [0.22, 0.55]) strip(mb, p, 0.1, y + h * k, y + h * k + 0.05, { ...S, bottom: true });
      strip(mb, p, 0.12, y + h - 0.07, y + h, { ...S, bottom: true });
      mb.use(0x7d5f45, M.WOOD);
      run(1.8, (q) => post(mb, q, y, h - 0.07, 0.13, 0.13, 'xXzZ'));
    } else if (kind === 'picket') {
      mb.use(hex, M.PLAIN);
      for (const k of [0.25, 0.7]) strip(mb, p, 0.03, y + h * k, y + h * k + 0.07, { ...S, bottom: true, off: -0.03 });
      run(0.17 * Math.max(1, plen(p) / 9), (q) =>
        at(mb, q.x, y, q.z, q.yaw, () => {
          mb.quad([-0.045, 0.06, 0.02], [0.045, 0.06, 0.02], [0.045, h, 0.02], [-0.045, h, 0.02]);
          mb.quad([0.045, 0.06, 0], [-0.045, 0.06, 0], [-0.045, h, 0], [0.045, h, 0]);
        }),
      );
    } else if (kind === 'pipe') {
      mb.use(hex, M.PLAIN);
      for (const k of [0.5, 0.97]) strip(mb, p, 0.05, y + h * k - 0.05, y + h * k, { ...S, bottom: true });
      run(1.8, (q) => mb.cyl(q.x, y, q.z, 0.045, h * 0.97 - 0.05, 6, { cap: false }));
    } else if (kind === 'mesh') {
      mb.use(hex, M.MESH);
      sheet(mb, p, y + 0.08, y + h - 0.02, cl);
      mb.use(mixHex(hex, 0xffffff, 0.3), M.PLAIN);
      strip(mb, p, 0.05, y + h - 0.04, y + h, { ...S, bottom: true });
      run(2.4, (q) => mb.cyl(q.x, y, q.z, 0.035, h - 0.04, 5, { cap: false }));
    } else {
      // metal, bars: low concrete base with an aluminium fence on it
      const g = Math.min(o.base ?? 0.3, h * 0.4);
      mb.use(o.baseHex ?? 0xcdd2d2, M.CONCRETE);
      strip(mb, p, 0.12, y, y + g, S);
      mb.use(hex, M.PLAIN);
      run(2, (q) => post(mb, q, y + g, h - g - 0.05, 0.06, 0.06, 'xXzZ'));
      strip(mb, p, 0.09, y + h - 0.05, y + h, { ...S, bottom: true });
      if (kind === 'metal') {
        const n = Math.max(2, Math.round((h - g) / 0.2));
        for (let i = 0; i < n; i++) {
          const a = y + g + 0.05 + ((h - g - 0.14) * i) / n;
          strip(mb, p, 0.02, a, a + ((h - g - 0.14) / n) * 0.72, { ...S, bottom: true });
        }
      } else {
        strip(mb, p, 0.03, y + g + 0.08, y + g + 0.12, { ...S, bottom: true });
        run(Math.max(0.15, plen(p) / 56), (q) => rod(mb, q.x, y + g, y + h - 0.05, q.z, 0.013));
      }
    }
    if (piers) {
      const w = pw;
      for (const g of c.gates)
        for (const e of [
          [g.x0, g.z0],
          [g.x1, g.z1],
        ])
          if ([p[0], p[p.length - 1]].some((q) => Math.hypot(q[0] - e[0], q[1] - e[1]) < 0.02)) {
            const q = { x: e[0], z: e[1], yaw: Math.atan2(g.z0 - g.z1, g.x1 - g.x0) };
            mb.use(
              kind === 'metal' || kind === 'bars' ? 0xd3d8da : hex,
              kind === 'brick' ? M.BRICK : kind === 'stone' ? M.STONE : M.PLASTER,
            );
            post(mb, q, y, h + 0.12, w);
            if (kind !== 'stone') {
              mb.use(o.cap ?? 0xe3e6e6, M.CONCRETE);
              at(mb, q.x, y + h + 0.12, q.z, q.yaw, () => mb.cbox(0, 0, 0, w + 0.08, 0.06, w + 0.08, 'xXyYzZ'));
            }
          }
    }
  }
  return c.gates;
}
const plen = (p) => {
  let s = 0;
  for (let i = 1; i < p.length; i++) s += Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]);
  return s;
};
/** Fence round the lot b, `inset` metres inside its edge. sides: any of 'f' 'r' 'b' 'l' that follow each other (default all). gates [[x0,x1]] on the front in lot x. Other options as fence(). */
export function fenceLot(mb, b, o = {}, lod = 0) {
  const e = Math.max(o.inset ?? 0.2, o.kind === 'hedge' ? (o.w ?? 0.32) * 1.08 + 0.02 : 0),
    X = b.w / 2 - e,
    Z = b.d / 2 - e,
    s = o.sides ?? 'frbl',
    C = [
      [-X, Z],
      [X, Z],
      [X, -Z],
      [-X, -Z],
    ],
    g = (o.gates || []).map(([a, c]) => [a + X, c + X]),
    y = o.y ?? 0;
  if (s.length === 4) return fence(mb, C, y, { ...o, gates: g, closed: true }, lod);
  let k = [...'frbl'].findIndex((c, i, a) => s.includes(c) && !s.includes(a[(i + 3) % 4]));
  const p = [C[k]];
  for (let i = 0; i < 4 && s.includes('frbl'[(k + i) % 4]); i++) p.push(C[(k + i + 1) % 4]);
  const f = 'frbl'.indexOf('f'),
    off = k === f ? 0 : plen(p.slice(0, ((4 - k) % 4) + 1));
  return fence(mb, p, y, { ...o, gates: s.includes('f') ? g.map((q) => [q[0] + off, q[1] + off]) : [] }, lod);
}
/** Gate leaf between (x0,z0) and (x1,z1) (take them from fence()). kind 'bars' | 'slats' | 'wood' | 'slide' (car gate with wheels), h, hex, open 0..1 (swings inwards), leaves 1 | 2. */
export function gate(mb, g, y, { kind = 'bars', h = 1.2, hex = 0x6f7f92, open = 0, leaves } = {}, lod = 0) {
  if (lod) return;
  onWall(mb, g.x0, g.z0, g.x1, g.z1, (L0) => {
    const m = 0.29,
      L = L0 - 2 * m,
      n = leaves ?? (L > 1.5 && kind !== 'slide' ? 2 : 1),
      w = L / n - 0.02;
    if (w < 0.2) return;
    for (let k = 0; k < n; k++)
      at(mb, k ? L0 - m : m, y + 0.06, 0, 0, () => {
        const s = k ? -1 : 1;
        mb.rotateY(s * open * 1.4);
        const X = (a) => (k ? -a : a),
          bx = (a, y0, b2, y1, d, f) => mb.box(Math.min(X(a), X(b2)), y0, -d, Math.max(X(a), X(b2)), y1, d, f);
        mb.use(hex, kind === 'wood' ? M.WOOD : M.PLAIN);
        bx(0, 0, 0.06, h, 0.03, 'xXyYzZ');
        bx(w - 0.06, 0, w, h, 0.03, 'xXyYzZ');
        bx(0.06, h - 0.06, w - 0.06, h, 0.025, 'yYzZ');
        bx(0.06, 0.06, w - 0.06, 0.12, 0.025, 'yYzZ');
        if (kind === 'wood') bx(0.06, 0.12, w - 0.06, h - 0.06, 0.012, 'zZ');
        else if (kind === 'slats') {
          const c = Math.max(2, Math.round(h / 0.2));
          for (let i = 0; i < c; i++) {
            const a = 0.14 + ((h - 0.22) * i) / c;
            bx(0.06, a, w - 0.06, a + ((h - 0.22) / c) * 0.6, 0.01, 'yYzZ');
          }
        } else {
          const c = clamp(Math.round(w / 0.16), 2, 22);
          for (let i = 1; i < c; i++) rod(mb, X(0.06 + ((w - 0.12) * i) / c), 0.12, h - 0.06, 0, 0.012);
        }
        if (kind === 'slide') {
          mb.use(0x55657e, M.PLAIN);
          for (const a of [0.25, w - 0.25])
            at(mb, X(a), 0.03, 0.05, 0, () => {
              disc(mb, 0, 0, 0, 0.06, 6);
            });
        }
      });
  });
}
/** Carport over a rectangle, posts on the left side (or both: posts 'both'). kind 'arc' | 'flat' | 'wood'. h = height at the posts. */
export function carport(
  mb,
  x0,
  z0,
  x1,
  z1,
  y,
  { kind = 'arc', h = 2.25, hex = 0x8b99a8, roof, posts: ps = 'left' } = {},
  lod = 0,
) {
  if (lod > 1) return;
  const w = x1 - x0,
    wood = kind === 'wood',
    c = roof ?? (wood ? 0xb98a5e : 0xb7d2e6);
  mb.use(c, wood ? M.WOOD : kind === 'arc' ? M.GLASS : M.METAL_PANEL);
  if (kind === 'arc') {
    const n = lod ? 2 : 5,
      P = (i) => {
        const t = i / n;
        return [x0 + w * t, y + h + 0.1 + 0.34 * Math.sin(t * 2.4 + 0.15)];
      };
    for (let i = 0; i < n; i++) {
      const a = P(i),
        b = P(i + 1);
      mb.quad([a[0], a[1], z1], [b[0], b[1], z1], [b[0], b[1], z0], [a[0], a[1], z0]);
      mb.quad([a[0], a[1], z0], [b[0], b[1], z0], [b[0], b[1], z1], [a[0], a[1], z1]);
    }
  } else mb.box(x0, y + h + 0.1, z0, x1, y + h + 0.22, z1, 'xXyYzZ');
  if (lod) return;
  mb.use(wood ? 0x8f6a4a : hex, wood ? M.WOOD : M.PLAIN);
  const t = wood ? 0.12 : 0.08,
    zs = [z0 + 0.35, z1 - 0.35],
    q = kind === 'arc' ? Math.sin(2.55) - Math.sin(0.15) : 0;
  for (const z of zs) {
    mb.cbox(x0 + 0.14, y, z, t, h - 0.02, t, 'xXzZ');
    if (ps === 'both') mb.cbox(x1 - 0.14, y, z, t, h - 0.02 + q * 0.34, t, 'xXzZ');
    beam(mb, [x0 + 0.05, y + h + 0.03, z], [x1 - 0.05, y + h + 0.03 + q * 0.34, z], t * 0.6, 0.1);
  }
}
/** Roofed bicycle stand along x, open towards +z; bikes are props. depth, fill 0..1. */
export function bikeShed(
  mb,
  x0,
  x1,
  z,
  y,
  { depth = 1.9, hex = 0x8b99a8, roof = 0xa9c4d8, fill = 0.7, roofed = true } = {},
  rng,
  lod = 0,
) {
  const r = own(rng, x0, x1, z);
  if (lod > 1) return;
  const L = x1 - x0,
    z1 = z + depth;
  if (roofed) {
    mb.use(roof, M.ROOF_METAL);
    const a = [x0, y + 2.05, z],
      b = [x1, y + 2.05, z],
      c = [x1, y + 2.4, z1],
      d = [x0, y + 2.4, z1];
    mb.quad(d, c, b, a);
    mb.quad(a, b, c, d);
    if (!lod) {
      mb.use(hex, M.PLAIN);
      for (const q of posts(
        [
          [x0 + 0.1, z + 0.12],
          [x1 - 0.1, z + 0.12],
        ],
        3,
      )) {
        mb.cbox(q.x, y, q.z, 0.08, 2.0, 0.08, 'xXzZ');
        beam(mb, [q.x, y + 2.02, q.z], [q.x, y + 2.34, z1 - 0.05], 0.05, 0.07);
      }
    }
  }
  const n = Math.floor((L - 0.3) / 0.6);
  if (!lod) mb.use(hex, M.PLAIN).box(x0 + 0.2, y, z + 0.5, x1 - 0.2, y + 0.09, z + 0.58, 'xXYzZ');
  for (let i = 0; i < n; i++) {
    const on = r.chance(fill),
      s = r.f(-0.06, 0.06);
    if (on) prop(mb, 'bicycle_parked', x0 + 0.45 + i * 0.6, y, z + 1.05 + s, r.chance(0.8) ? Math.PI : 0, 1, i + 1);
  }
}
/** Block of n mailboxes on a wall (wall frame, centre x, lower edge y). free: standing on two legs, y = floor. */
export function mailboxes(mb, x, y, z, n = 6, { hex = 0xc9d2d8, cols, free = false } = {}, lod = 0) {
  if (lod) return;
  const c = cols ?? Math.min(n, Math.max(2, Math.ceil(Math.sqrt(n * 1.6)))),
    r = Math.ceil(n / c),
    w = 0.3,
    h = 0.24,
    W = c * w,
    b = free ? 0.55 : 0;
  if (free) {
    mb.use(0x7d8894, M.PLAIN);
    for (const s of [-1, 1]) mb.cbox(x + s * (W / 2 - 0.1), y, z + 0.14, 0.06, b, 0.06, 'xXzZ');
  }
  mb.use(hex, M.METAL_PANEL).box(
    x - W / 2 - 0.03,
    y + b,
    z,
    x + W / 2 + 0.03,
    y + b + r * h + 0.06,
    z + 0.26,
    free ? 'xXyYzZ' : 'xXyYZ',
  );
  for (let j = 0; j < r; j++)
    for (let i = 0; i < c && j * c + i < n; i++) {
      const X = x - W / 2 + i * w,
        Y = y + b + 0.03 + j * h;
      mb.use(mixHex(hex, 0xffffff, 0.35), M.PLAIN);
      quadZ(mb, X + 0.02, Y + 0.02, X + w - 0.02, Y + h - 0.06, z + 0.28);
      mb.use(0x55657e, M.PLAIN);
      quadZ(mb, X + 0.05, Y + h - 0.045, X + w - 0.05, Y + h - 0.015, z + 0.28);
    }
}
/** Rubbish collection corner: low walls on three sides, coloured bins and sacks. Opens towards +z. Size w x d. */
export function trashCorner(mb, x0, z0, w, d, y, { hex = 0xcdd2d2, h = 1.1 } = {}, rng, lod = 0) {
  const r = own(rng, x0, z0, w),
    x1 = x0 + w,
    z1 = z0 + d;
  if (lod) return;
  mb.use(hex, M.BRICK);
  strip(
    mb,
    [
      [x0 + 0.06, z1],
      [x0 + 0.06, z0 + 0.06],
      [x1 - 0.06, z0 + 0.06],
      [x1 - 0.06, z1],
    ],
    0.12,
    y,
    y + h,
  );
  let x = x0 + 0.2;
  const C = [0x4f9a78, 0x3f7fc4, 0xf2b33c, 0xd3d8da];
  while (x < x1 - 0.8) {
    const k = r.next(),
      b = r.f(0.55, 0.65);
    if (k < 0.65) {
      const c = r.pick(C),
        D = Math.min(0.7, d - 0.35);
      mb.use(c, M.PLAIN).box(x, y + 0.06, z0 + 0.2, x + b, y + 0.95, z0 + 0.2 + D, 'xXyzZ');
      mb.use(mixHex(c, 0x3a4660, 0.25)).box(
        x - 0.03,
        y + 0.95,
        z0 + 0.17,
        x + b + 0.03,
        y + 1.02,
        z0 + 0.25 + D,
        'xXyYzZ',
      );
    } else {
      mb.use(r.pick([0xf4f4f0, 0xbfe0f0, 0xf6e7a8]), M.PLAIN);
      mb.sphere(x + 0.28, y + 0.12, z0 + 0.5, 0.3, 6, 3, { half: true, sy: 1.15 });
    }
    x += b + 0.12;
  }
}
/** Steel or wooden garden shed, door towards +z. */
export function gardenShed(mb, x0, z0, w, d, y, { h = 2, hex = 0xcfd9d2, wood = false } = {}, lod = 0) {
  if (lod > 1) return;
  const x1 = x0 + w,
    z1 = z0 + d,
    t = mixHex(hex, 0x55657e, 0.45);
  mb.use(wood ? 0xb98a5e : hex, wood ? M.WOOD : M.CORRUGATED);
  const a = 0.1,
    Y0 = y + h,
    U = (z) => Y0 + 0.02 + (0.14 * (z - z0 + a)) / (d + 2 * a);
  mb.box(x0, y, z1, x1, U(z1), z1, 'Z');
  mb.box(x0, y, z0, x1, U(z0), z0, 'z');
  for (const [X, s] of [
    [x0, -1],
    [x1, 1],
  ])
    sideTri(mb, X, s, [
      [z0, y],
      [z1, y],
      [z1, U(z1)],
      [z0, U(z0)],
    ]);
  mb.use(t, M.ROOF_METAL);
  const q = (z, k) => [Y0 + 0.02 + k * 0.14, z];
  const [ya, za] = q(z1 + a, 1),
    [yb, zb] = q(z0 - a, 0);
  mb.quad([x0 - a, ya + 0.06, za], [x1 + a, ya + 0.06, za], [x1 + a, yb + 0.06, zb], [x0 - a, yb + 0.06, zb]);
  mb.quad([x0 - a, yb, zb], [x1 + a, yb, zb], [x1 + a, ya, za], [x0 - a, ya, za]);
  mb.quad([x0 - a, ya, za], [x1 + a, ya, za], [x1 + a, ya + 0.06, za], [x0 - a, ya + 0.06, za]);
  mb.quad([x1 + a, yb, zb], [x0 - a, yb, zb], [x0 - a, yb + 0.06, zb], [x1 + a, yb + 0.06, zb]);
  sideTri(mb, x0 - a, -1, [
    [zb, yb],
    [za, ya],
    [za, ya + 0.06],
    [zb, yb + 0.06],
  ]);
  sideTri(mb, x1 + a, 1, [
    [zb, yb],
    [za, ya],
    [za, ya + 0.06],
    [zb, yb + 0.06],
  ]);
  if (lod) return;
  mb.use(mixHex(hex, 0xffffff, 0.4), M.PLAIN).box(
    x0 + w * 0.12,
    y + 0.06,
    z1,
    x1 - w * 0.12,
    y + h - 0.2,
    z1 + 0.04,
    'xXyYZ',
  );
  mb.use(t, M.PLAIN);
  mb.box(x0 + w * 0.5 - 0.015, y + 0.1, z1 + 0.06, x0 + w * 0.5 + 0.015, y + h - 0.24, z1 + 0.06, 'Z');
  mb.box(x0 + w * 0.56, y + 0.9, z1 + 0.04, x0 + w * 0.6, y + 1.15, z1 + 0.08, 'xXyYZ');
}

// ================================================================================================ glass, windows, doors   (wall frame: plane z, outside +z)
const FR = 0xf4f4f0;
const cellSeed = (mb, a, b, c) => hashN(Math.round(a * 8), Math.round(b * 8), Math.round(c * 8), mb.seed) & 255;
/** Window glass facing +z that reflects the sky and lights up as one room at night. */
export function pane(mb, x0, y0, x1, y1, z, hex = 0xe6eef2) {
  const W = (x1 - x0) / 0.86,
    H = (y1 - y0) / 0.68,
    s = mb.seed;
  mb.setSeed(cellSeed(mb, x0 + x1, y0, z)).use(
    hex,
    M.CURTAIN_GRID,
    clamp(Math.round(W * 10), 1, 255),
    clamp(Math.round(H * 10), 1, 255),
  );
  mb.quad(
    [x0, y0, z],
    [x1, y0, z],
    [x1, y1, z],
    [x0, y1, z],
    [
      [0.12, 0.31],
      [0.98, 0.31],
      [0.98, 0.99],
      [0.12, 0.99],
    ],
  );
  mb.setSeed(s);
  return mb;
}
/** Shop glass facing +z with a lit room, shelves and goods painted behind it. big: department store display. */
export function storePane(mb, x0, y0, x1, y1, z, hex = 0xe9edf0, big = false) {
  const w = x1 - x0,
    h = y1 - y0,
    a = big ? 0.06 : 0.14,
    lo = big ? 0.11 : 0.41,
    hi = big ? 0.4 : 1.5,
    W = w + 2 * a,
    H = h + lo + hi,
    s = mb.seed;
  mb.setSeed(cellSeed(mb, x0 + x1, y0, z)).use(
    hex,
    big ? M.STORE_GLASS : M.SHOPFRONT,
    clamp(Math.round(W * 10), 1, 255),
    clamp(Math.round(H * 10), 1, 255),
  );
  mb.quad(
    [x0, y0, z],
    [x1, y0, z],
    [x1, y1, z],
    [x0, y1, z],
    [
      [a / W, lo / H],
      [1 - a / W, lo / H],
      [1 - a / W, (lo + h) / H],
      [a / W, (lo + h) / H],
    ],
  );
  mb.setSeed(s);
  return mb;
}
/** Wooden lattice over lit paper as one painted quad: bars of a few centimetres made of geometry crawl from some metres on, this pattern dissolves instead. */ const latticePane =
  (mb, x0, y0, x1, y1, z, wood) => {
    const W = x1 - x0 + 0.2,
      H = (y1 - y0) / 0.7,
      a = 0.1 / W;
    mb.use(wood, M.WOOD_LATTICE, clamp(Math.round(W * 10), 1, 255), clamp(Math.round(H * 10), 1, 255));
    mb.quad(
      [x0, y0, z],
      [x1, y0, z],
      [x1, y1, z],
      [x0, y1, z],
      [
        [a, 0.1],
        [1 - a, 0.1],
        [1 - a, 0.8],
        [a, 0.8],
      ],
    );
    return mb;
  };
const glassOf = (mb, g, ...q) =>
  g?.lattice
    ? latticePane(mb, ...q, g.lattice)
    : g === 'store'
      ? storePane(mb, ...q)
      : g === 'display'
        ? storePane(mb, ...q, undefined, true)
        : pane(mb, ...q, typeof g === 'number' ? g : undefined);
/** Fills a rectangle of a wall completely: frame of width t flush with z, glass `rec` behind it, nx * ny panes. glass: colour | 'store' | 'display'. */
export function sash(mb, x0, y0, x1, y1, z, { t = 0.06, rec = 0.05, nx = 1, ny = 1, hex = FR, glass } = {}) {
  const a = x0 + t,
    b = x1 - t,
    c = y0 + t,
    d = y1 - t;
  if (b - a < 0.05 || d - c < 0.05) {
    mb.use(hex, M.PLAIN);
    return quadZ(mb, x0, y0, x1, y1, z);
  }
  glassOf(mb, glass, a, c, b, d, z - rec);
  mb.use(hex, M.PLAIN);
  const I = rectO(a, c, b, d),
    O = rectO(x0, y0, x1, y1);
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    mb.quad([...O[i], z], [...O[j], z], [...I[j], z], [...I[i], z]);
  }
  hollow(mb, a, c, z - rec, b, d, z, 'xXyY');
  bars(mb, a, c, b, d, z - rec, z - 0.014, nx, ny);
  return mb;
}
/** Glazing bars in front of a pane at z: vertical ones reach z1, horizontal ones stay 15 mm behind. */
function bars(mb, x0, y0, x1, y1, z, z1, nx, ny, w = 0.045) {
  for (let i = 1; i < nx; i++) {
    const x = lerp(x0, x1, i / nx);
    mb.box(x - w / 2, y0, z, x + w / 2, y1, z1, 'xXZ');
  }
  for (let i = 1; i < ny; i++) {
    const y = lerp(y0, y1, i / ny);
    mb.box(x0, y - w / 2, z, x1, y + w / 2, z1 - 0.015, 'yYZ');
  }
}
/** Raised frame round an opening: t wide outside of the rectangle, standing d in front of the wall; inner faces start at zi. */
const ring = (mb, x0, y0, x1, y1, z, t, d, zi) =>
  outlineRing(mb, rectO(x0, y0, x1, y1), rectO(x0 - t, y0 - t, x1 + t, y1 + t), z, z + d, zi);
/**
 * Window set on a closed wall. (x, y) = centre and sill, w x h outside size. About 40 triangles.
 * o: kind 'sliding' | 'casement' | 'fixed' | 'sash' | 'grid' | 'arch' | 'round', hex (frame), glass, nx, ny, sill, hood 'flat' | 'eyebrow' | 'gable', shutters (colour), grille (colour), flowers, ac, trim (colour of a wide surround).
 */
export function windowGeo(mb, x, y, z, w, h, o = {}, lod = 0) {
  if (lod > 1) return;
  if (lod) {
    pane(mb, x - w / 2, y, x + w / 2, y + h, z + 0.1, o.glass);
    return;
  }
  const kind = o.kind || 'sliding',
    hex = o.hex ?? FR,
    t = Math.min(0.055, w * 0.12),
    g = z + 0.03,
    x0 = x - w / 2,
    x1 = x + w / 2,
    y1 = y + h,
    D = o.trim !== undefined ? 0.04 : 0.075;
  if (kind === 'arch' || kind === 'round') {
    const I =
        kind === 'round'
          ? Array.from({ length: 14 }, (_, i) => {
              const a = (i / 14) * TAU;
              return [x + Math.cos(a) * (w / 2 - t), y + w / 2 + Math.sin(a) * (w / 2 - t)];
            })
          : archO(x, y + t, w - 2 * t, h - 2 * t),
      T = o.trim !== undefined ? 0.14 : t,
      O =
        kind === 'round'
          ? I.map(([a, b]) => [
              x + ((a - x) * (w / 2 - t + T)) / (w / 2 - t),
              y + w / 2 + ((b - y - w / 2) * (w / 2 - t + T)) / (w / 2 - t),
            ])
          : archO(x, y + t - T, w - 2 * t + 2 * T, h - 2 * t + 2 * T);
    const X0 = x - w / 2,
      Y0 = y,
      s = mb.seed;
    mb.setSeed(cellSeed(mb, x, y, z)).use(
      typeof o.glass === 'number' ? o.glass : 0xe6eef2,
      M.CURTAIN_GRID,
      clamp(Math.round(w * 11.6), 1, 255),
      clamp(Math.round(h * 14.7), 1, 255),
    );
    const k = mb.nv;
    for (const [a, b] of I) mb.v(a, b, g, 0, 0, 1, 0.12 + (0.86 * (a - X0)) / w, 0.31 + (0.68 * (b - Y0)) / h);
    for (let i = 1; i < I.length - 1; i++) mb.i3(k, k + i, k + i + 1);
    mb.setSeed(s);
    mb.use(o.trim ?? hex, M.PLAIN);
    outlineRing(mb, I, O, z, z + 0.08, g);
    mb.use(hex, M.PLAIN);
    if (kind === 'arch') {
      const sp = y1 - Math.min(w / 2, h * 0.7);
      bars(mb, x0 + t, y + t, x1 - t, sp, g, z + 0.06, o.nx ?? 2, 1);
      mb.box(x0 + t, sp, g, x1 - t, sp + 0.05, z + 0.045, 'yYZ');
    } else bars(mb, x0 + t, y + t, x1 - t, y1 - t, g, z + 0.06, 1, 1);
    if (kind === 'arch' && o.sill !== false) {
      mb.use(o.trim ?? 0xe6e8e6, M.CONCRETE).box(
        x0 - 0.12,
        y - 0.13 - (o.trim !== undefined ? 0.1 : 0),
        z,
        x1 + 0.12,
        y - (o.trim !== undefined ? 0.1 : 0.02),
        z + 0.16,
        'xXyYZ',
      );
    }
    return;
  }
  const nx = o.nx ?? { sliding: 2, casement: 2, fixed: 1, sash: 1, grid: Math.max(2, Math.round(w / 0.5)) }[kind] ?? 2,
    ny = o.ny ?? { sash: 2, grid: Math.max(2, Math.round(h / 0.5)) }[kind] ?? 1;
  pane(mb, x0 + t, y + t, x1 - t, y1 - t, g, typeof o.glass === 'number' ? o.glass : undefined);
  mb.use(hex, M.PLAIN);
  ring(mb, x0 + t, y + t, x1 - t, y1 - t, z, t, D, g);
  bars(mb, x0 + t, y + t, x1 - t, y1 - t, g, z + 0.062, nx, ny);
  if (o.trim !== undefined) {
    mb.use(o.trim, M.PLASTER);
    const T = 0.13;
    ring(mb, x0, y, x1, y1, z, T, 0.09, z + D);
  }
  const e = o.trim !== undefined ? 0.13 : 0;
  if (o.sill !== false) {
    mb.use(o.sillHex ?? 0xe6e8e6, M.CONCRETE);
    mb.box(x0 - 0.07 - e, y - 0.07 - e, z, x1 + 0.07 + e, y - e, z + 0.15, 'xXyYZ');
  }
  if (o.hood) {
    const Y = y1 + 0.05 + e;
    mb.use(o.hoodHex ?? (o.hood === 'flat' ? hex : (o.trim ?? 0xe6e8e6)), M.PLASTER);
    if (o.hood === 'gable') {
      const a = x0 - 0.12 - e,
        b = x1 + 0.12 + e,
        r = (b - a) * 0.2,
        d = z + 0.2;
      mb.tri([a, Y, d], [b, Y, d], [x, Y + r, d]);
      mb.quad([b, Y, d], [b, Y, z], [x, Y + r, z], [x, Y + r, d]);
      mb.quad([a, Y, z], [a, Y, d], [x, Y + r, d], [x, Y + r, z]);
      mb.box(a, Y, z, b, Y, d, 'y');
    } else
      mb.box(
        x0 - 0.1 - e,
        Y,
        z,
        x1 + 0.1 + e,
        Y + (o.hood === 'flat' ? 0.07 : 0.12),
        z + (o.hood === 'flat' ? 0.42 : 0.18),
        'xXyYZ',
      );
  }
  if (o.shutters !== undefined) {
    const s = Math.min(0.55, w * 0.42);
    for (const k of [-1, 1]) {
      const a = k < 0 ? x0 - 0.03 - e - s : x1 + 0.03 + e;
      mb.use(o.shutters, M.PLAIN).box(a, y + 0.01, z, a + s, y1, z + 0.045, 'xXyYZ');
      mb.use(mixHex(o.shutters, 0x3a4660, 0.28), M.PLAIN);
      const n = Math.min(6, Math.max(2, Math.round(h / 0.28)));
      for (let i = 0; i < n; i++) {
        const b = y + 0.09 + ((h - 0.13) * i) / n;
        quadZ(mb, a + 0.05, b, a + s - 0.05, b + ((h - 0.13) / n) * 0.45, z + 0.066);
      }
    }
  }
  if (o.grille !== undefined) {
    mb.use(o.grille, M.PLAIN);
    const n = clamp(Math.round(w / 0.14), 3, 12),
      yb = y + (o.grilleH ? 0 : 0.03),
      yt = o.grilleH ? y + o.grilleH : y1 - 0.03;
    for (let i = 0; i < n; i++) rod(mb, x0 + 0.06 + ((w - 0.12) * i) / (n - 1), yb, yt, z + 0.19, 0.011);
    for (const Y of [yb + 0.05, yt - 0.08]) mb.box(x0, Y, z + 0.215, x1, Y + 0.035, z + 0.235, 'xXyYzZ');
    for (const X of [x0 + 0.02, x1 - 0.02]) mb.box(X - 0.015, yt - 0.075, z, X + 0.015, yt - 0.05, z + 0.215, 'xXyY');
  }
  if (o.flowers) flowerBox(mb, x, y - 0.08 - e, z, w * 0.96, o.flowers === true ? 0xf2a9c0 : o.flowers);
  if (o.ac) acUnit(mb, x, y - 0.7 - e, z);
}
/** Window box with flowers, top edge at y. */
export function flowerBox(mb, x, y, z, w, hex = 0xf2a9c0, lod = 0) {
  if (lod) return;
  mb.use(0xb9795a, M.PLAIN).box(x - w / 2, y - 0.2, z, x + w / 2, y, z + 0.24, 'xXyYZ');
  const n = clamp(Math.round(w / 0.3), 1, 7);
  for (let i = 0; i < n; i++) {
    mb.use(i % 3 === 1 ? hex : i % 3 ? mixHex(hex, 0xffffff, 0.45) : 0x7fbf63, M.LEAVES);
    mb.sphere(x - w / 2 + ((i + 0.5) * w) / n, y - 0.02, z + 0.12, Math.min(0.15, (w / n) * 0.62), 5, 2, {
      half: true,
      sy: 1.25,
    });
  }
}
/** Bay window. (x,y) = centre and bottom. kind 'box' | 'canted', d = projection, floors with height fh (panel below each window), wall / hex colours, roof colour. */
export function bayWindow(
  mb,
  x,
  y,
  z,
  w,
  h,
  {
    kind = 'canted',
    d = 0.7,
    floors = 1,
    wall = 0xf4f1ea,
    mat = M.PLASTER,
    hex = FR,
    roof = 0x5f6f88,
    sill = 0.7,
    bottom = true,
    ny = 2,
    far = false,
  } = {},
  lod = 0,
) {
  // far: the plain body also on lod 2 (about 14 triangles)
  if (lod > 1 && !far) return;
  if (lod > 1 && Math.abs(y) < 0.3 && mb.lot) {
    h += y + mb.lot.drop;
    y = -mb.lot.drop;
  }
  const c = kind === 'box' ? 0 : Math.min(d, w * 0.28),
    P = [
      [x - w / 2, z],
      [x - w / 2 + c, z + d],
      [x + w / 2 - c, z + d],
      [x + w / 2, z],
    ],
    poly = P,
    fh = h / floors;
  for (let i = 0; i < 3; i++)
    onWall(mb, ...P[i], ...P[i + 1], (L) => {
      if (lod) {
        mb.use(wall, mat);
        mb.box(0, y, 0, L, y + h, 0, 'Z');
        if (i === 1 && lod < 2)
          for (let f = 0; f < floors; f++)
            pane(
              mb,
              0.08,
              y + f * fh + Math.min(sill, fh * 0.4),
              L - 0.08,
              y + (f + 1) * fh - Math.max(0.14, fh * 0.1),
              0.03,
            );
        return;
      }
      for (let f = 0; f < floors; f++) {
        const a = y + f * fh,
          b = a + Math.min(sill, fh * 0.4),
          t = Math.max(0.14, fh * 0.1);
        mb.use(wall, mat);
        quadZ(mb, 0, a, L, b, 0);
        quadZ(mb, 0, a + fh - t, L, a + fh, 0);
        sash(mb, 0, b, L, a + fh - t, 0, { t: 0.09, rec: 0.08, nx: L > 1.5 ? 2 : 1, ny, hex });
      }
    });
  const big = P.map(([a, b], i) => [a + (i < 2 ? -0.08 : 0.08), i === 0 || i === 3 ? b : b + 0.08]);
  mb.use(mixHex(wall, 0xffffff, 0.4), M.PLASTER);
  if (!lod) {
    mb.prism(big, y + h, y + h + 0.14, { bottom: true, top: roof === false });
    if (bottom) mb.prism(big, y - 0.12, y, { bottom: true });
  } else mb.poly(poly, y + h);
  if (roof !== false && !lod) {
    mb.use(roof, M.ROOF_SHINGLE);
    const Y = y + h + 0.14,
      T = Y + 0.45,
      q = big.map(([a]) => [x + (a - x) * 0.55, T, z]);
    for (let i = 0; i < 3; i++) {
      const a = big[i],
        b = big[i + 1];
      if (i === 1) mb.quad([a[0], Y, a[1]], [b[0], Y, b[1]], [q[2][0], T, z], [q[1][0], T, z]);
      else if (i === 0) mb.tri([a[0], Y, a[1]], [b[0], Y, b[1]], [q[1][0], T, z]);
      else mb.tri([a[0], Y, a[1]], [b[0], Y, b[1]], [q[2][0], T, z]);
    }
  }
}
/** Dormer on a roof that rises towards -z with slope k (rise / run). (x,y,z) = middle of the front foot, on the roof surface. w x h = front wall. kind 'gable' | 'shed' | 'flat'. */
export function dormer(
  mb,
  x,
  y,
  z,
  w,
  h,
  {
    k = 0.8,
    kind = 'gable',
    wall = 0xf4f1ea,
    mat = M.PLASTER,
    roof = 0x5f6f88,
    roofMat = M.ROOF_SHINGLE,
    hex = FR,
    over = 0.16,
  } = {},
  lod = 0,
) {
  if (lod > 1) return;
  const x0 = x - w / 2,
    x1 = x + w / 2,
    b = z - h / k,
    r = kind === 'gable' ? w * 0.36 : 0,
    T = y + h,
    e = lod ? 0 : over,
    th = 0.09;
  mb.use(wall, mat);
  sideTri(mb, x0, -1, [
    [b, T],
    [z, y],
    [z, T],
  ]);
  sideTri(mb, x1, 1, [
    [b, T],
    [z, y],
    [z, T],
  ]);
  if (lod) {
    mb.box(x0, y, z, x1, T, z, 'Z');
  } else
    sash(mb, x0, y, x1, T, z, {
      t: Math.min(0.14, w * 0.12),
      rec: 0.06,
      nx: w > 1 ? 2 : 1,
      ny: 1,
      hex: mixHex(wall, hex, 0.6),
    });
  if (r) mb.tri([x0, T, z], [x1, T, z], [x, T + r, z]);
  mb.use(roof, roofMat);
  const F = z + e;
  if (kind === 'gable') {
    const s = r / (w / 2),
      yE = T - e * s,
      bE = (Y) => z - (Y - y) / k,
      R = T + r + th;
    for (const q of [-1, 1]) {
      const X = x + q * (w / 2 + e),
        a = [X, yE + th, F],
        c = [X, yE + th, bE(yE + th)],
        d2 = [x, R, bE(R)],
        f = [x, R, F];
      if (q < 0) mb.quad(a, f, d2, c);
      else mb.quad(f, a, c, d2);
      if (!lod) {
        mb.use(mixHex(roof, 0xffffff, 0.55), M.PLAIN);
        const g = [X, yE, F],
          i = [x, T + r, F];
        if (q < 0) mb.quad(g, i, f, a);
        else mb.quad(i, g, a, f);
        mb.use(roof, roofMat);
        if (q < 0) mb.quad([X, yE, bE(yE)], g, a, c);
        else mb.quad(g, [X, yE, bE(yE)], c, a);
        if (q < 0) mb.quad([X, yE, F], [X, yE, bE(yE)], [x, T + r, bE(T + r)], [x, T + r, F]);
        else mb.quad([X, yE, bE(yE)], [X, yE, F], [x, T + r, F], [x, T + r, bE(T + r)]);
      }
    }
  } else {
    const u = kind === 'shed' ? k * 0.35 : 0,
      run = h / (k - u),
      B = z - run - 0.15,
      Y = (q) => T + (z - q) * u,
      a = x0 - e,
      c = x1 + e;
    mb.quad([a, Y(F) + th, F], [c, Y(F) + th, F], [c, Y(B) + th, B], [a, Y(B) + th, B]);
    if (u) {
      mb.use(wall, mat);
      sideTri(mb, x0, -1, [
        [B, Y(B)],
        [b, T],
        [z, T],
      ]);
      sideTri(mb, x1, 1, [
        [B, Y(B)],
        [b, T],
        [z, T],
      ]);
      mb.use(roof, roofMat);
    }
    if (!lod) {
      mb.use(mixHex(roof, 0xffffff, 0.55), M.PLAIN).quad(
        [a, Y(F), F],
        [c, Y(F), F],
        [c, Y(F) + th, F],
        [a, Y(F) + th, F],
      );
      sideTri(mb, a, -1, [
        [B, Y(B)],
        [F, Y(F)],
        [F, Y(F) + th],
        [B, Y(B) + th],
      ]);
      sideTri(mb, c, 1, [
        [B, Y(B)],
        [F, Y(F)],
        [F, Y(F) + th],
        [B, Y(B) + th],
      ]);
      mb.quad([a, Y(B), B], [c, Y(B), B], [c, Y(F), F], [a, Y(F), F]);
    }
  }
}
/**
 * Door on a wall, (x,y) = centre and foot. kind 'panel' | 'flat' (steel apartment door) | 'glass' | 'double' | 'lattice' (Japanese sliding door) | 'metal' | 'garage'.
 * o: hex, frame, canopy (depth in m, 0 = none), canopyHex, lamp, step (height), number (house plate slot 's'). About 40 to 90 triangles.
 */
export function door(mb, x, y, z, w = 0.95, h = 2.1, o = {}, lod = 0) {
  if (lod > 1) return;
  const kind = o.kind || 'panel',
    hex =
      o.hex ??
      { flat: 0x7f93a8, metal: 0x9fb4c4, garage: 0xd9dee2, glass: 0x7d8b9c, double: 0x7d8b9c }[kind] ??
      0x8f6a4a,
    fr = o.frame ?? (kind === 'lattice' ? 0x8f6a4a : 0xe3e6e6);
  if (o.step) {
    mb.use(0xcfd4d6, M.CONCRETE).box(
      x - w / 2 - 0.25,
      y,
      z,
      x + w / 2 + 0.25,
      y + o.step,
      z + (lod ? 0.5 : 0.43),
      'xXYZ',
    );
    y += o.step;
  }
  const x0 = x - w / 2,
    x1 = x + w / 2,
    y1 = y + h;
  if (lod) {
    mb.use(hex, M.PLAIN);
    quadZ(mb, x0, y, x1, y1, z + 0.1);
    return;
  }
  const t = 0.07,
    d = 0.11,
    g = z + 0.035;
  mb.use(fr, kind === 'lattice' ? M.WOOD : M.PLAIN);
  mb.box(x0 - t, y, z, x0, y1, z + d, 'xXZ');
  mb.box(x1, y, z, x1 + t, y1, z + d, 'xXZ');
  mb.box(x0 - t, y1, z, x1 + t, y1 + t, z + d, 'xXyYZ');
  const dk = mixHex(hex, 0x3a4660, 0.3),
    lt = mixHex(hex, 0xffffff, 0.22),
    hd = (a, b = y + 0.95) => mb.use(0xc9d2d8, M.PLAIN).box(a - 0.02, b, g, a + 0.02, b + 0.28, g + 0.07, 'xXyYZ');
  if (kind === 'glass' || kind === 'double') {
    const n = kind === 'double' || w > 1.4 ? 2 : 1;
    for (let i = 0; i < n; i++)
      sash(mb, lerp(x0, x1, i / n), y, lerp(x0, x1, (i + 1) / n), y1, z + 0.075, {
        t: 0.075,
        rec: 0.045,
        hex,
        glass: o.glass,
      });
    if (n === 2) {
      hd(x - 0.12);
      hd(x + 0.12);
      mb.use(dk, M.PLAIN);
      mb.box(x - 0.008, y, z + 0.095, x + 0.008, y1, z + 0.095, 'Z');
    } else hd(x1 - 0.13);
  } else if (kind === 'lattice') {
    for (const s of [0, 1])
      sash(mb, s ? x : x0, y, s ? x1 : x, y1, z + (s ? 0.06 : 0.08), { t: 0.06, rec: 0.03, hex, glass: 0xf2e6cc });
    mb.use(hex, M.PLAIN);
    for (const s of [0, 1]) {
      const a = (s ? x : x0) + 0.06,
        b = a + w / 2 - 0.12,
        n = clamp(Math.round((b - a) / 0.12), 2, 7);
      for (let i = 1; i < n; i++) {
        const X = lerp(a, b, i / n);
        mb.box(X - 0.012, y + 0.5, z + (s ? 0.05 : 0.07), X + 0.012, y1 - 0.06, z + (s ? 0.05 : 0.07), 'Z');
      }
      mb.box(a, y + 0.06, z + (s ? 0.05 : 0.07), b, y + 0.5, z + (s ? 0.05 : 0.07), 'Z');
    }
  } else if (kind === 'garage') {
    mb.use(hex, M.METAL_PANEL);
    quadZ(mb, x0, y, x1, y1, g);
    mb.use(dk, M.PLAIN);
    const n = Math.max(3, Math.round(h / 0.5));
    for (let i = 1; i < n; i++) {
      const Y = lerp(y, y1, i / n);
      quadZ(mb, x0, Y - 0.012, x1, Y + 0.012, g + 0.022);
    }
    mb.use(0xc9d2d8, M.PLAIN).box(x - 0.12, y + 0.35, g, x + 0.12, y + 0.4, g + 0.05, 'xXyYZ');
  } else {
    mb.use(hex, kind === 'panel' && o.wood !== false ? M.WOOD : M.PLAIN);
    quadZ(mb, x0, y, x1, y1, g);
    hd(x1 - 0.12);
    mb.use(lt, M.PLAIN);
    if (kind === 'panel') {
      for (const [a, b] of [
        [0.12, 0.42],
        [0.5, 0.62],
      ])
        mb.box(x0 + 0.13, y + h * a, g, x1 - 0.2, y + h * b, g + 0.022, 'xXyYZ');
      pane(mb, x0 + 0.2, y + h * 0.7, x1 - 0.26, y + h * 0.92, g + 0.025, 0xf2e6cc);
    } else if (kind === 'flat') {
      mb.box(x0 + 0.1, y + 0.75, g + 0.022, x0 + 0.36, y + 0.83, g + 0.022, 'Z');
      mb.use(dk, M.PLAIN);
      disc(mb, x, y + 1.5, g + 0.022, 0.03, 6);
    } else {
      mb.use(dk, M.PLAIN);
      mb.box(x0 + 0.12, y + 0.18, g + 0.022, x1 - 0.12, y + 0.42, g + 0.022, 'Z');
    }
  }
  if (o.canopy) {
    const c = o.canopy,
      Y = y1 + t + 0.14;
    mb.use(o.canopyHex ?? 0xdfe3e5, M.PLASTER).box(x0 - 0.3, Y, z, x1 + 0.3, Y + 0.12, z + c, 'xXyYZ');
  }
  if (o.lamp) lampWall(mb, x1 + 0.3, y + h * 0.82, z, 'box');
  if (o.number !== undefined) mb.sign('s', o.number, x0 - 0.3, y + 1.45, z + 0.022, 0.22, 0.22);
}
/** Storm shutter box beside a window (x = left edge of the box, w wide) with the shutter rail above the window up to x + reach. */
export function shutterBox(mb, x, y, z, w, h, { hex = 0xd9d5cb, reach = 0 } = {}, lod = 0) {
  if (lod) return;
  mb.use(hex, M.METAL_PANEL).box(x, y - 0.03, z, x + w, y + h + 0.05, z + 0.13, 'xXyYZ');
  mb.use(mixHex(hex, 0x3a4660, 0.22), M.PLAIN);
  for (const k of [0.33, 0.67])
    mb.box(x + w * k - 0.012, y + 0.05, z + 0.152, x + w * k + 0.012, y + h - 0.03, z + 0.152, 'Z');
  if (reach) {
    mb.use(hex, M.PLAIN);
    const a = reach > 0 ? x + w : x + reach,
      b = reach > 0 ? x + w + reach : x;
    mb.box(a, y + h + 0.0, z, b, y + h + 0.05, z + 0.11, reach > 0 ? 'XyYZ' : 'xyYZ');
  }
}
/** Rolled down shutter, garage or warehouse door in front of a wall, foot at (x0..x1, y). open 0..1 shows a dark interior below. graffiti: painted. */
export function rollerDoor(
  mb,
  x0,
  x1,
  y,
  z,
  h,
  { hex = 0xc3ccd2, frame = 0x8b99a8, open = 0, graffiti = false } = {},
  lod = 0,
) {
  if (lod > 1) return;
  const w = x1 - x0,
    b = clamp(h * 0.13, 0.22, 0.45),
    Y = y + h - b,
    yo = y + (Y - y) * clamp(open, 0, 0.92),
    e = lod ? 0.1 : 0.03;
  if (lod) {
    mb.use(hex, M.CORRUGATED);
    quadZ(mb, x0, y, x1, y + h, z + e);
    return;
  }
  mb.use(frame, M.METAL_PANEL).box(x0, Y, z, x1, y + h, z + 0.32, 'xXyYZ');
  for (const a of [x0, x1 - 0.09]) mb.box(a, y, z, a + 0.09, Y, z + 0.13, 'xXZ');
  const a = x0 + 0.09,
    c = x1 - 0.09,
    d = z + 0.075;
  if (open > 0) {
    mb.use(0x5b6884, M.PLAIN);
    quadZ(mb, a, y, c, yo, z + e);
    mb.use(0x8a94a8, M.PLAIN);
    const s = (c - a) * 0.12;
    for (let i = 0; i < 3; i++)
      quadZ(
        mb,
        a + s + i * (c - a) * 0.3,
        y,
        a + s + (i * 0.3 + 0.2) * (c - a),
        y + (yo - y) * (0.35 + 0.17 * (i % 2)),
        z + e + 0.021,
      );
  }
  if (graffiti) {
    const W = w + 0.1,
      H = Y - yo + 0.6,
      s = mb.seed;
    mb.setSeed(cellSeed(mb, x0, y, z)).use(
      hex,
      M.SHUTTER,
      clamp(Math.round(W * 10), 1, 255),
      clamp(Math.round(H * 10), 1, 255),
    );
    mb.quad(
      [a, yo, d],
      [c, yo, d],
      [c, Y, d],
      [a, Y, d],
      [
        [0.14 / W, 0.05 / H],
        [1 - 0.14 / W, 0.05 / H],
        [1 - 0.14 / W, 1 - 0.56 / H],
        [0.14 / W, 1 - 0.56 / H],
      ],
    );
    mb.setSeed(s);
  } else
    mb.use(hex, M.CORRUGATED).quad(
      [a, yo, d],
      [c, yo, d],
      [c, Y, d],
      [a, Y, d],
      [
        [yo, 0],
        [yo, w],
        [Y, w],
        [Y, 0],
      ],
    );
  mb.use(mixHex(hex, 0x55657e, 0.55), M.PLAIN).box(
    a,
    yo,
    open > 0 ? z + e : d,
    c,
    yo + 0.1,
    z + 0.1,
    open > 0 ? 'yYZ' : 'YZ',
  );
}
/** Row of truck docks along a wall: platform, shutters with shelters, bumpers, canopy, end stairs. n doors, dockH, depth of the platform (0 = trucks dock at the wall). */
export function loadingDock(
  mb,
  x0,
  x1,
  y,
  z,
  { n, dockH = 1.1, depth = 1.6, doorH = 3, hex = 0xc3ccd2, canopy = true, canopyHex = 0x7f93a8 } = {},
  rng,
  lod = 0,
) {
  const r = own(rng, x0, x1, y);
  if (lod > 1) return;
  const L = x1 - x0,
    k = n ?? Math.max(1, Math.round(L / 4.6)),
    s = L / k,
    w = Math.min(3, s - 0.7),
    Y = y + dockH,
    D = z + depth;
  if (depth) {
    mb.use(0xc9ced2, M.CONCRETE).box(x0, y, z, x1, Y, D, 'xXYZ');
    if (!lod) {
      mb.use(0xf2c33c, M.PLAIN);
      quadZ(mb, x0, Y - 0.2, x1, Y - 0.04, D + 0.022);
      const m = Math.ceil(dockH / 0.19),
        t = 0.27;
      if (L > 5)
        at(mb, x1, 0, D - 0.55, Math.PI / 2, () => {
          straightStair(mb, 0, m * t, y, Y, { w: 1.0, n: m, tread: t, rail: 'side', back: false });
        });
    }
  }
  for (let i = 0; i < k; i++) {
    const c = x0 + (i + 0.5) * s,
      op = r.chance(0.35) ? r.f(0.4, 0.92) : 0,
      col = r.pick([hex, hex, 0x9fb4c4, 0xd3a07a]);
    rollerDoor(mb, c - w / 2, c + w / 2, Y, z, doorH, { hex: col, open: op }, lod);
    if (lod) continue;
    mb.use(0x4f5b70, M.PLAIN);
    for (const e of [-1, 1]) {
      const X = c + e * (w / 2 - 0.35),
        q = depth ? D : z;
      mb.box(X - 0.13, Y - 0.52, q, X + 0.13, Y - 0.24, q + 0.14, 'xXyYZ');
    }
  }
  if (canopy) {
    const c = Math.max(depth, 0) + 2,
      H = Y + doorH + 0.35;
    mb.use(canopyHex, M.CORRUGATED).box(x0, H, z, x1, H + (lod ? 0.3 : 0.18), z + c, 'xXyYZ');
    if (!lod) {
      mb.use(0x8b99a8, M.PLAIN);
      for (let i = 0; i <= k; i += Math.max(1, Math.ceil(k / 5))) {
        const X = clamp(x0 + i * s, x0 + 0.15, x1 - 0.15);
        beam(mb, [X, H + 0.16, z + c * 0.85], [X, H + 1.1, z + 0.02], 0.06, 0.06, false);
      }
    }
  }
}
/** Canopy or awning fixed to a wall at height y (its top edge). kind 'slope' | 'barrel' | 'flat' (metal slab with tie rods) | 'glass'. depth, drop, hex, hex2 (stripe), stripes, valance, rods (tie rods of 'flat' and 'glass'; false when a sign stands above). */
export function awning(
  mb,
  x0,
  x1,
  y,
  z,
  {
    kind = 'slope',
    depth = 1,
    drop = 0.45,
    hex = kind === 'glass' ? 0xb5d8f2 : 0xe5522f,
    hex2 = 0xf8f4ea,
    stripes = true,
    valance = 0.2,
    rods = true,
    far = false,
  } = {},
  lod = 0,
) {
  // far: the cloth also on lod 2 (2 triangles)
  if (lod > 1 && !far) return;
  const w = x1 - x0,
    z1 = z + depth;
  if (kind === 'flat' || kind === 'glass') {
    mb.use(hex, kind === 'glass' ? M.GLASS : M.METAL_PANEL).box(x0, y - 0.14, z, x1, y, z1, 'xXyYZ');
    if (!lod && rods && depth > 0.7) {
      mb.use(0x8b99a8, M.PLAIN);
      const n = Math.max(2, Math.round(w / 3));
      for (let i = 0; i < n; i++) {
        const X = lerp(x0 + 0.2, x1 - 0.2, i / (n - 1));
        beam(mb, [X, y - 0.02, z1 - 0.12], [X, y + depth * 0.55, z + 0.01], 0.035, 0.035, false);
      }
    }
    return;
  }
  const n = lod || !stripes ? 1 : clamp(Math.round(w / 0.38), 3, 15),
    m = kind === 'barrel' ? (lod ? 2 : 4) : 1,
    P = [];
  for (let i = 0; i <= m; i++) {
    const a = ((i / m) * Math.PI) / 2;
    P.push(m === 1 ? [i * depth, -i * drop] : [Math.sin(a) * depth, -(1 - Math.cos(a)) * drop]);
  }
  const yv = y - drop,
    vv = lod ? 0 : valance;
  for (let s = 0; s < n; s++) {
    const a = lerp(x0, x1, s / n),
      b = lerp(x0, x1, (s + 1) / n);
    mb.use(s % 2 ? hex2 : hex, M.PLAIN);
    for (let i = 0; i < m; i++) {
      const p = P[i],
        q = P[i + 1];
      mb.quad([a, y + q[1], z + q[0]], [b, y + q[1], z + q[0]], [b, y + p[1], z + p[0]], [a, y + p[1], z + p[0]]);
    }
    if (vv)
      mb.quad([a, yv - vv * (s % 2 ? 0.8 : 1), z1], [b, yv - vv * (s % 2 ? 0.8 : 1), z1], [b, yv, z1], [a, yv, z1]);
  }
  mb.use(mixHex(hex, 0x3a4660, 0.18), M.PLAIN);
  for (let i = 0; i < m; i++) {
    const p = P[i],
      q = P[i + 1];
    mb.quad([x0, y + p[1], z + p[0]], [x1, y + p[1], z + p[0]], [x1, y + q[1], z + q[0]], [x0, y + q[1], z + q[0]]);
  }
  if (vv) mb.quad([x1, yv - vv * 0.8, z1], [x0, yv - vv * 0.8, z1], [x0, yv, z1], [x1, yv, z1]);
  mb.use(hex, M.PLAIN);
  for (const [X, d] of [
    [x0, -1],
    [x1, 1],
  ])
    for (let i = 0; i < m; i++) {
      const p = P[i],
        q = P[i + 1],
        A = [z, yv],
        B = [z + q[0], y + q[1]],
        C = [z + p[0], y + p[1]];
      if (i === m - 1 && Math.abs(q[1] + drop) < 1e-6 && m === 1) {
        sideTri(mb, X, d, [
          [z, yv],
          [z1, yv],
          [z, y],
        ]);
        sideTri(mb, X, -d, [
          [z, yv],
          [z1, yv],
          [z, y],
        ]);
      } else {
        sideTri(mb, X, d, [A, B, C]);
        sideTri(mb, X, -d, [A, B, C]);
      }
    }
}
/** House porch or building entrance on a wall, (x,y) = centre and foot. kind 'house' | 'apartment' | 'lobby' | 'shop'. o: w, h, depth, hex, accent, sign (board with a name from group; flats have none by default), plants. Returns the depth it takes. */
export function entrance(
  mb,
  x,
  y,
  z,
  {
    kind = 'house',
    w,
    h,
    depth,
    hex,
    accent = 0x5f8a78,
    wall = 0xe9e4d8,
    group = 'office',
    sign = kind !== 'apartment',
    plants = true,
  } = {},
  rng,
  lod = 0,
) {
  const r = own(rng, x, y, z),
    v = r.i(0, 3),
    slot = signSlot('h', group, r),
    green = r.chance(0.7);
  if (lod > 1) return depth ?? 1.5;
  if (kind === 'house') {
    const W = w ?? 1,
      d = depth ?? 1.2,
      H = h ?? 2.15,
      s = 0.15;
    mb.use(0xcfc9be, v & 1 ? M.TILE_SMALL : M.PAVING).box(
      x - W / 2 - 0.45,
      y,
      z,
      x + W / 2 + 0.45,
      y + s,
      z + d,
      'xXYZ',
    );
    door(
      mb,
      x,
      y + s,
      z,
      W,
      H,
      { kind: ['panel', 'panel', 'glass', 'lattice'][v], hex: hex ?? 0x8f6a4a, lamp: true },
      lod,
    );
    if (lod) return d;
    const Y = y + s + H + 0.3;
    mb.use(wall, M.PLASTER).box(x - W / 2 - 0.5, Y, z, x + W / 2 + 0.5, Y + 0.14, z + d * 0.95, 'xXyYZ');
    if (v & 1) {
      mb.use(accent, M.PLAIN).cbox(x - W / 2 - 0.36, y + s, z + d * 0.95 - 0.16, 0.12, H + 0.3, 0.12, 'xXzZ');
    }
    if (plants && green) {
      planterPot(mb, x + W / 2 + 0.24, y + s, z + d - 0.28, 0.16, r);
    }
    mb.use(0x55657e, M.PLAIN).box(x + W / 2 + 0.2, y + s + 1.05, z, x + W / 2 + 0.5, y + s + 1.3, z + 0.12, 'xXyYZ');
    return d;
  }
  if (kind === 'apartment') {
    const W = w ?? 3,
      H = h ?? 2.5,
      d = depth ?? 1.8,
      t = 0.24;
    mb.use(0xd8d2c6, M.TILE_SMALL).box(x - W / 2 - 0.4, y, z, x + W / 2 + 0.4, y + 0.14, z + d, 'xXYZ');
    const Y = y + 0.14,
      c = hex ?? 0xe3e6e6;
    if (lod) {
      pane(mb, x - W / 2, Y, x + W / 2, Y + H, z + 0.1);
      mb.use(c, M.PLASTER).box(x - W / 2 - 0.4, Y + H, z, x + W / 2 + 0.4, Y + H + 0.35, z + d, 'xXyYZ');
      return d;
    }
    mb.use(wall, M.TILE_SMALL);
    for (const s of [-1, 1])
      mb.box(
        x + s * (W / 2 + 0.4) - (s > 0 ? t : 0),
        Y,
        z,
        x + s * (W / 2 + 0.4) + (s > 0 ? 0 : t),
        Y + H,
        v & 1 ? z + d : z + d * 0.5,
        'xXZ' + (v & 1 ? '' : 'Y'),
      );
    if (!(v & 1))
      for (const s of [-1, 1])
        mb.use(0xb9c4cc, M.PLAIN).cyl(x + s * (W / 2 + 0.15), Y, z + d - 0.3, 0.1, H, 8, { cap: false });
    mb.use(c, M.PLASTER).box(x - W / 2 - 0.5, Y + H, z, x + W / 2 + 0.5, Y + H + 0.4, z + d + 0.1, 'xXyYZ');
    const dw = Math.min(1.7, W * 0.55),
      a = x - W / 2,
      b = x + W / 2;
    const L = x - dw / 2,
      R = x + dw / 2,
      zz = z + 0.09;
    for (const [p, q, n] of [
      [a, L, 1],
      [L, x, 1],
      [x, R, 1],
      [R, b, 1],
    ])
      if (q - p > 0.2) sash(mb, p, Y, q, Y + 2.15, zz, { t: 0.06, rec: 0.05, hex: 0x8b99a8, nx: n });
    sash(mb, a, Y + 2.15, b, Y + H, zz, { t: 0.05, rec: 0.05, hex: 0x8b99a8 });
    mb.use(0x8b99a8, M.PLAIN).box(a, Y, z, b, Y + H, zz, 'xX');
    mb.use(0xc9d2d8, M.PLAIN);
    for (const s of [-1, 1]) mb.box(x + s * 0.12 - 0.02, Y + 0.7, zz, x + s * 0.12 + 0.02, Y + 1.5, zz + 0.06, 'xXyYZ');
    if (sign) mb.sign('h', slot, x, Y + H + 0.2, z + d + 0.1 + 0.022, 1.28, 0.32);
    mb.use(0xfff0cc, M.EMISSIVE, 120).box(
      x - 0.5,
      Y + H - 0.03,
      z + d * 0.4,
      x + 0.5,
      Y + H - 0.03,
      z + d * 0.4 + 0.18,
      'y',
    );
    if (plants)
      for (const s of [-1, 1]) if (green || s > 0) planterPot(mb, x + s * (W / 2 - 0.1), Y, z + d - 0.75, 0.22, r);
    return d;
  }
  const W = w ?? 8,
    H = h ?? 5,
    d = depth ?? 3,
    a = x - W / 2,
    b = x + W / 2,
    fr = hex ?? 0xb9c4cc;
  if (lod) {
    pane(mb, a, y, b, y + H, z + 0.1);
    mb.use(fr, M.METAL_PANEL).box(a - 0.4, y + H * 0.62, z, b + 0.4, y + H * 0.62 + 0.4, z + d, 'xXyYZ');
    return d;
  }
  const n = Math.max(2, Math.round(W / 1.7)),
    hd = Math.min(2.5, H * 0.55),
    Y = y + 0.05;
  mb.use(0xe2ded6, M.STONE).box(a - 0.3, y, z, b + 0.3, Y, z + d + 0.3, 'xXYZ');
  const zz = z + 0.12;
  mb.use(fr, M.METAL_PANEL);
  ring(mb, a, Y + 0.18, b, y + H, z, 0.18, 0.2, zz);
  const lo = Math.max(1, ((n / 2) | 0) - (n > 4 ? 1 : 0)),
    hi = lo + (n > 4 ? 3 : 1);
  for (let i = 0; i < n; i++) {
    const p = lerp(a, b, i / n),
      q = lerp(a, b, (i + 1) / n),
      dr = i >= lo && i < hi;
    sash(mb, p, Y + 0.18, q, y + hd, zz, {
      t: dr ? 0.09 : 0.05,
      rec: 0.05,
      hex: dr ? accent : fr,
      glass: v > 1 ? 'display' : undefined,
    });
    sash(mb, p, y + hd, q, y + H, zz, { t: 0.05, rec: 0.05, hex: fr, ny: H - hd > 3 ? 2 : 1 });
  }
  const Yc = y + hd + 0.25;
  mb.use(fr, M.METAL_PANEL).box(a + W * 0.12, Yc, z + 0.2, b - W * 0.12, Yc + 0.28, z + d, 'xXyYZ');
  mb.use(0xfff0cc, M.EMISSIVE, 120);
  for (const k of [0.3, 0.5, 0.7])
    mb.box(lerp(a, b, k) - 0.35, Yc - 0.025, z + d * 0.5, lerp(a, b, k) + 0.35, Yc - 0.025, z + d * 0.5 + 0.12, 'y');
  if (sign) {
    const sw = Math.min(W * 0.4, 4);
    mb.sign('h', slot, x, Yc + 0.28 + sw / 8 + 0.05, z + d - 0.2, sw);
    mb.sign('h', slot, x, Yc + 0.28 + sw / 8 + 0.05, z + d - 0.2, sw, undefined, Math.PI);
  }
  if (W > 6) {
    mb.use(0xb9c4cc, M.PLAIN);
    for (const s of [-1, 1]) mb.cyl(x + s * W * 0.34, Y, z + d - 0.35, 0.14, Yc - Y, 10, { cap: false });
  }
  if (plants) for (const s of [-1, 1]) planterPot(mb, x + s * (W * 0.42), Y, z + 0.8, 0.32, r);
  return d;
}
/** Round pot with a small plant. r = radius of the pot. */
export function planterPot(mb, x, y, z, r, rng, lod = 0) {
  const q = own(rng, x, y, z),
    c = q.pick([0xc98468, 0xe6dfd2, 0x7f93a8, 0xd9d4cc]),
    g = q.pick([0x6fb45c, 0x5ba35a, 0x8cc66e, 0x7fbf63]),
    tall = q.chance(0.4),
    fl = q.chance(0.3);
  if (lod) return;
  mb.use(c, M.PLAIN).cyl(x, y, z, r * 0.75, r * 1.7, 7, { r1: r, cap: true });
  mb.use(fl && !tall ? 0xf2a9c0 : g, M.LEAVES);
  if (tall) mb.cyl(x, y + r * 1.6, z, r * 1.05, r * 4, 6, { r1: 0.02, cap: false, capBottom: true });
  else mb.sphere(x, y + r * 2.35, z, r * 1.25, 6, 4);
}
/** Goods on the pavement in front of a shop between x0 and x1, up to depth d in front of z. kind 'fruit' | 'flowers' | 'books' | 'boxes' | 'drinks' | 'tables'. */
export function goods(mb, x0, x1, y, z, { kind = 'fruit', d = 0.8 } = {}, rng, lod = 0) {
  const r = own(rng, x0, x1, z);
  if (lod) return;
  if (kind === 'tables')
    return void cafeTables(mb, x0, z + 0.05, x1, z + Math.max(d, 0.9), y, { umbrella: d >= 1.1 }, r);
  const C = {
    fruit: [0xe5522f, 0xf2b33c, 0x8cc66e, 0xef8a4a, 0xf2d95c, 0xc8506a],
    flowers: [0xf2a9c0, 0xf7e07a, 0xe5627a, 0xffffff, 0xc9a0e0],
    books: [0xd8688a, 0x5b8fd0, 0xf2d9a0, 0x6fb48c, 0xe07850],
    boxes: [0xd3ae82, 0xc79a6c, 0xe6d2ae],
    drinks: [0xe5522f, 0x3f8fd0, 0x4fa87a, 0xf2c33c],
  }[kind] || [0xd3ae82];
  let x = x0;
  while (x < x1 - 0.42) {
    const w = Math.min(r.f(0.5, 0.75), x1 - x),
      c = r.pick(C),
      c2 = r.pick(C),
      a = x + 0.03,
      b = x + w - 0.03,
      D = Math.min(d, 0.62),
      zb = z + 0.05 + D;
    x += w;
    if (kind === 'flowers') {
      mb.use(r.pick([0x9fb4c4, 0xe6dfd2, 0x7f93a8]), M.PLAIN).cyl((a + b) / 2, y, z + D * 0.6, 0.13, 0.34, 7, {
        r1: 0.18,
      });
      mb.use(0x6fb45c, M.LEAVES).cyl((a + b) / 2, y + 0.33, z + D * 0.6, 0.12, 0.22, 6, { r1: 0.24, cap: false });
      mb.use(c, M.LEAVES).sphere((a + b) / 2, y + 0.52, z + D * 0.6, 0.27, 6, 2, { half: true, sy: 0.7 });
      continue;
    }
    if (kind === 'boxes' || kind === 'drinks') {
      let Y = y;
      const n = r.i(1, 3);
      for (let i = 0; i < n; i++) {
        const e = i * 0.03;
        mb.use(r.pick(C), M.PLAIN).box(
          a + e,
          Y,
          z + 0.05 + e,
          b - e * 0.5,
          Y + 0.3,
          zb - e,
          i === n - 1 ? 'xXzZY' : 'xXzZY',
        );
        Y += 0.3;
      }
      continue;
    }
    const hb = y + 0.62,
      hf = y + 0.42;
    mb.use(kind === 'books' ? 0xb98a5e : 0xc79a6c, M.WOOD);
    mb.box(a, y, z + 0.05, b, hf - 0.05, zb, 'xXzZ');
    mb.quad([a, hf, zb], [b, hf, zb], [b, hb, z + 0.05], [a, hb, z + 0.05]);
    mb.box(a, hf - 0.05, zb, b, hf, zb, 'Z');
    mb.box(a, hf - 0.05, z + 0.05, b, hb, z + 0.05, 'z');
    for (const [X, e] of [
      [a, -1],
      [b, 1],
    ])
      sideTri(mb, X, e, [
        [z + 0.05, hf - 0.05],
        [zb, hf - 0.05],
        [zb, hf],
        [z + 0.05, hb],
      ]);
    const Yat = (q) => lerp(hf, hb, (zb - q) / D),
      bump = (X0, X1, Z0, Z1, h2) => {
        const X = (X0 + X1) / 2,
          Z = (Z0 + Z1) / 2,
          t = [X, Yat(Z) + h2, Z],
          p = [
            [X0, Yat(Z1) + 0.005, Z1],
            [X1, Yat(Z1) + 0.005, Z1],
            [X1, Yat(Z0) + 0.005, Z0],
            [X0, Yat(Z0) + 0.005, Z0],
          ];
        for (let i = 0; i < 4; i++) mb.tri(p[i], p[(i + 1) % 4], t);
      };
    const m = (a + b) / 2;
    for (let i = 0; i < 2; i++)
      for (let j = 0; j < 2; j++) {
        mb.use((i + j) % 2 ? c : c2, M.PLAIN);
        const X0 = i ? m + 0.01 : a + 0.03,
          X1 = i ? b - 0.03 : m - 0.01,
          Z0 = z + 0.08 + (j * D) / 2,
          Z1 = Z0 + D / 2 - 0.05;
        bump(X0, X1, Z0, Z1, kind === 'books' ? 0.05 : 0.13);
      }
  }
}
/** Tables with stools and parasols inside a rectangle. */
export function cafeTables(mb, x0, z0, x1, z1, y, { umbrella = true, hex } = {}, rng, lod = 0) {
  const r = own(rng, x0, z0, x1),
    c = hex ?? r.pick([0xe5522f, 0xf6f3ea, 0x3f9a78, 0x4f8fd0, 0xf2b33c]);
  if (lod > 1 || (lod && !umbrella)) return;
  const nx = Math.max(1, Math.floor((x1 - x0) / 1.9)),
    nz = Math.max(1, Math.floor((z1 - z0) / 1.9));
  for (let i = 0; i < nx; i++)
    for (let j = 0; j < nz; j++) {
      const x = lerp(x0, x1, (i + 0.5) / nx),
        z = lerp(z0, z1, (j + 0.5) / nz),
        a = r.f(0, 3),
        u = r.chance(0.75);
      if (lod) {
        /* from afar the umbrellas alone */ const q = Math.min(1.05, (x1 - x0) / nx / 2, (z1 - z0) / nz / 2 + 0.3);
        if (u && i * nz + j < 12) mb.use(c, M.PLAIN).cyl(x, y + 2.05, z, q, 0.42, 5, { r1: 0.02, cap: false });
        continue;
      }
      mb.use(0xf6f3ea, M.PLAIN).cyl(x, y + 0.7, z, 0.36, 0.04, 8, { capBottom: true });
      mb.use(0x7d8894, M.PLAIN);
      rod(mb, x, y, umbrella && u ? y + 2.3 : y + 0.7, z, 0.03);
      const R = Math.min(0.62, (x1 - x0) / nx / 2 - 0.16, (z1 - z0) / nz / 2 - 0.16);
      if (R > 0.3)
        for (let k = 0; k < 2; k++) {
          mb.use(mixHex(c, 0xb98a5e, 0.4), M.PLAIN).cbox(
            x + Math.cos(a + k * Math.PI) * R,
            y,
            z + Math.sin(a + k * Math.PI) * R,
            0.32,
            0.45,
            0.32,
          );
        }
      if (umbrella && u) {
        const q = Math.min(1.05, (x1 - x0) / nx / 2, (z1 - z0) / nz / 2 + 0.3);
        mb.use(c, M.PLAIN).cyl(x, y + 2.05, z, q, 0.42, 8, { r1: 0.02, cap: false, capBottom: true });
      }
    }
}
/**
 * Complete ground floor front of a shop. Fills the wall rectangle x0..x1, y..y+h at z (leave the facade out there) with pillars, recessed glass, door, threshold and
 * sign band. o: kind 'glass' | 'cafe' | 'restaurant' (lattice, noren, lantern) | 'open' (market stall) | 'konbini' | 'old' | 'closed' (shutter) or left out (chosen from group),
 *   group (sign group), hex (wall), accent, awning true | false | 'slope' | 'barrel' | 'flat' (needs front >= 0.5, none on 'closed'), goods true | false | kind, front = free depth before the shop (default 1), slot, blade.
 * lod 1: one shop front quad. 150 to 500 triangles on lod 0.
 */
export function shopFront(mb, x0, x1, y, z, h, o = {}, rng, lod = 0) {
  const r = own(rng, x0, x1, y, z),
    group = o.group || 'shop',
    kind =
      o.kind ||
      r.weighted(
        ...({
          food: [
            ['restaurant', 'cafe', 'open', 'glass'],
            [4, 3, 1, 1],
          ],
          old: [
            ['old', 'restaurant', 'open'],
            [4, 2, 2],
          ],
          fun: [
            ['glass', 'restaurant'],
            [2, 1],
          ],
          office: [['glass'], [1]],
          poor: [
            ['closed', 'open', 'old'],
            [3, 2, 2],
          ],
        }[group] || [
          ['glass', 'cafe', 'open', 'konbini', 'closed'],
          [5, 2, 2, 1, 0.5],
        ]),
      );
  const w = x1 - x0,
    wall = o.hex ?? vary(r, r.pick(PAL.wall)),
    ac = o.accent ?? r.pick(PAL.accent),
    wood = r.pick([0x8f6a4a, 0xb98a5e, 0x7d5f45]),
    fr = o.frame ?? (/restaurant|old|cafe/.test(kind) ? wood : r.pick([0xf4f4f0, 0x55657e, 0xc3ccd4])),
    slot = o.slot ?? signSlot('h', group, r),
    left = r.chance(0.5),
    aw = o.awning ?? (kind === 'cafe' ? 'slope' : r.chance(0.4) ? r.pick(['slope', 'slope', 'barrel']) : false),
    gk =
      o.goods ??
      { open: 'fruit', cafe: 'tables', old: 'boxes', glass: r.pick(['flowers', 'books', false, false]) }[kind] ??
      false,
    pw = clamp(w * 0.06, 0.12, 0.35),
    dep = o.front ?? 1,
    r2 = new Rng(r.uint());
  if (lod > 1) return;
  if (lod) {
    mb.facade(x0, z, x1, z, y, y + h, kind === 'closed' ? M.SHUTTER : M.SHOPFRONT, 4, h, wall);
    return;
  }
  const sb = clamp(h * 0.24, 0.55, 1.0),
    yt = y + h - sb,
    a = x0 + pw,
    b = x1 - pw,
    W = b - a,
    wm = kind === 'old' ? M.WOOD : r2.pick([M.PLASTER, M.TILE_SMALL, M.BRICK, M.PLASTER]),
    rec = { open: 1.1, konbini: 0.12, closed: 0 }[kind] ?? r2.pick([0.18, 0.3, 0.45]),
    zb = z - rec;
  mb.use(wall, wm);
  quadZ(mb, x0, y, a, yt, z);
  quadZ(mb, b, y, x1, yt, z);
  quadZ(mb, x0, yt, x1, y + h, z);
  if (rec) {
    hollow(mb, a, y, zb, b, yt, z, 'xXY');
    mb.use(kind === 'open' ? 0xcfc4b0 : 0xd8d2c6, M.TILE_SMALL).box(a, y, zb, b, y + 0.05, z, 'YZ');
  }
  const Y = rec ? y + 0.05 : y;
  if (kind === 'closed') {
    mb.use(wall, M.PLAIN);
    quadZ(mb, a, y, b, yt, z);
    rollerDoor(mb, a, b, y, z, yt - y, {
      hex: r2.pick([0xc3ccd2, 0xb9c8c0, 0xd6cdb8, 0x9fb4c4]),
      graffiti: o.graffiti ?? r2.chance(0.4),
      open: 0,
    });
  } else if (kind === 'open') {
    // stall: lit room with shelves on the back wall
    mb.use(0xf2e4c8, M.EMISSIVE, 40);
    hollow(mb, a, Y, zb, b, yt, z, 'z');
    mb.use(0xfff2d0, M.EMISSIVE, 150);
    mb.box(a + W * 0.1, yt - 0.03, z - rec * 0.6, b - W * 0.1, yt - 0.03, z - rec * 0.6 + 0.14, 'y');
    const C = [0xe5522f, 0xf2b33c, 0x8cc66e, 0x5b8fd0, 0xf2d95c, 0xd8688a, 0xf6f3ea];
    for (const q of [1.05, 1.5, 1.95])
      if (Y + q + 0.35 < yt) {
        mb.use(0xb98a5e, M.WOOD).box(a + 0.1, Y + q, zb, b - 0.1, Y + q + 0.04, zb + 0.3, 'yYZxX');
        let X = a + 0.16;
        while (X < b - 0.5) {
          const e = r2.f(0.35, 0.8),
            x2 = Math.min(X + e, b - 0.16);
          mb.use(r2.pick(C), M.PLAIN).box(X, Y + q + 0.04, zb, x2, Y + q + r2.f(0.17, 0.32), zb + 0.24, 'xXYZ');
          X = x2 + r2.f(0.03, 0.12);
        }
      }
    goods(
      mb,
      a + 0.1,
      b - (W > 3 ? 1 : 0.1),
      Y,
      zb + 0.32,
      { kind: typeof gk === 'string' && gk !== 'tables' ? gk : 'fruit', d: 0.62 },
      r2,
    );
  } else {
    const dw = Math.min(kind === 'konbini' ? 1.8 : kind === 'old' || kind === 'restaurant' ? 1.7 : 0.95, W * 0.6),
      dx = W < 2.2 ? (a + b) / 2 - dw / 2 : left ? a + 0.02 : b - dw - 0.02,
      hd = Math.min(2.2, yt - Y - 0.3),
      P = [
        [a, dx, 0],
        [dx, dx + dw, o.upper ? 0 : 1],
        [dx + dw, b, 0],
      ] /* upper: a shop on an upper floor has windows only */,
      pl = { glass: r2.pick([0.12, 0.35, 0.5]), cafe: 0.75, restaurant: 0.85, konbini: 0.3, old: 0.45 }[kind],
      gl =
        kind === 'restaurant'
          ? 0xf2e2bc
          : kind === 'old'
            ? 0xf2e6cc
            : kind === 'konbini' || (kind === 'glass' && r2.chance(0.5))
              ? 'display'
              : 'store';
    for (const [p, q, d] of P) {
      if (q - p < 0.03) continue;
      if (q - p < 0.22) {
        mb.use(fr, M.PLAIN);
        quadZ(mb, p, Y, q, yt, zb);
        continue;
      }
      const n = Math.max(1, Math.round((q - p) / (kind === 'konbini' ? 1.6 : 1.25)));
      if (d) {
        const m = dw > 1.3 ? 2 : 1;
        for (let i = 0; i < m; i++)
          sash(mb, lerp(p, q, i / m), Y, lerp(p, q, (i + 1) / m), Y + hd, zb, {
            t: 0.08,
            rec: 0.045,
            hex: kind === 'cafe' ? ac : fr,
            glass: gl,
          });
        mb.use(0xc9d2d8, M.PLAIN);
        const hx = m === 2 ? (p + q) / 2 - 0.14 : left ? q - 0.14 : p + 0.14;
        mb.box(hx - 0.02, Y + 0.85, zb, hx + 0.02, Y + 1.35, zb + 0.06, 'xXyYZ');
        if (yt - Y - hd > 0.12)
          sash(mb, p, Y + hd, q, yt, zb, {
            t: 0.06,
            rec: 0.045,
            hex: fr,
            glass: gl === 'store' || gl === 'display' ? undefined : gl,
          });
      } else {
        mb.use(
          kind === 'konbini' ? 0xf4f4f0 : mixHex(wall, kind === 'cafe' ? ac : wood, 0.55),
          kind === 'old' || kind === 'restaurant' ? M.WOOD : M.TILE_SMALL,
        );
        quadZ(mb, p, Y, q, Y + pl, zb);
        sash(mb, p, Y + pl, q, yt, zb, {
          t: 0.06,
          rec: 0.045,
          hex: fr,
          glass: gl,
          nx: n,
          ny: kind === 'cafe' || kind === 'old' ? 2 : 1,
        });
        if (kind === 'restaurant' || kind === 'old') {
          mb.use(wood, M.PLAIN);
          const m = clamp(Math.round((q - p) / 0.16), 2, 18);
          for (let i = 1; i < m; i++) {
            const X = lerp(p + 0.05, q - 0.05, i / m);
            mb.box(X - 0.02, Y + pl, zb + 0.06, X + 0.02, yt, zb + 0.06, 'Z');
          }
        }
        if (kind === 'konbini') {
          mb.use(ac, M.PLAIN);
          quadZ(mb, p, Y + pl + 0.95, q, Y + pl + 1.05, zb + 0.022);
        }
      }
    }
    if (kind === 'restaurant') {
      noren(mb, dx, dx + dw, Y + hd + 0.05, Math.abs(zb + 0.175 - z) < 0.03 ? z - 0.05 : zb + 0.16, {
        hex: ac === 0xf2b33c ? 0x4a5a94 : ac,
      });
      lantern(mb, left ? dx + dw + 0.35 : dx - 0.35, Math.min(yt - 0.2, Y + 2.2), z + 0.28, 0.2, { arm: z });
    }
  }
  const sw = Math.min(W * 0.92, (sb - 0.1) * 4.4, kind === 'konbini' ? 99 : 6);
  if (kind === 'konbini') {
    mb.use(ac, M.EMISSIVE, 60).box(x0 + 0.02, yt + 0.08, z, x1 - 0.02, y + h - 0.08, z + 0.16, 'xXyYZ');
    const c = Math.min(sw, (sb - 0.3) * 4);
    mb.sign('h', slot, (x0 + x1) / 2, yt + sb / 2, z + 0.185, c);
    mb.use(0xf8f6f0, M.PLAIN);
    quadZ(mb, x0 + 0.02, yt + 0.1, (x0 + x1) / 2 - c / 2 - 0.1, yt + 0.2, z + 0.185);
    quadZ(mb, (x0 + x1) / 2 + c / 2 + 0.1, yt + 0.1, x1 - 0.02, yt + 0.2, z + 0.185);
  } else if (o.sign !== false)
    fasciaSign(mb, (x0 + x1) / 2, yt + 0.06, z, sw, Math.min(sb - 0.1, sw / 3), { slot, group, lamps: r2.chance(0.5) });
  if (aw && dep >= 0.5 && kind !== 'closed')
    awning(mb, x0 + 0.05, x1 - 0.05, yt + 0.02, z, {
      kind: aw === true ? 'slope' : aw,
      depth: Math.min(1, dep),
      drop: aw === 'barrel' ? 0.5 : 0.35,
      hex: aw === 'flat' ? 0xc3ccd2 : ac,
      stripes: r2.chance(0.65),
      rods: false,
    });
  if (gk && kind !== 'open' && dep >= 0.6) {
    const dw = Math.min(1.8, W * 0.5),
      g0 = W < 2.6 ? null : left ? [a + dw + 0.1, x1 - 0.1] : [x0 + 0.1, b - dw - 0.1];
    if (g0 && g0[1] - g0[0] > 0.6)
      goods(mb, g0[0], g0[1], y, z + 0.02, { kind: gk === true ? 'fruit' : gk, d: Math.min(dep, 1.5) }, r2);
  }
  if (o.blade) bladeSigns(mb, left ? x0 + 0.2 : x1 - 0.2, yt + 0.2, yt + 2.6, z, { group }, r2);
}
/** Short split curtain above a door, y = top edge. */
export function noren(mb, x0, x1, y, z, { hex = 0x4a5a94, h = 0.62, n } = {}, lod = 0) {
  if (lod) return;
  const k = n ?? clamp(Math.round((x1 - x0) / 0.42), 2, 6),
    w = (x1 - x0) / k;
  mb.use(0x8f6a4a, M.WOOD).box(x0 - 0.08, y, z - 0.015, x1 + 0.08, y + 0.03, z + 0.015, 'xXyYzZ');
  for (let i = 0; i < k; i++) {
    const a = x0 + i * w + 0.012,
      b = a + w - 0.024,
      q = (i % 2) * 0.02;
    mb.use(hex, M.PLAIN);
    mb.quad([a, y - h, z + 0.03 + q], [b, y - h, z + 0.03 - q + 0.02], [b, y, z], [a, y, z]);
    mb.quad([b, y - h, z + 0.03 - q + 0.02], [a, y - h, z + 0.03 + q], [a, y, z], [b, y, z]);
  }
}

// ================================================================================================ railings, balconies
/** Railing along [[x,z],...] on height y. kind 'bars' | 'glass' | 'wall' | 'panel' (sheet metal) | 'slats' | 'mesh' | 'wood' | 'pipe', h, hex, glass (colour), closed, step between bars. */
export function railing(
  mb,
  pts,
  y,
  { kind = 'bars', h = 1.1, hex, glass = 0xb9d9ea, closed = false, step = 0.16 } = {},
  lod = 0,
) {
  if (lod > 1) return;
  const S = { closed },
    c = hex ?? { wall: 0xf0ece2, wood: 0xb98a5e, panel: 0xdfe3e5, glass: 0xc9d2d8 }[kind] ?? 0x7d8b9c,
    top = (w = 0.09, k = 0.05) => strip(mb, pts, w, y + h - k, y + h, { ...S, bottom: true }),
    P = (gap, w) => {
      for (const q of posts(pts, gap, closed)) post(mb, q, y, h - 0.05, w, w, 'xXzZ');
    };
  if (kind === 'wall') {
    mb.use(c, M.PLASTER);
    if (lod) return strip(mb, pts, 0.14, y, y + h, S);
    strip(mb, pts, 0.14, y, y + h - 0.06, { ...S, top: false });
    mb.use(mixHex(c, 0xffffff, 0.4), M.CONCRETE);
    return strip(mb, pts, 0.2, y + h - 0.06, y + h, { ...S, bottom: true });
  }
  if (lod) {
    if (kind === 'glass' || kind === 'panel') {
      mb.use(kind === 'glass' ? glass : c, kind === 'glass' ? M.GLASS : M.PLAIN);
      sheet(mb, pts, y, y + h, closed);
    }
    return;
  }
  mb.use(c, kind === 'wood' ? M.WOOD : M.PLAIN);
  if (kind === 'glass' || kind === 'panel' || kind === 'mesh') {
    top(0.08);
    P(kind === 'glass' ? 1.5 : 2, 0.045);
    if (kind === 'glass') {
      strip(mb, pts, 0.1, y, y + 0.09, S);
      mb.use(glass, M.GLASS);
      sheet(mb, pts, y + 0.09, y + h - 0.05, closed);
    } else {
      mb.use(c, kind === 'mesh' ? M.MESH : M.METAL_PANEL);
      sheet(mb, pts, y + 0.08, y + h - 0.05, closed);
    }
  } else if (kind === 'slats' || kind === 'wood') {
    const w = kind === 'wood';
    top(w ? 0.14 : 0.08);
    P(1.8, w ? 0.09 : 0.055);
    const n = w ? 3 : 4;
    for (let i = 0; i < n; i++) {
      const a = y + 0.12 + ((h - 0.22) * i) / n;
      strip(mb, pts, w ? 0.035 : 0.02, a, a + ((h - 0.22) / n) * 0.6, { ...S, bottom: true });
    }
  } else if (kind === 'pipe') {
    top(0.055, 0.055);
    strip(mb, pts, 0.045, y + h * 0.52, y + h * 0.52 + 0.045, { ...S, bottom: true });
    for (const q of posts(pts, 1.8, closed)) mb.cyl(q.x, y, q.z, 0.04, h - 0.055, 6, { cap: false });
  } else {
    const l = plen(pts),
      far = l > 32;
    top();
    P(Math.max(2, l / 26), 0.055);
    for (const a of far ? [0.1, 0.34, 0.58, 0.82].map((k) => k * h) : [0.08])
      strip(mb, pts, 0.024, y + a, y + a + 0.035, { ...S, bottom: true });
    if (!far)
      for (const q of posts(pts, Math.max(step, l / 44), closed)) rod(mb, q.x, y + 0.115, y + h - 0.05, q.z, 0.012);
  }
}
/** One balcony on a wall between x0 and x1, floor surface at y. o: depth, rail (kind of railing), h, hex (parapet or rail), slab (colour), th, curve (rounded front), far: also on lod 2, for the one balcony of a house (10 triangles). */
export function balcony(
  mb,
  x0,
  x1,
  z,
  y,
  { depth = 1.2, rail = 'bars', h = 1.1, hex, glass, slab = 0xe3e6e6, th = 0.16, curve = false, far = false } = {},
  lod = 0,
) {
  if (lod > 1 && !far) return;
  const D = z + depth;
  if (lod) {
    mb.use(rail === 'glass' ? (glass ?? 0xb9d9ea) : (hex ?? slab), rail === 'glass' ? M.GLASS : M.PLASTER).box(
      x0,
      y - th,
      z,
      x1,
      y + h,
      D,
      'xXyYZ',
    );
    return;
  }
  let f = [
    [x0, z],
    [x0, D],
    [x1, D],
    [x1, z],
  ];
  if (curve) {
    f = [[x0, z]];
    const n = 6,
      w = (x1 - x0) / 2,
      m = (x0 + x1) / 2;
    for (let i = 0; i <= n; i++) {
      const a = Math.PI - (Math.PI * i) / n;
      f.push([m + Math.cos(a) * w, z + depth * 0.45 + Math.sin(a) * depth * 0.55]);
    }
    f.push([x1, z]);
  }
  const inn = (e) =>
    f.map(([a, b], i) => {
      const p = f[Math.max(0, i - 1)],
        q = f[Math.min(f.length - 1, i + 1)],
        l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
      return curve
        ? [
            a + ((q[1] - p[1]) / l) * e * (i && i < f.length - 1 ? 1 : 0) + (i ? (i < f.length - 1 ? 0 : -e) : e),
            b - ((q[0] - p[0]) / l) * e * (i && i < f.length - 1 ? 1 : 0),
          ]
        : [a + (a === x0 ? e : -e), b === z ? z : D - e];
    });
  if (rail === 'wall') {
    const t = 0.12,
      p = inn(t);
    mb.use(slab, M.CONCRETE).poly(p, y);
    mb.poly(f, y - th, false);
    mb.use(hex ?? 0xf0ece2, M.PLASTER);
    sweep(
      mb,
      f,
      [
        [-t, 0],
        [-t, h],
      ],
      { y, caps: false },
    );
    sweep(
      mb,
      f,
      [
        [0, h],
        [0, -th],
      ],
      { y, caps: false },
    );
    mb.use(mixHex(hex ?? 0xf0ece2, 0xffffff, 0.45), M.CONCRETE);
    sweep(
      mb,
      f,
      [
        [-t - 0.03, h],
        [-t - 0.03, h + 0.05],
        [0.03, h + 0.05],
        [0.03, h],
        [-t - 0.03, h],
      ],
      { y, caps: false },
    );
    return;
  }
  mb.use(slab, M.CONCRETE).poly(f, y);
  mb.poly(f, y - th, false);
  sweep(
    mb,
    f,
    [
      [0, 0],
      [0, -th],
    ],
    { y, caps: false },
  );
  railing(mb, inn(0.07), y, { kind: rail, h, hex, glass, step: 0.19 });
}
/** Clothes on a pole between x0 and x1; the pole is at height y, distance z. */
export function laundry(mb, x0, x1, y, z, rng, lod = 0) {
  const r = own(rng, x0, y, z);
  if (lod) return;
  beam(mb.use(0xc9d2d8, M.PLAIN), [x0, y, z], [x1, y, z], 0.025, 0.025);
  let x = x0 + 0.08;
  const C = [0xfafaf5, 0xfafaf5, 0xf2a9c0, 0x9cc7ea, 0xf7e07a, 0xe5836a, 0x8fc6a8, 0x7f93c4];
  while (x < x1 - 0.3) {
    const w = Math.min(r.f(0.3, 0.75), x1 - 0.05 - x),
      h = r.f(0.45, 0.85),
      c = r.pick(C),
      t = r.f(-0.05, 0.05),
      two = (a, y0, b, y1) => {
        mb.quad([a, y0, z + t], [b, y0, z + t], [b, y1, z], [a, y1, z]);
        mb.quad([b, y0, z + t], [a, y0, z + t], [a, y1, z], [b, y1, z]);
      };
    mb.use(c, M.PLAIN);
    if (r.chance(0.4) && w > 0.4) {
      two(x, y - 0.24, x + w, y - 0.02);
      mb.quad(
        [x + w * 0.24, y - h, z + t],
        [x + w * 0.76, y - h, z + t],
        [x + w * 0.76, y - 0.24, z + t],
        [x + w * 0.24, y - 0.24, z + t],
      );
      mb.quad(
        [x + w * 0.76, y - h, z + t],
        [x + w * 0.24, y - h, z + t],
        [x + w * 0.24, y - 0.24, z + t],
        [x + w * 0.76, y - 0.24, z + t],
      );
    } else two(x, y - h, x + w, y - 0.02);
    x += w + r.f(0.06, 0.25);
  }
}
/**
 * Balconies over several storeys: floors at y0 + i * floorH, i < floors, `units` flats side by side. o: depth, rail, hex, slab, glass, frame, life 0..1 (laundry, air conditioners, plants, awnings),
 * doors (window doors on the wall behind, default true), fine = number of lower storeys with full detail (default 5), skip(i, u) => true leaves a unit out, gap between separate balconies (0 = continuous), cover (slab over the top one).
 * About 90 triangles per unit on the fine storeys, 25 above.
 */
export function balconyStack(
  mb,
  x0,
  x1,
  z,
  y0,
  floors,
  floorH,
  {
    depth = 1.25,
    units,
    rail = 'wall',
    hex,
    slab = 0xe3e6e6,
    glass,
    frame,
    life = 0.6,
    doors = true,
    fine = 5,
    skip,
    gap = 0,
    cover = false,
    h = 1.1,
    doorHex,
  } = {},
  rng,
  lod = 0,
) {
  const r = own(rng, x0, x1, y0);
  if (lod > 1) return;
  const n = units ?? Math.max(1, Math.round((x1 - x0) / 6)),
    s = (x1 - x0) / n,
    th = 0.16,
    aw = r.pick([0x8fc6a8, 0xe5836a, 0x9cc7ea, 0xf2d9a0]),
    D = z + depth;
  for (let f = 0; f < floors; f++) {
    const y = y0 + f * floorH,
      U = [];
    for (let u = 0; u < n; u++) {
      const k = [r.next(), r.next(), r.next(), r.next(), r.next()];
      if (!skip?.(f, u)) U.push([u, k]);
    }
    const run = [];
    for (const [u] of U) {
      const l = run[run.length - 1];
      if (l && !gap && l[1] === u) l[1] = u + 1;
      else run.push([u, u + 1]);
    }
    const kind = f < fine || lod || rail === 'wall' ? rail : rail === 'glass' ? 'glass' : 'panel';
    for (const [a, b] of run) {
      const X0 = x0 + a * s + gap / 2,
        X1 = x0 + b * s - gap / 2;
      if (f < fine || lod) balcony(mb, X0, X1, z, y, { depth, rail: kind, hex, slab, glass, h, th }, lod);
      else {
        mb.use(slab, M.CONCRETE).box(X0, y - th, z, X1, y, D, 'xXyYZ');
        mb.use(kind === 'glass' ? (glass ?? 0xb9d9ea) : (hex ?? 0xf0ece2), kind === 'glass' ? M.GLASS : M.PLASTER);
        const e = 0.05;
        sheet(
          mb,
          [
            [X0 + e, z],
            [X0 + e, D - e],
            [X1 - e, D - e],
            [X1 - e, z],
          ],
          y,
          y + h,
        );
      }
      if (!lod) {
        mb.use(mixHex(slab, 0xffffff, 0.3), M.PLAIN);
        for (let u = a + 1; u < b; u++)
          mb.cbox(x0 + u * s, y, z + (depth - 0.16) / 2, 0.05, Math.min(1.9, floorH - th - 0.3), depth - 0.16, 'xXYZ');
      }
    }
    if (lod) continue;
    for (const [u, k] of U) {
      const a = x0 + u * s + gap / 2 + 0.25,
        b = x0 + (u + 1) * s - gap / 2 - 0.25,
        w = Math.min(b - a, 2.6),
        c = k[4] < 0.5 ? a + w / 2 : b - w / 2,
        H = Math.min(2.15, floorH - 0.5);
      if (w < 0.6) continue;
      if (doors) {
        if (f < fine) windowGeo(mb, c, y + 0.02, z, w, H, { kind: 'sliding', hex: frame, sill: false, glass: doorHex });
        else pane(mb, c - w / 2, y + 0.05, c + w / 2, y + H, z + 0.03, doorHex);
      }
      if (f >= fine + 3) continue;
      const free = c > (a + b) / 2 ? a + 0.35 : b - 0.35,
        side = Math.abs(free - c) > w / 2 + 0.45;
      if (k[0] < life && side) acUnit(mb, free, y, z + 0.06, { foot: true });
      if (k[1] < life * 0.6 && depth > 0.8 && b - a > 1.2)
        laundry(
          mb,
          a + 0.1,
          Math.min(b - 0.1, a + 2.6),
          y + Math.min(1.95, floorH - 0.5),
          D - 0.32,
          new Rng(Math.floor(k[1] * 1e9)),
        );
      if (k[2] < life * 0.35) planterPot(mb, lerp(a, b, k[3]), y, D - 0.36, 0.13, new Rng(Math.floor(k[2] * 1e9)));
      if (k[3] < life * 0.12 && rail !== 'glass')
        awning(mb, a, b, y + floorH - th - 0.12, z, {
          depth: depth * 0.95,
          drop: 0.35,
          hex: aw,
          stripes: k[4] < 0.6,
          valance: 0.14,
        });
    }
  }
  if (cover) {
    const y = y0 + floors * floorH;
    mb.use(slab, M.CONCRETE).box(x0 + 0.03, y - th, z, x1 - 0.03, y, D, 'xXyYZ');
  }
}

// ================================================================================================ stairs
/** One flight climbing from (xa,ya) to (xb,yb) between z0 and z1, m steps; simple = plain slope. */
function flight(mb, xa, ya, xb, yb, z0, z1, m, hex, simple) {
  const s = xb > xa,
    q = (y0, y1) =>
      s
        ? [
            [xa, y0, z1],
            [xb, y1, z1],
            [xb, y1, z0],
            [xa, y0, z0],
          ]
        : [
            [xb, y1, z1],
            [xa, y0, z1],
            [xa, y0, z0],
            [xb, y1, z0],
          ];
  mb.use(mixHex(hex, 0xffffff, 0.3), M.METAL_PANEL);
  if (simple) mb.quad(...q(ya, yb));
  else
    for (let i = 0; i < m; i++) {
      const a = lerp(xa, xb, i / m),
        b = lerp(xa, xb, (i + 1) / m),
        y = lerp(ya, yb, i / m),
        y1 = lerp(ya, yb, (i + 1) / m);
      mb.box(a, y, z0, a, y1, z1, s ? 'x' : 'X');
      mb.box(Math.min(a, b), y, z0, Math.max(a, b), y1, z1, 'Y');
    }
  mb.quad(...q(ya - 0.12, yb - 0.12).reverse());
  mb.use(hex, M.PLAIN);
  for (const z of [z0, z1]) beam(mb, [xa, ya + 0.03, z], [xb, yb + 0.03, z], 0.05, 0.3, !simple);
}
function slopeRail(mb, xa, ya, xb, yb, z, kind, hex, simple, h = 1) {
  beam(mb.use(hex, M.PLAIN), [xa, ya + h, z], [xb, yb + h, z], 0.05, 0.05, false);
  if (kind === 'mesh' || kind === 'panel' || simple) {
    mb.use(hex, kind === 'mesh' ? M.MESH : kind === 'panel' ? M.METAL_PANEL : M.PLAIN);
    if (kind === 'bars' || kind === 'pipe') {
      beam(mb, [xa, ya + h * 0.55, z], [xb, yb + h * 0.55, z], 0.03, 0.03, false);
      return;
    }
    const s = xb > xa,
      a = [s ? xa : xb, s ? ya : yb],
      b = [s ? xb : xa, s ? yb : ya],
      q = [
        [a[0], a[1] + 0.22, z],
        [b[0], b[1] + 0.22, z],
        [b[0], b[1] + h - 0.03, z],
        [a[0], a[1] + h - 0.03, z],
      ];
    mb.quad(...q);
    mb.quad(q[1], q[0], q[3], q[2]);
    return;
  }
  const n = Math.max(2, Math.round(Math.abs(xb - xa) / 0.3));
  for (let i = 0; i <= n; i++) {
    const x = lerp(xa, xb, clamp(i / n, 0.03, 0.97)),
      y = lerp(ya, yb, clamp(i / n, 0.03, 0.97));
    rod(mb, x, y + 0.1, y + h, z, 0.014);
  }
}
/**
 * Zigzag steel stair on a wall: from (x, z) it takes about 4.6 m along x and 2 * w + 0.3 in front of the wall. Climbs `floors` storeys of floorH from y0; every storey ends on a landing at the x side.
 * o: w (flight), len, hex, rail 'bars' | 'mesh' | 'panel', fine (storeys with real steps, default 3), roof, posts. Returns { w, d }.
 */
export function exteriorStair(
  mb,
  x,
  z,
  y0,
  floors,
  floorH,
  { w = 0.95, len, hex = 0x8b99a8, rail = 'bars', fine = 3, roof = false } = {},
  lod = 0,
) {
  if (rail === 'wall') rail = 'panel';
  const m = Math.max(4, Math.round(floorH / 2 / 0.185)),
    la = 1.05,
    L = len ?? m * 0.25 + 2 * la + 0.1,
    D = 2 * w + 0.3,
    e = 0.05,
    xa = x + la,
    xb = x + L - la,
    z1 = z + e + w,
    z2 = z1 + 0.12,
    z3 = z2 + w,
    X0 = x + e,
    X1 = x + L - e;
  if (lod > 1) return { w: L, d: D };
  if (lod) {
    for (let i = 0; i < floors; i++) {
      const y = y0 + i * floorH;
      mb.use(hex, M.PLAIN).box(X0, y + floorH - 0.3, z, X1, y + floorH, z3, 'xXyZY');
      mb.quad(
        [xa, y - 0.2, z3 + 0.1],
        [xb, y + floorH / 2 - 0.2, z3 + 0.1],
        [xb, y + floorH / 2 + 0.5, z3 + 0.1],
        [xa, y + 0.5, z3 + 0.1],
      );
    }
    return { w: L, d: D };
  }
  const land = (a, b, y) => {
      mb.use(mixHex(hex, 0xffffff, 0.3), M.METAL_PANEL).box(a, y - 0.1, z, b, y, z3, 'xXyYZ');
    },
    top = y0 + floors * floorH;
  for (let i = 0; i < floors; i++) {
    const y = y0 + i * floorH,
      h = y + floorH / 2,
      t = y + floorH,
      s = i >= fine,
      k = s && rail === 'bars' ? 'pipe' : rail;
    flight(mb, xa, y, xb, h, z2, z3, m, hex, s);
    land(xb, X1, h);
    flight(mb, xb, h, xa, t, z + e, z1, m, hex, s);
    land(X0, xa, t);
    slopeRail(mb, xa, y, xb, h, z3, rail, hex, s);
    slopeRail(mb, xb, h, xa, t, z1, rail, hex, s);
    railing(
      mb,
      [
        [xb + 0.14, z3 - 0.03],
        [X1 - 0.03, z3 - 0.03],
        [X1 - 0.03, z + 0.05],
      ],
      h,
      { kind: k, h: 1, hex, step: 0.24 },
    );
    railing(
      mb,
      i === floors - 1
        ? [
            [X0 + 0.03, z + 0.05],
            [X0 + 0.03, z3 - 0.03],
            [xa - 0.14, z3 - 0.03],
            [xa - 0.14, z2],
          ]
        : [
            [X0 + 0.03, z + 0.05],
            [X0 + 0.03, z3 - 0.03],
            [xa - 0.14, z3 - 0.03],
          ],
      t,
      { kind: k, h: 1, hex, step: 0.24 },
    );
  }
  mb.use(hex, M.PLAIN);
  const T = top + (roof ? 2.35 : -0.1);
  for (const [a, b] of [
    [x, x + 0.12],
    [x + L - 0.12, x + L],
  ])
    mb.box(a, y0, z3 - 0.06, b, a === x ? T : roof ? T : top - floorH / 2 - 0.1, z3 + 0.06, 'xXzZ');
  if (roof)
    mb.use(mixHex(hex, 0xffffff, 0.4), M.ROOF_METAL).box(x - 0.1, T, z, x + L + 0.1, T + 0.1, z3 + 0.2, 'xXyYZ');
  return { w: L, d: D };
}
/** Solid or steel stair climbing towards -z: first riser at z, height y0 to y1, centre x. o: w, n (steps), tread, hex, mat, rail 'both' | 'side' | 'middle' | false, solid, back. Returns its run. */
export function straightStair(
  mb,
  x,
  z,
  y0,
  y1,
  { w = 1.5, n, tread = 0.29, hex = 0xcfd5d8, mat = M.CONCRETE, rail = 'both', railHex = 0x8b99a8, back = true } = {},
  lod = 0,
) {
  const H = y1 - y0,
    m = n ?? Math.max(1, Math.ceil(H / 0.175)),
    r = H / m,
    x0 = x - w / 2,
    x1 = x + w / 2,
    run = m * tread,
    zb = z - run;
  if (lod > 1) return run;
  mb.use(hex, mat);
  if (lod) {
    mb.quad([x0, y0, z], [x1, y0, z], [x1, y1, zb], [x0, y1, zb]);
    for (const [X, d] of [
      [x0, -1],
      [x1, 1],
    ])
      sideTri(mb, X, d, [
        [zb, y0],
        [z, y0],
        [zb, y1],
      ]);
    return run;
  }
  steps(mb, x0, x1, z, y0, m, r, tread);
  for (const [X, d] of [
    [x0, -1],
    [x1, 1],
  ]) {
    sideTri(mb, X, d, [
      [zb, y0],
      [z, y0],
      [zb, y1],
    ]);
    for (let i = 0; i < m; i++)
      sideTri(mb, X, d, [
        [z - (i + 1) * tread, y0 + (i + 1) * r],
        [z - i * tread, y0 + i * r],
        [z - i * tread, y0 + (i + 1) * r],
      ]);
  }
  if (back) mb.box(x0, y0, zb, x1, y1, zb, 'z');
  if (rail && H > 0.5) {
    const X = rail === 'both' ? [x0 + 0.08, x1 - 0.08] : rail === 'side' ? [x1 - 0.08] : [x];
    for (const q of X)
      at(mb, q, 0, z, Math.PI / 2, () =>
        slopeRail(mb, 0.12, y0 + r * 0.9, run - 0.1, y1, 0, 'bars', railHex, run > 4, 0.92),
      );
  }
  return run;
}
/** Spiral stair round (x,z), radius r, climbing h from y0. turns, a0 = start angle, fine: with bars. */
export function spiralStair(mb, x, z, y0, h, { r = 1, turns, a0 = 0, hex = 0x8b99a8 } = {}, lod = 0) {
  if (lod > 1) return;
  if (lod) {
    mb.use(hex, M.PLAIN).cyl(x, y0, z, r * 0.9, h, 6);
    return;
  }
  const n = Math.max(4, Math.round(h / 0.2)),
    T = turns ?? n / 13,
    da = (T * TAU) / n,
    dy = h / n,
    P = (a, R, y) => [x + Math.cos(a) * R, y, z - Math.sin(a) * R],
    rail = [];
  mb.use(hex, M.PLAIN).cyl(x, y0, z, 0.08, h + 1, 7);
  const lt = mixHex(hex, 0xffffff, 0.3);
  for (let i = 0; i < n; i++) {
    const a = a0 + i * da,
      b = a + da * 1.0,
      y = y0 + (i + 1) * dy,
      p = P(a, 0.07, y),
      q = P(a, r, y),
      s = P(b, r, y),
      t = P(b, 0.07, y),
      d = (v) => [v[0], v[1] - 0.05, v[2]];
    mb.use(lt, M.METAL_PANEL).quad(p, q, s, t);
    mb.quad(d(t), d(s), d(q), d(p));
    mb.use(hex, M.PLAIN).quad(d(q), d(s), s, q);
    mb.quad(d(p), d(q), q, p);
    mb.quad(d(s), d(t), t, s);
    rail.push(P(a + da / 2, r - 0.04, y + 0.95));
    if (i % 2 === 0) {
      const g = P(a + da / 2, r - 0.04, 0);
      rod(mb, g[0], y, y + 0.95, g[2], 0.013);
    }
  }
  if (rail.length > 1) mb.tube(rail, 0.025, 3);
}
/** Vertical ladder on a wall. cage: safety hoops. */
export function ladder(mb, x, y0, y1, z, { w = 0.42, hex = 0x8b99a8, cage = false } = {}, lod = 0) {
  if (lod) return;
  const Z = z + 0.16;
  mb.use(hex, M.PLAIN);
  for (const s of [-1, 1]) mb.box(x + (s * w) / 2 - 0.02, y0, Z - 0.03, x + (s * w) / 2 + 0.02, y1, Z + 0.03, 'xXYzZ');
  const n = clamp(Math.floor((y1 - y0) / 0.32), 1, 40);
  for (let i = 1; i <= n; i++) {
    const y = y0 + ((y1 - y0) * i) / (n + 1);
    mb.box(x - w / 2 + 0.02, y, Z, x + w / 2 - 0.02, y + 0.03, Z, 'zZ');
  }
  if (cage)
    for (let y = y0 + 2.2; y < y1; y += 1)
      sheet(
        mb,
        [
          [x - w / 2, Z],
          [x - w * 0.7, Z + 0.45],
          [x, Z + 0.68],
          [x + w * 0.7, Z + 0.45],
          [x + w / 2, Z],
        ],
        y,
        y + 0.05,
      );
}
/** Iron fire escape on a facade: grated balconies at y0 + i * floorH joined by steep flights, drop ladder below. Footprint w x depth. */
export function fireEscape(
  mb,
  x0,
  z,
  y0,
  floors,
  floorH,
  { w = 4.2, depth = 1.15, hex = 0x55657e, fine = 4 } = {},
  lod = 0,
) {
  if (lod > 1) return;
  const x1 = x0 + w,
    D = z + depth;
  for (let i = 0; i < floors; i++) {
    const y = y0 + i * floorH;
    if (lod) {
      mb.use(hex, M.PLAIN).box(x0, y - 0.1, z, x1, y + 0.9, D, 'xXYyZ');
      continue;
    }
    mb.use(hex, M.PLAIN).box(x0, y - 0.07, z, x1, y, D, 'xXyYZ');
    railing(
      mb,
      [
        [x0 + 0.06, z],
        [x0 + 0.06, D - 0.06],
        [x1 - 0.06, D - 0.06],
        [x1 - 0.06, z],
      ],
      y,
      { kind: i < fine ? 'bars' : 'pipe', h: 0.95, hex, step: 0.26 },
    );
    for (const X of [x0 + 0.3, x1 - 0.3]) beam(mb, [X, y - 0.09, D - 0.15], [X, y - 0.85, z + 0.02], 0.05, 0.05, false);
    if (i < floors - 1) {
      const f = i % 2,
        a = f ? x1 - 0.8 : x0 + 0.8,
        b = f ? x0 + 1.1 : x1 - 1.1,
        m = Math.max(5, Math.round(floorH / 0.24));
      flight(mb, a, y, b, y + floorH - 0.07, D - 0.62, D - 0.16, m, hex, i >= fine);
    }
  }
  if (!lod) ladder(mb, x0 + 0.5, y0 - floorH * 0.62, y0 - 0.07, z + depth * 0.5, { hex });
}
/**
 * Open access corridor on a wall (danchi, cheap apartments). Storeys i = first..floors-1 at y0 + i * floorH get a slab and a parapet, storey 0 stands on the ground.
 * o: depth, units (flats per storey), rail, hex, slab, doorHex, fine (storeys with real doors), roof (slab over the last one, default true), posts. Doors, kitchen windows, meters and lamps are chosen by rng.
 */
export function galleryCorridor(
  mb,
  x0,
  x1,
  z,
  y0,
  floors,
  floorH,
  {
    depth = 1.5,
    units,
    rail = 'wall',
    hex,
    slab = 0xdfe3e4,
    doorHex,
    fine = 4,
    roof = true,
    first = 1,
    posts: ps = false,
    far = false,
  } = {},
  rng,
  lod = 0,
) {
  const r = own(rng, x0, x1, y0),
    n = units ?? Math.max(1, Math.round((x1 - x0) / 5.5)),
    s = (x1 - x0) / n,
    D = z + depth,
    dc = doorHex ?? r.pick([0x6f8aa6, 0x5f8a78, 0xb5745c, 0xd9d5cb, 0x9fb4c4]),
    flip = r.chance(0.5);
  if (lod > 1) {
    if (far)
      for (let f = first; f < floors; f++)
        balcony(mb, x0, x1, z, y0 + f * floorH, { depth, rail, hex, slab, far }, lod);
    return;
  } // far: the parapets also on lod 2, 10 triangles each
  for (let f = 0; f < floors; f++) {
    const y = y0 + f * floorH;
    if (f >= first) balcony(mb, x0, x1, z, y, { depth, rail, hex, slab, th: 0.18 }, lod);
    for (let u = 0; u < n; u++) {
      const k = [r.next(), r.next(), r.next()];
      if (lod) continue;
      const a = x0 + u * s,
        m = flip ? -1 : 1,
        c = a + s / 2,
        dx = c - m * s * 0.2,
        wx = c + m * s * 0.2;
      if (f < fine) door(mb, dx, y, z, 0.85, 2.0, { kind: 'flat', hex: k[0] < 0.12 ? mixHex(dc, 0x7d6e60, 0.4) : dc });
      else {
        mb.use(dc, M.PLAIN);
        quadZ(mb, dx - 0.43, y, dx + 0.43, y + 2, z + 0.03);
      }
      const w = Math.min(1.3, s * 0.32);
      if (w > 0.5) {
        if (f < fine) windowGeo(mb, wx, y + 1.05, z, w, 0.9, { grille: 0xe3e6e6, sill: false });
        else pane(mb, wx - w / 2, y + 1.05, wx + w / 2, y + 1.95, z + 0.03);
      }
      if (f < fine && s > 2.95) {
        const q = clamp(dx - m * 0.72, x0 + 0.24, x1 - 0.24);
        mb.use(0xd3dade, M.PLAIN).box(q - 0.13, y + 0.9, z, q + 0.13, y + 1.45, z + 0.12, 'xXyYZ');
        if (k[1] < 0.5) {
          mb.use(0xfff0cc, M.EMISSIVE, 90).box(q - 0.07, y + 1.95, z, q + 0.07, y + 2.1, z + 0.09, 'xXyYZ');
        }
        if (k[2] < 0.25) planterPot(mb, c, y, z + 0.25, 0.13, new Rng(Math.floor(k[2] * 1e9)));
      }
    }
  }
  if (roof) {
    const y = y0 + floors * floorH;
    mb.use(slab, M.CONCRETE).box(x0 - 0.05, y - 0.18, z, x1 + 0.05, y, D + 0.1, 'xXyYZ');
  }
  if (ps && !lod) {
    mb.use(slab, M.CONCRETE);
    for (let u = 0; u <= n; u++) {
      const X = clamp(x0 + u * s, x0 + 0.25, x1 - 0.25);
      for (let f = 0; f < floors - (roof ? 0 : 1); f++)
        mb.cbox(X, y0 + f * floorH, D - 0.33, 0.2, floorH - 0.18, 0.2, 'xXzZ');
    }
  }
}

// ================================================================================================ wall life
/** Outdoor unit of an air conditioner, back at z, base at y. foot: stands on the floor (else on brackets), pipe: length of the hose downwards. About 30 triangles. */
export function acUnit(
  mb,
  x,
  y,
  z,
  { w = 0.78, h = 0.56, d = 0.29, hex = 0xe9ecec, foot = false, pipe = 0 } = {},
  lod = 0,
) {
  if (lod) return;
  const b = foot ? 0.07 : 0,
    s = z + (foot ? 0.02 : 0.1),
    f = s + d;
  mb.use(hex, M.PLAIN).box(x - w / 2, y + b, s, x + w / 2, y + b + h, f, 'xXyYZ' + (foot ? 'z' : ''));
  mb.use(0x6f7d92, M.PLAIN);
  disc(mb, x - w * 0.14, y + b + h / 2, f + 0.02, h * 0.38, 9);
  mb.use(0xc9d2d8, M.PLAIN);
  disc(mb, x - w * 0.14, y + b + h / 2, f + 0.04, h * 0.11, 5);
  quadZ(mb, x + w * 0.31, y + b + h * 0.15, x + w * 0.44, y + b + h * 0.85, f + 0.02);
  mb.use(0x8b99a8, M.PLAIN);
  if (!foot)
    for (const q of [-1, 1])
      mb.box(x + q * w * 0.32 - 0.02, y - 0.05, z, x + q * w * 0.32 + 0.02, y, f - 0.03, 'xXyYZ');
  if (pipe) mb.use(0xdfe3e2, M.PLAIN).box(x + w / 2 + 0.04, y - pipe, z, x + w / 2 + 0.11, y + 0.3, z + 0.06, 'xXyYZ');
}
/** Air conditioners one above the other with a common pipe duct, one per storey (skip = share left out). */
export function acColumn(mb, x, z, y0, floors, floorH, { side = 1, skip = 0.2, hex } = {}, rng, lod = 0) {
  const r = own(rng, x, z, y0);
  if (lod) return;
  for (let i = 0; i < floors; i++) {
    const k = r.next(),
      j = r.f(-0.08, 0.08);
    if (k >= skip) acUnit(mb, x, y0 + i * floorH + j, z, { hex });
  }
  mb.use(0xd3dade, M.PLAIN).box(
    x + side * 0.55 - 0.07,
    y0 - 0.6,
    z,
    x + side * 0.55 + 0.07,
    y0 + (floors - 1) * floorH + 0.5,
    z + 0.08,
    'xXyYZ',
  );
}
/** n electricity meters in a row with a conduit. */
export function meterBoxes(mb, x, y, z, n = 3, { hex = 0xcfd6da } = {}, lod = 0) {
  if (lod) return;
  const s = 0.32;
  for (let i = 0; i < n; i++) {
    const X = x + (i - (n - 1) / 2) * s;
    mb.use(hex, M.PLAIN).box(X - 0.12, y, z, X + 0.12, y + 0.36, z + 0.12, 'xXyYZ');
    mb.use(0x7f93a8, M.PLAIN);
    disc(mb, X, y + 0.22, z + 0.142, 0.075, 7);
  }
  mb.use(0x8b99a8, M.PLAIN).box(x - (n * s) / 2, y - 0.12, z, x + (n * s) / 2, y - 0.06, z + 0.06, 'xXyYZ');
}
/** Vertical pipes on a wall from y0 to y1: n pipes, clamps every 2.4 m; shoe: outlet bend at the foot (rainwater). */
export function pipeRun(mb, x, y0, y1, z, { r = 0.05, n = 1, gap = 0.16, hex = 0xb9c4cc, shoe = false } = {}, lod = 0) {
  if (lod) return;
  for (let i = 0; i < n; i++) {
    const X = x + (i - (n - 1) / 2) * gap;
    mb.use(hex, M.PLAIN).cyl(X, y0 + (shoe ? 0.12 : 0), z + r + 0.04, r, y1 - y0 - (shoe ? 0.12 : 0), 6, {
      cap: false,
    });
    if (shoe) beam(mb, [X, y0 + 0.17, z + r + 0.04], [X, y0 + 0.06, z + r + 0.24], r * 1.9, r * 1.9);
  }
  mb.use(mixHex(hex, 0x55657e, 0.4), M.PLAIN);
  const w = ((n - 1) * gap) / 2 + r + 0.03,
    k = clamp(Math.round((y1 - y0) / 2.4), 1, 14);
  for (let i = 0; i < k; i++) {
    const y = lerp(y0, y1, (i + 0.6) / k);
    mb.box(x - w, y, z, x + w, y + 0.05, z + 2 * r + 0.07, 'xXyYZ');
  }
}
/** Rectangular ventilation duct up a wall with flanges and an outlet hood. */
export function ductRiser(
  mb,
  x,
  z,
  y0,
  y1,
  { w = 0.5, d = 0.4, hex = 0xc3ccd2, hood = true, stub = true } = {},
  lod = 0,
) {
  if (lod > 1) return;
  const s = z + (lod ? 0 : 0.06);
  mb.use(hex, M.METAL_PANEL).box(x - w / 2, y0, s, x + w / 2, y1, s + d, lod ? 'xXyYZ' : 'xXyYZz');
  if (lod) return;
  mb.use(mixHex(hex, 0xffffff, 0.35), M.PLAIN);
  const n = clamp(Math.round((y1 - y0) / 1.8), 1, 12);
  for (let i = 1; i <= n; i++) {
    const y = lerp(y0, y1, i / (n + 1));
    mb.box(x - w / 2 - 0.03, y, z, x + w / 2 + 0.03, y + 0.05, s + d + 0.03, 'xXyYZ');
  }
  if (stub) mb.box(x - w / 2 - 0.02, y0 + 0.12, z, x + w / 2 + 0.02, y0 + 0.18, s + 0.03, 'xXyY');
  if (hood) beam(mb.use(hex, M.METAL_PANEL), [x, y1 + 0.1, s + d / 2], [x, y1 + 0.42, s + d + 0.3], w * 1.12, d * 1.1);
}
/** Grey junction or telephone box with a conduit; h upwards. */
export function cableBox(mb, x, y, z, { w = 0.4, h = 0.55, hex = 0xbcc6cf, up = 1.5 } = {}, lod = 0) {
  if (lod) return;
  mb.use(hex, M.PLAIN).box(x - w / 2, y, z, x + w / 2, y + h, z + 0.18, 'xXyYZ');
  mb.use(mixHex(hex, 0x3a4660, 0.25), M.PLAIN);
  quadZ(mb, x + w * 0.3, y + h * 0.4, x + w * 0.38, y + h * 0.6, z + 0.2);
  if (up) mb.box(x - 0.025, y + h, z, x + 0.025, y + h + up, z + 0.05, 'xXYZ');
}
/** Vent on a wall. kind 'hood' | 'grille' | 'round' (kitchen fan). */
export function vent(mb, x, y, z, { kind = 'hood', w = 0.35, hex = 0xc9d2d8 } = {}, lod = 0) {
  if (lod) return;
  const h = w / 2;
  if (kind === 'hood') {
    mb.use(hex, M.PLAIN);
    const d = z + w * 0.6;
    mb.quad([x - h, y, d], [x + h, y, d], [x + h, y + w, z], [x - h, y + w, z]);
    for (const s of [-1, 1])
      sideTri(mb, x + s * h, s, [
        [z, y],
        [d, y],
        [z, y + w],
      ]);
    mb.use(0x6f7d92, M.PLAIN).box(x - h, y, z, x + h, y, d, 'y');
    return;
  }
  mb.use(hex, M.PLAIN);
  if (kind === 'round') {
    at(mb, x, y + h, z, 0, () => {
      mb.push().rotateX(Math.PI / 2);
      mb.cyl(0, 0, 0, h, 0.12, 9);
      mb.pop();
    });
    mb.use(0x6f7d92, M.PLAIN);
    disc(mb, x, y + h, z + 0.142, h * 0.75, 8);
    return;
  }
  mb.box(x - h, y, z, x + h, y + w, z + 0.05, 'xXyYZ');
  mb.use(0x6f7d92, M.PLAIN);
  for (let i = 0; i < 4; i++)
    quadZ(
      mb,
      x - h + 0.04,
      y + 0.05 + (i * (w - 0.08)) / 4,
      x + h - 0.04,
      y + 0.05 + (i * (w - 0.08)) / 4 + w * 0.11,
      z + 0.072,
    );
}
/** Wall lamp, glows at night. kind 'box' | 'arm' (shade on an arm) | 'globe' | 'tube' (long, w). */
export function lampWall(mb, x, y, z, kind = 'box', { w = 0.9, hex = 0x55657e } = {}, lod = 0) {
  if (lod) return;
  const lit = () => mb.use(0xfff0cc, M.EMISSIVE, 110);
  if (kind === 'arm') {
    beam(mb.use(hex, M.PLAIN), [x, y, z], [x, y + 0.12, z + 0.42], 0.03, 0.03, false);
    mb.cyl(x, y - 0.06, z + 0.42, 0.17, 0.18, 7, { r1: 0.04 });
    lit();
    lid(mb, x, y - 0.065, z + 0.42, 0.15, 7, false);
  } else if (kind === 'globe') {
    mb.use(hex, M.PLAIN).box(x - 0.04, y - 0.03, z, x + 0.04, y + 0.03, z + 0.14, 'xXyY');
    lit();
    mb.sphere(x, y, z + 0.24, 0.12, 7, 5);
  } else if (kind === 'tube') {
    mb.use(hex, M.PLAIN).box(x - w / 2, y, z, x + w / 2, y + 0.05, z + 0.1, 'xXyYZ');
    lit();
    mb.box(x - w / 2 + 0.04, y - 0.05, z + 0.02, x + w / 2 - 0.04, y, z + 0.08, 'xXyzZ');
  } else {
    mb.use(hex, M.PLAIN).box(x - 0.07, y + 0.18, z, x + 0.07, y + 0.22, z + 0.15, 'xXyYZ');
    lit();
    mb.box(x - 0.055, y, z, x + 0.055, y + 0.18, z + 0.12, 'xXyZ');
  }
}
/** Climbing plant on a wall: leafy skin with an irregular upper edge, growing from y0. hex is the light colour. */
export function ivy(mb, x0, x1, y0, y1, z, { hex = 0x7fbf63, hang = false } = {}, rng, lod = 0) {
  const r = own(rng, x0, x1, y0);
  if (lod > 1) return;
  const n = clamp(Math.round((x1 - x0) / (lod ? 1.6 : 0.4)), 2, lod ? 5 : 20),
    m = lod ? 2 : 4,
    H = y1 - y0,
    r2 = new Rng(r.uint()),
    ph = r2.f(0, TAU),
    f1 = r2.f(1.1, 1.9),
    f2 = r2.f(2.6, 3.8),
    top = Array.from({ length: n + 1 }, (_, i) => {
      const u = ((x1 - x0) * i) / n;
      return (
        H *
        (0.72 + 0.17 * Math.sin(ph + u * f1) + 0.07 * Math.sin(ph * 2 + u * f2) + (i % 2 ? 0.035 : -0.035)) *
        (i === 0 || i === n ? 0.72 : 1)
      );
    }),
    X = top.map((_, i) => lerp(x0, x1, i / n) + (i % n ? r2.f(-0.08, 0.08) : 0)),
    id = [];
  for (let i = 0; i <= n; i++)
    for (let j = 0; j <= m; j++) {
      const e = i === 0 || i === n || j === m || (hang && j === 0),
        t = j / m,
        y = hang ? y1 - top[i] * t : y0 + top[i] * t,
        x = X[i],
        o = lod ? (e ? 0 : 0.2) : e ? -0.02 : 0.03 + Math.min(r2.f(0.05, 0.15), (top[i] / m) * 0.8);
      mb.use(mixHex(mixHex(hex, 0x2f7a62, 0.55), hex, clamp(0.3 + t * 0.5 + r2.f(-0.15, 0.3), 0, 1)), M.LEAVES);
      id.push(mb.v(x, y, z + o, r2.f(-0.4, 0.4), hang && j === m ? -0.3 : 0.35, 1, x, y));
    }
  const w = m + 1;
  for (let i = 0; i < n; i++)
    for (let j = 0; j < m; j++) {
      const a = id[i * w + j],
        b = id[(i + 1) * w + j],
        c = b + 1,
        d = a + 1;
      if (hang) {
        mb.i3(a, c, b);
        mb.i3(a, d, c);
      } else {
        mb.i3(a, b, c);
        mb.i3(a, c, d);
      }
    }
}
/** Horizontal bands round a box {x0,z0,x1,z1}: ys = heights, h, d = projection. pilasters: vertical strips at equal distances on a wall (use inside onSide). */
export function bands(mb, q, ys, { h = 0.25, d = 0.1, hex = 0xf6f4ee, mat = M.PLASTER } = {}, lod = 0) {
  if (lod > 1) return;
  const o = lod ? Math.max(d, 0.1) : d;
  mb.use(hex, mat);
  for (const y of ys)
    sweep(
      mb,
      outline(q),
      [
        [0, h],
        [o, h],
        [o, 0],
        [0, 0],
      ],
      { closed: true, y },
    );
}
export function pilasters(
  mb,
  L,
  y0,
  y1,
  z,
  { n, w = 0.4, d = 0.15, hex = 0xf6f4ee, mat = M.PLASTER, cap = true } = {},
  lod = 0,
) {
  if (lod > 1) return;
  const k = n ?? Math.max(2, Math.round(L / 4) + 1);
  for (let i = 0; i < k; i++) {
    const x = lerp(w / 2, L - w / 2, i / (k - 1 || 1));
    mb.use(hex, mat).box(x - w / 2, y0, z, x + w / 2, y1, z + d, 'xXYZ');
    if (cap && !lod) {
      mb.box(x - w / 2 - 0.06, y1 - 0.35, z, x + w / 2 + 0.06, y1 - 0.12, z + d + 0.06, 'xXyYZ');
      mb.box(x - w / 2 - 0.05, y0, z, x + w / 2 + 0.05, y0 + 0.4, z + d + 0.05, 'xXYZ');
    }
  }
}
/** Vertical or horizontal sun blades in front of a facade (wall frame, 0..L). dir 'v' | 'h', step, depth d, thickness t. */
export function fins(mb, L, y0, y1, z, { dir = 'v', step = 1.6, d = 0.35, t = 0.07, hex = 0xe9ecee } = {}, lod = 0) {
  if (lod > 1) return;
  mb.use(hex, M.PLAIN);
  const s = lod ? step * 2 : step;
  if (dir === 'v') {
    const n = clamp(Math.round(L / s), 1, 60);
    for (let i = 0; i <= n; i++) {
      const x = lerp(t, L - t, i / n);
      mb.box(x - t / 2, y0, z, x + t / 2, y1, z + d, 'xXyYZ');
    }
  } else {
    const n = clamp(Math.round((y1 - y0) / s), 1, 60);
    for (let i = 0; i <= n; i++) {
      const y = lerp(y0 + t, y1 - t, i / n);
      mb.box(0.05, y - t / 2, z, L - 0.05, y + t / 2, z + d, 'xXyYZ');
    }
  }
}

// ================================================================================================ parapets and roofs
/** Outline of a box {x0,z0,x1,z1} or polygon [[x,z],...] as a path with the outside on the right. */
export const outline = (q) =>
  Array.isArray(q)
    ? signedArea(q) > 0
      ? q.slice().reverse()
      : q
    : [
        [q.x0, q.z1],
        [q.x1, q.z1],
        [q.x1, q.z0],
        [q.x0, q.z0],
      ];
/** Path moved to the left (inwards) by e. */
function insetPath(p, e, closed) {
  const n = p.length,
    d = (u, v) => {
      const l = Math.hypot(v[0] - u[0], v[1] - u[1]) || 1;
      return [(v[1] - u[1]) / l, -(v[0] - u[0]) / l];
    };
  return p.map((q, i) => {
    const g = i || closed ? d(p[(i + n - 1) % n], q) : d(q, p[1]),
      h = i < n - 1 || closed ? d(q, p[(i + 1) % n]) : g,
      x = g[0] + h[0],
      z = g[1] + h[1],
      k = Math.max(0.3, x * x + z * z);
    return [q[0] + ((2 * x) / k) * e, q[1] + ((2 * z) / k) * e];
  });
}
/** Open path cut by e at both ends. */
const shorten = (p, e) => {
  const m = (a, b) => {
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]),
        k = Math.min(e / l, 0.4);
      return [lerp(a[0], b[0], k), lerp(a[1], b[1], k)];
    },
    n = p.length;
  return [m(p[0], p[1]), ...p.slice(1, -1), m(p[n - 1], p[n - 2])];
};
/**
 * Flat roof surface at y with an edge, for a box or a polygon. o: kind 'plain' | 'coping' | 'cornice' | 'rail' (kerb with railing) | 'crenel' | 'crown' (raised middle of the front, boxes only) | 'curb' | 'louver' (tall screen),
 * h, t, hex, mat (wall), coping (colour), roof, roofMat, rail (kind of railing), railHex, gates [[s0,s1]] parts of the edge left out (walls standing there), surface: false = edge only.
 */
export function parapet(
  mb,
  q,
  y,
  {
    kind = 'plain',
    h = 0.9,
    t = 0.22,
    hex = 0xf0ece2,
    mat = M.PLASTER,
    coping,
    roof = 0xc3ccd2,
    roofMat = M.ROOF_FLAT,
    rail = 'bars',
    railHex,
    gates,
    surface = true,
  } = {},
  lod = 0,
) {
  const P = outline(q);
  if (surface) {
    mb.use(roof, roofMat);
    if (Array.isArray(q)) mb.poly(P, y);
    else mb.box(q.x0, y, q.z0, q.x1, y, q.z1, 'Y');
  }
  if (lod > 1) return;
  const C = cutPath(P, gates, true),
    cop = coping ?? mixHex(hex, 0xffffff, 0.45),
    H = kind === 'rail' || kind === 'curb' ? 0.28 : h;
  for (const p of C.solid) {
    const S = { closed: C.whole, y },
      body = (a) =>
        sweep(
          mb,
          p,
          [
            [-t, 0],
            [-t, a],
            [0, a],
            [0, 0],
          ],
          S,
        );
    mb.use(hex, mat);
    if (lod || kind === 'plain' || kind === 'curb' || kind === 'rail') {
      body(H);
      if (kind === 'rail' && !lod)
        railing(mb, insetPath(C.whole ? p : shorten(p, 0.07), t / 2, C.whole), y + H, {
          kind: rail,
          h: Math.max(0.6, h - H + 0.2),
          hex: railHex,
          closed: C.whole,
        });
      continue;
    }
    if (kind === 'cornice') {
      const k = Math.min(1, h / 0.9);
      sweep(
        mb,
        p,
        [
          [-t, 0],
          [-t, h],
          [0.34 * k, h],
          [0.34 * k, h - 0.12 * k],
          [0.2 * k, h - 0.2 * k],
          [0.2 * k, h - 0.36 * k],
          [0.06, h - 0.46 * k],
          [0.06, h - 0.56 * k],
          [0, h - 0.56 * k],
          [0, 0],
        ],
        S,
      );
      continue;
    }
    if (kind === 'louver') {
      mb.use(hex, M.METAL_PANEL);
      body(h);
      const n = Math.max(2, Math.round(h / 0.45));
      mb.use(cop, M.PLAIN);
      for (let i = 0; i < n; i++) {
        const a = 0.1 + ((h - 0.15) * i) / n;
        sweep(
          mb,
          p,
          [
            [0, a + 0.14],
            [0.08, a + 0.1],
            [0.08, a],
            [0, a],
          ],
          S,
        );
      }
      continue;
    }
    if (kind === 'crenel') {
      const b = h * 0.55;
      body(b);
      const c = C.whole ? [...p, p[0]] : p;
      for (let i = 1; i < c.length; i++)
        onWall(mb, ...c[i - 1], ...c[i], (l) => {
          const n = Math.max(1, Math.round(l / 1.2));
          for (let j = 0; j < n; j++) {
            const m = (l * (j + 0.5)) / n;
            mb.box(m - l / n / 4, y + b, -t, m + l / n / 4, y + h, 0, 'xXzZY');
          }
        });
      continue;
    }
    const g = h - 0.08;
    sweep(
      mb,
      p,
      [
        [-t, 0],
        [-t, g],
      ],
      { ...S, caps: false },
    );
    sweep(
      mb,
      p,
      [
        [0, g],
        [0, 0],
      ],
      { ...S, caps: false },
    );
    if (!C.whole) sweepCaps(mb, p, t, y, y + g, -t / 2);
    mb.use(cop, M.CONCRETE);
    sweep(
      mb,
      p,
      [
        [-t - 0.04, g],
        [-t - 0.04, h],
        [0.05, h],
        [0.05, g],
        [-t - 0.04, g],
      ],
      S,
    );
  }
  if (kind === 'crown' && !Array.isArray(q) && C.whole) {
    const w = q.x1 - q.x0,
      a = q.x0 + w * 0.28,
      b = q.x1 - w * 0.28,
      Y = y + h * 1.9;
    mb.use(hex, mat).box(a, y + h, q.z1 - t, b, Y, q.z1, 'xXzZ' + (lod ? 'Y' : ''));
    if (!lod) mb.use(cop, M.CONCRETE).box(a - 0.08, Y, q.z1 - t - 0.06, b + 0.08, Y + 0.1, q.z1 + 0.08, 'xXyYzZ');
  }
}
/** Frame centred on a box with local x along `axis`: fn(w, d). */
const axisFrame = (mb, x0, z0, x1, z1, axis, fn) =>
  at(mb, (x0 + x1) / 2, 0, (z0 + z1) / 2, axis === 'z' ? Math.PI / 2 : 0, () =>
    fn(axis === 'z' ? z1 - z0 : x1 - x0, axis === 'z' ? x1 - x0 : z1 - z0),
  );
/** Roofs of lod 2: the slopes with their full overhang (no jump of the outline at 1.3 km), but nothing underneath: 6 triangles, as many as without eaves. */
function plainGable(mb, x0, z0, x1, z1, y, rise, { axis, over, verge, th, hex, mat, gable, gableMat }) {
  axisFrame(mb, x0, z0, x1, z1, axis, (w, d) => {
    const [v0, v1] = axis === 'z' ? [verge[1], verge[0]] : verge,
      X = w / 2 + v1,
      X0 = w / 2 + v0,
      Z = d / 2 + over,
      k = rise / (d / 2),
      t = over > 0.15 ? th : 0,
      e = y - over * k + t,
      R = y + rise + t,
      l = Math.hypot(Z, R - e),
      W = X0 + X,
      uv = [
        [0, 0],
        [W, 0],
        [W, l],
        [0, l],
      ];
    mb.use(hex, mat)
      .quad([-X0, e, Z], [X, e, Z], [X, R, 0], [-X0, R, 0], uv)
      .quad([X, e, -Z], [-X0, e, -Z], [-X0, R, 0], [X, R, 0], uv);
    mb.use(gable, gableMat)
      .tri([w / 2, y, d / 2], [w / 2, y, -d / 2], [w / 2, R, 0])
      .tri([-w / 2, y, -d / 2], [-w / 2, y, d / 2], [-w / 2, R, 0]);
  });
}
function plainHip(mb, x0, z0, x1, z1, y, rise, { over, th, hex, mat }) {
  axisFrame(mb, x0, z0, x1, z1, x1 - x0 >= z1 - z0 ? 'x' : 'z', (w, d) => {
    const X = w / 2 + over,
      Z = d / 2 + over,
      k = rise / (d / 2),
      t = over > 0.15 ? th : 0,
      e = y - over * k + t,
      R = y + rise + t,
      r = (w - d) / 2;
    mb.use(hex, mat);
    for (const s of [1, -1]) {
      if (r > 0.01) mb.quad([-X * s, e, Z * s], [X * s, e, Z * s], [r * s, R, 0], [-r * s, R, 0]);
      else mb.tri([-X * s, e, Z * s], [X * s, e, Z * s], [0, R, 0]);
      mb.tri([X * s, e, Z * s], [X * s, e, -Z * s], [r * s, R, 0]);
    }
  });
}
/** Gable roof on walls that end at y: slopes, gable walls, ridge tiles, ornaments at the ridge ends, rafters under the eaves. axis = ridge direction. o: over, verge = [overhang at the low end of the axis, at the high end] when it differs from the eaves, th, hex, mat, gable (colour), gableMat, ridge, rafters, ornament. */
export function gableRoof(
  mb,
  x0,
  z0,
  x1,
  z1,
  y,
  rise,
  {
    axis = 'x',
    over = 0.5,
    verge = [over, over],
    th = 0.16,
    hex = 0x5f6f88,
    mat = M.ROOF_TILE,
    gable = 0xf4f1ea,
    gableMat = M.PLASTER,
    ridge = true,
    rafters = false,
    ornament = false,
  } = {},
  lod = 0,
) {
  if (lod > 1) return plainGable(mb, x0, z0, x1, z1, y, rise, { axis, over, verge, th, hex, mat, gable, gableMat });
  mb.use(hex, mat).gable(x0, z0, x1, z1, y, rise, { axis, over, verge, th, gableHex: gable, gableMat });
  if (lod) return;
  axisFrame(mb, x0, z0, x1, z1, axis, (w, d) => {
    const R = y + rise + th,
      [v0, v1] = axis === 'z' ? [verge[1], verge[0]] : verge,
      L0 = w / 2 + v0,
      L = w / 2 + v1,
      k = rise / (d / 2);
    if (ridge) {
      mb.use(mixHex(hex, 0x3a4660, 0.18), M.PLAIN);
      sweep(
        mb,
        [
          [-L0 - 0.04, 0],
          [L + 0.04, 0],
        ],
        [
          [-0.19, -0.12],
          [-0.13, 0.12],
          [-0.05, 0.2],
          [0.05, 0.2],
          [0.13, 0.12],
          [0.19, -0.12],
        ],
        { y: R },
      );
      if (ornament)
        for (const s of [-1, 1]) mb.cbox(s < 0 ? -L0 - 0.03 : L + 0.03, R - 0.2, 0, 0.18, 0.72, 0.52, 'xXyYzZ');
    }
    if (rafters)
      for (const s of [0, Math.PI])
        at(mb, 0, 0, 0, s, () =>
          eaveRafters(mb, -w / 2, w / 2, y, d / 2, over, k, { hex: mixHex(hex, 0xb98a5e, 0.75) }),
        );
  });
}
/** Rafter ends under an eave (wall frame: wall at z, soffit from height y at the wall falling with slope k over the overhang). */
export function eaveRafters(mb, x0, x1, y, z, over, k, { step = 0.5, hex = 0xa87f58 } = {}, lod = 0) {
  if (lod || over < 0.2) return;
  const n = clamp(Math.round((x1 - x0) / step), 2, 24),
    e = over - 0.07,
    h = 0.1;
  mb.use(hex, M.WOOD);
  for (let i = 0; i <= n; i++) {
    const x = lerp(x0 + 0.06, x1 - 0.06, i / n),
      a = x - 0.035,
      b = x + 0.035,
      p = [
        [z, y - h],
        [z + e, y - e * k - h],
        [z + e, y - e * k],
        [z, y],
      ];
    sideTri(mb, a, -1, p);
    sideTri(mb, b, 1, p);
    mb.box(a, y - e * k - h, z + e, b, y - e * k, z + e, 'Z');
    mb.quad([a, y - h, z], [b, y - h, z], [b, y - e * k - h, z + e], [a, y - e * k - h, z + e]);
  }
}
/** Hipped roof with ridge and hip tiles. */
export function hipRoof(
  mb,
  x0,
  z0,
  x1,
  z1,
  y,
  rise,
  { over = 0.5, th = 0.16, hex = 0x5f6f88, mat = M.ROOF_TILE, ridge = true, cut = 0 } = {},
  lod = 0,
) {
  if (lod > 1) return plainHip(mb, x0, z0, x1, z1, y, rise, { over, th, hex, mat });
  mb.use(hex, mat).hip(x0, z0, x1, z1, y, rise, { over, th });
  if (lod || !ridge) return;
  const w = x1 - x0,
    d = z1 - z0,
    h = Math.min(w, d) / 2,
    k = rise / h,
    yE = y - over * k + th,
    yR = y + rise + th,
    cx = (x0 + x1) / 2,
    cz = (z0 + z1) / 2,
    X = w >= d,
    a = X ? [x0 + h, cz] : [cx, z0 + h],
    b = X ? [x1 - h, cz] : [cx, z1 - h],
    o = over - 0.05;
  mb.use(mixHex(hex, 0x3a4660, 0.18), M.PLAIN);
  if (Math.abs(w - d) > 0.3)
    sweep(
      mb,
      cut ? shorten([a, b], cut) : [a, b],
      [
        [-0.17, -0.1],
        [-0.12, 0.12],
        [0.12, 0.12],
        [0.17, -0.1],
      ],
      { y: yR },
    );
  for (const [px, pz, e] of [
    [x0 - o, z0 - o, a],
    [x1 + o, z0 - o, X ? b : a],
    [x1 + o, z1 + o, b],
    [x0 - o, z1 + o, X ? a : b],
  ])
    beam(mb, [px, yE + 0.05 * k + 0.02, pz], [e[0], yR + 0.02, e[1]], 0.2, 0.18);
}
/** Mansard: steep sides leaning inwards by `inset` over height h, flat top, dormers on the sides named in `dormers` ('f', 'fb', ''...). Stands on walls ending at y. */
export function mansard(
  mb,
  x0,
  z0,
  x1,
  z1,
  y,
  {
    h = 2.8,
    inset = 1,
    hex = 0x5f6f88,
    mat = M.ROOF_SHINGLE,
    top = 0xb5c0c8,
    dormers = 'f',
    wall = 0xf4f1ea,
    cornice = true,
  } = {},
  lod = 0,
) {
  const q = { x0, z0, x1, z1 },
    P = outline(q),
    i = Math.min(inset, (x1 - x0) * 0.35, (z1 - z0) * 0.35),
    S = { closed: true, y };
  mb.use(hex, mat);
  sweep(
    mb,
    P,
    [
      [-i, h],
      [0, 0],
    ],
    S,
  );
  mb.use(top, M.ROOF_FLAT).box(x0 + i, y + h, z0 + i, x1 - i, y + h, z1 - i, 'Y');
  if (lod > 1) return;
  if (!lod) {
    mb.use(mixHex(hex, 0xffffff, 0.5), M.PLAIN);
    sweep(
      mb,
      P,
      [
        [-i - 0.12, h],
        [-i - 0.12, h + 0.14],
        [-i + 0.08, h + 0.14],
        [-i + 0.08, h - 0.1],
      ],
      S,
    );
    if (cornice) {
      mb.use(mixHex(wall, 0xffffff, 0.4), M.PLASTER);
      sweep(
        mb,
        P,
        [
          [-0.1, 0.1],
          [0.22, 0.1],
          [0.22, 0],
          [0.1, -0.14],
          [0.1, -0.24],
          [0, -0.24],
        ],
        S,
      );
    }
  }
  if (h > 2)
    for (const s of dormers)
      onSide(mb, q, s, (L) => {
        const n = Math.max(1, Math.round((L - 2 * i) / 3.2)),
          w = Math.min(1.2, (L - 2 * i) / n - 0.5),
          f = 0.45;
        if (w > 0.5)
          for (let j = 0; j < n; j++)
            dormer(
              mb,
              i + ((L - 2 * i) * (j + 0.5)) / n,
              y + f,
              (-f * i) / h,
              w,
              Math.min(1.35, h - f - 0.75),
              { k: h / i, wall, roof: hex, over: 0.1 },
              lod,
            );
      });
}
/** Factory sawtooth roof: n teeth along `axis`, vertical glazing towards the start of the axis. */
export function sawtooth(
  mb,
  x0,
  z0,
  x1,
  z1,
  y,
  { n, rise = 2, axis = 'x', hex = 0x9fb4c4, wall = 0xd5dbe0, glass = 0xcfe3ee } = {},
  lod = 0,
) {
  axisFrame(mb, x0, z0, x1, z1, axis, (w, d) => {
    const k = Math.max(1, Math.min(n ?? Math.round(w / 6), lod > 1 ? 3 : 99)),
      s = w / k,
      Z = d / 2,
      t = y + rise,
      e = lod ? 0 : 0.25;
    for (let i = 0; i < k; i++) {
      const a = -w / 2 + i * s,
        b = a + s;
      mb.use(hex, M.ROOF_METAL).quad([a, t, Z], [b, y, Z], [b, y, -Z], [a, t, -Z]);
      mb.use(wall, M.CORRUGATED).tri([a, y, Z], [b, y, Z], [a, t, Z]);
      mb.tri([b, y, -Z], [a, y, -Z], [a, t, -Z]);
      if (e) {
        mb.box(a, y, -Z, a, y + e, Z, 'x');
        mb.box(a, t - e, -Z, a, t, Z, 'x');
      }
      mb.facade(a, -Z, a, Z, y + e, t - e, M.WIN_INDUSTRIAL, 3, rise, glass);
      if (!lod)
        mb.use(mixHex(hex, 0xffffff, 0.5), M.PLAIN).box(
          a - 0.1,
          t - 0.06,
          -Z - 0.05,
          a + 0.14,
          t + 0.07,
          Z + 0.05,
          'xXyYzZ',
        );
    }
  });
}
/** Barrel vault along `axis`, height rise, with end walls; ribs = distance of raised ribs (0 = none). mat M.GLASS_ROOF makes a glazed vault. */
export function barrelRoof(
  mb,
  x0,
  z0,
  x1,
  z1,
  y,
  { rise = 2, axis = 'x', hex = 0xa9c4d8, mat = M.ROOF_METAL, wall = 0xe3e8ec, over = 0.25, seg = 10, ribs = 0 } = {},
  lod = 0,
) {
  if (lod) seg = lod > 1 ? 3 : 6;
  const o = lod > 1 ? 0 : over,
    T = 0.1;
  axisFrame(mb, x0, z0, x1, z1, axis, (w, d) => {
    const X = w / 2,
      P = (i, r = 0) => {
        const a = (Math.PI * i) / seg;
        return [Math.cos(a) * (d / 2 + r), y + Math.sin(a) * (rise + r), Math.cos(a) * rise, Math.sin(a) * (d / 2)];
      };
    const arc = (a, b, r) => {
      const k0 = mb.nv;
      for (let i = 0; i <= seg; i++) {
        const p = P(i, r),
          v = (i / seg) * d * 1.3;
        mb.v(a, p[1], p[0], 0, p[3], p[2], a, v);
        mb.v(b, p[1], p[0], 0, p[3], p[2], b, v);
      }
      for (let i = 0; i < seg; i++) {
        const k = k0 + i * 2;
        mb.i3(k, k + 1, k + 3);
        mb.i3(k, k + 3, k + 2);
      }
    };
    mb.use(hex, mat);
    arc(-X - o, X + o, T);
    if (o)
      for (const s of [-1, 1])
        for (let i = 0; i < seg; i++) {
          const a = P(i, T),
            b = P(i + 1, T),
            c = P(i),
            e = P(i + 1),
            E = s * (X + o),
            F = s * X,
            q = [
              [E, c[1], c[0]],
              [E, a[1], a[0]],
              [E, b[1], b[0]],
              [E, e[1], e[0]],
            ];
          mb.quad(...(s > 0 ? q.reverse() : q));
          const u = [
            [F, c[1], c[0]],
            [E, c[1], c[0]],
            [E, e[1], e[0]],
            [F, e[1], e[0]],
          ];
          mb.quad(...(s > 0 ? u.reverse() : u));
        }
    mb.use(wall, M.PLASTER);
    for (const s of [-1, 1]) {
      const k = mb.nv;
      for (let i = 0; i <= seg; i++) {
        const p = P(i, o ? 0 : T);
        mb.v(s * X, p[1], p[0], s, 0, 0, p[0], p[1]);
      }
      for (let i = 1; i < seg; i++) s > 0 ? mb.i3(k, k + i + 1, k + i) : mb.i3(k, k + i, k + i + 1);
    }
    if (ribs && !lod) {
      mb.use(mixHex(hex, 0xffffff, 0.5), M.PLAIN);
      const n = Math.max(1, Math.round(w / ribs));
      for (let i = 0; i <= n; i++) {
        const x = lerp(-X + 0.1, X - 0.1, i / n);
        arc(x - 0.07, x + 0.07, T + 0.06);
      }
    }
  });
}
/** Mono-pitch roof on walls that end at y: rises by `rise` towards side high ('b' 'f' 'l' 'r') and closes the walls below it. */
export function leanTo(
  mb,
  x0,
  z0,
  x1,
  z1,
  y,
  {
    rise = 1,
    high = 'b',
    over = 0.35,
    th = 0.14,
    hex = 0x9fb4c4,
    mat = M.ROOF_METAL,
    wall = 0xf0ece2,
    wallMat = M.PLASTER,
  } = {},
  lod = 0,
) {
  const o = over,
    s = high === 'l' || high === 'r',
    w = (s ? z1 - z0 : x1 - x0) / 2,
    d = (s ? x1 - x0 : z1 - z0) / 2,
    k = rise / (2 * d),
    Y = (z) => y + (d - z) * k,
    X = w + o,
    A = -d - o,
    B = d + o;
  at(mb, (x0 + x1) / 2, 0, (z0 + z1) / 2, { b: 0, f: Math.PI, l: Math.PI / 2, r: -Math.PI / 2 }[high], () => {
    mb.use(hex, mat).quad([-X, Y(B) + th, B], [X, Y(B) + th, B], [X, Y(A) + th, A], [-X, Y(A) + th, A]);
    if (lod < 2) {
      mb.use(mixHex(hex, 0xffffff, 0.5), M.PLAIN);
      mb.box(-X, Y(B), B, X, Y(B) + th, B, 'Z');
      mb.box(-X, Y(A), A, X, Y(A) + th, A, 'z');
      for (const e of [-1, 1])
        sideTri(mb, e * X, e, [
          [A, Y(A)],
          [B, Y(B)],
          [B, Y(B) + th],
          [A, Y(A) + th],
        ]);
      if (o) mb.quad([-X, Y(A), A], [X, Y(A), A], [X, Y(B), B], [-X, Y(B), B]);
    }
    mb.use(wall, wallMat);
    mb.box(-w, y, -d, w, y + rise, -d, 'z');
    for (const e of [-1, 1])
      sideTri(mb, e * w, e, [
        [-d, y],
        [d, y],
        [-d, y + rise],
      ]);
  });
}
/** Chimney standing through a roof: base y0 (inside the roof), height h, w x d, number of clay pots. */
export function chimney(mb, x, z, y0, h, { w = 0.9, d = 0.6, hex = 0xb9695a, mat = M.BRICK, pots = 2 } = {}, lod = 0) {
  if (lod > 1) return;
  mb.use(hex, mat).cbox(x, y0, z, w, h, d, lod ? 'xXzZY' : 'xXzZ');
  if (lod) return;
  mb.use(mixHex(hex, 0xffffff, 0.4), M.CONCRETE).cbox(x, y0 + h, z, w + 0.14, 0.12, d + 0.14, 'xXyYzZ');
  mb.use(0xd98b66, M.PLAIN);
  for (let i = 0; i < pots; i++)
    mb.cyl(x + ((i + 0.5) / pots - 0.5) * w * 0.9, y0 + h + 0.12, z, 0.12, 0.38, 6, { r1: 0.09 });
}

// ================================================================================================ roof equipment   (centre x,z on roof height y)
/** Roof stair house w x d x h with door (towards +z before yaw), slab, lamp and vent. tank: water tank on top. */
export function stairHouse(
  mb,
  x,
  z,
  y,
  { w = 3, d = 3.4, h = 2.6, hex = 0xf0ece2, mat = M.PLASTER, slab = 0xd3d8d8, yaw = 0, tank = false } = {},
  lod = 0,
) {
  at(mb, x, y, z, yaw, () => {
    mb.use(hex, mat).cbox(0, 0, 0, w, h, d, lod ? 'xXzZY' : 'xXzZ');
    if (!lod) {
      mb.use(slab, M.CONCRETE).cbox(0, h, 0, w + 0.4, 0.18, d + 0.4, 'xXyYzZ');
      door(mb, w * 0.12, 0, d / 2, 0.85, 2, { kind: 'metal', hex: 0x9fb4c4 });
      lampWall(mb, -w * 0.32, 1.9, d / 2);
      onWall(mb, w / 2, d / 2, w / 2, -d / 2, (L) => vent(mb, L / 2, 1.6, 0, { kind: 'grille', w: 0.55 }));
    }
    if (tank)
      waterTank(mb, 0, 0, h + (lod ? 0 : 0.18), { kind: 'panel', w: Math.min(w, d) * 0.62, h: 1.5, legs: 0.5 }, lod);
  });
}
/** Water tank on legs. kind 'panel' (square cream tank) | 'round' (steel cylinder) | 'wood' (barrel with cone roof). w, h, legs (height), hex, yaw. */
export function waterTank(mb, x, z, y, { kind = 'panel', w = 2, h = 1.8, legs = 0.9, hex, yaw = 0 } = {}, lod = 0) {
  const c = hex ?? { panel: 0xeee6d0, round: 0xc9d6de, wood: 0xb98a5e }[kind],
    g = legs > 0.05 ? legs : 0;
  if (lod > 1) {
    const v = kind === 'panel' ? w : w * 0.88;
    at(mb, x, y, z, yaw, () =>
      mb.use(c, kind === 'wood' ? M.WOOD : M.PLAIN).cbox(0, g, 0, v, h * (kind === 'wood' ? 1.1 : 1), v, 'xXYzZ'),
    );
    return;
  }
  at(mb, x, y, z, yaw, () => {
    if (g) {
      mb.use(0x8b99a8, M.PLAIN);
      if (!lod) {
        for (const a of [-1, 1])
          for (const b of [-1, 1]) mb.cbox(a * w * 0.38, 0, b * w * 0.38, 0.1, legs - 0.1, 0.1, 'xXzZ');
        if (legs > 1.3)
          for (const b of [-1, 1])
            beam(mb, [-w * 0.38, 0.15, b * w * 0.38], [w * 0.38, legs - 0.2, b * w * 0.38], 0.04, 0.05, false);
      }
      mb.cbox(0, legs - 0.1, 0, w * 0.92, 0.1, w * 0.92, 'xXyzZ');
    }
    if (kind === 'panel') {
      mb.use(c, M.PLAIN).cbox(0, g, 0, w, h, w, g ? 'xXyYzZ' : 'xXYzZ');
      if (!lod) {
        mb.use(mixHex(c, 0x8b99a8, 0.35), M.PLAIN);
        const q = outline({ x0: -w / 2, z0: -w / 2, x1: w / 2, z1: w / 2 }),
          n = Math.max(1, Math.round(h / 0.9));
        for (let i = 0; i <= n; i++)
          sweep(
            mb,
            q,
            [
              [0, 0.05],
              [0.035, 0.05],
              [0.035, 0],
              [0, 0],
            ],
            { closed: true, y: g + 0.03 + ((h - 0.11) * i) / n },
          );
        mb.use(c, M.PLAIN).cyl(0, g + h, 0, 0.28, 0.12, 8);
      }
    } else {
      const s = lod ? 7 : 14,
        W = kind === 'wood';
      mb.use(c, W ? M.WOOD : M.PLAIN).cyl(0, g, 0, w / 2, h, s, { cap: false, capBottom: g > 0 });
      mb.use(W ? 0x8f7a68 : mixHex(c, 0xffffff, 0.3), M.PLAIN).cyl(
        0,
        g + h,
        0,
        w / 2 + (lod ? 0 : 0.08),
        W ? w * 0.34 : w * 0.13,
        s,
        { r1: W ? 0.02 : w * 0.12, cap: !W, capBottom: !lod },
      );
      if (!lod) {
        mb.use(0x7d8894, M.PLAIN);
        for (const k of [0.2, 0.5, 0.8]) mb.cyl(0, g + h * k, 0, w / 2 + 0.03, 0.05, s, { cap: false });
      }
    }
    if (!lod && g + h > 1.6) ladder(mb, w * 0.2, 0, g + h, w / 2, { w: 0.36 });
  });
}
/** Chiller or air handler with louvred sides and n fans on top. */
export function chiller(mb, x, z, y, { w = 3.6, d = 1.8, h = 1.7, n, hex = 0xd3dade, yaw = 0 } = {}, lod = 0) {
  if (lod > 1) return;
  at(mb, x, y, z, yaw, () => {
    if (lod) {
      mb.use(hex, M.PLAIN).cbox(0, 0, 0, w, h, d);
      return;
    }
    mb.use(0x8b99a8, M.PLAIN).cbox(0, 0, 0, w - 0.2, 0.18, d - 0.2, 'xXzZ');
    mb.use(hex, M.PLAIN).cbox(0, 0.18, 0, w, 0.25, d, 'xXyzZ');
    mb.facadeBox(-w / 2, -d / 2, w / 2, d / 2, 0.43, h - 0.2, M.LOUVER, 1.2, h - 0.63, hex);
    mb.use(hex, M.PLAIN).cbox(0, h - 0.2, 0, w, 0.2, d, 'xXzZY');
    const k = n ?? Math.max(1, Math.round(w / 1.3)),
      r = Math.min(d * 0.4, (w / k) * 0.42);
    for (let i = 0; i < k; i++) fanTop(mb, ((i + 0.5) / k - 0.5) * w, h, 0, r, 0.2, hex);
  });
}
/** Fan opening on a horizontal surface: collar, dark throat, hub bar. */
function fanTop(mb, x, y, z, r, h, hex) {
  mb.use(mixHex(hex, 0xffffff, 0.4), M.PLAIN).cyl(x, y, z, r, h, 10, { cap: false });
  lid(mb.use(0x6f7d92, M.PLAIN), x, y + h - 0.04, z, r);
  mb.use(0xc9d2d8, M.PLAIN).cbox(x, y + h, z, r * 1.7, 0.03, 0.1, 'xXyzZY');
  mb.cbox(x, y + h + 0.02, z, 0.1, 0.03, r * 1.7, 'xXyzZY');
}
/** Cooling tower of radius r: kind 'round' (flared) or 'box' (louvred). */
export function coolingTower(mb, x, z, y, { r = 1.2, h = 2.4, kind = 'round', hex = 0xe3e8ec } = {}, lod = 0) {
  if (lod > 1) return;
  const s = 14;
  at(mb, x, y, z, 0, () => {
    mb.use(hex, M.PLAIN);
    if (kind === 'box') {
      const w = r * 1.8,
        a = w / 2;
      if (lod) {
        mb.cbox(0, 0, 0, w, h, w);
        return;
      }
      mb.cbox(0, 0, 0, w, 0.4, w, 'xXzZ');
      mb.facadeBox(-a, -a, a, a, 0.4, h * 0.72, M.LOUVER, w, h, hex);
      mb.use(hex, M.PLAIN).cbox(0, h * 0.72, 0, w, h * 0.28, w, 'xXzZY');
      fanTop(mb, 0, h, 0, r * 0.7, 0.35, hex);
      return;
    }
    if (lod) {
      mb.cyl(0, 0, 0, r, h, 7, { r1: r * 0.8 });
      return;
    }
    const a = 0.35 + h * 0.26,
      b = a + h * 0.38;
    mb.cyl(0, 0, 0, r * 0.92, 0.35, s);
    mb.use(0x7f93a8, M.LOUVER, 12, 6).cyl(0, 0.35, 0, r * 0.86, h * 0.26, s, { cap: false, matUV: [6, 1] });
    mb.use(hex, M.PLAIN).cyl(0, a, 0, r, h * 0.38, s, { r1: r * 0.72, cap: false, capBottom: true });
    mb.cyl(0, b, 0, r * 0.72, h * 0.13, s, { r1: r * 0.8, cap: false });
    lid(mb.use(0x6f7d92, M.PLAIN), 0, b + h * 0.12, 0, r * 0.79, s);
    mb.use(0xc9d2d8, M.PLAIN).cbox(0, b + h * 0.13, 0, r * 1.5, 0.04, 0.12, 'xXyzZY');
  });
}
/** Box duct along a path on feet above the roof, h = clearance. */
export function ductRun(mb, pts, y, { w = 0.55, h = 0.35, hex = 0xc9d2d8 } = {}, lod = 0) {
  if (lod > 1) return;
  mb.use(hex, M.METAL_PANEL);
  strip(mb, pts, w, y + (lod ? 0 : h), y + h + w * 0.8, { bottom: !lod });
  if (lod) return;
  mb.use(mixHex(hex, 0x55657e, 0.35), M.PLAIN);
  for (let i = 1; i < pts.length; i++)
    onWall(mb, ...pts[i - 1], ...pts[i], (L) => {
      const n = Math.max(1, Math.floor((L - w) / 1.4));
      for (let j = 1; j <= n; j++) {
        const X = (L * j) / (n + 1);
        for (const s of [-1, 1]) mb.cbox(X, y, s * w * 0.36, 0.06, h - 0.03, 0.06, 'xXzZ');
        mb.cbox(X, y + h - 0.03, 0, 0.05, w * 0.8 + 0.06, w + 0.06, 'xXyYzZ');
      }
    });
}
/** Aerials. kind 'tv' (yagi) | 'cell' (three panels on a mast) | 'whip' (thin mast with rings), h = height. */
export function antenna(mb, x, z, y, { kind = 'tv', h, hex = 0x9fa8b2, yaw = 0 } = {}, lod = 0) {
  if (lod) return;
  const H = h ?? { tv: 2.6, cell: 3.4, whip: 6 }[kind];
  at(mb, x, y, z, yaw, () => {
    mb.use(hex, M.PLAIN).cyl(0, 0, 0, kind === 'tv' ? 0.03 : 0.07, H, 5, kind === 'whip' ? { r1: 0.02 } : {});
    if (kind === 'tv') {
      beam(mb, [0, H - 0.15, -0.65], [0, H - 0.15, 0.75], 0.03, 0.03, false);
      for (let i = 0; i < 6; i++) {
        const l = 0.62 - i * 0.06,
          Z = -0.55 + i * 0.24;
        mb.box(-l / 2, H - 0.13, Z, l / 2, H - 0.1, Z + 0.03, 'xXyYzZ');
      }
      mb.box(-0.3, H - 0.75, -0.05, 0.3, H - 0.72, 0.05, 'xXyYzZ');
    } else if (kind === 'cell') {
      mb.cbox(0, 0, 0, 0.8, 0.12, 0.8);
      for (let i = 0; i < 3; i++)
        at(mb, 0, 0, 0, (i * TAU) / 3, () => {
          mb.use(hex, M.PLAIN).box(-0.03, H - 0.75, 0.05, 0.03, H - 0.7, 0.38, 'xXyY');
          mb.use(0xf4f4f0, M.PLAIN).box(-0.14, H - 1.4, 0.38, 0.14, H, 0.48, 'xXyYzZ');
        });
    } else for (const k of [0.35, 0.6]) mb.cyl(0, H * k, 0, 0.16, 0.05, 7, { capBottom: true });
  });
}
/** Satellite dish of radius r looking along yaw, tilted up by `tilt` (radians). */
export function dish(mb, x, z, y, { r = 0.45, yaw = 0, tilt = 0.6, hex = 0xf0f0ec, mast = 0.6 } = {}, lod = 0) {
  if (lod) return;
  at(mb, x, y, z, yaw, () => {
    mb.use(0x8b99a8, M.PLAIN).cyl(0, 0, 0, 0.04 + r * 0.05, mast + r * 0.2, 6);
    mb.push()
      .translate(0, mast + r * 0.35, 0)
      .rotateX(Math.PI / 2 - tilt);
    const n = r > 1 ? 22 : 12,
      a = r * 0.35,
      e = r * 0.3;
    mb.use(hex, M.PLAIN).cyl(0, 0, 0, a, e, n, { r1: r, cap: false, capBottom: true });
    const k = mb.nv;
    for (let i = 0; i <= n; i++) {
      const t = (i / n) * TAU,
        c = Math.cos(t),
        s = Math.sin(t);
      mb.v(c * a * 0.95, 0.03, -s * a * 0.95, -c * 0.3, 1, s * 0.3);
      mb.v(c * r, e, -s * r, -c * 0.7, 1, s * 0.7);
    }
    for (let i = 0; i < n; i++) {
      const q = k + i * 2;
      mb.i3(q, q + 1, q + 3);
      mb.i3(q, q + 3, q + 2);
    }
    lid(mb, 0, 0.03, 0, a * 0.95, n);
    beam(mb.use(0x6f7d92, M.PLAIN), [0, e * 0.9, r * 0.85], [0, r * 0.95, 0], 0.03, 0.03, false);
    mb.cyl(0, r * 0.85, 0, 0.05, 0.12, 5, { capBottom: true });
    mb.pop();
  });
}
/** Rows of tilted solar panels filling a rectangle, facing +z. */
export function solarArray(mb, x0, z0, x1, z1, y, { rows, tilt = 0.32 } = {}, lod = 0) {
  if (lod > 1) return;
  const D = z1 - z0,
    n = rows ?? Math.max(1, Math.floor(D / 1.7)),
    p = D / n,
    l = Math.min(1.35, p * 0.82),
    yb = y + 0.28,
    yt = yb + l * tilt;
  for (let i = 0; i < n; i++) {
    const a = z0 + i * p + 0.05,
      b = a + l,
      q = [
        [x0, yb, b],
        [x1, yb, b],
        [x1, yt, a],
        [x0, yt, a],
      ];
    mb.use(0x4f78b0, M.SOLAR).quad(...q);
    if (lod) continue;
    mb.use(0xe3e8ec, M.PLAIN);
    {
      const u = q.map(([X, Y, Z]) => [X, Y - 0.04, Z]);
      mb.quad(u[3], u[2], u[1], u[0]);
      for (let k = 0; k < 4; k++) mb.quad(u[k], u[(k + 1) % 4], q[(k + 1) % 4], q[k]);
    }
    for (const e of posts(
      [
        [x0 + 0.15, 0],
        [x1 - 0.15, 0],
      ],
      2.6,
    ))
      for (const [c, h] of [
        [a + 0.14, lerp(yt, yb, 0.14 / l)],
        [b - 0.14, lerp(yb, yt, 0.14 / l)],
      ])
        mb.box(e.x - 0.03, y, c - 0.025, e.x + 0.03, h - 0.05, c + 0.025, 'xXzZ');
  }
}
/** Two poles with laundry on two lines between them. */
export function laundryFrame(mb, x0, x1, z, y, rng, lod = 0) {
  const r = own(rng, x0, x1, z);
  if (lod) return;
  mb.use(0x9fa8b2, M.PLAIN);
  for (const x of [x0, x1]) {
    mb.cyl(x, y, z, 0.035, 1.95, 5);
    mb.cbox(x, y, z, 0.4, 0.08, 0.4);
    mb.cbox(x, y + 1.72, z, 0.05, 0.05, 0.7, 'xXyYzZ');
  }
  for (const s of [0.3, -0.3]) laundry(mb, x0 + 0.06, x1 - 0.06, y + 1.8, z + s, r);
}
/** Raised helicopter deck with an H, s = width. */
export function helipad(mb, x, z, y, { s = 14, h = 0.9, hex = 0x8fb59a } = {}, lod = 0) {
  if (lod > 1) return;
  const R = s / 2,
    P = (r) =>
      Array.from({ length: 8 }, (_, i) => {
        const a = Math.PI / 8 + (i / 8) * TAU;
        return [x + Math.cos(a) * r, z + Math.sin(a) * r];
      }),
    Y = y + h + (lod ? 0.1 : 0.03),
    k = lod ? 12 : 28,
    u = R * 0.1;
  mb.use(hex, M.CONCRETE).prism(P(R), y + (lod ? 0 : h - 0.3), y + h, { bottom: !lod });
  mb.use(0xf8f8f4, M.PLAIN);
  const b = mb.nv;
  for (let i = 0; i <= k; i++) {
    const a = (i / k) * TAU;
    for (const r of [R * 0.66, R * 0.74]) mb.v(x + Math.cos(a) * r, Y, z - Math.sin(a) * r, 0, 1, 0, r, a);
  }
  for (let i = 0; i < k; i++) {
    const a = b + i * 2;
    mb.i3(a, a + 1, a + 3);
    mb.i3(a, a + 3, a + 2);
  }
  for (const [a, c, d] of [
    [-3, -1.4, 4],
    [1.4, 3, 4],
    [-1.4, 1.4, 0.8],
  ])
    mb.box(x + a * u, Y, z - d * u, x + c * u, Y, z + d * u, 'Y');
  if (lod) return;
  mb.use(0x8b99a8, M.PLAIN);
  for (const q of P(R * 0.8)) mb.cbox(q[0], y, q[1], 0.25, h - 0.3, 0.25, 'xXzZ');
  mb.use(0xe5522f, M.EMISSIVE, 120);
  for (const q of P(R * 0.9)) mb.cbox(q[0], y + h, q[1], 0.16, 0.14, 0.16);
}
/** Window cleaning machine: carriage on rails along x (length l), arm over the edge towards +z, cradle hanging `drop` below the roof. reach = distance from the rails to the facade. */
export function gondola(mb, x, z, y, { l = 6, reach = 3, drop = 5, hex = 0xf2b33c } = {}, lod = 0) {
  if (lod) return;
  const lt = mixHex(hex, 0xffffff, 0.4),
    Y = y - drop,
    Z = z + reach + 0.8;
  mb.use(0x8b99a8, M.PLAIN);
  for (const s of [-0.5, 0.5]) mb.cbox(x, y, z + s, l, 0.12, 0.12);
  mb.use(hex, M.PLAIN).cbox(x, y + 0.2, z, 1.5, 1.1, 1.3, 'xXyYzZ');
  mb.use(lt, M.PLAIN).cbox(x, y + 1.3, z, 0.4, 1.2, 0.4, 'xXzZ');
  beam(mb, [x, y + 2.55, z - 0.9], [x, y + 2.75, Z + 0.1], 0.24, 0.26);
  mb.use(0x7d8894, M.PLAIN).cbox(x, y + 2.1, z - 1.1, 0.7, 0.6, 0.4, 'xXyYzZ');
  mb.use(0xc9d2d8, M.PLAIN).cbox(x, Y, Z, 2.4, 0.08, 0.6, 'xXyYzZ');
  mb.use(hex, M.PLAIN);
  sheet(
    mb,
    [
      [x - 1.17, Z - 0.27],
      [x + 1.17, Z - 0.27],
      [x + 1.17, Z + 0.27],
      [x - 1.17, Z + 0.27],
    ],
    Y + 0.08,
    Y + 1,
    true,
  );
  mb.use(0x7d8894, M.PLAIN).cbox(x, y + 2.5, Z, 2.3, 0.08, 0.08, 'xXyYzZ');
  for (const s of [-1.05, 1.05]) rod(mb, x + s, Y + 0.08, y + 2.5, Z, 0.018);
}
/** Lightning rod with guys. */
export function lightningRod(mb, x, z, y, h = 4, lod = 0) {
  if (lod) return;
  mb.use(0xb9c4cc, M.PLAIN).cyl(x, y, z, 0.05, h, 5, { r1: 0.012 });
  mb.cbox(x, y, z, 0.4, 0.14, 0.4);
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * TAU;
    beam(mb, [x + Math.cos(a) * h * 0.2, y, z + Math.sin(a) * h * 0.2], [x, y + h * 0.55, z], 0.02, 0.02, false);
  }
}
/** Skylight on a kerb. kind 'pyramid' | 'ridge' (long glass gable) | 'dome'. */
export function skylight(mb, x, z, y, { w = 2, d = 2, h = 0.7, kind = 'pyramid' } = {}, lod = 0) {
  if (lod > 1) return;
  const b = lod ? 0.2 : 0.3,
    e = lod ? 0 : 0.08,
    a = w / 2 - e,
    c = d / 2 - e,
    Y = y + b,
    T = Y + h;
  mb.use(0xe3e8ec, M.PLAIN).cbox(x, y, z, w, b, d, lod && kind !== 'dome' ? 'xXzZ' : 'xXzZY');
  if (kind === 'dome') {
    const r = Math.min(a, c);
    mb.use(0xb5d8f2, M.GLASS).sphere(x, Y, z, r, lod ? 6 : 12, lod ? 2 : 4, { half: true, sy: Math.min(1, h / r) });
    return;
  }
  mb.use(0xb5d8f2, M.GLASS_ROOF);
  if (kind === 'ridge') {
    axisFrame(mb, x - a, z - c, x + a, z + c, w >= d ? 'x' : 'z', (L, D) => {
      const X = L / 2,
        Z = D / 2;
      for (const s of [0, Math.PI])
        at(mb, 0, 0, 0, s, () => {
          mb.quad([-X, Y, Z], [X, Y, Z], [X, T, 0], [-X, T, 0]);
          mb.tri([X, Y, Z], [X, Y, -Z], [X, T, 0]);
        });
    });
    return;
  }
  const p = [
    [x - a, Y, z + c],
    [x + a, Y, z + c],
    [x + a, Y, z - c],
    [x - a, Y, z - c],
  ];
  p.forEach((q, i) => mb.tri(q, p[(i + 1) % 4], [x, T, z]));
}
/** Group of n roof vents (pipes with caps). */
export function ventPipes(mb, x, z, y, { n = 3, gap = 0.5, hex = 0xc9d2d8 } = {}, rng, lod = 0) {
  const r = own(rng, x, z, y);
  if (lod) return;
  for (let i = 0; i < n; i++) {
    const X = x + (i - (n - 1) / 2) * gap,
      h = r.f(0.5, 1.1),
      c = r.chance(0.5);
    mb.use(hex, M.PLAIN).cyl(X, y, z, 0.09, h, 6, { cap: false });
    if (c) mb.cyl(X, y + h, z, 0.17, 0.12, 6, { r1: 0.04, capBottom: true });
    else beam(mb, [X, y + h, z - 0.04], [X, y + h, z + 0.25], 0.2, 0.2);
  }
}
/** Row of n large air conditioner units along x with fans on top. */
export function hvacRow(mb, x, z, y, { n = 4, hex = 0xe6e9e8, yaw = 0 } = {}, lod = 0) {
  if (lod > 1 && (n < 3 || y < 1)) return;
  at(mb, x, y, z, yaw, () => {
    if (lod) {
      mb.use(hex, M.PLAIN).cbox(0, 0, 0, n * 1.05, 1.7, 0.8);
      return;
    }
    mb.use(0x8b99a8, M.PLAIN).cbox(0, 0, 0, n * 1.05, 0.12, 0.6);
    for (let i = 0; i < n; i++) {
      const X = (i - (n - 1) / 2) * 1.05;
      mb.use(hex, M.PLAIN).cbox(X, 0.12, 0, 0.95, 1.55, 0.78, 'xXyYzZ');
      mb.use(0x8794a6, M.PLAIN);
      quadZ(mb, X - 0.38, 0.75, X + 0.38, 1.5, 0.412);
      mb.cyl(X, 1.67, 0, 0.32, 0.08, 9);
    }
  });
}
/** Roof garden in a rectangle: kerb, lawn, pergola, small trees, shrubs. */
export function roofGarden(mb, x0, z0, x1, z1, y, rng, lod = 0) {
  const r = own(rng, x0, z0, x1),
    w = x1 - x0,
    d = z1 - z0,
    Y = y + 0.14;
  if (lod > 1) return;
  mb.use(0x9dcf76, M.GRASS).box(x0, y, z0, x1, Y, z1, 'Y');
  mb.use(0xd9d4cc, M.CONCRETE);
  strip(mb, outline({ x0, z0, x1, z1 }), 0.18, y, y + 0.26, { closed: true });
  if (lod) return;
  if (r.chance(0.6) && w > 3.4 && d > 2.4) {
    const a = x0 + 0.5,
      b = Math.min(x0 + 3.2, x1 - 0.5),
      c = z0 + 0.4,
      e = Math.min(z0 + 2.6, z1 - 0.4);
    mb.use(0xb98a5e, M.WOOD).box(a - 0.1, Y, c - 0.1, b + 0.1, Y + 0.06, e + 0.1);
    for (const X of [a + 0.06, b - 0.06])
      for (const Z of [c + 0.06, e - 0.06]) mb.cbox(X, Y + 0.06, Z, 0.12, 2.1, 0.12, 'xXzZ');
    for (const Z of [c + 0.06, e - 0.06]) mb.box(a - 0.15, Y + 2.16, Z - 0.05, b + 0.15, Y + 2.3, Z + 0.05, 'xXyYzZ');
    for (let i = 0; i < 6; i++) {
      const X = lerp(a, b, (i + 0.5) / 6);
      mb.box(X - 0.03, Y + 2.3, c - 0.2, X + 0.03, Y + 2.4, e + 0.2, 'xXyYzZ');
    }
    mb.use(0xc79a6c, M.WOOD).box(a + 0.4, Y + 0.06, c + 0.4, b - 0.4, Y + 0.48, c + 0.8);
  }
  if (w > 2 && d > 2) {
    gardenTree(mb, x1 - 0.95, Y, z1 - 0.95, r.f(1.8, 2.8), r, 0, 'round');
    if (w * d > 24) gardenTree(mb, x1 - 0.95, Y, z0 + 0.95, r.f(1.8, 2.6), r, 0, 'sakura');
  }
  const n = clamp(Math.floor((w - 2.6) / 1.2) + 1, 0, 6);
  for (let i = 0; i < n; i++)
    shrub(mb, lerp(x0 + 0.55, x1 - 2.05, n > 1 ? i / (n - 1) : 0), Y, z1 - 0.5, r.f(0.28, 0.4), r);
}
/**
 * Fills a flat roof with equipment that never overlaps. o: density 0..1, big (tower plant: chillers, cooling towers, gondola), garden, solar, helipad, house (roof stair, default true), home (laundry and TV aerials, default !big),
 * avoid = [{x0,z0,x1,z1}] already used, margin from the edge (default 0.7, keep it above the parapet thickness), hex (wall colour), max parts. Large parts also appear on lod 1, stair house and tanks on lod 2. Returns the used rectangles.
 */
export function roofClutter(
  mb,
  x0,
  z0,
  x1,
  z1,
  y,
  rng,
  {
    density = 0.5,
    big = false,
    garden = false,
    solar = false,
    helipad: heli = false,
    house = true,
    home = !big,
    avoid = [],
    margin = 0.7,
    hex = 0xf0ece2,
    max = 16,
    rig = true,
  } = {},
  lod = 0,
) {
  /* rig: cradle for the window cleaners */
  const r = own(rng, x0, z0, y),
    used = avoid.map((a) => ({ ...a })),
    W = x1 - x0 - 2 * margin,
    D = z1 - z0 - 2 * margin,
    A = W * D;
  if (W < 1 || D < 1) return used;
  const place = (w, d, edge = false) => {
    const k = Array.from({ length: 28 }, () => r.next()),
      g = 0.35;
    if (w > W || d > D) return null;
    for (let i = 0; i < 28; i += 2) {
      const v = edge ? Math.round(k[i + 1]) : k[i + 1],
        a = x0 + margin + k[i] * (W - w),
        b = z0 + margin + v * (D - d),
        q = { x0: a, z0: b, x1: a + w, z1: b + d, x: a + w / 2, z: b + d / 2 };
      if (used.every((e) => a > e.x1 + g || q.x1 < e.x0 - g || b > e.z1 + g || q.z1 < e.z0 - g)) {
        used.push(q);
        return q;
      }
    }
    return null;
  };
  let q;
  if (heli) {
    const s = clamp(Math.min(W, D) * 0.62, 7, 20);
    if ((q = place(s, s))) helipad(mb, q.x, q.z, y, { s }, lod);
  }
  if (house && A > 28) {
    const w = clamp(W * 0.3, 2.4, big ? 6 : 3.4),
      d = clamp(D * 0.3, 2.6, big ? 7 : 3.8),
      tank = r.chance(0.4) && !big,
      yaw = r.pick([0, Math.PI]);
    if ((q = place(w + 0.5, d + 0.7))) stairHouse(mb, q.x, q.z, y, { w, d, h: big ? 3.2 : 2.5, hex, yaw, tank }, lod);
  }
  if (lod > 1 && big) return used; // lod 2 keeps what shows in the outline: stair house and water tanks
  if (big) {
    const n = clamp(Math.round(A * density * 0.012), 1, 5);
    for (let i = 0; i < n; i++) {
      const c = r.pick(['round', 'chill', 'chill', 'box']),
        s = r.f(0.9, 1.3),
        t = r.chance(0.5),
        R = r.f(1, 1.6);
      if (c === 'chill') {
        if ((q = place(t ? 1.9 * s : 3.8 * s, t ? 3.8 * s : 1.9 * s)))
          chiller(mb, q.x, q.z, y, { w: 3.8 * s, d: 1.9 * s, yaw: t ? Math.PI / 2 : 0 }, lod);
      } else if ((q = place(2 * R, 2 * R))) coolingTower(mb, q.x, q.z, y, { r: R, kind: c, h: R * 2 }, lod);
    }
  }
  if (garden) {
    const w = Math.min(W, r.f(4, 9)),
      d = Math.min(D, r.f(3.2, 6)),
      s = new Rng(r.uint());
    if ((q = place(w, d))) roofGarden(mb, q.x0 + 0.1, q.z0 + 0.1, q.x1 - 0.1, q.z1 - 0.1, y, s, lod);
  }
  if (solar) {
    const w = W * r.f(0.35, 0.6),
      d = Math.min(D * r.f(0.4, 0.7), 9);
    if ((q = place(w, d))) solarArray(mb, q.x0, q.z0, q.x1, q.z1, y, {}, lod);
  }
  const n = clamp(Math.round((A / 22) * density + density * 3), 1, max),
    K = {
      tank: home ? 1.6 : 0.6,
      hvac: big ? 2 : 1,
      duct: big ? 2 : 0.5,
      tv: home ? 2 : 0,
      dish: home ? 1.2 : 0.7,
      laundry: home ? 1.5 : 0,
      shed: home ? 0.6 : 0,
      pots: home ? 1 : 0.3,
      sky: 0.5,
      vents: 1.6,
      cell: big ? 0.7 : 0.35,
      rod: big ? 0.6 : 0.1,
      ac: home ? 1.4 : 0.3,
    };
  for (let i = 0; i < n; i++) {
    const c = r.weighted(Object.keys(K), Object.values(K)),
      s = new Rng(r.uint()),
      v = r.next(),
      u = r.next(),
      t = v < 0.5;
    switch (
      c // every part returns at once on lod 2, except the tank
    ) {
      case 'tank': {
        const w = lerp(1.3, 2.4, u);
        if ((q = place(w + 0.3, w + 0.6)))
          waterTank(
            mb,
            q.x,
            q.z - 0.1,
            y,
            { w, h: w * 0.85, legs: lerp(0.5, 1.6, v), kind: ['panel', 'panel', 'round'][Math.floor(u * 2.99)] },
            lod,
          );
        break;
      }
      case 'hvac': {
        const k = 2 + Math.floor(u * 4),
          l = k * 1.05;
        if ((q = place(t ? l : 0.9, t ? 0.9 : l))) hvacRow(mb, q.x, q.z, y, { n: k, yaw: t ? 0 : Math.PI / 2 }, lod);
        break;
      }
      case 'duct': {
        if ((q = place(lerp(2.5, 6, u), lerp(1.7, 3.5, v))))
          ductRun(
            mb,
            [
              [q.x0 + 0.1, q.z0 + 0.4],
              [q.x1 - 0.4, q.z0 + 0.4],
              [q.x1 - 0.4, q.z1 - 0.1],
            ],
            y,
            { w: lerp(0.35, 0.6, v) },
            lod,
          );
        break;
      }
      case 'tv':
        if ((q = place(1.6, 1.6, true))) antenna(mb, q.x, q.z, y, { yaw: 0.4 + v }, lod);
        break;
      case 'dish':
        if ((q = place(1.2, 1.2, true))) dish(mb, q.x, q.z, y, { r: lerp(0.35, 0.55, u), yaw: 0.6 }, lod);
        break;
      case 'laundry': {
        if ((q = place(lerp(2.4, 3.8, u), 1))) laundryFrame(mb, q.x0 + 0.2, q.x1 - 0.2, q.z, y, s, lod);
        break;
      }
      case 'shed':
        if ((q = place(2, 1.7))) gardenShed(mb, q.x0 + 0.15, q.z0 + 0.2, 1.7, 1.3, y, { wood: t }, lod);
        break;
      case 'pots':
        if ((q = place(2.4, 0.7)) && !lod) planter(mb, q.x, y, q.z, 2.2, s, 0);
        break;
      case 'sky': {
        const w = lerp(1.2, 2.4, u);
        if ((q = place(w, w * 0.8)))
          skylight(
            mb,
            q.x,
            q.z,
            y,
            { w, d: w * 0.8, h: 0.5, kind: ['pyramid', 'ridge', 'dome'][Math.floor(v * 3)] },
            lod,
          );
        break;
      }
      case 'vents':
        if ((q = place(1.6, 0.7))) ventPipes(mb, q.x, q.z, y, {}, s, lod);
        break;
      case 'cell':
        if ((q = place(1.2, 1.2))) antenna(mb, q.x, q.z, y, { kind: 'cell' }, lod);
        break;
      case 'rod':
        if ((q = place(2.1, 2.1))) lightningRod(mb, q.x, q.z, y, lerp(3, 5, u), lod);
        break;
      default:
        if ((q = place(2.2, 0.6)) && !lod)
          for (const k of [-0.5, 0.5]) acUnit(mb, q.x + k, y, q.z - 0.18, { foot: true });
    }
  }
  if (big && rig && density > 0.4 && y > 12 && (q = place(6, 2.4, true)) && !lod) {
    const f = q.z > (z0 + z1) / 2;
    at(mb, q.x, y, q.z, f ? 0 : Math.PI, () =>
      gondola(mb, 0, 0, 0, { reach: f ? z1 - q.z : q.z - z0, drop: Math.min(y * 0.3, 14) }),
    );
  }
  return used;
}

// ================================================================================================ signs
/** Atlas slots per trade: h boards 4:1, v blades 1:4 (s = square plates 0..31). */
export const SIGN_GROUPS = {
  shop: { h: [0, 39], v: [0, 31] },
  food: { h: [40, 59], v: [0, 31] },
  office: { h: [60, 79], v: [56, 75] },
  clinic: { h: [60, 79], v: [56, 75] },
  fun: { h: [80, 95], v: [0, 31] },
  old: { h: [96, 111], v: [76, 95] },
  industry: { h: [112, 127], v: [56, 75] },
  hk: { h: [80, 95], v: [32, 55] },
  poor: { h: [0, 39], v: [0, 31] },
};
/** Random atlas slot of a kind ('h' | 'v' | 's') for a group. One draw. */
export function signSlot(kind, group, rng) {
  const [a, b] = kind === 's' ? [0, 31] : (SIGN_GROUPS[group] || SIGN_GROUPS.shop)[kind];
  return rng.i(a, b);
}
/** Board sign on a wall: box standing d off the wall, centre x, lower edge y. The print keeps its 4:1 shape, a wider or taller board shows its colour round it. lamps: spot lights on arms. */
export function fasciaSign(
  mb,
  x,
  y,
  z,
  w,
  h,
  { group = 'shop', slot, hex = 0xf4f1ea, d = 0.14, lamps = false } = {},
  rng,
  lod = 0,
) {
  const s = slot ?? signSlot('h', group, own(rng, x, y, w));
  if (lod > 1) return;
  const f = z + d,
    [sw, sh] = fit4(w - 0.06, h - 0.06);
  if (lod) {
    mb.sign('h', s, x, y + h / 2, f, sw, sh);
    return;
  }
  mb.use(hex, M.PLAIN).box(x - w / 2, y, z, x + w / 2, y + h, f, 'xXyYZ');
  mb.sign('h', s, x, y + h / 2, f + 0.022, sw, sh);
  if (lamps) {
    const n = clamp(Math.round(w / 1.4), 1, 5);
    mb.use(0x55657e, M.PLAIN);
    for (let i = 0; i < n; i++) {
      const X = x + ((i + 0.5) / n - 0.5) * w;
      beam(mb, [X, y + h + 0.05, z], [X, y + h + 0.14, z + 0.5], 0.03, 0.03, false);
      mb.cbox(X, y + h + 0.09, z + 0.53, 0.12, 0.1, 0.1, 'xXyYzZ');
    }
  }
}
/** Largest print inside w x h that is at most 20 % off the 4:1 shape. */
const fit4 = (w, h) => (w / h > 4.8 ? [h * 4.8, h] : w / h < 3.2 ? [w, w / 3.2] : [w, h]);
/** Stack of blade signs standing out from a wall at x between y0 and y1: tall boards mixed with square plates. w = width, one = a single tall board, th = thickness, gap. */
export function bladeSigns(
  mb,
  x,
  y0,
  y1,
  z,
  { group = 'shop', w, th = 0.24, one = false, gap = 0.1 } = {},
  rng,
  lod = 0,
) {
  const r = own(rng, x, y0, y1),
    W = w ?? r.f(0.65, 1.05),
    L = [];
  let y = y1;
  for (let i = 0; i < 12 && y - y0 > W * 0.9; i++) {
    const k = r.next(),
      left = y - y0,
      s = signSlot('s', group, r),
      v = signSlot('v', group, r);
    if (left > W * 3.2 && (one || k < 0.62)) {
      const h = Math.min(W * 4, left);
      L.push(['v', v, h, y - h / 2]);
      y -= h + gap;
    } else {
      L.push(['s', s, W, y - W / 2]);
      y -= W + gap;
    }
    if (one) break;
  }
  if (lod > 1) return;
  for (const [k, s, h, c] of L) {
    mb.bladeSign(k, s, x, c, z + 0.16 + W / 2, W, h, th, 0xe9ecee);
    if (!lod) {
      mb.use(0x7d8894, M.PLAIN);
      for (const q of h > 1.2 ? [-0.32, 0.32] : [0])
        mb.box(x - 0.04, c + q * h - 0.04, z, x + 0.04, c + q * h + 0.04, z + 0.16, 'xXyY');
    }
  }
}
/** Free standing board on a roof or a lot: posts, trusses, panel. Front at z facing +z (turn with yaw), centre x, base y. kind 'sign' | 'screen' (video wall) | 'blank', legs = height of the posts, double: printed on both sides, no truss. */
export function billboardFrame(
  mb,
  x,
  z,
  y,
  w,
  h,
  {
    yaw = 0,
    group = 'shop',
    slot,
    kind = 'sign',
    legs = 1.2,
    hex = 0xf4f1ea,
    frame = 0x8b99a8,
    double = false,
    lamps = true,
  } = {},
  rng,
  lod = 0,
) {
  const s = slot ?? signSlot('h', group, own(rng, x, z, w));
  if (lod > 1) return;
  at(mb, x, y, z, yaw, () => {
    const g = 0.3,
      a = -w / 2,
      b = w / 2,
      Y = legs,
      T = legs + h,
      o = lod ? 0.1 : 0.03,
      [sw, sh] = fit4(w - 0.2, h - 0.2);
    mb.use(kind === 'screen' ? 0x55657e : hex, M.PLAIN).box(a, Y, -g, b, T, 0, 'xXyYzZ');
    for (const e of double ? [0, 1] : [0])
      at(mb, 0, 0, e ? -g : 0, e * Math.PI, () => {
        if (kind === 'screen')
          mb.use(0xffffff, M.SCREEN).quad(
            [a + 0.15, Y + 0.15, o],
            [b - 0.15, Y + 0.15, o],
            [b - 0.15, T - 0.15, o],
            [a + 0.15, T - 0.15, o],
            [
              [0, 0],
              [1, 0],
              [1, 1],
              [0, 1],
            ],
          );
        else if (kind === 'sign') mb.sign('h', s, 0, Y + h / 2, o, sw, sh);
      });
    if (lod) return;
    mb.use(frame, M.PLAIN);
    const n = Math.max(2, Math.round(w / 2.6));
    for (let i = 0; i < n; i++) {
      const X = lerp(a + 0.25, b - 0.25, i / (n - 1));
      mb.box(X - 0.06, 0, -g + 0.09, X + 0.06, Y, -g + 0.21, 'xXzZ');
      if (double) continue;
      mb.box(X - 0.05, 0, -g - 0.95, X + 0.05, Y + h * 0.62, -g - 0.85, 'xXzZY');
      beam(mb, [X, Y + h * 0.58, -g - 0.85], [X, Y + h * 0.6, -g], 0.06, 0.06, false);
      beam(mb, [X, 0.1, -g - 0.85], [X, Y + h * 0.3, -g], 0.05, 0.05, false);
    }
    if (!double) mb.box(a + 0.15, Y + h * 0.3, -g - 1.03, b - 0.15, Y + h * 0.3 + 0.08, -g - 0.95, 'xXyYzZ');
    if (lamps && kind === 'sign') {
      const m = clamp(Math.round(w / 2.5), 1, 5);
      for (let i = 0; i < m; i++) {
        const X = ((i + 0.5) / m - 0.5) * w;
        mb.use(frame, M.PLAIN).box(X - 0.025, Y - 0.16, -0.05, X + 0.025, Y - 0.11, 0.75, 'xXyY');
        mb.use(0xfff0cc, M.EMISSIVE, 90).cbox(X, Y - 0.18, 0.82, 0.3, 0.12, 0.14, 'xXyYzZ');
      }
    }
  });
}
/** Shop or company name on a roof edge: billboardFrame in sign proportions, w wide. */
export function roofSign(mb, x, z, y, w, o = {}, rng, lod = 0) {
  billboardFrame(mb, x, z, y, w, w / 4 + 0.15, { legs: 0.9, ...o }, rng, lod);
}
/** Lit tower with blade boards on its faces. w = side, h = height, legs, faces any of 'frbl', neon = colour of tubes round its ends. */
export function signTower(
  mb,
  x,
  z,
  y,
  { w = 1.6, h = 7, legs = 1.2, group = 'shop', hex = 0xe9ecee, faces = 'frbl', neon } = {},
  rng,
  lod = 0,
) {
  const r = own(rng, x, z, h),
    a = Math.min(w - 0.16, h / 4),
    n = Math.max(1, Math.floor((h - 0.1) / (a * 4 + 0.12))),
    S = Array.from({ length: n }, () => signSlot('v', group, r));
  if (lod > 1) return;
  at(mb, x, y, z, 0, () => {
    const q = { x0: -w / 2, z0: -w / 2, x1: w / 2, z1: w / 2 };
    mb.use(hex, M.PLAIN).box(q.x0, legs, q.z0, q.x1, legs + h, q.z1, 'xXyYzZ');
    if (!lod && legs > 0.05) {
      mb.use(0x8b99a8, M.PLAIN);
      for (const i of [-1, 1])
        for (const j of [-1, 1]) mb.cbox(i * (w / 2 - 0.12), 0, j * (w / 2 - 0.12), 0.14, legs, 0.14, 'xXzZ');
    }
    for (const f of faces)
      onSide(mb, q, f, (L) => {
        for (let i = 0; i < n; i++) mb.sign('v', S[i], L / 2, legs + (h * (i + 0.5)) / n, lod ? 0.1 : 0.03, a, a * 4);
      });
    if (!lod && neon) {
      mb.use(neon, M.NEON);
      const e = w / 2 + 0.06,
        p = outline({ x0: -e, z0: -e, x1: e, z1: e });
      for (const Y of [legs + 0.06, legs + h - 0.12]) strip(mb, p, 0.06, Y, Y + 0.06, { closed: true, bottom: true });
    }
  });
}
/** Sign on the pavement. kind 'aboard' (folding board) | 'box' (light box) | 'pole' (tall pole sign, h). yaw turns it. */
export function standSign(mb, x, y, z, { kind = 'aboard', yaw = 0, group = 'food', h = 5, w } = {}, rng, lod = 0) {
  const r = own(rng, x, y, z),
    s = signSlot('s', group, r),
    v = signSlot('v', group, r),
    H = signSlot('h', group, r);
  if (lod > 1 || (lod && kind !== 'pole')) return;
  const both = (fn) => {
    for (const e of [0, Math.PI]) at(mb, 0, 0, 0, e, fn);
  };
  at(mb, x, y, z, yaw, () => {
    if (kind === 'aboard')
      both(() => {
        mb.push().translate(0, 0, 0.26).rotateX(-0.22);
        mb.use(0xb98a5e, M.WOOD).box(-0.29, 0, -0.03, 0.29, 0.98, 0, 'xXYZz');
        mb.sign('s', s, 0, 0.62, 0.022, 0.5, 0.5);
        mb.use(0x4a6a5a, M.PLAIN);
        quadZ(mb, -0.25, 0.08, 0.25, 0.33, 0.022);
        mb.pop();
      });
    else if (kind === 'box') {
      const a = w ?? 0.45,
        t = a * 4;
      mb.use(0x7d8894, M.PLAIN).cbox(0, 0, 0, a + 0.1, 0.1, 0.4);
      mb.use(0xf4f4f0, M.PLAIN).cbox(0, 0.1, 0, a + 0.06, t + 0.06, 0.2, 'xXyYzZ');
      both(() => mb.sign('v', v, 0, 0.13 + t / 2, 0.122, a, t));
    } else {
      const a = w ?? 1.8,
        o = lod ? 0.1 : 0.03,
        b = a * 1.2;
      mb.use(0xc3ccd2, M.PLAIN).cyl(0, 0, 0, 0.1, h, lod ? 5 : 8, { cap: false });
      mb.use(0xf4f4f0, M.PLAIN).cbox(0, h, 0, a + 0.1, a + 0.1, 0.3, 'xXyYzZ');
      both(() => mb.sign('s', s, 0, h + a / 2 + 0.05, 0.15 + o, a, a));
      if (!lod) {
        mb.use(0xf4f4f0, M.PLAIN).cbox(0, h - b / 4 - 0.25, 0, b, b / 4, 0.3, 'xXyYzZ');
        both(() => mb.sign('h', H, 0, h - b / 8 - 0.25, 0.18, b - 0.08, b / 4 - 0.05));
      }
    }
  });
}
/** n nobori flags in a row along local x, base (x,y,z), h = pole height. */
export function nobori(mb, x, y, z, { n = 3, gap = 0.9, h = 2.7, group = 'food', yaw = 0 } = {}, rng, lod = 0) {
  const r = own(rng, x, y, z),
    s = signSlot('v', group, r),
    w = 0.45;
  if (lod) return;
  at(mb, x, y, z, yaw, () => {
    for (let i = 0; i < n; i++)
      at(mb, (i - (n - 1) / 2) * gap, 0, 0, r.f(-0.25, 0.25), () => {
        mb.use(0xe9ecee, M.PLAIN).cyl(0, 0, 0, 0.02, h, 4);
        mb.cbox(0, 0, 0, 0.3, 0.1, 0.3);
        mb.box(0, h - 0.06, -0.012, w + 0.04, h - 0.035, 0.012, 'xXyYzZ');
        for (const e of [0, Math.PI]) mb.sign('v', s, w / 2 + 0.025, h - 0.07 - w * 2, 0, w, w * 4, e);
      });
  });
}
/** Cloth banner on a wall, centre x, upper edge y, width w; vertical: 1:4 instead of 4:1. */
export function banner(mb, x, y, z, w, { group = 'shop', vertical = false } = {}, rng, lod = 0) {
  const k = vertical ? 'v' : 'h',
    s = signSlot(k, group, own(rng, x, y, w));
  if (lod > 1) return;
  const h = vertical ? w * 4 : w / 4;
  mb.sign(k, s, x, y - h / 2, z + (lod ? 0.1 : 0.05), w, h);
  if (!lod) {
    mb.use(0xb9c4cc, M.PLAIN);
    for (const Y of [y, y - h - 0.05]) mb.box(x - w / 2 - 0.08, Y, z, x + w / 2 + 0.08, Y + 0.05, z + 0.08, 'xXyYZ');
  }
}
/** Paper lantern of radius r hanging with its top at y. arm: z of the wall that carries it. */
export function lantern(mb, x, y, z, r = 0.22, { hex = 0xe5482f, arm } = {}, lod = 0) {
  if (lod) return;
  const R = [0.62, 0.95, 0.95, 0.62],
    H = r * 2.4;
  for (let i = 0; i < 3; i++)
    mb.use(i === 1 ? mixHex(hex, 0xffffff, 0.12) : hex, M.EMISSIVE, 110).cyl(
      x,
      y - 0.06 - H + (H * i) / 3,
      z,
      r * R[i],
      H / 3,
      9,
      { r1: r * R[i + 1], cap: false },
    );
  mb.use(0x3f4a66, M.PLAIN).cyl(x, y - 0.06, z, r * 0.64, 0.06, 7);
  mb.cyl(x, y - 0.12 - H, z, r * 0.64, 0.06, 7, { cap: false, capBottom: true });
  if (arm !== undefined) mb.box(x - 0.02, y, arm, x + 0.02, y + 0.04, z + 0.05, 'xXyYZ');
}
/** Neon tube along points [[x,y,z],...]. */
export function neonOutline(mb, pts, { hex = 0xff6fae, r = 0.035, closed = false } = {}, lod = 0) {
  if (lod > 1 || pts.length < 2) return;
  mb.use(hex, M.NEON).tube(closed ? [...pts, pts[0]] : pts, lod ? r * 2 : r, lod ? 3 : 5);
}

// ================================================================================================ props, parking, plants
/** Places a shared prop (docs/ARCHITECTURE.md section 6) in lot coordinates, y = surface it stands on. Does nothing where no props are collected (lod 2, node checks). */
export function prop(mb, id, x, y, z, yaw = 0, scale = 1, seed = 0) {
  mb.io?.inst(id, x, y, z, yaw, scale, seed);
}
/** Everyday cars with weights, for parkedCars({ cars }). */
export const CARS = [
  ['car_kei', 'car_compact', 'car_wagon', 'car_sedan', 'car_suv', 'car_sport', 'van_delivery'],
  [4, 4, 3, 3, 3, 0.5, 0.8],
];
/**
 * Row of parking bays along x from x0 to x1. The bays start at z (wheel stops) and open towards dir * z (1 = +z). y = height of the slab. o: w, depth, fill 0..1, lines, stops, cars ([ids, weights]), hex of the lines.
 * Cars are props (lod 0 and 1), lines lie LAYER.MARKING above the slab. Rows back to back need 0.2 m between their z. Returns the number of bays.
 */
export function parkedCars(
  mb,
  x0,
  x1,
  z,
  y,
  { w = 2.5, depth = 5, dir = 1, fill = 0.7, lines = true, stops = true, cars = CARS, hex = 0xf8f8f4 } = {},
  rng,
  lod = 0,
) {
  const r = own(rng, x0, x1, z),
    n = Math.floor((x1 - x0) / w + 1e-6),
    s = n ? (x1 - x0) / n : 0;
  if (lod > 1) return n;
  for (let i = 0; i < n; i++) {
    const c = x0 + (i + 0.5) * s,
      on = r.chance(fill),
      id = r.weighted(...cars),
      out = r.chance(0.7),
      dx = r.f(-0.12, 0.12),
      dz = r.f(-0.1, 0.2),
      sd = r.i(1, 9999);
    if (on) prop(mb, id, c + dx, y, z + dir * (depth / 2 + dz), dir > 0 === out ? 0 : Math.PI, 1, sd);
    if (stops && !lod) {
      mb.use(0xdde2e5, M.CONCRETE);
      for (const k of [-0.42, 0.42]) mb.cbox(c + k, y, z + dir * 0.45, 0.55, 0.1, 0.14);
    }
  }
  if (lines && !lod && n) {
    mb.use(hex, M.PLAIN);
    for (let i = 0; i <= n; i++) {
      const X = clamp(x0 + i * s, x0 + 0.05, x1 - 0.05),
        Y = y + LAYER.MARKING;
      mb.box(X - 0.05, Y, z + dir * 0.1, X + 0.05, Y, z + dir * depth, 'Y');
    }
  }
  return n;
}
/** Height a garden tree may have at (x, z) so that its crown reaches at most 0.35 m over the border of the lot (mb.lot is set by the registry); 0 = no room for a tree. */
function treeFit(mb, x, z, h, kind) {
  const L = mb.lot;
  if (!L) return h;
  const m = mb.m,
    o = L.m,
    a = m[0] * x + m[2] * z + m[3] - o[3],
    c = m[8] * x + m[10] * z + m[11] - o[11],
    u = o[0] * a + o[8] * c,
    v = o[2] * a + o[10] * c,
    H =
      (Math.min(L.X - Math.abs(u), L.Z - Math.abs(v)) + 0.35) /
      (kind === 'pine' ? 0.28 : kind === 'column' ? 0.2 : 0.45);
  return H < 1.3 ? 0 : Math.min(h, H);
}
/** Small garden tree (plantkit) with a stream of its own. kind 'round' | 'sakura' | 'pine' | 'column', h = height. For big trees use prop('tree_...'). */
export function yardTree(mb, x, y, z, h, { kind = 'round' } = {}, rng, lod = 0) {
  const r = own(rng, x, z, h);
  if (lod < 2 && (h = treeFit(mb, x, z, h, kind)))
    at(mb, x, y, z, 0.2 + (Math.abs(x * 7.13 + z * 3.37) % 0.5) /* no trunk parallel to a wall */, () =>
      gardenTree(mb, 0, 0, 0, h, r, lod, kind),
    );
}
/** Planting bed in a rectangle: kerb, lawn, shrubs or a clipped hedge, `trees` garden trees of height h [min, max]. */
export function plantBed(
  mb,
  x0,
  z0,
  x1,
  z1,
  y,
  { trees = 0, kind = 'round', h = [3, 5], kerb = true, hedge = false } = {},
  rng,
  lod = 0,
) {
  const r = own(rng, x0, z0, x1);
  if (lod > 1) return;
  const w = x1 - x0,
    d = z1 - z0,
    X = w >= d,
    S = Math.min(w, d),
    Y = y + 0.14,
    P = (t, c) => (X ? [lerp(x0, x1, t), lerp(z0, z1, c)] : [lerp(x0, x1, c), lerp(z0, z1, t)]),
    T = Array.from({ length: trees }, (_, i) => [
      ...P((i + 0.5 + r.f(-0.2, 0.2)) / trees, hedge ? 0.5 : r.f(0.4, 0.6)),
      r.f(...h),
      r.uint(),
    ]);
  mb.use(0x8cc66e, M.GRASS).box(x0, y, z0, x1, Y, z1, 'xXzZY'.slice(kerb && !lod ? 4 : 0));
  if (kerb && !lod)
    strip(mb.use(0xdde2e5, M.CONCRETE), outline({ x0, z0, x1, z1 }), 0.14, y, y + 0.22, { closed: true });
  for (const [a, c, k, s] of T) {
    const f = treeFit(mb, a, c, k, kind);
    if (f) gardenTree(mb, a, Y, c, f, new Rng(s), lod, kind);
  }
  if (lod) return;
  if (hedge) {
    mb.use(0x5ba35a, M.LEAVES);
    strip(mb, [P(0.04, 0.5), P(0.96, 0.5)], Math.min(0.6, S * 0.6), Y, Y + 0.7);
    return;
  }
  const n = clamp(Math.round(Math.max(w, d) / 0.95), 1, 14);
  for (let i = 0; i < n; i++) {
    const [a, c] = P((i + 0.5) / n, r.f(0.38, 0.62)),
      k = clamp(S * 0.34 * r.f(0.8, 1.15), 0.15, 0.55),
      s = new Rng(r.uint());
    if (T.every((t) => Math.hypot(t[0] - a, t[1] - c) > k * 1.2 + 0.12)) shrub(mb, a, Y, c, k, s);
  }
}

// ================================================================================================ massing
/**
 * Takes boxes {x0,z0,x1,z1,y0,y1,...} that touch or stand on each other and works out what can be seen. Adds to each box: walls = [{ side, x0, z0, x1, z1, y0, y1 }] (ends in the order of mb.facade), roofs = [{x0,z0,x1,z1}] at y1 and
 * gates = parts of the roof edge where a higher or equally high box continues (no parapet there). Two boxes must not have walls in one plane that overlap and look the same way.
 */
export function massing(boxes) {
  const e = 1e-3;
  for (const b of boxes) {
    const { x0, z0, x1, z1, y0, y1 } = b,
      W = x1 - x0,
      D = z1 - z0,
      next = boxes.filter((o) => o !== b && o.y0 <= y1 + e && o.y1 > y1 - e),
      above = next.filter((o) => o.y1 > y1 + e);
    b.walls = [];
    b.gates = [];
    for (const s of 'frbl') {
      const X = s === 'f' || s === 'b',
        [u0, u1] = X ? [x0, x1] : [z0, z1],
        [k0, k1, l0, l1] = X ? ['x0', 'x1', 'z0', 'z1'] : ['z0', 'z1', 'x0', 'x1'],
        p = b[s === 'f' || s === 'r' ? l1 : l0],
        out = s === 'f' || s === 'r',
        hit = (o) => o[k1] > u0 + e && o[k0] < u1 - e;
      const hide = boxes
        .filter(
          (o) =>
            o !== b &&
            hit(o) &&
            o.y1 > y0 + e &&
            o.y0 < y1 - e &&
            (out ? o[l0] <= p + e && o[l1] > p + e : o[l1] >= p - e && o[l0] < p - e),
        )
        .map((o) => ({ u0: o[k0], u1: o[k1], v0: o.y0, v1: o.y1 }));
      for (const t of tileRect(u0, y0, u1, y1, [], hide)) {
        const [a, c] = s === 'f' || s === 'l' ? [t.u0, t.u1] : [t.u1, t.u0];
        b.walls.push({
          side: s,
          ...(X ? { x0: a, z0: p, x1: c, z1: p } : { x0: p, z0: a, x1: p, z1: c }),
          y0: t.v0,
          y1: t.v1,
        });
      }
      const S = { f: (u) => u - x0, r: (u) => W + z1 - u, b: (u) => W + D + x1 - u, l: (u) => 2 * W + D + u - z0 }[s];
      for (const o of next)
        if (hit(o) && o[l0] < p + (out ? e : 0.26) && o[l1] > p - (out ? 0.26 : e))
          b.gates.push([S(clamp(o[k0], u0, u1)), S(clamp(o[k1], u0, u1))].sort((m, n) => m - n));
    }
    b.roofs = tileRect(
      x0,
      z0,
      x1,
      z1,
      [],
      above.map((o) => ({ u0: o.x0, v0: o.z0, u1: o.x1, v1: o.z1 })),
    ).map((t) => ({ x0: t.u0, z0: t.v0, x1: t.u1, z1: t.v1 }));
  }
  return boxes;
}
/**
 * Draws boxes from massing(): facades with whole windows, roofs and parapets. o: mats id | {f,b,l,r} (-1 = no wall), bay, floorH, hex, ground { h, mats, floorH, bay, hex } for the storey at the foot, roof (colour), roofMat, edge = options of parapet() or false.
 * A box may override mats, hex, bay, floorH, roof and edge by fields of its own. On lod 2 give the lowest boxes y0 = -b.drop before massing().
 */
export function drawMass(
  mb,
  boxes,
  {
    mats = M.WIN_PUNCHED,
    bay = 3.2,
    floorH = 3.2,
    hex = 0xf4f1ea,
    ground: g,
    roof = 0xc3ccd2,
    roofMat = M.ROOF_FLAT,
    edge = {},
  } = {},
  lod = 0,
) {
  if (!boxes[0]?.walls) massing(boxes);
  const foot = Math.min(...boxes.map((b) => b.y0));
  for (const b of boxes) {
    const c = b.hex ?? hex,
      E = b.edge ?? edge;
    for (const w of b.walls) {
      const draw = (y0, y1, m, by, fh, col) => {
        const id = typeof m === 'number' ? m : (m[w.side] ?? -1);
        if (id < 0 || y1 - y0 < 0.05) return;
        if (id >= 40) mb.facade(w.x0, w.z0, w.x1, w.z1, y0, y1, id, by, fh, col);
        else {
          mb.use(col, id);
          onWall(mb, w.x0, w.z0, w.x1, w.z1, (L) => quadZ(mb, 0, y0, L, y1, 0));
        }
      };
      const t = g && b.y0 < foot + 0.01 && lod < 2 ? clamp(foot + g.h, w.y0, w.y1) : w.y0;
      if (t > w.y0) draw(w.y0, t, g.mats ?? b.mats ?? mats, g.bay ?? bay, g.floorH ?? g.h, g.hex ?? c);
      draw(t, w.y1, b.mats ?? mats, b.bay ?? bay, b.floorH ?? floorH, c);
    }
    mb.use(b.roof ?? roof, roofMat);
    for (const q of b.roofs) mb.box(q.x0, b.y1, q.z0, q.x1, b.y1, q.z1, 'Y');
    if (E !== false && lod < 2) parapet(mb, b, b.y1, { hex: c, ...E, gates: b.gates, surface: false }, lod);
  }
}
const inner = (q, i) => {
  const [f, r, b, l] = Array.isArray(i) ? i : [i, i, i, i];
  return { x0: q.x0 + l, z0: q.z0 + b, x1: q.x1 - r, z1: q.z1 - f };
};
/** Tower on a podium. q = {x0,z0,x1,z1}; o: podH, H (top of the tower), inset number or [front, right, back, left], y0. Returns massing boxes [podium, tower]. */
export function podiumTower(q, { podH = 12, H = 90, inset = 5, y0 = 0 } = {}) {
  const i = (Array.isArray(inset) ? inset : [inset, inset, inset, inset]).map((v, k) =>
    Math.min(v, (k % 2 ? q.x1 - q.x0 : q.z1 - q.z0) * 0.35),
  );
  return massing([
    { ...q, y0, y1: podH },
    { ...inner(q, i), y0: podH, y1: Math.max(H, podH + 3) },
  ]);
}
/** Volume that gets smaller towards the top. o: H, steps (number of set-backs), step (metres or [f,r,b,l]), first = share of the height of the lowest part, floorH (set-backs lie on whole floors). */
export function stepBack(q, { H = 30, steps = 2, step = 2, first = 0.5, floorH = 3.2, y0 = 0 } = {}) {
  const L = [],
    n = steps + 1;
  let c = q,
    y = 0;
  for (let i = 0; i < n; i++) {
    const m = inner(c, step),
      last = i === n - 1 || m.x1 - m.x0 < 4 || m.z1 - m.z0 < 4,
      t = last ? H : Math.min(H, Math.max(1, Math.round((H * (first + ((1 - first) * i) / n)) / floorH)) * floorH);
    if (t > y + 0.1) {
      L.push({ x0: c.x0, z0: c.z0, x1: c.x1, z1: c.z1, y0: y0 + y, y1: y0 + t });
      y = t;
      c = m;
    }
    if (last) break;
  }
  return massing(L);
}
/** L-shaped plan. o: H, H2 (height of the wing), t (thickness of the rear bar), side 'l' | 'r' (where the wing runs to the front), wing (its width). */
export function lShape(q, { H = 12, H2 = H, t, side = 'l', wing, y0 = 0 } = {}) {
  const z = q.z0 + (t ?? (q.z1 - q.z0) * 0.45),
    b = wing ?? (q.x1 - q.x0) * 0.4;
  return massing([
    { x0: q.x0, z0: q.z0, x1: q.x1, z1: z, y0, y1: y0 + H },
    { x0: side === 'l' ? q.x0 : q.x1 - b, z0: z, x1: side === 'l' ? q.x0 + b : q.x1, z1: q.z1, y0, y1: y0 + H2 },
  ]);
}
/** Block round a courtyard, bars of thickness t. open: no front bar (U-shape); gate: width of a passage through the front bar, gateH its height. */
export function courtyard(q, { H = 15, t = 10, open = false, gate: g = 0, gateH = 4, y0 = 0 } = {}) {
  const a = Math.min(t, (q.x1 - q.x0) * 0.38, (q.z1 - q.z0) * 0.38),
    y1 = y0 + H,
    L = [
      { x0: q.x0, z0: q.z0, x1: q.x1, z1: q.z0 + a, y0, y1 },
      { x0: q.x0, z0: q.z0 + a, x1: q.x0 + a, z1: q.z1, y0, y1 },
      { x0: q.x1 - a, z0: q.z0 + a, x1: q.x1, z1: q.z1, y0, y1 },
    ];
  if (!open) {
    const c = { x0: q.x0 + a, z0: q.z1 - a, x1: q.x1 - a, z1: q.z1, y0, y1 },
      m = (q.x0 + q.x1) / 2,
      k = Math.min(g, (c.x1 - c.x0) * 0.6) / 2;
    if (g) L.push({ ...c, x1: m - k }, { ...c, x0: m + k }, { ...c, x0: m - k, x1: m + k, y0: y0 + gateH });
    else L.push(c);
  }
  return massing(L);
}
/** Splits a footprint along x into neighbouring parts with their own height and set-back, so that one lot reads as several houses. o: n, H, var (share of height variation), setback (largest, at the front), floorH. */
export function splitBox(x0, z0, x1, z1, rng, { n, H = 12, floorH = 3.2, var: vr = 0.35, setback = 1.5, y0 = 0 } = {}) {
  const r = own(rng, x0, z0, x1),
    k = n ?? clamp(Math.round((x1 - x0) / 8), 1, 6),
    cut = Array.from({ length: k }, () => r.f(0.75, 1.25)),
    sum = cut.reduce((a, b) => a + b, 0),
    L = [];
  let x = x0,
    ps = -1,
    ph = -1;
  for (let i = 0; i < k; i++) {
    const X = i === k - 1 ? x1 : x + ((x1 - x0) * cut[i]) / sum;
    let s = Math.round(r.f(0, setback) / 0.3) * 0.3,
      h = Math.max(1, Math.round((H * (1 - r.f(0, vr))) / floorH));
    if (h === ph) h += h > 1 ? -1 : 1;
    if (Math.abs(s - ps) < 0.05) s += 0.3;
    ps = s;
    ph = h;
    L.push({ x0: x, z0, x1: X, z1: z1 - Math.min(s, (z1 - z0) * 0.4), y0, y1: y0 + h * floorH });
    x = X;
  }
  return massing(L);
}
const cornerPoly = (q, corners, fn) => {
  const N = ['fl', 'fr', 'br', 'bl'],
    C = outline(q);
  return C.flatMap((c, i) => {
    if (!corners.includes(N[i])) return [c];
    const d = (p) => {
      const l = Math.hypot(p[0] - c[0], p[1] - c[1]);
      return [(p[0] - c[0]) / l, (p[1] - c[1]) / l, l];
    };
    return fn(c, d(C[(i + 3) % 4]), d(C[(i + 1) % 4]));
  });
};
/** Plan polygon with cut corners; corners: array of 'fl' 'fr' 'br' 'bl'. Use with mb.prism(poly, y0, y1, { sideMat, bay, floorH, top: false }) and parapet(). */
export function chamferedCorner(q, c = 3, corners = ['fr']) {
  return cornerPoly(q, corners, (p, a, b) => {
    const k = Math.min(c, a[2] * 0.48, b[2] * 0.48);
    return [a, b].map((d) => [p[0] + d[0] * k, p[1] + d[1] * k]);
  });
}
/** Plan polygon with rounded corners of radius r, seg segments each. */
export function roundedCorner(q, r = 4, corners = ['fr'], seg = 8) {
  return cornerPoly(q, corners, (p, a, b) => {
    const k = Math.min(r, a[2] * 0.48, b[2] * 0.48);
    return Array.from({ length: seg + 1 }, (_, i) => {
      const t = (i / seg) * (Math.PI / 2),
        u = 1 - Math.sin(t),
        v = 1 - Math.cos(t);
      return [p[0] + (a[0] * u + b[0] * v) * k, p[1] + (a[1] * u + b[1] * v) * k];
    });
  });
}
