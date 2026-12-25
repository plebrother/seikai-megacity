// The west end: estates of the great landlords (models Notting Hill, Belgravia, Bloomsbury, Kensington, Bath) and the garden suburb of 松尾 (models Hampstead Garden Suburb, Denenchofu).
// A superblock is cut into estates of 6 to 14 ha by a high street and a few long streets that follow the old field lanes; gen/lib/street-london_crescent.mjs draws each estate with a figure of its own.
import { ROADS as R } from '../../core/constants.js';
import { polyLen, area, closestOnLine, inPoly } from '../../core/geo.js';
import { estate, ST } from '../lib/street-london_crescent.mjs';
import { quarters, toGates, keepOff } from '../lib/street-london_crescent-patch.mjs';
import { station } from '../lib/street-grid_shitamachi.mjs';
export { layoutBlock } from '../lib/street-london_crescent-lots.mjs';

/** dep, len: distance of the long streets and of the cross streets; mews, close: share of the deep blocks that get one; mewsMin: depth from which on; one: share of one-way cross streets; four: chance that a cross street runs on;
 *  qu, qv: size of an estate; fig: weights of the figures. */
const KIND = {
  west: {
    sway: 13,
    dep: 99,
    len: 226,
    mews: 0.62,
    mewsMin: 84,
    one: 0.58,
    four: 0.34,
    qu: 410,
    qv: 325,
    fig: { square: 5, crescent: 3.4, circus: 0.9, hill: 1.8, twin: 1, village: 1, terrace: 2.2 },
  },
  town: {
    dep: 86,
    len: 172,
    mews: 0.7,
    mewsMin: 70,
    through: 0.7,
    one: 0.6,
    four: 0.4,
    qu: 310,
    qv: 250,
    fig: { square: 4, crescent: 1, circus: 0.8, hill: 0, twin: 0.6, village: 2.4, terrace: 2.5 },
  },
  garden: {
    sway: 21,
    dep: 98,
    len: 212,
    mews: 0.12,
    mewsMin: 88,
    close: 0.62,
    one: 0.2,
    four: 0.28,
    qu: 400,
    qv: 310,
    fig: { square: 2.4, crescent: 4, circus: 0.7, hill: 2.4, twin: 0.3, village: 0.5, terrace: 2.2 },
  },
};
const NAMES = {
  20: {
    high: ['白庭大街', '肯顿高街', '圣詹宁大街', '枫丹路', '贝尔街'],
    market: ['银匠市集街', '钟匠市场街', '花匠集'],
    crescent: ['新月路', '白月弯', '阿兰达新月', '兰斯顿弯', '皇冠新月', '晓月弯'],
    circus: ['圆庭', '圣乔圆场'],
    row: ['贝德福台', '格罗夫道', '伊顿台', '蒙塔古街', '拉德布街', '卡多根路'],
    mews: ['马厩里', '铜铃里', '车夫里', '天鹅里'],
  },
  91: {
    high: ['松尾通', '学园坂', '松林大道'],
    market: ['松尾市场街'],
    crescent: ['松月弯', '半月道', '枫弯', '樱弯'],
    circus: ['草地环', '钟楼环'],
    row: ['冬青道', '网球场路', '山楂道', '果园路'],
    mews: ['面包房里', '园丁里'],
  },
};
const TREES = { 20: ['zelkova', 'zelkova', 'sakura', 'ginkgo'], 91: ['sakura', 'zelkova', 'sakura'] };

export function generate(sb, kit) {
  const { rng } = sb,
    lines = [],
    areas = [];
  if (sb.area < 8000) return { lines };
  const kind = ['COMMERCIAL', 'MIXED', 'CBD'].includes(sb.zone)
      ? 'town'
      : ['RES_LOW', 'SUBURB', 'HILLSIDE'].includes(sb.zone)
        ? 'garden'
        : 'west',
    K = { ...KIND[kind] },
    own = NAMES[sb.d.id] || NAMES[20],
    used = {};
  const cx = {
    sb,
    rng,
    lines,
    areas,
    K,
    views: [],
    lawns: [],
    church: 0,
    tree: rng.pick(TREES[sb.d.id] || TREES[20]),
    name: (k) => {
      const L = own[k] || [],
        i = (used[k] = (used[k] || 0) + 1) - 1,
        n = Object.values(used).reduce((a, b) => a + b, 0);
      return i > 0 || n > 6 || !L.length || !rng.chance(0.75) ? undefined : L[rng.i(0, L.length - 1)];
    },
  };
  K.dep *= rng.f(0.96, 1.05);
  K.len *= rng.f(0.92, 1.1);
  // ---- the high street and the long streets between the estates
  const st = station(sb),
    big = sb.area;
  let hi = null;
  const Q = quarters(
    sb,
    kit,
    {
      tu: K.qu,
      tv: K.qv,
      max: K.qu * K.qv * 1.42,
      bend: kind === 'town' ? 0.2 : kind === 'garden' ? 0.8 : 0.5,
      regular: kind === 'town' ? 0.7 : kind === 'garden' ? 0.2 : 0.45,
      jitter: 0.2,
      spec: (A, no) =>
        no === 0 && big > 2.2e5
          ? { ...ST.high, name: cx.name('high'), hi: 1 }
          : A > 7e5 && no < 3
            ? { cls: R.COLLECTOR, pr: 40, x: { kind: '', tree: cx.tree } }
            : A > 2.4e5
              ? { ...ST.wide, x: { kind: '', tree: cx.tree }, name: no < 4 ? cx.name('row') : undefined }
              : { ...ST.row, pr: 20 },
    },
    lines,
  );
  // the street that starts nearest to a station carries the shops
  if (st && st.d < 260) {
    let b = null,
      d = 330;
    for (const l of lines)
      for (const p of [l.pts[0], l.pts[l.pts.length - 1]]) {
        const v = Math.hypot(p[0] - st.x, p[1] - st.z) - polyLen(l.pts) * 0.08;
        if (v < d) {
          d = v;
          b = l;
        }
      }
    if (b && !b.hi && b.cls !== R.COLLECTOR) {
      const o = lines.find((l) => l.hi);
      Object.assign(b, ST.high, { hi: 1, name: o?.name ?? cx.name('high') });
      if (o) {
        Object.assign(o, ST.wide, { hi: 0, name: undefined, x: { kind: '', tree: cx.tree } });
      }
    }
  }
  for (const l of lines) {
    l.pts = toGates(sb, l.pts);
    if (l.hi) {
      hi = l;
      areas.push({ role: 'high', pts: kit.resample(l.pts, 24).map((p) => p.map((v) => Math.round(v * 10) / 10)) });
    }
    delete l.hi;
  }
  // ---- figures: every estate another one than its predecessor
  let last = '';
  const F = Object.keys(K.fig),
    order = Q.map((q) => q).sort((a, b) => area(b) - area(a));
  let market = 0;
  for (const q of order) {
    const A = area(q);
    if (A < 7000) continue;
    const w = F.map(
        (f) =>
          (f === last ? 0.12 : 1) *
          K.fig[f] *
          (A < 26000 && f !== 'terrace' ? 0 : 1) *
          (f === 'hill' && A < 95000 ? 0 : f === 'village' && market ? 0.1 : 1),
      ),
      f = A < 26000 ? 'terrace' : rng.weighted(F, w);
    last = f;
    if (f === 'village') market++;
    if (!estate(cx, q, f)) {
      const r = kit.subdivide(
        sb,
        { tu: K.len, tv: K.dep, ang: null, regular: 0.2, jitter: 0.16, bend: 0.5, cls: () => 0 },
        q,
      );
      for (const l of r.lines) {
        const s = rng.chance(0.5) ? ST.row : ST.cross;
        lines.push({ ...s, pts: toGates(sb, l.pts, 18) });
      }
    }
  }
  // nothing runs through the lawn of a crescent
  for (const g of cx.lawns)
    for (let i = lines.length - 1; i >= 0; i--)
      if (
        lines[i].pr < 5 &&
        kit
          .resample(lines[i].pts, 6)
          .some((p) => inPoly(g, p[0], p[1]) && closestOnLine([...g, g[0]], p[0], p[1]).d > 4)
      )
        lines.splice(i, 1);
  // ---- churches at the end of a view, about one per 60 ha
  const n = cx.church ? 0 : Math.max(big > 1.6e5 ? 1 : 0, Math.round(big / 6e5)),
    V = cx.views
      .map((v) => ({ ...v, k: v.good * 0.8 + rng.next() - (hi && closestOnLine(hi.pts, v.x, v.z).d < 40 ? 0.5 : 0) }))
      .filter((v) => inPoly(sb.poly, v.x, v.z))
      .sort((a, b) => b.k - a.k),
    P = [];
  for (const v of V) {
    if (P.length >= n) break;
    if (P.some((p) => Math.hypot(p.x - v.x, p.z - v.z) < 420)) continue;
    P.push(v);
    areas.push({ role: 'church', x: v.x, z: v.z });
  }
  for (let i = areas.length - 1; i >= 0; i--)
    if (areas[i].x !== undefined && !sb.inside(areas[i].x, areas[i].z)) areas.splice(i, 1);
  return { lines: keepOff(sb, lines), areas, minLen: 13, minBlock: 420, minThick: 11, minDead: 20, edgeCls: R.STREET };
}
