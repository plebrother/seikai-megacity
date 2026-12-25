// Farmland (models Kanto plain, Saitama, Niigata, the scattered farms of Tonami, the settlers' villages of Santome, the tea plateau of Makinohara).
//   field roads   paved lanes of 4.5 to 5.5 m on the borders of the painted parcels, every 240 to 480 m; lanes on the dikes, along streams, at the foot of the hills and along terrace edges
//   settlements   villages on winding streets, ribbon villages, housing estates (gen/lib/street-farm_rural-village.mjs), roadside shops on the national roads
//   layoutBlock   farmsteads, shrine and temple, glass houses, a factory now and then; all other land stays open
// 田代 paddies: many single farmsteads between the fields, some villages   东乡 dry fields: ribbon villages, glass houses, logistics   茶山 tea: hamlets and lanes along the terraces   elsewhere: fields at the edge of town, more estates
import { ROADS as R } from '../../core/constants.js';
import { hash01 } from '../../core/rng.js';
import { Net, Segs, slopes, iso } from '../lib/street-farm_rural.mjs';
import { settle, LANE, WID } from '../lib/street-farm_rural-village.mjs';
import { STYLE } from '../lib/street-farm_rural-lots.mjs';
export { layoutBlock } from '../lib/street-farm_rural-lots.mjs';

export function generate(sb, kit) {
  const { polyLen, resample, chaikin, offsetLine } = kit,
    st = STYLE[sb.d?.id] || STYLE.other,
    net = new Net(sb, kit),
    areas = [],
    h = (k) => hash01(sb.id, k, 88),
    out = { lines: [], areas, noEdge: true, minDead: 44, minLen: 22, minBlock: 700, minThick: 12, endSnap: 10 };
  const smooth = (pts, s = 34) =>
    chaikin(resample(pts, Math.max(8, polyLen(pts) / Math.max(2, Math.round(polyLen(pts) / s)))), 2);
  // ---- lanes that were there before the fields were laid out: dikes, stream banks, the foot of the hills, the edge of the town
  sb.sides.forEach((s, i) => {
    if (
      s.t === 'road' ||
      s.t === 'border' ||
      polyLen(s.pts) < 130 ||
      (s.t === 'land' && !s.edge && s.id !== 'none') ||
      (s.t === 'land' && s.id === 'none' && h(i) > 0.72)
    )
      return;
    const town = s.t === 'land' && s.edge && s.id !== 'none',
      q = smooth(s.pts, s.t === 'water' ? 44 : 34),
      d0 = s.t === 'way' ? 7 : 5;
    let best = null,
      low = Infinity;
    for (let d = d0; d <= 26; d += 4) {
      const p = offsetLine(q, -d);
      let n = 0,
        bad = 0;
      for (const c of resample(p, 12)) {
        n++;
        if (!sb.inside(c[0], c[1]) || !sb.ok(c[0], c[1])) bad++;
      }
      const v = n ? bad / n : 1;
      if (v < low - 0.02) {
        low = v;
        best = p;
      }
      if (v < 0.01) break;
    }
    if (best)
      net.lane(best, town ? { cls: R.STREET, w: 5.8, sw: 0, pr: 20 } : { w: s.t === 'water' ? 4 : 4.4, pr: 8 }, {
        min: 120,
        clear: s.t === 'water' ? 30 : 52,
      });
  });
  sb.canals.forEach((c, i) => {
    const q = smooth(c.pts, 40);
    for (const k of h(40 + i) < 0.4 ? [1, -1] : [1])
      net.lane(offsetLine(q, k * (c.half + 7)), { w: 4, pr: 8 }, { min: 200, clear: 14 });
  });
  // ---- along the edges of the terraces: at the foot or on top
  if (sb.area > 8e4) {
    const T = slopes(sb),
      g = T.D.map((v) => Math.min(v, 200));
    for (const c of iso(g, T.nx, T.nz, 38)) {
      if (c.length < 10) continue;
      const p = c.map((q) => [T.x0 + q[0] * T.step, T.z0 + q[1] * T.step]);
      let run = [],
        cur = null;
      const end = () => {
        if (run.length > 9) net.lane(smooth(run, 42), { w: 4.2, pr: 10 }, { min: 240, clear: 66 });
        run = [];
      };
      for (const q of p) {
        const k = Math.round((q[1] - T.z0) / T.step) * T.nx + Math.round((q[0] - T.x0) / T.step),
          s = T.src[k];
        if (s < 0) {
          end();
          continue;
        }
        const foot = sb.hs(q[0], q[1]) < sb.h(T.x0 + (s % T.nx) * T.step, T.z0 + ((s / T.nx) | 0) * T.step),
          want = hash01(T.L[s], sb.id, 5) < 0.6;
        if (foot !== want) {
          end();
          cur = null;
          continue;
        }
        cur = foot;
        run.push(q);
      }
      void cur;
      end();
    }
  }
  // ---- settlements, then the field roads around them
  const S = settle(net, st, st.names);
  net.choose();
  const field = net.lines((main, f, d, a, rib) =>
    rib
      ? {
          cls: R.LANE,
          w: WID.ribbon,
          sw: 0,
          pr: 13,
          name: st.names[Math.floor(hash01(f, d, a, 6) * st.names.length)] + '新开',
        }
      : main
        ? {
            cls: R.LANE,
            w: 5.4,
            sw: 0,
            pr: 12,
            ...(hash01(f, d, a, 3) < 0.3
              ? {
                  name:
                    (d ? st.roads[0] : st.roads[1]) +
                    '第' +
                    '一二三四五六七八九十'[Math.floor(hash01(f, d, a, 4) * 10)] +
                    '号',
                }
              : {}),
          }
        : { cls: R.LANE, w: 4.6, sw: 0, pr: 5 },
  );
  for (const p of net.stubs) field.push(LANE({ pts: p, w: 4.6, pr: 8 }));
  // old lanes that stop in the fields go on to the next road
  {
    const G = new Segs();
    for (const l of [...field, ...S.lines, ...net.lanes]) G.add(l.pts, { l });
    for (const s of sb.sides) if (s.t === 'road' && s.open) G.add(s.pts, { l: s });
    for (const l of net.lanes) {
      const pts = l.pts.slice();
      for (let e = 0; e < 2; e++) {
        const p = pts[pts.length - 1],
          b = pts[Math.max(0, pts.length - 4)],
          n = G.near(p[0], p[1], 130, (s) => s.o.l !== l);
        if (n && n.d > 1) {
          const q = [n.x + ((n.x - p[0]) * 2) / n.d, n.z + ((n.z - p[1]) * 2) / n.d],
            u = (n.x - p[0]) * (p[0] - b[0]) + (n.z - p[1]) * (p[1] - b[1]),
            w = net.walk(p, [n.x, n.z]);
          if ((n.d < 14 || u > -0.5 * n.d * Math.hypot(p[0] - b[0], p[1] - b[1])) && (w?.full || w?.at === 'road'))
            pts.push(q);
        }
        pts.reverse();
      }
      out.lines.push(LANE({ ...l, pts }));
    }
  }
  out.lines.push(...field, ...S.lines);
  areas.push(...S.areas);
  return out;
}
