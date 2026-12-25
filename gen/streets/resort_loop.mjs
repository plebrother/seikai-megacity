// Resort islands (models Odaiba, Minato Mirai, Tokyo Disney Resort, Enoshima).
//   promenade   all along the shore, 8 m, palms                      loop      one ring road for buses and cars about 90 m behind it, along the beach right behind the sand
//   axes        broad walks from the monorail stations to the landmarks, the beach and both shores, drawn in world coordinates, so they go on across the avenues
//   sites       of 1.5 to 4 ha between them; cars come from streets, people from the walks; every landmark pad has a street on its sides, its front (+z) is left to the walks and the avenue
//   layoutBlock hotels that look at the sea, malls and halls at the walks, car parks behind, gardens between
import { ROADS as R, BFLAG } from '../../core/constants.js';
import { Rng, hashN, hash01 } from '../../core/rng.js';
import { centroid, inPoly } from '../../core/geo.js';
import { USES } from '../../src/buildings/uses.js';
import { Segs } from '../lib/street-farm_rural.mjs';
/** Walks of an island in metres. 虹岛: stations 虹岛北 (-5583, 11531) and 虹岛中央 (-4900, 11960); pads 虹岛乐园 (-4550, 12350), 机神像 (-5750, 12450), 会展 (-6150, 11750). */
const PLAN = {
  60: {
    loop: '虹岛环路',
    shore: '虹岛海滨步道',
    tree: 'palm',
    streets: ['会展通', '乐园通', '机神通', '海风通', '贝壳通', '潮见通', '灯塔通'],
    walks: [
      {
        name: '虹之大道',
        w: 18,
        tree: 'zelkova',
        pts: [
          [-5612, 11372],
          [-5601, 11460],
          [-5560, 11640],
          [-5533, 11860],
          [-5488, 12230],
          [-5462, 12440],
          [-5440, 12620],
          [-5418, 12800],
        ],
      }, // beach, north station, down to the harbour basin
      {
        name: '花车道',
        w: 16,
        tree: 'palm',
        pts: [
          [-6800, 11872],
          [-6640, 11790],
          [-6320, 11640],
          [-6250, 11622],
          [-5968, 11594],
          [-5780, 11566],
          [-5585, 11560],
        ],
      },
      {
        w: 13,
        tree: 'palm',
        pts: [
          [-5985, 11597],
          [-5966, 11730],
          [-5950, 11850],
        ],
      }, // station, exhibition halls, west shore
      {
        name: '星光步道',
        w: 16,
        tree: 'zelkova',
        pts: [
          [-5511, 12040],
          [-5200, 12004],
          [-4900, 11968],
          [-4600, 11934],
          [-4330, 11900],
          [-3980, 11860],
        ],
      }, // central station to both sides
      {
        name: '乐园参道',
        w: 18,
        tree: 'palm',
        pts: [
          [-4842, 11962],
          [-4812, 12090],
          [-4797, 12190],
          [-4762, 12545],
        ],
      }, // to the amusement park and its front
      {
        name: '机神广场通',
        w: 15,
        tree: 'none',
        pts: [
          [-5464, 12420],
          [-5560, 12432],
          [-5632, 12440],
          [-5700, 12449],
          [-5702, 12480],
          [-5706, 12514],
        ],
      },
    ],
  },
}; // to the giant robot
const BASE = { loop: '海湾环路', shore: '海滨步道', tree: 'palm', streets: ['海风通', '贝壳通', '潮见通'], walks: [] };
const WALK = (w, o = {}) => ({ cls: R.PEDESTRIAN, w, sw: 0, ...o, x: { kind: 'promenade', tree: 'palm', ...o.x } }),
  STREET = (o = {}) => ({ cls: R.STREET, w: 6.5, sw: 3, pr: 16, ...o });

export function generate(sb, kit) {
  const { polyLen, resample, chaikin, planarize, facesOf, area } = kit,
    D = PLAN[sb.d?.id] || BASE,
    { rng } = sb,
    lines = [],
    G = new Segs(),
    out = { lines, areas: [], noEdge: true, minLen: 24, minDead: 40, minBlock: 700, minThick: 11, endSnap: 14 },
    names = D.streets.slice(sb.id % 3);
  if (sb.area < 9000) return out;
  for (const s of [...sb.sides, ...sb.inner]) G.add(s.pts, { t: s.t, open: s.open, cls: s.cls ?? 99 });
  const free = (p) => sb.inside(p[0], p[1]) && sb.ok(p[0], p[1]);
  /** Puts a line down where it is free and not beside another street of its direction; its ends go on to the street that is in the way. */
  const lay = (pts, o, clear = 40, min = 70, step = 14) => {
    const q = resample(pts, step);
    let run = [],
      n = 0;
    const end = () => {
      if (polyLen(run) >= min) {
        G.add(run, { t: 'street', open: true, walk: o.cls === R.PEDESTRIAN });
        lines.push({ ...o, pts: run });
        n++;
      }
      run = [];
    };
    q.forEach((p, i) => {
      const a = q[Math.max(0, i - 1)],
        b = q[Math.min(q.length - 1, i + 1)],
        l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1,
        h =
          clear &&
          G.near(
            p[0],
            p[1],
            clear,
            (s) =>
              (s.t === 'road' || s.t === 'street') &&
              Math.abs((s.dx * (b[0] - a[0]) + s.dz * (b[1] - a[1])) / l) > 0.72,
          );
      if (free(p) && !h) {
        if (!run.length && i) {
          const g = G.near(p[0], p[1], clear + 16, (s) => s.t === 'road' || s.t === 'street');
          if (g && g.d > 2) run.push([g.x, g.z]);
        }
        run.push(p);
      } else {
        if (h && run.length) run.push([h.x, h.z]);
        end();
      }
    });
    end();
    return n;
  };
  // ---- walks first: where they are, no street runs beside them
  for (const w of D.walks) {
    const pts = chaikin(w.pts, 2);
    let run = [];
    const end = () => {
      if (polyLen(run) > 45) {
        G.add(run, { t: 'street', open: true, walk: true });
        lines.push(WALK(w.w, { pts: run, name: w.name, pr: 50, x: { tree: w.tree } }));
      }
      run = [];
    };
    for (const p of resample(pts, 12))
      if (sb.inside(p[0], p[1])) run.push(p);
      else {
        if (run.length) run.push(p);
        end();
      }
    end();
  }
  // ---- shore: the promenade and the ring road
  const rim = shore(sb, kit);
  for (const r of rim) {
    for (const l of r.walk) lay(l, WALK(8, { pr: 46, name: D.shore, x: { tree: D.tree } }), 0, 90, 12);
    if (r.loop.length)
      lay(r.loop, { cls: R.COLLECTOR, w: 8, sw: 3, pr: 40, name: D.loop, x: { tree: D.tree } }, 52, 130);
  }
  // ---- a street along the sides and the back of every pad, not at its front
  /** Prolongs an end of a line straight on to the next street or road, up to m metres. */
  const reach = (run, m) => {
    const n = run.length,
      b = run[n - 1],
      a = run[Math.max(0, n - 4)],
      l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1,
      d = [(b[0] - a[0]) / l, (b[1] - a[1]) / l],
      h = G.hits([b[0] - d[0] * 2, b[1] - d[1] * 2], [b[0] + d[0] * m, b[1] + d[1] * m]).find(
        (k) => (k.s.t === 'road' || k.s.t === 'street') && k.sin > 0.5,
      );
    if (h) run.push([b[0] + d[0] * (h.t + 6), b[1] + d[1] * (h.t + 6)]);
    return run;
  };
  for (const s of sb.sides)
    if (s.t === 'landmark' && polyLen(s.pts) > 60) {
      const c = centroid(s.pts),
        big = polyLen(s.pts) > 500,
        a = -0.1,
        v = (p) => -(p[0] - c[0]) * Math.sin(a) + (p[1] - c[1]) * Math.cos(a),
        half = Math.max(...s.pts.map(v)),
        on = (p) => (big ? v(p) < half - 2 : v(p) < -half + 6),
        ring = resample(kit.offsetLine(s.pts, big ? -16 : -15), 8).slice(0, -1);
      const k = ring.findIndex((p) => !on(p)),
        q = k < 0 ? ring : [...ring.slice(k), ...ring.slice(0, k)],
        runs = [[]];
      const beside = (i) => {
        const p = q[i],
          t = q[(i + 1) % q.length],
          l = Math.hypot(t[0] - p[0], t[1] - p[1]) || 1;
        return G.near(
          p[0],
          p[1],
          46,
          (k) =>
            (k.t === 'road' || k.t === 'street') && Math.abs((k.dx * (t[0] - p[0]) + k.dz * (t[1] - p[1])) / l) > 0.8,
        );
      }; // a road or walk beside the pad serves that side already
      q.forEach((p, i) => {
        if (on(p) && free(p) && !beside(i)) runs[runs.length - 1].push(p);
        else if (runs[runs.length - 1].length) runs.push([]);
      });
      for (const r of runs) {
        if (r.length < (big ? 11 : 5)) continue;
        const e = reach(reach(chaikin(r, 1), 190).reverse(), 190).reverse();
        G.add(e, { t: 'street', open: true });
        lines.push(STREET({ pr: 48, w: big ? 7 : 6, pts: e }));
      }
    }
  // ---- from the avenues to the ring road, and as paths on to the water
  if (rim.length) {
    const used = [];
    for (const g of sb.gates) {
      if (used.some((u) => Math.hypot(u.x - g.x, u.z - g.z) < 165)) continue;
      const hit = G.hits([g.x + g.dx * 12, g.z + g.dz * 12], [g.x + g.dx * 420, g.z + g.dz * 420]).find(
        (h) => h.sin > 0.5,
      );
      if (
        !hit ||
        hit.t < 50 ||
        hit.s.t !== 'street' ||
        G.near(
          g.x + g.dx * 40,
          g.z + g.dz * 40,
          62,
          (s) => s.t === 'street' && Math.abs(s.dx * g.dx + s.dz * g.dz) > 0.75,
        )
      )
        continue;
      used.push(g);
      const L = hit.t + 14,
        m = rng.f(-9, 9),
        P = [
          [g.x, g.z],
          [g.x + g.dx * 26, g.z + g.dz * 26],
          [g.x + g.dx * L * 0.55 - g.dz * m, g.z + g.dz * L * 0.55 + g.dx * m],
          [g.x + g.dx * L, g.z + g.dz * L],
        ];
      lay(chaikin(P, 2), STREET({ pr: 22, name: names.length && rng.chance(0.4) ? names.shift() : undefined }), 0, 40);
    }
  }
  for (const r of rim) {
    if (!r.loop.length) continue;
    const L = polyLen(r.loop),
      n = Math.floor(L / 175);
    for (let i = 0; i < n; i++) {
      const s = ((i + 0.5 + rng.f(-0.2, 0.2)) * L) / n,
        p = kit.pointAt(r.loop, s),
        q = kit.pointAt(r.loop, Math.min(L, s + 4)),
        l = Math.hypot(q.x - p.x, q.z - p.z) || 1,
        d = [(q.z - p.z) / l, -(q.x - p.x) / l];
      const near = G.near(p.x, p.z, 20, (k) => k.t === 'street' && !k.walk);
      if (!near) continue;
      const h = G.hits([p.x + d[0] * 9, p.z + d[1] * 9], [p.x + d[0] * 170, p.z + d[1] * 170])[0];
      if (!h || h.s.t !== 'street' || !h.s.walk || h.t < 30) continue;
      if (
        G.near(
          p.x + d[0] * 30,
          p.z + d[1] * 30,
          55,
          (k) => k.t === 'street' && Math.abs(k.dx * d[0] + k.dz * d[1]) > 0.75,
        )
      )
        continue;
      lay(
        [
          [p.x, p.z],
          [p.x + d[0] * (h.t + 10), p.z + d[1] * (h.t + 10)],
        ],
        WALK(rng.pick([4, 5, 7]), { pr: 12, x: { kind: 'greenway', tree: 'none' } }),
        0,
        30,
        9,
      );
    }
  }
  // ---- the rest is cut into sites
  const src = [...sb.sides, ...sb.inner].map((s) => ({ pts: s.pts, pr: 99 }));
  for (const l of lines) src.push({ pts: l.pts, pr: 9 });
  const g = planarize(src, { snap: 3, endSnap: 16 });
  const fixed = lines.length,
    bow = (pts) =>
      resample(pts, 13).map((p) => {
        const n = G.near(p[0], p[1], 60),
          k = n ? n.d / 60 : 1;
        return [
          p[0] + k * 19 * Math.sin(p[1] / 53 + sb.id + p[0] / 200),
          p[1] + k * 19 * Math.sin(p[0] / 56 + sb.id * 2 - p[1] / 210),
        ];
      });
  for (const f of facesOf(g, { minArea: 9000 })) {
    const A = area(f.poly),
      c = f.poly.length > 3 ? inner(f.poly) : null;
    if (!c || !sb.inside(c[0], c[1]) || f.holes?.length > 2) continue;
    const wide = (2 * A) / polyLen([...f.poly, f.poly[0]]);
    if (A < 42000 || wide < 62) continue;
    const o = {
      tu: rng.f(185, 235),
      tv: rng.f(118, 150),
      ang: sb.ang,
      regular: 0.3,
      jitter: 0.16,
      bend: 0.85,
      cls: (q) => (q > 9e4 ? R.STREET : q > 5e4 && rng.chance(0.55) ? R.STREET : R.SERVICE),
    };
    for (const l of kit.subdivide(sb, o, f.poly).lines) {
      const st = l.cls === R.STREET;
      lines.push(
        st
          ? STREET({ pts: l.pts, pr: 10, name: names.length && polyLen(l.pts) > 260 ? names.shift() : undefined })
          : rng.chance(0.24)
            ? WALK(rng.pick([6, 8]), { pts: l.pts, pr: 6, x: { kind: 'greenway', tree: 'zelkova' } })
            : { cls: R.SERVICE, w: 6, sw: 1.5, pr: 8, pts: l.pts },
      );
    }
  }
  const own = new Segs(),
    cut = lines
      .splice(fixed)
      .map((l) => ({ ...l, pts: bow(l.pts) }))
      .sort((a, b) => b.pr - a.pr); // faces with holes can be cut twice: of two streets side by side the wider one stays
  for (const l of cut) {
    let n = 0,
      k = 0;
    for (let i = 1; i < l.pts.length; i++) {
      const a = l.pts[i - 1],
        b = l.pts[i],
        d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      n++;
      if (own.near(a[0], a[1], 30, (q) => Math.abs((q.dx * (b[0] - a[0]) + q.dz * (b[1] - a[1])) / d) > 0.75)) k++;
    }
    if (k > n * 0.35) continue;
    own.add(l.pts, { t: 'street', open: true });
    lines.push(l);
  }
  // streets between the sites swing gently, their ends stay where they are
  return out;
}
/** A point inside a polygon, away from its outline. */
function inner(p) {
  const c = centroid(p);
  if (inPoly(p, c[0], c[1])) return c;
  for (let i = 0; i < p.length; i++) {
    const a = p[i],
      b = p[(i + 1) % p.length],
      l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (l < 8) continue;
    const q = [(a[0] + b[0]) / 2 - ((b[1] - a[1]) / l) * 6, (a[1] + b[1]) / 2 + ((b[0] - a[0]) / l) * 6];
    if (inPoly(p, q[0], q[1])) return q;
  }
  return null;
}
/** Promenade and ring road along the parts of the outline that are no roads: [{ walk: [line...], loop: line }]. */
function shore(sb, kit) {
  const { polyLen, resample, chaikin } = kit,
    out = [],
    wet = sb.sides.filter((s) => s.t === 'water' && polyLen(s.pts) > 150),
    W = new Segs();
  if (!wet.length) return out;
  for (const s of sb.sides) if (s.t === 'water' || s.t === 'park') G0(W, s);
  const n = sb.sides.length,
    coast = (s) => s.t === 'water' || s.t === 'park' || (s.t === 'land' && s.id === 'none');
  let runs = [],
    cur = null;
  for (let i = 0; i < n; i++) {
    const s = sb.sides[i];
    if (!coast(s)) {
      cur = null;
      continue;
    }
    if (cur && Math.hypot(cur.end[0] - s.pts[0][0], cur.end[1] - s.pts[0][1]) < 2) cur.l.push(s);
    else runs.push((cur = { l: [s] }));
    cur.end = s.pts[s.pts.length - 1];
  }
  for (const r of runs) {
    const L = r.l.reduce((a, s) => a + polyLen(s.pts), 0);
    if (L < 260 || !r.l.some((s) => wet.includes(s))) continue;
    const first = r.l[0].pts[0],
      closed = Math.hypot(first[0] - r.end[0], first[1] - r.end[1]) < 2;
    let P = [];
    for (const s of r.l) for (const p of resample(s.pts, 16)) P.push([p[0], p[1], s.t === 'water' ? 92 : 15]);
    const m = P.length,
      w = (i) => (closed ? (i + m) % m : Math.max(0, Math.min(m - 1, i))),
      avg = (i, k, h) => {
        let a = 0;
        for (let j = -h; j <= h; j++) a += P[w(i + j)][k];
        return a / (2 * h + 1);
      };
    const Q = P.map((_, i) => [avg(i, 0, 3), avg(i, 1, 3), avg(i, 2, 5)]),
      line = (d, keep) => {
        const l = Q.map((p, i) => {
          const a = Q[w(i - 2)],
            b = Q[w(i + 2)],
            k = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1,
            e = d ?? p[2];
          return [p[0] - ((b[1] - a[1]) / k) * e, p[1] + ((b[0] - a[0]) / k) * e, e];
        })
          .filter((p) => {
            const h = W.near(p[0], p[1], 130);
            return !h || h.d > Math.min(p[2], h.s.t === 'park' ? 15 : p[2]) - (keep ?? 5);
          })
          .map((p) => [p[0], p[1]]);
        if (closed && l.length) l.push(l[0]);
        return l;
      };
    const at = line(null, 7),
      loop = at.length > 3 ? chaikin(resample(at, 46), 2) : [],
      walk = [];
    for (const s of r.l)
      if (s.t === 'water') {
        const p = chaikin(resample(s.pts, 26), 1),
          o = kit.offsetLine(p, -11);
        if (polyLen(o) > 60) walk.push(o);
      }
    out.push({ loop, walk });
  }
  return out;
}
const G0 = (W, s) => W.add(s.pts, { t: s.t, open: true });

// ---------------------------------------------------------------- lots
const RES = { zone: 'RESORT', tab: 'RESORT', maxFront: 5, maxDrop: 9 };
export function layoutBlock(b) {
  if (b.mode !== 0 || b.use === 1 || b.zone !== 'RESORT') return false;
  const S = b.sides.filter((s) => s.open && s.L > 14).sort((p, q) => q.weight - p.weight);
  if (!S.length) return false;
  const c = centroid(b.poly),
    key = [Math.round(c[0]), Math.round(c[1])],
    h = (k) => hash01(...key, k),
    rng = new Rng(hashN(...key, 9)),
    A = b.area,
    thick = b.thick;
  b.kind = 4;
  const walk = S.filter((s) => s.x === 'promenade'),
    sea = walk.filter((s) => s.W < 9),
    axis = walk.filter((s) => s.W > 11),
    cars = S.filter((s) => s.cls !== R.PEDESTRIAN),
    u = h(1);
  if (thick < 13 || A < 1500) {
    if (b.G && A > 500) {
      b.use = 1;
      b.kind = 7;
    }
    return true;
  }
  const park = () => {
    if (!b.G || A > 42000 || b.lots.length) return false;
    b.use = 1;
    b.kind = 7;
    return true;
  };
  /** lots along sides: next(rng) -> { w, d, o }; open: share that stays garden */
  const row = (L, next, min, open = 0, gap = [3, 14]) => {
    for (const s of L)
      b.row(s, (k, r) => next(r), min, {
        dmax: Math.min(80, thick > 80 ? 62 : 80),
        skip: open,
        gap,
        inset: 4,
        on: () => RES,
      });
  };
  const hotel = (r) => ({ w: r.f(46, 96), d: r.f(38, 60) }),
    small = (r) => ({ w: r.f(20, 38), d: r.f(19, 34) }),
    hall = (r) => ({ w: r.f(68, 100), d: r.f(48, 78) });
  const garage = (n) => {
      for (let i = 0; i < n; i++)
        b.special('carpark', USES.carpark.r, { w: 39, d2: 34, on: 'calm', zone: 'COMMERCIAL' });
    },
    garden = () => {
      for (const q of b.voids(18, 90, 4))
        if (q.w > 26 && q.d > 21 && rng.chance(0.55))
          b.put(
            { x: q.x, z: q.z, yaw: q.yaw, w: Math.min(q.w - 5, 100), d: Math.min(q.d - 5, 76) },
            {
              use: 'garden_square',
              zone: 'RESORT',
              tab: 'RESORT',
              flags: BFLAG.INNER,
              fixed: 1,
              maxFront: 6,
              maxDrop: 9,
            },
          );
    };
  if (sea.length) {
    // between the ring road and the water
    if (u < 0.33 && park()) return true;
    if (u < 0.56 || thick < 34) {
      row(sea, small, { w: 18, d: 18 }, 0.45, [6, 20]);
      if (thick > 40) garage(rng.i(1, 3));
      return true;
    }
    row(sea, hotel, { w: 34, d: 30 }, 0.12, [8, 22]);
    garage(1);
    if (h(2) < 0.5) garden();
    return true;
  }
  if (axis.length) {
    if (u < 0.13 && park()) return true;
    if (u < 0.55) {
      row(axis, small, { w: 18, d: 18 }, 0.12, [0.4, 5]);
      row(cars, hall, { w: 42, d: 32 }, 0.2);
    } else {
      row(axis, hall, { w: 40, d: 30 }, 0.1, [4, 16]);
      row(cars, hotel, { w: 36, d: 30 }, 0.25);
    }
    if (A > 9000) garage(rng.i(1, 3));
    garden();
    return true;
  }
  if (u < 0.12 && park()) return true;
  if (u < 0.3) {
    b.special('hotel', USES.hotel.r, { w: 66, d2: 48, on: 'main', zone: 'COMMERCIAL' });
    garage(A > 14000 ? 6 : 3);
    row(cars, small, { w: 18, d: 18 }, 0.4);
    garden();
    return true;
  }
  row(cars, u < 0.62 ? hotel : hall, { w: 36, d: 30 }, 0.16, [5, 18]);
  garage(rng.i(1, 3));
  garden();
  return true;
}
