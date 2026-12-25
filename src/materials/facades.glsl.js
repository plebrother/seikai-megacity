// Surface patterns of the uber shader: every material id of core/matids.js. Contract:
//   struct Surf  see below.   void surface(inout Surf s, int id, vec2 uv, vec3 p, vec3 wn, vec3 V)   p = (p0, p1, seed) as 0..255
//   ids < 40: uv in metres.  ids >= 40: uv in (bay, floor) units, p0 = bay and p1 = floor height in dm, floor(uv) = window index.
//
// How it works: all materials run through the same short code and differ by two tables, FINISH (pieces, joints, noise, ribs) and
// FACADE (opening, glass, grille ...). Direct3D compiles shaders very slowly when functions are inlined often, therefore: change
// the look in the tables, do not add branches with their own copies of rect(), bars() or nz().
//
// No shimmer, true averages: shapes are rectangles and bars whose share of the pixel is integrated exactly (rect, bars); colours
// are added with these shares as weights. Below 2 pixels per period every share fades to its mean, and everything that differs
// from cell to cell (curtains, lights, laundry) fades to its expected value by cV. Never use step() on a coordinate and never a
// random number without cV. facades-lab.js measures the averages.
//
// Optional parameters: PAVING p0 = 0 slabs 0.6 m, 1 brick pavers, 2 plaza slabs, 3 setts.  EMISSIVE p0 = strength by day, p1 = flashing: 16 * period in half seconds + phase in sixteenths, half of the time on, 0 = steady.
//   SHUTTER, CONTAINER: the vertex colour is the colour of the metal; containers above the first floor get their own colours.
import { SIGN_SIZE, SIGN_KINDS } from '../../core/signatlas.js';
import { SCREEN_GLSL } from './signs-screens.js';
const lin = (h) => {
  const f = (v) => {
    v /= 255;
    return v * (v * (v * 0.305306011 + 0.682171111) + 0.012522878);
  };
  return [f(h >> 16), f((h >> 8) & 255), f(h & 255)];
};
const num = (v) => {
    const s = String(+(+v).toFixed(4));
    return /[.e]/.test(s) ? s : s + '.';
  },
  C = (h) => `vec3(${lin(parseInt(h, 16)).map(num)})`;

// ---- FINISH: 7 vec4 per row, row = material id (40.. = extra finishes for facades)
//  z [w,h] size of a piece in metres, j [x,y] joint as share of the piece, sh shift per row (0.5 = running bond, 0.62 = irregular)
//  dk darkness of the joints, vr tone variation from piece to piece, lj share of light mortar in the joints
//  n1..n3 [fx,fy,amplitude,hard edges 0..1] noise with fx, fy waves per metre, rib [period, crest, side light, scallop], refl, str diagonal streak, wp warp, g 1 = pattern lies in the world plane
const O4 = [0, 0, 0, 0],
  FIN = {
    1: { z: [1.8, 0.9], j: [0.009, 0.018], dk: 0.13, vr: 0.035, n1: [0.45, 0.45, 0.09, 0], n2: [1.9, 0.15, 0.06, 0] }, // CONCRETE
    2: { n1: [0.5, 0.5, 0.05, 0], n2: [1.9, 0.14, 0.05, 0] }, // PLASTER
    3: { z: [0.24, 0.09], j: [0.06, 0.16], sh: 0.5, dk: 1, lj: 0.62, vr: 0.3, n1: [0.4, 0.4, 0.12, 0] }, // BRICK
    4: { z: [0.2, 0.1], j: [0.06, 0.12], dk: 0.14, vr: 0.1, n1: [0.5, 0.5, 0.05, 0], refl: 0.05 }, // TILE_SMALL
    5: {
      z: [0.18, 2.7],
      j: [0.07, 0.005],
      sh: 0.38,
      dk: 0.32,
      vr: 0.24,
      n1: [21, 0.9, 0.18, 0],
      n2: [0.8, 0.5, 0.08, 0],
    }, // WOOD
    46: { z: [4, 0.2], j: [0.004, 0.14], sh: 0.62, dk: 0.16, vr: 0.05, n1: [0.5, 0.5, 0.05, 0] }, // house siding
    6: {
      z: [1.8, 2.4],
      j: [0.012, 0.015],
      dk: 0.12,
      vr: 0.04,
      n1: [0.7, 0.2, 0.12, 0],
      n2: [5, 0.3, 0.05, 0],
      rib: [0.2, 0.08, 0.13, 0],
    }, // CORRUGATED
    7: { z: [1.5, 1], j: [0.012, 0.018], dk: 0.22, vr: 0.07, refl: 0.1 }, // METAL_PANEL
    8: {
      z: [0.86, 0.43],
      j: [0.021, 0.042],
      sh: 0.5,
      dk: 0.22,
      vr: 0.16,
      n1: [2.1, 2.1, 0.12, 0],
      n2: [0.3, 0.3, 0.08, 0],
    }, // STONE
    9: {
      z: [0.3, 0.27],
      j: [0, 0.17],
      dk: 0.36,
      vr: 0.15,
      n1: [0.33, 0.33, 0.14, 0],
      rib: [0.3, 0.11, 0.17, 0.1],
      refl: 0.04,
    }, // ROOF_TILE
    10: { z: [0.33, 0.2], j: [0.035, 0.18], sh: 0.5, dk: 0.24, vr: 0.24, n1: [0.4, 0.4, 0.12, 0] }, // ROOF_SHINGLE
    11: { z: [1.9, 5.7], j: [0.022, 0.008], dk: 0.1, vr: 0.02, n1: [0.22, 0.22, 0.1, 0], n2: [0.6, 0.6, 0.07, 0.8] }, // ROOF_FLAT
    12: {
      z: [0.45, 3],
      j: [0.09, 0.008],
      dk: 0.2,
      vr: 0.08,
      n1: [0.5, 0.3, 0.06, 0],
      rib: [0.45, 0, 0.05, 0],
      refl: 0.09,
    }, // ROOF_METAL
    13: { refl: 0.46, str: 0.14 }, // GLASS
    14: {
      z: [7.3, 5.1],
      vr: 0.035,
      sh: 0.62,
      n1: [0.1, 0.1, 0.07, 0],
      n2: [0.55, 0.55, 0.06, 0],
      n3: [28, 28, 0.09, 0],
      g: 1,
    }, // ASPHALT
    15: {
      z: [0.6, 0.6],
      j: [0.022, 0.022],
      dk: 0.18,
      vr: 0.07,
      n1: [0.16, 0.16, 0.07, 0],
      n2: [0.7, 0.7, 0.05, 0],
      g: 1,
    }, // PAVING
    16: { n1: [0.035, 0.035, 0.26, 0], n2: [0.17, 0.17, 0.12, 0.8], n3: [2.6, 1.3, 0.2, 0.5], g: 1 }, // GRASS
    17: { n1: [0.12, 0.12, 0.18, 0], n2: [0.9, 0.9, 0.14, 0], n3: [6, 6, 0.12, 0], g: 1 }, // SOIL
    18: { n1: [0.35, 0.9, 0.12, 0], n2: [1.1, 2.6, 0.16, 0.8], refl: 0.38, g: 1 }, // WATER_STILL
    23: { n1: [1.1, 1.1, 0.3, 0.7], n2: [3.3, 3.3, 0.2, 0.7], n3: [0.21, 0.21, 0.1, 0], g: 2 }, // LEAVES
    24: { n1: [0.8, 0.8, 0.4, 0.3], n2: [4, 0.45, 0.3, 0] }, // RUST
    25: { z: [1.02, 1.7], j: [0.045, 0.028], dk: 1, lj: 0.9, vr: 0.14, rib: [0.17, 0.1, 0, 0], refl: 0.28, str: 0.07 }, // SOLAR
    28: {
      z: [0.98, 0.7],
      j: [0.06, 0.08],
      sh: 0.62,
      dk: 0.46,
      vr: 0.26,
      n1: [1.3, 1.3, 0.12, 0],
      n2: [0.3, 0.3, 0.12, 0],
      wp: 0.42,
    }, // TATAMI_STONE
    29: { n1: [0.4, 0.4, 0.1, 0], n2: [7, 7, 0.22, 0.5], n3: [23, 23, 0.24, 0.5], g: 1 }, // GRAVEL
    30: { n1: [0.11, 0.11, 0.1, 0], n2: [2.4, 0.4, 0.09, 0], n3: [0.6, 1.1, 0.06, 0], g: 1 }, // SAND
    31: { n1: [0.25, 0.25, 0.05, 0], n2: [1.3, 1.3, 0.04, 0], g: 1 }, // COURT
    33: { z: [1.2, 2.4], j: [0.055, 0.03], dk: 1, lj: 0.9, vr: 0.12, refl: 0.42, str: 0.12 }, // GLASS_ROOF
    34: {
      z: [1.8, 0.9],
      j: [0.009, 0.018],
      dk: 0.08,
      vr: 0.03,
      n1: [1.7, 0.13, 0.24, 0.6],
      n2: [6.1, 0.3, 0.12, 0],
      n3: [0.37, 0.37, 0.16, 0.7],
    }, // WALL_STAIN
    36: { z: [0.21, 0.105], j: [0.05, 0.09], sh: 0.5, dk: 0.18, vr: 0.2, n1: [0.16, 0.16, 0.07, 0], g: 1 }, // PAVING p0 = 1
    37: { z: [1.2, 1.2], j: [0.014, 0.014], dk: 0.2, vr: 0.1, n1: [0.16, 0.16, 0.07, 0], g: 1 }, // PAVING p0 = 2
    38: { z: [0.12, 0.12], j: [0.13, 0.13], sh: 0.5, dk: 0.24, vr: 0.24, n1: [0.16, 0.16, 0.08, 0], g: 1 }, // PAVING p0 = 3
    40: { z: [1.5, 1.6], j: [0.015, 0.015], dk: 0.13, vr: 0.03, n1: [1.9, 0.15, 0.06, 0] }, // large wall panels
    41: { z: [0.12, 0.12], j: [0.1, 0.1], dk: 0.13, vr: 0.1, n1: [2.1, 0.16, 0.2, 0], n2: [0.5, 0.5, 0.12, 0] }, // old mosaic tiles
    42: { z: [3, 0.26], j: [0, 0.46], dk: 0.6, vr: 0.02 }, // louvre blades
    43: { z: [9, 0.1], j: [0, 0.3], dk: 0.32, n1: [1.3, 0.3, 0.08, 0] }, // roller shutter
    44: { z: [6, 6], n1: [0.9, 0.9, 0.1, 0], rib: [0.28, 0.1, 0.13, 0] }, // container steel
    45: { z: [1.8, 6], j: [0.02, 0.01], dk: 0.1, n1: [3.1, 0.35, 0.2, 0], n2: [0.4, 0.4, 0.1, 0] }, // mesh sheet
  };
const NF = 47,
  finRows = [];
for (let i = 0; i < NF; i++) {
  const f = FIN[i] || {},
    z = f.z || [4, 4],
    j = f.j || [0, 0];
  finRows.push(
    z[0],
    z[1],
    j[0],
    j[1],
    f.sh || 0,
    f.dk || 0,
    f.vr || 0,
    f.lj || 0,
    ...(f.n1 || O4),
    ...(f.n2 || O4),
    ...(f.n3 || O4),
    ...(f.rib || O4),
    f.refl || 0,
    f.str || 0,
    f.wp || 0,
    f.g || 0,
  );
}

// ---- FACADE: 12 vec4 per id from 40 on. W, H = bay and floor height in metres
//  w [share of W, + variation by building, minus m, max m] width of the opening; y [f0,a0,f1,a1]: from H*f0+a0 to H*f1+a1
//  d depth of the inner plane, gi [side share of w, side m, bottom m] and gt [share of H, m] inset of the glass, ft frame around it
//  p [pane width m, rows, bar m], R reflection, cu share of windows with curtains, bl with blinds, office 1 = lights by floor, sill 0 | 1 | 2 (all along)
//  gr [y0 above O.y, height (0 = to the top), bar period x, share x, period y, share y, depth, share of buildings that have it] grille, rail, fins; gc its colour (null = wall)
//  gl glass colour, tint share of the vertex colour in it, kind 0 window, 1 deep (balcony, deck), 2 metal in a frame, 3 curtain wall
//  fin [finish a, finish b, share of a], fr frame colour (null = by building), obj [kind, share]: 1 air conditioner, 2 shutter box, 3 steel door, 4 shop door; row = share with laundry / cars
const D = {
  w: [0.42, 0.16, 0, 2.4],
  y: [0.3, 0, 0.79, 0],
  d: 0.17,
  gi: [0, 0.05, 0.05],
  gt: [0, 0.05],
  ft: 0,
  p: [0.95, 1, 0.045],
  R: 0.3,
  cu: 0.6,
  bl: 0,
  office: 0,
  sill: 1,
  gr: [0, 0, 0, 0, 0, 0, 0, 0],
  gc: 'f2f3f1',
  gl: '6fa3cc',
  tint: 0,
  kind: 0,
  fin: [4, 2, 0.4],
  fr: null,
  obj: [0, 0],
  row: 0,
};
const FAC = {
  40: { obj: [1, 0.14] },
  41: {
    w: [0.56, 0.06, 0, 1.85],
    y: [0.31, 0, 0.76, 0],
    d: 0.1,
    cu: 0.78,
    gr: [-0.05, 0.47, 0.13, 0.24, 0.42, 0.1, 0.05, 0.6],
    fin: [2, 46, 0.55],
    obj: [2, 0.7],
  },
  42: {
    w: [1, 0, 0, 99],
    y: [0.33, 0, 0.81, 0],
    d: 0.12,
    gi: [0, 0, 0.05],
    p: [1.45, 1, 0.06],
    R: 0.4,
    cu: 0,
    bl: 0.55,
    office: 1,
    sill: 2,
    gl: '64a0d0',
    fin: [40, 7, 0.6],
  },
  43: {
    w: [1, 0, 0, 99],
    y: [0.24, 0, 1, 0],
    d: 0.05,
    gi: [0, 0.03, 0.05],
    p: [1.5, 1, 0.07],
    R: 0.54,
    cu: 0,
    bl: 0.3,
    office: 1,
    sill: 0,
    gl: '5599d2',
    tint: 0.36,
    kind: 3,
  },
  44: {
    w: [1, 0, 0, 99],
    y: [0.2, 0, 1, 0],
    d: 0.05,
    gi: [0, 0, 0.04],
    p: [3, 1, 0.05],
    R: 0.52,
    cu: 0,
    bl: 0.3,
    office: 1,
    sill: 0,
    gl: '5f9fd0',
    tint: 0.4,
    kind: 3,
    gr: [-9, 0, 1, 0.1, 0, 0, 0.42, 1],
    gc: null,
  },
  45: {
    w: [1, 0, 0, 99],
    y: [0.16, 0, 1, 0],
    d: 0.05,
    gi: [0, 0.02, 0.04],
    p: [1.5, 1, 0.045],
    R: 0.54,
    cu: 0,
    bl: 0.25,
    office: 1,
    sill: 0,
    gl: '66a5d4',
    tint: 0.4,
    kind: 3,
  },
  46: {
    w: [1, 0, 0, 99],
    y: [0.09, 0, 1, 0],
    d: 0.04,
    gi: [0, 0.015, 0.03],
    p: [1.9, 1, 0.035],
    R: 0.62,
    cu: 0,
    bl: 0.2,
    office: 1,
    sill: 0,
    gl: '3f80c6',
    tint: 0.22,
    kind: 3,
  },
  47: {
    w: [1, 0, 0.07, 99],
    y: [0, 0.18, 1, 0],
    d: 1.25,
    gi: [0.13, 0, 0.02],
    gt: [0.24, 0],
    ft: 0.06,
    p: [1.1, 1, 0.06],
    cu: 0.72,
    sill: 0,
    gr: [0, 0.94, 0.13, 0.3, 0, 0, 0.03, 0.42],
    gl: '5f94c0',
    kind: 1,
    row: 0.34,
  },
  48: {
    w: [1, 0, 0.07, 99],
    y: [0, 0.28, 1, 0],
    d: 1.35,
    gi: [0.04, 0, 0.02],
    gt: [0.13, 0],
    ft: 0.05,
    p: [1.3, 1, 0.05],
    R: 0.34,
    sill: 0,
    gr: [0, 1, 1.35, 0.03, 0, 0, 0.03, 1],
    gc: 'eef1f3',
    gl: '5f94c0',
    kind: 1,
    fin: [2, 40, 0.6],
  },
  49: {
    w: [1, 0, 0.14, 99],
    y: [0, 1.12, 1, -0.26],
    d: 1.35,
    gi: [0, 1.75, 0.28],
    gt: [1, -2.4],
    ft: 0.05,
    p: [0.9, 1, 0.05],
    R: 0.2,
    cu: 0.4,
    sill: 0,
    gl: 'a9c0cc',
    kind: 1,
    fin: [40, 1, 0.5],
    fr: 'dfe3e4',
    obj: [3, 1],
  },
  50: {
    w: [1, 0, 0.26, 99],
    y: [0, 0.4, 1, -0.82],
    d: 0.12,
    gi: [0, 0.06, 0.05],
    gt: [0, 0.07],
    p: [1.5, 1, 0.06],
    R: 0.13,
    cu: 0,
    sill: 0,
    fin: [4, 2, 0.5],
    obj: [4, 1],
  },
  51: { w: [1, 0, 0.24, 99], y: [0, 0.05, 1, -0.55], d: 0.1, R: 0, cu: 0, sill: 0, kind: 2, fin: [43, 43, 1] },
  52: {
    w: [1, 0, 0.2, 99],
    y: [0.1, 0, 0.8, 0],
    d: 0.12,
    p: [0.9, 1, 0.05],
    R: 0,
    cu: 0,
    sill: 0,
    gr: [0, 0, 0.2, 0.4, 0.9, 0.06, 0.05, 1],
    gc: '936e4c',
    gl: 'e2d0ac',
    fin: [5, 2, 0.7],
    fr: '8f6a4a',
  },
  53: { w: [0.46, 0, 0, 1.7], y: [0.24, 0, 0.86, 0], d: 0.26, p: [0.7, 3, 0.05], cu: 0.5, fin: [8, 2, 0.6] },
  54: {
    w: [0.8, 0, 0, 2.9],
    y: [0.32, 0, 0.83, 0],
    d: 0.12,
    p: [0.62, 2, 0.045],
    cu: 0.62,
    gr: [-0.12, 0, 0.17, 0.13, 0.34, 0.07, 0.3, 0.46],
    gc: 'c9d5da',
    fin: [41, 34, 0.6],
    obj: [1, 0.42],
    row: 0.24,
  },
  55: {
    w: [0.86, 0, 0, 99],
    y: [0.44, 0, 0.88, 0],
    d: 0.1,
    p: [0.62, 3, 0.05],
    R: 0.24,
    cu: 0,
    gl: '7fb0c4',
    fin: [6, 3, 0.6],
    fr: '6f8a88',
  },
  56: { w: [1, 0, 0.16, 99], y: [0, 0.1, 1, -0.02], d: 0.06, R: 0, cu: 0, sill: 0, kind: 2, fin: [42, 42, 1] },
  57: {
    w: [1, 0, 0.1, 99],
    y: [0, 0.12, 1, -0.38],
    d: 0.1,
    gi: [0, 0.03, 0.05],
    gt: [0, 0.06],
    p: [1.9, 1, 0.06],
    R: 0.15,
    cu: 0,
    sill: 0,
    fin: [7, 8, 0.5],
    fr: 'dfe5ea',
  },
  58: {
    w: [1, 0, 0.5, 99],
    y: [0.29, 0, 0.85, 0],
    d: 0.18,
    p: [1.15, 1, 0.06],
    cu: 0.46,
    office: 1,
    sill: 2,
    gr: [0, 0.42, 0, 0, 0.2, 0.18, 0.04, 1],
    fin: [1, 2, 0.4],
    fr: 'd5dbe0',
  },
  59: {
    w: [0.6, 0.06, 0, 2.6],
    y: [0.2, 0, 0.82, 0],
    d: 0.14,
    p: [1.6, 1, 0.05],
    R: 0.34,
    cu: 0.86,
    fin: [40, 4, 0.5],
  },
  60: {
    w: [0.6, 0, 0, 99],
    y: [0.28, 0, 0.82, 0],
    d: 0.02,
    p: [9, 1, 0],
    R: 0,
    cu: 0,
    sill: 0,
    gr: [-9, 0, 1.8, 0.035, 1.6, 0.035, 0.05, 1],
    gc: 'e8ecee',
    gl: '9fb3c4',
    tint: 0.6,
    fr: '9fb3c4',
    fin: [45, 45, 1],
  },
  61: { w: [1, 0, 0.2, 99], y: [0, 0.14, 1, -0.12], d: 0.04, R: 0, cu: 0, sill: 0, kind: 2, fin: [44, 44, 1] },
  62: {
    w: [1, 0, 0, 99],
    y: [0, 1.05, 1, -0.42],
    d: 3.2,
    gi: [0, 0, 0],
    gt: [0, 0],
    p: [99, 1, 0],
    R: 0,
    cu: 0,
    sill: 0,
    gl: '98a0a8',
    kind: 1,
    fin: [1, 40, 0.5],
    fr: '98a0a8',
    row: 0.8,
  },
  63: {
    y: [0.29, 0, 0.79, 0],
    d: 0.2,
    p: [0.7, 2, 0.045],
    R: 0.08,
    cu: 0,
    bl: 0.5,
    gl: '4c607c',
    fin: [34, 34, 1],
    fr: '8f8a80',
  },
  64: { w: [0.3, 0, 0, 0.95], y: [0.46, 0, 0.79, 0], d: 0.1, R: 0.18, cu: 0.35, gl: '9fc0d2', fin: [2, 4, 0.7] },
  65: {
    w: [1, 0, 0.68, 99],
    y: [0.32, 0, 0.82, 0],
    d: 0.2,
    p: [1.1, 1, 0.06],
    cu: 0.3,
    bl: 0.35,
    office: 1,
    sill: 2,
    fin: [3, 3, 1],
  },
  66: {
    w: [1, 0, 0, 99],
    y: [0.3, 0, 1, 0],
    d: 0.08,
    gi: [0, 0, 0.05],
    p: [1.7, 1, 0],
    R: 0.4,
    cu: 0,
    bl: 0.4,
    office: 1,
    sill: 0,
    gl: '86b4d2',
    tint: 0.15,
    gr: [-9, 0, 2, 0.13, 0, 0, 0.24, 1],
    gc: null,
    fin: [40, 7, 0.7],
  },
  67: {
    w: [0.84, 0, 0, 99],
    y: [0.15, 0, 0.87, 0],
    d: 0.24,
    p: [0.7, 4, 0.05],
    R: 0.34,
    cu: 0.18,
    sill: 1,
    fin: [3, 40, 0.65],
    fr: '55687c',
  },
};
const col = (h) => (h ? lin(parseInt(h, 16)) : [-1, 0, 0]),
  facRows = [];
for (let i = 40; i < 68; i++) {
  const f = { ...D, ...FAC[i] },
    g = f.gr;
  facRows.push(
    ...f.w,
    ...f.y,
    f.d,
    ...f.gi,
    ...f.gt,
    f.p[0],
    f.p[1],
    f.R,
    f.cu,
    f.bl,
    f.p[2],
    g[0],
    g[1],
    g[2],
    g[3],
    g[4],
    g[5],
    g[6],
    g[7],
    ...col(f.gl),
    f.tint,
    ...col(f.gc),
    f.kind,
    ...f.fin,
    f.sill,
    ...col(f.fr),
    f.ft,
    f.office,
    f.obj[0],
    f.obj[1],
    f.row,
  );
}
/** Both tables as one float texture of 12 x 96 texels: finishes in rows 0.., facades in rows 64... city.js uploads it as uMatTab. */
export const TABLE = { w: 12, h: 96, data: new Float32Array(12 * 96 * 4) };
for (let i = 0; i < NF; i++) TABLE.data.set(finRows.slice(i * 28, i * 28 + 28), i * 48);
TABLE.data.set(facRows, 64 * 48);
const HB = SIGN_KINDS.h;

export const FACADES = /* glsl */ `
struct Surf{
  vec3 alb;    // linear albedo, already without the share that mirrors the sky
  vec3 emi;    // emission
  float refl;  // weight of the mirrored sky, added on top
  float line;  // outline id
  vec3 rn;     // normal used by the mirror
  vec3 sh;     // the part of alb that lies in painted shadow (never gets darker than real shade)
  float a;     // coverage of mesh and lattice
};
uniform sampler2D uScreens; vec2 scGX,scGY; vec3 scPX,scPY; // derivatives for the video walls, taken outside of all branches
uniform sampler2D uMatTab; // the tables FINISH (rows 0..) and FACADE (rows 64..), one texel per vec4
#define FT(k,i) texelFetch(uMatTab,ivec2(i,k),0)
#define WT(k,i) texelFetch(uMatTab,ivec2(i,k+24),0)
float sat(float x){ return clamp(x,0.,1.); }
vec4 h42(vec2 p){ vec4 q=fract(p.xyxy*vec4(.1031,.1030,.0973,.1099)); q+=dot(q,q.wzxy+33.33); return fract((q.xxyz+q.yzzw)*q.zywx); }
vec3 dye(float h){ return vec3(.54,.40,.35)+vec3(.36,.26,.30)*cos(6.2832*(h+vec3(0.,.25,.55))); } // orange, plum, blue, fresh green
// share of a pixel (width w) covered by bars [a,b] of every unit period; b-a below 2 pixels per period
float bars(float x,float w,float a,float b){
  x=fract(x); float f=max(w*1.25,1e-4); vec2 e=x+vec2(.5,-.5)*f,n=floor(e),v=n*(b-a)+clamp(e-n-a,0.,b-a);
  return mix((v.x-v.y)/f,b-a,smoothstep(.15,.31,w)); } // gone at 3.2 pixels: finer stripes crawl when the camera glides
float edge(float d,float w){ return sat(d/max(w,1e-5)+.5); }
// one noise layer of a finish, 0 on average; its waves fade below 3 pixels
float layer(vec2 q,vec4 n,float w){ float v=vnoise(q*n.xy),k=1.-smoothstep(.2,.6,w*max(n.x,n.y)); return (mix(v,smoothstep(.40,.60,v),n.w)-.5)*n.z*k; }
// ---- facade cell: rect() = share of the pixel inside a rectangle (x0,y0,x1,y1 in metres) that repeats in every cell
vec2 cB,cI,cK; vec4 cT,cN; float cV;
float rect(vec4 r){ vec4 a=r.xxyy,d=max(r.zzww-a,0.),v=cN*d+clamp(cT-a,vec4(0.),d); vec2 c=mix(vec2(v.x-v.y,v.z-v.w)*cI,d.xz/cB,cK); return c.x*c.y; }

// What windows mirror: sky gradient, soft-edged cloud shapes (they also drift with the place on the wall, 50 to 150 m large, so
// a flat tower shows whole clouds from afar) on a sky that is bluer than the real horizon, a broad glow around the sun; the city below is darker
vec3 mirror(vec3 r){
  float up=r.y; r.y=abs(r.y); vec3 k=skyColor(vec3(r.x,min(r.y*.8+.22,1.),r.z)); vec2 a=r.xz/(r.y+.32)+vec2(vWP.x+vWP.z*.35,vWP.y*1.3-vWP.z*.8)*.0045; float n=vnoise(a*1.5+7.)*.66+vnoise(a*4.3)*.34;
  k=mix(k,uSkyLow*1.05,smoothstep(.48,.56,n)*(.35+.4*smoothstep(0.,.2,r.y)));
  k+=uHazeSun*pow(max(dot(vec3(r.x,up,r.z),uSunDir),0.),40.)*.45*(1.-uNight);
  return k*mix(vec3(.80,.86,.95),vec3(1.),smoothstep(-.30,.04,up)); }

// The room of a shop: ray against back wall, side walls, floor and ceiling, a display behind the glass. The kind of shop sets what
// is on the walls: 0 shelves with goods, 1 a few pictures (cafes), 2 clothes on rails.
// m = point on the glass, T = drift per metre of depth, W = room width, ce = ceiling, px = pixel size, k = random numbers of the shop
// big = 1: tall glass of a department store, or of an entrance hall with plants when hall = 1
vec3 room(vec2 m,vec2 T,float W,float ce,float px,vec4 k,float big,float hall){
  float slab=0.; if(hall<.5&&ce>5.4){ ce*=.5; slab=edge(.16-abs(m.y-ce),px); if(m.y>ce){ m.y-=ce; k=k.wxyz; } } // tall glass shows two floors
  float Dp=2.6+1.6*k.y+1.6*big,tc=(T.y>0.?ce-m.y:m.y)/max(abs(T.y),1e-3),tx=(T.x>0.?W-m.x:m.x)/max(abs(T.x),1e-3),z=min(Dp,min(max(tc,0.),tx)); vec2 h=m+T*z;
  bool wall=z>=Dp||tx<=tc,side=wall&&z<Dp; float kd=hall>.5?1.:floor(k.w*2.99); vec3 paint=mix(${C('f2dcb4')},dye(k.x+.08),.35);
  vec3 r=wall?paint*(side?.66:.82):T.y>0.?vec3(.60,.57,.52):mix(vec3(.40,.25,.13),paint*.45,.25);
  // rectangles: goods on shelves or lamps on the ceiling, and in a nearer plane tables or dressed figures
  vec4 q=hall>.5?vec4(2.6,2.3,ce-.7,.18):kd<.5?vec4(.24,.44,2.62,.45):kd<1.5?vec4(1.5,1.2,2.4,0.):vec4(.13,1.15,2.7,.45); vec2 cs=wall?q.xy:vec2(1.6,1.2),u=vec2(side?z:h.x,wall?h.y-.42:z)/cs; float ew=px*(1.+z*.35); vec2 e1=ew/(side?vec2(clamp(abs(T.x),.12,1.),1.):vec2(1.,wall?1.:clamp(abs(T.y),.04,1.)))/cs; float fd=1.-smoothstep(.16,.36,max(e1.x,e1.y)); vec4 g=h42(floor(u)+k.zw*50.),gg=h42(vec2(floor(u.x*.22),floor(u.y))+k.wz*50.); vec2 f=abs(fract(u)-.5);
  float base=wall?edge(.42-h.y,ew):0.,zone=wall?(1.-base)*edge(q.z-h.y,ew):0.,it=edge((wall?.43:.28)-f.x,e1.x)*edge((wall?.26+.16*g.x:.10)-f.y,e1.y)*fd+(wall?0.:.11*(1.-fd));
  vec3 gc=mix(vec3(.85),dye(gg.z+g.y*.12),.82)*(.55+.55*g.z); r*=1.-zone*q.w; r=mix(r,gc,it*zone*step(q.w>.4?.10:.45,g.w)); if(!wall&&T.y>0.) r=mix(r,vec3(1.45,1.36,1.15),it); r=mix(r,vec3(.30,.20,.12),base);
  r*=1.06-.06*z; vec2 e=m+T*.55; float x=e.x/mix(1.25,1.0+1.6*hall,big)+k.z,c=abs(fract(x)-.5)*mix(1.,1.+1.6*hall,big); g=h42(vec2(floor(x),k.w*77.)); bool pot=e.y<.60; gc=hall>.5?pot?vec3(.80,.72,.62):vec3(.15,.38,.11)*(e.y-fract(x)>.68?1.45:1.):mix(vec3(.82),dye(g.x),.75); float on=step(.3+.2*big,g.w);
  float bw=mix(.40,hall>.5?pot?.17:.40*sqrt(max(0.,1.-(e.y-1.12)*(e.y-1.12)*3.7)):.15-.055*smoothstep(1.36,1.12,e.y)+.07*smoothstep(1.05,.5,e.y),big),y0=mix(.80,.42-.30*hall,big),y1=mix(1.0+.25*g.y,1.50+.14*hall,big); on*=edge(bw-c,px);
  r=mix(r,vec3(.46,.29,.16),on*edge(y0-e.y,px)*(1.-big)); r=mix(r,gc,on*edge(e.y-y0,px)*edge(y1-e.y,px));
  r=mix(r,vec3(.78,.62,.52),step(.3+.2*big,g.w)*big*(1.-hall)*edge(.10-length(vec2(c,(e.y-1.66)*.8)),px)); return mix(r,vec3(.86,.84,.78),slab); }

void facade(inout Surf s,int id,vec2 uv,vec2 fw,vec2 B,float sd,vec4 hb,vec3 fc,vec3 wn,vec3 V,vec2 gX,vec2 gY){
  vec4 P0=WT(id,0),P1=WT(id,1),P2=WT(id,2),P3=WT(id,3),P4=WT(id,4),P5=WT(id,5),P6=WT(id,6),P7=WT(id,7),P8=WT(id,8),P9=WT(id,9),PA=WT(id,10),PB=WT(id,11);
  int kind=int(P8.w+.5); bool deep=kind==1,curt=kind==3,shop=id==50||id==57; float W=B.x,H=B.y;
  { vec2 q=fract(uv),w=max(fw*1.25,1e-4); vec4 e=vec4(q.xx,q.yy)+vec4(.5,-.5,.5,-.5)*w.xxyy; cB=B; cN=floor(e); cT=(e-cN)*B.xxyy; cI=1./(w*B); cK=smoothstep(.28,.5,fw); cV=1.-smoothstep(.2,.42,max(fw.x,fw.y)); }
  vec2 ci=floor(uv),m=fract(uv)*B,px=fw*B; float pm=max(px.x,px.y); vec4 h=h42(ci+vec2(sd*3.+1.,sd*7.+float(id)));
  // tangent frame: t along the wall, b up; T, S = drift of view ray and sun ray per metre of depth
  vec3 t=normalize(vec3(wn.z,1e-5,-wn.x)),b=cross(wn,t); float nl=dot(uSunDir,wn),sl=smoothstep(0.,.12,nl),nt=smoothstep(.05,.7,uNight);
  vec2 T=clamp(vec2(dot(V,t),dot(V,b))/max(-dot(V,wn),.14),-3.,3.),S=clamp(vec2(dot(uSunDir,t),dot(uSunDir,b))/max(nl,.2),-2.2,2.2);
  float lx=T.x*S.x<0.?mix(.74,1.03,sl):.72; // tone of the flank of a jamb or fin that we see
  vec3 base=s.alb,fr=PA.x>=0.?PA.rgb:hb.w<.42?${C('f4f4f0')}:hb.w<.68?${C('c3ccd4')}:hb.w<.85?${C('7d6e60')}:${C('55657e')};

  // ---- the opening O in perspective: I = inner plane, L = its sunny part, G = glass, F = frame around the glass
  float w0=min(W*(P0.x+P0.y*hb.x)-P0.z,P0.w); vec4 O=vec4(P0.x>.95?W-w0-(deep?0.:P0.z*.5):(W-w0)*.5,H*P1.x+P1.y,0.,H*P1.z+P1.w); O.z=min(O.x+w0,W); if(P0.x>.95&&!deep) O.xz=vec2(P0.z*.5,W-P0.z*.5);
  if(id==43||id==42) O.y+=H*(hb.x-.5)*.10; bool rail=hb.x<P6.w; if(id==47&&!rail) O.y=hb.x<.75?1.04:1.16;
  float D=P2.x; vec4 Ob=O+vec4(P2.y*w0+P2.z,P2.w,-P2.y*w0-P2.z,-H*P3.x-P3.y); if(id==49) Ob.z=O.z-.4;
  vec2 q=T*D; vec4 I=vec4(max(O.xy,O.xy-q),min(O.zw,O.zw-q)),L=vec4(max(I.xy,O.xy-q-S*D),min(I.zw,O.zw-q-S*D)),G=vec4(max(O.xy,Ob.xy-q),min(O.zw,Ob.zw-q)),F=PA.w>0.?vec4(max(I.xy,G.xy-PA.w),min(I.zw,G.zw+PA.w)):I;
  float cO=rect(O),cY=rect(vec4(O.x,I.y,O.z,I.w)),cI=rect(I),cL=rect(L),cF=rect(F),cG=rect(G),pres=1.,ring=0.;
  if(id==64) pres=mix(.68,step(h.w,.68),cV); if(kind==2){ cG=0.; cF=0.; }
  if(id==53){ float r=w0*.5,d=length(vec2(m.x-W*.5,max(m.y-O.w+r,0.)))-r; pres=mix(1.-.2146*r/(O.w-O.y),edge(-d,pm),cV); ring=mix(.07,(edge(.14-d,pm)-edge(-d,pm))*step(O.y,m.y),cV); }
  cO*=pres; cY*=pres; cI*=pres; cL*=pres; cF*=pres; cG*=pres;

  // ---- wall, inner plane
  vec3 gl=mix(P7.rgb,base,P7.w),wall=fc,inn=deep?base*.97:fr; float Rs=0.;
  if(curt&&id!=66){ Rs=hb.y<.5?.42:.16; wall=(hb.y<.5?gl*.82:mix(gl,${C('eef3f7')},.45))*(1.-Rs); fr=mix(base,${C('f4f7fa')},.62); inn=fr; }
  if(id==62){ inn=P7.rgb; }
  if(kind==2){ wall=base*(id==61?.80:1.02); inn=fc; if(id==51){ wall=mix(base,vec3(.80),.5); inn*=1.+.09*cV*cos(6.2832*(h.y+vec3(0.,.10,.26))); } }
  float solid=deep&&!(rail&&id!=62)?1.:0.,ytop=O.y; // parapets, painted in another colour in some buildings
  if(deep&&id!=62&&hb.y>.55) wall=mix(wall,mix(wall,hb.y<.8?${C('b9d3e4')}:${C('d9a98a')},.55),(rect(vec4(0.,.20,W,ytop)))*solid/max(1.-cO,.05));
  float sill=P9.w>1.5?9.:.07,ln=deep?1.:P9.w>.5?1.:0.,y1=deep?ytop+.08:O.y; vec4 sr=vec4(max(O.x-sill,0.),y1-.08,min(O.z+sill,W),y1); // sill or coping with its shadow
  if(deep) sr.xz=vec2(0.,W); wall+=ln*rect(sr)*pres*(mix(base,vec3(.93),.45)-base); wall*=1.-ln*.22*pres*rect(vec4(sr.x,sr.y-.05-.06*sl,sr.z,sr.y));
  if(!curt) wall*=1.-.10*rect(vec4(0.,0.,W,.025))-(hb.z>.62&&kind==0&&!shop&&id!=60?.16*rect(vec4(0.,H-.20,W,H-.14)):0.);
  wall+=ring*(mix(base,vec3(.95),.55)-base);
  vec3 rv=mix(base,vec3(.80),deep?0.:.2),ry=rv*(q.y>0.?(deep?.88:.68):1.02),rx=rv*(deep?1.:lx);

  // ---- behind the glass
  vec2 gs=max(Ob.zw-Ob.xy,.05),g=(m+q-Ob.xy)/gs,gw=px/gs,N=vec2(max(1.,floor(gs.x/(P3.z*(curt?.75+.6*hb.z:1.))+.5)),P3.w+(id==40||id==65?step(.7,hb.z):0.)); vec2 gf=g; g=mix(clamp(g,0.,1.),vec2(.5),cK);
  float pc=P4.y,pb=P4.z,on=step(h.x,pc),a1=.10+.40*h.y,a2=.10+.40*fract(h.y*7.3),op=step(.93,fract(h.z*13.))*step(.3,pc)*edge(g.x-.52,gw.x)*edge(.96-g.x,gw.x)*cV;
  float cu=mix(.6*pc,on*min(edge(a1-g.x,gw.x)+edge(g.x-1.+a2,gw.x),1.),cV),bl=mix(pb*(id==63?1.:.5),step(h.w,pb)*edge(g.y-1.+(id==63?1.1:h.z),gw.y),cV);
  float pl=mix(.012*step(.5,pc),step(.92,h.w)*step(.5,pc)*edge(.17+.07*sin(g.x*19.+h.y*40.)+.05*sin(g.x*43.)-g.y,gw.y),cV);
  vec3 cu3=.70+.16*cos(6.2832*(h.y+vec3(0.,.08,.2))); cu3=mix(cu3,vec3(.72,.74,.76),pb*cV*step(pc,.01)); if(id==59) cu3=mix(cu3,${C('efe2c8')},.6); if(id==63) cu3=mix(${C('b8946a')},${C('a8937c')},h.y);
  cu3*=1.-.09*cV*(pb>.4?1.-smoothstep(.02,.05,px.y):1.-smoothstep(.015,.05,px.x))*(1.+sin(pb>.4?m.y*(id==63?30.:62.):m.x*41.)); // folds, slats, planks
  float cv=(1.-(1.-cu)*(1.-bl))*(curt?.55:1.),sx=(m.x+m.y*.55)/2.1+h.y,sw=(px.x+px.y*.55)/2.1; vec2 pn=floor(gf*N); vec4 hp=h42(pn+ci*7.+sd);
  float pv=cV*(1.-smoothstep(.22,.45,max(gw.x*N.x,gw.y*N.y))),dg=P4.x<.01?0.:(bars(sx,sw,0.,.19)+bars(sx,sw,.25,.32)-.26)*mix(1.,.3+1.4*hp.y,pv); vec3 gg=gl*(.86+.28*g.y)*(1.+(hp.x-.5)*(id==55||id==67?.36:curt?.24:.18)*pv)+dg*.12*vec3(.85,.95,1.);
  if(id==63) op=max(op,step(.45,hp.w)*pv); gg=mix(gg,vec3(.10,.14,.22),op*.8); vec3 ic=mix(mix(gg,cu3*.92,cv),${C('6fae66')},pl); float R=P4.x*(1.-.65*cv)*(1.-pl)*(1.-op);
  vec4 k=h42(ci+vec2(sd+13.,sd*3.+5.)); vec3 accent=mix(vec3(.558,.46,.425),mix(vec3(.60),dye(k.x),.70),cV),glow=vec3(0.); // k, accent = a shop and its colour
  if(shop){ glow=vec3(.36,.28,.205); if(cV>0.) glow=mix(glow,room(m,T,id==57?W*3.:W,O.w+.1,pm,k,id==57?1.:0.,id==57?step(.45,hb.w):0.),cV); ic=glow*.62+dg*.03; R*=1.+.6*dg; }
  vec2 mn=P4.w*(curt?.6+1.5*hb.w*hb.w:1.)*N/gs; float mu=1.-(1.-bars(gf.x*N.x+mn.x*.5,gw.x*N.x,0.,min(mn.x,.5)))*(1.-(N.y>1.5?bars(gf.y*N.y+mn.y*.5,gw.y*N.y,0.,min(mn.y,.5)):0.)); if(id==63) mu*=1.-bl;
  vec3 gx=mix(ic*(1.-R),fr,mu); R*=1.-mu;

  // light at home comes on window by window, in offices and schools floor by floor
  float fl=h21(vec2(ci.y*1.7+3.,sd*3.+.5)),lh=fract(h.z*7.7+h.x),lu=fract(hb.x*7.3+hb.w*3.1),lb=min(uWindowLit*(.45+1.1*lu),.94),lm=lb,lc=0.,lw=fract(lh*31.); // lb = lit share of this building
  if(nt>0.&&cV<1.){ // far away: soft clusters of lit rooms, always several pixels wide, and houses that differ more, as in src/systems/farcity.js
    float l=max(0.,log2(max(fw.x,fw.y)*3.6)),k=exp2(-floor(l)); vec2 q=(uv+sd*5.)*k*vec2(PB.x>.5?.45:1.,1.); lc=mix(vnoise(q),vnoise(q*.5+3.),fract(l))-.5; lm=min(lm*(.35+2.*lu*lu*lu)*(.35+1.7*smoothstep(-.2,.2,lc)),1.6); }
  vec3 lt=mix(vec3(1.,.60,.24),vec3(.98,.88,.70),mix(.33+.5*lc,lw*lw,cV))*mix(.85,.65+.4*fract(lh*77.),cV);
  float li=mix(lm,step(1.-lb,lh),cV);
  if(PB.x>.5){ li=mix(.06+.62*lm,fl<lb?step(.12,lh):step(.90,lh),cV); lt=mix(vec3(1.,.76,.44),vec3(.74,.88,1.),.62*hb.y*hb.y*hb.y+.38*mix(.35+lc,fract(fl*17.),cV))*.88; }
  if(id==52) li=li*.9+.1; if(id==62||id==63||id==60) li=0.; li*=nt; gx*=1.-.6*min(li,1.); R*=1.-.8*min(li,1.);

  // ---- put together: every share is exact, so the sum has the right average
  vec3 ip=inn*(cI-cF)+fr*(cF-cG)+gx*cG,ins=ry*(cO-cY)+rx*(cY-cI)+ip,un=ins/max(cO,.01),c=wall*(1.-cO)+ins; s.refl=cG*R+(1.-cO)*Rs; s.rn=normalize(wn+(t*(hp.y-.5)+b*(hp.z-.5))*(curt?.05:.03)*pv);
  float sh=sl*(cI-cL)/max(cI,.01); s.sh=ip*sh*(deep?1.:.80)+(deep?(ins-ip)*sl:vec3(0.)); s.refl*=1.-.25*sh; // sun does not reach walls and ceiling of a balcony
  float gy=curt?.50+.70*mix(.3333,g.y*g.y,1.-cK.y):.74+.40*(g.y-.5);
  s.emi=(lt*mix(vec3(gy),cu3*1.1,cv)*cG*(1.-mu)+(deep?lt*inn*(cI-cG)*.16:vec3(0.)))*li;
  if(shop) s.emi=(glow*vec3(1.05,.95,.80)*mix(.46,mix(.86,step(.14,k.y),cV),max(uLamp,nt))+vec3(.010,.020,.052)*nt)*(1.-mu)*cG; // closed shops stay blue, not black

  s.emi*=1.+nt*(.55*smoothstep(.08,.40,pm)+(PB.x>.5?.55:1.6)*(1.-cV)*(1.-.75*cG)); // light that is spread over whole pixels looks dull: from afar it gets stronger, up to the level of the far city

  // ---- in front: u = what lies there on average. over: exact share when far, real colour below when near
  #define COVER(k) { float v=mix(min((k)/max(cO,.02),1.),k,cV); s.refl*=1.-v; s.emi*=1.-v; s.sh*=1.-v; }
  float kc=0.; vec3 kn=vec3(0.); // kc, kn = share and colour of the next layer
  if(PB.w>0.){ // a row of things: laundry on the balcony, cars on the deck
    bool car=id==62; float P=car?2.6:.46,z=car?1.:.35,x=((car?uv.x*W:m.x)+T.x*z)/P,r=h21(vec2(floor(x)+ci.x*(car?0.:9.),ci.y)+sd),pq=1.-smoothstep(.2,.45,px.x/P),y=m.y+T.y*z;
    float has=(car?1.:mix(PB.w,step(1.-PB.w,fract(h.x*5.1)),cV))*mix(car?.78:.85,step(car?.22:.15,r),pq),yt=(car?1.58:id==47?2.02:O.y+.02)-T.y*z,yb=car?1.:yt-mix(.6,.38+.45*fract(r*7.),pq); yb=max(yb,car||id==47?O.y:.2); yt=clamp(yt,yb,O.w);
    float ro=car?.13*sat((y-1.2)/.4)*pq:0.; kc=bars(x,px.x/P,.14+ro,.88-ro)*rect(vec4(car?0.:.35,yb,car?W:W-.35,yt))*has; float f=fract(r*11.); kn=car?mix(vec3(.335,.371,.461),f<.38?vec3(.84):f<.58?vec3(.46,.50,.55):f<.72?vec3(.12,.17,.28):f<.83?vec3(.10,.22,.45):f<.93?vec3(.60,.11,.07):vec3(.66,.55,.36),pq):mix(vec3(.77,.72,.70),mix(vec3(.88),dye(r*3.),.62*step(.35,f)),pq); if(car) kn=mix(kn,vec3(.16,.24,.38),pq*step(1.25,y)*.85);
    c+=kc*(kn-mix(un,c,cV)); COVER(kc) }
  if(P6.w>0.){ // rails, cages, lattice, fins
    vec2 pe=vec2(P5.z,P6.x); if(id==44) pe.x=W/max(2.,floor(W/.95+.5)); if(id==66) pe.x=W/max(1.,floor(W/2.1+.5)); if(id==60||id==48) pe=vec2(W/floor(W/pe.x+.5),H*.5);
    float ex=id==54?.10:id==41?.04:0.,cage=id==54?.3:P6.z; vec4 gr=vec4(max(O.x-ex,0.),max(O.y+P5.x,0.),min(O.z+ex,W),P5.y>0.?min(O.y+P5.x+P5.y,H):O.w); if(id==60) gr=vec4(0.,0.,W,H);
    float a=rect(gr),bw=P5.w,e=pe.x>0.?min(abs(T.x)*cage/pe.x,.96-bw)*(id==54?0.:1.):0.,x=m.x/max(pe.x,.01),wx=px.x/max(pe.x,.01),xs=T.x>0.?x:bw-x; // fins: visible flank e, then the front
    float ld=id==52?smoothstep(.07,.15,wx):id==54?smoothstep(.06,.2,wx):0.,fl2=pe.x>0.?mix(bars(xs,wx,0.,e),e,ld):0.,ff=pe.x>0.?mix(bars(xs-e,wx,0.,bw),bw,ld):0.,fy=pe.y>0.?mix(bars((m.y-gr.y)/pe.y,px.y/pe.y,0.,P6.y),P6.y,id==54?ld:0.):0.,sd2=pe.x>0.&&cage>.1?bars(S.x>0.?-x:x-bw,wx,0.,min(abs(S.x)*cage/pe.x,1.-bw)):0.;
    // (wooden lattice and window cages are so contrasty that their bars must dissolve at 5 to 7 pixels, the panels stay)
    float has=id==54?mix(P6.w,step(h.z,P6.w),cV):rail?1.:0.,top=deep||id==41||id==58?rect(vec4(gr.x,gr.w-.06,gr.z,gr.w)):0.; ff=max(ff,fy*(1.-fl2)); kc=(max(a*ff,top)+a*fl2)*has; kc=min(kc,1.);
    kn=P8.x>=0.?P8.rgb:curt&&id!=66?fr:base; if(id==47&&hb.y>.6) kn=${C('8a97a6')}; kn*=1.-(1.-lx)*fl2/max(ff+fl2,.02)*step(.001,fl2); if(id==54) kn=mix(kn,${C('8fb6cf')},.5*step(h.z,.2)*cV);
    c+=kc*(kn-mix(curt||id==60?c:un,c,cV)); if(curt||id==60){ s.refl*=1.-kc; s.emi*=1.-kc; s.sh*=1.-kc; } else COVER(kc) s.sh=max(s.sh,un*sl*sd2*a*has*(1.-kc)*.8); }
  if(PB.y>.5){ // one object per cell: air conditioner, shutter box, steel door, shop door
    int ob=int(PB.y+.5); float pr=PB.z; vec4 r=O.y>.86?vec4(O.x+(w0-.78)*h.y,O.y-.70,.78,.56):vec4(O.z+.08,O.y,.78,.56); kn=${C('eef0ee')}; vec3 ul=base;
    if(ob==2){ r=vec4(O.z+.06,O.y-.03,min(.5,W-O.z-.1),O.w-O.y+.07); kn=mix(base,vec3(.80),.5)*.95; } else if(ob==3){ r=vec4(.36-q.x,0.,.92,2.1-q.y); kn=hb.x<.3?${C('7f9fb8')}:hb.x<.55?${C('a8685a')}:hb.x<.8?${C('6f8f7c')}:${C('cfc3ae')}; ul=inn; }
    else if(ob==4){ r=vec4(h.w<.5?.3:W-1.35,.04,1.05,2.2); kn=mix(glow,vec3(.75,.86,.95),.30)*.9; ul=glow; }
    if(r.x+r.z>W-.02&&ob!=3) pr=0.; r.zw+=r.xy; if(ob==3) r=vec4(max(r.xy,I.xy),min(r.zw,I.zw)); float has=ob==2?step(hb.w,pr):ob>2?pr:mix(pr,step(fract(h.x*9.7),pr),cV); kc=rect(r)*has;
    float in1=rect(r+vec4(.05,.05,-.05,-.05)*(ob==4?1.6:1.))*has,un1=ob<3?rect(vec4(r.x+.04,r.y-.10,r.z+.06,r.y))*has:0.,fan=ob==1?edge(.20-length(m-r.xy-vec2(.30,.28)),pm)*kc*cV:0.;
    ul=mix(ul,c,ob>2?cV:0.); float rim=kc-in1; if(ob==4){ c+=rim*(fr*.9-ul)+in1*.12*(vec3(.8,.9,1.)-ul); kc=rim; } else c+=kc*(kn-ul)-rim*kn*.22-un1*base*vec3(.28,.24,.15)-fan*vec3(.40,.36,.30); if(ob>2) COVER(kc) else s.sh*=1.-kc;
    if(ob==3){ float lp=edge(.11-length(m+q-vec2(1.52,1.95)),pm)*cI*cV; c+=lp*.5; s.emi+=vec3(1.,.82,.52)*(lp+cO*.12)*uLamp; } }

  // ---- extras of single ids
  if(id==45||id==60){ // diagonals: diagrid over 2 bays and 3 floors, braces of the scaffolding
    vec2 z=id==45?vec2(2.,3.):vec2(2.,2.),u=uv/z; float w=fw.x/z.x+fw.y/z.y,a=(id==45?.52:.07)/(z.x*W),d1=bars(u.x+u.y+a*.5,w,0.,a),d2=id==45?bars(u.x-u.y+a*.5,w,0.,a):0.,d=d1+d2-d1*d2; c=mix(c,${C('eef2f5')},d); s.refl*=1.-d; s.emi*=1.-d; s.sh*=1.-d; }
  if(id==48){ float a=rect(vec4(.07,.28,W,1.2))*.5; c+=a*(mix(${C('a9d3ec')},base,.25)*(.62+dg*.3)-mix(un,c,cV)); COVER(a) s.refl+=a*.44; }
  if(id==62){ float tb=rect(vec4(W*.25,H-.56,W*.75,H-.50)),co=rect(vec4(0.,1.05,.36,H-.42)); c+=co*(wall*.95-mix(un,c,cV))+tb*.3; s.emi=(tb*1.3+mix(un,c,cV)*max(cO-co,0.)*.26)*nt*vec3(1.,.95,.84); COVER(co) }
  if(id==60){ c=mix(c,${C('c49a62')},rect(vec4(0.,0.,W,.13))); s.sh=c*sl*rect(vec4(0.,H-.15,W,H))*.7; }
  if(id==61){ // containers: own colours in the upper rows, doors with lock rods on the short side
    vec3 pal=h.x<.2?${C('c9543f')}:h.x<.38?${C('3f78b5')}:h.x<.52?${C('4f9a78')}:h.x<.66?${C('e0a23a')}:h.x<.8?${C('dfe3e4')}:${C('8a5f58')}; float en=step(W,4.);
    c*=mix(vec3(1.),mix(vec3(0.395,0.278,0.253),pal,cV)/max(base,.02),step(.5,ci.y)*mix(.7,step(.3,h.y),cV)); float rod=bars(m.x/(W*.25)+.35,px.x/(W*.25),0.,.08)*rect(vec4(.12,.1,W-.12,H-.1)),pt=rect(vec4(W*.5,H-.95,min(W*.5+1.8,W-.3),H-.62)); c=mix(c,${C('dfe3e6')},max(rod*en,pt*mix(.5,step(.5,h.z),cV)*.85)); }
  if(id==51){ // painted patches on some shutters: flat colours with a dark rim
    c*=mix(vec3(.994,.97,.963),vec3(1.),cV); vec2 a=(m-vec2(W*(.35+.3*h.z),1.15))/vec2(min(W*.42,1.5),.80); float n=vnoise(m*2.1+h.xy*90.),d=1.-length(a)-n*.75+.375,w=pm*1.4,ok=step(h.w,.28)*cV*cI; vec3 a3=dye(h.z*3.),b3=dye(h.z*3.+.4)*1.15; c=mix(c,mix(a3,b3,edge(n-.55,w*2.1)),edge(d,w)*ok); c=mix(c,vec3(.10,.13,.25),edge(d,w)*(1.-edge(d-.09,w))*ok); }
  if(id==57) { float a=rect(vec4(0.,O.w,W,O.w+.06)); s.emi+=a*uLamp*vec3(1.,.92,.75)*.8; }
  if(id==50){ // name board from the sign atlas on two shops out of three, a striped awning on some
    c+=rect(vec4(0.,O.w,W,H))*(mix(base,accent,.35)-base)+rect(vec4(O.x,0.,O.z,O.y))*(mix(vec3(.45,.36,.30),accent,.4)-base)*.7*(1.-kc);
    vec4 r=vec4(.22,O.w+.12,W-.22,H-.10); float bh=r.w-r.y,bw=min(r.z-r.x,bh*4.),bx=(W-bw)*.5,has=mix(.66,step(k.z,.66),cV),cb=rect(vec4(bx,r.y,bx+bw,r.w))*has,slot=floor(h.y*${num(HB.n)});
    vec2 z=vec2(${num(HB.w)},${num(HB.h)})/${num(SIGN_SIZE)},a=vec2(clamp((m.x-bx)/bw,.01,.99),1.-clamp((m.y-r.y)/bh,.03,.97)),of=(vec2(${num(HB.x0)},${num(HB.y0)})/${num(SIGN_SIZE)}+vec2(mod(slot,${num(HB.cols)}),floor(slot/${num(HB.cols)}))*z),gz=z*vec2(W/bw,-H/bh);
    vec3 tx=mix(vec3(.50,.45,.42),toLin(textureGrad(uSigns,of+a*z,gX*gz,gY*gz).rgb),cV); c+=cb*(tx-mix(mix(base,accent,.35),c,cV)); s.emi+=cb*tx*uLamp*.95;
    float aw=mix(.38,step(k.y,.38),cV),y0=O.w-.62,sc=mix(.05,.10*abs(sin(m.x*7.14)),1.-smoothstep(.04,.16,px.x)),ca=rect(vec4(.05,y0+sc,W-.05,O.w+.04))*aw; vec3 ax=mix(accent,${C('f6f3ea')},bars(m.x/.44,px.x/.44,0.,.5))*(1.-.16*edge(y0+.24-m.y,px.y));
    s.sh=max(s.sh,un*sl*aw*rect(vec4(.05,O.w-1.25,W-.05,y0))*.85); c=mix(c,ax,ca); s.refl*=1.-ca; s.emi=mix(s.emi,ax*.25*uLamp,ca); s.sh*=1.-ca; }
  s.alb=c;
}

${SCREEN_GLSL.replace('vec2 ux=dFdx(uv),uy=dFdy(uv); vec3 px=dFdx(vp),py=dFdy(vp);', 'vec2 ux=scGX,uy=scGY; vec3 px=scPX,py=scPY;')}
void surface(inout Surf s,int id,vec2 uv,vec3 p,vec3 wn,vec3 V){
  vec2 gX=dFdx(uv),gY=dFdy(uv),fw=abs(gX)+abs(gY); scGX=gX; scGY=gY; scPX=dFdx(vVP); scPY=dFdy(vVP); s.rn=wn; s.sh=vec3(0.); s.a=1.; if(id==0) return;
  float sd=p.z; bool fa=id>=40&&id<68; vec2 B=vec2(1.),M=uv; int k=id<${NF}?id:0; vec4 hb=vec4(0.);
  if(fa){ // hb = style of the building; two narrow windows instead of one in wide bays
    B=mix(vec2(3.2),p.xy*.1,step(.5,p.xy)); hb=h42(vec2(sd*1.37+float(id),sd+.5)); if((id==40||id==64||id==53)&&B.x>4.4){ uv.x*=2.; fw.x*=2.; gX.x*=2.; gY.x*=2.; B.x*=.5; }
    vec4 f=WT(id,9); k=int((hb.z<f.z?f.x:f.y)+.5); M=uv*B; }
  else if(id==15&&p.x>.5) k=35+min(int(p.x+.5),3);
  // ---- finish: pieces with joints, noise, ribs
  vec4 A=FT(k,0),J=FT(k,1),n1=FT(k,2),n2=FT(k,3),n3=FT(k,4),E=FT(k,5),X=FT(k,6); vec3 c=s.alb;
  vec2 pf=fw*B,Q=X.w>1.5?vec2(dot(vWP,vec3(.8,.35,.6)),dot(vWP,vec3(-.45,.9,.5))):X.w>.5?vWP.xz:M; float pw=X.w>.5?length(vVP)*.0011/clamp(-dot(V,wn),.12,1.):max(pf.x,pf.y); // world patterns: pixel size from distance and slant
  float l1=layer(Q+sd*(X.w>.5?0.:1.7),n1,n1.x>n1.y*2.&&X.w<.5?pf.x:pw),l2=layer(Q+9.+sd*(X.w>.5?0.:3.1),n2,n2.x>n2.y*2.&&X.w<.5?pf.x:pw),l3=n3.z>0.?layer(Q+3.,n3,pw):0.;
  vec3 t=normalize(vec3(wn.z,1e-4,-wn.x)); float sx=dot(uSunDir,t)<0.?1.:-1.,an=6.2832*M.x/max(E.x,.05),rk=E.x>0.?1.-smoothstep(.1,.3,pf.x/E.x):0.;
  vec2 u=(M+X.z*vec2(l1,l2)*8.)/A.xy,w=pf/A.xy; u.y+=E.w*cos(an)*rk; float row=floor(u.y); u.x+=fract(row*J.x);
  float a=bars(u.x,w.x,0.,A.z),b=bars(u.y,w.y,0.,A.w),j=a+b-a*b,kp=1.-smoothstep(.2,.45,max(w.x,w.y)),dg=X.y>0.?bars((uv.x+uv.y*.55)/2.3,(fw.x+fw.y*.55)/2.3,0.,.3)-.3:0.;
  if(id==33) c=mix(c,vec3(.34,.60,.80),.55); else if(id==25) c=mix(c,${C('2f4f86')},.7); else if(id==13) c=mix(c,vec3(.24,.46,.70),.35); else if(id==18) c*=.62; else if(id==24) c=mix(c,${C('a8674a')},.3);
  vec3 var=vec3(1.)+(l1+l2+l3)*(id==16||id==23?vec3(1.15,1.,.8):id==34||k==34?vec3(1.05,1.,.9):vec3(1.)); float tone=(1.+(h21(vec2(floor(u.x),row)+sd)-.5)*J.z*kp)*(1.+rk*(E.y*cos(an)+E.z*sin(an)*sx));
  c=(c*tone+dg*X.y)*(1.-X.x)*(1.-J.y*j*(J.w>0.?vec3(1.):vec3(1.04,1.,.90)))+mix(vec3(.78,.77,.74),c,J.w>.8?0.:.35)*J.w*j; c*=var; s.refl=X.x*(1.-j*step(.5,J.y));
  if(fa){ facade(s,id,uv,fw,B,sd,hb,c,wn,V,gX,gY); return; }
  // ---- ids with their own rules
  if(id==18) s.rn=normalize(wn+vec3(l1,0.,l2)*.8);
  else if(id==33) s.emi=c*(1.-j)*uLamp*vec3(1.,.86,.62)*.7;
  else if(id==19) s.emi=c*mix(p.x/255.*.6,p.y>254.5?.38:1.6,uNight)*(p.y<.5||p.y>254.5||fract(uTime/(max(floor(p.y/16.),1.)*.5)-mod(p.y,16.)/16.)<.5?1.:.10);
  else if(id==21){ s.emi=c*(.18+uLamp*2.); c*=.8; }
  else if(id==20||id==32){ vec4 q=id==20?textureGrad(uSigns,uv,gX,gY):textureGrad(uRoadSigns,uv,gX,gY); c=toLin(q.rgb); s.emi=c*uLamp*(id==20?1.1:.35); if(id==20) s.line=.2; }
  else if(id==26||id==27){ // chain link (p0 = mesh width in cm) and steel lattice: a = coverage
    float P=id==27?2.:p.x>.5?p.x*.01:.15,q=id==27?.147:.13,e=(fw.x+fw.y)/P,d1=bars((uv.x+uv.y)/P,e,0.,q),d2=bars((uv.x-uv.y)/P,e,0.,q); s.a=1.-(1.-d1)*(1.-d2); if(id==27) s.a=1.-(1.-s.a)*(1.-bars(uv.x/P,fw.x/P,0.,q))*(1.-bars(uv.y/P,fw.y/P,0.,q)); s.a=mix(s.a,max(s.a,.3),smoothstep(.3,.55,e)); }
  else if(id==22){ c=toLin(screenColor(uScreens,uv,vVP,sd,uTime)); s.emi=c*(.42+.66*uLamp); c*=.35; } // video wall, pictures of signs-screens.js
  else if(id==35){ // traffic lamp: colour = (start, green, cycle) in seconds, see core/signals.js lampCode
    vec3 q=floor(vCol.rgb*255.+.5); float v=mod(uTime-q.r,q.b); int k2=int(p.x+.5); bool on; if(k2==0) on=v<q.g; else if(k2==1) on=v>=q.g&&v<q.g+3.; else if(k2==2) on=v>=q.g+3.; else if(k2==3) on=v<q.g-5.||(v<q.g&&fract(uTime*1.5)<.5); else on=v>=q.g;
    vec3 l=k2==0||k2==3?vec3(.10,.95,.62):k2==1?vec3(1.,.72,.08):vec3(1.,.16,.12); c=l*.22; s.emi=on?l*1.5:vec3(0.); }
  s.alb=c;
}`;
