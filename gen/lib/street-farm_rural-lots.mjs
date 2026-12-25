// What stands on the farmland (layoutBlock of the pattern farm_rural). Everything is put along the roads; the land behind stays open and belongs to the countryside layer.
import { ROADS as R, BFLAG } from '../../core/constants.js';
import { centroid } from '../../core/geo.js';
import { hash01, Rng, hashN } from '../../core/rng.js';
import { USES } from '../../src/buildings/uses.js';
import { layoutBlock as suburb } from './street-suburb_loop-lots.mjs';
import { roleOf } from './street-farm_rural-village.mjs';
/** Shares per cell of 1200 x 1200 m (village, ribbon, estate), sizes of the villages in blocks of 200 x 120 m, single farmsteads per 48 m of road side (lone), blocks with glass houses (glass), with a factory or a warehouse (works). */
export const STYLE = {
  52: {
    village: 0.6,
    ribbon: 0.06,
    estate: 0.3,
    sizes: [
      [3, 3],
      [3, 4],
      [2, 3],
      [4, 3],
      [2, 2],
    ],
    lone: 0.15,
    glass: 0.07,
    works: 0.05,
    names: ['田代', '稻里', '水口', '早苗', '中屋敷', '川原田', '五反田', '苗代', '堀之内', '穗波', '沼田', '井手'],
    roads: ['田代农道', '排水路通'],
  },
  53: {
    village: 0.3,
    ribbon: 0.62,
    estate: 0.36,
    sizes: [
      [2, 3],
      [3, 3],
      [2, 2],
    ],
    lone: 0.05,
    glass: 0.24,
    works: 0.13,
    names: ['东乡', '上富', '柏原', '芋洼', '野火', '大和田', '麦丘', '新开', '榉户'],
    roads: ['东乡农道', '畑中道'],
  },
  98: {
    village: 0.55,
    ribbon: 0.14,
    estate: 0.06,
    sizes: [
      [2, 3],
      [2, 2],
      [3, 2],
      [3, 3],
    ],
    lone: 0.085,
    glass: 0.05,
    works: 0.04,
    names: ['茶山', '牧之原', '翠谷', '月见坂', '叶摘', '东山寺', '八十八', '釜炒', '霜见'],
    roads: ['茶畑道', '丘之道'],
  },
  other: {
    village: 0.42,
    ribbon: 0.16,
    estate: 0.55,
    sizes: [
      [2, 3],
      [3, 3],
      [2, 2],
    ],
    lone: 0.06,
    glass: 0.16,
    works: 0.07,
    names: ['新田', '前畑', '宿里', '向原', '神明', '谷津', '荒久', '中野', '本乡'],
    roads: ['农道', '新田道'],
  },
};
const FARM = { zone: 'FARM', tab: 'FARM', fixed: 1, maxFront: 4.5, maxDrop: 7 },
  clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
/** Farmland or building land, not forest: the back corners and the middle of a strip. */
const land = (b, st, d) =>
  [
    [0.05, 0.98],
    [0.95, 0.98],
    [0.5, 0.5],
  ].every(([u, v]) => {
    const x = st.x0 + st.ux * st.w * u + st.nx * d * v,
      z = st.z0 + st.uz * st.w * u + st.nz * d * v,
      k = b.zoneAt(x, z);
    return k !== 'NONE' && k !== 'PARK' && k !== 'FOREST' && k !== 'WATER';
  });
/** One lot at arc position a..a + w of a side. d: [least, wish]. */
function lot(b, s, a, w, d, o = {}, inset = 0) {
  if (a < 0 || a + w > s.L) return null;
  const st = b.strip(s, a, a + w, d[1] + inset + 60);
  if (!st || st.w < w * 0.86) return null;
  const f = st.free - inset;
  if (f < d[0]) return null;
  const D =
    f > d[1] + d[0] || f <= d[1]
      ? Math.min(d[1], f - 0.4)
      : f < d[0] * 2
        ? Math.min(d[1], f - 0.4)
        : Math.max(d[0], Math.min(d[1], f / 2 - 0.5));
  if (D < d[0] * 0.97 || b.crowded(st, D + inset) || !land(b, st, D + inset)) return null;
  return b.putAt(st, 0, st.w, inset, inset + D, { side: s, a, b: a + w, flags: b.corner(s, a, a + w), ...FARM, ...o });
}
/** The same anywhere on a side, first near the share t of its length. */
function spot(b, s, t, w, d, o, inset = 0) {
  const c = (s.L - w) * t;
  for (const k of [0, 14, -14, 30, -30, 60, -60]) {
    const l = lot(b, s, Math.max(0.5, Math.min(s.L - w - 0.5, c + k)), w, d, o, inset);
    if (l) return l;
  }
  return null;
}
/** Lots one after the other where test(x, z) holds (asked 16 m behind the front). next(rng) -> { w, d: [least, wish], gap, inset, o } */
function row(b, s, test, next, rng) {
  let a = 1 + rng.f(0, 6),
    n = 0;
  while (a < s.L - 12) {
    const k = next(rng),
      m = b.at(s, Math.min(s.L, a + k.w / 2)),
      e = b.at(s, Math.min(s.L, a + k.w / 2 + 0.6)),
      g = b.at(s, Math.max(0, a + k.w / 2 - 0.6)),
      l = Math.hypot(e[0] - g[0], e[1] - g[1]) || 1;
    if (!test(m[0] - ((e[1] - g[1]) / l) * 16, m[1] + ((e[0] - g[0]) / l) * 16)) {
      a += 11;
      continue;
    }
    if (lot(b, s, a, k.w, k.d, k.o, k.inset || 0)) {
      n++;
      a += k.w + k.gap;
    } else a += 7;
  }
  return n;
}
const farmstead = (r) =>
  r.chance(0.24)
    ? { w: r.f(14, 20), d: [17, r.f(20, 28)], gap: r.f(1.5, 6), inset: r.f(0, 1.5) }
    : { w: r.f(24, 36.6), d: [24, r.f(30, 40.6)], gap: r.f(2, 9), inset: r.f(0, 2.5) };
const shops = (st) => (r) => {
  const u = r.next();
  return u < 0.34
    ? {
        w: r.f(36, 62),
        d: [28, r.f(38, 54)],
        gap: r.f(1, 14),
        o: { zone: 'MIXED', tab: 'BAND_SUB', fl: r.chance(0.8) ? 1 : 2, maxFront: 5 },
      }
    : u < 0.62
      ? {
          w: r.f(20, 31),
          d: [22, r.f(26, 38)],
          gap: r.f(1, 10),
          o: { zone: 'MIXED', tab: 'BAND_SUB', fl: r.chance(0.7) ? 1 : 2, maxFront: 5 },
        }
      : u < 0.84
        ? { w: r.f(24, 39), d: [18, r.f(24, 34)], gap: r.f(1, 10), o: { use: 'carpark', zone: 'SUBURB' } }
        : st.works > 0.1
          ? {
              w: r.f(48, 100),
              d: [36, r.f(48, 80)],
              gap: r.f(4, 16),
              o: r.chance(0.4)
                ? { use: 'trucks', zone: 'PORT' }
                : { zone: 'INDUSTRIAL', tab: 'INDUSTRIAL', maxFront: 5 },
            }
          : { w: r.f(25, 37), d: [24, r.f(30, 40)], gap: r.f(6, 24) };
};

export function layoutBlock(b, kit, tools) {
  if (b.zone !== 'FARM' && b.mode !== 2) return suburb(b, kit, tools); // the small towns in the farmland have streets of the pattern suburb_loop
  const S = b.sides.filter((s) => s.open && s.L > 12).sort((p, q) => q.weight - p.weight);
  if (!S.length || b.area < 900) return true;
  const c = centroid(b.poly),
    key = [Math.round(c[0]), Math.round(c[1])],
    h = (k) => hash01(...key, k),
    rng = new Rng(hashN(...key, 7)),
    st = STYLE[b.dist] || STYLE.other,
    T = new Map(S.map((s) => [s, roleOf(s)])),
    of = (...r) => S.filter((s) => r.includes(T.get(s)));
  // ---- a developer's houses fill their block
  if (of('estate').length && b.area < 17000) {
    const D = tools.dims('SUBURB', 0.4, R.LANE, rng, 24);
    for (const s of S)
      b.row(s, D.next, D.min, {
        dmax: 21,
        gap: [1, 2.6],
        inset: 1.2,
        on: () => ({ zone: 'SUBURB', tab: 'SUBURB', maxFront: 4, maxDrop: 6 }),
      });
    return true;
  }
  // ---- roadside shops, on both sides of the same stretch of a wide road
  for (const s of S)
    if (s.cls <= R.COLLECTOR) {
      const main = s.cls <= R.AVENUE,
        r = new Rng(hashN(...key, 11));
      let g = 0;
      const cell = (x, z) => hash01(Math.floor(x / 290), Math.floor(z / 290), 41) < (main ? 0.3 : 0.055),
        next = shops(st);
      row(
        b,
        s,
        cell,
        (q) =>
          !g && q.chance(0.3)
            ? (g++, { w: q.f(28, 34), d: [20, 28], gap: q.f(2, 8), o: { use: 'gas', zone: 'SUBURB' } })
            : next(q),
        r,
      );
    }
  // ---- villages: shrine and temple, meeting hall and shop at the main street, farmsteads along all lanes of the village
  const vil = of('main', 'branch', 'back');
  if (vil.length) {
    const m = of('main')[0],
      back = of('back', 'branch')[0] || m,
      u = h(51),
      use = (k, s, t, w, d) => {
        const r = USES[k].r;
        return spot(b, s, t, w, [Math.max(r[2], d * 0.6), d], { use: k, maxDrop: 9 });
      };
    if (m && m.L > 70) {
      if (u < 0.3) use('shrine', m, h(52) < 0.5 ? 0.04 : 0.96, 38, 56);
      else if (u < 0.5) {
        if (use('temple', m, h(52), 46, 60) && h(53) < 0.6) use('cemetery', back, h(54), 32, 28);
      } else if (u < 0.68) use('hall', m, h(52), 27, 27);
      if (h(55) < 0.5) spot(b, m, 0.2 + 0.6 * h(56), 14, [13, 18], { zone: 'MIXED', tab: 'SHOP_LOW', fl: 2 });
    }
    for (const s of vil) {
      const w = 8 + 30 * h(60 + S.indexOf(s)),
        near = (x, z) => {
          const q = b.arcAt(s, x, z);
          return q > (T.get(s.prev) ? 0 : w) && q < s.L - (T.get(s.next) ? 0 : w);
        };
      row(b, s, near, farmstead, rng);
    }
  }
  // ---- settlers' rows
  {
    const l = of('ribbon');
    if (l.length && h(57) < 0.3) spot(b, l[0], h(58), 34, [30, 46], { use: 'shrine', maxDrop: 9 });
    else if (l.length && h(57) > 0.86) spot(b, l[0], h(58), 46, [38, 58], { use: 'temple', maxDrop: 9 });
    for (const s of l)
      row(
        b,
        s,
        () => true,
        (r) =>
          r.chance(0.14)
            ? { ...farmstead(r), gap: r.f(16, 40) }
            : { w: r.f(27, 36.6), d: [26, r.f(34, 40.6)], gap: r.f(2, 15), inset: r.f(1, 5) },
        rng,
      );
  }
  if (b.area < 14000) return true;
  // ---- warehouses and small factories at the wider roads
  if (h(1) < st.works * (S[0].cls <= R.COLLECTOR ? 1.8 : 0.5)) {
    const s = S[0],
      n = st.works > 0.1 ? rng.i(1, 3) : 1;
    let a = s.L * rng.f(0.12, 0.6);
    for (let i = 0; i < n; i++) {
      const w = rng.f(58, 118);
      if (
        lot(
          b,
          s,
          a,
          w,
          [42, rng.f(50, 88)],
          rng.chance(0.25) && n > 1
            ? { use: 'trucks', zone: 'PORT' }
            : { zone: 'INDUSTRIAL', tab: 'INDUSTRIAL', maxFront: 5 },
          rng.f(1, 4),
        )
      )
        a += w + rng.f(3, 9);
      else a += 25;
    }
  }
  // ---- glass houses, side by side in one to three rows
  if (h(2) < st.glass) {
    const s = S[Math.floor(h(3) * S.length)],
      nu = rng.i(2, 5),
      nv = rng.i(1, 3),
      w = rng.f(26, 50),
      d = rng.f(38, 58),
      W = nu * (w + 4),
      D = nv * (d + 5),
      a = (s.L - W) * h(4);
    if (a > 4) {
      const q = b.strip(s, a, a + W, D + 40);
      if (q && q.w > W * 0.97 && q.free > D + 6 && !b.crowded(q, D) && land(b, q, D))
        for (let j = 0; j < nv; j++)
          for (let i = 0; i < nu; i++)
            if (j === 0 || h(20 + i) < 0.85)
              b.putAt(q, i * (w + 4) + 2, i * (w + 4) + 2 + w, 5 + j * (d + 5), 5 + j * (d + 5) + d, {
                use: 'greenhouse',
                ...FARM,
                flags: j ? BFLAG.INNER : 0,
                ...(j ? {} : { side: s, a: a + i * (w + 4), b: a + i * (w + 4) + w }),
              });
    }
  }
  // ---- single farmsteads between the fields; every third has a second building beside it
  for (const s of S)
    if (s.cls >= R.COLLECTOR && !T.get(s))
      for (let a = 14; a < s.L - 50; a += 48) {
        const p = b.at(s, a + 20),
          x = Math.round(p[0] / 12),
          z = Math.round(p[1] / 12),
          g = hash01(Math.floor(p[0] / 640), Math.floor(p[1] / 640), 31);
        if (hash01(x, z, 32) > st.lone * (0.25 + 1.5 * g)) continue;
        const r = new Rng(hashN(x, z, 33)),
          w = r.f(27, 36.6),
          l = lot(b, s, a, w, [28, r.f(33, 40.6)], {}, r.f(1, 13));
        if (l && r.chance(0.36)) lot(b, s, a + w + r.f(2, 5), r.f(17, 21), [19, r.f(22, 30)], {}, r.f(1, 5));
      }
  return true;
}
