// Neighbourhood parks: block ground of kind 7 with its outline in extras `pocket`. Fifteen layouts by size, quarter and chance; everything follows from the outline,
// so the stage has nothing to store. Items with o are open greens between large houses (gen/lib/park-lawns.mjs: 1 lawn, 2 paved forecourt; n tells apart those on one ground). layout() is pure and also used by verify/parks-test.mjs.
import { ZONES as Z } from '../../core/constants.js';
import { M } from '../../core/matids.js';
import { Rng, hashN, hash01 } from '../../core/rng.js';
import { inPoly, orient, signedArea, lotCorners } from '../../core/geo.js';
import { openGround, groundAt } from '../../core/ground.js';
import { footClear } from './footbridges-geom.js';
import { half } from './parks-drape.js';
import { ccw, minus } from './roads.kit.js';
import { thing } from './parks-put.js';
import { grand, path, overlap, turf } from './parks-big.js';
import { wire } from './parks-lines.js';
import { LINES } from './parks-kinds.js';
import { THINGS, ARMS } from './countryside-fields.js';
const TAU = Math.PI * 2,
  OLD = new Set([Z.OLDTOWN, Z.HERITAGE, Z.POOR].filter((v) => v !== undefined)),
  CITY = new Set([Z.CBD, Z.COMMERCIAL, Z.MIXED, Z.TECH, Z.CIVIC, Z.WATERFRONT].filter((v) => v !== undefined)),
  ESTATE = new Set([Z.DANCHI].filter((v) => v !== undefined));
/** Free radius a thing needs. */
export const NEED = {
  park_swing: 3.3,
  park_slide: 2.9,
  park_combo: 4.9,
  park_octopus: 5,
  park_dome: 2.6,
  park_sandpit: 2.6,
  park_seesaw: 2.3,
  park_bars: 2.8,
  park_spring: 1,
  park_tires: 2.3,
  park_wisteria: 3.6,
  park_wc: 2.7,
  park_stone: 1.2,
  park_hokora: 2.2,
  park_fountain: 3.4,
  park_foodtruck: 3,
  park_umbrella: 1.5,
  park_table: 1.4,
  flowerbed: 1.4,
  park_sculpt: 1.3,
};
export const LAYOUTS = {
  classic: ['park_swing', 'park_slide', 'park_sandpit', 'park_spring', 'park_spring'],
  octopus: ['park_octopus', 'park_sandpit', 'park_swing', 'park_spring'],
  climb: ['park_dome', 'park_bars', 'park_swing', 'park_tires'],
  castle: ['park_combo', 'park_swing', 'park_spring', 'park_spring', 'park_sandpit'],
  field: ['park_bars', 'park_swing'],
  court: ['park_spring', 'park_table'],
  arbour: ['park_wisteria', 'flowerbed', 'flowerbed', 'flowerbed', 'park_table'],
  shrine: ['park_hokora', 'park_stone', 'park_spring'],
  toddler: ['park_sandpit', 'park_spring', 'park_spring', 'park_spring', 'park_seesaw'],
  blossom: ['park_table', 'park_table', 'park_seesaw'],
  water: ['park_fountain', 'flowerbed', 'flowerbed', 'park_umbrella', 'park_umbrella'],
  market: ['park_foodtruck', 'park_foodtruck', 'park_umbrella', 'park_umbrella', 'park_umbrella', 'park_umbrella'],
  lawn: ['park_slide', 'park_table', 'park_seesaw'],
  corner: ['park_stone', 'flowerbed'],
  square: ['park_sculpt', 'flowerbed', 'flowerbed', 'park_umbrella'],
};
/** Distance from a rectangle [x, z, yaw, w, d]. */
const lotDist = (l, x, z) => {
  const dx = x - l[0],
    dz = z - l[1],
    c = Math.cos(l[2]),
    s = Math.sin(l[2]);
  return Math.hypot(
    Math.max(0, Math.abs(dx * c - dz * s) - l[3] / 2),
    Math.max(0, Math.abs(dx * s + dz * c) - l[4] / 2),
  );
};
const edgeDist = (R, x, z) => {
  let d = 1e9;
  for (let i = 0; i < R.length; i++) {
    const a = R[i],
      b = R[(i + 1) % R.length],
      dx = b[0] - a[0],
      dz = b[1] - a[1],
      t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1e-9)));
    d = Math.min(d, Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t));
  }
  return d;
};
/** Is the ground of this park grass (src/layers/blocks.js paints it so)? */
const isGrass = (it) => Math.abs((Math.round(it.x) * 7 + Math.round(it.z) * 13) | 0) % 3 === 1;
/** Plan of one small park: { kind, things [[id, x, z, yaw, scale]], trees [[id, x, z, scale]], gates [[x, z, dx, dz]], lines [[kind, points]], floor [[kind, polygon]] } in world metres. */
export function layout(it, { lots = [], blocked = null, grass = isGrass(it) } = {}) {
  const o = { kind: 'corner', things: [], trees: [], gates: [], lines: [], floor: [] };
  if (!it?.ring || it.ring.length < 3) return o;
  let R = it.ring.map((q) => [q[0], q[1], q[3] ?? 0]);
  if (signedArea(R) < 0) {
    const L = R.map((q) => q[2]);
    R = R.slice().reverse();
    R = R.map((q, i) => [q[0], q[1], L[(2 * R.length - 2 - i) % R.length]]);
  }
  const n = R.length,
    A = Math.abs(signedArea(R)),
    rng = new Rng(hashN(Math.round(it.x), Math.round(it.z), it.n === undefined ? 77 : 78 + it.n)),
    z = it.zn,
    city = it.o ? it.o === 2 : CITY.has(z);
  // the middle: farthest place from the outline
  let x0 = 1e9,
    z0 = 1e9,
    x1 = -1e9,
    z1 = -1e9;
  for (const q of R) {
    x0 = Math.min(x0, q[0]);
    x1 = Math.max(x1, q[0]);
    z0 = Math.min(z0, q[1]);
    z1 = Math.max(z1, q[1]);
  }
  let C = [it.x, it.z, 0];
  const s = Math.max(2, Math.max(x1 - x0, z1 - z0) / 16);
  for (let x = x0 + s / 2; x < x1; x += s)
    for (let y = z0 + s / 2; y < z1; y += s)
      if (inPoly(R, x, y)) {
        let d = edgeDist(R, x, y);
        if (d <= C[2]) continue;
        for (const l of lots) d = Math.min(d, lotDist(l, x, y));
        if (d > C[2]) C = [x, y, d];
      }
  if (C[2] < 1.4) {
    o.kind = 'strip';
    return o;
  }
  // entrances: middle of the longest street sides, two for anything but the smallest
  const S = [];
  for (let i = 0; i < n; i++) {
    const a = R[i],
      b = R[(i + 1) % n],
      l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (l > 0.05) S.push({ a, b, l, dx: (b[0] - a[0]) / l, dz: (b[1] - a[1]) / l, st: a[2] >= 0 });
  }
  const st = S.filter((e) => e.st && e.l > 3.4).sort((p, q) => q.l - p.l);
  for (const [e, f] of st.flatMap((e) =>
    e.l > 34
      ? [
          [e, 0.22],
          [e, 0.8],
        ]
      : [[e, 0.5]],
  )) {
    if (o.gates.length >= (A < 400 ? 1 : A < 2600 ? 2 : A < 9000 ? 3 : A < 18000 ? 4 : 6)) break;
    const g = [e.a[0] + (e.b[0] - e.a[0]) * f, e.a[1] + (e.b[1] - e.a[1]) * f, -e.dz, e.dx];
    if (
      !o.gates.some((q) => Math.hypot(q[0] - g[0], q[1] - g[1]) < 14) &&
      inPoly(R, g[0] + g[2] * 2.5, g[1] + g[3] * 2.5)
    )
      o.gates.push(g);
  }
  if (!o.gates.length && st[0]) {
    const e = st[0];
    o.gates.push([(e.a[0] + e.b[0]) / 2, (e.a[1] + e.b[1]) / 2, -e.dz, e.dx]);
  }
  if (o.gates.length < 2 && A >= 400)
    for (const e of st)
      for (const f of [0.2, 0.8]) {
        const g = [e.a[0] + (e.b[0] - e.a[0]) * f, e.a[1] + (e.b[1] - e.a[1]) * f, -e.dz, e.dx];
        if (o.gates.length < 2 && !o.gates.some((q) => Math.hypot(q[0] - g[0], q[1] - g[1]) < 6)) o.gates.push(g);
      }
  let pick = it.o
    ? it.o === 2
      ? rng.pick(['water', 'square', 'market', 'water', 'arbour'])
      : rng.pick(['arbour', 'blossom', 'water', 'arbour', 'blossom', 'court', 'square'])
    : A < 330 || C[2] < 5
      ? OLD.has(z)
        ? 'corner'
        : rng.pick(['corner', 'toddler', 'shrine'])
      : CITY.has(z)
        ? rng.pick(['water', 'market', 'square', 'arbour', 'court', 'blossom'])
        : ESTATE.has(z)
          ? rng.pick(['lawn', 'classic', 'castle', 'climb', 'arbour', 'field'])
          : OLD.has(z)
            ? rng.pick(['shrine', 'classic', 'arbour', 'toddler', 'blossom', 'climb'])
            : rng.pick([
                'classic',
                'classic',
                'octopus',
                'climb',
                'castle',
                'field',
                'court',
                'arbour',
                'toddler',
                'blossom',
                'shrine',
                'lawn',
              ]);
  o.kind = pick;
  const used = lots.map((l) => [l[0], l[1], Math.hypot(l[3], l[4]) / 2 + 0.6]),
    big = A > 3200 && C[2] > 11,
    free = (x, y, r, m = 0.9) =>
      inPoly(R, x, y) &&
      edgeDist(R, x, y) > r + m &&
      used.every((q) => Math.hypot(q[0] - x, q[1] - y) > q[2] + r + 0.5) &&
      o.gates.every((g) => {
        const u = x - g[0],
          v = y - g[1],
          along = u * g[2] + v * g[3],
          side = Math.abs(-u * g[3] + v * g[2]);
        return along > 9 || along < -2 || side > r + 1.4;
      }),
    add = (id, x, y, yaw, sc = 1, r = NEED[id] ?? 0.8) => {
      used.push([x, y, r]);
      o.things.push([id, x, y, yaw, sc]);
    };
  const put = (id, r = NEED[id] ?? 0.9, sc = 1, near = 1, tries = 40) => {
    let b = null;
    for (let k = 0; k < tries; k++) {
      const a = rng.f(0, TAU),
        q = Math.sqrt(rng.f(0, 1)) * Math.max(x1 - x0, z1 - z0) * 0.55,
        x = C[0] + Math.cos(a) * q,
        y = C[1] + Math.sin(a) * q;
      if (!free(x, y, r)) continue;
      const v = near * Math.abs(q - C[2] * 0.5) + rng.f(0, 2);
      if (!b || v < b[0]) b = [v, x, y];
    }
    if (!b) return false;
    add(
      id,
      b[1],
      b[2],
      id === 'park_wc' || id === 'park_foodtruck' || id === 'park_wisteria' || id === 'park_hokora'
        ? Math.atan2(C[0] - b[1], C[1] - b[2])
        : rng.f(0, TAU),
      sc,
      r,
    );
    return true;
  };
  if (pick === 'court') {
    let best = null;
    const e = S.slice().sort((p, q) => q.l - p.l)[0],
      ya = Math.atan2(-e.dz, e.dx);
    for (const yaw of [ya, ya + Math.PI / 2])
      for (let k = 0; k < 60 && !best; k++) {
        const x = C[0] + (k ? rng.f(-14, 14) : 0),
          y = C[1] + (k ? rng.f(-14, 14) : 0),
          q = lotCorners(x, y, yaw, 26, 15);
        if (q.every((p) => inPoly(R, p[0], p[1]) && edgeDist(R, p[0], p[1]) > 1.6)) best = [x, y, yaw];
      }
    if (best) {
      const [x, y, yaw] = best,
        rot = (u, v) => [x + u * Math.cos(yaw) + v * Math.sin(yaw), y - u * Math.sin(yaw) + v * Math.cos(yaw)];
      o.floor.push(['court', lotCorners(x, y, yaw, 25, 14), yaw, x, y]);
      for (const e2 of [-1, 1]) {
        const p = rot(e2 * 11.6, 0);
        add('park_hoop', p[0], p[1], yaw - (e2 * Math.PI) / 2, 1, 0.5);
        used.push([...rot(e2 * 6, 0), 7.6], [...rot(e2 * 10, 5), 3.6], [...rot(e2 * 10, -5), 3.6]);
      }
    } else o.kind = pick = 'classic';
  }
  const open = (g, q) => {
    const l = Math.hypot(q[0] - g[0], q[1] - g[1]),
      m = Math.ceil(l);
    for (let i = 2; i < m; i++) {
      const x = g[0] + ((q[0] - g[0]) * i) / m,
        y = g[1] + ((q[1] - g[1]) * i) / m;
      if (!inPoly(R, x, y) || (i > 4 && edgeDist(R, x, y) < 1.3)) return false;
    }
    return true;
  }; // no way across a street that cuts into the park
  let round = 0;
  if (['water', 'square', 'market', 'arbour', 'blossom', 'corner'].includes(pick)) {
    const r = Math.min(C[2] - 1.4, pick === 'water' ? 7 : pick === 'corner' ? 3 : 5.6);
    if (r > 1.8) round = r;
    if (r > 1.8)
      o.floor.push([
        'plaza',
        Array.from({ length: 16 }, (_, i) => [
          C[0] + Math.cos((i / 16) * TAU) * r,
          C[1] + Math.sin((i / 16) * TAU) * r,
        ]),
      ]);
    for (const g of o.gates) {
      const l = Math.hypot(C[0] - g[0], C[1] - g[1]),
        ux = (C[0] - g[0]) / l,
        uz = (C[1] - g[1]) / l,
        e = l - r + 0.4;
      if (e > 1 && open(g, C)) {
        const q = [
          [g[0] - uz * 1.1 + ux * 0.9, g[1] + ux * 1.1 + uz * 0.9],
          [g[0] + uz * 1.1 + ux * 0.9, g[1] - ux * 1.1 + uz * 0.9],
          [g[0] + ux * e + uz * 1.1, g[1] + uz * e - ux * 1.1],
          [g[0] + ux * e - uz * 1.1, g[1] + uz * e + ux * 1.1],
        ];
        path(o, q);
        for (let k = 1; k < e; k += 1.6) used.push([g[0] + ux * k, g[1] + uz * k, 1.3]);
      }
    }
  }
  if (pick === 'blossom') {
    o.trees.push(['tree_sakura', C[0], C[1], Math.min(1.35, 0.7 + C[2] / 20)]);
    used.push([C[0], C[1], 2.6]);
  }
  if (pick === 'water') {
    const k = Math.min(0.56, (C[2] - 1) / 7);
    add('park_fountain', C[0], C[1], 0, k, 6 * k);
  }
  if (pick === 'lawn' && C[2] > 9) {
    o.floor.push(['mound', [C[0], C[1]], Math.min(8, C[2] * 0.55)]);
    used.push([C[0], C[1], Math.min(8, C[2] * 0.55)]);
  }
  const green = () =>
    grand(o, {
      R,
      A,
      C,
      S,
      rng,
      city,
      grass,
      used,
      open,
      inside: (x, y) => inPoly(R, x, y),
      edgeDist: (x, y) => edgeDist(R, x, y),
      square: round,
    });
  if (big && city) green(); // in the middle of the city the pattern comes first, elsewhere the play things
  for (const id of LAYOUTS[pick]) {
    if (id === 'park_fountain') continue;
    if (id === 'park_stone' && pick === 'corner' && A > 120 && !lots.length) {
      add(id, C[0], C[1], Math.atan2((o.gates[0]?.[0] ?? C[0] + 1) - C[0], (o.gates[0]?.[1] ?? C[1]) - C[1]));
      continue;
    }
    put(id);
  }
  if (big && !city) green();
  if (A > 1300 && !['market', 'field'].includes(pick)) put('park_wc', 2.7, 1, -0.2);
  if (A > 700) put('park_clock', 0.7);
  if (A > 500) put('park_tap', 0.7);
  if (A > 2400) {
    put('park_table', 1.4);
    put('park_wisteria', 3.6);
  }
  // the rest of a larger park: more things and single trees, each as far as possible from everything else
  const spread = (r, m = 1.2) => {
    let b = null;
    for (let k = 0; k < 46; k++) {
      const x = rng.f(x0, x1),
        y = rng.f(z0, z1);
      if (!free(x, y, r, m)) continue;
      let d = edgeDist(R, x, y) * 1.6;
      for (const q of used) d = Math.min(d, Math.hypot(q[0] - x, q[1] - y) - q[2]);
      if (!b || d > b[0]) b = [d, x, y];
    }
    return b;
  };
  const more =
    city || it.o
      ? ['flowerbed', 'park_umbrella', 'flowerbed', 'park_table', 'park_sculpt']
      : pick === 'field'
        ? ['park_table', 'park_spring']
        : [
            'park_spring',
            'flowerbed',
            'park_table',
            'park_seesaw',
            'park_tires',
            'park_wisteria',
            'flowerbed',
            'park_bars',
            'park_slide',
            'flowerbed',
          ];
  const nm = Math.min(big ? 18 : 12, Math.floor(A / (pick === 'field' ? 1100 : 330)) - 1),
    sh = Math.floor(rng.f(0, more.length));
  for (let k = 0; k < nm; k++) {
    const id = more[(k + sh) % more.length],
      r = NEED[id] ?? 1,
      b = spread(r);
    if (b) add(id, b[1], b[2], id === 'park_wisteria' ? Math.atan2(C[0] - b[1], C[1] - b[2]) : rng.f(0, TAU), 1, r);
  }
  for (
    let k = 0,
      n2 = pick === 'field' ? 0 : Math.min(big ? Math.max(30, Math.round(A / 330)) : 11, Math.floor(A / 270), 70);
    k < n2;
    k++
  ) {
    const b = spread(2.4, 1.6);
    if (!b) break;
    const h = hash01(b[1] * 7, b[2] * 7);
    o.trees.push([h < 0.45 ? 'tree_sakura' : h < 0.75 ? 'tree_round_s' : 'tree_zelkova', b[1], b[2], 0.78 + 0.25 * h]);
    used.push([b[1], b[2], 2.4]);
  }
  // things at the edge: benches that look to the middle, lamps, trees
  const rim = [];
  for (const e of S)
    for (let k = 1.6; k < e.l - 1; k += 1.7) rim.push([e.a[0] + e.dx * k, e.a[1] + e.dz * k, -e.dz, e.dx, e.st]);
  const every = (step, off, r, fn, sh = 0) => {
    let c = 0;
    rim.forEach((q, i) => {
      if ((i + sh) % step) return;
      const x = q[0] + q[2] * off,
        y = q[1] + q[3] * off;
      if (free(x, y, r, Math.min(0.5, off - r - 0.05))) {
        fn(x, y, Math.atan2(q[2], q[3]), q, c++);
        used.push([x, y, r]);
      }
    });
    return c;
  };
  const nb = Math.min(8, 2 + Math.floor(A / 420));
  let cb = 0;
  every(
    5,
    1.75,
    0.95,
    (x, y, a) => {
      if (cb++ < nb) o.things.push(['bench', x, y, a, 1]);
    },
    2,
  );
  let cl = 0;
  every(
    9,
    1.35,
    0.35,
    (x, y, a) => {
      if (cl++ < 1 + Math.min(14, A / 900)) o.things.push([city || it.o ? 'lamp_slim' : 'lamp_globe', x, y, a, 1]);
    },
    5,
  );
  for (const g of o.gates) {
    for (const [u, v, id, r] of [
      [1.9, 1.7, 'park_board', 0.9],
      [-2, 1.6, 'bin', 0.5],
    ]) {
      if (id === 'park_board' && g !== o.gates[0]) continue;
      for (const k of [1, -1, 1.7, -1.7]) {
        const x = g[0] + g[2] * v - g[3] * u * k,
          y = g[1] + g[3] * v + g[2] * u * k;
        if (
          o.floor.some(
            (f) => (f[0] === 'path' || f[0] === 'ring') && (inPoly(f[1], x, y) || edgeDist(f[1], x, y) < r * 0.75),
          )
        )
          continue;
        if (
          inPoly(R, x, y) &&
          edgeDist(R, x, y) > r * 0.6 &&
          used.every((q) => Math.hypot(q[0] - x, q[1] - y) > q[2] + r)
        ) {
          o.things.push([id, x, y, Math.atan2(-g[2], -g[3]), 1]);
          used.push([x, y, r]);
          break;
        }
      }
    }
    if (!it.o) o.things.push(['park_gatebars', g[0] + g[2] * 0.75, g[1] + g[3] * 0.75, Math.atan2(g[2], g[3]), 1]);
  }
  const sp = rng.pick(
      OLD.has(z)
        ? ['tree_camphor', 'tree_ginkgo', 'tree_zelkova']
        : CITY.has(z)
          ? ['tree_ginkgo', 'tree_zelkova', 'tree_round_s']
          : ['tree_sakura', 'tree_sakura', 'tree_zelkova', 'tree_round_s', 'tree_ginkgo', 'tree_camphor'],
    ),
    sp2 = rng.pick(['tree_round_s', 'tree_sakura', 'tree_zelkova']),
    nt = Math.max(2, Math.min(big ? 52 : 16, Math.round(A / 115)));
  let ct = 0;
  every(A < 500 ? 3 : 4, 2.3, A < 500 ? 1.1 : 1.7, (x, y) => {
    if (ct++ < nt) {
      const k = hash01(x * 9, y * 9),
        c = C[2] < 7 || k < 0.2 ? 'tree_round_s' : k < 0.72 ? sp : sp2;
      o.trees.push([c, x, y, 0.72 + 0.28 * hash01(x * 9, y * 9, 4)]);
    }
  });
  for (let k = 0; k < (['field', 'lawn', 'shrine'].includes(pick) ? 5 : 2) && A > 900; k++)
    for (let j = 0; j < 12; j++) {
      const x = C[0] + rng.f(-1, 1) * C[2] * 1.6,
        y = C[1] + rng.f(-1, 1) * C[2] * 1.6;
      if (free(x, y, 2.2, 1.4)) {
        o.trees.push([k % 2 ? sp2 : sp, x, y, rng.f(0.8, 1)]);
        used.push([x, y, 2.2]);
        break;
      }
    }
  let bu = 0;
  every(
    3,
    0.85,
    0.55,
    (x, y) => {
      if (bu++ < (big ? 26 : 10)) o.trees.push([bu % 3 ? 'bush_a' : 'bush_b', x, y, 0.75]);
    },
    1,
  );
  // border: low hedge or rail to the street, green fence to the neighbours
  const hedge = rng.chance(0.55),
    off = 0.42;
  for (const e of S) {
    if (e.l < 1.4 || (it.o && (!e.st || !hedge))) continue;
    const cut = o.gates
      .filter(
        (g) =>
          Math.abs((g[0] - e.a[0]) * -e.dz + (g[1] - e.a[1]) * e.dx) < 0.1 &&
          (g[0] - e.a[0]) * e.dx + (g[1] - e.a[1]) * e.dz > -0.1 &&
          (g[0] - e.a[0]) * e.dx + (g[1] - e.a[1]) * e.dz < e.l + 0.1,
      )
      .map((g) => (g[0] - e.a[0]) * e.dx + (g[1] - e.a[1]) * e.dz)
      .sort((p, q) => p - q);
    let u = 0.5;
    for (const c of [...cut, null]) {
      const v = c === null ? e.l - 0.5 : c - 1.45;
      if (v - u > 0.9) {
        const m = Math.max(1, Math.round((v - u) / 6));
        o.lines.push([
          e.st ? (hedge ? 'low' : 'fence') : 'fence',
          Array.from({ length: m + 1 }, (_, i) => {
            const s2 = u + ((v - u) * i) / m;
            return [e.a[0] + e.dx * s2 - e.dz * off, e.a[1] + e.dz * s2 + e.dx * off];
          }),
          e.st,
        ]);
      }
      u = c === null ? 0 : c + 1.45;
    }
  }
  {
    const W = o.floor.filter((f) => f[0] === 'path' || f[0] === 'ring').map((f) => f[1]),
      way = (x, y, r) => W.some((q) => inPoly(q, x, y) || edgeDist(q, x, y) < r); // nothing stands on a way
    o.things = o.things.filter(
      (q) =>
        inPoly(R, q[1], q[2]) &&
        (q[0] === 'park_gatebars' || !way(q[1], q[2], Math.min(0.5, (NEED[q[0]] ?? 0.6) * 0.5))),
    );
    o.trees = o.trees.filter((q) => inPoly(R, q[1], q[2]) && !way(q[1], q[2], 0.4));
  }
  if (lots.length || blocked) {
    const off = (x, y, r) =>
      lots.some((l) => {
        const dx = x - l[0],
          dz = y - l[1],
          c = Math.cos(l[2]),
          q = Math.sin(l[2]);
        return Math.abs(dx * c - dz * q) < l[3] / 2 + r && Math.abs(dx * q + dz * c) < l[4] / 2 + r;
      }); // buildings on the same ground, stairs of footbridges
    o.things = o.things.filter(
      (t) =>
        !off(t[1], t[2], Math.min(2.2, NEED[t[0]] ?? 0.6)) &&
        !blocked?.(t[1], t[2], 2.2, Math.min(3, NEED[t[0]] ?? 0.6)),
    );
    o.trees = o.trees.filter(
      (t) =>
        !off(t[1], t[2], t[0].startsWith('bush') ? 0.8 : 1.6) &&
        !blocked?.(t[1], t[2], t[0].startsWith('bush') ? 1 : 6, t[0].startsWith('bush') ? 0.7 : 1.8),
    );
    {
      const Q = lots.map((l) => lotCorners(l[0], l[1], l[2], l[3] + 0.3, l[4] + 0.3));
      o.floor = o.floor.filter((f) =>
        f[0] === 'mound'
          ? !off(f[1][0], f[1][1], f[2])
          : !Q.some((q) => overlap(orient(q), orient(f[1]))) &&
            (f[0] === 'path' || f[0] === 'ring' || !f[1].some((q) => blocked?.(q[0], q[1], 1, 0.3))),
      );
    }
    o.lines = o.lines.filter((l) => !l[1].some((q) => off(q[0], q[1], 0.4) || blocked?.(q[0], q[1], 1.1, 0.5)));
  }
  if (!grass && (big ? city || hash01(it.x, it.z, 31) < 0.8 : A > 1300 && C[2] > 8 && hash01(it.x, it.z, 31) < 0.45))
    turf(o, R, C, lots);
  return o;
}
/** Grass area with holes, cut along the triangles of the ground. */
function carpet(mb, G, { P, T }, up) {
  const V = new Map();
  for (let i = 0; i < T.length; i += 3) lay(mb, G, orient([P[T[i]], P[T[i + 1]], P[T[i + 2]]]), up, V);
}
/** Convex polygon on the triangles of a ground surface. */
function lay(mb, G, q, up, V = new Map()) {
  let x0 = 1e9,
    x1 = -1e9,
    z0 = 1e9,
    z1 = -1e9;
  for (const p of q) {
    x0 = Math.min(x0, p[0]);
    x1 = Math.max(x1, p[0]);
    z0 = Math.min(z0, p[1]);
    z1 = Math.max(z1, p[1]);
  }
  const v = (p, y) => {
    const k = `${Math.round(p[0] * 200)},${Math.round(p[1] * 200)}`;
    let i = V.get(k);
    if (i === undefined) V.set(k, (i = mb.v(p[0], y + up, p[1], 0, 1, 0, p[0], p[1])));
    return i;
  };
  for (let t = 0; t < G.T.length; t += 3) {
    const [i, j, k] = [G.T[t], G.T[t + 1], G.T[t + 2]],
      a = G.P[i],
      b = G.P[j],
      c = G.P[k];
    if (
      Math.max(a[0], b[0], c[0]) <= x0 ||
      Math.min(a[0], b[0], c[0]) >= x1 ||
      Math.max(a[1], b[1], c[1]) <= z0 ||
      Math.min(a[1], b[1], c[1]) >= z1
    )
      continue;
    const d = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    if (d < 1e-6) continue;
    let p = q;
    for (const [e, f] of [
      [a, b],
      [b, c],
      [c, a],
    ])
      if (p.length > 2) p = half(p, -(f[1] - e[1]), f[0] - e[0], (f[1] - e[1]) * e[0] - (f[0] - e[0]) * e[1]);
    if (p.length < 3) continue;
    const y = (r) => {
        const u = ((r[0] - a[0]) * (c[1] - a[1]) - (r[1] - a[1]) * (c[0] - a[0])) / d,
          w = ((b[0] - a[0]) * (r[1] - a[1]) - (b[1] - a[1]) * (r[0] - a[0])) / d;
        return G.Y[i] + (G.Y[j] - G.Y[i]) * u + (G.Y[k] - G.Y[i]) * w;
      },
      n = p.map((r) => v(r, y(r)));
    for (let m = 1; m + 1 < n.length; m++)
      if (n[0] !== n[m] && n[m] !== n[m + 1] && n[0] !== n[m + 1]) mb.i3(n[0], n[m + 1], n[m]);
  }
}
/** Feet of the power line and cable car towers of the tile: [x, z, radius]. */
const TOWERS = new WeakMap();
function towers(meta) {
  let L = TOWERS.get(meta);
  if (L) return L;
  L = [];
  for (const c of meta.country || []) {
    const o = c.o || [];
    for (let i = 0; i + 6 < o.length; i += 7) {
      const T = THINGS[o[i]];
      if (ARMS[T?.[0]]) L.push([c.x - 125 + o[i + 1] / 100, c.z - 125 + o[i + 2] / 100, Math.max(T[1], T[2]) * 0.65]);
    }
  }
  TOWERS.set(meta, L);
  return L;
}
/** Plans by item: the three levels of detail of a tile share them. */
const PLANS = new WeakMap();
export function pockets(t, lod, out, grove) {
  const P = (t.meta.pocket || []).filter((it) => t.inCell(it.x, it.z));
  if (!P.length) return;
  const lamps = [],
    gr = new Map(),
    key = (q) => `${Math.round(q.x)},${Math.round(q.z)},${q.n ?? ''}`,
    lotsOf = new Map((t.meta.pocket_lots || []).map((q) => [key(q), q.l]));
  for (const g of t.meta.ground || []) if (g.k === 7) gr.set(`${Math.round(g.x)},${Math.round(g.z)}`, g);
  const M_ = towers(t.meta);
  for (const it of P) {
    const g = gr.get(`${Math.round(it.x)},${Math.round(it.z)}`),
      G = g ? openGround(g) : null,
      H = {
        at: (x, z) => {
          const y = G ? groundAt(G, x, z) : NaN;
          return Number.isFinite(y) ? y : t.h.at(x, z);
        },
      },
      grass = !!g && Math.abs((g.x * 7 + g.z * 13) | 0) % 3 === 1,
      L =
        PLANS.get(it) ||
        layout(it, {
          lots: lotsOf.get(key(it)),
          blocked:
            t.meta.foot_clear?.length || M_.length
              ? (x, z, top, r) =>
                  M_.some((q) => Math.hypot(q[0] - x, q[1] - z) < q[2] + r) ||
                  (!!t.meta.foot_clear?.length && footClear(t.meta, x, z, H.at(x, z) + top, r))
              : null,
          grass,
        });
    PLANS.set(it, L);
    let ground = null;
    const mb = () => (ground ||= out.mesh('ground')),
      up = lod ? 0.12 : 0.03;
    for (const [id, x, z, s] of L.trees) grove.add(id, x, H.at(x, z) - 0.05, z, s, id.startsWith('bush'));
    if (G)
      for (const q of (lod === 2 ? L.turf2 : L.turf) || [])
        carpet(mb().use(0xa6d67c, M.GRASS), G, q, lod === 2 ? 0.42 : up);
    if (lod === 2) continue;
    const court = L.floor.find((f) => f[0] === 'court'),
      beside = (P) => (court ? minus(ccw(P), ccw(court[1])) : [P]); // ways end at the edge of a sports court
    if (G)
      for (const f of L.floor) {
        if (f[0] === 'mound') {
          const [, [x, z], r] = f,
            n = lod ? 9 : 18,
            b = mb(),
            h = 1.5,
            K = lod ? [0, 0.5, 1] : [0, 0.25, 0.5, 0.75, 1],
            id = K.map((k) =>
              Array.from({ length: n }, (_, i) => {
                const a = (i / n) * TAU,
                  q = r * (1 - k * 0.94),
                  X = x + Math.cos(a) * q,
                  W = z + Math.sin(a) * q;
                b.use(0xa6d67c, M.GRASS);
                return b.v(
                  X,
                  H.at(X, W) + h * (0.5 - 0.5 * Math.cos(k * Math.PI)) - (k ? 0 : 0.12),
                  W,
                  Math.cos(a) * 0.3 * Math.sin(k * Math.PI),
                  1,
                  Math.sin(a) * 0.3 * Math.sin(k * Math.PI),
                  X,
                  W,
                );
              }),
            );
          for (let k = 0; k + 1 < K.length; k++)
            for (let i = 0; i < n; i++) {
              const j = (i + 1) % n;
              b.i3(id[k][i], id[k + 1][j], id[k][j]);
              b.i3(id[k][i], id[k + 1][i], id[k + 1][j]);
            }
          const c = b.v(x, H.at(x, z) + h, z, 0, 1, 0, x, z);
          for (let i = 0; i < n; i++) b.i3(id[K.length - 1][i], c, id[K.length - 1][(i + 1) % n]);
          continue;
        }
        const poly = orient(f[1]);
        if (f[0] === 'court') {
          const [, , yaw, x, z] = f,
            rc = (u, v, w, d) =>
              orient(
                lotCorners(
                  x + u * Math.cos(yaw) + v * Math.sin(yaw),
                  z - u * Math.sin(yaw) + v * Math.cos(yaw),
                  yaw,
                  w,
                  d,
                ),
              );
          lay(mb().use([0x5fa0cc, 0x6db08c, 0xd18a6e][hashN(it.x | 0) % 3], M.COURT), G, poly, up);
          if (lod === 0) {
            mb().use(0xf8f8f4, M.PLAIN);
            for (const q of [
              [0, 6.6, 23.6, 0.1],
              [0, -6.6, 23.6, 0.1],
              [11.75, 0, 0.1, 13.1],
              [-11.75, 0, 0.1, 13.1],
              [0, 0, 0.1, 13.1],
              [9.2, 2.4, 5, 0.1],
              [9.2, -2.4, 5, 0.1],
              [6.75, 0, 0.1, 4.7],
              [-9.2, 2.4, 5, 0.1],
              [-9.2, -2.4, 5, 0.1],
              [-6.75, 0, 0.1, 4.7],
            ])
              lay(mb(), G, rc(...q), up + 0.025);
          }
          continue;
        }
        if (f[0] === 'basin') {
          basin(out, H, f, lod);
          continue;
        }
        if (f[0] === 'lawn') {
          for (const q of beside(poly)) lay(mb().use(0xa6d67c, M.GRASS), G, orient(q), up);
          continue;
        }
        if (f[0] === 'ring') {
          for (const q of beside(poly)) lay(mb().use(0xe9dfcb, M.PAVING), G, orient(q), lod ? 0.62 : 0.13);
          continue;
        }
        if (f[0] === 'path') {
          if (lod === 0 || L.ring)
            for (const q of beside(poly))
              lay(
                mb().use(0xe6dcc8, M.PAVING),
                G,
                orient(q),
                lod ? 0.22 + 0.1 * (f[2] || 0) : 0.03 + 0.025 * (f[2] || 0),
              );
        } else lay(mb().use(grass ? 0xe7dccb : 0xd9b59c, grass ? M.PAVING : M.BRICK), G, poly, lod ? 0.52 : 0.105);
      }
    for (const [id, x, z, yaw, s] of L.things)
      thing(
        out,
        lod,
        id,
        x,
        H.at(x, z) + (lod === 0 && L.floor.some((f) => f[0] !== 'mound' && inPoly(f[1], x, z)) ? 0.03 : 0),
        z,
        yaw,
        s,
        hashN(x * 10, z * 10) & 63,
        lamps,
      );
    for (const [k, p] of L.lines) {
      const [h, w, hex] = LINES[k],
        low = k === 'low';
      if (lod && !low) continue;
      wire(out, H, p, k, low ? 0.7 : 1.05, w, k === 'fence' ? 0x6f9a86 : hex, low, lod);
    }
  }
  if (lamps.length) out.extra('lamps', { d: lamps });
}
/** Raised water basin with a stone rim. */
function basin(out, H, [, , yaw, x, z, w, d], lod) {
  const c = Math.cos(yaw),
    s = Math.sin(yaw),
    P = (u, v) => [x + u * c + v * s, z - u * s + v * c],
    ys = [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ].map(([a, b]) => H.at(...P((a * w) / 2, (b * d) / 2))),
    lo = Math.min(...ys),
    y = Math.max(...ys),
    mb = out.mesh('city');
  mb.push().translate(x, 0, z).rotateY(yaw);
  const X = w / 2,
    Z = d / 2,
    r = 0.42,
    h = y + 0.46;
  mb.use(0xd6d3ca, M.STONE)
    .box(-X, lo - 0.3, -Z, X, h, -Z + r, 'xXYzZ')
    .box(-X, lo - 0.3, Z - r, X, h, Z, 'xXYzZ')
    .box(-X, lo - 0.3, -Z + r, -X + r, h, Z - r, 'xXY')
    .box(X - r, lo - 0.3, -Z + r, X, h, Z - r, 'xXY');
  mb.use(0x79c0ea, M.WATER_STILL).quad(
    [-X + r, h - 0.14, Z - r],
    [X - r, h - 0.14, Z - r],
    [X - r, h - 0.14, -Z + r],
    [-X + r, h - 0.14, -Z + r],
  );
  mb.pop();
  if (lod === 0) {
    out.block({ x, z, yaw, w, d, y0: lo - 0.3, y1: h });
    for (const u of [-0.3, 0, 0.3]) {
      const q = P(u * w, 0);
      out.inst('park_jet', q[0], h - 0.2, q[1], 0, 0.42, 0);
    }
  }
}
