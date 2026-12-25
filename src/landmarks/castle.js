// 霁海城 Seikai Castle: white five storey keep on battered stone, inner moat, two gates, palace, gardens, outer ward.
// Levels: pad 0, forecourt 1.5, outer ward 4, inner ward 11, keep platform 18.5, ridge about 56 m.
import { M } from '../../core/matids.js';
import { hedge, shrub } from '../../core/plantkit.js';
import {
  HC,
  curvedRoof,
  gableDormer,
  stoneWall,
  plasterWall,
  ground,
  steps,
  sweep,
  post,
  railing,
  latticeWindow,
  paperScreen,
  doorLeaf,
  plaque,
  shachi,
  stoneLantern,
  postLantern,
  paperLantern,
  cloudPine,
  vermilionBridge,
  prismRing,
  rectPoly,
  lathe,
  basin,
  offsetPoly,
  stall,
  parasol,
  banner,
  rowboat,
  treeRing,
} from './heritage-kit.js';

const F = 1.5,
  T1 = 4,
  T2 = 11,
  T3 = 18.5,
  W = 0.25,
  ROOF = { hex: HC.copper, ridge: HC.copperRidge, disc: HC.gold };
const GRAVEL = 0xe6e0d0,
  PATH = 0xd6d0c2,
  LAWN = 0xa6d27c,
  LAWN2 = 0x95c972;

/** Windows, belt courses and loopholes of one plastered storey. */
function storey(mb, a, b, y0, y1, o, lod) {
  mb.use(HC.white, M.PLASTER).box(-a, y0, -b, a, y1, b, 'xXzZ');
  const {
    minor = false,
    winY = 1.2,
    winH = 1.5,
    nA = 4,
    nB = 3,
    winW = 1.9,
    skip = {},
    boards = 0,
    slits = false,
    plain = false,
  } = o;
  if (boards && !(lod && plain)) {
    mb.use(HC.woodDark, M.WOOD);
    const g = lod ? 0.12 : 0.07;
    mb.box(-a - g, y0 + 0.1, -b - g, a + g, y0 + boards, b + g, 'xXzZY');
  }
  for (let k = 0; k < 4; k++) {
    const h = k & 1 ? b : a,
      off = k & 1 ? a : b,
      n = k & 1 ? nB : nA;
    mb.push().rotateY((k * Math.PI) / 2);
    const lh = minor ? 0.2 : 0.32,
      top = y0 + winY + winH + 0.42;
    mb.use(0xf0e2c6, M.EMISSIVE); // eave light: a pale belt by day, a glowing line at night
    if (lod && !minor) mb.box(-h, top - 0.1, off, h, top + 0.4, off + 0.12, 'Z');
    else if (!lod && top < y1 - 0.25) mb.box(-h - 0.07, top, off - 0.02, h + 0.07, top + lh, off + 0.07, 'xXyYZ');
    if (lod && minor) {
      if (n)
        mb.use(0x968a7a, M.EMISSIVE).box(
          -h + 1.2,
          y0 + winY + 0.2,
          off,
          h - 1.2,
          y0 + winY + winH - 0.2,
          off + 0.12,
          'Z',
        );
      mb.pop();
      continue;
    }
    for (let i = 0; i < n; i++) {
      const x = ((i + 0.5) / n - 0.5) * 2 * (h - 0.9);
      if (skip[k] && Math.abs(x) < skip[k]) continue;
      const yy = y0 + winY,
        lit = (i * 7 + k * 5 + Math.round(y0 * 3)) % 5 < 3 ? 0x8c6e4c : null;
      if (lod) latticeWindow(mb, x - winW / 2, off, x + winW / 2, off, yy, yy + winH, { pane: 0x6a606e, lit }, 1);
      else
        latticeWindow(mb, x - winW / 2, off, x + winW / 2, off, yy, yy + winH, {
          frame: 0xddd6c6,
          bars: HC.white,
          pane: 0x6a606e,
          lit,
          n: minor ? 4 : 7,
          simple: minor,
        });
    }
    if (slits && !lod) {
      mb.use(HC.ink);
      const m = n * 2 + 1;
      for (let i = 0; i < m; i++) {
        const x = ((i + 0.5) / m - 0.5) * 2 * (h - 0.5);
        mb.box(x - 0.1, y0 + 0.4, off - 0.01, x + 0.1, y0 + 0.85, off + 0.035, 'Z');
      }
    }
    mb.pop();
  }
}
/**
 * Castle tower: tiers = [{ a, b, h, rise, over, ...storey options }], half sizes shrink by the same amount on both axes. The last tier gets a
 * hip-and-gable roof (top: { rise, inset, axis }). dormers: [{ tier, side, kind, hw, rise, at }]. Returns the ridge height.
 */
function tower(
  mb,
  { x, z, y, yaw = 0, tiers, top, dormers = [], fish = 0, seed = 1, rib = 0.6, minor = true, plain = false },
  lod,
) {
  mb.push().translate(x, 0, z).rotateY(yaw).setSeed(seed);
  let y0 = y,
    res = null;
  tiers.forEach((t, i) => {
    const over = t.over ?? 1.8,
      n = tiers[i + 1],
      ye = y0 + t.h,
      last = !n,
      run = last ? 0 : over + t.a - n.a,
      base = i ? y0 - 0.35 : y0,
      o = {
        ...ROOF,
        y: ye,
        a: t.a + over,
        b: t.b + over,
        over,
        lift: 0.32 + t.a * 0.022,
        rib: plain ? 0 : minor ? 1.5 : rib,
        rafter: plain ? 0 : minor ? 2.7 : 0.95,
        disc: minor ? null : HC.gold,
        hipW: 0.4,
        hipH: 0.38,
        th: 0.34,
        flat: minor,
      };
    if (lod && minor) dormers = dormers.filter((d) => d.hw > 4);
    if (t.gallery) {
      // open top storey: balcony, posts, gold panels, continuous windows
      const g = 1.15,
        a = t.a,
        b = t.b;
      mb.use(HC.white, M.PLASTER).box(-a, base, -b, a, ye + 1, b, 'xXzZ');
      mb.use(HC.woodDark).box(-a - g, y0 + 0.02, -b - g, a + g, y0 + 0.3, b + g, 'xXyYzZ');
      for (let k = 0; k < 4; k++) {
        const h = k & 1 ? b : a,
          off = k & 1 ? a : b;
        mb.push().rotateY((k * Math.PI) / 2);
        paperScreen(mb, -h + 0.5, off, h - 0.5, off, y0 + 0.9, y0 + 2.6, { panel: 1.5, bars: false }, lod);
        if (!lod) {
          mb.use(HC.gold)
            .box(-h + 0.1, y0 + 0.42, off - 0.01, h - 0.1, y0 + 0.66, off + 0.05, 'xXyYZ')
            .box(-h + 0.1, y0 + 2.8, off - 0.01, h - 0.1, y0 + 2.95, off + 0.05, 'xXyYZ');
          mb.use(HC.woodDark);
          for (const q of [-1, 1]) mb.cbox(q * (h - 0.22), y0 + 0.3, off + 0.05, 0.3, t.h - 0.4, 0.14, 'xXZ');
          for (let c = 0; c < 6; c++) {
            const px = (c - 2.5) * h * 0.32;
            mb.use(HC.gold)
              .push()
              .translate(px, y0 + 3.22, off + 0.04)
              .rotateZ(Math.PI / 4)
              .cbox(0, -0.14, 0, 0.28, 0.28, 0.05, 'xXyYZ')
              .pop();
          }
        }
        mb.pop();
      }
      railing(
        mb,
        [
          [-a - g + 0.1, y0 + 0.3, b + g - 0.1],
          [a + g - 0.1, y0 + 0.3, b + g - 0.1],
          [a + g - 0.1, y0 + 0.3, -b - g + 0.1],
          [-a - g + 0.1, y0 + 0.3, -b - g + 0.1],
          [-a - g + 0.1, y0 + 0.3, b + g - 0.1],
        ],
        { h: 1.0, every: 1.5, hex: HC.redDark, cap: HC.gold },
        lod,
      );
    }
    const R = last
      ? curvedRoof(
          mb,
          { ...o, type: 'irimoya', inset: top.inset, rise: top.rise, axis: top.axis ?? 'x', rw: 0.95, rh: 1.05, over },
          lod,
        )
      : curvedRoof(mb, { ...o, type: 'skirt', run, rise: t.rise }, lod);
    if (!t.gallery)
      storey(mb, t.a, t.b, base, R.wallTop, { ...t, minor, plain, winY: (t.winY ?? 1.2) + y0 - base }, lod);
    for (const d of dormers)
      if (d.tier === i)
        for (const s of d.sides) {
          const off = (s & 1 ? t.a : t.b) + over;
          mb.push().rotateY((s * Math.PI) / 2);
          gableDormer(
            mb,
            {
              x: d.x ?? 0,
              z: off - 0.35,
              y: ye + 0.3,
              hw: d.hw,
              rise: d.rise,
              depth: run + 0.3,
              kind: d.kind,
              ...ROOF,
              orn: HC.gold,
              wallDrop: 0.8,
              lattice: d.kind !== 'kara',
              rib: plain ? 0 : minor ? 1.1 : 0.55,
            },
            lod,
          );
          if (d.x)
            gableDormer(
              mb,
              {
                x: -d.x,
                z: off - 0.35,
                y: ye + 0.3,
                hw: d.hw,
                rise: d.rise,
                depth: run + 0.3,
                kind: d.kind,
                ...ROOF,
                orn: HC.gold,
                wallDrop: 0.8,
                lattice: true,
                rib: minor ? 1.1 : 0.55,
              },
              lod,
            );
          mb.pop();
        }
    if (last) res = R;
    else y0 = ye + t.rise;
  });
  if (fish) {
    const L = res.ridgeA - 0.75,
      ax = res.axis === 'z';
    for (const s of [1, -1]) {
      const p = s * L;
      if (!lod || !minor)
        shachi(
          mb,
          ax ? 0 : p,
          res.ridgeY + 0.95,
          ax ? p : 0,
          (ax ? -Math.PI / 2 : 0) + (s > 0 ? 0 : Math.PI),
          fish,
          lod,
        );
    }
  }
  mb.pop();
  return res.ridgeY;
}
/** Low palace hall with a veranda and paper screens. a, b = half sizes of the walls. */
function hall(
  mb,
  x,
  z,
  y,
  a,
  b,
  {
    axis = 'x',
    rise = b * 0.72,
    h = 4.6,
    hex = HC.bark,
    ridge = HC.barkRidge,
    porch = null,
    mat = M.ROOF_SHINGLE,
    seed = 3,
  } = {},
  lod,
) {
  mb.push().translate(x, 0, z).setSeed(seed);
  const v = 1.5,
    f = y + 0.9,
    ov = 2.3;
  if (!lod) mb.use(HC.stoneWarm, M.STONE).box(-a - v - 0.4, y - 0.1, -b - v - 0.4, a + v + 0.4, y + 0.22, b + v + 0.4);
  mb.use(HC.woodPale, M.WOOD).box(-a - v, lod ? y : f - 0.22, -b - v, a + v, f, b + v, lod ? 'xXzZ' : 'xXYzZy');
  const R = curvedRoof(
    mb,
    {
      y: y + h,
      a: a + ov,
      b: b + ov,
      type: 'irimoya',
      inset: ov + 1.4,
      axis,
      rise: axis === 'x' ? rise : a * 0.72,
      over: ov,
      lift: 0.45,
      th: 0.4,
      hex,
      ridge,
      mat,
      soffit: HC.woodPale,
      fascia: 0x9c826c,
      board: HC.wood,
      gable: HC.white,
      orn: HC.gold,
      rib: 0,
      rafter: 1.2,
      rw: 0.8,
      rh: 0.8,
      flat: true,
    },
    lod,
  );
  mb.use(lod ? 0xbca985 : HC.white, lod ? M.EMISSIVE : M.PLASTER, 0).box(-a, y + 0.22, -b, a, R.wallTop, b, 'xXzZ');
  for (let k = 0; k < (lod ? 0 : 4); k++) {
    const H = k & 1 ? b : a,
      off = k & 1 ? a : b;
    mb.push().rotateY((k * Math.PI) / 2);
    paperScreen(mb, -H + 0.35, off, H - 0.35, off, f + 0.05, f + 2.35, { panel: 1.9 }, lod);
    if (!lod) {
      mb.use(HC.woodDark);
      const n = Math.max(2, Math.round((2 * (H + v)) / 3.2));
      for (let i = 0; i <= n; i++) {
        const px = -H - v + 0.2 + (i * (2 * (H + v) - 0.4)) / n;
        mb.cbox(px, f, off + v - 0.2, 0.2, h - 0.75, 0.2, 'xXzZ');
        if (i < n) mb.cbox(px, y + 0.22, off + v - 0.35, 0.22, 0.5, 0.22, 'xXzZ');
      }
      mb.box(-H - v, f + h - 1.35, off + v - 0.27, H + v, f + h - 1.12, off + v - 0.13, 'xXyYzZ');
    }
    mb.pop();
  }
  if (porch !== null && !lod) {
    const s = porch;
    mb.push().rotateY((s * Math.PI) / 2);
    const off = (s & 1 ? a : b) + v;
    gableDormer(
      mb,
      {
        z: off + 3.6,
        y: y + h - 0.6,
        hw: 4.2,
        rise: 1.9,
        depth: 6.2,
        kind: 'kara',
        hex,
        mat,
        ridge,
        wall: false,
        soffit: HC.woodPale,
        board: HC.wood,
        gable: HC.white,
      },
      lod,
    );
    for (const i of [1, -1]) post(mb, i * 3.3, y, off + 2.7, 0.2, h - 0.35, HC.wood, lod);
    if (!lod) mb.use(HC.wood).box(-3.7, y + h - 0.75, off + 2.58, 3.7, y + h - 0.42, off + 2.82, 'xXyYzZ');
    steps(mb, -2.4, 2.4, off, off + 1.5, f, y + 0.02, { hex: HC.woodPale, mat: M.WOOD, rise: 0.22 }, lod);
    mb.pop();
  }
  mb.pop();
}
/** Gate house riding on the stone walls on both sides of a passage. Passage along z, floor yf, walls end at yw. */
function towerGate(mb, x, z, yf, yw, half, { dir = 1, len = 15, deep = 5, text = null, big = true } = {}, lod) {
  mb.push()
    .translate(x, 0, z)
    .rotateY(dir > 0 ? 0 : Math.PI);
  const d = deep - 0.6,
    wd = HC.woodDark,
    far = half + (big ? 0.75 : 0.35); // piers, lintel, doors
  mb.use(wd, M.WOOD);
  for (const s of [1, -1]) mb.box(s * far, yf - 0.05, -d, s * half * 0.62, yw + 0.03, d, 'xXzZ');
  const hd = Math.min(5.6, yw - yf - 2);
  mb.box(-half * 0.62, yf + hd, -d + 0.4, half * 0.62, yw + 0.03, d - 0.4, 'zZy');
  if (!lod) {
    mb.use(HC.wood);
    for (const q of [1, -1]) {
      mb.box(-half + 0.3, yf + hd + 0.1, q * d, half - 0.3, yf + hd + 0.85, q * (d + 0.18), q > 0 ? 'yYZxX' : 'yYzxX');
      for (let i = -3; i <= 3; i++)
        mb.use(HC.gold).cbox((i * half) / 4, yf + hd + 0.35, q * (d + 0.18), 0.24, 0.24, 0.1, 'xXyYzZ');
      mb.use(HC.wood);
    }
    if (text) plaque(mb, 0, yf + hd + 1.65, d - 0.4 + 0.15, 1.1 + text.length * 1.0, 1.35, text, { vertical: false });
    for (const s of [1, -1]) {
      paperLantern(mb, s * half * 0.8, yf + hd - 0.9, d + 0.75, 0.42, 1.25, {
        hex: 0xf6ead0,
        day: 60,
        ribs: 4,
        ch: big ? '城' : null,
        ink: HC.redDark,
      });
      mb.use(HC.woodDark).beam([s * half * 0.8, yf + hd - 0.06, d], [s * half * 0.8, yf + hd - 0.06, d + 0.85], 0.1);
      mb.cyl(s * half * 0.8, yf + hd - 0.32, d + 0.75, 0.03, 0.26, 5, { cap: false });
    }
  }
  if (!lod)
    for (const s of [1, -1]) {
      const u = s > 0 ? -half * 0.58 : 0;
      mb.push()
        .translate(s * half * 0.6, 0, d - 0.9)
        .rotateY(s * (0.12 - Math.PI / 2));
      mb.use(0x6d5548, M.WOOD).box(u, yf + 0.03, -0.12, u + half * 0.58, yf + hd - 0.1, 0, 'xXzY');
      doorLeaf(
        mb,
        s > 0 ? -half * 0.58 : 0,
        0,
        s > 0 ? 0 : half * 0.58,
        0,
        yf + 0.03,
        yf + hd - 0.1,
        { hex: 0x7a5f50, metal: 0x9aa7a2 },
        lod,
      );
      mb.pop();
    }
  if (!lod)
    mb.use(HC.woodDark, M.WOOD)
      .box(-far, yw, -d + 0.4, far, yw + 0.05, -deep - (big ? 0.6 : 0), 'y')
      .box(-far, yw, d - 0.4, far, yw + 0.05, deep + (big ? 0.6 : 0), 'y');
  tower(
    mb,
    {
      x: 0,
      z: 0,
      y: yw,
      tiers: big
        ? [
            { a: len, b: deep + 0.6, h: 4.2, rise: 1.7, nA: 9, nB: 2, boards: 1.1 },
            { a: len - 1.8, b: deep - 1.2, h: 3.6, nA: 7, nB: 1 },
          ]
        : [{ a: len, b: deep, h: 4.2, nA: 6, nB: 2, boards: 1.1 }],
      top: { rise: big ? 3.7 : 4.0, inset: 3 },
      dormers: big ? [{ tier: 0, sides: [0, 2], kind: 'kara', hw: 4.4, rise: 1.7 }] : [],
      fish: big ? 1.5 : 1.1,
      seed: 9,
    },
    lod,
  );
  mb.pop();
}

export default {
  build(mb, lod, rng, { out }) {
    const near = lod === 0,
      tr = rng.fork('trees'),
      st = rng.fork('stones'),
      B = (x, z, w, d, y0, y1, yaw = 0) => out.block({ x, z, yaw, w, d, y0, y1 }),
      P = (id, x, y, z, s = 1) => {
        if (near) out.inst(id, x, y, z, tr.f(0, 6.28), s * tr.f(0.85, 1.15), tr.i(0, 200));
      };
    const placed = [],
      sites = [
        [170, 6, 13, 18],
        [-170, 32, 13, 14],
        [118, 147, 21, 13],
        [-118, 147, 32, 13],
      ]; // buildings and flower garden of the outer ward: no trees there
    const free = (x, z) => !sites.some((q) => Math.abs(x - q[0]) < q[2] && Math.abs(z - q[1]) < q[3]),
      tree = (kind, x, y, z, s = 1, k = 1) => {
        const sak = tr.i(9, 10);
        if (y === T1 && !free(x, z)) return;
        P(kind, x, y, z, s);
        if (k && !near) out.inst('forest_tree', x, y, z, 0, 0.68 * s, kind === 'tree_sakura' ? sak : 3);
      };
    // ---------------------------------------------------------------- outer ward, forecourt, moat
    const U = [
      [-207.5, -162.5],
      [52, -162.5],
      [52, -150],
      [68, -150],
      [68, -162.5],
      [207.5, -162.5],
      [207.5, 162.5],
      [60, 162.5],
      [60, 138],
      [68, 138],
      [68, 126],
      [60, 126],
      [60, 108],
      [159, 108],
      [159, -136],
      [-159, -136],
      [-159, 108],
      [-60, 108],
      [-60, 126],
      [-68, 126],
      [-68, 138],
      [-60, 138],
      [-60, 162.5],
      [-207.5, 162.5],
    ];
    const sw = (poly, y0, y1, o) => stoneWall(mb, poly, y0, y1, o, lod);
    sw(U, -2, T1, { batter: 1.9, skip: [2, 9, 18 + 1] });
    sw(
      [
        [-60, 108],
        [60, 108],
        [60, 162.5],
        [14, 162.5],
        [14, 160],
        [-14, 160],
        [-14, 162.5],
        [-60, 162.5],
      ],
      -2,
      F,
      { batter: 0.6, skip: [1, 4, 7], accents: false },
    );

    if (!near)
      ground(mb, T1, [
        [-207.5, -162.5, 207.5, 162.5, LAWN, M.GRASS],
        [-184.5, -152, 184.5, 134, PATH, M.GRAVEL],
        [-180, -147.5, 180, 130, LAWN, M.GRASS],
        [-159, -136, 159, 108, null],
        [-60, 100, 60, 162.5, null],
        [52, -162.5, 68, -150, null],
        [60, 126, 68, 138, null],
        [-68, 126, -60, 138, null],
      ]);
    else
      ground(mb, T1, [
        [-207.5, -162.5, 207.5, 162.5, LAWN, M.GRASS],
        [-159, -136, 159, 108, null],
        [-60, 100, 60, 162.5, null], // garden walks
        [180, -152, 184.5, 152, PATH, M.GRAVEL],
        [-184.5, -152, -180, 152, PATH, M.GRAVEL],
        [-184.5, -152, 184.5, -147.5, PATH, M.GRAVEL],
        [68, 129.8, 184.5, 134.2, PATH, M.GRAVEL],
        [-184.5, 129.8, -68, 134.2, PATH, M.GRAVEL],
        [55, -150, 65, -136, PATH, M.GRAVEL],
        [104, 116, 126, 126, LAWN2, M.GRASS],
        [-126, 116, -104, 126, LAWN2, M.GRASS],
        [190, -40, 204, 40, LAWN2, M.GRASS],
        [-204, -40, -190, 40, LAWN2, M.GRASS],
        [52, -162.5, 68, -150, null],
        [60, 126, 68, 138, null],
        [-68, 126, -60, 138, null],
      ]);
    ground(mb, F, [
      [-60, 108, 60, 162.5, 0xddd8cd, M.PAVING],
      [-14, 160, 14, 162.5, null],
      [-7, 108, 7, 160, 0xcfd2d0, M.STONE],
      [-52, 116, -16, 152, GRAVEL, M.GRAVEL],
      [16, 116, 52, 152, GRAVEL, M.GRAVEL],
    ]);
    steps(mb, -14, 14, 160, 164.2, F, 0, {}, lod);
    mb.use(HC.granite, M.STONE).box(-14, -2, 164.2, 14, 0, 164.9, 'xXYZ');
    ground(mb, W, [
      [-160.5, -138, 160.5, 109.5, 0x57aae4, M.WATER_STILL],
      [-131, -108, 131, 80, null],
      [-131, -50, -124, 20, 0x57aae4, M.WATER_STILL],
      [123, -40, 131, 20, 0x57aae4, M.WATER_STILL],
    ]);
    // coping stones on the moat edges
    if (near) {
      mb.use(0xd8d6cf, M.STONE);
      for (const q of [
        [
          [159.3, T1, -136],
          [159.3, T1, 107.9],
        ],
        [
          [-159.3, T1, 107.9],
          [-159.3, T1, -136],
        ],
        [
          [-158.6, T1, -136.3],
          [54.5, T1, -136.3],
        ],
        [
          [65.5, T1, -136.3],
          [158.6, T1, -136.3],
        ],
        [
          [60.5, T1, 108.3],
          [158.6, T1, 108.3],
        ],
        [
          [-158.6, T1, 108.3],
          [-60.5, T1, 108.3],
        ],
      ])
        sweep(mb, q, [
          [-0.35, -0.05],
          [-0.35, 0.28],
          [0.35, 0.28],
          [0.35, -0.05],
        ]);
      for (const s of [1, -1])
        railing(
          mb,
          [
            [s * 5, F, 108.4],
            [s * 58, F, 108.4],
          ],
          { h: 1.0, every: 2.4, hex: HC.woodDark, low: false },
        );
    }
    for (const s of [1, -1]) {
      mb.push()
        .translate(s * 64, 0, 132)
        .rotateY(s > 0 ? -Math.PI / 2 : Math.PI / 2);
      steps(mb, -6, 6, -4, 1.6, T1, F, {}, lod);
      mb.pop();
    }
    mb.push().translate(60, 0, -156).rotateY(Math.PI);
    steps(mb, -7.4, 7.4, -6, 6.5, T1, 0, {}, lod);
    if (near)
      for (const s of [1, -1])
        sweep(
          mb,
          [
            [s * 7.76, T1, -6.3],
            [s * 7.76, T1, -6],
            [s * 7.76, 0, 6.5],
            [s * 7.76, 0, 7.4],
          ],
          [
            [-0.38, -1.2, HC.stoneWarm, M.STONE],
            [-0.38, 0.26],
            [0.38, 0.26],
            [0.38, -1.2],
          ],
        );
    mb.use(HC.granite, M.STONE).box(-7.4, -2, 6.5, 7.4, 0, 8.6, 'xXYZ');
    mb.pop();
    // ---------------------------------------------------------------- inner ward
    const HON = [
      [-131, -108],
      [52, -108],
      [52, -90],
      [68, -90],
      [68, -108],
      [131, -108],
      [131, -40],
      [123, -40],
      [123, 20],
      [131, 20],
      [131, 80],
      [10, 80],
      [10, 46],
      [-10, 46],
      [-10, 80],
      [-131, 80],
      [-131, 20],
      [-124, 20],
      [-124, -50],
      [-131, -50],
    ];
    sw(HON, -1, T2, { batter: 4, skip: [2, 12] });
    const kx = -40,
      kz = -42;
    const cuts = [
      [52, -108, 68, -90, null],
      [-10, 46, 10, 80, null],
      [-131, -50, -124, 20, null],
      [123, -40, 131, 20, null],
    ];
    if (!near)
      ground(mb, T2, [
        [-131, -108, 131, 80, GRAVEL, M.GRAVEL],
        [-124, -108, -78, -20, LAWN, M.GRASS],
        [-124, 4, -10, 80, LAWN, M.GRASS],
        [10, 4, 123, 80, LAWN2, M.GRASS],
        [-78, -108, 52, -90, LAWN, M.GRASS],
        ...cuts,
      ]);
    else
      ground(mb, T2, [
        [-131, -108, 131, 80, GRAVEL, M.GRAVEL],
        [-125, -102, -78, -20, LAWN, M.GRASS],
        [-125, 8, -30, 73, LAWN, M.GRASS],
        [-24, 60, -14, 73, LAWN, M.GRASS],
        [14, 52, 125, 73, LAWN, M.GRASS],
        [84, -102, 125, -86, LAWN, M.GRASS],
        [-74, -102, 48, -88, LAWN, M.GRASS],
        [22, 14, 125, 52, LAWN2, M.GRASS],
        [-4, -88, 4, 46, PATH, M.STONE],
        [-78, -4, 22, 4, PATH, M.STONE],
        [-84, 4, -78, 73, PATH, M.STONE],
        [4, 8, 125, 13, PATH, M.STONE],
        [57, -90, 63, 8, PATH, M.STONE],
        [54, 18, 62, 52, 0xf1ece0, M.GRAVEL],
        [62, 18, 118, 24, 0xf1ece0, M.GRAVEL],
        ...cuts,
      ]);
    // south gate: bridge, passage, stairs
    mb.use(HC.stoneWarm, M.STONE).box(-11, -1, 82, 11, F, 84.4, 'xXZ');
    ground(mb, F, [[-11, 46, 11, 84.4, 0xcfd2d0, M.STONE]]);
    steps(mb, -10, 10, 46, 66, T2, F, { sides: '' }, lod);
    vermilionBridge(
      mb,
      0,
      108.2,
      84.2,
      F + 0.02,
      F + 0.02,
      { w: 8.4, c: 1.1, hex: 0x8a6c58, deck: HC.woodPale, foot: -0.5, cap: 0x8fa89c, piers: 4 },
      lod,
    );
    towerGate(mb, 0, 74.5, F, T2, 9.2, { text: '霁海城' }, lod);
    // north gate with the red bridge
    mb.use(HC.stoneWarm, M.STONE).box(51, -1, -112.4, 69, T1, -110, 'xXz');
    ground(mb, T1, [[51, -112.4, 69, -90, 0xcfd2d0, M.STONE]]);
    mb.push().translate(60, 0, -97).rotateY(Math.PI);
    steps(mb, -8, 8, -7, 6, T2, T1, { sides: '' }, lod);
    mb.pop();
    vermilionBridge(mb, 60, -112.2, -136.2, T1 + 0.02, T1 + 0.02, { w: 5.4, c: 2.0, foot: -0.5 }, lod);
    towerGate(mb, 60, -104.6, T1, T2, 7.6, { dir: -1, len: 11, deep: 3.9, big: false }, lod);
    // ramparts: plaster walls with loopholes, galleries, corner turrets
    const e = 1.1,
      wl = (pts, o) =>
        plasterWall(mb, pts, T2, { tile: HC.copper, ridge: HC.copperRidge, loops: 2.6, h: 2.4, ribs: 1.1, ...o }, lod);
    wl([
      [-131 + e, 66],
      [-131 + e, 20 + e],
      [-124 + e, 20 + e],
      [-124 + e, -50 - e],
      [-131 + e, -50 - e],
      [-131 + e, -96],
    ]);
    wl([
      [131 - e, -96],
      [131 - e, -40 - e],
      [123 - e, -40 - e],
      [123 - e, 20 + e],
      [131 - e, 20 + e],
      [131 - e, 66],
    ]);
    wl([
      [-118, -108 + e],
      [48.98, -108 + e],
    ]);
    wl([
      [71.02, -108 + e],
      [118, -108 + e],
    ]);
    for (const s of [1, -1])
      wl(
        [
          [s * 15.03, 76],
          [s * 20.98, 76],
        ].sort((p, q) => p[0] - q[0]),
        { loops: 0 },
      );
    const gal = (x0, x1, z) => {
      const cx = (x0 + x1) / 2,
        a = (x1 - x0) / 2;
      mb.push().translate(cx, 0, z).setSeed(17);
      const R = curvedRoof(
        mb,
        {
          ...ROOF,
          y: T2 + 4.3,
          a,
          b: 4.2,
          type: 'gable',
          gs: 0,
          rise: 2.5,
          over: 1.2,
          lift: 0,
          rib: 1.05,
          disc: null,
          rafter: 1.8,
          flat: true,
          rw: 0.6,
          rh: 0.6,
          orn: null,
          lattice: false,
        },
        lod,
      );
      storey(
        mb,
        a,
        3.0,
        T2,
        R.wallTop,
        { nA: Math.round(a / 3), nB: 0, winH: 1.2, winY: 1.5, boards: 1.2, minor: true },
        lod,
      );
      mb.pop();
    };
    gal(-115.2, -21, 74.2);
    gal(21, 115.2, 74.2);
    const turret = (x, z, three, seed) =>
      tower(
        mb,
        {
          x,
          z,
          y: T2,
          seed,
          tiers: three
            ? [
                { a: 7, b: 6.4, h: 4.2, rise: 1.8, nA: 4, nB: 3, boards: 1.2, winY: 1.5, slits: true },
                { a: 5.6, b: 5, h: 3.3, rise: 1.9, nA: 3, nB: 2 },
                { a: 4, b: 3.4, h: 3.1, nA: 2, nB: 2, winW: 1.6 },
              ]
            : [
                { a: 6.6, b: 6, h: 4.2, rise: 2, nA: 3, nB: 3, boards: 1.2, winY: 1.5 },
                { a: 4.8, b: 4.2, h: 3.4, nA: 2, nB: 2 },
              ],
          top: { rise: three ? 3.4 : 3.6, inset: 2.6, axis: seed % 2 ? 'x' : 'z' },
          dormers: [{ tier: 0, sides: [seed % 2 ? 0 : 1, seed % 2 ? 2 : 3], kind: 'chidori', hw: 2.8, rise: 2.3 }],
          fish: 1.3,
        },
        lod,
      );
    turret(-122.5, 72, true, 21);
    turret(122.5, 72, true, 22);
    turret(-122.5, -100, false, 23);
    turret(122.5, -100, false, 24);
    // ---------------------------------------------------------------- the keep on its platform, small keep and gallery between them
    sw(rectPoly(kx - 21, kz - 18.6, kx + 21, kz + 18.6), T2 - 0.5, T3, { batter: 3.6 });
    mb.use(PATH, M.STONE).push().translate(0, T3, 0);
    ground(mb, 0, [
      [kx - 21, kz - 18.6, kx + 21, kz + 18.6, 0xd9d4c6, M.GRAVEL],
      [kx - 18.2, kz - 15.8, kx + 18.2, kz + 15.8, null],
    ]);
    mb.pop();
    tower(
      mb,
      {
        x: kx,
        z: kz,
        y: T3,
        seed: 40,
        rib: 0.72,
        minor: false,
        fish: 2.35,
        top: { rise: 5.5, inset: 3.3 },
        tiers: [
          {
            a: 17.8,
            b: 15.4,
            h: 5.7,
            rise: 2.2,
            over: 2.1,
            nA: 8,
            nB: 6,
            winW: 2.2,
            winY: 1.7,
            winH: 1.8,
            slits: true,
          },
          {
            a: 15.7,
            b: 13.3,
            h: 3.9,
            rise: 2.8,
            over: 2.1,
            nA: 7,
            nB: 5,
            winW: 2.1,
            winY: 1.0,
            winH: 1.7,
            skip: { 0: 0, 2: 0, 1: 3.4, 3: 3.4 },
          },
          { a: 12.6, b: 10.2, h: 3.8, rise: 2.7, over: 2.0, nA: 6, nB: 4, winY: 1.0, winH: 1.6, skip: { 0: 5, 2: 5 } },
          {
            a: 9.8,
            b: 7.4,
            h: 3.3,
            rise: 2.1,
            over: 1.9,
            nA: 5,
            nB: 3,
            winY: 0.9,
            winH: 1.4,
            skip: { 0: 2.2, 2: 2.2, 1: 2, 3: 2 },
          },
          { a: 7.8, b: 5.4, h: 4.3, over: 2.2, gallery: true },
        ],
        dormers: [
          { tier: 0, sides: [0, 2], kind: 'chidori', hw: 4.4, rise: 3.0, x: 8.4 },
          { tier: 0, sides: [1, 3], kind: 'chidori', hw: 5.4, rise: 3.6 },
          { tier: 1, sides: [0, 2], kind: 'chidori', hw: 7.6, rise: 5.2 },
          { tier: 2, sides: [1, 3], kind: 'chidori', hw: 4.2, rise: 3.2 },
          { tier: 2, sides: [0, 2], kind: 'kara', hw: 3.9, rise: 2.0 },
        ],
      },
      lod,
    );
    if (near)
      for (const [i, j] of [
        [1, 1],
        [1, -1],
        [-1, 1],
        [-1, -1],
      ]) {
        mb.use(HC.white, M.PLASTER);
        const X = kx + i * 17.8,
          Z = kz + j * 15.4;
        for (const [w, d, ox, oz] of [
          [2.4, 0.7, -1.4 * i, 0.3 * j],
          [0.7, 2.4, 0.3 * i, -1.4 * j],
        ])
          mb.cbox(X + ox, T3 + 0.7, Z + oz, w, 1.5, d, 'xXyYzZ');
      } // stone drops at the corners
    const sx = kx + 40,
      sz = kz + 6;
    sw(
      [
        [sx - 11, sz - 9.6],
        [sx + 9.6, sz - 9.6],
        [sx + 9.6, sz + 9.6],
        [sx - 11, sz + 9.6],
      ],
      T2 - 0.5,
      T2 + 5.5,
      { batter: 2.4 },
    );
    ground(mb, T2 + 5.5, [[sx - 11, sz - 9.6, sx + 9.6, sz + 9.6, 0xd9d4c6, M.GRAVEL]]);
    tower(
      mb,
      {
        x: sx,
        z: sz,
        y: T2 + 5.5,
        seed: 41,
        minor: !!lod,
        fish: 1.5,
        top: { rise: 3.9, inset: 2.7 },
        tiers: [
          { a: 7.6, b: 7, h: 4.4, rise: 1.9, nA: 3, nB: 3, slits: true, skip: { 0: 1 } },
          { a: 6, b: 5.4, h: 3.5, rise: 2, nA: 3, nB: 2 },
          { a: 4.4, b: 3.8, h: 3.3, nA: 2, nB: 2 },
        ],
        dormers: [
          { tier: 0, sides: [1, 3], kind: 'chidori', hw: 3, rise: 2.5 },
          { tier: 1, sides: [0, 2], kind: 'kara', hw: 2.5, rise: 1.4 },
        ],
      },
      lod,
    );
    mb.push()
      .translate(kx + 27, 0, sz - 1)
      .setSeed(42);
    mb.use(HC.stone, M.TATAMI_STONE).box(-6.2, T2, -4.6, 6, T2 + 5.5, 4.6, 'zZ');
    {
      const R = curvedRoof(
        mb,
        {
          ...ROOF,
          y: T2 + 10.4,
          a: 5.8,
          b: 5.2,
          type: 'gable',
          gs: 0,
          rise: 2.7,
          over: 1.4,
          lift: 0,
          rib: 0.55,
          orn: null,
          lattice: false,
          rw: 0.6,
          rh: 0.6,
        },
        lod,
      );
      storey(mb, 5.8, 3.8, T2 + 5.5, R.wallTop, { nA: 3, nB: 0, winY: 1.6, minor: true }, lod);
    }
    mb.pop();
    // entrance stairs of the keep
    mb.push().translate(sx, 0, 0);
    steps(mb, -3, 3, sz + 9.62, sz + 21.5, T2 + 5.5, T2 + 0.02, {}, lod);
    if (near) {
      mb.use(HC.stoneWarm, M.STONE);
      for (const s of [1, -1])
        sweep(
          mb,
          [
            [s * 3.3, T2 + 5.5, sz + 9.2],
            [s * 3.3, T2 + 0.1, sz + 21.4],
          ],
          [
            [-0.3, -5.6],
            [-0.3, 0.55],
            [0.3, 0.55],
            [0.3, -5.6],
          ],
        );
      doorLeaf(mb, -1.6, sz + 7, 1.6, sz + 7, T2 + 5.52, T2 + 8.6);
    }
    mb.pop();
    // ---------------------------------------------------------------- palace, stepped like a flight of geese, and its garden
    hall(mb, 40, -12, T2, 11, 8.5, { porch: 0, rise: 7, seed: 51 }, lod);
    hall(mb, 78, -34, T2, 13, 9.5, { rise: 7.6, h: 5, seed: 52 }, lod);
    hall(mb, 106, -10, T2, 8, 10.5, { axis: 'z', h: 4.6, seed: 53 }, lod);
    hall(mb, 104, -70, T2, 11, 8, { seed: 54 }, lod);
    hall(mb, 36, -52, T2, 9, 11, { axis: 'z', seed: 55 }, lod);
    const cor = (x0, z0, x1, z1) => {
      const ax = Math.abs(x1 - x0) > Math.abs(z1 - z0) ? 'x' : 'z',
        a = Math.abs(x1 - x0) / 2,
        b = Math.abs(z1 - z0) / 2,
        cx = (x0 + x1) / 2,
        cz = (z0 + z1) / 2,
        w = 1.6;
      curvedRoof(
        mb,
        {
          x: cx,
          z: cz,
          y: T2 + 3.5,
          a: ax === 'x' ? a : w + 0.9,
          b: ax === 'x' ? w + 0.9 : b,
          axis: ax,
          type: 'gable',
          gs: 0.2,
          rise: 1.5,
          over: 0.9,
          lift: 0,
          th: 0.24,
          hex: HC.bark,
          ridge: HC.barkRidge,
          mat: M.ROOF_SHINGLE,
          soffit: HC.woodPale,
          fascia: HC.wood,
          board: HC.wood,
          orn: null,
          lattice: false,
          rib: 0,
          rafter: 0,
          flat: true,
          ceiling: true,
          rw: 0.4,
          rh: 0.4,
        },
        lod,
      );
      if (near)
        mb.use(HC.woodPale, M.WOOD).cbox(
          cx,
          T2 + 0.55,
          cz,
          ax === 'x' ? 2 * a : 2 * w,
          0.25,
          ax === 'x' ? 2 * w : 2 * b,
          'xXyYzZ',
        );
      if (near) {
        mb.use(HC.woodDark);
        const L = ax === 'x' ? a : b,
          n = Math.max(1, Math.round(L / 1.4));
        for (let i = 0; i <= n; i++)
          for (const s of [1, -1]) {
            const q = -L + 0.3 + (i * (2 * L - 0.6)) / n;
            mb.cbox(
              cx + (ax === 'x' ? q : s * (w - 0.12)),
              T2 - 0.05,
              cz + (ax === 'x' ? s * (w - 0.12) : q),
              0.18,
              3.35,
              0.18,
              'xXzZ',
            );
          }
      }
    };
    cor(53, -19, 63.2, -19);
    cor(93.2, -30, 99, -30);
    cor(100, -60, 100, -45.2);
    cor(47.2, -47, 63.4, -47);
    // pond with islands, bridge, tea house, raked gravel, stepping stones
    const pond = Array.from({ length: near ? 30 : 12 }, (_, i, a = (i / (near ? 30 : 12)) * Math.PI * 2) => [
      88 + Math.cos(a) * (19 + 3.5 * Math.sin(2 * a + 1) + 2 * Math.cos(3 * a)),
      37 + Math.sin(a) * (9.5 + 2.2 * Math.cos(2 * a) + 1.4 * Math.sin(3 * a)),
    ]);
    mb.use(0xb7bdb8, M.STONE);
    prismRing(mb, pond, 0.7, T2 - 0.2, T2 + 0.3);
    mb.use(0x6fbcec, M.WATER_STILL).poly(pond, T2 + 0.14);
    if (near) {
      for (let i = 0; i < 22; i++) {
        const a = st.f(0, 6.28),
          p = offsetPoly(pond, 1.3)[Math.floor((a / 6.29) * 30)];
        mb.use(st.pick([0xaab2b2, 0xbcbdb6, 0x9fa9ad]), M.STONE).sphere(p[0], T2 + 0.15, p[1], st.f(0.35, 0.9), 6, 4, {
          sy: st.f(0.6, 1),
        });
      }
      for (const [x, z, r] of [
        [80, 36, 2.6],
        [96, 40, 3.2],
      ]) {
        mb.use(HC.stoneDark, M.STONE).sphere(x, T2 - 0.1, z, r, 12, 6, { sy: 0.24 });
        mb.use(LAWN2, M.GRASS).sphere(x, T2 + 0.15, z, r * 0.82, 12, 5, { sy: 0.3, half: true });
        cloudPine(mb, x, T2 + 0.6, z, r * 1.7, st);
      }
      for (let i = 0; i < 11; i++)
        mb.use(0xcfd0c8, M.STONE).cyl(66 + Math.sin(i * 0.7) * 1.2, T2 - 0.1, 27 + i * 1.7, st.f(0.38, 0.55), 0.16, 8);
      for (let i = 0; i < 9; i++) {
        mb.use(0xded8c8);
        mb.box(63 + 0, T2 - 0.1, 18.55 + i * 0.6, 117, T2 + 0.03, 18.75 + i * 0.6, 'zZY');
      }
    }
    vermilionBridge(mb, 88, 50, 25.4, T2 + 0.15, T2 + 0.15, { w: 2.6, c: 1.5, foot: T2 - 0.2, piers: 3 }, lod);
    hall(mb, 114, 58, T2, 3.4, 3.4, { h: 3.5, rise: 3.2, seed: 58 }, lod);
    hall(mb, -98, 40, T2, 7, 5, { h: 4, seed: 59 }, lod);
    if (near) basin(mb, -22, T2, 14, Math.PI / 2, { tile: HC.copper, ridge: HC.copperRidge }, lod);
    // planted beds with stone rims around the palace and along the axis
    for (const [x0, z0, x1, z1] of [
      [10, -72, 22, -20],
      [68, -80, 88, -52],
      [22, 0, 52, 6],
      [64, -14, 92, -2],
      [8, 14, 18, 44],
      [-74, -70, -66, -14],
    ]) {
      if (!near) mb.use(LAWN2, M.GRASS).box(x0, T2, z0, x1, T2 + 0.3, z1, 'Y');
      else {
        mb.use(0xd2d0c6, M.STONE).box(x0, T2, z0, x1, T2 + 0.22, z1, 'xXzZ');
        ground(mb, T2 + 0.22, [
          [x0, z0, x1, z1, 0xd2d0c6, M.STONE],
          [x0 + 0.4, z0 + 0.4, x1 - 0.4, z1 - 0.4, LAWN2, M.GRASS],
        ]);
      }
      const n = Math.round(((x1 - x0) * (z1 - z0)) / 85);
      for (let i = 0; i < n; i++) {
        const lx = x1 - x0 > z1 - z0,
          t = (i + 0.5) / n,
          x = lx ? x0 + (x1 - x0) * t : tr.f(x0 + 3, x1 - 3),
          z = lx ? tr.f(z0 + 2, z1 - 2) : z0 + (z1 - z0) * t;
        tree(
          tr.pick(['tree_pine', 'tree_round_s', 'tree_sakura', 'tree_round_s']),
          x,
          T2 + 0.2,
          z,
          tr.f(0.75, 0.95),
          i % 2,
        );
        if (near)
          for (let k = 0; k < 2; k++)
            shrub(mb, tr.f(x0 + 1.2, x1 - 1.2), T2 + 0.2 + k * 0.05, tr.f(z0 + 1.2, z1 - 1.2), tr.f(0.45, 0.9), tr);
      }
    }
    // storehouses in the west ward
    for (const [x, z, s] of [
      [-112, -8, 61],
      [-112, 8, 62],
    ]) {
      mb.push().translate(x, 0, z).setSeed(s);
      const R = curvedRoof(
        mb,
        {
          ...ROOF,
          y: T2 + 5,
          a: 8.4,
          b: 5.2,
          type: 'gable',
          gs: 0.8,
          rise: 3.4,
          over: 1.0,
          lift: 0.1,
          disc: null,
          orn: null,
          lattice: false,
          rw: 0.6,
          rh: 0.6,
        },
        lod,
      );
      storey(mb, 7.6, 4.2, T2, R.wallTop, { nA: 3, nB: 1, winW: 1, winY: 2.8, winH: 1, boards: 1.8, minor: true }, lod);
      if (near) doorLeaf(mb, -1.3, 4.27, 1.3, 4.27, T2 + 0.05, T2 + 2.3);
      mb.pop();
    }
    // ---------------------------------------------------------------- outer turrets and walls on the pad edge
    const oy = T1,
      ot = (x, z, seed) =>
        tower(
          mb,
          {
            x,
            z,
            y: oy,
            seed,
            plain: true,
            tiers: [
              { a: 6, b: 5.4, h: 4, rise: 1.9, nA: 3, nB: 3, boards: 1.2, winY: 1.5 },
              { a: 4.4, b: 3.8, h: 3.2, nA: 2, nB: 2 },
            ],
            top: { rise: 3.3, inset: 2.4, axis: seed % 2 ? 'x' : 'z' },
            dormers: [{ tier: 0, sides: [0, 2], kind: 'chidori', hw: 2.5, rise: 2.1 }],
            fish: 1.2,
          },
          lod,
        );
    ot(-199, 154.5, 31);
    ot(199, 154.5, 32);
    ot(-199, -154.5, 33);
    ot(199, -154.5, 34);
    const ow = (pts) =>
      plasterWall(mb, pts, T1, { tile: HC.copper, ridge: HC.copperRidge, loops: 3.6, ribs: 2.7 }, lod);
    ow([
      [62, 161.4],
      [191, 161.4],
    ]);
    ow([
      [-191, 161.4],
      [-62, 161.4],
    ]);
    ow([
      [206.4, 147],
      [206.4, -147],
    ]);
    ow([
      [-206.4, -147],
      [-206.4, 147],
    ]);
    ow([
      [-191, -161.4],
      [49, -161.4],
    ]);
    ow([
      [71, -161.4],
      [191, -161.4],
    ]);
    // ---------------------------------------------------------------- groves of the outer ward: irregular, thicker towards the outside
    for (let i = 0, n = 0; i < 700 && n < 120; i++) {
      const x = tr.f(-203, 203),
        z = tr.f(-157, 157),
        ax = Math.abs(x);
      if (ax < 74 && z > 100) continue;
      const inMoat = ax < 163 && z < 112 && z > -140;
      if (
        inMoat ||
        Math.abs(ax - 182.2) < 5 ||
        (Math.abs(z + 149.7) < 4.5 && ax < 186) ||
        (Math.abs(z - 132) < 5 && ax < 186) ||
        Math.abs(x - 60) < 14 ||
        (ax > 188 && Math.abs(z) > 143)
      )
        continue;
      if (!free(x, z) || placed.some((p) => Math.hypot(p[0] - x, p[1] - z) < 7.5)) continue;
      placed.push([x, z]);
      n++;
      const k = tr.weighted(['forest_tree', 'tree_round_s', 'tree_pine', 'tree_sakura'], [6, 3, 1.5, 2]),
        s = k === 'forest_tree' ? tr.f(0.55, 0.85) : tr.f(0.9, 1.25);
      if (near) out.inst(k, x, T1, z, tr.f(0, 6.28), s, tr.i(0, 200));
      else if (k !== 'tree_round_s' && n % 2) out.inst('forest_tree', x, T1, z, tr.f(0, 6.28), 0.6, tr.i(0, 200));
    }
    // martial arts hall in the east, rest house in the west, museum in the south-east, flower garden in the south-west
    const blue = { hex: HC.copper, ridge: HC.copperRidge, mat: M.ROOF_TILE };
    hall(mb, 170, 6, T1, 6, 12, { axis: 'z', h: 4.8, seed: 71, porch: 3, ...blue }, lod);
    hall(mb, -170, 32, T1, 5, 9, { axis: 'z', h: 4, seed: 72, porch: 1 }, lod);
    hall(mb, 118, 147, T1, 15, 6.5, { h: 4.8, seed: 73, ...blue }, lod);
    for (let i = 0; i < 6; i++)
      for (let j = 0; j < 2; j++) {
        const x = -143 + i * 10,
          z = 142 + j * 10.5,
          c = [0xf2a9c0, 0xb59be0, 0xf7d774, 0xf8f0e6, 0xe9788e, 0x8fb4ec][(i + j * 2) % 6];
        mb.use(0x5ba35a, M.LEAVES).box(x - 4.1, T1 - 0.05, z - 3.6, x + 4.1, T1 + 0.42, z + 3.6, near ? 'xXzZY' : '');
        if (near) {
          mb.use(c, M.LEAVES);
          for (let k = 0; k < 5; k++) {
            const v = ((k * 7 + i * 3) % 5) * 5 - 10,
              q = [16, 8, 0].map((b) => Math.min(250, ((c >> b) & 255) + v));
            mb.use((q[0] << 16) | (q[1] << 8) | q[2], M.LEAVES);
            const g = T1 + 0.4,
              zz = z - 2.8 + k * 1.4;
            sweep(
              mb,
              [
                [x - 3.8 + (k % 2) * 0.3, g, zz],
                [x + 3.5 + (k % 2) * 0.3, g, zz],
              ],
              [
                [-0.5, 0],
                [-0.42, 0.26],
                [-0.16, 0.42],
                [0.16, 0.42],
                [0.42, 0.26],
                [0.5, 0],
              ],
            );
          }
        } else mb.use(c, M.LEAVES).box(x - 3.7, T1 + 0.4, z - 3.2, x + 3.7, T1 + 0.8, z + 3.1, 'Y');
      }
    // landing stage and boats in the moat
    mb.use(HC.woodPale, M.WOOD).box(142.5, 0.55, 93, 158.4, 0.8, 97, near ? 'xXyYzZ' : 'Y');
    for (const [x, z, a, roof] of [
      [146, 90.6, 1.5, 0xf4ecd8],
      [152.8, 90.8, 1.62, null],
      [145.4, 99.6, 1.7, null],
      [152.2, 99.8, 1.5, 0xe45a48],
      [40, 97, 1.2, 0xf4ecd8],
      [-86, 92, 1.9, null],
      [-146, -30, 0.1, 0x6fa0d6],
      [147, -60, 0.25, 0xf4ecd8],
      [-60, -121, 1.45, null],
    ])
      if (near || (roof && x > 140)) rowboat(mb, x, W + 0.08, z, a, { hex: roof ? 0xa9744c : 0xc08a5c, roof }, lod);
    if (near) {
      mb.use(HC.woodDark);
      for (let i = 0; i < 5; i++) for (const q of [93.3, 96.7]) mb.cyl(143.2 + i * 3.6, -0.6, q, 0.14, 1.9, 7);
      mb.push()
        .translate(156, 0, 95)
        .rotateY(-Math.PI / 2);
      steps(mb, -1.6, 1.6, -2.4, 2.6, T1, 0.82, { hex: HC.woodPale, mat: M.WOOD, rise: 0.22 });
      mb.pop();
      parasol(mb, 145, 0.8, 95, 0);
    }
    // ---------------------------------------------------------------- planting, lanterns, people-scale things
    for (let i = 0; i < 9; i++)
      for (const s of [1, -1]) {
        tree('tree_sakura', s * 171, T1, -112 + i * 26, 1.05, i % 2 === 0);
        if (i % 4 === 1) tree('tree_sakura', s * 197, T1, -100 + i * 26, 0.95, 1);
        else tree('tree_pine', s * 196, T1, -108 + i * 27, 1, 0);
      }
    for (let i = 0; i < 8; i++)
      for (const s of [1, -1]) {
        tree(i % 3 ? 'tree_sakura' : 'tree_pine', s * (78 + i * 14), T1, 119 + (i % 2) * 4, 1, i % 2);
        tree('tree_sakura', s * (80 + i * 14), T1, 147 + (i % 2) * 5, 0.95, i % 4 === 0);
      }
    for (let i = 0; i < 14; i++) {
      const x = -172 + i * 24;
      if (Math.abs(x - 60) < 16) continue;
      tree(i % 2 ? 'tree_pine' : 'tree_zelkova', x, T1, -142.5 + (i % 2) * -13, 0.9, i % 3 === 0);
    }
    for (const [x, z, k] of [
      [-116, 60, 0],
      [-104, 22, 1],
      [-92, 60, 0],
      [-70, 62, 0],
      [-70, 22, 1],
      [-56, 40, 0],
      [-44, 62, 0],
      [-40, 22, 0],
      [-118, -34, 1],
      [-96, -40, 1],
      [-116, -56, 0],
      [-96, -66, 1],
      [-112, -84, 1],
      [-88, -90, 0],
      [-60, -94, 1],
      [-30, -96, 0],
      [-8, -97, 1],
      [28, -96, 1],
      [96, -97, 1],
      [30, 62, 0],
      [46, 66, 0],
      [100, 66, 1],
      [80, 63, 0],
    ])
      tree(k ? 'tree_pine' : 'tree_sakura', x, T2, z, 1.05, 1);
    if (near) {
      const S = rng.fork('stalls'),
        FOOD = [50, 103, 57, 54, 109, 110, 27, 97, 98, 22];
      for (let i = 0; i < 4; i++)
        for (const s of [1, -1])
          stall(mb, s * 54.5, F, 118 + i * 8.6, s > 0 ? -Math.PI / 2 : Math.PI / 2, S, {
            slot: FOOD[i * 2 + (s > 0 ? 1 : 0)],
            hex: S.pick([0xe45a48, 0x4f8fc9, 0xf0b64a, 0x5fae82]),
          }); // booths of the forecourt
      for (let i = 0; i < 4; i++)
        stall(mb, -11 - i * 4.6, T2, -9.2, 0, S, {
          slot: FOOD[(i * 3 + 2) % 10],
          hex: S.pick([0xe45a48, 0x4f8fc9, 0xf0b64a]),
        });
      for (const [x, y, z, a] of [
        [-40, T2, 9, 0],
        [-47, T2, 9.5, 0.4],
        [-33, T2, 10, -0.3],
        [-54, T2, 8.6, 0.1],
        [160.5 - 0.5, T1, 24, 1.6],
        [-161.5, T1, 14, 1.6],
        [-161.5, T1, 50, 1.6],
        [92, T1, 142, 0],
        [92, T1, 152, 0.5],
        [70, T2, 53, 0.4],
        [28, F, 134, 0.5],
        [-28, F, 134, -0.5],
      ])
        parasol(mb, x, y, z, a, { hex: S.pick([0xd9483a, 0xd9483a, 0xf0ead8]) });
      for (const [x, z, k] of [
        [-62, 12, 'tree_ginkgo'],
        [-14, -14, 'tree_sakura'],
        [12, 6, 'tree_sakura'],
        [-66, -78, 'tree_zelkova'],
        [48, 6.2, 'tree_round_s'],
      ])
        if (k !== 'tree_round_s') {
          treeRing(mb, x, T2, z, 1.9);
          P(k, x, T2 + 0.28, z, 0.9);
        }
      for (let i = 0; i < 9; i++)
        banner(mb, 6.5, T2, -14 - i * 7, Math.PI / 2, {
          h: 4.4,
          hex: [0xe2604c, 0xf6f2e8, 0x5f8fd0][i % 3],
          ink: i % 3 === 1 ? HC.redDark : 0xf6f2e8,
          ch: '祭',
        });
      for (const [x, z] of [
        [34, 146],
        [-34, 146],
      ]) {
        treeRing(mb, x, F, z, 2.2);
        P('tree_zelkova', x, F + 0.28, z, 0.95);
      }
      const pines = [
        [30, 30, 6],
        [42, 42, 5],
        [48, 22, 4.6],
        [72, 48, 6.5],
        [106, 30, 5.5],
        [112, 44, 4.6],
        [120, 22, 6],
        [68, 30, 4],
        [-14, 30, 6.5],
        [-18, 44, 5.4],
        [16, 38, 5.6],
        [40, 126, 5.5],
        [-40, 126, 5.5],
        [44, 144, 6.5],
        [-44, 144, 6.5],
      ];
      for (const [x, z, h] of pines) {
        const fy = z > 108 ? F : T2;
        if (fy === F) {
          mb.use(HC.granite, M.STONE).cyl(x, F - 0.05, z, 3.1, 0.45, 20);
          mb.use(LAWN, M.GRASS).cyl(x, F + 0.38, z, 2.75, 0.1, 20);
        }
        cloudPine(mb, x, fy + (fy === F ? 0.4 : 0), z, h, tr);
      }
      for (let i = 0; i < 21; i++) shrub(mb, tr.f(24, 122), T2, tr.f(54, 70), tr.f(0.5, 1.1), tr);
      for (let i = 0; i < 20; i++) shrub(mb, tr.f(-122, -88), T2, tr.f(12, 70), tr.f(0.5, 1.0), tr);
      for (const s of [1, -1]) {
        hedge(mb, s * 16, 112.5, s * 50, 112.5, F, 0.9, 0.9);
        hedge(mb, s * 68.5, 127.6, s * 176, 127.6, T1, 0.8, 0.8);
      }
      for (let i = 0; i < 5; i++)
        for (const s of [1, -1]) {
          stoneLantern(mb, s * 9.6, F, 114 + i * 10, 1.15);
          postLantern(mb, s * 5.6, T2, 40 - i * 13, { s: 1.1, h: 2.7 });
        }
      for (const [x, z] of [
        [24, 48],
        [58, 54],
        [76, 24.8],
        [104, 50],
        [-76, 10],
        [-76, 34],
        [-34, 8],
        [30, 10],
      ])
        stoneLantern(mb, x, T2, z, 1);
      for (let i = 0; i < 7; i++) for (const s of [1, -1]) postLantern(mb, s * 186, T1, -120 + i * 40, { h: 2.6 });
      for (let i = 0; i < 4; i++)
        for (const s of [1, -1]) {
          out.inst('bench', s * 13.2, F, 120 + i * 10, s > 0 ? -Math.PI / 2 : Math.PI / 2);
          out.inst('bench', s * 178.6, T1, -90 + i * 50, s > 0 ? Math.PI / 2 : -Math.PI / 2);
        }
      out.inst('bin', 12.6, F, 116, 0);
      out.inst('bin', -12.6, F, 116, 0);
      // ticket kiosk, notice board, banners on the forecourt
      mb.setSeed(70);
      mb.use(HC.white, M.PLASTER).box(28, F, 118, 34, F + 2.7, 122, 'xXzZ');
      curvedRoof(mb, {
        ...ROOF,
        x: 31,
        z: 120,
        y: F + 2.95,
        a: 4,
        b: 3,
        type: 'gable',
        gs: 0.8,
        rise: 1.6,
        over: 0.9,
        lift: 0.1,
        disc: null,
        rib: 0.45,
        rw: 0.4,
        rh: 0.4,
        orn: null,
        lattice: false,
      });
      mb.color(0x8fb9d8).facade(28.4, 122.05, 33.6, 122.05, F + 0.9, F + 2.1, M.STORE_GLASS, 1.7, 1.2);
      mb.sign('h', 11, 31, F + 2.4, 122.06, 2);
      mb.use(HC.woodDark).cbox(-28, F, 121, 0.16, 2.3, 0.16).cbox(-31, F, 121, 0.16, 2.3, 0.16);
      mb.use(HC.woodPale).box(-31.3, F + 0.9, 121.08, -27.7, F + 2.1, 121.2, 'xXyYzZ');
      mb.use(0xf4efe0).quad([-31, F + 1, 121.24], [-28, F + 1, 121.24], [-28, F + 2, 121.24], [-31, F + 2, 121.24]);
      for (let i = 0; i < 6; i++)
        for (const s of [1, -1])
          banner(mb, s * (18 + i * 6.4), F, 157, 0, { hex: i % 2 ? 0xe2604c : 0x5f8fd0, ch: i % 2 ? '城' : null });
      // castle well
      mb.use(HC.stoneDark, M.STONE);
      lathe(
        mb,
        -60,
        20,
        [
          [1.1, T2 - 0.05],
          [1.1, T2 + 0.8],
          [0.8, T2 + 0.8],
          [0.8, T2 + 0.3],
          [0, T2 + 0.3],
        ],
        12,
      );
      for (const s of [1, -1]) mb.use(HC.woodDark).cbox(-60 + s * 1.4, T2, 20, 0.18, 2.6, 0.18);
      curvedRoof(mb, {
        ...ROOF,
        x: -60,
        z: 20,
        y: T2 + 2.6,
        a: 2.2,
        b: 1.6,
        type: 'gable',
        gs: 0.4,
        rise: 0.9,
        over: 0.8,
        lift: 0.05,
        disc: null,
        rib: 0.4,
        rw: 0.25,
        rh: 0.25,
        hipW: 0.2,
        hipH: 0.18,
        orn: null,
        lattice: false,
        rafter: 0,
        ceiling: true,
      });
      mb.use(HC.woodDark).beam([-61.4, T2 + 2.3, 20], [-58.6, T2 + 2.3, 20], 0.16);
    }
    // solid bodies for walk mode
    B(kx, kz, 46, 41, T2 - 1, 56);
    B(sx, sz, 24, 22, T2 - 1, 34);
    B(kx + 27, sz - 1, 12, 9, T2, 24);
    for (const [x, z, w, d, y] of [
      [40, -12, 22, 17, T2],
      [78, -34, 26, 19, T2],
      [106, -10, 16, 21, T2],
      [104, -70, 22, 16, T2],
      [36, -52, 18, 22, T2],
      [-98, 40, 14, 10, T2],
      [-112, -8, 15, 9, T2],
      [-112, 8, 15, 9, T2],
      [-68, 74.2, 95, 6, T2],
      [68, 74.2, 95, 6, T2],
      [170, 6, 12, 24, T1],
      [-170, 32, 10, 18, T1],
      [118, 147, 30, 13, T1],
    ])
      B(x, z, w, d, y, y + 6);
    for (const [x, z] of [
      [-122.5, 72],
      [122.5, 72],
      [-122.5, -100],
      [122.5, -100],
    ])
      B(x, z, 14, 13, T2, T2 + 14);
    for (const s of [1, -1]) B(s * 7.6, 74.5, 3.4, 9, F, T2);
    // walk mode: levels, gate passages and stairs
    const quad = (x0, z0, x1, z1, y0, y1 = y0) =>
      out.walk([
        [x0, y0, z0],
        [x1, y0, z0],
        [x1, y1, z1],
        [x0, y1, z1],
      ]);
    if (near) {
      quad(-60, 108, 60, 160, F);
      quad(-14, 160, 14, 164.2, F, 0);
      quad(-4, 96, 4, 108.2, F + 1.1, F);
      quad(-4, 84, 4, 96, F, F + 1.1);
      quad(-10, 66, 10, 84.4, F);
      quad(-10, 46, 10, 66, T2, F);
      quad(-131, -108, 52, 46, T2);
      quad(68, -108, 131, 46, T2);
      quad(52, -90, 68, 46, T2);
      quad(-131, 46, -10, 80, T2);
      quad(10, 46, 131, 80, T2);
      quad(159, -162, 207, 162, T1);
      quad(-207, -162, -159, 162, T1);
      quad(-159, -150, 159, -136, T1);
      quad(68, 108, 159, 162, T1);
      quad(-159, 108, -68, 162, T1);
    }
  },
};
