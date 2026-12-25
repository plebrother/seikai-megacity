// Main roads without a name of their own: evenly spaced lines through a direction field, with the rivers as the first thing they respect.
import { WORLD, CLEAR, DECK } from '../../core/constants.js';
import { resample, polyLen, SpatialGrid, segInt, dist2 } from '../../core/geo.js';
import { CROSS } from './arterial-plan.mjs';

const CELL = 100,
  N = 481,
  H2 = Math.PI / 2;
/** Direction field with four-fold symmetry: every vote adds (cos 4a, sin 4a), so a street and its cross streets agree. */
export class Field {
  constructor() {
    this.C = new Float64Array(N * N);
    this.S = new Float64Array(N * N);
  }
  vote(k, w, a) {
    this.C[k] += w * Math.cos(4 * a);
    this.S[k] += w * Math.sin(4 * a);
  }
  each(f) {
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) f(j * N + i, i * CELL - WORLD.half, j * CELL - WORLD.half);
  }
  /** Votes around (x, z), fading out at `rad` metres; `core`: full weight inside this distance. */
  around(x, z, rad, w, a, core = 0) {
    const r = rad / CELL,
      c0 = core / CELL,
      I = (x + WORLD.half) / CELL,
      J = (z + WORLD.half) / CELL;
    for (let j = Math.max(0, Math.ceil(J - r)); j <= Math.min(N - 1, J + r); j++)
      for (let i = Math.max(0, Math.ceil(I - r)); i <= Math.min(N - 1, I + r); i++) {
        const d = Math.max(0, (Math.hypot(i - I, j - J) - c0) / (r - c0));
        if (d < 1) this.vote(j * N + i, w * (1 - d) ** 2, a);
      }
  }
  along(pts, rad, w) {
    const p = resample(pts, 80);
    for (let i = 1; i < p.length; i++)
      this.around(p[i][0], p[i][1], rad, w, Math.atan2(p[i][1] - p[i - 1][1], p[i][0] - p[i - 1][0]));
  }
  at(x, z) {
    const u = Math.min(N - 1.001, Math.max(0, (x + WORLD.half) / CELL)),
      v = Math.min(N - 1.001, Math.max(0, (z + WORLD.half) / CELL)),
      i = u | 0,
      j = v | 0,
      f = u - i,
      g = v - j,
      k = j * N + i,
      m = (A) => (A[k] * (1 - f) + A[k + 1] * f) * (1 - g) + (A[k + N] * (1 - f) + A[k + N + 1] * f) * g;
    return Math.atan2(m(this.S), m(this.C)) / 4;
  }
  /** The arm of the cross at (x, z) that is closest to the heading (dx, dz). */
  arm(x, z, dx, dz) {
    const a = this.at(x, z),
      q = Math.round((Math.atan2(dz, dx) - a) / H2),
      b = a + q * H2;
    return [Math.cos(b), Math.sin(b)];
  }
}

/** Rivers and canals of rivers.json with the places where main roads cross them. */
export class Rivers {
  constructor(rv, margin) {
    this.G = new SpatialGrid(200);
    this.R = rv.rivers.map((r) => {
      const p = r.pts.map((q) => [q.x, q.z]),
        s = [0];
      for (let i = 1; i < p.length; i++) s.push(s[i - 1] + dist2(p[i - 1], p[i]));
      return {
        id: r.id,
        zh: r.zh,
        kind: r.kind,
        raw: r.pts,
        p,
        s,
        L: s[s.length - 1],
        x: [],
        mg: r.margin ?? margin[r.kind] ?? 6,
      };
    });
    for (const r of this.R)
      for (let i = 1; i < r.p.length; i++) {
        const a = r.p[i - 1],
          b = r.p[i];
        this.G.insert(
          { r, i, a, b },
          Math.min(a[0], b[0]),
          Math.min(a[1], b[1]),
          Math.max(a[0], b[0]),
          Math.max(a[1], b[1]),
        );
      }
  }
  /** Distance from the centre line to the land where a road may run beside the water (channel, bank or dike with its foot) on the left (1) or right (-1) side. */
  half(r, i, side = 1) {
    const q = r.raw[i];
    return q.w / 2 + ((side > 0 ? q.mgL : q.mgR) ?? r.mg);
  }
  type(r, i) {
    const q = r.raw[i];
    if (r.kind === 'canal' || q.cs === 'canal') return 'canal';
    if (r.kind === 'stream' || q.w < 45) return 'stream';
    return q.cs === 'levee' || q.cs === 'fan' || q.cs === 'valley' ? 'levee' : 'walled';
  }
  /** Lowest road surface over the water at point i: clearance and deck over the usual level, and free of the crown of dike or wall. */
  deck(r, i) {
    const q = r.raw[i],
      c = q.crestL == null && q.crestR == null ? -1e9 : Math.max(q.crestL ?? -1e9, q.crestR ?? -1e9);
    if (q.cs === 'levee') return c + 1.2 + DECK.road;
    if (q.cs === 'trench') return Math.max(c + 0.1, q.level + 3.4);
    if (r.kind === 'stream' || (q.w < 45 && r.kind !== 'canal')) return q.level + (q.fh ?? 1.5) + 2.6;
    return Math.max(q.level + CLEAR.river + DECK.road, c + DECK.road + 0.1);
  }
  /** Unit direction of the water at arc position s, averaged over the width. */
  dir(r, s) {
    const a = this.pos(r, s - 45),
      b = this.pos(r, s + 45),
      l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    return [(b.x - a.x) / l, (b.z - a.z) / l];
  }
  pos(r, s) {
    s = Math.max(0, Math.min(r.L, s));
    let i = 1;
    while (i < r.s.length - 1 && r.s[i] < s) i++;
    const t = (s - r.s[i - 1]) / (r.s[i] - r.s[i - 1] || 1),
      a = r.p[i - 1],
      b = r.p[i];
    return { x: a[0] + (b[0] - a[0]) * t, z: a[1] + (b[1] - a[1]) * t, i };
  }
  /** Nearest water axis within `m` metres of the edge of its corridor: { r, i, s, d, x, z } or null. */
  near(x, z, m = 40) {
    let o = null,
      bd = 1e9;
    const q = 520;
    this.G.query(x - q, z - q, x + q, z + q, (e) => {
      const ex = e.b[0] - e.a[0],
        ez = e.b[1] - e.a[1],
        l2 = ex * ex + ez * ez || 1,
        t = Math.max(0, Math.min(1, ((x - e.a[0]) * ex + (z - e.a[1]) * ez) / l2)),
        px = e.a[0] + ex * t,
        pz = e.a[1] + ez * t,
        d = Math.hypot(x - px, z - pz) - this.half(e.r, e.i, (x - e.a[0]) * ez - (z - e.a[1]) * ex > 0 ? 1 : -1);
      if (d < m && d < bd) {
        bd = d;
        o = { r: e.r, i: e.i, s: e.r.s[e.i - 1] + Math.sqrt(l2) * t, d, x: px, z: pz };
      }
    });
    return o;
  }
  /** Marks on the raster of `land` (1) the river land between the dikes and the gravel beds of the fans, where roads only cross; `less` metres narrower on both sides. */
  flood(land, less = 0) {
    const o = new Uint8Array(land.n * land.n);
    for (const r of this.R)
      for (let s = 0; s < r.L; s += 14) {
        const c = this.pos(r, s),
          q = r.raw[c.i];
        if (q.cs !== 'levee' && q.cs !== 'fan') continue;
        const [ux, uz] = this.dir(r, s),
          a = this.half(r, c.i, 1) - less,
          b = this.half(r, c.i, -1) - less;
        for (let d = -b; d <= a; d += 12) o[land.k(c.x + uz * d, c.z - ux * d)] = 1;
      }
    return o;
  }
  /** Longest stretch of a road, in metres, that runs along a river inside its corridor; a stretch across counts a fifth of its length. */
  along(pts) {
    let best = 0,
      l = 0;
    const p = resample(pts, 20);
    for (let i = 1; i < p.length; i++) {
      const q = this.near(p[i][0], p[i][1], -6),
        d = dist2(p[i - 1], p[i]) || 1;
      let on = false;
      if (q) {
        const [ux, uz] = this.dir(q.r, q.s);
        on = Math.abs(ux * (p[i][0] - p[i - 1][0]) + uz * (p[i][1] - p[i - 1][1])) / d > 0.6;
      }
      l = on ? l + d : q ? l + d / 5 : 0;
      best = Math.max(best, l);
    }
    return best;
  }
  /** Crossings of a line: [{ r, i, s, t }], t = arc position on the line. */
  hits(pts) {
    const o = [];
    let s = 0;
    for (let k = 1; k < pts.length; k++) {
      const a = pts[k - 1],
        b = pts[k],
        l = dist2(a, b);
      this.G.query(Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1]), (e) => {
        const h = segInt(a, b, e.a, e.b);
        if (h && !o.some((q) => q.r === e.r && Math.abs(q.t - s - l * h.t) < 5))
          o.push({ r: e.r, i: e.i, s: e.r.s[e.i - 1] + dist2(e.a, e.b) * h.u, t: s + l * h.t });
      });
      s += l;
    }
    return o.sort((p, q) => p.t - q.t);
  }
  add(pts) {
    for (const h of this.hits(pts)) {
      h.r.x.push(h.s);
      h.r.x.sort((a, b) => a - b);
    }
  }
  free(r, i, s, f = 1) {
    const m = CROSS[this.type(r, i)][0] * f;
    return !r.x.some((q) => Math.abs(q - s) < m);
  }
  /** Straight crossing at arc position s for a road coming with heading (dx, dz): { a, b, n } = points on both banks and the direction, or null. */
  span(r, s, dx, dz, extra = 12) {
    const c = this.pos(r, s),
      [ux, uz] = this.dir(r, s);
    let nx = uz,
      nz = -ux;
    if (nx * dx + nz * dz < 0) {
      nx = -nx;
      nz = -nz;
    }
    const left = nx * uz - nz * ux > 0 ? 1 : -1,
      h = this.half(r, c.i, left) + extra,
      k = this.half(r, c.i, -left) + extra;
    return {
      a: [c.x - nx * k, c.z - nz * k],
      b: [c.x + nx * h, c.z + nz * h],
      c: [c.x, c.z],
      n: [nx, nz],
      cos: nx * dx + nz * dz,
    };
  }
}

/** All lines found so far, with a fast test for parallel neighbours. */
export class Lines {
  constructor(rivers) {
    this.L = [];
    this.G = new SpatialGrid(300);
    this.rivers = rivers;
  }
  put(l) {
    l.id = this.L.length;
    this.L.push(l);
    this.index(l);
    this.rivers.add(l.pts);
    l.len = polyLen(l.pts);
    return l;
  }
  index(l) {
    const p = resample(l.pts, 40);
    for (let i = 1; i < p.length; i++) {
      const dx = p[i][0] - p[i - 1][0],
        dz = p[i][1] - p[i - 1][1],
        q = Math.hypot(dx, dz) || 1;
      this.G.insert(
        { l: l.id, m: l.shy ?? 1e9, a: p[i - 1], x: p[i][0], z: p[i][1], dx: dx / q, dz: dz / q },
        p[i][0],
        p[i][1],
        p[i][0],
        p[i][1],
      );
    }
  }
  /** Is there a line within r that runs in nearly the same direction? Lines with `shy` keep others only that far away. */
  near(x, z, dx, dz, r, cos = 0.75, self = -1) {
    return this.G.query(
      x - r,
      z - r,
      x + r,
      z + r,
      (s) =>
        s.l !== self &&
        Math.abs(s.dx * dx + s.dz * dz) > cos &&
        (s.x - x) ** 2 + (s.z - z) ** 2 < Math.min(r, s.m) ** 2,
    );
  }
  /** First line that the way from p to q crosses: [x, z] or null. */
  ahead(p, q, self) {
    let b = null,
      t = 2;
    this.G.query(
      Math.min(p[0], q[0]) - 40,
      Math.min(p[1], q[1]) - 40,
      Math.max(p[0], q[0]) + 40,
      Math.max(p[1], q[1]) + 40,
      (s) => {
        if (s.l === self) return;
        const h = segInt(p, q, s.a, [s.x, s.z], 1e-3);
        if (h && h.t < t) {
          t = h.t;
          b = [h.x, h.z];
        }
      },
    );
    return b;
  }
  /** Nearest point of any other line within r. */
  meet(x, z, self, r = 34) {
    let b = null,
      bd = r;
    this.G.query(x - r, z - r, x + r, z + r, (q) => {
      if (q.l === self) return;
      const d = Math.hypot(q.x - x, q.z - z);
      if (d < bd) {
        bd = d;
        b = q;
      }
    });
    return b;
  }
}

/** Follows the field from (x, z) with heading (dx, dz) until something stops it. env: { land, field, lines, rivers, sep(x, z), gmax }. Returns { pts, end } with
 *  end = 'edge' | 'sea' | 'hit' | 'zone' | 'near' | 'river' | 'steep' | 'long'. */
export function trace(env, x, z, dx, dz, { max = 700, self = -1, gmax = 0.085, close = 0.52, back = [] } = {}) {
  const { land, field, lines, rivers, sep } = env,
    out = [],
    B = WORLD.half - 60,
    S = 25;
  let bad = 0;
  for (let n = 0; n < max; n++) {
    if (Math.abs(x) > B || Math.abs(z) > B) return { pts: out, end: 'edge' };
    if (land.tight(x + dx * 16, z + dz * 16, dx, dz)) return { pts: out, end: 'hit' };
    const s0 = sep(x, z);
    if (!s0) {
      if (++bad > 6) {
        out.length = Math.max(0, out.length - 6);
        return { pts: out, end: 'zone' };
      }
    } else bad = 0;
    if (close && lines.near(x, z, dx, dz, Math.max(150, (s0 || 900) * close), 0.75, self))
      return { pts: out, end: 'near' };
    if (close && back.some((q) => (q[0] - x) ** 2 + (q[1] - z) ** 2 < 40000)) return { pts: out, end: 'self' };
    if (close)
      for (let i = 0; i < out.length - 14; i++)
        if ((out[i][0] - x) ** 2 + (out[i][1] - z) ** 2 < 62500) {
          out.length = i + 15 < out.length - 8 ? out.length - 8 : i;
          return { pts: out, end: 'self' };
        } // no spirals
    const rv = rivers.near(x + dx * 45, z + dz * 45, 14);
    if (rv && (rv.x - x) * dx + (rv.z - z) * dz > 0) {
      // water ahead: straight across where a bridge is wanted, otherwise the road ends at the bank
      const hd = rivers.span(rv.r, rv.s, dx, dz),
        ahead = rivers
          .hits([
            [x, z],
            [x + dx * 500, z + dz * 500],
          ])
          .find((q) => q.r === rv.r),
        s = ahead && hd.cos > 0.5 ? (ahead.s + rv.s) / 2 : rv.s,
        c = rivers.span(rv.r, s, dx, dz),
        f = (c.a[0] - x) * dx + (c.a[1] - z) * dz;
      if (
        c.cos < 0.42 ||
        !rivers.free(rv.r, rv.i, s) ||
        f < 4 ||
        land.wet(...c.b) ||
        land.wet(...c.a) ||
        land.hit(...c.b) ||
        land.hit(...c.a) ||
        !sep(...c.b) ||
        lines.near(c.b[0], c.b[1], c.n[0], c.n[1], 200, 0.75, self)
      )
        return { pts: out, end: 'river' };
      out.push(c.a, c.c, c.b);
      x = c.b[0] + c.n[0] * 20;
      z = c.b[1] + c.n[1] * 20;
      [dx, dz] = c.n;
      out.push([x, z]);
      continue;
    }
    const w = land.wet(x + dx * S, z + dz * S);
    if (w) return { pts: out, end: w === 1 ? 'sea' : 'river' };
    const a = field.arm(x, z, dx, dz),
      b = field.arm(x + a[0] * 12, z + a[1] * 12, dx, dz);
    let nx = dx * 0.62 + b[0] * 0.38,
      nz = dz * 0.62 + b[1] * 0.38;
    const l = Math.hypot(nx, nz);
    nx /= l;
    nz /= l;
    // no climbing straight up a scarp: the climb has to stay buildable
    // where it is too steep the road turns aside as far as needed
    const y0 = land.s(x, z),
      climb = (u, v) =>
        Math.max(
          Math.abs(land.s(x + u * 90, z + v * 90) - y0) / 90,
          Math.abs(land.s(x + u * 190, z + v * 190) - y0) / 190,
        );
    if (climb(nx, nz) > gmax) {
      let ok = false;
      for (const t of [0.12, -0.12, 0.24, -0.24, 0.36, -0.36, 0.5, -0.5]) {
        const u = nx * Math.cos(t) - nz * Math.sin(t),
          v = nz * Math.cos(t) + nx * Math.sin(t);
        if (climb(u, v) <= gmax) {
          nx = u;
          nz = v;
          ok = true;
          break;
        }
      }
      if (!ok) {
        out.length = Math.max(0, out.length - 1);
        return { pts: out, end: 'steep' };
      }
    }
    dx = nx;
    dz = nz;
    x += dx * S;
    z += dz * S;
    out.push([x, z]);
  }
  return { pts: out, end: 'long' };
}
