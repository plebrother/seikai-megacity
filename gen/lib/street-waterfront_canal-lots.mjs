// Lots of the pattern waterfront_canal.
//   towers (RES_HIGH)      one housing project per block: lots of 45 to 72 x 42 to 60 m with podium, garage and garden, staggered between the streets, 25 to 35 % of the block; the side of the promenade stays free but for
//                          small cafes; the wind goes through gaps of at least 24 m between two towers
//   old canal (WATERFRONT) warehouses in rows wall to wall along the promenade, front to the water, two to four floors; courts behind them; new blocks of six floors and more on the side of the streets
import { ROADS as R, BFLAG } from '../../core/constants.js';
import { USES } from '../../src/buildings/uses.js';
import { mainness } from './parcel-kit.mjs';
import { place } from './street-london_crescent-lots.mjs';
const OLD = new Set([83]),
  PROM = (s) => s.x === 'promenade';

export function layoutBlock(b, kit, { fill, dims }) {
  if (b.mode !== 0 || b.use === 1) return false;
  const { rng } = b,
    S = b.sides.filter((s) => s.open && s.L > 8),
    wet = S.filter(PROM),
    dry = S.filter((s) => !PROM(s)),
    near = (role) => b.areas.find((a) => a.role === role && b.inside(a.x, a.z));
  if (b.area < 700 || b.thick < 12) return false;
  if (b.zone === 'RES_HIGH') return towers(b, wet, dry, near, fill);
  if (b.zone === 'WATERFRONT') return quay(b, wet, dry, near, dims);
  return false;
}
/** A supermarket: one floor, car park beside it. */
function market(b) {
  const q = b.spot({ w: [38, 56, 74], d: [30, 42, 54], on: 'main' });
  if (
    !q ||
    !b.putStrip(q.strip, q.d, {
      side: q.side,
      a: q.a,
      b: q.b,
      flags: q.flags,
      zone: 'MIXED',
      tab: 'BAND_SUB',
      fl: 2,
      fixed: 1,
      maxFront: 5,
      maxDrop: 9,
    })
  )
    return;
  b.special('carpark', USES.carpark.r, { w: 38, d2: 32, on: 'main' });
}

function towers(b, wet, dry, near, fill) {
  const { rng, area: A } = b;
  b.kind = 4;
  if (!dry.length || A < 2200 || b.thick < 24) return (fill(b), true);
  if (near('super') && b.use !== 2) market(b);
  // cafes and pavilions along the promenade, wide gaps between them
  for (const s of wet)
    if (s.L > 40)
      place(b, s, rng.f(19, 27), () => rng.f(14.5, 18), [12.5, 14.2], {
        gap: () => rng.f(5, 9),
        skip: 0.52,
        on: () => ({ zone: 'WATERFRONT', tab: 'WATERFRONT', fl: rng.i(1, 2), fixed: 1 }),
      });
  // shops on the ground floor of a long low building along the main road
  const main = dry.find((s) => mainness(s.cls) === 1 && s.L > 60);
  if (main && b.thick > 60 && rng.chance(0.5)) {
    const st = b.spot({ w: [28, 44, 60], d: [18, 22, 26], on: 'main' });
    if (st && mainness(st.side.cls) === 1)
      b.putStrip(st.strip, st.d, {
        side: st.side,
        a: st.a,
        b: st.b,
        flags: st.flags,
        zone: 'MIXED',
        tab: 'BAND_HI',
        fl: rng.i(2, 4),
        fixed: 1,
      });
  }
  const land = b.use === 2 ? A - b.covered() : A,
    n = Math.max(1, Math.round((land * 0.33) / 3000)),
    done = [];
  for (let k = 0; k < n; k++) {
    const w = Math.min(75, rng.f(48, 72)),
      d = rng.f(42, 58);
    let best = null;
    for (const s of dry)
      for (const g of b.gaps(s, 32, 36, 4))
        for (const t of [0.04, 0.27, 0.5, 0.73, 0.96]) {
          const W = Math.min(w, g[1] - g[0]),
            a = g[0] + (g[1] - g[0] - W) * t,
            st = b.strip(s, a, a + W, 200);
          if (!st || st.w < 35 || st.free < 32) continue;
          const D = Math.min(d, st.free - (st.free > d + 12 ? 0 : 3)),
            off = st.free > D + 22 ? rng.f(2, 7) : 0,
            cx = st.x0 + (st.ux * st.w) / 2 + st.nx * D * 0.5,
            cz = st.z0 + (st.uz * st.w) / 2 + st.nz * D * 0.5;
          let v = 90;
          for (const q of done)
            v = Math.min(v, Math.hypot(q.x - cx, q.z - cz) - (Math.hypot(q.w, q.d) + Math.hypot(W, D)) * 0.36);
          if (done.length && v < 22) continue;
          const u = v + s.weight * 0.12 + (W * D) / 130 + rng.f(0, 12);
          if (!best || u > best.u) best = { u, st, D, s, a, W, off };
        }
    if (!best) break;
    const l = b.putAt(best.st, 0, best.st.w, best.off, best.off + best.D, {
      side: best.s,
      a: best.a,
      b: best.a + best.W,
      flags: b.corner(best.s, best.a, best.a + best.W),
      tower: 1,
      zone: 'RES_HIGH',
      tab: 'RES_HIGH',
      fixed: 1,
      maxFront: 5,
      maxDrop: 10,
    });
    if (l) done.push(l);
    else done.push({ x: best.st.x0, z: best.st.z0, w: 10, d: 10 });
  }
  if (!b.lots.some((l) => l.tower) && b.use !== 2) {
    fill(b);
    return true;
  }
  if (rng.chance(0.45)) b.special('carpark', USES.carpark.r, { w: 36, d2: 28, on: 'calm' });
  if (A > 11000 && rng.chance(0.07))
    b.special('kindergarten', USES.kindergarten.r, { w: 34, d2: 30, on: 'calm', zone: 'CIVIC' });
  // gardens and a play ground in the middle
  for (const q of b.voids(24, 100, 2)) {
    const t = q.d > q.w,
      w = (t ? q.d : q.w) - 3,
      d = (t ? q.w : q.d) - 3;
    if (w < 26 || d < 21) continue;
    b.put(
      { x: q.x, z: q.z, yaw: t ? q.yaw + Math.PI / 2 : q.yaw, w: Math.min(w, 84), d: Math.min(d, 60) },
      {
        flags: BFLAG.INNER,
        use: rng.chance(0.08) && w > 34 && d > 28 ? 'sports' : 'garden_square',
        zone: 'RES_HIGH',
        fixed: 1,
        maxFront: 5,
        maxDrop: 8,
      },
    );
  }
  return true;
}

function quay(b, wet, dry, near, dims) {
  const { rng } = b,
    old = OLD.has(b.dist);
  b.kind = 0;
  if (near('super') && b.use !== 2) market(b);
  // the old warehouses, front to the water; every hundred metres a passage. A third of the quays was built new.
  for (const s of wet)
    if (s.L > 16) {
      const n = Math.max(1, Math.round(s.L / rng.f(70, 120)));
      for (let k = 0; k < n; k++) {
        const a = (s.L * k) / n + (k ? rng.f(2, 4) : 0),
          e = (s.L * (k + 1)) / n,
          fresh = !old && rng.chance(0.34),
          w = fresh ? rng.f(30, 48) : rng.f(15, 25),
          d = fresh ? rng.f(28, 38) : rng.f(23, 32),
          fl = rng.i(2, 4);
        place(b, s, w, () => d, [12.4, 14.4], {
          from: a,
          to: e,
          inset: 0,
          group: 4,
          gap: fresh ? () => rng.f(3, 7) : null,
          on: () => ({ zone: 'WATERFRONT', tab: 'WATERFRONT', fl: fresh ? rng.i(5, 10) : fl, fixed: 1 }),
        });
      }
    }
  // courts between the sheds: workshops, small breweries, galleries
  for (const s of dry)
    if (s.x === 'mews' || s.x === 'mall')
      place(b, s, rng.f(13, 18), () => rng.f(15, 21), [12.2, 14.2], {
        gap: () => rng.f(0.1, 1.2),
        inset: 0.6,
        skip: 0.06,
        on: () => ({ zone: 'WATERFRONT', tab: 'WATERFRONT', fl: rng.i(1, 3), fixed: 1 }),
      });
  for (const s of dry.filter((q) => q.x !== 'mews' && q.x !== 'mall').sort((p, q) => q.weight - p.weight)) {
    const main = mainness(s.cls) >= 0.75,
      n = Math.max(1, Math.round(s.L / rng.f(60, 110)));
    for (let k = 0; k < n; k++) {
      const small = rng.chance(old ? 0.62 : 0.34) && !main,
        w = small ? rng.f(12.5, 19) : rng.f(24, old ? 38 : 48),
        d = small ? rng.f(16, 24) : rng.f(26, old ? 34 : 42),
        lo = small || old ? 2 : 4,
        hi = small ? 4 : old ? 6 : main ? 13 : 10;
      place(b, s, w, () => d * rng.f(0.92, 1.05), [12.2, 14.2], {
        from: (s.L * k) / n,
        to: (s.L * (k + 1)) / n,
        gap: () => (small ? rng.f(0.1, 1) : rng.f(2, 6)),
        inset: 1.2,
        skip: 0.04,
        on: () => ({ zone: 'WATERFRONT', tab: 'WATERFRONT', fl: rng.i(lo, hi) }),
      });
    }
  }
  // the middle: car parks, courts with trees
  if (b.area - b.covered() > 900)
    for (const q of b.voids(17, 90, 3)) {
      const t = q.d > q.w,
        w = (t ? q.d : q.w) - 2,
        d = (t ? q.w : q.d) - 2,
        u = rng.next(),
        use = w > 27 && d > 21 && u < 0.45 ? 'garden_square' : 'carpark',
        r = USES[use].r;
      if (w < r[0] + 6 || d < r[2]) continue;
      b.put(
        { x: q.x, z: q.z, yaw: t ? q.yaw + Math.PI / 2 : q.yaw, w: Math.min(w, r[1]), d: Math.min(d, r[3]) },
        { flags: BFLAG.INNER, use, zone: 'WATERFRONT', fixed: 1, maxFront: 5, maxDrop: 8 },
      );
    }
  void dims;
  void R;
  return true;
}
