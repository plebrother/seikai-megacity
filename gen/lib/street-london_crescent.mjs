// Estates of the pattern london_crescent. A quarter of 6 to 14 ha is one estate, laid out by one landlord: rows of terraces between long streets, cross streets that meet them in T junctions, mews behind
// the deep blocks, and one figure: a garden square, a crescent, a circus, a hill of half circles or a market street. All of it is drawn in the coordinates (s, t) of a four-sided patch
// (gen/lib/street-london_crescent-patch.mjs), so the streets bend the way the borders of the quarter bend.
import { ROADS as R } from '../../core/constants.js';
import { polyLen, resample, inPoly, centroid, area } from '../../core/geo.js';
import {
  patch,
  turned,
  line,
  bow,
  circleCut,
  borderPad,
  toGates,
  clamp,
  lerp,
} from './street-london_crescent-patch.mjs';
export { patch, turned, line, bow, circleCut, borderPad, toGates, clamp, lerp };

export const ST = {
  high: { cls: R.STREET, w: 8.5, sw: 3.6, pr: 60, x: { kind: '', tree: 'none' } },
  market: { cls: R.PEDESTRIAN, w: 10, sw: 0, pr: 50, x: { kind: 'market', tree: 'none' } },
  wide: { cls: R.STREET, w: 7.5, sw: 3, pr: 30 },
  row: { cls: R.STREET, w: 6.5, sw: 2.25, pr: 12 },
  cross: { cls: R.STREET, w: 6, sw: 2, pr: 8 },
  mews: { cls: R.LANE, w: 5, lf: 1, lb: 1, sw: 0, pr: -10, x: { kind: 'mews', tree: 'none' } },
  path: { cls: R.PEDESTRIAN, w: 2.2, sw: 0, pr: -20, x: { kind: 'greenway' } },
  lane: { cls: R.LANE, w: 5.4, lf: 1, lb: 1, sw: 1.8, pr: 6 },
};
const one = (d, w = 5) =>
  d > 0 ? { cls: R.LANE, w, lf: 1, lb: 0, sw: 1.9, pr: 7 } : { cls: R.LANE, w, lf: 0, lb: 1, sw: 1.9, pr: 7 };
const r1 = (v) => Math.round(v * 10) / 10,
  HW = 5.7; // half an ordinary street with its sidewalks

/** One estate. cx: { sb, rng, lines, areas, name(k), K: numbers of the district, tree }. fig: figure. */
export function estate(cx, q, fig) {
  const { sb, rng, K } = cx;
  let E = patch(q);
  if (!E) return false;
  if (E.V > E.U * 1.08) E = turned(E, 1);
  if (rng.chance(0.16) && E.V > E.U * 0.8) E = turned(E, 1);
  {
    const c = E.map(0.5, 0.5),
      a = E.map(0.55, 0.5),
      g = sb.grad(c[0], c[1], 40),
      l = Math.hypot(a[0] - c[0], a[1] - c[1]) || 1;
    if (
      Math.hypot(...g) > 0.05 &&
      Math.abs((a[0] - c[0]) * g[0] + (a[1] - c[1]) * g[1]) / l > Math.hypot(...g) * 0.75 &&
      E.V > E.U * 0.55
    )
      E = turned(E, 1);
  } // long streets along the slope
  if (rng.chance(0.5)) E = turned(E, 2);
  const amp = (K.sway || 0) * rng.f(0.6, 1.2);
  if (amp > 1 && fig !== 'hill' && E.V > 150) {
    const M = E.map,
      w = clamp(E.U / rng.f(230, 330), 0.5, 2.2) * 2 * Math.PI,
      ph = rng.f(0, 6.28),
      ph2 = rng.f(0, 6.28),
      a = Math.min(amp / E.V, 0.09),
      c = Math.min((amp * 0.6) / E.U, 0.05);
    E = {
      ...E,
      map: (s, t) =>
        M(
          clamp(s + c * Math.sin(5 * t + ph2) * 4 * s * (1 - s), 0, 1),
          clamp(t + a * Math.sin(w * s + ph) * 4 * t * (1 - t), 0, 1),
        ),
    };
  } // streets that swing a little, as old field lanes do
  if (fig === 'hill' && hill(cx, E, q)) return true;
  return grid(cx, fig === 'hill' ? { ...E } : E, fig === 'hill' ? 'crescent' : fig);
}

/** Rows and cross streets with a figure in them. */
function grid(cx, E, fig) {
  const { sb, rng, lines, areas, K } = cx,
    ex = [Math.max(0, borderPad(sb, E.sides.b) - HW), Math.max(0, borderPad(sb, E.sides.t) - HW)],
    ey = [Math.max(0, borderPad(sb, E.sides.l) - HW), Math.max(0, borderPad(sb, E.sides.r) - HW)],
    V = E.V - ex[0] - ex[1];
  const old = fig === 'village',
    dep = (old ? K.dep * 0.76 : K.dep) * rng.f(0.95, 1.06),
    len = old ? K.len * 0.66 : K.len;
  let n = clamp(Math.round(V / dep), 1, 12);
  if (n > 1 && V / n < K.dep * 0.72) n--;
  // ---- which rows the figure takes
  let F = null;
  const mid = n > 2 ? rng.i(1, n - 2) : rng.i(0, n - 1);
  if (fig === 'crescent' && n >= 2) {
    const j = clamp(mid - rng.i(0, 1), 0, n - 2);
    F = { t: 'crescent', j, up: rng.chance(0.5) };
  } else if (fig === 'circus' && n >= 2) F = { t: 'circus', j: n === 2 ? 1 : rng.i(1, n - 1) };
  else if (fig === 'square' || fig === 'twin' || fig === 'crescent' || fig === 'circus') F = { t: 'square', j: mid };
  if (E.U < 200) F = null;
  const W = Array.from({ length: n }, (_, j) =>
      F?.t === 'square' && j === F.j
        ? 0.94
        : F?.t === 'crescent' && (j === F.j || j === F.j + 1)
          ? 1.06
          : rng.f(0.9, 1.12),
    ),
    sum = W.reduce((a, b) => a + b, 0),
    T = [0];
  {
    let v = ex[0];
    for (let j = 0; j < n; j++) {
      v += (V * W[j]) / sum;
      T.push(j === n - 1 ? 1 : v / E.V);
    }
  }
  const occ = T.map(() => []),
    gap = T.map(() => null),
    C = [],
    pt = (s, t) => E.map(s, t),
    Lt = (j) => E.at((T[j] + T[j + 1]) / 2),
    s0 = ey[0] / E.U,
    s1 = 1 - ey[1] / E.U,
    put = (st, pts, o = {}) => {
      if (pts.length > 1) lines.push({ ...st, ...o, pts });
    };
  // ---- place of the figure along the rows
  const fixed = Array.from({ length: n }, () => []);
  let round = null;
  if (F?.t === 'square') {
    const L = Lt(F.j),
      w = Math.min(rng.f(104, 142), L * 0.45),
      k = fig === 'twin' && L > 420 ? 2 : 1,
      c0 = k > 1 ? rng.f(0.24, 0.3) : clamp(rng.f(0.34, 0.66), s0 + (w * 0.5 + 62) / L, s1 - (w * 0.5 + 62) / L);
    for (let i = 0; i < k; i++) {
      const c = k > 1 ? (i ? 1 - c0 : c0) : c0,
        a = c - w / 2 / L,
        b = c + w / 2 / L;
      fixed[F.j].push(a, b);
      const p = pt(c, (T[F.j] + T[F.j + 1]) / 2);
      areas.push({ role: 'square', use: 'garden_square', x: r1(p[0]), z: r1(p[1]) });
      (F.cells ||= []).push([a, b, c]);
    }
    // a street comes in on the axis of the square, its end is the view of a church or a grand house
    const c = F.cells[0][2];
    if (F.j > 0 && rng.chance(0.6)) {
      fixed[F.j - 1].push(c);
    } else if (F.j < n - 1 && rng.chance(0.6)) {
      fixed[F.j + 1].push(c);
    }
  }
  if (F?.t === 'crescent') {
    const H = (T[F.j + 2] - T[F.j]) * E.V,
      L = E.at((T[F.j] + T[F.j + 2]) / 2),
      e = rng.f(38, 46),
      c = Math.min(rng.f(145, 205), L * 0.62 - 2 * e);
    if (c < 105) {
      F = { t: 'none' };
    } else {
      const w = c + 2 * e,
        m = clamp(rng.f(0.35, 0.65), s0 + (w * 0.5 + 44) / L, s1 - (w * 0.5 + 44) / L),
        a = m - w / 2 / L,
        b = m + w / 2 / L;
      if (a < 0.05 || b > 0.95) {
        F = { t: 'none' };
      } else {
        fixed[F.j].push(a, b);
        fixed[F.j + 1].push(a, b);
        F.same = [a, b];
        gap[F.j + 1] = [a, b];
        const tb = F.up ? T[F.j] : T[F.j + 2],
          te = F.up ? T[F.j + 2] : T[F.j],
          A = pt(m - c / 2 / L, tb),
          B = pt(m + c / 2 / L, tb),
          M = pt(m, tb),
          I = pt(m, lerp(tb, te, 0.4)),
          ux = B[0] - A[0],
          uz = B[1] - A[1],
          k = Math.sign(-uz * (I[0] - M[0]) + ux * (I[1] - M[1])) || 1,
          h = Math.min(H * 0.4, Math.hypot(ux, uz) * rng.f(0.29, 0.36)),
          G = bow(A, B, h, k),
          nm = cx.name('crescent');
        put(ST.wide, G.pts, { pr: 45, name: nm, x: { kind: '', tree: cx.tree } });
        const g = [M[0] + G.n[0] * h * 0.48, M[1] + G.n[1] * h * 0.48];
        areas.push({ role: 'lawn', x: r1(g[0]), z: r1(g[1]) });
        cx.lawns.push(G.pts);
        areas.push({
          role: 'crescent',
          pts: G.pts.filter((_, i) => i % 3 === 0 || i === G.pts.length - 1).map((p) => p.map(r1)),
        });
        const jb = F.up ? F.j : F.j + 2;
        occ[jb].push(m - c / 2 / L, m + c / 2 / L);
        // the mews of the crescent: an arch in the street behind, then a curved yard to both sides
        const top = pt(m, te);
        if (Math.hypot(top[0] - G.top[0], top[1] - G.top[1]) > 84 && K.mews > 0.15) {
          const q0 = [M[0] + G.n[0] * (h + 41), M[1] + G.n[1] * (h + 41)],
            rr = G.r + 41,
            phi = Math.min(0.95, 62 / rr + 0.16),
            arm = (sg) =>
              Array.from({ length: 7 }, (_, i) => {
                const a = (sg * phi * i) / 6;
                return [
                  G.c[0] + G.u[0] * rr * Math.sin(a) + G.n[0] * rr * Math.cos(a),
                  G.c[1] + G.u[1] * rr * Math.sin(a) + G.n[1] * rr * Math.cos(a),
                ];
              });
          put(ST.mews, [top, q0]);
          put(ST.mews, arm(1));
          put(ST.mews, arm(-1));
          occ[F.up ? F.j + 2 : F.j].push(m);
        }
      }
    }
  }
  if (F?.t === 'circus') {
    const L = E.at(T[F.j]),
      m = clamp(rng.f(0.38, 0.62), s0 + 110 / L, s1 - 110 / L),
      p = pt(m, T[F.j]);
    fixed[F.j - 1].push(m);
    fixed[F.j].push(m);
    round = { x: p[0], z: p[1], r: rng.f(38, 47) };
    F.same = [m];
    areas.push({ role: 'lawn', x: r1(p[0]), z: r1(p[1]), r: r1(round.r) });
  }
  // ---- cross streets: T junctions, now and then one that runs on
  const far = (P, s, L) => {
    let d = 1e9;
    for (const p of P) d = Math.min(d, Math.abs(p - s) * L);
    return d;
  };
  for (let j = 0; j < n; j++) {
    const L = Lt(j),
      fx = fixed[j].slice().sort((a, b) => a - b),
      B = [s0, ...fx, s1];
    let best = null;
    for (let tr = 0; tr < 9; tr++) {
      const S = [];
      for (let i = 0; i + 1 < B.length; i++) {
        const l = (B[i + 1] - B[i]) * L;
        if (F?.t === 'square' && j === F.j && F.cells.some((c) => c[0] === B[i])) continue;
        if (F?.t === 'crescent' && (j === F.j || j === F.j + 1) && F.same && B[i] === F.same[0]) continue;
        const m = Math.max(1, Math.round(l / (len * rng.f(0.86, 1.16))));
        if (l / m < 52 && m === 1) continue;
        for (let k = 1; k < m; k++) S.push(B[i] + ((k + rng.f(-0.17, 0.17)) * (B[i + 1] - B[i])) / m);
      }
      let v = 0;
      for (const s of S) {
        const d = far(occ[j], s, L);
        v += d < 5 ? -6 : Math.min(d, 34);
        const near = far(fx, s, L);
        if (near < 50) v -= 30;
      }
      v /= S.length || 1;
      if (!best || v > best.v) best = { v, S };
    }
    let S = best.S.filter((s) => far(fx, s, L) > 34);
    S = S.map((s) => {
      const d = far(occ[j], s, L);
      if (d < 19 || (d < 75 && rng.chance(K.four))) {
        let q = s;
        for (const p of occ[j]) if (Math.abs(p - s) * L < d + 0.01) q = p;
        if (far(fx, q, L) > 34) return q;
      }
      return s;
    });
    S = [...new Set([...fx, ...S])].sort((a, b) => a - b);
    C.push(S);
    for (const s of S) {
      occ[j].push(s);
      occ[j + 1].push(s);
    }
  }
  // ---- the long streets
  const shop = old ? (n > 1 ? rng.i(1, n - 1) : 0) : -1;
  for (let j = 1; j < n; j++) {
    const main = F?.t === 'square' && (j === F.j || j === F.j + 1) && rng.chance(0.5),
      st = j === shop ? ST.market : main || rng.chance(0.22) ? ST.wide : old ? ST.cross : ST.row,
      nm = j === shop ? cx.name('market') : main ? cx.name('row') : undefined,
      g = gap[j],
      o = {
        name: nm,
        ...(st === ST.market || !cx.tree
          ? {}
          : { x: { kind: '', tree: main || rng.chance(0.4) ? cx.tree : undefined } }),
      },
      P = g
        ? [
            [0, g[0]],
            [g[1], 1],
          ]
        : [[0, 1]];
    if (o.x && !o.x.tree) delete o.x;
    if (j === shop) areas.push({ role: 'high', pts: line(E, 0, T[j], 1, T[j], 24).map((p) => p.map(r1)) });
    for (const [a, b] of P) {
      let l = line(E, a, T[j], b, T[j]);
      if (!g) l = toGates(sb, l);
      for (const c of round ? circleCut(l, round.x, round.z, round.r) : [l]) put(st, c, o);
    }
  }
  if (round) {
    const o = [];
    for (let i = 0; i <= 30; i++)
      o.push([round.x + Math.cos((i * Math.PI) / 15) * round.r, round.z + Math.sin((i * Math.PI) / 15) * round.r]);
    put(ST.wide, o, { pr: 48, name: cx.name('circus') });
  }
  // ---- cross streets and what lies inside the blocks
  let dir = rng.sign();
  for (let j = 0; j < n; j++) {
    const S = C[j],
      L = Lt(j);
    for (const s of S) {
      const f = fixed[j].includes(s),
        sq = F?.t === 'square' && j === F.j && f,
        st = sq || (f && F?.t !== 'square') ? ST.row : f ? ST.wide : rng.chance(K.one) ? one((dir = -dir)) : ST.cross;
      let l = line(E, s, T[j], s, T[j + 1]);
      if (j === 0 || j === n - 1) l = toGates(sb, l, 18);
      for (const c of round ? circleCut(l, round.x, round.z, round.r) : [l])
        put(st, c, f && F?.t === 'square' && !sq ? { name: cx.name('row'), x: { kind: '', tree: cx.tree } } : {});
    }
    const X = [0, ...S, 1];
    let taken = false;
    for (let i = 0; i + 1 < X.length; i++) {
      const a = X[i],
        b = X[i + 1],
        l = (b - a) * L;
      if (F?.t === 'square' && j === F.j && F.cells.some((c) => c[0] === a)) {
        taken = false;
        continue;
      }
      if (F?.t === 'crescent' && F.same && (j === F.j || j === F.j + 1) && a === F.same[0]) {
        taken = false;
        continue;
      }
      if (round && (j === F.j - 1 || j === F.j) && l < 130) {
        taken = false;
        continue;
      }
      const hv = E.up((a + b) / 2) * (T[j + 1] - T[j]) - (j === 0 ? ex[0] : 0) - (j === n - 1 ? ex[1] : 0);
      taken = inner(
        cx,
        E,
        {
          a,
          b,
          t0: T[j] + (j === 0 ? ex[0] / E.V : 0),
          t1: T[j + 1] - (j === n - 1 ? ex[1] / E.V : 0),
          T0: T[j],
          T1: T[j + 1],
          l,
          h: hv,
          L,
          o0: occ[j],
          o1: occ[j + 1],
          taken,
          old,
          first: i === 0,
          last: i + 2 === X.length,
        },
        put,
      );
    }
  }
  // ---- views that end at a church: a cross street that meets a long street
  for (let j = 1; j < n; j++)
    for (const [S, O, k] of [
      [C[j - 1], C[j], 1],
      [C[j], C[j - 1], -1],
    ])
      for (const s of S) {
        if (
          O.some((o) => Math.abs(o - s) * E.U < 24) ||
          (gap[j] && s > gap[j][0] - 0.02 && s < gap[j][1] + 0.02) ||
          s < 0.12 ||
          s > 0.88
        )
          continue;
        const p = pt(s, T[j]),
          z = pt(s, T[j] + (k * 13) / E.V);
        cx.views.push({
          x: r1(z[0]),
          z: r1(z[1]),
          fx: r1(p[0]),
          fz: r1(p[1]),
          good: F?.t === 'square' && Math.abs(j - F.j - 0.5) < 1 ? 1 : 0,
        });
      }
  return true;
}

/** Inside of one block: mews (through, dead end, or an arch with two arms), closes and footpaths in the garden suburb. Returns true when a mews comes out at the far end b. */
function inner(cx, E, c, put) {
  const { rng, K } = cx,
    { a, b, l, h, L } = c,
    tm = (c.t0 + c.t1) / 2 + rng.f(-1.5, 1.5) / E.V,
    clear = (O, s) => O.every((o) => Math.abs(o - s) * L > 24);
  if (K.close && h > 66 && l > 80 && rng.chance(K.close)) {
    // closes: short dead ends with a turning place, cottages around them
    const m = l > 170 ? 2 : 1,
      side = rng.i(0, 1);
    let made = 0;
    for (let i = 0; i < m; i++) {
      const s = lerp(a, b, m === 2 ? 0.3 + 0.4 * i : rng.f(0.42, 0.58)),
        k = (side + i) % 2,
        O = k ? c.o1 : c.o0;
      if (!clear(O, s)) continue;
      const T0 = k ? c.T1 : c.T0,
        T1 = k ? c.T0 : c.T1,
        d = clamp((h * 0.62) / E.V, 40 / E.V, 74 / E.V),
        te = (k ? c.t1 : c.t0) + (k ? -d : d);
      O.push(s);
      made++;
      put(ST.mews, line(E, s, T0, s, te), {
        w: rng.chance(0.5) ? 4.2 : 5.2,
        sw: 1.2,
        pr: 4,
        x: { kind: '', turn: 1, tree: cx.tree },
      });
      if (h > 84 && clear(k ? c.o0 : c.o1, s) && rng.chance(0.45)) {
        (k ? c.o0 : c.o1).push(s);
        put(ST.path, line(E, s, te, s, T1));
      }
    }
    if (made) return false;
  }
  if (l < 78 || h < K.mewsMin || !rng.chance(c.old ? 0.8 : K.mews)) return false;
  const kind = rng.weighted(['through', 'dead', 'arch'], [K.through ?? 0.25, 0.4, 0.4]),
    w = rng.f(3.9, 5.2),
    nm = rng.chance(0.18) ? cx.name('mews') : undefined,
    edge = 30 / L;
  if (kind === 'arch' && l > 118) {
    for (const [O, T] of rng.chance(0.5)
      ? [
          [c.o0, c.T0],
          [c.o1, c.T1],
        ]
      : [
          [c.o1, c.T1],
          [c.o0, c.T0],
        ])
      for (const f of [0.5, 0.4, 0.6]) {
        const s = lerp(a, b, f);
        if (!clear(O, s)) continue;
        O.push(s);
        put(ST.mews, line(E, s, T, s, tm), { w });
        put(ST.mews, line(E, a + edge, tm, s, tm), { w, name: nm });
        if (b - edge - s > 26 / L) put(ST.mews, line(E, s, tm, b - edge, tm), { w, name: nm });
        return false;
      }
  }
  const fromA = !c.taken;
  if (kind === 'through' && fromA && l < 230) {
    put(ST.mews, line(E, a, tm, b, tm), { w, name: nm });
    return true;
  }
  const d = Math.min(l - 34, l * rng.f(0.6, 0.8)) / L;
  if (fromA && rng.chance(0.55)) {
    put(ST.mews, line(E, a, tm, a + d, tm), { w, name: nm });
    return false;
  }
  put(ST.mews, line(E, b, tm, b - d, tm), { w, name: nm });
  return true;
}

/** Longest part of a line inside a quarter, drawn out by 2 m so that it reaches the border street. */
function within(q, pts) {
  const p = resample(pts, 6);
  let run = [],
    best = [];
  for (const v of p)
    if (inPoly(q, v[0], v[1])) run.push(v);
    else {
      if (run.length > best.length) best = run;
      run = [];
    }
  if (run.length > best.length) best = run;
  if (best.length < 4) return null;
  const n = best.length,
    out = (a, b) => {
      const l = Math.hypot(a[0] - b[0], a[1] - b[1]) || 1;
      return [a[0] + ((a[0] - b[0]) / l) * 6, a[1] + ((a[1] - b[1]) / l) * 6];
    },
    whole = best.length === p.length;
  const m = best.filter((_, i) => i % 2 === 0 || i === n - 1);
  return whole
    ? pts
    : [
        ...(best[0] === p[0] ? [] : [out(best[0], best[1])]),
        ...m,
        ...(best[n - 1] === p[p.length - 1] ? [] : [out(best[n - 1], best[n - 2])]),
      ];
}

/** Half circles around a church in a garden on one side of the quarter (Ladbroke Grove). */
function hill(cx, E, q) {
  const { sb, rng, lines, areas, K } = cx;
  if (E.U < 330 || E.V < 235) return false;
  const C = E.map(0.5, 0),
    a = E.map(0.42, 0),
    b = E.map(0.58, 0),
    l = Math.hypot(b[0] - a[0], b[1] - a[1]),
    u = [(b[0] - a[0]) / l, (b[1] - a[1]) / l],
    I = E.map(0.5, 0.3),
    sg = Math.sign(-u[1] * (I[0] - C[0]) + u[0] * (I[1] - C[1])) || 1,
    n = [-u[1] * sg, u[0] * sg],
    pad = Math.max(0, borderPad(sb, E.sides.b) - HW);
  const step = K.dep * rng.f(1.02, 1.12),
    R1 = rng.f(66, 80) + pad * 0.5,
    top = Math.min(E.V - K.dep * 0.72, E.U / 2 - 50),
    Rs = [];
  for (let r = R1; r <= top; r += step) Rs.push(r);
  if (Rs.length < 2) return false;
  const at = (r, f) => [
      C[0] + (u[0] * Math.sin(f) + n[0] * Math.cos(f)) * r,
      C[1] + (u[1] * Math.sin(f) + n[1] * Math.cos(f)) * r,
    ],
    put = (st, pts, o = {}) => {
      const p = within(q, pts);
      if (p) lines.push({ ...st, ...o, pts: p });
    };
  Rs.forEach((r, i) => {
    const k = 24 + i * 8,
      p = Array.from({ length: k + 1 }, (_, j) => at(r, -Math.PI / 2 + (Math.PI * j) / k));
    p[0] = at(r + 0, -Math.PI / 2 - 4 / r);
    p[k] = at(r, Math.PI / 2 + 4 / r);
    put(i === 1 ? ST.wide : ST.row, p, {
      pr: 40 - i,
      name: cx.name(i ? 'crescent' : 'circus'),
      x: { kind: '', tree: cx.tree },
    });
    areas.push({ role: 'crescent', pts: p.filter((_, j) => j % 4 === 0).map((v) => v.map(r1)) });
  });
  put(ST.wide, [at(Rs[0], 0), at(E.V + 260, 0)], { pr: 44, name: cx.name('row'), x: { kind: '', tree: cx.tree } });
  const c = at(R1 * 0.42, 0);
  areas.push({ role: 'hilltop', x: r1(c[0]), z: r1(c[1]), yaw: Math.atan2(n[0], n[1]) });
  cx.church = 1;
  for (let i = 1; i < Rs.length; i++) {
    const r = (Rs[i - 1] + Rs[i]) / 2,
      len = r * Math.PI * 0.5,
      m = Math.max(0, Math.round(len / (K.len * 1.05)) - (i === 1 ? 1 : 0));
    for (const s of [-1, 1])
      for (let k = 1; k <= m; k++) {
        const f = (s * ((Math.PI / 2) * (k + rng.f(-0.1, 0.1) + (i % 2 ? 0 : 0.16)))) / (m + 1);
        put(rng.chance(K.one) ? one(s) : ST.cross, [at(Rs[i - 1], f), at(Rs[i], f)]);
      }
  }
  const Rl = Rs[Rs.length - 1];
  for (const s of [-1, 1]) {
    const f = s * rng.f(0.72, 0.92);
    put(ST.cross, [at(Rl, f), at(Rl + 420, f)]);
    if (E.V - Rl > 150) {
      const g = s * rng.f(0.25, 0.32);
      put(ST.cross, [at(Rl, g), at(E.V + 200, g)]);
    }
    if (rng.chance(0.75)) {
      const g = f * rng.f(0.52, 0.62) + (s * 26) / Rl,
        nn = K.close ? 'close' : 'mews';
      put(
        ST.mews,
        [at(Rl, g), at(Rl + rng.f(44, 58), g)],
        nn === 'close' ? { w: 5.2, sw: 1.2, pr: 4, x: { kind: '', turn: 1, tree: cx.tree } } : {},
      );
    }
    if (E.U / 2 - Rl > 95) put(ST.cross, [at(Rl, s * 1.34), at(Rl + 400, s * rng.f(1.36, 1.46))]);
  }
  return true;
}
void centroid;
void area;
void polyLen;
