// Worker of stage 20: searches the course of one mountain road on the smoothed ground.
import { WORLD } from '../../core/constants.js';
import { polyLen, resample } from '../../core/geo.js';
import { routeRoad, serpentine } from './arterial-route.mjs';
import { minRadius, fair } from './arterial-align.mjs';

/** Distance of a point from the polyline w. */
const off = (w, x, z) => {
  let d = 1e9;
  for (let i = 1; i < w.length; i++) {
    const [a, b] = [w[i - 1], w[i]],
      ex = b[0] - a[0],
      ez = b[1] - a[1],
      t = Math.max(0, Math.min(1, ((x - a[0]) * ex + (z - a[1]) * ez) / (ex * ex + ez * ez || 1)));
    d = Math.min(d, Math.hypot(x - a[0] - ex * t, z - a[1] - ez * t));
  }
  return d;
};
/** Number of places where a course comes back to within 13 m of itself. */
function clash(pts) {
  const p = resample(pts, 9),
    m = new Map(),
    k = (a, b) => a * 9973 + b;
  let n = 0;
  for (let i = 0; i < p.length; i++) {
    const u = Math.floor(p[i][0] / 13),
      v = Math.floor(p[i][1] / 13);
    let hit = false;
    for (let a = u - 1; a <= u + 1; a++)
      for (let b = v - 1; b <= v + 1; b++)
        for (const j of m.get(k(a, b)) || [])
          if (i - j > 7 && Math.hypot(p[i][0] - p[j][0], p[i][1] - p[j][1]) < 13) hit = true;
    if (hit) n++;
    const c = k(u, v);
    if (!m.has(c)) m.set(c, []);
    m.get(c).push(i);
  }
  return n;
}
/** job: { id, way: [[x, z]...] (start, places to pass, goal), gmax, rmin, hair (null = none), zig, feet, y0, y1, armsA, armsB (directions of the roads that are there already), sideB (from which side it comes to the goal), shut: flags that stop it }. Shared: S smoothed heights, F flags (1 water never, 2 water, 4 closed, 8 a road) on the 20 m raster.
 *  zig: wanted number of hairpins on the last climb: it starts at one of `feet` and stays in a strip around the straight line from there, or it is laid down the slope from the goal by serpentine(). */
export function job(q, { S, F, n }) {
  const c = (u) => Math.min(n - 1.001, Math.max(0, (u + WORLD.half) / 20)),
    H = {
      at(x, z) {
        const u = c(x),
          v = c(z),
          i = u | 0,
          j = v | 0,
          f = u - i,
          g = v - j,
          k = j * n + i;
        return (S[k] * (1 - f) + S[k + 1] * f) * (1 - g) + (S[k + n] * (1 - f) + S[k + n + 1] * f) * g;
      },
    },
    fl = (x, z) => F[Math.round(c(z)) * n + Math.round(c(x))],
    near = (x, z, p, r = 70) => (x - p[0]) ** 2 + (z - p[1]) ** 2 < r * r,
    t0 = performance.now();
  const hit = (x, z, a, b) => {
    const f = fl(x, z) & q.shut,
      r = f & 4 ? 70 : 48;
    return !!f && !near(x, z, a, r) && !near(x, z, b, r);
  }; // landmarks (4) reach round the ends of the road that serves them
  const leg = (a, b, o) =>
      routeRoad(H, a, b, {
        margin: Math.min(1500, Math.max(600, 0.4 * Math.hypot(b[0] - a[0], b[1] - a[1]))),
        gmax: q.gmax,
        rmin: q.rmin ?? 45,
        tunnel: { max: 700, cost: 3 },
        wet: (x, z) => fl(x, z) & 3,
        mult: (x, z) => (fl(x, z) & 8 ? 4 : 1),
        ...o,
        hit: o.hit || ((x, z) => hit(x, z, a, b)),
      }),
    hairs = (r) => r.spans.filter((h) => h.k === 'H').length,
    way = q.way;
  const head = (p, end) => {
    const m = p.length,
      a = end ? p[m - 3] : p[0],
      b = end ? p[m - 1] : p[2],
      l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
  };
  const free = (arms, k) => arms && ((x, z) => arms.every((a) => (a[0] * x + a[1] * z) * k < 0.66)); // far enough from the roads that are there
  const into = q.sideB && ((x, z) => x * q.sideB[0] + z * q.sideB[1] < -0.5 && free(q.armsB, -1)(x, z)),
    place = way[way.length - 1],
    climbs = [];
  if (q.zig)
    for (const f of q.feet)
      for (const [w, g] of [
        [60, q.gmax],
        [75, 0.05],
        [120, 0.05],
      ]) {
        const r = leg(f, place, {
          gmax: g,
          hair: { r: 15, cost: 4 },
          margin: 500,
          y1: q.y1,
          endOk: into,
          mult: (x, z) => 1 + Math.max(0, off([f, place], x, z) - w) / 10,
        });
        if (r && !clash(r.pts)) climbs.push({ r, f, v: Math.min(q.zig, hairs(r)) });
      }
  if (q.zig)
    for (let a = 0; a < 16; a++) {
      const dir = [Math.cos((a * Math.PI) / 8), Math.sin((a * Math.PI) / 8)];
      if (!q.armsB || free(q.armsB, 1)(...dir))
        for (const side of [1, -1])
          for (const l of [70, 100, 140])
            for (const g of [0.045, 0.055]) {
              const r = serpentine(H, place, {
                dir,
                side,
                leg: l,
                g,
                n: q.zig,
                y: q.y1,
                cut: 9,
                bad: (x, z) => !!(fl(x, z) & 3) || (!!(fl(x, z) & q.shut) && !near(x, z, place)),
              });
              if (r && hairs(r) > 2 && !clash(r.pts)) climbs.push({ r, f: r.pts[0], v: Math.min(q.zig, hairs(r)) });
            }
    }
  climbs.sort((a, b) => b.v - a.v || a.r.pts.length - b.r.pts.length);
  const best = climbs.filter(
    (c, i) => !climbs.slice(0, i).some((d) => Math.hypot(d.f[0] - c.f[0], d.f[1] - c.f[1]) < 150),
  );
  /** The whole way: up to the foot of the last climb and then up it, or without such a climb. */
  const lay = (last, more = 1) => {
    const W = last ? [...way.slice(0, -1), last.f] : way,
      out = { pts: [], spans: [] };
    let s = 0,
      dir = null;
    const add = (r) => {
      for (const h of r.spans) out.spans.push({ ...h, s0: h.s0 + s, s1: h.s1 + s });
      out.pts.push(...(out.pts.length ? r.pts.slice(1) : r.pts));
      s += polyLen(r.pts);
      dir = head(r.pts, true);
    };
    for (let i = 1; i < W.length; i++) {
      const e = i === W.length - 1,
        zig = e && last,
        o = {
          startOk: i > 1 ? (x, z) => x * dir[0] + z * dir[1] > 0.6 : free(q.armsA, 1),
          dirB: zig ? head(last.r.pts) : null,
          endOk: e && !zig ? into : null,
          y0: i === 1 ? q.y0 : undefined,
          y1: e && !last ? q.y1 : undefined,
        };
      if (zig)
        o.hit = (x, z) =>
          hit(x, z, W[i - 1], W[i]) ||
          (!near(x, z, W[i]) && last.r.pts.some((p, k) => k % 3 === 0 && (p[0] - x) ** 2 + (p[1] - z) ** 2 < 1600));
      // the first course that does not touch itself; where there is none, one that comes to the goal from the other side or steeper
      let best = null,
        bv = 1e9;
      for (const [g, h] of [
        [1, 1],
        [0.92, 1],
        [0.85, 0.5],
        [1.1, 0.5],
      ]) {
        if (g > 1 && best) break;
        const r = leg(W[i - 1], W[i], {
          ...o,
          ...(g > 1 ? { cut: 13, endOk: o.endOk && free(q.armsB, -1) } : {}),
          gmax: q.gmax * g,
          hair: q.hair ? { r: 15, cost: q.hair * h * more } : null,
        });
        if (!r) {
          if (process.env.DBG)
            console.log(
              'none',
              q.id,
              i,
              g,
              (performance.now() - t0) | 0,
              W[i - 1].map(Math.round),
              W[i].map(Math.round),
            );
          if (zig) return null;
          continue;
        }
        if (process.env.DBG) console.log('leg', q.id, i, g, (performance.now() - t0) | 0);
        const v = clash(zig ? r.pts.concat(last.r.pts.slice(1)) : r.pts);
        if (v < bv) {
          bv = v;
          best = r;
        }
        if (!v) break;
      }
      if (!best) return null;
      add(best);
    }
    if (last) add(last.r);
    return { ...out, s };
  };
  // smoothed; when the course still comes back to itself: the next climb, then fewer and fewer hairpins
  let out = null,
    ov = 1e9;
  const take = (o) => {
    if (!o) return false;
    const raw = polyLen(o.pts);
    o.pts = fair(o.pts, q.rmin ? q.rmin * 1.1 : 15.5, { it: 200 });
    o.raw = raw;
    const v = clash(o.pts);
    if (v < ov) {
      ov = v;
      out = o;
    }
    return !v;
  };
  for (const more of [1, 3, 8, 25]) {
    if (best.slice(0, more > 1 ? 3 : 6).some((c) => take(lay(c, more))) || ((!out || ov) && take(lay(null, more))))
      break;
    if (!q.hair) break;
  }
  if (!out) return null;
  const k = polyLen(out.pts) / out.s;
  for (const h of out.spans) {
    h.s0 *= k;
    h.s1 *= k;
  }
  return {
    id: q.id,
    pts: out.pts,
    spans: out.spans,
    hairs: hairs(out),
    clash: clash(out.pts),
    rmin: minRadius(out.pts, 10),
    ms: Math.round(performance.now() - t0),
  };
}
