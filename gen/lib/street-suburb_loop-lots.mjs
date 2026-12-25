// Lots of the planned suburbs (patterns suburb_loop and radial_garden).
//   main road    large shops with their own car park (supermarket, home centre, dealer, family restaurant), between them smaller ones and parking
//   centre       the shopping centre of a neighbourhood at its main entrance: supermarket, car park, clinic, small shops
//   garden       plots of 15 to 22 x 20 to 28 m, villas; elsewhere the usual rows of houses with a second row behind passages where the block is deep
//   farm         single farmhouses along the lanes, greenhouses, allotments, the rest stays field
import { ROADS as R, BFLAG } from '../../core/constants.js';
import { centroid, inPoly } from '../../core/geo.js';
import { hash01 } from '../../core/rng.js';
import { USES } from '../../src/buildings/uses.js';
const SHOPS = new Set(['COMMERCIAL', 'CBD', 'VERTICAL', 'WATERFRONT']);

export function layoutBlock(b, kit, { fill, voids, dims }) {
  if (b.mode !== 0 || b.use === 1) return false;
  const c = centroid(b.poly),
    { rng } = b,
    h = (k) => hash01(Math.round(c[0]), Math.round(c[1]), k),
    near = (role, r) =>
      b.areas.find(
        (a) => a.role === role && a.x !== undefined && (b.inside(a.x, a.z) || Math.hypot(a.x - c[0], a.z - c[1]) < r),
      );
  const plan = b.areas.find((a) => a.role === 'plan' && a.poly && inPoly(a.poly, c[0], c[1])),
    F = b.areas.find((a) => a.role === 'figure'),
    rel = F ? round(F, c[0], c[1]) : 9,
    fig = rel < 1.02;
  if (fig && b.use !== 1 && ['COMMERCIAL', 'MIXED', 'RES_MID'].includes(b.zone)) {
    if (rel < 0.34 && !b.use && b.thick > 11) return village(b, dims, voids);
    b.zone = 'RES_LOW';
    b.kind = 4;
  }
  const garden = b.zone === 'RES_LOW' && (fig || plan?.plan === 'garden');
  // ---- the park in the green of the neighbourhood
  if (
    !b.use &&
    !b.lots.length &&
    b.G &&
    b.area < 26000 &&
    b.areas.some((a) => a.role === 'park' && b.inside(a.x, a.z))
  ) {
    b.use = 1;
    b.kind = 7;
    return true;
  }
  if (SHOPS.has(b.zone) || b.area < 500 || b.thick < 11) return false;
  const S = b.sides.filter((s) => s.open && s.L > 6).sort((p, q) => q.weight - p.weight),
    main = S.filter((s) => s.cls <= R.AVENUE),
    suburb = b.zone === 'SUBURB';
  if (!S.length) return false;
  if (plan?.plan === 'farm' && !b.use && suburb) return farm(b, S, main, { dims, fill, h, area: b.area });
  if (b.kind === 3) b.kind = 4;
  // ---- the shopping centre at the main entrance
  const mid = near('centre', 62);
  if (mid && b.use !== 2 && b.thick > 22) {
    const s = main[0] || S[0],
      big = b.spot({ w: [38, suburb ? 78 : 54, 92], d: [27, 44, 60], on: 'main' });
    if (
      big &&
      b.putStrip(big.strip, big.d, {
        side: big.side,
        a: big.a,
        b: big.b,
        flags: big.flags,
        zone: 'MIXED',
        tab: 'BAND_SUB',
        fl: 1,
        fixed: 1,
        maxFront: 5,
        maxDrop: 9,
      })
    ) {
      b.special('carpark', USES.carpark.r, { w: 38, d2: 33, on: 'main' });
      if (b.area > 9000) b.special('carpark', USES.carpark.r, { w: 34, d2: 26, on: 'main' });
      if (h(3) < 0.5) b.special('clinic', USES.clinic.r, { w: 20, d2: 22, on: 'main', zone: 'CIVIC' });
    }
    void s;
  }
  // ---- big shops along the main roads, 90 to 170 m apart
  else if (suburb && b.use !== 2 && b.thick > 24)
    for (const s of main) {
      if (s.L < 48) continue;
      const n = Math.max(1, Math.round(s.L / 135));
      for (let i = 0; i < n; i++) {
        if (h(10 + i) > 0.62) continue;
        const q = b.spot({ w: [32, 42 + 40 * h(20 + i), 90], d: [26, 32 + 14 * h(30 + i), 52], on: 'main' });
        if (!q || q.side.cls > R.AVENUE) break;
        b.putStrip(q.strip, q.d, {
          side: q.side,
          a: q.a,
          b: q.b,
          flags: q.flags,
          zone: 'MIXED',
          tab: 'BAND_SUB',
          fl: h(40 + i) < 0.75 ? 1 : 2,
          fixed: 1,
          maxFront: 5,
          maxDrop: 9,
        });
        if (h(50 + i) < 0.55) b.special('carpark', USES.carpark.r, { w: 24 + 14 * h(60 + i), d2: 28, on: 'main' });
      }
    }
  if (!garden || b.use === 2 || b.thick < 26) return finish(b, fill);
  // ---- garden plots: the main road keeps its shops and flats, all other streets get villas
  b.kind = 4;
  for (const s of main) {
    const D = dims('BAND_LOW', b.int, s.cls, rng, b.thick * 1.7);
    b.row(s, D.next, D.min, { dmax: D.dmax, keep: 17, on: () => ({ zone: 'MIXED', tab: 'BAND_LOW' }) });
  }
  const deep = b.thick > 38,
    D = {
      next: (i, r) => {
        const o = r.next();
        return {
          w: (o < 0.1 ? 23 : o < 0.3 ? 13.5 : 17.5) + r.f(-1.5, 2.2),
          d: r.f(deep ? 21 : 17, deep ? 28 : 22),
          zone: 'RES_LOW',
          tab: 'RES_LOW',
        };
      },
      min: { w: 11.5, d: 14 },
    };
  for (const s of S)
    if (!main.includes(s))
      b.row(s, D.next, D.min, {
        dmax: 28,
        gap: [1.2, 3.2],
        inset: 1.6,
        on: () => ({ zone: 'RES_LOW', tab: 'RES_LOW' }),
      });
  if (b.area - b.covered() > 420)
    b.infill({ next: D.next, min: { w: 13, d: 15 } }, { min: 14, max: 60, count: 4, empty: 0.4 });
  else void voids;
  return true;
}
/** Shops around the square of the garden suburb: two to four floors, no towers. */
function village(b, dims, voids) {
  const { rng } = b,
    D = dims('SHOP', 0.5, R.STREET, rng, b.thick);
  b.zone = 'MIXED';
  b.kind = 0;
  const on = () => ({ zone: 'MIXED', tab: 'SHOP', fl: rng.chance(0.2) ? 4 : rng.chance(0.55) ? 3 : 2 });
  if (!b.lots.length && b.G && b.area < 6000 && b.areas.some((a) => a.role === 'park' && b.inside(a.x, a.z))) {
    b.use = 1;
    b.kind = 7;
    return true;
  }
  for (const s of b.sides.filter((q) => q.open && q.L > 6).sort((p, q) => q.weight - p.weight))
    b.row(s, D.next, D.min, { dmax: 21, gap: [0.1, 1.4], inset: 0.5, on });
  void voids;
  if (b.area - b.covered() > 500)
    b.infill(
      { next: () => ({ w: rng.f(11, 16), d: rng.f(13, 19), zone: 'MIXED', tab: 'SHOP' }), min: { w: 9, d: 12 } },
      { min: 12, max: 50, count: 3, empty: 0.4, on },
    );
  return true;
}
/** The usual rows of houses. */
const finish = (b, fill) => {
  fill(b);
  return true;
};
/** Distance from the centre of the figure, 1 = its last ring. */
const round = (F, x, z) => {
  const dx = x - F.x0,
    dz = z - F.z0,
    c = Math.cos(F.t),
    s = Math.sin(F.t);
  return Math.hypot((dx * c + dz * s) / F.sx, (-dx * s + dz * c) / F.sz) / F.r;
};
/** What is left of the villages: farmhouses in loose rows, glass houses, vegetable plots; ribbons of shops along the main roads. */
function farm(b, S, main, { dims, h }) {
  const { rng } = b;
  b.kind = 5;
  for (const s of main) {
    const D = dims('BAND_SUB', b.int, s.cls, rng, b.thick * 1.7);
    b.row(s, D.next, D.min, { dmax: D.dmax, skip: 0.3, on: () => ({ zone: 'MIXED', tab: 'BAND_SUB', fixed: 1 }) });
  }
  for (const s of S)
    if (!main.includes(s)) {
      const old = h(s.e % 97) < 0.5;
      if (old)
        b.row(
          s,
          (k, r) => ({ w: r.f(20, 33), d: r.f(21, 34) }),
          { w: 17.5, d: 18.5 },
          {
            dmax: 36,
            half: false,
            skip: 0.55,
            gap: [2, 7],
            on: () => ({ zone: 'FARM', tab: 'FARM', fixed: 1, maxFront: 4.5 }),
          },
        );
      else {
        const D = dims('SUBURB', b.int, s.cls, rng, b.thick * 1.7);
        b.row(s, D.next, D.min, {
          dmax: 22,
          half: false,
          skip: 0.16,
          from: 0,
          on: () => ({ zone: 'SUBURB', tab: 'SUBURB' }),
        });
      }
    }
  const n = Math.min(5, Math.round((b.area - b.covered()) / 4200));
  for (let i = 0; i < n; i++) {
    const g = h(70 + i) < 0.5,
      u = g ? 'greenhouse' : 'allotment',
      r = USES[u].r;
    for (const q of b.voids(20, 62, 2)) {
      if (q.w < r[0] || q.d < r[2] || q.w > r[1] + 30 || q.d > r[3] + 30) continue;
      const w = Math.min(q.w - 2, r[1]),
        d = Math.min(q.d - 2, r[3]);
      if (
        b.put(
          { x: q.x, z: q.z, yaw: q.yaw, w, d },
          { flags: BFLAG.INNER, use: u, zone: g ? 'FARM' : b.zone, fixed: 1, maxFront: 5, maxDrop: 7 },
        )
      )
        break;
    }
  }
  return true;
}
