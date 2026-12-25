// Ground roads on slopes: retaining walls below and above the road, coping, drain holes, guard rails. Barriers of ground expressways.
import { ROADS as R } from '../../core/constants.js';
import { M } from '../../core/matids.js';
import { hash01, hashN } from '../../core/rng.js';
import {
  C,
  clamp,
  at,
  cut,
  sweep,
  bar,
  cap,
  local,
  frame,
  mirror,
  runs,
  styleHash,
  isFast,
  levelled,
  roadTest,
  WILD,
  grass,
} from './structures-util.js';
import { edgeWall, sideRanges, styleOf, embank, nodeRing, sideFrame } from './structures-viaduct.js';
import { overpass } from './structures-bridge.js';

const WALL = [
  [0xc4c1b4, M.TATAMI_STONE],
  [0xd0d5d6, M.WALL_STAIN],
  [0xb9bcb2, M.TATAMI_STONE],
  [0xc6ccd0, M.CONCRETE],
];
/** Terrain relative to the road surface at section s, `d` metres outside the corridor edge h. NaN outside the known heights, level where a block borders the road. */
const terrain = (A, f, side, h, e) => (s, d) => {
  if (e && levelled(e, side, s)) return -0.1;
  const q = at(f, s),
    n = Math.hypot(q.vx, q.vz),
    x = q.x + (q.vx / n) * side * (h + d),
    z = q.z + (q.vz / n) * side * (h + d);
  return A.inside(x, z) ? A.height(x, z) - q.y : NaN;
};
const look = (e, q) => WALL[hashN(styleHash(e, 41), Math.floor(q.x / 900), Math.floor(q.z / 900)) % WALL.length];

/** Is there a building lot at (x, z) whose slab lies about as high as a road at y? Its own foundation goes down there, a wall of the road would stand inside of it. */
const LOTS = new WeakMap();
function founded(t, x, z, y) {
  let G = LOTS.get(t);
  if (!G) {
    LOTS.set(t, (G = new Map()));
    for (const b of t.buildings || []) {
      const r = Math.hypot(b.w, b.d) / 2,
        q = { x: b.x, z: b.z, y: b.y, c: Math.cos(b.yaw), s: Math.sin(b.yaw), w: b.w / 2, d: b.d / 2 };
      for (let i = Math.floor((b.x - r) / 32); i <= Math.floor((b.x + r) / 32); i++)
        for (let j = Math.floor((b.z - r) / 32); j <= Math.floor((b.z + r) / 32); j++) {
          const k = i * 8192 + j,
            l = G.get(k);
          if (l) l.push(q);
          else G.set(k, [q]);
        }
    }
  }
  for (const q of G.get(Math.floor(x / 32) * 8192 + Math.floor(z / 32)) || []) {
    const dx = x - q.x,
      dz = z - q.z;
    if (q.y > y - 0.25 && Math.abs(dx * q.c - dz * q.s) < q.w && Math.abs(dx * q.s + dz * q.c) < q.d) return true;
  }
  return false;
}
/** The parts of a..b without such a lot, ends exact to 2 cm: [[s0, s1, kerb]...]. kerb = 1: a lot begins within the next steps, its gate and stairs come down here: no railing, a low coping. */
function between(t, f, side, h, a, b) {
  const on = (s) => {
      const q = at(f, s),
        n = Math.hypot(q.vx, q.vz) || 1,
        lot = (d) => {
          const v = (side * (h + d)) / n;
          return founded(t, q.x + q.vx * v, q.z + q.vz * v, q.y);
        };
      return lot(0.25) ? 2 : lot(0.7) || lot(1.3) ? 1 : 0;
    },
    n = Math.max(1, Math.ceil((b - a) / 0.7)),
    o = [],
    put = (u, v, k) => {
      if (k < 2 && v - u > 0.25) o.push([u, v, k]);
    };
  let s0 = a,
    was = on(a);
  for (let i = 1, p = a; i <= n; i++) {
    const s = a + ((b - a) * i) / n,
      is = on(s);
    if (is !== was) {
      let u = p,
        v = s;
      while (v - u > 0.02) {
        const m = (u + v) / 2;
        if (on(m) === was) u = m;
        else v = m;
      }
      put(s0, u, was);
      s0 = v;
      was = is;
    }
    p = s;
  }
  put(s0, b, was);
  return o;
}
export function ground(t, A, e, out, lod) {
  if (e.cls === R.STAIR) return;
  const f = frame(e);
  if (!f) return;
  const mb = out.mesh(),
    fast = isFast(e);
  if (e.lvl === 0)
    for (const [a, b] of runs(f.L, 1.5, (s) => overCut(A, e, at(f, s))))
      overpass(A, e, cut(f, Math.max(0, a - 0.8), Math.min(f.L, b + 0.8)), out, lod);
  if (fast) {
    const st = { ...styleOf(e), trim: 0 };
    for (const side of [1, -1])
      for (const r of sideRanges(A, e, f, side)) {
        edgeWall(mb, f, e, side, r, st, A, lod);
        if (lod < 2 && (r.t === 'open' || r.t === 'inner'))
          embank(mb, A, f, side, r.s0, r.s1, side > 0 ? e.hL : e.hR, lod);
      }
    for (const side of [1, -1]) {
      const h = side > 0 ? e.hL : e.hR,
        m = look(e, at(f, f.L / 2));
      hillWall(mb, A, f, side, h, 0, f.L, lod, m[0], m[1], (s) => {
        const q = at(f, s);
        return !levelled(e, side, s) && WILD.has(A.zone(q.x + q.vx * side * (h + 6), q.z + q.vz * side * (h + 6)));
      });
    }
    return;
  }
  const other = roadTest(A, f, [e.id]),
    clear = (side, d) => (s) => {
      const q = at(f, s);
      return !other(q.x + q.vx * side * d, q.z + q.vz * side * d, 0.7);
    }; // no wall in the roadway of a neighbour
  for (const side of [1, -1]) {
    const h = side > 0 ? e.hL : e.hR,
      T = terrain(A, f, side, h, e),
      ys = side > 0 ? e.yL : e.yR,
      step = 5,
      wild = (s) => {
        if (levelled(e, side, s)) return false;
        const q = at(f, s);
        return e.cls === R.MOUNTAIN || WILD.has(A.zone(q.x + q.vx * side * (h + 5), q.z + q.vz * side * (h + 5)));
      };
    for (const [a, b] of runs(f.L, step, (s) => T(s, 0.45) < -0.85 && clear(side, h + 0.6)(s), 4))
      for (const [u, v, k] of between(t, f, side, h, a, b)) fillWall(mb, A, f, e, side, h, 0, u, v, ys, T, lod, k);
    const drop = (s) => {
      if (!(T(s, 0.45) > -0.7) || !wild(s)) return 0;
      for (let d = 1.5; d <= 7; d += 0.5) {
        const v = T(s, d);
        if (v > -0.28) return 0;
        if (v < -1.7) return d;
      }
      return 0;
    };
    for (const [a, b] of runs(f.L, step, (s) => drop(s) > 0, 14)) {
      let d = 0;
      for (let s = a + 1; s < b; s += 2.5) d = Math.max(d, drop(s));
      if (
        runs(b - a, 2.5, (s) => {
          for (let u = 0.5; u < d; u += 0.5) if (!(T(a + s, u) < -0.27)) return true;
          return !clear(side, h + d + 0.6)(a + s);
        }).length
      )
        continue;
      fillWall(mb, A, f, e, side, h, d, a, b, ys, T, lod);
    }
    if (e.cls === R.MOUNTAIN || e.cls === R.COLLECTOR)
      hillWall(
        mb,
        A,
        f,
        side,
        h,
        0,
        f.L,
        lod,
        look(e, at(f, f.L / 2))[0],
        look(e, at(f, f.L / 2))[1],
        (s) => wild(s) && clear(side, h + 1.5)(s) && clear(side, h + 4)(s),
      );
    if (e.cls === R.MOUNTAIN && lod < 2)
      for (const [a, b] of runs(f.L, 4, (s) => T(s, 5) < -0.95 || T(s, 9) < -1.7, 10))
        guard(
          mb,
          cut(f, a, b),
          side,
          h + 0.3,
          hash01(styleHash(e, 42), Math.floor(f.p[0][0] / 700), Math.floor(f.p[0][2] / 700)) < 0.65 ? 'beam' : 'pipe',
          lod,
        );
  }
}
/** Is there a trench under section q of a ground road? */
function overCut(A, e, q) {
  for (const o of A.edges)
    if (o.st === 'U' && o.id !== e.id)
      for (let i = 1; i < o.p.length; i++) {
        const a = o.p[i - 1],
          b = o.p[i],
          dx = b[0] - a[0],
          dz = b[2] - a[2],
          l = Math.hypot(dx, dz) || 1,
          s = ((q.x - a[0]) * dx + (q.z - a[2]) * dz) / l;
        if (s < 0 || s > l) continue;
        const w = ((q.x - a[0]) * dz - (q.z - a[2]) * dx) / l,
          y = a[1] + ((b[1] - a[1]) * s) / l;
        if (w < o.hL + 0.6 && w > -o.hR - 0.6 && q.y - y > 3) return true;
      }
  return false;
}

/** Wall that holds the road up on the valley side, `d` metres outside the corridor (0 = right at its edge). */
function fillWall(mb, A, f, e, side, h, d, a, b, ys, T, lod, kerb = 0) {
  const g = cut(f, a, b, lod === 2 ? 20 : 5),
    y = d ? -0.12 : ys,
    [hex, mat] = look(e, at(f, a)),
    lo = g.s.map((s) => {
      let m = -1.6;
      for (const u of [0.3, 1, 2]) {
        const v = T(s, d + 0.35 + u);
        if (Number.isFinite(v)) m = Math.min(m, v);
      }
      const q = at(f, s),
        n = Math.hypot(q.vx, q.vz),
        v = (side * (h + d + 0.5)) / n,
        r = A.tubeTop(q.x + q.vx * v, q.z + q.vz * v) - q.y;
      return r < -1 ? Math.max(m - 0.8, r - 0.1) : m - 0.8;
    }),
    last = g.p.length - 1,
    t = 0.38,
    up = y + (kerb ? 0.06 : 0.23),
    batter = (i) => Math.min(0.9, (y - lo[i]) * 0.07); // the coping stands clear of the lawns and paving of the lots beside it (0.14 to 0.18 above the edge of the road)
  if (d) {
    mb.use(0xb9b8aa, M.GRAVEL);
    sweep(
      mb,
      g,
      mirror(
        [
          [0, y],
          [d, y],
        ],
        side,
        h,
      ),
    );
  }
  mb.use(C.parapet, M.CONCRETE);
  sweep(
    mb,
    g,
    mirror(
      [
        [d, y - 0.04],
        [d, up],
        [d + t + 0.08, up],
        [d + t + 0.08, up - 0.42],
        [d + t, up - 0.42],
      ],
      side,
      h,
    ),
  );
  mb.use(hex, mat);
  sweep(mb, g, (i) =>
    mirror(
      [
        [d + t, up - 0.42],
        [d + t + batter(i), lo[i]],
      ],
      side,
      h,
    ),
  );
  for (const [i, k] of [
    [0, -1],
    [last, 1],
  ])
    cap(
      mb,
      g,
      i,
      mirror(
        [
          [d, up],
          [d + t, up],
          [d + t + batter(i), lo[i]],
          [d, lo[i]],
        ],
        side,
        h,
      ),
      k,
      0.014,
    );
  if (lod) return;
  drains(
    mb,
    g,
    side,
    (i, y1) => h + d + t + batter(i) * clamp((up - 0.42 - y1) / (up - 0.42 - lo[i]), 0, 1),
    (i) => [up - 1.1, lo[i] + 1.1],
  );
  if (!d && !kerb && !ys && e.cls !== R.MOUNTAIN && Math.min(...lo) < -2) guard(mb, g, side, h + 0.17, 'beam', lod); // ramp feet and other roads without a sidewalk
  if (!d && !kerb && (e.swL || e.swR) && Math.min(...lo) < -2.4) {
    mb.use(0xe6ebee, M.PLAIN);
    const x =
      side *
      (h -
        0.06); /* before the coping, on the sidewalk: walls and fences of the lots begin 1 to 5 cm behind the line of the street */
    for (const v of [0.45, 0.9]) bar(mb, g, x - 0.03, x + 0.03, up + v, up + v + 0.07);
    const n = Math.max(1, Math.round(g.L / 2));
    for (let i = 0; i <= n; i++)
      local(mb, at(g, a + clamp((i * g.L) / n, 0.08, g.L - 0.08)), () =>
        mb.box(x - 0.04, y - 0.02, -0.04, x + 0.04, up + 0.99, 0.04),
      );
  }
}
/** Rows of drain pipes sticking a little out of a wall. off(i, y) = lateral distance of the wall face, range(i) = [top, bottom]. */
function drains(mb, g, side, off, range) {
  mb.use(0x7f8a96, M.PLAIN);
  const n = Math.floor(g.L / 2.6);
  for (let k = 0; k < n; k++) {
    const s = g.s[0] + ((k + 0.5) * g.L) / n,
      i = Math.min(
        g.p.length - 1,
        g.s.findIndex((v) => v >= s),
      ),
      [hi, lo] = range(i);
    for (let y = hi - (k % 2) * 0.8; y > lo; y -= 1.6)
      local(mb, at(g, s), () => {
        const x = off(i, y);
        mb.box(
          Math.min(side * (x - 0.05), side * (x + 0.09)),
          y - 0.07,
          -0.07,
          Math.max(side * (x - 0.05), side * (x + 0.09)),
          y + 0.07,
          0.07,
          side > 0 ? 'XyYzZ' : 'xyYzZ',
        );
      });
  }
}
/** Wall that holds the hill beside the road; the gap behind it is levelled up to the slope. */
export function hillWall(mb, A, f, side, h, s0, s1, lod, hex = 0xd0d5d6, mat = M.WALL_STAIN, test = () => true) {
  const T = terrain(A, f, side, h),
    foot = (s) => {
      if (!test(s)) return 0;
      for (let d = 0.7; d <= 7.5; d += 0.4) {
        const v = T(s, d);
        if (!Number.isFinite(v)) return 0;
        if (v > 0.45) return T(s, d + 3) > 1.7 ? d : 0;
      }
      return 0;
    };
  for (const [a, b] of runs(f.L, 5, (s) => s > s0 && s < s1 && foot(s) > 0, 14)) {
    let d = 9;
    for (let s = a + 1; s < b; s += 2.5) {
      const v = foot(s);
      if (v) d = Math.min(d, v);
    }
    d = Math.max(0.6, d - 0.15);
    const g = cut(f, a, b, lod === 2 ? 20 : 5),
      top = g.s.map((s) => clamp(Math.max(T(s, d + 2.4), T(s, d + 1)) + 0.12, 0.9, 5.5)),
      back = g.s.map((s, i) => {
        for (let u = 0.6; u < 9; u += 0.4) if (T(s, d + u) > top[i] + 0.1) return u + 0.6;
        return 0;
      });
    if (back.some((v) => !v)) continue;
    const last = g.p.length - 1;
    mb.use(hex, mat);
    sweep(mb, g, (i) =>
      mirror(
        [
          [d, -0.9],
          [d + 0.06 * top[i], top[i] - 0.22],
        ],
        side,
        h,
      ),
    );
    mb.use(C.parapet, M.CONCRETE);
    sweep(mb, g, (i) => {
      const x = d + 0.06 * top[i];
      return mirror(
        [
          [x, top[i] - 0.22],
          [x - 0.08, top[i] - 0.22],
          [x - 0.08, top[i]],
          [x + 0.42, top[i]],
          [x + 0.42, top[i] - 0.1],
        ],
        side,
        h,
      );
    });
    mb.use(grass(A, g.p[0][0], g.p[0][2]), M.GRASS);
    sweep(mb, g, (i) =>
      mirror(
        [
          [d + 0.06 * top[i] + 0.42, top[i] - 0.1],
          [d + back[i] + 0.4, top[i] - 0.1],
        ],
        side,
        h,
      ),
    );
    mb.use(hex, mat);
    for (const [i, k] of [
      [0, -1],
      [last, 1],
    ])
      cap(
        mb,
        g,
        i,
        mirror(
          [
            [d, -0.9],
            [d + 0.06 * top[i], top[i]],
            [d + back[i], top[i] - 0.1],
            [d + back[i], -0.9],
          ],
          side,
          h,
        ),
        k,
      );
    if (!lod)
      drains(
        mb,
        g,
        -side,
        (i, y) => -h - d - 0.06 * clamp(y, 0, 9),
        (i) => [top[i] - 0.7, 0.35],
      );
  }
}
/** Guard rail. beam = white corrugated beam on round posts, pipe = three pipes. */
function guard(mb, g, side, d, kind, lod) {
  const x = side * d,
    n = Math.max(1, Math.round(g.L / 4));
  mb.use(C.white, M.PLAIN);
  if (lod) {
    bar(mb, g, x - 0.05, x + 0.05, 0.42, 0.78, 'lrt');
    return;
  }
  if (kind === 'beam') {
    const p = [
      [-0.03, 0.44],
      [-0.09, 0.52],
      [-0.03, 0.61],
      [-0.09, 0.7],
      [-0.03, 0.78],
      [0.0, 0.78],
      [0.0, 0.44],
      [-0.03, 0.44],
    ];
    sweep(mb, g, mirror(p, side, d));
    for (const [i, k] of [
      [0, -1],
      [g.p.length - 1, 1],
    ])
      cap(mb, g, i, mirror(p.slice(0, 7), side, d), k);
  } else for (const y of [0.32, 0.55, 0.78]) bar(mb, g, x - 0.035, x + 0.035, y, y + 0.07, 'lrtbe');
  for (let i = 0; i <= n; i++)
    local(mb, at(g, g.s[0] + clamp((i * g.L) / n, 0.1, g.L - 0.1)), () => {
      const o = side * (d + 0.08);
      mb.use(C.white, M.PLAIN).cyl(o, -0.8, 0, 0.07, 1.68, 8);
      if (i % 5 === 0) mb.use(0xf08a3c, M.EMISSIVE, 90).box(o - 0.05, 0.885, -0.035, o + 0.05, 1.03, 0.035);
    });
}
/** Walls under the corners of a junction that stands above the terrain. */
export function groundNode(A, n, out, lod, t) {
  if (lod === 2) return;
  const g = nodeRing(n);
  if (
    !g ||
    !n.arms.some((a) => a.st === 'G') ||
    n.arms.some((a) => a.cls <= R.RAMP) ||
    !n.arms.some((a) => A.byId.has(a.e)) ||
    g.paths.every((p) => p.a.g)
  )
    return;
  const mb = out.mesh(),
    other = roadTest(
      A,
      { p: g.ring.map((p) => [p[0], n.y, p[1]]) },
      n.arms.map((a) => a.e),
    );
  for (const { path, y0, a } of g.paths) {
    if (a.g) continue;
    const pts = path.filter((p, i) => !i || Math.hypot(p[0] - path[i - 1][0], p[1] - path[i - 1][1]) > 0.05),
      side = pts.map((p, i) => {
        // outward direction, mitred
        const u = pts[Math.max(0, i - 1)],
          w = pts[Math.min(pts.length - 1, i + 1)],
          d = (a, b) => {
            const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
            return [(b[1] - a[1]) / l, (a[0] - b[0]) / l];
          },
          A1 = u === p ? d(p, w) : d(u, p),
          B1 = w === p ? A1 : d(p, w),
          k = 1 + A1[0] * B1[0] + A1[1] * B1[1];
        return k < 0.4 ? A1 : [(A1[0] + B1[0]) / k, (A1[1] + B1[1]) / k];
      });
    const low = pts.map((p, i) => {
        const x = p[0] + side[i][0] * 0.6,
          z = p[1] + side[i][1] * 0.6;
        if (!A.inside(x, z)) return NaN;
        const v = A.height(x, z) - n.y;
        return v > -9 &&
          !other(x, z, 0.6) &&
          !(t && founded(t, p[0] + side[i][0] * 0.25, p[1] + side[i][1] * 0.25, n.y))
          ? v
          : NaN;
      }),
      ok = pts.map((p, i) => i > 0 && Math.min(low[i - 1], low[i]) < -0.85); // nobody builds a street corner on a higher wall than 9 m: odd data
    for (let i = 1; i < pts.length; i++) {
      if (!ok[i]) continue;
      const i0 = i - 1;
      while (i + 1 < pts.length && ok[i + 1]) i++;
      let s = 0;
      const ks = Array.from({ length: i - i0 + 1 }, (_, k) => i0 + k),
        S = ks.map((k, q) => (q ? (s += Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1])) : 0));
      if (s < 0.6) continue;
      const F = { p: ks.map((k) => [pts[k][0], n.y, pts[k][1]]), v: ks.map((k) => side[k]), s: S, L: s },
        P = [
          [0, y0 - 0.04],
          [0, y0 + 0.23],
          [0.4, y0 + 0.23],
        ],
        ft = (q) => [0.4, low[ks[q]] - 0.8];
      mb.use(C.parapet, M.CONCRETE);
      sweep(mb, F, P);
      mb.use(C.concrete, M.WALL_STAIN);
      sweep(mb, F, (q) => [P[2], ft(q)]);
      for (const [q, d] of [
        [0, -1],
        [ks.length - 1, 1],
      ])
        cap(mb, F, q, [...P, ft(q), [0, ft(q)[1]]], d);
    }
  }
}
