// Run-down quarters (Sanya, Kamagasaki, old factory towns; the fishing village under the cliff): wide roads cut them off, inside a market street with kinks, crooked lanes of 4 m for fire engines
// every 90 m and between them alleys of 2 to 3.5 m that bend, jog and end blind. Drawing tools: gen/lib/street-slum.mjs, for the village on terraces gen/lib/street-hillside.mjs.
import { ROADS as R } from '../../core/constants.js';

import { USES } from '../../src/buildings/uses.js';
import { Maze, area, thick } from '../lib/street-slum.mjs';
import { contourNet, byGrade } from '../lib/street-hillside.mjs';
const NAMES = {
  35: ['泪桥通', '铁皮市场', '灰町银座', '日雇横丁', '高架下通', '煤渣巷', '旅笼通', '三角公园通'],
  45: ['熔炉通', '铜屑市场', '工员通', '炉渣巷', '社宅通', '旧厂前通'],
  59: ['渔网巷', '崖下道', '晒鱼坡', '船溜通'],
};
const named = (sb) => {
  const l = (NAMES[sb.d.id] || ['后街', '市场通', '杂院巷']).slice();
  let i = Math.floor(sb.rng.next() * l.length);
  return () => {
    if (!l.length) return undefined;
    i %= l.length;
    return l.splice(i, 1)[0];
  };
};

export function generate(sb) {
  if (sb.area < 3500) return { lines: [], noEdge: true };
  let s = 0,
    n = 0;
  for (let k = 0; k < 40; k++) {
    const a = sb.box.x0 + (sb.box.x1 - sb.box.x0) * sb.rng.next(),
      b = sb.box.z0 + (sb.box.z1 - sb.box.z0) * sb.rng.next();
    if (sb.inside(a, b)) {
      s += sb.slope(a, b, 25);
      n++;
    }
  }
  return sb.d.id === 59 || (n && s / n > 0.09) ? village(sb) : maze(sb);
}

/** Flat quarter. Factory towns (铜坂) keep closed works and rows of company housing between the alleys. */
function maze(sb) {
  const { rng } = sb,
    M = new Maze(sb),
    kind = (
      sb.d.id === 45 || sb.zone === 'INDUSTRIAL'
        ? ['works', 'works', 'sheds', 'inns']
        : ['inns', 'sheds', 'inns', 'huts', 'works']
    )[sb.id % (sb.d.id === 45 || sb.zone === 'INDUSTRIAL' ? 4 : 5)],
    T = KIND[kind],
    works = kind === 'works',
    name = named(sb),
    dens = rng.f(0.92, 1.12),
    areas = [];
  const cell = T.cell * 1.3,
    leaf = T.leaf * dens * 1.8;
  let one = 0,
    streets = 0,
    market = null;
  const most = Math.max(1, Math.round(sb.area / 1.5e5));
  const lane = (A) => {
    // widest street first: the market, then a street or two, then lanes for fire engines
    if (!market && A > 45000 && rng.chance(T.market)) {
      market = { cls: R.PEDESTRIAN, w: rng.f(6.4, 8), pr: 40, x: { kind: 'market' }, name: name() };
      return market;
    }
    if (A > 60000 && streets < most) {
      streets++;
      return { cls: R.STREET, sw: rng.chance(0.5) ? 1.5 : 0, pr: 34, name: streets < 3 ? name() : undefined };
    }
    const w = rng.f(4, 5.2);
    return w < 4.5 && rng.chance(0.5)
      ? { cls: R.LANE, w, lf: one++ % 2, lb: one % 2, pr: 12 }
      : { cls: R.LANE, w, pr: 14 };
  };
  const Q = M.pieces().map((p) => [p, 0]),
    cells = [];
  let guard = 0;
  while (Q.length && guard++ < 4000) {
    const [P, d] = Q.pop(),
      A = area(P);
    if (A < cell * rng.f(0.95, 1.35) || d > 24) {
      cells.push(P);
      continue;
    }
    const big = A > 3e4;
    let c = null;
    for (let t = 0; t < 4 && !c; t++)
      c = M.cut(P, {
        fr: big ? [0.36, 0.64] : [0.38, 0.62],
        tilt: 0.22 + t * 0.06,
        kink: big ? 0.05 : 0.09,
        most: 16,
        jog: big ? 0.04 : T.jog * 0.7,
        gap: 21,
        cross: 0.36,
        main: true,
        reach: 45,
        least: 2200,
        thin: 21,
        along: t === 2,
      });
    if (!c) {
      cells.push(P);
      continue;
    }
    M.take(c, lane(A));
    for (const p of c.parts) Q.push([p, d + 1]);
  }
  const alley = (k = 1) => {
    const q = rng.next();
    return q < 0.4
      ? { cls: R.ALLEY, w: rng.f(2.8, 3.5), lf: 1, lb: 1, pr: 3 * k }
      : { cls: R.PEDESTRIAN, w: rng.f(2, 2.9), pr: 0, ...(q > 0.93 && !works ? { x: { kind: 'yokocho' } } : {}) };
  };
  for (const P0 of cells) {
    const A0 = area(P0),
      q = rng.next();
    if (A0 > 5200 && q < T.works) {
      areas.push({ kind: 'works', poly: P0 });
      if (rng.chance(0.35)) M.blind(P0, { cls: R.LANE, w: 4.6 });
      continue;
    }
    if (A0 > 4200 && q < T.works + T.rows && rows(M, P0, rng)) {
      areas.push({ kind: 'rows', poly: P0 });
      continue;
    }
    const S = [[P0, 0]];
    while (S.length) {
      const [P, d] = S.pop(),
        A = area(P),
        want = leaf * rng.f(0.62, 1.42);
      if (A < want || d > 9) {
        M.leaves.push(P);
        if (
          A > 1600 &&
          rng.chance(Math.min(0.95, (A - 800) / 1900)) &&
          M.blind(P, alley(0.5)) &&
          A > 3600 &&
          rng.chance(0.75)
        )
          M.blind(P, alley(0.5));
        continue;
      }
      let c = null;
      for (let t = 0; t < 5 && !c; t++) {
        const e = M.cut(P, {
          fr: [0.3, 0.7],
          tilt: T.tilt + t * 0.04,
          kink: T.kink,
          jog: T.jog,
          gap: 15.5,
          cross: 0.3,
          main: false,
          least: 620,
          thin: 11.5,
          along: t > 2,
        });
        if (e && !e.a.main && !e.b.main) c = e;
      }
      if (!c) {
        M.leaves.push(P);
        for (let t = 0; t < Math.min(3, A / 1900); t++) M.blind(P, alley(0.5));
        continue;
      }
      M.take(c, alley());
      for (const p of c.parts) S.push([p, d + 1]);
    }
  }
  return { lines: M.lines, areas, minLen: 11, minDead: 13, minBlock: 260, minThick: 8, acute: 0.5, endSnap: 8 };
}
/** Characters of a superblock. cell: land between the lanes for fire engines, leaf: blocks between the alleys (m2), tilt, kink, jog: how crooked, rows: share of company housing, works: share of closed factories. */
const KIND = {
  inns: { cell: 10200, leaf: 2950, tilt: 0.12, kink: 0.07, jog: 0.12, rows: 0.12, works: 0.03, market: 1 },
  sheds: { cell: 11500, leaf: 3500, tilt: 0.3, kink: 0.13, jog: 0.24, rows: 0, works: 0.05, market: 0.7 },
  huts: { cell: 10800, leaf: 2700, tilt: 0.42, kink: 0.16, jog: 0.3, rows: 0, works: 0, market: 0.9 },
  works: { cell: 11800, leaf: 3300, tilt: 0.16, kink: 0.07, jog: 0.12, rows: 0.3, works: 0.22, market: 0.5 },
};
/** Company housing: parallel alleys 26 to 30 m apart, every second one closed at one end. */
function rows(M, P, rng) {
  const a = M.cut(P, {
    fr: [0.44, 0.56],
    tilt: 0.05,
    kink: 0,
    jog: 0,
    gap: 14,
    cross: 0.3,
    main: false,
    least: 900,
    thin: 12,
  });
  if (!a) return false;
  let k = 0;
  const S = [P],
    w = rng.f(2.7, 3.4);
  let made = 0;
  while (S.length && k++ < 14) {
    const p = S.pop();
    if (thick(p) < 22 || area(p) < 2300) continue;
    const c = M.cut(p, {
      fr: [0.45, 0.55],
      tilt: 0.05,
      kink: 0,
      jog: 0,
      gap: 13,
      cross: 0.35,
      main: false,
      least: 700,
      thin: 10,
    });
    if (!c || (c.a.main && c.b.main)) {
      M.blind(p, { cls: R.ALLEY, w, lf: 1, lb: 1 }, { kink: 0, jog: 0, tilt: 0.05 });
      continue;
    }
    M.take(c, { cls: R.ALLEY, w, lf: 1, lb: 1, pr: 2 });
    made++;
    S.push(...c.parts);
  }
  return made > 0;
}

/** Fishing village and huts on terraces: paths along the slope 28 to 36 m apart, stairs between them, one lane for the fire engine. */
function village(sb) {
  const { rng } = sb,
    name = named(sb),
    N = contourNet(sb, {
      sep: [39.5, 32.5],
      block: [51, 42],
      cross: [0.2, 0.4],
      joinEnds: 0.6,
      culs: 0.4,
      minLen: 30,
      along: 0.07,
      climb: 0.095,
      flip: [60, 110],
      cliff: 0.52,
      spine: 4,
      spineGap: 130,
      maxLen: 420,
      rmin: 9,
      minLink: 13,
      field: { blur: 1, axis: 0.25, wave: 0.35 },
    }),
    out = [];
  const long = N.lines.filter((l) => l.k === 'line' && N.car(l)).sort((a, b) => b.len - a.len);
  long.forEach((l, i) => {
    l.fire = i % 3 === 0 && l.len > 70;
  });
  for (const l of N.lines) {
    const pts = l.pts;
    if (l.edge === 'land')
      for (const r of byGrade(N.land, pts))
        out.push({
          ...(r.g === 2 ? { cls: R.STAIR, w: 2.6 } : r.g ? { cls: R.LANE, w: 4.6 } : { cls: R.STREET, sw: 0 }),
          pr: 24,
          stairs: false,
          pts: r.pts,
        });
    else if (l.k === 'climb')
      out.push({ cls: R.LANE, w: rng.f(4, 4.8), lf: 1, lb: 1, pr: 30, stairs: false, name: name(), pts });
    else if (l.fire) out.push({ cls: R.LANE, w: rng.f(4, 4.6), lf: 1, lb: 1, pr: 16, pts });
    else
      out.push({
        cls: rng.chance(0.3) ? R.ALLEY : R.PEDESTRIAN,
        w: rng.f(2.1, 3.1),
        ...(l.edge === 'water' ? { cls: R.PEDESTRIAN, w: 4, x: { kind: 'promenade' } } : {}),
        lf: 0,
        lb: 0,
        pr: 6,
        pts: crook(pts, rng),
      });
  }
  for (const l of out)
    if (l.cls === R.ALLEY) {
      l.lf = 1;
      l.lb = 1;
      l.w = Math.max(2.7, l.w);
    }
  for (const q of N.links)
    out.push(
      q.steep
        ? { cls: R.STAIR, w: rng.f(1.8, 2.6), pr: 4, pts: q.pts }
        : {
            cls: q.gate ? R.LANE : q.gr > 0.06 ? R.ALLEY : R.PEDESTRIAN,
            w: q.gate ? 4.2 : q.gr > 0.06 ? 2.8 : rng.f(2, 2.8),
            ...(q.gate || q.gr > 0.06 ? { lf: 1, lb: 1 } : {}),
            pr: q.gate ? 12 : 2,
            pts: q.pts,
          },
    );
  for (const r of N.ramps) out.push({ cls: R.LANE, w: 4, lf: 1, lb: 1, pr: 16, stairs: false, pts: r });
  for (const c of N.culs) out.push({ cls: R.PEDESTRIAN, w: rng.f(2, 2.8), pts: c.pts });
  return { lines: out, noEdge: true, minLen: 11, minDead: 13, acute: 0.5, minBlock: 260, minThick: 8 };
}
/** Paths of a village are not smooth: every third point is pushed aside a little. */
const crook = (p, rng) =>
  p.map((q, i) => (i % 3 === 1 && i < p.length - 1 ? [q[0] + rng.f(-2.2, 2.2), q[1] + rng.f(-2.2, 2.2)] : q));

/** Lots: vacant plots, scrap yards and small workshops first, then the narrow houses of the zone. */
export function layoutBlock(b, kit, { fill }) {
  if (b.mode !== 0 || b.use || b.area < 260) return false;
  const { rng } = b,
    works = b.dist === 45 || b.zone === 'INDUSTRIAL',
    S = USES.scrap.r,
    V = USES.vacant.r;
  if (b.area > 4300 && b.thick > 42 && (works || rng.chance(0.4))) {
    if (rng.chance(0.5)) b.special('scrap', S, { w: rng.f(30, 62), d2: rng.f(28, 52) });
    b.whole({ w: [20, 90], d: [18, 70], zone: 'INDUSTRIAL', tab: 'INDUSTRIAL' });
    if (rng.chance(0.4)) b.whole({ w: [20, 60], d: [18, 50], zone: 'INDUSTRIAL', tab: 'INDUSTRIAL' });
    if (rng.chance(0.7)) b.special('vacant', V, { w: rng.f(14, 28), d2: rng.f(14, 28) });
  } else {
    if (b.thick > 21 && rng.chance(works ? 0.17 : 0.07))
      b.whole({ w: [18, 40], d: [18, 34], zone: 'INDUSTRIAL', tab: 'INDUSTRIAL' });
    else if (b.thick > 24 && rng.chance(0.03)) b.special('scrap', S, { w: rng.f(20, 34), d2: rng.f(20, 30) });
    const n = Math.floor((b.area / 1500) * rng.f(0, works ? 1.5 : 1.1) + rng.f(0, 0.55));
    for (let i = 0; i < Math.min(4, n); i++)
      b.special('vacant', V, { w: rng.f(5.5, 13), d2: rng.f(8, 15), on: rng.chance(0.6) ? 'calm' : '' });
  }
  fill(b);
  return true;
}
