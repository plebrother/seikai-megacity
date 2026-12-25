// Skyscrapers of the business centres: 16 types that differ in plan, profile, structure and crown. They make the skyline.
// How a tower is built: design() draws every decision once (colours first, so far() matches), ground() lays out lot, plaza, podium and
// lobby, then the type draws its shaft and crown with lofts between plan polygons.
// Plan = [{ x, z, a, b }], outside on the right hand when walking; a and b are the wall normals before and after the vertex (equal = smooth curve).
import { fitFar } from './farfit.js';
import { M, FAR } from '../../core/matids.js';
import { Rng } from '../../core/rng.js';
import { hedge, mixHex, shrub } from '../../core/plantkit.js';
import {
  lotBase,
  onWall,
  onSide,
  at as place,
  strip,
  sheet,
  vary,
  parapet,
  roofClutter,
  roofGarden,
  helipad,
  antenna,
  entrance,
  shopFront,
  loadingDock,
  rollerDoor,
  railing,
  plantBed,
  cafeTables,
  parkedCars,
  prop,
  signSlot,
  pilasters,
  stairHouse,
  coolingTower,
  chiller,
  solarArray,
  lampWall,
  vent,
} from '../../core/buildkit.js';
export const family = 'cbd_towers';

const TAU = Math.PI * 2,
  FH = 4.1,
  LOBBY = 2 * FH,
  clamp = (v, a, b) => (v < a ? a : v > b ? b : v),
  lerp = (a, b, t) => a + (b - a) * t,
  floorY = (y) => Math.round(y / FH) * FH;
const smooth = (t) => {
  t = clamp(t, 0, 1);
  return t * t * (3 - 2 * t);
};

// ================================================================================================ plans
const V = (x, z, a, b = a) => ({ x, z, a, b });
const normal = (p, q) => {
  const dx = q[0] - p[0],
    dz = q[1] - p[1],
    l = Math.hypot(dx, dz) || 1;
  return [-dz / l, dx / l];
};
/** Polygon with sharp corners. */
const flat = (p) => {
  const n = p.length,
    N = p.map((q, i) => normal(q, p[(i + 1) % n]));
  return p.map((q, i) => V(q[0], q[1], N[(i + n - 1) % n], N[i]));
};
const rectP = (w, d, x = 0, z = 0) =>
  flat([
    [x - w / 2, z + d / 2],
    [x + w / 2, z + d / 2],
    [x + w / 2, z - d / 2],
    [x - w / 2, z - d / 2],
  ]);
const chamP = (w, d, c, x = 0, z = 0) => {
  const a = w / 2,
    b = d / 2;
  return flat(
    [
      [-a + c, b],
      [a - c, b],
      [a, b - c],
      [a, -b + c],
      [a - c, -b],
      [-a + c, -b],
      [-a, -b + c],
      [-a, b - c],
    ].map(([p, q]) => [p + x, q + z]),
  );
};
/** Rectangle with a square notch of size c in every corner: 12 sharp corners. */
const notchP = (w, d, c, e = c) => {
  const a = w / 2,
    b = d / 2;
  return flat([
    [-a + c, b],
    [a - c, b],
    [a - c, b - e],
    [a, b - e],
    [a, -b + e],
    [a - c, -b + e],
    [a - c, -b],
    [-a + c, -b],
    [-a + c, -b + e],
    [-a, -b + e],
    [-a, b - e],
    [-a + c, b - e],
  ]);
};
/** Plan made of arcs { x, z, r, a0, a1, inv }, point = centre + r (cos a, -sin a). Arcs that do not touch are joined by straight walls. */
function arcs(L, n) {
  const W = L.map((q) => Math.abs(q.a1 - q.a0) * (6 + q.r * 0.35)),
    sum = W.reduce((s, v) => s + v, 0),
    out = [];
  L.forEach((q, i) => {
    const m = Math.max(1, Math.round((n * W[i]) / sum)),
      s = q.inv ? -1 : 1,
      A = [];
    for (let k = 0; k <= m; k++) {
      const a = lerp(q.a0, q.a1, k / m),
        c = Math.cos(a),
        d = -Math.sin(a);
      A.push(V(q.x + c * q.r, q.z + d * q.r, [c * s, d * s]));
    }
    out.push(A);
  });
  const P = [];
  out.forEach((A, i) => {
    const B = out[(i + 1) % out.length],
      e = A[A.length - 1],
      f = B[0];
    if (Math.hypot(e.x - f.x, e.z - f.z) < 1e-3) {
      f.a = e.a;
      A.pop();
    } else {
      const k = normal([e.x, e.z], [f.x, f.z]);
      e.b = k;
      f.a = k;
    }
  });
  out.forEach((A) => P.push(...A));
  return P;
}
const roundP = (w, d, r, n) => {
  const a = w / 2 - r,
    b = d / 2 - r,
    q = Math.PI / 2;
  return arcs(
    [
      [-a, b, 2],
      [a, b, 3],
      [a, -b, 4],
      [-a, -b, 5],
    ].map(([x, z, k]) => ({ x, z, r, a0: k * q, a1: (k + 1) * q })),
    n,
  );
};
const ellipseP = (w, d, e, n) => {
  // superellipse, points spread by length and turning
  const f = [],
    m = 360,
    a = w / 2,
    b = d / 2,
    sp = (v, p) => Math.sign(v) * Math.abs(v) ** p;
  for (let i = 0; i < m; i++) {
    const t = (i / m) * TAU - Math.PI * 0.75,
      x = a * sp(Math.cos(t), 2 / e),
      z = -b * sp(Math.sin(t), 2 / e),
      nx = sp(x / a, e - 1) / a,
      nz = sp(z / b, e - 1) / b,
      l = Math.hypot(nx, nz);
    f.push([x, z, nx / l, nz / l]);
  }
  const S = [0];
  for (let i = 0; i < m; i++) {
    const p = f[i],
      q = f[(i + 1) % m];
    S.push(
      S[i] + Math.hypot(q[0] - p[0], q[1] - p[1]) / (a + b) + Math.acos(clamp(p[2] * q[2] + p[3] * q[3], -1, 1)) * 0.9,
    );
  }
  const P = [];
  for (let k = 0, i = 0; k < n; k++) {
    const s = (S[m] * k) / n;
    while (S[i + 1] <= s) i++;
    const p = f[i];
    P.push(V(p[0], p[1], [p[2], p[3]]));
  }
  return P;
};
/** Two bows with cut tips of width tip. */
const lensP = (w, d, tip, n) => {
  const s = (d - tip) / 2,
    R = ((w * w) / 4 + s * s) / (2 * s),
    f = Math.asin(w / 2 / R),
    q = Math.PI / 2;
  return arcs(
    [
      { x: 0, z: d / 2 - R, r: R, a0: -q - f, a1: -q + f },
      { x: 0, z: R - d / 2, r: R, a0: q - f, a1: q + f },
    ],
    n,
  );
};
/** Triangle with round corners and bulged sides, one corner towards angle a0. */
const triP = (w, d, r, bulge, a0, n) => {
  const c = 1 - r,
    e = 1.2 / bulge,
    h = Math.hypot(c / 2 + e, 0.866 * c),
    f = Math.atan2(0.866 * c, c / 2 + e),
    L = [];
  for (let k = 0; k < 3; k++) {
    const t = a0 + (k * TAU) / 3,
      s = t + TAU / 6;
    L.push(
      { x: Math.cos(t) * c, z: -Math.sin(t) * c, r, a0: t - TAU / 6 + f, a1: t + TAU / 6 - f },
      { x: -Math.cos(s) * e, z: Math.sin(s) * e, r: r + h, a0: s - f, a1: s + f },
    );
  }
  const P = arcs(L, n),
    B = bounds(P);
  return xf(
    P,
    w / (B.x1 - B.x0),
    d / (B.z1 - B.z0),
    0,
    (-(B.x0 + B.x1) / 2) * (w / (B.x1 - B.x0)),
    (-(B.z0 + B.z1) / 2) * (d / (B.z1 - B.z0)),
  );
};
/** k round lobes with sharp valleys. */
const lobeP = (w, d, k, deep, n) => {
  const p = 1,
    g = p * Math.sin(Math.PI / k),
    r = g * deep,
    m = p * Math.cos(Math.PI / k) + Math.sqrt(Math.max(0, r * r - g * g)),
    f = Math.atan2(m * Math.sin(Math.PI / k), m * Math.cos(Math.PI / k) - p),
    o = 1 / (p + r),
    L = [];
  for (let i = 0; i < k; i++) {
    const t = ((i + 0.5) / k) * TAU;
    L.push({ x: Math.cos(t) * p * o, z: -Math.sin(t) * p * o, r: r * o, a0: t - f, a1: t + f });
  }
  return xf(arcs(L, n), w / 2, d / 2);
};
/** Curved slab of depth d: front bows by s (s < 0 hollow). */
const bowP = (w, d, s, n) => {
  const k = Math.abs(s),
    R = ((w * w) / 4 + k * k) / (2 * k),
    f = Math.asin(w / 2 / R),
    q = Math.PI / 2,
    g = Math.sign(s);
  if (g > 0)
    return arcs(
      [
        { x: 0, z: d / 2 - R, r: R, a0: -q - f, a1: -q + f },
        { x: 0, z: -d / 2 + k * 0.35 - R, r: R, a0: q + 0, a1: q + 0 },
      ].map((c, i) =>
        i ? { x: 0, z: -d / 2 - R + k * 0.4, r: R, a0: -q + f * 0.999, a1: -q - f * 0.999, inv: true } : c,
      ),
      n,
    );
  return arcs(
    [
      { x: 0, z: d / 2 - k + R, r: R, a0: q + f, a1: q - f, inv: true },
      { x: 0, z: -d / 2 + R, r: R, a0: q - f, a1: q + f },
    ],
    n,
  );
};

/** Scales, turns and moves a plan; normals follow. */
function xf(P, sx, sz = sx, rot = 0, dx = 0, dz = 0) {
  const c = Math.cos(rot),
    s = Math.sin(rot),
    T = (v) => {
      let x = v[0] / sx,
        z = v[1] / sz;
      const l = Math.hypot(x, z) || 1;
      x /= l;
      z /= l;
      return [x * c + z * s, z * c - x * s];
    };
  return P.map((p) => {
    const x = p.x * sx,
      z = p.z * sz,
      a = T(p.a);
    return V(x * c + z * s + dx, z * c - x * s + dz, a, p.a === p.b ? a : T(p.b));
  });
}
/** Offset with mitres, d > 0 shrinks. */
function insetP(P, d) {
  const n = P.length,
    O = P.map((p) => {
      const k = Math.max(0.35, 1 + p.a[0] * p.b[0] + p.a[1] * p.b[1]);
      return { ...p, x: p.x - ((p.a[0] + p.b[0]) * d) / k, z: p.z - ((p.a[1] + p.b[1]) * d) / k };
    });
  if (d < 0.7) return O;
  for (const s of breaks(P))
    for (const e of [1, -1])
      for (let i = 1; i < n / 3; i++) {
        const k = (s + e * i + n * 2) % n,
          t = e > 0 ? P[k].a : P[k].b;
        if (((O[k].x - O[s].x) * t[1] - (O[k].z - O[s].z) * t[0]) * e > 0.02) break;
        O[k].x = O[s].x;
        O[k].z = O[s].z;
      } // points of a curve that the moved corner has passed
  for (let j = 0; j < 4; j++)
    for (let i = 0; i < n; i++) {
      const a = O[i],
        b = O[(i + 1) % n],
        q = P[i].b;
      if ((b.x - a.x) * q[1] - (b.z - a.z) * q[0] < -1e-6) {
        a.x = b.x = (a.x + b.x) / 2;
        a.z = b.z = (a.z + b.z) / 2;
      }
    }
  return O;
}
const pts = (P) => P.map((p) => [p.x, p.z]);
function bounds(P) {
  let x0 = 1e9,
    x1 = -1e9,
    z0 = 1e9,
    z1 = -1e9;
  for (const p of P) {
    x0 = Math.min(x0, p.x);
    x1 = Math.max(x1, p.x);
    z0 = Math.min(z0, p.z);
    z1 = Math.max(z1, p.z);
  }
  return { x0, x1, z0, z1 };
}
/** Largest z (front) or smallest z (back) of the outline at x. */
function edgeZ(P, x, front = true) {
  let r = front ? -1e9 : 1e9;
  P.forEach((p, i) => {
    const q = P[(i + 1) % P.length];
    if ((p.x - x) * (q.x - x) > 0 || Math.abs(p.x - q.x) < 1e-6) return;
    const z = lerp(p.z, q.z, (x - p.x) / (q.x - p.x));
    r = front ? Math.max(r, z) : Math.min(r, z);
  });
  return Math.abs(r) < 1e8 ? r : front ? bounds(P).z1 : bounds(P).z0;
}
function inside(P, x, z) {
  let c = false;
  for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
    const a = P[i],
      b = P[j];
    if (a.z > z !== b.z > z && x < ((b.x - a.x) * (z - a.z)) / (b.z - a.z) + a.x) c = !c;
  }
  return c;
}
/** Rectangle that fits into a plan, keeping `gap` from the outline. */
function inner(P, gap = 1) {
  const B = bounds(P),
    cx = P.reduce((s, p) => s + p.x, 0) / P.length,
    cz = P.reduce((s, p) => s + p.z, 0) / P.length,
    q = Math.min(B.x1 - B.x0, B.z1 - B.z0) < 1 ? 0 : 1;
  let best = null;
  for (const e of [0.6, 0.8, 1, 1.25, 1.6]) {
    let lo = 0,
      hi = 1;
    for (let i = 0; i < 12; i++) {
      const k = (lo + hi) / 2,
        w = ((B.x1 - B.x0) / 2) * k * Math.min(1, e),
        d = ((B.z1 - B.z0) / 2) * k * Math.min(1, 1 / e);
      let ok = true;
      for (let t = -1; t <= 1 && ok; t += 0.25)
        for (const s of [-1, 1])
          if (!inside(P, cx + w * t, cz + d * s) || !inside(P, cx + w * s, cz + d * t)) ok = false;
      if (ok) lo = k;
      else hi = k;
    }
    const w = ((B.x1 - B.x0) / 2) * lo * Math.min(1, e) - gap,
      d = ((B.z1 - B.z0) / 2) * lo * Math.min(1, 1 / e) - gap;
    if (w > 0 && d > 0 && (!best || w * d > best.w * best.d)) best = { w, d };
  }
  if (!best || !q) return { x0: cx - 1, x1: cx + 1, z0: cz - 1, z1: cz + 1 };
  return { x0: cx - best.w, x1: cx + best.w, z0: cz - best.d, z1: cz + best.d };
}
const breaks = (P) => P.flatMap((p, i) => (p.a[0] * p.b[0] + p.a[1] * p.b[1] < 0.9995 ? [i] : []));
/** Walls between sharp corners: lists of vertex indices. */
function runs(P) {
  const B = breaks(P),
    n = P.length;
  if (!B.length) return [Array.from({ length: n + 1 }, (_, i) => i % n)];
  return B.map((s, k) => {
    const e = B[(k + 1) % B.length] + (k + 1 >= B.length ? n : 0),
      r = [];
    for (let i = s; i <= e; i++) r.push(i % n);
    return r;
  });
}
/** Is a point inside one of the boxes that stand in the way (cores and blades going down to the ground), with margin m? */
const hits = (L, x, z, m) => (L || []).some((q) => x > q.x0 - m && x < q.x1 + m && z > q.z0 - m && z < q.z1 + m);
const dist = (p, q) => Math.hypot(p.x - q.x, p.z - q.z),
  yAt = (y, p) => (typeof y === 'function' ? y(p.x, p.z) : y);

// ================================================================================================ surfaces
/**
 * Wall through rows [{ P, y }] (y number or (x,z) -> y), all plans with the same number of points. Facade materials get whole bays per wall.
 * o: mat, bay, fh, hex, yb (height where a floor starts), metre (flat walls that lean or narrow: posts stay vertical and are cut at the edge), flip (looks inwards).
 */
function loft(mb, rows, { mat = M.CURTAIN_GRID, bay = 3, fh = FH, hex, yb, metre = false, flip = false, p0 = 0 } = {}) {
  if (hex !== undefined) mb.color(hex);
  const fac = mat >= 40,
    R0 = rows[0].P,
    f = flip ? -1 : 1,
    y0 = yb ?? yAt(rows[0].y, R0[0]),
    top = rows[rows.length - 1].P;
  for (const run of runs(R0)) {
    const m = run.length - 1,
      S = [0],
      Q = [0];
    for (let i = 0; i < m; i++) {
      S.push(S[i] + dist(R0[run[i]], R0[run[i + 1]]));
      Q.push(Q[i] + dist(top[run[i]], top[run[i + 1]]));
    }
    const big = Q[m] > S[m] ? Q : S,
      L = big[m];
    if (L < 0.05) continue;
    const nb = Math.max(1, Math.round(L / bay)),
      bw = L / nb,
      src = Q[m] > S[m] ? top : R0,
      e0 = src[run[0]],
      e1 = src[run[m]],
      ex = (e1.x - e0.x) / L,
      ez = (e1.z - e0.z) / L,
      mx = (e0.x + e1.x) / 2,
      mz = (e0.z + e1.z) / 2;
    mb.mat(mat, fac ? Math.min(255, Math.round(bw * 10)) : p0, fac ? Math.min(255, Math.round(fh * 10)) : 0);
    const k0 = mb.nv,
      n = rows.length;
    for (let k = 0; k < n; k++)
      for (let i = 0; i <= m; i++) {
        const p = rows[k].P[run[i]],
          N = i ? p.a : p.b,
          y = yAt(rows[k].y, p),
          d = rows[Math.max(0, k - 1)],
          u = rows[Math.min(n - 1, k + 1)],
          pd = d.P[run[i]],
          pu = u.P[run[i]],
          dy = yAt(u.y, pu) - yAt(d.y, pd),
          sl = dy > 0.01 ? ((pd.x - pu.x) * N[0] + (pd.z - pu.z) * N[1]) / dy : 0,
          s = metre ? (p.x - mx) * ex + (p.z - mz) * ez + L / 2 : big[i];
        mb.v(p.x, y, p.z, N[0] * f, clamp(sl, -2, 2) * f, N[1] * f, fac ? s / bw : s, fac ? (y - y0) / fh : y);
      }
    for (let k = 0; k < n - 1; k++)
      for (let i = 0; i < m; i++) {
        const a = k0 + k * (m + 1) + i,
          b = a + 1,
          c = b + m + 1,
          d = a + m + 1;
        if (flip) {
          mb.i3(a, c, b);
          mb.i3(a, d, c);
        } else {
          mb.i3(a, b, c);
          mb.i3(a, c, d);
        }
      }
  }
}
/** Flat ring between two outlines with the same number of points (A outside). */
function ring(mb, A, B, y, up = true) {
  for (let i = 0; i < A.length; i++) {
    const j = (i + 1) % A.length,
      q = [A[i], A[j], B[j], B[i]];
    if (dist(q[0], q[1]) < 1e-3) continue;
    if (!up) q.reverse();
    mb.quad(...q.map((p) => [p.x, yAt(y, p), p.z]));
  }
}
const cap = (mb, P, y, up = true) => mb.poly(pts(P), y, up);
/** Belt standing `out` in front of a wall. */
function belt(mb, P, y0, y1, out, hex, mat = M.METAL_PANEL, p0 = 0) {
  const A = insetP(P, -out);
  mb.color(hex);
  loft(
    mb,
    [
      { P: A, y: y0 },
      { P: A, y: y1 },
    ],
    { mat, p0 },
  );
  mb.mat(mat, p0);
  ring(mb, A, P, y1);
  ring(mb, A, P, y0, false);
}
/** Blade on a wall through points [{ x, z, y, n }]: front, both cheeks, top and bottom. */
function blade(mb, L, w, d, back = 0, ends = [0.07, -0.07]) {
  // the ends keep away from floors and soffits
  const q = L.map((p0, i) => {
    const p = { ...p0, y: p0.y + (i ? (i === L.length - 1 ? ends[1] : 0) : ends[0]) };
    const tx = (p.n[1] * w) / 2,
      tz = (-p.n[0] * w) / 2,
      o = (s, e) => [p.x + tx * s + p.n[0] * e, p.y, p.z + tz * s + p.n[1] * e];
    return [o(-1, -back), o(-1, d), o(1, d), o(1, -back)];
  });
  for (let i = 0; i < q.length - 1; i++) {
    const [a, b, c, e] = q[i],
      [A, B, C, E] = q[i + 1];
    mb.quad(b, c, C, B);
    mb.quad(a, b, B, A);
    mb.quad(c, e, E, C);
  }
  const t = q[q.length - 1],
    s = q[0];
  mb.quad(t[1], t[2], t[3], t[0]);
  mb.quad(s[0], s[3], s[2], s[1]);
}
/** Vertical blades in front of the posts of a facade: every `step` bays along every wall, never on its ends. */
function ribs(mb, rows, { bay = 3, step = 1, w = 0.14, d = 0.35, hex = 0xf4f6f6, mat = M.PLAIN, skip } = {}) {
  mb.use(hex, mat);
  const R0 = rows[0].P;
  for (const run of runs(R0)) {
    const S = [0];
    for (let i = 1; i < run.length; i++) S.push(S[i - 1] + dist(R0[run[i - 1]], R0[run[i]]));
    const L = S[S.length - 1],
      nb = Math.max(1, Math.round(L / bay)),
      loop = run[0] === run[run.length - 1];
    for (let k = loop ? 0 : step; k < nb; k += step) {
      const s = (L * k) / nb;
      let i = 0;
      while (S[i + 1] < s - 1e-6) i++;
      const t = (s - S[i]) / (S[i + 1] - S[i]);
      if (skip && skip(lerp(R0[run[i]].x, R0[run[i + 1]].x, t), lerp(R0[run[i]].z, R0[run[i + 1]].z, t))) continue;
      blade(
        mb,
        rows.map((r) => {
          const p = r.P[run[i]],
            q = r.P[run[i + 1]],
            n = [lerp(p.b[0], q.a[0], t), lerp(p.b[1], q.a[1], t)],
            l = Math.hypot(...n),
            x = lerp(p.x, q.x, t),
            z = lerp(p.z, q.z, t);
          return { x, z, y: yAt(r.y, { x, z }), n: [n[0] / l, n[1] / l] };
        }),
        w,
        d,
      );
    }
  }
}
/** Metal beads on the corners of a shaft. */
function beads(mb, rows, w, d, hex, mat = M.PLAIN, only, ends) {
  mb.use(hex, mat, mat === M.EMISSIVE ? 40 : 0);
  for (const i of only || breaks(rows[0].P))
    blade(
      mb,
      rows.map((r) => {
        const p = r.P[i],
          n = [p.a[0] + p.b[0], p.a[1] + p.b[1]],
          l = Math.hypot(...n) || 1;
        return { x: p.x, z: p.z, y: yAt(r.y, p), n: [n[0] / l, n[1] / l] };
      }),
      w,
      d,
      0.25,
      ends,
    );
}
/** Bar lying on a leaning wall between two points [x,y,z]; n = [nx,nz]. */
function strut(mb, a, b, n, w, d, front = false) {
  const D = [b[0] - a[0], b[1] - a[1], b[2] - a[2]],
    l = Math.hypot(...D),
    t = D.map((v) => v / l),
    N = [n[0], 0, n[1]],
    s = [N[1] * t[2] - N[2] * t[1], N[2] * t[0] - N[0] * t[2], N[0] * t[1] - N[1] * t[0]],
    P = (p, e, o) => p.map((v, i) => v + (s[i] * e * w) / 2 + N[i] * o);
  const f = [P(a, -1, d), P(b, -1, d), P(b, 1, d), P(a, 1, d)];
  mb.quad(...f);
  if (front) return;
  mb.quad(P(a, -1, 0), P(b, -1, 0), f[1], f[0]);
  mb.quad(P(b, 1, 0), P(a, 1, 0), f[3], f[2]);
}
/** Rows of a shaft from y0 to y1; `every` = height of a piece when the shaft is curved. */
const rowsOf = (at, y0, y1, every = 1e9) => {
  const n = Math.max(1, Math.round((y1 - y0) / every));
  return Array.from({ length: n + 1 }, (_, i) => {
    const y = lerp(y0, y1, i / n);
    return { P: at(y), y };
  });
};

// ================================================================================================ shaft, crown, roof
/**
 * Shaft from y0 to y1 with plan at(y). o: mat, bay, hex, step (piece height per lod when curved), metre, belts [{ y, h, kind: 'louver' | 'neck' | 'garden' }], trim (colour of the belts), ribs (see ribs), bead [w, d], lines (floors between thin belts).
 */
function shaft(mb, lod, at, y0, y1, o, r) {
  const st = o.step ? o.step[lod] : 1e9,
    B = lod > 1 ? [] : (o.belts || []).filter((q) => q.y > y0 + FH && q.y + q.h < y1 - FH),
    skin = { mat: o.mat, bay: o.bay ?? 3, hex: o.hex, metre: o.metre, yb: y0 };
  let y = y0;
  for (const q of [...B, null]) {
    const e = q ? q.y : y1,
      R = rowsOf(at, y, e, st);
    loft(mb, R, skin);
    if (o.ribs && lod < (o.ribs.far ? 2 : 1))
      ribs(mb, R, {
        bay: skin.bay,
        ...o.ribs,
        ...(lod ? { d: Math.max(0.4, o.ribs.d ?? 0.35), step: (o.ribs.step ?? 1) * 2 } : {}),
      });
    if (o.bead && lod < 2) beads(mb, R, o.bead[0], o.bead[1], o.trim, M.METAL_PANEL, o.beadAt);
    if (o.lines && !lod)
      for (let k = o.lines; y + k * FH < e - 1; k += o.lines)
        belt(mb, at(y + k * FH), y + k * FH - 0.18, y + k * FH + 0.12, o.lineOut ?? 0.16, o.trim);
    if (!q) break;
    const t = q.y + q.h,
      A = at(q.y),
      C = at(t);
    if (q.kind === 'louver') {
      loft(
        mb,
        [
          { P: A, y: q.y },
          { P: C, y: t },
        ],
        { mat: M.LOUVER, bay: skin.bay * 2, fh: q.h, hex: q.hex ?? o.trim, metre: o.metre },
      );
      if (!lod) {
        belt(mb, A, q.y - 0.25, q.y + 0.25, 0.3, o.trim);
        belt(mb, C, t - 0.25, t + 0.25, 0.3, o.trim);
      }
    } else neck(mb, lod, A, C, q.y, t, o, r, q.kind === 'garden', q.in);
    y = t;
  }
}
/** Open storey(s): set back glass, columns at the edge, trees and glass railing for gardens. */
function neck(mb, lod, A, C, y0, y1, o, rng, garden, ins = garden ? 5 : 1.8) {
  const s = new Rng(rng.uint()),
    B = bounds(A),
    i = Math.min(ins, Math.min(B.x1 - B.x0, B.z1 - B.z0) * 0.22),
    I = insetP(A, i);
  mb.use(garden ? 0xe2d8c8 : 0xc3ccd2, garden ? M.PAVING : M.ROOF_FLAT);
  ring(mb, A, I, y0);
  mb.use(0xf4f4f0, M.METAL_PANEL);
  ring(mb, C, insetP(C, i), y1, false);
  loft(
    mb,
    [
      { P: I, y: y0 },
      { P: insetP(C, i), y: y1 },
    ],
    { mat: M.CURTAIN_BLUE, bay: 3, hex: 0x6f9fd0, yb: y0 },
  );
  const E = insetP(A, 0.9),
    n = runLen(E),
    cols = Math.max(4, Math.round(n / (garden ? 10 : 7) / (lod ? 2.6 : 1)));
  mb.use(o.trim, M.METAL_PANEL);
  const posts = [];
  walk(E, cols, (x, z, yaw) => {
    if (hits(o.solid, x, z, 0.7)) return;
    posts.push([x, z]);
    place(mb, x, 0, z, yaw, () => mb.box(-0.45, y0, -0.45, 0.45, y1, 0.45, 'xXzZ'));
  });
  if (lod) return;
  if (!garden) {
    mb.use(0xfff0cc, M.EMISSIVE, 40);
    walk(insetP(A, i * 0.5), cols, (x, z, yaw) =>
      place(mb, x, 0, z, yaw, () => mb.box(-0.8, y1 - 0.03, -0.12, 0.8, y1 - 0.03, 0.12, 'y')),
    );
    return;
  }
  sheet(mb.use(0xb9d9ea, M.GLASS), pts(insetP(A, 0.25)), y0, y0 + 1.25, true);
  const T = s.pick(['tree_round_s', 'tree_sakura', 'tree_round_s']);
  walk(insetP(A, 2.4), Math.round(n / 9), (x, z, yaw, k) => {
    const h = s.f(0.55, 0.8),
      l = s.f(2.2, 4),
      c = Math.cos(yaw),
      e = Math.sin(yaw);
    if (
      posts.some(
        ([a, b]) => Math.abs((a - x) * c - (b - z) * e) < l / 2 + 0.7 && Math.abs((a - x) * e + (b - z) * c) < 1.5,
      )
    )
      return;
    place(mb, x, y0, z, yaw, () => {
      mb.use(0xe3e6e6, M.CONCRETE).cbox(0, 0, 0, l, 0.55, 1.6, 'xXzZ');
      mb.use(0x8cc66e, M.LEAVES).cbox(0, 0.5, 0, l - 0.2, 0.25, 1.4, 'Y');
    });
    if (k % 2 === 0 || y1 - y0 > 9) prop(mb, T, x, y0 + 0.5, z, s.f(0, 6), Math.min(h, (y1 - y0 - 1) / 7), k + 1);
  });
}
const runLen = (P) => P.reduce((s, p, i) => s + dist(p, P[(i + 1) % P.length]), 0);
/** Calls fn(x, z, yaw, k) at n even places along the outline; yaw looks outwards. */
function walk(P, n, fn, off = 0.5) {
  const L = runLen(P);
  let i = 0,
    s = 0;
  for (let k = 0; k < n; k++) {
    const t = (L * (k + off)) / n;
    let l;
    while (s + (l = dist(P[i], P[(i + 1) % P.length])) < t) {
      s += l;
      i++;
    }
    const p = P[i],
      q = P[(i + 1) % P.length],
      u = (t - s) / l,
      m = normal([p.x, p.z], [q.x, q.z]);
    fn(lerp(p.x, q.x, u), lerp(p.z, q.z, u), Math.atan2(m[0], m[1]), k);
  }
}
/**
 * Roof at y inside a screen that goes on up to `top` (number or (x,z) -> y), with plant inside. P1 = outline of the screen's upper edge.
 * o: mat, hex, trim, t (thickness), heli, density, glow (colour of the light line), roof (colour), clutter false = empty.
 */
function crown(mb, lod, P, y, top, o, rng) {
  const s = new Rng(rng.uint()),
    P1 = o.P1 || P,
    t = o.t ?? 0.45,
    skin = { mat: o.mat ?? M.CURTAIN_GRID, bay: o.bay ?? 3, hex: o.hex, metre: o.metre, yb: y };
  loft(
    mb,
    [
      { P, y },
      { P: P1, y: top },
    ],
    skin,
  );
  mb.use(o.roof ?? 0xc3ccd2, M.ROOF_FLAT);
  if (lod > 1) {
    if (typeof top === 'function') {
      const c = P1.reduce((a, p) => [a[0] + p.x / P1.length, a[1] + p.z / P1.length], [0, 0]),
        C = [c[0], yAt(top, { x: c[0], z: c[1] }), c[1]];
      P1.forEach((p, i) => {
        const q = P1[(i + 1) % P1.length];
        mb.tri([p.x, yAt(top, p), p.z], [q.x, yAt(top, q), q.z], C);
      });
    } else cap(mb, P1, top);
    return;
  }
  const I = insetP(P, t),
    I1 = insetP(P1, t);
  cap(mb, I, y);
  loft(
    mb,
    [
      { P: I, y },
      { P: I1, y: top },
    ],
    { mat: M.PLAIN, hex: mixHex(o.hex, 0xdfe6ea, 0.6), flip: true },
  );
  mb.use(o.trim ?? 0xf4f6f6, M.PLAIN);
  ring(mb, P1, I1, top);
  if (o.glow && typeof top !== 'function') {
    const A = insetP(P1, -0.12);
    mb.use(o.glow, M.EMISSIVE, 60);
    if (!lod) belt(mb, P1, top - 1.3, top - 0.5, 0.12, o.glow, M.EMISSIVE, 60);
    else
      loft(
        mb,
        [
          { P: A, y: top - 1.6 },
          { P: A, y: top - 0.4 },
        ],
        { mat: M.EMISSIVE, p0: 60, hex: o.glow },
      );
  }
  if (o.clutter === false) return;
  const q = inner(I1 === I ? I : bounds(I1).x1 < bounds(I).x1 ? I1 : I, 0.6);
  roofClutter(
    mb,
    q.x0,
    q.z0,
    q.x1,
    q.z1,
    y,
    s,
    {
      density: Math.min(0.4, o.density ?? 0.4),
      big: true,
      helipad: o.heli,
      hex: 0xe9ecec,
      max: lod ? 3 : 10,
      avoid: o.avoid || [],
      solar: o.solar,
      garden: o.green,
    },
    lod,
  );
}
/** Mast in stages with rings and red lamps. */
function spire(mb, lod, x, z, y, h, { r = 1.1, hex = 0xf4f6f6, rings = 3, stripes = false } = {}) {
  if (lod > 1) {
    mb.use(hex, M.PLAIN).cyl(x, y, z, r, h, 3, { r1: r * 0.2, cap: false });
    return;
  }
  if (lod) {
    mb.use(hex, M.PLAIN).cyl(x, y, z, r, h, 5, { r1: r * 0.12, cap: false });
    return;
  }
  const K = [0, 0.38, 0.7, 1],
    R = [r, r * 0.66, r * 0.4, r * 0.07];
  for (let i = 0; i < 3; i++) {
    mb.use(stripes && i % 2 === 0 ? 0xe5522f : hex, M.PLAIN).cyl(x, y + K[i] * h, z, R[i], (K[i + 1] - K[i]) * h, 10, {
      r1: R[i + 1] * (i === 2 ? 1 : 1.18),
      cap: true,
    });
  }
  mb.use(mixHex(hex, 0x8b99a8, 0.35), M.PLAIN);
  for (let i = 1; i <= rings; i++) {
    const u = (i / (rings + 1)) * 0.75,
      q = lerp(r, r * 0.4, u) + 0.35;
    mb.cyl(x, y + u * h, z, q, 0.3, 12, { capBottom: true });
  }
  mb.use(0xff5a3c, M.EMISSIVE, 160);
  for (const u of [0.38, 0.7])
    for (const s of [-1, 1]) mb.cbox(x + s * r * 0.9, y + u * h, z, 0.35, 0.4, 0.35, 'xXyYzZ');
  mb.sphere(x, y + h, z, 0.28, 6, 4);
}
/** Red obstruction lights on the corners of a roof. */
function beacons(mb, lod, P, y) {
  if (lod) return;
  mb.use(0xff5a3c, M.EMISSIVE, 150);
  walk(insetP(P, 0.35), 4, (x, z) => mb.cbox(x, yAt(y, { x, z }) + 0.02, z, 0.3, 0.45, 0.3), 0.02);
}

// ================================================================================================ colours and site
const GLASS = [0x9cc7ea, 0xb5d8f2, 0x7fb2e0, 0xa9d3e8, 0xc9e4f4, 0x5e8fc2, 0x93cdd6, 0x86bdec],
  WHITE = [0xf4f6f6, 0xe9eef1, 0xf4f1ea, 0xdfe7ee],
  STONE = [0xf4f1ea, 0xede7db, 0xe9d9c3, 0xe3e8ec, 0xf2e4d0, 0xdcc4a4],
  METAL = [0xf4f6f6, 0xd3dde4, 0xc49a6c, 0xe0c79c, 0x7f93ab, 0xf4f6f6];
/** Colours of a building: wall = colour of the main skin, trim = metal, stone = base and cores. style 'glass' | 'white' | 'stone'. */
function scheme(r, style) {
  const g = vary(r, r.pick(GLASS), 0.05),
    w = vary(r, r.pick(WHITE), 0.03),
    s = vary(r, r.pick(STONE), 0.04);
  return {
    wall: { glass: g, white: w, stone: s }[style],
    glass: g,
    trim: r.pick(METAL),
    stone: s,
    roof: r.pick([0xc3ccd2, 0xb5c0c8, 0xd3d8d8, 0xa9c4d8, 0x9dbfa2]),
    pave: r.pick(['paving', 'plaza', 'stone', 'plaza']),
    accent: r.pick([0xc49a6c, 0x5f7fa8, 0xe5522f, 0x3f9a78, 0x7f93ab]),
  };
}
/**
 * Everything about lot and base. o: style, foot 'lobby' | 'skirt' | undefined (choice), asp [min, max] width / depth of the tower, max [w, d], slim (metres of width per floor).
 * Result: q = box of the tower, pod = podium box or null, wing = low shop building beside the tower or null, y0 = height where the shaft starts, H = roof height.
 */
function design(b, r, o = {}) {
  const C = scheme(r, o.style ?? 'glass'),
    X = b.w / 2,
    Z = b.d / 2,
    s = r.sign(),
    side = r.f(2.6, 4),
    dw = b.w < 40 ? 4 : 5.4,
    bd = r.f(4, 6),
    F = b.floors,
    H = F * FH,
    fd = clamp(b.d * r.f(0.14, 0.26), 6.5, 17);
  const a = { x0: s < 0 ? -X + dw : -X + side, x1: s < 0 ? X - side : X - dw, z0: -Z + bd, z1: Z - fd },
    W = a.x1 - a.x0,
    D = a.z1 - a.z0,
    skirt = o.foot ? o.foot === 'skirt' : r.chance(W > 44 ? 0.7 : 0.45),
    e = skirt ? r.f(2.2, 4) : 0;
  const want = clamp((27 + F * 0.36) * r.f(0.86, 1.1), 22, o.max?.[0] ?? 60),
    as = r.f(...(o.asp ?? [0.9, 1.35]));
  let w = Math.min(W - 2 * e, want * Math.max(1, Math.sqrt(as))),
    d = Math.min(D - 2 * e, w / as, o.max?.[1] ?? 56);
  w = Math.min(w, d * Math.max(as, o.asp?.[1] ?? 1.35) * 1.15);
  const left = W - w - 2 * e,
    wingOn = !skirt && left > 15 && r.chance(0.72),
    ws = r.sign(),
    wk = r.f(0.8, 1),
    wd = r.f(0.7, 1),
    wf = r.i(2, 4),
    nf = r.i(3, F > 38 ? 6 : 4),
    kx = r.f(-0.7, 0.7),
    kz = r.f(0.55, 1),
    fine = new Rng(r.uint());
  let cx = (a.x0 + a.x1) / 2,
    cz,
    pod = null,
    wing = null;
  if (skirt) {
    const pw = Math.min(W, w + 2 * e + Math.max(0, left) * wk);
    pod = { x0: cx - pw / 2, x1: cx + pw / 2, z0: a.z0, z1: a.z1 };
    cx += (kx * Math.max(0, pw - w - 2 * e)) / 2;
    cz = lerp(a.z0 + e + d / 2, a.z1 - e - d / 2, kz);
  } else {
    cz = a.z1 - d / 2;
    if (wingOn) {
      cx = ws > 0 ? a.x0 + w / 2 : a.x1 - w / 2;
      const gap = 5;
      wing = ws > 0 ? { x0: cx + w / 2 + gap, x1: a.x1 } : { x0: a.x0, x1: cx - w / 2 - gap };
      wing.z1 = a.z1 - r.f(0, 1);
      wing.z0 = Math.max(a.z0, wing.z1 - clamp(D * wd, 12, 34));
    } else r.next();
  }
  return {
    b,
    C,
    X,
    Z,
    s,
    dw,
    bd,
    a,
    F,
    H,
    q: { x0: cx - w / 2, x1: cx + w / 2, z0: cz - d / 2, z1: cz + d / 2 },
    cx,
    cz,
    w,
    d,
    pod,
    wing,
    wf,
    nf,
    y0: pod ? nf * FH : LOBBY,
    fine,
    ex: cx,
    ew: clamp(w * 0.27, 6.5, 11),
  };
}
const box4 = (q) => rectP(q.x1 - q.x0, q.z1 - q.z0, (q.x0 + q.x1) / 2, (q.z0 + q.z1) / 2);

/** Sign slots of companies that suit a tower (bank, law, accounting, technology, offices, credit union, shipping, studio, data). */
const FIRMS = [63, 64, 66, 68, 70, 71, 72, 74, 78];
/** Lot, plaza, drive, podium or lobby. P = outline of the tower at its foot. Returns y where the shaft starts. */
function ground(mb, lod, D, rng, P) {
  const { b, C, X, Z, s, dw, bd, pod, wing } = D,
    r = new Rng(rng.uint()),
    kS = new Rng(rng.uint()),
    kP = new Rng(rng.uint()),
    kW = new Rng(rng.uint()),
    kL = new Rng(rng.uint());
  mb.setSeed(b.seed);
  D.name = new Rng(b.seed + 11).pick(FIRMS);
  if (lod > 1) {
    if (pod) podium(mb, lod, D, pod, D.nf, kP, P);
    else
      loft(
        mb,
        [
          { P, y: -b.drop },
          { P, y: LOBBY },
        ],
        { mat: M.CURTAIN_GRID, bay: 4, fh: LOBBY, hex: mixHex(C.wall, 0x7fa8d8, 0.5), yb: 0 },
      );
    if (pod) hall2(mb, D, pod.z1 + 1.1, 1.1, LOBBY - 1.6);
    else {
      const { I, w, zb, rec } = lobbyPlan(D, P, kL.f(2.4, 3.4));
      hall2(mb, D, edgeZ(I, D.ex) + 1.8, 4, 5.4);
      mb.use(mixHex(C.stone, 0xb5c0c8, 0.3), M.METAL_PANEL).box(
        D.cx - w / 2,
        -b.drop,
        zb,
        D.cx + w / 2,
        5.6,
        zb + rec + 3,
        'xXzY',
      );
    }
    if (wing) podium(mb, lod, D, wing, D.wf, kW);
    return D.y0;
  }
  const front = pod ? pod.z1 : D.q.z1,
    xd = s < 0 ? [-X, -X + dw] : [X - dw, X],
    ex = D.ex,
    aw = D.ew / 2 + 2.2,
    slope = b.front < -0.3,
    bandHex = r.pick([0xc4b7a4, 0xaebccb, 0xcfc6b8, 0xb9c4cc]),
    foot = [pod, wing].filter(Boolean),
    Q = pod || D.q;
  const areas = [
      { x0: -X, x1: X, z0: -Z, z1: -Z + bd - 0.8, kind: 'asphalt' },
      { x0: xd[0], x1: xd[1], z0: -Z, z1: Z, kind: 'asphalt' },
    ],
    fz = Z - 0.02;
  if (!lod) {
    const n = r.i(1, 3);
    for (let i = 0; i < n; i++) {
      const z = lerp(front + 2.4, Z - 1.6, (i + 0.5) / n);
      areas.push({
        x0: s < 0 ? xd[1] + 0.6 : -X + 0.4,
        x1: s < 0 ? X - 0.4 : xd[0] - 0.6,
        z0: z - 0.35,
        z1: z + 0.35,
        hex: bandHex,
        mat: M.STONE,
      });
    }
    areas.push({
      x0: ex - aw,
      x1: ex + aw,
      z0: front + 0.2,
      z1: fz,
      hex: mixHex(bandHex, 0xf4f1ea, 0.55),
      mat: M.STONE,
    });
  }
  lotBase(b, mb, lod, {
    kind: C.pave,
    yards: areas,
    footprint: foot,
    front: slope
      ? [
          { kind: 'steps', x0: ex - aw + 0.6, x1: ex + aw - 0.6, maxDepth: 4, rail: true },
          { kind: 'ramp', x0: xd[0] + 0.3, x1: xd[1] - 0.3, maxDepth: 9 },
        ]
      : { x0: ex - aw, x1: ex + aw },
  });
  if (pod) podium(mb, lod, D, pod, D.nf, kP, P);
  else lobby(mb, lod, D, P, kL);
  if (wing) podium(mb, lod, D, wing, D.wf, kW);
  plaza(mb, lod, D, kS, front, Q, xd, aw, slope);
  return D.y0;
}
/** Entrance hall of lod 2: a plain box, so that the building does not lose its front and back where lod 1 ends. */
function hall2(mb, D, z, d, h) {
  const w = D.ew / 2 + 0.3;
  mb.use(mixHex(D.C.trim, 0x7fa8d8, 0.4), M.METAL_PANEL).box(D.ex - w, -D.b.drop, z - d, D.ex + w, h + 0.35, z, 'xXYZ');
}
/** Glass line I behind the columns, width w and back wall zb of the service block. */
function lobbyPlan(D, P, rec) {
  const I = insetP(P, rec);
  let w = Math.min(D.w * 0.52, 18);
  while (w > 8 && I.some((p) => p.z < D.cz && Math.abs(Math.abs(p.x - D.cx) - w / 2) < 0.45)) w -= 0.7; // the service block never ends in line with a corner of the glass
  return {
    I,
    w,
    rec,
    zb: Math.min(
      edgeZ(P, D.cx, false) + 0.8,
      ...I.filter((p) => p.z < D.cz && Math.abs(p.x - D.cx) < w / 2 + 1).map((p) => p.z - 0.4),
    ),
  };
}
/** Two storey glass hall set back under the tower: columns, soffit lights, entrance hall, service block with docks at the back. */
function lobby(mb, lod, D, P, r) {
  const { C } = D,
    { I, w, zb, rec } = lobbyPlan(D, P, r.f(2.4, 3.4)),
    BI = bounds(I),
    h = LOBBY,
    round = r.chance(0.5),
    cw = r.f(1.1, 1.7),
    ch = r.pick([C.stone, C.trim, 0xf4f1ea]),
    bronze = r.chance(0.4),
    fr = bronze ? 0xc49a6c : C.trim,
    n = Math.max(6, Math.round(runLen(P) / r.f(8, 11))),
    gx = r.pick([-1, 1]);
  mb.use(0x8b99a8, M.STONE);
  loft(
    mb,
    [
      { P: I, y: 0 },
      { P: I, y: 0.5 },
    ],
    { mat: M.STONE, hex: 0xc9ced0 },
  );
  loft(
    mb,
    [
      { P: I, y: 0.5 },
      { P: I, y: h },
    ],
    { mat: M.CURTAIN_GRID, bay: 3.2, fh: (h - 0.5) / 2, hex: 0xd6e8f4 },
  );
  mb.use(0xf1ede4, M.METAL_PANEL);
  ring(mb, P, I, h, false);
  if (!lod) {
    ribs(
      mb,
      [
        { P: I, y: 0.5 },
        { P: I, y: h },
      ],
      {
        bay: 3.2,
        d: 0.2,
        w: 0.1,
        hex: fr,
        skip: (x, z) =>
          (z > D.cz ? Math.abs(x - D.ex) < D.ew / 2 + 0.8 : Math.abs(x - D.cx) < w / 2 + 0.4) ||
          hits(D.solid, x, z, 0.4) ||
          (Math.min(x - BI.x0, BI.x1 - x) < 0.4 && Math.min(z - BI.z0, BI.z1 - z) < 0.4),
      },
    );
    belt(mb, I, 4.2, 4.5, 0.26, fr);
    mb.use(0xfff0cc, M.EMISSIVE, 90);
    walk(insetP(P, rec * 0.55), n * 2, (x, z, yaw) =>
      place(mb, x, 0, z, yaw, () => mb.box(-0.5, h - 0.03, -0.1, 0.5, h - 0.03, 0.1, 'y')),
    );
  }
  const E = insetP(P, 0.35 + cw / 2),
    zf = edgeZ(I, D.ex) + 1.8,
    clear = (x, z) =>
      (z > D.cz ? Math.abs(x - D.ex) < D.ew / 2 + cw : Math.abs(x - D.cx) < w / 2 + cw) ||
      hits(D.solid, x, z, cw / 2 + 0.25);
  walk(
    E,
    lod ? n >> 1 : n,
    (x, z, yaw) => {
      if (clear(x, z)) return;
      mb.use(ch, bronze ? M.METAL_PANEL : M.STONE);
      if (round) mb.cyl(x, 0, z, cw / 2, h, lod ? 6 : 14, { cap: false });
      else place(mb, x, 0, z, yaw, () => mb.cbox(0, 0, 0, cw, h, cw, 'xXzZ'));
      if (!lod && !round)
        place(mb, x, 0, z, yaw, () => mb.use(0x8b99a8, M.STONE).cbox(0, 0, 0, cw + 0.12, 0.5, cw + 0.12));
    },
    0.5,
  );
  hall(mb, lod, D, D.ex, zf, 4, 5.4, fr, r);
  const q = { x0: D.cx - w / 2, x1: D.cx + w / 2, z0: zb, z1: zb + rec + 3 };
  mb.use(mixHex(C.stone, 0xb5c0c8, 0.3), M.METAL_PANEL).box(q.x0, 0, q.z0, q.x1, 5.6, q.z1, 'xXzY');
  onSide(mb, q, 'b', (L) => service(mb, lod, L, gx, r));
}
/** Entrance pavilion of depth d in front of a wall: glass doors, canopy, name. */
function hall(mb, lod, D, x, z, d, h, fr, r) {
  const w = D.ew;
  mb.use(fr, M.METAL_PANEL).box(x - w / 2 - 0.3, 0, z - d, x + w / 2 + 0.3, h + 0.35, z, 'xXY');
  if (!lod) mb.box(x - w / 2 - 0.3, h, z, x + w / 2 + 0.3, h + 0.35, z, 'Z');
  mb.use(fr, M.METAL_PANEL);
  for (const s of [-1, 1]) mb.box(x + s * (w / 2 + 0.15) - 0.15, 0, z, x + s * (w / 2 + 0.15) + 0.15, h, z, 'Z');
  entrance(
    mb,
    x,
    0,
    z,
    { kind: 'lobby', w: w - 0.4, h: h - 0.2, depth: 3.4, hex: fr, accent: D.C.accent, sign: false },
    r,
    lod,
  );
  if (lod) return;
  const sw = Math.min(w * 0.42, 4),
    y = Math.min(2.5, (h - 0.2) * 0.55) + 0.63 + sw / 8;
  for (const a of [0, Math.PI]) mb.sign('h', D.name, x, y, z + 3.2, sw, undefined, a);
}
/** Docks, garage door, staff door on the back wall (wall frame). */
function service(mb, lod, L, side, r) {
  const s = new Rng(r.uint()),
    g = clamp(L * 0.32, 3.4, 5.6),
    a = side > 0 ? L - g - 0.6 : 0.6;
  loadingDock(mb, side > 0 ? 0.6 : a + g + 0.8, side > 0 ? a - 0.8 : L - 0.6, 0, 0, { doorH: 3, depth: 1.3 }, s, lod);
  rollerDoor(mb, a, a + g, 0, 0, 3.4, { open: 0.35 }, lod);
  if (lod) return;
  mb.use(0xf2c33c, M.PLAIN).box(a - 0.1, 3.75, 0, a + g + 0.1, 4, 0.14, 'xXyYZ');
  mb.sign('h', signSlot('h', 'office', s), a + g / 2, 4.6, 0.04, 3.2);
  for (const k of [0.3, 0.7]) lampWall(mb, L * k, 4.9, 0, 'box');
}

/** Shop podium of nf floors, or a low shop building when T (outline of the tower on it) is missing. */
function podium(mb, lod, D, q, nf, r, T) {
  const { b, C } = D,
    h = nf * FH,
    L = q.x1 - q.x0,
    kind = r.i(0, 3),
    wall = kind === 1 ? C.stone : kind === 2 ? 0xf2e4d0 : r.pick([C.glass, 0xe9eef1, C.stone]),
    mat = [M.STORE_GLASS, M.CURTAIN_WARM, M.WIN_RIBBON, M.CURTAIN_FINS][kind],
    bay = [6, 4, 3.4, 3][kind],
    group = r.pick(['shop', 'food', 'shop', 'office']),
    screen = r.chance(T ? 0.35 : 0.2) && L > 24,
    green = r.chance(0.6),
    ph = 1.2,
    sh = new Rng(r.uint()),
    cl = new Rng(r.uint()),
    sv = new Rng(r.uint()),
    P = box4(q);
  if (lod > 1) {
    mb.facadeBox(
      q.x0,
      q.z0,
      q.x1,
      q.z1,
      -b.drop,
      FH,
      { f: M.SHOPFRONT, l: M.STORE_GLASS, r: M.STORE_GLASS, b: M.LOUVER },
      6,
      FH,
      wall,
    );
    mb.facadeBox(q.x0, q.z0, q.x1, q.z1, FH, h + ph, mat, bay, FH, wall);
    mb.use(C.roof, M.ROOF_FLAT).box(q.x0, h + ph, q.z0, q.x1, h + ph, q.z1, 'Y');
    return;
  }
  const lx = T ? D.ex : null,
    lw = D.ew + 0.6,
    cuts = T
      ? [
          [q.x0, lx - lw / 2],
          [lx + lw / 2, q.x1],
        ]
      : [[q.x0, q.x1]];
  for (const [x0, x1] of cuts) {
    const w = x1 - x0;
    if (w < 0.6) {
      if (w > 0.01) mb.use(wall, M.STONE).box(x0, 0, q.z1, x1, FH, q.z1, 'Z');
      continue;
    }
    const n = Math.max(1, Math.round(w / 8.5));
    for (let i = 0; i < n; i++)
      shopFront(
        mb,
        lerp(x0, x1, i / n),
        lerp(x0, x1, (i + 1) / n),
        0,
        q.z1,
        FH,
        {
          group,
          hex: wall,
          kind: sh.pick(['glass', 'cafe', 'glass', 'konbini', 'restaurant', 'glass']),
          front: 1.6,
          awning: sh.chance(0.4) ? 'flat' : false,
          goods: sh.chance(0.25) ? 'flowers' : false,
        },
        sh,
        lod,
      );
  }
  mb.facadeBox(q.x0, q.z0, q.x1, q.z1, 0, FH, { l: M.STORE_GLASS, r: M.STORE_GLASS }, 5, FH, wall);
  mb.use(mixHex(wall, 0xb5c0c8, 0.35), M.METAL_PANEL).box(q.x0, 0, q.z0, q.x1, FH, q.z0, 'z');
  if (T || L > 14) onSide(mb, q, 'b', (l) => service(mb, lod, Math.min(l, 24), 1, sv));
  else sv.uint();
  mb.facadeBox(q.x0, q.z0, q.x1, q.z1, FH, h, mat, bay, FH, wall);
  if (!lod) {
    for (let k = 1; k <= nf; k++)
      belt(mb, P, k * FH - 0.22, k * FH + 0.2, k === 1 ? 0.5 : 0.24, k === 1 ? C.trim : mixHex(wall, 0xffffff, 0.4));
    if (kind === 3 || kind === 1)
      for (const e of 'flr')
        onSide(mb, q, e, (l) => {
          mb.use(kind === 1 ? 0xc49a6c : C.trim, M.PLAIN);
          const n = Math.round(l / 2.2);
          for (let i = 1; i < n; i++)
            if (e !== 'f' || !T || Math.abs(q.x0 + (l * i) / n - lx) > D.ew / 2 + 0.6)
              for (let k = 1; k < nf; k++)
                mb.box((l * i) / n - 0.07, k * FH + 0.2, 0, (l * i) / n + 0.07, (k + 1) * FH - 0.22, 0.2, 'xXZ');
        });
  }
  if (T) hall(mb, lod, D, lx, q.z1 + 1.1, 1.1, LOBBY - 1.6, C.trim, r);
  if (screen) {
    const w = Math.min(L * 0.3, 11),
      x = (T ? (lx > (q.x0 + q.x1) / 2 ? q.x0 : q.x1 - w - 3) : q.x0) + 1.5,
      y = FH + 1,
      H = Math.min(h - y - 0.6, w * 0.6);
    if (H > 2.4) {
      mb.use(0x55657e, M.PLAIN).box(x - 0.25, y - 0.25, q.z1, x + w + 0.25, y + H + 0.25, q.z1 + 0.5, 'xXyYZ');
      mb.use(0xffffff, M.SCREEN);
      mb.quad(
        [x, y, q.z1 + 0.62],
        [x + w, y, q.z1 + 0.62],
        [x + w, y + H, q.z1 + 0.62],
        [x, y + H, q.z1 + 0.62],
        [
          [0, 0],
          [1, 0],
          [1, 1],
          [0, 1],
        ],
      );
    }
  }
  parapet(
    mb,
    q,
    h,
    {
      kind: 'rail',
      rail: 'glass',
      h: 1.2,
      hex: wall,
      roof: green ? 0xe2d8c8 : C.roof,
      roofMat: green ? M.PAVING : M.ROOF_FLAT,
    },
    lod,
  );
  const t =
      T &&
      [...(D.solid || [])].reduce(
        (a, c) => ({
          x0: Math.min(a.x0, c.x0),
          x1: Math.max(a.x1, c.x1),
          z0: Math.min(a.z0, c.z0),
          z1: Math.max(a.z1, c.z1),
        }),
        bounds(T),
      ),
    av = t ? [{ x0: t.x0 - 0.8, x1: t.x1 + 0.8, z0: t.z0 - 0.8, z1: t.z1 + 0.8 }] : [];
  if (t && green) {
    const front = q.z1 - t.z1,
      sd = Math.max(t.x0 - q.x0, q.x1 - t.x1);
    if (sd > 7) {
      const g = t.x0 - q.x0 > q.x1 - t.x1 ? { x0: q.x0 + 1, x1: t.x0 - 1.4 } : { x0: t.x1 + 1.4, x1: q.x1 - 1 };
      g.z0 = lerp(q.z0, q.z1, 0.45);
      g.z1 = q.z1 - 1;
      roofGarden(mb, g.x0, g.z0, g.x1, g.z1, h, cl, lod);
      av.push(g);
      for (let i = 0; i < 2; i++)
        prop(mb, 'tree_round_s', lerp(g.x0, g.x1, 0.25 + 0.4 * i), h + 0.14, lerp(g.z0, g.z1, 0.3), i, 0.6, i + 1);
    }
    if (front > 2.4 && !lod) hedge(mb, q.x0 + 1.2, q.z1 - 1, q.x1 - 1.2, q.z1 - 1, h, 0.8, 0.7);
  }
  roofClutter(
    mb,
    q.x0,
    q.z0,
    q.x1,
    q.z1 - 1.6,
    h,
    cl,
    { density: 0.3, big: true, garden: !T && green, solar: !T && !green, avoid: av, hex: wall, max: lod ? 2 : 6 },
    lod,
  );
}

// ================================================================================================ plaza
const TREES = ['tree_zelkova', 'tree_ginkgo', 'tree_sakura', 'tree_camphor', 'tree_round_s', 'tree_round_s'];
/** Fills the open parts of the lot: rows of planted beds, water, art, cafe, station entrance in front; drive, bicycles and service behind. */
function plaza(mb, lod, D, r, front, Q, xd, aw, slope) {
  const { X, Z, s, bd, C, ex } = D,
    tree = r.pick(TREES),
    xl = s < 0 ? xd[1] + 0.8 : -X + 0.9,
    xr = s < 0 ? X - 0.9 : xd[0] - 0.8,
    z0 = front + 3.4,
    z1 = Z - 1.5,
    dep = z1 - z0,
    used = new Set();
  let id = 1;
  for (const [a, c] of [
    [xl, ex - aw - 0.6],
    [ex + aw + 0.6, xr],
  ]) {
    const W = c - a,
      n = Math.max(1, Math.round(W / 12)),
      seeds = Array.from({ length: n }, () => [r.uint(), r.next()]);
    if (W < 3) continue;
    for (let i = 0; i < n; i++) {
      const g = { x0: lerp(a, c, i / n) + (i ? 0.9 : 0), x1: lerp(a, c, (i + 1) / n) - (i < n - 1 ? 0.9 : 0), z0, z1 },
        w = g.x1 - g.x0,
        q = new Rng(seeds[i][0]),
        K = {
          bed: 3,
          pits: 2,
          lawn: dep > 5 ? 1.6 : 0,
          water: dep > 4 && w > 5 ? 1.8 : 0,
          art: dep > 4 ? 1.4 : 0,
          cafe: dep > 4 ? 1.3 : 0,
          metro: dep > 4.5 && w > 9.5 ? 1.8 : 0,
          flags: w > 5 ? 0.9 : 0,
        };
      for (const k of used) K[k] = k === 'bed' || k === 'pits' ? K[k] * 0.4 : 0;
      const kind = q.weighted(Object.keys(K), Object.values(K));
      used.add(kind);
      if (dep < 2.2) {
        if (dep > 1) plantBed(mb, g.x0, g.z0, g.x1, g.z1, 0, { hedge: true }, q, lod);
        continue;
      }
      ITEMS[kind](mb, lod, g, q, { tree, C, id: id++ });
    }
  }
  const side =
      s < 0
        ? [Math.max(D.pod?.x1 ?? -1e9, D.wing?.x1 ?? -1e9, D.q.x1), X]
        : [-X, Math.min(D.pod?.x0 ?? 1e9, D.wing?.x0 ?? 1e9, D.q.x0)],
    sw = side[1] - side[0],
    zb = -Z + bd - 0.4,
    q = new Rng(r.uint()); // garden strip on the side without a drive
  if (sw > 2.2) {
    const a = side[0] + (s < 0 ? 0.9 : 0.5),
      c = side[1] - (s < 0 ? 0.5 : 0.9),
      hm = ((c - a) * 0.4 + 0.6) / 0.44;
    if (sw > 9) {
      const m = Math.max(1, Math.round((front - zb) / 14));
      for (let i = 0; i < m; i++)
        ITEMS[q.pick(['bed', 'lawn', 'pits', 'lawn'])](
          mb,
          lod,
          { x0: a + 0.6, x1: c - 0.6, z0: lerp(zb, front, i / m) + 0.8, z1: lerp(zb, front, (i + 1) / m) - 0.8 },
          new Rng(q.uint()),
          { tree, C, id: id++ },
        );
    } else {
      plantBed(
        mb,
        a,
        zb + 0.4,
        c,
        front - 1,
        0,
        {
          trees: sw > 3 ? Math.round((front - zb) / (lod ? 14 : 6)) : 0,
          hedge: q.chance(0.5) && sw <= 3,
          ...(q.chance(0.35) ? { kind: 'column', h: [4.5, 7] } : { h: [hm * 0.7, hm] }),
        },
        q,
        lod,
      );
    }
  }
  const dx = (xd[0] + xd[1]) / 2,
    inner0 = s < 0 ? xd[1] : xd[0],
    k = new Rng(r.uint()),
    n = k.i(1, 3); // drive and yard
  if (!lod) {
    mb.use(0xf8f8f4, M.PLAIN);
    if (!slope) for (let z = Z - 1; z > -Z + bd + 3; z -= 6) mb.box(dx - 0.06, 0.028, z - 3, dx + 0.06, 0.028, z, 'Y');
    const g = inner0 + (s < 0 ? -0.6 : 0.6),
      zg = front - 1.5;
    mb.use(0xf2c33c, M.PLAIN).cbox(g, 0, zg, 0.35, 1.1, 0.35);
    mb.use(0xe9ecee, M.PLAIN).box(
      Math.min(g, dx - s * -1.9),
      0.9,
      zg - 0.05,
      Math.max(g, dx - s * -1.9),
      1.02,
      zg + 0.05,
      'xXyYzZ',
    );
    prop(mb, 'sign_parking', inner0 + (s < 0 ? 0.3 : -0.3), 0, Z - 1.1, 0);
  }
  for (let i = 0; i < n; i++) {
    const x = lerp(-X + 7, X - 7, k.next()),
      id2 = k.pick(['van_delivery', 'truck_box', 'car_sedan', 'truck_kei', 'car_wagon']);
    if (i === 0 || Math.abs(x) > 8)
      prop(
        mb,
        id2,
        i === 0 ? dx + 0.2 * s : x,
        0,
        i === 0 ? lerp(-Z + bd, front, 0.3) : -Z + 1.6,
        i === 0 ? 0 : Math.PI / 2,
        1,
        7 + i,
      );
  }
  if (lod) return;
  hedge(mb, -X + 0.5, -Z + 0.45, X - 0.5, -Z + 0.45, 0, 1.3, 0.6);
  if (!slope)
    for (let x = ex - aw + 0.8; x < ex + aw; x += 1.7)
      if (dep <= 2.5 || Math.abs(x - ex - (ex > (xl + xr) / 2 ? -1 : 1) * (aw - 0.9)) > 2)
        prop(mb, 'bollard', x, 0, Z - 0.6);
  if (Q.z1 - Q.z0 > 16) prop(mb, 'bicycle_rack', inner0, 0, zb + 1.6, s < 0 ? -Math.PI / 2 : Math.PI / 2);
  for (const e of [-1, 1]) prop(mb, 'lamp_globe', ex + e * (aw + 0.1), 0, lerp(front, Z, 0.55));
  const sx = ex + (ex > (xl + xr) / 2 ? -1 : 1) * (aw - 0.9),
    st = D.name;
  if (dep > 2.5) {
    mb.use(C.stone, M.STONE).cbox(sx, 0, z1 + 0.2, 3.4, 1.5, 0.5);
    mb.sign('h', st, sx, 0.95, z1 + 0.48, 3);
  }
}
const kerb = (mb, g, h, w = 0.45, hex = 0xdde2e5, mat = M.STONE) =>
  strip(
    mb.use(hex, mat),
    [
      [g.x0 + w / 2, g.z1 - w / 2],
      [g.x1 - w / 2, g.z1 - w / 2],
      [g.x1 - w / 2, g.z0 + w / 2],
      [g.x0 + w / 2, g.z0 + w / 2],
    ],
    w,
    0,
    h,
    { closed: true },
  );
const ITEMS = {
  /** Raised bed with trees, bench along the front. */
  bed(mb, lod, g, r, { tree, C, id }) {
    const d = Math.min(g.z1 - g.z0, r.f(3, 5)),
      z1 = r.chance(0.7) ? g.z1 : g.z0 + d,
      q = { ...g, z0: z1 - d, z1 },
      n = Math.max(1, Math.round((q.x1 - q.x0) / r.f(6.5, 9))),
      wood = r.pick([0xb98a5e, 0xd3ae82]),
      hx = r.pick([0xdde2e5, 0xe2d8c8, C.stone]);
    mb.use(0x8cc66e, M.GRASS).box(
      q.x0 + (lod ? 0 : 0.4),
      lod ? 0 : 0.36,
      q.z0 + (lod ? 0 : 0.4),
      q.x1 - (lod ? 0 : 0.4),
      lod ? 0.4 : 0.36,
      q.z1 - (lod ? 0 : 0.4),
      lod ? 'xXzZY' : 'Y',
    );
    for (let i = 0; i < n; i++)
      prop(
        mb,
        tree,
        lerp(q.x0, q.x1, (i + 0.5) / n),
        0.3,
        lerp(q.z0, q.z1, r.f(0.42, 0.58)),
        r.f(0, 6),
        r.f(0.72, 1),
        id * 10 + i,
      );
    if (lod) return;
    kerb(mb, q, 0.5, 0.45, hx);
    for (let i = 0; i < n * 2; i++) {
      const x = lerp(q.x0 + 1, q.x1 - 1, (i + 0.5) / (n * 2));
      prop(
        mb,
        r.pick(['bush_a', 'bush_b', 'flowerbed']),
        x,
        0.36,
        lerp(q.z0 + 1, q.z1 - 1, r.next()),
        r.f(0, 6),
        r.f(0.5, 0.75),
        i,
      );
    }
    const bw = Math.min(q.x1 - q.x0 - 2, 6),
      m = Math.floor(bw / 2.2);
    mb.use(wood, M.WOOD);
    for (let i = 0; i < m; i++) {
      const x = lerp(q.x0 + 1, q.x1 - 1, (i + 0.5) / m);
      mb.box(x - 0.9, 0.5, q.z0 + 0.04, x + 0.9, 0.58, q.z0 + 0.43, 'xXzZY');
    }
  },
  /** Trees in grates with benches between them. */
  pits(mb, lod, g, r, { tree, id }) {
    const W = g.x1 - g.x0,
      D = g.z1 - g.z0,
      n = Math.max(1, Math.round(W / 7.5)),
      m = D > 11 ? 2 : 1,
      sc = r.f(0.75, 1),
      stone = r.chance(0.5);
    for (let j = 0; j < m; j++)
      for (let i = 0; i < n; i++) {
        const x = lerp(g.x0, g.x1, (i + 0.5) / n),
          z = lerp(g.z0, g.z1, (j + 0.5) / m);
        if (!lod) {
          mb.use(0x8f7a62, M.SOIL).cbox(x, 0, z, 1.5, 0.05, 1.5, 'Y');
          strip(
            mb.use(0x8b99a8, M.PLAIN),
            [
              [x - 0.8, z + 0.8],
              [x + 0.8, z + 0.8],
              [x + 0.8, z - 0.8],
              [x - 0.8, z - 0.8],
            ],
            0.12,
            0,
            0.08,
            { closed: true },
          );
          if (i) prop(mb, stone ? 'bench_stone' : 'bench', x - W / n / 2, 0, z, 0);
        }
        prop(mb, tree, x, 0, z, r.f(0, 6), sc * r.f(0.9, 1.08), id * 10 + i + j * 5);
      }
    if (!lod) prop(mb, 'bin', g.x1 - 0.5, 0, g.z0 + 0.5);
  },
  /** Lawn island with free trees. */
  lawn(mb, lod, g, r, { tree, id }) {
    const W = g.x1 - g.x0,
      D = g.z1 - g.z0,
      n = clamp(Math.round((W * D) / 48), 1, 6),
      P = roundP(W, D, Math.min(W, D) * r.f(0.2, 0.45), lod ? 8 : 24).map((p) => ({
        ...p,
        x: p.x + (g.x0 + g.x1) / 2,
        z: p.z + (g.z0 + g.z1) / 2,
      })),
      c = r.pick([0x8cc66e, 0xa6d27c, 0x9dcf76]);
    mb.use(0xdde2e5, M.CONCRETE);
    if (!lod) {
      loft(
        mb,
        [
          { P, y: 0 },
          { P, y: 0.22 },
        ],
        { mat: M.CONCRETE, hex: 0xdde2e5 },
      );
      ring(mb.use(0xdde2e5, M.CONCRETE), P, insetP(P, 0.25), 0.22);
    }
    const I = lod ? P : insetP(P, 0.25);
    mb.use(c, M.GRASS);
    cap(mb, I, lod ? 0.2 : 0.19);
    if (lod)
      loft(
        mb,
        [
          { P: I, y: 0 },
          { P: I, y: 0.2 },
        ],
        { mat: M.GRASS, hex: c },
      );
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n,
        x = lerp(g.x0 + 2, g.x1 - 2, t),
        z = lerp(g.z0 + 1.6, g.z1 - 1.6, i % 2 ? r.f(0.05, 0.4) : r.f(0.6, 0.95));
      prop(mb, r.chance(0.75) ? tree : r.pick(TREES), x, 0.15, z, r.f(0, 6), r.f(0.6, 0.95), id * 10 + i);
    }
    if (!lod)
      for (let i = 0; i < 5; i++)
        prop(
          mb,
          r.pick(['bush_a', 'bush_b', 'flowerbed']),
          lerp(g.x0 + 1.4, g.x1 - 1.4, r.next()),
          0.17,
          lerp(g.z0 + 1.2, g.z1 - 1.2, r.next()),
          r.f(0, 6),
          r.f(0.5, 0.85),
          i,
        );
  },
  /** Still basin, some with a row of jets or a stone in it. */
  water(mb, lod, g, r, { C }) {
    const d = Math.min(g.z1 - g.z0, r.f(3.5, 8)),
      q = { ...g, z0: g.z1 - d },
      k = r.i(0, 2),
      w = q.x1 - q.x0,
      zc = (q.z0 + q.z1) / 2,
      e = lod ? 0 : 0.4;
    mb.use(0x7cc4e8, M.WATER_STILL).box(q.x0 + e, 0.3, q.z0 + e, q.x1 - e, 0.3, q.z1 - e, 'Y');
    if (lod) {
      mb.use(0xdde2e5, M.STONE).box(q.x0, 0, q.z0, q.x1, 0.3, q.z1, 'xXzZ');
      return;
    }
    kerb(mb, q, 0.42, 0.45, C.stone);
    if (k === 0) {
      const n = Math.floor(w / 1.6);
      mb.use(0xe4f4fb, M.PLAIN);
      for (let i = 0; i < n; i++)
        mb.cyl(q.x0 + (w * (i + 0.5)) / n, 0.3, zc, 0.16, 1.2 + 0.8 * Math.sin((i / n) * Math.PI), 6, {
          r1: 0.03,
          cap: false,
        });
    } else if (k === 1) {
      mb.use(0xcfd3d6, M.STONE);
      for (let i = 0; i < 3; i++) mb.cbox(q.x0 + w * (0.25 + i * 0.25), 0.3, zc + (i - 1) * 0.6, 1.3, 0.35, 1.3);
    } else art(mb, (q.x0 + q.x1) / 2, 0.3, zc, r, Math.min(d, w) * 0.5);
  },
  art(mb, lod, g, r, { C, id }) {
    const x = (g.x0 + g.x1) / 2,
      z = (g.z0 + g.z1) / 2,
      w = Math.min(g.x1 - g.x0, g.z1 - g.z0, 7),
      q = new Rng(r.uint());
    if (g.x1 - g.x0 > 11) for (const e of [g.x0 + 1.8, g.x1 - 1.8]) prop(mb, 'tree_round_s', e, 0, z, id, 0.8, id);
    if (lod) {
      mb.use(C.accent, M.PLAIN).cbox(x, 0, z, 1, 3.5, 1);
      return;
    }
    const n = 20,
      P = Array.from({ length: n }, (_, i) =>
        V(x + Math.cos((i / n) * TAU) * w * 0.42, z - Math.sin((i / n) * TAU) * w * 0.42, [
          Math.cos((i / n) * TAU),
          -Math.sin((i / n) * TAU),
        ]),
      );
    for (let k = 0; k < 2; k++) {
      const I = insetP(P, k * 0.5);
      loft(
        mb,
        [
          { P: I, y: k * 0.18 },
          { P: I, y: k * 0.18 + 0.18 },
        ],
        { mat: M.STONE, hex: 0xd9d4cc },
      );
      mb.use(0xe3ded4, M.STONE);
      if (k) cap(mb, I, 0.36);
      else ring(mb, P, insetP(P, 0.5), 0.18);
    }
    art(mb, x, 0.36, z, q, w * 0.55);
  },
  cafe(mb, lod, g, r, { C }) {
    const k = r.chance(0.6),
      x0 = k ? g.x0 + 4.4 : g.x0;
    if (k) {
      const q = { x0: g.x0, x1: g.x0 + 3.6, z0: g.z0, z1: g.z0 + 2.6 };
      mb.use(C.accent, M.WOOD).box(q.x0, 0, q.z0, q.x1, 2.7, q.z1, lod ? 'xXzZ' : 'xXz');
      if (!lod)
        shopFront(mb, q.x0, q.x1, 0, q.z1, 2.7, { kind: 'cafe', group: 'food', front: 1.2, goods: false }, r, lod);
      else r.uint();
      mb.use(0xf4f1ea, M.PLAIN).box(q.x0 - 0.3, 2.7, q.z0 - 0.3, q.x1 + 0.3, 2.95, q.z1 + 0.5, 'xXyYzZ');
    }
    if (g.x1 - x0 > 2.5) cafeTables(mb, x0, g.z0, Math.min(g.x1, x0 + 9), Math.min(g.z1, g.z0 + 6), 0, {}, r, lod);
  },
  /** Entrance of an underground station: glass housing whose roof falls with the stairs. */
  metro(mb, lod, g, r) {
    const w = 3.4,
      l = Math.min(8, g.x1 - g.x0 - 1.9),
      z = g.z1 - w - 0.3,
      d = r.sign(),
      blue = r.pick([0x2f7fc9, 0xe5522f, 0x3f9a78, 0xf2b33c]),
      xs = d > 0 ? g.x0 + 1.5 : g.x1 - 1.5,
      h0 = 2.9,
      h1 = 1.5,
      X = (u) => xs + d * u;
    if (lod) {
      mb.use(0xb5d8f2, M.GLASS).box(Math.min(X(0), X(l)), 0, z, Math.max(X(0), X(l)), 2.3, z + w);
      return;
    }
    const S = (u, y, e) => [X(u), y, z + e * w],
      Qd = (a, b2, c, e) => (d > 0 ? mb.quad(a, b2, c, e) : mb.quad(e, c, b2, a));
    mb.use(0xdde2e5, M.STONE);
    for (const e of [0, 1])
      mb.box(
        Math.min(X(0), X(l)),
        0,
        z + e * w - (e ? 0.25 : 0),
        Math.max(X(0), X(l)),
        0.9,
        z + e * w + (e ? 0 : 0.25),
        'xXzZY',
      );
    mb.box(Math.min(X(l), X(l - 0.25)), 0, z + 0.25, Math.max(X(l), X(l - 0.25)), h1, z + w - 0.25, 'xXY');
    for (const e of [0.125 / w, 1 - 0.125 / w]) {
      mb.use(0xb9d9ea, M.GLASS);
      const q = [S(0.1, 0.9, e), S(l - 0.1, 0.9, e), S(l - 0.1, h1, e), S(0.1, h0, e)];
      mb.quad(...q);
      mb.quad(...q.reverse());
    }
    mb.use(0xe9ecee, M.METAL_PANEL);
    Qd(S(-0.6, h0 + 0.3, 1.06), S(l + 0.2, h1 + 0.2, 1.06), S(l + 0.2, h1 + 0.2, -0.06), S(-0.6, h0 + 0.3, -0.06));
    Qd(S(-0.6, h0 + 0.12, -0.06), S(l + 0.2, h1 + 0.02, -0.06), S(l + 0.2, h1 + 0.02, 1.06), S(-0.6, h0 + 0.12, 1.06));
    for (const e of [-0.06, 1.06]) {
      const q = [S(-0.6, h0 + 0.12, e), S(l + 0.2, h1 + 0.02, e), S(l + 0.2, h1 + 0.2, e), S(-0.6, h0 + 0.3, e)];
      e > 0 === d > 0 ? mb.quad(...q) : mb.quad(...q.reverse());
    }
    const f = [S(-0.6, h0 + 0.12, -0.06), S(-0.6, h0 + 0.12, 1.06), S(-0.6, h0 + 0.3, 1.06), S(-0.6, h0 + 0.3, -0.06)];
    d > 0 ? mb.quad(...f) : mb.quad(...f.reverse());
    mb.use(0x55657e, M.PLAIN);
    const u = 1.3;
    mb.box(Math.min(X(u), X(u)), 0, z + 0.25, X(u), h0 - 0.2, z + w - 0.25, d > 0 ? 'x' : 'X');
    mb.use(0xfff0cc, M.EMISSIVE, 120);
    mb.box(X(u) - d * 0.04, 1.9, z + 0.5, X(u) - d * 0.04, 2.1, z + w - 0.5, d > 0 ? 'x' : 'X');
    mb.use(0xf0ce4a, M.PLAIN);
    for (let i = 0; i < 4; i++)
      mb.box(
        X(u) - d * 0.04,
        0.12 + i * 0.35,
        z + 0.45,
        X(u) - d * 0.04,
        0.17 + i * 0.35,
        z + w - 0.45,
        d > 0 ? 'x' : 'X',
      );
    mb.use(0x8b99a8, M.PLAIN).cbox(X(-1.2), 0, z + 0.3, 0.14, 3.6, 0.14);
    mb.use(blue, M.EMISSIVE, 90).cbox(X(-1.2), 3.6, z + 0.3, 0.95, 0.95, 0.3, 'xXyYzZ');
    mb.use(0xf8f6f0, M.PLAIN);
    for (const [q, a] of [
      [0.17, 0],
      [-0.17, Math.PI],
    ])
      place(mb, X(-1.2), 3.6, z + 0.3 + q, a, () => {
        mb.box(-0.3, 0.2, 0.02, -0.18, 0.75, 0.02, 'Z');
        mb.box(0.18, 0.2, 0.02, 0.3, 0.75, 0.02, 'Z');
        mb.box(-0.06, 0.2, 0.02, 0.06, 0.75, 0.02, 'Z');
      });
    if (g.z0 < z - 3) prop(mb, 'tree_ginkgo', (g.x0 + g.x1) / 2, 0, g.z0 + 1, 1, 0.8, 3);
  },
  flags(mb, lod, g, r, { C }) {
    const n = r.i(3, 5),
      z = g.z1 - 0.5,
      h = r.f(7, 9),
      F = [C.accent, 0xf4f1ea, 0x2f7fc9, 0xe5522f, 0x3f9a78];
    if (!lod)
      for (let i = 0; i < n; i++) {
        const x = lerp(g.x0 + 0.8, g.x1 - 2, i / (n - 1));
        mb.use(0xe9ecee, M.PLAIN).cyl(x, 0, z, 0.09, h, 6, { r1: 0.05 });
        mb.use(F[i], M.PLAIN);
        sheet(
          mb,
          [
            [x + 0.1, z],
            [x + 0.9, z + 0.14],
            [x + 1.7, z - 0.05],
          ],
          h - 1.5,
          h - 0.35,
        );
      }
    else r.uint();
    plantBed(
      mb,
      g.x0,
      Math.max(g.z0, z - 3.6),
      g.x1,
      z - 0.8,
      0,
      { trees: Math.round((g.x1 - g.x0) / 5), kind: 'sakura', h: [3.2, 4.6] },
      r,
      lod,
    );
  },
};
/** Sculpture of height about h. */
function art(mb, x, y, z, r, h) {
  const k = r.i(0, 4),
    c = r.pick([0xe5522f, 0xc49a6c, 0xf2b33c, 0xdfe7ee, 0x2f7fc9, 0xd8688a]);
  mb.use(c, M.PLAIN);
  if (k === 0) {
    const a = r.f(0, 3),
      L = [];
    for (let i = 0; i <= 22; i++) {
      const t = (i / 22) * TAU - Math.PI / 2;
      L.push([
        x + Math.cos(t) * h * 0.5 * Math.cos(a),
        y + h * 0.52 + Math.sin(t) * h * 0.5,
        z + Math.cos(t) * h * 0.5 * Math.sin(a),
      ]);
    }
    mb.tube(L, h * 0.06, 7);
  } else if (k === 1) {
    let q = y;
    for (const s of [0.24, 0.18, 0.12]) {
      mb.sphere(x, q + s * h, z, s * h, 12, 8);
      q += s * h * 1.9;
    }
  } else if (k === 2)
    for (let i = 0; i < 3; i++)
      place(mb, x + (i - 1) * h * 0.22, y, z, 0.4 + i * 0.5, () =>
        mb.cbox(0, 0, 0, h * 0.16, h * (0.6 + 0.2 * i), h * 0.34),
      );
  else if (k === 3) {
    const L = [];
    for (let i = 0; i <= 26; i++) {
      const t = i / 26;
      L.push([
        x + Math.cos(t * 9) * h * 0.24 * (1.1 - t),
        y + t * h * 1.15,
        z + Math.sin(t * 9) * h * 0.24 * (1.1 - t),
      ]);
    }
    mb.tube(L, h * 0.045, 6);
  } else
    for (let i = 0; i < 9; i++) {
      const a = i * 2.4,
        d = h * 0.09 * Math.sqrt(i);
      mb.cyl(x + Math.cos(a) * d * 1.6, y, z + Math.sin(a) * d * 1.6, 0.07, h * (1.2 - i * 0.07), 5, { cap: true });
    }
}

// ================================================================================================ the towers
const N = [36, 14, 9]; // points of a curved plan per lod
/** Shorthand for an archetype: mk(b, rng) decides, draw(mb, lod, D, rng) builds, far boxes come from D.tiers [[scale, y1], ...] or the box of the tower. */
const tower = (id, zh, o, mk, draw) => ({
  id: 'cbd_' + id,
  zh,
  floorH: FH,
  zones: { CBD: o.z ?? 1, VERTICAL: (o.z ?? 1) * 0.12, RES_HIGH: (o.z ?? 1) * 0.03, WATERFRONT: 0.03 },
  w: o.w ?? [40, 95],
  d: o.d ?? [40, 80],
  floors: o.floors ?? [22, 60],
  int: o.int ?? [0.3, 1],
  slope: o.slope,
  build(b, mb, lod, rng) {
    const D = mk(b, rng);
    mb.setSeed(b.seed);
    draw(mb, lod, D, rng);
  },
  far(b, rng) {
    const D = mk(b, rng),
      L = D.far || [[D.cx, D.cz, D.w, D.d, 0, D.H + 3]],
      P = D.pod || D.wing;
    return {
      color: D.C.wall,
      roof: D.C.roof,
      fac: o.fac ?? FAR.CURTAIN,
      boxes: [
        ...L.slice(0, P ? 2 : 3),
        ...(P
          ? [[(P.x0 + P.x1) / 2, (P.z0 + P.z1) / 2, P.x1 - P.x0, P.z1 - P.z0, 0, (D.pod ? D.nf : D.wf) * FH + 1]]
          : []),
      ],
    };
  },
});
/** Stair and lift window running up a solid blade: glass between two fins, joints in the cladding beside it. */
function slot(mb, lod, x0, z0, x1, z1, y0, y1, C, hex) {
  onWall(mb, x0, z0, x1, z1, (L) => {
    const w = L * 0.3,
      a = (L - w) / 2,
      c = a + w,
      t = 0.35,
      line = mixHex(hex, 0x55657e, 0.35),
      top = y0 + Math.floor((y1 - y0) / FH) * FH;
    mb.facade(a, 0.15, c, 0.15, y0, top, M.CURTAIN_BLUE, 2.4, FH, C.glass, 0);
    mb.use(mixHex(hex, 0xffffff, 0.25), M.METAL_PANEL);
    for (const x of [a - t, c]) mb.box(x, y0 - 0.4, 0, x + t, top + 0.4, 0.5, 'xXyYZ');
    for (const y of [y0 - 0.4, top]) mb.box(a, y, 0, c, y + 0.4, 0.4, 'yYZ');
    if (lod) return;
    mb.use(line, M.PLAIN);
    for (let y = y0 + 4 * FH; y < top - 1; y += 4 * FH)
      for (const [p, q] of [
        [0.05, a - t],
        [c + t, L - 0.05],
      ])
        if (q - p > 0.3) mb.box(p, y, 0, q, y + 0.14, 0.05, 'xXyYZ');
  });
}
const tk = (D, y) => clamp((y - D.y0) / (D.H - D.y0), 0, 1);
/** Plant floors at even distances: [{ y, h, kind }]. */
const belts = (D, every, h, kind, extra) => {
  const L = [],
    n = Math.max(0, Math.round((D.H - D.y0) / FH / every) - 1);
  for (let i = 1; i <= n; i++)
    L.push({ y: D.y0 + Math.round(((D.H - D.y0) / FH) * (i / (n + 1))) * FH, h: h * FH, kind, ...extra });
  return L;
};

export const archetypes = [
  // Square foot whose corners are cut wider and wider: eight long triangles, glass parapet, mast.
  tower(
    'prism',
    '棱晶塔',
    { w: [36, 95], d: [36, 80], floors: [30, 60], int: [0.4, 1] },
    (b, r) => {
      const D = design(b, r, { style: r.chance(0.75) ? 'glass' : 'white', asp: [0.92, 1.1] });
      D.kind = r.pick(['anti', 'anti', 'gem', 'obelisk']);
      D.k = r.f(0.76, 0.96);
      D.c1 = r.f(0.38, 0.47);
      D.mat = r.pick([M.CURTAIN_BLUE, M.CURTAIN_GRID, M.CURTAIN_BLUE]);
      D.mast = r.chance(0.75) ? r.f(0.14, 0.28) : 0;
      D.ch = r.i(1, 3);
      D.heli = r.chance(0.4);
      D.belts = r.chance(0.6) ? belts(D, r.i(14, 20), 1, 'louver', { hex: D.C.glass }) : [];
      if (D.kind === 'obelisk') D.k = r.f(0.6, 0.74);
      D.lit = r.chance(0.5) && D.kind !== 'gem';
      const m = (1 + D.k) / 2;
      D.far = [
        [D.cx, D.cz, D.w * 0.95, D.d * 0.95, 0, D.H * 0.5],
        [D.cx, D.cz, D.w * m * 0.86, D.d * m * 0.86, D.H * 0.5, D.H + D.ch * FH],
      ];
      return D;
    },
    (mb, lod, D, r) => {
      const { C, H, w, d } = D,
        e = Math.min(w, d),
        at = (y) => {
          const t = tk(D, y),
            k = lerp(1, D.k, t),
            c =
              D.kind === 'anti'
                ? lerp(0.05, D.c1, t)
                : D.kind === 'gem'
                  ? 0.05 + D.c1 * 0.75 * (1 - Math.abs(t * 2 - 1))
                  : 0.12;
          return xf(chamP(w * k, d * k, c * e * k), 1, 1, 0, D.cx, D.cz);
        };
      ground(mb, lod, D, r, at(D.y0));
      const o = { mat: D.mat, hex: C.wall, metre: true, trim: C.trim, bead: [0.8, 0.35], belts: D.belts };
      if (D.kind === 'gem') {
        const m = D.y0 + Math.round((H - D.y0) / 2 / FH) * FH,
          at2 = (y) =>
            y <= m ? mixP(at(D.y0), at(m), (y - D.y0) / (m - D.y0)) : mixP(at(m), at(H), (y - m) / (H - m));
        shaft(mb, lod, at2, D.y0, m, o, r);
        shaft(mb, lod, at2, m, H, o, r);
        if (lod < 2) belt(mb, at(m), m - 0.5, m + 0.5, 0.5, C.trim);
      } else shaft(mb, lod, at, D.y0, H, o, r);
      if (lod < 2 && D.lit)
        beads(
          mb,
          [
            D.y0,
            ...D.belts.filter((q) => q.y > D.y0 + FH && q.y + q.h < H - FH).flatMap((q) => [q.y, q.y + q.h]),
            H,
          ].map((y) => ({ P: at(y), y })),
          0.24,
          0.5,
          0xfff0cc,
          M.EMISSIVE,
          breaks(at(D.y0)).filter((_, i) => i % 2 === 0),
          [0.4, -0.4],
        );
      const P = at(H),
        top = H + D.ch * FH;
      if (D.kind === 'obelisk') {
        crown(mb, lod, P, H, H + 1.6, { hex: C.wall, mat: M.METAL_PANEL, clutter: false }, r);
        pyramid(mb, lod, insetP(P, 1.6), H + 0.03, H + e * D.k * 0.75, C);
        spire(mb, lod, D.cx, D.cz, H + e * D.k * 0.62, H * 0.12, { r: 0.8 });
      } else {
        crown(
          mb,
          lod,
          P,
          H,
          top,
          {
            hex: C.wall,
            mat: D.mat,
            bay: 3,
            metre: true,
            trim: C.trim,
            glow: 0xe6f2ff,
            heli: D.heli && !D.mast,
            avoid: D.mast ? [{ x0: D.cx - 4, x1: D.cx + 4, z0: D.cz - 4, z1: D.cz + 4 }] : [],
            roof: C.roof,
          },
          r,
        );
        if (lod < 2)
          beads(
            mb,
            [
              { P, y: H },
              { P, y: top },
            ],
            0.8,
            0.35,
            C.trim,
            M.METAL_PANEL,
            undefined,
            [0.07, 0.3],
          );
        if (D.mast) {
          if (lod < 2) mb.use(0xe9ecee, M.METAL_PANEL).cyl(D.cx, H, D.cz, 3.2, top - H + 1, lod ? 7 : 16);
          spire(mb, lod, D.cx, D.cz, lod > 1 ? top : top + 1, H * D.mast, { r: 1.3, rings: 4 });
        }
        beacons(mb, lod, P, top);
      }
    },
  ),
  // Soft square or oval with a belly, crown ring open to the sky.
  tower(
    'ellipse',
    '柔弧塔',
    { w: [40, 95], floors: [28, 60], int: [0.4, 1] },
    (b, r) => {
      const D = design(b, r, { style: r.chance(0.65) ? 'glass' : 'white', asp: [0.85, 1.4] });
      D.e = r.pick([2, 2.4, 2.8, 3.4]);
      D.belly = r.f(0.02, 0.1);
      D.k = r.f(0.66, 0.9);
      D.mat = r.pick([M.CURTAIN_GRID, M.CURTAIN_BLUE, M.CURTAIN_FINS, M.WIN_RIBBON]);
      D.ribs = r.chance(0.55);
      D.ch = r.f(6, 13);
      D.tilt = r.chance(0.5) ? r.f(0.12, 0.3) * r.sign() : 0;
      D.heli = r.chance(0.5);
      D.belts = belts(D, r.i(13, 18), r.i(1, 2), r.pick(['neck', 'garden', 'louver']));
      D.far = [
        [D.cx, D.cz, D.w * 0.92, D.d * 0.92, 0, D.H * 0.62],
        [D.cx, D.cz, D.w * D.k * 0.95, D.d * D.k * 0.95, D.H * 0.62, D.H + D.ch * 0.7],
      ];
      return D;
    },
    (mb, lod, D, r) => {
      const { C, H } = D,
        S = ellipseP(D.w * (lod > 1 ? 1.03 : 1), D.d * (lod > 1 ? 1.03 : 1), D.e, N[lod]),
        at = (y) => {
          const t = (y - D.y0) / (H - D.y0),
            k =
              1 -
              D.belly +
              D.belly * Math.sin((Math.min(1, t / 0.45) * Math.PI) / 2) -
              (1 - D.k) * Math.max(0, (t - 0.45) / 0.55) ** 2;
          return xf(S, k, k, 0, D.cx, D.cz);
        };
      ground(mb, lod, D, r, at(D.y0));
      shaft(
        mb,
        lod,
        at,
        D.y0,
        H,
        {
          mat: D.mat,
          hex: C.wall,
          step: [4 * FH, 12 * FH, Math.min(26 * FH, (H - D.y0) * 0.36)],
          trim: C.trim,
          belts: D.belts,
          ribs: D.ribs ? { step: 2, d: 0.45, w: 0.2, hex: C.trim } : null,
          lines: D.ribs ? 0 : 4,
        },
        r,
      );
      const P = at(H),
        top = (x) => H + D.ch + (x - D.cx) * D.tilt,
        R = xf(S, D.k * 0.94, D.k * 0.94, 0, D.cx, D.cz);
      crown(
        mb,
        lod,
        P,
        H,
        D.tilt ? top : H + D.ch,
        {
          P1: R,
          mat: D.mat === M.WIN_RIBBON ? M.CURTAIN_GRID : D.mat,
          hex: C.wall,
          trim: C.trim,
          heli: D.heli,
          glow: 0xe6f2ff,
          roof: C.roof,
        },
        r,
      );
      beacons(mb, lod, R, D.tilt ? top : H + D.ch);
    },
  ),
  // Two bowed walls between stone or metal end blades, roof line like a sail.
  tower(
    'sail',
    '帆弧塔',
    { w: [44, 95], d: [40, 80], floors: [28, 60], int: [0.4, 1] },
    (b, r) => {
      const turn = r.chance(0.3);
      const D = design(b, r, {
        style: 'glass',
        asp: turn ? [0.62, 0.8] : [1.35, 1.8],
        foot: r.chance(0.5) ? 'skirt' : 'lobby',
        max: [62, 50],
      });
      D.turn = turn;
      D.rise = r.f(0.35, 0.95) * r.sign();
      D.kind = r.pick(['sail', 'peak', 'sail']);
      D.mat = r.pick([M.CURTAIN_BLUE, M.CURTAIN_GRID, M.CURTAIN_FINS]);
      D.ch = r.f(4, 7);
      D.blade = r.f(5, 11);
      D.bw = r.f(1.2, 2.2);
      D.white = r.chance(0.6);
      D.belts = belts(D, r.i(12, 18), 1, r.pick(['louver', 'neck', 'louver']));
      D.far = [[D.cx, D.cz, D.w * (turn ? 0.75 : 0.94), D.d * (turn ? 0.94 : 0.75), 0, D.H + D.ch + 4]];
      return D;
    },
    (mb, lod, D, r) => {
      const { C, H, turn } = D,
        L = turn ? D.d : D.w,
        T = turn ? D.w : D.d,
        tip = T * 0.2,
        S = xf(lensP(L - D.bw * 2, T, tip, N[lod]), 1, 1, turn ? Math.PI / 2 : 0, D.cx, D.cz),
        at = () => S,
        u = (x, z) => ((turn ? z - D.cz : x - D.cx) / L) * 2;
      const legs = [-1, 1].map((e) => {
        const c = e * (L / 2 - D.bw / 2 - 0.05),
          px = turn ? D.cx : D.cx + c,
          pz = turn ? D.cz + c : D.cz,
          a = turn ? D.bw : tip * 1.5,
          bb = turn ? tip * 1.5 : D.bw;
        return { e, px, pz, a, bb, lift: turn, x0: px - bb / 2, x1: px + bb / 2, z0: pz - a / 2, z1: pz + a / 2 };
      });
      D.solid = legs.filter((q) => !q.lift); // blades over entrance and docks end above them
      ground(mb, lod, D, r, S);
      shaft(mb, lod, at, D.y0, H, { mat: D.mat, hex: C.wall, trim: C.trim, belts: D.belts, lines: 5, lineOut: 0.3 }, r);
      const top = (x, z) => {
        const q = u(x, z);
        return (
          H +
          D.ch +
          (D.kind === 'sail'
            ? (q * D.rise + Math.abs(D.rise)) * 0.5 * T * 0.9
            : Math.abs(D.rise) * T * 0.8 * (1 - q * q))
        );
      };
      crown(mb, lod, S, H, top, { mat: D.mat, hex: C.wall, trim: C.trim, t: 0.5, roof: C.roof }, r);
      for (const { e, px, pz, a, bb, lift } of legs) {
        const y0 = D.pod ? D.y0 : lift ? LOBBY - 0.7 : lod > 1 ? -D.b.drop : 0,
          h = top(turn ? D.cx : D.cx + e * L * 0.5, turn ? D.cz + e * L * 0.5 : D.cz) + D.blade;
        mb.use(D.white ? C.stone : C.trim, D.white ? M.STONE : M.METAL_PANEL).cbox(
          px,
          y0,
          pz,
          bb,
          h - y0,
          a,
          lift && !D.pod ? 'xXyYzZ' : 'xXYzZ',
        );
        if (lod < 2)
          slot(
            mb,
            lod,
            ...(turn
              ? e > 0
                ? [px - bb / 2, pz + a / 2, px + bb / 2, pz + a / 2]
                : [px + bb / 2, pz - a / 2, px - bb / 2, pz - a / 2]
              : e > 0
                ? [px + bb / 2, pz + a / 2, px + bb / 2, pz - a / 2]
                : [px - bb / 2, pz - a / 2, px - bb / 2, pz + a / 2]),
            D.y0 + FH,
            h - 4,
            C,
            D.white ? C.stone : C.trim,
          );
        if (!lod) {
          mb.use(0xfff0cc, M.EMISSIVE, 50);
          for (const k of [-1, 1])
            turn
              ? mb.box(
                  px - bb / 2 - 0.05,
                  D.y0 + 8,
                  pz + k * a * 0.2 - 0.12,
                  px - bb / 2 - 0.05,
                  h - 3,
                  pz + k * a * 0.2 + 0.12,
                  'x',
                )
              : mb.box(
                  px + k * bb * 0.2 - 0.12,
                  D.y0 + 8,
                  pz + a / 2 + 0.05,
                  px + k * bb * 0.2 + 0.12,
                  h - 3,
                  pz + a / 2 + 0.05,
                  'Z',
                );
          mb.use(0xff5a3c, M.EMISSIVE, 150).cbox(px, h, pz, 0.4, 0.5, 0.4);
        }
      }
    },
  ),
  // Rounded triangle with garden storeys, three raised corners.
  tower(
    'delta',
    '三角花园塔',
    { w: [44, 95], d: [42, 80], floors: [26, 58], int: [0.4, 1] },
    (b, r) => {
      const D = design(b, r, { style: r.chance(0.6) ? 'glass' : 'white', asp: [0.95, 1.2], max: [58, 54] });
      D.a0 = r.pick([Math.PI / 2, -Math.PI / 2, 0, Math.PI]);
      D.r = r.f(0.16, 0.34);
      D.bu = r.f(0.35, 1.1);
      D.mat = r.pick([M.CURTAIN_GRID, M.WIN_RIBBON, M.CURTAIN_BLUE]);
      D.up = r.f(4, 15);
      D.k = r.f(0.85, 1);
      D.belts = belts(D, r.i(9, 13), r.i(2, 3), 'garden');
      D.ribs = r.chance(0.4);
      D.far = [[D.cx, D.cz, D.w * 0.76, D.d * 0.76, 0, D.H + 6]];
      return D;
    },
    (mb, lod, D, r) => {
      const { C, H } = D,
        S = triP(D.w, D.d, D.r, D.bu, D.a0, N[lod] + 1),
        at = (y) => {
          const k = lerp(1, D.k, tk(D, y));
          return xf(S, k, k, 0, D.cx, D.cz);
        };
      ground(mb, lod, D, r, at(D.y0));
      shaft(
        mb,
        lod,
        at,
        D.y0,
        H,
        {
          mat: D.mat,
          hex: C.wall,
          trim: C.trim,
          belts: D.belts,
          lines: D.ribs ? 0 : 4,
          ribs: D.ribs ? { step: 2, d: 0.4, w: 0.16, hex: C.trim } : null,
        },
        r,
      );
      const P = at(H),
        top = (x, z) => H + 4.5 + D.up * (0.5 + 0.5 * Math.cos(3 * (Math.atan2(-(z - D.cz), x - D.cx) - D.a0)));
      crown(mb, lod, P, H, top, { mat: M.CURTAIN_GRID, hex: C.wall, trim: C.trim, roof: C.roof, green: true }, r);
      beacons(mb, lod, P, top);
    },
  ),
  // Boxes stacked with shifts, planted terraces on the ledges, dark necks between.
  tower(
    'stack',
    '错叠塔',
    { w: [40, 95], d: [40, 80], floors: [22, 54], int: [0.4, 1] },
    (b, r) => {
      const D = design(b, r, { style: r.chance(0.5) ? 'white' : 'glass', asp: [0.85, 1.3] }),
        n = clamp(Math.round((D.F - D.y0 / FH) / r.f(8, 13)), 2, 6),
        tot = D.F - Math.round(D.y0 / FH),
        W = Array.from({ length: n }, () => r.f(0.7, 1.35)),
        sum = W.reduce((a, c) => a + c, 0),
        alt = r.chance(0.5),
        round = r.chance(0.4) ? r.f(2, 6) : 0,
        s = 5.5;
      let f = Math.round(D.y0 / FH);
      D.round = round;
      D.mods = [];
      for (let i = 0; i < n; i++) {
        const k = i === n - 1 ? D.F - f : Math.max(3, Math.round((tot * W[i]) / sum)),
          a = r.f(-1, 1),
          c = r.f(-1, 1),
          sw = r.f(0.78, 0.96),
          sd = r.f(0.78, 0.96),
          w = D.w * sw,
          d = D.d * sd;
        D.mods.push({
          y0: f * FH,
          y1: (f + k) * FH,
          w,
          d,
          x: D.cx + clamp(a * s, -(D.w - w) / 2, (D.w - w) / 2),
          z: D.cz + clamp(c * s, -(D.d - d) / 2, (D.d - d) / 2),
          m: alt && i % 2,
        });
        f += k;
      }
      D.mats = [
        r.pick([M.CURTAIN_GRID, M.CURTAIN_BLUE, M.WIN_RIBBON]),
        r.pick([M.CURTAIN_FINS, M.CURTAIN_WARM, M.CURTAIN_GRID]),
      ];
      D.hex = [D.C.wall, r.pick([D.C.stone, D.C.glass])];
      D.tree = r.pick(['tree_round_s', 'tree_sakura']);
      D.far = [0, 1, 2]
        .map((i) => D.mods[Math.min(n - 1, Math.floor((i * n) / 3))])
        .filter((m, i, A) => A.indexOf(m) === i && (i < 2 || !(D.pod || D.wing)))
        .map((m, i, A) => [m.x, m.z, m.w, m.d, i ? m.y0 : 0, i < A.length - 1 ? A[i + 1].y0 : D.H + 3]);
      return D;
    },
    (mb, lod, D, r) => {
      const { C } = D,
        pl = (m, g = 0) =>
          D.round && lod < 2
            ? xf(roundP(m.w - 2 * g, m.d - 2 * g, D.round, lod ? 8 : 24), 1, 1, 0, m.x, m.z)
            : rectP(m.w - 2 * g, m.d - 2 * g, m.x, m.z);
      ground(mb, lod, D, r, pl(D.mods[0]));
      D.mods.forEach((m, i) => {
        const last = i === D.mods.length - 1,
          P = pl(m),
          y0 = i ? m.y0 + FH : m.y0,
          mat = D.mats[m.m],
          hex = D.hex[m.m],
          s = new Rng(r.uint());
        if (lod > 1) {
          loft(
            mb,
            [
              { P, y: m.y0 },
              { P, y: m.y1 + (last ? 3 : 0) },
            ],
            { mat, hex },
          );
          cap(mb.use(C.roof, M.ROOF_FLAT), P, m.y1 + (last ? 3 : 0));
          return;
        }
        if (i) {
          const o = D.mods[i - 1],
            a = Math.max(m.x - m.w / 2, o.x - o.w / 2) + 2.4,
            c = Math.min(m.x + m.w / 2, o.x + o.w / 2) - 2.4,
            e = Math.max(m.z - m.d / 2, o.z - o.d / 2) + 2.4,
            g = Math.min(m.z + m.d / 2, o.z + o.d / 2) - 2.4;
          loft(
            mb,
            [
              { P: rectP(c - a, g - e, (a + c) / 2, (e + g) / 2), y: m.y0 },
              { P: rectP(c - a, g - e, (a + c) / 2, (e + g) / 2), y: y0 },
            ],
            { mat: M.CURTAIN_BLUE, hex: 0x7aa9d8 },
          );
          mb.use(0xe9ecee, M.METAL_PANEL);
          cap(mb, P, y0, false);
          if (!lod) {
            mb.use(0xfff0cc, M.EMISSIVE, 50);
            walk(insetP(P, 1.2), 14, (x, z, yaw) =>
              place(mb, x, 0, z, yaw, () => mb.box(-0.6, y0 - 0.04, -0.1, 0.6, y0 - 0.04, 0.1, 'y')),
            );
          }
        }
        const S = {
          mat,
          hex,
          trim: C.trim,
          lines: 4,
          ribs: m.m ? { step: 1, d: 0.3, w: 0.12, hex: C.trim } : null,
          belts: [],
        };
        shaft(mb, lod, () => P, y0, m.y1, S, r);
        if (!lod && i) belt(mb, P, y0 + 0.02, y0 + 0.6, 0.25, C.trim);
        if (last) {
          crown(
            mb,
            lod,
            P,
            m.y1,
            m.y1 + 3.6,
            { mat, hex, trim: C.trim, heli: s.chance(0.5), roof: C.roof, glow: 0xfff0cc },
            s,
          );
          beacons(mb, lod, P, m.y1 + 3.6);
          return;
        }
        mb.use(0xe2d8c8, M.PAVING);
        cap(mb, P, m.y1);
        if (lod) return;
        strip(mb.use(C.trim, M.METAL_PANEL), pts(insetP(P, 0.2)), 0.38, m.y1, m.y1 + 0.35, { closed: true });
        sheet(mb.use(0xb9d9ea, M.GLASS), pts(insetP(P, 0.2)), m.y1 + 0.35, m.y1 + 1.4, true);
        const u = D.mods[i + 1],
          B = { x0: m.x - m.w / 2, x1: m.x + m.w / 2, z0: m.z - m.d / 2, z1: m.z + m.d / 2 },
          U = { x0: u.x - u.w / 2, x1: u.x + u.w / 2, z0: u.z - u.d / 2, z1: u.z + u.d / 2 },
          Lz = [
            { x0: B.x0 + 1 + D.round * 0.5, x1: B.x1 - 1 - D.round * 0.5, z0: U.z1 + 0.6, z1: B.z1 - 0.8 },
            {
              x0: U.x1 + 0.6,
              x1: B.x1 - 0.8,
              z0: B.z0 + 1 + D.round * 0.5,
              z1: Math.min(U.z1, B.z1 - 1 - D.round * 0.5),
            },
            {
              x0: B.x0 + 0.8,
              x1: U.x0 - 0.6,
              z0: B.z0 + 1 + D.round * 0.5,
              z1: Math.min(U.z1, B.z1 - 1 - D.round * 0.5),
            },
          ];
        for (const g of Lz) {
          const w = g.x1 - g.x0,
            d = g.z1 - g.z0;
          if (w < 1.4 || d < 1.4) continue;
          plantBed(mb, g.x0, g.z0, g.x1, g.z1, m.y1, { hedge: true }, s, 0);
          const n = Math.round(Math.max(w, d) / 7);
          if (Math.min(w, d) > 2)
            for (let k = 0; k < n; k++)
              prop(
                mb,
                D.tree,
                w > d ? lerp(g.x0, g.x1, (k + 0.5) / n) : (g.x0 + g.x1) / 2,
                m.y1 + 0.1,
                w > d ? (g.z0 + g.z1) / 2 : lerp(g.z0, g.z1, (k + 0.5) / n),
                k,
                0.62,
                k + 1,
              );
        }
      });
    },
  ),
  // Two slabs with a glass core in the gap, bridges between them, or joined at the top like a gate.
  tower(
    'twin',
    '双板塔',
    { w: [46, 95], d: [36, 80], floors: [24, 58], int: [0.3, 1] },
    (b, r) => {
      const D = design(b, r, { style: r.chance(0.55) ? 'glass' : 'white', asp: [1.15, 1.7], max: [66, 40] });
      D.kind = r.pick(['bridge', 'slope', 'gate', 'slope']);
      D.gap = clamp(D.w * r.f(0.13, 0.22), 5, 12);
      D.k = r.f(0.4, 0.6);
      D.low = r.i(2, Math.max(3, Math.round(D.F * 0.18)));
      D.hi = r.sign();
      D.mat = r.pick([M.CURTAIN_FINS, M.CURTAIN_GRID, M.WIN_RIBBON, M.CURTAIN_BLUE]);
      D.off = r.f(0, 0.16);
      D.nb = r.i(2, 4);
      D.sl = r.f(0.3, 0.7);
      D.core = r.f(0.45, 0.62);
      const T = D.w - D.gap,
        wl = T * D.k,
        wr = T - wl,
        hl = D.kind === 'gate' ? D.H : D.hi < 0 ? D.H : D.H - D.low * FH,
        hr = D.kind === 'gate' ? D.H : D.hi > 0 ? D.H : D.H - D.low * FH,
        o = D.d * D.off,
        dd = D.d - o;
      D.S = [
        { x: D.cx - D.w / 2 + wl / 2, z: D.cz + o / 2, w: wl, d: dd, h: hl, e: -1 },
        { x: D.cx + D.w / 2 - wr / 2, z: D.cz - o / 2, w: wr, d: dd, h: hr, e: 1 },
      ];
      D.gx = D.cx - D.w / 2 + wl + D.gap / 2;
      D.far = D.S.map((s) => [s.x, s.z, s.w, s.d, 0, s.h + 5]);
      return D;
    },
    (mb, lod, D, r) => {
      const { C, y0 } = D,
        full = rectP(D.w, D.d, D.cx, D.cz),
        low = Math.min(D.S[0].h, D.S[1].h);
      ground(mb, lod, D, r, full);
      if (!D.pod) cap(mb.use(0xd3d8d8, M.ROOF_FLAT), full, y0);
      if (!D.pod && !lod) belt(mb, full, y0 - 0.6, y0 - 0.02, 0.4, C.trim);
      for (const s of D.S) {
        const P = rectP(s.w - (D.pod ? 0 : 0.8), s.d - 0.8, s.x + (D.pod ? 0 : s.e * -0.4), s.z),
          so = {
            hex: C.wall,
            trim: C.trim,
            mat: D.mat,
            lines: 0,
            bead: [1.1, 0.5],
            belts: [{ y: floorY(lerp(y0, s.h, 0.5)), h: FH, kind: 'louver' }],
            ribs:
              D.mat === M.WIN_RIBBON
                ? null
                : {
                    step: 1,
                    d: 0.35,
                    w: 0.14,
                    hex: C.trim,
                    skip: (x) => Math.abs(x - (s.e < 0 ? P[1].x : P[0].x)) < 0.05,
                  },
          };
        shaft(mb, lod, () => P, y0, s.h, so, r);
        const B = bounds(P),
          e = s.e,
          sl = (x) => s.h + 3 + (e > 0 ? x - B.x0 : B.x1 - x) * D.sl;
        if (D.kind === 'slope') {
          crown(mb, lod, P, s.h, sl, { mat: D.mat, hex: C.wall, trim: C.trim, roof: C.roof, density: 0.3 }, r);
          beacons(mb, lod, P, sl);
        } else if (D.kind === 'gate') r.uint();
        else {
          crown(
            mb,
            lod,
            P,
            s.h,
            s.h + 4.6,
            { mat: M.LOUVER, bay: 6, hex: C.trim, trim: C.trim, roof: C.roof, heli: s.w > 16 && s.h === D.H },
            r,
          );
          beacons(mb, lod, P, s.h + 4.6);
        }
      }
      const zc = [Math.max(...D.S.map((s) => s.z - s.d / 2)), Math.min(...D.S.map((s) => s.z + s.d / 2))],
        cd = (zc[1] - zc[0]) * D.core,
        cz = (zc[0] + zc[1]) / 2,
        g = D.gap / 2 + 0.6,
        cy = D.kind === 'gate' ? floorY(D.H * 0.4) : low - 2 * FH;
      onGap(mb, D.gx - g, D.gx + g, cz - cd / 2, cz + cd / 2, y0, cy, lod, C);
      if (lod > 1 && D.kind !== 'gate') return;
      const lv =
        D.kind === 'gate'
          ? [[D.H - 5 * FH, D.H]]
          : Array.from({ length: D.nb }, (_, i) => {
              const y = floorY(lerp(y0 + 5 * FH, low - 3 * FH, (i + 0.5) / D.nb));
              return [y, y + FH];
            });
      if (D.kind === 'gate') {
        const q = rectP(D.gap + 1.2, D.d * 0.8, D.gx, cz),
          [a, c] = lv[0],
          all = { x0: D.cx - D.w / 2 + 0.5, x1: D.cx + D.w / 2 - 0.5 };
        loft(
          mb,
          [
            { P: q, y: a },
            { P: q, y: c },
          ],
          { mat: D.mat, hex: C.wall },
        );
        mb.use(0xe9ecee, M.METAL_PANEL);
        if (lod < 2) cap(mb, q, a, false);
        const T = xf(rectP(all.x1 - all.x0 + 1.4, D.d + 0.4), 1, 1, 0, D.cx, D.cz),
          t = D.H + 2 * FH;
        if (lod < 2) {
          cap(mb, T, D.H, false);
        }
        crown(
          mb,
          lod,
          T,
          D.H,
          t,
          { mat: M.CURTAIN_FINS, hex: C.wall, trim: C.trim, roof: C.roof, heli: true, glow: 0xe6f2ff },
          r,
        );
        beacons(mb, lod, T, t);
        return;
      }
      for (const [a, c] of lv)
        for (const z of D.d > 24 ? [zc[0] + 2.4, zc[1] - 2.4] : [zc[1] - 2.4]) {
          const q = rectP(D.gap + 1.2, 3.2, D.gx, z);
          loft(
            mb,
            [
              { P: q, y: a },
              { P: q, y: c },
            ],
            { mat: M.CURTAIN_GRID, hex: 0xe9eef1 },
          );
          mb.use(C.trim, M.METAL_PANEL);
          cap(mb, q, a, false);
          cap(mb, q, c);
        }
    },
  ),
  // Leaning tube with big crossed braces, twin masts.
  tower(
    'brace',
    '斜撑塔',
    { w: [40, 95], d: [40, 80], floors: [28, 60], int: [0, 1] },
    (b, r) => {
      const D = design(b, r, { style: r.pick(['glass', 'white', 'glass']), asp: [0.95, 1.35] });
      D.k = r.f(0.66, 0.92);
      D.n = clamp(Math.round((D.H / D.w) * r.f(0.9, 1.25)), 2, 6);
      D.mat = r.pick([M.CURTAIN_GRID, M.WIN_RIBBON, M.CURTAIN_BLUE]);
      D.kind = r.pick(['x', 'x', 'k', 'zig']);
      D.bar = r.f(1, 1.6);
      D.steel = r.pick([0xf4f6f6, 0xe9eef1, 0x6f86a6, 0xc49a6c, 0xf4f1ea]);
      D.mast = r.i(0, 2);
      D.far = [
        [D.cx, D.cz, D.w * 0.96, D.d * 0.96, 0, D.H * 0.5],
        [D.cx, D.cz, (D.w * (1 + D.k * 3)) / 4, (D.d * (1 + D.k * 3)) / 4, D.H * 0.5, D.H + 4],
      ];
      return D;
    },
    (mb, lod, D, r) => {
      const { C, H, y0 } = D,
        at = (y) => {
          const k = lerp(1, D.k, tk(D, y));
          return rectP(D.w * k, D.d * k, D.cx, D.cz);
        },
        lv = Array.from({ length: D.n + 1 }, (_, i) => (i === D.n ? H : floorY(lerp(y0, H, i / D.n)))),
        z = [0.5, 0.6, 0.5][lod],
        g = [0.05, 0.12, 0.35][lod];
      ground(mb, lod, D, r, at(y0));
      shaft(mb, lod, at, y0, H, { mat: D.mat, hex: C.wall, metre: true, trim: D.steel, belts: [] }, r);
      mb.use(D.steel, M.METAL_PANEL);
      for (let i = 0; i < D.n; i++) {
        const A = at(lv[i]),
          B = at(lv[i + 1]),
          a = lv[i],
          c = lv[i + 1];
        for (let k = 0; k < 4; k++) {
          if (lod > 1 && k > 1) continue;
          const j = (k + 1) % 4,
            n = A[k].b,
            p = [A[k].x, a, A[k].z],
            q = [A[j].x, a, A[j].z],
            s = [B[j].x, c, B[j].z],
            t = [B[k].x, c, B[k].z],
            u = t.map((v, e) => (v + s[e]) / 2),
            f = lod > 1;
          if (D.kind === 'x') {
            strut(mb, p, s, n, D.bar, z, f);
            strut(mb, t, q, n, D.bar, z + g, f);
          } else if (D.kind === 'k') {
            strut(mb, p, u, n, D.bar, z, f);
            strut(mb, u, q, n, D.bar, z + g, f);
          } else i % 2 ? strut(mb, p, s, n, D.bar, z, f) : strut(mb, t, q, n, D.bar, z, f);
        }
        if (lod < 2 && i) belt(mb, A, a - 0.55, a + 0.55, z + 2 * g + 0.06, D.steel);
        mb.use(D.steel, M.METAL_PANEL);
      }
      if (lod < 2) beads(mb, rowsOf(at, y0, H), D.bar * 1.3, 0.62, D.steel, M.METAL_PANEL);
      const P = at(H),
        e = D.w * D.k * 0.2,
        h = Math.min(H * 0.24, 46),
        av = [-1, 1]
          .slice(0, D.mast)
          .map((s) => ({ x0: D.cx + s * e - 2, x1: D.cx + s * e + 2, z0: D.cz - 2, z1: D.cz + 2 }));
      crown(
        mb,
        lod,
        P,
        H,
        H + FH * 1.5,
        {
          mat: M.LOUVER,
          bay: 6,
          hex: mixHex(D.steel, 0xb5c0c8, 0.25),
          trim: D.steel,
          avoid: av,
          heli: !D.mast,
          roof: C.roof,
        },
        r,
      );
      for (let i = 0; i < D.mast; i++)
        spire(mb, lod, D.cx + (i ? 1 : -1) * e, D.cz, lod > 1 ? H + 6 : H, h * (i ? 0.86 : 1), {
          r: 1.1,
          stripes: true,
        });
      beacons(mb, lod, P, H + FH * 1.5);
    },
  ),
  // Stone piers, set back in tiers, stepped lantern on top: the grand old towers.
  tower(
    'stone',
    '石柱退台塔',
    { w: [34, 95], d: [34, 80], floors: [20, 52], int: [0, 1], fac: FAR.FINS },
    (b, r) => {
      const D = design(b, r, { style: 'stone', asp: [0.85, 1.35] }),
        n = r.i(1, 3);
      D.mat = r.pick([M.CURTAIN_FINS, M.CURTAIN_WARM, M.WIN_HOTEL, M.CURTAIN_FINS]);
      D.cut = r.pick(['notch', 'cham', 'rect', 'notch']);
      D.cf = r.f(0.08, 0.17);
      D.top = r.pick(['pyramid', 'lantern', 'steps', 'lantern', 'flat']);
      D.green = r.pick([0x7fb39a, 0x5f8fa8, 0xc49a6c, 0x8fa6c2]);
      D.T = [];
      let y = D.y0,
        k = 1;
      for (let i = 0; i <= n; i++) {
        const t = i === n ? D.H : floorY(lerp(D.y0, D.H, ((i + 1) / (n + 1)) ** 0.8 * r.f(0.92, 1)));
        if (t - y < 3 * FH) continue;
        D.T.push({ y0: y, y1: t, k });
        y = t;
        k *= r.f(0.74, 0.88);
      }
      D.T[D.T.length - 1].y1 = D.H;
      D.far = D.T.slice(-2).map((t, i) => [
        D.cx,
        D.cz,
        D.w * (i || D.T.length < 2 ? t.k : 1),
        D.d * (i || D.T.length < 2 ? t.k : 1),
        i ? t.y0 : 0,
        t.y1 + (i ? 6 : 1),
      ]);
      return D;
    },
    (mb, lod, D, r) => {
      const { C, H } = D,
        plan = (k, g = 0) => {
          const w = D.w * k - 2 * g,
            d = D.d * k - 2 * g,
            c = Math.min(D.w, D.d) * D.cf * k;
          return xf(
            D.cut === 'rect' || lod > 1 ? rectP(w, d) : D.cut === 'cham' ? chamP(w, d, c) : notchP(w, d, c),
            1,
            1,
            0,
            D.cx,
            D.cz,
          );
        },
        tr = mixHex(C.stone, 0xffffff, 0.4);
      ground(mb, lod, D, r, plan(1));
      D.T.forEach((t, i) => {
        const P = plan(t.k),
          last = i === D.T.length - 1,
          ph = last ? 2.4 : 1.8;
        shaft(
          mb,
          lod,
          () => P,
          t.y0,
          t.y1,
          {
            mat: D.mat,
            hex: C.wall,
            trim: tr,
            belts: [],
            ribs: { step: 2, d: 0.5, w: 0.7, hex: C.wall, mat: M.STONE, far: t.y1 - t.y0 > 60 && D.cut === 'rect' },
            bay: 2.6,
          },
          r,
        );
        if (lod < 2) belt(mb, P, t.y1 - 0.9, t.y1 - 0.1, 0.85, tr, M.STONE);
        crown(
          mb,
          lod,
          P,
          t.y1,
          t.y1 + ph,
          {
            mat: M.STONE,
            hex: C.wall,
            trim: tr,
            t: 0.7,
            roof: C.roof,
            clutter: last && D.top === 'flat',
            density: 0.4,
          },
          r,
        );
        if (lod) return;
        mb.use(tr, M.STONE);
        for (const q of breaks(P)) {
          const p = P[q],
            n = [p.a[0] + p.b[0], p.a[1] + p.b[1]],
            l = Math.hypot(...n);
          if (p.a[0] * p.b[1] - p.a[1] * p.b[0] > 0) continue;
          mb.cbox(p.x - (n[0] / l) * 1.1, t.y1 + ph, p.z - (n[1] / l) * 1.1, 0.9, 1.5, 0.9);
          mb.cyl(p.x - (n[0] / l) * 1.1, t.y1 + ph + 1.5, p.z - (n[1] / l) * 1.1, 0.45, 1.6, 4, {
            r1: 0.02,
            cap: false,
          });
        }
      });
      const k = D.T[D.T.length - 1].k,
        w = Math.min(D.w, D.d) * k;
      if (D.top === 'flat') return;
      if (D.top === 'pyramid') {
        const P = plan(k, 2.6);
        loft(
          mb,
          [
            { P, y: H },
            { P, y: H + 5 },
          ],
          { mat: M.CURTAIN_WARM, hex: C.wall, fh: 5 },
        );
        if (lod < 2) belt(mb, P, H + 4.6, H + 5.2, 0.5, tr, M.STONE);
        pyramid(mb, lod, insetP(P, -0.2), H + 5.2, H + 5 + w * 0.72, C, D.green);
        spire(mb, lod, D.cx, D.cz, H + 3 + w * 0.72, w * 0.5, { r: 0.6, hex: 0xe0c79c });
        return;
      }
      let y = H,
        g = w * 0.13;
      const st = D.top === 'steps' ? 4 : 2;
      for (let i = 0; i < st; i++) {
        const h = D.top === 'steps' ? 4.2 : 7 - i,
          W = w - 2 * g;
        if (W < 4) break;
        const P =
          D.top === 'steps' || lod > 1
            ? rectP(W * (D.w / Math.min(D.w, D.d)) ** 0.5, W, D.cx, D.cz)
            : xf(chamP(W, W, W * 0.29), 1, 1, 0, D.cx, D.cz);
        loft(
          mb,
          [
            { P, y },
            { P, y: y + h },
          ],
          { mat: D.top === 'steps' ? M.CURTAIN_FINS : M.WIN_ARCH, bay: 3, fh: h, hex: C.wall },
        );
        cap(mb.use(C.roof, M.ROOF_FLAT), P, y + h);
        if (lod < 2) belt(mb, P, y + h - 0.7, y + h - 0.03, 0.45, tr, M.STONE);
        y += h;
        g += w * 0.1;
      }
      if (D.top === 'lantern') {
        mb.use(D.green, M.ROOF_METAL).sphere(D.cx, y, D.cz, (w - 2 * g) * 0.5 + 0.6, lod ? 6 : 16, lod ? 2 : 6, {
          half: true,
          sy: 1.1,
        });
        y += w * 0.27;
      }
      spire(mb, lod, D.cx, D.cz, y - 0.5, H * 0.11 + 6, { r: 0.8, hex: D.top === 'lantern' ? 0xe0c79c : 0xf4f6f6 });
    },
  ),
  // Blocks of floors lifted off each other by tall open garden decks.
  tower(
    'garden',
    '空中花园塔',
    { w: [42, 95], d: [40, 80], floors: [22, 52], int: [0.45, 1] },
    (b, r) => {
      const D = design(b, r, { style: r.pick(['white', 'glass', 'stone']), asp: [1, 1.5] });
      D.g = r.i(2, 3);
      D.nb = clamp(Math.round((D.F - D.y0 / FH) / r.f(10, 15)), 2, 5);
      D.mat = r.pick([M.CURTAIN_GRID, M.BALCONY_GLASS, M.WIN_RIBBON, M.CURTAIN_WARM]);
      D.round = r.chance(0.5) ? r.f(3, 8) : 0;
      D.vine = r.chance(0.6);
      D.vx = r.f(-0.3, 0.3);
      D.belts = [];
      for (let i = 1; i < D.nb; i++)
        D.belts.push({ y: floorY(lerp(D.y0, D.H, i / D.nb)) - FH, h: D.g * FH, kind: 'garden', in: r.f(4, 7) });
      D.far = [[D.cx, D.cz, D.w * 0.97, D.d * 0.97, 0, D.H + 4]];
      return D;
    },
    (mb, lod, D, r) => {
      const { C, H } = D,
        S = xf(D.round ? roundP(D.w, D.d, D.round, [24, 12, 4][lod]) : rectP(D.w, D.d), 1, 1, 0, D.cx, D.cz);
      ground(mb, lod, D, r, S);
      shaft(
        mb,
        lod,
        () => S,
        D.y0,
        H,
        { mat: D.mat, hex: C.wall, trim: C.trim, belts: D.belts, lines: D.mat === M.WIN_RIBBON ? 2 : 1, lineOut: 0.55 },
        r,
      );
      const z = edgeZ(S, D.cx),
        w = 3.4,
        x = D.cx + D.vx * D.w,
        s = new Rng(r.uint());
      if (D.vine && lod < 2) {
        let y = D.y0;
        for (const q of [...D.belts, { y: H }]) {
          mb.use(0x6fb45c, M.LEAVES);
          if (lod) mb.box(x - w / 2, y + 1, z, x + w / 2, q.y - 1, z + 0.8, 'xXyYZ');
          else
            for (let k = y + FH; k < q.y - 1; k += FH) {
              const v = s.f(0.75, 1.1);
              mb.use(C.trim, M.CONCRETE).box(x - w / 2, k - 0.35, z, x + w / 2, k - 0.1 + 0.3, z + 1.3, 'xXyZ');
              for (let i = 0; i < 4; i++) shrub(mb, x + (i - 1.5) * 0.8, k + 0.15, z + 0.62, 0.62 * v, s);
            }
          y = q.y + (q.h || 0);
        }
      }
      const q = inner(S, 1.8),
        foot = insetP(rectP(q.x1 - q.x0, q.z1 - q.z0, (q.x0 + q.x1) / 2, (q.z0 + q.z1) / 2), 0.7);
      crown(
        mb,
        lod,
        S,
        H,
        H + 1.6,
        {
          mat: M.METAL_PANEL,
          hex: C.wall,
          trim: C.trim,
          roof: 0x9dbfa2,
          green: true,
          avoid: foot.map((p) => ({ x0: p.x - 0.5, x1: p.x + 0.5, z0: p.z - 0.5, z1: p.z + 0.5 })),
        },
        r,
      );
      if (lod < 2) {
        const Y = H + 7;
        mb.use(C.trim, M.METAL_PANEL);
        const F = rectP(q.x1 - q.x0, q.z1 - q.z0, (q.x0 + q.x1) / 2, (q.z0 + q.z1) / 2),
          I = insetP(F, 1.4);
        for (const p of foot) mb.cbox(p.x, H, p.z, 0.8, 6.3, 0.8, 'xXzZ');
        loft(
          mb,
          [
            { P: F, y: H + 6.3 },
            { P: F, y: Y },
          ],
          { mat: M.METAL_PANEL, hex: C.trim },
        );
        ring(mb, F, I, Y);
        ring(mb, F, I, H + 6.3, false);
        loft(
          mb,
          [
            { P: I, y: H + 6.3 },
            { P: I, y: Y },
          ],
          { mat: M.METAL_PANEL, hex: C.trim, flip: true },
        );
        belt(mb, F, H + 6.5, H + 6.8, 0.12, 0xfff0cc, M.EMISSIVE, 50);
        beacons(mb, lod, F, Y);
      }
    },
  ),
  // Clean shaft cut by one or two slanting planes, glazed or solar roof.
  tower(
    'wedge',
    '斜切塔',
    { w: [38, 95], d: [38, 80], floors: [24, 60], int: [0.3, 1] },
    (b, r) => {
      const D = design(b, r, { style: r.pick(['glass', 'glass', 'white']), asp: [0.85, 1.25] });
      D.kind = r.pick(['one', 'two', 'diag', 'one']);
      D.dir = r.pick(['x', 'X', 'z', 'Z']);
      D.sl = r.f(0.5, 1.15);
      D.mat = r.pick([M.CURTAIN_BLUE, M.CURTAIN_GRID, M.WIN_RIBBON, M.CURTAIN_FINS]);
      D.sol = r.chance(0.4);
      D.stilt = r.chance(0.4);
      D.belts = belts(D, r.i(14, 22), 1, r.pick(['louver', 'neck']));
      D.up = D.sl * (/x/i.test(D.dir) ? D.w : D.d) * (D.kind === 'one' ? 0.75 : 0.9);
      D.far = [
        [D.cx, D.cz, D.w, D.d, 0, D.H],
        [
          D.cx + ({ x: -1, X: 1 }[D.dir] || 0) * D.w * 0.22,
          D.cz + ({ z: -1, Z: 1 }[D.dir] || 0) * D.d * 0.22,
          /x/i.test(D.dir) ? D.w * 0.55 : D.w,
          /x/i.test(D.dir) ? D.d : D.d * 0.55,
          D.H,
          D.H + D.up * 0.75,
        ],
      ];
      return D;
    },
    (mb, lod, D, r) => {
      const { C, H } = D,
        S = rectP(D.w, D.d, D.cx, D.cz);
      ground(mb, lod, D, r, S);
      shaft(
        mb,
        lod,
        () => S,
        D.y0,
        H,
        {
          mat: D.mat,
          hex: C.wall,
          trim: C.trim,
          belts: D.belts,
          bead: [0.9, 0.35],
          ribs: D.mat === M.CURTAIN_FINS ? { step: 1, d: 0.35, w: 0.14, hex: C.trim } : null,
          lines: D.mat === M.CURTAIN_FINS ? 0 : 5,
        },
        r,
      );
      const ax = /x/i.test(D.dir),
        sg = /[XZ]/.test(D.dir) ? 1 : -1,
        len = ax ? D.w : D.d,
        u = (x, z) => ((ax ? x - D.cx : z - D.cz) * sg) / len + 0.5,
        one = (P, f) => {
          loft(
            mb,
            [
              { P, y: H },
              { P, y: f },
            ],
            { mat: D.mat, hex: C.wall, yb: H },
          );
          slab(mb, P, f, D.sol ? 0xffffff : C.glass, D.sol ? M.SOLAR : M.GLASS_ROOF);
          if (lod < 2) edge(mb, P, f, C.trim, lod);
        };
      if (D.kind === 'two') {
        const half = (s) =>
          ax
            ? rectP(D.w, D.d / 2 - 0.02, D.cx, D.cz + (s * D.d) / 4)
            : rectP(D.w / 2 - 0.02, D.d, D.cx + (s * D.w) / 4, D.cz);
        one(half(1), (x, z) => H + 2 + D.up * u(x, z));
        one(half(-1), (x, z) => H + 2 + D.up * 0.8 * (1 - u(x, z)));
      } else if (D.kind === 'diag')
        one(S, (x, z) => H + 2 + D.up * 0.5 * (u(x, z) + ((ax ? z - D.cz : x - D.cx) / (ax ? D.d : D.w) + 0.5)));
      else one(S, (x, z) => H + 2 + D.up * u(x, z));
    },
  ),
  // Four corner columns and belt trusses carry the glass: bank headquarters with a helicopter deck.
  tower(
    'frame',
    '巨柱总部塔',
    { w: [42, 95], d: [40, 80], floors: [24, 56], int: [0, 1] },
    (b, r) => {
      const D = design(b, r, { style: r.pick(['glass', 'glass', 'white']), asp: [0.95, 1.45] });
      D.col = r.pick([0xf4f1ea, 0xe9eef1, 0xc49a6c, 0xe9d9c3, 0x7f93ab, 0xede7db]);
      D.cw = r.f(3, 4.8);
      D.pr = r.f(0.6, 1.4);
      D.mat = r.pick([M.CURTAIN_BLUE, M.CURTAIN_GRID, M.CURTAIN_WARM]);
      D.n = clamp(Math.round(D.F / r.f(13, 19)), 1, 4);
      D.mid = r.chance(0.35);
      D.belts = Array.from({ length: D.n }, (_, i) => ({
        y: floorY(lerp(D.y0, D.H, (i + 1) / (D.n + 1))),
        h: 2 * FH,
        kind: 'neck',
        in: 1.6,
      }));
      D.far = [[D.cx, D.cz, D.w, D.d, 0, D.H + 5]];
      D.C.wall = mixHex(D.C.wall, D.col, 0.18);
      return D;
    },
    (mb, lod, D, r) => {
      const { C, H, y0, pr, cw } = D,
        w = D.w - 2 * pr,
        d = D.d - 2 * pr,
        S = rectP(w, d, D.cx, D.cz),
        stone = D.col !== 0xc49a6c && D.col !== 0x7f93ab,
        cm = stone ? M.STONE : M.METAL_PANEL,
        mx = (z) => D.cx + (z > D.cz && !D.pod ? D.w * 0.25 : 0);
      D.solid = [-1, 1].flatMap((a) =>
        [-1, 1].map((c) => {
          const x = D.cx + (a * (D.w - cw)) / 2,
            z = D.cz + (c * (D.d - cw)) / 2;
          return { x0: x - cw / 2, x1: x + cw / 2, z0: z - cw / 2, z1: z + cw / 2 };
        }),
      );
      ground(mb, lod, D, r, S);
      shaft(
        mb,
        lod,
        () => S,
        y0,
        H,
        {
          mat: D.mat,
          hex: C.wall,
          trim: C.trim,
          belts: D.belts,
          solid: D.solid,
          lines: 0,
          ribs: {
            step: 2,
            d: 0.3,
            w: 0.2,
            hex: C.trim,
            skip: (x, z) =>
              hits(D.solid, x, z, 0.35) ||
              (D.mid && Math.abs(Math.abs(z - D.cz) - d / 2) < 0.05 && Math.abs(x - mx(z)) < cw * 0.35 + 0.3),
          },
        },
        r,
      );
      const top = H + 1.5 * FH,
        base = D.pod ? y0 : lod > 1 ? -D.b.drop : 0;
      mb.use(D.col, cm);
      for (const a of [-1, 1])
        for (const c of [-1, 1]) {
          const x0 = D.cx + a * (D.w / 2),
            z0 = D.cz + c * (D.d / 2);
          mb.box(x0, base, z0, x0 - a * cw, top + 2, z0 - c * cw, 'xXzZY');
        }
      if (D.mid && lod < 2)
        for (const c of [-1, 1]) {
          const x = mx(D.cz + c),
            a = D.cz + c * (d / 2 + 0.03),
            e = D.cz + c * (D.d / 2 - 0.12);
          mb.box(x - cw * 0.35, y0, Math.min(a, e), x + cw * 0.35, top + 0.6, Math.max(a, e), 'xXyzZY');
        }
      if (lod < 2)
        for (const q of D.belts)
          for (let k = 0; k < 4; k++) {
            const p = S[k],
              e = S[(k + 1) % 4],
              L = dist(p, e) - 2 * (cw - pr),
              n = p.b,
              m = Math.max(2, Math.round(L / 9)) * 2,
              tx = (e.x - p.x) / dist(p, e),
              tz = (e.z - p.z) / dist(p, e),
              at = (u, y) => [p.x + tx * (cw - pr + L * u), y, p.z + tz * (cw - pr + L * u)];
            mb.use(D.col, M.METAL_PANEL);
            if (!lod || k % 2 === 0)
              for (let i = 0; i < m; i++)
                strut(
                  mb,
                  at(i / m, i % 2 ? q.y + q.h : q.y),
                  at((i + 1) / m, i % 2 ? q.y : q.y + q.h),
                  n,
                  0.8,
                  0.12,
                  lod > 0,
                );
            for (const y of [q.y, q.y + q.h]) strut(mb, at(0, y), at(1, y), n, 1.3, 0.34);
          }
      const I = rectP(w - 0.6, d - 0.6, D.cx, D.cz);
      crown(
        mb,
        lod,
        lod > 1 ? S : I,
        H,
        top,
        {
          mat: M.LOUVER,
          bay: 5,
          hex: mixHex(C.wall, 0xe9ecee, 0.5),
          trim: D.col,
          roof: C.roof,
          heli: true,
          avoid: D.solid,
          glow: 0xfff0cc,
        },
        r,
      );
      if (lod < 2) {
        ring(mb.use(D.col, M.METAL_PANEL), S, I, H + 0.02);
      }
      if (!lod) {
        mb.use(0xff5a3c, M.EMISSIVE, 150);
        for (const a of [-1, 1])
          for (const c of [-1, 1])
            mb.cbox(D.cx + a * (D.w / 2 - cw / 2), top + 2, D.cz + c * (D.d / 2 - cw / 2), 0.4, 0.5, 0.4);
        const s = Math.min(D.w, D.d) * 0.16,
          sl = signSlot('s', 'office', new Rng(D.b.seed));
        mb.sign('s', sl, D.cx, (H + top) / 2, D.cz + d / 2 - 0.3 + 0.1, Math.min(4.6, s));
      }
    },
  ),
  // Eight round bays, tiers that draw in towards a needle.
  tower(
    'lotus',
    '莲瓣塔',
    { w: [42, 95], d: [42, 80], floors: [34, 60], int: [0.5, 1], z: 0.7 },
    (b, r) => {
      const D = design(b, r, { style: r.pick(['white', 'glass', 'stone']), asp: [0.97, 1.05], max: [54, 54] }),
        n = r.i(3, 5);
      D.k = r.pick([6, 8, 8, 10]);
      D.deep = r.f(1.08, 1.5);
      D.mat = r.pick([M.WIN_RIBBON, M.CURTAIN_GRID, M.CURTAIN_FINS]);
      D.T = [];
      let y = D.y0,
        k = 1;
      for (let i = 0; i < n; i++) {
        const t = i === n - 1 ? D.H : floorY(lerp(D.y0, D.H, 1 - (1 - (i + 1) / n) ** 1.7));
        if (t - y < 2 * FH) continue;
        D.T.push([y, t, k]);
        y = t;
        k *= r.f(0.8, 0.88) - i * 0.02;
      }
      D.T[D.T.length - 1][1] = D.H;
      D.cone = r.f(0.55, 1);
      D.mast = r.f(0.14, 0.22);
      const L = D.T[D.T.length - 1];
      D.far = [
        [D.cx, D.cz, D.w * 0.88, D.d * 0.88, 0, D.T[0][1]],
        [D.cx, D.cz, D.w * 0.72, D.d * 0.72, D.T[0][1], D.H],
        [D.cx, D.cz, D.w * L[2] * 0.4, D.d * L[2] * 0.4, D.H, D.H + D.w * 0.4],
      ];
      return D;
    },
    (mb, lod, D, r) => {
      const { C, H } = D,
        S = lod > 1 ? ellipseP(D.w * 0.96, D.d * 0.96, 2, 8) : lobeP(D.w, D.d, D.k, D.deep, lod ? D.k * 2 : D.k * 4),
        P = (k) => xf(S, k, k, 0, D.cx, D.cz);
      ground(mb, lod, D, r, P(1));
      D.T.forEach(([a, c, k], i) => {
        const Q = P(k),
          last = i === D.T.length - 1;
        shaft(mb, lod, () => Q, a, c, { mat: D.mat, hex: C.wall, trim: C.trim, belts: [], lines: 3, lineOut: 0.3 }, r);
        if (lod > 1) {
          if (!last) cap(mb.use(C.roof, M.ROOF_FLAT), Q, c);
          return;
        }
        crown(
          mb,
          lod,
          Q,
          c,
          c + 1.8,
          {
            mat: M.METAL_PANEL,
            hex: C.trim,
            trim: C.trim,
            roof: C.roof,
            clutter: false,
            glow: last ? 0xfff0cc : undefined,
          },
          r,
        );
      });
      const k = D.T[D.T.length - 1][2],
        w = Math.min(D.w, D.d) * k,
        h = w * D.cone,
        y = H + 0.05;
      let q = y;
      for (const [a, c, m] of lod > 1
        ? [[0.82, 0.04, 1]]
        : [
            [0.82, 0.58, 0.42],
            [0.5, 0.26, 0.36],
            [0.2, 0.05, 0.22],
          ]) {
        const A = xf(S, k * a, k * a, 0, D.cx, D.cz),
          B = xf(S, k * c, k * c, 0, D.cx, D.cz);
        if (lod < 2) {
          loft(
            mb,
            [
              { P: A, y: q },
              { P: A, y: q + 2.2 },
            ],
            { mat: M.CURTAIN_GRID, fh: 2.2, hex: 0xe9eef1 },
          );
          q += 2.2;
        }
        loft(
          mb,
          [
            { P: A, y: q },
            { P: B, y: q + h * m },
          ],
          { mat: M.ROOF_METAL, hex: mixHex(C.trim, C.glass, 0.3) },
        );
        q += h * m;
        if (lod < 2) cap(mb.use(C.trim, M.METAL_PANEL), B, q);
      }
      spire(mb, lod, D.cx, D.cz, q - 0.2, H * D.mast, { r: Math.max(0.7, w * 0.035), rings: 5 });
    },
  ),
  // Rounded square that turns as it rises.
  tower(
    'twist',
    '旋转塔',
    { w: [40, 95], d: [40, 80], floors: [32, 60], int: [0.6, 1], z: 0.45, slope: false },
    (b, r) => {
      const D = design(b, r, { style: r.chance(0.6) ? 'glass' : 'white', asp: [0.97, 1.05], max: [52, 52] });
      D.turn = r.f(0.7, 1.7) * r.sign();
      D.k = r.f(0.7, 0.92);
      D.rc = r.f(0.1, 0.28);
      D.mat = r.pick([M.CURTAIN_GRID, M.CURTAIN_BLUE, M.WIN_RIBBON]);
      D.R = Math.min(D.w, D.d) * 0.8;
      D.far = [
        [D.cx, D.cz, D.w * 0.86, D.d * 0.86, 0, D.H * 0.6],
        [D.cx, D.cz, D.w * D.k * 0.9, D.d * D.k * 0.9, D.H * 0.6, D.H + 6],
      ];
      return D;
    },
    (mb, lod, D, r) => {
      const { C, H } = D,
        S = lod > 1 ? chamP(D.R, D.R, D.R * D.rc * 0.7) : roundP(D.R, D.R, D.R * D.rc, lod ? 12 : 28),
        at = (y) => {
          const t = (y - D.y0) / (H - D.y0),
            k = lerp(1.13, 1.13 * D.k, t);
          return xf(S, k, k, D.turn * (t < 0 ? 0 : t), D.cx, D.cz);
        };
      ground(mb, lod, D, r, at(D.y0));
      shaft(
        mb,
        lod,
        at,
        D.y0,
        H,
        { mat: D.mat, hex: C.wall, step: [2 * FH, 6 * FH, 12 * FH], trim: C.trim, belts: [], lines: 3, lineOut: 0.4 },
        r,
      );
      if (lod < 2) {
        const R = rowsOf(at, D.y0, H, lod ? 6 * FH : 2 * FH),
          n = S.length;
        mb.use(C.trim, M.METAL_PANEL);
        for (const i of [0, 1, 2, 3].map((k) => Math.round((n * (k + 0.5)) / 4) % n))
          blade(
            mb,
            R.map((q) => {
              const p = q.P[i];
              return { x: p.x, z: p.z, y: q.y, n: p.a };
            }),
            0.9,
            0.7,
            0.2,
          );
      }
      const P = at(H),
        t = H + 8;
      crown(
        mb,
        lod,
        P,
        H,
        t,
        { P1: at(t), mat: M.CURTAIN_FINS, hex: C.wall, trim: C.trim, heli: true, glow: 0xe6f2ff, roof: C.roof },
        r,
      );
      beacons(mb, lod, at(t), t);
    },
  ),
  // Long bowed slab between two solid lift towers.
  tower(
    'bow',
    '弧板塔',
    { w: [46, 95], d: [36, 80], floors: [20, 46], int: [0, 1], fac: FAR.RIBBON },
    (b, r) => {
      const D = design(b, r, { style: r.pick(['white', 'stone', 'glass']), asp: [1.6, 2.6], max: [72, 30] });
      D.bow = clamp(D.d * r.f(0.16, 0.3), 2.5, 7) * r.pick([1, 1, -1]);
      D.mat = r.pick([M.WIN_RIBBON, M.WIN_RIBBON, M.CURTAIN_GRID, M.CURTAIN_WARM]);
      D.cw = Math.min(D.w * 0.2, r.f(4.5, 7));
      D.ce = r.pick([[-1, 1], [-1], [1], [-1, 1]]);
      D.chh = r.f(6, 13);
      D.belts = belts(D, r.i(12, 18), 1, 'louver');
      D.pv = r.chance(0.5);
      D.far = [
        [D.cx, D.cz, D.w * 0.96, D.d * 0.86, 0, D.H + 3],
        ...D.ce.map((e) => [D.cx + e * (D.w / 2 - D.cw / 2), D.cz, D.cw, D.d * 0.6, D.H + 3, D.H + D.chh]),
      ];
      return D;
    },
    (mb, lod, D, r) => {
      const { C, H } = D,
        S = xf(bowP(D.w - D.cw * 0.8, D.d - 1.5, D.bow, lod ? (lod > 1 ? 8 : 12) : 28), 1, 1, 0, D.cx, D.cz);
      D.solid = D.ce.map((e) => {
        const x = D.cx + e * (D.w / 2 - D.cw / 2),
          z = D.cz - D.d * 0.04;
        return { x0: x - D.cw / 2, x1: x + D.cw / 2, z0: z - D.d * 0.31, z1: z + D.d * 0.31 };
      });
      ground(mb, lod, D, r, S);
      shaft(
        mb,
        lod,
        () => S,
        D.y0,
        H,
        {
          mat: D.mat,
          hex: C.wall,
          trim: mixHex(C.trim, 0xffffff, 0.3),
          belts: D.belts,
          lines: D.mat === M.WIN_RIBBON ? 2 : 4,
          lineOut: 0.28,
        },
        r,
      );
      crown(
        mb,
        lod,
        S,
        H,
        H + 3.2,
        { mat: M.METAL_PANEL, hex: C.wall, trim: C.trim, roof: C.roof, avoid: D.solid, solar: D.pv },
        r,
      );
      const y0 = D.pod ? D.y0 : lod > 1 ? -D.b.drop : 0;
      for (const e of D.ce) {
        const x = D.cx + e * (D.w / 2 - D.cw / 2),
          z = D.cz - D.d * 0.04,
          dd = D.d * 0.62,
          t = H + D.chh;
        mb.use(C.stone, M.STONE).cbox(x, y0, z, D.cw, t - y0, dd, 'xXzZY');
        if (lod) continue;
        mb.use(mixHex(C.glass, 0x5e8fc2, 0.3), M.GLASS);
        const X = x + e * (D.cw / 2 + 0.04),
          f = e > 0 ? 'X' : 'x';
        mb.box(X, D.y0 + 6, z - 0.8, X, t - 6, z + 0.8, f);
        mb.use(C.trim, M.METAL_PANEL).box(
          x - D.cw / 2 - 0.3,
          t,
          z - dd / 2 - 0.3,
          x + D.cw / 2 + 0.3,
          t + 0.8,
          z + dd / 2 + 0.3,
          'xXyYzZ',
        );
        mb.sign('s', signSlot('s', 'office', new Rng(D.b.seed + e)), x, t - 4, z + dd / 2 + 0.06, 3.4);
        antenna(mb, x, z, t + 0.8, { kind: 'cell' }, lod);
        mb.use(0xff5a3c, M.EMISSIVE, 150).cbox(x - 1.5, t + 0.8, z + dd / 2 - 0.6, 0.3, 0.45, 0.3);
      }
    },
  ),
  // Nine square tubes that end at different heights.
  tower(
    'bundle',
    '束筒塔',
    { w: [40, 95], d: [40, 80], floors: [28, 60], int: [0, 1] },
    (b, r) => {
      const D = design(b, r, { style: r.pick(['glass', 'glass', 'white', 'stone']), asp: [0.95, 1.2] }),
        nx = 3,
        nz = r.pick([2, 3, 3]);
      D.nx = nx;
      D.nz = nz;
      D.mat = r.pick([M.CURTAIN_GRID, M.CURTAIN_FINS, M.WIN_RIBBON, M.CURTAIN_BLUE]);
      const lv = [1, r.f(0.82, 0.92), r.f(0.62, 0.8), r.f(0.42, 0.6)],
        o = r.shuffle([0, 1, 2, 3, 4, 5, 6, 7, 8].slice(0, nx * nz)),
        rank = r.pick([
          [0, 0, 1, 1, 2, 2, 2, 3, 3],
          [0, 1, 1, 2, 2, 3, 3, 3, 3],
          [0, 0, 0, 1, 1, 2, 2, 3, 3],
        ]),
        c0 = nx * Math.floor(nz / 2) + 1;
      o.splice(o.indexOf(c0), 1);
      o.unshift(c0);
      D.h = [];
      o.forEach((c, i) => {
        D.h[c] = Math.max(D.y0 + 4 * FH, floorY(D.H * lv[rank[Math.floor((i * 9) / (nx * nz))]]));
      });
      D.mast = r.i(0, 2);
      const m = D.h
          .map((h, i) => [
            D.cx + (((i % nx) + 0.5) / nx - 0.5) * D.w,
            D.cz + ((Math.floor(i / nx) + 0.5) / nz - 0.5) * D.d,
            D.w / nx,
            D.d / nz,
            0,
            h + 2,
          ])
          .sort((a, c) => c[5] - a[5]),
        mn = Math.min(...D.h);
      D.far = [
        [D.cx, D.cz, D.w, D.d, 0, mn],
        [m[0][0], m[0][1], m[0][2], m[0][3], mn, m[0][5]],
        [m[2][0], m[2][1], m[2][2], m[2][3], mn, m[2][5]],
      ];
      return D;
    },
    (mb, lod, D, r) => {
      const { C, nx, nz, y0 } = D,
        w = D.w / nx,
        d = D.d / nz,
        bay = w / Math.max(3, Math.round(w / 2.9)),
        hAt = (i, j) => (i < 0 || j < 0 || i >= nx || j >= nz ? y0 : D.h[j * nx + i]),
        ph = lod > 1 ? 0 : 1.6;
      ground(mb, lod, D, r, rectP(D.w, D.d, D.cx, D.cz));
      for (let j = 0; j < nz; j++)
        for (let i = 0; i < nx; i++) {
          const h = hAt(i, j),
            x0 = D.cx - D.w / 2 + i * w,
            x1 = x0 + w,
            z0 = D.cz - D.d / 2 + j * d,
            z1 = z0 + d,
            S = [
              [x0, z1, x1, z1, hAt(i, j + 1)],
              [x1, z1, x1, z0, hAt(i + 1, j)],
              [x1, z0, x0, z0, hAt(i, j - 1)],
              [x0, z0, x0, z1, hAt(i - 1, j)],
            ],
            open = S.map((s) => s[4] < h - 0.01),
            t = 0.45,
            s = new Rng(r.uint());
          S.forEach(([a, c, e, f, n], k) => {
            if (!open[k]) return;
            const L = Math.hypot(e - a, f - c);
            mb.facade(a, c, e, f, n, h, D.mat, bay, FH, C.wall, 0);
            onWall(mb, a, c, e, f, () => {
              if (lod < 2) {
                const p = k % 2 && open[(k + 3) % 4] ? t : 0,
                  q = k % 2 && open[(k + 1) % 4] ? t : 0,
                  y1 = h + ph;
                mb.use(C.trim, M.METAL_PANEL).box(0, h, 0, L, y1, 0, 'Z');
                mb.box(p, h, -t, L - q, y1, -t, 'z');
                mb.box(p, y1, -t, L - q, y1, 0, 'Y');
              }
              if (lod) return;
              mb.use(C.trim, M.METAL_PANEL);
              const y = Math.max(n, y0);
              for (const x of [0.35, L - 0.35]) mb.box(x - 0.35, y, 0, x + 0.35, h + ph, 0.45, 'xXZY');
              for (const u of [1, 2]) mb.box((L * u) / 3 - 0.15, y, 0, (L * u) / 3 + 0.15, h - 0.4, 0.3, 'xXZY');
              mb.box(0.7, h - 0.4, 0, L - 0.7, h + 0.4, 0.38, 'yYZ');
            });
          });
          mb.use(C.roof, M.ROOF_FLAT).box(x0, h, z0, x1, h, z1, 'Y');
          const top = h >= D.H - 0.1;
          roofClutter(
            mb,
            x0,
            z0,
            x1,
            z1,
            h,
            s,
            {
              density: 0.4,
              big: true,
              house: top,
              max: 3,
              hex: 0xe9ecec,
              avoid:
                top && D.mast
                  ? [{ x0: (x0 + x1) / 2 - 2, x1: (x0 + x1) / 2 + 2, z0: (z0 + z1) / 2 - 2, z1: (z0 + z1) / 2 + 2 }]
                  : [],
            },
            lod,
          );
        }
      const T = D.h
        .map((h, i) => [h, i])
        .filter((q) => q[0] >= D.H - 0.1)
        .slice(0, D.mast);
      T.forEach(([h, i], k) =>
        spire(
          mb,
          lod,
          D.cx - D.w / 2 + ((i % nx) + 0.5) * w,
          D.cz - D.d / 2 + (Math.floor(i / nx) + 0.5) * d,
          h,
          D.H * (k ? 0.15 : 0.19),
          { r: 1, stripes: true },
        ),
      );
    },
  ),
  // Drum with white floor rings, a slimmer drum on top, sometimes a smaller twin.
  tower(
    'drum',
    '圆筒塔',
    { w: [34, 95], d: [34, 80], floors: [20, 48], int: [0.1, 1], fac: FAR.RIBBON },
    (b, r) => {
      const D = design(b, r, { style: r.pick(['white', 'glass', 'white']), asp: [0.98, 1.4], max: [56, 48] });
      D.R = Math.min(D.w, D.d) / 2;
      D.two = D.w > D.R * 2 * 1.18;
      D.sd = r.sign();
      D.kt = r.f(0.62, 0.84);
      D.ft = r.i(2, 6);
      D.mat = r.pick([M.WIN_RIBBON, M.WIN_RIBBON, M.CURTAIN_GRID, M.CURTAIN_FINS]);
      D.ln = r.i(3, 6);
      D.low = r.f(0.5, 0.85);
      D.ring = r.chance(0.6);
      D.heli = r.chance(0.6);
      D.x = D.two ? D.cx - D.sd * (D.w / 2 - D.R) : D.cx;
      D.R2 = D.two ? clamp((D.w - D.R * 2) * r.f(0.7, 0.84), 6, D.R * 0.85) : 0;
      D.x2 = D.cx + D.sd * (D.w / 2 - D.R2);
      D.ex = D.x;
      D.H2 = floorY(D.H * D.low);
      D.H1 = D.H - D.ft * FH;
      D.far = [
        [D.x, D.cz, D.R * 1.78, D.R * 1.78, 0, D.H1 + 1],
        [D.x, D.cz, D.R * 1.78 * D.kt, D.R * 1.78 * D.kt, D.H1 + 1, D.H + 5],
        ...(D.two ? [[D.x2, D.cz, D.R2 * 1.78, D.R2 * 1.78, 0, D.H2 + 2]] : []),
      ];
      return D;
    },
    (mb, lod, D, r) => {
      const { C, H, y0 } = D,
        circ = (R, x, n) => xf(ellipseP(2, 2, 2, n), R, R, 0, x, D.cz),
        n = [36, 14, 8][lod],
        A = circ(D.R, D.x, n),
        T = circ(D.R * D.kt, D.x, n),
        tr = mixHex(C.trim, 0xf8f6f0, 0.5);
      ground(mb, lod, D, r, A);
      const o = { mat: D.mat, hex: C.wall, trim: tr, belts: D.belts || [], lines: D.ln, lineOut: 0.45 };
      shaft(mb, lod, () => A, y0, D.H1, o, r);
      if (lod > 1) cap(mb.use(C.roof, M.ROOF_FLAT), A, D.H1);
      else {
        crown(mb, lod, A, D.H1, D.H1 + 1.6, { mat: M.METAL_PANEL, hex: tr, trim: tr, roof: C.roof, clutter: false }, r);
      }
      shaft(mb, lod, () => T, D.H1, H, { ...o, mat: M.CURTAIN_GRID, lines: 2 }, r);
      crown(
        mb,
        lod,
        T,
        H,
        H + 4.4,
        { mat: M.LOUVER, bay: 4, hex: tr, trim: tr, heli: D.heli, roof: C.roof, glow: 0xe6f2ff },
        r,
      );
      if (lod < 2 && D.ring) {
        const O = circ(D.R * 0.99, D.x, n),
          I = circ(D.R * 0.99 - 1.2, D.x, n),
          y = H + 1;
        mb.use(tr, M.METAL_PANEL);
        loft(
          mb,
          [
            { P: O, y },
            { P: O, y: y + 1.3 },
          ],
          { mat: M.METAL_PANEL, hex: tr },
        );
        loft(
          mb,
          [
            { P: I, y },
            { P: I, y: y + 1.3 },
          ],
          { mat: M.METAL_PANEL, hex: tr, flip: true },
        );
        ring(mb, O, I, y + 1.3);
        ring(mb, O, I, y, false);
        walk(circ(D.R * 0.99 - 0.6, D.x, n), 8, (x, z, yaw) =>
          place(mb, x, 0, z, yaw, () => mb.cbox(0, D.H1, 0, 0.6, y - D.H1, 0.8, 'xXzZ')),
        );
      }
      if (D.two) {
        const B = circ(D.R2, D.x2, lod > 1 ? 8 : n),
          yb = D.pod ? y0 : lod > 1 ? -D.b.drop : 0;
        if (!D.pod)
          loft(
            mb,
            [
              { P: B, y: yb },
              { P: B, y: y0 },
            ],
            { mat: M.CURTAIN_GRID, bay: 3, fh: lod > 1 ? y0 - yb : FH, hex: C.stone },
          );
        shaft(mb, lod, () => B, y0, D.H2, o, r);
        crown(
          mb,
          lod,
          B,
          D.H2,
          D.H2 + 2.4,
          {
            mat: M.METAL_PANEL,
            hex: tr,
            trim: tr,
            roof: C.roof,
            avoid: [{ x0: D.x - D.R - 0.6, x1: D.x + D.R + 0.6, z0: D.cz - D.R, z1: D.cz + D.R }],
          },
          r,
        );
      }
    },
  ),
];

const mixP = (A, B, t) =>
  A.map((p, i) => {
    const q = B[i];
    return { x: lerp(p.x, q.x, t), z: lerp(p.z, q.z, t), a: p.a, b: p.b };
  });
/** Metal clad pyramid on a plan. */
function pyramid(mb, lod, P, y0, y1, C, hex = mixHex(C.trim, C.glass, 0.35)) {
  const B = bounds(P),
    cx = (B.x0 + B.x1) / 2,
    cz = (B.z0 + B.z1) / 2;
  mb.use(hex, M.ROOF_METAL);
  P.forEach((p, i) => {
    const q = P[(i + 1) % P.length];
    mb.tri([p.x, y0, p.z], [q.x, y0, q.z], [cx, y1, cz]);
  });
}
/** Slanting flat roof on a plan with four corners. */
function slab(mb, P, f, hex, mat) {
  mb.use(hex, mat);
  mb.quad(...P.map((p) => [p.x, f(p.x, p.z), p.z]));
}
/** Metal rim along a slanting roof edge, standing in front of walls and roof. */
function edge(mb, P, f, hex, lod) {
  const A = insetP(P, -0.3),
    I = insetP(P, 1),
    Y = (d) => (x, z) => f(clamp(x, bounds(P).x0, bounds(P).x1), clamp(z, bounds(P).z0, bounds(P).z1)) + d;
  loft(
    mb,
    [
      { P: A, y: Y(-0.9) },
      { P: A, y: Y(0.5) },
    ],
    { mat: M.METAL_PANEL, hex },
  );
  mb.use(hex, M.METAL_PANEL);
  ring(mb, A, I, Y(0.5));
  if (lod) return;
  ring(mb, A, P, Y(-0.9), false);
  loft(
    mb,
    [
      { P: I, y: Y(-0.2) },
      { P: I, y: Y(0.5) },
    ],
    { mat: M.METAL_PANEL, hex, flip: true },
  );
}
/** Glass core between two slabs: front and back walls, roof. */
function onGap(mb, x0, x1, z0, z1, y0, y1, lod, C) {
  mb.facade(x0, z1, x1, z1, y0, y1, M.CURTAIN_BLUE, 2.4, FH, mixHex(C.glass, 0x5e8fc2, 0.4));
  mb.facade(x1, z0, x0, z0, y0, y1, M.CURTAIN_BLUE, 2.4, FH);
  mb.use(C.roof, M.ROOF_FLAT).box(x0, y1, z0, x1, y1, z1, 'Y');
}
archetypes.forEach(fitFar); // far boxes follow the mesh of lod 2
