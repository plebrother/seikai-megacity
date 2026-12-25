// Engine of the street pattern organic_tokyo: grows a quarter in the order in which such quarters grew. 1. barriers with their edge streets, 2. old roads that wind from gate to gate along
// cheap ground (least cost paths on a small raster), 3. the land between them divided piece by piece: every piece cut across or along until it is a block. Every end of a street is a
// "port": new streets keep their distance from the ports on the same street (T junctions) or start exactly there (crossings), so chance decides nothing that can be ugly.
import { ROADS as R } from '../../core/constants.js';
import {
  polyLen,
  resample,
  chaikin,
  offsetLine,
  closestOnLine,
  pointAt,
  dist2,
  inPoly,
  area,
  bbox,
  signedArea,
} from '../../core/geo.js';
import { region } from '../../core/polybool.js';
import { planarize, facesOf } from '../../core/planar.js';
import { hash01 } from '../../core/rng.js';
import { chords, extent, hermite } from './street-kit.mjs';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v),
  PI = Math.PI;
/** Smooth value noise, -1..1, in world coordinates: the same on both sides of a main road. */
export function noise(x, z, l, seed = 0) {
  const u = x / l,
    v = z / l,
    i = Math.floor(u),
    j = Math.floor(v),
    s = (t) => t * t * (3 - 2 * t),
    a = s(u - i),
    b = s(v - j),
    h = (p, q) => hash01(i + p, j + q, seed) * 2 - 1;
  return (h(0, 0) * (1 - a) + h(1, 0) * a) * (1 - b) + (h(0, 1) * (1 - a) + h(1, 1) * a) * b;
}
/** Douglas-Peucker. */
export function simplify(p, tol) {
  const n = p.length;
  if (n < 3) return p.slice();
  const keep = new Uint8Array(n),
    Q = [[0, n - 1]];
  keep[0] = keep[n - 1] = 1;
  while (Q.length) {
    const [a, b] = Q.pop(),
      A = p[a],
      B = p[b],
      dx = B[0] - A[0],
      dz = B[1] - A[1],
      l = Math.hypot(dx, dz);
    let m = tol,
      k = -1;
    for (let i = a + 1; i < b; i++) {
      const d = l > 1e-6 ? Math.abs((p[i][0] - A[0]) * dz - (p[i][1] - A[1]) * dx) / l : dist2(p[i], A);
      if (d > m) {
        m = d;
        k = i;
      }
    }
    if (k >= 0) {
      keep[k] = 1;
      Q.push([a, k], [k, b]);
    }
  }
  return p.filter((_, i) => keep[i]);
}
const unit = (dx, dz) => {
  const l = Math.hypot(dx, dz) || 1;
  return [dx / l, dz / l];
};
/** Angle difference of two undirected lines, 0..90 degrees in radians. */
export const lineAngle = (a, b) => {
  let d = Math.abs(a - b) % PI;
  if (d > PI / 2) d = PI - d;
  return d;
};

export class Town {
  constructor(sb) {
    this.sb = sb;
    this.rng = sb.rng;
    this.lines = [];
    this.ports = [];
    this.grid = new Map();
    this.areas = [];
    this.blocks = [];
    this.faces = [];
    this.sepMain = 42;
  }
  // ---------------------------------------------------------------- lines and ports
  key(x, z) {
    return (Math.floor(x / 32) + 4096) * 8192 + Math.floor(z / 32) + 4096;
  }
  near(x, z, r, fn) {
    for (let i = Math.floor((x - r) / 32); i <= Math.floor((x + r) / 32); i++)
      for (let j = Math.floor((z - r) / 32); j <= Math.floor((z + r) / 32); j++) {
        const l = this.grid.get((i + 4096) * 8192 + j + 4096);
        if (l)
          for (const p of l) {
            const d = Math.hypot(p.x - x, p.z - z);
            if (d <= r) fn(p, d);
          }
      }
  }
  /** The port at a place on a street or main road, a new one when there is none within 1.6 m. */
  port(x, z, lab, t) {
    let b = null,
      m = 1.6;
    this.near(x, z, m, (p, d) => {
      if (d < m) {
        m = d;
        b = p;
      }
    });
    if (!b) {
      b = { id: this.ports.length, x, z, arms: [], main: false };
      this.ports.push(b);
      const k = this.key(x, z);
      (this.grid.get(k) || this.grid.set(k, []).get(k)).push(b);
      if (t && lab) b.arms.push(t, [-t[0], -t[1]]);
    }
    if (lab?.k === 'main') {
      b.main = true;
      b.side = lab;
    }
    if (lab?.k === 'st') this.on(lab.id, b);
    return b;
  }
  on(id, p) {
    const L = this.lines[id];
    if (!L.ports.some((q) => q[1] === p.id)) L.ports.push([closestOnLine(L.pts, p.x, p.z).s, p.id]);
  }
  add(o) {
    const id = this.lines.length;
    this.lines.push({ pr: 0, ...o, id, ports: [] });
    return { k: 'st', id, path: !!o.path };
  }
  /** Adds a line whose ends lie on the ports a and b (either may be null) and notes its arms there. */
  lay(o, a, b) {
    const lab = this.add(o),
      p = o.pts,
      n = p.length,
      arm = (i) => {
        const q = p[i ? n - 1 : 0];
        let k = 1,
          l = 0;
        const at = (j) => p[i ? n - 1 - j : j];
        while (k < n - 1 && (l += dist2(at(k - 1), at(k))) < 12) k++;
        return unit(at(k)[0] - q[0], at(k)[1] - q[1]);
      };
    if (a) {
      a.arms.push(arm(0));
      this.on(lab.id, a);
    }
    if (b) {
      b.arms.push(arm(1));
      this.on(lab.id, b);
    }
    return lab;
  }
  /** May a new arm in direction d leave the port? */
  armFree(p, d, min = 0.62) {
    return p.arms.length < 4 && !p.arms.some((a) => a[0] * d[0] + a[1] * d[1] > min);
  }

  // ---------------------------------------------------------------- the land and its edges
  /** Parts of the superblock between barriers. spec(side) gives the edge street along a barrier or null (then blocks back onto it). */
  base(spec, canal) {
    const sb = this.sb,
      rings = [];
    let cur = null;
    for (const s of sb.sides) {
      if (s.pts.length < 2) continue;
      if (!cur) {
        cur = { s: [], a: s.pts[0] };
        rings.push(cur);
      }
      cur.s.push(s);
      if (dist2(s.pts[s.pts.length - 1], cur.a) < 0.02) cur = null;
    }
    const loops = [],
      none = { k: 'wall' };
    let bands = 0;
    const band = (pts, half, lab) => {
      const p = resample(simplify(pts, 0.8), 14),
        n = p.length;
      for (let i = 0; i < n - 1; i += 6) {
        const c = p.slice(Math.max(0, i - (i ? 1 : 0)), Math.min(n, i + 7));
        const L = offsetLine(c, half),
          Q = offsetLine(c, -half),
          o = [...L, ...Q.reverse()];
        loops.push({ pts: signedArea(o) < 0 ? o.reverse() : o, set: 1, src: () => lab });
        bands++;
      }
    };
    if (cur || !rings.length || Math.abs(area(rings[0].s.flatMap((s) => s.pts.slice(0, -1))) - area(sb.poly)) > 1) {
      rings.length = 0;
      const lab = { k: 'main', open: true, pts: [...sb.poly, sb.poly[0]], lo: 0, hi: 1e9, gates: [] };
      loops.push({ pts: sb.poly, set: 0, src: () => lab });
      for (const h of sb.holes) loops.push({ pts: h, set: 0, src: () => none });
    }
    for (const r of rings) {
      const pts = [],
        src = [];
      for (const s of r.s) {
        let lab = none;
        if (s.t === 'road') {
          const L = polyLen(s.pts);
          lab = {
            k: 'main',
            open: s.open !== false && L > 55,
            pts: s.pts,
            L,
            lo: s.c0 ?? 20,
            hi: L - (s.c1 ?? 20),
            cls: s.cls,
            gates: [],
          };
          if (lab.hi - lab.lo < 2) lab.open = false;
          s.lab = lab;
        } else if (s.t === 'land' && !s.edge && s.id !== 'none' && polyLen(s.pts) > 40) {
          const L = polyLen(s.pts);
          lab = {
            k: 'main',
            land: 1,
            open: true,
            pts: s.pts,
            L,
            lo: 10,
            hi: L - 10,
            gates: [],
          }; /* the border to the next part: streets run up to it, stage 40 joins them to what lies behind */
        } else {
          let e = polyLen(s.pts) > 50 ? spec(s) : null;
          if (e) {
            /* no street where the land behind the edge is closed to streets: dikes, slopes */ const m = resample(
              offsetLine(s.pts, -(e.w / 2 + (e.sw || 0) + 2)),
              20,
            );
            if (m.filter((q) => sb.ok(q[0], q[1])).length < m.length * 0.6) e = null;
          }
          if (e) {
            band(s.pts, e.w / 2 + (e.sw || 0) + (s.t === 'park' ? 1 : 2), { k: 'edge', spec: e });
            lab = { k: 'edge', spec: e };
          }
        }
        for (let i = 0; i < s.pts.length - 1; i++) {
          pts.push(s.pts[i]);
          src.push(lab);
        }
      }
      loops.push({ pts, set: 0, src });
    }
    for (const c of sb.canals) {
      const e = canal(c);
      band(c.pts, c.half + e.w / 2 + (e.sw || 0) + 0.5, { k: 'edge', spec: e });
    }
    const e1 = spec({ t: 'closed' });
    if (e1)
      for (const pts of closedLand(sb)) {
        const lab = { k: 'edge', spec: e1 };
        loops.push({ pts, set: 1, src: () => lab });
        bands++;
      }
    for (const g of sb.gates) {
      const lab = [...sb.sides, ...sb.inner][g.side]?.lab;
      if (lab?.open)
        lab.gates.push({
          x: g.x,
          z: g.z,
          dx: g.dx,
          dz: g.dz,
          s: closestOnLine(lab.pts, g.x, g.z).s,
          w: hash01(Math.round(g.x), Math.round(g.z), 7),
        });
    }
    const size = (f) => f.reduce((s, q) => s + area(q.poly), 0),
      cut = (e) =>
        region(
          e
            ? loops.map((o, i) =>
                i
                  ? {
                      ...o,
                      pts: o.pts.map((p, k) => [
                        p[0] + e * (hash01(i, k, 5) - 0.5),
                        p[1] + e * (hash01(i, k, 6) - 0.5),
                      ]),
                    }
                  : o,
              )
            : loops,
          (w) => w[0] > 0 && !(w[1] > 0),
          { minArea: 1500 },
        );
    let F = bands ? cut(0) : null;
    /* outlines that touch each other exactly can lose the whole land: the same cut with the bands moved by centimetres */ if (
      F &&
      size(F) < 0.4 * area(sb.poly)
    )
      for (const e of [0.05, 0.13, 0.4]) {
        const G = cut(e);
        if (size(G) > 1.5 * size(F)) F = G;
      }
    if (!F?.length) {
      const o = loops[0],
        h = loops.slice(1);
      F = [
        {
          poly: o.pts,
          src: o.pts.map((_, i) => (typeof o.src === 'function' ? o.src(i) : o.src[i])),
          holes: h.map((q) => q.pts),
          holeSrc: h.map((q) => q.pts.map((_, i) => (typeof q.src === 'function' ? q.src(i) : q.src[i]))),
        },
      ];
    }
    return F.map((f) => {
      const rs = [this.ring(f.poly, f.src), ...f.holes.map((h, i) => this.ring(h, f.holeSrc[i]))];
      const part = {
        poly: rs[0].p,
        rings: rs,
        area: area(f.poly) - f.holes.reduce((s, h) => s + area(h), 0),
        box: bbox(f.poly),
      };
      for (const i of this.loose || []) this.lines[i].part = part;
      this.loose = null;
      return part;
    });
  }
  /** One outline: edge streets become lines, their stretches get street labels. */
  ring(p0, src) {
    let ext = null;
    if (src.every((q) => q.k === 'edge')) {
      /* a square or park all around which a street runs: round corners; where a main road passes close by it serves as that side */ const e =
          src[0],
        c = simplify([...p0, p0[0]], 1.5);
      c.pop();
      let m = 0;
      for (let i = 1; i < c.length; i++)
        if (dist2(c[i], c[(i + 1) % c.length]) > dist2(c[m], c[(m + 1) % c.length])) m = i;
      const mid = [(c[m][0] + c[(m + 1) % c.length][0]) / 2, (c[m][1] + c[(m + 1) % c.length][1]) / 2],
        o = [mid];
      for (let i = 1; i <= c.length; i++) o.push(c[(m + i) % c.length]);
      const q = [];
      o.forEach((a, i) => {
        const z = o[(i + o.length - 1) % o.length],
          b = o[(i + 1) % o.length],
          cut = (w) => {
            const L = dist2(a, w),
              t = Math.min(9, L / 2.2) / (L || 1);
            return [a[0] + (w[0] - a[0]) * t, a[1] + (w[1] - a[1]) * t];
          },
          u = unit(a[0] - z[0], a[1] - z[1]),
          v = unit(b[0] - a[0], b[1] - a[1]);
        if (u[0] * v[0] + u[1] * v[1] > 0.9) q.push(a);
        else {
          const A = cut(z),
            B = cut(b);
          q.push(A, [(A[0] + B[0] + 2 * a[0]) / 4, (A[1] + B[1] + 2 * a[1]) / 4], B);
        }
      });
      p0 = resample([...q, q[0]], 8);
      p0.pop();
      const mains = this.sb.sides.filter((w) => w.t === 'road' && w.lab?.open);
      ext = mains.length ? mains : null;
      src = p0.map((a, i) => {
        const b = p0[(i + 1) % p0.length],
          x = (a[0] + b[0]) / 2,
          z = (a[1] + b[1]) / 2;
        return mains.some((w) => closestOnLine(w.pts, x, z).d < (w.w || 14) / 2 + 26) ? { k: 'wall' } : e;
      });
    }
    const p = [],
      l = [];
    p0.forEach((q, i) => {
      if (dist2(q, p0[(i + 1) % p0.length]) > 0.05) {
        p.push([q[0], q[1]]);
        l.push(src[i]);
      }
    });
    const n = p.length;
    if (n < 3) return { p: p0.map((q) => [q[0], q[1]]), l: p0.map(() => ({ k: 'wall' })) };
    let k0 = 0;
    while (k0 < n && l[k0].spec === l[(k0 + n - 1) % n].spec && l[k0].k === l[(k0 + n - 1) % n].k) k0++;
    if (k0 === n) k0 = 0;
    for (let k = 0; k < n;) {
      const i = (k0 + k) % n;
      if (l[i].k !== 'edge') {
        k++;
        continue;
      }
      const run = [p[i]];
      let m = 0;
      while (k + m < n && l[(i + m) % n].k === 'edge') {
        run.push(p[(i + m + 1) % n]);
        m++;
      }
      const L = polyLen(run),
        e = l[i].spec;
      let lab = { k: 'wall' };
      if (L > 32) {
        const full = m === n;
        lab = this.add({
          cls: e.cls,
          w: e.w,
          sw: e.sw || 0,
          lf: e.lf,
          lb: e.lb,
          x: e.x,
          name: e.name,
          pr: 40,
          pts: run,
          edge: true,
        });
        lab.edge = true;
        if (!full) {
          const a = l[(i + n - 1) % n],
            b = l[(i + m) % n];
          this.on(lab.id, this.port(run[0][0], run[0][1], a.k === 'main' ? a : null));
          this.on(lab.id, this.port(run[run.length - 1][0], run[run.length - 1][1], b.k === 'main' ? b : null));
        }
      }
      if (ext && lab.k === 'st' && m < n)
        for (const [a, b] of [
          [run[0], run[1]],
          [run[run.length - 1], run[run.length - 2]],
        ]) {
          let best = null;
          for (const w of ext) {
            const c = closestOnLine(w.pts, a[0], a[1]);
            if (!best || c.d < best.d) best = { d: c.d, w, c };
          }
          if (best.d > 60) continue;
          const o = this.attachMain(best.w.lab, best.c.x, best.c.z, a, 24);
          if (!o) continue;
          (this.loose ||= []).push(this.lines.length);
          this.lay(
            { cls: e.cls, w: e.w, sw: e.sw || 0, lf: 1, lb: 1, pr: 39, pts: [a, [o.x, o.z]] },
            this.port(a[0], a[1]),
            this.dock(o, o.lab),
          );
          void b;
        }
      for (let q = 0; q < m; q++) l[(i + q) % n] = lab;
      k += m;
    }
    return { p, l };
  }

  // ---------------------------------------------------------------- where a street may end
  /** Best place for the end of a street near (x, z) on an existing street: { x, z, s, n: normal towards `from`, port } or null. */
  attach(id, x, z, from, { sep = 24, cross = 0.3, reach = 42 } = {}) {
    const L = this.lines[id];
    if (L.skip) {
      sep = this.sepMain;
      reach = 60;
    }
    const p = L.pts,
      len = polyLen(p),
      c = closestOnLine(p, x, z),
      want = this.rng.chance(L.path ? 0.75 : cross);
    let best = null;
    for (let k = -8; k <= 8; k++) {
      const s = c.s + k * 5;
      if (Math.abs(k * 5) > reach || s < sep || s > len - sep) continue;
      const q = pointAt(p, s);
      let bad = 0;
      this.near(q.x, q.z, sep, () => {
        bad = 1;
      });
      if (bad) continue;
      const o = this.landing(q.x, q.z, [q.dx ?? 0, q.dz ?? 0], from, p, s);
      if (!o) continue;
      const cost = Math.abs(k * 5) + (want ? 30 : 0);
      if (!best || cost < best.cost) best = { ...o, cost, s };
    }
    this.near(c.x, c.z, reach, (q, d) => {
      if (!L.ports.some((w) => w[1] === q.id)) return;
      const s = closestOnLine(p, q.x, q.z).s,
        o = this.landing(q.x, q.z, null, from, p, s);
      if (!o || !this.armFree(q, o.n)) return;
      const cost = d + (want ? -10 : 34);
      if (!best || cost < best.cost) best = { ...o, cost, s, port: q };
    });
    return best;
  }
  landing(x, z, _t, from, p, s) {
    const a = pointAt(p, Math.max(0, s - 6)),
      b = pointAt(p, s + 6),
      t = unit(b.x - a.x, b.z - a.z);
    let n = [-t[1], t[0]];
    if ((from[0] - x) * n[0] + (from[1] - z) * n[1] < 0) n = [-n[0], -n[1]];
    const f = unit(from[0] - x, from[1] - z);
    if (f[0] * n[0] + f[1] * n[1] < 0.25) return null;
    return { x, z, n, t };
  }
  /** The same on a main road: only between its corners, away from other side streets, best at a gate. */
  attachMain(lab, x, z, from, reach = 60) {
    if (!lab.open) return null;
    const c = closestOnLine(lab.pts, x, z);
    let best = null;
    const tryAt = (s, pen, g) => {
      if (s < lab.lo || s > lab.hi) return;
      const q = pointAt(lab.pts, s);
      let bad = 0;
      this.near(q.x, q.z, this.sepMain, (p, d) => {
        if (p.main || d < 18) bad = 1;
      });
      if (bad) return;
      const o = this.landing(q.x, q.z, null, from, lab.pts, s);
      if (!o) return;
      const cost = Math.abs(s - c.s) + pen;
      if (!best || cost < best.cost) best = { ...o, cost, s, gate: g, lab };
    };
    for (const g of lab.gates) if (Math.abs(g.s - c.s) < reach) tryAt(g.s, -14, g);
    for (let k = -10; k <= 10; k++) if (Math.abs(k * 6) <= reach) tryAt(c.s + k * 6, 0);
    return best;
  }
  /** Port for a landing place, on the street or main road `lab`. */
  dock(o, lab) {
    return o.port || this.port(o.x, o.z, lab, o.t);
  }

  // ---------------------------------------------------------------- division of the land
  /** Pieces of land between the streets that exist now. */
  divide(part) {
    const src = [];
    for (const r of part.rings) {
      const n = r.p.length;
      let k0 = 0;
      while (k0 < n && r.l[k0] === r.l[(k0 + n - 1) % n]) k0++;
      if (k0 === n) {
        src.push({ pts: [...r.p, r.p[0]], pr: 1e6, lab: r.l[0] });
        continue;
      }
      for (let k = 0; k < n;) {
        const i = (k0 + k) % n,
          run = [r.p[i]];
        let m = 0;
        while (k + m < n && r.l[(i + m) % n] === r.l[i]) {
          run.push(r.p[(i + m + 1) % n]);
          m++;
        }
        src.push({ pts: run, pr: 1e6, lab: r.l[i] });
        k += m;
      }
    }
    for (const L of this.lines)
      if (!L.edge && L.part === part)
        src.push({ pts: L.pts, pr: 100 - L.id * 0.01, lab: { k: 'st', id: L.id, path: !!L.path } });
    for (let round = 0; ; round++) {
      const g = planarize(src, { snap: 1.5, endSnap: 6 }),
        F = facesOf(g, { minArea: 60 }),
        holes = F.filter((f) => f.holes.some((h) => h.area > 200));
      if (!holes.length || round > 1) {
        const inner = part.rings.slice(1);
        return F.filter((f) => {
          const c = innerPoint(f.poly);
          return c && !inner.some((h) => inPoly(h.p, c[0], c[1]));
        }).map((f) => ({
          p: f.poly.map((q) => [q[0], q[1]]),
          l: f.idx.map((i) => src[g.edges[f.sides[i].e].line].lab),
        }));
      }
      // a hole without a street to it: two links on opposite sides
      for (const f of holes)
        for (const h of f.holes) {
          if (h.area <= 200) continue;
          const a = this.rng.f(0, PI),
            c = innerPoint(h.poly) || h.poly[0];
          for (const s of [0, PI]) {
            const dx = Math.cos(a + s),
              dz = Math.sin(a + s),
              H = chords(h.poly, c[0], c[1], dx, dz),
              O = [f.poly, ...f.holes.filter((w) => w !== h).map((w) => w.poly)].flatMap((w) =>
                chords(w, c[0], c[1], dx, dz),
              );
            if (!H.length || !O.length) continue;
            const t0 = Math.max(...H.map((q) => q.t1)),
              t1 = Math.min(...O.flatMap((q) => [q.t0, q.t1]).filter((t) => t > t0));
            if (!Number.isFinite(t1) || t1 - t0 < 1) continue;
            const pts = [
                [c[0] + dx * t0, c[1] + dz * t0],
                [c[0] + dx * t1, c[1] + dz * t1],
              ],
              lab = this.lay(
                { cls: R.LANE, w: 5.2, lf: 1, lb: 1, sw: 0, pts, part, pr: 20 },
                this.port(...pts[0]),
                this.port(...pts[1]),
              );
            src.push({ pts, pr: 90, lab });
            const end = (p, k) => {
              let bl = null,
                bd = 6;
              for (const R1 of part.rings)
                for (let i = 0; i < R1.p.length; i++) {
                  const e = closestOnLine([R1.p[i], R1.p[(i + 1) % R1.p.length]], p[0], p[1]).d;
                  if (e < bd) {
                    bd = e;
                    bl = R1.l[i];
                  }
                }
              if (bl?.k === 'wall') this.lines[lab.id][k] = 1;
            };
            end(pts[0], 'wa');
            end(pts[1], 'wb');
          }
        }
    }
  }
  /** Prepares a piece for cutting: arc lengths, corners. */
  piece(q) {
    if (q.S) return q;
    const p = q.p,
      n = p.length,
      S = [0];
    for (let i = 0; i < n; i++) S.push(S[i] + dist2(p[i], p[(i + 1) % n]));
    q.S = S;
    q.C = [];
    for (let i = 0; i < n; i++) {
      const a = p[(i + n - 1) % n],
        b = p[i],
        c = p[(i + 1) % n],
        u = unit(b[0] - a[0], b[1] - a[1]),
        v = unit(c[0] - b[0], c[1] - b[1]);
      if (u[0] * v[0] + u[1] * v[1] < 0.84) q.C.push(S[i]);
    }
    q.A = area(p);
    q.thick = (2 * q.A) / S[n];
    return q;
  }
  at(q, s) {
    const T = q.S[q.S.length - 1];
    s = ((s % T) + T) % T;
    let a = 0,
      b = q.p.length;
    while (b - a > 1) {
      const m = (a + b) >> 1;
      if (q.S[m] <= s) a = m;
      else b = m;
    }
    const A = q.p[a],
      B = q.p[(a + 1) % q.p.length],
      l = q.S[a + 1] - q.S[a] || 1,
      t = (s - q.S[a]) / l;
    return {
      x: A[0] + (B[0] - A[0]) * t,
      z: A[1] + (B[1] - A[1]) * t,
      i: a,
      s,
      t: [(B[0] - A[0]) / l, (B[1] - A[1]) / l],
    };
  }
  /** End of a cut near arc position s0 of the outline; (dx, dz) points into the piece along the cut. */
  fit(q, s0, dx, dz, o) {
    const T = q.S[q.S.length - 1],
      want = this.rng.chance(o.cross),
      wantP = this.rng.chance(0.8),
      sep = o.sep,
      H = this.at(q, s0);
    let best = null;
    const score = (a, extra, port, gate) => {
      const lab = q.l[a.i],
        nx = -a.t[1],
        nz = a.t[0],
        c = nx * dx + nz * dz;
      if (c < 0.5) return;
      let cd = 1e9;
      for (const k of q.C) {
        let d = Math.abs(k - a.s);
        if (d > T / 2) d = T - d;
        if (d < cd) cd = d;
      }
      if (cd < o.corner) return;
      let cost = Math.hypot(a.x - H.x, a.z - H.z) * 0.8 + 70 * (1 - c) * (1 - c) + (cd < o.corner + 8 ? 10 : 0) + extra;
      if (lab.k === 'wall' || (lab.k === 'main' && !lab.open)) {
        if (o.noWall) return;
        cost += 26;
      }
      if (best && cost >= best.cost) return;
      let bad = 0;
      if (lab.k === 'main' && lab.open) {
        const m = closestOnLine(lab.pts, a.x, a.z).s;
        if (m < lab.lo || m > lab.hi) return;
        this.near(a.x, a.z, this.sepMain, (p, d) => {
          if (p !== port && (p.main || d < sep)) bad = 1;
        });
        if (port && port.main) return;
      } else if (lab.k === 'st')
        this.near(a.x, a.z, this.lines[lab.id].skip ? this.sepMain : sep, (p) => {
          if (p !== port) bad = 1;
        });
      if (bad) return;
      best = { s: a.s, x: a.x, z: a.z, i: a.i, n: [nx, nz], t: a.t, cost, port, gate, lab };
    };
    const lab0 = q.l[H.i],
      R0 = o.reach;
    for (let k = 0; k <= R0; k += 4)
      for (const e of k ? [1, -1] : [1]) {
        const a = this.at(q, s0 + k * e);
        if (q.l[a.i] !== lab0 && k > 12) continue;
        score(a, want ? 14 : 0, null);
      }
    // crossings: exactly opposite a street on the other side
    if (lab0.k === 'st')
      this.near(H.x, H.z, R0, (p) => {
        const c = this.onRing(q, p.x, p.z, H.s, R0 + 14);
        if (!c || !this.armFree(p, [dx, dz])) return;
        const path = q.l[c.i].path;
        score(c, (path ? wantP : want) ? -24 : 60, p);
      });
    if (lab0.k === 'main' && lab0.open)
      for (const g of lab0.gates)
        if (Math.hypot(g.x - H.x, g.z - H.z) < R0 + 12) {
          const c = this.onRing(q, g.x, g.z, H.s, R0 + 20);
          if (c) score(c, -16, null, g);
        }
    return best;
  }
  /** Place of a point on the outline of a piece near arc position s, or null. */
  onRing(q, x, z, s, r) {
    const n = q.p.length,
      T = q.S[n];
    let b = null,
      m = 2.2;
    const a = this.at(q, s - r).i;
    for (let k = 0, i = a; k < n; k++, i = (i + 1) % n) {
      let d = q.S[i] - s;
      d -= Math.round(d / T) * T;
      if (d > r) {
        if (k) break;
      }
      const A = q.p[i],
        B = q.p[(i + 1) % n],
        dx = B[0] - A[0],
        dz = B[1] - A[1],
        l2 = dx * dx + dz * dz || 1,
        t = clamp(((x - A[0]) * dx + (z - A[1]) * dz) / l2, 0, 1),
        e = Math.hypot(A[0] + dx * t - x, A[1] + dz * t - z);
      if (e < m) {
        m = e;
        const l = Math.sqrt(l2);
        b = { x: A[0] + dx * t, z: A[1] + dz * t, i, s: q.S[i] + l * t, t: [dx / l, dz / l] };
      }
    }
    return b;
  }
  /** Best cut of a piece along (dx, dz) near the places w (offsets across the direction from (cx, cz)). Returns { a, b, pts, parts } or null. */
  cut(q, cx, cz, dx, dz, W, o) {
    this.piece(q);
    let best = null;
    const d0x = dx,
      d0z = dz;
    for (const [i, w] of W.entries()) {
      dx = d0x;
      dz = d0z;
      let x = cx - dz * w,
        z = cz + dx * w;
      const H = chords(q.p, x, z, dx, dz);
      if (!H.length) continue;
      let c = H[0];
      for (const h of H) if (h.t1 - h.t0 > c.t1 - c.t0) c = h;
      if (c.t1 - c.t0 < (o.minL ?? 24)) continue;
      // turn the cut square to the two sides it joins: rows that bend keep even blocks
      if (o.square) {
        const m = (c.t0 + c.t1) / 2,
          mx = x + dx * m,
          mz = z + dz * m,
          A = this.seg(q, c.i0),
          B = this.seg(q, c.i1),
          e = unit(B[1] - A[1], A[0] - B[0]);
        if (e[0] * dx + e[1] * dz > 0.7) {
          const K = chords(q.p, mx, mz, e[0], e[1]).find((h) => h.t0 < 0 && h.t1 > 0);
          if (K && K.t1 - K.t0 < (c.t1 - c.t0) * 1.15) {
            x = mx;
            z = mz;
            dx = e[0];
            dz = e[1];
            c = K;
          }
        }
      }
      const sa = q.S[c.i0] + dist2(q.p[c.i0], [x + dx * c.t0, z + dz * c.t0]),
        sb = q.S[c.i1] + dist2(q.p[c.i1], [x + dx * c.t1, z + dz * c.t1]),
        a = this.fit(q, sa, dx, dz, o);
      if (!a) continue;
      const b = this.fit(q, sb, -dx, -dz, o);
      if (!b || a.i === b.i) continue;
      if (o.noWall !== false && a.lab.k === 'wall' && b.lab.k === 'wall') continue;
      const len = Math.hypot(b.x - a.x, b.z - a.z),
        sk = Math.abs((b.x - a.x) * dz - (b.z - a.z) * dx) / (len || 1),
        cost = a.cost + b.cost + 80 * sk * sk + i * 3;
      if (len < (o.minL ?? 24) || (best && cost >= best.cost)) continue;
      best = { a, b, cost };
      if (cost < 6) break;
    }
    if (!best || best.cost > (o.max ?? 90)) return null;
    const { a, b } = best;
    for (const m of [1, 0.4, 0]) {
      const pts = this.curve(a, b, q, o, m);
      if (!pts) continue;
      const parts = this.split(q, a, b, pts);
      if (parts.some((r) => r.A < o.minA || r.thick < o.minT)) continue;
      return { a, b, pts, parts };
    }
    return null;
  }
  /** Course of a street between two places on the outline: leaves both nearly square, follows the contour on slopes, wanders like an old field path. */
  curve(a, b, q, o, m) {
    const { sb } = this,
      L = Math.hypot(b.x - a.x, b.z - a.z),
      u = [(b.x - a.x) / L, (b.z - a.z) / L],
      turn = (n, s) => {
        const c = (n[0] * u[0] + n[1] * u[1]) * s,
          k = clamp((0.94 - c) * 2.2, 0, 0.75) + (m > 0.5 ? (o.bend || 0) * 0.3 : 0);
        return unit(n[0] * k + u[0] * s * (1 - k), n[1] * k + u[1] * s * (1 - k));
      },
      ta = turn(a.n, 1),
      tb = turn(b.n, -1),
      straight =
        ta[0] * u[0] + ta[1] * u[1] > 0.995 && -(tb[0] * u[0] + tb[1] * u[1]) > 0.995 && !(o.wig * m) && !(o.hill * m);
    if (straight)
      return [
        [a.x, a.z],
        [b.x, b.z],
      ];
    let p = hermite([a.x, a.z], ta, [b.x, b.z], tb, 0.33, 11);
    const n = p.length - 1,
      wig = Math.min((o.wig || 0) * 1.5, L * 0.1) * m,
      ha = o.hill ? sb.hs(a.x, a.z) : 0,
      hb = o.hill ? sb.hs(b.x, b.z) : 0;
    if (n > 2 && (wig || o.hill)) {
      const d = p.map((c, i) => {
        if (!i || i === n) return 0;
        const t = i / n,
          win = clamp((Math.min(t, 1 - t) * L - 9) / 26, 0, 1);
        let v = wig * noise(c[0], c[1], o.wl || 74, 3) * 1.6;
        if (o.hill && m) {
          const g = sb.grad(c[0], c[1], 20),
            gp = -g[0] * u[1] + g[1] * u[0];
          if (Math.abs(gp) > 0.045) v += clamp((ha + (hb - ha) * t - sb.hs(c[0], c[1])) / gp, -16, 16) * m;
        }
        return v * win;
      });
      p = p.map((c, i) => {
        const e = i && i < n ? (d[i - 1] + 2 * d[i] + d[i + 1]) / 4 : 0;
        return [c[0] - u[1] * e, c[1] + u[0] * e];
      });
    }
    for (let i = 1; i < n; i++) if (!inPoly(q.p, p[i][0], p[i][1])) return null;
    if (o.clear) {
      const N = q.p.length;
      for (let i = 1; i < n; i++) {
        const t = i / n,
          far = Math.min(t, 1 - t) * L;
        if (far < o.clear * 1.6) continue;
        for (let k = 0; k < N; k++) {
          const A = q.p[k],
            B = q.p[(k + 1) % N],
            ex = B[0] - A[0],
            ez = B[1] - A[1],
            w = clamp(((p[i][0] - A[0]) * ex + (p[i][1] - A[1]) * ez) / (ex * ex + ez * ez || 1), 0, 1),
            fx = A[0] + ex * w - p[i][0],
            fz = A[1] + ez * w - p[i][1];
          if (fx * fx + fz * fz < o.clear * o.clear) return null;
        }
      }
    }
    return simplify(p, 0.25);
  }
  /** Direction of an outline segment. */
  seg(q, i) {
    const l = q.S[i + 1] - q.S[i] || 1,
      a = q.p[i],
      b = q.p[(i + 1) % q.p.length];
    return [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
  }
  split(q, a, b, pts) {
    const n = q.p.length,
      lab = { k: 'new' },
      mid = pts.slice(1, -1),
      walk = (A, B, m) => {
        const p = [[A.x, A.z]],
          l = [q.l[A.i]];
        for (let i = (A.i + 1) % n; ; i = (i + 1) % n) {
          if (dist2(p[p.length - 1], q.p[i]) > 0.02) {
            p.push(q.p[i]);
            l.push(q.l[i]);
          } else l[l.length - 1] = q.l[i];
          if (i === B.i) break;
        }
        if (dist2(p[p.length - 1], [B.x, B.z]) > 0.02) {
          p.push([B.x, B.z]);
          l.push(lab);
        } else {
          p[p.length - 1] = [B.x, B.z];
          l[l.length - 1] = lab;
        }
        for (const c of m) {
          p.push(c);
          l.push(lab);
        }
        return this.piece({ p, l, g: q.g });
      };
    return [walk(a, b, mid.slice().reverse()), walk(b, a, mid)];
  }
  /** Makes a cut real: the street, its ports, the labels of the two pieces. */
  commit(c, o) {
    const pa = this.end(c.a),
      pb = this.end(c.b);
    const lab = this.lay({ ...o, pts: c.pts }, pa, pb);
    for (const r of c.parts) r.l = r.l.map((l) => (l.k === 'new' ? lab : l));
    this.lines[lab.id].grade = Math.abs(this.sb.hs(c.a.x, c.a.z) - this.sb.hs(c.b.x, c.b.z)) / polyLen(c.pts);
    if (c.a.lab.k === 'wall') this.lines[lab.id].wa = 1;
    if (c.b.lab.k === 'wall') this.lines[lab.id].wb = 1;
    return lab;
  }
  /** Pieces of main roads inside the land where nothing may join (heads of bridges, unfinished ends): streets stop before them. */
  avoid() {
    const add = [];
    for (const s of this.sb.inner) {
      if (s.t !== 'road' || s.open !== false || s.pts.length < 2) continue;
      const b = bbox(s.pts);
      for (const l of this.lines) {
        if (l.skip || l.pts.length < 2) continue;
        const R = (s.w || 14) / 2 + l.w / 2 + 3;
        if (
          !l.pts.some(
            (q, i) =>
              i &&
              Math.min(q[0], l.pts[i - 1][0]) < b.x1 + R &&
              Math.max(q[0], l.pts[i - 1][0]) > b.x0 - R &&
              Math.min(q[1], l.pts[i - 1][1]) < b.z1 + R &&
              Math.max(q[1], l.pts[i - 1][1]) > b.z0 - R,
          )
        )
          continue;
        const p = resample(l.pts, 4),
          ok = p.map((q) => closestOnLine(s.pts, q[0], q[1]).d > R);
        if (ok.every(Boolean)) continue;
        const runs = [];
        for (let i = 0; i < p.length;) {
          let k = i;
          while (k < p.length && ok[k] === ok[i]) k++;
          if (ok[i] && k - i > 5) runs.push(p.slice(i, k));
          i = k;
        }
        l.pts = runs.length ? simplify(runs[0], 0.3) : [];
        for (const q of runs.slice(1)) add.push({ ...l, id: -1, ports: [], pts: simplify(q, 0.3) });
      }
    }
    this.lines.push(...add);
  }
  /** An edge street that runs close beside a main road serves nobody: the land between them is too thin for a house. These parts go. */
  hug() {
    const mains = [...this.sb.sides, ...this.sb.inner]
        .filter((s) => s.t === 'road' && s.pts.length > 1)
        .map((s) => ({ s, b: bbox(s.pts), r: (s.w || 14) / 2 + 17 })),
      add = [],
      gone = [];
    for (const l of this.lines) {
      if (!l.edge || l.pts.length < 2) continue;
      const p = resample(l.pts, 10),
        n = p.length - 1,
        bad = new Uint8Array(n);
      let any = 0;
      for (let i = 0; i < n; i++) {
        const x = (p[i][0] + p[i + 1][0]) / 2,
          z = (p[i][1] + p[i + 1][1]) / 2,
          u = unit(p[i + 1][0] - p[i][0], p[i + 1][1] - p[i][1]);
        for (const { s, b, r } of mains) {
          const R = r + l.w / 2;
          if (x < b.x0 - R || x > b.x1 + R || z < b.z0 - R || z > b.z1 + R) continue;
          const c = closestOnLine(s.pts, x, z);
          if (c.d > R) continue;
          const a = pointAt(s.pts, Math.max(0, c.s - 6)),
            e = pointAt(s.pts, c.s + 6),
            v = unit(e.x - a.x, e.z - a.z);
          if (Math.abs(u[0] * v[0] + u[1] * v[1]) > 0.88) {
            bad[i] = 1;
            any++;
            break;
          }
        }
      }
      if (any < 6) continue;
      for (let i = 0; i < n;) {
        let k = i;
        while (k < n && bad[k] === bad[i]) k++;
        if (bad[i] ? k - i < 6 : k - i < 3) bad.fill(bad[i] ^ 1, i, k);
        i = k;
      }
      const runs = [];
      for (let i = 0; i < n;) {
        let k = i;
        while (k < n && bad[k] === bad[i]) k++;
        (bad[i] ? gone : runs).push(p.slice(i, k + 1));
        i = k;
      }
      if (runs.length === 1 && runs[0].length === p.length) continue;
      l.pts = runs.length ? simplify(runs[0], 0.3) : [];
      for (const q of runs.slice(1)) add.push({ ...l, id: -1, ports: [], pts: simplify(q, 0.3) });
    }
    for (const l of this.lines)
      if (!l.edge && gone.length && l.pts.length > 1 && polyLen(l.pts) < 45)
        for (const e of [l.pts[0], l.pts[l.pts.length - 1]])
          if (gone.some((g) => closestOnLine(g, e[0], e[1]).d < 4)) {
            l.pts = [];
            break;
          }
    this.lines.push(...add);
  }
  /** Streets that end at a ramp, a track or a wall stop a few metres before it. */
  walls() {
    for (const l of this.lines)
      for (const k of ['wa', 'wb']) {
        if (!l[k]) continue;
        const L = polyLen(l.pts),
          wall = this.sb.sides.filter((s) => s.t !== 'road' && s.t !== 'land'),
          close = (c) => {
            const e = pointAt(l.pts, k === 'wa' ? c : L - c);
            return wall.some((s) => closestOnLine(s.pts, e.x, e.z).d < 12.6);
          };
        let cut = 13;
        while (cut < 25 && cut < L - 22 && close(cut)) cut += 2;
        /* more than the 12 m within which the kernel pulls loose ends to a side */ const s0 = k === 'wa' ? 0 : L,
          at = (s) => Math.abs(s - s0);
        if (L < cut + 20) {
          if (l.ports.length < 3) l.pts = [];
          continue;
        }
        let own = 0;
        if (l.ports.some(([s, id]) => (at(s) < 2 ? this.ports[id].arms.length > 1 || own++ : at(s) < cut + 6)))
          continue;
        let p = k === 'wa' ? l.pts.slice().reverse() : l.pts,
          d = 0;
        const o = [p[0]];
        for (let i = 1; i < p.length; i++) {
          const m = dist2(p[i - 1], p[i]);
          if (d + m >= L - cut) {
            const t = (L - cut - d) / (m || 1);
            o.push([p[i - 1][0] + (p[i][0] - p[i - 1][0]) * t, p[i - 1][1] + (p[i][1] - p[i - 1][1]) * t]);
            break;
          }
          o.push(p[i]);
          d += m;
        }
        l.pts = k === 'wa' ? o.reverse() : o;
      }
  }
  end(e) {
    return e.lab.k === 'wall' || (e.lab.k === 'main' && !e.lab.open)
      ? this.port(e.x, e.z)
      : e.port
        ? (this.port(e.port.x, e.port.z, e.lab), e.port)
        : this.port(e.x, e.z, e.lab, e.t);
  }
  /** Lines that end in a street without exit become open to both directions; so do one-way streets nobody can leave or reach. */
  oneways() {
    const P = this.ports,
      main = P.length,
      N = main + 1;
    for (let round = 0; round < 3; round++) {
      const F = Array.from({ length: N }, () => []),
        B = Array.from({ length: N }, () => []);
      P.forEach((p, i) => {
        if (p.main) {
          F[i].push(main);
          F[main].push(i);
          B[i].push(main);
          B[main].push(i);
        }
      });
      for (const L of this.lines) {
        if (!(L.lf || L.lb)) continue;
        L.ports.sort((a, b) => a[0] - b[0]);
        for (let k = 1; k < L.ports.length; k++) {
          const a = L.ports[k - 1][1],
            b = L.ports[k][1];
          if (L.lf) {
            F[a].push(b);
            B[b].push(a);
          }
          if (L.lb) {
            F[b].push(a);
            B[a].push(b);
          }
        }
      }
      const reach = (G) => {
          const s = new Uint8Array(N),
            Q = [main];
          s[main] = 1;
          while (Q.length)
            for (const j of G[Q.pop()])
              if (!s[j]) {
                s[j] = 1;
                Q.push(j);
              }
          return s;
        },
        f = reach(F),
        b = reach(B);
      let n = 0;
      for (const L of this.lines)
        if (!!L.lf !== !!L.lb && (L.ports.length < 2 || L.ports.some((q) => !f[q[1]] || !b[q[1]]))) {
          L.lf = L.lb = 1;
          n++;
        }
      if (!n) break;
    }
  }
}
/** Outlines (positive area) of land inside a superblock where no streets may be: dikes, river meadows, woods. Drawn 8 m outside the last closed raster cell and smoothed, so that a street can follow them. */
function closedLand(sb) {
  const st = 10,
    b = sb.box,
    nx = Math.ceil((b.x1 - b.x0) / st) + 5,
    nz = Math.ceil((b.z1 - b.z0) / st) + 5;
  if (nx * nz > 9e4) return [];
  const x0 = b.x0 - 2 * st,
    z0 = b.z0 - 2 * st,
    no = (x, z) => !sb.ok(x, z) && !sb.water(x, z);
  let any = 0;
  for (let z = b.z0 + 20; z < b.z1; z += 40)
    for (let x = b.x0 + 20; x < b.x1; x += 40) if (no(x, z) && sb.inside(x, z)) any++;
  if (any < 4) return [];
  const M = new Uint8Array(nx * nz);
  for (let j = 1; j < nz - 1; j++)
    for (let i = 1; i < nx - 1; i++) {
      const x = x0 + (i + 0.5) * st,
        z = z0 + (j + 0.5) * st;
      if (
        no(x, z) ||
        [0, 1, 2, 3, 4, 5, 6, 7].some((k) => no(x + 20 * Math.cos((k * PI) / 4), z + 20 * Math.sin((k * PI) / 4)))
      )
        M[j * nx + i] = 1;
    }
  // boundary of the closed cells, closed land on the left
  const out = new Map(),
    put = (a, c) => (out.get(a) || out.set(a, []).get(a)).push(c),
    N = nx + 1,
    V = (i, j) => j * N + i;
  for (let j = 1; j < nz - 1; j++)
    for (let i = 1; i < nx - 1; i++) {
      if (!M[j * nx + i]) continue;
      if (!M[(j - 1) * nx + i]) put(V(i, j), V(i + 1, j));
      if (!M[j * nx + i + 1]) put(V(i + 1, j), V(i + 1, j + 1));
      if (!M[(j + 1) * nx + i]) put(V(i + 1, j + 1), V(i, j + 1));
      if (!M[j * nx + i - 1]) put(V(i, j + 1), V(i, j));
    }
  const L = [];
  for (const [a0] of out) {
    while (out.get(a0)?.length) {
      const p = [];
      let a = a0,
        g = 0;
      do {
        const l = out.get(a);
        if (!l?.length) break;
        const c = l.pop();
        p.push([x0 + (a % N) * st, z0 + Math.floor(a / N) * st]);
        a = c;
      } while (a !== a0 && g++ < 1e5);
      if (p.length > 3 && signedArea(p) > 6000) {
        let q = resample([...p, p[0]], 12);
        q.pop();
        if (q.length < 8) continue;
        for (let k = 0; k < 9; k++)
          q = q.map((a, i) => {
            const z = q[(i + q.length - 1) % q.length],
              c = q[(i + 1) % q.length];
            return [(z[0] + 2 * a[0] + c[0]) / 4, (z[1] + 2 * a[1] + c[1]) / 4];
          });
        const shut = (x, z) =>
          no(x, z) ||
          no(x + 6, z) ||
          no(x - 6, z) ||
          no(x, z + 6) ||
          no(x, z - 6); /* smoothing cuts corners: push these points out again */
        for (let k = 0; k < 5; k++) {
          let m = 0;
          q = q.map((a, i) => {
            if (!shut(a[0], a[1])) return a;
            m++;
            const z = q[(i + q.length - 2) % q.length],
              c = q[(i + 2) % q.length],
              u = unit(c[0] - z[0], c[1] - z[1]);
            return [a[0] + u[1] * 5, a[1] - u[0] * 5];
          });
          if (!m) break;
          q = q.map((a, i) => {
            const z = q[(i + q.length - 1) % q.length],
              c = q[(i + 1) % q.length];
            return [(z[0] + 4 * a[0] + c[0]) / 6, (z[1] + 4 * a[1] + c[1]) / 6];
          });
        }
        q = simplify([...q, q[0]], 2.5);
        q.pop();
        if (q.length < 3) continue;
        if (signedArea(q) > 5000) L.push(q);
      }
    }
  }
  return L;
}
/** Irons out hooks and sharp bends of a road (points about 9 m apart); the first and last 18 m stay. */
function ease(p) {
  for (let round = 0; round < 14; round++) {
    const n = p.length,
      bad = new Uint8Array(n);
    let m = 0;
    for (let i = 2; i < n - 2; i++) {
      const u = unit(p[i][0] - p[i - 2][0], p[i][1] - p[i - 2][1]),
        v = unit(p[i + 2][0] - p[i][0], p[i + 2][1] - p[i][1]);
      if (u[0] * v[0] + u[1] * v[1] < 0.62) {
        m++;
        for (let k = Math.max(2, i - 3); k <= Math.min(n - 3, i + 3); k++) bad[k] = 1;
      }
    }
    if (!m) break;
    p = resample(
      p.map((a, i) => (bad[i] ? [(p[i - 1][0] + a[0] + p[i + 1][0]) / 3, (p[i - 1][1] + a[1] + p[i + 1][1]) / 3] : a)),
      9,
    );
    if (p.length < 6) break;
  }
  return p;
}
/** Some point inside a polygon. */
export function innerPoint(p) {
  const b = bbox(p);
  for (const f of [0.5, 0.37, 0.63, 0.22, 0.78, 0.1, 0.9]) {
    const z = b.z0 + (b.z1 - b.z0) * f + 0.0137,
      X = [];
    for (let i = 0, j = p.length - 1; i < p.length; j = i++)
      if (p[i][1] > z !== p[j][1] > z) X.push(((p[j][0] - p[i][0]) * (z - p[i][1])) / (p[j][1] - p[i][1]) + p[i][0]);
    X.sort((a, c) => a - c);
    let m = 0,
      x = null;
    for (let k = 0; k + 1 < X.length; k += 2)
      if (X[k + 1] - X[k] > m) {
        m = X[k + 1] - X[k];
        x = (X[k] + X[k + 1]) / 2;
      }
    if (x !== null && m > 1) return [x, z];
  }
  return null;
}

// ---------------------------------------------------------------- raster for the old roads
export class Field {
  /** wind: strength of the wandering, low: > 0 draws roads to low ground, < 0 to ridges */
  constructor(T, part, { wind = 1, low = 0 } = {}) {
    const { sb } = T,
      b = part.box,
      r = clamp(Math.sqrt(part.area) / 55, 12, 30);
    this.T = T;
    this.part = part;
    this.r = r;
    this.x0 = b.x0 - r;
    this.z0 = b.z0 - r;
    const nx = (this.nx = Math.ceil((b.x1 - b.x0) / r) + 3),
      nz = (this.nz = Math.ceil((b.z1 - b.z0) / r) + 3),
      n = nx * nz;
    this.in = new Uint8Array(n);
    this.h = new Float32Array(n);
    this.w = new Float32Array(n);
    this.d = new Float32Array(n).fill(1e6);
    this.near = new Int32Array(n).fill(-9);
    this.C = new Float64Array(n);
    this.P = new Int32Array(n);
    for (let j = 0; j < nz; j++) {
      const z = this.z0 + j * r,
        X = [];
      for (const { p } of part.rings)
        for (let i = 0, k = p.length - 1; i < p.length; k = i++)
          if (p[i][1] > z !== p[k][1] > z)
            X.push(((p[k][0] - p[i][0]) * (z - p[i][1])) / (p[k][1] - p[i][1]) + p[i][0]);
      X.sort((a, c) => a - c);
      for (let k = 0; k + 1 < X.length; k += 2)
        for (let i = Math.max(0, Math.ceil((X[k] - this.x0) / r)); i < nx && this.x0 + i * r < X[k + 1]; i++) {
          const x = this.x0 + i * r,
            q = j * nx + i;
          if (!sb.ok(x, z)) continue;
          this.in[q] = 1;
          this.h[q] = sb.hs(x, z);
          this.w[q] = 1 + wind * (0.75 + noise(x, z, 128, 11) + 0.6 * noise(x, z, 57, 12));
        }
    }
    if (low) {
      let a = 1e9,
        c = -1e9;
      for (let q = 0; q < n; q++)
        if (this.in[q]) {
          a = Math.min(a, this.h[q]);
          c = Math.max(c, this.h[q]);
        }
      const k = low / Math.max(6, c - a);
      for (let q = 0; q < n; q++) this.w[q] += low > 0 ? k * (this.h[q] - a) : -k * (c - this.h[q]);
    }
    for (const q of part.rings) {
      const N = q.p.length;
      for (let i = 0; i < N; i++) {
        const l = q.l[i],
          a = q.p[i],
          c = q.p[(i + 1) % N];
        this.stamp([a, c], l.k === 'st' ? l.id : l.k === 'main' ? -1 : -2);
      }
    }
    // gates: the ones of the plan and more places where a gap is long
    this.gates = [];
    const L = new Set(part.rings.flatMap((q) => q.l));
    for (const l of L)
      if (l.k === 'main' && l.open) {
        for (const g of l.gates) this.gate(g.x, g.z, g.dx, g.dz, l, g.w, g);
        const m = Math.floor((l.hi - l.lo) / 55);
        for (let k = 0; k <= m; k++) {
          const s = l.lo + ((l.hi - l.lo) * (k + 0.5)) / (m + 1);
          if (l.gates.some((g) => Math.abs(g.s - s) < 45)) continue;
          const a = pointAt(l.pts, Math.max(0, s - 4)),
            c = pointAt(l.pts, s + 4),
            t = unit(c.x - a.x, c.z - a.z),
            q = pointAt(l.pts, s);
          this.gate(q.x, q.z, -t[1], t[0], l, -0.4, null);
        }
      }
  }
  gate(x, z, dx, dz, lab, w, g) {
    for (const s of [1.1, 1.9, 2.8]) {
      const q = this.cell(x + dx * this.r * s, z + dz * this.r * s);
      if (q >= 0 && this.in[q]) {
        this.gates.push({ x, z, n: [dx, dz], t: [-dz, dx], lab, w, q, gate: g });
        return;
      }
    }
  }
  cell(x, z) {
    const i = Math.round((x - this.x0) / this.r),
      j = Math.round((z - this.z0) / this.r);
    return i < 0 || j < 0 || i >= this.nx || j >= this.nz ? -1 : j * this.nx + i;
  }
  xy(q) {
    return [this.x0 + (q % this.nx) * this.r, this.z0 + Math.floor(q / this.nx) * this.r];
  }
  /** Notes the distance of all cells to a new line. */
  stamp(pts, id, R0 = 175) {
    if (pts.length < 2) return;
    const p = pts.length > 2 || dist2(pts[0], pts[1]) > 24 ? resample(pts, 14) : pts,
      { r, nx, nz } = this,
      m = Math.ceil(R0 / r);
    for (const q of p) {
      const ci = Math.round((q[0] - this.x0) / r),
        cj = Math.round((q[1] - this.z0) / r);
      for (let j = Math.max(0, cj - m); j <= Math.min(nz - 1, cj + m); j++) {
        const ez = this.z0 + j * r - q[1];
        for (let i = Math.max(0, ci - m); i <= Math.min(nx - 1, ci + m); i++) {
          const k = j * nx + i;
          if (!this.in[k]) continue;
          const ex = this.x0 + i * r - q[0],
            d = Math.sqrt(ex * ex + ez * ez);
          if (d < this.d[k]) {
            this.d[k] = d;
            this.near[k] = id;
          }
        }
      }
    }
  }
  /** Cheapest ways from a cell to everywhere without crossing a street. */
  flood(q0, max = 1e9) {
    const { nx, r, h, w, d, C, P } = this,
      n = C.length,
      heap = [],
      key = [];
    C.fill(Infinity);
    P.fill(-1);
    const block = r * 0.6,
      push = (q, c) => {
        let i = heap.length;
        heap.push(q);
        key.push(c);
        while (i) {
          const k = (i - 1) >> 1;
          if (key[k] <= c) break;
          heap[i] = heap[k];
          key[i] = key[k];
          i = k;
        }
        heap[i] = q;
        key[i] = c;
      },
      pop = () => {
        const q = heap[0],
          x = heap.pop(),
          c = key.pop();
        let i = 0;
        const m = heap.length;
        if (m) {
          for (;;) {
            let k = 2 * i + 1;
            if (k >= m) break;
            if (k + 1 < m && key[k + 1] < key[k]) k++;
            if (key[k] >= c) break;
            heap[i] = heap[k];
            key[i] = key[k];
            i = k;
          }
          heap[i] = x;
          key[i] = c;
        }
        return q;
      };
    const M = (this.M ||= [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
      [1, 1],
      [1, -1],
      [-1, 1],
      [-1, -1],
      [2, 1],
      [2, -1],
      [-2, 1],
      [-2, -1],
      [1, 2],
      [1, -2],
      [-1, 2],
      [-1, -2],
    ].map(([i, j]) => {
      const a = Math.sign(i),
        c = Math.sign(j);
      return [
        i,
        j,
        j * nx + i,
        Math.hypot(i, j),
        Math.abs(i) === 2 ? [a, a + j * nx] : Math.abs(j) === 2 ? [c * nx, i + c * nx] : null,
      ];
    }));
    C[q0] = 0;
    push(q0, 0);
    const done = new Uint8Array(n);
    while (heap.length) {
      const q = pop();
      if (done[q]) continue;
      done[q] = 1;
      if (C[q] > max) break;
      if (d[q] < block && q !== q0) continue;
      const i = q % nx;
      for (const [di, , dq, l, mid] of M) {
        const k = q + dq;
        if (k < 0 || k >= n || i + di < 0 || i + di >= nx || !this.in[k] || done[k]) continue;
        if (mid && (!this.in[q + mid[0]] || !this.in[q + mid[1]] || d[q + mid[0]] < block || d[q + mid[1]] < block))
          continue;
        const g = Math.abs(h[k] - h[q]) / (l * r),
          e = d[k] < 46 ? 1 + (46 - d[k]) / 26 : 1,
          s = l * r * (w[k] * e + (g > 0.03 ? Math.min(14, (g / 0.075) ** 2 * 1.4) : 0));
        if (C[q] + s < C[k]) {
          C[k] = C[q] + s;
          P[k] = q;
          push(k, C[k]);
        }
      }
    }
  }
  /** Places where a road from the flooded cell could end: gates and streets. */
  ends({ road = 60, gate = 0, long = 0, not = -1 } = {}) {
    const o = [];
    for (const g of this.gates) {
      if (!(this.C[g.q] < 1e8)) continue;
      let bad = 0;
      this.T.near(g.x, g.z, this.T.sepMain, (p, d) => {
        if (p.main || d < 20) bad = 1;
      });
      if (!bad)
        o.push({ q: g.q, x: g.x, z: g.z, g, cost: (this.C[g.q] + gate) * (1.35 - 0.7 * g.w * (long ? 1.2 : 0.7)) });
    }
    if (road < 1e8)
      for (let q = 0; q < this.C.length; q++)
        if (this.near[q] >= 0 && this.near[q] !== not && this.d[q] < this.r * 1.25 && this.C[q] < 1e8) {
          const [x, z] = this.xy(q);
          o.push({ q, x, z, id: this.near[q], cost: this.C[q] + road });
        }
    return o;
  }
  /** Way back from a cell to the flooded one. */
  way(q) {
    const o = [];
    for (let k = q; k >= 0; k = this.P[k]) o.push(this.xy(k));
    return o;
  }
  /** Fixes the end of a way: returns { o: landing, lab, port... } or null. */
  land(e, from) {
    if (e.g) {
      const o = this.T.attachMain(e.g.lab, e.g.x, e.g.z, from, 40);
      return o && { o, lab: e.g.lab };
    }
    const o = this.T.attach(e.id, e.x, e.z, from, { cross: 0.35 });
    return o && { o, lab: { k: 'st', id: e.id } };
  }
  /** Course of a road through the cells `w` between two landings. */
  course(A, w, B) {
    const pre = (o) => [
        [o.x, o.z],
        [o.x + o.n[0] * 20, o.z + o.n[1] * 20],
      ],
      cutEnd = (l, o) => {
        let k = 0;
        while (k < l.length - 1 && Math.hypot(l[k][0] - o.x, l[k][1] - o.z) < 40) k++;
        return l.slice(k);
      };
    let m = w.slice();
    if (A) m = cutEnd(m, A);
    if (B) m = cutEnd(m.reverse(), B).reverse();
    m = simplify(m, this.r * 0.55);
    const p = [...(A ? pre(A) : []), ...m, ...(B ? pre(B).reverse() : [])];
    return simplify(ease(resample(chaikin(p, 3), 9)), 0.3);
  }
  /** A road through a cell: to the nearest good end and on to another one that lies in another direction. o: fields of the line. */
  through(q, opt, o) {
    this.flood(q);
    const E = this.ends(opt);
    if (!E.length) return null;
    const [x, z] = opt.at || this.xy(q);
    let A = null;
    for (const e of E) if (!A || e.cost < A.cost) A = e;
    const ua = unit(A.x - x, A.z - z);
    let B = null;
    for (const e of E) {
      if (e === A || Math.hypot(e.x - A.x, e.z - A.z) < 90) continue;
      const u = unit(e.x - x, e.z - z),
        c = u[0] * ua[0] + u[1] * ua[1];
      if (c > 0.1) continue;
      const k = e.cost * (1.25 + 0.55 * c) - (opt.long ? Math.min(900, Math.hypot(e.x - x, e.z - z)) * opt.long : 0);
      if (!B || k < B.k) B = { ...e, k };
    }
    const wa = this.way(A.q);
    if (opt.at) wa[wa.length - 1] = opt.at;
    const a = this.land(A, wa[Math.min(4, wa.length - 1)]);
    if (!a) return null;
    if (!B) return this.lay(a, wa, null, o);
    const wb = this.way(B.q),
      b = this.land(B, wb[Math.min(4, wb.length - 1)]);
    if (!b) return this.lay(a, wa, null, o);
    wb.reverse();
    /* both halves may leave the cell the same way: no spur there */ let k = 0;
    while (k + 1 < wb.length - 2 && wa.length - 2 - k > 1 && dist2(wa[wa.length - 2 - k], wb[k + 1]) < this.r * 1.5)
      k++;
    return this.lay(a, [...wa.slice(0, wa.length - k), ...wb.slice(k + 1)], b, o);
  }
  lay(a, w, b, o) {
    const pts = this.course(a?.o, w, b?.o);
    if (polyLen(pts) < 34) return null;
    const T = this.T,
      lab = T.lay({ ...o, pts, part: this.part }, a && T.dock(a.o, a.lab), b && T.dock(b.o, b.lab));
    this.stamp(pts, lab.id);
    return lab;
  }
  /** Farthest place from all streets: { q, d }. */
  gap() {
    let b = -1,
      m = 0;
    for (let q = 0; q < this.d.length; q++)
      if (this.in[q] && this.d[q] < 9e5) {
        const v = Math.min(175, this.d[q]) * (0.84 + 0.32 * hash01(q, 77));
        if (v > m) {
          m = v;
          b = q;
        }
      }
    return { q: b, d: b < 0 ? 0 : this.d[b] };
  }
}
