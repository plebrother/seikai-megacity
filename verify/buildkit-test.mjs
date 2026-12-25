// Builds every part of core/buildkit.js with many random sizes on all lods and checks: no surfaces that flicker, no NaN, no degenerate triangles, normals that agree with the
// winding, the same number of draws from the caller's rng on every lod, triangle counts.
//   node verify/buildkit-test.mjs [part of a name] [--n 24] [--kit file.mjs] [--v]
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { MeshBuilder } from '../core/meshbuilder.js';
import { coplanar, sanity } from '../core/lint.js';
import { Rng } from '../core/rng.js';
import { M } from '../core/matids.js';
const arg = (k, d) => {
    const i = process.argv.indexOf('--' + k);
    return i > 0 ? process.argv[i + 1] : d;
  },
  K = await import(arg('kit') ? pathToFileURL(resolve(arg('kit'))).href : '../core/buildkit.js'),
  N = +arg('n', 24),
  only = process.argv[2]?.startsWith('--') ? '' : process.argv[2] || '';
let bad = 0,
  count = 0;
/** Triangles whose vertex normals point away from their winding. */
function flipped(m) {
  let n = 0;
  const P = m.pos,
    S = m.nor,
    k = S.length / (P.length / 3);
  for (let t = 0; t < m.idx.length; t += 3) {
    const [a, b, c] = [0, 1, 2].map((i) => m.idx[t + i]),
      e = [0, 1, 2].map((i) => P[b * 3 + i] - P[a * 3 + i]),
      f = [0, 1, 2].map((i) => P[c * 3 + i] - P[a * 3 + i]),
      g = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]];
    if (Math.hypot(...g) < 1e-6) continue;
    let d = 0;
    for (const v of [a, b, c]) for (let i = 0; i < 3; i++) d += S[v * k + i] * g[i];
    if (d < 0) n++;
  }
  return n;
}
function run(name, f, { max = 0, w = N } = {}) {
  if (!name.toLowerCase().includes(only.toLowerCase())) return;
  count++;
  let pairs = 0,
    nan = 0,
    deg = 0,
    flip = 0,
    worst = null,
    err = null,
    draws = 0;
  const tr = [0, 0, 0];
  for (let i = 0; i < w; i++) {
    const left = [];
    for (const lod of [0, 1, 2]) {
      const mb = new MeshBuilder();
      mb.setSeed(i);
      mb.io = {
        inst(id, x, y, z) {
          if (![x, y, z].every(Number.isFinite)) nan++;
        },
      };
      const r = new Rng(i * 77 + 5);
      try {
        f(mb, r, lod, i);
      } catch (e) {
        err ||= `case ${i} lod ${lod}: ${e.stack.split('\n').slice(0, 3).join(' ')}`;
        continue;
      }
      left.push(r.uint());
      const m = mb.finish();
      if (!m) continue;
      const c = coplanar(m, { gap: 0.012, minArea: 0.0015 }),
        s = sanity(m);
      pairs += c.pairs;
      nan += s.nan;
      deg += s.degenerate;
      flip += flipped(m);
      tr[lod] += s.tris / w;
      if (c.pairs && !worst) worst = { case: i, lod, ...c.worst[0] };
    }
    if (new Set(left).size > 1) draws++;
  }
  const heavy = max && tr[0] > max,
    ok = !pairs && !nan && !err && !flip && !deg && !draws && !heavy;
  if (!ok) bad++;
  if (!ok || process.argv.includes('--v'))
    console.log(
      ok ? 'ok   ' : 'FAIL ',
      name.padEnd(24),
      tr.map(Math.round).join(' / ').padEnd(16),
      [
        pairs && `${pairs} flicker pairs`,
        nan && `${nan} NaN`,
        deg && `${deg} degenerate`,
        flip && `${flip} flipped`,
        draws && `rng differs between lods in ${draws} cases`,
        heavy && `heavier than ${max}`,
        err,
        worst && JSON.stringify(worst),
      ]
        .filter(Boolean)
        .join('; '),
    );
}
const lot = (r, i) => ({
    w: r.f(7, 40),
    d: r.f(9, 40),
    drop: i % 3 ? r.f(0.5, 5) : 0.4,
    front: i % 2 ? -r.f(0.35, 3) : 0,
    seed: i,
  }),
  Q = (r, a = 6, b = 40) => {
    const w = r.f(a, b) / 2,
      d = r.f(a, b) / 2;
    return { x0: -w, z0: -d, x1: w, z1: d };
  },
  each = (list, fn) => list.forEach(fn);
run('beam looks outwards', (mb, r) => {
  K.beam(mb, [0, 0, 0], [r.f(-1, 1), r.f(-1, 1), r.f(-1, 1)], 0.2, 0.3);
  const m = mb.finish(),
    P = (i) => m.pos.slice(m.idx[i] * 3, m.idx[i] * 3 + 3);
  let v = 0;
  for (let i = 0; i < m.idx.length; i += 3) {
    const [a, b, c] = [P(i), P(i + 1), P(i + 2)];
    v += a[0] * (b[1] * c[2] - b[2] * c[1]) + a[1] * (b[2] * c[0] - b[0] * c[2]) + a[2] * (b[0] * c[1] - b[1] * c[0]);
  }
  if (v <= 0) throw new Error('inside out');
});
// ---- lot, fences, yard
each(['auto', 'steps', 'ramp', 'side', 'sunk', 'none'], (kind) =>
  run('lotBase ' + kind, (mb, r, lod, i) =>
    K.lotBase(lot(r, i), mb, lod, {
      front: { kind },
      yards: [
        { x0: -3, z0: -4, x1: 1, z1: 2, kind: 'grass' },
        { x0: 0, z0: 0, x1: 3, z1: 4, kind: 'gravel' },
      ],
    }),
  ),
);
each(Object.keys(K.YARD), (kind) =>
  run('yards ' + kind, (mb, r, lod) => {
    const q = Q(r);
    K.yards(
      mb,
      q.x0,
      q.z0,
      q.x1,
      q.z1,
      0,
      [
        { x0: q.x0, z0: -2, x1: 0, z1: q.z1, kind },
        { x0: -1, z0: q.z0, x1: 2, z1: 1, kind: 'gravel' },
      ],
      { kind: 'paving' },
      [{ x0: -0.5, z0: -0.5, x1: 1.5, z1: 0.5 }],
    );
  }),
);
each(
  ['block', 'brick', 'stone', 'plaster', 'metal', 'bars', 'mesh', 'wood', 'bamboo', 'picket', 'hedge', 'pipe'],
  (kind) => {
    run('fence ' + kind, (mb, r, lod, i) => {
      const b = lot(r, i),
        g = K.fenceLot(mb, b, { kind, h: r.f(0.9, 2), gates: i % 2 ? [[-1, 1]] : [] }, lod);
      for (const q of g)
        K.gate(mb, q, 0, { kind: ['bars', 'slats', 'wood', 'slide'][i % 4], open: i % 3 ? 0 : 0.7 }, lod);
    });
  },
);
each(['arc', 'flat', 'wood'], (kind) =>
  run('carport ' + kind, (mb, r, lod) => K.carport(mb, 0, 0, r.f(2.4, 6), r.f(4, 7), 0, { kind, posts: 'both' }, lod)),
);
run('bikeShed', (mb, r, lod) => K.bikeShed(mb, 0, r.f(3, 12), 0, 0, {}, r, lod));
run('mailboxes', (mb, r, lod) => K.mailboxes(mb, 0, 1, 0, r.i(2, 30), { free: r.chance(0.5) }, lod));
run('trashCorner', (mb, r, lod) => K.trashCorner(mb, 0, 0, r.f(1.5, 5), r.f(1, 2), 0, {}, r, lod));
run('gardenShed', (mb, r, lod, i) => K.gardenShed(mb, 0, 0, r.f(1.4, 3), r.f(1, 2), 0, { wood: i % 2 === 0 }, lod));
// ---- the example of the header, on many lots
{
  const src = readFileSync(arg('kit') ? resolve(arg('kit')) : new URL('../core/buildkit.js', import.meta.url), 'utf8'),
    code = src
      .slice(src.indexOf('// EXAMPLE'))
      .split('\n')
      .slice(1)
      .filter((l, i, a) => a.slice(0, i + 1).every((t) => t.startsWith('//   ')))
      .map((l) => l.slice(2))
      .join('\n'),
    ex = new Function('K', 'M', 'b', 'mb', 'lod', 'rng', `const { ${Object.keys(K).join(', ')} } = K; {\n${code}\n}`);
  run(
    'header example',
    (mb, r, lod, i) =>
      ex(K, M, { ...lot(r, i), w: r.f(10, 24), d: r.f(14, 26), floors: r.i(3, 6), floorH: 3 }, mb, lod, r),
    { max: 9000 },
  );
}
// ---- openings
each(['sliding', 'casement', 'fixed', 'sash', 'grid', 'arch', 'round'], (kind) =>
  run('windowGeo ' + kind, (mb, r, lod, i) =>
    K.windowGeo(mb, 0, 1, 0, r.f(0.6, 2.6), r.f(1, 2.2), { kind, trim: i % 2 ? 0xffffff : undefined }, lod),
  ),
);
each(['box', 'canted'], (kind) =>
  run('bayWindow ' + kind, (mb, r, lod, i) =>
    K.bayWindow(mb, 0, 0.5, 0, r.f(1.8, 3.4), 2.9 * (1 + (i % 3)), { kind, floors: 1 + (i % 3) }, lod),
  ),
);
each(['gable', 'shed', 'flat'], (kind) =>
  run('dormer ' + kind, (mb, r, lod) =>
    K.dormer(mb, 0, 3, 0, r.f(0.9, 2.4), r.f(0.9, 1.6), { kind, k: r.f(0.6, 1.5) }, lod),
  ),
);
each(['slope', 'barrel', 'flat', 'glass'], (kind) =>
  run('awning ' + kind, (mb, r, lod) => K.awning(mb, 0, r.f(1, 9), 3, 0, { kind, depth: r.f(0.6, 1.8) }, lod)),
);
each(['panel', 'flat', 'glass', 'double', 'lattice', 'metal', 'garage'], (kind) =>
  run('door ' + kind, (mb, r, lod) => K.door(mb, 0, 0, 0, r.f(0.8, 2.4), r.f(2, 2.5), { kind }, lod)),
);
run('shutterBox flowerBox', (mb, r, lod) => {
  K.windowGeo(mb, 0, 1, 0, 1.6, 1.3, {}, lod);
  K.shutterBox(mb, 0.92, 1, 0, 0.7, 1.3, { reach: r.chance(0.5) ? 1.6 : 0 }, lod);
  K.flowerBox(mb, 5, 1, 0, r.f(0.6, 2), 0xf2a9c0, lod);
});
run('rollerDoor', (mb, r, lod, i) =>
  K.rollerDoor(mb, 0, r.f(2, 6), 0, 0, r.f(2.4, 5), { open: i % 3 ? r.f(0, 0.8) : 0, graffiti: i % 2 === 0 }, lod),
);
run('loadingDock', (mb, r, lod, i) => K.loadingDock(mb, 0, r.f(5, 40), 0, 0, { canopy: i % 2 === 0 }, r, lod));
each(['house', 'apartment', 'lobby', 'shop'], (kind) =>
  run('entrance ' + kind, (mb, r, lod) => K.entrance(mb, 0, 0, 0, { kind }, r, lod)),
);
run('noren', (mb, r, lod) => K.noren(mb, 0, r.f(0.9, 3), 2.2, 0.1, {}, lod));
each(['glass', 'cafe', 'restaurant', 'open', 'konbini', 'old', 'closed', undefined], (kind) =>
  run(
    'shopFront ' + kind,
    (mb, r, lod, i) =>
      K.shopFront(
        mb,
        0,
        r.f(3, 14),
        0,
        0,
        r.f(3, 4.4),
        {
          kind,
          group: Object.keys(K.SIGN_GROUPS)[i % 9],
          awning: [undefined, 'slope', 'barrel', 'flat', false][i % 5],
          front: r.f(0, 1.4),
        },
        r,
        lod,
      ),
    { max: 900 },
  ),
);
each(['fruit', 'flowers', 'books', 'boxes', 'drinks', 'tables'], (kind) =>
  run('goods ' + kind, (mb, r, lod) => K.goods(mb, 0, r.f(1, 5), 0, 0, { kind }, r, lod)),
);
run('cafeTables planterPot', (mb, r, lod) => {
  K.cafeTables(mb, 0, 0, r.f(2, 9), r.f(1.5, 5), 0, {}, r, lod);
  K.planterPot(mb, -3, 0, 0, r.f(0.2, 0.5), r, lod);
});
// ---- railings, balconies, stairs, wall life
each(['bars', 'glass', 'wall', 'mesh', 'wood', 'panel', 'slats', 'pipe'], (kind) => {
  run('railing ' + kind, (mb, r, lod, i) =>
    K.railing(
      mb,
      i % 2
        ? [
            [0, 0],
            [r.f(2, 9), 0],
            [r.f(2, 9), -3],
          ]
        : [
            [0, 0],
            [4, 0],
            [4, -4],
            [0, -4],
          ],
      0,
      { kind, h: r.f(0.8, 1.3), closed: i % 2 === 0 },
      lod,
    ),
  );
  run('balcony ' + kind, (mb, r, lod, i) =>
    K.balcony(mb, 0, r.f(1.6, 6), 0, 3, { rail: kind, depth: r.f(0.8, 2), curve: i % 3 === 0 }, lod),
  );
  run('balconyStack ' + kind, (mb, r, lod, i) =>
    K.balconyStack(
      mb,
      0,
      r.f(5, 40),
      0,
      3,
      r.i(2, 14),
      3,
      { rail: kind, gap: i % 2 ? 0 : 1, cover: i % 3 === 0, life: 1 },
      r,
      lod,
    ),
  );
  run('galleryCorridor ' + kind, (mb, r, lod, i) =>
    K.galleryCorridor(
      mb,
      0,
      r.f(6, 40),
      0,
      0,
      r.i(2, 9),
      3,
      { rail: kind, posts: i % 2 === 0, first: i % 3 ? 1 : 0 },
      r,
      lod,
    ),
  );
});
run('exteriorStair', (mb, r, lod, i) =>
  K.exteriorStair(
    mb,
    0,
    0,
    0,
    r.i(1, 9),
    r.f(2.6, 4.2),
    { roof: i % 2 === 0, rail: ['bars', 'mesh', 'panel'][i % 3] },
    lod,
  ),
);
run('straightStair', (mb, r, lod, i) =>
  K.straightStair(
    mb,
    0,
    0,
    0,
    r.f(0.5, 4.5),
    { w: r.f(0.9, 4), rail: ['both', 'side', 'middle', false][i % 4], back: i % 2 === 0 },
    lod,
  ),
);
run('spiralStair', (mb, r, lod) => K.spiralStair(mb, 0, 0, 0, r.f(2.6, 9), { r: r.f(0.8, 1.4) }, lod));
run('ladder', (mb, r, lod, i) => K.ladder(mb, 0, 0, r.f(1, 9), 0, { cage: i % 2 === 0 }, lod));
run('fireEscape', (mb, r, lod) => K.fireEscape(mb, 0, 0, 0, r.i(2, 9), r.f(2.8, 3.8), {}, lod));
run('acUnit', (mb, r, lod, i) => K.acUnit(mb, 0, 1, 0, { foot: i % 2 === 0, pipe: i % 3 }, lod));
run('acColumn', (mb, r, lod, i) => K.acColumn(mb, 0, 0, 0, r.i(2, 12), 3, { side: i % 2 ? 1 : -1 }, r, lod));
run('meters pipes cables', (mb, r, lod, i) => {
  K.meterBoxes(mb, 0, 1, 0, r.i(1, 8), {}, lod);
  K.pipeRun(mb, 4, 0, r.f(3, 30), 0, { n: r.i(1, 4), shoe: i % 2 === 0 }, lod);
  K.ductRiser(mb, 6, 0, 0, r.f(4, 30), {}, lod);
  K.cableBox(mb, 8, 1, 0, {}, lod);
});
each(['hood', 'grille', 'round'], (kind) => run('vent ' + kind, (mb, r, lod) => K.vent(mb, 0, 2, 0, { kind }, lod)));
each(['box', 'arm', 'globe', 'tube'], (kind) =>
  run('lampWall ' + kind, (mb, r, lod) => K.lampWall(mb, 0, 2, 0, kind, {}, lod)),
);
run('ivy', (mb, r, lod, i) => K.ivy(mb, 0, r.f(1, 8), 0, r.f(1.5, 9), 0, { hang: i % 2 === 0 }, r, lod));
run('bands pilasters fins', (mb, r, lod, i) => {
  const q = Q(r);
  K.bands(mb, i % 2 ? q : K.chamferedCorner(q, 2), [3, 6.2], {}, lod);
  K.onSide(mb, q, 'b', (L) =>
    i % 2 ? K.pilasters(mb, L, 7, 12, 0, {}, lod) : K.fins(mb, L, 7, 12, 0, { dir: i % 4 ? 'h' : 'v' }, lod),
  );
});
// ---- roofs
each(['plain', 'coping', 'cornice', 'rail', 'crenel', 'crown', 'curb', 'louver'], (kind) =>
  run('parapet ' + kind, (mb, r, lod, i) => {
    const q = Q(r);
    K.parapet(
      mb,
      i % 3 === 0 ? K.roundedCorner(q, 3, ['fr', 'bl']) : i % 3 === 1 ? K.chamferedCorner(q, 2) : q,
      10,
      { kind, h: r.f(0.5, 2), gates: i % 2 ? [[1, 4]] : undefined },
      lod,
    );
  }),
);
const roof = (name, fn) =>
  run(name, (mb, r, lod, i) => {
    const q = Q(r, 5, 24);
    mb.use(0xf0ece2, M.PLASTER).box(q.x0, 0, q.z0, q.x1, 5, q.z1, 'xXzZ');
    fn(mb, q, r, lod, i);
  });
roof('gableRoof', (mb, q, r, lod, i) =>
  K.gableRoof(
    mb,
    q.x0,
    q.z0,
    q.x1,
    q.z1,
    5,
    r.f(1, 4),
    { axis: i % 2 ? 'x' : 'z', rafters: true, ornament: true, over: r.f(0.3, 0.7) },
    lod,
  ),
);
roof('hipRoof', (mb, q, r, lod) => K.hipRoof(mb, q.x0, q.z0, q.x1, q.z1, 5, r.f(1, 4), {}, lod));
roof('mansard', (mb, q, r, lod, i) =>
  K.mansard(
    mb,
    q.x0,
    q.z0,
    q.x1,
    q.z1,
    5,
    { dormers: i % 2 ? 'frbl' : 'f', h: r.f(2.2, 3.4), inset: r.f(0.6, 1.6) },
    lod,
  ),
);
roof('sawtooth', (mb, q, r, lod, i) => K.sawtooth(mb, q.x0, q.z0, q.x1, q.z1, 5, { axis: i % 2 ? 'x' : 'z' }, lod));
roof('barrelRoof', (mb, q, r, lod, i) =>
  K.barrelRoof(mb, q.x0, q.z0, q.x1, q.z1, 5, { axis: i % 2 ? 'x' : 'z', ribs: i % 3 ? 3 : 0, rise: r.f(1, 4) }, lod),
);
roof('leanTo', (mb, q, r, lod, i) =>
  K.leanTo(mb, q.x0, q.z0, q.x1, q.z1, 5, { high: 'bflr'[i % 4], rise: r.f(0.4, 2) }, lod),
);
run('chimney', (mb, r, lod) => K.chimney(mb, 0, 0, 3, r.f(1, 3), { pots: r.i(0, 4) }, lod));
// ---- roof equipment
run('stairHouse', (mb, r, lod, i) =>
  K.stairHouse(mb, 0, 0, 10, { w: r.f(2.4, 6), d: r.f(2.6, 7), yaw: i, tank: i % 2 === 0 }, lod),
);
each(['panel', 'round', 'wood'], (kind) =>
  run('waterTank ' + kind, (mb, r, lod, i) =>
    K.waterTank(mb, 0, 0, 10, { kind, w: r.f(1.2, 4), h: r.f(1, 4), legs: i % 3 ? r.f(0.4, 3) : 0 }, lod),
  ),
);
run('chiller', (mb, r, lod) => K.chiller(mb, 0, 0, 10, { w: r.f(1.5, 7), d: r.f(1.2, 2.6), h: r.f(1.2, 2.6) }, lod));
each(['round', 'box'], (kind) =>
  run('coolingTower ' + kind, (mb, r, lod) =>
    K.coolingTower(mb, 0, 0, 10, { kind, r: r.f(0.8, 3), h: r.f(1.6, 6) }, lod),
  ),
);
run('ductRun', (mb, r, lod) =>
  K.ductRun(
    mb,
    [
      [0, 0],
      [r.f(2, 8), 0],
      [r.f(2, 8), r.f(2, 5)],
    ],
    10,
    { w: r.f(0.3, 0.8) },
    lod,
  ),
);
each(['tv', 'cell', 'whip'], (kind) =>
  run('antenna ' + kind, (mb, r, lod) => K.antenna(mb, 0, 0, 10, { kind, h: r.f(2.4, 7) }, lod)),
);
run('dish', (mb, r, lod) => K.dish(mb, 0, 0, 10, { r: r.f(0.3, 2.4), tilt: r.f(0.3, 1), yaw: r.f(0, 6) }, lod));
run('solarArray', (mb, r, lod) => K.solarArray(mb, 0, 0, r.f(2, 20), r.f(1.5, 12), 10, {}, lod));
run('laundryFrame', (mb, r, lod) => K.laundryFrame(mb, 0, r.f(2, 5), 0, 10, r, lod));
run('helipad', (mb, r, lod) => K.helipad(mb, 0, 0, 10, { s: r.f(7, 24), h: r.f(0.6, 3) }, lod));
run('gondola', (mb, r, lod) => K.gondola(mb, 0, 0, 50, { reach: r.f(1.5, 5), drop: r.f(3, 30) }, lod));
run('lightningRod', (mb, r, lod) => K.lightningRod(mb, 0, 0, 10, r.f(2, 9), lod));
each(['pyramid', 'ridge', 'dome'], (kind) =>
  run('skylight ' + kind, (mb, r, lod) =>
    K.skylight(mb, 0, 0, 10, { kind, w: r.f(1, 6), d: r.f(1, 6), h: r.f(0.4, 1.4) }, lod),
  ),
);
run('ventPipes hvacRow', (mb, r, lod) => {
  K.ventPipes(mb, 0, 0, 10, { n: r.i(1, 6) }, r, lod);
  K.hvacRow(mb, 0, 3, 10, { n: r.i(1, 8) }, lod);
});
run('roofGarden', (mb, r, lod) => K.roofGarden(mb, 0, 0, r.f(2, 14), r.f(2, 10), 10, r, lod));
each(
  [
    ['home', { density: 1 }],
    ['mixed', { density: 0.6, garden: true, solar: true }],
    ['big', { big: true, density: 0.8, helipad: true }],
  ],
  ([name, o]) =>
    run(
      'roofClutter ' + name,
      (mb, r, lod) => {
        const q = Q(r, 6, 45);
        K.parapet(mb, q, 20, { kind: 'coping' }, lod);
        K.roofClutter(mb, q.x0, q.z0, q.x1, q.z1, 20, r, o, lod);
      },
      { max: 4500 },
    ),
);
// ---- signs, props, plants
run('fasciaSign', (mb, r, lod, i) =>
  K.fasciaSign(
    mb,
    0,
    3,
    0,
    r.f(1.5, 9),
    r.f(0.5, 1.6),
    { lamps: i % 2 === 0, group: Object.keys(K.SIGN_GROUPS)[i % 9] },
    r,
    lod,
  ),
);
run('bladeSigns', (mb, r, lod, i) =>
  K.bladeSigns(mb, 0, 3, r.f(5, 30), 0, { one: i % 3 === 0, group: i % 2 ? 'hk' : 'fun' }, r, lod),
);
each(['sign', 'screen', 'blank'], (kind) =>
  run('billboardFrame ' + kind, (mb, r, lod, i) =>
    K.billboardFrame(mb, 0, 0, 10, r.f(4, 16), r.f(1.5, 5), { kind, double: i % 3 === 0, yaw: r.f(0, 6) }, r, lod),
  ),
);
run('roofSign', (mb, r, lod) => K.roofSign(mb, 0, 0, 10, r.f(3, 14), {}, r, lod));
run('signTower', (mb, r, lod, i) =>
  K.signTower(
    mb,
    0,
    0,
    10,
    { w: r.f(1, 3), h: r.f(4, 14), neon: i % 2 ? 0xff6fae : undefined, legs: i % 3 ? 1.2 : 0 },
    r,
    lod,
  ),
);
each(['aboard', 'box', 'pole'], (kind) =>
  run('standSign ' + kind, (mb, r, lod) => K.standSign(mb, 0, 0, 0, { kind }, r, lod)),
);
run('nobori banner lantern', (mb, r, lod, i) => {
  K.nobori(mb, 0, 0, 2, { n: r.i(1, 6) }, r, lod);
  K.banner(mb, 0, 9, 0, r.f(0.6, 3), { vertical: i % 2 === 0 }, r, lod);
  K.lantern(mb, 5, 3, 0.4, r.f(0.15, 0.5), { arm: 0 }, lod);
  K.neonOutline(
    mb,
    [
      [0, 10, 0.1],
      [5, 10, 0.1],
      [5, 14, 0.1],
      [0, 14, 0.1],
    ],
    { closed: true },
    lod,
  );
});
run('parkedCars', (mb, r, lod, i) => {
  mb.use(0x9aa3ad, M.ASPHALT).box(0, 0, -6, 40, 0, 6, 'Y');
  K.parkedCars(mb, 0, r.f(5, 40), 0.1, 0, { dir: 1 }, r, lod);
  K.parkedCars(mb, 0, r.f(5, 40), -0.1, 0, { dir: -1, w: 2.7 }, r, lod);
});
run('yardTree plantBed', (mb, r, lod, i) => {
  K.yardTree(mb, -4, 0, 0, r.f(2, 6), { kind: ['round', 'sakura', 'pine', 'column'][i % 4] }, r, lod);
  K.plantBed(mb, 0, 0, r.f(1, 14), r.f(0.6, 3), 0, { trees: i % 4, hedge: i % 2 === 0, kerb: i % 3 > 0 }, r, lod);
});
// ---- massing
each(
  [
    ['podiumTower', (q, r) => K.podiumTower(q, { H: r.f(30, 200), podH: r.f(8, 20), inset: r.f(2, 9) })],
    ['stepBack', (q, r) => K.stepBack(q, { H: r.f(10, 80), steps: r.i(1, 5), step: r.chance(0.5) ? 2 : [3, 0, 0, 1] })],
    ['lShape', (q, r) => K.lShape(q, { H: 12, H2: r.pick([6, 12, 15]), side: r.pick(['l', 'r']) })],
    ['courtyard', (q, r) => K.courtyard(q, { H: 15, t: r.f(3, 9), open: r.chance(0.3), gate: r.chance(0.5) ? 4 : 0 })],
    ['splitBox', (q, r) => K.splitBox(q.x0, q.z0, q.x1, q.z1, r, { H: r.f(6, 30) })],
  ],
  ([name, fn]) =>
    each(['plain', 'coping', 'cornice', 'rail'], (kind) =>
      run(
        `${name} ${kind}`,
        (mb, r, lod) => {
          const B = fn(Q(r, 14, 50), r);
          K.drawMass(
            mb,
            B,
            {
              mats: { f: M.WIN_PUNCHED, b: M.WIN_PUNCHED, l: M.PLASTER, r: M.PLASTER },
              ground: { h: 4, mats: M.SHOPFRONT },
              edge: { kind },
            },
            lod,
          );
        },
        { max: 3000 },
      ),
    ),
);
run('polygon tower', (mb, r, lod, i) => {
  const q = Q(r, 12, 40),
    p = i % 2 ? K.roundedCorner(q, r.f(2, 7), ['fr', 'fl']) : K.chamferedCorner(q, r.f(1, 5), ['fr', 'fl', 'br', 'bl']);
  mb.use(0xf0ece2, M.CONCRETE).prism(p, 0, 30, { sideMat: M.WIN_PUNCHED, bay: 3, floorH: 3, top: false });
  K.parapet(mb, p, 30, { kind: 'coping' }, lod);
});
run('palettes', (mb, r) => {
  for (const g of ['apartment', 'house', 'shop', 'office', 'old', 'industry', 'poor', 'nothing'])
    for (const c of [K.wallColors(r, g), K.roofColors(r, g)])
      for (const v of typeof c === 'number' ? [c] : Object.values(c))
        if (!(v >= 0 && v <= 0xffffff)) throw new Error(`palette ${g}: ${v}`);
});
console.log(bad ? `\n${bad} of ${count} parts with problems` : `\n${count} parts, all good`);
process.exitCode = bad ? 1 : 0;
