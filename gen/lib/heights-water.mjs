// What the roads must know about the water: the mask with every brook closed (its centre line, node by node), the level, and the lowest deck that lets the flood through.
import { HM } from '../../core/constants.js';
import { segInt, SpatialGrid } from '../../core/geo.js';
const n = HM.n,
  h = 24000,
  HI = (v) => Math.max(0, Math.min(n - 1, Math.round((v + h) / 10)));
/** High water between two points of a river: dike minus freeboard, 3.4 m of flood in a concrete channel, the flat ground beside a natural river (as in verify/checks/rivers.mjs). */
const flood = (r, p) =>
  p.cs === 'levee' || p.cs === 'wall' || p.cs === 'mouth'
    ? Math.min(p.crestL ?? 1e9, p.crestR ?? 1e9) - 1.5
    : p.cs === 'trench'
      ? p.bed + 3.4
      : r.kind === 'canal' || p.cs === 'canal'
        ? p.level + 0.4
        : p.level + (p.fh || 0);
/** { W, WL, LOW, CL }: water_mask and water_level with the centre lines of the rivers filled in (streams narrower than the grid have gaps in the mask), lowest height of a road deck per wet
 *  node (-1e9 where nothing is known), CL = 1 for the nodes of a centre line. */
export function roadWater(ctx) {
  const W = ctx.readArr('water_mask.u8'),
    WL = ctx.readArr('water_level.f32'),
    LOW = new Float32Array(n * n).fill(-1e9),
    CL = new Uint8Array(n * n),
    rv = ctx.readJSON('rivers.json').rivers;
  for (const r of rv) {
    if (r.arm) continue;
    for (let i = 1; i < r.pts.length; i++) {
      const a = r.pts[i - 1],
        b = r.pts[i],
        l = Math.hypot(b.x - a.x, b.z - a.z) || 1,
        X = (b.x - a.x) / l,
        Z = (b.z - a.z) / l;
      if (a.lake || Math.max(Math.abs(a.x), Math.abs(a.z)) > h - 10) continue;
      const hw = Math.max(flood(r, a), flood(r, b)),
        w = Math.max(a.w, b.w),
        low = hw < 1e8 ? hw + 0.75 + Math.min(2.2, Math.max(0.5, 0.06 * w)) : -1e9;
      const set = (i0, j0, y) => {
        const k = j0 * n + i0;
        if (!W[k]) {
          W[k] = r.kind === 'canal' ? 4 : 2;
          WL[k] = y;
        }
        CL[k] = 1;
      };
      let pi = -1,
        pj = -1;
      for (let s = 0; s <= l; s += 2) {
        const x = a.x + X * s,
          z = a.z + Z * s,
          I = HI(x),
          J = HI(z),
          y = a.level + ((b.level - a.level) * s) / l;
        if (pi >= 0 && I !== pi && J !== pj) set(I, pj, y);
        /* no way through between two nodes */ set(I, J, y);
        pi = I;
        pj = J;
        for (let e = -w / 2 - 5; e <= w / 2 + 5; e += 5) {
          const k = HI(z - X * e) * n + HI(x + Z * e);
          if (W[k] === 2 || W[k] === 4) LOW[k] = Math.max(LOW[k], low);
        }
      }
    }
  }
  return { W, WL, LOW, CL, rv };
}
/** Edges on the ground that cross the centre line of a river. */
export function overRivers(g, rv, test) {
  const S = new SpatialGrid(200),
    o = new Set();
  for (const r of rv) {
    if (r.arm) continue;
    for (let i = 1; i < r.pts.length; i++) {
      const a = r.pts[i - 1],
        b = r.pts[i];
      if (!a.lake)
        S.insert(
          [
            [a.x, a.z],
            [b.x, b.z],
          ],
          Math.min(a.x, b.x),
          Math.min(a.z, b.z),
          Math.max(a.x, b.x),
          Math.max(a.z, b.z),
        );
    }
  }
  g.edges.forEach((e, i) => {
    if (e.dead || !test(e)) return;
    for (let k = 1; k < e.pts.length && !o.has(i); k++) {
      const a = [e.pts[k - 1][0], e.pts[k - 1][2]],
        b = [e.pts[k][0], e.pts[k][2]];
      S.query(Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1]), (s) => {
        if (!o.has(i) && segInt(a, b, s[0], s[1])) o.add(i);
      });
    }
  });
  return o;
}
/** Dead ends that run out into a river stop before its edge. */
export function shorten(g, rv, flat) {
  const S = new SpatialGrid(200);
  for (const r of rv)
    for (let i = 1; i < r.pts.length; i++) {
      const a = r.pts[i - 1],
        b = r.pts[i],
        m = Math.max(a.w, b.w) / 2 + 6;
      if (!a.lake)
        S.insert(
          [a, b],
          Math.min(a.x, b.x) - m,
          Math.min(a.z, b.z) - m,
          Math.max(a.x, b.x) + m,
          Math.max(a.z, b.z) + m,
        );
    }
  const depth = (x, z) => {
    let d = 1e9;
    S.query(x, z, x, z, ([a, b]) => {
      const dx = b.x - a.x,
        dz = b.z - a.z,
        t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz || 1)));
      d = Math.min(d, Math.hypot(x - a.x - dx * t, z - a.z - dz * t) - (a.w + (b.w - a.w) * t) / 2);
    });
    return d;
  };
  let c = 0;
  for (const e of g.edges) {
    if (e.dead || !flat(e) || !e.dist || e.st === 'B') continue;
    for (const end of [0, 1]) {
      const q = g.nodes[end ? e.b : e.a];
      if (q.edges.length !== 1 || (end ? e.tb : e.ta) > 0) continue;
      const need = e.w / 2 + 4.5;
      /* room for the bank path and for the pier of a railway bridge */ const p = end
        ? e.pts.slice().reverse()
        : e.pts.slice();
      let L = 0,
        at = -1,
        u = null,
        best = 0.4,
        done = false,
        wet = depth(q.x, q.z) < 1;
      const T = polyLen3(p) - (end ? e.ta : e.tb) - 5;
      for (let i = 1; i < p.length && !done; i++) {
        const a = p[i - 1],
          b = p[i],
          l = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1e-9;
        for (let s = 0; s < l; s += 0.5) {
          if (L + s > T || (!wet && L + s > 12)) {
            done = true;
            break;
          }
          const x = a[0] + ((b[0] - a[0]) * s) / l,
            z = a[2] + ((b[2] - a[2]) * s) / l;
          const w = depth(x, z);
          if (w < 0.6) {
            wet = true;
            at = -1;
            best = 0.6;
          }
          if (w > best) {
            best = Math.min(w, need - 0.01);
            at = i;
            u = [x, a[1] + ((b[1] - a[1]) * s) / l, z];
            if (w >= need && wet && L + s > 12) {
              done = true;
              break;
            }
          }
        }
        L += l;
      }
      if (at < 0 || !wet) continue;
      const r = [u, ...p.slice(at).filter((v) => Math.hypot(v[0] - u[0], v[2] - u[2]) > 0.05)];
      if (r.length < 2) continue;
      e.pts = end ? r.reverse() : r;
      q.x = u[0];
      q.z = u[2];
      q.y = u[1];
      c++;
    }
  }
  return c;
}
const polyLen3 = (p) => {
  let s = 0;
  for (let i = 1; i < p.length; i++) s += Math.hypot(p[i][0] - p[i - 1][0], p[i][2] - p[i - 1][2]);
  return s;
};
