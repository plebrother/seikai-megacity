// Planned centres: Marunouchi, Otemachi, Kasumigaseki, Nishi-Shinjuku, Canary Wharf. Large blocks, wide sidewalks with trees, one promenade with shops, passages between the towers, service lanes behind them.
// Built in this order: streams, streets drawn by hand (ROUTES), cells between local main streets, blocks, and what cuts single blocks. The cutting tools are in gen/lib/street-grid_cbd-cuts.mjs.
import {
  axis,
  banks,
  cells,
  centre,
  cornerOf,
  edges,
  forecourt,
  grid,
  lay,
  middle,
  nearest,
  quarter,
  route,
  spine,
  split,
  stations,
  S,
  tidy,
  towers,
  across,
} from '../lib/street-grid_cbd-cuts.mjs';
import { area } from '../../core/geo.js';
const T = (tree) => ({ x: { tree } });
/** tu, tv: length and depth of the blocks (street centre to street centre), cell: land between local main streets (m2), dir: strips along (0) or across (1) the axis, through / drop: cross streets that run straight on / are left out,
 *  pass / lane / half: share of the blocks with a passage across, a service lane along the middle, small old lots, main / side: local main street and ordinary street. */
const BASE = {
  tu: 146,
  tv: 102,
  cell: 26e4,
  dir: null,
  through: 0.7,
  drop: 0.1,
  pass: 0.2,
  lane: 0.14,
  main: () => S.street(9, 4, T('zelkova')),
  long: (k) => (k % 2 ? S.street(7.5, 3.5, T('ginkgo')) : S.street(6.5, 3)),
  cross: (j) => (j % 3 === 2 ? S.lane(5.4, 0, { sw: 2 }) : S.street(6.5, 3)),
};
const KIND = {
  1: { tu: 148, tv: 104, names: ['丸台二条通', '本社街', '银杏小路', '工房通', '行幸小路', '金融横丁'] },
  2: {
    tu: 158,
    tv: 112,
    cell: 34e4,
    through: 0.72,
    drop: 0.12,
    pass: 0.32,
    lane: 0.06,
    main: () => S.street(9, 4.5, T('camphor')),
    long: () => S.street(8, 4, T('zelkova')),
    names: ['汐见并木通', '帆影通', '灯台通', '新桥坂', '海风步道'],
  },
  4: {
    tu: 178,
    tv: 138,
    cell: 38e4,
    through: 0.7,
    drop: 0.14,
    pass: 0.08,
    lane: 0.05,
    main: () => S.street(10, 4.5, T('ginkgo')),
    long: () => S.street(9, 4, T('ginkgo')),
    cross: () => S.street(8, 3.5),
    names: ['外务坂', '财务通', '法曹通', '公厅二条', '潮见坂', '警视通'],
  },
  16: {
    tu: 196,
    tv: 120,
    cell: 46e4,
    through: 0.92,
    drop: 0.05,
    pass: 0.3,
    lane: 0,
    main: () => S.street(10.5, 5, T('ginkgo')),
    long: () => S.street(9.5, 4.5, T('zelkova')),
    cross: () => S.street(8, 4, T('zelkova')),
    names: ['中央通', '都厅通', '副都心四号街路', '副都心九号街路', '公园通', '议事堂北通'],
  },
  73: {
    tu: 186,
    tv: 142,
    cell: 30e4,
    through: 0.45,
    drop: 0.16,
    pass: 0.5,
    lane: 0,
    green: 1,
    main: () => S.street(7, 3.5, T('zelkova')),
    long: () => S.street(6.5, 3, T('sakura')),
    cross: () => S.lane(5.5, 0, { sw: 2 }),
    names: ['川见樱通', '塔苑中央通', '芦苇通', '澄川堤通', '水鸟小径'],
  },
  76: {
    tu: 184,
    tv: 138,
    cell: 34e4,
    through: 0.82,
    drop: 0.1,
    pass: 0.26,
    lane: 0,
    green: 1,
    main: () => S.street(9.5, 4.5, T('zelkova')),
    long: () => S.street(8, 4, T('ginkgo')),
    cross: () => S.street(7, 3.5),
    names: ['新都心大通', '竞技场通', '合同厅舍前通', '榉广场通', '北辰通'],
  },
};
/** Quarters of another zone at the edge of these districts keep the size of blocks they had before the offices came. */
const EDGE = {
  RES_MID: { tu: 104, tv: 60 },
  MIXED: { tu: 112, tv: 66 },
  COMMERCIAL: { tu: 108, tv: 64 },
  RES_LOW: { tu: 90, tv: 52 },
};
const OLD = {
  cell: 14e4,
  through: 0.42,
  drop: 0.14,
  pass: 0.05,
  lane: 0.12,
  main: () => S.street(7, 3, T('ginkgo')),
  long: (k) => (k % 2 ? S.street(6, 2.5) : S.lane(5.4)),
  cross: (j) => S.lane(j % 3 ? 4.8 : 5.4, j),
};
/** Streets everybody knows, drawn by hand: [district, points, line]. */
const ROUTES = [
  [
    1,
    [
      [-1205, 3150],
      [-1205, 3800],
      [-1172, 4350],
      [-1150, 5000],
      [-1098, 5560],
      [-1030, 5900],
      [-985, 6350],
    ],
    S.street(6.5, 5, { name: '丸台仲通', x: { tree: 'zelkova' } }),
  ],
  [
    2,
    [
      [-420, 7730],
      [-530, 8088],
      [-733, 8561],
      [-823, 9040],
      [-900, 9340],
    ],
    S.walk(14, 'mall', { name: '汐见坂步廊', x: { tree: 'zelkova' } }),
  ],
  [
    4,
    [
      [-4420, 5230],
      [-3860, 5270],
      [-3180, 5330],
    ],
    S.street(11, 6, { name: '官厅大道', x: { tree: 'ginkgo' } }),
  ],
  [
    16,
    [
      [-11060, -960],
      [-11380, -880],
      [-11740, -790],
    ],
    S.street(11, 6.5, { name: '议事堂通', x: { tree: 'ginkgo' } }),
  ],
  [
    76,
    [
      [4745, -12420],
      [4735, -11900],
      [4715, -11350],
    ],
    S.walk(20, 'mall', { name: '榉大道', x: { tree: 'zelkova' } }),
  ],
  [
    76,
    [
      [3440, -12130],
      [4390, -12190],
    ],
    S.walk(16, 'mall', { name: '市民大道', x: { tree: 'ginkgo' } }),
  ],
];

export function generate(sb) {
  const { rng } = sb,
    lines = [],
    areas = [],
    out = { lines, areas, minDead: 34, noEdge: true, endSnap: 5 };
  if (sb.area < 5000) return out;
  const own = KIND[sb.d?.id] || {},
    edge = EDGE[sb.zone],
    k = { ...BASE, ...own, ...(edge ? { ...OLD, ...edge } : {}) },
    names = own.names || [],
    big = 1 + rng.f(-0.08, 0.08);
  const side = quarter(sb);
  let nm = sb.id;
  const name = (s) => (rng.chance(0.6) && names.length ? { ...s, name: side + names[nm++ % names.length] } : s);
  let P = banks(sb, lines, S.street(8, 3));
  const st = stations(sb, 170),
    s0 = st[0];
  for (const [d, pts, line] of ROUTES) {
    if (d !== sb.d?.id) continue;
    const r = route(sb, pts);
    if (r) P = spine(sb, P, { ...r, tol: 40, spec: line }, lines).pieces;
  }
  P = cells(sb, P, k.cell, sb.ang, () => name(k.main()), lines);
  let B = [];
  for (const p of P) {
    const A = area(p);
    if (A < k.tu * k.tv * 0.6) {
      B.push(p);
      continue;
    }
    const a = axis(p, sb.ang),
      old = !edge && A < 14e4 && rng.chance(k.lane * 0.8) ? { ...OLD, tu: 116, tv: 70 } : k; // now and then a quarter of the old small offices survived
    B.push(
      ...grid(
        sb,
        p,
        lay(p, a, old.tu, old.tv, k.dir),
        {
          ...old,
          tu: old.tu * big,
          tv: old.tv * big,
          shift: [18, 32],
          long: (i, n) => (n > 3 && i === n >> 1 ? name(k.main()) : old.long(i)),
        },
        lines,
      ),
    );
  }
  // the open place in front of a station: the nearest block of a fitting size
  if (s0 && sb.zone !== 'RES_MID') {
    const q = nearest(B, s0.x, s0.z, (p) => {
      const A = area(p);
      return A > 1800 && A < (s0.rank > 1 ? 17000 : 12000) ? undefined : false;
    });
    if (q && q.d < (s0.rank > 1 ? 230 : 130) && (s0.rank > 1 || rng.chance(0.5))) {
      areas.push({ kind: 'station', x: q.c[0], z: q.c[1], sx: s0.x, sz: s0.z });
      B = B.filter((p) => p !== q.p);
    }
  }
  for (const p of B) single(sb, p, k, lines);
  const L = [];
  edges(sb, S.street(6.5, 3), L);
  out.lines = [...L, ...tidy(sb, lines)];
  return out;
}
/** What cuts one block: a passage between two towers, a garden walk, a service lane with small houses. */
function single(sb, p, k, lines) {
  const { rng } = sb,
    A = area(p),
    m = middle(sb, p);
  if (!m || m.depth < 40 || m.len < 70) return;
  const u = rng.next(),
    side = m.ang + Math.PI / 2;
  if (u < k.pass && m.len > 92) {
    const t = rng.f(-0.12, 0.12) * m.len,
      l = across(
        sb,
        p,
        m.c[0] + Math.cos(m.ang) * t,
        m.c[1] + Math.sin(m.ang) * t,
        side + (k.green ? rng.f(-0.16, 0.16) : 0),
        0,
      );
    if (!l) return;
    const parts = split(p, l.A, l.B);
    if (parts.some((q) => q.length < 3 || area(q) < 2300)) return;
    if (k.green) {
      const nx = Math.cos(m.ang) * rng.f(6, 13) * rng.sign(),
        nz = Math.sin(m.ang) * (nx / (Math.cos(m.ang) || 1)),
        at = (f, h) => [l.A[0] + (l.B[0] - l.A[0]) * f + nx * h, l.A[1] + (l.B[1] - l.A[1]) * f + nz * h];
      lines.push(
        S.walk(rng.f(4, 6), 'greenway', {
          pts: [l.A, at(0.25, 0.7), at(0.5, 1), at(0.75, 0.7), l.B],
          x: { tree: rng.pick(['sakura', 'zelkova']) },
        }),
      );
    } else lines.push(S.walk(rng.f(4.5, 8), '', { pts: [l.A, l.B], x: { tree: 'zelkova' } }));
    if (A > 26000 && m.depth > 110) {
      const q = parts.sort((a, b) => area(b) - area(a))[0],
        c = centre(q),
        w = across(sb, q, c[0], c[1], m.ang, 0);
      if (w) lines.push(S.walk(5, '', { pts: [w.A, w.B] }));
    }
  } else if (u < k.pass + k.lane && m.depth > 56)
    lines.push(S.lane(4.8, rng.i(0, 1), { pts: rng.chance(0.5) ? [m.A, m.B] : [m.B, m.A], sw: 0 }));
}

const inPiece = (b, a) => b.inside(a.x, a.z);
export function layoutBlock(b, kit, { fill }) {
  if (b.mode !== 0 || b.use) return false;
  const { rng, area: A, thick, zone } = b,
    sides = b.sides.filter((s) => s.open && s.L > 8).sort((p, q) => q.weight - p.weight);
  if (!sides.length) return false;
  const pl = b.areas.find((a) => a.kind === 'station' && inPiece(b, a));
  if (pl) return station(b, pl, sides, fill);
  if (zone === 'CIVIC') return civic(b, sides);
  if (zone !== 'CBD' || A < 2000 || thick < 25) return false;
  b.kind = 0;
  const q = rng.next(),
    wide = A > 5200;
  if (q < 0.42 + 0.2 * b.int && wide) {
    // one project on the whole block: towers behind the street line, open ground at the best corner
    const st = b.strip(sides[0], sides[0].L * 0.3, sides[0].L * 0.7, 300),
      deep = st ? st.free : thick,
      c = rng.chance(0.62) ? cornerOf(b, rng.f(18, 28)) : null;
    if (c) forecourt(b, c.side, rng.f(16, 26), c.a, c.e);
    const n = A > 15000 ? 3 : A > 8200 ? 2 : 1;
    if (
      towers(b, {
        n,
        rows: deep > 98 ? 2 : 1,
        inset: rng.f(3, 7),
        gap: rng.f(6, 12),
        back: rng.f(2, 5),
        wmin: 30,
        dmin: 28,
        on: () => ({ tower: 1 }),
      })
    ) {
      for (let i = 0; i < 3 && b.covered() < A * 0.5; i++)
        if (!b.whole({ w: [18, 64], d: [16, 56], zone: 'CBD', tab: 'CBD', fixed: 1 })) break;
      return true;
    }
  }
  if (q < 0.86 && A > 3000) {
    const two = thick > 46;
    if (
      towers(b, {
        n: Math.max(2, Math.round(sides[0].L / rng.f(38, 58))),
        rows: two ? 2 : 1,
        inset: rng.f(0.8, 3),
        gap: rng.f(1.2, 5),
        back: 1.5,
        wmin: 22,
        dmin: 20,
        dmax: 60,
        vary: 0.24,
      })
    ) {
      if (A - b.covered() > A * 0.4) fill(b);
      return true;
    }
  }
  return false; // small old offices and shops
}
/** Ministries: one large house behind a forecourt, annexes at the back, trees between them. */
function civic(b, sides) {
  const { rng, area: A, thick } = b;
  if (A < 3600 || thick < 32) return false;
  b.kind = rng.chance(0.5) ? 4 : 0;
  const s = sides[0],
    deep = Math.min(thick * 0.3, rng.f(12, 26));
  forecourt(b, s, deep, 0, s.L);
  const big = b.whole({ w: [44, 128], d: [34, 104], zone: 'CIVIC', tab: 'CIVIC', fixed: 1 });
  if (!big) {
    b.obs.pop();
    return false;
  }
  if (A - b.covered() > 3200) b.whole({ w: [26, 60], d: [24, 50], zone: 'CIVIC', tab: 'CIVIC', fixed: 1 });
  if (A - b.covered() > 7000)
    for (let i = 0; i < 2; i++)
      b.whole({ w: [26, 70], d: [24, 56], zone: rng.chance(0.3) ? 'CBD' : 'CIVIC', tab: 'CIVIC', fixed: 1 });
  return true;
}
/** Station square: open ground towards the station, on large blocks a row of houses at the back of it. */
function station(b, a, sides, fill) {
  b.kind = 0;
  const { area: A } = b,
    near = sides
      .map((s) => {
        const p = b.at(s, s.L / 2);
        return { s, d: Math.hypot(p[0] - a.sx, p[1] - a.sz) };
      })
      .sort((p, q) => p.d - q.d)[0].s;
  if (A < 3400) return true;
  const st = b.strip(near, near.L * 0.2, near.L * 0.8, 300),
    free = st ? st.free : 0;
  if (free < 48) return true;
  const d = Math.min(free - 22, free * 0.62);
  forecourt(b, near, d);
  fill(b);
  return true;
}
