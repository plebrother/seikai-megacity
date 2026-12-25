// Planned estates: 赤羽根, 大岛, 绿之台, 多摩见, 若松团地 (models Takashimadaira, Tokiwadaira, Toyosu, Nagayama in Tama). A superblock is cut into neighbourhoods of 12 to 45 ha. Most become an estate with one
// of three plans, some stay ordinary town, because real estates are islands between older housing and the shops at the station:
//   loop   ring street with two or three entrances, footpaths from the middle to all sides, dead-end parking courts
//   spine  one curved avenue with cherry trees or zelkovas, U-shaped side streets, green paths between them
//   grid   few straight wide streets, very large blocks, a straight shopping mall
// In the middle a shopping street for walkers with market hall, meeting house, clinic; school, kindergarten and playgrounds a few steps away.
// The estates write areas { role: 'estate', poly, yaw, gen, ... }; layoutBlock finds them again and sets slabs, walls, point blocks.
import { ROADS as R, BFLAG } from '../../core/constants.js';
import * as K from '../lib/street-danchi_estate.mjs';
import { USES } from '../../src/buildings/uses.js';
const { clamp, PI, HA, area, centroid, inPoly, closestOnLine, pointAt, polyLen, dist2, hash01, resample } = K;

// plan: shares of loop, spine, grid; old: share of estates of the first generation (1960s, five floors); town: share of neighbourhoods inside the estate zone that stay ordinary; wall: long high slabs along main roads; star: share of point and star blocks
const DIST = {
  29: {
    plan: [0.3, 0.55, 0.15],
    old: 0.8,
    town: 0.1,
    wall: 0.25,
    star: 0.22,
    tree: ['sakura', 'zelkova'],
    tu: 520,
    tv: 400,
    name: ['樱大街', '榉通'],
  },
  36: {
    plan: [0.1, 0.1, 0.8],
    old: 0.12,
    town: 0.08,
    wall: 1,
    star: 0.12,
    tree: ['camphor', 'zelkova'],
    tu: 560,
    tv: 430,
    name: ['防灾大街', '船堀通'],
    high: 1,
  },
  43: {
    plan: [0.7, 0.3, 0],
    old: 0.5,
    town: 0.1,
    wall: 0.35,
    star: 0.34,
    tree: ['zelkova', 'ginkgo'],
    tu: 560,
    tv: 440,
    name: ['绿丘通', '丘之大街'],
  },
  46: {
    plan: [0.62, 0.38, 0],
    old: 0.35,
    town: 0.08,
    wall: 0.45,
    star: 0.3,
    tree: ['zelkova', 'sakura', 'ginkgo'],
    tu: 600,
    tv: 460,
    name: ['新城大街', '榉丘通'],
    green: 1,
  },
  85: {
    plan: [0.35, 0.4, 0.25],
    old: 0.9,
    town: 0.12,
    wall: 0.2,
    star: 0.2,
    tree: ['sakura'],
    tu: 480,
    tv: 380,
    name: ['水塔通', '若松樱通'],
  },
};
const BASE = {
  plan: [0.4, 0.35, 0.25],
  old: 0.55,
  town: 0.12,
  wall: 0.5,
  star: 0.22,
  tree: ['zelkova', 'sakura'],
  tu: 540,
  tv: 420,
  name: ['公园通', '团地中央通'],
};
const HOMES = ['RES_LOW', 'RES_MID', 'SUBURB', 'MIXED', 'OLDTOWN', 'HILLSIDE', 'POOR'];

export function generate(sb) {
  const D = { ...BASE, ...DIST[sb.d?.id] },
    { rng } = sb,
    lines = [],
    areas = [],
    out = { lines, areas, minLen: 21, minDead: 20, minBlock: 420, minThick: 4.2, edgeCls: R.STREET };
  if (sb.area < 6000) return out;
  if ((2 * sb.area) / polyLen([...sb.poly, sb.poly[0]]) < 32) out.noEdge = true;
  /* a strip between two main roads: an edge street would lie against them */ const tree = rng.pick(D.tree);
  let big = 0;
  const spec = (A) =>
    A > 7e5 && big++ < 2
      ? { ...K.collector(tree), name: big === 1 ? `${sb.d?.zh || ''}中央通` : undefined }
      : K.street(6.5, 2.5, tree, 30);
  const P = K.neighbourhoods(
    sb,
    { tu: D.tu, tv: D.tv, regular: D.high ? 0.9 : 0.45, bend: D.high ? 0.05 : 0.5, jitter: 0.13, spec },
    lines,
  ).map((p) => K.dense(p));
  if (sb.canals.length) K.bridges(sb, lines);
  // ---- what each piece becomes: estate, shops around the station, ordinary housing
  const N = P.map((p, i) => {
    const S = K.shares(sb, p),
      A = area(p),
      e = S.DANCHI || 0,
      shop = (S.COMMERCIAL || 0) + (S.CBD || 0);
    return { p, i, S, A, e, shop, kind: shop > 0.38 ? 'shop' : e > 0.3 ? 'estate' : 'town' };
  });
  const E = N.filter((n) => n.kind === 'estate' && n.A > 5 * HA).sort((a, b) => a.e - b.e || a.i - b.i);
  let turn = Math.floor(E.length * D.town + hash01(sb.id, 5) * 0.999);
  for (const n of E)
    if (turn > 0 && E.length > 1) {
      n.kind = 'town';
      turn--;
    }
  const st = K.stations(sb, 420);
  let no = 0;
  for (const n of N) {
    if (n.kind !== 'estate') {
      const z = n.kind === 'shop' ? 'COMMERCIAL' : K.topZone(n.S, HOMES, 'RES_MID'),
        t = K.town(sb, n.p, K.labels(sb, n.p), z, n.i);
      lines.push(...t.lines);
      areas.push(...t.areas, {
        role: 'town',
        zone: n.kind === 'shop' ? 'MIXED' : n.S[z] > 0.1 ? z : 'RES_MID',
        poly: K.outline(n.p),
      });
      continue;
    }
    estate(sb, n, D, st, no++, lines, areas);
  }
  K.meetEnds(sb, lines, 0.4);
  out.lines = K.stopAtEdges(sb, lines);
  return out;
}

// ---------------------------------------------------------------- one estate
function estate(sb, n, D, st, no, lines, areas) {
  const { rng } = sb,
    { p, A } = n,
    L = K.labels(sb, p),
    doors = K.doors(sb, p, L),
    ax = K.longAxis(p),
    tree = rng.pick(D.tree),
    c = middle(p),
    M = [],
    [v0, v1] = K.extent(p, -Math.sin(ax), Math.cos(ax)),
    wide = v1 - v0,
    zh = sb.d?.zh || '';
  let plan = A < 7 * HA || wide < 230 ? 'small' : rng.weighted(['loop', 'spine', 'grid'], D.plan);
  const gen = rng.chance(D.old) ? 0 : 1;
  if (plan === 'loop' && !loop(sb, p, L, doors, D, tree, c, M, wide)) plan = 'spine';
  if (plan === 'spine' && !spine(sb, p, doors, D, tree, c, ax, M)) plan = 'grid';
  if (plan === 'grid' || plan === 'small') {
    const s = plan === 'small',
      r = K.subdivide(
        sb,
        {
          tu: s ? 210 : 265,
          tv: s ? 140 : 205,
          ang: sb.ang,
          regular: D.high ? 1 : 0.6,
          jitter: 0.12,
          bend: D.high ? 0 : 0.3,
          cls: () => R.STREET,
        },
        p,
      );
    for (const l of r.lines) M.push({ ...K.street(l.a > 12 * HA ? 7 : 6, l.a > 12 * HA ? 3.5 : 2, tree), pts: l.pts });
  }
  // ---- the shopping street of the estate: from the side of the station (or the main road) through the middle
  let mall = null;
  if (A > 9 * HA) {
    const s = st.find((q) => Math.hypot(q.x - c[0], q.z - c[1]) < 700),
      a = s ? Math.atan2(s.z - c[1], s.x - c[0]) : ax + (rng.chance(0.5) ? 0 : PI / 2),
      t = nearAxis(a, plan === 'grid' ? sb.ang : ax);
    const l = K.through(p, c, t, { over: 1, bend: plan === 'grid' ? 0 : rng.f(-16, 16) });
    if (l) {
      const len = polyLen(l),
        m = closestOnLine(l, c[0], c[1]).s,
        h = clamp(len * 0.17, 55, 95),
        i = (s0, s1) => cut(l, s0, s1);
      mall = {
        ...K.path(D.high ? 14 : rng.f(9, 12), 'mall', 'zelkova', 40),
        pts: i(Math.max(0, m - h), Math.min(len, m + h)),
        name: `${zh}团地${['中央', '南', '北', '东', '西'][no % 5]}商店街`,
      };
      M.push(mall);
      const g = () => K.path(D.green ? 5 : 4, 'greenway', tree, 24);
      if (m - h > 30) M.push({ ...g(), pts: i(0, m - h), name: no < 1 ? `${zh}绿道` : undefined });
      if (m + h < len - 30) M.push({ ...g(), pts: i(m + h, len) });
    }
    if (plan !== 'spine') {
      const q = K.through(p, [c[0] + rng.f(-14, 14), c[1] + rng.f(-14, 14)], t + PI / 2 + rng.f(-0.08, 0.08), {
        over: 1,
        bend: plan === 'grid' ? 0 : rng.f(-22, 22),
      });
      if (q) M.push({ ...K.path(D.green ? 4.5 : 3.6, 'greenway', rng.pick(D.tree), 22), pts: q });
    }
  }
  // ---- footpaths and parking courts
  const T = K.dress(sb, p, M, {
    tu: gen || D.high ? 185 : 165,
    tv: gen || D.high ? 150 : 128,
    max: gen || D.high ? 33000 : 26000,
    regular: plan === 'grid' ? 1 : 0.35,
    bend: plan === 'grid' ? 0 : 0.5,
    ang: sb.ang,
    foot: () => K.path(rng.f(2.8, 3.8), 'greenway', rng.chance(0.4) ? tree : undefined, 10),
    dead: 0.62,
    court: () => K.lane(5.5, rng.chance(0.4) ? 1.5 : 0, 16),
  });
  lines.push(...M, ...T.lines);
  // ---- who goes where
  let yaw = -sb.ang;
  yaw -= Math.round(yaw / (PI / 2)) * (PI / 2);
  yaw = clamp(yaw, -0.35, 0.35) * (no % 3 === 2 && !D.high ? 0.4 : 1);
  areas.push({
    role: 'estate',
    poly: K.outline(p),
    yaw: Math.round(yaw * 1000) / 1000,
    gen,
    no,
    high: D.high || 0,
    wall: D.wall,
    star: D.star,
    plan,
    seed: Math.floor(hash01(sb.id, no, 9) * 1e6),
  });
  const B = T.blocks
      .map((f) => ({
        c: centroid(f),
        A: area(f),
        dead: T.deads.some((q) => inPoly(f, q[0], q[1])),
        mall: mall ? closestOnLine([...f, f[0]], ...mid(mall.pts)).d : 1e9,
      }))
      .map((b) => ({ ...b, d: Math.hypot(b.c[0] - c[0], b.c[1] - c[1]) })),
    used = new Set(),
    take = (ok, score) => {
      let m = null;
      for (const b of B)
        if (!used.has(b) && ok(b)) {
          const v = score(b);
          if (!m || v < m.v) m = { v, b };
        }
      if (m) used.add(m.b);
      return m?.b;
    },
    put = (b, use) => b && areas.push({ use, x: r1(b.c[0]), z: r1(b.c[1]) });
  if (mall) {
    const m = take(
      (b) => b.mall < 60 && b.A > 2500,
      (b) => b.mall + (b.dead ? 25 : 0),
    );
    put(m, 'market');
    if (m && m.A > 9000) put(m, 'clinic');
    const h = take(
      (b) => b.mall < 90 && b.A > 2500,
      (b) => b.mall,
    );
    put(h, no % 2 ? 'library' : 'hall');
    if (h && h.A > 8000) put(h, 'police');
  }
  if (A > 10 * HA)
    put(
      take(
        (b) => b.A > 9500 && b.A < 34000,
        (b) => Math.abs(b.d - 170) + (b.dead ? 160 : 0) + Math.abs(b.A - 15000) / 90,
      ),
      'school',
    );
  if (A > 6 * HA)
    put(
      take(
        (b) => b.A > 2200,
        (b) => Math.abs(b.d - 120) + b.A / 200,
      ),
      'kindergarten',
    );
  for (let k = 0; k < Math.max(1, Math.round(A / (14 * HA))); k++) {
    const b = take(
      (q) => q.A > 1300 && q.A < 10500 && !q.dead,
      (q) => q.A / 60 + Math.abs(q.d - 90 - k * 90) * 0.5,
    );
    if (b) areas.push({ role: 'park', x: r1(b.c[0]), z: r1(b.c[1]) });
  }
}
const r1 = (v) => Math.round(v * 10) / 10,
  mid = (l) => {
    const q = pointAt(l, polyLen(l) / 2);
    return [q.x, q.z];
  };
const nearAxis = (a, b) => b + Math.round((a - b) / (PI / 2)) * (PI / 2);
const middle = (p) => {
  const c = centroid(p);
  return inPoly(p, c[0], c[1])
    ? c
    : (() => {
        const q = K.insetParts(p, Math.sqrt(area(p)) * 0.16, 100)[0];
        return q ? centroid(q.poly) : p[0];
      })();
};
function cut(l, a, b) {
  const o = [],
    n = Math.max(1, Math.round((b - a) / 13));
  for (let i = 0; i <= n; i++) {
    const q = pointAt(l, a + ((b - a) * i) / n);
    o.push([q.x, q.z]);
  }
  return o;
}

/** Ring street, entrances from the streets around, footpaths from the ring to the border. */
function loop(sb, p, L, doors, D, tree, c, M, wide) {
  const { rng } = sb;
  let ring = null;
  const d = clamp(wide * rng.f(0.25, 0.3), 78, 122);
  const q = K.insetParts(p, d, 9000).sort((a, b) => area(b.poly) - area(a.poly))[0];
  if (!q) return false;
  let best = null;
  for (const [k, step] of [
    [1, 62],
    [1, 46],
    [0.86, 60],
    [1.14, 60],
  ]) {
    const w = k === 1 ? q : K.insetParts(p, d * k, 9000).sort((a, b) => area(b.poly) - area(a.poly))[0];
    if (!w || polyLen(w.poly) < 470 || area(w.poly) < 11000) continue;
    const l = K.smooth(w.poly, step),
      v = K.climb(sb, l) + (k === 1 ? 0 : 0.01);
    if (!best || v < best.v) best = { v, l };
    if (v < 0.07) break;
  }
  if (!best) return false;
  ring = best.l;
  M.push({ ...K.street(6.2, 2.5, tree, 30), pts: ring, name: `${sb.d?.zh || ''}环路` });
  const len = polyLen(ring),
    at = [];
  const link = (e) => {
      const k = closestOnLine(ring, e.x, e.z);
      let l = [
        [e.x - e.nx * 1.5, e.z - e.nz * 1.5],
        [e.x + e.nx * 26, e.z + e.nz * 26],
        [k.x, k.z],
      ];
      const dx = k.x - e.x,
        dz = k.z - e.z,
        r = Math.hypot(dx, dz) || 1;
      if ((dx * e.nx + dz * e.nz) / r < 0.55 || r > 230) return null;
      l = K.hermite(l[0], [e.nx, e.nz], l[2], [-dx / r, -dz / r], 0.35, 12);
      return { l, s: k.s, g: K.climb(sb, l) };
    },
    far = (s, m) =>
      at.every((q) => {
        const w = Math.abs(q - s);
        return Math.min(w, len - w) > m;
      });
  const n = area(p) > 24 * HA ? 3 : 2;
  for (const e of K.spread(
    doors.filter((e) => (link(e)?.g ?? 1) < 0.12),
    n + 1,
    150,
    (e) => e.w * (e.main ? 1.1 : 1),
  )) {
    const k = link(e);
    if (!k || at.length >= n || !far(k.s, 90)) continue;
    at.push(k.s);
    M.push({ ...K.street(6.5, 2.5, tree, 29), pts: k.l });
  }
  if (!at.length) {
    const e = doors[0] && link(doors[0]);
    if (!e) return false;
    at.push(e.s);
    M.push({ ...K.street(6.5, 2.5, tree, 29), pts: e.l });
  }
  const gap = rng.f(165, 205),
    D2 = doors.map((e) => ({ e, k: link(e) })).filter((q) => q.k),
    m = Math.round(len / gap);
  for (let i = 0; i < m; i++) {
    const s = (len * (i + 0.5)) / m;
    if (!far(s, 70)) continue;
    const a = pointAt(ring, s);
    let b = null;
    for (const q of D2) {
      const w = Math.min(Math.abs(q.k.s - s), len - Math.abs(q.k.s - s));
      if (w < 55 && far(q.k.s, 70) && (!b || w < b.w)) b = { w, l: q.k.l, s: q.k.s };
    }
    if (!b) {
      const e = closestOnLine([...p, p[0]], a.x, a.z),
        r = Math.hypot(e.x - a.x, e.z - a.z) || 1;
      b = {
        l: resample(
          [
            [a.x, a.z],
            [e.x + ((e.x - a.x) / r) * 1.5, e.z + ((e.z - a.z) / r) * 1.5],
          ],
          13,
        ),
        s,
      };
    }
    at.push(b.s);
    M.push({ ...K.path(rng.f(3, 4), 'greenway', rng.chance(0.5) ? tree : undefined, 18), pts: b.l });
  }
  return true;
}

/** Curved avenue from border to border, side streets shaped like a U on both sides, green paths across between them. */
function spine(sb, p, doors, D, tree, c, ax, M) {
  const { rng } = sb;
  let best = null;
  for (const e of doors) {
    if (e.w < 0.6) continue;
    for (const f of doors) {
      if (f === e || f.w < 0.6 || f.run === e.run) continue;
      const dx = f.x - e.x,
        dz = f.z - e.z,
        l = Math.hypot(dx, dz);
      if (l < 260 || (dx * e.nx + dz * e.nz) / l < 0.5 || -(dx * f.nx + dz * f.nz) / l < 0.5) continue;
      const mx = (e.x + f.x) / 2,
        mz = (e.z + f.z) / 2,
        off = Math.hypot(mx - c[0], mz - c[1]),
        al = Math.abs(Math.cos(Math.atan2(dz, dx) - ax)),
        v = al * 1.4 + (e.main + f.main) * 0.12 - off / 220 + hash01(e.x | 0, f.z | 0) * 0.15;
      if (!best || v > best.v) best = { v, e, f };
    }
  }
  let l;
  if (best) {
    const { e, f } = best,
      o = 1.5;
    l = K.hermite(
      [e.x - e.nx * o, e.z - e.nz * o],
      [e.nx, e.nz],
      [f.x - f.nx * o, f.z - f.nz * o],
      [f.nx, f.nz],
      0.42,
      12,
    );
  } else l = K.through(p, c, ax, { over: 1.5, bend: rng.f(18, 34) * (rng.chance(0.5) ? 1 : -1), min: 240 });
  if (!l) return false;
  const pn = [...p, p[0]];
  if (l.slice(3, -3).some((q) => !inPoly(p, q[0], q[1]) || closestOnLine(pn, q[0], q[1]).d < 24)) return false;
  const S = polyLen(l),
    nm = rng.pick(D.name);
  M.push({ ...K.street(7, 4, tree, 32), pts: l, name: `${sb.d?.zh || ''}${nm}` });
  const at = (s, k, h) => {
      const q = pointAt(l, s),
        a = pointAt(l, Math.max(0, s - 5)),
        b = pointAt(l, Math.min(S, s + 5)),
        r = Math.hypot(b.x - a.x, b.z - a.z) || 1;
      return [q.x - ((b.z - a.z) / r) * k * h, q.z + ((b.x - a.x) / r) * k * h];
    },
    room = (s, k) => {
      const a = at(s, k, 3),
        b = at(s, k, 4),
        d = Math.hypot(b[0] - a[0], b[1] - a[1]),
        C = K.chords(p, a[0], a[1], (b[0] - a[0]) / d, (b[1] - a[1]) / d).find((q) => q.t0 <= 1 && q.t1 >= -1);
      return C ? C.t1 : 0;
    };
  for (const k of [1, -1]) {
    let s = rng.f(34, 60);
    const U = rng.f(158, 205),
      G = rng.f(46, 62);
    for (let i = 0; s + U < S - 26; i++) {
      const a = s,
        b = s + U,
        r = Math.min(room(a, k), room(b, k), room((a + b) / 2, k));
      if (r > 88) {
        const h = clamp(r - rng.f(42, 58), 50, 142),
          q = [
            at(a, k, 0),
            at(a, k, h * 0.55),
            at(a + 5, k, h * 0.86),
            at(a + 20, k, h),
            at((a + b) / 2, k, h + 3),
            at(b - 20, k, h),
            at(b - 5, k, h * 0.86),
            at(b, k, h * 0.55),
            at(b, k, 0),
          ];
        if (q.every((w, j) => !j || j === 8 || inPoly(p, w[0], w[1])))
          M.push({ ...K.lane(5.8, 1.8, 22), cls: R.STREET, pts: resample(q, 11) });
      }
      const g = b + G / 2;
      if (g < S - 40) {
        const w = room(g, k);
        if (w > 40) {
          const e = at(g, k, w + 5);
          M.push({
            ...K.path(rng.f(3, 4.2), 'greenway', rng.chance(0.4) ? tree : undefined, 18),
            pts: resample([at(g, k, 0), e], 13),
          });
        }
      }
      s = b + G;
    }
  }
  return true;
}

// ---------------------------------------------------------------- lots
/** Blocks on steep land get no areas from stage 60: the estate is guessed from the district. */
const steep = (b) => {
  let yaw = (-b.ang * PI) / 180;
  yaw -= Math.round(yaw / (PI / 2)) * (PI / 2);
  const i = Math.floor(b.box.x0 / 520),
    j = Math.floor(b.box.z0 / 520),
    D = DIST[b.dist] || BASE;
  return {
    yaw: clamp(yaw, -0.35, 0.35),
    gen: hash01(i, j, 3) < D.old ? 0 : 1,
    high: D.high || 0,
    wall: 0,
    star: D.star + 0.25,
    seed: Math.floor(hash01(i, j, 4) * 1e6),
  };
};
const PARK = 1;
export function layoutBlock(b, kit, { fill, voids, dims }) {
  if (b.mode > 1 || (b.mode === 1 && b.zone !== 'DANCHI')) return false;
  const { rng } = b,
    c = centroid(b.poly),
    has = (a) => a.poly && inPoly(a.poly, c[0], c[1]),
    E = b.areas.find((a) => a.role === 'estate' && has(a)) || (b.mode === 1 ? steep(b) : null);
  if (!E) {
    const T = b.areas.find((a) => a.role === 'town' && has(a));
    if (T && b.zone === 'DANCHI') {
      b.zone = T.zone;
      b.kind = 1;
    }
    return false;
  }
  if (b.zone === 'COMMERCIAL' || b.zone === 'CBD' || b.area < 700 || b.thick < 11) return false;
  b.zone = 'DANCHI';
  b.kind = 4;
  if (
    !b.use &&
    !b.lots.length &&
    b.area < 12000 &&
    b.G &&
    b.areas.some((a) => a.role === 'park' && b.inside(a.x, a.z))
  ) {
    b.use = PARK;
    b.kind = 7;
    return true;
  }
  const S = b.sides.filter((s) => s.open && s.L > 12).sort((p, q) => q.weight - p.weight),
    h = (k) => hash01(E.seed, Math.round(c[0]), Math.round(c[1]), k),
    inst = b.use === 2;
  const done = () => {
    if (b.mode === 1) K.keepUrban(b);
    return true;
  }; // hillsides: every house on a terrace of its own
  // ---- shops along the mall, two to four floors with flats above
  const mall = S.filter((s) => s.x === 'mall');
  for (const s of mall) {
    b.kind = 0;
    const D = dims('SHOP', 0.55, R.PEDESTRIAN, rng, b.thick);
    b.row(s, D.next, D.min, {
      dmax: 17,
      half: false,
      gap: [0.1, 0.6],
      inset: 0.4,
      on: () => ({ zone: 'MIXED', tab: 'SHOP', fixed: 1 }),
    });
  }
  // ---- a wall of flats along the main road keeps the noise out
  const pitch = { fixed: 1, maxFront: 6, maxDrop: 10, zone: 'DANCHI', tab: 'DANCHI' };
  if (!inst)
    for (const s of S) {
      if (s.cls > R.AVENUE || s.L < 60 || b.thick < 42 || hash01(E.seed, s.cls, 4) > E.wall) continue;
      const f = 11 + Math.floor(hash01(E.seed, s.e, 6) * 4);
      b.row(
        s,
        (k, r) => ({ w: r.f(62, 104), d: 26.6 }),
        { w: 45, d: 23 },
        { dmax: 26.6, half: false, on: () => ({ ...pitch, fl: f, wall: 1 }) },
      );
    }
  // ---- the main thing: slabs that look south, all of an estate the same way; every fourth or fifth block is a group of point or star blocks
  const u = h(1),
    high = E.high ? (u < 0.62 ? 14 : 11) : E.gen ? (u < 0.4 ? 8 : u < 0.75 ? 11 : 6) : u < 0.86 ? 5 : 4,
    stars = !inst && b.thick > 34 && h(2) < E.star;
  if (stars) {
    const f = E.high || (E.gen && h(3) < 0.7) ? 9 + Math.floor(h(4) * 6) : 5,
      w = f > 7 ? rng.f(37, 44) : rng.f(31, 37);
    b.slabs({
      yaw: E.yaw + (h(5) < 0.3 ? 0.3 : 0),
      height: f > 7 ? 20 : 15,
      body: 12,
      w: [28, w, w + 6],
      d: [30, 42],
      gap: f > 7 ? [9, 18] : [4, 10],
      spacing: 1.7,
      on: () => ({ ...pitch, fl: f }),
    });
  } else {
    const small = b.thick < 26,
      H = high * 2.75,
      pure = h(8) < 0.7,
      /* lots less than 27 m deep: only true slabs fit, one like the other; deeper ones bring courts, stars and terraces */ long =
        high > 5 ? rng.f(66, 92) : rng.f(54, 74);
    b.slabs({
      yaw: E.yaw,
      height: H,
      body: 11,
      w: small ? [28, 44, 84] : [44, long, 110],
      d: [small ? 22 : 24, pure ? 26.6 : high > 7 ? 46 : 36],
      gap: E.gen ? [7, 15] : [5, 9],
      spacing: high > 9 ? 1.45 : 1.8,
      on: (i) => ({ ...pitch, fl: high > 7 ? high - (E.gen && i % 2 ? 2 : 0) : high }),
    });
  }
  // ---- cars and what is left over
  if (!inst && b.area > 7000) {
    b.special('carpark', USES.carpark.r, { w: 38, d2: 22, on: 'calm' });
    if (high > 7 || b.area > 16000) b.special('carpark', USES.carpark.r, { w: 38, d2: 32, on: 'calm' });
  }
  const left = b.area - b.covered();
  if (!b.lots.length || (left > b.area * 0.7 && b.area > 4000)) {
    const n = b.lots.length;
    b.slabs({
      yaw: E.yaw + (PI / 2) * (h(7) < 0.5 ? 1 : -1),
      height: 13.5,
      body: 11,
      w: [28, 48, 90],
      d: [22, 34],
      gap: [5, 10],
      spacing: 1.5,
      on: () => ({ ...pitch, fl: 5 }),
    });
    if (n === b.lots.length)
      b.infill(
        {
          next: (k, r) => ({ w: r.f(28, 36), d: r.f(27, 33), zone: 'DANCHI', tab: 'DANCHI' }),
          min: { w: 27.5, d: 24 },
        },
        { min: 27, max: 80, count: 4, empty: 0.12, on: () => ({ ...pitch, flags: BFLAG.INNER, fl: 5 }) },
      );
  }
  if (!b.lots.length && b.area < 9000 && b.G) {
    b.use = PARK;
    b.kind = 7;
    return true;
  }
  if (!b.lots.length) {
    if (!b.mode) b.zone = 'RES_MID';
    return false;
  }
  if (left > 1700 && b.thick > 28)
    b.infill(
      { next: (k, r) => ({ w: r.f(30, 40), d: r.f(28, 36), zone: 'DANCHI', tab: 'DANCHI' }), min: { w: 28, d: 27 } },
      { min: 28, max: 44, count: 2, empty: 0.3, on: () => ({ ...pitch, flags: BFLAG.INNER, fl: E.gen ? 7 : 4 }) },
    );
  return done();
}
void dist2;
