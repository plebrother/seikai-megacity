// Land that is left over between the houses of a block (extras `ground`, no lot, yard or park on it): small trees, bushes, flower beds and benches on lawns, weeds and crates on bare earth,
// pots, bicycles and small cars along the walls on paving. Placed at run time from the tile alone: a jittered grid in world coordinates, so every cell gives the same result.
import { ZONES as Z } from '../../core/constants.js';
import { hash01, hashN } from '../../core/rng.js';
import { openGround, groundAt } from '../../core/ground.js';
import { LANDMARKS } from '../../plan/masterplan.js';
const S = 6.2,
  BIN = 16,
  MAX = 95,
  NOT = new Set(
    [Z.WATER, Z.AIRPORT, Z.PORT, Z.RAILYARD, Z.FOREST, Z.RIVERSIDE, Z.PARK, Z.FARM, Z.WATERFRONT].filter(
      (v) => v !== undefined,
    ),
  ),
  HARD = new Set([Z.CBD, Z.VERTICAL, Z.INDUSTRIAL].filter((v) => v !== undefined)),
  OLD = new Set([Z.OLDTOWN, Z.HERITAGE, Z.POOR]);
const segD = (x, z, ax, az, bx, bz) => {
  const dx = bx - ax,
    dz = bz - az,
    t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(x - ax - dx * t, z - az - dz * t);
};
/** Things of the tile that need no distance of their own here, or are treated by name. */
const KNOWN = new Set([
  'edges',
  'nodes',
  'near',
  'nb',
  'ground',
  'railnear',
  'spans',
  'holes',
  'streetscape',
  'kerb_busy',
  'lane_closed',
  'parkareas',
  'park_plan',
  'parkland',
  'clearings',
  'stations',
  'sshedge',
]);
/** Everything solid near the cell as rectangles [x, z, cos, sin, half w, half d, lot] and lines [ax, az, bx, bz, half width], sorted into bins. */
function solids(t) {
  const G = new Map(),
    x0 = t.x0 - 14,
    z0 = t.z0 - 14,
    x1 = t.x1 + 14,
    z1 = t.z1 + 14,
    put = (ax, az, bx, bz, v) => {
      if (bx < x0 || ax > x1 || bz < z0 || az > z1) return;
      for (let i = Math.floor(Math.max(ax, x0) / BIN); i <= Math.floor(Math.min(bx, x1) / BIN); i++)
        for (let j = Math.floor(Math.max(az, z0) / BIN); j <= Math.floor(Math.min(bz, z1) / BIN); j++) {
          const k = i * 65537 + j;
          (G.get(k) || G.set(k, []).get(k)).push(v);
        }
    };
  const rect = (x, z, a, w, d, lot = 0) => {
      const r = Math.hypot(w, d) / 2 + 7;
      put(x - r, z - r, x + r, z + r, { x, z, a, c: Math.cos(a), s: Math.sin(a), w: w / 2, d: d / 2, lot });
    },
    line = (ax, az, bx, bz, r) => {
      const e = r + 7;
      put(Math.min(ax, bx) - e, Math.min(az, bz) - e, Math.max(ax, bx) + e, Math.max(az, bz) + e, {
        l: 1,
        ax,
        az,
        bx,
        bz,
        r,
      });
    },
    path = (p, r, X) => {
      for (let i = 1; i < p.length; i++) {
        const a = X(p[i - 1]),
          b = X(p[i]);
        line(a[0], a[1], b[0], b[1], r);
      }
    };
  const P3 = (q) => (Array.isArray(q) ? [q[0], q.length > 2 ? q[2] : q[1]] : [q.x, q.z]),
    P2 = (q) => (Array.isArray(q) ? [q[0], q[1]] : [q.x, q.z]);
  for (const b of t.buildings) rect(b.x, b.z, b.yaw, b.w, b.d, 1);
  for (const l of [...(t.lots || []), ...(t.meta.near?.lots || []), ...(t.meta.nb?.lots || [])])
    if (Array.isArray(l)) rect(l[0], l[1], l[2], l[3], l[4], 1);
  const N = t.A?.nb_f32 || t.nbLots;
  if (N) for (let i = 0; i + 4 < N.length; i += 5) rect(N[i], N[i + 1], N[i + 2], N[i + 3], N[i + 4], 1);
  for (const q of t.meta.nodes || []) if (q.poly?.length > 2) path([...q.poly, q.poly[0]], 0.6, P2);
  for (const q of t.meta.clearings || []) if (q.p?.length) path(q.p.length > 1 ? q.p : [q.p[0], q.p[0]], q.r || 3, P2);
  for (const l of LANDMARKS) if (l.w) rect(l.x, l.z, l.yaw || 0, l.w + 8, l.d + 8);
  for (const q of t.meta.stations || [])
    if (q.kind !== 'under' && Number.isFinite(q.yaw)) rect(q.x, q.z, q.yaw, (q.width || 18) + 6, (q.len || 160) + 6);
  for (const e of [
    ...(t.meta.edges || []),
    ...(Array.isArray(t.meta.near) ? t.meta.near : []),
    ...(t.meta.nb?.edges || []),
  ])
    if (e?.p?.length > 1 && e.st !== 'T') path(e.p, (e.w || 4) / 2 + Math.max(e.swL || 0, e.swR || 0) + 0.2, P3);
  for (const r of [...(t.meta.rail || []), ...(t.meta.nb?.rail || [])])
    if (r?.p?.length > 1 && r.st !== 'T') path(r.p, (r.tracks || 2) * 2.1 + 3, P3);
  for (const [k, L] of Object.entries(t.meta)) {
    if (!Array.isArray(L) || KNOWN.has(k) || k === 'rail') continue;
    for (const q of L) {
      if (!q || !Number.isFinite(q.x) || !Number.isFinite(q.z)) continue;
      if (q.ring?.length > 2) {
        const R = q.ring;
        for (let i = 0; i < R.length; i++)
          line(R[i][0], R[i][1], R[(i + 1) % R.length][0], R[(i + 1) % R.length][1], 0.4);
        const b = R.reduce(
          (o, p) => [Math.min(o[0], p[0]), Math.min(o[1], p[1]), Math.max(o[2], p[0]), Math.max(o[3], p[1])],
          [1e9, 1e9, -1e9, -1e9],
        );
        put(...b, { ring: R });
      } else if (q.w > 0 && q.d > 0) rect(q.x, q.z, q.a ?? q.yaw ?? 0, q.w + 1, q.d + 1);
      else rect(q.x, q.z, 0, 9, 9);
    }
  }
  return G;
}
/** Free distance around a point (at most 7 m) and the nearest lot; the strip in front of a house stays free. */
function room(G, x, z) {
  let d = 7,
    near = null,
    nd = 7;
  for (const o of G.get(Math.floor(x / BIN) * 65537 + Math.floor(z / BIN)) || []) {
    if (o.l) d = Math.min(d, segD(x, z, o.ax, o.az, o.bx, o.bz) - o.r);
    else if (o.ring) {
      let on = false;
      const R = o.ring;
      for (let i = 0, j = R.length - 1; i < R.length; j = i++)
        if (R[i][1] > z !== R[j][1] > z && x < ((R[j][0] - R[i][0]) * (z - R[i][1])) / (R[j][1] - R[i][1]) + R[i][0])
          on = !on;
      if (on) return null;
    } else {
      const dx = x - o.x,
        dz = z - o.z,
        u = dx * o.c - dz * o.s,
        v = dx * o.s + dz * o.c,
        e = Math.hypot(Math.max(0, Math.abs(u) - o.w), Math.max(0, Math.abs(v) - o.d));
      if (o.lot && v > o.d - 0.2 && v < o.d + 5 && Math.abs(u) < o.w + 0.4) return null;
      if (e < d) d = e;
      if (o.lot && e < nd) {
        nd = e;
        near = { o, u, v };
      }
    }
    if (d < 0.35) return null;
  }
  return { d, near, nd };
}
export function between(t, lod, out) {
  if (lod > 1 || t.q < 0) return;
  const L = (t.meta.ground || [])
    .filter((g) => g.k !== 2 && g.k < 6)
    .map((g) => {
      let x0 = 1e9,
        z0 = 1e9,
        x1 = -1e9,
        z1 = -1e9;
      for (let i = 0; i < g.p.length; i += 3) {
        const x = g.x + g.p[i] / 100,
          z = g.z + g.p[i + 1] / 100;
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (z < z0) z0 = z;
        if (z > z1) z1 = z;
      }
      return { g, x0, z0, x1, z1, G: null };
    })
    .filter((q) => q.x1 > t.x0 && q.x0 < t.x1 && q.z1 > t.z0 && q.z0 < t.z1);
  if (!L.length) return;
  const M = solids(t),
    blind = !(t.A?.nb_f32 || t.nbLots);
  let n = 0; // blind: lots just behind the border of the tile are unknown
  const inside = (q, x, z) => {
      let on = false;
      const p = q.g.p,
        X = (x - q.g.x) * 100,
        Y = (z - q.g.z) * 100;
      for (let i = 0, j = p.length - 3; i < p.length; j = i, i += 3)
        if (p[i + 1] > Y !== p[j + 1] > Y && X < ((p[j] - p[i]) * (Y - p[i + 1])) / (p[j + 1] - p[i + 1]) + p[i])
          on = !on;
      return on;
    },
    rim = (q, x, z, lim) => {
      const p = q.g.p,
        X = q.g.x,
        W = q.g.z;
      let d = lim;
      for (let i = 0, j = p.length - 3; i < p.length; j = i, i += 3)
        d = Math.min(d, segD(x, z, X + p[j] / 100, W + p[j + 1] / 100, X + p[i] / 100, W + p[i + 1] / 100));
      return d;
    };
  for (let i = Math.floor(t.x0 / S); i <= Math.floor(t.x1 / S); i++)
    for (let j = Math.floor(t.z0 / S); j <= Math.floor(t.z1 / S); j++) {
      const h = (k) => hash01(i, j, k),
        x = (i + 0.14 + 0.72 * h(1)) * S,
        z = (j + 0.14 + 0.72 * h(2)) * S;
      if (
        x < t.x0 ||
        x >= t.x1 ||
        z < t.z0 ||
        z >= t.z1 ||
        n >= MAX ||
        (blind && Math.min(x - t.ox, z - t.oz, t.ox + 500 - x, t.oz + 500 - z) < 13)
      )
        continue;
      const r = room(M, x, z);
      if (!r) continue;
      const zn = t.zone(x, z);
      if (NOT.has(zn)) continue;
      const q = L.find((o) => x > o.x0 && x < o.x1 && z > o.z0 && z < o.z1 && inside(o, x, z));
      if (!q) continue;
      const k = q.g.k,
        d = rim(q, x, z, r.d);
      if (d < 0.5) continue;
      const y = groundAt((q.G ||= openGround(q.g)), x, z);
      if (!Number.isFinite(y)) continue;
      const a = h(3),
        b = h(4),
        yaw = h(5) * 6.283,
        sd = hashN(i, j) & 7,
        put = (id, s = 1, w = yaw, px = x, pz = z, up = 0) => {
          out.inst(id, px, y + up, pz, w, s, sd);
          n++;
        };
      const grass = k > 3,
        edge = rim(q, x, z, 7),
        flat = !(
          Math.abs((groundAt(q.G, x + 0.9, z) || y) - y) > 0.14 || Math.abs((groundAt(q.G, x, z + 0.9) || y) - y) > 0.14
        );
      /** Row along the wall of the nearest lot: yaw with the back to the wall. */
      const wall = () => {
        const { o, u, v } = r.near,
          side = Math.abs(u) - o.w > Math.abs(v) - o.d;
        return o.a + (side ? (u > 0 ? Math.PI / 2 : -Math.PI / 2) : v > 0 ? 0 : Math.PI);
      };
      if (grass || k === 3) {
        if (d > 2.4 && a < (grass ? 0.3 : 0.12)) {
          if (b < 0.3 && d > 3) put('tree_sakura', 0.5 + 0.22 * h(6));
          else put('tree_round_s', 0.85 + 0.4 * h(6));
          continue;
        } // the large trees come from the vegetation layer
        if (d > 1.5 && a < 0.62) {
          put(h(7) < 0.5 ? 'bush_a' : 'bush_b', 0.7 + 0.5 * h(6));
          if (d > 2.4 && !lod)
            put(
              h(8) < 0.5 ? 'bush_b' : 'ss_hydrangea_' + 'abc'[sd % 3],
              0.6 + 0.4 * h(9),
              yaw + 2,
              x + Math.cos(yaw) * 1.3,
              z + Math.sin(yaw) * 1.3,
            );
          continue;
        }
        if (lod) continue;
        if (grass && flat && d > 1.6 && a < 0.72) {
          put(h(7) < 0.6 ? 'flowerbed' : 'bench', 1, r.near ? wall() : yaw);
          continue;
        }
        if (k === 3 && flat && d > 1.2 && a < 0.74) {
          put(OLD.has(zn) ? ['crates', 'crates_b', 'wf_tussock', 'yd_drum'][sd & 3] : 'wf_tussock', 1);
          continue;
        }
        if (d > 0.6 && a > (grass ? 0.9 : 0.62)) put('wf_tussock', 0.8 + 0.4 * h(6));
      } else {
        if (!flat || (HARD.has(zn) && a > 0.4)) continue;
        if (d > 3.2 && a < 0.2) {
          put('planter_box', 1, r.near ? wall() : yaw);
          if (!lod) put('bench', 1, r.near ? wall() : yaw, x + Math.cos(yaw) * 1.9, z + Math.sin(yaw) * 1.9);
          continue;
        }
        if (d > 2.7 && a < 0.36) {
          if (b < 0.5) put('tree_round_s', 0.8 + 0.2 * h(6));
          else if (r.near && r.nd < 5 && d > 2.9 && edge < 6.9)
            put(['car_kei', 'car_compact', 'truck_kei', 'car_kei'][sd & 3], 1, wall() + Math.PI / 2);
          continue;
        }
        if (lod || !r.near || r.nd > 2.6) continue;
        const w = wall();
        if (a < 0.62)
          put(
            [
              'flower_pots',
              'planter_tub',
              'ss_hydrangea_' + 'abc'[i % 3 < 0 ? 0 : i % 3],
              'ss_pot',
              'flower_pots_b',
              'planter_tub',
              'ss_hydrangea_b',
              'ss_tub_m',
            ][sd],
            1,
            w,
          );
        else if (a < 0.74) put('bicycle_parked', 1, w + Math.PI / 2);
        else if (a < 0.8 && d > 1) put(OLD.has(zn) ? 'crates' : edge < 3 ? 'vending_machine' : 'crates_b', 1, w);
      }
    }
}
