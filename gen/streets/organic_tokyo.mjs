// 塔下, 坂谷, 青樱, 松野, 文坂, 高田台, 北町, 矶町, 船津, 春见, 若叶台, 竹里 and all housing without a plan of its own: quarters that grew. Field paths became streets, fields were divided one by one.
// Order of work = order of history: edges of water, parks and railways; old highway, valley path, viaduct; shopping street of the station; old roads from gate to gate; then the fields between them,
// each with its own direction, depth and length of blocks; last dead ends, alleys, stairs and names. The engine is gen/lib/street-organic_tokyo.mjs.
import { ROADS as R } from '../../core/constants.js';
import { polyLen, inPoly, dist2, closestOnLine, pointAt, segInt, bbox } from '../../core/geo.js';
import { hash01 } from '../../core/rng.js';
import { extent, longAxis, chords } from '../lib/street-kit.mjs';
import { Town, Field, innerPoint, lineAngle } from '../lib/street-organic_tokyo.mjs';
import { USES } from '../../src/buildings/uses.js';
import { city, touching, nameOf } from '../lib/street-organic_tokyo-city.mjs';
const PI = Math.PI,
  clamp = (v, a, b) => (v < a ? a : v > b ? b : v),
  HA = 1e4;

// tu, tv block length and depth of two rows (street centre to street centre), dv depth of blocks with an inner row, pd share of those; ag size of a group (ha) that shares one direction; gap distance between old roads (half);
// wig wandering in metres; cross chance that a street goes on across another one; dead chance of a dead end in a deep block; reg share of planned grids; alley share of alleys among the cross streets
const ZONE = {
  RES_LOW: {
    tu: 114,
    tv: 41,
    dv: 76,
    pd: 0.82,
    ag: 3.2,
    gap: 122,
    wig: 10,
    cross: 0.42,
    dead: 0.34,
    reg: 0.13,
    alley: 0.34,
  },
  RES_MID: {
    tu: 116,
    tv: 44,
    dv: 78,
    pd: 0.78,
    ag: 3.4,
    gap: 122,
    wig: 9,
    cross: 0.44,
    dead: 0.32,
    reg: 0.18,
    alley: 0.28,
  },
  MIXED: {
    tu: 112,
    tv: 47,
    dv: 76,
    pd: 0.72,
    ag: 2.8,
    gap: 116,
    wig: 9,
    cross: 0.4,
    dead: 0.18,
    reg: 0.18,
    alley: 0.36,
  },
  COMMERCIAL: {
    tu: 98,
    tv: 52,
    dv: 70,
    pd: 0.6,
    ag: 2.6,
    gap: 104,
    wig: 3.5,
    cross: 0.45,
    dead: 0.18,
    reg: 0.25,
    alley: 0.45,
  },
  CBD: { tu: 100, tv: 58, dv: 78, pd: 0.4, ag: 4, gap: 115, wig: 0.5, cross: 0.4, dead: 0.12, reg: 0.6, alley: 0.25 },
  OLDTOWN: { tu: 94, tv: 40, dv: 66, pd: 0.8, ag: 1.9, gap: 96, wig: 6, cross: 0.4, dead: 0.34, reg: 0, alley: 0.62 },
  SUBURB: {
    tu: 112,
    tv: 42,
    dv: 70,
    pd: 0.66,
    ag: 4,
    gap: 135,
    wig: 6,
    cross: 0.16,
    dead: 0.55,
    reg: 0.12,
    alley: 0.18,
  },
  WATERFRONT: {
    tu: 124,
    tv: 62,
    dv: 84,
    pd: 0.5,
    ag: 5,
    gap: 150,
    wig: 1,
    cross: 0.4,
    dead: 0.2,
    reg: 0.5,
    alley: 0.15,
  },
};
// what makes one district different from the next (field d.id): factors tu, tv; other values replace those of the zone
const DIST = {
  7: { tu: 1.02, reg: 0.1, slopeNames: 1, tree: ['ginkgo', 'camphor'] },
  15: { valley: 1, reg: 0, wig: 6, cross: 0.4 },
  19: { tu: 0.96, tree: ['zelkova'], alley: 0.46, wig: 7 },
  21: { wig: 10, reg: 0.06, dead: 0.3, turn: 24, ag: 0.8, cross: 0.36 },
  26: { slopeNames: 1, temples: 2, tree: ['ginkgo'], alley: 0.42 },
  27: { tu: 1.06, reg: 0.24 },
  28: { tu: 1.05, tv: 1.05, reg: 0.12, fields: 1, wig: 9, turn: 20 },
  69: { shore: 1, tu: 1.08, wig: 9, tree: ['none'] },
  71: { shore: 1, tu: 1.12, wig: 7, gap: 100 },
  86: { reg: 0.24, tu: 0.98 },
  87: { reg: 0.2, cross: 0.4, dead: 0.24 },
  88: { tu: 1.08, tv: 1.06, fields: 1, wig: 9.5, reg: 0.05, turn: 22, dead: 0.26, cross: 0.46 },
};
function styleOf(sb, key) {
  const z =
      ZONE[key] ||
      (key === 'RES_HIGH'
        ? ZONE.WATERFRONT
        : key === 'POOR' || key === 'HERITAGE'
          ? ZONE.OLDTOWN
          : key === 'HILLSIDE'
            ? ZONE.RES_LOW
            : ZONE.MIXED),
    d = DIST[sb.d?.id] || {},
    near = key === (sb.d?.zone || key);
  return {
    ...z,
    ...(near
      ? {
          wig: d.wig ?? z.wig,
          reg: d.reg ?? z.reg,
          dead: d.dead ?? z.dead,
          cross: d.cross ?? z.cross,
          alley: d.alley ?? z.alley,
          gap: d.gap ?? z.gap,
        }
      : {}),
    ag: z.ag * (d.ag ?? 1),
    tu: z.tu * (d.tu ?? 1),
    tv: z.tv * (d.tv ?? 1),
    dv: z.dv * (d.tv ?? 1),
    turn: d.turn ?? 14,
    key,
    d,
  };
}

/** Streets of the shopping valley 坂谷, the first ones nearest to the station. */
const VALLEY = ['中央街', '风车坂', '公园坂通', '百轩小路', '井之头巷', '神原通'];

// ---------------------------------------------------------------- the pattern
export function generate(sb) {
  const T = new Town(sb),
    S = styleOf(sb, sb.zone),
    rng = sb.rng,
    D = S.d,
    C = city();
  T.S = S;
  T.names = new Set();
  T.shops = [];
  const lane = { cls: R.LANE, w: 5, lf: 1, lb: 1 },
    edge = (s) => {
      if (s.t === 'border' || (s.t === 'land' && !s.edge)) return null;
      if (s.t === 'land') return { cls: R.STREET, w: 6, sw: 0 };
      const old = S.key === 'OLDTOWN';
      if (s.t === 'closed') return { ...lane, x: { tree: 'sakura' } };
      if (s.t === 'water')
        return old
          ? { cls: R.STREET, w: 6, sw: 0 }
          : rng.chance(0.3)
            ? { cls: R.STREET, w: 6, sw: 1.5, x: { tree: 'sakura' } }
            : { ...lane, x: { tree: 'sakura' } };
      if (s.t === 'park') return rng.chance(0.4) ? { cls: R.STREET, w: 6, sw: 2 } : { ...lane, w: 5.5 };
      if (s.t === 'landmark') return { cls: R.STREET, w: 6, sw: 2 };
      return rng.chance(0.55) ? { ...lane } : null;
    };
  const parts = T.base(edge, (c) =>
    c.kind === 'canal' ? { cls: R.STREET, w: 6, sw: 1 } : { ...lane, w: 4.4, x: { tree: 'sakura' } },
  );
  for (const part of parts) {
    part.S = S;
    try {
      roads(T, part, S, C);
    } catch (e) {
      if (T.debug) throw e;
    }
    let F = [];
    try {
      F = T.divide(part);
    } catch (e) {
      if (T.debug) throw e;
    }
    for (const f of F) field(T, f, part);
  }
  approaches(T);
  deadEnds(T);
  bridges(T, parts);
  name(T);
  T.oneways();
  T.walls();
  T.hug();
  T.avoid();
  return {
    lines: T.lines
      .filter((l) => l.pts.length > 1 && !l.skip)
      .map((l) => ({
        cls: l.cls,
        pts: l.pts,
        pr: l.pr,
        w: l.w,
        lf: l.lf,
        lb: l.lb,
        sw: l.sw ?? 0,
        name: l.name,
        x: l.x,
      })),
    areas: T.areas,
    noEdge: true,
    minLen: 14,
    minDead: 17,
    T,
  };
}

// ---------------------------------------------------------------- old roads
function roads(T, part, S, C) {
  const { sb, rng } = T,
    D = S.d,
    A = part.area / HA;
  if (A < 1.6) return;
  const F = (part.F = new Field(T, part, {
      wind: S.key === 'COMMERCIAL' || S.key === 'CBD' ? 0.4 : S.reg > 0.4 ? 0.3 : 1,
      low: D.valley ? 2.2 : 0,
    })),
    b = part.box;
  spurs(T, F, part);
  // the highway of old days, unless a main road took its place
  for (const o of C.old)
    if (touching(o.b, b))
      given(
        T,
        F,
        part,
        o.pts,
        { cls: R.STREET, w: 6.5, sw: 1.2, lf: 1, lb: 1, pr: 38, name: o.zh, old: 1, x: { shops: 1 } },
        46,
      );
  // the street along a viaduct
  for (const v of C.viaducts)
    if (touching(v.b, b, 20))
      for (const k of v.both ? [v.side, -v.side] : [v.side])
        given(T, F, part, offset(v.pts, k * (v.half + 3.2)), { cls: R.LANE, w: 5, lf: 1, lb: 1, pr: 24 }, 40);
  // valley floors: a stream under the ground became a path, or the valley got its street
  for (const v of C.valleys)
    if (touching(v.b, b)) {
      if (v.use > 0.82) continue;
      const green = v.use < 0.55;
      given(
        T,
        F,
        part,
        v.pts,
        green
          ? {
              cls: R.PEDESTRIAN,
              w: 3 + 2 * hash01(v.id, 3),
              lf: 0,
              lb: 0,
              path: 1,
              pr: 30,
              x: { kind: 'greenway', tree: hash01(v.id, 4) < 0.6 ? 'sakura' : 'zelkova' },
              name: nameOf('GREEN', v.id, 1),
              valley: v.id,
            }
          : {
              cls: R.LANE,
              w: 5.2,
              lf: 1,
              lb: 1,
              pr: 26,
              valley: v.id,
              name: hash01(v.id, 8) < 0.5 ? nameOf('OLD', v.id, 2) : undefined,
            },
        44,
        1,
      );
    }
  shops(T, F, part, S, C);
  let n = 0;
  const big = A > 110 ? 2 : A > 60 ? 1 : 0,
    max = Math.ceil(A / 2.2) + 4;
  for (let k = 0; k < max; k++) {
    const g = F.gap();
    if (g.q < 0 || g.d < S.gap) break;
    const first = n < Math.max(1, Math.round(A / 32)),
      o =
        n < big
          ? { cls: R.COLLECTOR, w: 8, sw: 2, lf: 1, lb: 1, pr: 34, old: 1 }
          : first
            ? { cls: R.STREET, w: 6, sw: rng.chance(0.3) ? 1.5 : 0, lf: 1, lb: 1, pr: 30, old: 1 }
            : { cls: R.LANE, w: 5 + 0.5 * rng.next(), lf: 1, lb: 1, pr: 20, old: n < A / 14 ? 1 : 0 };
    if (o.cls <= R.STREET && D.tree && rng.chance(0.6)) o.x = { tree: rng.pick(D.tree) };
    const l =
      F.through(g.q, first ? { road: n ? 190 : 1e9, long: 0.55 } : { road: 40, gate: 25 }, o) ||
      (first && F.through(g.q, { road: 40 }, o));
    if (l) n++;
    else F.stamp([F.xy(g.q)], -3, F.r * 2.2);
  }
}
/** Main roads that end inside the land: they part the fields like any street, and near their end a cross street leads on to both sides. */
function spurs(T, F, part) {
  const { sb } = T;
  for (const s of sb.inner) {
    const L = polyLen(s.pts),
      m = pointAt(s.pts, L / 2);
    if (s.t !== 'road' || s.open === false || L < 70 || !inPoly(part.poly, m.x, m.z)) continue;
    const far = (p) => {
        let d = 1e9;
        for (const w of sb.sides) if (w.t === 'road') d = Math.min(d, closestOnLine(w.pts, p[0], p[1]).d);
        return d;
      },
      e = [s.pts[0], s.pts[s.pts.length - 1]],
      d = e.map(far),
      main = { k: 'main' };
    const lab = T.lay(
      { cls: s.cls, w: s.w || 14, lf: 1, lb: 1, pr: 99, pts: s.pts.map((p) => [p[0], p[1]]), part, skip: 1 },
      T.port(...e[0], d[0] < 3 ? main : null),
      T.port(...e[1], d[1] < 3 ? main : null),
    );
    F.stamp(s.pts, lab.id);
    for (const k of [0, 1]) {
      if (d[k] < 30) continue;
      const c = Math.max(12, (k ? s.c1 : s.c0) ?? 20) + 2,
        q = pointAt(s.pts, k ? L - c : c),
        at = [q.x, q.z],
        g = F.cell(q.x, q.z),
        l =
          g >= 0 && F.in[g]
            ? F.through(
                g,
                { road: 40, gate: 15, not: lab.id, at },
                { cls: R.STREET, w: 6, sw: 1.2, lf: 1, lb: 1, pr: 33, old: 1 },
              )
            : null;
      if (l) T.on(l.id, T.port(q.x, q.z, lab));
    }
  }
}
const offset = (p, d) => {
  const n = p.length;
  return p.map((b, i) => {
    const a = p[Math.max(0, i - 1)],
      c = p[Math.min(n - 1, i + 1)],
      dx = c[0] - a[0],
      dz = c[1] - a[1],
      l = Math.hypot(dx, dz) || 1;
    return [b[0] + (dz / l) * d, b[1] - (dx / l) * d];
  });
};
/** A line that was there before: the stretches inside this part, their ends joined to what lies there. free: distance from main roads below which it is given up. */
function given(T, F, part, pts, o, free = 40, dry = 0) {
  const { sb } = T,
    p = [];
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1],
      c = pts[i];
    if (
      Math.max(a[0], c[0]) < part.box.x0 - 30 ||
      Math.min(a[0], c[0]) > part.box.x1 + 30 ||
      Math.max(a[1], c[1]) < part.box.z0 - 30 ||
      Math.min(a[1], c[1]) > part.box.z1 + 30
    ) {
      if (p.length && p[p.length - 1]) p.push(null);
      continue;
    }
    if (!p.length || !p[p.length - 1]) p.push(a);
    const m = Math.ceil(dist2(a, c) / 12);
    for (let k = 1; k <= m; k++) p.push([a[0] + ((c[0] - a[0]) * k) / m, a[1] + ((c[1] - a[1]) * k) / m]);
  }
  let run = [];
  const runs = [],
    end = () => {
      if (run.length > 8) runs.push(run);
      run = [];
    };
  for (const q of p) {
    if (q && part.rings.reduce((s, r) => s !== inPoly(r.p, q[0], q[1]), false)) {
      const k = F.cell(q[0], q[1]),
        blocked =
          dry &&
          [
            [45, 0],
            [-45, 0],
            [0, 45],
            [0, -45],
          ].some((e) => sb.water(q[0] + e[0], q[1] + e[1]));
      if (k < 0 || blocked) end();
      else run.push(q);
    } else end();
  }
  end();
  for (const r of runs) {
    // too close to a main road or to another street over most of its length: no use
    let close = 0;
    for (const q of r) {
      const k = F.cell(q[0], q[1]);
      if (k >= 0 && F.in[k] && F.d[k] < free) close++;
    }
    if (close > r.length * 0.45 && close * 12 > 60) continue;
    let cur = r;
    for (const L of T.lines) {
      if (L.edge || L.part !== part) continue;
      const hit = cross(cur, L.pts);
      if (hit >= 0) cur = hit > cur.length / 2 ? cur.slice(0, hit) : cur.slice(hit + 1);
    }
    if (cur.length < 9) continue;
    const fix = (l) => {
      const e = l[0],
        from = l[Math.min(4, l.length - 1)];
      let best = null;
      for (const g of part.rings)
        for (let i = 0, n = g.p.length; i < n; i++) {
          const c = closestOnLine([g.p[i], g.p[(i + 1) % n]], e[0], e[1]);
          if (!best || c.d < best.d) best = { d: c.d, lab: g.l[i], x: c.x, z: c.z };
        }
      for (const L of T.lines)
        if (!L.edge && L.part === part) {
          const c = closestOnLine(L.pts, e[0], e[1]);
          if (c.d < best.d + 2) best = { d: c.d, lab: { k: 'st', id: L.id }, x: c.x, z: c.z };
        }
      if (best.d > 40) return null;
      const a =
        best.lab.k === 'main'
          ? T.attachMain(best.lab, best.x, best.z, from, 44)
          : best.lab.k === 'st'
            ? T.attach(best.lab.id, best.x, best.z, from, { cross: 0.5 })
            : null;
      return a && { o: a, lab: best.lab };
    };
    const a = fix(cur),
      c = fix(cur.slice().reverse());
    if (!a && !c) continue;
    const l = F.course(a?.o, cur, c?.o),
      id = T.lay(
        { ...o, x: o.x?.kind || o.x?.tree ? { ...o.x } : undefined, pts: l, part },
        a && T.dock(a.o, a.lab),
        c && T.dock(c.o, c.lab),
      );
    F.stamp(l, id.id);
  }
}
function cross(p, q) {
  for (let i = 1; i < p.length; i++)
    for (let k = 1; k < q.length; k++) if (segInt(p[i - 1], p[i], q[k - 1], q[k])) return i - 1;
  return -1;
}

/** Shopping streets that start at the exits of a station. */
function shops(T, F, part, S, C) {
  const { sb } = T;
  for (const s of C.stations) {
    if (!touching(part.box, { x0: s.x, x1: s.x, z0: s.z, z1: s.z }, 260) || !s.exits.length) continue;
    const n = s.exits.length,
      hub = s.rank >= 4;
    let made = 0;
    for (let i = 0; i < n; i++) {
      const e = s.exits[(i + s.seed) % n];
      let dx = e.x - s.x,
        dz = e.z - s.z;
      const l = Math.hypot(dx, dz) || 1;
      dx /= l;
      dz /= l;
      const X = e.x + dx * 46,
        Z = e.z + dz * 46;
      if ((!hub && i > 1) || made >= (s.rank > 4 ? 2 : 1)) break;
      if (T.shops.some((q) => Math.hypot(q.x - e.x, q.z - e.z) < 170)) continue;
      let q = -1,
        m = 75;
      for (let k = 0; k < F.in.length; k++)
        if (F.in[k] && F.d[k] > F.r * 0.9) {
          const [x, z] = F.xy(k),
            d = Math.hypot(x - X, z - Z);
          if (d < m) {
            m = d;
            q = k;
          }
        }
      if (q < 0) continue;
      F.flood(q, 2600);
      const E = F.ends({ road: 10 }),
        [x, z] = F.xy(q);
      let A = null,
        B = null;
      for (const c of E) {
        const w = Math.hypot(c.x - e.x, c.z - e.z) + 0.3 * F.C[c.q];
        if (!A || w < A.w) A = { ...c, w };
      }
      if (!A || Math.hypot(A.x - e.x, A.z - e.z) > 130) continue;
      F.flood(A.q, 2600);
      const want = hub ? 380 : 270;
      for (const c of F.ends({ road: 10 })) {
        const d = Math.hypot(c.x - A.x, c.z - A.z),
          a = ((c.x - A.x) * dx + (c.z - A.z) * dz) / (d || 1);
        if (d < 150 || d > 480 || a < 0.45 || (c.g && c.g.lab === A.g?.lab)) continue;
        const w = Math.abs(d - want) + 110 * (1 - a) + 0.12 * F.C[c.q] + (c.g ? -20 : 0);
        if (!B || w < B.w) B = { ...c, w };
      }
      if (!B) continue;
      const wb = F.way(B.q),
        a = F.land(A, wb[Math.max(0, wb.length - 5)]),
        b = F.land(B, wb[Math.min(4, wb.length - 1)]);
      if (!a || !b) continue;
      const way = wb.reverse();
      let hug = 0;
      for (const w of way) {
        const k = F.cell(w[0], w[1]);
        if (F.d[k] < 48) hug++;
      }
      if (hug > way.length * 0.45) continue;
      if (polyLen(way) > 1.3 * dist2(way[0], way[way.length - 1]) + 20) continue;
      let g = 0;
      for (let k = 3; k < way.length; k++)
        g = Math.max(g, Math.abs(sb.hs(...way[k]) - sb.hs(...way[k - 3])) / (dist2(way[k], way[k - 3]) || 1));
      const h = hash01(s.seed, i, 3),
        foot = g < 0.075 && h < (hub ? 0.8 : i ? 0.35 : 0.62),
        kind = h < (hub ? 0.4 : 0.22) ? 'arcade' : S.key === 'OLDTOWN' || h > 0.5 ? 'market' : 'mall',
        nm = S.d.valley
          ? VALLEY.find((q) => !T.names.has(q))
          : i || made
            ? nameOf('SHOP', s.seed, i, part.box.x0 | 0)
            : `${s.name || ''}${hub ? '银座商店街' : h < 0.4 ? '商店街' : '站前通'}`;
      const id = F.lay(
        a,
        way,
        b,
        foot
          ? {
              cls: R.PEDESTRIAN,
              w: kind === 'arcade' ? 6.5 : kind === 'mall' ? 7 : 6,
              lf: 0,
              lb: 0,
              pr: 44,
              name: nm,
              x: { kind },
              shop: 1,
            }
          : { cls: R.STREET, w: 5.5, sw: 1, lf: 1, lb: 0, pr: 36, name: nm, shop: 1 },
      );
      if (id) {
        made++;
        if (S.d.valley) T.names.add(nm);
        T.shops.push({ id: id.id, x: a.o.x, z: a.o.z, hub, left: hub ? 2 : 1, seed: s.seed });
      }
    }
  }
}

// ---------------------------------------------------------------- the fields between the old roads
/** Main direction of a piece: along its streets and main roads, along the contour where the ground slopes. */
function axis(T, q, g) {
  const { sb } = T,
    n = q.p.length,
    H = new Float64Array(36),
    X = new Float64Array(36),
    Y = new Float64Array(36);
  for (let i = 0; i < n; i++) {
    const a = q.p[i],
      b = q.p[(i + 1) % n],
      l = dist2(a, b);
    if (l < 0.5) continue;
    let t = Math.atan2(b[1] - a[1], b[0] - a[0]);
    const k = Math.floor((((t % PI) + PI) % PI) / (PI / 36)) % 36,
      w = l * (q.l[i].k === 'main' ? (q.l[i].land ? 0.8 : 1.5) : q.l[i].edge ? 1.3 : 1);
    H[k] += w;
    X[k] += w * Math.cos(2 * t);
    Y[k] += w * Math.sin(2 * t);
  }
  let b = 0,
    m = -1;
  for (let k = 0; k < 36; k++) {
    const v = H[k] + 0.7 * (H[(k + 1) % 36] + H[(k + 35) % 36]);
    if (v > m) {
      m = v;
      b = k;
    }
  }
  let x = 0,
    y = 0;
  for (const k of [b, (b + 1) % 36, (b + 35) % 36]) {
    x += X[k];
    y += Y[k];
  }
  let a = Math.atan2(y, x) / 2;
  const c = innerPoint(q.p) || q.p[0];
  let gx = 0,
    gz = 0;
  for (const [i, j] of [
    [0, 0],
    [30, 0],
    [-30, 0],
    [0, 30],
    [0, -30],
  ]) {
    const s = sb.grad(c[0] + i, c[1] + j, 28);
    gx += s[0] / 5;
    gz += s[1] / 5;
  }
  const slope = Math.hypot(gx, gz);
  g.slope = slope;
  if (slope > 0.05) {
    const t = Math.atan2(gx, -gz),
      d = lineAngle(a, t);
    if (d > PI / 4) a += PI / 2;
    if (slope > 0.085 && lineAngle(a, t) > 0.3) a = t;
  }
  return a;
}
/** The way one owner divided his field. */
function group(T, q, S) {
  const { rng, sb } = T,
    g = {};
  let a = axis(T, q, g);
  const reg = q.reg;
  if (!reg && g.slope < 0.05 && rng.chance(0.55)) a += (rng.f(-1, 1) * S.turn * 0.55 * PI) / 180;
  const deep = rng.chance(S.pd);
  Object.assign(g, {
    a,
    S,
    reg,
    tu: S.tu * (reg ? 1.14 : rng.f(0.84, 1.22)),
    tv: deep && !reg ? S.dv * rng.f(0.92, 1.1) : S.tv * rng.f(0.95, 1.1),
    wig: reg ? 0 : S.wig * rng.f(0.5, 1.25),
    cross: reg ? 0.5 : S.cross,
    par: rng.i(0, 1),
    wl: rng.f(58, 95),
  });
  if (S.shore) {
    const t = shore(T, q);
    if (t !== null) {
      g.a = t + PI / 2;
      g.tu *= 0.85;
    }
  }
  if (g.slope > 0.06) {
    g.tu *= 1.2 + clamp((g.slope - 0.06) * 6, 0, 0.9);
    g.tv = Math.min(g.tv, S.tv * 1.35);
  }
  void sb;
  return g;
}
/** Direction of the water's edge near a piece, or null. */
function shore(T, q) {
  const c = innerPoint(q.p);
  if (!c) return null;
  let b = null;
  for (const s of T.sb.sides)
    if (s.t === 'water') {
      const k = closestOnLine(s.pts, c[0], c[1]);
      if (!b || k.d < b.d) b = { ...k, p: s.pts };
    }
  if (!b || b.d > 420) return null;
  const a = pointAt(b.p, Math.max(0, b.s - 40)),
    e = pointAt(b.p, b.s + 40);
  return Math.atan2(e.z - a.z, e.x - a.x);
}
/** Share of a piece where streets may run. */
function open(sb, f) {
  const b = bbox(f.p),
    st = Math.max(9, Math.sqrt(f.A) / 7);
  let n = 0,
    k = 0;
  for (let x = b.x0 + st / 2; x < b.x1; x += st)
    for (let z = b.z0 + st / 2; z < b.z1; z += st)
      if (inPoly(f.p, x, z)) {
        n++;
        if (sb.ok(x, z)) k++;
      }
  return n ? k / n : 1;
}
function field(T, f, part) {
  const { sb, rng } = T,
    c0 = innerPoint(f.p);
  T.piece(f);
  if (!c0 || f.A < 1500 || f.thick < 15 || open(sb, f) < 0.5) {
    f.st = part.S;
    T.blocks.push(f);
    return;
  }
  const z = sb.zoneAt(c0[0], c0[1]),
    S = z === sb.zone ? part.S : styleOf(sb, ZONE[z] || z === 'RES_HIGH' ? z : sb.zone);
  S.shore ??= !!S.d.shore;
  const slope = sb.slope(c0[0], c0[1], 40),
    Q = [[f, null]];
  f.reg = f.A > 1.2 * HA && slope < 0.045 && rng.chance(S.reg);
  let guard = 0;
  while (Q.length && guard++ < 600) {
    let [q, g] = Q.pop();
    T.piece(q);
    if (!g && (f.reg || q.A < S.ag * HA * (q.lim ??= rng.f(0.8, 1.6)))) {
      q.reg = f.reg;
      g = group(T, q, S);
    }
    const r = g ? parcel(T, q, g) : halve(T, q, S);
    if (r) {
      for (const p of r) {
        p.lim = undefined;
        Q.push([p, g]);
      }
      continue;
    }
    if (!g) {
      Q.push([q, group(T, q, S)]);
      continue;
    }
    q.st = S;
    q.g = g;
    T.blocks.push(q);
  }
}
const OPT = { reach: 24, corner: 24, sep: 19, minA: 700, minT: 9.5, clear: 11, max: 92 };
/** Cuts a large field across its long side: a lane between two owners. */
function halve(T, q, S) {
  const { rng, sb } = T,
    a = longAxis(q.p),
    hill = T.sb.slope(...(innerPoint(q.p) || q.p[0]), 40) > 0.05;
  let ord = [0, 1];
  if (hill) {
    const c = innerPoint(q.p) || q.p[0],
      g = sb.grad(c[0], c[1], 60),
      t = Math.atan2(g[0], -g[1]);
    if (Math.hypot(g[0], g[1]) > 0.075 && lineAngle(a, t) < PI / 4) ord = [1, 0];
  }
  /* on a slope along the contour first */ for (const e of ord) {
    const t = a + (e ? 0 : PI / 2) + (rng.f(-1, 1) * 9 * PI) / 180,
      dx = Math.cos(t),
      dz = Math.sin(t),
      [w0, w1] = extent(q.p, -dz, dx),
      L = w1 - w0,
      mid = (w0 + w1) / 2 + L * rng.f(-0.12, 0.12),
      [t0, t1] = extent(q.p, dx, dz),
      m = (t0 + t1) / 2,
      W = [0, 0.07, -0.07, 0.15, -0.15, 0.22, -0.22].map((v) => mid + v * L),
      c = T.cut(q, dx * m, dz * m, dx, dz, W, {
        ...OPT,
        reach: 32,
        cross: S.cross,
        wig: S.wig,
        bend: 1,
        hill,
        square: 1,
        minA: 0.4 * HA,
        minT: 22,
        clear: 24,
        sep: hill ? 26 : 20,
        corner: 30,
      });
    if (!c) continue;
    const o =
      q.A > 9 * HA
        ? { cls: R.STREET, w: 6, sw: 0 }
        : q.A > 4.5 * HA
          ? { cls: R.LANE, w: 5.4 }
          : { cls: R.LANE, w: 4.8 };
    T.commit(c, { ...o, lf: 1, lb: 1, pr: 14 });
    return c.parts;
  }
  return null;
}
/** One step of dividing a group of blocks: rows first, then across each row, so that the cross streets of neighbouring rows do not meet. */
function parcel(T, q, g) {
  const { rng } = T,
    S = g.S;
  let a = g.a;
  {
    let s = 0,
      c = 0;
    const n = q.p.length,
      lim = g.reg ? 0.2 : 0.3;
    for (let i = 0; i < n; i++) {
      const A = q.p[i],
        B = q.p[(i + 1) % n],
        l = dist2(A, B),
        t = Math.atan2(B[1] - A[1], B[0] - A[0]) - a,
        d = t - Math.round(t / (PI / 2)) * (PI / 2);
      if (l > 1 && Math.abs(d) < lim) {
        s += l * d;
        c += l;
      }
    }
    if (c) a += (s / c) * (g.reg ? 1 : 0.8);
  }
  const ux = Math.cos(a),
    uz = Math.sin(a),
    [u0, u1] = extent(q.p, ux, uz),
    [v0, v1] = extent(q.p, -uz, ux),
    h2 = q.S[q.S.length - 1] / 4,
    root = Math.sqrt(Math.max(0, h2 * h2 - q.A)),
    [Lu, Lv] = u1 - u0 > v1 - v0 ? [h2 + root, h2 - root] : [h2 - root, h2 + root],
    nu = Lu / g.tu,
    nv = Lv / g.tv,
    um = (u0 + u1) / 2,
    vm = (v0 + v1) / 2,
    long = Lu > 2.5 * g.tu && nv > 1.5 && !g.reg;
  const way = [...(nv > 1.42 && !long ? [1] : []), ...(nu > 1.36 ? [0] : []), ...(nv > 1.42 && long ? [1] : [])],
    hill = g.slope > 0.05;
  for (const rows of way) {
    const n = Math.max(2, Math.round(rows ? nv : nu)),
      L = rows ? v1 - v0 : u1 - u0,
      h = n % 2 ? (rng.chance(0.5) ? (n - 1) / 2 : (n + 1) / 2) : n / 2,
      w = (rows ? v0 : u0) + (L * h) / n,
      st = L / n,
      j = g.reg ? 0.03 : rows ? 0.06 : 0.16,
      W = [
        w + rng.f(-j, j) * st,
        w + 0.12 * st,
        w - 0.12 * st,
        w + 0.24 * st,
        w - 0.24 * st,
        w + 0.36 * st,
        w - 0.36 * st,
      ];
    // along the rows: direction u, places across it; across the rows the other way round
    const o1 = {
        ...OPT,
        cross: g.cross,
        wl: g.wl,
        hill,
        sep: hill ? 26 : 19,
        ...(rows
          ? { wig: g.wig, reach: g.reg ? 14 : 24, corner: Math.min(24, g.tv * 0.62) }
          : { wig: g.wig * 0.7, hill: false, reach: g.reg ? 14 : 26, noWall: Lv > 60, square: !g.reg }),
      },
      go = (o) =>
        rows
          ? T.cut(q, ux * um, uz * um, ux, uz, W, o)
          : T.cut(
              q,
              -uz * vm,
              ux * vm,
              -uz,
              ux,
              W.map((v) => -v),
              o,
            );
    const c = go(o1) || ((rows ? nv : nu) > 1.75 ? go({ ...o1, cross: 1, max: 190, reach: 32 }) : null);
    if (!c) continue;
    const len = polyLen(c.pts),
      grade = Math.abs(T.sb.hs(c.a.x, c.a.z) - T.sb.hs(c.b.x, c.b.z)) / len;
    let o;
    const one = () => ({ cls: R.LANE, w: rng.f(4, 4.4), ...((g.par ^= 1) ? { lf: 1, lb: 0 } : { lf: 0, lb: 1 }) });
    if (rows)
      o =
        g.reg && nv > 3 && rng.chance(0.5)
          ? { cls: R.STREET, w: 6, sw: 1.5, lf: 1, lb: 1 }
          : len > 230 || nv > 4
            ? { cls: R.LANE, w: 5.2, lf: 1, lb: 1 }
            : rng.chance(0.8)
              ? one()
              : { cls: R.LANE, w: 4.8, lf: 1, lb: 1 };
    else if (grade > 0.17) o = { cls: R.STAIR, w: rng.f(2, 3), lf: 0, lb: 0 };
    else {
      const r = rng.next();
      o =
        len > 130
          ? { cls: R.LANE, w: 5, lf: 1, lb: 1 }
          : r < S.alley * 0.62
            ? { cls: R.ALLEY, w: rng.f(2.7, 3.5), lf: 0, lb: 0 }
            : r < S.alley
              ? { cls: R.PEDESTRIAN, w: rng.f(2, 2.8), lf: 0, lb: 0 }
              : r < S.alley + 0.46
                ? one()
                : { cls: R.LANE, w: 4.8, lf: 1, lb: 1 };
      if (o.cls === R.PEDESTRIAN && grade > 0.08) o = { cls: R.ALLEY, w: 3, lf: 0, lb: 0 };
    }
    T.commit(c, { ...o, pr: rows ? 10 : o.cls === R.LANE ? 6 : 3 });
    return c.parts;
  }
  return null;
}

// ---------------------------------------------------------------- inside the blocks
function deadEnds(T) {
  const { rng } = T,
    yoko = new Set();
  for (const q of T.blocks.slice()) {
    T.piece(q);
    const S = q.st || T.S;
    if (q.A < 1500 || q.thick < 19) continue;
    const c = innerPoint(q.p);
    if (!c) continue;
    // a passage of small bars near the station
    const shop = T.shops.find(
      (s) => s.left > 0 && Math.hypot(s.x - c[0], s.z - c[1]) < 210 && q.l.some((l) => l.id === s.id),
    );
    if (shop && (S.key === 'COMMERCIAL' || S.key === 'MIXED' || S.key === 'OLDTOWN') && !yoko.has(q)) {
      const L = T.lines[shop.id],
        k = closestOnLine(L.pts, c[0], c[1]),
        a = pointAt(L.pts, Math.max(0, k.s - 8)),
        e = pointAt(L.pts, k.s + 8),
        t = Math.atan2(e.z - a.z, e.x - a.x) + (rng.chance(0.5) ? PI / 2 : 0),
        dx = Math.cos(t),
        dz = Math.sin(t),
        r = T.cut(q, c[0], c[1], dx, dz, [0, 9, -9, 18, -18], {
          ...OPT,
          cross: 0.3,
          wig: 1.5,
          noWall: 1,
          minA: 420,
          minT: 7.5,
          clear: 9,
          corner: 18,
        });
      if (r) {
        T.commit(r, {
          cls: R.PEDESTRIAN,
          w: rng.f(2.4, 3.2),
          lf: 0,
          lb: 0,
          pr: 22,
          x: { kind: 'yokocho' },
          name: nameOf('YOKO', shop.seed, shop.left),
        });
        shop.left--;
        continue;
      }
    }
    if (q.thick < (S.key === 'OLDTOWN' ? 24.5 : 27.5) || q.A < (S.key === 'OLDTOWN' ? 2500 : 3400)) continue;
    const deep = q.thick > 42 || q.A > 9500;
    if (!rng.chance(deep ? S.dead + 0.3 : S.dead)) continue;
    const n = q.dead ? 0 : q.A > 11000 ? 2 : 1;
    for (let k = 0; k < n; k++) stub(T, q, S);
  }
}
/** Paved approaches to a temple or shrine that lies inside a block: from an old road to the gate. layoutBlock() puts the precinct at the end of it. */
function approaches(T) {
  const { rng, sb } = T,
    D = T.S.d,
    per = D.temples
      ? 11
      : D.slopeNames || T.S.key === 'OLDTOWN'
        ? 16
        : T.S.key === 'COMMERCIAL' || T.S.key === 'CBD'
          ? 60
          : 30;
  let n = Math.floor(sb.area / HA / per + rng.next());
  const L = rng.shuffle(T.blocks.slice());
  for (const q of L) {
    if (!n) break;
    T.piece(q);
    if (
      q.g?.reg ||
      q.A < 3300 ||
      q.thick < 30 ||
      !q.l.some((l) => l.k === 'st' && (T.lines[l.id].old || T.lines[l.id].shop))
    )
      continue;
    const b = berth(T, q, 46, (l) => (l.k === 'st' && (T.lines[l.id].old || T.lines[l.id].shop) ? 60 : 0));
    if (!b || b.D < 46) continue;
    const len = clamp(b.D * 0.3, 17.5, 26),
      e = [b.x + b.n[0] * len, b.z + b.n[1] * len],
      use = rng.chance(D.temples ? 0.7 : 0.5) ? 'temple' : 'shrine';
    T.lay(
      {
        cls: R.PEDESTRIAN,
        w: rng.f(3.4, 5),
        lf: 0,
        lb: 0,
        pts: [[b.x, b.z], e],
        pr: 12,
        dead: 1,
        x: { kind: 'sando', tree: use === 'shrine' ? 'camphor' : 'ginkgo' },
      },
      T.end(b),
      null,
    );
    T.areas.push({
      kind: 'sando',
      sacred: use,
      x: +e[0].toFixed(2),
      z: +e[1].toFixed(2),
      dx: +b.n[0].toFixed(4),
      dz: +b.n[1].toFixed(4),
      deep: +(b.D - len).toFixed(1),
    });
    q.dead = 1;
    n--;
  }
}
/** Best place on the outline of a block for a way into it: { x, z, n, D: depth of the block there, lab... } or null. */
function berth(T, q, min, bonus) {
  const { rng } = T,
    P = q.S[q.S.length - 1];
  let b = null;
  for (let s = rng.f(0, 8); s < P; s += 8) {
    const a = T.at(q, s),
      lab = q.l[a.i];
    if (lab.k !== 'st' && !(lab.k === 'main' && lab.open)) continue;
    let cd = 1e9;
    for (const k of q.C) {
      let d = Math.abs(k - a.s);
      if (d > P / 2) d = P - d;
      cd = Math.min(cd, d);
    }
    if (cd < 24) continue;
    let bad = 0;
    T.near(a.x, a.z, lab.k === 'main' ? T.sepMain : 19, () => {
      bad = 1;
    });
    if (bad) continue;
    if (lab.k === 'main') {
      const m = closestOnLine(lab.pts, a.x, a.z).s;
      if (m < lab.lo || m > lab.hi) continue;
    }
    const nx = -a.t[1],
      nz = a.t[0],
      H = chords(q.p, a.x + nx * 0.5, a.z + nz * 0.5, nx, nz).find((h) => h.t0 <= 0.6 && h.t1 > 1);
    if (!H || H.t1 < min) continue;
    const v = Math.min(80, H.t1) * 0.5 + Math.min(cd, 46) + rng.f(0, 16) + bonus(lab);
    if (!b || v > b.v) b = { ...a, v, n: [nx, nz], D: H.t1, lab };
  }
  return b;
}
/** A dead end of 20 to 40 m that opens the middle of a block, sometimes with a bend. */
function stub(T, q, S) {
  const { rng } = T,
    b = berth(T, q, S.key === 'OLDTOWN' ? 37 : 42, (l) => (l.k === 'main' ? -45 : l.path ? -8 : 0));
  if (!b) return false;
  const len = clamp(rng.f(22, 40), 20, b.D - 16),
    at = (d, e = 0) => [b.x + b.n[0] * d - b.n[1] * e, b.z + b.n[1] * d + b.n[0] * e],
    clear = (p, m) => {
      let d = 1e9;
      for (let i = 0, n = q.p.length; i < n; i++)
        d = Math.min(d, closestOnLine([q.p[i], q.p[(i + 1) % n]], p[0], p[1]).d);
      return inPoly(q.p, p[0], p[1]) && d > m;
    };
  if (len < 20) return false;
  let pts = [at(0), at(len * 0.5, rng.f(-1.2, 1.2)), at(len, rng.f(-2.5, 2.5))];
  if (rng.chance(0.27)) {
    const s = rng.sign(),
      e = rng.f(14, 26),
      d = clamp(b.D * 0.5, 18, 34);
    for (const k of [s, -s])
      if (clear(at(d, k * e), 14)) {
        pts = [at(0), at(d - 5), at(d - 1.5, k * 1.5), at(d, k * 5), at(d + rng.f(-1.5, 1.5), k * e)];
        break;
      }
  }
  const end = pts[pts.length - 1];
  if (!clear(end, 11)) return false;
  const p = T.end(b),
    w = rng.next();
  T.lay(
    {
      ...(w < 0.5
        ? { cls: R.ALLEY, w: rng.f(2.8, 3.5), lf: 0, lb: 0 }
        : { cls: R.LANE, w: rng.f(4, 4.4), lf: 1, lb: 1 }),
      pts,
      pr: -4,
      dead: 1,
    },
    p,
    null,
  );
  q.dead = (q.dead || 0) + 1;
  void S;
  return true;
}

/** Small bridges over canals and streams: a street that ends at one bank goes on to the other. */
function bridges(T, parts) {
  const { sb } = T;
  if (!sb.canals.length) return;
  const E = T.lines.filter((l) => l.edge);
  for (const c of sb.canals) {
    let last = -1e9;
    const L = polyLen(c.pts);
    for (const p of T.ports
      .slice()
      .sort((a, b) => closestOnLine(c.pts, a.x, a.z).s - closestOnLine(c.pts, b.x, b.z).s)) {
      if (p.main || p.arms.length < 3) continue;
      const k = closestOnLine(c.pts, p.x, p.z),
        h = c.half;
      if (k.d > h + 8 || k.s < 40 || k.s > L - 40 || k.s - last < 120) continue;
      const a = pointAt(c.pts, Math.max(0, k.s - 6)),
        e = pointAt(c.pts, k.s + 6),
        l = Math.hypot(e.x - a.x, e.z - a.z) || 1,
        tx = (e.x - a.x) / l,
        tz = (e.z - a.z) / l;
      let nx = -tz,
        nz = tx;
      if ((k.x - p.x) * nx + (k.z - p.z) * nz < 0) {
        nx = -nx;
        nz = -nz;
      }
      if (!T.armFree(p, [nx, nz])) continue;
      let best = null;
      for (const s of E) {
        if (T.lines[s.id].ports.some((q) => q[1] === p.id)) continue;
        const q = closestOnLine(s.pts, p.x + nx * 2 * k.d, p.z + nz * 2 * k.d);
        if (q.d < 14 && (!best || q.d < best.d)) best = { ...q, s };
      }
      if (!best) continue;
      let to = null;
      T.near(best.x, best.z, 20, (q, d) => {
        if (!to || d < to.d) to = { q, d };
      });
      if (to && (to.q.main || !T.armFree(to.q, [-nx, -nz]))) continue;
      const q = to?.q || T.port(best.x, best.z, { k: 'st', id: best.s.id }, [tx, tz]);
      T.lay(
        {
          cls: R.LANE,
          w: 5,
          lf: 1,
          lb: 1,
          sw: 0,
          pts: [
            [p.x, p.z],
            [q.x, q.z],
          ],
          pr: 28,
        },
        p,
        q,
      );
      last = k.s;
    }
  }
  void parts;
}

/** Names people use: old roads, steep streets. */
function name(T) {
  const { sb } = T;
  let n = 0,
    m = 0;
  for (const l of T.lines) {
    if (l.name) {
      if (T.names.has(l.name)) {
        if (!l.valley && !l.old && !VALLEY.includes(l.name)) l.name = undefined;
      } else T.names.add(l.name);
    }
  }
  const L = T.lines
    .filter((l) => !l.name && !l.edge && !l.dead && l.pts.length > 1)
    .map((l) => ({ l, len: polyLen(l.pts) }));
  for (const { l, len } of L)
    if (l.old && len > 220 && n < 3) {
      const s = nameOf('OLD', sb.id, l.id);
      if (!T.names.has(s)) {
        l.name = s;
        T.names.add(s);
        n++;
      }
    }
  const st = L.filter(({ l, len }) => !l.name && len > 45 && len < 300 && (l.grade || 0) > 0.055).sort(
    (a, b) => b.l.grade * Math.min(120, b.len) - a.l.grade * Math.min(120, a.len),
  );
  for (const { l } of st) {
    if (m >= (T.S.d.slopeNames ? 3 : 1) + Math.floor(sb.area / 4e5)) break;
    const s = nameOf('SLOPE', sb.id, l.id);
    if (T.names.has(s)) continue;
    l.name = s;
    T.names.add(s);
    m++;
  }
}

// ---------------------------------------------------------------- lots that need more than rows
/** Temples and shrines at the end of their approach, vegetable plots between the houses, yards for nets and fish. The rest of the block is left to the usual rows. */
export function layoutBlock(b) {
  if (b.mode) return false;
  const { rng, zone } = b,
    D = DIST[b.dist] || {};
  for (const a of b.areas) {
    if (a.kind !== 'sando' || !b.free(a.x + a.dx * 6, a.z + a.dz * 6)) continue;
    let side = null,
      m = 9;
    for (const s of b.sides) {
      const c = closestOnLine(s.pts, a.x, a.z);
      if (c.d < m) {
        m = c.d;
        side = { s, at: c.s };
      }
    }
    if (!side) continue;
    const yaw = Math.atan2(-a.dx, -a.dz);
    let lot = null;
    for (const [w, d] of [
      [44, 48],
      [38, 42],
      [34, 38],
      [30, 34],
      [26, 32],
      [24, 28],
      [20, 26],
      [18, 22],
      [15, 20],
      [13, 19],
    ]) {
      if (d > a.deep - 8) continue;
      for (const e of [0, 4, -4, 8, -8])
        if (
          (lot = b.put(
            { x: a.x + a.dx * (d / 2 + 1.4) - a.dz * e, z: a.z + a.dz * (d / 2 + 1.4) + a.dx * e, yaw, w, d },
            {
              side: side.s,
              a: Math.max(0, side.at - 2),
              b: Math.min(side.s.L, side.at + 2),
              use: a.sacred,
              zone,
              tab: zone,
              maxFront: 5,
              maxDrop: 10,
            },
          ))
        )
          break;
      if (lot) break;
    }
  }
  if (D.fields && zone === 'RES_LOW' && b.area > 2600 && b.thick > 22 && rng.chance(0.17))
    b.special('allotment', USES.allotment.r, { w: rng.f(20, 46), d2: rng.f(18, 36), on: 'calm' });
  if (D.shore && zone === 'OLDTOWN' && rng.chance(0.14))
    b.special('vacant', USES.vacant.r, { w: rng.f(9, 18), d2: rng.f(10, 18), on: 'calm' });
  return false;
}
