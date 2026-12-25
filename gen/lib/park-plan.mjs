// Drawing board for one park: what is there already (raster `occ`), what has been planned (raster `use`), and the tools the designs of park-designs.mjs work with.
// occ: 0 free park land, 1 free land outside the outline (ways only), 2 street, 3 lot, 4 block, 5 water, 6 landmark, 7 railway, 8 steep, 9 below a viaduct
// use: 0 nothing, 1 path, 2 pond, 3 closed area or building, 4 square that ways may cross, 5 lawn kept open
import { Rng, hash01, hashN } from '../../core/rng.js';
import { Noise, smooth } from '../../core/noise.js';
import {
  catmull,
  inPoly,
  signedArea,
  orient,
  resample,
  offsetLine,
  lotCorners,
  polyLen,
  bbox,
} from '../../core/geo.js';
import { simplify } from './park-raster.mjs';
import { PLANT, PLANTS } from '../../src/layers/parks-kinds.js';
const N = new Noise(4177),
  TAU = Math.PI * 2,
  r2 = (v) => Math.round(v * 100) / 100;
export const WIDTH = { main: 5.4, side: 3, trail: 1.6, bike: 4, cart: 2.6, approach: 9 };
const RANK = { approach: 5, main: 4, side: 3, bike: 3, cart: 2, trail: 1 };
/** Points at even distances with roughly the given step, last point included. */
export const even = (p, step) => {
  const L = polyLen(p);
  return L < 0.01 ? p : resample(p, L / Math.max(1, Math.round(L / step)));
};

export class Plan {
  constructor(env) {
    Object.assign(this, env);
    this.use = new Uint8Array(this.R.n);
    this.veg = new Uint8Array(this.R.n);
    this.rng = new Rng(hashN(this.seed, 5));
    this.paths = [];
    this.areas = [];
    this.ponds = [];
    this.builds = [];
    this.lines = [];
    this.plants = [];
    this.props = [];
    this.gates = [];
    this.bridges = [];
    this.stairs = [];
    this.boards = [];
    this.G = new Map();
    this.I = new Map();
    this.stats = {};
  }
  f(a, b) {
    return this.rng.f(a, b);
  }
  // ---------------------------------------------------------------- distances
  /** Distance to anything a way may not touch. */
  solid() {
    return (this._s ||= this.R.edt((k) => this.occ[k] > 1 || this.use[k] === 2 || this.use[k] === 3));
  }
  /** Distance to anything at all but lawns, inside the outline. */
  room() {
    return (this._r ||= this.R.edt((k) => this.occ[k] > 0 || (this.use[k] > 0 && this.use[k] < 5)));
  }
  /** Distance to land outside of the park (constant). */
  rim() {
    return (this._o ||= this.R.edt(
      (k) => this.occ[k] > 0 && this.occ[k] !== 5 && this.occ[k] !== 6 && this.occ[k] !== 8,
    ));
  }
  /** Distance to everything given (constant). */
  given() {
    return (this._g ||= this.R.edt((k) => this.occ[k] > 0));
  }
  dirty() {
    this._s = this._r = null;
  }
  val(A, x, z) {
    const k = this.R.at(x, z);
    return k < 0 ? 0 : A[k];
  }
  // ---------------------------------------------------------------- small register of placed things
  _cell(m, x, z) {
    return m.get(Math.floor(x / 8) * 100003 + Math.floor(z / 8));
  }
  _put(m, x0, z0, x1, z1, o) {
    for (let j = Math.floor(z0 / 8); j <= Math.floor(z1 / 8); j++)
      for (let i = Math.floor(x0 / 8); i <= Math.floor(x1 / 8); i++) {
        const k = i * 100003 + j;
        const a = m.get(k);
        if (a) a.push(o);
        else m.set(k, [o]);
      }
  }
  /** Distance from the nearest edge of a path (at most 6 m). */
  pathGap(x, z, skip) {
    let g = 6;
    for (const s of this._cell(this.G, x, z) || []) {
      if (s.p === skip) continue;
      const t = Math.max(0, Math.min(1, ((x - s.a[0]) * s.dx + (z - s.a[1]) * s.dz) / s.l2));
      g = Math.min(g, Math.hypot(x - s.a[0] - s.dx * t, z - s.a[1] - s.dz * t) - s.r);
    }
    for (const e of this.sills || []) {
      const t = Math.max(0, Math.min(1, ((x - e.x) * e.dx + (z - e.z) * e.dz) / e.l2));
      g = Math.min(g, Math.hypot(x - e.x - e.dx * t, z - e.z - e.dz * t) - e.r);
    }
    return g;
  }
  clearOf(x, z, r) {
    for (let v = -1; v < 2; v++)
      for (let u = -1; u < 2; u++)
        for (const q of this.I.get((Math.floor(x / 8) + u) * 100003 + Math.floor(z / 8) + v) || [])
          if ((q[0] - x) ** 2 + (q[1] - z) ** 2 < (q[2] + r) ** 2) return false;
    return true;
  }
  note(x, z, r) {
    const k = Math.floor(x / 8) * 100003 + Math.floor(z / 8),
      a = this.I.get(k);
    if (a) a.push([x, z, r]);
    else this.I.set(k, [[x, z, r]]);
  }
  // ---------------------------------------------------------------- areas, ponds, buildings
  /** Paints a surface. use 0 leaves the raster alone. */
  area(kind, poly, use = 0, grow = 1, o = {}) {
    const p = orient(poly);
    this.areas.push({ k: kind, p, ...(use === 4 ? { pass: 1 } : {}), ...o });
    if (use) {
      this.R.poly(
        this.use,
        p,
        (k) => {
          if (use === 5 ? !this.use[k] : true) this.use[k] = use;
        },
        grow,
      );
      if (use < 5) this.dirty();
    }
    return p;
  }
  /** Is a polygon with a margin on free land (nothing planned, optionally on lawns)? */
  fits(poly, margin = 2) {
    const D = this.room(),
      b = bbox(poly),
      st = Math.max(2, Math.min(6, (b.x1 - b.x0) / 14));
    for (let z = b.z0; z <= b.z1; z += st)
      for (let x = b.x0; x <= b.x1; x += st) if (inPoly(poly, x, z) && this.val(D, x, z) < margin + 1) return false;
    for (const q of poly) if (this.val(D, q[0], q[1]) < margin) return false;
    return true;
  }
  /** Looks for a place for a rectangle w x d. yaws: angles to try, score(x, z, yaw): higher is better. */
  spot(
    w,
    d,
    { yaws = [this.yaw, this.yaw + Math.PI / 2], margin = 3, score = () => 0, step = 10, box = null, tries = 1e9 } = {},
  ) {
    const D = this.room(),
      need = Math.min(w, d) / 2 + margin;
    let best = null;
    const b = box || this.box,
      c = [];
    for (let z = b.z0; z <= b.z1; z += step)
      for (let x = b.x0; x <= b.x1; x += step)
        if (this.val(D, x, z) >= need)
          for (const y of yaws) c.push([score(x, z, y) + hash01(x, z, this.seed) * 0.02, x, z, y]);
    c.sort((p, q) => q[0] - p[0]);
    let n = 0;
    for (const [s, x, z, y] of c) {
      if (n++ > tries) break;
      if (this.fits(lotCorners(x, z, y, w, d), margin)) {
        best = { x, z, yaw: y, s, poly: lotCorners(x, z, y, w, d) };
        break;
      }
    }
    return best;
  }
  /** A building or a thing with walls. The ground below is closed for ways and trees. */
  build(type, x, z, yaw, w, d, o = {}) {
    const y = Math.atan2(Math.sin(yaw), Math.cos(yaw));
    this.builds.push({ t: type, x: r2(x), z: r2(z), yaw: y, w, d, seed: hashN(x * 10, z * 10) % 9973, ...o });
    this.R.poly(this.use, lotCorners(x, z, yaw, w, d), o.open ? 4 : 3, o.grow ?? 1.2);
    this.dirty();
    return this.builds[this.builds.length - 1];
  }
  /** Building on the best free spot: returns it or null. */
  house(type, w, d, o = {}) {
    const s = this.spot(w, d, o);
    return s && this.build(type, s.x, s.z, s.yaw, w, d, o.set || {});
  }
  /** Irregular round outline. */
  blob(x, z, a, b, yaw = 0, rough = 0.18, n = 40, sd = 0) {
    const o = [],
      c = Math.cos(yaw),
      s = Math.sin(yaw),
      e = hash01(this.seed, sd, 3) * 100;
    for (let i = 0; i < n; i++) {
      const t = (i / n) * TAU,
        u = Math.cos(t),
        v = Math.sin(t),
        f = 1 + rough * (N.s2(e + u * 0.9, v * 0.9 + sd) * 0.95 + 0.32 * N.s2(e + 9 + u * 2.1, v * 2.1));
      const p = u * a * f,
        q = v * b * f;
      o.push([x + p * c + q * s, z - p * s + q * c]);
    }
    return orient(o);
  }
  /** Pond with islands; shrinks until it fits. */
  pond(x, z, a, b, yaw, { rough = 0.22, islands = 0, margin = 9, edge = 'grass', n = 0, sd = 1 } = {}) {
    for (let t = 0; t < 12; t++, a *= 0.9, b *= 0.9) {
      if (Math.min(a, b) < 5) return null;
      const p = this.blob(x, z, a, b, yaw, rough, n || Math.max(28, Math.min(72, Math.round((a + b) / 2.2))), sd);
      if (!this.fits(p, margin)) continue;
      let lo = 1e9,
        hi = -1e9;
      for (const q of even([...p, p[0]], 5)) {
        const h = this.h(q[0], q[1]);
        lo = Math.min(lo, h);
        hi = Math.max(hi, h);
      }
      if (hi - lo > 2.4) continue;
      const holes = [];
      for (let i = 0; i < islands; i++) {
        const g = (i / islands) * TAU + this.f(0, 1),
          m = islands === 1 ? 0.25 : 0.45,
          c = Math.cos(yaw),
          s = Math.sin(yaw),
          u = Math.cos(g) * a * m,
          v = Math.sin(g) * b * m,
          ra = Math.min(a, b) * this.f(0.17, 0.26);
        if (ra < 4) continue;
        const q = this.blob(x + u * c + v * s, z - u * s + v * c, ra * 1.35, ra, this.f(0, 3), 0.15, 18, i + 7);
        if (
          q.every((e) => inPoly(p, e[0], e[1])) &&
          holes.every((h) => Math.hypot(h[0][0] - q[0][0], h[0][1] - q[0][1]) > ra * 4)
        )
          holes.push(q);
      }
      const P = { p, holes, lv: r2(lo - 0.4), edge, x, z, a, b, yaw };
      this.ponds.push(P);
      this.R.poly(this.use, p, 2, 1.4);
      for (const h of holes) this.R.poly(this.use, h, 0, -0);
      this.dirty();
      return P;
    }
    return null;
  }
  /** Formal basin with a stone rim. */
  pool(poly) {
    const p = orient(poly);
    let lo = 1e9;
    for (const q of even([...p, p[0]], 5)) lo = Math.min(lo, this.h(q[0], q[1]));
    const c = p.reduce((s, q) => [s[0] + q[0] / p.length, s[1] + q[1] / p.length], [0, 0]),
      P = { p, holes: [], lv: r2(lo - 0.18), edge: 'stone', x: c[0], z: c[1], a: 10, b: 10, yaw: 0, formal: true };
    this.ponds.push(P);
    this.R.poly(this.use, p, 2, 1.2);
    this.dirty();
    return P;
  }
  /** Which ways hang together: component number per path, squares and bridges included. */
  groups() {
    const L = [...this.paths, ...this.bridges.map((b) => ({ pts: [b.a, b.b], w: b.w, bridge: b }))],
      up = L.map((_, i) => i),
      root = (i) => {
        while (up[i] !== i) i = up[i] = up[up[i]];
        return i;
      },
      m = new Map(),
      put = (k, o) => {
        const a = m.get(k);
        if (a) a.push(o);
        else m.set(k, [o]);
      },
      S = 12;
    L.forEach((p, i) => {
      for (const q of even(p.pts, 1.5))
        put(Math.floor(q[0] / S) * 100003 + Math.floor(q[1] / S), [q[0], q[1], i, p.w / 2]);
    });
    for (const [k, a] of m)
      for (const d of [0, 1, 100003, 100004, 100002]) {
        const b = m.get(k + d);
        if (b)
          for (const p of a)
            for (const q of b)
              if (
                p[2] !== q[2] &&
                Math.hypot(p[0] - q[0], p[1] - q[1]) < p[3] + q[3] - 0.4 &&
                root(p[2]) !== root(q[2])
              )
                up[root(p[2])] = root(q[2]);
      }
    for (const A of this.areas)
      if (A.pass) {
        let f = -1;
        const b = bbox(A.p);
        L.forEach((p, i) => {
          if (
            p.pts.some(
              (q) =>
                q[0] > b.x0 - 1 && q[0] < b.x1 + 1 && q[1] > b.z0 - 1 && q[1] < b.z1 + 1 && inPoly(A.p, q[0], q[1]),
            )
          ) {
            if (f < 0) f = root(i);
            else up[root(i)] = f = root(f);
          }
        });
      }
    return { L, of: L.map((_, i) => root(i)) };
  }
  /** Ties loose groups of ways to those that hang on a gate. */
  weld() {
    for (let t = 0; t < 14; t++) {
      const { L, of } = this.groups(),
        ok = new Set(),
        len = new Map();
      for (const g of this.gates) {
        const i = L.findIndex((p) => p.id === g.path && !p.bridge);
        if (i >= 0) ok.add(of[i]);
      }
      if (!ok.size) return;
      const own = L.map((_, i) => of[i]);
      L.forEach((p, i) => len.set(own[i], (len.get(own[i]) || 0) + polyLen(p.pts)));
      const main = [...ok].sort((a, b) => len.get(b) - len.get(a))[0],
        rest = [...len]
          .filter(([r, l]) => r !== main && (l > 30 || ok.has(r)) && !this._no?.has(r + ':' + Math.round(l)))
          .sort((a, b) => b[1] - a[1]);
      if (!rest.length) return;
      const A = [],
        B = [],
        id = rest[0][0];
      L.forEach((p, i) => {
        if (p.bridge) return;
        if (own[i] === main) A.push(...even(p.pts, 8));
        else if (own[i] === id) B.push(...even(p.pts, 8));
      });
      const c = [];
      for (const b of B) {
        let m = 1e18,
          a = null;
        for (const q of A) {
          const d = (q[0] - b[0]) ** 2 + (q[1] - b[1]) ** 2;
          if (d < m) {
            m = d;
            a = q;
          }
        }
        if (a) c.push([m, b]);
      }
      c.sort((a, b) => a[0] - b[0]);
      const M = new Set(L.filter((p, i) => !p.bridge && own[i] === main)),
        only = (q) => M.has(q);
      let n = 0;
      const got = [];
      for (const [, b] of c) {
        if (got.length > (rest[0][1] > 300 ? 2 : 0) || n++ > 40) break;
        if (got.some((q) => Math.hypot(q[0] - b[0], q[1] - b[1]) < 140)) continue;
        if (this.join(b, rest[0][1] > 300 ? 'main' : 'side', { only, wind: 0.4, sd: t, w: rest[0][1] > 300 ? 4.4 : 3 }))
          got.push(b);
      }
      if (!got.length) (this._no ||= new Set()).add(id + ':' + Math.round(rest[0][1]));
    }
  }
  /** Takes away ways that hang together with no gate. */
  prune() {
    const { L, of } = this.groups(),
      ok = new Set();
    this.gates.forEach((g) => {
      if (g.path !== undefined) {
        const i = L.findIndex((p) => p.id === g.path && !p.bridge);
        if (i >= 0) ok.add(of[i]);
      }
    });
    if (!ok.size) return 0;
    const n = this.paths.length,
      gone = new Set(L.filter((_, i) => !ok.has(of[i])));
    if (!gone.size) return 0;
    this.paths = this.paths.filter((p) => !gone.has(p));
    this.bridges = this.bridges.filter((b) => !L.some((p) => p.bridge === b && gone.has(p)));
    this.G = new Map();
    for (const p of [...this.paths, ...this.bridges.map((b) => ({ pts: [b.a, b.b], w: b.w, cls: 'bridge' }))])
      this.register(p);
    return n - this.paths.length;
  }
  // ---------------------------------------------------------------- ways
  register(P) {
    const p = P.pts;
    for (let i = 1; i < p.length; i++) {
      const a = p[i - 1],
        b = p[i],
        s = { a, b, dx: b[0] - a[0], dz: b[1] - a[1], l2: 0, r: P.w / 2, p: P };
      s.l2 = s.dx * s.dx + s.dz * s.dz || 1e-9;
      const m = s.r + 6;
      this._put(
        this.G,
        Math.min(a[0], b[0]) - m,
        Math.min(a[1], b[1]) - m,
        Math.max(a[0], b[0]) + m,
        Math.max(a[1], b[1]) + m,
        s,
      );
      this.R.seg(this.use, a, b, P.w / 2 + 0.4, (k) => {
        if (!this.use[k] || this.use[k] === 5) this.use[k] = 1;
      });
    }
    this._r = null;
  }
  /** Lays a path along given points (already checked). */
  lay(pts, cls, { w = WIDTH[cls], kind = cls } = {}) {
    if (!pts || pts.length < 2 || polyLen(pts) < 2) return null;
    const P = { pts: pts.map((q) => [r2(q[0]), r2(q[1])]), w, cls, k: kind, id: (this.nid = (this.nid ?? -1) + 1) };
    this.paths.push(P);
    this.register(P);
    return P;
  }
  /** Is there room for a path of width w along the points? */
  open(pts, w, tail = 0) {
    const D = this.solid(),
      e = even(pts, 2.5);
    for (let i = 0; i < e.length; i++) {
      if (tail && (i < tail || i >= e.length - tail)) continue;
      if (this.val(D, e[i][0], e[i][1]) < w / 2 + 0.7) return false;
    }
    return true;
  }
  /** Rounds off a way found on the grid. */
  smooth(p, w, eps = 5) {
    for (const e of [eps, 2.6, 1.4]) {
      const q = catmull(simplify(p, e), 5);
      if (this.open(q, w, 2)) return q;
    }
    const s = catmull(
      p.filter((_, i) => i % 2 === 0 || i === p.length - 1),
      5,
    );
    return this.open(s, w, 2) ? s : p;
  }
  /** Factor per metre for ways: hugs what exists a little, winds with the noise, dislikes borders and slopes. */
  cost(w, wind = 0, sd = 0, edge = 12) {
    const D = this.solid(),
      O = this.rim(),
      R = this.R,
      S = this.slope;
    return (k) => {
      if (D[k] < w / 2 + 1.6) return Infinity;
      let c = 1;
      if (this.occ[k] === 1) c += 1.2;
      else if (O[k] < edge) c += 0.8 * (1 - O[k] / edge);
      if (wind) {
        const i = k % R.nx,
          j = (k / R.nx) | 0;
        c += wind * (0.5 + 0.5 * N.s2(i / 17 + sd * 7.3, j / 17 - sd * 3.1)) ** 1.5;
      }
      const s = S[k];
      if (s > 0.05) c += (s - 0.05) * 60;
      return c;
    };
  }
  /** Nearest point of the existing ways: [x, z, d, path]. */
  nearest(x, z, far = 1e9, ok = null) {
    let b = null;
    for (const P of this.paths) {
      if (ok && !ok(P)) continue;
      const p = P.pts;
      for (let i = 1; i < p.length; i++) {
        const a = p[i - 1],
          c = p[i],
          dx = c[0] - a[0],
          dz = c[1] - a[1],
          t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1e-9))),
          u = a[0] + dx * t,
          v = a[1] + dz * t,
          d = Math.hypot(x - u, z - v);
        if (d < far) {
          far = d;
          b = [u, v, d, P];
        }
      }
    }
    return b;
  }
  /** Way from a point to the nearest existing way (or to the target first, if given). */
  join(from, cls, { wind = 0.6, sd = 0, to = null, w = WIDTH[cls], kind, first = [], eps, only = null } = {}) {
    const has = this.paths.length;
    if (!has && !to) return null;
    const own = new Set(),
      rk = RANK[cls];
    void rk;
    const near = (x, z) => this.pathGapOf(x, z, only) < 1.5,
      goal = to
        ? (k, x, z) => (x - to[0]) ** 2 + (z - to[1]) ** 2 < 46 || (has && near(x, z))
        : (k, x, z) => near(x, z);
    void own;
    const r = this.R.route(from, this.cost(w, wind, sd), goal, to);
    if (!r) return null;
    const e = r[r.length - 1],
      hit = this.nearest(e[0], e[1], 12, only),
      end =
        to && Math.hypot(e[0] - to[0], e[1] - to[1]) < 7 && !(hit && hit[2] < 3 && near(e[0], e[1]))
          ? to
          : hit
            ? [hit[0], hit[1]]
            : e;
    r[r.length - 1] = end.slice(0, 2);
    if (r.length === 1) r.unshift(from.slice(0, 2));
    return this.lay([...first, ...this.smooth(r, w, eps).slice(first.length ? 1 : 0)], cls, { w, kind });
  }
  pathGapOf(x, z, only) {
    let g = 6;
    for (const s of this._cell(this.G, x, z) || []) {
      if (only && !only(s.p)) continue;
      const t = Math.max(0, Math.min(1, ((x - s.a[0]) * s.dx + (z - s.a[1]) * s.dz) / s.l2));
      g = Math.min(g, Math.hypot(x - s.a[0] - s.dx * t, z - s.a[1] - s.dz * t) - s.r);
    }
    return g;
  }
  /** Way between two points; stretches that run beside existing ways are left out and both ends tied to them. */
  link(a, b, cls, { wind = 0.8, sd = 0, w = WIDTH[cls], kind, min = 26, eps } = {}) {
    const C = this.cost(w, wind, sd),
      near = (x, z) => this.pathGap(x, z) < 2.5,
      r = this.R.route(
        a,
        (k) => {
          const c = C(k);
          return this.use[k] === 1 ? c * 0.7 : c;
        },
        (k, x, z) => (x - b[0]) ** 2 + (z - b[1]) ** 2 < 20,
        b,
        0.65,
      );
    if (!r) return 0;
    r[r.length - 1] = b.slice(0, 2);
    const s = this.smooth(r, w, eps);
    let run = null,
      n = 0;
    const flush = (i) => {
      if (!run) return;
      let q = s.slice(run[0], i + 1);
      const L = polyLen(q);
      if (L >= min) {
        const u = this.nearest(...q[0], 14),
          v = this.nearest(...q[q.length - 1], 14);
        if (u) q = [[u[0], u[1]], ...q.slice(u[2] < 1 ? 1 : 0)];
        if (v) q = [...q.slice(0, v[2] < 1 ? -1 : undefined), [v[0], v[1]]];
        if ((u && v) || !this.paths.length) {
          if (this.lay(q, cls, { w, kind })) n++;
        }
      }
      run = null;
    };
    for (let i = 0; i < s.length; i++) {
      if (near(s[i][0], s[i][1])) flush(i);
      else if (!run) run = [Math.max(0, i - 1)];
    }
    flush(s.length - 1);
    return n;
  }
  /** Closed ways at a distance from the border, rounded. */
  loops(
    level,
    cls,
    {
      min = 220,
      field = this.rim(),
      max = 3,
      w = WIDTH[cls],
      kind,
      soft = 4,
      keep = null,
      gap = 2.5 + (cls === 'main' ? 0 : cls === 'side' ? 0.35 : 0.7),
    } = {},
  ) {
    const S = this.solid(),
      F = new Float32Array(this.R.n);
    for (let k = 0; k < F.length; k++) F[k] = Math.min(field[k] - level, S[k] - w / 2 - gap) + level;
    const L = this.R.contour(F, level)
        .filter((l) => (keep ? keep(l) : signedArea(l) > 0))
        .map((l) => [l, polyLen(l)])
        .filter((q) => q[1] > min)
        .sort((a, b) => b[1] - a[1])
        .slice(0, max),
      out = [];
    for (const [l] of L) {
      let p = even([...l, l[0]], 9);
      p.pop();
      const raw = p;
      for (let t = 0; t < soft; t++)
        p = p.map((q, i) => {
          const a = p[(i + p.length - 1) % p.length],
            b = p[(i + 1) % p.length];
          return [(a[0] + 2 * q[0] + b[0]) / 4, (a[1] + 2 * q[1] + b[1]) / 4];
        });
      p = p.map((q, i) => (this.val(S, q[0], q[1]) > w / 2 + 1.4 ? q : raw[i]));
      const c = catmull(p, 5, true);
      c.push(c[0].slice());
      const P = this.lay(c, cls, { w, kind });
      if (P) out.push(P);
    }
    return out;
  }
  /** Ways around ponds. */
  shore(off, cls, o = {}) {
    const D = this.R.edt((k) => this.use[k] === 2 || (this.occ[k] === 5 && o.water));
    const n = [];
    for (const l of this.loops(off, cls, {
      field: D,
      min: o.min ?? 60,
      max: o.max ?? 6,
      soft: 2,
      w: o.w,
      kind: o.kind,
      keep: (q) => {
        const b = bbox(q);
        return b.x1 - b.x0 > 14 && this.val(this.rim(), q[0][0], q[0][1]) > 5 && signedArea(q) < 0;
      },
    }))
      n.push(l);
    return n;
  }
  /** Straight way if there is room for all of it, cut where it is not. */
  straight(a, b, cls, o = {}) {
    const w = o.w ?? WIDTH[cls],
      D = this.solid(),
      e = even([a, b], 3),
      out = [];
    let run = [];
    const flush = () => {
      if (run.length > (o.min ?? 8))
        out.push(
          this.lay(
            [run[0], run[run.length - 1]].length && polyLen(run) > 1 ? even([run[0], run[run.length - 1]], 8) : run,
            cls,
            { w, kind: o.kind },
          ),
        );
      run = [];
    };
    for (const q of e)
      if (this.val(D, q[0], q[1]) > w / 2 + 0.9 && (this.occ[this.R.at(q[0], q[1])] ?? 9) < (o.out ? 2 : 1))
        run.push(q);
      else flush();
    flush();
    return out.filter(Boolean);
  }
  /** Bridge over water between two places on land. */
  bridge(a, b, w, style, rise = 0) {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (L < 4 || L > 95) return null;
    const B = {
      t: 'bridge',
      style,
      a: [r2(a[0]), r2(a[1])],
      b: [r2(b[0]), r2(b[1])],
      w,
      rise: r2(rise || Math.min(2.6, L * 0.06)),
      x: (a[0] + b[0]) / 2,
      z: (a[1] + b[1]) / 2,
    };
    this.bridges.push(B);
    this.register({ pts: [B.a, B.b], w, cls: 'bridge' });
    return B;
  }
  /** Bridges from the shore to the islands of a pond, joined to the ways. */
  islands(P, style, w = 2.4) {
    let n = 0;
    const wet = (x, z) => inPoly(P.p, x, z) && !P.holes.some((h) => inPoly(h, x, z));
    for (const h of P.holes) {
      let cx = 0,
        cz = 0;
      for (const q of h) {
        cx += q[0] / h.length;
        cz += q[1] / h.length;
      }
      const got = [],
        cand = [];
      for (let i = 0; i < 48; i++) {
        const t = (i / 48) * TAU,
          u = Math.cos(t),
          v = Math.sin(t);
        let s0 = -1,
          s1 = -1;
        for (let s = 1; s < 90; s += 0.5) {
          const q = wet(cx + u * s, cz + v * s);
          if (q && s0 < 0) s0 = s;
          if (!q && s0 >= 0) {
            s1 = s;
            break;
          }
        }
        if (s1 < 0) continue;
        const e = [cx + u * (s1 + 2.6), cz + v * (s1 + 2.6)];
        if (
          this.val(this.rim(), ...e) < 5 ||
          P.holes.some((o) => o !== h && inPoly(o, cx + u * (s1 + 0.6), cz + v * (s1 + 0.6)))
        )
          continue;
        cand.push([s1 - s0, [cx + u * (s0 - 2.6), cz + v * (s0 - 2.6)], e, t]);
      }
      cand.sort((a, b) => a[0] - b[0]);
      const mid = [r2(cx), r2(cz)];
      for (const [l, a, b, t] of cand) {
        if (got.length > 1 || l > 48) break;
        if (got.some((g) => Math.cos(g - t) > -0.35)) continue;
        const from = this.nearest(b[0], b[1], 60, (p) => p.cls !== 'bridge');
        if (!from) continue;
        const B = this.bridge(a, b, w, style);
        if (!B) continue;
        if (from[2] > 0.6) this.lay(even([b, [from[0], from[1]]], 5), 'side', { w });
        this.lay(even([a, mid], 4), 'side', { w });
        got.push(t);
        n++;
      }
      if (got.length) {
        h.used = true;
        this.area('side', this.blob(cx, cz, w * 0.9, w * 0.9, 0, 0.05, 12), 4, 0.5);
      }
    }
    return n;
  }
  // ---------------------------------------------------------------- entrances
  /** Chooses entrances; the first one is the main gate. */
  enter(n, apart, main = null) {
    const c = this.cand.slice(),
      out = [];
    if (!c.length) return out;
    const sc = (g) => g.s + (main ? main(g) : 0);
    c.sort((a, b) => sc(b) - sc(a));
    for (const g of c) {
      if (out.length >= n) break;
      if (out.some((o) => Math.hypot(o.x - g.x, o.z - g.z) < apart)) continue;
      out.push(g);
    }
    if (out.length < 2)
      for (const g of c) if (out.length < 2 && !out.some((o) => Math.hypot(o.x - g.x, o.z - g.z) < 25)) out.push(g);
    for (const g of c) if (g.foot && !out.some((o) => Math.hypot(o.x - g.x, o.z - g.z) < 9)) out.push(g); // the foot of a footbridge always gets a way
    this.gates = out.map((g, i) => ({ ...g, main: i === 0 }));
    for (const g of this.gates) this.lead(g);
    return this.gates;
  }
  /** Keeps the strip of an approach free that runs on inside the park. */
  lead(g) {
    if (g.rows)
      this.R.seg(this.use, [g.sx, g.sz], [g.x, g.z], (g.max || 5) / 2 + 1.2, (k) => {
        if (this.occ[k] < 2) this.use[k] = 1;
      });
  }
  /** First metres of a gate: ramp from the sidewalk, then straight on. Returns where the way goes on. */
  sill(g, w, cls, kind) {
    const p = [g.x + g.dx * 6, g.z + g.dz * 6];
    g.w = Math.min(w, g.max || w);
    g.k = kind || cls;
    g.p = p.map(r2);
    this.R.seg(this.use, [g.x, g.z], p, w / 2 + 1, (k) => {
      if (this.occ[k] < 2) this.use[k] = 1;
    });
    return p;
  }
  /** Way of the first gate that reaches its target, before anything else is placed. Options as in connect. */
  drive(o) {
    for (const g of this.gates) {
      const { cls, wind = 0, to, w = WIDTH[cls], kind } = o({ ...g, main: true }, 0);
      this.dirty();
      const P = this.join(this.sill(g, w, cls, kind), cls, { wind, sd: 1, to, w: g.w, kind });
      if (!P) continue;
      g.path = P.id;
      for (const q of this.gates) q.main = q === g;
      return P;
    }
    return null;
  }
  /** Ties every gate to the ways inside. o(g, i) gives class and options; gates that cannot be reached are given up. */
  connect(o = () => ({})) {
    const kept = [];
    this.gates.forEach((g, i) => {
      if (g.path !== undefined) {
        kept.push(g);
        return;
      }
      const {
          cls = g.main ? 'main' : i < 4 ? 'main' : 'side',
          wind = 0.7,
          to = null,
          w = WIDTH[cls],
          kind,
        } = o(g, i) || {},
        p = this.sill(g, w, cls, kind);
      const P = this.join(p, cls, { wind, sd: i + 1, to, w: g.w, kind });
      if (P) {
        g.path = P.id;
        kept.push(g);
      }
    });
    // streets whose place cannot be tied to the ways: other places, until there are two
    if (kept.length < 2) {
      const c = this.cand.slice().sort((a, b) => b.s - a.s),
        seen = [...this.gates, ...kept];
      let tries = 0;
      for (const q of c) {
        if (kept.length >= 2 || tries >= 40) break;
        if (seen.some((a) => Math.hypot(a.x - q.x, a.z - q.z) < 30)) continue;
        tries++;
        const g = { ...q, main: !kept.length };
        seen.push(g);
        this.lead(g);
        this.dirty();
        const { cls = 'side', to = null, w = WIDTH[cls], kind } = o(g, 0) || {},
          P = this.join(this.sill(g, w, cls, kind), cls, {
            wind: 0.7,
            sd: 40 + tries,
            to: this.paths.length ? null : to,
            w: g.w,
            kind,
          });
        if (P) {
          g.path = P.id;
          kept.push(g);
        }
      }
    }
    this.gates = kept;
    this.sills = kept.map((g) => {
      const x = g.sx ?? g.x,
        z = g.sz ?? g.z,
        dx = g.p[0] - x,
        dz = g.p[1] - z;
      return { x, z, dx, dz, l2: dx * dx + dz * dz || 1, r: g.w / 2 };
    });
  }
  // ---------------------------------------------------------------- things beside the ways
  prop(id, x, z, yaw = 0, r = 0.6, s = 1) {
    this.props.push([id, r2(x), r2(z), Math.round(Math.atan2(Math.sin(yaw), Math.cos(yaw)) * 100) / 100, s]);
    this.note(x, z, r);
  }
  /** Free place for a small thing of radius r? */
  spare(x, z, r, edge = r) {
    return (
      this.val(this.room(), x, z) >= 0 &&
      this.occ[this.R.at(x, z)] === 0 &&
      this.pathGap(x, z) >= edge &&
      this.val(this.hard(), x, z) > r + 0.4 &&
      this.clearOf(x, z, r)
    );
  }
  /** Distance to squares, ponds, buildings and everything given (ways and lawns do not count). */
  hard() {
    if (!this._h || this._hn !== this.areas.length + this.builds.length) {
      this._h = this.R.edt((k) => this.occ[k] > 0 || (this.use[k] > 1 && this.use[k] < 5));
      this._hn = this.areas.length + this.builds.length;
    }
    return this._h;
  }
  /** Every `step` metres beside a path: fn(x, z, yaw towards the path, side, k). off = distance from the edge of the path. */
  beside(P, step, off, fn, { both = false, from = step / 2, side = 1 } = {}) {
    const p = P.pts;
    let acc = from,
      s = 0,
      k = 0;
    for (let i = 1; i < p.length; i++) {
      const a = p[i - 1],
        b = p[i],
        l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (l < 1e-6) continue;
      const ux = (b[0] - a[0]) / l,
        uz = (b[1] - a[1]) / l;
      for (; acc < s + l; acc += step, k++) {
        const t = acc - s,
          x = a[0] + ux * t,
          z = a[1] + uz * t;
        for (const e of both ? [1, -1] : [k % 2 ? side : -side]) {
          const d = P.w / 2 + off,
            X = x + uz * e * d,
            Z = z - ux * e * d;
          fn(X, Z, Math.atan2(x - X, z - Z), e, k);
        }
      }
      s += l;
    }
  }
  /** Trees in rows along a path. */
  avenue(P, sp, step = 8.5, off = 2.4, sc = 1, both = true) {
    const R = PLANTS[PLANT[sp]][1];
    this.beside(
      P,
      step,
      off,
      (x, z, yaw, e, k) =>
        this.tree(sp, x, z, sc * (0.92 + 0.16 * hash01(x * 4, z * 4)), 1.2, Math.min(step * 0.42, R * 0.6)),
      { both },
    );
  }
  /** One plant if there is room: gap = distance from paths, r = share of ground it takes. */
  tree(sp, x, z, s = 1, gap = 1.2, r = 2) {
    const c = PLANT[sp],
      k = this.R.at(x, z);
    if (k < 0 || this.occ[k] !== 0 || (this.use[k] > 1 && this.use[k] < 5)) return false;
    if (this.pathGap(x, z) < gap || this.val(this.hard(), x, z) < Math.max(gap, r * 0.6) + 1 || !this.clearOf(x, z, r))
      return false;
    this.plants.push([c, x, z, s]);
    this.note(x, z, r);
    return true;
  }
  /** Row of things along a line: hedge, fence, wall (LINES in parks-kinds.js). Cut at paths, squares and everything given. */
  line(kind, pts, { gap = 0.8, closed = false, min = 3, lawn = true } = {}) {
    const p = even(closed ? [...pts, pts[0]] : pts, 2.5);
    let run = [];
    const flush = () => {
      if (polyLen(run) >= min) this.lines.push({ k: kind, p: simplify(run, 0.08).map((q) => [r2(q[0]), r2(q[1])]) });
      run = [];
    };
    for (const q of p) {
      const k = this.R.at(q[0], q[1]);
      if (
        k >= 0 &&
        this.occ[k] < 2 &&
        this.pathGap(q[0], q[1]) > gap &&
        (!lawn || !this.use[k] || this.use[k] === 5 || this.use[k] === 1)
      ) {
        run.push(q);
        this.note(q[0], q[1], 0.5);
      } else flush();
    }
    flush();
  }
  /** Border of the park: hedge or fence a little inside of the outline, open at the gates. */
  border(kind, off = 1.7) {
    const O = this.R.edt((k) => this.occ[k] > 0 && this.occ[k] !== 5 && this.occ[k] !== 8 && this.occ[k] !== 6);
    for (const l of this.R.contour(O, off))
      if (polyLen(l) > 30) {
        let p = even([...l, l[0]], 4);
        for (let t = 0; t < 2; t++)
          p = p.map((q, i) => {
            const a = p[Math.max(0, i - 1)],
              b = p[Math.min(p.length - 1, i + 1)];
            return [(a[0] + 2 * q[0] + b[0]) / 4, (a[1] + 2 * q[1] + b[1]) / 4];
          });
        this.line(kind, p, { gap: 1.1, min: 8 });
      }
  }
  /** Marks what grows where: 1 dense wood, 2 grove, 3 open, 4 single trees, 5 pines, 6 cherry trees, 7 bamboo, 8 plum trees, 9 beds only. */
  grow(poly, code) {
    this.R.poly(this.veg, poly, code);
    if (code === 3 || code === 4)
      this.R.poly(this.use, poly, (k) => {
        if (!this.use[k]) this.use[k] = 5;
      });
  }
  lawn(poly, kind = 'lawn', code = 4) {
    this.area(kind, poly);
    this.grow(poly, code);
  }
}
