// What footbridges and pedestrian underpasses have to know about the city: lots, roads, junctions, railways, water, block grounds, pads.
// Grids over the whole map in typed arrays, so that a question about one place costs microseconds. Missing artifacts mean "nothing there".
import { ROADS as R, HM } from '../../core/constants.js';
import { SpatialGrid, inPoly } from '../../core/geo.js';
import { openGround, groundAt } from '../../core/ground.js';
import { railStrips } from './strips.mjs';
import { obstacles, inBox } from './obstacles.mjs';

const N = 960,
  C = 50,
  W0 = -24000,
  cl = (v) => Math.max(0, Math.min(N - 1, Math.floor((v - W0) / C)));
/** Items with bounding boxes in 50 m cells (two passes, no objects). box(i) fills B = [x0, z0, x1, z1] or returns false. */
class Boxes {
  constructor(n, box) {
    const B = [0, 0, 0, 0],
      off = new Uint32Array(N * N + 1),
      each = (i, f) => {
        if (box(i, B) === false) return;
        const x0 = cl(B[0]),
          x1 = cl(B[2]),
          z1 = cl(B[3]);
        for (let z = cl(B[1]); z <= z1; z++) for (let x = x0; x <= x1; x++) f(z * N + x);
      };
    for (let i = 0; i < n; i++)
      each(i, (c) => {
        off[c + 1]++;
      });
    for (let c = 0; c < N * N; c++) off[c + 1] += off[c];
    const at = off.slice(),
      id = new Uint32Array(off[N * N]);
    for (let i = 0; i < n; i++)
      each(i, (c) => {
        id[at[c]++] = i;
      });
    this.off = off;
    this.id = id;
    this.seen = new Uint32Array(n);
    this.t = 0;
  }
  /** cb(i) once per item near the box; a true answer ends the search and is returned. */
  query(x0, z0, x1, z1, cb) {
    const t = ++this.t,
      a = cl(x0),
      b = cl(x1),
      d = cl(z1);
    for (let z = cl(z0); z <= d; z++)
      for (let x = a; x <= b; x++) {
        const c = z * N + x;
        for (let k = this.off[c]; k < this.off[c + 1]; k++) {
          const i = this.id[k];
          if (this.seen[i] === t) continue;
          this.seen[i] = t;
          if (cb(i)) return true;
        }
      }
    return false;
  }
}
/** Rectangle with centre (x,z), unit axis (ux,uz), half length a along it and half width b across. */
export const rect = (x, z, ux, uz, a, b) => ({ x, z, ux, uz, a, b });
/** Rectangle between two points of its axis, w wide. */
export const rect2 = (ax, az, bx, bz, w) => {
  const l = Math.hypot(bx - ax, bz - az) || 1;
  return rect((ax + bx) / 2, (az + bz) / 2, (bx - ax) / l, (bz - az) / l, l / 2, w / 2);
};
export const corners = (q, m = 0) =>
  [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ].map(([i, j]) => [
    q.x + q.ux * i * (q.a + m) + q.uz * j * (q.b + m),
    q.z + q.uz * i * (q.a + m) - q.ux * j * (q.b + m),
  ]);
const loc = (q, x, z) => [(x - q.x) * q.ux + (z - q.z) * q.uz, (x - q.x) * q.uz - (z - q.z) * q.ux];
const boxPt = (q, u, v) => Math.hypot(Math.max(0, Math.abs(u) - q.a), Math.max(0, Math.abs(v) - q.b));
/** Distance in plan between a rectangle and a segment. */
export function segDist(q, ax, az, bx, bz) {
  const [u0, v0] = loc(q, ax, az),
    [u1, v1] = loc(q, bx, bz),
    du = u1 - u0,
    dv = v1 - v0;
  let t0 = 0,
    t1 = 1,
    hit = true;
  for (const [p, d, h] of [
    [u0, du, q.a],
    [v0, dv, q.b],
  ]) {
    if (Math.abs(d) < 1e-9) {
      if (Math.abs(p) > h) hit = false;
      continue;
    }
    const a = (-h - p) / d,
      b = (h - p) / d;
    t0 = Math.max(t0, Math.min(a, b));
    t1 = Math.min(t1, Math.max(a, b));
  }
  if (hit && t0 <= t1) return 0;
  let d = Math.min(boxPt(q, u0, v0), boxPt(q, u1, v1));
  const l2 = du * du + dv * dv || 1;
  for (const i of [-1, 1])
    for (const j of [-1, 1]) {
      const pu = i * q.a - u0,
        pv = j * q.b - v0,
        t = Math.max(0, Math.min(1, (pu * du + pv * dv) / l2));
      d = Math.min(d, Math.hypot(pu - du * t, pv - dv * t));
    }
  return d;
}
const lotHit = (q, x, z, yaw, w, d, m) => {
  // separating axes of two rectangles
  const s = Math.sin(yaw),
    c = Math.cos(yaw),
    dx = x - q.x,
    dz = z - q.z,
    ax = [
      [q.ux, q.uz, q.a],
      [q.uz, -q.ux, q.b],
    ],
    bx = [
      [c, -s, w / 2],
      [s, c, d / 2],
    ];
  for (const [i, j] of [...ax, ...bx]) {
    let r = m;
    for (const [a, b, h] of [...ax, ...bx]) r += Math.abs(a * i + b * j) * h;
    if (Math.abs(dx * i + dz * j) >= r) return false;
  }
  return true;
};

export class Env {
  constructor(ctx) {
    const get = (f, d) => {
      try {
        return f() ?? d;
      } catch {
        return d;
      }
    };
    this.ctx = ctx;
    const g = (this.g = ctx.readGraph('net.skt')),
      J = get(() => ctx.readPack('junctions.skt').arrays, null),
      H = (this.H = ctx.height('terrain.f32')),
      Bp = get(() => ctx.readPack('buildings.skt'), null);
    this.F = Bp?.arrays.b_f32 || new Float32Array(0);
    this.U = Bp?.arrays.b_u32 || new Uint32Array(0);
    this.arch = Bp?.meta.archetypes || [];
    this.zones = get(() => ctx.lu(), null);
    this.int = get(() => ctx.lu('intensity.u8'), null);
    this.dist = get(() => ctx.lu('district.u16'), null);
    this.mask = get(() => ctx.readArr('water_mask.u8'), null);
    this.J = J;
    const F = this.F;
    this.lots = new Boxes(F.length / 9, (i, B) => {
      const o = i * 9,
        s = Math.abs(Math.sin(F[o + 3])),
        c = Math.abs(Math.cos(F[o + 3])),
        x = (F[o + 4] * c + F[o + 5] * s) / 2,
        z = (F[o + 4] * s + F[o + 5] * c) / 2;
      B[0] = F[o] - x;
      B[1] = F[o + 2] - z;
      B[2] = F[o] + x;
      B[3] = F[o + 2] + z;
    });
    let n = 0;
    for (const e of g.edges) n += e.pts.length - 1;
    const se = (this.se = new Uint32Array(n)),
      sk = (this.sk = new Uint16Array(n));
    n = 0;
    for (const e of g.edges)
      for (let i = 1; i < e.pts.length; i++) {
        se[n] = e.id;
        sk[n++] = i;
      }
    this.segs = new Boxes(n, (k, B) => {
      const e = g.edges[se[k]],
        a = e.pts[sk[k] - 1],
        b = e.pts[sk[k]],
        h = e.w / 2 + Math.max(e.swL, e.swR) + 2;
      B[0] = Math.min(a[0], b[0]) - h;
      B[1] = Math.min(a[2], b[2]) - h;
      B[2] = Math.max(a[0], b[0]) + h;
      B[3] = Math.max(a[2], b[2]) + h;
    });
    this.polys = new Boxes(J ? g.nodes.length : 0, (i, B) => {
      const a = J.off[i],
        b = J.off[i + 1];
      if (b - a < 3) return false;
      B[0] = B[1] = 1e9;
      B[2] = B[3] = -1e9;
      for (let k = a; k < b; k++) {
        const x = J.P[k * 2],
          z = J.P[k * 2 + 1];
        B[0] = Math.min(B[0], x - 7);
        B[1] = Math.min(B[1], z - 7);
        B[2] = Math.max(B[2], x + 7);
        B[3] = Math.max(B[3], z + 7);
      }
    });
    const raw = get(() => ctx.readJSON('extras_ground.json'), []);
    this.opened = raw.some((i) => i.o);
    this.ground = this.opened
      ? raw.map((it) => {
          if (!it.o) return it;
          const { o, ...r } = it;
          return { ...r, p: o };
        })
      : raw; // without the openings of an earlier run
    this.tin = new Map();
    this.blk = new Boxes(this.ground.length, (i, B) => {
      const { x, z, p } = this.ground[i];
      B[0] = B[1] = 1e9;
      B[2] = B[3] = -1e9;
      for (let k = 0; k < p.length; k += 3) {
        const u = x + p[k] / 100,
          v = z + p[k + 1] / 100;
        if (u < B[0]) B[0] = u;
        if (u > B[2]) B[2] = u;
        if (v < B[1]) B[1] = v;
        if (v > B[3]) B[3] = v;
      }
    });
    this.rail = new SpatialGrid(100);
    this.rails = get(() => ctx.readJSON('extras_rail.json'), []);
    const rj = get(() => ctx.readJSON('rail.json'), null);
    for (const s of rj ? get(() => railStrips(rj, H, true), []) : [])
      for (let i = 1; i < s.axis.length; i++) {
        const a = s.axis[i - 1],
          b = s.axis[i],
          h = s.half + 2;
        this.rail.insert(
          { a, b, half: s.half, st: s.st, line: s.id },
          Math.min(a[0], b[0]) - h,
          Math.min(a[2], b[2]) - h,
          Math.max(a[0], b[0]) + h,
          Math.max(a[2], b[2]) + h,
        );
      }
    for (const l of rj?.lines || [])
      if (l.kind === 'tram' || l.kind === 'monorail')
        for (let i = 1; i < l.pts.length; i++) {
          const a = l.pts[i - 1],
            b = l.pts[i];
          if (l.st[i - 1] !== 'T')
            this.rail.insert(
              { a, b, half: 4.5, st: l.st[i - 1], line: l.id },
              Math.min(a[0], b[0]) - 7,
              Math.min(a[2], b[2]) - 7,
              Math.max(a[0], b[0]) + 7,
              Math.max(a[2], b[2]) + 7,
            );
        }
    for (const s of get(() => ctx.readJSON('extras_stations.json'), []))
      if (s.kind !== 'under' && Number.isFinite(s.yaw)) {
        const l = (s.len || 200) / 2 + 12,
          dx = Math.sin(s.yaw) * l,
          dz = Math.cos(s.yaw) * l,
          h = (s.width || 18) / 2 + 3;
        this.rail.insert(
          { a: [s.x - dx, s.y, s.z - dz], b: [s.x + dx, s.y, s.z + dz], half: h, st: 'S', line: s.line },
          s.x - Math.abs(dx) - h,
          s.z - Math.abs(dz) - h,
          s.x + Math.abs(dx) + h,
          s.z + Math.abs(dz) + h,
        );
      }
    for (const y of get(() => ctx.readJSON('extras_railyards.json'), []))
      if (y.w && y.d && !y.p) {
        const c = Math.cos(y.yaw || 0),
          s = Math.sin(y.yaw || 0),
          l = y.d / 2,
          r = y.w / 2 + l;
        this.rail.insert(
          {
            a: [y.x - s * l, y.y || 0, y.z - c * l],
            b: [y.x + s * l, y.y || 0, y.z + c * l],
            half: y.w / 2,
            st: 'Y',
            line: 'yard',
          },
          y.x - r,
          y.z - r,
          y.x + r,
          y.z + r,
        );
      }
    const rv = (this.rv = get(() => ctx.readJSON('rivers.json'), { rivers: [], lakes: [] }));
    this.water = new SpatialGrid(100);
    for (const r of rv.rivers || [])
      for (let i = 1; i < r.pts.length; i++) {
        const a = r.pts[i - 1],
          b = r.pts[i],
          h = Math.max(a.w, b.w) / 2 + 3;
        this.water.insert(
          { a, b, r },
          Math.min(a.x, b.x) - h,
          Math.min(a.z, b.z) - h,
          Math.max(a.x, b.x) + h,
          Math.max(a.z, b.z) + h,
        );
      }
    this.pads = obstacles();
    this.pad = new SpatialGrid(200);
    for (const o of this.pads) {
      const r = Math.hypot(o.w || 0, o.d || 0) / 2 + 10;
      if (o.kind !== 'park') this.pad.insert(o, o.x - r, o.z - r, o.x + r, o.z + r);
    }
    this.sky = new SpatialGrid(100);
    for (const w of get(() => ctx.readJSON('extras_skywalks.json'), [])) {
      const P = w.p?.length ? w.p.map((q) => [q[0], q[2]]) : [[w.x, w.z]];
      for (let i = 0; i < P.length; i++) {
        const a = P[Math.max(0, i - 1)],
          b = P[i];
        if (Number.isFinite(a[0] + a[1] + b[0] + b[1]))
          this.sky.insert(
            { a, b },
            Math.min(a[0], b[0]) - 80,
            Math.min(a[1], b[1]) - 80,
            Math.max(a[0], b[0]) + 80,
            Math.max(a[1], b[1]) + 80,
          );
      }
    }
    this.taken = new SpatialGrid(60);
  }
  zone(x, z) {
    return this.zones ? this.zones.at(x, z) : 0;
  }
  intensity(x, z) {
    return this.int ? this.int.at(x, z) / 255 : 0.5;
  }
  bound(q, m) {
    const x = Math.abs(q.ux) * q.a + Math.abs(q.uz) * q.b + m,
      z = Math.abs(q.uz) * q.a + Math.abs(q.ux) * q.b + m;
    return [q.x - x, q.z - z, q.x + x, q.z + z];
  }
  lot(q, m = 0) {
    const F = this.F;
    return this.lots.query(...this.bound(q, m), (i) => {
      const o = i * 9;
      return lotHit(q, F[o], F[o + 2], F[o + 3], F[o + 4], F[o + 5], m);
    });
  }
  /** Road corridors (sidewalks included) nearer than m; skip(e) leaves edges out. */
  road(q, m = 0, skip = null) {
    const { g, se, sk } = this;
    return this.segs.query(...this.bound(q, m), (k) => {
      const e = g.edges[se[k]];
      if (e.st === 'T' || (skip && skip(e))) return false;
      const a = e.pts[sk[k] - 1],
        b = e.pts[sk[k]],
        s = segDist(q, a[0], a[2], b[0], b[2]);
      return s < e.w / 2 + Math.max(e.swL, e.swR) + m;
    });
  }
  /** Junction areas (with up to pad metres of sidewalk around the carriageway). */
  node(q, m = 5.5, skip = -1) {
    const { J } = this;
    return this.polys.query(...this.bound(q, m), (i) => {
      if (i === skip) return false;
      const a = J.off[i],
        b = J.off[i + 1];
      for (let k = a, j = b - 1; k < b; j = k++)
        if (segDist(q, J.P[j * 2], J.P[j * 2 + 1], J.P[k * 2], J.P[k * 2 + 1]) < m) return true;
      const P = [];
      for (let k = a; k < b; k++) P.push([J.P[k * 2], J.P[k * 2 + 1]]);
      return inPoly(P, q.x, q.z);
    });
  }
  track(q, m = 0, skip = null) {
    let r = false;
    this.rail.query(...this.bound(q, m), (s) => {
      if (!r && !(skip && skip(s)) && segDist(q, s.a[0], s.a[2], s.b[0], s.b[2]) < s.half + m) r = true;
    });
    return r;
  }
  wet(q, m = 1.5, skip = null) {
    let r = false;
    this.water.query(...this.bound(q, m + 10), (s) => {
      if (!r && !(skip && skip(s)) && segDist(q, s.a.x, s.a.z, s.b.x, s.b.z) < Math.max(s.a.w, s.b.w) / 2 + m) r = true;
    });
    if (r) return true;
    const P = [[q.x, q.z], ...corners(q)];
    if (this.mask)
      for (const [x, z] of P) {
        const v = this.mask[Math.round((z + 24000) / 10) * HM.n + Math.round((x + 24000) / 10)];
        if (v === 1 || v === 3) return true;
      }
    return P.some(([x, z]) => this.H.at(x, z) < 0.5);
  }
  mark(q, m = 3) {
    let r = false;
    const P = [[q.x, q.z], ...corners(q)];
    this.pad.query(...this.bound(q, m), (o) => {
      if (!r && P.some(([x, z]) => inBox(o, x, z, m))) r = true;
    });
    return r;
  }
  walkway(x, z, d = 80) {
    let r = false;
    this.sky.query(x, z, x, z, (s) => {
      const dx = s.b[0] - s.a[0],
        dz = s.b[1] - s.a[1],
        t = Math.max(0, Math.min(1, ((x - s.a[0]) * dx + (z - s.a[1]) * dz) / (dx * dx + dz * dz || 1)));
      if (Math.hypot(x - s.a[0] - dx * t, z - s.a[1] - dz * t) < d) r = true;
    });
    return r;
  }
  /** Own structures already placed. */
  own(q, m = 1.5) {
    let r = false;
    this.taken.query(...this.bound(q, m), (o) => {
      if (!r && lotHit(q, o.x, o.z, Math.atan2(o.ux, o.uz), 2 * o.b, 2 * o.a, m)) r = true;
    });
    return r;
  }
  take(q) {
    const b = this.bound(q, 0);
    this.taken.insert(q, ...b);
  }
  /** Decks above the ground in the rectangle: roads on bridges and viaducts, railway viaducts. */
  over(q, m = 1.5) {
    const { g, se, sk } = this;
    return (
      this.segs.query(...this.bound(q, m), (k) => {
        const e = g.edges[se[k]];
        if (e.st !== 'V' && e.st !== 'B' && !(e.lvl > 0)) return false;
        const a = e.pts[sk[k] - 1],
          b = e.pts[sk[k]];
        return segDist(q, a[0], a[2], b[0], b[2]) < e.w / 2 + Math.max(e.swL, e.swR) + m;
      }) || this.track(q, m, (s) => s.st !== 'V' && s.st !== 'B' && s.st !== 'S')
    );
  }
  /** Free land: no lot, road, junction, track, water, pad and nothing of our own. */
  free(
    q,
    { lot = 0.4, road = 0.15, node = 5.5, rail = 0.4, wet = 1.5, skip = null, skipRail = null, skipWet = null } = {},
  ) {
    return (
      !this.lot(q, lot) &&
      !this.road(q, road, skip) &&
      !this.node(q, node) &&
      !this.track(q, rail, skipRail) &&
      !this.wet(q, wet, skipWet) &&
      !this.mark(q) &&
      !this.own(q)
    );
  }
  /** Block ground at a place: { i, y, k } or null where the terrain is the ground. */
  block(x, z) {
    let r = null;
    this.blk.query(x, z, x, z, (i) => {
      let G = this.tin.get(i);
      if (!G) {
        G = openGround(this.ground[i]);
        this.tin.set(i, G);
        if (this.tin.size > 4000) this.tin.delete(this.tin.keys().next().value);
      }
      const y = groundAt(G, x, z);
      if (Number.isFinite(y)) {
        r = { i, y, k: this.ground[i].k };
        return true;
      }
      return false;
    });
    return r;
  }
  y(x, z) {
    return this.block(x, z)?.y ?? this.H.at(x, z);
  }
  /** Lowest and highest ground in a rectangle. */
  relief(q) {
    let lo = 1e9,
      hi = -1e9;
    for (let i = -2; i <= 2; i++)
      for (let j = -1; j <= 1; j++) {
        const x = q.x + (q.ux * i * q.a) / 2 + q.uz * j * q.b,
          z = q.z + (q.uz * i * q.a) / 2 - q.ux * j * q.b,
          y = this.y(x, z);
        lo = Math.min(lo, y);
        hi = Math.max(hi, y);
      }
    return [lo, hi];
  }
  /** Highest road surface under a rectangle (carriageway, sidewalks and junctions), -1e9 without a road. */
  roadTop(q) {
    let y = -1e9;
    const { g, se, sk, J } = this;
    this.segs.query(...this.bound(q, 0), (k) => {
      const e = g.edges[se[k]];
      if (e.st === 'T' || e.lvl < 0) return false;
      const a = e.pts[sk[k] - 1],
        b = e.pts[sk[k]];
      if (segDist(q, a[0], a[2], b[0], b[2]) < e.w / 2) {
        const l2 = (b[0] - a[0]) ** 2 + (b[2] - a[2]) ** 2 || 1;
        for (const [x, z] of [[q.x, q.z], ...corners(q)]) {
          const t = Math.max(0, Math.min(1, ((x - a[0]) * (b[0] - a[0]) + (z - a[2]) * (b[2] - a[2])) / l2));
          y = Math.max(y, a[1] + (b[1] - a[1]) * t);
        }
      }
      return false;
    });
    if (J)
      this.polys.query(...this.bound(q, 0), (i) => {
        const a = J.off[i],
          b = J.off[i + 1];
        for (let k = a, j = b - 1; k < b; j = k++)
          if (segDist(q, J.P[j * 2], J.P[j * 2 + 1], J.P[k * 2], J.P[k * 2 + 1]) <= 0) {
            y = Math.max(y, g.nodes[i].y);
            break;
          }
        return false;
      });
    return y;
  }
  /** Is a street (its corridor) within d metres of the point? */
  street(x, z, d) {
    return this.road(rect(x, z, 1, 0, 0.01, 0.01), d, (e) => e.cls <= R.RAMP || e.lvl !== 0);
  }
}
