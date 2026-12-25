// Quarters between canals (models Tsukishima, Toyosu, Harumi, Shibaura, Tennozu, HafenCity). The canals cut a superblock into islands; gen/lib/street-waterfront_canal.mjs lays out each of them parallel to its canal.
//   towers  晴海角, 汐风台, 东岸台: sites of 0.8 to 1.6 ha, a street in the middle of the island, footpaths to the water, a green axis from the station to the shore
//   mixed   深渠: warehouses along the old canals, new blocks behind them            old  横渠町: warehouses, breweries and workshops, smaller blocks, cobbled courts between the sheds
import { ROADS as R } from '../../core/constants.js';
import { area } from '../../core/geo.js';
import { island, shores, bridges, meet, ST } from '../lib/street-waterfront_canal.mjs';
import { quarters, toGates, keepOff } from '../lib/street-london_crescent-patch.mjs';
export { layoutBlock } from '../lib/street-waterfront_canal-lots.mjs';

/** dep, edge: depth of the rows in the island and beside the water; len: distance of the cross streets; four: share of cross streets that run on; service: share of sites with a yard street; qu, qv: quarters where there is no canal. */
const KIND = {
  towers: { dep: 116, edge: 92, len: 158, four: 0.7, service: 0.3, qu: 520, qv: 420 },
  mixed: { dep: 106, edge: 74, len: 142, four: 0.7, service: 0.26, qu: 470, qv: 380 },
  old: { dep: 106, edge: 64, len: 154, four: 0.62, service: 0.26, old: 1, qu: 430, qv: 350 },
};
const OF = {
  13: ['mixed', 'zelkova', 'sakura'],
  14: ['towers', 'camphor', 'palm'],
  74: ['towers', 'zelkova', 'camphor'],
  75: ['towers', 'sakura', 'sakura'],
  83: ['old', 'ginkgo', 'none'],
};
const NAMES = {
  13: {
    prom: ['深渠河岸道', '木场水岸', '运河西岸'],
    bridge: ['仓前桥', '白帆桥', '木场桥'],
    axis: ['深渠仓库街', '美术馆通'],
    mall: ['帆布集'],
  },
  14: {
    prom: ['晴海步道'],
    bridge: ['晴波桥'],
    axis: ['晴海角中央通', '展帆通', '潮见通'],
    mall: ['晴海广场通', '海角步行街'],
  },
  74: { prom: ['汐风步道', '南渠水岸'], bridge: ['汐桥'], axis: ['汐风中央通', '灯台通'], mall: ['汐风步行街'] },
  75: { prom: ['千川堤下道'], bridge: ['千川小桥', '柳桥'], axis: ['东岸中央通', '堤上通'], mall: ['东岸广场通'] },
  83: {
    prom: ['横渠东岸', '横渠西岸', '酒坊河岸'],
    bridge: ['横渠桥', '酒藏桥', '绳匠桥'],
    axis: ['酒藏通', '绳匠通', '工房通'],
    mall: ['蔵前小集'],
  },
};

export function generate(sb, kit) {
  const { rng } = sb,
    lines = [],
    areas = [];
  if (sb.area < 7000) return { lines };
  const [k, tree, bank] = OF[sb.d.id] || [sb.zone === 'WATERFRONT' ? 'mixed' : 'towers', 'zelkova', 'sakura'],
    K = { ...KIND[k] },
    own = NAMES[sb.d.id] || NAMES[74],
    used = {};
  K.dep *= rng.f(0.95, 1.06);
  K.len *= rng.f(0.92, 1.1);
  const cx = {
    sb,
    rng,
    lines,
    areas,
    K,
    tree,
    bank,
    mall: sb.area > 1.2e5 ? 1 : 0,
    name: (q) => {
      const L = own[q] || [],
        i = (used[q] = (used[q] || 0) + 1) - 1;
      return i > 0 || !L.length || !rng.chance(0.8) ? undefined : L[rng.i(0, L.length - 1)];
    },
  };
  cx.bridges = bridges(cx);
  shores(cx);
  // ---- islands
  let P = [sb.poly];
  for (const c of sb.canals) {
    const l = kit.resample(c.pts, 25),
      out = [];
    for (const p of P) {
      const r = l.length > 1 ? kit.cutPoly(p, l) : { parts: [p] };
      out.push(...(r.parts.length ? r.parts : [p]));
    }
    P = out;
  }
  let no = 0;
  const plain = (q) => {
    const r = kit.subdivide(
      sb,
      { tu: K.len, tv: K.dep, ang: sb.ang, regular: 0.6, jitter: 0.12, bend: 0.1, cls: () => 0 },
      q,
    );
    for (const l of r.lines) lines.push({ ...(l.a > 6e4 ? ST.mid : ST.cross), pts: toGates(sb, l.pts, 22) });
  };
  for (const p of P) {
    const A = area(p);
    if (A < 6000) continue;
    const wet = P.length > 1,
      Q =
        wet && A < 3.4e5
          ? [p]
          : quarters(
              sb,
              kit,
              {
                tu: K.qu,
                tv: K.qv,
                max: K.qu * K.qv * 1.45,
                bend: 0.12,
                regular: 0.85,
                jitter: 0.16,
                spec: (a) => {
                  const i = no++;
                  return i === 0 && a > 3e5
                    ? { ...ST.axis, pr: 34, name: cx.name('axis'), x: { kind: '', tree } }
                    : i === 1 && k !== 'old'
                      ? { ...ST.green, name: cx.name('mall') }
                      : { ...ST.mid, pr: 18 };
                },
              },
              lines,
              p,
            );
    for (const q of Q) if (area(q) > 6000 && !island(cx, q)) plain(q);
  }
  for (const l of lines) if (l.pr === 34 || l.pr === 18 || l.pr === ST.green.pr) l.pts = toGates(sb, l.pts, 16);
  if (!lines.some((l) => !l.edge && l.pts.length > 1) && sb.area > 1.5e4)
    for (const l of kit.subdivide(sb, { tu: 105, tv: 85, ang: sb.ang, regular: 1, jitter: 0.05, bend: 0, cls: () => 0 })
      .lines)
      lines.push({ ...ST.cross, pts: l.pts });
  // ---- the bridges themselves, where a street comes up to them on both banks
  meet(cx);
  for (const b of cx.bridges)
    if (b.used === 3) lines.push({ ...ST.bridge, pts: b.bank, pr: 50, name: cx.name('bridge') });
  // ---- a supermarket with its car park for every superblock, at the main road
  if (sb.area > 1.5e5 && k !== 'old') {
    const g = sb.gates.length ? sb.gates[rng.i(0, sb.gates.length - 1)] : null;
    if (g)
      areas.push({
        role: 'super',
        x: Math.round(g.x + g.dx * 40 - g.dz * 45),
        z: Math.round(g.z + g.dz * 40 + g.dx * 45),
      });
  }
  for (let i = areas.length - 1; i >= 0; i--)
    if (areas[i].x !== undefined && !sb.inside(areas[i].x, areas[i].z)) areas.splice(i, 1);
  return { lines: keepOff(sb, lines), areas, noEdge: true, minLen: 14, minBlock: 520, minThick: 13, minDead: 24 };
}
void R;
