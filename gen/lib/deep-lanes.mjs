// Lanes into blocks that are too deep: where the next street is so far away that a third row of lots would have no access, a lane goes through the middle,
// from one street to another if there is one on both sides, otherwise as a dead end with a turning place. Works on the road graph (stage 45), needs the raw relief.
// The depth is a distance field over the whole city (cells of 8 m); after every new lane the field around it is brought up to date.
import { ROADS as R, NODE_KIND as K, NODE_CTRL as KC, ZONE_LIST, LU } from '../../core/constants.js';
import { SpatialGrid, segInt } from '../../core/geo.js';
import { hash01 } from '../../core/rng.js';
import { DISTRICTS, LANDMARKS } from '../../plan/masterplan.js';
/** Metres to the middle of the next street from which a place counts as too deep, by zone; [depth, width of the lane, share of the places kept free for schools, temples, hospitals]. */
export const DEEP = {
  RES_LOW: [36, 5, 0.2],
  SUBURB: [38, 5.5, 0.18],
  RES_MID: [41, 5.5, 0.2],
  OLDTOWN: [32, 4.2, 0.12],
  POOR: [31, 4.2, 0.1],
  HILLSIDE: [40, 4.8, 0.2],
  HERITAGE: [43, 4.2, 0.35],
  MIXED: [45, 5.5, 0.2],
  COMMERCIAL: [47, 5.5, 0.25],
  WATERFRONT: [50, 5.5, 0.35],
};
/** Patterns whose large blocks are meant to be like that. */ const FREE = new Set([
  'danchi_estate',
  'airport',
  'farm_rural',
  'resort_loop',
  'none',
  'hillside_contour',
  'vertical_ladder',
  'temple_town',
]);
const C = 8,
  M = 6000,
  O = 24000,
  cell = (v) => Math.min(M - 1, Math.max(0, Math.floor((v + O) / C)));
/** Exact distance to the nearest zero cell, in cells (two passes of lower envelopes). */
function field(D) {
  const f = new Float64Array(M),
    v = new Int32Array(M),
    z = new Float64Array(M + 1),
    pass = (at, step) => {
      for (let i = 0; i < M; i++) f[i] = D[at + i * step];
      let k = 0;
      v[0] = 0;
      z[0] = -1e20;
      z[1] = 1e20;
      for (let q = 1; q < M; q++) {
        let s;
        do {
          const p = v[k];
          s = (f[q] + q * q - f[p] - p * p) / (2 * q - 2 * p);
        } while (s <= z[k] && --k > -1);
        k++;
        v[k] = q;
        z[k] = s;
        z[k + 1] = 1e20;
      }
      k = 0;
      for (let q = 0; q < M; q++) {
        while (z[k + 1] < q) k++;
        const p = v[k];
        D[at + q * step] = (q - p) * (q - p) + f[p];
      }
    };
  for (let x = 0; x < M; x++) pass(x, M);
  for (let y = 0; y < M; y++) pass(y * M, 1);
  for (let i = 0; i < D.length; i++) D[i] = Math.sqrt(D[i]) * C;
  return D;
}
/** Main roads that end nowhere, a leftover of roads drawn past a junction or of a bridge that went: the piece behind the last junction goes. Returns the junctions they left. */
export function cutStubs(g, { most = 260 } = {}) {
  const N = g.nodes,
    E = g.edges,
    touched = new Set();
  let n = 0;
  for (const q of N) {
    if (q.edges.length !== 1 || Math.abs(q.x) > 23700 || Math.abs(q.z) > 23700) continue;
    const chain = [];
    let e = E[q.edges[0]],
      at = q,
      L = 0,
      ok = true;
    for (;;) {
      if (e.dist > 0 || e.cls < R.TRUNK || e.cls === R.MOUNTAIN || e.x?.foot || chain.length > 12) {
        ok = false;
        break;
      }
      chain.push(e);
      L += g.length(e);
      at = N[e.a === at.id ? e.b : e.a];
      if (at.edges.length !== 2) break;
      e = E[at.edges.find((i) => i !== e.id)];
      if (!e) {
        ok = false;
        break;
      }
    }
    if (!ok || at.edges.length < 3 || L > (chain[0].cls === R.INDUSTRIAL ? 60 : most)) continue;
    for (const f of chain) g.removeEdge(f);
    touched.add(at.id);
    n += chain.length;
  }
  return { nodes: touched, n };
}
/** Adds the lanes. region: only there; edge(e) decides whether an edge takes part (alive). Returns { edges: new edges, nodes: Set of touched node ids, n: { through, ends, kept, failed } }. */
export function deepLanes(ctx, g, { region = null, max = 1e9, turn = true } = {}) {
  const H = ctx.height('terrain_raw.f32'),
    W = ctx.readArr('water_mask.u8'),
    Z = ctx.readArr('zones.u8'),
    E = g.edges,
    N = g.nodes,
    key = ZONE_LIST.map((q) => q.key),
    lim = Float32Array.from(key.map((k) => DEEP[k]?.[0] || 0)),
    D = new Float32Array(M * M).fill(1e12),
    half = (e) => e.w / 2 + Math.max(e.swL, e.swR);
  const zone = (x, z) =>
      Z[
        Math.min(LU.n - 1, Math.max(0, Math.floor((z + O) / LU.res))) * LU.n +
          Math.min(LU.n - 1, Math.max(0, Math.floor((x + O) / LU.res)))
      ],
    wet = (x, z) => W[Math.round((z + O) / 10) * 4801 + Math.round((x + O) / 10)] > 0;
  const pat = new Map(DISTRICTS.map((d) => [d.id, d.pat])),
    DI = ctx.has('district.u16') ? ctx.readArr('district.u16') : null,
    dist = (x, z) => (DI ? DI[Math.floor((z + O) / LU.res) * LU.n + Math.floor((x + O) / LU.res)] : 0);
  const street = (e) => !e.dead && e.st !== 'T' && e.lvl === 0 && e.cls >= R.TRUNK,
    S = new SpatialGrid(48),
    still = new SpatialGrid(80),
    put = (e) => {
      for (let i = 1; i < e.pts.length; i++) {
        const a = e.pts[i - 1],
          b = e.pts[i];
        S.insert(
          { e, a: [a[0], a[2]], b: [b[0], b[2]] },
          Math.min(a[0], b[0]),
          Math.min(a[2], b[2]),
          Math.max(a[0], b[0]),
          Math.max(a[2], b[2]),
        );
      }
    },
    wall = (a, b, h) =>
      still.insert(
        { a, b, h },
        Math.min(a[0], b[0]) - h,
        Math.min(a[1], b[1]) - h,
        Math.max(a[0], b[0]) + h,
        Math.max(a[1], b[1]) + h,
      );
  for (const e of E) {
    if (e.dead || e.st === 'T') continue;
    if (!street(e)) {
      for (let i = 1; i < e.pts.length; i++)
        wall([e.pts[i - 1][0], e.pts[i - 1][2]], [e.pts[i][0], e.pts[i][2]], half(e) + 2);
      continue;
    }
    put(e);
    for (let i = 1; i < e.pts.length; i++) {
      const a = e.pts[i - 1],
        b = e.pts[i],
        n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[2] - a[2]) / 6));
      for (let k = 0; k <= n; k++)
        D[cell(a[2] + ((b[2] - a[2]) * k) / n) * M + cell(a[0] + ((b[0] - a[0]) * k) / n)] = 0;
    }
  }
  if (ctx.has('rail.json'))
    for (const l of ctx.readJSON('rail.json').lines) {
      for (let i = 1; i < l.pts.length; i++)
        if (l.st[i - 1] !== 'T')
          wall([l.pts[i - 1][0], l.pts[i - 1][2]], [l.pts[i][0], l.pts[i][2]], ((l.tracks || 1) * 4.4) / 2 + 2);
      for (const s of l.stations || [])
        if (s.kind !== 'under' && s.name) {
          const ux = Math.sin(s.yaw || 0),
            uz = Math.cos(s.yaw || 0),
            q = (s.len || 120) / 2;
          void ux;
          void uz;
          wall([s.x - 1, s.z], [s.x + 1, s.z], Math.min(60, q * 0.5));
        }
    }
  field(D);
  const mark = (x, z) => {
      const r = 70;
      for (let j = cell(z - r); j <= cell(z + r); j++)
        for (let i = cell(x - r); i <= cell(x + r); i++) {
          const d = Math.hypot(i * C + C / 2 - O - x, j * C + C / 2 - O - z),
            q = j * M + i;
          if (d < D[q]) D[q] = d;
        }
    },
    lay = (p) => {
      let x0 = 1e9,
        x1 = -1e9,
        z0 = 1e9,
        z1 = -1e9;
      for (const q of p) {
        x0 = Math.min(x0, q[0]);
        x1 = Math.max(x1, q[0]);
        z0 = Math.min(z0, q[1]);
        z1 = Math.max(z1, q[1]);
      }
      const r = 150;
      for (let j = cell(z0 - r); j <= cell(z1 + r); j++)
        for (let i = cell(x0 - r); i <= cell(x1 + r); i++) {
          const x = i * C + C / 2 - O,
            z = j * C + C / 2 - O,
            q = j * M + i;
          let m = D[q];
          for (let k = 1; k < p.length; k++) {
            const a = p[k - 1],
              b = p[k],
              dx = b[0] - a[0],
              dz = b[1] - a[1],
              t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1))),
              d = Math.hypot(a[0] + dx * t - x, a[1] + dz * t - z);
            if (d < m) m = d;
          }
          D[q] = m;
        }
      return [x0, z0, x1, z1];
    };
  const depth = (x, z) => D[cell(z) * M + cell(x)],
    sites = LANDMARKS.map((l) => [l.x, l.z, Math.hypot(l.w || 0, l.d || 0) / 2 + 12]),
    deep = (x, z) => {
      const l = lim[zone(x, z)];
      return l && D[cell(z) * M + cell(x)] > l ? l : 0;
    };
  /** Places that are too deep and deeper than their neighbours, deepest first. */
  const peaks = (x0, z0, x1, z1) => {
    const o = [];
    for (let j = Math.max(1, cell(z0)); j <= Math.min(M - 2, cell(z1)); j++)
      for (let i = Math.max(1, cell(x0)); i <= Math.min(M - 2, cell(x1)); i++) {
        const q = j * M + i,
          d = D[q];
        if (d < 31 || d > 400) continue;
        const x = i * C + C / 2 - O,
          z = j * C + C / 2 - O;
        if (!deep(x, z)) continue;
        if (
          d < D[q - 1] ||
          d < D[q + 1] ||
          d < D[q - M] ||
          d < D[q + M] ||
          d < D[q - M - 1] ||
          d < D[q - M + 1] ||
          d < D[q + M - 1] ||
          d < D[q + M + 1]
        )
          continue;
        o.push([d, x, z]);
      }
    return o.sort((a, b) => b[0] - a[0]);
  };
  const FAR = 210,
    minor = (e) => e.dist > 0,
    open = (e) =>
      minor(e) &&
      e.st === 'G' &&
      !e.x?.lc &&
      !e.x?.foot &&
      (e.cls === R.INDUSTRIAL || (e.cls >= R.COLLECTOR && e.cls <= R.ALLEY)) &&
      e.lf + e.lb > 0;
  /** First street seen from a place in one direction: { e, s, d, x, z, q (node, when the lane ends in a junction that is there) } or null when something is in the way. */
  const look = (x, z, f) => {
    const ux = Math.cos(f),
      uz = Math.sin(f),
      b = [x + ux * FAR, z + uz * FAR],
      a = [x, z];
    let best = null;
    S.query(Math.min(x, b[0]), Math.min(z, b[1]), Math.max(x, b[0]), Math.max(z, b[1]), (t) => {
      if (t.e.dead) return;
      const h = segInt(a, b, t.a, t.b);
      if (h && (!best || h.t < best.t)) best = { t: h.t, seg: t };
    });
    if (!best) return null;
    const d = best.t * FAR,
      { e, a: p, b: q } = best.seg,
      hx = x + ux * d,
      hz = z + uz * d;
    if (d < 14 || !open(e)) return null;
    const l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1,
      sin = Math.abs(ux * (q[1] - p[1]) - uz * (q[0] - p[0])) / l;
    if (sin < 0.82) return null;
    let s = 0,
      L = 0;
    for (let i = 1; i < e.pts.length; i++) {
      const u = e.pts[i - 1],
        v = e.pts[i],
        k = Math.hypot(v[0] - u[0], v[2] - u[2]);
      if (u[0] === p[0] && u[2] === p[1] && v[0] === q[0] && v[2] === q[1]) s = L + Math.hypot(hx - p[0], hz - p[1]);
      L += k;
    }
    let node = null;
    if (s < 15 || L - s < 15) {
      node = N[s < L - s ? e.a : e.b];
      if (
        node.kind === K.ROUNDABOUT ||
        node.ctrl === KC.SIGNAL ||
        node.edges.length !== 3 ||
        Math.hypot(node.x - hx, node.z - hz) > 16
      )
        return null;
      const vx = x - node.x,
        vz = z - node.z,
        vl = Math.hypot(vx, vz);
      for (const i of node.edges) {
        const f2 = E[i];
        if (f2.dead || !open(f2)) return null;
        const P = f2.a === node.id ? f2.pts : f2.pts.slice().reverse();
        let k = 1;
        while (k < P.length - 1 && Math.hypot(P[k][0] - node.x, P[k][2] - node.z) < 6) k++;
        const wx = P[k][0] - node.x,
          wz = P[k][2] - node.z;
        if ((wx * vx + wz * vz) / (Math.hypot(wx, wz) * vl || 1) > 0.5) return null;
      }
    }
    const ex = node ? node.x : hx,
      ez = node ? node.z : hz,
      n = Math.ceil(d / 8);
    let ok = true,
      sum = 0,
      y0 = H.at(x, z);
    for (let i = 1; i <= n; i++) {
      const px = x + ((ex - x) * i) / n,
        pz = z + ((ez - z) * i) / n,
        y = H.at(px, pz);
      if (Math.abs(y - y0) > 0.14 * (d / n) + 0.15) return null;
      y0 = y;
      if (!lim[zone(px, pz)] && i < n - 1) return null;
      if (wet(px, pz)) return null;
      const dd = depth(px, pz),
        rest = d - (d * i) / n;
      if (dd < Math.min(15, rest * 0.62 - 6)) return null;
      sum += dd;
    }
    still.query(Math.min(x, ex) - 4, Math.min(z, ez) - 4, Math.max(x, ex) + 4, Math.max(z, ez) + 4, (t) => {
      if (!ok) return;
      if (segInt([x, z], [ex, ez], t.a, t.b)) ok = false;
      else
        for (const [u, v] of [
          [
            t.a,
            [
              [x, z],
              [ex, ez],
            ],
          ],
          [
            t.b,
            [
              [x, z],
              [ex, ez],
            ],
          ],
          [
            [x, z],
            [t.a, t.b],
          ],
          [
            [ex, ez],
            [t.a, t.b],
          ],
        ]) {
          const dx = v[1][0] - v[0][0],
            dz = v[1][1] - v[0][1],
            w = Math.max(0, Math.min(1, ((u[0] - v[0][0]) * dx + (u[1] - v[0][1]) * dz) / (dx * dx + dz * dz || 1)));
          if (Math.hypot(v[0][0] + dx * w - u[0], v[0][1] + dz * w - u[1]) < t.h + 4) ok = false;
        }
    });
    if (!ok) return null;
    for (const [sx, sz, r] of sites) {
      const dx = ex - x,
        dz = ez - z,
        w = Math.max(0, Math.min(1, ((sx - x) * dx + (sz - z) * dz) / (dx * dx + dz * dz || 1)));
      if (Math.hypot(x + dx * w - sx, z + dz * w - sz) < r) return null;
    }
    return { e, s, d: Math.hypot(ex - x, ez - z), x: ex, z: ez, q: node, f: Math.atan2(ez - z, ex - x), sum, sin };
  };
  const n = { through: 0, ends: 0, kept: 0, failed: 0 },
    fresh = [],
    nodes = new Set(),
    touch = (q) => nodes.add(q.id);
  /** The node at the end of a new lane. */ const dock = (h) => {
    if (h.q) {
      touch(h.q);
      if (h.q.kind <= K.END) h.q.kind = K.JUNCTION;
      return h.q;
    }
    const r = g.splitEdge(h.e, h.s);
    r.node.kind = K.JUNCTION;
    r.node.ctrl = KC.STOP;
    for (const e of [r.e1, r.e2]) {
      put(e);
      fresh.push(e);
      touch(N[e.a]);
      touch(N[e.b]);
    }
    return r.node;
  };
  const build = (x, z, l) => {
    const zk = key[zone(x, z)],
      w0 = DEEP[zk][1],
      T = 24,
      A = [];
    for (let k = 0; k < T; k++) {
      const h = look(x, z, (k * 2 * Math.PI) / T);
      if (h) A.push(h);
    }
    if (!A.length) return null;
    let best = null;
    const val = (a, b) => {
      const L = a.d + b.d,
        t = Math.abs(((a.f - b.f + 3 * Math.PI) % (2 * Math.PI)) - Math.PI);
      /* angle between the two halves: pi = straight */ if (
        t < 2.5 ||
        L > 330 ||
        L < 30 ||
        a.e === b.e ||
        (a.q && a.q === b.q)
      )
        return 0;
      return ((a.sum + b.sum) * 8 * (0.55 + 0.45 * Math.cos(Math.PI - t)) * a.sin * b.sin) / (L + 55);
    };
    const near = (h) => {
      const o = [h];
      for (const t of [-0.17, -0.12, -0.08, -0.04, 0.04, 0.08, 0.12, 0.17]) {
        const q = look(x, z, h.f + t);
        if (q) o.push(q);
      }
      return o;
    };
    for (let i = 0; i < A.length; i++)
      for (let j = i + 1; j < A.length; j++) {
        const v = val(A[i], A[j]);
        if (v > (best?.v || 0)) best = { v, a: A[i], b: A[j] };
      }
    if (best) {
      for (const a of near(best.a))
        for (const b of near(best.b)) {
          const v = val(a, b);
          if (v > best.v) best = { v, a, b };
        }
      const { a, b } = best,
        t = Math.abs(((a.f - b.f + 3 * Math.PI) % (2 * Math.PI)) - Math.PI),
        pts =
          t > 3.06
            ? [
                [a.x, a.z],
                [b.x, b.z],
              ]
            : [
                [a.x, a.z],
                [x, z],
                [b.x, b.z],
              ];
      const na = dock(a);
      if (b.e.dead) {
        /* both ends on one street that has just been cut */ const f = fresh.slice(-2).find((e) => !e.dead);
        void f;
      }
      const nb = b.e.dead ? null : dock(b);
      if (nb) {
        const e = g.addEdge(
          na,
          nb,
          R.LANE,
          pts.map((p) => [p[0], 0, p[1]]),
          { w: w0, lf: 1, lb: 1, swL: 0, swR: 0, dist: a.e.dist },
        );
        put(e);
        fresh.push(e);
        touch(na);
        touch(nb);
        n.through++;
        return pts;
      }
    }
    if (best) return null; // a dead end from the nearest street, a little beyond the middle
    A.sort((p, q) => p.d / p.sin - q.d / q.sin);
    const a = A[0];
    if (a.d > 170 || a.d < 24) return null;
    const ux = Math.cos(a.f),
      uz = Math.sin(a.f);
    let more = 0;
    for (let k = 4; k <= Math.min(60, a.d); k += 4) {
      const px = x - ux * k,
        pz = z - uz * k;
      if (
        depth(px, pz) < l * 0.72 ||
        !lim[zone(px, pz)] ||
        wet(px, pz) ||
        Math.abs(H.at(px, pz) - H.at(px + ux * 4, pz + uz * 4)) > 0.55
      )
        break;
      let ok = true;
      still.query(px - 12, pz - 12, px + 12, pz + 12, () => {
        ok = false;
      });
      if (!ok) break;
      more = k;
    }
    const p = [x - ux * more, z - uz * more],
      na = dock(a),
      end = g.addNode(p[0], p[1], 0, K.END),
      e = g.addEdge(
        na,
        end,
        R.LANE,
        [
          [a.x, 0, a.z],
          [p[0], 0, p[1]],
        ],
        { w: w0, lf: 1, lb: 1, swL: 0, swR: 0, dist: a.e.dist, x: turn && a.d + more > 34 ? { turn: 1 } : null },
      );
    put(e);
    fresh.push(e);
    touch(na);
    touch(end);
    n.ends++;
    return [[a.x, a.z], p];
  };
  let todo = region ? peaks(region.x0, region.z0, region.x1, region.z1) : peaks(-O, -O, O, O);
  const first = todo.length;
  let left = max;
  for (let round = 0; round < 9 && todo.length && left > 0; round++) {
    const boxes = [];
    for (const [d0, x, z] of todo) {
      const l = deep(x, z),
        d = depth(x, z);
      if (!l || d < d0 * 0.6 - 4 || FREE.has(pat.get(dist(x, z)))) continue;
      if (
        round === 0 &&
        d < l * 1.85 &&
        hash01(Math.round(x / 40) + 4801, Math.round(z / 40), 45) < DEEP[key[zone(x, z)]][2]
      ) {
        mark(x, z);
        n.kept++;
        continue;
      }
      const p = build(x, z, l);
      if (p) {
        left--;
        boxes.push(lay(p));
      } else {
        mark(x, z);
        n.failed++;
        boxes.push([x - 60, z - 60, x + 60, z + 60]);
      }
    }
    todo = [];
    const seen = new Set();
    for (const b of boxes)
      for (const q of peaks(b[0] - 90, b[1] - 90, b[2] + 90, b[3] + 90)) {
        const k = q[1] * 1e6 + q[2];
        if (!seen.has(k)) {
          seen.add(k);
          todo.push(q);
        }
      }
    todo.sort((a, b) => b[0] - a[0]);
  }
  return { edges: fresh.filter((e) => !e.dead), nodes, n: { places: first, ...n } };
}
