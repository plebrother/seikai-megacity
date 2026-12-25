// The cross section of a road: asphalt with coloured lanes, gutters, kerbs, sidewalks with paving, tactile line, median.
// The same code draws edges, the straight approaches of junctions and bends (where one profile turns into another).
import { ROADS as R, LAYER } from '../../core/constants.js';
import { M } from '../../core/matids.js';
import { band, face, lerp, mix, foot, KERB, TACT } from './roads.kit.js';

const Y = LAYER.SIDEWALK,
  TY = LAYER.TACTILE;
/** Width of the gutter on a side with sidewalk width sw. */
export const gutterOf = (cls, sw, st) =>
  cls <= R.RAMP || foot(cls) || st === 'T' ? 0 : cls === R.MOUNTAIN ? 0.5 : sw > 0 ? 0.45 : 0.3;
/** Distance of the tactile guide line from the kerb, 0 = none. Depends on the width only, so that both sides of a joint agree. */
export const guideOf = (sw) => (sw >= 3.4 ? Math.max(1.8, 0.58 * sw) : 0);
/** Width of the furnishing band behind the kerb stone (trees, lamps, benches). */
export const kerbBand = (sw) => (sw >= 5 ? 2 : sw >= 3.2 ? 1.5 : 0);
/** Median material: planted when it is wide enough, otherwise paved. */
const medianTop = (med, st, C) =>
  med >= 2.4 && (st === 'G' || (st === 'U' && med >= 5))
    ? [0xa9d083, M.GRASS, 0]
    : [mix(C.kerb, 0xd8cdbf, 0.4), M.PAVING, 1];

/** Lateral positions of a road { cls, w, swL, swR, med, st } on a level of detail. */
export function profile(e, lod) {
  const h = e.w / 2;
  return {
    h,
    gL: lod ? 0 : gutterOf(e.cls, e.swL, e.st),
    gR: lod ? 0 : gutterOf(e.cls, e.swR, e.st),
    L: h + e.swL,
    R: h + e.swR,
    m: e.med > 0.3 ? e.med / 2 : 0,
    swL: e.swL,
    swR: e.swR,
  };
}
/** The profile seen in the other direction. */
export const turned = (p) => ({ h: p.h, gL: p.gR, gR: p.gL, L: p.R, R: p.L, m: p.m, swL: p.swR, swR: p.swL });

/**
 * Sweeps profile a (at the start) into b (at the end) along the sections S. C: colours of look(). o: { tint: [[d1, d0, colour]...] coloured
 * lanes, pave: stone instead of asphalt, skirt: outer walls down into the ground, flush: no raised median, walk: false = only the carriageway,
 * lift: height of the sidewalks as a function of the section, for level crossings }
 */
export function section(
  mb,
  S,
  a,
  b,
  C,
  lod,
  { tint = [], skirt = false, flush = false, walk = true, lift = Y, st = 'G', cls = 6, pave = foot(cls) } = {},
) {
  const same = a === b,
    V = (fa, fb) => (same || Math.abs(fa - fb) < 1e-6 ? fa : (q) => lerp(fa, fb, q.f)),
    neg = (v) => (typeof v === 'function' ? (q) => -v(q) : -v),
    h = V(a.h, b.h),
    iL = V(a.h - a.gL, b.h - b.gL),
    iR = neg(V(a.h - a.gR, b.h - b.gR)),
    m = V(a.m, b.m),
    med = (a.m > 0 || b.m > 0) && !flush;
  const black = pave ? [C.walk, M.PAVING, C.pat] : [C.road, M.ASPHALT, 0],
    paint = (hi, lo) => {
      let u = hi;
      if (same)
        for (const [d1, d0, col] of tint)
          if (d1 <= hi + 1e-6 && d0 >= lo - 1e-6) {
            mb.use(...black);
            band(mb, S, u, d1);
            mb.use(col, M.ASPHALT);
            band(mb, S, d1, d0);
            u = d0;
          }
      mb.use(...black);
      band(mb, S, u, lo);
    };
  if (med) {
    paint(iL, m);
    paint(neg(m), iR);
  } else paint(iL, iR);
  if (lod === 0) {
    mb.use(cls === R.MOUNTAIN ? 0xb9b8ae : C.gutter, cls === R.MOUNTAIN ? M.STONE : M.CONCRETE);
    band(mb, S, h, iL);
    band(mb, S, iR, neg(h));
  }
  if (med) {
    const n = neg(m);
    mb.use(C.kerb, M.CONCRETE);
    if (lod < 2) {
      face(mb, S, m, 0, Y, 1);
      face(mb, S, n, 0, Y, -1);
    }
    const w = 2 * Math.min(a.m || b.m, b.m || a.m),
      top = medianTop(w, st, C);
    if (lod === 0 && a.m > 0.4 && b.m > 0.4) {
      const k = V(a.m - KERB, b.m - KERB);
      band(mb, S, m, k, Y);
      band(mb, S, neg(k), n, Y);
      mb.use(...top);
      band(mb, S, k, neg(k), Y);
    } else {
      mb.use(...top);
      band(mb, S, m, n, Y);
    }
  }
  if (walk)
    for (const s of [1, -1]) {
      const wa = s > 0 ? a.swL : a.swR,
        wb = s > 0 ? b.swL : b.swR,
        o = s > 0 ? V(a.L, b.L) : neg(V(a.R, b.R)),
        k = s > 0 ? h : neg(h),
        sg = (v) => (s > 0 ? v : neg(v)),
        put = (d1, d0, y) => (s > 0 ? band(mb, S, d1, d0, y) : band(mb, S, d0, d1, y)); // d1 = outer, d0 = inner side
      if (wa <= 0 && wb <= 0) {
        if (skirt && lod < 2) {
          mb.use(C.gutter, M.CONCRETE);
          face(mb, S, k, -0.8, 0, s);
        }
        continue;
      }
      if (lod < 2) {
        mb.use(C.kerb, M.CONCRETE);
        face(mb, S, k, 0, lift, -s);
        if (skirt) face(mb, S, o, -0.8, lift, s);
      }
      if (lod) {
        mb.use(C.walk, M.PAVING, C.pat);
        put(o, k, lift);
        continue;
      }
      const w = Math.min(wa, wb);
      if (w < 1) {
        mb.use(C.walk, M.PAVING, C.pat);
        put(o, k, lift);
        continue;
      }
      const at = (d) => sg(V(a.h + d, b.h + d)),
        f = kerbBand(w),
        e = w >= 2.4 ? 0.2 : 0,
        back = sg(V((s > 0 ? a.L : a.R) - e, (s > 0 ? b.L : b.R) - e));
      put(at(KERB), k, lift);
      if (f) {
        mb.use(C.trim, M.PAVING, C.pat === 1 ? 0 : 1);
        put(at(f), at(KERB), lift);
      }
      if (e) {
        mb.use(C.trim, M.PAVING, 1);
        put(o, back, lift);
      }
      mb.use(C.walk, M.PAVING, C.pat);
      put(back, at(f || KERB), lift);
      const ga = guideOf(wa),
        gb = guideOf(wb);
      if (ga && gb && lift === Y && !S.some((q, i) => i && Math.abs(q.y - S[i - 1].y) > 0.6 * (q.s - S[i - 1].s))) {
        mb.use(TACT, M.PAVING);
        put(sg(V(a.h + ga + 0.15, b.h + gb + 0.15)), sg(V(a.h + ga - 0.15, b.h + gb - 0.15)), TY);
      }
    }
}
