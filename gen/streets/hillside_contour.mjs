// Hillside quarters (Kobe, Nagasaki, Kamakura, Mid-Levels, Izu): streets along the contour lines, a few climbing roads with hairpins, stairs straight up the slope, culs-de-sac on the terraces.
// On gentle ground the same field gives a loose grid that leans on the land, the streams and the main roads. The drawing is done in gen/lib/street-hillside.mjs.
import { ROADS as R } from '../../core/constants.js';
import { polyLen } from '../../core/geo.js';
import { contourNet, byGrade } from '../lib/street-hillside.mjs';
import { USES } from '../../src/buildings/uses.js';
const NAMES = {
  54: [
    ['汤之坂', '汤本坂', '湯煙坂'],
    ['溪流通', '汤治场道'],
  ],
  55: [
    ['日向坂', '见晴坂', '桐谷坂', '异人坂', '石垣坂'],
    ['南荘通', '展望台通', '山手通'],
  ],
  58: [
    ['扶梯街', '云径', '石板坂', '宝灵坂'],
    ['半山道', '干德通', '列堤通'],
  ],
  65: [
    ['水车坂', '棚田坂', '地藏坂', '峠口坂'],
    ['谷川道', '西谷旧道', '里见通'],
  ],
  82: [
    ['鹭见坂', '望湾坂', '白鹭坂', '风见坂', '潮见坂', '茶屋坂'],
    ['丘上通', '湾景通', '松风通'],
  ],
  96: [
    ['泉坂', '鹰取坂', '菅生坂', '薬师坂'],
    ['菅生旧道', '山麓通', '谷户道'],
  ],
};
/** A main street does not end blind: cuts the loose ends back to the last junction. False when too little stays. */
function trim(l) {
  const J = l.J.slice().sort((a, b) => a - b);
  if (J.length < 3) return false;
  const a = l.ends?.[0] ? 0 : J[0],
    b = l.ends?.[1] ? l.len : J[J.length - 1];
  if (b - a < 200 || b - a < l.len * 0.6) return false;
  l.pts = l.P.filter((_, i) => l.S[i] >= a - 4 && l.S[i] <= b + 4);
  return l.pts.length > 5;
}
export function generate(sb, kit) {
  const { rng, d } = sb,
    p = d.p ?? 0.5,
    town = sb.zone === 'SUBURB' || sb.zone === 'RES_LOW',
    onsen = d.id === 54,
    rich = !town && p > 0.7,
    k = rng.f(0.97, 1.1);
  const o = {
    sep: [(town ? 68.5 : rich ? 72 : 71) * k, (rich ? 64 : 61) * k],
    block: [(town ? 114 : 112) * k, 104 * k],
    cross: [0.12, 0.5],
    joinEnds: town ? 0.55 : 0.5,
    culs: rich ? 0.22 : 0.15,
    minLen: 64,
    along: 0.08,
    climb: 0.092,
    flip: [150, 250],
    cliff: 0.42,
    spine: town ? 17 : 20,
    spineGap: town ? 330 : 380,
    maxLen: 1500,
    field: { axis: town ? 0.34 : 0.22, wave: town ? 0.46 : 0.3 },
  };
  if (!sb.gates.length && !sb.sides.some((s) => (s.t === 'road' && s.open) || (s.t === 'land' && s.id !== 'none')))
    return { lines: [], noEdge: true }; // forest on all sides, no way in
  if (sb.area < 9000) return tiny(sb, kit);
  const slim = (2 * sb.area) / polyLen([...sb.poly, sb.poly[0]]);
  if (slim < 300 || onsen) o.field.rim = [150, 2.6]; // a valley: the streets run along its floor
  if (onsen)
    Object.assign(o, {
      sep: [47 * k, 43 * k],
      block: [76 * k, 62 * k],
      cross: [0.2, 0.5],
      joinEnds: 0.7,
      minLen: 48,
      spine: 9,
      spineGap: 200,
    }); // narrow lanes between the inns
  const N = contourNet(sb, o),
    out = [],
    names = NAMES[d.id] || [[], []],
    nm = [names[0].slice(), names[1].slice()],
    take = (l) => (l.length ? l.splice(Math.floor(rng.next() * l.length), 1)[0] : undefined);
  // ---- which streets are the important ones: the climbing roads, and the longest contour streets, well apart
  const big = N.lines
      .filter((l) => l.k === 'line' && l.edge !== 'canal' && l.edge !== 'land' && l.len > 260 && N.car(l))
      .sort((a, b) => b.len - a.len),
    main = [];
  for (const l of big) {
    if (!trim(l)) continue;
    if (main.length >= N.land.land / 1.5e5) break;
    if (
      main.some((m) =>
        m.P.some(
          (q, i) => i % 6 === 0 && l.P.some((r, j) => j % 6 === 0 && Math.hypot(q[0] - r[0], q[1] - r[1]) < 170),
        ),
      )
    )
      continue;
    main.push(l);
  }
  let left = Math.floor(N.land.land / 7e5),
    i = 0;
  for (const l of N.lines) {
    const n = polyLen(l.pts),
      both = !l.ends || (l.ends[0] && l.ends[1]);
    let q;
    if (l.k === 'climb') {
      const steep = l.steep > 0.25;
      q =
        left > 0 && l.steep < 0.04 && n > 420
          ? (left--, { cls: R.COLLECTOR, sw: 2 })
          : { cls: steep ? R.LANE : R.STREET, ...(steep ? { w: 5.5 } : { sw: town ? 1.5 : 2 }) };
      q.pr = 30;
      q.stairs = false;
      if (n > 200 && (steep || rng.chance(0.6))) q.name = take(nm[0]);
    } else if (l.path) q = { cls: R.PEDESTRIAN, w: 3, pr: 6, x: { kind: 'greenway' } };
    else if (l.edge === 'canal')
      q = { cls: R.LANE, w: 5, pr: 18, x: { tree: 'sakura' }, name: n > 300 ? take(nm[1]) : undefined };
    else if (l.edge) {
      for (const r of byGrade(N.land, l.pts))
        out.push({
          ...(r.g === 2
            ? { cls: R.STAIR, w: 3 }
            : r.g || l.edge !== 'land'
              ? { cls: R.LANE, w: 5 }
              : { cls: R.STREET, sw: 1.5 }),
          pr: 24,
          stairs: false,
          pts: r.pts,
        });
      continue;
    } // along the next quarter, parks and water: as wide as the slope allows
    else if (main.includes(l))
      q = {
        cls: R.STREET,
        sw: rich ? 2 : 1.5,
        pr: 20,
        name: main.indexOf(l) < 2 ? take(nm[1]) : undefined,
        ...(rich && main.indexOf(l) === 0 ? { x: { tree: 'sakura' } } : {}),
      };
    else if (!N.car(l))
      q = { cls: R.PEDESTRIAN, w: rng.f(2.6, 3.4), pr: 8 }; // a terrace that only people on foot reach
    else {
      i++;
      q =
        both && !l.edge && l.J.length > 3 && rng.chance(0.32)
          ? { cls: R.LANE, w: rng.f(4, 4.4), lf: 1, lb: 0 }
          : { cls: R.LANE, w: rng.f(4, 5.3) };
      q.pr = 10;
      if (q.lb === 0 && i % 2) l.pts = l.pts.slice().reverse();
    }
    out.push({ ...q, pts: l.pts });
  }
  let s = 0;
  for (const q of N.links) {
    const foot = q.a.path || q.b?.path || !N.car(q.a) || (q.b && q.b.k !== 'side' && !N.car(q.b));
    let l;
    if (q.steep) l = { cls: R.STAIR, w: q.gate ? 3 : rng.f(2, 3.4), pr: 4 };
    else if (q.wet) l = { cls: R.STREET, sw: 1.5, pr: 9 };
    else if (foot)
      l = q.gr < 0.06 ? { cls: R.PEDESTRIAN, w: rng.f(2.2, 3), pr: 2 } : { cls: R.STAIR, w: rng.f(2, 3), pr: 3 };
    else if (q.gate)
      l = q.gr < 0.07 && rng.chance(0.3) ? { cls: R.STREET, sw: 1.5, pr: 12 } : { cls: R.LANE, w: 5, pr: 12 };
    else {
      const v = rng.next();
      s++;
      l =
        v < 0.26
          ? { cls: R.LANE, w: rng.f(4, 4.4), lf: 1, lb: 0, pr: 3 }
          : v < 0.72
            ? { cls: R.LANE, w: rng.f(4, 5), pr: 4 }
            : { cls: R.ALLEY, w: rng.f(2.9, 3.6), lf: 1, lb: 1, pr: 1 };
    }
    const [a, b] = q.pts,
      m = q.gate || q.wet ? 0 : rng.sign() * (q.steep ? rng.f(0, 0.11) : rng.f(0.045, 0.135)) * q.L,
      pts =
        q.steep && Math.abs(m) > 2
          ? [a, [(a[0] + b[0]) / 2 - ((b[1] - a[1]) / q.L) * m, (a[1] + b[1]) / 2 + ((b[0] - a[0]) / q.L) * m], b]
          : Math.abs(m) > 1
            ? [0, 0.25, 0.5, 0.75, 1].map((t) => {
                const h = 4 * t * (1 - t) * m;
                return [
                  a[0] + (b[0] - a[0]) * t - ((b[1] - a[1]) / q.L) * h,
                  a[1] + (b[1] - a[1]) * t + ((b[0] - a[0]) / q.L) * h,
                ];
              })
            : [a, b];
    if (l.lb === 0 && s % 2) pts.reverse();
    out.push({ ...l, pts });
  }
  for (const r of N.ramps) out.push({ cls: R.LANE, w: 4.8, pr: 16, stairs: false, pts: r });
  for (const c of N.culs)
    out.push({
      ...(c.L > 34 ? { cls: R.LANE, w: 4.6 } : { cls: R.ALLEY, w: rng.f(3, 3.8), lf: 1, lb: 1 }),
      pts: c.pts,
    });
  if (out.length < 1 && sb.area > 9000) return tiny(sb, kit);
  return { lines: out, noEdge: true, minLen: 17, minDead: 20, acute: 0.56, minBlock: 420, minThick: 12 };
}
/** Leftover pieces between main roads: one or two lanes across, or none. */
function tiny(sb, kit) {
  return {
    lines:
      sb.area < 5200
        ? []
        : kit
            .subdivide(sb, { tu: 105, tv: 58, ang: null, regular: 0, jitter: 0.15, bend: 0.5, cls: () => R.LANE })
            .lines.map((l) => ({ ...l, w: 5 })),
    noEdge: true,
  };
}

/** Lots. Gentle blocks are ordinary quarters (kernel). On a slope every street has one row of houses, those below it stand on basements, those above it behind retaining walls; the bank between two rows stays green.
 *  In the hot spring town big inns stand along the stream and the main road; rich quarters have villas with gardens. */
export function layoutBlock(b, kit, { fill, dims }) {
  if (b.mode !== 0 || b.use || b.area < 500 || !['HILLSIDE', 'SUBURB', 'RES_LOW'].includes(b.zone)) return false;
  const { rng } = b,
    onsen = b.dist === 54;
  let lo = 1e9,
    hi = -1e9;
  for (const p of b.poly) {
    if (p[2] < lo) lo = p[2];
    if (p[2] > hi) hi = p[2];
  }
  const steep = (hi - lo) / Math.max(12, b.thick),
    rich = b.int > 0.7 || b.dist === 55 || b.dist === 58,
    S0 = b.sides.filter((s) => s.open && s.L > 9).sort((p, q) => q.weight - p.weight);
  if (!S0.length) return false;
  if (onsen && b.area > 1400 && b.thick > 22)
    for (let i = 0, n = b.area > 6000 ? 2 : 1; i < n; i++)
      if (rng.chance(0.5))
        b.special('hotel', USES.hotel.r, { w: rng.f(24, 42), d2: rng.f(20, 28), on: 'main', zone: 'RESORT' });
  if (steep < 0.13 && !(rich && b.zone === 'HILLSIDE')) {
    if (!onsen) return false;
    fill(b);
    return true;
  }
  b.kind = 4;
  const one = steep > 0.2;
  for (const s of S0) {
    if (s.kind === 'street' && s.cls === R.STAIR && s.L < 30) continue;
    const main = s.cls <= R.COLLECTOR,
      tab = main ? 'BAND_LOW' : b.zone,
      D = dims(tab, b.int, s.cls, rng, b.thick),
      wide = main ? 1 : rich ? rng.f(1.15, 1.5) : 1;
    b.row(
      s,
      (k, r) => {
        const q = D.next(k, r);
        return {
          ...q,
          w: main ? q.w : Math.min(18.8, q.w * wide),
          d: Math.min(q.d * (rich ? 1.12 : 1), one ? 15 : 17.5),
        };
      },
      { w: D.min.w * (rich && !main ? 1.15 : 1), d: Math.min(D.min.d, 14) },
      {
        dmax: one ? 16 : 18.5,
        half: true,
        rear: null,
        gap: main ? null : rich ? [1.2, 3.4] : [0.5, 1.8],
        inset: main ? 0 : 1.3,
        skip: s.cls === R.STAIR ? 0.3 : one ? 0.09 : 0.04,
        on: () => ({ zone: main ? 'MIXED' : b.zone, tab, ...(one ? { fixed: 1 } : {}) }),
      },
    );
  }
  if (!b.lots.length) return false;
  return true;
}
