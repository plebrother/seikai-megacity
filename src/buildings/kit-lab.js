// Shows every part of core/buildkit.js with its name and triangle count.
//   lab.html?module=/src/buildings/kit-lab.js      &show=walls,shops  some sections only    &lod=0..2  &seed=1  &labels=0
// Sections: lots fences yard openings shops balconies stairs walls roofs equipment clutter signs massing example. window.__kit lists where each part stands.
import * as K from '../../core/buildkit.js';
import { M } from '../../core/matids.js';
import { MeshBuilder } from '../../core/meshbuilder.js';
import { Rng, hashN } from '../../core/rng.js';
import { loadProps, buildProp } from '../engine/props.js';
import { toGeometry } from '../materials/city.js';

const WALL = 0xf1ece0,
  kinds = (list, fn) => list.map(fn),
  box = (w, d) => ({ x0: -w / 2, z0: -d / 2, x1: w / 2, z1: d / 2 });
/** Part on a wall: fn(mb, w, rng, lod) in a wall frame (wall plane z = 0, x from 0 to w). open: the part is the wall itself. */
const wall = (name, w, fn, { h = 3.4, d = 1.8, open = false, hex = WALL } = {}) => ({
  name,
  w: w + 0.8,
  d: d + 0.6,
  h,
  build(mb, r, lod) {
    pad(mb, w + 0.8, d + 0.6);
    mb.push().translate(-w / 2, 0, -d / 2);
    if (open) mb.use(hex, M.PLASTER).box(0, 0, -2.4, w, h, 0, 'xXzY');
    else mb.use(hex, M.PLASTER).box(0, 0, -0.3, w, h, 0, 'xXzZY');
    fn(mb, w, r, lod);
    mb.pop();
  },
});
/** Free standing part, origin in the middle of a pad w x d. */
const free = (name, w, d, fn, { h = 3, bare = false } = {}) => ({
  name,
  w,
  d,
  h,
  build(mb, r, lod) {
    if (!bare) pad(mb, w, d);
    fn(mb, r, lod);
  },
});
const pad = (mb, w, d) => mb.use(0xd3d8da, M.CONCRETE).box(-w / 2, -0.05, -d / 2, w / 2, 0, d / 2, 'xXzZY');
/** Roof part on a small house body. */
const roofed = (name, w, d, fn, H = 3) =>
  free(
    name,
    w + 2,
    d + 2,
    (mb, r, lod) => {
      mb.use(WALL, M.PLASTER).box(-w / 2, 0, -d / 2, w / 2, H, d / 2, 'xXzZ');
      fn(mb, box(w, d), H, r, lod);
    },
    { h: H + 3 },
  );

const SECTIONS = {
  lots: () => [
    ...kinds(
      [
        ['auto', 0],
        ['steps', -0.9],
        ['ramp', -0.6],
        ['side', -2.2],
        ['sunk', -0.8],
      ],
      ([kind, front]) =>
        free(
          `lotBase ${kind}`,
          12,
          11,
          (mb, r, lod) => {
            const b = { w: 11, d: 10, drop: kind === 'side' ? 2.6 : kind === 'auto' ? 0.4 : 1, front, seed: 3 };
            mb.push().translate(0, b.drop - 0.05, 0);
            K.lotBase(b, mb, lod, {
              front: { kind },
              yards: [
                { x0: -5.5, z0: -5, x1: 5.5, z1: -1, kind: 'grass' },
                { x0: 2, z0: -3, x1: 5.5, z1: 5, kind: 'gravel' },
              ],
            });
            mb.pop();
          },
          { bare: true },
        ),
    ),
    ...kinds(Object.keys(K.YARD), (kind) =>
      free(`yards ${kind}`, 3.4, 3.4, (mb) => K.yards(mb, -1.7, -1.7, 1.7, 1.7, 0, [], { kind }), {
        h: 0.4,
        bare: true,
      }),
    ),
  ],
  fences: () =>
    kinds(
      ['block', 'brick', 'stone', 'plaster', 'metal', 'bars', 'mesh', 'wood', 'bamboo', 'picket', 'hedge', 'pipe'],
      (kind, i) =>
        free(
          `fence ${kind}`,
          8.4,
          5.4,
          (mb, r, lod) => {
            for (const g of K.fenceLot(mb, { w: 8.2, d: 5.2 }, { kind, gates: [[-1, 1]] }, lod))
              K.gate(mb, g, 0, { kind: ['bars', 'slats', 'wood', 'slide'][i % 4], open: i === 2 ? 0.7 : 0 }, lod);
          },
          { h: 1.8 },
        ),
    ),
  yard: () => [
    ...kinds(['arc', 'flat', 'wood'], (kind) =>
      free(`carport ${kind}`, 6, 6.4, (mb, r, lod) => {
        K.carport(mb, -2.6, -2.8, 2.6, 2.8, 0, { kind, posts: 'both' }, lod);
        K.prop(mb, 'car_compact', 0, 0, 0);
      }),
    ),
    free('bikeShed', 7, 3.4, (mb, r, lod) => K.bikeShed(mb, -3, 3, -1, 0, {}, r, lod)),
    wall('mailboxes', 3, (mb, w, r, lod) => K.mailboxes(mb, w / 2, 1, 0, 12, {}, lod)),
    free('mailboxes free', 2.4, 1.6, (mb, r, lod) => K.mailboxes(mb, 0, 0, 0, 10, { free: true }, lod)),
    free('trashCorner', 4.4, 2.6, (mb, r, lod) => K.trashCorner(mb, -1.6, -0.9, 3.2, 1.6, 0, {}, r, lod)),
    free('gardenShed', 3, 2.6, (mb, r, lod) => K.gardenShed(mb, -1, -0.8, 2, 1.5, 0, {}, lod)),
    free('gardenShed wood', 3, 2.6, (mb, r, lod) => K.gardenShed(mb, -1, -0.8, 2, 1.5, 0, { wood: true }, lod)),
    free('parkedCars', 17, 12, (mb, r, lod) => {
      mb.use(0x9aa1ab, M.ASPHALT).box(-8.4, 0.02, -5.8, 8.4, 0.02, 5.8, 'Y');
      K.parkedCars(mb, -8, 8, -5.7, 0.02, { fill: 0.8 }, r, lod);
      K.parkedCars(mb, -8, 8, 5.7, 0.02, { dir: -1, fill: 0.6 }, r, lod);
    }),
    ...kinds(['round', 'sakura', 'pine', 'column'], (kind) =>
      free(`yardTree ${kind}`, 4, 4, (mb, r, lod) => K.yardTree(mb, 0, 0, 0, 4, { kind }, r, lod), { h: 4.4 }),
    ),
    free('plantBed trees', 8, 3, (mb, r, lod) => K.plantBed(mb, -3.6, -1, 3.6, 1, 0, { trees: 3 }, r, lod), { h: 4 }),
    free('plantBed hedge', 6, 2, (mb, r, lod) => K.plantBed(mb, -2.6, -0.6, 2.6, 0.6, 0, { hedge: true }, r, lod)),
    free('cafeTables', 6, 4.4, (mb, r, lod) => K.cafeTables(mb, -2.6, -1.8, 2.6, 1.8, 0, {}, r, lod)),
    free('planterPot', 2, 2, (mb, r, lod) => K.planterPot(mb, 0, 0, 0, 0.32, r, lod)),
  ],
  openings: () => [
    ...kinds(['sliding', 'casement', 'fixed', 'sash', 'grid', 'arch', 'round'], (kind, i) =>
      wall(
        `windowGeo ${kind}`,
        2.8,
        (mb, w, r, lod) =>
          K.windowGeo(
            mb,
            w / 2,
            1,
            0,
            kind === 'round' ? 1.2 : 1.5,
            kind === 'round' ? 1.2 : 1.5,
            { kind, trim: i > 2 ? 0xffffff : undefined },
            lod,
          ),
        { d: 1 },
      ),
    ),
    ...kinds(
      [
        ['hood gable', { kind: 'casement', hood: 'gable', trim: 0xffffff }],
        ['shutters flowers', { kind: 'casement', shutters: 0x5f8a78, flowers: true }],
        ['grille ac', { grille: 0x8b99a8, ac: true }],
        ['eyebrow', { kind: 'sash', hood: 'eyebrow' }],
      ],
      ([n, o]) =>
        wall(`windowGeo ${n}`, 3, (mb, w, r, lod) => K.windowGeo(mb, w / 2, 1.3, 0, 1.3, 1.4, o, lod), {
          d: 1,
          h: 3.6,
        }),
    ),
    ...kinds(['canted', 'box'], (kind) =>
      wall(
        `bayWindow ${kind}`,
        4,
        (mb, w, r, lod) => K.bayWindow(mb, w / 2, 0.3, 0, 2.6, 5.6, { kind, floors: 2 }, lod),
        { h: 6.4 },
      ),
    ),
    wall(
      'shutterBox',
      4,
      (mb, w, r, lod) => {
        K.windowGeo(mb, 1.4, 1, 0, 1.6, 1.3, {}, lod);
        K.shutterBox(mb, 2.3, 1, 0, 0.8, 1.3, { reach: 1.7 }, lod);
      },
      { d: 1 },
    ),
    ...kinds(['panel', 'flat', 'glass', 'double', 'lattice', 'metal', 'garage'], (kind) =>
      wall(
        `door ${kind}`,
        kind === 'garage' ? 4 : 2.6,
        (mb, w, r, lod) =>
          K.door(
            mb,
            w / 2,
            0,
            0,
            { garage: 2.8, double: 1.6, lattice: 1.7 }[kind] ?? 0.95,
            2.15,
            { kind, canopy: kind === 'panel' ? 0.8 : 0, lamp: true },
            lod,
          ),
        { d: 1.4 },
      ),
    ),
    wall('rollerDoor', 4, (mb, w, r, lod) => K.rollerDoor(mb, 0.5, 3.5, 0, 0, 2.7, { graffiti: true }, lod)),
    wall('rollerDoor open', 4.6, (mb, w, r, lod) => K.rollerDoor(mb, 0.5, 4.1, 0, 0, 2.8, { open: 0.6 }, lod)),
    wall('loadingDock', 14, (mb, w, r, lod) => K.loadingDock(mb, 0.5, 13.5, 0, 0, {}, r, lod), { h: 6, d: 4 }),
    ...kinds(['house', 'apartment', 'lobby', 'shop'], (kind) =>
      wall(
        `entrance ${kind}`,
        kind === 'house' ? 5 : 8,
        (mb, w, r, lod) => K.entrance(mb, w / 2, 0, 0, { kind }, r, lod),
        { h: 5, d: 5 },
      ),
    ),
    ...kinds(['slope', 'barrel', 'flat', 'glass'], (kind) =>
      wall(`awning ${kind}`, 4.6, (mb, w, r, lod) => K.awning(mb, 0.5, w - 0.5, 3, 0, { kind, depth: 1.2 }, lod)),
    ),
    free(
      'dormers',
      13,
      7,
      (mb, r, lod) => {
        mb.use(WALL, M.PLASTER).box(-6, 0, -3, 6, 1, 3, 'xXzZ');
        K.gableRoof(mb, -6, -3, 6, 3, 1, 2.7, { hex: 0x5f6f88, mat: M.ROOF_SHINGLE }, lod);
        ['gable', 'shed', 'flat'].forEach((kind, i) =>
          K.dormer(mb, (i - 1) * 3.6, 1 + 0.16 + 0.8 * 0.9, 3 - 0.8, 1.5, 1.2, { kind, k: 0.9 }, lod),
        );
      },
      { h: 5 },
    ),
  ],
  shops: () => [
    ...kinds(['glass', 'cafe', 'restaurant', 'open', 'konbini', 'old', 'closed'], (kind, i) =>
      wall(
        `shopFront ${kind}`,
        kind === 'konbini' ? 11 : 7,
        (mb, w, r, lod) =>
          K.shopFront(
            mb,
            0,
            w,
            0,
            0,
            3.6,
            { kind, group: ['shop', 'shop', 'food', 'food', 'shop', 'old', 'shop'][i], front: 1.2 },
            r,
            lod,
          ),
        { h: 3.6, open: true, d: 2.4 },
      ),
    ),
    ...kinds(['fruit', 'flowers', 'books', 'boxes', 'drinks', 'tables'], (kind) =>
      wall(`goods ${kind}`, 4, (mb, w, r, lod) => K.goods(mb, 0.3, w - 0.3, 0, 0, { kind }, r, lod)),
    ),
    wall('noren', 3, (mb, w, r, lod) => K.noren(mb, 0.5, 2.5, 2.2, 0.15, {}, lod)),
  ],
  balconies: () => [
    ...kinds(['bars', 'glass', 'wall', 'panel', 'slats', 'mesh', 'wood', 'pipe'], (kind) =>
      free(
        `railing ${kind}`,
        5,
        3,
        (mb, r, lod) =>
          K.railing(
            mb,
            [
              [-2, -1],
              [-2, 1],
              [2, 1],
              [2, -1],
            ],
            0,
            { kind },
            lod,
          ),
        { h: 1.4 },
      ),
    ),
    ...kinds(['bars', 'glass', 'wall'], (rail) =>
      wall(`balcony ${rail}${rail === 'glass' ? ' curve' : ''}`, 4.6, (mb, w, r, lod) =>
        K.balcony(mb, 0.8, w - 0.8, 0, 1.5, { rail, curve: rail === 'glass' }, lod),
      ),
    ),
    ...kinds(['wall', 'glass', 'bars', 'panel'], (rail, i) =>
      wall(
        `balconyStack ${rail}`,
        14,
        (mb, w, r, lod) =>
          K.balconyStack(mb, 0.4, w - 0.4, 0, 0.4, 5, 3, { rail, gap: i % 2 ? 1 : 0, life: 0.8, cover: true }, r, lod),
        { h: 16, d: 3 },
      ),
    ),
  ],
  stairs: () => [
    wall('exteriorStair', 8, (mb, w, r, lod) => K.exteriorStair(mb, 1, 0, 0, 3, 3.1, { roof: true }, lod), {
      h: 11,
      d: 4,
    }),
    wall(
      'exteriorStair mesh',
      8,
      (mb, w, r, lod) => K.exteriorStair(mb, 1, 0, 0, 3, 3.1, { rail: 'mesh', hex: 0x6f9a94 }, lod),
      { h: 10, d: 4 },
    ),
    free('straightStair', 4, 7, (mb, r, lod) => K.straightStair(mb, 0, 2.6, 0, 2.6, { w: 1.8 }, lod)),
    free('spiralStair', 4, 4, (mb, r, lod) => K.spiralStair(mb, 0, 0, 0, 5.6, { r: 1.1 }, lod), { h: 6 }),
    wall('fireEscape', 7, (mb, w, r, lod) => K.fireEscape(mb, 1.2, 0, 3.4, 4, 3.2, {}, lod), { h: 15, d: 3 }),
    wall(
      'ladder',
      3,
      (mb, w, r, lod) => {
        K.ladder(mb, 0.8, 0.4, 5.8, 0, {}, lod);
        K.ladder(mb, 2.2, 0.4, 5.8, 0, { cage: true }, lod);
      },
      { h: 6 },
    ),
    wall(
      'galleryCorridor',
      16,
      (mb, w, r, lod) => K.galleryCorridor(mb, 0.2, w - 0.2, 0, 0, 4, 2.9, { posts: true }, r, lod),
      { h: 12, d: 3 },
    ),
  ],
  walls: () => [
    wall('acUnit', 3, (mb, w, r, lod) => {
      K.acUnit(mb, 0.8, 0, 0, { foot: true }, lod);
      K.acUnit(mb, 2.1, 1.6, 0, { pipe: 1.2 }, lod);
    }),
    wall('acColumn', 3, (mb, w, r, lod) => K.acColumn(mb, 1.5, 0, 0.6, 4, 2.8, {}, r, lod), { h: 11.5 }),
    wall('meterBoxes', 3, (mb, w, r, lod) => K.meterBoxes(mb, 1.5, 1, 0, 5, {}, lod)),
    wall(
      'pipeRun ductRiser',
      4,
      (mb, w, r, lod) => {
        K.pipeRun(mb, 0.6, 0.1, 6.8, 0, { shoe: true }, lod);
        K.pipeRun(mb, 1.6, 0, 6.8, 0, { n: 3 }, lod);
        K.ductRiser(mb, 3, 0, 0.5, 6.4, {}, lod);
      },
      { h: 7 },
    ),
    wall('cableBox vents', 4.4, (mb, w, r, lod) => {
      K.cableBox(mb, 0.6, 0.9, 0, {}, lod);
      K.vent(mb, 1.6, 2, 0, {}, lod);
      K.vent(mb, 2.5, 2, 0, { kind: 'grille' }, lod);
      K.vent(mb, 3.5, 2, 0, { kind: 'round' }, lod);
    }),
    ...kinds(['box', 'arm', 'globe', 'tube'], (kind) =>
      wall(`lampWall ${kind}`, 1.8, (mb, w, r, lod) => K.lampWall(mb, 0.9, 2.1, 0, kind, {}, lod), { d: 1 }),
    ),
    wall('ivy', 5, (mb, w, r, lod) => K.ivy(mb, 0.4, 4.6, 0, 3.6, 0, {}, r, lod), { h: 4 }),
    wall('ivy hang', 5, (mb, w, r, lod) => K.ivy(mb, 0.4, 4.6, 1, 4, 0, { hang: true }, r, lod), { h: 4 }),
    free(
      'bands pilasters',
      8,
      7,
      (mb, r, lod) => {
        const q = box(6, 5);
        mb.use(0xd98b66, M.BRICK).box(q.x0, 0, q.z0, q.x1, 7, q.z1, 'xXzZY');
        K.bands(mb, q, [3.3, 6.6], {}, lod);
        for (const s of 'fr') K.onSide(mb, q, s, (L) => K.pilasters(mb, L, 3.55, 6.6, 0, {}, lod));
      },
      { h: 7 },
    ),
    ...kinds(['v', 'h'], (dir) =>
      wall(
        `fins ${dir}`,
        6,
        (mb, w, r, lod) => K.fins(mb, w, 0.4, 5.8, 0, { dir, step: dir === 'v' ? 0.8 : 0.9 }, lod),
        { h: 6 },
      ),
    ),
  ],
  roofs: () => [
    ...kinds(['plain', 'coping', 'cornice', 'rail', 'crenel', 'crown', 'curb', 'louver'], (kind) =>
      roofed(`parapet ${kind}`, 7, 5, (mb, q, H, r, lod) =>
        K.parapet(mb, q, H, { kind, h: kind === 'louver' ? 2 : 0.9 }, lod),
      ),
    ),
    roofed('gableRoof tiles', 9, 7, (mb, q, H, r, lod) =>
      K.gableRoof(mb, q.x0, q.z0, q.x1, q.z1, H, 2.2, { rafters: true, ornament: true }, lod),
    ),
    roofed('gableRoof z', 7, 8, (mb, q, H, r, lod) =>
      K.gableRoof(mb, q.x0, q.z0, q.x1, q.z1, H, 2.6, { axis: 'z', hex: 0xb5614c, mat: M.ROOF_SHINGLE }, lod),
    ),
    roofed('hipRoof', 9, 7, (mb, q, H, r, lod) => K.hipRoof(mb, q.x0, q.z0, q.x1, q.z1, H, 2, {}, lod)),
    roofed('mansard', 10, 7, (mb, q, H, r, lod) => K.mansard(mb, q.x0, q.z0, q.x1, q.z1, H, { dormers: 'fr' }, lod)),
    roofed('sawtooth', 14, 9, (mb, q, H, r, lod) => K.sawtooth(mb, q.x0, q.z0, q.x1, q.z1, H, { n: 3 }, lod)),
    roofed('barrelRoof', 10, 7, (mb, q, H, r, lod) => K.barrelRoof(mb, q.x0, q.z0, q.x1, q.z1, H, { ribs: 2.5 }, lod)),
    roofed('barrelRoof glass', 7, 9, (mb, q, H, r, lod) =>
      K.barrelRoof(mb, q.x0, q.z0, q.x1, q.z1, H, { axis: 'z', mat: M.GLASS_ROOF, hex: 0xb5d8f2, rise: 2.6 }, lod),
    ),
    roofed('leanTo', 7, 5, (mb, q, H, r, lod) => K.leanTo(mb, q.x0, q.z0, q.x1, q.z1, H, {}, lod)),
    free('chimney', 3, 2.4, (mb, r, lod) => K.chimney(mb, 0, 0, 0, 1.8, {}, lod)),
  ],
  equipment: () => {
    const E = (name, w, d, fn, h = 3) => free(name, w, d, fn, { h });
    return [
      E('stairHouse', 5, 5, (mb, r, lod) => K.stairHouse(mb, 0, 0, 0, { tank: true }, lod), 5),
      ...kinds(['panel', 'round', 'wood'], (kind) =>
        E(`waterTank ${kind}`, 4, 4, (mb, r, lod) => K.waterTank(mb, 0, 0, 0, { kind, legs: 1.4 }, lod), 3.4),
      ),
      E('chiller', 5, 3, (mb, r, lod) => K.chiller(mb, 0, 0, 0, {}, lod)),
      E('coolingTower round', 4, 4, (mb, r, lod) => K.coolingTower(mb, 0, 0, 0, {}, lod)),
      E('coolingTower box', 4, 4, (mb, r, lod) => K.coolingTower(mb, 0, 0, 0, { kind: 'box' }, lod)),
      E('hvacRow', 5.4, 2.4, (mb, r, lod) => K.hvacRow(mb, 0, 0, 0, {}, lod)),
      E('ductRun', 7, 5, (mb, r, lod) =>
        K.ductRun(
          mb,
          [
            [-3, -1.6],
            [2.6, -1.6],
            [2.6, 2],
          ],
          0,
          {},
          lod,
        ),
      ),
      ...kinds(['tv', 'cell', 'whip'], (kind) =>
        E(`antenna ${kind}`, 2.4, 2.4, (mb, r, lod) => K.antenna(mb, 0, 0, 0, { kind }, lod)),
      ),
      E('dish', 2, 2, (mb, r, lod) => K.dish(mb, 0, 0, 0, { yaw: 0.5 }, lod)),
      E('dish big', 5, 5, (mb, r, lod) => K.dish(mb, 0, 0, 0, { r: 1.8, yaw: 0.5 }, lod), 4),
      E('solarArray', 8, 5.4, (mb, r, lod) => K.solarArray(mb, -3.6, -2.4, 3.6, 2.4, 0, {}, lod)),
      E('laundryFrame', 5, 2.4, (mb, r, lod) => K.laundryFrame(mb, -2, 2, 0, 0, r, lod)),
      E('helipad', 15, 15, (mb, r, lod) => K.helipad(mb, 0, 0, 0, {}, lod)),
      E('lightningRod', 3, 3, (mb, r, lod) => K.lightningRod(mb, 0, 0, 0, 4, lod), 4),
      ...kinds(['pyramid', 'ridge', 'dome'], (kind) =>
        E(`skylight ${kind}`, 4, 3, (mb, r, lod) => K.skylight(mb, 0, 0, 0, { kind, w: 2.6, d: 1.8 }, lod)),
      ),
      E('ventPipes', 3, 2, (mb, r, lod) => K.ventPipes(mb, 0, 0, 0, {}, r, lod)),
      E('roofGarden', 9, 6, (mb, r, lod) => K.roofGarden(mb, -4, -2.6, 4, 2.6, 0, r, lod)),
      free(
        'gondola',
        10,
        12,
        (mb, r, lod) => {
          mb.use(0x9cc7ea, M.CURTAIN_GRID);
          mb.facadeBox(-4, -5, 4, 1, 0, 12, M.CURTAIN_GRID, 1.6, 3);
          mb.use(0xc3ccd2, M.ROOF_FLAT).box(-4, 12, -5, 4, 12, 1, 'Y');
          K.gondola(mb, 0, -1.5, 12, { reach: 2.5, drop: 4 }, lod);
        },
        { h: 15 },
      ),
    ];
  },
  clutter: () =>
    kinds(
      [
        ['home', { density: 1 }],
        ['home sparse', { density: 0.3 }],
        ['garden solar', { density: 0.5, garden: true, solar: true }],
        ['big', { big: true, density: 0.8 }],
        ['big helipad', { big: true, density: 0.7, helipad: true }],
      ],
      ([name, o], i) => {
        const w = i < 2 ? 13 : 30,
          d = i < 2 ? 10 : 22;
        return roofed(
          `roofClutter ${name}`,
          w,
          d,
          (mb, q, H, r, lod) => {
            K.parapet(mb, q, H, { kind: 'coping' }, lod);
            K.roofClutter(mb, q.x0, q.z0, q.x1, q.z1, H, r, o, lod);
          },
          3,
        );
      },
    ),
  signs: () => [
    ...kinds(Object.keys(K.SIGN_GROUPS), (group) =>
      wall(
        `fasciaSign ${group}`,
        6,
        (mb, w, r, lod) => {
          K.fasciaSign(mb, 2.4, 2.4, 0, 4, 1, { group, lamps: true }, r, lod);
          K.bladeSigns(mb, 5.2, 2.6, 8.6, 0, { group }, r, lod);
        },
        { h: 9 },
      ),
    ),
    ...kinds(['sign', 'screen', 'blank'], (kind) =>
      free(`billboardFrame ${kind}`, 9, 4, (mb, r, lod) => K.billboardFrame(mb, 0, 0.6, 0, 8, 2.4, { kind }, r, lod), {
        h: 4,
      }),
    ),
    free('roofSign', 8, 4, (mb, r, lod) => K.roofSign(mb, 0, 0.6, 0, 7, { group: 'office' }, r, lod)),
    free('signTower', 4, 4, (mb, r, lod) => K.signTower(mb, 0, 0, 0, { group: 'fun', neon: 0xff6fae }, r, lod), {
      h: 9,
    }),
    ...kinds(['aboard', 'box', 'pole'], (kind) =>
      free(`standSign ${kind}`, 3, 2.4, (mb, r, lod) => K.standSign(mb, 0, 0, 0, { kind }, r, lod), {
        h: kind === 'pole' ? 7 : 2,
      }),
    ),
    free('nobori', 5, 2, (mb, r, lod) => K.nobori(mb, 0, 0, 0, { n: 4 }, r, lod)),
    wall(
      'banner',
      6,
      (mb, w, r, lod) => {
        K.banner(mb, 2, 3, 0, 3, {}, r, lod);
        K.banner(mb, 4.8, 3.6, 0, 0.7, { vertical: true }, r, lod);
      },
      { h: 4 },
    ),
    wall(
      'lantern neonOutline',
      5,
      (mb, w, r, lod) => {
        for (let i = 0; i < 4; i++)
          K.lantern(mb, 0.8 + i * 1.1, 2.4, 0.4, 0.22, { arm: 0, hex: [0xe5482f, 0xf4f0e2][i % 2] }, lod);
        K.neonOutline(
          mb,
          [
            [0.4, 2.8, 0.08],
            [4.6, 2.8, 0.08],
            [4.6, 3.8, 0.08],
            [0.4, 3.8, 0.08],
          ],
          { closed: true },
          lod,
        );
      },
      { h: 4.2 },
    ),
  ],
  massing: () => {
    const Q = box(30, 24),
      O = { mats: M.WIN_PUNCHED, bay: 3, floorH: 3.2, ground: { h: 4, mats: M.SHOPFRONT, bay: 4, floorH: 4 } },
      draw = (name, fn, o = {}) =>
        free(
          name,
          36,
          30,
          (mb, r, lod) => K.drawMass(mb, fn(r), { ...O, hex: K.wallColors(r, 'apartment').wall, ...o }, lod),
          { h: 30 },
        ),
      poly = (name, fn) =>
        free(
          name,
          36,
          30,
          (mb, r, lod) => {
            const p = fn(Q);
            mb.use(0xf0ece2, M.CONCRETE).prism(p, 0, 24, { sideMat: M.WIN_RIBBON, bay: 3, floorH: 3.4, top: false });
            K.parapet(mb, p, 24, { kind: 'cornice' }, lod);
          },
          { h: 24 },
        );
    return [
      draw('podiumTower', () => K.podiumTower(Q, { H: 60, podH: 12, inset: 5 }), { edge: { kind: 'coping' } }),
      draw('stepBack', () => K.stepBack(Q, { H: 32, steps: 3, step: [3, 2, 0, 2] }), { edge: { kind: 'rail' } }),
      draw('lShape', () => K.lShape(Q, { H: 22.4, H2: 12.8 }), { edge: { kind: 'cornice' } }),
      draw('courtyard', () => K.courtyard(Q, { H: 16, t: 7, gate: 4 }), {
        ground: undefined,
        edge: { kind: 'coping' },
      }),
      draw('splitBox', (r) => K.splitBox(Q.x0, Q.z0, Q.x1, Q.z1, r, { H: 19.2 }), { edge: { kind: 'coping' } }),
      poly('chamferedCorner', (q) => K.chamferedCorner(q, 5, ['fr', 'fl'])),
      poly('roundedCorner', (q) => K.roundedCorner(q, 7, ['fr', 'fl'])),
    ];
  },
};

/** The example of the kit's header as a function (K, M, b, mb, lod, rng): its text is compiled, so what is shown is what the header says. */
async function example() {
  const src = await (await fetch('/core/buildkit.js')).text(),
    L = src.slice(src.indexOf('// EXAMPLE')).split('\n').slice(1),
    n = L.findIndex((l) => !l.startsWith('//   '));
  return new Function(
    'K',
    'M',
    'b',
    'mb',
    'lod',
    'rng',
    `const { ${Object.keys(K).join(', ')} } = K; {\n${L.slice(0, n)
      .map((l) => l.slice(2))
      .join('\n')}\n}`,
  );
}

/** Labels over the canvas, one per part, hidden when far away. */
function labels(app, list) {
  const root = document.createElement('div'),
    v = new app.THREE.Vector3();
  root.style.cssText = 'position:fixed;inset:0;pointer-events:none;overflow:hidden;font:600 11px system-ui;color:#fff';
  document.body.append(root);
  const L = list.map((e) => {
    const s = document.createElement('span');
    s.textContent = `${e.name}  ${e.tris}`;
    s.style.cssText =
      'position:absolute;white-space:nowrap;transform:translate(-50%,-50%);background:#34405acc;padding:1px 6px;border-radius:7px';
    root.append(s);
    return [s, e];
  });
  const tick = () => {
    const c = app.camera,
      w = app.renderer.domElement.clientWidth,
      h = app.renderer.domElement.clientHeight;
    for (const [s, e] of L) {
      v.set(e.x, 0.1, e.z + e.d / 2 + 0.2);
      const d = v.distanceTo(c.position);
      v.project(c);
      const on = e.mesh?.visible && d < 90 + e.w * 2 && Math.abs(v.x) < 1 && Math.abs(v.y) < 1 && v.z < 1 && v.z > -1;
      s.style.display = on ? '' : 'none';
      if (on) {
        s.style.left = `${((v.x + 1) / 2) * w}px`;
        s.style.top = `${((1 - v.y) / 2) * h}px`;
      }
    }
    requestAnimationFrame(tick);
  };
  tick();
}

export async function lab(app) {
  const ex = await example();
  SECTIONS.example = () =>
    [0, 1, 2, 3, 4, 5].map((i) => {
      const b = {
        w: 12 + (i % 3) * 5,
        d: 18 + (i % 2) * 5,
        floors: 3 + (i % 4),
        floorH: 3,
        drop: i % 2 ? 1.4 : 0.3,
        front: i % 2 ? -1.2 : 0,
        seed: i,
      };
      return free(
        `example ${i + 1}`,
        b.w,
        b.d,
        (mb, r, lod) => {
          mb.push().translate(0, b.drop - 0.05, 0);
          ex(K, M, b, mb, lod, r);
          mb.pop();
        },
        { bare: true, h: b.floors * 3 + 3 },
      );
    });
  const P = app.params,
    T = app.THREE,
    lod = +(P.get('lod') || 0),
    seed = +(P.get('seed') || 1),
    show = P.get('show')?.split(',') || Object.keys(SECTIONS),
    info = [],
    list = [],
    insts = new Map();
  let z = 0,
    right = 0,
    top = 4;
  const mesh = (m) => {
    const o = new T.Mesh(toGeometry(m), app.materials.city);
    o.layers.enable(1);
    return o;
  };
  for (const name of show) {
    const items = SECTIONS[name]?.() ?? [];
    info.push(`${name}: ${items.length} parts`);
    const wide = { massing: 150, example: 90 }[name] ?? 48;
    let row = [];
    const flush = () => {
      if (!row.length) return;
      const D = Math.max(...row.map((e) => e.d));
      let x = 0;
      for (const e of row) {
        e.x = x + e.w / 2;
        e.z = z - e.d / 2;
        const mb = new MeshBuilder(8192);
        mb.setSeed(hashN(seed, list.length) & 255);
        mb.io = {
          inst: (id, px, py, pz, yaw = 0, sc = 1) => {
            const q = mb.m;
            (insts.get(id) || insts.set(id, []).get(id)).push([
              q[0] * px + q[1] * py + q[2] * pz + q[3] + e.x,
              q[4] * px + q[5] * py + q[6] * pz + q[7],
              q[8] * px + q[9] * py + q[10] * pz + q[11] + e.z,
              yaw + Math.atan2(q[2], q[0]),
              sc,
            ]);
          },
        };
        e.build(mb, new Rng(hashN(seed, list.length, 7)), lod);
        const m = mb.finish();
        e.tris = m ? m.idx.length / 3 : 0;
        if (m) {
          e.mesh = mesh(m);
          e.mesh.position.set(e.x, 0, e.z);
          e.mesh.name = `kit:${e.name}`;
          app.scene.add(e.mesh);
        }
        list.push(e);
        top = Math.max(top, e.h);
        x += e.w + 1.2;
      }
      right = Math.max(right, x);
      z -= D + 3 + Math.max(...row.map((e) => e.h)) * 0.9;
      row = [];
    };
    let x = 0;
    for (const e of items) {
      if (x + e.w > wide && row.length) {
        flush();
        x = 0;
      }
      row.push(e);
      x += e.w + 1.2;
    }
    flush();
    z -= 2;
  }
  if (insts.size) {
    const { defs } = await loadProps();
    for (const [id, l] of insts) {
      const d = defs.get(id),
        f = d && buildProp(d, id, lod);
      if (!f) {
        info.push('no prop ' + id);
        continue;
      }
      const o = new T.InstancedMesh(toGeometry(f), app.materials.city, l.length),
        q = new T.Object3D(),
        c = new T.Color();
      l.forEach((p, i) => {
        q.position.set(p[0], p[1], p[2]);
        q.rotation.y = p[3];
        q.scale.setScalar(p[4]);
        q.updateMatrix();
        o.setMatrixAt(i, q.matrix);
        if (d.tint) o.setColorAt(i, c.set(d.tint[i % d.tint.length]));
      });
      o.layers.enable(1);
      app.scene.add(o);
    }
  }
  window.__kit = list.map(({ name, x, z: q, w, d, h, tris }) => ({
    name,
    x: +x.toFixed(1),
    z: +q.toFixed(1),
    w,
    d,
    h,
    tris,
  }));
  if (P.get('labels') !== '0') labels(app, list);
  return { center: [right / 2, Math.min(top * 0.3, 12), z / 2], radius: Math.max(right / 2, -z / 2) * 0.9, info };
}
