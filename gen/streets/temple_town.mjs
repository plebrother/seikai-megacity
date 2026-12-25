// Old castle, merchant and temple towns: one main street of storehouses with a crank at the old gate, deep narrow lots, a lane of temples side by side, a samurai quarter of walled gardens,
// an approach with trees to the shrine, bent outer streets on the line of the old moat.
import { ROADS as R } from '../../core/constants.js';
import {
  polyLen,
  area,
  station,
  oldRoad,
  slopes,
  warp,
  mainLine,
  quarters,
  axisOf,
  fillGrid,
  split,
  norm,
  closestOnLine,
  inPoly,
  toRoad,
  centroid,
} from '../lib/street-grid_shitamachi.mjs';
import { USES } from '../../src/buildings/uses.js';

const TWO = { cls: R.LANE, w: 5, sw: 0 },
  QUIET = { cls: R.LANE, w: 4.2, lf: 1, lb: 1, sw: 0 },
  one = (w, s) => ({ cls: R.LANE, w, lf: 1, lb: 0, sw: 0, one: s }),
  PATH = (w) => ({ cls: R.ALLEY, w, lf: 0, lb: 0, sw: 0, pr: -5 });
/** Kinds of places. mix: weights of the quarters behind the main street [temples, samurai, townspeople], crank: chance of a kinked main street, bend: how much streets follow the land. */
const TOWN = {
  castle: {
    mix: [2, 4, 3],
    crank: 0.9,
    bend: 0.3,
    main: { cls: R.STREET, w: 6.5, sw: 1 },
    names: ['本町通', '大手通', '武家屋敷通', '寺町通', '外濠通'],
  },
  merchant: {
    mix: [2, 2, 4],
    crank: 1,
    bend: 0.35,
    main: { cls: R.STREET, w: 6.5, sw: 0.8 },
    names: ['藏造通', '时之钟通', '寺町通', '点心屋横丁', '濠端通'],
  },
  valley: {
    mix: [6, 1, 4],
    crank: 0.25,
    bend: 0.5,
    main: { cls: R.LANE, w: 5.5, sw: 0 },
    names: ['谷中参道', '猫坂通', '寺町通', '墓地通', '蛍沢小路'],
  },
  pilgrim: {
    mix: [2.4, 1, 5],
    crank: 0.3,
    bend: 0.25,
    main: { cls: R.PEDESTRIAN, w: 7, x: { kind: 'sando' } },
    names: ['帝舟参道', '团子通', '渡口道', '寺町通', '庚申通'],
  },
  spring: {
    mix: [4, 0.5, 3],
    crank: 0.4,
    bend: 0.7,
    main: { cls: R.LANE, w: 5.2, sw: 0, x: { tree: 'sakura' } },
    names: ['瑞泉参道', '泉水小路', '谷户道', '石阶道', '寺町通'],
  },
};
const OF = { 5: 'castle', 49: 'merchant', 72: 'valley', 81: 'pilgrim', 97: 'spring' };

export function generate(sb, kit) {
  const { rng } = sb,
    lines = [],
    areas = [],
    key = OF[sb.d.id] || 'merchant',
    T = TOWN[key],
    names = T.names.slice(),
    take = (k) => {
      const n = names[k];
      names[k] = undefined;
      return n;
    },
    round = (p) => p.map((q) => [Math.round(q[0] * 10) / 10, Math.round(q[1] * 10) / 10]);
  if (sb.area < 9000) return { lines };
  const st = station(sb, 500),
    old = oldRoad(sb, 260),
    cuts = [];
  let main = null;
  if (sb.area > 6e4) {
    if (old) main = old.pts;
    else main = mainLine(sb, kit, st && st.d < 400 ? st : null, { bend: T.bend + 0.2, min: 170, max: 950 })?.pts;
  }
  if (main) {
    const L = polyLen(main),
      k =
        !old && L > 260 && rng.chance(T.crank)
          ? crank(sb, kit, main, L * rng.f(0.42, 0.6), rng.f(20, 27) * rng.sign())
          : null,
      m = { ...T.main, pr: 70, name: take(0) }; // the kink at the old gate: both ends go on as lanes
    if (k) {
      lines.push({ ...m, pts: k.a }, { ...m, pts: k.b }, { ...m, pts: k.c, pr: 71 });
      for (const p of k.ext) lines.push({ ...QUIET, pts: p, pr: 30 });
      main = k.all;
    } else if (m.cls === R.PEDESTRIAN && L > 420) {
      const [p, q] = split(kit, main, [rng.f(300, 380)]);
      lines.push({ ...m, pts: p }, { cls: R.STREET, w: 6, sw: 1, name: m.name, pr: 69, pts: q });
    } else lines.push({ ...m, pts: main });
    cuts.push(main);
    areas.push({ type: 'main', pts: round(main) });
  }
  // the street on the line of the old moat, bent, with cherry trees; in the valley the path of the stream
  if (main && sb.area > 2.2e5 && rng.chance(0.75)) {
    const b = sb.box,
      l = mainLine(
        sb,
        kit,
        { x: b.x0 + rng.next() * (b.x1 - b.x0), z: b.z0 + rng.next() * (b.z1 - b.z0) },
        { bend: 0.95, min: 200, max: 800 },
      )?.pts;
    if (
      l &&
      [0, 0.5, 1].every((t) => {
        const p = kit.pointAt(l, polyLen(l) * t);
        return closestOnLine(main, p.x, p.z).d > 85;
      })
    ) {
      cuts.push(l);
      lines.push({
        cls: R.LANE,
        w: 5,
        sw: 0,
        x: { kind: key === 'spring' || key === 'valley' ? 'greenway' : '', tree: 'sakura' },
        pts: l,
        pr: 45,
        name: take(4),
      });
    }
  }
  const Q = quarters(sb, kit, cuts, {
    tu: 330,
    tv: 250,
    ang: sb.ang,
    regular: key === 'castle' ? 1 : 0.35,
    jitter: 0.3,
    bend: T.bend,
    border: (A) => ({ ...(A > 2.6e5 ? { cls: R.STREET, w: 5.8, sw: 1.2, pr: 20 } : { ...TWO, pr: 15 }) }),
  });
  lines.push(...Q.lines);
  const ends = Q.lines.flatMap((l) => [l.pts[0], l.pts[l.pts.length - 1]]);
  let row = 0;
  for (const q of Q.quarters) {
    const A = area(q);
    if (A < 3000) continue;
    const ax = axisOf(sb, q, 0.25),
      front = main && q.some((p) => closestOnLine(main, p[0], p[1]).d < 4),
      hill = sb.slope(...centroid(q), 60) > 0.1;
    let kind = front && !(key === 'valley' && rng.chance(0.5)) ? 3 : A < 9000 ? 2 : rng.weighted([0, 1, 2], T.mix);
    if (kind === 0 && row > 2) kind = 2;
    let dir = rng.sign(),
      dc = rng.sign();
    const nx = main && front ? along(main, q) : null,
      t = nx === null ? 0 : Math.round((nx - ax) / (Math.PI / 2)) * (Math.PI / 2),
      ang = nx === null ? ax + (kind && rng.chance(0.4) ? Math.PI / 2 : 0) : Math.abs(nx - ax - t) < 0.35 ? ax + t : nx; // rows run along the main street
    const S = [
      // rows, cross streets and alleys of each kind of quarter
      {
        len: [150, 210],
        dep: () => rng.f(74, 96),
        aligned: 0.3,
        merge: 0,
        skip: 0.1,
        lane: () => ({ ...one(4.2, (dir = -dir)) }),
      },
      {
        len: [118, 160],
        dep: () => rng.f(60, 72),
        aligned: 0.35,
        merge: 0.05,
        skip: 0.08,
        lane: () => (rng.chance(0.4) ? TWO : one(4.2, (dir = -dir))),
      },
      {
        len: [92, 132],
        dep: () => rng.f(48, 64),
        aligned: 0.5,
        merge: 0.1,
        skip: 0.06,
        lane: () => (rng.chance(0.25) ? TWO : one(rng.f(3.8, 4.3), (dir = -dir))),
      },
      {
        len: [100, 140],
        dep: (i) => (i ? rng.f(60, 74) : 68),
        aligned: 0.4,
        merge: 0.04,
        skip: 0.05,
        lane: () => (rng.chance(0.3) ? TWO : one(4.2, (dir = -dir))),
      },
    ][kind];
    const G = fillGrid(sb, kit, q, {
      ends,
      ang,
      len: S.len,
      dep: S.dep,
      aligned: S.aligned,
      merge: hill ? 0 : S.merge,
      skip: S.skip,
      maxDep: 150,
      row: (i) => ({
        ...S.lane(),
        pr: 2,
        ...(kind === 0 && i === 1 && row === 0
          ? { name: take(3), x: { tree: 'ginkgo' } }
          : kind === 1 && i === 1
            ? { name: take(2) }
            : {}),
      }),
      col: () => ({ ...(rng.chance(0.3) ? TWO : one(rng.f(3.6, 4.2), (dc = -dc))), pr: 1 }),
      alley: (c) => {
        const { u0, u1, v0, v1, l, d, line, free, mark } = c,
          u = u0 + l * rng.f(0.36, 0.64),
          s = rng.i(0, 1);
        if (kind === 0 || l < 64) return;
        const go = (e, at) => {
          if (free(u, s)) {
            mark(u, s);
            line(u, s ? v1 : v0, u, s ? v1 - e : v0 + e, at);
          }
        };
        if (kind === 1) {
          if (rng.chance(0.34)) go(d * 0.6, QUIET);
          return;
        }
        if (kind === 3) {
          if (rng.chance(0.5)) {
            if (free(u, 1 - s)) {
              mark(u, 1 - s);
              go(d, PATH(rng.f(2.7, 3.2)));
            }
          } else if (rng.chance(0.45)) go(d * 0.58, PATH(3));
          return;
        }
        if (d > 40 && rng.chance(0.42)) go(Math.max(24, d * 0.62), rng.chance(0.5) ? QUIET : PATH(3));
      },
    });
    lines.push(...G.lines);
    if (kind === 0) row++;
    if (kind < 2 || kind === 3) areas.push({ type: ['temples', 'samurai', '', 'merchant'][kind], poly: round(q) });
  }
  if (main) approach(sb, kit, lines, main, take, key);
  const mv = warp(
    sb,
    lines,
    { valley: 20, spring: 22, pilgrim: 9, merchant: 8, castle: 6 }[key],
    key === 'valley' || key === 'spring' ? 460 : 380,
  );
  for (const a of areas) {
    if (a.pts) a.pts = round(a.pts.map(mv));
  }
  slopes(sb, lines, key === 'spring' || key === 'valley' ? 0.6 : 0.4);
  return { lines, areas, minBlock: 420, minThick: 11, minDead: 17, edgeCls: R.LANE };
}
/** Direction of the main street along a quarter, or null. */
function along(main, q) {
  let dx = 0,
    dz = 0;
  for (let i = 1; i < main.length; i++) {
    const a = main[i - 1],
      b = main[i];
    if (closestOnLine([...q, q[0]], (a[0] + b[0]) / 2, (a[1] + b[1]) / 2).d < 5) {
      dx += b[0] - a[0];
      dz += b[1] - a[1];
    }
  }
  return dx || dz ? Math.atan2(dz, dx) : null;
}
/** Kinked main street: the second half stands `off` metres beside the first. The old lines go on as lanes for a block. */
function crank(sb, kit, main, s, off) {
  const L = polyLen(main),
    p = kit.pointAt(main, s),
    [dx, dz] = norm(
      kit.pointAt(main, s + 8).x - kit.pointAt(main, s - 8).x,
      kit.pointAt(main, s + 8).z - kit.pointAt(main, s - 8).z,
    ),
    nx = -dz,
    nz = dx,
    a = kit.cut2(main, 0, s),
    b0 = kit.cut2(main, s, L),
    n = b0.length,
    Lb = L - s;
  let t = 0;
  const b = b0.map((q, i) => {
    if (i) t += Math.hypot(q[0] - b0[i - 1][0], q[1] - b0[i - 1][1]);
    const f = off * Math.min(1, Math.max(0, (Lb - t) / (Lb * 0.6)));
    return [q[0] + nx * f, q[1] + nz * f];
  });
  if (n < 3 || !b.every((q, i) => i > n - 3 || sb.inside(q[0], q[1]))) return null;
  const E = [p.x, p.z],
    F = b[0],
    e1 = [E[0] + dx * 74, E[1] + dz * 74],
    e2 = [F[0] - dx * 74, F[1] - dz * 74];
  if (![e1, e2].every((q) => sb.inside(q[0], q[1]) && toRoad(sb, q[0], q[1]) > 25)) return null;
  return { a, b, c: [E, F], ext: [], all: [...a, ...b] };
}
/** Approach with stone lanterns and trees from the main street to the shrine at the edge of the quarter. */
function approach(sb, kit, lines, main, take, key) {
  if (sb.area < 1.4e5 || key === 'pilgrim') return;
  const L = polyLen(main),
    p = kit.pointAt(main, L * sb.rng.f(0.28, 0.36)),
    [dx, dz] = norm(kit.pointAt(main, L * 0.4).x - p.x, kit.pointAt(main, L * 0.4).z - p.z),
    s = sb.rng.sign(),
    n = [-dz * s, dx * s];
  let e = 0;
  for (let t = 8; t < 230; t += 6) {
    const x = p.x + n[0] * t,
      z = p.z + n[1] * t;
    if (!sb.inside(x, z) || toRoad(sb, x, z) < 40 || sb.slope(x, z) > 0.4) break;
    e = t;
  }
  if (e < 90) return;
  lines.push({
    cls: R.PEDESTRIAN,
    w: 5.5,
    x: { kind: 'sando', tree: 'zelkova' },
    pts: [
      [p.x, p.z],
      [p.x + n[0] * e, p.z + n[1] * e],
    ],
    pr: 50,
    name: take(1),
  });
}

/** Lots of the merchant street (deep and narrow), rows of temples with graves behind, walled gardens of the samurai. The rest is the usual arrangement. */
export function layoutBlock(b, kit, { fill }) {
  if (b.mode !== 0 || b.use || b.zone !== 'HERITAGE') return false;
  const { rng } = b,
    c = [(b.box.x0 + b.box.x1) / 2, (b.box.z0 + b.box.z1) / 2],
    here = b.areas.find((a) => a.poly && inPoly(a.poly, c[0], c[1])),
    kind = here?.type,
    main = b.areas.filter((a) => a.type === 'main'),
    on = () => ({ zone: 'HERITAGE', tab: 'HERITAGE' }),
    S0 = b.sides.filter((s) => s.open && s.L > 12).sort((p, q) => q.weight - p.weight);
  if (!S0.length) return false;
  let n = 0;
  for (const s of S0) {
    const m = b.at(s, s.L / 2);
    if (s.L < 16 || !main.some((a) => closestOnLine(a.pts, m[0], m[1]).d < 11)) continue;
    const deep = Math.max(16, Math.min(38, b.thick * 1.25)); // storehouses: the lot runs back to the lane behind, its rear end belongs to a second building when there is room
    n += b.row(
      s,
      (k, r) => ({ w: r.chance(0.12) ? r.f(9.5, 13) : r.f(5.2, 8.6), d: deep * r.f(0.82, 1) }),
      { w: 5, d: 13 },
      { dmax: 38, half: false, keep: 13, gap: [0.04, 0.3], inset: 0.25, on },
    );
  }
  if (kind === 'temples' && b.area > 1500 && b.thick > 26) {
    const s = S0.reduce((p, q) => (q.L > p.L ? q : p)),
      u = USES.temple.r,
      g = USES.cemetery.r,
      D = Math.min(u[3], Math.max(u[2] + 6, b.thick * 0.95));
    for (const t of [s, ...S0.filter((q) => q !== s && q.L > s.L * 0.7)]) {
      const T = b.gaps(t, 26, 34).flatMap((q) => {
        const L = q[1] - q[0],
          k = Math.max(1, Math.round(L / rng.f(44, 62))),
          w = Math.min(68, L / k),
          o = [];
        for (let i = 0; i < k; i++) o.push([q[0] + (L * i) / k, q[0] + (L * i) / k + w]);
        return o;
      });
      for (const [a, e] of T) {
        const st = b.strip(t, a, e, 120);
        if (!st || st.free < 26) continue;
        const both = st.free > 62,
          d = both ? Math.min(D, st.free * 0.6, 58) : Math.min(st.free, 78);
        if (b.crowded(st, d)) continue;
        if (rng.chance(0.14)) continue; // a house between the temples
        const l = b.putStrip(st, d, {
          side: t,
          a,
          b: e,
          flags: b.corner(t, a, e),
          use: 'temple',
          zone: 'HERITAGE',
          maxFront: 5,
          maxDrop: 10,
        });
        if (!l) continue;
        n++;
        const r = Math.min(g[3], st.free - d - 0.5, 40);
        if (r > g[2] && st.w > g[0])
          b.putAt(st, 0, st.w, d + 0.3, d + r, { use: 'cemetery', zone: 'HERITAGE', maxFront: 6, maxDrop: 10 });
      }
    }
  }
  if (kind === 'samurai' && b.thick > 22)
    for (const s of S0)
      n += b.row(s, (k, r) => ({ w: r.f(17, 28), d: r.f(24, 34) }), { w: 14, d: 18 }, { dmax: 36, inset: 0.6, on });
  if (!n) return false;
  fill(b);
}
