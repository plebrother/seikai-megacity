// Mazes for gen/streets/slum_maze.mjs: a superblock is cut by crooked lanes into cells of about 90 m (fire engines get within 60 m of every door), the cells by alleys that bend, jog and end blind.
// Cuts are made directly on the polygons (no planar graph needed), junctions keep their distance through one grid for the whole superblock.
import { inPoly, area, polyLen, segInt, resample } from '../../core/geo.js';
import { chords, inward, longAxis, extent, cutPoly } from './street-kit.mjs';
const hyp = Math.hypot,
  thick = (p) => (2 * area(p)) / polyLen([...p, p[0]]);
/** Points in a grid of 24 m. */
class Dots {
  constructor() {
    this.m = new Map();
  }
  k(i, j) {
    return (i + 4096) * 16384 + j + 4096;
  }
  add(x, z, v) {
    const k = this.k(Math.floor(x / 24), Math.floor(z / 24)),
      c = this.m.get(k);
    if (c) c.push([x, z, v]);
    else this.m.set(k, [[x, z, v]]);
  }
  near(x, z, r) {
    let b = null;
    const n = Math.ceil(r / 24),
      I = Math.floor(x / 24),
      J = Math.floor(z / 24);
    for (let i = I - n; i <= I + n; i++)
      for (let j = J - n; j <= J + n; j++)
        for (const q of this.m.get(this.k(i, j)) || []) {
          const d = hyp(q[0] - x, q[1] - z);
          if (d < r) {
            r = d;
            b = q;
          }
        }
    return b && { x: b[0], z: b[1], v: b[2], d: r };
  }
}

export class Maze {
  constructor(sb) {
    this.sb = sb;
    this.rng = sb.rng;
    this.lines = [];
    this.leaves = [];
    this.J = new Dots();
    this.rim = new Dots();
    this.gates = new Dots();
    for (const s of [...sb.sides, ...sb.inner]) {
      const q = resample(s.pts, 7);
      for (const p of q) this.rim.add(p[0], p[1], s.t === 'road' ? 1 : 2);
      if (s.t === 'road') for (const p of [s.pts[0], s.pts[s.pts.length - 1]]) this.J.add(p[0], p[1], 9);
    }
    for (const g of sb.gates) this.gates.add(g.x, g.z, 1);
  }
  /** 1 on a main road, 2 on another edge of the superblock, 0 inside. */
  edge(p) {
    return this.rim.near(p[0], p[1], 5.5)?.v || 0;
  }
  /** Starting pieces: the superblock cut along its streams. */
  pieces() {
    let L = [this.sb.poly];
    for (const c of this.sb.canals) {
      if (polyLen(c.pts) < 40) continue;
      const next = [];
      for (const p of L) {
        let r = null;
        try {
          r = cutPoly(p, c.pts).parts;
        } catch {
          r = null;
        }
        if (r && r.length > 1 && r.length < 9) next.push(...r.filter((q) => area(q) > 900));
        else next.push(p);
      }
      L = next;
    }
    return L;
  }
  /** One crooked cut through a polygon. o: { fr: [from, to] of the length, tilt: radians, kink: share of the length, jog: chance, gap: distance of junctions, cross: chance to meet a junction, main: may it end on main roads, along: cut along the long axis, ang: fixed axis }
   *  Returns { a, b, mid, parts } or null. */
  cut(P, o) {
    const { rng } = this,
      ax = o.ang ?? longAxis(P) + (o.along ? Math.PI / 2 : 0),
      ux = Math.cos(ax),
      uz = Math.sin(ax),
      [u0, u1] = extent(P, ux, uz),
      [v0, v1] = extent(P, -uz, ux);
    for (let t = 0; t < (o.tries ?? 7); t++) {
      const w = u0 + (u1 - u0) * rng.f(o.fr[0], o.fr[1]),
        vm = (v0 + v1) / 2,
        x = ux * w - uz * vm,
        z = uz * w + ux * vm,
        th = ax + Math.PI / 2 + rng.f(-o.tilt, o.tilt),
        dx = Math.cos(th),
        dz = Math.sin(th),
        C = chords(P, x, z, dx, dz);
      if (!C.length) continue;
      const c = C.reduce((m, q) => (q.t1 - q.t0 > m.t1 - m.t0 ? q : m)),
        L0 = c.t1 - c.t0;
      if (L0 < (o.short ?? 16)) continue;
      const A = this.end(P, [x + dx * c.t0, z + dz * c.t0], c.i0, o),
        B = this.end(P, [x + dx * c.t1, z + dz * c.t1], c.i1, o);
      if (!A || !B || (A.i === B.i && o.jog < 2)) continue;
      const lx = B.p[0] - A.p[0],
        lz = B.p[1] - A.p[1],
        L = hyp(lx, lz);
      if (L < 14) continue;
      const ex = lx / L,
        ez = lz / L,
        na = inward(P, A.i),
        nb = inward(P, B.i);
      if (na[0] * ex + na[1] * ez < 0.55 || -(nb[0] * ex + nb[1] * ez) < 0.55) continue;
      const mid = this.bends(A.p, ex, ez, L, o);
      if (mid.some((q) => !inPoly(P, q[0], q[1]))) continue;
      const line = [A.p, ...mid, B.p];
      if (crosses(P, line, A.i, B.i)) continue;
      const parts = halves(P, A, B, mid);
      if (parts.some((q) => area(q) < o.least || thick(q) < o.thin)) continue;
      return { a: A, b: B, mid, line, parts, L };
    }
    return null;
  }
  /** Bends of a lane: a kink, a jog sideways or two weak bends. */
  bends(A, ex, ez, L, o) {
    const { rng } = this,
      at = (t, s) => [A[0] + ex * L * t - ez * s, A[1] + ez * L * t + ex * s],
      q = rng.next(),
      K = Math.min(o.kink * L, o.most ?? 14),
      s = rng.sign();
    if (L < 24) return [];
    if (q < o.jog && L > 34) {
      const t = rng.f(0.36, 0.64),
        h = Math.min(L * 0.16, rng.f(4.5, 7.5));
      return [at(t - 0.03, -s * h), at(t + 0.03, s * h)];
    }
    if (q < o.jog + 0.5) return [at(rng.f(0.32, 0.68), s * K * rng.f(0.35, 1))];
    if (q < o.jog + 0.75 && L > 45)
      return [at(rng.f(0.24, 0.36), s * K * rng.f(0.3, 0.9)), at(rng.f(0.62, 0.78), -s * K * rng.f(0.2, 0.8))];
    return [];
  }
  /** Moves the end of a cut to a good place on the outline: gates of main roads, or away from other junctions. */
  end(P, p, i, o) {
    const on = this.edge(p);
    if (on === 1) {
      if (!o.main) return { p, i, main: 1 };
      const g = this.gates.near(p[0], p[1], o.reach ?? 45);
      if (g) {
        const k = this.seg(P, g.x, g.z);
        if (k >= 0) return { p: [g.x, g.z], i: k, main: 1, gate: 1 };
      }
      const n = this.J.near(p[0], p[1], 38);
      return n ? null : { p, i, main: 1 };
    }
    const far = this.J.near(p[0], p[1], o.gap * 1.6),
      n = far && far.d < o.gap ? far : null;
    if (far && this.rng.chance(o.cross)) {
      const k = this.seg(P, far.x, far.z);
      if (k >= 0) return { p: [far.x, far.z], i: k, main: 0, x: 1 };
    }
    if (!n) return { p, i, main: 0 };
    const a = P[i],
      b = P[(i + 1) % P.length],
      l = hyp(b[0] - a[0], b[1] - a[1]) || 1;
    for (const s of [o.gap - n.d + 1, n.d - o.gap - 1, o.gap + n.d + 1, -o.gap - n.d - 1]) {
      const q = [p[0] + ((b[0] - a[0]) / l) * s, p[1] + ((b[1] - a[1]) / l) * s],
        t = ((q[0] - a[0]) * (b[0] - a[0]) + (q[1] - a[1]) * (b[1] - a[1])) / (l * l);
      if (t > 0.02 && t < 0.98 && !this.J.near(q[0], q[1], o.gap)) return { p: q, i, main: 0 };
    }
    return null;
  }
  seg(P, x, z) {
    let b = -1,
      d = 1.5;
    for (let i = 0; i < P.length; i++) {
      const p = P[i],
        q = P[(i + 1) % P.length],
        dx = q[0] - p[0],
        dz = q[1] - p[1],
        t = Math.max(0, Math.min(1, ((x - p[0]) * dx + (z - p[1]) * dz) / (dx * dx + dz * dz || 1))),
        e = hyp(p[0] + dx * t - x, p[1] + dz * t - z);
      if (e < d) {
        d = e;
        b = i;
      }
    }
    return b;
  }
  take(c, st) {
    this.J.add(c.a.p[0], c.a.p[1], 1);
    this.J.add(c.b.p[0], c.b.p[1], 1);
    this.lines.push({ ...st, pts: c.line, L: c.L });
  }
  /** A lane into a block that ends blind, from a corner of the outline that is not a main road. */
  blind(P, st, o = {}) {
    const { rng } = this;
    for (let t = 0; t < 5; t++) {
      const c = this.cut(P, {
        fr: [0.3, 0.7],
        tilt: 0.3,
        kink: 0.12,
        jog: 0.12,
        gap: 13,
        cross: 0.12,
        main: false,
        least: 200,
        thin: 5,
        along: t % 2,
        tries: 2,
        ...o,
      });
      if (!c) continue;
      const rev = c.a.main || (!c.b.main && rng.chance(0.5)),
        line = rev ? c.line.slice().reverse() : c.line,
        s = rev ? c.b : c.a;
      if (s.main) continue;
      const L = polyLen(line),
        keep = Math.min(L - 13, L * rng.f(0.5, 0.74));
      if (keep < 19) continue;
      const pts = [line[0]];
      let l = 0;
      for (let i = 1; i < line.length; i++) {
        const d = hyp(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]);
        if (l + d >= keep) {
          const f = (keep - l) / d;
          pts.push([
            line[i - 1][0] + (line[i][0] - line[i - 1][0]) * f,
            line[i - 1][1] + (line[i][1] - line[i - 1][1]) * f,
          ]);
          break;
        }
        pts.push(line[i]);
        l += d;
      }
      const e = pts[pts.length - 1],
        d = pts[pts.length - 2],
        m = hyp(e[0] - d[0], e[1] - d[1]) || 1;
      if (rng.chance(0.42)) {
        const k = rng.sign() * rng.f(8, 14),
          q = [e[0] - ((e[1] - d[1]) / m) * k, e[1] + ((e[0] - d[0]) / m) * k];
        if (inPoly(P, q[0], q[1]) && inPoly(P, q[0] + (q[0] - e[0]) * 0.9, q[1] + (q[1] - e[1]) * 0.9)) pts.push(q);
      }
      this.J.add(s.p[0], s.p[1], 1);
      this.lines.push({ ...st, dead: 1, pts: unfold(pts) });
      return true;
    }
    return false;
  }
}
/** Ends an alley where it would turn back on itself. */
const unfold = (p) => {
  for (let i = 1; i < p.length - 1; i++) {
    const a = p[i][0] - p[i - 1][0],
      b = p[i][1] - p[i - 1][1],
      c = p[i + 1][0] - p[i][0],
      d = p[i + 1][1] - p[i][1];
    if (a * c + b * d < -0.35 * hyp(a, b) * hyp(c, d)) return p.slice(0, i + 1);
    if (i > 1) {
      const e = p[i - 1][0] - p[i - 2][0],
        f = p[i - 1][1] - p[i - 2][1];
      if (e * c + f * d < -0.5 * hyp(e, f) * hyp(c, d)) return p.slice(0, i + 1);
    }
  }
  return p;
};
const crosses = (P, line, i, j) => {
  for (let k = 1; k < line.length; k++)
    for (let m = 0; m < P.length; m++) {
      if ((k === 1 && m === i) || (k === line.length - 1 && m === j)) continue;
      const r = segInt(line[k - 1], line[k], P[m], P[(m + 1) % P.length]);
      if (r && !(k === 1 && r.t < 0.02) && !(k === line.length - 1 && r.t > 0.98)) return true;
    }
  return false;
};
/** Both parts of a polygon cut from A (on segment A.i) over mid to B (on segment B.i). */
function halves(P, A, B, mid) {
  const n = P.length,
    walk = (from, to, s, e) => {
      const o = [s];
      for (let k = (from + 1) % n, g = 0; g < n; g++, k = (k + 1) % n) {
        o.push(P[k]);
        if (k === to) break;
      }
      o.push(e);
      return o;
    },
    clean = (q) =>
      q.filter((p, i) => {
        const r = q[(i + 1) % q.length];
        return hyp(p[0] - r[0], p[1] - r[1]) > 0.4;
      });
  if (A.i === B.i) return [[A.p, ...mid, B.p], P];
  return [clean([...walk(A.i, B.i, A.p, B.p), ...mid.slice().reverse()]), clean([...walk(B.i, A.i, B.p, A.p), ...mid])];
}
export { area, thick };
