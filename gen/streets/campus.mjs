// Planned grounds of institutions: 学园都市 (university town), 澄原 (science park on the river), 桐医台 (university hospital), 鹿野 (museum quarter), 彩桥 (sports park), 东厅町 (law courts and offices).
// Models: Hongo, Komaba, Tsukuba, Ueno, Kiba, Ariake, Tachikawa. A superblock is cut into grounds along wide streets with trees; what lies outside the zone of the institution stays ordinary town.
//   university, hospital: a gate on the best street, a straight avenue of ginkgos for walkers to the main hall, cross walks, lawns with footpaths, a ring road for cars near the edge with car parks and dormitories
//   science park:         sites of 100 to 250 m on wide streets, a green path along the old creek
//   museums, sports:      broad promenades between station, park and landmarks first, then the sites on both sides
//   government:           a strict grid with one long axis and a square
// areas { role: 'campus', kind, poly, ... } and point roles tell layoutBlock what a block is for; every block gets one design idea (quad, comb, hall, pavilions, tower and hall, terraces).
import { ROADS as R, BFLAG } from '../../core/constants.js';
import * as K from '../lib/street-danchi_estate.mjs';
import { USES } from '../../src/buildings/uses.js';
const { clamp, PI, HA, area, centroid, inPoly, closestOnLine, pointAt, polyLen, dist2, hash01, resample } = K;

const DIST = {
  8: {
    kind: 'museum',
    tu: 330,
    tv: 270,
    tree: ['sakura', 'ginkgo'],
    name: ['美术馆通', '文化会馆通', '樱并木'],
    prom: ['文化之森步道', '莲见池步道'],
  },
  34: {
    kind: 'sports',
    tu: 340,
    tv: 280,
    tree: ['zelkova', 'camphor'],
    name: ['竞技场通', '彩虹大街'],
    prom: ['五轮步道', '凯旋步道'],
  },
  47: {
    kind: 'uni',
    tu: 580,
    tv: 460,
    tree: ['ginkgo', 'zelkova'],
    name: ['学园东大街', '学园西大街', '研究所通'],
    prom: ['银杏并木'],
  },
  48: {
    kind: 'science',
    tu: 640,
    tv: 500,
    tree: ['camphor', 'zelkova'],
    name: ['科学大街', '硅谷通', '澄原中央通'],
    prom: ['川边绿道'],
  },
  77: {
    kind: 'medical',
    tu: 420,
    tv: 330,
    tree: ['ginkgo', 'camphor'],
    name: ['医学部通', '病院坂通'],
    prom: ['杏林步道'],
  },
  78: {
    kind: 'civic',
    tu: 300,
    tv: 235,
    tree: ['zelkova', 'ginkgo'],
    name: ['官厅通', '法院前通', '厅舍大街'],
    prom: ['市民广场步道'],
  },
};
const OWN = ['TECH', 'CIVIC'],
  HOMES = ['RES_LOW', 'RES_MID', 'SUBURB', 'MIXED', 'OLDTOWN', 'HILLSIDE', 'RES_HIGH'];
const base = (sb) => (sb.zone === 'TECH' ? { kind: 'science', tu: 520, tv: 420 } : { kind: 'civic', tu: 300, tv: 240 });

export function generate(sb) {
  const D = { tree: ['zelkova', 'ginkgo'], name: ['中央通'], prom: ['并木步道'], ...(DIST[sb.d?.id] || base(sb)) },
    { rng } = sb,
    lines = [],
    areas = [],
    out = { lines, areas, minLen: 24, minDead: 20, minBlock: 420, minThick: 4.2, edgeCls: R.STREET };
  if (sb.area < 6000) return out;
  if ((2 * sb.area) / polyLen([...sb.poly, sb.poly[0]]) < 32)
    out.noEdge = true; /* a strip between two main roads: an edge street would lie against them */
  const tree = rng.pick(D.tree),
    st = K.stations(sb, 420),
    names = D.name.slice();
  let big = 0;
  const nm = (p) => (names.length && rng.chance(p) ? names.shift() : undefined);
  const spec = (A) =>
    A > 6e5 && big++ < 2
      ? { ...K.collector(tree), name: nm(1) }
      : { ...K.street(D.kind === 'science' || D.kind === 'civic' ? 7.5 : 6.5, 3.5, tree, 30), name: nm(0.35) };
  let first = [sb.poly];
  for (const l of promenades(sb, D, st)) {
    const n = [];
    let used = 0;
    for (const p of first) {
      const c = K.cutPoly(p, l);
      if (c.parts.length > 1 && c.parts.every((q) => area(q) > 5000)) {
        n.push(...c.parts);
        used = 1;
        for (const q of c.line)
          lines.push({
            ...K.path(D.kind === 'sports' ? rng.f(15, 19) : D.kind === 'museum' ? 12 : 11, 'promenade', tree, 46),
            pts: q,
            name: D.prom[0],
            own: 1,
          });
      } else n.push(p);
    }
    first = n;
    if (used && D.prom.length > 1) D.prom = D.prom.slice(1);
  }
  const P = K.neighbourhoods(
    sb,
    {
      tu: D.tu,
      tv: D.tv,
      regular: D.kind === 'civic' ? 1 : 0.5,
      bend: D.kind === 'civic' ? 0 : D.kind === 'science' ? 0.35 : 0.45,
      jitter: 0.12,
      spec,
    },
    lines,
    first,
  ).map((p) => K.dense(p));
  if (sb.canals.length) K.bridges(sb, lines);
  let no = 0;
  P.forEach((p, i) => {
    const S = K.shares(sb, p),
      A = area(p),
      own = OWN.reduce((s, k) => s + (S[k] || 0), 0),
      shop = (S.COMMERCIAL || 0) + (S.CBD || 0);
    if (own < 0.4 || shop > 0.45) {
      const z = shop > 0.3 ? 'COMMERCIAL' : K.topZone(S, HOMES, 'RES_MID'),
        t = K.town(sb, p, K.labels(sb, p), z, i);
      lines.push(...t.lines);
      areas.push(...t.areas, { role: 'town', zone: z === 'COMMERCIAL' ? 'MIXED' : z, poly: K.outline(p) });
      return;
    }
    const L = K.labels(sb, p),
      n = { p, A, L, no: no++, st, tree, D };
    if (
      (D.kind === 'uni' && A > 7 * HA && !(n.no % 5 === 4)) ||
      (D.kind === 'medical' && A > 8 * HA && n.no % 3 === 0)
    ) {
      if (grounds(sb, n, lines, areas)) return;
    }
    sites(sb, n, lines, areas);
  });
  K.meetEnds(sb, lines, D.kind === 'civic' ? 0.4 : 0.35);
  out.lines = K.stopAtEdges(sb, lines);
  return out;
}

/** Broad walks: station -> park or landmark, landmark -> landmark, or through the middle of a government quarter. */
function promenades(sb, D, st) {
  if (sb.area < 6 * HA || !['museum', 'sports', 'civic'].includes(D.kind)) return [];
  const G = sb.sides
      .filter((s) => (s.t === 'park' || s.t === 'landmark') && polyLen(s.pts) > 70)
      .map((s) => {
        const q = pointAt(s.pts, polyLen(s.pts) / 2);
        return { x: q.x, z: q.z, id: s.id, t: s.t };
      }),
    main = sb.gates.filter((g) => g.cls <= R.COLLECTOR || sb.gates.length < 5),
    c = centroid(sb.poly),
    o = [];
  const line = (a, b, over) => {
    const l = Math.hypot(b.x - a.x, b.z - a.z);
    if (l < 150 || l > 1100) return;
    const dx = (b.x - a.x) / l,
      dz = (b.z - a.z) / l,
      C = K.chords(sb.poly, a.x + dx * l * 0.5, a.z + dz * l * 0.5, dx, dz).find((q) => q.t0 <= 1 && q.t1 >= -1);
    if (!C || C.t1 - C.t0 < 140) return;
    const m = [a.x + dx * l * 0.5, a.z + dz * l * 0.5];
    void over;
    o.push(
      resample(
        [
          [m[0] + dx * (C.t0 - 2), m[1] + dz * (C.t0 - 2)],
          [m[0] + dx * (C.t1 + 2), m[1] + dz * (C.t1 + 2)],
        ],
        14,
      ),
    );
  };
  const near = (p, L) =>
      L.slice().sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z))[0],
    s = st[0];
  if (G.length && s && s.d < 300) line(s, near(s, G));
  if (G.length > 1) {
    const a = G[0],
      b = G.find((q) => q.id !== a.id);
    if (b) line(a, b);
  }
  if (!o.length && G.length) {
    const g = main
      .map((q) => ({
        x: q.x,
        z: q.z,
        v:
          Math.hypot(q.x - G[0].x, q.z - G[0].z) +
          (3 * Math.abs((c[0] - G[0].x) * (q.z - G[0].z) - (c[1] - G[0].z) * (q.x - G[0].x))) /
            (Math.hypot(q.x - G[0].x, q.z - G[0].z) || 1),
      }))
      .filter((q) => q.v > 160)
      .sort((a, b) => a.v - b.v)[0];
    if (g) line(G[0], g);
  }
  if (!o.length && D.kind !== 'sports' && sb.area > 9 * HA) {
    const a = K.longAxis(sb.poly),
      t = sb.ang + Math.round((a - sb.ang) / (PI / 2)) * (PI / 2),
      l = K.through(sb.poly, c, t, { over: 2, min: 180 });
    if (l) o.push(l);
  }
  return o.slice(0, 2);
}

// ---------------------------------------------------------------- university or hospital: gate, avenue, main hall, ring road
function grounds(sb, n, lines, areas) {
  const { rng } = sb,
    { p, A, L, st, tree, D } = n,
    c0 = centroid(p),
    c = inPoly(p, ...c0) ? c0 : null;
  if (!c) return false;
  const M = [],
    pn = [...p, p[0]],
    uni = D.kind === 'uni';
  const doors = K.doors(sb, p, L).filter((d) => d.w > 0.5),
    s0 = st.find((s) => Math.hypot(s.x - c[0], s.z - c[1]) < 900);
  let gate = null;
  for (const d of doors) {
    const dx = c[0] - d.x,
      dz = c[1] - d.z,
      l = Math.hypot(dx, dz) || 1,
      on = (dx * d.nx + dz * d.nz) / l;
    if (on < 0.8 || l < 90) continue;
    const v =
      on * 2 +
      (d.main ? (d.cls <= R.AVENUE ? 0.5 : 0.3) : 0) +
      (s0 ? 0.5 * Math.max(0, 1 - Math.hypot(d.x - s0.x, d.z - s0.z) / 800) : 0) +
      hash01(d.x | 0, d.z | 0) * 0.25 +
      Math.min(0.3, l / 900);
    if (!gate || v > gate.v) gate = { ...d, v, l };
  }
  if (!gate) return false;
  // cars: a ring road, a service road behind the gate from one side entrance to the other, or only short drives with a parking court
  const mode = rng.weighted(['ring', 'back', 'drives'], A > 16 * HA ? [0.8, 1.6, 0.5] : [0.4, 1.2, 1.2]),
    q = K.insetParts(p, clamp(Math.sqrt(A) * (mode === 'ring' ? 0.14 : 0.2), 46, 105), 9000).sort(
      (a, b) => area(b.poly) - area(a.poly),
    )[0];
  if (!q || area(q.poly) < A * 0.2) return false;
  const ring = K.smooth(q.poly, 38);
  // the avenue points at the middle, turned at most 20 degrees away from the right angle of the gate
  let a = Math.atan2(c[1] - gate.z, c[0] - gate.x),
    a0 = Math.atan2(gate.nz, gate.nx),
    t = a - a0;
  t -= Math.round(t / (2 * PI)) * 2 * PI;
  a = a0 + clamp(t, -0.35, 0.35);
  const dx = Math.cos(a),
    dz = Math.sin(a),
    C = K.chords(p, gate.x + dx * 8, gate.z + dz * 8, dx, dz).find((k) => k.t0 <= 1 && k.t1 >= -1);
  if (!C || C.t1 < 190) return false;
  const len = Math.min(C.t1 * rng.f(0.56, 0.66), 430),
    H = [gate.x + dx * len, gate.z + dz * len],
    at = (s, u) => [gate.x + dx * s - dz * u, gate.z + dz * s + dx * u];
  M.push({
    ...K.path(uni ? rng.f(12, 15) : 10, 'promenade', uni ? 'ginkgo' : tree, 44),
    pts: resample([at(-1.5, 0), H], 14),
    name: uni ? ['正门银杏道', '赤门并木', '中央银杏道', '学生大道'][n.no % 4] : D.prom[0],
  });
  const inner = mode === 'ring' ? q.poly : K.insetParts(p, 14, 9000)[0]?.poly || q.poly,
    road = { ...K.lane(5.8, 1.8, 26, tree), name: uni ? '学内环路' : '病院外周路' };
  const cross = (s, w, pr) => {
    const o = K.chords(inner, ...at(s, 0), -dz, dx).find((k) => k.t0 <= 1 && k.t1 >= -1),
      over = mode === 'ring' ? 6 : 15;
    if (o && o.t1 - o.t0 > 70)
      M.push({
        ...K.path(w, 'greenway', rng.chance(0.6) ? tree : undefined, pr),
        pts: resample([at(s, o.t0 - over), at(s, o.t1 + over)], 14),
      });
  };
  cross(len, 7, 30);
  if (len > 230) cross(len * rng.f(0.44, 0.54), 5, 24);
  const link = K.spread(
      doors.filter((d) => Math.hypot(d.x - gate.x, d.z - gate.z) > 80),
      mode === 'back' ? 2 : A > 20 * HA ? 4 : 3,
      130,
    ),
    LR = polyLen(ring),
    hit = [];
  for (const d of link) {
    if (mode === 'drives') {
      const l = clamp(Math.sqrt(A) * 0.16, 45, 75);
      M.push({
        ...K.lane(6, 1.5, 28),
        pts: resample(
          [
            [d.x - d.nx * 1.5, d.z - d.nz * 1.5],
            [d.x + d.nx * l, d.z + d.nz * l],
          ],
          12,
        ),
      });
      continue;
    }
    const k = closestOnLine(ring, d.x + d.nx * 40, d.z + d.nz * 40);
    if (Math.hypot(k.x - d.x, k.z - d.z) > 190 || Math.hypot(k.x - (gate.x + dx * 50), k.z - (gate.z + dz * 50)) < 45)
      continue;
    hit.push(k.s);
    M.push({
      ...K.street(6, 2, tree, 28),
      pts: resample(
        [
          [d.x - d.nx * 1.5, d.z - d.nz * 1.5],
          [k.x, k.z],
        ],
        13,
      ),
    });
  }
  if (mode === 'ring' || (mode === 'back' && hit.length < 2)) M.push({ ...road, pts: ring });
  else if (mode === 'back') {
    const g = closestOnLine(ring, gate.x, gate.z).s,
      [u, v] = hit.sort((a, b) => a - b),
      in1 = g > u && g < v,
      s0 = in1 ? v : u,
      l = in1 ? LR - (v - u) : v - u,
      o = [];
    for (let i = 0, m = Math.ceil(l / 13); i <= m; i++) {
      const k = pointAt(ring, (s0 + (l * i) / m) % LR);
      o.push([k.x, k.z]);
    }
    M.push({ ...road, pts: o });
  }
  const T = K.dress(sb, p, M, {
    tu: uni ? 165 : 180,
    tv: uni ? 128 : 140,
    max: uni ? 27000 : 30000,
    ang: a,
    regular: rng.chance(0.6) ? 0.9 : 0.2,
    bend: rng.chance(0.5) ? 0 : 0.35,
    foot: () => K.path(rng.f(2.6, 3.6), 'greenway', rng.chance(0.3) ? tree : undefined, 10),
    dead: 0.12,
    deadMin: 12000,
  });
  lines.push(...M, ...T.lines);
  // ---- who goes where
  areas.push(
    {
      role: 'campus',
      kind: D.kind,
      poly: K.outline(p),
      yaw: r3(Math.atan2(-dx, -dz)),
      seed: Math.floor(hash01(sb.id, n.no, 3) * 1e6),
    },
    { role: 'hall', x: r1(H[0]), z: r1(H[1]), dx: r3(dx), dz: r3(dz), kind: D.kind },
  );
  const B = T.blocks.map((f) => {
      const m = centroid(f);
      return {
        c: m,
        A: area(f),
        s: (m[0] - gate.x) * dx + (m[1] - gate.z) * dz,
        u: Math.abs(-(m[0] - gate.x) * dz + (m[1] - gate.z) * dx),
        out: !inPoly(q.poly, m[0], m[1]),
        d: Math.hypot(m[0] - c[0], m[1] - c[1]),
      };
    }),
    used = new Set(),
    take = (ok, v) => {
      let m = null;
      for (const b of B)
        if (!used.has(b) && ok(b)) {
          const w = v(b);
          if (!m || w < m.w) m = { w, b };
        }
      if (m) used.add(m.b);
      return m?.b;
    },
    put = (b, use) => b && areas.push({ use, x: r1(b.c[0]), z: r1(b.c[1]) }),
    role = (b, r) => b && areas.push({ role: r, x: r1(b.c[0]), z: r1(b.c[1]) });
  used.add(B.slice().sort((x, y) => Math.abs(x.s - len - 40) + x.u - Math.abs(y.s - len - 40) - y.u)[0]);
  if (!uni) {
    put(
      take(
        (b) => b.A > 7000,
        (b) => b.s + b.u * 0.4,
      ),
      'hospital',
    );
    put(
      take(
        (b) => b.A > 7000,
        (b) => b.s + b.u,
      ),
      'hospital',
    );
    role(
      take(
        (b) => b.A > 3500,
        (b) => -b.d,
      ),
      'dorm',
    );
    role(
      take(
        (b) => b.A > 1500 && b.A < 14000,
        (b) => b.d,
      ),
      'park',
    );
    return true;
  }
  put(
    take(
      (b) => b.A > 5500 && !b.out,
      (b) => b.u + Math.abs(b.s - len * 0.6),
    ),
    'quad',
  );
  if (A > 14 * HA)
    put(
      take(
        (b) => b.A > 5500 && !b.out,
        (b) => b.u + Math.abs(b.s - len * 0.3),
      ),
      'quad',
    );
  put(
    take(
      (b) => b.A > 3000 && !b.out,
      (b) => b.d,
    ),
    'library',
  );
  if (A > 11 * HA)
    put(
      take(
        (b) => b.A > 8000,
        (b) => -b.d - Math.min(b.A, 20000) / 100,
      ),
      'sports',
    );
  role(
    take(
      (b) => b.A > 1800 && b.A < 16000 && !b.out,
      (b) => Math.abs(b.d - 120) + hash01(b.c[0] | 0, 7) * 60,
    ),
    'park',
  );
  for (let k = 0; k < Math.max(1, Math.round(A / (9 * HA))); k++)
    role(
      take(
        (b) => b.A > 3000 && b.out && b.s > len * 0.7,
        (b) => -b.s * 0.4 + b.u * 0.1 + hash01(b.c[0] | 0, 5) * 40,
      ),
      'dorm',
    );
  return true;
}

// ---------------------------------------------------------------- sites along streets
const SITE = {
  science: { tu: 245, tv: 180, w: 7, sw: 3.5, foot: [190, 150], max: 40000 },
  uni: { tu: 210, tv: 165, w: 6.5, sw: 3, foot: [150, 120], max: 26000 },
  museum: { tu: 205, tv: 160, w: 6, sw: 2.5, foot: [130, 105], max: 21000 },
  sports: { tu: 230, tv: 180, w: 6.5, sw: 3, foot: [160, 130], max: 30000 },
  medical: { tu: 190, tv: 145, w: 6.2, sw: 2.5, foot: [130, 105], max: 21000 },
  civic: { tu: 190, tv: 150, w: 7, sw: 4, foot: [120, 100], max: 20000 },
};
function sites(sb, n, lines, areas) {
  const { rng } = sb,
    { p, A, tree, D, st } = n,
    k = { ...SITE[D.kind] },
    M = [],
    c = centroid(p),
    reg = D.kind === 'civic' ? 1 : D.kind === 'science' ? 0.8 : 0.45;
  {
    const f = rng.f(0.84, 1.36),
      g = rng.f(0.86, 1.22);
    k.tu *= f;
    k.tv *= g;
    k.foot = [k.foot[0] * f, k.foot[1] * g];
    k.max *= f * g;
  } // no two neighbourhoods have the same size of sites
  // the creek of the science park runs under trees through the middle
  if ((D.kind === 'science' || D.kind === 'museum') && A > 12 * HA && inPoly(p, ...c)) {
    const g = sb.grad(c[0], c[1], 60),
      a = Math.hypot(...g) > 0.012 ? Math.atan2(g[1], g[0]) : K.longAxis(p),
      l = K.through(p, [c[0] + rng.f(-30, 30), c[1] + rng.f(-30, 30)], a, {
        over: 1.5,
        bend: rng.f(24, 44) * (rng.chance(0.5) ? 1 : -1),
      });
    if (l && l.every((q, i) => !i || i === l.length - 1 || inPoly(p, q[0], q[1])))
      M.push({
        ...K.path(D.kind === 'science' ? 5 : 4, 'greenway', 'sakura', 38),
        pts: l,
        name: n.no < 1 ? (D.kind === 'science' ? '澄原细流绿道' : '艺大小径') : undefined,
      });
  }
  const pieces = M.length ? K.cutPoly(p, M[0].pts).parts : [p];
  for (const q of pieces)
    for (const l of K.subdivide(
      sb,
      { tu: k.tu, tv: k.tv, ang: sb.ang, regular: reg, jitter: 0.16, bend: reg > 0.7 ? 0 : 0.4, cls: () => R.STREET },
      q,
    ).lines)
      M.push({ ...K.street(k.w, k.sw, l.a > 11 * HA ? tree : rng.chance(0.6) ? tree : undefined), pts: l.pts });
  const T = K.dress(sb, p, M, {
    tu: k.foot[0],
    tv: k.foot[1],
    max: k.max,
    regular: reg,
    bend: reg > 0.7 ? 0 : 0.4,
    foot: () =>
      D.kind === 'sports' && rng.chance(0.4)
        ? K.path(8, 'promenade', tree, 14)
        : K.path(rng.f(2.8, 4), 'greenway', rng.chance(0.4) ? tree : undefined, 10),
    dead: D.kind === 'science' ? 0.4 : 0.26,
    deadMin: 12000,
    court: () => K.lane(6, 1.5, 16),
  });
  lines.push(...M, ...T.lines);
  const s = st.find((q) => Math.hypot(q.x - c[0], q.z - c[1]) < 700) || { x: c[0], z: c[1] };
  areas.push({
    role: 'campus',
    kind: D.kind,
    poly: K.outline(p),
    yaw: r3(-sb.ang),
    seed: Math.floor(hash01(sb.id, n.no, 3) * 1e6),
  });
  const B = T.blocks.map((f) => {
      const m = centroid(f);
      return { c: m, A: area(f), d: Math.hypot(m[0] - s.x, m[1] - s.z) };
    }),
    used = new Set(),
    take = (ok, v) => {
      let m = null;
      for (const b of B)
        if (!used.has(b) && ok(b)) {
          const w = v(b);
          if (!m || w < m.w) m = { w, b };
        }
      if (m) used.add(m.b);
      return m?.b;
    },
    put = (b, use) => b && areas.push({ use, x: r1(b.c[0]), z: r1(b.c[1]) }),
    role = (b, r) => b && areas.push({ role: r, x: r1(b.c[0]), z: r1(b.c[1]) });
  if (D.kind === 'sports') {
    for (let i = 0; i < Math.max(1, Math.round(B.length / 3.5)); i++)
      put(
        take(
          (b) => b.A > 5500,
          (b) => -Math.min(b.A, 16000) + b.d * 8,
        ),
        'sports',
      );
    put(
      take(
        (b) => b.A > 4000,
        (b) => b.d,
      ),
      'hall',
    );
    role(
      take(
        (b) => b.A > 2000 && b.A < 13000,
        (b) => b.d,
      ),
      'cars',
    );
  } else if (D.kind === 'medical') {
    if (n.no % 2 === 0)
      put(
        take(
          (b) => b.A > 7000,
          (b) => b.d,
        ),
        'hospital',
      );
    role(
      take(
        (b) => b.A > 3000,
        (b) => -b.d,
      ),
      'dorm',
    );
    if (n.no % 3 === 1)
      put(
        take(
          (b) => b.A > 2000,
          (b) => b.d,
        ),
        'library',
      );
  } else if (D.kind === 'civic') {
    role(
      take(
        (b) => b.A > 3000 && b.A < 17000,
        (b) => b.d,
      ),
      'square',
    );
    const u = ['hall', 'library', 'fire', 'police'];
    put(
      take(
        (b) => b.A > 3500,
        (b) => b.d,
      ),
      u[n.no % 4],
    );
  } else if (D.kind === 'museum') {
    role(
      take(
        (b) => b.A > 2000 && b.A < 12000,
        (b) => b.d + b.A / 90,
      ),
      'park',
    );
    if (n.no % 2)
      put(
        take(
          (b) => b.A > 3500,
          (b) => b.d,
        ),
        ['library', 'hall'][(n.no >> 1) % 2],
      );
  } else {
    if (n.no % 2 === 0)
      put(
        take(
          (b) => b.A > 9000,
          (b) => b.d,
        ),
        'quad',
      );
    role(
      take(
        (b) => b.A > 1500 && b.A < 14000,
        (b) => b.A / 100 + b.d * 0.2,
      ),
      'park',
    );
  }
}
const r1 = (v) => Math.round(v * 10) / 10,
  r3 = (v) => Math.round(v * 1000) / 1000;

// ---------------------------------------------------------------- lots: one idea per block
const IDEAS = {
  // weights: quad, comb, hall, pavilions, tower, rows
  uni: [3, 1.6, 0.5, 1, 0.7, 1.4],
  science: [1.1, 1.5, 2, 0.6, 1.2, 1.4],
  museum: [0.7, 0.3, 1.8, 2.2, 0.2, 1],
  sports: [0, 0.2, 2.2, 2, 0.3, 0.6],
  medical: [1.2, 1.8, 0.9, 0.5, 1.6, 1.2],
  civic: [1.2, 0.5, 2.8, 0.2, 1.8, 1.2],
};
export function layoutBlock(b, kit, { fill, dims }) {
  if (b.mode > 1 || (b.mode === 1 && !OWN.includes(b.zone))) return false;
  const { rng } = b,
    c = centroid(b.poly),
    has = (a) => a.poly && inPoly(a.poly, c[0], c[1]),
    E =
      b.areas.find((a) => a.role === 'campus' && has(a)) ||
      (b.mode === 1 ? { kind: (DIST[b.dist] || base(b)).kind, yaw: (-b.ang * PI) / 180, seed: b.k } : null);
  /* blocks on steep land get no areas */ if (!E) {
    const T = b.areas.find((a) => a.role === 'town' && has(a));
    if (T && OWN.includes(b.zone)) {
      b.zone = T.zone;
      b.kind = 1;
    }
    return false;
  }
  if (b.zone === 'COMMERCIAL' || b.zone === 'CBD' || b.zone === 'MIXED' || b.area < 900 || b.thick < 13) return false;
  if (!OWN.includes(b.zone)) b.zone = E.kind === 'uni' || E.kind === 'science' ? 'TECH' : 'CIVIC';
  const zone = b.zone,
    pt = (r) => b.areas.find((a) => a.role === r && b.inside(a.x, a.z)),
    lot = { zone, tab: zone, maxFront: 5, maxDrop: 10 },
    S = b.sides.filter((s) => s.open && s.L > 10).sort((p, q) => q.weight - p.weight),
    green = E.kind !== 'civic' || zone === 'TECH' || hash01(E.seed, Math.round(c[0]), Math.round(c[1])) < 0.62;
  b.kind = green ? 4 : 0;
  if (!S.length) return false;
  if (!b.use && !b.lots.length && b.G && b.area < 17000 && pt('park')) {
    b.use = 1;
    b.kind = 7;
    return true;
  }
  if (b.use === 2) {
    b.special('carpark', USES.carpark.r, { w: 36, d2: 30, on: 'calm' });
    if (b.area - b.covered() > 3500) b.special('hall', USES.hall.r, { w: 44, d2: 36, zone: 'CIVIC' });
    return true;
  } // sports ground
  // the main hall closes the avenue
  const H = b.areas.find((a) => a.role === 'hall' && b.inside(a.x + a.dx * 16, a.z + a.dz * 16));
  if (H) {
    const yaw = Math.atan2(-H.dx, -H.dz);
    b.kind = 4;
    for (const [w, d] of [
      [96, 58],
      [80, 50],
      [66, 44],
      [54, 36],
      [44, 30],
    ]) {
      const e = 9 + d / 2,
        q = { x: H.x + H.dx * e, z: H.z + H.dz * e, yaw, w, d };
      if (
        b.put(q, { ...(b.frontage(q, 10) || { flags: BFLAG.INNER }), ...lot, fixed: 1, fl: H.kind === 'uni' ? 5 : 8 })
      )
        break;
    }
  }
  if (pt('dorm')) {
    b.zone = 'DANCHI';
    const f = 4 + rng.i(0, 2);
    b.slabs({
      yaw: south(along(b)),
      height: f * 2.8,
      body: 11,
      w: [44, 56, 84],
      d: [24, 34],
      spacing: 1.6,
      on: () => ({ zone: 'DANCHI', tab: 'DANCHI', fl: f, fixed: 1, maxFront: 6, maxDrop: 10 }),
    });
    if (b.lots.length) {
      cars(b, 1);
      if (b.mode) K.keepUrban(b);
      return true;
    }
    b.zone = zone;
  }
  if (pt('cars')) {
    b.kind = 1;
    b.infill(
      { next: () => ({ w: 38, d: 33, zone, tab: zone }), min: { w: 14, d: 15 } },
      {
        min: 18,
        max: 160,
        count: 5,
        empty: 0.04,
        lane: 4,
        on: () => ({ use: 'carpark', zone, tab: zone, fixed: 1, flags: BFLAG.INNER }),
      },
    );
    return true;
  }
  if (pt('square')) {
    b.kind = 0;
    for (let i = 0; i < 2; i++) {
      const v = b.voids(26, 100, 1)[0];
      if (!v) break;
      const q = {
        x: v.x,
        z: v.z,
        yaw: v.w >= v.d ? v.yaw : v.yaw + PI / 2,
        w: Math.min(110, Math.max(v.w, v.d) - 7),
        d: Math.min(90, Math.min(v.w, v.d) - 7),
      };
      if (q.w >= 40 && q.d >= 35)
        b.put(q, { ...(b.frontage(q, 8) || { flags: BFLAG.INNER }), use: 'quad', zone, maxFront: 5, maxDrop: 10 });
      break;
    }
    return true;
  }
  let W = IDEAS[E.kind].slice();
  if (b.thick < 88) W[0] = 0;
  if (b.thick < 62) W[1] = 0;
  if (b.area < 6000) {
    W[2] = 0;
    W[4] *= 0.5;
  }
  if (b.area > 24000) W[2] *= 0.4;
  if (H || b.lots.length) W = [0, 1, 0, 1, 0, 2];
  const idea = rng.weighted(['quad', 'comb', 'hall', 'pav', 'tower', 'rows'], W);
  const row = (s, o = {}) => {
    const D = dims(zone, b.int, s.cls, rng, b.thick * 1.7),
      dm = clamp(b.thick * 0.42, 26, 44);
    return b.row(
      s,
      (k, r) => {
        const q = D.next(k, r);
        return { ...q, w: clamp(q.w, 36, 92), d: Math.min(q.d, dm) };
      },
      { w: 34, d: 26 },
      { dmax: dm, half: false, gap: [6, 15], inset: 5, on: () => ({ ...lot, fixed: 1 }), ...o },
    );
  };
  if (idea === 'quad') {
    const dp = rng.f(28, 33);
    b.ring(
      { next: (k, r) => ({ w: r.f(44, 84), zone, tab: zone }), min: { w: 34, d: 26 } },
      { depth: dp, gap: [5, 13], inset: 3, on: () => ({ ...lot, fixed: 1, fl: rng.i(3, 6) }) },
    );
    court(b, zone);
  } else if (idea === 'comb') {
    const fl = rng.i(3, 7);
    b.slabs({
      yaw: along(b),
      height: fl * 3.9,
      body: 17,
      w: [38, rng.f(52, 86), 108],
      d: [29, 40],
      gap: [8, 16],
      spacing: 0.85,
      on: (i) => ({ ...lot, fixed: 1, fl: fl - (i % 2) }),
    });
  } else if (idea === 'hall') {
    const big = E.kind === 'science' ? [130, 108] : E.kind === 'sports' ? [120, 100] : [96, 74];
    b.whole({ w: [48, big[0]], d: [38, big[1]], share: 0.12, ...lot, fixed: 1 });
    if (b.area > 9000) for (const s of S.slice(0, 2)) row(s, { skip: 0.45 });
  } else if (idea === 'pav') {
    for (const s of S.slice(0, 3)) row(s, { skip: 0.55, gap: [10, 24] });
  } else if (idea === 'tower') {
    b.estate({
      n: b.area > 17000 ? 2 : 1,
      next: (k, r) => ({ w: r.f(44, 60), d: r.f(36, 48) }),
      on: () => ({ ...lot, fl: rng.i(9, 14), fixed: 1 }),
    });
    for (const s of S.slice(0, 2)) row(s, { skip: 0.3 });
  }
  if (idea === 'rows' || !b.lots.length) for (const s of S) row(s, { skip: 0.2 });
  if (b.covered() < b.area * (idea === 'pav' ? 0.2 : 0.34)) {
    court(b, zone);
    if (b.covered() < b.area * 0.34) for (const s of S) row(s, { skip: idea === 'pav' ? 0.5 : 0.2 });
  }
  cars(b, b.area > 15000 ? 2 : b.area > 6000 ? 1 : 0);
  if (!b.lots.length) return false;
  if (b.mode === 1) {
    K.keepUrban(b);
    return b.lots.length > 0;
  }
  // what is left in the middle of a large site: one more pavilion or a lawn
  if (b.area - b.covered() > 5200 && idea !== 'pav' && idea !== 'quad' && b.thick > 60) {
    if (rng.chance(0.4)) court(b, zone);
    else
      b.infill(
        { next: (k, r) => ({ w: r.f(40, 70), d: r.f(30, 46), zone, tab: zone }), min: { w: 34, d: 28 } },
        { min: 32, max: 74, count: 1, empty: 0.25, on: () => ({ ...lot, flags: BFLAG.INNER }) },
      );
  }
  void fill;
  return true;
}
/** A lawn or square with trees and benches in the middle. */
function court(b, zone) {
  const v = b.voids(36, 130, 1)[0];
  if (!v) return;
  const t = v.w >= v.d,
    q = {
      x: v.x,
      z: v.z,
      yaw: t ? v.yaw : v.yaw + PI / 2,
      w: Math.min(118, (t ? v.w : v.d) - 5),
      d: Math.min(96, (t ? v.d : v.w) - 5),
    };
  if (q.w >= 40 && q.d >= 35) b.put(q, { flags: BFLAG.INNER, use: 'quad', zone, maxFront: 6, maxDrop: 10 });
}
const cars = (b, n) => {
  for (let i = 0; i < n; i++) if (!b.special('carpark', USES.carpark.r, { w: 38, d2: 32, on: 'calm' })) return;
};
/** Direction of the longest side of a block: wings stand along it. */
const along = (b) => {
  const s = b.sides.reduce((p, q) => (q.L > p.L ? q : p)),
    p = b.at(s, 0),
    q = b.at(s, s.L);
  return -Math.atan2(q[1] - p[1], q[0] - p[0]);
};
const south = (y) => {
  const t = y - Math.round(y / (PI / 2)) * (PI / 2);
  return clamp(t, -0.4, 0.4);
};
void dist2;
