// Lots of the pattern vertical_ladder. Rows of shophouses back to back with a lane of 1.8 to 2.8 m between them; single bays of 4.5 to 5 m, many merged to two to five bays; projects of 25 to 60 m
// that take the whole depth of the block (podium and slim tower); now and then a whole block as one podium. On slopes every lot is a terrace of its own (base height per lot).
import { ROADS as R } from '../../core/constants.js';
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v),
  DENSE = new Set(['VERTICAL', 'MIXED', 'COMMERCIAL', 'RES_MID']),
  D0 = 7.2,
  SLOPE = { maxFront: 3.8, maxDrop: 10 };

export function layoutBlock(b, kit, { voids }) {
  const { rng, zone } = b;
  if (b.mode !== 0 || b.use || !DENSE.has(zone) || b.area < 160 || b.thick < 8) return false;
  const S = b.sides.filter((s) => s.open && s.L > 5).sort((p, q) => q.weight - p.weight);
  if (!S.length) return false;
  const own = zone === 'VERTICAL' ? 1 : 0.62,
    on = () =>
      rng.chance(own) ? { zone: 'VERTICAL', tab: 'VERTICAL' } : { zone, tab: zone === 'RES_MID' ? 'BAND_MID' : zone },
    main = Math.max(...S.map((s) => kit.mainness(s.cls))),
    rich = clamp(b.int * 1.25 - 0.1, 0.15, 1),
    steep = b.G ? Math.max(...b.G.Y) - Math.min(...b.G.Y) : 0,
    busy = S.some((s) => STALL.has(s.x));
  b.kind = 1;
  // ---- a whole block for one company: one podium, several towers
  if (
    !busy &&
    b.area > 1700 &&
    b.area < 9000 &&
    b.thick > 27 &&
    steep < 7 &&
    rng.chance((0.06 + 0.2 * rich) * (main >= 0.75 ? 1.5 : 0.55))
  ) {
    const l = b.whole({
      w: [44, 112],
      d: [30, 80],
      share: 0.42,
      zone: 'VERTICAL',
      tab: 'VERTICAL',
      tower: 1,
      ...SLOPE,
    });
    if (l) {
      for (const s of S) row(b, s, { bay: 4.8, merge: [1, 1, 1, 0.5, 0.3], lane: 0.5, on });
      return true;
    }
  }
  // ---- projects through the whole depth, first at corners of wide streets
  const long = S.reduce((p, q) => (q.L > p.L ? q : p)),
    front = S.filter((s) => s.L > 26 && s.cls !== R.STAIR && s.cls !== R.ALLEY);
  const n = busy
    ? rng.chance(0.3)
      ? 1
      : 0
    : Math.floor((b.area / 3600) * (0.25 + 0.75 * rich) * (main >= 0.75 ? 1.35 : 0.8) + rng.next());
  let made = 0;
  for (let k = 0; k < n + 2 && made < n && front.length; k++) {
    const s = front[k % Math.min(front.length, 2)],
      w = clamp(25 + 32 * rng.next() ** 1.7, 25, 60);
    for (const g of b.gaps(s, 24, 25, 2.5)) {
      const L = g[1] - g[0],
        W = L - w < 11 ? Math.min(L, 62) : w,
        u = rng.next(),
        a = u < 0.38 ? g[0] : u < 0.72 ? g[1] - W : g[0] + (L - W) * rng.f(0.25, 0.75),
        st = b.strip(s, a, a + W, 90);
      if (!st || st.w < 25 || st.free < 24) continue;
      const d = st.free <= 48 ? st.free : rng.f(28, 40);
      if (b.crowded(st, d)) continue;
      if (
        b.putStrip(st, d, {
          side: s,
          a,
          b: a + W,
          flags: b.corner(s, a, a + W),
          fixed: 1,
          tower: 1,
          zone: 'VERTICAL',
          tab: 'VERTICAL',
          inset: rng.chance(0.5) ? rng.f(0.3, 1.6) : 0.05,
          trim: 0.25,
          ...SLOPE,
        })
      ) {
        made++;
        break;
      }
    }
  }
  // ---- the old rows: the long street first, then the one behind it, then what is left at the ends
  const bay = rng.f(4.45, 5.05),
    old = clamp(1.15 - rich * 0.55 - main * 0.15 + (busy ? 0.3 : 0), 0.35, 1.2),
    merge = [1.6 * old, 1, 0.8, 0.55, 0.42].map((v, i) => v * (i ? 1.25 - old * 0.35 : 1)),
    lane = rng.f(1.8, 2.8),
    order = [long, ...S.filter((s) => s !== long)];
  order.forEach((s, i) => row(b, s, { bay, merge, lane, on, first: !i, share: rng.f(0.45, 0.55) }));
  // ---- deep blocks: buildings around inner yards
  if (b.area - b.covered() > 420 && b.thick > 26)
    voids(b, { empty: 0.12, max: 44, count: 5, on: (q) => ({ zone: q.zone, tab: q.tab, ...SLOPE }) });
  return true;
}
const STALL = new Set(['market', 'yokocho', 'arcade']);

/** Lots of whole bays along one street. The first row takes its share of the depth and leaves the lane, later rows build up to it. */
function row(b, s, { bay, merge, lane, on, first = false, share = 0.5 }) {
  const { rng } = b,
    narrow = s.cls === R.STAIR || s.cls === R.ALLEY;
  let made = 0;
  for (const g of b.gaps(s, D0, 4)) {
    const len = g[1] - g[0],
      W = [];
    let sum = 0;
    while (sum < len - bay * 0.4 && W.length < 200) {
      const k = 1 + rng.weighted([0, 1, 2, 3, 4], narrow ? [2, 0.8, 0.4, 0.1, 0] : merge),
        w = bay * k * rng.f(0.985, 1.03);
      W.push(w);
      sum += w;
    }
    if (W.length > 1 && sum - len > W[W.length - 1] * 0.5) sum -= W.pop();
    const f = len / sum;
    let a = g[0];
    const base = rng.f(12.5, 17.5);
    for (const w0 of W) {
      const e = Math.min(g[1], a + w0 * f),
        st = b.strip(s, a, e, 90),
        a0 = a;
      a = e;
      if (!st || st.w < 3.9 || st.free < D0) continue;
      const T = st.free,
        w = st.w;
      let d;
      if (first && T >= 2 * D0 + lane + 1)
        d = T > 53 ? Math.min(base * (w > 14 ? 1.25 : 1), 24) : T < 21 ? T - (w > 9 ? 0 : lane) : (T - lane) * share;
      else if (T > 34) d = Math.min(base * (w > 14 ? 1.2 : 1), 22);
      else d = T - lane > D0 ? Math.min(T - lane, w > 12 ? 30 : 22) : T;
      if (d < D0 || b.crowded(st, d) || (w < 6 && rng.chance(0.012))) continue;
      if (
        b.putStrip(st, d, {
          side: s,
          a: a0,
          b: e,
          flags: b.corner(s, a0, e),
          fixed: 1,
          inset: rng.f(0, w > 9 ? 0.5 : 0.3),
          trim: rng.f(0.02, 0.1),
          ...on(),
          ...SLOPE,
        })
      )
        made++;
    }
  }
  return made;
}
