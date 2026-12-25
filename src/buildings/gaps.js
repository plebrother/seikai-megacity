// GAPS: strips of 2 to 4 m that are left over between two houses where a street bends. No house fits in there, so the neighbours use them:
// a passage behind a gate with outdoor units and gas bottles, pots along the wall, parked bicycles, one vending machine, a stone Jizo.
// Everything stands on rows that were measured for the narrowest strip (1.9 m), nothing leaves the lot.
import { lotLife } from './houses_walls.js';
import { M, FAR } from '../../core/matids.js';
import { Rng, hashN } from '../../core/rng.js';
import { shrub } from '../../core/plantkit.js';
import { at, fence, gate, acUnit, prop, vary } from '../../core/buildkit.js';

export const family = 'gaps';
const H90 = Math.PI / 2,
  OLD = new Set(['OLDTOWN', 'POOR', 'HERITAGE', 'HILLSIDE', 'RES_LOW']),
  clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const GROUND = [
    [0xcfd4d6, M.CONCRETE],
    [0xd3cfc4, M.GRAVEL],
    [0xb5bac0, M.CONCRETE],
    [0xc9ced0, M.PAVING],
    [0xb39a7a, M.SOIL],
  ],
  FENCES = [
    ['wood', 0xb98a5e, 1.75],
    ['metal', 0x8b99a8, 1.6],
    ['bars', 0x6f7f92, 1.5],
    ['wood', 0x8f6a4a, 1.8],
    ['metal', 0xb9c4cc, 1.7],
  ];
/** Colours and use; the only place that draws from the rng of the caller. */
function plan(b, rng) {
  const g = rng.pick(GROUND),
    old = OLD.has(b.zone),
    u = rng.next();
  return {
    g: vary(rng, g[0], 0.04),
    gm: g[1],
    f: rng.pick(FENCES),
    side: rng.sign(),
    v: rng.next(),
    kind: u < 0.34 ? 'gate' : u < 0.62 ? 'pots' : u < 0.8 ? 'bikes' : u < 0.92 || !old || b.w < 2.9 ? 'vend' : 'jizo',
  };
}
/** Tufts of grass in the corners. */
function tufts(mb, r, x0, z0, x1, z1, n) {
  for (let i = 0; i < n; i++) {
    const x = r.f(x0, x1),
      z = r.f(z0, z1),
      h = r.f(0.14, 0.42),
      a = r.f(0, 6);
    mb.use(r.pick([0x7fbf63, 0x9cc86a, 0xb7c878, 0x6fae5c]), M.LEAVES);
    for (let j = 0; j < 4; j++) {
      const t = a + j * 1.57,
        c = Math.cos(t),
        s = Math.sin(t),
        l = h * (0.14 + 0.13 * (j % 3)),
        e = h * (1 - 0.16 * (j % 2)),
        w = 0.03 + h * 0.06,
        P = [x + c * 0.03 - s * w, 0, z + s * 0.03 + c * w],
        Q = [x + c * 0.03 + s * w, 0, z + s * 0.03 - c * w],
        O = [x + c * (0.05 + l), e, z + s * (0.05 + l)];
      mb.tri(P, Q, O);
      mb.tri(Q, P, O);
    }
  }
}
function draw(b, mb, lod, s) {
  const X = b.w / 2,
    D = b.d / 2,
    r = new Rng(hashN(b.seed, 5, 77));
  if (lod > 1) {
    mb.use(s.g, s.gm).box(-X + 0.3, -b.drop, -D + 0.3, X - 0.3, 0.3, D - 0.3, 'xXYzZ');
    return;
  }
  const gw = Math.min(b.w - 0.62, 1.3),
    B = lotLife(b, mb, lod, {
      hex: s.g,
      mat: s.gm,
      rim: false,
      front: { kind: 'auto', x0: -gw / 2, x1: gw / 2, maxDepth: Math.min(2.4, b.d * 0.35) },
    }),
    zs = D - B.depth,
    sd = s.side; // zs: front edge of the level ground
  const wall = (z, gated) => {
    const [kind, hex, h] = s.f,
      L = 2 * X - 0.64,
      a = L > 1.7 ? (L - 1.05) / 2 : L > 1.25 ? (L - 0.95) / 2 : 0;
    if (gated) {
      const pts = [
        [-X + 0.32, z],
        [X - 0.32, z],
      ];
      if (a) {
        const G = fence(mb, pts, 0, { kind, hex, h, gates: [[a, L - a]] }, lod);
        for (const g of G)
          gate(
            mb,
            g,
            0,
            {
              kind: kind === 'wood' ? 'wood' : 'bars',
              h: h - 0.12,
              hex: kind === 'wood' ? 0x8f6a4a : 0x6f7f92,
              leaves: 1,
            },
            lod,
          );
      } else
        gate(
          mb,
          { x0: pts[0][0], z0: z, x1: pts[1][0], z1: z },
          0,
          { kind: 'wood', h: h - 0.12, hex: 0x8f6a4a, leaves: 1 },
          lod,
        );
    } else
      fence(
        mb,
        [
          [-X + 0.32, z],
          [X - 0.32, z],
        ],
        0,
        { kind: 'mesh', hex: 0x9db0b8, h: 1.7 },
        lod,
      );
  };
  // things in a row along one side, from the front to the back
  const along = (z0, z1, step, f, m = 14) => {
      for (let z = z0, i = 0; z - step / 2 > z1 && i < m; z -= step, i++) f(z, i);
    },
    back = -D + 0.5;
  if (s.kind === 'gate') {
    const z = zs - 0.45;
    wall(z, true);
    if (!lod)
      along(
        z - 0.9,
        back,
        1.5,
        (q) => {
          const u = r.next();
          if (u < 0.45)
            at(mb, sd * (X - 0.12), 0, q, -sd * H90, () =>
              acUnit(mb, 0, r.chance(0.3) ? 0.62 : 0, 0.05, { foot: true }, 0),
            );
          else if (u < 0.62) prop(mb, 'ss_gas', sd * (X - 0.34), 0, q, -sd * H90);
          else if (u < 0.74) prop(mb, 'bin_round', sd * (X - 0.42), 0, q);
          else if (u < 0.82) prop(mb, 'crates', sd * (X - 0.38), 0, q, -sd * H90);
        },
        9,
      );
  } else if (s.kind === 'pots') {
    along(
      zs - 1.35,
      back,
      2.5,
      (q, i) => {
        const u = r.next();
        if (u < 0.8 && lod < 2) prop(mb, i & 1 ? 'flower_pots_b' : 'flower_pots', sd * (X - 0.45), 0, q, -sd * H90);
      },
      5,
    );
    if (!lod) {
      mb.use(0xb9c0c2, M.STONE);
      along(
        zs - 0.5,
        back,
        0.72,
        (q, i) => {
          const x = -sd * (X - 0.95) * 0.5 + (i & 1 ? 0.07 : -0.07),
            w = r.f(0.36, 0.46),
            d = r.f(0.3, 0.4);
          if (Math.abs(x) + w / 2 < X - 0.2) mb.cbox(x, 0, q, w, 0.035, d, 'xXYzZ');
        },
        24,
      );
      if (b.d > 7) {
        shrub(mb, -sd * (X - 0.5) * 0.6, 0, back + 0.5, 0.36, new Rng(hashN(b.seed, 9)));
        if (r.chance(0.4))
          prop(
            mb,
            r.pick(['ss_cat_a', 'ss_cat_b', 'ss_cat_c', 'ss_cat_d']),
            -sd * (X - 0.6) * 0.5,
            0.035,
            zs - 2.5 - r.f(0, 1.5),
            r.f(-2, 2),
          );
      }
    }
  } else if (s.kind === 'bikes') {
    const two = b.w > 3.1;
    along(
      zs - 1.15,
      back,
      1.95,
      (q, i) => {
        if (r.next() < 0.78) prop(mb, 'bicycle_parked', sd * (X - 0.55), 0, q, r.chance(0.8) ? 0 : Math.PI, 1, i + 1);
        if (two && r.next() < 0.6)
          prop(mb, 'bicycle_parked', -sd * (X - 0.55), 0, q, r.chance(0.7) ? 0 : Math.PI, 1, i + 7);
      },
      6,
    );
  } else if (s.kind === 'vend') {
    const z = zs - 1.0;
    prop(mb, s.v < 0.3 ? 'vending_blue' : 'vending_machine', b.w > 2.7 ? sd * (X - 0.85) : 0, 0, z, 0);
    if (b.w > 2.7) prop(mb, 'bin_round', sd * (X - 1.85), 0, z + 0.36);
    wall(z - 0.42, false);
  } else {
    const z = zs - 1.25;
    prop(mb, 'cty_jizo', 0, 0, z, 0);
    fence(
      mb,
      [
        [-X + 0.35, z - 1],
        [X - 0.35, z - 1],
      ],
      0,
      { kind: 'plaster', h: 1.7 },
      lod,
    );
    if (!lod) prop(mb, 'flower_pots', 0, 0, z - 1.75, 0);
  }
  if (!lod) {
    const n = clamp(Math.round(b.d / 2), 3, 12);
    tufts(mb, r, -X + 0.3, back, -X + 0.42, zs - 0.6, n >> 1);
    tufts(mb, r, X - 0.42, back, X - 0.3, zs - 0.6, n >> 1);
  }
}
const sliver = {
  id: 'open_sliver',
  zh: '夹缝（后巷、盆栽、单车、贩卖机）',
  w: [1.9, 4.03],
  d: [2.6, 64],
  floors: [1, 1],
  floorH: 2.2,
  int: [0, 1],
  zones: {
    OLDTOWN: 1,
    POOR: 1,
    HERITAGE: 1,
    COMMERCIAL: 1,
    VERTICAL: 1,
    MIXED: 1,
    RES_LOW: 1,
    RES_MID: 1,
    SUBURB: 1,
    HILLSIDE: 1,
    CBD: 0.5,
    WATERFRONT: 0.5,
    CIVIC: 0.5,
  },
  build(b, mb, lod, rng) {
    mb.setSeed(b.seed);
    draw(b, mb, lod, plan(b, rng));
  },
  far(b, rng) {
    const s = plan(b, rng);
    return { color: s.g, roof: s.g, fac: FAR.PLAIN, boxes: [[0, 0, b.w - 0.6, b.d - 0.6, 0, 0.35]] };
  },
};
export const archetypes = [sliver];
