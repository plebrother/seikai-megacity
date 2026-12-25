// Things that stand on places instead of streets: forecourts of stations, squares, forecourts of public buildings, and what the works need beside their halls (pipe racks, sidings, green belts).
// Every single thing is placed on free land of the block ground: no lot, road, junction, track, water or clearance touches it, and its height comes from the ground below it.
import { SpatialGrid, inPoly } from '../../core/geo.js';
import { hashN, hash01, Rng } from '../../core/rng.js';
import { rect, rect2 } from './footbridge-env.mjs';
import { closestOnLine } from '../../core/geo.js';

const cm = (v) => Math.round(v * 100) / 100,
  { hypot, abs, min, max, floor, ceil, round, PI } = Math,
  OPT = { lot: 0.5, road: 0.3, node: 5.5, rail: 0.6, wet: 1.5 };
/** Outer line of a block ground [[x, z]...]. */
const ringOf = (g) => {
  const o = [];
  for (let i = 0; i < g.p.length; i += 3) o.push([g.x + g.p[i] / 100, g.z + g.p[i + 1] / 100]);
  return o;
};

export class Places {
  constructor(env, over) {
    this.env = env;
    this.over = over;
    this.items = [];
    this.pave = [];
    this.hedge = [];
    this.pipe = [];
    this.siding = [];
    this.n = {};
    this.T = new SpatialGrid(40);
  }
  /** Puts prop `id` with a free radius r; keeps it only where the ground is flat enough below it. hy: height it needs above. */
  put(id, x, z, yaw, r, { hy = 3, flat = 0.12, clear = true, i, seed = 0, foot = r } = {}) {
    const { env } = this;
    if (this.hit(x, z, r)) return false;
    const q = rect(x, z, 1, 0, r, r);
    if (clear && !env.free(q, OPT)) return false;
    const b = env.block(x, z);
    if (!b || (i !== undefined && b.i !== i)) return false;
    let lo = b.y,
      hi = b.y;
    for (let k = 0; k < 8; k++) {
      const a = (k * PI) / 4,
        y = env.block(x + Math.sin(a) * foot, z + Math.cos(a) * foot)?.y;
      if (y === undefined) return false;
      lo = min(lo, y);
      hi = max(hi, y);
    }
    if (hi - lo > flat) return false;
    if (this.over && this.over.at(x, z, b.y, r) < hy) return false;
    this.T.insert({ x, z, r }, x - r, z - r, x + r, z + r);
    this.items.push({ x: cm(x), z: cm(z), y: cm(lo), a: cm(yaw), k: id, r: cm(r), s: seed & 255 });
    this.n[id] = (this.n[id] || 0) + 1;
    return true;
  }
  hit(x, z, r) {
    let h = false;
    this.T.query(x - r, z - r, x + r, z + r, (o) => {
      if (hypot(o.x - x, o.z - z) < o.r + r + 0.15) h = true;
    });
    return h;
  }
  /** One tilted paving plate, w along ux, d across; only where the ground below it is a plane. */
  plate(x, z, ux, uz, w, d, c, i) {
    const { env } = this,
      C = [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ].map(([a, b]) => [x + (ux * a * w) / 2 - (uz * b * d) / 2, z + (uz * a * w) / 2 + (ux * b * d) / 2]),
      Y = [];
    for (const [u, v] of C) {
      const b = env.block(u, v);
      if (!b || b.i !== i) return;
      Y.push(b.y);
    }
    const m = env.block(x, z);
    if (!m || abs(m.y - (Y[0] + Y[1] + Y[2] + Y[3]) / 4) > 0.008 || max(...Y) - min(...Y) > 0.12) return;
    for (let k = 0; k < 4; k++) {
      const a = C[k],
        b = C[(k + 1) % 4],
        y = env.block((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)?.y;
      if (y === undefined || abs(y - (Y[k] + Y[(k + 1) % 4]) / 2) > 0.008) return;
    }
    this.pave.push({
      x: cm(x),
      z: cm(z),
      u: round(ux * 1000) / 1000,
      v: round(uz * 1000) / 1000,
      w: cm(w),
      d: cm(d),
      y: Y.map((v) => round(v * 1000) / 1000),
      c,
    });
  }
  /** Furnishes the free middle of a block: kind 'station' | 'square' | 'civic'. */
  square(a, kind) {
    const { env } = this,
      b = env.block(a.x, a.z) || this.near(a.x, a.z);
    if (!b) return 0;
    const ring = ringOf(env.ground[b.i]),
      v = hashN(round(a.x), round(a.z), 5),
      rng = new Rng(v);
    let L = 0,
      ux = 1,
      uz = 0;
    for (let k = 0; k < ring.length; k++) {
      const p = ring[k],
        q = ring[(k + 1) % ring.length],
        l = hypot(q[0] - p[0], q[1] - p[1]);
      if (l > L) {
        L = l;
        ux = (q[0] - p[0]) / l;
        uz = (q[1] - p[1]) / l;
      }
    }
    // free cells of 2 m in the axes of the block
    let u0 = 1e9,
      u1 = -1e9,
      w0 = 1e9,
      w1 = -1e9;
    for (const [x, z] of ring) {
      const u = (x - a.x) * ux + (z - a.z) * uz,
        w = -(x - a.x) * uz + (z - a.z) * ux;
      u0 = min(u0, u);
      u1 = max(u1, u);
      w0 = min(w0, w);
      w1 = max(w1, w);
    }
    const R = 90;
    u0 = max(u0, -R);
    w0 = max(w0, -R);
    u1 = min(u1, R);
    w1 = min(w1, R);
    const S = 2,
      nu = floor((u1 - u0) / S),
      nw = floor((w1 - w0) / S);
    if (nu < 4 || nw < 4) return 0;
    const P = (i, j) => {
        const u = u0 + (i + 0.5) * S,
          w = w0 + (j + 0.5) * S;
        return [a.x + ux * u - uz * w, a.z + uz * u + ux * w];
      },
      ok = new Uint8Array(nu * nw),
      D = new Float32Array(nu * nw);
    let any = 0;
    for (let j = 0; j < nw; j++)
      for (let i = 0; i < nu; i++) {
        const [x, z] = P(i, j);
        if (!inPoly(ring, x, z)) continue;
        if (env.free(rect(x, z, ux, uz, 1, 1), OPT)) {
          ok[j * nu + i] = 1;
          any++;
        }
      }
    if (any < 30) return 0;
    const at = (i, j) => (i < 0 || j < 0 || i >= nu || j >= nw ? 0 : D[j * nu + i]);
    for (let j = 0; j < nw; j++)
      for (let i = 0; i < nu; i++)
        if (ok[j * nu + i])
          D[j * nu + i] = min(at(i - 1, j) + 1, at(i, j - 1) + 1, at(i - 1, j - 1) + 1.41, at(i + 1, j - 1) + 1.41);
    for (let j = nw - 1; j >= 0; j--)
      for (let i = nu - 1; i >= 0; i--)
        if (ok[j * nu + i])
          D[j * nu + i] = min(
            D[j * nu + i],
            at(i + 1, j) + 1,
            at(i, j + 1) + 1,
            at(i + 1, j + 1) + 1.41,
            at(i - 1, j + 1) + 1.41,
          );
    let bi = 0,
      bj = 0,
      bd = 0;
    for (let j = 0; j < nw; j++)
      for (let i = 0; i < nu; i++)
        if (D[j * nu + i] > bd + 0.01) {
          bd = D[j * nu + i];
          bi = i;
          bj = j;
        }
    const [cx, cz] = P(bi, bj),
      yaw = Math.atan2(-uz, ux),
      rc = (bd - 1) * S;
    let core = 0;
    const n0 = this.items.length;
    // the middle: fountain, sculpture or clock, with benches looking at it
    const mid =
      rc > 11 && kind !== 'station' && hash01(v, 1) < 0.6
        ? ['park_fountain', 6.4, 0.25]
        : rc > 6
          ? [
              kind === 'station'
                ? 'ss_clock_tower'
                : hash01(v, 2) < 0.5
                  ? 'ss_sculpt_ring'
                  : hash01(v, 3) < 0.5
                    ? 'ss_sculpt_bird'
                    : 'park_sculpt',
              1.8,
              0.24,
            ]
          : rc > 2.5
            ? ['ss_clock_tower', 1, 0.22]
            : null;
    if (mid && this.put(mid[0], cx, cz, yaw, mid[1], { flat: mid[2], hy: 8, i: b.i, seed: v })) {
      core = mid[1];
      const n = core > 5 ? 8 : 4,
        r = core + 2.4;
      for (let k = 0; k < n; k++) {
        const t = (k + 0.5) * ((2 * PI) / n) + yaw;
        this.put(kind === 'civic' ? 'bench_stone' : 'bench', cx + Math.sin(t) * r, cz + Math.cos(t) * r, t + PI, 0.95, {
          i: b.i,
          flat: 0.12,
          foot: 0.5,
        });
      }
    }
    if (kind === 'station') {
      this.put('map_board', cx + ux * 5, cz + uz * 5, yaw, 0.9, { i: b.i });
      this.put('taxi_stand', cx - ux * 7, cz - uz * 7, yaw, 0.8, { i: b.i });
    }
    // trees in tubs in rows, benches between them, lamps in the gaps; at least 3 m free between all rows
    const dt = any > 1250 ? 13 : any > 600 ? 11 : kind === 'civic' ? 9 : 8,
      tree = kind === 'civic' ? 'zelkova' : ['zelkova', 'ginkgo', 'camphor'][v % 3];
    for (let k = ceil((u0 + 1) / dt); k * dt < u1 - 1; k++)
      for (let m = ceil((w0 + 1) / dt); m * dt < w1 - 1; m++) {
        const u = k * dt,
          w = m * dt,
          x = a.x + ux * u - uz * w,
          z = a.z + uz * u + ux * w;
        if (core && hypot(x - cx, z - cz) < core + 5.5) continue;
        const q = (k + m) & 1;
        if (q) {
          if (
            env.free(rect(x, z, 1, 0, 2.6, 2.6), { ...OPT, node: 3 }) &&
            this.put('ss_tub_l', x, z, yaw, 1.25, { i: b.i, flat: 0.2, foot: 1, hy: 12, seed: hashN(k, m, v) })
          ) {
            this.items[this.items.length - 1].t = tree;
            const s = hash01(v, k * 31 + m) < 0.5 ? 1 : -1;
            this.put('bench', x - uz * 2.1 * s, z + ux * 2.1 * s, yaw + (s > 0 ? 0 : PI), 0.92, {
              i: b.i,
              flat: 0.12,
              foot: 0.5,
            });
          }
        } else if (!(k & 1)) this.put('ss_lamp_mall', x, z, yaw, 0.45, { i: b.i, hy: 6, foot: 0.15 });
        else if (hash01(v, k * 17 + m * 5) < 0.4) this.put('planter_box', x, z, yaw, 0.8, { i: b.i, foot: 0.5 });
      }
    // paving: broad bands across the place, laid in plates that follow the ground
    const C = [
      [0xcfc4b4, 0xb7aea2],
      [0xd9cfc0, 0xc49a84],
      [0xc9cfd3, 0xaab4bd],
    ][(v >>> 5) % 3];
    let np = 0;
    const step = 6;
    for (let k = ceil((u0 + 1) / step); k * step < u1 - 1; k++)
      for (let w = floor(w0 / 2) * 2; w < w1; w += 2) {
        if (np > 420) break;
        const x = a.x + ux * k * step - uz * (w + 1),
          z = a.z + uz * k * step + ux * (w + 1);
        if (this.hit(x, z, 0.9) || !env.free(rect(x, z, ux, uz, 0.35, 1.05), OPT)) continue;
        this.plate(x, z, ux, uz, 0.6, 1.9, C[k & 1], b.i);
        np++;
      }
    void rng;
    return this.items.length - n0;
  }
  near(x, z) {
    for (const r of [6, 14, 24])
      for (let k = 0; k < 8; k++) {
        const b = this.env.block(x + Math.sin((k * PI) / 4) * r, z + Math.cos((k * PI) / 4) * r);
        if (b) return b;
      }
    return null;
  }
  /** Low walls or clipped hedges along the street side of public forecourts, with wide openings. */
  hedges(gi) {
    const { env } = this,
      g = env.ground[gi],
      ring = ringOf(g);
    let A = 0;
    for (let i = 0; i < ring.length; i++) {
      const p = ring[i],
        q = ring[(i + 1) % ring.length];
      A += p[0] * q[1] - q[0] * p[1];
    }
    if (abs(A) < 2400) return;
    const sg = A > 0 ? 1 : -1,
      v = hashN(gi, 17),
      wall = hash01(v, 1) < 0.4 ? 1 : 0;
    let run = null,
      s = 0;
    const flush = () => {
      if (run && run.length > 1) {
        const m = run[run.length >> 1],
          a = run[0],
          o = run.length === 2 ? [(a[0] + m[0]) / 2, (a[2] + m[2]) / 2] : [m[0], m[2]];
        this.hedge.push({ x: cm(o[0]), z: cm(o[1]), p: run, k: wall });
      }
      run = null;
    };
    for (let i = 0; i < ring.length; i++) {
      const p = ring[i],
        q = ring[(i + 1) % ring.length],
        l = hypot(q[0] - p[0], q[1] - p[1]);
      if (l < 6) {
        flush();
        s += l;
        continue;
      }
      const ux = (q[0] - p[0]) / l,
        uz = (q[1] - p[1]) / l,
        nx = -uz * sg,
        nz = ux * sg,
        n = floor((l - 2.4) / 2); // inward normal
      for (let k = 0; k < n; k++) {
        const c = s + k * 2,
          a = 1.2 + k * 2,
          x = p[0] + ux * (a + 1) + nx * 0.75,
          z = p[1] + uz * (a + 1) + nz * 0.75;
        const open = c % 26 > 19,
          Q = rect(x, z, ux, uz, 1, 0.45); // 6 to 8 m open every 26 m
        if (
          open ||
          env.lot(rect(x + nx * 2.6, z + nz * 2.6, ux, uz, 1.5, 2.4), 0.3) ||
          !env.free(Q, { ...OPT, node: 7 }) ||
          this.over.at(x, z, env.y(x, z), 1) < 3
        ) {
          flush();
          continue;
        }
        const P = [a, a + 2].map((t) => {
          const X = p[0] + ux * t + nx * 0.75,
            Z = p[1] + uz * t + nz * 0.75;
          let y = 1e9;
          for (const d of [-0.35, 0, 0.35]) {
            const b = env.block(X + nx * d, Z + nz * d);
            if (!b || b.i !== gi) return null;
            y = min(y, b.y);
          }
          return [cm(X), cm(y), cm(Z)];
        });
        if (!P[0] || !P[1]) {
          flush();
          continue;
        }
        if (!run) run = [P[0]];
        run.push(P[1]);
        if (run.length > 20) {
          const e = run[run.length - 1];
          flush();
          run = [e];
        }
      }
      flush();
      s += l;
    }
  }
  /** Straight strips along a line that are free for `half` metres on both sides, in steps of `step`. */
  strips(a, b, half, step, need, hy) {
    const l = hypot(b[0] - a[0], b[1] - a[1]),
      n = floor(l / step),
      ux = (b[0] - a[0]) / (l || 1),
      uz = (b[1] - a[1]) / (l || 1),
      o = [];
    let r = null;
    for (let i = 0; i < n; i++) {
      const x = a[0] + ux * (i + 0.5) * step,
        z = a[1] + uz * (i + 0.5) * step,
        ok =
          this.env.free(rect(x, z, ux, uz, step / 2 + 0.3, half), { ...OPT, road: 0.6 }) &&
          this.over.at(x, z, this.env.y(x, z), half) > hy;
      if (ok) {
        if (!r) o.push((r = [i, i + 1]));
        else r[1] = i + 1;
      } else r = null;
    }
    return o
      .filter((q) => (q[1] - q[0]) * step >= need)
      .map((q) => ({ s0: q[0] * step, n: q[1] - q[0], ux, uz, at: (s) => [a[0] + ux * s, a[1] + uz * s] }));
  }
  pipes(pts) {
    for (let j = 1; j < pts.length; j++)
      for (const r of this.strips(pts[j - 1], pts[j], 2.1, 7, 21, 9)) {
        const v = hashN(round(pts[0][0]), round(pts[0][1]), j) & 1023,
          P = [];
        for (let i = 0; i <= r.n; i++) {
          const [x, z] = r.at(r.s0 + i * 7);
          P.push([
            cm(x),
            cm(min(this.env.y(x - r.uz * 1.3, z + r.ux * 1.3), this.env.y(x + r.uz * 1.3, z - r.ux * 1.3))),
            cm(z),
          ]);
        }
        let top = -1e9;
        for (const p of P) top = max(top, p[1]);
        for (let i = 0; i < r.n; i += 12) {
          const q = P.slice(i, min(i + 13, P.length));
          if (q.length < 2) break;
          const m = q.length === 2 ? [(q[0][0] + q[1][0]) / 2, 0, (q[0][2] + q[1][2]) / 2] : q[q.length >> 1];
          this.pipe.push({ x: m[0], z: m[2], p: q, v, e: (i === 0 ? 1 : 0) | (i + 13 >= P.length ? 2 : 0) });
        }
        this.env.take(rect2(P[0][0], P[0][2], P[P.length - 1][0], P[P.length - 1][2], 4));
      }
  }
  /** Sidings: level pieces of track with a buffer stop at each end; the bed takes up what the ground falls. */
  sidings(pts) {
    for (let j = 1; j < pts.length; j++)
      for (const r of this.strips(pts[j - 1], pts[j], 2.9, 6, 48, 5.5)) {
        let i = 0;
        while (i < r.n - 7) {
          let k = i,
            lo = 1e9,
            hi = -1e9;
          while (k <= r.n && k - i < 21) {
            const [x, z] = r.at(r.s0 + k * 6),
              y = this.env.y(x, z),
              a = min(lo, y),
              b = max(hi, y);
            if (b - a > 0.55) break;
            lo = a;
            hi = b;
            k++;
          }
          if (k - i < 9) {
            i = max(k, i + 1);
            continue;
          }
          const A = r.at(r.s0 + i * 6 + 1),
            B = r.at(r.s0 + (k - 1) * 6 - 1),
            v = hashN(round(A[0]), round(A[1])) & 1023,
            len = hypot(B[0] - A[0], B[1] - A[1]);
          this.siding.push({
            x: cm((A[0] + B[0]) / 2),
            z: cm((A[1] + B[1]) / 2),
            a: [cm(A[0]), cm(A[1])],
            b: [cm(B[0]), cm(B[1])],
            y: cm(hi),
            g: cm(lo),
            v,
          });
          this.env.take(rect2(A[0], A[1], B[0], B[1], 5));
          void len;
          i = k + 1;
        }
      }
  }
  belt(a, own) {
    const P = a.pts,
      rows = a.d > 26 ? [-0.3, 0, 0.3] : [-0.22, 0.22],
      v = hashN(round(P[0][0]), round(P[0][1]));
    let s = 0;
    for (let i = 1; i < P.length; i++) {
      const p = P[i - 1],
        q = P[i],
        l = hypot(q[0] - p[0], q[1] - p[1]);
      if (l < 0.5) continue;
      const ux = (q[0] - p[0]) / l,
        uz = (q[1] - p[1]) / l;
      for (let c = ceil(s / 9) * 9; c < s + l; c += 9)
        rows.forEach((f, k) => {
          const h = hashN(v, c, k),
            t = c - s + (k & 1) * 4.5 + (hash01(h, 1) - 0.5) * 2,
            d = f * a.d + (hash01(h, 2) - 0.5) * 2,
            x = p[0] + ux * t - uz * d,
            z = p[1] + uz * t + ux * d;
          if (hash01(h, 3) < 0.08 || own(x, z)) return;
          const y0 = this.env.block(x, z);
          if (!y0) return;
          if (
            !this.env.free(rect(x, z, 1, 0, 1.2, 1.2), { lot: 2.6, road: 1.2, node: 5.5, rail: 3, wet: 2 }) ||
            this.hit(x, z, 2.4) ||
            this.over.at(x, z, y0.y, 3) < 14
          )
            return;
          this.T.insert({ x, z, r: 2.4 }, x - 2.4, z - 2.4, x + 2.4, z + 2.4);
          this.items.push({
            x: cm(x),
            z: cm(z),
            y: cm(y0.y),
            a: cm(hash01(h, 4) * 6.28),
            k: 'tree',
            t: ['camphor', 'zelkova', 'pine', 'camphor'][(h >>> 9) & 3],
            r: 1.2,
            s: h & 255,
          });
        });
      s += l;
    }
  }
}
export { closestOnLine };
