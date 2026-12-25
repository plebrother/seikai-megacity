// Street pattern vertical_ladder: 鹭湾, 湾仔町 and the slope of 半山 above them. Four bands from the sea to the hill: reclaimed shore with wide streets and a promenade, the tram street,
// long blocks parallel to it (50 x 60 to 170 m) with one-way streets and a market street, then contour streets every 45 to 60 m with ladder streets across them.
// Lines along the slope and lines square to it are evenly spaced through one direction field (gen/lib/street-vertical_ladder.mjs); every piece of a cross line between two contour streets
// becomes a lane, an alley or a flight of stairs by its own grade. The hillside escalator is one straight chain of such pieces (x.esc = 1).
import { ROADS as R, ROAD_LIST } from '../../core/constants.js';
import { assemble } from '../lib/street-kernel.mjs';
import { Field, Near, Walls, lines, simple, escalator, clamp, smooth } from '../lib/street-vertical_ladder.mjs';
export { layoutBlock } from '../lib/street-vertical_ladder-lots.mjs';

/** distance of the streets along the slope and of the cross streets per zone, centre to centre */
const SEP = {
  VERTICAL: [50, 88],
  COMMERCIAL: [49, 84],
  MIXED: [52, 98],
  HILLSIDE: [64, 138],
  WATERFRONT: [62, 116],
  CBD: [66, 108],
  RES_HIGH: [66, 120],
  RES_LOW: [47, 104],
  SUBURB: [50, 110],
  RES_MID: [49, 100],
  CIVIC: [66, 118],
};
/** Names people know: cross streets at the tram stops [name, x, z], then streets along the slope from the shore upwards. */
const CROSS = [
  ['上岸路', -17924, 8567],
  ['石坂街', -17699, 8640],
  ['旧海关街', -17474, 8712],
  ['银行街', -17120, 8810],
  ['中湾街', -16785, 8878],
  ['海堤道', -16553, 8921],
  ['渡轮街', -16321, 8965],
  ['春园街', -15856, 9052],
  ['寺街', -15387, 9115],
  ['老楼街', -15152, 9132],
  ['糖水巷', -14916, 9149],
  ['钟楼街', -14444, 9183],
  ['大树头街', -14208, 9199],
  ['海角街', -13972, 9216],
  ['船渠街', -13736, 9233],
];
const ALONG = {
    56: ['海味街', '荷叶街', '云梯道', '坚岭道', '柏树径', '樱台道', '望海道'],
    57: ['骆克里', '谢斐街', '玉器街', '莲花里', '晏顿街', '圣佛坊'],
    0: ['半山东道', '罗汉径', '干德里', '雅宾道'],
  },
  MARKET = ['太原街市', '宝灵街市', '鹅颈街市', '北河街市', '渣甸街市'];
const LADDER = 0.125; // steeper cross streets are stairs

export function generate(sb, kit) {
  const { rng, area: A } = sb;
  if (A < 5000 || sb.poly.length < 3) return { lines: [], noEdge: true };
  const F = new Field(sb, kit),
    W = new Walls(sb),
    N0 = new Near(),
    N1 = new Near(),
    out = [],
    areas = [],
    put = (l) => {
      if (l.pts.length > 1) out.push(l);
    },
    hall = (c) => kit.roadHalf(c);
  // ---- main roads count as lines of the family they run with
  for (const p of F.P) {
    const [dx, dz] = F.dir(0, p[0], p[1]),
      c = Math.abs(Math.cos(p[2]) * dx + Math.sin(p[2]) * dz),
      h = p[4].t === 'road' ? hall(p[4].cls) : 0;
    if (c > 0.72) N0.add(p[0], p[1], p[4].t === 'road' && !p[4].open ? -3 : -1, h - 5.5);
    if (c < 0.7) N1.add(p[0], p[1], -1, h - 5);
  }
  edges(sb, kit, F, [N0, N1], put);
  const border = landEdges(sb, kit, F, [N0, N1]);
  // ---- spacing: by zone and slope, stretched so that a whole number of rows fits into small superblocks
  const zone = (x, z) => SEP[sb.zoneAt(x, z)] || [54, 110],
    shore = (x, z) => sb.h(x, z) < 5.5 && F.slope(x, z) < 0.025;
  let fit = 1;
  if (A < 4e5) {
    const V = [];
    for (let k = 1; k < 10; k++) {
      const b = sb.box,
        x = b.x0 + (b.x1 - b.x0) * rng.next(),
        z = b.z0 + (b.z1 - b.z0) * rng.next();
      if (!sb.inside(x, z)) continue;
      const [dx, dz] = F.dir(1, x, z);
      for (const c of kit.chords(sb.poly, x, z, dx, dz)) if (c.t0 < 0 && c.t1 > 0) V.push(c.t1 - c.t0 - 14);
    }
    if (V.length) {
      V.sort((a, b) => a - b);
      const v = V[V.length >> 1],
        s = zone(...mid(sb.poly))[0];
      if (v > s * 1.4) fit = clamp(v / (Math.max(1, Math.round(v / s)) * s), 0.9, 1.16);
    }
  }
  const tint = 1 + (sb.id % 7) * 0.012,
    s0 = (x, z) => zone(x, z)[0] * fit * (shore(x, z) ? 1.18 : 1 + 0.1 * smooth(0.12, 0.26, F.slope(x, z))),
    s1 = (x, z) => zone(x, z)[1] * tint * (shore(x, z) ? 1.12 : 1);
  // ---- streets along the slope, starting at the most important road that runs with them
  const S0 = [],
    rootsOf = (s, both) => {
      const o = [];
      let score = 0;
      const L = kit.polyLen(s.pts),
        n = Math.max(1, Math.round(L / 40));
      for (let i = 0; i < n; i++) {
        const q = kit.pointAt(s.pts, (L * (i + 0.5)) / n),
          a = kit.pointAt(s.pts, Math.max(0, (L * (i + 0.5)) / n - 3)),
          l = Math.hypot(q.x - a.x, q.z - a.z) || 1,
          nx = -(q.z - a.z) / l,
          nz = (q.x - a.x) / l,
          [cx, cz] = F.dir(1, q.x, q.z),
          c = nx * cx + nz * cz;
        if (Math.abs(c) < 0.72) continue;
        score += Math.abs(c);
        const d = s0(q.x, q.z) + hall(s.cls) - 5.5;
        for (const k of both ? [1, -1] : [1])
          o.push([Math.abs(i - n / 2), [q.x + nx * k * d, q.z + nz * k * d, Math.sign(c * k)]]);
      }
      return {
        score:
          score *
          (s.cls <= R.AVENUE ? 1.5 : 1) *
          (s.pts.length ? 1.3 - clamp(sb.h(...s.pts[s.pts.length >> 1]) / 200, 0, 0.6) : 1),
        o: o.sort((p, q) => p[0] - q[0]).map((p) => p[1]),
      };
    };
  for (const s of sb.sides) if (s.t === 'road') S0.push(rootsOf(s, false));
  for (const s of sb.inner) if (s.open) S0.push(rootsOf(s, true));
  S0.sort((a, b) => b.score - a.score);
  const lattice = (d) => {
    const o = [],
      b = sb.box;
    for (let z = b.z0 + d / 2; z < b.z1; z += d) for (let x = b.x0 + d / 2; x < b.x1; x += d) o.push([x, z, 1]);
    return o;
  };
  const along = [];
  [...S0.map((q) => q.o), lattice(68)].forEach((r, i) => {
    if (r.length)
      along.push(...lines(sb, F, W, N0, 0, r, s0, { id0: along.length + 1, min: i ? 105 : 70, start: i ? 0.9 : 0.82 }));
  }); // what other roads start later only fills clear gaps
  // ---- cross lines: the escalator, then from the gates of the roads along the slope, then what is missing
  const cross = [],
    esc = escalator(sb);
  if (esc)
    for (const pts of runs(sb, W, esc)) {
      const l = {
        pts,
        gen: 0,
        id: 9000 + cross.length,
        ends: [{ t: 'road' }, { t: 'road' }],
        esc: 1,
        len: kit.polyLen(pts),
      };
      cross.push(l);
      for (const q of kit.resample(pts, 10)) N1.add(q[0], q[1], l.id, 6);
    }
  const gates = sb.gates
    .map((g) => {
      const [dx, dz] = F.dir(1, g.x, g.z),
        c = g.dx * dx + g.dz * dz;
      return [
        Math.abs(c) > 0.72 ? sb.h(g.x, g.z) : 1e9,
        [g.x + g.dx * 9, g.z + g.dz * 9, c > 0 ? 1 : -1, 0.7],
        g.x + g.z,
      ];
    })
    .filter((g) => g[0] < 1e8)
    .sort((a, b) => a[0] - b[0] || a[2] - b[2])
    .map((g) => g[1]);
  for (const r of [gates, lattice(76)])
    if (r.length)
      cross.push(
        ...lines(sb, F, W, N1, 1, r, s1, {
          id0: 10000 + cross.length,
          min: 40,
          stop: 0.55,
          start: 0.8,
          jitter: () => rng.f(0.9, 1.22),
        }),
      );

  // ---- streets along the slope: course, class, direction
  along.push(...border[0]);
  cross.push(...border[1]);
  const byId = new Map(along.map((l) => [l.id, l]));
  for (const l of along) {
    let slope = 0;
    for (const p of l.pts) slope += F.slope(p[0], p[1]);
    l.slope = slope / l.pts.length;
    l.dead ||= [0, 0];
    for (const e of [0, 1]) finish(sb, kit, F, l, e, put, rng, byId);
    l.pts = simple(l.pts, l.slope < 0.04 ? 3 : 1.2);
    l.S = arcs(l.pts);
    l.L = l.S[l.S.length - 1];
    l.x = [];
  }
  const SG = new Map(),
    key = (i, j) => (i + 600) * 4096 + j + 600;
  for (const l of along)
    for (let i = 1; i < l.pts.length; i++) {
      const a = l.pts[i - 1],
        b = l.pts[i];
      for (let x = Math.floor(Math.min(a[0], b[0]) / 50); x <= Math.floor(Math.max(a[0], b[0]) / 50); x++)
        for (let z = Math.floor(Math.min(a[1], b[1]) / 50); z <= Math.floor(Math.max(a[1], b[1]) / 50); z++) {
          const k = key(x, z);
          let q = SG.get(k);
          if (!q) SG.set(k, (q = []));
          q.push([l, i]);
        }
    }

  // ---- cross lines fall into pieces between two streets
  const holes = [],
    rungs = [];
  for (const l of cross) {
    if (sb.hs(...l.pts[0]) > sb.hs(...l.pts[l.pts.length - 1])) {
      l.pts.reverse();
      l.ends.reverse();
    }
    /* uphill */ for (const e of [0, 1]) snap(sb, l, e);
    l.pts = l.esc ? l.pts : simple(l.pts, 1.5);
    l.S = arcs(l.pts);
    l.L = l.S[l.S.length - 1];
    const X = [];
    for (let i = 1; i < l.pts.length; i++) {
      const a = l.pts[i - 1],
        b = l.pts[i],
        seen = new Set();
      for (let x = Math.floor(Math.min(a[0], b[0]) / 50); x <= Math.floor(Math.max(a[0], b[0]) / 50); x++)
        for (let z = Math.floor(Math.min(a[1], b[1]) / 50); z <= Math.floor(Math.max(a[1], b[1]) / 50); z++)
          for (const [al, k] of SG.get(key(x, z)) || []) {
            if (seen.has(al.id * 4096 + k)) continue;
            seen.add(al.id * 4096 + k);
            const h = seg(a, b, al.pts[k - 1], al.pts[k]);
            if (h)
              X.push({
                s: l.S[i - 1] + (l.S[i] - l.S[i - 1]) * h[0],
                al,
                t: al.S[k - 1] + (al.S[k] - al.S[k - 1]) * h[1],
              });
          }
      const w = W.hit(a[0], a[1], b[0], b[1]);
      if (w && w.inner) X.push({ s: l.S[i - 1] + (l.S[i] - l.S[i - 1]) * w.t, road: 1 });
    }
    for (const e of [0, 1])
      if (OUT.has(l.ends[e].t) && !(l.ends[e].t === 'land' && l.ends[e].side.edge)) X.push({ s: e ? l.L : 0, road: 1 });
    X.sort((a, b) => a.s - b.s);
    const Y = [];
    for (const x of X) {
      const y = Y[Y.length - 1];
      if (y && x.s - y.s < 13) {
        if (x.road && !y.road) Y[Y.length - 1] = x;
      } else Y.push(x);
    }
    l.R = [];
    for (let i = 1; i < Y.length; i++) {
      const a = Y[i - 1],
        b = Y[i],
        d = b.s - a.s,
        p = at(l, a.s),
        q = at(l, b.s),
        m = at(l, (a.s + b.s) / 2),
        h = [p, m, q].map((u) => sb.hs(u[0], u[1])),
        g = Math.max(
          Math.abs(h[2] - h[0]) / d,
          (0.8 * Math.max(Math.abs(h[1] - h[0]), Math.abs(h[2] - h[1]))) / (d / 2),
        );
      const r = { l, a, b, d, g, m, i: i - 1 };
      l.R.push(r);
      rungs.push(r);
    }
    l.n = l.R.length;
  }

  // ---- which pieces are built: not all of them, so that blocks differ in length and streets end in T junctions
  const wide = pickLadders(sb, cross),
    far = (p, d) => holes.every((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) > d);
  for (const r of rungs) {
    if (r.l.esc || r.l.name || r.l.market || r.l.border) continue;
    const p = r.g > LADDER ? 0.4 : 0.34,
      z = s1(r.m[0], r.m[1]);
    if (r.d < 115 && far(r.m, z * 1.3) && rng.chance(p)) {
      r.off = 1;
      holes.push(r.m);
    }
  }
  const car = new Map();
  for (const r of rungs)
    if (!r.off && r.g <= LADDER) {
      r.car = 1;
      link(car, r);
    } // steeper lanes up to 16 % only where cars could not change the street otherwise
  for (const r of rungs.slice().sort((a, b) => a.g - b.g))
    if (!r.car && !r.l.esc && r.g < 0.165 && r.a.al && r.b.al && !linked(car, r, 330)) {
      r.car = 1;
      r.off = 0;
      link(car, r);
    }
  let bar = 0;
  for (const r of rungs) {
    const { l } = r,
      pts = part(l, r.a.s, r.b.s),
      z = sb.zoneAt(r.m[0], r.m[1]),
      hill = z === 'HILLSIDE',
      name = l.name;
    for (const q of [r.a, r.b]) if (q.al && !r.off) q.al.x.push(q.t);
    if (l.esc) {
      put({ cls: r.g > 0.07 ? R.STAIR : R.PEDESTRIAN, w: 5, pts, pr: 95, name: '半山自动扶梯', x: { esc: 1 } });
      continue;
    }
    if (r.off) {
      if (r.d > 42 && !r.a.road && rng.chance(0.5)) {
        const e = clamp(r.d * 0.56, 25, 34);
        put(
          rng.chance(0.6)
            ? { cls: R.ALLEY, lf: 1, lb: 1, w: 3.4, pts: part(l, r.a.s, r.a.s + e), pr: 2 }
            : { cls: R.PEDESTRIAN, w: 2.6, pts: part(l, r.b.s - e, r.b.s), pr: 2 },
        );
      }
      continue;
    }
    if (l.market && r.i >= l.market[0] && r.i < l.market[1]) {
      put({ cls: r.g > LADDER ? R.STAIR : R.PEDESTRIAN, w: 8, pts, pr: 24, name: l.mname, x: { kind: 'market' } });
      continue;
    }
    if (!r.car) {
      const w = l.name ? (wide.has(l) ? 7 : 5) : l.n > 6 && l.id % 3 === 0 ? 4 : hill ? 2.4 : 3,
        near = esc && !bar && nearEsc(esc, r.m, 150) && r.i > 1;
      if (near) bar = 1;
      put({
        cls: R.STAIR,
        w: near ? 4.5 : w,
        pts,
        pr: l.name ? 26 : 4,
        name: near ? '兰坊街' : name,
        x: near ? { kind: 'yokocho' } : wide.has(l) && r.i < 5 && STALLS.has(l.name) ? { kind: 'market' } : undefined,
      });
      continue;
    }
    const big = l.name || l.n > 8,
      flat = r.g < 0.05,
      one = flat && l.n > 1 && l.ends.every((q) => q.t === 'road') && l.R.every((q) => q.car && !q.off),
      rev = l.id % 2 ? pts : pts.slice().reverse();
    if (shore(r.m[0], r.m[1]) && (l.id % 2 || l.name)) put({ cls: R.STREET, w: 7, sw: 3.2, pts, pr: 8, name });
    else if (big && r.g < 0.1) put({ cls: R.STREET, w: 6, sw: flat ? 2.8 : 2, pts, pr: 12, name });
    else if (one) put({ cls: R.LANE, lf: 1, lb: 0, w: 5, sw: 2.2, pts: rev, pr: 5, name });
    else if (r.d < 70 && rng.chance(hill ? 0.1 : 0.3) && r.g < 0.12)
      put({ cls: R.ALLEY, lf: 1, lb: 1, w: 3.4, sw: 0, pts, pr: 1, name });
    else put({ cls: R.LANE, lf: 1, lb: 1, w: r.g > 0.11 ? 5 : 5.5, sw: hill ? 1 : 1.6, pts, pr: 4, name });
  }

  // ---- streets along the slope
  const names = [...(ALONG[sb.d?.id] || []), ...ALONG[0]],
    long = along
      .filter((l) => l.L > 260)
      .sort((a, b) => sb.h(...a.pts[a.pts.length >> 1]) - sb.h(...b.pts[b.pts.length >> 1]));
  if (sb.d?.id === 56 || sb.d?.id === 57)
    long.forEach((l, i) => {
      const n = Math.min(names.length, Math.max(2, Math.round(A / 6e4))),
        k = Math.round((i * (n - 1)) / Math.max(1, long.length - 1));
      if (!i || k !== Math.round(((i - 1) * (n - 1)) / Math.max(1, long.length - 1)))
        l.name = names[(k + (sb.area > 3e5 ? 0 : sb.id * 2)) % names.length];
    });
  for (const l of along) {
    trimEnds(l, rng);
    if (l.S[l.S.length - 1] < 30) continue;
    const m = l.pts[l.pts.length >> 1],
      z = sb.zoneAt(m[0], m[1]),
      hill = z === 'HILLSIDE',
      g = Math.abs(l.gen),
      steep = grade(sb, l),
      through = !l.two && !l.dead[0] && !l.dead[1] && steep < 0.15,
      main = l.L > 220 && g % 3 === 1 && steep < 0.13,
      pts = l.gen & 1 ? l.pts : l.pts.slice().reverse(),
      base = { pts, name: l.name };
    if (l.L > 900 && A > 6e5 && steep < 0.105 && g % 4 === 1) put({ ...base, cls: R.COLLECTOR, sw: 2.5, pr: 20 });
    else if (shore(m[0], m[1]) && (main || g % 3 === 0))
      put({ ...base, cls: R.STREET, w: main ? 8 : 7, sw: 3.5, pr: 14, x: main ? { tree: 'camphor' } : undefined });
    else if (main)
      put({ ...base, cls: R.STREET, w: l.slope < 0.05 ? 7 : 6, sw: hill ? 1.8 : l.slope < 0.05 ? 3.2 : 2.4, pr: 14 });
    else if (through)
      put({
        ...base,
        cls: R.LANE,
        lf: 1,
        lb: 0,
        w: l.slope < 0.05 ? 5.4 : 5,
        sw: hill ? 1.4 : l.slope < 0.05 ? 2.5 : 1.8,
        pr: 8,
      });
    else put({ ...base, cls: R.LANE, lf: 1, lb: 1, w: 5.5, sw: hill ? 1 : 1.8, pr: 7 });
  }
  // small temples between the towers, a covered market beside the market street
  for (const l of cross)
    if (l.market && l.R[l.market[0]]) {
      const q = l.R[l.market[0]].m,
        d = F.dir(0, q[0], q[1]);
      areas.push({ use: 'market', x: q[0] + d[0] * 34, z: q[1] + d[1] * 34 });
    }
  const nt = Math.min(5, Math.round(A / 1.3e5 + rng.f(-0.3, 0.5)));
  for (let k = 0; k < nt && rungs.length; k++) {
    const r = rng.pick ? rng.pick(rungs) : rungs[Math.floor(rng.next() * rungs.length)],
      d = F.dir(0, r.m[0], r.m[1]);
    if (sb.zoneAt(r.m[0], r.m[1]) === 'VERTICAL')
      areas.push({ use: 'temple', x: r.m[0] + d[0] * 30, z: r.m[1] + d[1] * 30 });
  }
  clear(sb, kit, out);
  return mend(sb, { lines: out, areas, noEdge: true, minLen: 13, minDead: 20, minBlock: 420, minThick: 8 });

  /** Named cross streets, the wide ladder streets with stalls and the market street. */
  function pickLadders(sb, cross) {
    const w = new Set();
    for (const [name, x, z] of CROSS) {
      let b = null,
        d = 95;
      for (const l of cross) {
        if (l.esc || l.name || l.n < 2) continue;
        for (const e of [l.pts[0], l.pts[l.pts.length - 1]]) {
          const q = Math.hypot(e[0] - x, e[1] - z);
          if (q < d) {
            d = q;
            b = l;
          }
        }
      }
      if (b) {
        b.name = name;
        if (b.R.filter((r) => r.g > LADDER).length > 1) w.add(b);
      }
    }
    const c = cross
        .filter((l) => !l.esc && !l.name && l.R.length > 1)
        .map((l) => {
          const n = l.R.findIndex((r) => r.g > 0.07 || !SHOP.has(sb.zoneAt(r.m[0], r.m[1]))),
            k = n < 0 ? l.R.length : n,
            len = l.R.slice(0, Math.min(k, 4)).reduce((s, r) => s + r.d, 0);
          return [l, Math.min(k, 4), len];
        })
        .filter((q) => q[1] > 1 && q[2] > 85 && q[2] < 300)
        .sort((a, b) => b[2] - a[2] || a[0].id - b[0].id),
      n = Math.min(3, Math.round(A / 1.6e5 + 0.4));
    let made = 0;
    for (const [l, k] of c) {
      if (made >= n) break;
      if ((Math.floor(l.pts[0][0] / 640) + Math.floor(l.pts[0][1] / 640)) & 1) continue;
      /* neighbours cannot talk to each other: a chessboard keeps the markets apart */ if (
        cross.some((q) => q.market && Math.hypot(q.pts[0][0] - l.pts[0][0], q.pts[0][1] - l.pts[0][1]) < 420)
      )
        continue;
      l.market = [0, k];
      l.mname = MARKET[(sb.id + made) % MARKET.length];
      made++;
    }
    return w;
  }
}
const OUT = new Set(['road', 'water', 'park', 'land']),
  STALLS = new Set(['石坂街', '大树头街']),
  SHOP = new Set(['VERTICAL', 'COMMERCIAL', 'MIXED']);
const mid = (p) => {
  let x = 0,
    z = 0;
  for (const q of p) {
    x += q[0];
    z += q[1];
  }
  return [x / p.length, z / p.length];
};
const arcs = (p) => {
  const S = [0];
  for (let i = 1; i < p.length; i++) S.push(S[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]));
  return S;
};
const at = (l, s) => {
  let i = 1;
  while (i < l.pts.length - 1 && l.S[i] < s) i++;
  const t = clamp((s - l.S[i - 1]) / (l.S[i] - l.S[i - 1] || 1), 0, 1),
    a = l.pts[i - 1],
    b = l.pts[i];
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
};
const part = (l, a, b) => {
  const o = [at(l, a)];
  for (let i = 0; i < l.pts.length; i++) if (l.S[i] > a + 2 && l.S[i] < b - 2) o.push(l.pts[i]);
  o.push(at(l, b));
  return o;
};
const seg = (a, b, c, d) => {
  const rx = b[0] - a[0],
    rz = b[1] - a[1],
    sx = d[0] - c[0],
    sz = d[1] - c[1],
    k = rx * sz - rz * sx;
  if (Math.abs(k) < 1e-9) return null;
  const t = ((c[0] - a[0]) * sz - (c[1] - a[1]) * sx) / k,
    u = ((c[0] - a[0]) * rz - (c[1] - a[1]) * rx) / k;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? [t, u] : null;
};
/** steepest stretch of 24 m */
const grade = (sb, l) => {
  const L = l.S[l.S.length - 1],
    n = Math.max(2, Math.ceil(L / 12)),
    h = [];
  for (let i = 0; i <= n; i++) {
    const p = at(l, (L * i) / n);
    h.push(sb.hs(p[0], p[1]));
  }
  let m = 0;
  for (let i = 2; i <= n; i++) m = Math.max(m, Math.abs(h[i] - h[i - 2]) / ((2 * L) / n));
  return m;
};
const link = (m, r) => {
    if (!r.a.al || !r.b.al) return;
    const k = Math.min(r.a.al.id, r.b.al.id) * 1e5 + Math.max(r.a.al.id, r.b.al.id);
    (m.get(k) || m.set(k, []).get(k)).push(r.m);
  },
  linked = (m, r, d) =>
    (m.get(Math.min(r.a.al.id, r.b.al.id) * 1e5 + Math.max(r.a.al.id, r.b.al.id)) || []).some(
      (q) => Math.hypot(q[0] - r.m[0], q[1] - r.m[1]) < d,
    );
const nearEsc = (e, p, d) => {
  const s = (p[0] - e.x) * e.dx + (p[1] - e.z) * e.dz,
    q = Math.abs((p[0] - e.x) * e.dz - (p[1] - e.z) * e.dx);
  return s > 60 && s < e.L * 0.6 && q < d && q > 30;
};

/** Pieces of the escalator inside this superblock, from road to road. */
function runs(sb, W, e) {
  const o = [],
    st = 10;
  let cur = null;
  const P = (t) => [e.x + e.dx * t, e.z + e.dz * t];
  for (let t = -150; t < e.L + 150; t += st) {
    const a = P(t),
      b = P(t + st),
      ia = sb.inside(a[0], a[1]),
      ib = sb.inside(b[0], b[1]),
      h = ia !== ib ? W.hit(a[0], a[1], b[0], b[1]) : null;
    if (!ia && ib) cur = { t0: h ? t + st * h.t : t + st, road: h?.side.t === 'road' };
    else if (ia && !cur) cur = { t0: t, road: false };
    if (cur && ia && !ib) {
      cur.t1 = h ? t + st * h.t : t;
      cur.end = h?.side.t === 'road';
      o.push(cur);
      cur = null;
    }
  }
  if (cur) {
    cur.t1 = e.L + 150;
    o.push(cur);
  }
  return o
    .map((r) => {
      const a = r.road ? r.t0 - 1.5 : Math.max(r.t0, -6),
        b = r.end ? r.t1 + 1.5 : Math.min(r.t1, e.L + 6);
      return Math.min(b, e.L) - Math.max(a, 0) > 40 ? [P(a), P(b)] : null;
    })
    .filter(Boolean);
}
/** A cross line that ends at a main road uses the gate next to it. */
function snap(sb, l, e) {
  const n = l.ends[e];
  if (l.esc || n.t !== 'road' || n.x === undefined) return;
  let b = null,
    d = 21;
  for (const g of sb.gates) {
    const q = Math.hypot(g.x - n.x, g.z - n.z);
    if (q < d) {
      d = q;
      b = g;
    }
  }
  if (!b) return;
  const p = e ? l.pts : l.pts.slice().reverse(),
    dx = b.x - n.x,
    dz = b.z - n.z,
    m = p.length;
  for (let i = m - 1, k = 1; i > 0 && k > 0; i--, k -= 0.22) {
    p[i] = [p[i][0] + dx * k, p[i][1] + dz * k];
  }
  l.pts = e ? p : p.reverse();
}
/** The end of a street along the slope that came too near to its neighbour: it turns into it where the land allows, otherwise it stays a dead end with steps. */
function finish(sb, kit, F, l, e, put, rng, byId) {
  const n = l.ends[e];
  if (n.t !== 'road' && n.t !== 'near') l.two = 1;
  /* no way on for cars */ if (n.t === 'rail' || n.t === 'way')
    for (
      let i = e ? l.pts.length - 1 : 0;
      l.pts.length > 3 && Math.hypot(l.pts[i][0] - n.x, l.pts[i][1] - n.z) < 11;
      i = e ? l.pts.length - 1 : 0
    )
      l.pts.splice(i, 1);
  if (n.t === 'rail' || n.t === 'way' || (n.t === 'land' && n.side.edge)) {
    l.dead[e] = 2;
    return;
  }
  if (OUT.has(n.t) || n.done) return;
  l.dead[e] = 1;
  if (n.t !== 'near' || l.pts.length < 5 || n.q[2] === -3) return;
  if (n.q[2] === -2) l.two = 1;
  const p = e ? l.pts : l.pts.slice().reverse(),
    q = n.q,
    k = p.length - 1,
    a = p[k],
    d = Math.hypot(q[0] - a[0], q[1] - a[1]),
    g = Math.abs(sb.hs(q[0], q[1]) - sb.hs(a[0], a[1])) / (d + 14),
    away = (r, i, j) => {
      const u = [r[i][0] - r[j][0], r[i][1] - r[j][1]],
        w = Math.hypot(...u) || 1;
      return [u[0] / w, u[1] / w];
    },
    o = byId.get(q[2]);
  if (o && o !== l)
    for (const f of [0, 1]) {
      const m = o.ends[f],
        r = o.pts,
        i = f ? r.length - 1 : 0;
      if (m.t !== 'near' || m.done || r.length < 6) continue;
      const j = f ? i - 3 : 3,
        B = r[j],
        s = Math.hypot(r[i][0] - a[0], r[i][1] - a[1]);
      if (s > 62) continue;
      const da = away(p, k - 2, k - 4 < 0 ? 0 : k - 4),
        db = away(r, i, j);
      const J = p[k - 2],
        jx = B[0] - J[0],
        jz = B[1] - J[1],
        jl = Math.hypot(jx, jz) * 0.62;
      if (da[0] * db[0] + da[1] * db[1] > -0.5 || jx * da[0] + jz * da[1] < jl || jx * db[0] + jz * db[1] > -jl)
        continue; // two ends that miss each other by a few metres become one street
      const c = kit.hermite(p[k - 2], da, B, db, 0.38, 10);
      p.splice(k - 2, 3, ...c);
      l.dead[e] = 0;
      l.two = o.two = 1;
      m.done = 1;
      (o.dead ||= [0, 0])[f] = 0;
      o.pts = f ? r.slice(0, j + 1) : r.slice(j);
      l.pts = e ? p : p.reverse();
      return;
    }
  if (d < 8 || d > 60) return;
  const Bk = p[k - 2],
    on =
      (a[0] - Bk[0]) * (q[0] - Bk[0]) + (a[1] - Bk[1]) * (q[1] - Bk[1]) >
      0.35 * Math.hypot(a[0] - Bk[0], a[1] - Bk[1]) * Math.hypot(q[0] - Bk[0], q[1] - Bk[1]);
  if (g < 0.115 && on) {
    const b = p[k - 2],
      u = [a[0] - b[0], a[1] - b[1]],
      ul = Math.hypot(...u) || 1,
      v = [a[0] - q[0], a[1] - q[1]],
      w = [q[0] - (v[0] / d) * 2, q[1] - (v[1] / d) * 2],
      c = kit.hermite(b, [u[0] / ul, u[1] / ul], w, [v[0] / d, v[1] / d], 0.42, 9);
    p.splice(k - 2, 3, ...c);
    l.dead[e] = 0;
  } else if (rng.chance(0.7))
    (put({ cls: R.STAIR, w: 2.4, pts: [a, [q[0], q[1]]], pr: 3 }), ((l.keep ||= [0, 0])[e] = 1));
  l.pts = e ? p : p.reverse();
}
/** Loose ends reach at most 32 m past the last cross street. */
function trimEnds(l, rng) {
  const L = l.L,
    X = l.x.slice().sort((a, b) => a - b);
  let a = 0,
    b = L;
  if (l.dead[0] && !l.keep?.[0])
    a = X.length ? Math.max(0, X[0] - (l.dead[0] < 2 && rng.chance(0.55) ? rng.f(22, 34) : 0)) : 0;
  if (l.dead[1] && !l.keep?.[1])
    b = X.length ? Math.min(L, X[X.length - 1] + (l.dead[1] < 2 && rng.chance(0.55) ? rng.f(22, 34) : 0)) : L;
  if (b - a < 20) {
    l.S = [0];
    return;
  }
  if (a > 0 || b < L) {
    l.pts = part(l, a, b);
    l.S = arcs(l.pts);
    l.L = l.S[l.S.length - 1];
  }
}
/** Borders to other parts of the same land. The part with `edge` lays a street along them: a street along the slope where the border follows it, a ladder street where it climbs. For the other part the border counts as that street. */
function landEdges(sb, kit, F, N) {
  const A = [],
    C = [];
  let id = 5000;
  for (const s of sb.sides) {
    const rail = s.t === 'rail' || s.t === 'way',
      len = kit.polyLen(s.pts),
      edge = rail || s.edge;
    if (!(s.t === 'land' ? s.id !== 'none' && len > 50 : rail && len > 130)) continue;
    const L = simple(kit.offsetLine(kit.resample(s.pts, 14), edge ? -13 : 0), 6),
      q = [];
    for (let i = 1; i < L.length; i++) {
      const a = L[i - 1],
        b = L[i],
        l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1,
        m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2],
        [dx, dz] = F.dir(0, m[0], m[1]),
        k = Math.abs(((b[0] - a[0]) * dx + (b[1] - a[1]) * dz) / l) > 0.71 ? 0 : 1,
        r = q[q.length - 1];
      if (r && r.k === k) {
        r.p.push(b);
        r.l += l;
      } else q.push({ k, p: [a, b], l });
    }
    for (let i = 0; i < q.length && q.length > 1;) {
      if (q[i].l > 45) {
        i++;
        continue;
      }
      const j = i ? i - 1 : 1,
        u = Math.min(i, j),
        m = { k: q[j].k, l: q[i].l + q[j].l, p: [...q[u].p, ...q[u + 1].p.slice(1)] };
      q.splice(u, 2, m);
      i = 0;
    }
    for (const r of q) {
      if (
        rail &&
        (!r.k ||
          r.l < 90 ||
          Math.hypot(r.p[0][0] - r.p[r.p.length - 1][0], r.p[0][1] - r.p[r.p.length - 1][1]) < r.l * 0.9 ||
          Math.abs(sb.hs(...r.p[0]) - sb.hs(...r.p[r.p.length - 1])) < r.l * 0.09)
      )
        continue;
      /* beside a funicular climbs a ladder street */ for (const p of kit.resample(r.p, 12))
        N[r.k].add(p[0], p[1], edge ? id : -1, edge ? 0 : -13, 0);
      if (edge)
        (r.k ? C : A).push({ pts: r.p, gen: 2, id: id, ends: [{ t: 'road' }, { t: 'road' }], len: r.l, border: 1 });
      id++;
    }
  }
  return [A, C];
}
/** Ends of streets stay 12.4 m away from railways and ramps, else the kernel ties them to the edge of the strip. */
function clear(sb, kit, out) {
  const W = sb.sides.filter((s) => (s.t === 'way' || s.t === 'rail') && s.pts.length > 1);
  if (!W.length) return;
  const far = (p) => W.every((s) => kit.closestOnLine(s.pts, p[0], p[1]).d > 12.4);
  for (const l of out) {
    if (l.x?.esc) continue;
    for (const e of [0, 1]) {
      if (far(l.pts[e ? l.pts.length - 1 : 0])) continue;
      const q = kit.resample(l.pts, 3);
      if (e) q.reverse();
      const i = q.findIndex(far);
      if (i < 0 || i * 3 > 30 || q.length - i < 4) {
        const j = e ? l.pts.length - 1 : 0,
          p = l.pts[j];
        for (const s of W) {
          const c = kit.closestOnLine(s.pts, p[0], p[1]);
          if (c.d < 13 && c.d > 5) l.pts[j] = [c.x + ((p[0] - c.x) / c.d) * 13, c.z + ((p[1] - c.z) / c.d) * 13];
        }
        continue;
      }
      const r = simple(q.slice(i), 0.3);
      l.pts = e ? r.reverse() : r;
    }
  }
}
/** One-way streets without a way on: the network is assembled once for a look at it, and every one-way street that starts or ends where cars cannot go on becomes a two-way street. */
function mend(sb, o) {
  const one = (l) => l.lf === 1 && l.lb === 0;
  if (!o.lines.some(one)) return o;
  const g = assemble(sb, { ...o, lines: o.lines.map((l, i) => ({ ...l, x: { i } })) }),
    at = g.nodes.map(() => []),
    both = new Set();
  for (const e of g.edges) {
    const l = o.lines[e.o.x.i];
    if (e.cls === R.STAIR || l.cls === R.PEDESTRIAN) continue;
    at[e.a].push([e.o.x.i, 1]);
    at[e.b].push([e.o.x.i, 0]);
  }
  for (let again = true, k = 0; again && k < 30; k++) {
    again = false;
    at.forEach((E, n) => {
      if (!E.length || g.nodes[n].ring !== undefined) return;
      let a = 0,
        b = 0;
      for (const [i, start] of E) {
        if (!one(o.lines[i]) || both.has(i)) {
          a++;
          b++;
        } else if (start) a++;
        else b++;
      }
      if (a && b) return;
      for (const [i] of E)
        if (one(o.lines[i]) && !both.has(i)) {
          both.add(i);
          again = true;
        }
    });
  }
  for (const i of both) Object.assign(o.lines[i], { lb: 1, w: 5.5 });
  return o;
}
/** Promenade at the sea, streets along parks. */
function edges(sb, kit, F, N, put) {
  for (const s of sb.sides) {
    if (s.t !== 'water' && s.t !== 'park') continue;
    if (kit.polyLen(s.pts) < 60) continue;
    const sea = s.t === 'water',
      R16 = kit.resample(s.pts, 16),
      dry = (d) => kit.offsetLine(R16, -d).filter((q) => sb.inside(q[0], q[1]) && sb.ok(q[0], q[1])).length,
      off = sea
        ? [9, 13, 17].map((d) => [dry(d), d]).reduce((p, q) => (q[0] > p[0] * 1.06 ? q : p))[1]
        : hallf(R.LANE) + 3;
    let run = [],
      hold = [];
    const end = () => {
      hold = [];
      if (run.length > 1 && kit.polyLen(run) > 60) {
        put(
          sea
            ? { cls: R.PEDESTRIAN, w: 8, pts: run, pr: 40, x: { kind: 'promenade' } }
            : { cls: R.LANE, lf: 1, lb: 1, w: 5.5, sw: 2, pts: run, pr: 38 },
        );
        for (const q of kit.resample(run, 15)) {
          const [dx, dz] = F.dir(0, q[0], q[1]),
            i = run.length > 1 ? 1 : 0,
            t = [run[i][0] - run[0][0], run[i][1] - run[0][1]],
            c = Math.abs(t[0] * dx + t[1] * dz) / (Math.hypot(...t) || 1);
          N[c > 0.72 ? 0 : 1].add(q[0], q[1], -2, 0);
        }
      }
      run = [];
    };
    for (const q of kit.offsetLine(R16, -off)) {
      const near = F.P.some((p) => p[4].t === 'road' && Math.hypot(p[0] - q[0], p[1] - q[1]) < (sea ? 28 : 52));
      if (sb.inside(q[0], q[1]) && sb.ok(q[0], q[1]) && !near) {
        run.push(...hold, q);
        hold = [];
      } else if (sea && !near && run.length && hold.length < 3)
        hold.push(q); /* the shore is stepped in the raster of the water */
      else end();
    }
    end();
  }
}
const hallf = (c) => ((ROAD_LIST[c].lf + ROAD_LIST[c].lb) * ROAD_LIST[c].lw) / 2;
