// The finished road surface as geometry: what lies on the ground (or on a deck) between the trims of an edge and inside a junction. For verify/checks/{alignment,junctions,profile}.mjs.
// Everything comes from net.skt and junctions.skt; ribbons are swept here again, nothing is taken from the generator.
import { parallel, sharedArr } from '../../gen/lib/parallel.mjs';
import { ROADS as R } from '../../core/constants.js';
const KERNEL = new URL('./roadgeom-kernel.mjs', import.meta.url),
  { hypot, abs, max, min } = Math;

export const isMain = (e) => e.cls >= R.TRUNK && e.dist === 0; // main road of stage 20 and foot of a ramp, everything else is a minor street of stage 40
export const onFoot = (c) => c === R.PEDESTRIAN || c === R.STAIR;
/** Outline of a junction, corner sidewalks included: arm after arm (ascending angle) its end line, then the lot side of the corner. J: arrays of junctions.skt. */
export function outline(g, J, n) {
  const A = n.edges
      .map((i, k) => {
        const e = g.edges[i],
          st = e.a === n.id,
          p = e.pts,
          m = p.length,
          a = st ? p[0] : p[m - 1],
          b = st ? p[1] : p[m - 2],
          l = hypot(b[0] - a[0], b[2] - a[2]) || 1,
          dx = (b[0] - a[0]) / l,
          dz = (b[2] - a[2]) / l;
        return {
          k,
          dx,
          dz,
          t: st ? e.ta : e.tb,
          L: e.w / 2 + (st ? e.swL : e.swR),
          R: e.w / 2 + (st ? e.swR : e.swL),
          f: Math.atan2(dz, dx),
        };
      })
      .sort((a, b) => a.f - b.f || a.k - b.k),
    o = [];
  A.forEach((a, i) => {
    const at = (u) => [n.x + a.dx * a.t - a.dz * u, n.z + a.dz * a.t + a.dx * u],
      b = A[(i + 1) % A.length];
    o.push(at(-a.L), at(a.R));
    const c = J.aoff[n.id] + a.k,
      q = [];
    for (let v = J.coff[c]; v < J.coff[c + 1]; v++) q.push([J.C[v * 2], J.C[v * 2 + 1]]);
    void b;
    o.push(...q.reverse());
  });
  return o;
}
/** Flat arrays of all ribbons and junction outlines for the worker threads. */
export function surfaces(g, J) {
  const E = g.edges,
    N = g.nodes,
    off = sharedArr(Uint32Array, E.length + 1),
    pts = [],
    hw = sharedArr(Float32Array, E.length * 4),
    ends = sharedArr(Int32Array, E.length * 2),
    poly = (n) => J.off[n.id + 1] > J.off[n.id],
    fold = [];
  for (const e of E) {
    ends[e.id * 2] = e.a;
    ends[e.id * 2 + 1] = e.b;
    hw.set([e.w / 2, e.w / 2 + e.swL, e.w / 2 + e.swR, e.lvl], e.id * 4);
    const p = ribbon(g, e, poly);
    if (p) {
      for (const q of p) pts.push(q[0], q[1], q[2], q[3], q[4]);
      for (const [k, side, d] of [
        [0, 1, e.w / 2],
        [1, 1, e.w / 2 + e.swL],
        [0, -1, e.w / 2],
        [1, -1, e.w / 2 + e.swR],
      ])
        for (let i = 1; i < p.length; i++) {
          const a = p[i - 1],
            b = p[i],
            dx = b[0] - a[0],
            dz = b[1] - a[1],
            l = hypot(dx, dz),
            v = ((dx + (b[3] - a[3]) * d * side) * dx + (dz + (b[4] - a[4]) * d * side) * dz) / l;
          if (v < -0.05) fold.push({ e, k, x: b[0], z: b[1], by: -v });
        }
    }
    off[e.id + 1] = pts.length / 5;
  }
  const P = sharedArr(Float64Array, pts.length);
  P.set(pts);
  const no = sharedArr(Uint32Array, N.length + 1),
    q = [],
    ny = sharedArr(Float64Array, N.length);
  N.forEach((n) => {
    ny[n.id] = n.y;
    if (poly(n)) for (const v of outline(g, J, n)) q.push(v[0], v[1]);
    no[n.id + 1] = q.length / 2;
  });
  const Q = sharedArr(Float64Array, q.length);
  Q.set(q);
  const co = sharedArr(Uint32Array, J.off.length),
    C = sharedArr(Float64Array, J.P.length);
  co.set(J.off);
  C.set(J.P);
  return { shared: { off, P, hw, ends, no, Q, co, C, ny }, fold };
}
/** Points [x, z, y, nx, nz] between the trims; n = left normal, scaled so that an offset line keeps its distance. Null when the two junctions meet. */
export function ribbon(g, e, poly) {
  const p = [],
    s = [];
  let L = 0;
  for (const q of e.pts) {
    const o = p[p.length - 1],
      l = o ? hypot(q[0] - o[0], q[2] - o[2]) : 0;
    if (o && l < 1e-4) continue;
    L += l;
    p.push(q);
    s.push(L);
  }
  if (L - e.ta - e.tb < 0.02 || p.length < 2) return null;
  const at = (d) => {
      let i = 1;
      while (i < p.length - 1 && s[i] < d) i++;
      const f = (d - s[i - 1]) / (s[i] - s[i - 1]);
      return p[i - 1].map((v, k) => v + (p[i][k] - v) * f);
    },
    o = [at(e.ta)];
  for (let i = 1; i < p.length - 1; i++) if (s[i] > e.ta + 1e-3 && s[i] < L - e.tb - 1e-3) o.push(p[i]);
  o.push(at(L - e.tb));
  const dir = (a, b) => {
      const l = hypot(b[0] - a[0], b[2] - a[2]) || 1;
      return [(b[0] - a[0]) / l, (b[2] - a[2]) / l];
    },
    joint = (n, own, at0) => {
      const N = g.nodes[n];
      if (N.edges.length !== 2 || poly(N)) return own;
      const f = g.edges[N.edges[0] === e.id ? N.edges[1] : N.edges[0]],
        q = f.pts,
        d = f.a === n ? dir(q[0], q[1]) : dir(q[q.length - 1], q[q.length - 2]);
      return at0 ? [-d[0], -d[1]] : d;
    };
  return o.map((q, i) => {
    const n = o.length,
      u = i ? dir(o[i - 1], q) : e.ta > 0 ? dir(o[0], o[1]) : joint(e.a, dir(o[0], o[1]), true),
      v =
        i < n - 1 ? dir(q, o[i + 1]) : e.tb > 0 ? dir(o[n - 2], o[n - 1]) : joint(e.b, dir(o[n - 2], o[n - 1]), false);
    let nx = u[1] + v[1],
      nz = -u[0] - v[0];
    const l = hypot(nx, nz) || 1;
    nx /= l;
    nz /= l;
    const own = i < n - 1 ? v : u,
      c = max(0.4, nx * own[1] - nz * own[0]);
    return [q[0], q[2], q[1], nx / c, nz / c];
  });
}
/** Every place where two pieces of road (ribbons or junctions, sidewalks included) lie on each other with less height between them than room[class of the lower one].
 *  Returns [{ a, b, area, black, x, z, dy }]: a, b = [edge id, -1] or [-1, node id], black = part of the area in which the two carriageways lie on each other. */
export async function lyingOn(S, threads, { least = 0.05 } = {}) {
  const strip = 1000,
    jobs = Array.from({ length: 48 }, (_, i) => ({
      k: 'lap',
      x0: -24000 + i * strip,
      x1: -24000 + (i + 1) * strip,
      first: i === 0,
      last: i === 47,
    })),
    out = await parallel(KERNEL, jobs, { shared: S, threads }),
    M = new Map(),
    E = S.off.length - 1;
  for (const r of out)
    for (let i = 0; i < r.length; i += 7) {
      const k = r[i] * 2e6 + r[i + 1],
        q = M.get(k);
      if (!q)
        M.set(k, {
          a: r[i],
          b: r[i + 1],
          area: r[i + 2],
          black: r[i + 3],
          x: r[i + 4],
          z: r[i + 5],
          dy: r[i + 6],
          top: r[i + 2],
        });
      else {
        q.area += r[i + 2];
        q.black += r[i + 3];
        if (r[i + 2] > q.top) {
          q.top = r[i + 2];
          q.x = r[i + 4];
          q.z = r[i + 5];
          q.dy = r[i + 6];
        }
      }
    }
  const id = (v) => (v < E ? [v, -1] : [-1, v - E]);
  return [...M.values()]
    .filter((q) => q.area > least)
    .map((q) => ({ ...q, a: id(q.a), b: id(q.b) }))
    .sort((p, q) => q.area - p.area);
}
