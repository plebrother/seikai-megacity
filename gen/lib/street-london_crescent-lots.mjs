// Lots of the pattern london_crescent. One row = one terrace id = one kind of house (table TERRACE); a side of a block has one to three rows of 60 to 160 m.
//   garden squares and the lawns of the crescents are blocks of their own: a garden lot (use garden_square) or a park of the pocket designs
//   order inside a block: church at the end of a view, mews houses, corner houses (mansion flats, pubs), shops of the high street, terraces, villas at the ends of the rows, communal garden in the middle
//   the garden suburb (RES_LOW): detached and paired houses with hedges, villas of the 1920s around crescents and greens, tennis courts inside deep blocks
import { ROADS as R, BFLAG } from '../../core/constants.js';
import { closestOnLine } from '../../core/geo.js';
import { hashN } from '../../core/rng.js';
import { mainness } from './parcel-kit.mjs';
const clampN = (v, a, b) => (v < a ? a : v > b ? b : v),
  HOME = new Set(['RES_MID', 'RES_HIGH', 'MIXED', 'RES_LOW', 'SUBURB', 'HILLSIDE']),
  LOW = new Set(['RES_LOW', 'SUBURB', 'HILLSIDE']);

export function layoutBlock(b, kit, { fill, dims }) {
  if (b.mode !== 0 || b.use === 1) return false;
  const { rng } = b,
    own = b.lots.length,
    A = b.areas,
    has = (role) => A.find((a) => a.role === role && b.inside(a.x, a.z)),
    low = LOW.has(b.zone);
  // ---- gardens that are a block of their own
  const sq = b.area < 16000 && has('square'),
    lawn = b.area < 15000 && has('lawn');
  if ((sq || lawn) && b.use !== 2 && b.G) {
    b.kind = 4;
    if (own) return true;
    if (sq && b.thick > 24) {
      const l = b.whole({
        w: [25, 110],
        d: [20, 80],
        share: 0.45,
        use: 'garden_square',
        zone: low ? 'RES_MID' : b.zone,
        fixed: 1,
        maxFront: 5,
        maxDrop: 8,
      });
      if (l) return true;
    }
    b.use = 1;
    b.kind = 7;
    return true;
  }
  if (b.area < 420 || b.thick < 10) return false;
  // ---- churches
  const top = has('hilltop');
  if (
    top &&
    b.put(
      { x: top.x, z: top.z, yaw: top.yaw, w: 24, d: 38 },
      { use: 'church', zone: 'MIXED', flags: BFLAG.INNER, fixed: 1, maxFront: 5, maxDrop: 9 },
    )
  ) {
    b.kind = 4;
    for (const s of b.sides) if (s.open && s.cls <= R.AVENUE && s.L > 20) row(b, s, 'main', dims, 17);
    return true;
  }
  const ch = A.find((a) => a.role === 'church' && b.inside(a.x, a.z));
  if (ch) {
    let s = null,
      d = 14;
    for (const q of b.sides)
      if (q.open) {
        const v = closestOnLine(q.pts, ch.x, ch.z).d;
        if (v < d) {
          d = v;
          s = q;
        }
      }
    if (s) {
      const m = b.arcAt(s, ch.x, ch.z);
      for (const [w, dp] of [
        [25, 38],
        [20, 30],
        [16, 23],
      ]) {
        const a = m - w / 2,
          e = m + w / 2;
        if (a < 0 || e > s.L) continue;
        const st = b.strip(s, a, e, 90);
        if (
          st &&
          st.free > dp + 1 &&
          b.putStrip(st, dp, {
            side: s,
            a,
            b: e,
            flags: b.corner(s, a, e),
            use: 'church',
            zone: 'MIXED',
            inset: 2,
            fixed: 1,
            maxFront: 5,
            maxDrop: 9,
          })
        )
          break;
      }
    }
  }
  const S = b.sides.filter((s) => s.open && s.L > 7),
    high = (s) => {
      if (s.x === 'market') return true;
      const p = b.at(s, s.L / 2),
        q = b.at(s, s.L * 0.15);
      return A.some(
        (a) => a.role === 'high' && closestOnLine(a.pts, p[0], p[1]).d < 13 && closestOnLine(a.pts, q[0], q[1]).d < 13,
      );
    };
  // ---- mews houses: small, two floors, garage doors below
  for (const s of S)
    if (s.x === 'mews' && s.L > 9) {
      const d0 = Math.min(10.5, b.thick * 0.4);
      if (d0 < 7.2) continue;
      let k = 0;
      const w0 = rng.f(5.4, 7.4);
      place(b, s, w0, () => d0, [4.6, 7.2], {
        skip: 0.06,
        on: () => ({
          zone: low ? 'RES_MID' : 'MIXED' === b.zone ? 'MIXED' : 'RES_MID',
          tab: 'TERRACE',
          fl: k++ % 7 === 6 ? 3 : 2,
          fixed: 1,
        }),
      });
    }
  if (!HOME.has(b.zone)) {
    fill(b);
    return true;
  }
  b.kind = b.zone === 'MIXED' ? 0 : 4;
  const lines = S.filter((s) => s.x !== 'mews')
    .map((s) => ({ s, t: high(s) ? 'high' : mainness(s.cls) === 1 ? 'main' : 'home' }))
    .sort((p, q) => (q.t !== 'home') - (p.t !== 'home') || q.s.L - p.s.L);
  if (low) return suburb(b, lines, A, dims);
  // ---- corner houses
  for (const { s, t } of lines)
    for (const e of [0, 1]) {
      const n = e ? s.next : s.prev;
      if (!n?.open || n.x === 'mews' || n.L < 14 || s.L < 50 || (t === 'home' && s.L < n.L)) continue;
      const big = t !== 'home' || mainness(n.cls) >= 0.75 || s.W > 14,
        u = rng.next(),
        k = u < (big ? 0.42 : 0.1) && b.thick > 36 ? 'flats' : u > (b.zone === 'MIXED' ? 0.5 : 0.8) ? 'pub' : '';
      if (!k) continue;
      const w = k === 'flats' ? rng.f(18, 28) : rng.f(7.5, 11),
        d = k === 'flats' ? rng.f(24, 31) : rng.f(13, 18),
        a = e ? s.L - w : 0,
        st = b.strip(s, a, a + w, 80);
      if (!st || st.free < d + 9) continue;
      b.putStrip(st, d, {
        side: s,
        a,
        b: a + w,
        flags: b.corner(s, a, a + w),
        fixed: 1,
        zone: k === 'pub' ? 'MIXED' : 'RES_MID',
        tab: k === 'pub' ? 'SHOP' : 'BAND_MID',
        fl: k === 'pub' ? rng.i(3, 4) : rng.i(5, 7),
      });
    }
  for (const { s, t } of lines) if (t !== 'home') row(b, s, t, dims, b.thick > 40 ? 26 : 18);
  const long = Math.max(...lines.map((l) => l.s.L));
  let i = 0;
  for (const { s, t } of lines)
    if (t === 'home') {
      i++;
      const end = s.L < 82 && s.L < long * 0.62;
      if (end && rng.chance(0.55)) {
        place(b, s, rng.f(9.5, 14), () => rng.f(17, 22), [7.6, 12], {
          gap: () => rng.f(1, 2.6),
          inset: 1.4,
          on: () => ({ zone: 'RES_MID', tab: 'TERRACE', fl: rng.i(2, 4) }),
        });
      } else terrace(b, s, i);
    }
  court(b, false);
  return true;
}
/** Houses side by side along a street. Several of them share one straight front where the street bends little, so that a row stays closed on the inside of a curve too (single lots would overlap at the back there).
 *  w: width, d(k): depth, min: [w, d], o: from, to, gap: () => free metres between houses, skip, group: most houses on one line, keep: depth left behind, on(k) -> options of put(). Returns the number of houses. */
export function place(
  b,
  s,
  w,
  d,
  min,
  { from = 0, to = 1e9, gap = null, inset = 0, skip = 0, group = 9, keep = 0, on = () => ({}) } = {},
) {
  const { rng } = b;
  let made = 0,
    k = 0;
  // inside of a tight curve: shallower houses, or the gaps between their fronts would be wide
  {
    const A = b.at(s, s.L * 0.1),
      B = b.at(s, s.L * 0.2),
      C = b.at(s, s.L * 0.8),
      D = b.at(s, s.L * 0.9),
      t = Math.atan2(D[1] - C[1], D[0] - C[0]) - Math.atan2(B[1] - A[1], B[0] - A[0]),
      turn = t - Math.round(t / 6.283185) * 6.283185;
    if (turn > 0.05 && (s.L * 0.7) / turn < 230) {
      const f = d;
      d = (i) => Math.max(min[1], f(i) * clampN((s.L * 0.7) / turn / 230, 0.52, 1));
    }
  }
  for (const G of b.gaps(s, min[1], min[0])) {
    const g0 = Math.max(G[0], from),
      g1 = Math.min(G[1], to),
      len = g1 - g0;
    if (len < min[0]) continue;
    let N = Math.max(1, Math.round(len / w));
    if (len / N < min[0] && N > 1) N--;
    const ww = len / N;
    let a = g0,
      left = N;
    while (left > 0) {
      let n = Math.min(left, gap ? 1 : group),
        st = null;
      for (; n > 0; n--) {
        st = b.strip(s, a, Math.min(s.L, a + n * ww), 100);
        if (!st || n === 1) break;
        let dev = 0;
        for (let i = 0; i < s.pts.length; i++)
          if (s.s[i] > a && s.s[i] < a + n * ww)
            dev = Math.max(dev, st.bulge - ((s.pts[i][0] - st.x0) * st.nx + (s.pts[i][1] - st.z0) * st.nz));
        if (dev < 0.55 && st.bulge < 0.55) break;
      }
      n = Math.max(1, n);
      if (!st || st.w < min[0] * 0.8) {
        a += n * ww;
        left -= n;
        continue;
      }
      const u = st.w / n;
      for (let i = 0; i < n; i++, k++) {
        if (skip && rng.chance(skip)) continue;
        const d0 = d(k),
          f = b.clear(st.x0 + st.ux * i * u, st.z0 + st.uz * i * u, st.ux, st.uz, st.nx, st.nz, u, 100),
          T = f - keep;
        let D = T <= d0 * 1.22 ? T : T < d0 * 2 + 3 ? T / 2 : d0;
        if (keep && D < min[1]) D = f;
        if (D < min[1]) continue;
        D = Math.min(D, d0 * 1.22);
        const p = a + i * ww,
          q = p + ww,
          o = {
            side: s,
            a: p,
            b: Math.min(s.L, q),
            flags: b.corner(s, p, Math.min(s.L, q)),
            inset: inset ? rng.f(0, inset) : 0,
            ...on(k),
          },
          t = gap ? Math.min(gap(), u - min[0]) / 2 : 0;
        let ok = null;
        for (const [l, r, z] of [
          [t, t, 1],
          [t + 0.35, t, 1],
          [t + 0.9, t, 1],
          [t + 0.5, t + 0.5, 0.8],
          [t + 1.6, t, 0.8],
          [t, t + 1.2, 0.8],
          [t + 1, t + 1, 0.62],
        ]) {
          if (u - l - r < min[0] * 0.96 || D * z < min[1]) continue;
          if ((ok = b.putAt(st, i * u + Math.max(0, l), (i + 1) * u - Math.max(0, r), 0, D * z, o))) break;
        }
        if (ok) made++;
      }
      a += n * ww;
      left -= n;
    }
  }
  return made;
}
/** Lots along the high street (shops with flats above) and along the main roads. */
function row(b, s, t, dims, dmax) {
  const { rng } = b;
  if (t === 'high') {
    const w = rng.f(5.4, 7);
    place(b, s, rng.chance(0.25) ? w * 1.5 : w, () => Math.min(rng.f(20, 26), dmax), [4.8, 12], {
      inset: 0.25,
      on: () => ({ zone: 'MIXED', tab: 'SHOP', fl: rng.weighted([3, 4, 5], [4, 5, 2]) }),
    });
    return;
  }
  const D = dims('BAND_MID', b.int, s.cls, rng, b.thick * 1.7);
  b.row(s, D.next, D.min, { dmax, keep: 16, on: () => ({ zone: 'MIXED', tab: 'BAND_MID' }) });
}
/** One to three terraces along a street: equal lots, one design each. */
function terrace(b, s, i) {
  const { rng } = b,
    n = Math.max(1, Math.round(s.L / rng.f(85, 165)));
  let a = 0;
  for (let k = 0; k < n; k++) {
    const e = k === n - 1 ? s.L : a + (s.L / n) * rng.f(0.85, 1.15),
      id = hashN(b.k, i, k, 77),
      w = rng.f(5.5, 7.5),
      d = rng.f(26, 30),
      shop = b.zone === 'MIXED' && rng.chance(0.4),
      fl = rng.weighted([3, 4, 5], b.int > 0.68 ? [3, 5, 2.4] : [5, 4, 0.8]);
    place(b, s, w, () => (shop ? 22 : d), [4.8, 13], {
      from: a,
      to: e,
      on: () =>
        shop
          ? { zone: 'MIXED', tab: 'SHOP', fl: rng.i(3, 5) }
          : { zone: b.zone === 'MIXED' ? 'RES_MID' : b.zone, tab: 'TERRACE', terrace: id, fl, fixed: 1 },
    });
    a = e;
  }
}
/** Garden behind the houses that belongs to all of them, a tennis club in the suburb. */
function court(b, low) {
  const { rng } = b;
  if (b.area - b.covered() < 900) return;
  for (const q of b.voids(20, 112, 3)) {
    const turn = q.d > q.w,
      w = (turn ? q.d : q.w) - 2,
      d = (turn ? q.w : q.d) - 2;
    if (w < 26 || d < 21) continue;
    const play = low && w > 32 && d > 27 && rng.chance(0.13),
      use = play
        ? 'sports'
        : low
          ? rng.chance(0.13)
            ? 'allotment'
            : rng.chance(0.2)
              ? 'garden_square'
              : ''
          : 'garden_square';
    if (!use || (!low && rng.chance(0.12))) continue;
    b.put(
      {
        x: q.x,
        z: q.z,
        yaw: turn ? q.yaw + Math.PI / 2 : q.yaw,
        w: Math.min(w, use === 'allotment' ? 58 : 108),
        d: Math.min(d, use === 'allotment' ? 48 : 78),
      },
      { flags: BFLAG.INNER, use, zone: b.zone, fixed: 1, maxFront: 5, maxDrop: 8 },
    );
  }
}
/** The garden suburb: plots of 10 to 16 x 19 to 27 m, villas and pairs of cottages around the crescents and greens, shops only along the high street. */
function suburb(b, lines, A, dims) {
  const { rng } = b,
    near = (s, d) => {
      const p = b.at(s, s.L / 2);
      return A.some((a) =>
        a.role === 'crescent'
          ? closestOnLine(a.pts, p[0], p[1]).d < d * 0.3
          : (a.role === 'square' || a.role === 'lawn' || a.role === 'hilltop') &&
            Math.hypot(a.x - p[0], a.z - p[1]) < d,
      );
    };
  for (const { s, t } of lines)
    if (t === 'high') row(b, s, t, dims, 22);
    else if (t === 'main') {
      const D = dims('BAND_LOW', b.int, s.cls, rng, b.thick * 1.7);
      b.row(s, D.next, D.min, { dmax: D.dmax, keep: 15, on: () => ({ zone: 'MIXED', tab: 'BAND_LOW' }) });
    }
  let i = 0;
  for (const { s, t } of lines)
    if (t === 'home') {
      i++;
      const old = near(s, 105) || rng.chance(0.22),
        deep = b.thick > 44;
      if (old) {
        b.style = 'london';
        const pair = rng.chance(0.5),
          w = pair ? rng.f(8, 9.2) : rng.f(11.5, 15.5),
          id = hashN(b.k, i, 91);
        place(b, s, w, () => rng.f(21, 26), [7.6, 14], {
          group: 2,
          gap: pair ? null : () => rng.f(1.6, 3.4),
          inset: pair ? 0 : 1.6,
          on: (no) => ({
            zone: 'RES_MID',
            tab: 'RES_LOW',
            fl: 2,
            fixed: 1,
            ...(pair ? { terrace: hashN(id, no >> 2) } : {}),
          }),
        });
      } else
        for (let a = 0, n = Math.max(1, Math.round(s.L / rng.f(50, 90))), j = 0; j < n; j++, a += s.L / n)
          place(
            b,
            s,
            rng.pick([10.5, 12.5, 13.5, 14.5, 17]) + rng.f(-0.8, 0.8),
            () => rng.f(deep ? 19 : 15, deep ? 26 : 20),
            [8.6, 12],
            {
              from: a,
              to: a + s.L / n,
              gap: () => rng.f(0.8, 2.6),
              inset: 1.5,
              on: () => ({ zone: 'RES_LOW', tab: 'RES_LOW' }),
            },
          );
    }
  court(b, true);
  return true;
}
