// Streets with a character of their own (edge field kind): facts and measures shared by the generator stage 79, the layer `streetscape`, its test and other layers.
// Record (extras `streetscape`, one per edge): { x, z, e: edge id, v: number of the whole street 0..65535, c: [end a, end b] with 'c' goes on without a gap, 'x' goes on behind a crossing,
// 'g' a gate stands here, 'd' dead end; nm: name for the gates (used when the glyph atlas cannot write the own one), f: 1 festival, k: 1 ladder street without a kind,
// ov: [[s0, s1, free height]...] along the drawable part (0 = closed: a track, a pier, a stair), te: end at the temple, sh: 1 shrine, ws: side of the water, wr: [[s0, s1]...] railing }.
import { ROADS as R, ZONES as Z } from '../../core/constants.js';
import { edgeFrame, at, pos } from './roads.kit.js';
import { canWrite } from '../../core/roadsignatlas.js';
import { footClear } from './footbridges-geom.js';

export const KINDS = { arcade: 1, mall: 1, market: 1, yokocho: 1, sando: 1, mews: 1, greenway: 1, promenade: 1 };
/** Roof edges, signs and balconies of the houses reach up to 0.6 m over the street above 2.5 m; the arcade roof stays 0.3 m clear of them. */
export const OVERHANG = 0.6,
  ROOF_GAP = OVERHANG + 0.3;
/** Smallest free width in the middle of a street of width w. */
export const passage = (kind, w) =>
  ({
    market: 2.5,
    yokocho: Math.min(1.3, w - 1.1),
    arcade: 2.5,
    mall: 2.5,
    sando: Math.min(1.6, w - 1.9),
    greenway: Math.min(1.9, w - 0.8),
    promenade: 2.5,
    mews: 3.4,
    ladder: Math.min(1.5, w - 1.1),
  })[kind] ?? 1.5;
/** Ladder streets: wide stairs of the vertical quarters and the temple towns. */
export const isLadder = (w, zone, district) =>
  w >= 2.9 && (zone === Z.VERTICAL || zone === Z.HERITAGE || district === 56 || district === 57);
/** Edges whose lamps, trees and furniture all come from the layer `streetscape`; furniture.js and vegetation.js leave them alone. */
export const ownStreet = (e) =>
  !!e &&
  !!KINDS[e.kind] &&
  e.st === 'G' &&
  !e.lvl &&
  (e.cls === R.PEDESTRIAN || e.cls === R.STAIR || e.kind === 'mews');

const { min, max, abs, hypot } = Math;
/** One street edge with the lots along it and the stretches already taken. side: +1 left, -1 right of a -> b, s: metres along the drawable part, off: metres from the centre line. */
export class Street {
  constructor(t, e, r, lots = []) {
    this.t = t;
    this.e = e;
    this.r = r;
    this.kind = r.k ? 'ladder' : e.kind;
    this.h = e.w / 2;
    this.F = edgeFrame({ ...e, swL: e.swL || 0, swR: e.swR || 0, ta: e.ta || 0, tb: e.tb || 0 }, 0);
    if (!this.F) return;
    const F = this.F;
    this.L = F.L;
    this.stair = e.cls === R.STAIR;
    this.grade = abs(F.S[F.S.length - 1].y - F.S[0].y) / max(1, F.L);
    this.occ = { 1: [], '-1': [] };
    this.front = { 1: [], '-1': [] };
    // crossings and corners stay open: things keep off the ends, unless the street simply goes on
    this.m0 = r.c?.[0] === 'c' ? 0.1 : 1.55;
    this.m1 = r.c?.[1] === 'c' ? 0.1 : 1.55;
    let x0 = 1e9,
      z0 = 1e9,
      x1 = -1e9,
      z1 = -1e9;
    for (const q of F.S) {
      x0 = min(x0, q.x);
      x1 = max(x1, q.x);
      z0 = min(z0, q.z);
      z1 = max(z1, q.z);
    }
    const R0 = this.h + 4;
    for (const b of lots) {
      const sn = Math.sin(b[2]),
        cs = Math.cos(b[2]),
        w = b[3] / 2,
        d = b[4] / 2,
        fx = b[0] + sn * d,
        fz = b[1] + cs * d;
      if (fx < x0 - R0 - w || fx > x1 + R0 + w || fz < z0 - R0 - w || fz > z1 + R0 + w) continue;
      const m = this.project(fx, fz);
      if (!m || m.D > this.h + 2.6) continue;
      const side = m.d > 0 ? 1 : -1,
        n = this.in(m.s, side);
      if (sn * n[0] + cs * n[1] < 0.75) continue;
      const a = this.project(fx - cs * w, fz + sn * w),
        c = this.project(fx + cs * w, fz - sn * w);
      this.front[side].push({ s0: min(a.s, c.s), s1: max(a.s, c.s), m: m.s, w: b[3], gap: abs(m.d) - this.h });
    }
    for (const k of [1, -1]) this.front[k].sort((a, b) => a.m - b.m);
  }
  q(s) {
    return at(this.F, s);
  }
  P(s, d, dy = 0) {
    return pos(at(this.F, s), d, dy);
  }
  /** Unit heading at s. */
  dir(s) {
    const a = at(this.F, max(0, s - 0.4)),
      b = at(this.F, min(this.L, s + 0.4)),
      l = hypot(b.x - a.x, b.z - a.z) || 1;
    return [(b.x - a.x) / l, (b.z - a.z) / l];
  }
  /** Unit vector from a side towards the middle of the street. */
  in(s, side) {
    const [dx, dz] = this.dir(s);
    return [-dz * side, dx * side];
  }
  /** Nearest place on the centre line: { s, d (left positive), D, y }. */
  project(x, z) {
    const S = this.F.S;
    let bd = 1e9,
      r = null;
    for (let i = 1; i < S.length; i++) {
      const a = S[i - 1],
        b = S[i],
        dx = b.x - a.x,
        dz = b.z - a.z,
        l2 = dx * dx + dz * dz;
      if (l2 < 1e-9) continue;
      const u = max(0, min(1, ((x - a.x) * dx + (z - a.z) * dz) / l2)),
        D = hypot(x - a.x - dx * u, z - a.z - dz * u);
      if (D < bd) {
        bd = D;
        r = {
          s: a.s + (b.s - a.s) * u,
          D,
          d: ((x - a.x) * dz - (z - a.z) * dx) / Math.sqrt(l2),
          y: a.y + (b.y - a.y) * u,
        };
      }
    }
    return r;
  }
  /** Free height over [a, b]. */
  clear(a, b = a) {
    let h = 99;
    for (const o of this.r.ov || []) if (a < o[1] && b > o[0]) h = min(h, o[2]);
    return h;
  }
  /** Does [a, b] stand before a door (middle of a lot front)? */
  door(side, a, b) {
    return this.front[side].some((f) => {
      const k = f.w > 13 ? 1.5 : 0.85;
      return b > f.m - k && a < f.m + k;
    });
  }
  free(side, a, b, { pad = 0.12, door = true, top = 2.5 } = {}) {
    return (
      a >= this.m0 &&
      b <= this.L - this.m1 &&
      !this.occ[side].some((o) => a - pad < o[1] && b + pad > o[0]) &&
      !(door && this.door(side, a, b)) &&
      this.clear(a - 0.3, b + 0.3) > top
    );
  }
  take(side, a, b) {
    this.occ[side].push([a, b]);
  }
  /** Stretches of a side of at least `len` metres that are free of doors, ends and everything already standing there. */
  runs(side, len, opt = {}) {
    const cut = [];
    if (opt.door !== false)
      for (const f of this.front[side]) {
        const k = f.w > 13 ? 1.5 : 0.85;
        cut.push([f.m - k, f.m + k]);
      }
    for (const o of this.occ[side]) cut.push([o[0] - 0.12, o[1] + 0.12]);
    for (const o of this.r.ov || []) if (o[2] <= (opt.top ?? 2.5)) cut.push([o[0] - 0.3, o[1] + 0.3]);
    cut.sort((a, b) => a[0] - b[0]);
    const o = [];
    let s = this.m0;
    for (const c of cut) {
      if (c[0] - s >= len) o.push([s, min(c[0], this.L - this.m1)]);
      s = max(s, c[1]);
    }
    if (this.L - this.m1 - s >= len) o.push([s, this.L - this.m1]);
    return o.filter((r) => r[1] - r[0] >= len);
  }
  /** Boundary between two lots nearest to s within d metres, else s. */
  snap(side, s, d) {
    let r = s,
      m = d;
    for (const f of this.front[side])
      for (const v of [f.s0, f.s1])
        if (abs(v - s) < m) {
          m = abs(v - s);
          r = v;
        }
    return r;
  }
}
/** Lots around a cell as [x, z, yaw, w, d]: own ones, those of the other quarters and of the neighbour tiles. */
export function lotsOf(t) {
  const o = (t.buildings || []).map((b) => [b.x, b.z, b.yaw, b.w, b.d]);
  for (const b of t.lots || []) o.push(b);
  const N = t.A?.nb_f32 || t.nbLots;
  if (N) for (let i = 0; i + 4 < N.length; i += 5) o.push([N[i], N[i + 1], N[i + 2], N[i + 3], N[i + 4]]);
  return o;
}
const byEdge = new WeakMap();
/** Record of an edge; without generator data a plain one that only knows the ends of its own tile. */
export function recordOf(t, e) {
  let m = byEdge.get(t.meta);
  if (!m) {
    byEdge.set(t.meta, (m = new Map()));
    for (const r of Array.isArray(t.meta.streetscape) ? t.meta.streetscape : [])
      if (r && Number.isFinite(r.e)) m.set(r.e, r);
  }
  const r = m.get(e.id);
  if (r) return r;
  if (!ownStreet(e)) return null;
  return {
    e: e.id,
    v: (abs(Math.round(e.p[0][0]) * 31 + Math.round(e.p[0][2]) * 17) >>> 0) % 65536,
    c: [e.ta > 0 ? 'g' : 'c', e.tb > 0 ? 'g' : 'c'],
    nm: canWrite(e.nm || '') ? e.nm : '',
  };
}
/** For other layers: is (x, z) with radius r inside the carriageway of a street that the layer `streetscape` furnishes, or inside one of its places? */
const ownOf = new WeakMap();
export function streetClear(meta, x, z, r = 0) {
  let own = meta && ownOf.get(meta);
  if (meta && !own) ownOf.set(meta, (own = (meta.edges || []).filter((e) => ownStreet(e) && e.p?.length > 1)));
  for (const e of own || []) {
    const p = e.p,
      h = e.w / 2 + r;
    for (let i = 1; i < p.length; i++) {
      const a = p[i - 1],
        b = p[i];
      if (x < min(a[0], b[0]) - h || x > max(a[0], b[0]) + h || z < min(a[2], b[2]) - h || z > max(a[2], b[2]) + h)
        continue;
      const dx = b[0] - a[0],
        dz = b[2] - a[2],
        u = max(0, min(1, ((x - a[0]) * dx + (z - a[2]) * dz) / (dx * dx + dz * dz || 1)));
      if (hypot(x - a[0] - dx * u, z - a[2] - dz * u) < h) return true;
    }
  }
  for (const o of meta?.ssplace || []) if (hypot(o.x - x, o.z - z) < (o.r || 1) + r) return true;
  return false;
}
export { footClear };
