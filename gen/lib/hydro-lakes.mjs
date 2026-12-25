// Standing water: the reservoir (found by flooding the relief), ponds, oxbows, castle moats. Outlines are polygons in metres, positive signed area.
import { HM, WORLD } from '../../core/constants.js';
import { Noise, clamp, lerp, smooth } from '../../core/noise.js';
import { Rng, hashStr } from '../../core/rng.js';
import { bbox, inPoly, closestOnLine, orient, area } from '../../core/geo.js';
import { intersect } from '../../core/polybool.js';
import { at } from './hydro-carve.mjs';
import { easeSlopes, TAN_MAX } from './relief-ease.mjs';
const n = HM.n,
  H = WORLD.half,
  RES = HM.res,
  X = (k) => (k % n) * RES - H,
  Z = (k) => ((k / n) | 0) * RES - H,
  r2 = (p) => p.map((q) => [+q[0].toFixed(2), +q[1].toFixed(2)]);
const cells = (b, m, f) => {
  for (
    let j = Math.max(0, Math.ceil((b.z0 - m + H) / RES));
    j <= Math.min(n - 1, Math.floor((b.z1 + m + H) / RES));
    j++
  )
    for (
      let i = Math.max(0, Math.ceil((b.x0 - m + H) / RES));
      i <= Math.min(n - 1, Math.floor((b.x1 + m + H) / RES));
      i++
    )
      f(j * n + i, i * RES - H, j * RES - H);
};
/** Douglas, Peucker on a closed ring. */
export function thin(p, tol) {
  const m = p.length,
    keep = new Uint8Array(m);
  let far = 0,
    fd = 0;
  for (let i = 0; i < m; i++) {
    const d = Math.hypot(p[i][0] - p[0][0], p[i][1] - p[0][1]);
    if (d > fd) {
      fd = d;
      far = i;
    }
  }
  keep[0] = keep[far] = 1;
  const go = (a, b) => {
    if (b - a < 2) return;
    const A = p[a],
      B = p[b % m],
      dx = B[0] - A[0],
      dz = B[1] - A[1],
      l = Math.hypot(dx, dz) || 1;
    let w = 0,
      wd = tol;
    for (let i = a + 1; i < b; i++) {
      const d = Math.abs((p[i][0] - A[0]) * dz - (p[i][1] - A[1]) * dx) / l;
      if (d > wd) {
        wd = d;
        w = i;
      }
    }
    if (w) {
      keep[w] = 1;
      go(a, w);
      go(w, b);
    }
  };
  go(0, far);
  go(far, m);
  return p.filter((_, i) => keep[i]);
}
/** Outlines of the grid nodes in `set` at height y (marching squares). Returns closed rings. */
function contour(T, set, y) {
  const seg = new Map(),
    val = (k) => (set.has(k) ? Math.min(T[k], y - 0.02) : Math.max(T[k], y + 0.02)),
    id = (a, b) => Math.min(a, b) * 2 + (Math.abs(a - b) === 1 ? 0 : 1),
    done = new Set();
  const cut = (a, b) => {
    const u = val(a),
      v = val(b),
      t = (y - u) / (v - u);
    return [lerp(X(a), X(b), t), lerp(Z(a), Z(b), t)];
  };
  for (const k of set)
    for (const q of [k, k - 1, k - n, k - n - 1]) {
      if (done.has(q)) continue;
      done.add(q);
      const c = [q, q + 1, q + n + 1, q + n],
        w = c.map((v) => set.has(v));
      if (w.every((v) => v)) continue;
      // every cell side where the water ends (walking around the cell) is joined to the side where that run of water began; a saddle gives two pieces
      for (let i = 0; i < 4; i++)
        if (w[i] && !w[(i + 1) % 4]) {
          let j = i;
          while (w[(j + 3) % 4]) j = (j + 3) % 4;
          const a = c[i],
            b = c[(i + 1) % 4],
            e = c[(j + 3) % 4],
            f = c[j];
          seg.set(id(a, b), { to: id(e, f), p: cut(a, b) });
        }
    }
  const rings = [];
  for (const s0 of seg.values()) {
    if (s0.used) continue;
    const p = [];
    for (let s = s0; s && !s.used; s = seg.get(s.to)) {
      s.used = 1;
      p.push(s.p);
    }
    if (p.length > 3) rings.push(p);
  }
  return rings;
}

/** The reservoir behind the dam. Cuts the valley the dam is made for, floods it to the given level, closes gaps in the rim. */
export function reservoir(T, W, L, lk, river) {
  const D = lk.dam,
    c = Math.cos(D.yaw),
    s = Math.sin(D.yaw),
    loc = (x, z) => {
      const dx = x - D.x,
        dz = z - D.z;
      return [dx * c - dz * s, dx * s + dz * c];
    },
    y0 = lk.level,
    P = river.pts.filter((p) => p.lake);
  const line = P.map((p) => [p.x, p.z]),
    N = new Noise(hashStr(lk.id)); // valley floor from the head of the lake to the foot of the dam, wide in the middle; sides 1 : 1.7 below the water, steeper above
  cells(bbox(line), 760, (k, x, z) => {
    const q = closestOnLine(line, x, z);
    if (q.d > 760) return;
    const bed = lerp(P[q.i].bed, P[Math.min(P.length - 1, q.i + 1)].bed, q.t),
      t = (q.i + q.t) / (P.length - 1),
      flat =
        24 +
        300 *
          smooth(0.08, 0.42, t) *
          (1 - smooth(0.7, 0.92, t)) *
          clamp(0.75 + 1.3 * N.fbm(x / 520, z / 520, 3), 0.2, 1.3),
      shore = flat + (y0 - bed) / 0.58;
    T[k] = Math.min(T[k], bed + Math.max(0, q.d - flat) * 0.58 + Math.max(0, q.d - shore) * 0.12);
  });
  // where the relief is too low far from the valley, wooded ridges hold the water back: around the lake and on both sides of the dam
  const built = new Set(),
    bb = bbox(line),
    win = [bb.x0 - 1520, bb.z0 - 1520, bb.x1 + 1520, bb.z1 + 1520].map((v) =>
      clamp(Math.round((v + H) / RES), 1, n - 2),
    );
  cells(bb, 1500, (k, x, z) => {
    const [u, v] = loc(x, z),
      d = closestOnLine(line, x, z).d,
      o = N.fbm(x / 420, z / 420, 3);
    let y = v < 0 && d < 1500 ? y0 - 34 + (d - 820) * 0.16 + o * 46 : -1e9;
    y = Math.max(
      y,
      y0 +
        30 +
        o * 26 -
        Math.max(0, Math.abs(v - 60 + 190 * Math.max(0, N.fbm(x / 170 + 7, z / 170, 3) + 0.25)) - 90) * 0.4 -
        Math.max(0, 260 - Math.abs(u)) * 0.5 -
        Math.max(0, Math.abs(u) - 900) * 0.1,
    );
    y = Math.min(y, y0 + 14 + o * 16 + 58 * (1 - Math.min(1, 3.2 * Math.abs(N.fbm(x / 340 + 3, z / 340 - 5, 3)))));
    /* crests and hollows, not a table */ if (y > T[k]) {
      T[k] = y;
      built.add(k);
    }
  });
  easeSlopes(T, (k) => !built.has(k), TAN_MAX, y0 + 3, win); // the ridges meet the hills beside them as slopes, not as walls
  // valley walls that meet the crest: ground(x) of src/landmarks/dam.js, half a metre lower where the dam stands on it
  cells({ x0: D.x, x1: D.x, z0: D.z, z1: D.z }, 420, (k, x, z) => {
    const [u, v] = loc(x, z),
      a = Math.abs(u);
    if (v < -90 || v > 210 || a > 330) return;
    const w = Math.min(smooth(-90, -20, v), 1 - smooth(110, 210, v)) * (1 - smooth(240, 330, a)),
      g = Math.min(162, 99.4 + Math.max(0, a - 80) * 0.65 + Math.max(0, a - 172) * 0.8);
    T[k] = lerp(T[k], a > 190 ? Math.max(T[k], g) : g, w);
  });
  const wet = new Set(),
    Q = [],
    face = (k) => {
      const [u, v] = loc(X(k), Z(k));
      return v > -6 && v < 1500 && Math.abs(u) < 900;
    }, // the dam and everything below it
    far = (k) => closestOnLine(line, X(k), Z(k)).d > 1250;
  let raised = 0;
  for (const p of [[lk.seed[0], lk.seed[1]], ...line]) {
    const k = Math.round((p[1] + H) / RES) * n + Math.round((p[0] + H) / RES);
    if (T[k] < y0 && !face(k) && !wet.has(k)) {
      wet.add(k);
      Q.push(k);
    }
  }
  for (let h = 0; h < Q.length; h++)
    for (const q of [Q[h] - 1, Q[h] + 1, Q[h] - n, Q[h] + n]) {
      if (wet.has(q) || T[q] >= y0 || face(q)) continue;
      if (far(q)) {
        T[q] = y0 + 2;
        raised++;
        continue;
      }
      wet.add(q);
      Q.push(q);
    }
  const N8 = [-n - 1, -n, -n + 1, -1, 1, n - 1, n, n + 1],
    keep = new Set(); // arms narrower than three nodes dry up
  for (const k of wet)
    if (N8.every((d) => wet.has(k + d) || face(k + d))) for (const d of [0, ...N8]) if (wet.has(k + d)) keep.add(k + d);
  for (const k of wet) if (!keep.has(k)) T[k] = Math.max(T[k], y0 + 0.6);
  for (const k of keep) T[k] = Math.min(T[k], y0 - 0.6);
  for (const k of keep)
    for (let j = -4; j <= 4; j++)
      for (let i = -4; i <= 4; i++) {
        const q = k + j * n + i;
        if (!keep.has(q) && !face(q)) T[q] = Math.max(T[q], y0 + Math.max(1, Math.min(2.6, Math.hypot(i, j) * 0.7)));
      } // a rim of 40 m all around
  const all = new Set(keep);
  for (const k of keep) {
    const [, v0] = loc(X(k), Z(k));
    if (v0 < -40 || v0 > 0) continue;
    for (let j = 0; j <= 7; j++)
      for (let i = -4; i <= 4; i++) {
        const q = k + j * n + i;
        if (face(q) && loc(X(q), Z(q))[1] < 40 && Math.abs(loc(X(q), Z(q))[0]) < 160) all.add(q);
      }
  } // the outline runs on into the body of the dam and is cut at its upstream face
  const rings = contour(T, all, y0)
      .map((p) => thin(p, 2.2))
      .filter((p) => p.length > 3),
    outer = rings.reduce((a, q) => (area(q) > area(a) ? q : a)),
    pt = (u, v) => [D.x + u * c + v * s, D.z - u * s + v * c];
  const poly = intersect([outer], [[pt(-9000, -5.6), pt(9000, -5.6), pt(9000, -18000), pt(-9000, -18000)]]).sort(
      (a, q) => area(q.poly) - area(a.poly),
    )[0].poly,
    holes = rings.filter((q) => q !== outer && area(q) > 1500 && q.every((p) => inPoly(poly, p[0], p[1]))).map(orient);
  for (const k of keep) {
    W[k] = 3;
    L[k] = y0;
  }
  return {
    id: lk.id,
    zh: lk.zh,
    kind: lk.kind,
    level: y0,
    poly: r2(poly),
    ...(holes.length ? { holes: holes.map(r2) } : {}),
    dam: D,
    raised,
  };
}

/** Cuts a pond or moat into the ground: lo..hi = height of the bank above the water, slope = bank near the water, back = slope behind it. */
export function dig(
  T,
  W,
  L,
  poly,
  holes,
  level,
  { depth = 2, slope = 0.3, lo = 0.8, hi = 2.2, back = 0.3, reach = 40 } = {},
) {
  const rings = [poly, ...holes].map((p) => [...p, p[0]]);
  cells(bbox(poly), reach, (k, x, z) => {
    if (W[k] === 1 || W[k] === 2 || W[k] === 4) return;
    let d = 1e9;
    for (const r of rings) d = Math.min(d, closestOnLine(r, x, z).d);
    const inside = inPoly(poly, x, z) && !holes.some((h) => inPoly(h, x, z));
    if (!inside && d > reach) return;
    if (inside) {
      T[k] = level - Math.min(depth, Math.max(0.2, slope * 1.1) * d);
      W[k] = 3;
      L[k] = level;
    } else {
      const h = T[k] - level;
      T[k] =
        level +
        (d < 10
          ? Math.min(clamp(h, lo, hi), slope * d)
          : clamp(h, lo - Math.max(0, d - 24) * back, hi + (d - 10) * back));
    }
  });
}
/** Natural outline inside the box w x d of a plan pond. */
export function pondShape(l) {
  const rng = new Rng(hashStr(l.id)),
    c = Math.cos(l.yaw),
    s = Math.sin(l.yaw),
    f = [rng.f(0, 6.28), rng.f(0, 6.28), rng.f(0, 6.28)],
    p = [];
  for (let i = 0; i < 56; i++) {
    const a = (i / 56) * Math.PI * 2,
      r = 0.85 + 0.075 * Math.sin(2 * a + f[0]) + 0.06 * Math.sin(3 * a + f[1]) + 0.035 * Math.sin(5 * a + f[2]),
      u = Math.cos(a) * r * l.w * 0.5,
      v = Math.sin(a) * r * l.d * 0.5;
    p.push([l.cx + u * c + v * s, l.cz - u * s + v * c]);
  }
  return r2(orient(p));
}
/** Ring moved by d metres towards its inside, sharp corners kept. */
const mitre = (p, d) =>
  p.map((b, i) => {
    const a = p[(i + p.length - 1) % p.length],
      c = p[(i + 1) % p.length],
      l = Math.hypot(b[0] - a[0], b[1] - a[1]),
      m = Math.hypot(c[0] - b[0], c[1] - b[1]),
      n0 = [-(b[1] - a[1]) / l, (b[0] - a[0]) / l],
      n1 = [-(c[1] - b[1]) / m, (c[0] - b[0]) / m],
      q = 1 + n0[0] * n1[0] + n0[1] * n1[1];
    return [b[0] + ((n0[0] + n1[0]) * d) / q, b[1] + ((n0[1] + n1[1]) * d) / q];
  });
/** Moat around a castle: a ring with steps in its sides, so that the walls flank each other. Returns { poly, holes, causeways }. */
export function moatShape(l) {
  const { cx, cz, rx, rz, w } = l.ring,
    big = rx > 500,
    j = big ? 34 : 14,
    k = big ? 90 : 34;
  const q = [
    [-rx + k, -rz],
    [-rx * 0.32, -rz],
    [-rx * 0.32, -rz + j],
    [rx * 0.3, -rz + j],
    [rx * 0.3, -rz],
    [rx - k * 1.6, -rz],
    [rx, -rz + k * 1.6],
    [rx, -rz * 0.12],
    [rx - j, -rz * 0.12],
    [rx - j, rz * 0.5],
    [rx, rz * 0.5],
    [rx, rz - k],
    [rx - k, rz],
    [rx * 0.42, rz],
    [rx * 0.42, rz - j],
    [-rx * 0.4, rz - j],
    [-rx * 0.4, rz],
    [-rx + k * 1.2, rz],
    [-rx, rz - k * 1.2],
    [-rx, rz * 0.34],
    [-rx + j, rz * 0.34],
    [-rx + j, -rz * 0.42],
    [-rx, -rz * 0.42],
    [-rx, -rz + k],
  ].map(([a, b]) => [cx + a, cz + b]); // centre line, from the north-west corner clockwise on the map
  const c = orient(q),
    poly = mitre(c, -w / 2),
    hole = mitre(c, w / 2),
    side = big
      ? [
          [0, rz - j, 0],
          [rx - j, rz * 0.2, Math.PI / 2],
          [0, -rz + j, 0],
          [-rx + j, 0, Math.PI / 2],
        ]
      : [
          [0, rz - j, 0],
          [60, -rz + j, 0],
        ];
  return {
    poly: r2(orient(poly)),
    holes: [r2(orient(hole))],
    causeways: side.map(([a, b, yaw]) => ({ x: cx + a, z: cz + b, yaw, w: big ? 18 : 14, len: w + 8 })),
  };
}
/** Earth bridge: land across the moat, level with the lower of the two banks. */
export function causeway(T, W, L, m, level) {
  const c = Math.cos(m.yaw),
    s = Math.sin(m.yaw),
    h = (v) => at(T, m.x + v * s, m.z + v * c),
    y = clamp(Math.min(h(m.len / 2 + 8), h(-m.len / 2 - 8)), level + 1.6, level + 5);
  m.y = +y.toFixed(2);
  cells({ x0: m.x, x1: m.x, z0: m.z, z1: m.z }, m.len, (k, x, z) => {
    const u = Math.abs((x - m.x) * c - (z - m.z) * s),
      v = Math.abs((x - m.x) * s + (z - m.z) * c);
    if (v > m.len / 2 + 2 || u > m.w / 2 + 9) return;
    const t = y - Math.max(0, u - m.w / 2) * 0.8;
    if (t > T[k]) T[k] = t;
    if (T[k] > level) {
      W[k] = 0;
      L[k] = NaN;
    }
  });
}
/** Cut-off river loop: a crescent open towards the river. dir = angle from the river to the loop. */
export function crescent(x, z, dir, R, w, rng) {
  const a0 = rng.f(1.45, 1.85),
    out = [],
    inn = [],
    m = 22,
    f = rng.f(0, 6);
  for (let i = 0; i <= m; i++) {
    const t = i / m,
      a = dir + lerp(-a0, a0, t),
      e = Math.sin(Math.PI * clamp(t, 0.02, 0.98)) ** 0.55,
      h = (w / 2) * e,
      r = R * (1 + 0.07 * Math.sin(t * 7 + f));
    out.push([x + Math.cos(a) * (r + h), z + Math.sin(a) * (r + h)]);
    inn.push([x + Math.cos(a) * (r - h), z + Math.sin(a) * (r - h)]);
  }
  return r2(orient([...out, ...inn.reverse()]));
}
/** Sorted ground heights d metres outside an outline. */
export const landAround = (T, poly, d = 12) => {
  const v = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i],
      b = poly[(i + 1) % poly.length],
      l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    v.push(at(T, (a[0] + b[0]) / 2 + ((b[1] - a[1]) / l) * d, (a[1] + b[1]) / 2 - ((b[0] - a[0]) / l) * d));
  }
  return v.sort((p, q) => p - q);
};
