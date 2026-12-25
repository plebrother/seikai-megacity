// Larger neighbourhood parks (more than about 3200 m2): a ring way a few metres inside the outline, ways from the gates to it, lawns with groups of trees, and in the
// middle of the city a pattern of lawn panels, groves on paving, water basins and flower beds around the square. Used by layout() of parks-pocket.js; pure numbers.
import { signedArea, resample, polyLen, lotCorners } from '../../core/geo.js';
import { insetParts, subtract, intersect } from '../../core/polybool.js';
import { bridge, earTin } from '../../core/ground.js';
import { hash01 } from '../../core/rng.js';
const TAU = Math.PI * 2,
  W = 1.15;
/** Corner cutting: rounds a closed line and stays inside of its convex corners. */
const round = (p) =>
  p.flatMap((q, i) => {
    const r = p[(i + 1) % p.length];
    return [
      [q[0] * 0.75 + r[0] * 0.25, q[1] * 0.75 + r[1] * 0.25],
      [q[0] * 0.25 + r[0] * 0.75, q[1] * 0.25 + r[1] * 0.75],
    ];
  });
/** Drops points that lie less than e beside the line between their neighbours, small steps first. */
function smooth(p, e) {
  p = p.slice();
  for (let g = 0; g < 200 && p.length > 4; g++) {
    let b = null;
    for (let i = 0; i < p.length; i++) {
      const a = p[(i + p.length - 1) % p.length],
        q = p[i],
        c = p[(i + 1) % p.length],
        l = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1e-6,
        h = Math.abs((c[0] - a[0]) * (q[1] - a[1]) - (c[1] - a[1]) * (q[0] - a[0])) / l;
      if (h < e && (!b || h < b[0])) b = [h, i];
    }
    if (!b) break;
    p.splice(b[1], 1);
  }
  return p;
}
/** Closed centre line of the ring way, or null when the park is too narrow for one. Outlines with long sides and inner corners are rounded only near the corners. */
function ringLine(R, d, edgeDist) {
  return (
    ringTry(R, d, edgeDist, 0) ||
    ringTry(R, d, edgeDist, 9.5) ||
    ringTry(R, d + 1.2, edgeDist, 12) ||
    ringTry(R, d + 3, edgeDist, 14)
  );
}
function ringTry(R, d, edgeDist, near) {
  let p = insetParts(
    R.map((q) => [q[0], q[1]]),
    d,
    260,
  ).sort((a, b) => Math.abs(signedArea(b.poly || b)) - Math.abs(signedArea(a.poly || a)))[0];
  p = p?.poly || p;
  if (!p || p.length < 3) return null;
  if (near)
    p = smooth(p, 0.7).flatMap((a, i, q) => {
      const b = q[(i + 1) % q.length],
        l = Math.hypot(b[0] - a[0], b[1] - a[1]),
        at = (t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
      return l > near * 2 ? [a, at(near / l), at(1 - near / l)] : [a];
    });
  for (let k = 0; k < 3; k++) p = round(p);
  const L = polyLen([...p, p[0]]),
    n = Math.max(10, Math.round(L / 3.4));
  p = resample([...p, p[0]], L / n).slice(0, n);
  if (signedArea(p) < 0) p.reverse();
  return p.every((q, i) => {
    const r = p[(i + 1) % n],
      s = p[(i + 2) % n],
      u = [r[0] - q[0], r[1] - q[1]],
      v = [s[0] - r[0], s[1] - r[1]],
      turn = Math.abs(Math.atan2(u[0] * v[1] - u[1] * v[0], u[0] * v[0] + u[1] * v[1]));
    return edgeDist(r[0], r[1]) > (near ? Math.max(2.6, d - 3.4) : d - 1.6) && turn < 1.1;
  })
    ? p
    : null;
}
/** Do two convex outlines overlap by more than e metres? */
export function overlap(p, q, e = 0.02) {
  for (const [a, b] of [
    [p, q],
    [q, p],
  ])
    for (let i = 0; i < a.length; i++) {
      const u = a[i],
        v = a[(i + 1) % a.length],
        l = Math.hypot(v[0] - u[0], v[1] - u[1]);
      if (l < 1e-6) continue;
      const nx = (v[1] - u[1]) / l,
        nz = -(v[0] - u[0]) / l;
      let a1 = -1e9,
        a0 = 1e9,
        b0 = 1e9,
        b1 = -1e9;
      for (const w of a) {
        const d = w[0] * nx + w[1] * nz;
        a0 = Math.min(a0, d);
        a1 = Math.max(a1, d);
      }
      for (const w of b) {
        const d = w[0] * nx + w[1] * nz;
        b0 = Math.min(b0, d);
        b1 = Math.max(b1, d);
      }
      if (Math.min(a1, b1) - Math.max(a0, b0) < e) return false;
    }
  return true;
}
/** A piece of way lies one step above those it crosses; no more than three deep. */
export function path(o, q) {
  const lv = o.floor.reduce((m, f) => (f[0] === 'path' && overlap(f[1], q) ? Math.max(m, f[2] + 1) : m), 0);
  if (lv < 3) o.floor.push(['path', q, lv]);
}
/** o: the layout under construction. K: { R outline, A area, C middle [x, z, distance], S sides, rng, city, grass, used, free, inside, edgeDist, open(gate, place) free line of a way, add, square } square: radius of the square in the middle, 0 = none. */
export function grand(o, K) {
  const { R, A, C, S, rng, used, inside, edgeDist } = K,
    d = Math.min(6.6, C[2] * 0.42);
  let ring = ringLine(R, d, edgeDist),
    quads = null;
  const mid = (q) => [(q[0][0] + q[2][0]) / 2, (q[0][1] + q[2][1]) / 2],
    road = (a, b) => {
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]),
        n = Math.max(1, Math.ceil(l / 2));
      for (let i = 0; i <= n; i++) used.push([a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n, 1.35]);
    };
  if (ring) {
    const n = ring.length,
      at = (k) =>
        ring.map((q, i) => {
          const a = ring[(i + n - 1) % n],
            b = ring[(i + 1) % n],
            x = b[0] - a[0],
            z = b[1] - a[1],
            l = Math.hypot(x, z) || 1;
          return [q[0] + (z / l) * k, q[1] - (x / l) * k];
        }),
      out = at(W),
      inn = at(-W);
    quads = ring.map((_, i) => {
      const j = (i + 1) % n;
      return [out[i], out[j], inn[j], inn[i]];
    });
    const M = quads.map(mid);
    if (
      quads.some(
        (q, i) =>
          q.some((a, k) => {
            const b = q[(k + 1) % 4],
              c = q[(k + 2) % 4];
            return ((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) * Math.sign(signedArea(q)) < 0.05;
          }) || quads.some((p, j) => j > i && Math.hypot(M[i][0] - M[j][0], M[i][1] - M[j][1]) < 7 && overlap(p, q)),
      )
    )
      ring = null;
  }
  if (ring) {
    const n = ring.length;
    for (let i = 0; i < n; i++) {
      o.floor.push(['ring', quads[i]]);
      road(ring[i], ring[(i + 1) % n]);
    }
    o.ring = ring;
    for (const g of o.gates) {
      let b = null;
      for (const q of ring) {
        if (!K.open(g, q)) continue;
        const u = q[0] - g[0],
          v = q[1] - g[1],
          l = Math.hypot(u, v),
          side = Math.abs(-u * g[3] + v * g[2]);
        if (!b || l + side < b[0]) b = [l + side, q];
      }
      if (!b) continue;
      const [, q] = b,
        l = Math.hypot(q[0] - g[0], q[1] - g[1]);
      if (l > 2.5 && !K.square) strip(o, [g[0] + g[2] * 0.9, g[1] + g[3] * 0.9], q, W);
      road(g, q);
    }
    for (let i = 3; i < n - 1; i += 5) {
      const q = ring[i],
        a = ring[i - 1],
        b = ring[i + 1],
        l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1,
        nx = (b[1] - a[1]) / l,
        nz = -(b[0] - a[0]) / l,
        x = q[0] + nx * (W + 0.62),
        z = q[1] + nz * (W + 0.62);
      if (
        inside(x, z) &&
        edgeDist(x, z) > 1.5 &&
        used.every((e) => Math.hypot(e[0] - x, e[1] - z) > (e[2] === 1.35 ? 1.65 : e[2] + 0.9))
      ) {
        o.things.push(['bench', x, z, Math.atan2(-nx, -nz), 1]);
        used.push([x, z, 0.95]);
      }
      if (i % 10 === 3) {
        const u = q[0] - nx * (W + 0.45),
          v = q[1] - nz * (W + 0.45);
        if (
          used.every((e) =>
            e[2] === 1.35 ? Math.hypot(e[0] - u, e[1] - v) > 1.4 : Math.hypot(e[0] - u, e[1] - v) > e[2] + 0.3,
          )
        ) {
          o.things.push([K.city ? 'lamp_slim' : 'lamp_globe', u, v, 0, 1]);
          used.push([u, v, 0.35]);
        }
      }
    }
  }
  if (K.square) for (const g of o.gates) if (K.open(g, C)) road(g, [C[0], C[1]]);
  const far = ring ? d + W + 1.2 : 3.2,
    clear = (x, z, r) =>
      (!K.square || Math.hypot(x - C[0], z - C[1]) > K.square + r) &&
      used.every((q) => Math.hypot(q[0] - x, q[1] - z) > q[2] + r);
  if (K.city) {
    // panels in rows along the longest side
    const e = S.slice().sort((p, q) => q.l - p.l)[0],
      yaw = Math.atan2(-e.dz, e.dx),
      c = Math.cos(yaw),
      s = Math.sin(yaw),
      P = (u, v) => [C[0] + u * c + v * s, C[1] - u * s + v * c],
      w = 15,
      h = 10.5,
      gu = w + 3.4,
      gv = h + 3.2,
      n = Math.ceil(Math.sqrt(A) / 9),
      base = Math.floor(rng.f(0, 4));
    let count = 0,
      pools = 0;
    for (let j = -n; j <= n; j++)
      for (let i = -n; i <= n; i++) {
        const [x, z] = P((i + 0.5) * gu, (j + 0.5) * gv),
          q = lotCorners(x, z, yaw, w, h);
        if (!inside(x, z) || !q.every((p) => inside(p[0], p[1]) && edgeDist(p[0], p[1]) > far)) continue;
        let ok = true;
        for (let u = -w / 2; u <= w / 2 && ok; u += w / 6)
          for (let v = -h / 2; v <= h / 2 && ok; v += h / 4) {
            const p = [x + u * c + v * s, z - u * s + v * c];
            ok = clear(p[0], p[1], 0.55);
          }
        if (!ok) continue;
        if ((((i * 2 + j + base) % 5) + 5) % 5 === 0) continue; // left open for kiosks, tables and play
        const L = (u, v) => [x + u * c + v * s, z - u * s + v * c],
          m3 = (v) => ((v % 3) + 3) % 3,
          kind =
            pools < 2 && (((i + j + base) % 4) + 4) % 4 === 0
              ? 'basin'
              : m3(j + base) === 0
                ? 'grove'
                : m3(i + j * 2 + base) === 0
                  ? 'beds'
                  : 'lawn';
        count++;
        if (kind === 'basin') {
          pools++;
          o.floor.push(['basin', lotCorners(x, z, yaw, w - 1, h - 4), yaw, x, z, w - 1, h - 4]);
          for (const u of [-4.6, 0, 4.6])
            for (const v of [-1, 1]) {
              const p = L(u, v * (h / 2 - 0.75));
              o.things.push(['bench', p[0], p[1], yaw + (v > 0 ? Math.PI : 0), 1]);
            }
        } else if (kind === 'grove') {
          o.floor.push(['deck', lotCorners(x, z, yaw, w, h)]);
          const sp = rng.pick(['tree_zelkova', 'tree_ginkgo', 'tree_round_s', 'tree_sakura']);
          for (const u of [-5.2, 0, 5.2])
            for (const v of [-2.9, 2.9]) {
              const p = L(u, v);
              o.trees.push([sp, p[0], p[1], 0.78 + 0.12 * hash01(p[0] * 7, p[1] * 7)]);
            }
          for (const u of [-2.6, 2.6]) {
            const p = L(u, 0);
            o.things.push(['bench_stone', p[0], p[1], yaw, 1]);
          }
        } else {
          o.floor.push(['lawn', lotCorners(x, z, yaw, w, h)]);
          const a = w / 2 - 0.35,
            b = h / 2 - 0.35;
          o.lines.push([
            'low',
            [
              [-1.6, b],
              [-a, b],
              [-a, -b],
              [a, -b],
              [a, b],
              [1.6, b],
            ].map(([u, v]) => L(u, v)),
            true,
          ]);
          if (kind === 'beds') {
            for (const u of [-4.7, -1.6, 1.6, 4.7])
              for (const v of [-2.6, 0.2]) {
                const p = L(u, v);
                o.things.push(['flowerbed', p[0], p[1], yaw, 1]);
              }
          } else
            for (const [u, v] of [
              [-4.4, -1.2],
              [4.2, 0.9],
            ]) {
              const p = L(u, v);
              o.trees.push([hash01(p[0] * 3, p[1] * 3) < 0.4 ? 'tree_sakura' : 'tree_zelkova', p[0], p[1], 0.85]);
            }
        }
        for (let u = -w / 2 + 1.5; u < w / 2; u += 3)
          for (let v = -h / 2 + 1.5; v < h / 2; v += 2.5) {
            const p = L(u, v);
            used.push([p[0], p[1], 2]);
          }
      }
    if (count) return;
  }
  // lawns: the largest free circles one after the other, each with trees that leave the sunny side open
  let x0 = 1e9,
    z0 = 1e9,
    x1 = -1e9,
    z1 = -1e9;
  for (const q of R) {
    x0 = Math.min(x0, q[0]);
    x1 = Math.max(x1, q[0]);
    z0 = Math.min(z0, q[1]);
    z1 = Math.max(z1, q[1]);
  }
  for (let k = 0, n = Math.min(Math.max(14, Math.floor(A / 1100)), Math.floor(A / 650), 34); k < n; k++) {
    let b = null;
    for (let t = 0; t < 70; t++) {
      const x = rng.f(x0, x1),
        z = rng.f(z0, z1);
      if (!inside(x, z)) continue;
      let r = edgeDist(x, z) - far;
      if (K.square) r = Math.min(r, Math.hypot(x - C[0], z - C[1]) - K.square - 0.6);
      for (const q of used) {
        r = Math.min(r, Math.hypot(q[0] - x, q[1] - z) - q[2] - 0.5);
        if (b && r <= b[0]) break;
      }
      if (!b || r > b[0]) b = [r, x, z];
    }
    if (!b || b[0] < 4.2) break;
    const r = Math.min(b[0], A > 9000 ? 16 : 12.5),
      [, x, z] = b,
      sq = rng.f(0.86, 1),
      ph = rng.f(0, TAU);
    if (!K.grass)
      o.floor.push([
        'lawn',
        Array.from({ length: 16 }, (_, i) => {
          const a = (i / 16) * TAU,
            u = Math.cos(a) * r,
            v = Math.sin(a) * r * sq;
          return [x + u * Math.cos(ph) + v * Math.sin(ph), z - u * Math.sin(ph) + v * Math.cos(ph)];
        }),
      ]);
    const m = r > 9 ? 4 : r > 6 ? 3 : 2,
      sp = rng.pick(['tree_sakura', 'tree_zelkova', 'tree_ginkgo', 'tree_camphor', 'tree_round_s']),
      a0 = rng.f(0, TAU);
    for (let i = 0; i < m; i++) {
      const a = a0 + i * (r > 9 ? 0.95 : 1.25),
        q = r * 0.62;
      o.trees.push([
        i === 1 ? 'tree_round_s' : sp,
        x + Math.cos(a) * q,
        z + Math.sin(a) * q * sq * 0.95,
        0.74 + 0.26 * hash01(x * 3 + i, z * 3),
      ]);
    }
    if (r > 7 && k % 2)
      o.things.push(['park_table', x + Math.cos(a0 + 3.9) * r * 0.45, z + Math.sin(a0 + 3.9) * r * 0.45, a0, 1]);
    if (r > 5.5)
      for (let i = 0; i < 3; i++)
        o.trees.push([
          i ? 'bush_a' : 'bush_b',
          x + Math.cos(a0 + 4.6 + i * 0.35) * r * 0.8,
          z + Math.sin(a0 + 4.6 + i * 0.35) * r * 0.78 * sq,
          0.8,
        ]);
    used.push([x, z, r]);
  }
}
/** Straight piece of way as a quad. */
function strip(o, a, b, w) {
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1,
    x = ((b[1] - a[1]) / l) * w,
    z = (-(b[0] - a[0]) / l) * w;
  path(o, [
    [a[0] + x, a[1] + z],
    [b[0] + x, b[1] + z],
    [b[0] - x, b[1] - z],
    [a[0] - x, a[1] - z],
  ]);
}
const PLAY = {
    park_swing: 2.9,
    park_slide: 2.6,
    park_sandpit: 2.6,
    park_spring: 1.5,
    park_seesaw: 2,
    park_dome: 2.8,
    park_bars: 2.4,
    park_tires: 2.4,
    park_combo: 4.6,
    park_octopus: 5.6,
    park_foodtruck: 3,
    park_umbrella: 1.7,
    park_wc: 3.2,
  },
  disc = (x, z, r, n) =>
    Array.from({ length: n }, (_, i) => [x + Math.cos((i / n) * TAU) * r, z + Math.sin((i / n) * TAU) * r]);
/** Grass over the whole park except ways, squares, courts, buildings and the sand under the play things: [{ P points, T triangles }]. Written to o.turf (seen from near) and o.turf2 (from far, without the small gaps); the single lawns go into it. */
export function turf(o, R, C, lots) {
  const base = insetParts(
    R.map((q) => [q[0], q[1]]),
    0.95,
    60,
  ).map((q) => q.poly || q);
  if (!base.length) return;
  const wide = [],
    fine = [];
  for (const f of o.floor) {
    if (f[0] === 'lawn') continue;
    (f[0] === 'path' ? fine : wide).push(
      f[0] === 'mound'
        ? disc(f[1][0], f[1][1], f[2] + 0.05, 18)
        : grow(f[1], f[0] === 'ring' || f[0] === 'path' ? 0.12 : 0.3),
    );
  }
  for (const l of lots) wide.push(lotCorners(l[0], l[1], l[2], l[3] + 1, l[4] + 1));
  if (o.kind === 'field') wide.push(disc(C[0], C[1], C[2] * 0.82, 20));
  for (const [id, x, z] of o.things) if (PLAY[id]) fine.push(disc(x, z, PLAY[id], 9));
  for (const g of o.gates) wide.push(disc(g[0], g[1], 2.6, 10));
  // a piece whose triangles do not cover it exactly (holes that touch) is cut in two and tried again
  const cut = (L, a, h, B = base, deep = 0) => {
    const out = [];
    let Q;
    try {
      Q = subtract(B, L, { minArea: a, minHole: h });
    } catch {
      return out;
    }
    for (const q of Q) {
      const P = bridge(
          q.poly.map((v) => [v[0], v[1], 0]),
          (q.holes || []).map((w) => (signedArea(w) > 0 ? w.slice().reverse() : w).map((v) => [v[0], v[1], 0])),
        ).map((v) => [v[0], v[1]]),
        T = earTin(P);
      let s = 0;
      for (let i = 0; i < T.length; i += 3) s += Math.abs(signedArea([P[T[i]], P[T[i + 1]], P[T[i + 2]]]));
      const want = signedArea(q.poly) - (q.holes || []).reduce((u, w) => u + Math.abs(signedArea(w)), 0);
      if (Math.abs(s - want) < 0.04 + want * 2e-4) {
        out.push({ P, T });
        continue;
      }
      if (deep > 3) continue;
      let x0 = 1e9,
        x1 = -1e9,
        z0 = 1e9,
        z1 = -1e9;
      for (const v of q.poly) {
        x0 = Math.min(x0, v[0]);
        x1 = Math.max(x1, v[0]);
        z0 = Math.min(z0, v[1]);
        z1 = Math.max(z1, v[1]);
      }
      const wide2 = x1 - x0 > z1 - z0,
        m = wide2 ? x0 + (x1 - x0) * 0.4771 : z0 + (z1 - z0) * 0.4771,
        e = 1;
      for (const b of wide2
        ? [
            [x0 - e, z0 - e, m, z1 + e],
            [m, z0 - e, x1 + e, z1 + e],
          ]
        : [
            [x0 - e, z0 - e, x1 + e, m],
            [x0 - e, m, x1 + e, z1 + e],
          ]) {
        const box = [
          [b[0], b[1]],
          [b[2], b[1]],
          [b[2], b[3]],
          [b[0], b[3]],
        ];
        let half;
        try {
          half = intersect([q.poly], [box], { minArea: a / 3 }).map((w) => w.poly);
        } catch {
          continue;
        }
        out.push(...cut(L, a / 3, h, half, deep + 1));
      }
    }
    return out;
  };
  o.turf = cut([...wide, ...fine], 9, 1);
  o.turf2 = cut(wide, 60, 12);
  if (o.turf.length) o.floor = o.floor.filter((f) => f[0] !== 'lawn');
}
/** Convex polygon made larger by e on every side. */
function grow(q, e) {
  const p = signedArea(q) < 0 ? q.slice().reverse() : q,
    n = p.length,
    N = p.map((a, i) => {
      const b = p[(i + 1) % n],
        l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      return [(b[1] - a[1]) / l, -(b[0] - a[0]) / l];
    });
  return p.map((a, i) => {
    const u = N[(i + n - 1) % n],
      v = N[i],
      k = e / Math.max(0.35, 1 + u[0] * v[0] + u[1] * v[1]);
    return [a[0] + (u[0] + v[0]) * k, a[1] + (u[1] + v[1]) * k];
  });
}
