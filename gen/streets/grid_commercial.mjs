// Shopping centres: Ginza, Akihabara, Kabukicho, Ikebukuro, sub-centres with arcades. A street leads from the station into the quarter, cells between local main streets each get a character of their own:
// long shop blocks, small blocks with alleys, a pedestrian street, a roofed arcade, a food market, bar alleys, a square. Avenue, shopping street, back street and alley can be told apart by width, sidewalks and trees.
import {
  across,
  axis,
  banks,
  cells,
  centre,
  edges,
  forecourt,
  grid,
  lay,
  middle,
  nearest,
  quarter,
  route,
  S,
  spine,
  split,
  stations,
  tidy,
} from '../lib/street-grid_cbd-cuts.mjs';
import { area } from '../../core/geo.js';
const T = (tree) => ({ x: { tree } }),
  PI = Math.PI;
/** tu, tv: block length and depth (street centre to street centre), cell: land of one character (m2), dir: strips along (0) or across (1) the axis of the district, mix: characters of the cells with weights,
 *  st: kind of the street that starts at the station, radial: it runs straight to the far side instead of along the grid. */
const KIND = {
  3: {
    tu: 124,
    tv: 55,
    cell: 9e4,
    dir: 1,
    through: 0.8,
    drop: 0.05,
    tree: 'ginkgo',
    mix: { rows: 5, mall: 2, bars: 2 },
    st: 'mall',
    names: [
      '银汐并木通',
      '银汐铃兰通',
      '御幸通',
      '花椿通',
      '银汐六丁目通',
      '海猫横丁',
      '交询通',
      '瓦斯灯通',
      '银汐西五番街',
    ],
  },
  6: {
    tu: 88,
    tv: 56,
    cell: 6.5e4,
    dir: null,
    through: 0.52,
    drop: 0.16,
    tree: 'zelkova',
    mix: { small: 5, bars: 2, mall: 2, market: 1 },
    st: 'street',
    square: 1,
    names: ['电气中央通', '真空管横丁', '模型通', '收音机会馆通', '游戏中心通', '神田川口通', '零件市场小路'],
  },
  17: {
    tu: 88,
    tv: 56,
    cell: 6e4,
    dir: null,
    through: 0.52,
    drop: 0.12,
    tree: 'zelkova',
    mix: { small: 3, mall: 3, bars: 4 },
    st: 'mall',
    square: 1,
    names: ['歌门一番街', '樱花通', '霓虹中央通', '花道通', '黄金横丁', '剧场通', '回忆横丁', '不夜门大路'],
  },
  23: {
    tu: 108,
    tv: 62,
    cell: 13e4,
    dir: null,
    through: 0.5,
    drop: 0.14,
    tree: 'zelkova',
    mix: { rows: 4, small: 3, market: 1, arcade: 1, mall: 1 },
    st: 'street',
    names: ['鹤崎南口通', '宿场通', '鹤见坂通', '旧东海道', '品川横丁', '船宿通', '御殿下通', '港南一番街'],
  },
  25: {
    tu: 110,
    tv: 62,
    cell: 8.5e4,
    dir: null,
    through: 0.5,
    drop: 0.13,
    tree: 'zelkova',
    mix: { rows: 3, small: 3, mall: 2, arcade: 1, bars: 2 },
    st: 'mall',
    radial: 1,
    square: 1,
    names: ['北苑阳光通', '学生街', '罗曼史通', '北口一番街', '文艺座通', '古本屋通', '立教前通', '西口五差路通'],
  },
  41: {
    tu: 110,
    tv: 62,
    cell: 10e4,
    dir: null,
    through: 0.48,
    drop: 0.14,
    tree: 'sakura',
    mix: { rows: 4, arcade: 3, market: 2, small: 2 },
    st: 'arcade',
    square: 1,
    names: ['千川银座', '单轨通', '千川本町通', '七夕通', '荣町商店街', '川岸市场通', '钟塔通'],
  },
};
const BASE = {
  tu: 100,
  tv: 58,
  cell: 9e4,
  dir: null,
  through: 0.5,
  drop: 0.13,
  tree: 'zelkova',
  mix: { rows: 4, small: 3, mall: 2, arcade: 1, bars: 1, market: 1 },
  st: 'mall',
  square: 1,
  names: ['本町通', '站前通', '中央商店街', '荣町通', '新道通'],
};
const HOME = {
  RES_MID: { tu: 106, tv: 60, mix: { homes: 1 } },
  RES_LOW: { tu: 96, tv: 54, mix: { homes: 1 } },
  RES_HIGH: { tu: 120, tv: 80, mix: { homes: 1 } },
};
const ROUTES = [
  // streets everybody knows, drawn by hand
  [
    17,
    [
      [-10980, -1290],
      [-10700, -1330],
      [-10330, -1400],
    ],
    S.walk(11, 'mall', { name: '歌门一番街', x: { tree: 'none' } }),
  ],
  [
    3,
    [
      [-300, 6330],
      [-440, 6640],
      [-560, 6890],
    ],
    S.walk(9, 'mall', { name: '银汐铃兰通', x: { tree: 'none' } }),
  ],
  [
    6,
    [
      [-1010, 2740],
      [-905, 2420],
      [-760, 2110],
    ],
    S.street(6.5, 3.5, { name: '电气中央通', x: { tree: 'zelkova' } }),
  ],
];

export function generate(sb) {
  const { rng } = sb,
    lines = [],
    areas = [],
    out = { lines, areas, minDead: 19, noEdge: true, endSnap: 5 };
  if (sb.area < 3500) return out;
  const k = { ...BASE, ...(KIND[sb.d?.id] || {}), ...(HOME[sb.zone] || {}) };
  const side0 = quarter(sb);
  let nm = sb.id * 3;
  const taken = new Set(ROUTES.filter((r) => r[0] === sb.d?.id).map((r) => r[2].name));
  const name = (s, p = 1) => {
      if (!rng.chance(p)) return s;
      for (let i = 0; i < k.names.length; i++) {
        const n = k.names[nm++ % k.names.length];
        if (!taken.has(n)) {
          taken.add(n);
          return { ...s, name: side0 + n };
        }
      }
      return s;
    },
    main = () => S.street(7, 3, T(k.tree));
  let P = banks(sb, lines, S.street(6, 2)),
    from = null;
  const st = stations(sb, 230).slice(0, 2),
    shop = HOME[sb.zone] ? null : k.st;
  for (const [d, pts, spec] of ROUTES)
    if (d === sb.d?.id) {
      const r = route(sb, pts);
      if (r) {
        const q = spine(sb, P, { ...r, tol: 34, spec }, lines);
        P = q.pieces;
        if (q.used) from ||= r;
      }
    }
  // from the station into the quarter
  if (shop && !from)
    for (const s of st) {
      if (s.rank === 1 && s.d > 110) continue;
      const c = centre(sb.poly),
        a = axis(sb.poly, sb.ang);
      let g = s.at,
        dir = Math.atan2(c[1] - g[1], c[0] - g[0]);
      if (s.d > 0) {
        let e = 70;
        for (const q of sb.gates) {
          const d = Math.hypot(q.x - g[0], q.z - g[1]);
          if (d < e) {
            e = d;
            g = [q.x, q.z];
          }
        }
      }
      const straight = a + Math.round((dir - a) / (PI / 2)) * (PI / 2);
      let ang = k.radial && s.rank > 1 ? dir : straight;
      if (s.d > 0) {
        const e = ang - straight;
        ang = straight + Math.max(-0.52, Math.min(0.52, Math.abs(e) < 0.16 ? 0 : e));
      }
      const big = s.rank > 1 && sb.area > 9e4,
        kind = big ? shop : 'street',
        spec = name(
          kind === 'street'
            ? S.street(7, 3.5, T(k.tree))
            : S.walk(kind === 'arcade' ? 7.5 : rng.f(9, 12), kind, T('none')),
        );
      const q = spine(sb, P, { x: g[0], z: g[1], ang, tol: s.d > 0 ? 6 : 30, spec }, lines);
      P = q.pieces;
      if (q.used) {
        from = { x: g[0], z: g[1], ang };
        break;
      }
    }
  P = cells(sb, P, k.cell, sb.ang, (A) => (A > 5e5 ? S.collector(T(k.tree)) : name(main(), 0.5)), lines);
  // every cell gets its character; the same one twice in a row only where the district wants little else
  const near = (p) => {
    if (!from) return 0;
    const c = centre(p);
    return Math.hypot(c[0] - from.x, c[1] - from.z);
  };
  P.sort((a, b) => near(a) - near(b));
  const w = { ...k.mix },
    blocks = [];
  let walks = lines.reduce(
    (s, l) =>
      s +
      (l.cls === 11
        ? Math.hypot(l.pts[0][0] - l.pts[l.pts.length - 1][0], l.pts[0][1] - l.pts[l.pts.length - 1][1])
        : 0),
    0,
  );
  for (const p of P) {
    const A = area(p),
      keys = Object.keys(w);
    let c =
      A < k.tu * k.tv * 4
        ? w.homes
          ? 'homes'
          : rng.chance(0.4)
            ? 'small'
            : 'rows'
        : rng.weighted(
            keys,
            keys.map((q) => w[q]),
          );
    if (['mall', 'arcade', 'market'].includes(c) && walks > sb.area * 0.0032) c = w.small ? 'small' : 'rows';
    if (w[c]) w[c] *= 0.45;
    const before = lines.length;
    blocks.push(...CELL[c](sb, p, k, lines, name).map((q) => ({ p: q, c })));
    for (const l of lines.slice(before))
      if (l.cls === 11)
        walks += Math.hypot(l.pts[0][0] - l.pts[l.pts.length - 1][0], l.pts[0][1] - l.pts[l.pts.length - 1][1]);
  }
  // an open square near the station or on the shopping street
  if (k.square && !w.homes && sb.area > 1.2e5) {
    const c = from ? [from.x, from.z] : centre(sb.poly),
      q = nearest(
        blocks.map((b) => b.p),
        c[0],
        c[1],
        (p) => {
          const A = area(p);
          return A > 1500 && A < 5200 ? undefined : false;
        },
      );
    if (q && q.d < 320) {
      areas.push({ kind: 'square', x: q.c[0], z: q.c[1], sx: c[0], sz: c[1] });
      const i = blocks.findIndex((b) => b.p === q.p);
      blocks.splice(i, 1);
    }
  }
  for (const b of blocks) single(sb, b.p, b.c, k, lines);
  const L = [];
  edges(sb, S.street(6, 2), L);
  out.lines = [...L, ...tidy(sb, lines)];
  return out;
}
const small = (j) => S.lane(j % 2 ? 4.4 : 5, j, j % 4 === 1 ? { sw: 1 } : {});
/** Characters of a cell. Each returns its blocks. */
const CELL = {
  rows(sb, p, k, lines, name) {
    return grid(
      sb,
      p,
      lay(p, axis(p, sb.ang), k.tu, k.tv, k.dir),
      {
        ...k,
        long: (i) =>
          i % 3 === 2 ? name(S.street(6, 2.5, T(k.tree)), 0.3) : i % 3 ? S.lane(5.4, 0, { sw: 1.2 }) : S.street(5.8, 2),
        cross: (j) => (j % 4 === 1 ? S.street(5.8, 2) : small(j)),
      },
      lines,
    );
  },
  small(sb, p, k, lines) {
    const tu = Math.min(k.tu, 88) * 0.96,
      tv = Math.min(k.tv, 57) * 0.96;
    return grid(
      sb,
      p,
      lay(p, axis(p, sb.ang), tu, tv),
      {
        ...k,
        tu,
        tv,
        through: 0.42,
        drop: 0.15,
        jitter: 0.16,
        long: (i) => (i % 3 === 1 ? S.street(5.8, 2) : small(i)),
        cross: (j) => (j % 4 === 2 ? S.lane(5.4, 0, { sw: 1.2 }) : small(j + 1)),
      },
      lines,
    );
  },
  bars(sb, p, k, lines) {
    return CELL.small(sb, p, k, lines);
  },
  homes(sb, p, k, lines) {
    return grid(
      sb,
      p,
      lay(p, axis(p, sb.ang), k.tu, k.tv),
      { ...k, long: (i) => (i % 3 === 1 ? S.street(5.8, 2) : S.lane(5.4)), cross: (j) => small(j) },
      lines,
    );
  },
  mall(sb, p, k, lines, name) {
    return walk(sb, p, k, lines, name, () => S.walk(sb.rng.f(7.5, 11), 'mall', T('none')));
  },
  arcade(sb, p, k, lines, name) {
    return walk(sb, p, k, lines, name, () => S.walk(sb.rng.f(6, 8), 'arcade', T('none')));
  },
  market(sb, p, k, lines, name) {
    return walk(sb, p, k, lines, name, () => S.walk(sb.rng.f(7, 8.5), 'market', T('none')));
  },
};
/** Cells with a street for walkers in the middle, lanes for deliveries behind the shops. */
function walk(sb, p, k, lines, name, spec) {
  const tv = Math.min(k.tv, 56),
    a = lay(p, axis(p, sb.ang), k.tu, tv, k.dir),
    at = (n) => n >> 1;
  return grid(
    sb,
    p,
    a,
    {
      ...k,
      tv,
      min: 2,
      drop: 0.12,
      long: (i, n) => (i === Math.max(1, at(n)) ? name(spec()) : i % 2 ? S.street(5.8, 2) : small(i)),
      cross: (j) => (j % 3 === 1 ? S.street(5.8, 2) : small(j)),
    },
    lines,
  );
}
/** What cuts one block: alleys between the backs, bar alleys, a dead end into a deep block. */
function single(sb, p, c, k, lines) {
  const { rng } = sb,
    m = middle(sb, p);
  if (!m || m.len < 34 || m.depth < 36 || area(p) < m.len * m.depth * 0.7) return;
  const side = m.ang + PI / 2,
    u = rng.next(),
    bars = c === 'bars' ? 0.42 : c === 'homes' ? 0 : c === 'small' ? 0.1 : 0.04;
  if (u < bars && m.len < 130) {
    const n = m.depth > 62 ? 2 : 1;
    for (let i = 0; i < n; i++) {
      const t = n > 1 ? (i ? 0.17 : -0.17) * m.depth : rng.f(-0.03, 0.03) * m.depth,
        l = across(sb, p, m.c[0] + Math.cos(side) * t, m.c[1] + Math.sin(side) * t, m.ang, 0);
      if (l)
        lines.push(
          S.walk(rng.f(2.6, 3.4), 'yokocho', {
            pts: [l.A, l.B],
            ...(rng.chance(0.4)
              ? {
                  name: rng.pick([
                    '灯笼横丁',
                    '小便横丁',
                    '酒藏小路',
                    '猫又横丁',
                    '红叶小路',
                    '泪桥横丁',
                    '三味线小路',
                  ]),
                }
              : {}),
          }),
        );
    }
    return;
  }
  if (u < bars + 0.1 && m.len > 62) {
    const l = across(
      sb,
      p,
      m.c[0] + Math.cos(m.ang) * rng.f(-0.12, 0.12) * m.len,
      m.c[1] + Math.sin(m.ang) * rng.f(-0.12, 0.12) * m.len,
      side,
      0,
    );
    if (l) {
      const q = split(p, l.A, l.B);
      if (q.every((r) => r.length > 2 && area(r) > 1000))
        lines.push(
          rng.chance(0.55)
            ? S.alley(rng.f(2.7, 3.4), { pts: [l.A, l.B] })
            : S.walk(rng.f(3, 4.5), '', { pts: [l.A, l.B], x: { tree: 'none' } }),
        );
    }
    return;
  }
  if (u < bars + 0.16 && m.depth > 44 && m.len > 60) {
    const e = rng.chance(0.5) ? m.A : m.B,
      f = rng.f(0.35, 0.5),
      o = e === m.A ? m.B : m.A;
    lines.push(
      S.lane(5.3, 0, { w: 4.4, lf: 1, lb: 1, pts: [e, [e[0] + (o[0] - e[0]) * f, e[1] + (o[1] - e[1]) * f]] }),
    );
  }
}

export function layoutBlock(b, kit, { fill }) {
  if (b.mode !== 0 || b.use) return false;
  const { rng, area: A } = b,
    sq = b.areas.find((a) => a.kind === 'square' && b.inside(a.x, a.z)),
    sides = b.sides.filter((s) => s.open && s.L > 8).sort((p, q) => q.weight - p.weight);
  if (!sides.length) return false;
  if (sq) {
    b.kind = 0;
    if (A > 3000) {
      const s = sides
          .map((q) => {
            const p = b.at(q, q.L / 2);
            return [q, Math.hypot(p[0] - sq.sx, p[1] - sq.sz)];
          })
          .sort((p, q) => p[1] - q[1])[0][0],
        st = b.strip(s, s.L * 0.2, s.L * 0.8, 200);
      if (st && st.free > 46) {
        forecourt(b, s, st.free - 17);
        fill(b);
      }
    }
    return true;
  }
  if (b.zone !== 'COMMERCIAL' && b.zone !== 'MIXED') return false;
  const mall = b.sides.some((s) => s.x === 'yokocho'),
    hot = b.int * (sides[0].cls <= 4 ? 1 : sides[0].cls <= 6 ? 0.45 : 0.15) * (b.zone === 'MIXED' ? 0.6 : 1);
  if (!mall && A > 1900 && b.thick > 24 && rng.chance(hot * 0.34)) {
    b.whole({
      w: [30, 62],
      d: [26, 50],
      share: 0.25,
      zone: b.zone === 'MIXED' && rng.chance(0.4) ? 'MIXED' : 'COMMERCIAL',
      tab: 'COMMERCIAL',
      fixed: 1,
    });
    fill(b);
    return true;
  } // department store, hotel, cinema
  return false;
}
