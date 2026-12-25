// From the chosen links to bridges with heights, joints, columns and stairs. Every number of the drawing is decided here; src/layers/skywalks.js only draws.
//   level()   one height per group of links, changes only on long pieces: slope 1:20, ramp 1:12 with landings, or steps
//   joints()  at a vertex either one link runs through and the others start at its edge, or all end at a small platform (hub) with exact common borders
//   stairs()  where a line along the street is not used, its sidewalk has room for the way down
//   columns() every 24 m at most, in the furniture strip or the median, never on a crossing
import { Rng, hashN } from '../../core/rng.js';
import { ROADS as R } from '../../core/constants.js';
import { inPoly, convexOverlap, lotCorners, SpatialGrid } from '../../core/geo.js';
import { Env, DECK, ROOM, COL, FRONT, leftOf } from './skywalk-env.mjs';
import { cum, pt, part, SPAN } from './skywalk-net.mjs';
import { onSide, outward, sideLen } from './skywalk-facade.mjs';

const { min, max, abs, hypot, ceil, floor, round, sin, cos, atan2 } = Math,
  r2 = (v) => round(v * 100) / 100,
  r3 = (v) => round(v * 1000) / 1000,
  dot = (a, b) => a[0] * b[0] + a[1] * b[1];
export const RISER = 0.155,
  GOING = 0.29,
  REST = 1.4,
  FLIGHT = 14;
export const stairRun = (dy) => {
  const n = max(1, ceil(dy / RISER - 0.02));
  return n * GOING + (ceil(n / FLIGHT) - 1) * REST;
};
const rampRun = (dy) => dy * 12 + 1.5 * floor((dy * 12 - 0.2) / 10);

export class Build {
  constructor(net, tree, area, root) {
    Object.assign(this, {
      net,
      env: net.env,
      tree,
      area,
      root,
      used: tree.used,
      items: [],
      clear: [],
      doors: [],
      log: { long: [] },
    });
    this.V = net.V;
    for (const v of net.V) {
      v.side = null;
      v.ring = null;
    }
    for (const e of net.E) e.zone = null;
    this.linesAt = new Map();
    for (const ln of net.lines)
      ln.cuts.forEach((c, i) => {
        let a = this.linesAt.get(c.v.id);
        if (!a) this.linesAt.set(c.v.id, (a = []));
        if (i < ln.cuts.length - 1) a.push({ ln, s: c.s, dir: 1, i });
        if (i > 0) a.push({ ln, s: c.s, dir: -1, i });
      });
  }
  deg() {
    const D = new Map();
    for (const e of this.used) for (const v of [e.a, e.b]) D.set(v, (D.get(v) || 0) + 1);
    return D;
  }
  end(v) {
    return !!(v.lot || v.hall);
  }
  prune() {
    const keep = new Set([
      ...(this.keep || (this.tree.sites || []).map((s) => s.v.id)),
      ...(this.ring ? this.ring.C.map((c) => c.id) : []),
    ]);
    for (;;) {
      const D = this.deg(),
        dead = [...this.used].filter((e) =>
          [e.a, e.b].some((i) => D.get(i) === 1 && !this.end(this.V[i]) && !keep.has(i)),
        );
      if (!dead.length) return;
      for (const e of dead) this.used.delete(e);
    }
  }
  adj(v) {
    return v.E.filter((e) => this.used.has(e));
  }

  // ------------------------------------------------------------------ heights
  need(e) {
    if (e.need) return e.need;
    const S = cum(e.path),
      L = S[S.length - 1],
      n = max(1, ceil(L / 0.5)),
      o = [];
    for (let i = 0; i <= n; i++) {
      const s = (L * i) / n,
        [x, z, dx, dz] = pt(e.path, S, s);
      let y = -Infinity;
      for (const d of [-e.w / 2, -e.w / 4, 0, e.w / 4, e.w / 2]) y = max(y, this.env.need(x + dz * d, z - dx * d));
      o.push([s, y]);
    }
    return (e.need = o);
  }
  /** Returns the edges that cannot be built at the heights that came out (the caller drops them and chooses again). */
  level() {
    const { V, env } = this,
      up = new Map(),
      find = (i) => {
        while (up.get(i) !== i) {
          up.set(i, up.get(up.get(i)));
          i = up.get(i);
        }
        return i;
      },
      inner = [...this.used].filter((e) => e.kind !== 'door').sort((a, b) => a.id - b.id),
      lo = new Map(),
      hi = new Map();
    const add = (i) => {
      if (up.has(i)) return;
      up.set(i, i);
      const v = V[i];
      let y = env.need(v.x, v.z);
      for (let k = 0; k < 8; k++) y = max(y, env.need(v.x + cos(k * 0.7854) * 2.6, v.z + sin(k * 0.7854) * 2.6));
      if (y === -Infinity) y = env.h(v.x, v.z) + 5.2;
      lo.set(i, y);
      hi.set(i, y);
    };
    for (const e of this.used) {
      add(e.a);
      if (e.kind !== 'door') add(e.b);
    }
    const join = (a, b) => {
        a = find(a);
        b = find(b);
        if (a === b) return;
        up.set(b, a);
        lo.set(a, min(lo.get(a), lo.get(b)));
        hi.set(a, max(hi.get(a), hi.get(b)));
      },
      edge = (e, k) => {
        const v = V[k ? e.b : e.a];
        if (!v.ring || !this.ring) return 2.9;
        if (!e.rim || e.rim.r !== this.ring) e.rim = { r: this.ring };
        if (e.rim[k] === undefined) {
          const p = e.path,
            n = p.length,
            A = k ? p[n - 1] : p[0],
            B = k ? p[n - 2] : p[1],
            l = hypot(B[0] - A[0], B[1] - A[1]) || 1;
          e.rim[k] = max(2.9, (this.mouth(v, [(B[0] - A[0]) / l, (B[1] - A[1]) / l], e.w)?.t ?? 9) + 0.5);
        }
        return e.rim[k];
      },
      room = (e) => e.len - edge(e, 0) - edge(e, 1),
      fit = (e, dy) => e.kind === 'along' && room(e) > stairRun(dy) + 0.6;
    for (const e of inner) if (e.kind !== 'along' || room(e) < 3.2) join(e.a, e.b);
    if (this.ring) for (const v of this.ring.C) if (up.has(v.id)) join(this.ring.C.find((q) => up.has(q.id)).id, v.id);
    if (this.ring) {
      const c = this.ring.C.find((q) => up.has(q.id)),
        R = this.ring;
      if (c) {
        const g = find(c.id);
        let y = -Infinity;
        for (let a = 0; a < 6.283; a += 0.09)
          for (const q of [R.ro - 4, R.rc, R.ro]) y = max(y, env.need(R.n.x + cos(a) * q, R.n.z + sin(a) * q));
        hi.set(g, max(hi.get(g), y));
        R.at = c;
      }
    }
    for (const e of inner
      .filter((e) => e.kind === 'along')
      .sort((a, b) => abs(hi.get(a.a) - hi.get(a.b)) - abs(hi.get(b.a) - hi.get(b.b)) || a.id - b.id)) {
      const a = find(e.a),
        b = find(e.b);
      if (a !== b && max(hi.get(a), hi.get(b)) - min(lo.get(a), lo.get(b)) <= 2.25) join(a, b);
    }
    const lev = new Map(),
      T = new Map();
    const measure = () => {
      lev.clear();
      const m = (g, y) => {
        if (y > (lev.get(g) ?? -Infinity)) lev.set(g, y);
      };
      for (const i of up.keys()) m(find(i), hi.get(find(i)));
      for (const e of inner) if (find(e.a) === find(e.b)) for (const [, y] of this.need(e)) m(find(e.a), y);
      for (const [g, y] of lev) lev.set(g, ceil(y * 20 - 0.01) / 20);
      T.clear();
      for (const e of this.used)
        if (e.kind === 'door' && e.door.fix !== undefined) {
          const g = find(e.a);
          if (!T.has(g)) T.set(g, []);
          T.get(g).push(e.door.fix + e.door.lot.y);
        }
      for (const [g, L] of T) {
        const y = lev.get(g),
          ok = L.filter((t) => t >= y - 0.001 && t < y + 0.95);
        if (ok.length) lev.set(g, max(...ok));
      }
    };
    const zone = (e) => {
        const a = lev.get(find(e.a)),
          b = lev.get(find(e.b)),
          dy = abs(a - b),
          free = room(e),
          down = a > b;
        let kind = 'step',
          run = stairRun(dy);
        if (dy / 0.05 <= free) {
          kind = 'slope';
          run = dy / 0.05;
        } else if (dy < 1.7 && rampRun(dy) <= free) {
          kind = 'ramp';
          run = rampRun(dy);
        }
        const s1 = down ? e.len - edge(e, 1) : edge(e, 0) + run,
          s0 = s1 - run;
        return { s0, s1, ya: a, yb: b, kind };
      },
      holds = (e, q) =>
        this.need(e).every(([s, y]) => {
          const t = max(0, min(1, (s - q.s0) / (q.s1 - q.s0)));
          return (
            q.ya +
              (q.yb - q.ya) * t -
              (q.kind === 'ramp' && t > 0 && t < 1 ? 0.07 : 0) /* its landings hang below the straight line */ >=
            y - 0.02
          );
        });
    for (let guard = 0; guard < 200; guard++) {
      measure();
      const e = inner.find((e) => {
        if (find(e.a) === find(e.b)) return false;
        const dy = abs(lev.get(find(e.a)) - lev.get(find(e.b)));
        return dy < 0.14 || !fit(e, dy) || !holds(e, zone(e));
      });
      if (!e) break;
      join(e.a, e.b);
    }
    for (const e of inner) {
      e.zone = find(e.a) === find(e.b) ? null : zone(e);
      e.ya = lev.get(find(e.a));
      e.yb = lev.get(find(e.b));
    }
    this.y = (v) => lev.get(find(v.id));
    const bad = [];
    for (const e of this.used) {
      if (e.kind !== 'door') {
        const y0 = e.ya,
          y1 = e.yb,
          S = cum(e.path);
        for (let s = 0; s <= e.len; s += 4) {
          const [x, z, dx, dz] = pt(e.path, S, s);
          if ([-1, 1].some((o) => env.hitsDeck(x + (dz * o * e.w) / 2, z - (dx * o * e.w) / 2, max(y0, y1)))) {
            bad.push(e);
            break;
          }
        }
        continue;
      }
      const y = this.y(V[e.a]),
        d = e.door,
        half = this.widthAt(V[e.a]) / 2;
      e.ya = e.yb = y;
      const down = (t) => {
        // from the deck at y to the door at t: gentle slope all the way, ramp or steps just before the door; whatever keeps the street free
        const dy = abs(t - y),
          len = d.len - half - 0.2,
          run = { slope: d.len, ramp: rampRun(dy), step: stairRun(dy) };
        e.yb = t;
        e.how = null;
        if (dy < 0.004) return true;
        for (const how of ['slope', 'ramp', 'step']) {
          const z = d.len - 0.5;
          if (
            how === 'slope'
              ? dy > len / 14
              : run[how] + 0.6 > len || (how === 'ramp' && dy > 1.3) || (how === 'step' && dy > (d.hall ? 3.9 : 3))
          )
            continue;
          const a = how === 'slope' ? half : z - run[how],
            b = how === 'slope' ? d.len : z,
            f = (s) => y + (t - y) * max(0, min(1, (s - a) / (b - a)));
          if (this.need(e).every(([s, v]) => (s > d.len - 0.3 && !d.hall) || v <= f(s) + 0.02)) {
            e.how = how;
            return true;
          }
        }
        return false;
      };
      if (d.hall) {
        const t = min(y, d.hall.low - 2.62);
        if (t < d.hall.y0 + 2.4 || !down(t)) {
          bad.push(e);
          (this.log.hall ||= []).push([d.hall.name, r2(y - d.hall.y0), r2(d.hall.low - d.hall.y0), r2(d.len)]);
        }
        continue;
      }
      if (d.fix !== undefined) {
        if (!down(d.fix + d.lot.y)) bad.push(e);
        continue;
      }
      const o = this.net.fac.door(d.lot, d.s, d.u, y - d.lot.y, 1.5);
      if (o === null) {
        bad.push(e);
        continue;
      }
      if (abs(o - d.o) > 0.01) {
        d.o = o;
        e.path[1] = onSide(d.lot, d.s, d.u, o);
        d.len = hypot(e.path[1][0] - e.path[0][0], e.path[1][1] - e.path[0][1]);
        e.len = d.len;
      }
      if (d.len < half + 0.4) bad.push(e);
    }
    return bad;
  }
  widthAt(v) {
    let w = 0;
    for (const e of this.adj(v)) if (e.kind !== 'door') w = max(w, e.w);
    return w || 4;
  }

  // ------------------------------------------------------------------ circular bridge
  /** The round bridge, if one can be had that joins at least two corners. */
  findRing() {
    const no = new Set();
    for (let k = 0; k < 6; k++) {
      this.seekRing(no);
      const R = this.ring;
      if (!R) return;
      const U = new Set(this.used);
      this.prune();
      const D = this.deg();
      if (R.C.filter((c) => D.has(c.id)).length > 1 && this.used.size > U.size * 0.7) return;
      this.used.clear();
      for (const e of [...U, ...R.X]) this.used.add(e);
      R.C.forEach((c) => {
        c.ring = null;
      });
      this.ring = null;
      this.log.ring = 0;
      no.add(R.n.id);
    }
  }
  seekRing(taboo) {
    let best = null;
    const why = (this.log.rw = {}),
      no = (k) => {
        why[k] = (why[k] || 0) + 1;
      },
      D = this.deg();
    for (const j of this.net.J.values()) {
      if (j.L.length !== 4 || j.C.some((c) => !c) || taboo.has(j.n.id)) continue;
      const inT = j.C.filter((c) => D.has(c.id)),
        X = [...this.used].filter(
          (e) => e.kind === 'cross' && !e.mid && j.C.some((c) => c.id === e.a) && j.C.some((c) => c.id === e.b),
        );
      if (inT.length < 2 || !X.length) continue;
      if (j.L.filter((a) => a.w >= 11).length < 2) {
        no('narrow');
        continue;
      }
      const { n } = j;
      let ro = 27;
      for (let a = 0; a < 6.283; a += 0.07) {
        for (let r = 9; r < ro; r += 0.4)
          if (this.env.lotAt({ x: n.x + cos(a) * r, z: n.z + sin(a) * r, yaw: 0, w: 0.3, d: 0.3 }, FRONT)) {
            ro = r - 0.4;
            break;
          }
      }
      if (ro < 11) {
        no('small');
        continue;
      }
      const top = ro;
      let got = null,
        far = null;
      for (ro = top; ro >= max(11, top - 5) && !got; ro -= 0.5) {
        const rc = ro - 2,
          C = [];
        for (const c of j.C) {
          const a0 = atan2(c.z - n.z, c.x - n.x);
          let g = null;
          for (let k = 0; k < 30 && !g; k++)
            for (const q of [0, 0.7, -0.7, 1.4, -1.4]) {
              const a = a0 + (k % 2 ? 1 : -1) * ceil(k / 2) * 0.05,
                x = n.x + cos(a) * (rc + q),
                z = n.z + sin(a) * (rc + q);
              if (this.env.column(x, z) === 1) {
                g = [x, z, a];
                break;
              }
            }
          if (!g) break;
          C.push(g);
        }
        if (C.length < 4) continue;
        const T = 6.28319,
          gaps = () => {
            for (const c of C) c[2] = ((c[2] % T) + T) % T;
            C.sort((a, b) => a[2] - b[2]);
            return C.map((c, i) => [((C[i + 1]?.[2] ?? C[0][2] + T) - c[2]) * rc, i]).sort((a, b) => b[0] - a[0])[0];
          };
        let gap = gaps();
        for (let k = 0; k < 4 && gap[0] > SPAN; k++) {
          const a = C[gap[1]][2],
            w = gap[0] / rc,
            m = a + w / 2;
          let g = null;
          for (let i = 0; i * 0.03 < w / 2 - 3.5 / rc && !g; i++)
            for (const sd of [1, -1])
              for (const q of [0, 0.7, -0.7, 1.4, -1.4]) {
                const b = m + sd * i * 0.03,
                  x = n.x + cos(b) * (rc + q),
                  z = n.z + sin(b) * (rc + q);
                const ok = !g && this.env.column(x, z);
                if (ok) g = [x, z, b, ok === 2 ? 1 : 0];
              }
          if (!g) break;
          C.push(g);
          gap = gaps();
        }
        if (gap[0] > SPAN) {
          const V = this.around(n, rc);
          if (V) {
            C.length = 0;
            C.push(...V);
            gap = gaps();
          }
        }
        if (gap[0] <= SPAN) got = { ro, rc, C, gap: gap[0] };
        else if (gap[0] <= SPAN + 6 && (!far || gap[0] < far.gap)) far = { ro, rc, C, gap: gap[0] };
      }
      got ||= far; // up to 30 m for the round box girder where the crossing leaves no place for a fifth column
      if (!got) {
        no('columns');
        continue;
      }
      let clash = false;
      for (let a = 0; a < 6.283; a += 0.1)
        if (this.env.hitsDeck(n.x + cos(a) * got.rc, n.z + sin(a) * got.rc, n.y + 6.5, 2)) clash = true;
      if (clash) {
        no('overhead');
        continue;
      }
      const score = inT.length * 10 + got.ro - max(0, got.gap - SPAN) * 2;
      if (!best || score > best.score)
        best = { score, n, C: j.C, ro: got.ro, rc: got.rc, cols: got.C, X, gap: got.gap };
    }
    if (!best) return;
    this.ring = best;
    for (const e of best.X) this.used.delete(e);
    best.C.forEach((c) => {
      c.ring = best;
    });
    this.log.ring = r2(best.ro);
  }

  /** Columns below a round bridge where the corners alone leave too long a span: of all free places along the circle the fewest that keep every span, spread as evenly as they can. Null when there are none. */
  around(n, rc) {
    const V = [],
      T = 2 * Math.PI,
      K = ceil((T * rc) / 0.4);
    for (let i = 0; i < K; i++) {
      const a = (i / K) * T;
      for (const q of [0, 0.7, -0.7, 1.4, -1.4]) {
        const x = n.x + cos(a) * (rc + q),
          z = n.z + sin(a) * (rc + q),
          ok = this.env.column(x, z);
        if (ok) {
          V.push([x, z, a, ok === 2 ? 1 : 0]);
          break;
        }
      }
    }
    let best = null;
    for (const [i0, v] of V.entries()) {
      if (v[2] * rc > SPAN) break;
      for (const most of [SPAN, SPAN * 0.92, SPAN * 0.84]) {
        const o = [v];
        let i = i0,
          end = false;
        for (let g = 0; g < 14 && !end; g++) {
          let j = -1;
          for (let k = i + 1; k < V.length && (V[k][2] - V[i][2]) * rc <= most; k++) j = k;
          if ((v[2] + T - V[i][2]) * rc <= most) {
            end = true;
            break;
          }
          if (j < 0) break;
          o.push(V[j]);
          i = j;
        }
        if (!end || o.length < 4) continue;
        const w = o.map((c, k) => ((o[k + 1]?.[2] ?? v[2] + T) - c[2]) * rc),
          lo = min(...w),
          hi = max(...w);
        if (lo < 3.5) continue;
        const q = o.length * 10 + hi - lo * 0.5;
        if (!best || q < best.q) best = { q, o };
      }
    }
    return best?.o.map((c) => c.slice());
  }

  // ------------------------------------------------------------------ stairs
  /** The way down along line ln from vertex v: { ... } or null. */
  stairAt(v, q) {
    const { ln, s, dir } = q,
      c = ln.c,
      sw = c.sw[ln.i],
      y = this.y(v),
      W = ln.w,
      end = ln.cuts[q.i + dir];
    if (
      end &&
      this.V[end.v.id].E.some(
        (e) => this.used.has(e) && e.kind === 'along' && e.ln === ln && (e.a === v.id || e.b === v.id),
      )
    )
      return this.no(1);
    const wide = this.tree.tight && sw >= 2.45 && sw < 3.3 ? 1.2 : min(W - 0.1, sw - 0.35 - 1.5),
      slim = wide === 1.2;
    if (wide < 1.19) return this.no(2);
    const A = pt(ln.path, ln.S, s + dir * 2),
      B = pt(ln.path, ln.S, max(0, min(ln.L, s + dir * 19))),
      l = hypot(B[0] - A[0], B[1] - A[1]);
    if (l < 12) return this.no(3);
    const d = [(B[0] - A[0]) / l, (B[1] - A[1]) / l];
    let t0 = W / 2;
    if (v.ring) {
      const g = this.mouth(v, d, W);
      if (!g) return this.no(4);
      t0 = g.t;
    }
    const cd = pt(ln.path, ln.S, s),
      tl = leftOf(cd[2], cd[3]).map((k) => k * (ln.i ? -1 : 1)),
      N = leftOf(d[0], d[1]),
      g = dot(N, tl) > 0 ? 1 : -1,
      kerb = -(sw - FRONT - W / 2),
      esc = wide > 2.95 ? 1.3 : 0,
      ws = min(2.4, wide - esc),
      w = ws + esc,
      u0 = max(-W / 2, kerb + (slim ? 0.21 : 0.35));
    if (u0 + w > W / 2 + (slim ? 0.13 : 0.01)) return this.no(5);
    const uc = (u0 + w / 2) * g,
      C = (t, u = 0) => [v.x + d[0] * t + N[0] * (uc + u), v.z + d[1] * t + N[1] * (uc + u)];
    let run = 15,
      yb = 0,
      n = 0;
    for (let k = 0; k < 4; k++) {
      const f = C(t0 + run + 0.4);
      yb = this.env.ground(f[0], f[1]);
      n = max(8, ceil((y - yb) / RISER));
      run = n * GOING + (ceil(n / FLIGHT) - 1) * REST;
    }
    {
      const f = C(t0 + run);
      yb = this.env.ground(f[0], f[1]);
      for (const o of [-0.4, 0.4]) {
        const h = C(t0 + run + o);
        if (abs(this.env.ground(h[0], h[1]) - yb) > 0.1) return this.no(13);
      }
    }
    if (y - yb > 9.5 || y - yb < 3) return this.no(6);
    const far = s + dir * (t0 + run + 2.4);
    if (far < 3 || far > ln.L - 3) return this.no(7);
    for (const k of ln.cuts)
      if (k.v !== v && (k.s - s) * dir > 0 && (k.s - far) * dir < 1.5 && this.adj(k.v).length) return this.no(8);
    for (let t = t0; t <= t0 + run + 1.6; t += 1.1)
      for (const o of [-w / 2, 0, w / 2]) {
        const [x, z] = C(t, o);
        if (this.env.at(x, z).some((e) => e.d < e.e.w / 2 + 0.2 && (e.e !== c.parts[0].e || true))) return this.no(9);
        if (this.env.lotAt({ x, z, yaw: 0, w: 0.1, d: 0.1 }, 1.2) || this.env.water(x, z)) return this.no(10);
        if (
          t > t0 + run - 7 &&
          (this.env.landing(x, z, 0) || this.env.exits.some((e) => hypot(e[0] - x, e[1] - z) < 5))
        )
          return this.no(11);
        if (t > t0 + run - 11 && this.env.exits.some((e) => hypot(e[0] - x, e[1] - z) < 4.4)) return this.no(14);
        if (this.env.over.query(x, z, x, z, () => true) && this.env.hitsDeck(x, z, y - 3, 0.5)) return this.no(12);
      }
    let bonus = 0;
    for (const st of this.env.A.stations) {
      const D = hypot(st.x - v.x, st.z - v.z);
      if (st.lineKind === 'tram' && D < 55) bonus += 5;
      else if (D < 140) bonus += 3;
    }
    for (const e of this.env.exits)
      if (hypot(e[0] - v.x, e[1] - v.z) < 40) {
        bonus += 3;
        break;
      }
    return {
      v,
      q,
      d,
      N,
      uc,
      u: [uc - w / 2, uc + w / 2],
      w,
      ws,
      esc,
      g,
      run,
      n,
      y,
      yb,
      t0,
      C,
      ln,
      score: bonus + sw + (this.adj(v).length < 3 ? 4 : 0),
    };
  }
  no(k) {
    (this.why ||= {})[k] = (this.why[k] || 0) + 1;
    return null;
  }
  stairs() {
    this.st = [];
    const D = this.deg(),
      all = [];
    for (const i of D.keys()) {
      const v = this.V[i];
      if (this.end(v)) continue;
      for (const q of this.linesAt.get(i) || []) {
        const s = this.stairAt(v, q);
        if (s) all.push(s);
      }
    }
    if (this.root && !this.root.hall) for (const s of all) if (s.v === this.root) s.score += 12;
    all.sort((a, b) => b.score - a.score || a.v.id - b.v.id);
    const most = ceil(this.tree.got.length / 3) + 3,
      plan = new Set((this.tree.sites || []).map((s) => s.v.id + ':' + s.q.ln.id + ':' + s.q.dir));
    for (const s of all) if (plan.has(s.v.id + ':' + s.ln.id + ':' + s.q.dir)) s.score += 100;
    all.sort((a, b) => b.score - a.score || a.v.id - b.v.id);
    for (const s of all) {
      if (this.st.length >= most) break;
      if (this.st.some((o) => hypot(o.v.x - s.v.x, o.v.z - s.v.z) < 62)) continue;
      this.st.push(s);
    }
    this.keep = this.st.map((s) => s.v.id);
    // glass lift beside the stairs, on another free line of the same corner
    this.lift = [];
    const lifts = ceil(this.tree.got.length / 9) + 1,
      spots = [
        ...this.st,
        ...[...D.keys()]
          .map((i) => this.V[i])
          .filter((v) => !this.end(v) && !this.st.some((s) => s.v === v))
          .sort((a, b) => this.adj(b).length - this.adj(a).length || a.id - b.id)
          .map((v) => ({ v, y: this.y(v) })),
      ];
    for (const s of spots)
      for (const q of this.linesAt.get(s.v.id) || []) {
        if (this.lift.length >= lifts || this.lift.some((l) => hypot(l.v.x - s.v.x, l.v.z - s.v.z) < 90)) break;
        if ((q.ln === s.ln && q.dir === s.q.dir) || s.v.ring) continue;
        const nx = q.ln.cuts[q.i + q.dir];
        if (
          nx &&
          this.adj(s.v).some((e) => e.kind === 'along' && e.ln === q.ln && (e.a === nx.v.id || e.b === nx.v.id))
        )
          continue;
        const sw = q.ln.c.sw[q.ln.i];
        if (sw < 3.4) continue;
        const cd = pt(q.ln.path, q.ln.S, q.s),
          d = [cd[2] * q.dir, cd[3] * q.dir],
          tl = leftOf(cd[2], cd[3]).map((k) => k * (q.ln.i ? -1 : 1)),
          N = leftOf(...d),
          g = dot(N, tl) > 0 ? 1 : -1,
          W = q.ln.w,
          a = 0.95,
          u = max(-W / 2 + a, -(sw - FRONT - W / 2) + 0.35 + a) * g,
          x = s.v.x + d[0] * (W / 2 + a + 0.02) + N[0] * u,
          z = s.v.z + d[1] * (W / 2 + a + 0.02) + N[1] * u;
        if (abs(u) + a > W / 2 + 0.01 || !this.env.column(x, z, a, 0.3, 1.15)) continue;
        this.lift.push({ v: s.v, d, N, u: [u - a, u + a], x, z, a, y: s.y, yb: this.env.ground(x, z), w: 2 * a });
        break;
      }
  }

  // ------------------------------------------------------------------ joints
  /** Platform between the round bridge and a link in direction d from corner v: cut at distance t. */
  mouth(v, d, w) {
    const { n, ro } = this.ring,
      N = leftOf(...d),
      P = (t, u) => [v.x + d[0] * t + N[0] * u, v.z + d[1] * t + N[1] * u],
      out = (p) => hypot(p[0] - n.x, p[1] - n.z);
    let t = -8;
    while (t < 30 && (out(P(t, w / 2)) < ro + 0.2 || out(P(t, -w / 2)) < ro + 0.2)) t += 0.1;
    if (t >= 30 || t < -7.5) return null;
    const K = 64,
      V = Array.from({ length: K }, (_, i) => [
        n.x + cos((i / K) * 2 * Math.PI) * ro,
        n.z + sin((i / K) * 2 * Math.PI) * ro,
      ]),
      hit = (u) => {
        let b = null;
        const A = P(t, u);
        for (let i = 0; i < K; i++) {
          const p = V[i],
            q = V[(i + 1) % K],
            ex = q[0] - p[0],
            ez = q[1] - p[1],
            det = -d[0] * ez + d[1] * ex;
          if (abs(det) < 1e-9) continue;
          const wx = p[0] - A[0],
            wz = p[1] - A[1],
            k = (-wx * ez + wz * ex) / det,
            m = (d[0] * -wz + d[1] * wx) / -det;
          if (k > 1e-9 || m < 0 || m >= 1) continue;
          if (!b || k > b.k) b = { k, i, m, p: [A[0] + d[0] * k, A[1] + d[1] * k] };
        }
        return b;
      },
      a = hit(w / 2),
      b = hit(-w / 2);
    if (!a || !b) return null;
    const fa = a.i + a.m,
      fb = b.i + b.m,
      way = ((fa - fb + K * 1.5) % K) - K / 2,
      arc = [];
    if (way > 0) for (let i = floor(fb) + 1; i < fb + way - 1e-6; i++) arc.push(V[((i % K) + K) % K]);
    else for (let i = ceil(fb) - 1; i > fb + way + 1e-6; i--) arc.push(V[((i % K) + K) % K]);
    const lo = way > 0 ? fb : fa,
      hi = lo + abs(way);
    return {
      t,
      P,
      poly: [P(t, w / 2), P(t, -w / 2), b.p, ...arc, a.p],
      open: [(lo * 2 * Math.PI) / K, (hi * 2 * Math.PI) / K],
      K,
    };
  }
  joints() {
    const at = new Map(),
      put = (v, a) => {
        let l = at.get(v.id);
        if (!l) at.set(v.id, (l = []));
        l.push(a);
      };
    this.at = at;
    this.hubs = [];
    for (const e of this.used) {
      const n = e.path.length,
        A = e.path[0],
        B = e.path[1],
        C = e.path[n - 2],
        D = e.path[n - 1],
        u = (p, q) => {
          const l = hypot(q[0] - p[0], q[1] - p[1]) || 1;
          return [(q[0] - p[0]) / l, (q[1] - p[1]) / l];
        };
      e.end = [null, null];
      put(this.V[e.a], { e, k: 0, d: u(A, B), w: e.w });
      if (e.kind === 'door') e.end[1] = { type: 'door' };
      else put(this.V[e.b], { e, k: 1, d: u(D, C), w: e.w });
    }
    for (const s of this.st) put(this.V[s.v.id], { s, d: s.d, w: s.ln.w, u: s.u });
    for (const s of this.lift) put(s.v, { l: s, d: s.d, w: 4, u: s.u });
    for (const [id, L] of at) {
      const v = this.V[id],
        y = this.y(v);
      if (v.ring) {
        for (const a of L) {
          const m = this.mouth(v, a.d, a.w);
          if (!m) {
            this.fail = a.e;
            continue;
          }
          const T = 2 * Math.PI,
            near = (this.ring.open || []).find((o) => {
              const d = ((((m.open[0] + m.open[1] - o[0] - o[1]) / 2) % T) + T) % T,
                g = min(d, T - d);
              return g < (m.open[1] - m.open[0] + o[1] - o[0]) / 2 + 0.07;
            });
          if (near) {
            this.fail = a.e || near.e;
            if (!this.fail) {
              if (a.s) this.st = this.st.filter((s) => s !== a.s);
              else this.lift = this.lift.filter((l) => l !== a.l);
            }
            continue;
          }
          m.open.e = a.e;
          this.ring.open = (this.ring.open || []).concat([m.open]);
          const N = leftOf(...a.d),
            c = m.P(m.t, 0),
            h = {
              v,
              y,
              poly: m.poly,
              open: [
                [0, ...(a.u ? [max(0, a.w / 2 - a.u[1]), min(a.w, a.w / 2 - a.u[0])] : [0, a.w])],
                ...m.poly.map((_, i) => [i, 0, 99]).slice(2, -1),
              ],
              mouth: 1,
            };
          this.hubs.push(h);
          if (a.e) a.e.end[a.k] = { type: 'hub', c, vec: N, hub: h, t: m.t };
          else a.s.top = m.P(m.t, a.s.uc);
        }
        continue;
      }
      const links = L.filter((a) => a.e);
      let pair = null,
        bs = -0.985;
      for (const a of links)
        for (const b of links)
          if (a !== b && a.e !== b.e && abs(a.w - b.w) < 0.01 && a.e.kind !== 'door' && b.e.kind !== 'door') {
            const c = dot(a.d, b.d) + (a.e.kind === 'along' ? 0 : 0.002) + (b.e.kind === 'along' ? 0 : 0.002);
            if (c < bs - 1e-6) {
              bs = c;
              pair = [a, b];
            }
          }
      if (pair && L.length > 2) {
        const seg = (q) => {
            const p = q.e.path,
              n = p.length,
              A = q.k ? p[n - 1] : p[0],
              B = q.k ? p[n - 2] : p[1];
            return hypot(A[0] - B[0], A[1] - B[1]);
          },
          half = max(...L.filter((q) => !pair.includes(q)).map((q) => q.w)) / 2 + 0.3;
        if (dot(pair[0].d, pair[1].d) > -0.99995 || pair.some((q) => seg(q) < half)) pair = null;
      } // a side joint needs a straight edge, otherwise a platform
      if (pair) {
        const [a, b] = pair,
          hx = b.d[0] - a.d[0],
          hz = b.d[1] - a.d[1],
          l = hypot(hx, hz),
          h = [hx / l, hz / l],
          lh = leftOf(...h),
          W = a.w;
        a.e.end[a.k] = { type: 'thru' };
        b.e.end[b.k] = { type: 'thru' };
        v.side = [];
        for (const q of L)
          if (q !== a && q !== b) {
            const N = leftOf(...q.d),
              sd = dot(q.d, lh) > 0 ? 1 : -1,
              X = (u) => {
                const t = ((sd * W) / 2 - u * dot(N, lh)) / dot(q.d, lh);
                return [v.x + q.d[0] * t + N[0] * u, v.z + q.d[1] * t + N[1] * u, t * dot(q.d, h) + u * dot(N, h)];
              },
              [ua, ub] = q.u || [-q.w / 2, q.w / 2],
              p = X(ub),
              r = X(ua),
              c = [(p[0] + r[0]) / 2, (p[1] + r[1]) / 2],
              vec = [(p[0] - r[0]) / (ub - ua), (p[1] - r[1]) / (ub - ua)];
            v.side.push({ h, sd, s: [min(p[2], r[2]), max(p[2], r[2])] });
            if (q.e) q.e.end[q.k] = { type: 'side', c, vec, on: v };
            else if (q.s) {
              q.s.top = c;
              q.s.vec = vec;
            } else {
              q.l.top = c;
            }
          }
        continue;
      }
      // platform: ends of the links joined by the crossings of their edges
      const A = L.map((a) => ({ ...a, a: atan2(a.d[1], a.d[0]), t: 0.12 })).sort((p, q) => p.a - q.a),
        B = [];
      for (let i = 0; i < A.length; i++)
        for (let k = i + 1; k < A.length; k++) {
          const da = abs(A[i].a - A[k].a),
            near = min(da, 2 * Math.PI - da);
          if (near >= 0.8) continue;
          const c =
            A[i].e && A[k].e
              ? A[i].e.kind === 'cross' || (A[k].e.kind !== 'cross' && A[i].e.kind === 'door')
                ? A[i]
                : A[k]
              : A[i].e
                ? A[k]
                : A[i];
          c.skip = 1;
          if (c.e) this.fail = c.e;
          else if (c.s) this.st = this.st.filter((s) => s !== c.s);
          else this.lift = this.lift.filter((l) => l !== c.l);
        }
      const P = A.filter((a) => !a.skip),
        n = P.length;
      for (let i = 0; i < n; i++) {
        const a = P[i],
          b = P[(i + 1) % n];
        let th = b.a - a.a;
        if (th <= 1e-6) th += 2 * Math.PI;
        B[i] = null;
        if (n < 2 || abs(th - Math.PI) < 0.09) continue;
        const oa = a.w / 2,
          ob = b.w / 2,
          sn = sin(th),
          ta = (ob + oa * cos(th)) / sn,
          tb = (oa + ob * cos(th)) / sn;
        if (max(abs(ta), abs(tb)) > 3.5 && abs(th - Math.PI) < 0.5) {
          const k = 0.12 + max(oa, ob) * abs(sn);
          a.t = max(a.t, k);
          b.t = max(b.t, k);
          continue;
        }
        a.t = max(a.t, ta);
        b.t = max(b.t, tb);
        B[i] = [ta, th];
      }
      const poly = [],
        open = [];
      P.forEach((a, i) => {
        const N = leftOf(...a.d),
          S = (t, u) => [v.x + a.d[0] * t + N[0] * u, v.z + a.d[1] * t + N[1] * u];
        open.push([
          poly.length,
          ...(a.u ? [max(0, a.w / 2 - a.u[1]), min(a.w, a.w / 2 - a.u[0])] : [0, a.w]),
          a.s || a.l ? 1 : 0,
        ]);
        poly.push(S(a.t, a.w / 2), S(a.t, -a.w / 2));
        if (B[i]) {
          const [ta, th] = B[i];
          if (th > Math.PI ? ta > -8 : ta < a.t - 0.02 || true) {
            const q = S(ta, -a.w / 2);
            if (hypot(q[0] - poly[poly.length - 1][0], q[1] - poly[poly.length - 1][1]) > 0.03) poly.push(q);
          }
        }
        if (a.e) a.e.end[a.k] = { type: 'hub', c: S(a.t, 0), vec: N, t: a.t };
        else if (a.s) a.s.top = S(a.t, (a.u[0] + a.u[1]) / 2);
        else a.l.top = S(a.t, (a.u[0] + a.u[1]) / 2);
      });
      const h = {
        v,
        y,
        poly: poly.filter((p, i) => {
          const q = poly[(i + 1) % poly.length];
          return hypot(p[0] - q[0], p[1] - q[1]) > 0.02 || open.some((o) => o[0] === i);
        }),
        open,
        n,
      };
      if (h.poly.length === poly.length) this.hubs.push(h);
      else {
        const map = new Map();
        let k = 0;
        poly.forEach((p, i) => {
          if (h.poly.includes(p)) map.set(i, k++);
        });
        h.open = open.map((o) => [map.get(o[0]), ...o.slice(1)]);
        this.hubs.push(h);
      }
      for (const a of P)
        if (a.e) {
          a.e.end[a.k].hub = h;
          const p = a.e.path,
            n = p.length,
            l = a.k
              ? hypot(p[n - 1][0] - p[n - 2][0], p[n - 1][1] - p[n - 2][1])
              : hypot(p[1][0] - p[0][0], p[1][1] - p[0][1]);
          if (a.t > l + 0.2 || a.t > 9) this.fail = a.e;
        }
    }
    for (const e of this.used) if (e.end[0]?.t && e.end[1]?.t && e.end[0].t + e.end[1].t > e.len - 0.15) this.fail = e;
  }

  // ------------------------------------------------------------------ links of several edges in one line
  runs() {
    const done = new Set(),
      out = [];
    for (const e0 of [...this.used].sort((a, b) => a.id - b.id)) {
      if (done.has(e0)) continue;
      let list = [{ e: e0, rev: false }];
      done.add(e0);
      const next = (e, k) => {
        const v = this.V[k ? e.b : e.a],
          L = this.at.get(v.id) || [];
        for (const a of L) if (a.e && a.e !== e && a.e.end[a.k]?.type === 'thru' && !done.has(a.e)) return a;
        return null;
      };
      for (;;) {
        const q = list[list.length - 1],
          k = q.rev ? 0 : 1;
        if (q.e.end[k]?.type !== 'thru') break;
        const a = next(q.e, k);
        if (!a) break;
        done.add(a.e);
        list.push({ e: a.e, rev: a.k === 1 });
      }
      for (;;) {
        const q = list[0],
          k = q.rev ? 1 : 0;
        if (q.e.end[k]?.type !== 'thru') break;
        const a = next(q.e, k);
        if (!a) break;
        done.add(a.e);
        list.unshift({ e: a.e, rev: a.k === 0 });
      }
      const f = list[0],
        l = list[list.length - 1],
        A = f.e.end[f.rev ? 1 : 0],
        B = l.e.end[l.rev ? 0 : 1],
        P = [],
        marks = [],
        Y = [];
      let s = 0;
      const add = (x, z) => {
        const q = P[P.length - 1];
        if (q) {
          const d = hypot(q[0] - x, q[1] - z);
          if (d < 0.02) return;
          s += d;
        }
        P.push([x, z]);
      };
      // cut both ends at the joints
      list.forEach((q, i) => {
        let p = q.rev ? q.e.path.slice().reverse() : q.e.path.slice();
        const first = i === 0 && A?.c,
          last = i === list.length - 1 && B?.c,
          L0 = q.e.len;
        let o = 0;
        if (first) {
          const S = cum(p),
            h = [p[1][0] - p[0][0], p[1][1] - p[0][1]],
            lh = hypot(...h),
            t = ((A.c[0] - p[0][0]) * h[0] + (A.c[1] - p[0][1]) * h[1]) / lh;
          o = t;
          while (p.length > 2 && cum(p)[1] <= t + 0.3) {
            p.splice(1, 1);
          }
          p[0] = A.c;
          void S;
        }
        if (last) {
          const n = p.length,
            a = p[n - 1],
            b = p[n - 2],
            lh = hypot(b[0] - a[0], b[1] - a[1]),
            t = ((B.c[0] - a[0]) * (b[0] - a[0]) + (B.c[1] - a[1]) * (b[1] - a[1])) / lh;
          while (p.length > 2) {
            const m = p.length;
            if (hypot(p[m - 2][0] - a[0], p[m - 2][1] - a[1]) <= t + 0.3) p.splice(m - 2, 1);
            else break;
          }
          p[p.length - 1] = B.c;
        }
        const s0 = s;
        for (const c of p) add(...c);
        q.s0 = s0;
        q.s1 = s;
        const zn = q.e.kind === 'door' ? (q.e.how ? { door: 1 } : null) : q.e.zone,
          ya = q.rev ? q.e.yb : q.e.ya,
          yb = q.rev ? q.e.ya : q.e.yb;
        if (zn?.door) {
          const len = s - s0,
            dy = abs(ya - yb),
            how = q.e.how,
            run = how === 'step' ? stairRun(dy) : rampRun(dy);
          Y.push(
            [s0, ya],
            ...(how !== 'slope'
              ? [
                  [s - 0.5 - run, ya, how],
                  [s - 0.5, yb],
                ]
              : []),
            [s, yb],
          );
          void len;
        } else if (zn) {
          const a = q.rev ? L0 - zn.s1 : zn.s0,
            b = q.rev ? L0 - zn.s0 : zn.s1;
          Y.push([s0, ya], [s0 + a - o, ya, zn.kind], [s0 + b - o, yb], [s, yb]);
        } else Y.push([s0, ya], [s, yb]);
        if (i < list.length - 1) marks.push([s, this.V[q.rev ? q.e.a : q.e.b]]);
      });
      const run = {
        list,
        P,
        S: cum(P),
        Y: Y.filter((y, i) => !i || y[0] > Y[i - 1][0] + 1e-6 || y[2]),
        A,
        B,
        w: f.e.w,
        open: [[], []],
        kind: (list.find((q) => q.e.kind === 'along') || f).e.kind,
        marks,
        cols: [],
        e: (list.find((q) => q.e.kind === 'along') || f).e,
      };
      run.L = run.S[run.S.length - 1];
      for (const [m, v] of marks)
        for (const o of v.side || []) {
          const h = pt(run.P, run.S, max(0, m - 0.05)),
            same = h[2] * o.h[0] + h[3] * o.h[1] > 0;
          run.open[o.sd > 0 === same ? 0 : 1].push(same ? [m + o.s[0], m + o.s[1]] : [m - o.s[1], m - o.s[0]]);
        }
      for (const L of run.open) L.sort((a, b) => a[0] - b[0]);
      out.push(run);
    }
    this.R = out;
  }
  yAt(r, s) {
    const Y = r.Y;
    let i = 1;
    while (i < Y.length - 1 && Y[i][0] < s) i++;
    const a = Y[i - 1],
      b = Y[i],
      t = b[0] - a[0] < 1e-6 ? 1 : max(0, min(1, (s - a[0]) / (b[0] - a[0])));
    return a[1] + (b[1] - a[1]) * t;
  }

  /** Links that would run through a platform or another link that they do not belong to. */
  clash() {
    const P = [];
    for (const h of this.hubs) P.push({ h, y: h.y, p: hull(h.poly), v: h.v });
    for (const r of this.R)
      for (let i = 1; i < r.P.length; i++) {
        const a = r.P[i - 1],
          b = r.P[i];
        if (hypot(a[0] - b[0], a[1] - b[1]) < 0.3) continue;
        const q = Env.rect(a, b, r.w - 0.1);
        P.push({
          r,
          y: this.yAt(r, (r.S[i] + r.S[i - 1]) / 2),
          p: lotCorners(q.x, q.z, q.yaw, q.w, q.d),
          s: [r.S[i - 1], r.S[i]],
        });
      }
    if (this.ring)
      for (let a = 0; a < 6.28; a += 0.2) {
        const R = this.ring;
        P.push({
          ring: 1,
          y: this.y(R.at || R.C[0]),
          p: lotCorners(R.n.x + cos(a) * R.rc, R.n.z + sin(a) * R.rc, -a, 3.8, 0.2 * R.rc),
        });
      }
    const G = new SpatialGrid(30),
      bad = new Set();
    P.forEach((q, i) => {
      const X = q.p.map((c) => c[0]),
        Z = q.p.map((c) => c[1]),
        b = [min(...X), min(...Z), max(...X), max(...Z)];
      G.query(...b, (o) => {
        if (
          abs(o.y - q.y) > 3.4 ||
          (o.h && q.h) ||
          (o.ring && q.ring) ||
          (o.h?.mouth && q.ring) ||
          (q.h?.mouth && o.ring)
        )
          return;
        const lim = o.h || q.h || o.ring || q.ring ? 2.5 : 1.2;
        if ((o.r && o.r === q.r) || convexOverlap(o.p, q.p) < lim) return;
        const t = q.r ? q : o.r ? o : null;
        if (!t) return;
        let e = t.r.list.filter((l) => l.e.kind !== 'door' && l.s0 < t.s[1] && l.s1 > t.s[0]).map((l) => l.e);
        if (!e.length) e = t.r.list.map((l) => l.e);
        bad.add(e.sort((a, b) => b.id - a.id)[0]);
      });
      G.insert(q, ...b);
      void i;
    });
    return [...bad];
  }

  // ------------------------------------------------------------------ columns
  columns() {
    const { env } = this,
      foot = this.st
        .map((s) => {
          const a = s.C(s.t0),
            b = s.C(s.t0 + s.run + 1.6);
          return Env.rect(a, b, s.w + 0.3);
        })
        .concat(this.lift.map((l) => ({ x: l.x, z: l.z, yaw: atan2(l.d[0], l.d[1]), w: l.w + 0.3, d: l.w + 0.3 }))),
      clash = (x, z) =>
        foot.some((f) => {
          const c = cos(f.yaw),
            k = sin(f.yaw),
            X = x - f.x,
            Z = z - f.z;
          return abs(X * c - Z * k) < f.w / 2 + COL && abs(X * k + Z * c) < f.d / 2 + COL;
        }),
      taken = [],
      ok = (x, z, front = 0.8) =>
        !clash(x, z) && !taken.some((t) => hypot(t[0] - x, t[1] - z) < 1.6) && env.column(x, z, COL, 0.5, front),
      near = (c) => {
        let b = 9;
        for (const t of taken) b = min(b, hypot(t[0] - c[0], t[1] - c[1]));
        return -b;
      };
    for (const h of this.hubs) {
      h.cols = [];
      const c = [h.v.x, h.v.z];
      let b = null,
        bd = 1e9;
      const X = h.poly.map((p) => p[0]),
        Z = h.poly.map((p) => p[1]);
      for (let x = min(...X) + 0.35; x < max(...X); x += 0.4)
        for (let z = min(...Z) + 0.35; z < max(...Z); z += 0.4) {
          if (
            ![
              [0.42, 0],
              [-0.42, 0],
              [0, 0.42],
              [0, -0.42],
            ].every((o) => inPoly(h.poly, x + o[0], z + o[1]))
          )
            continue;
          const d = hypot(x - c[0], z - c[1]);
          if (d < bd && ok(x, z) === 1) {
            bd = d;
            b = [x, z];
          }
        }
      if (b) {
        h.cols.push([...b, env.ground(...b)]);
        taken.push(b);
      }
    }
    const place = (r, s) => {
        const [x, z, dx, dz] = pt(r.P, r.S, s),
          ln = r.list.find((q) => s <= q.s1)?.e.ln,
          m = r.w / 2 + (ln ? 0.75 : -0.44),
          front = ln ? this.net.tight(ln) : 0.8,
          k = r.w / 2 - 0.45,
          o = [0, 0.4, -0.4, 0.8, -0.8, 1.2, -1.2, k, -k];
        for (const d of ln ? [...this.net.strip(ln, dx, dz), ...o] : o) {
          if (abs(d) > m) continue;
          const X = x + dz * d,
            Z = z - dx * d,
            k = ok(X, Z, front);
          if (k) return { s, d, x: X, z: Z, med: k === 2 };
        }
        return null;
      },
      put = (r, c) => {
        r.cols.push(c);
        taken.push([c.x, c.z]);
        if (c.twin) taken.push([c.twin.x, c.twin.z]);
      };
    const order = this.R.slice().sort(
      (a, b) => (b.kind === 'along') - (a.kind === 'along') || b.marks.length - a.marks.length || b.L - a.L,
    );
    for (const r of order) {
      const base = (E, c) => {
          if (!E) return -8;
          if (E.type === 'door') return 0;
          if (E.type === 'hub')
            return E.hub?.cols?.length
              ? -hypot(E.hub.cols[0][0] - c[0], E.hub.cols[0][1] - c[1])
              : E.hub?.mouth
                ? -4
                : near(c);
          return near(c);
        },
        a = base(r.A, r.P[0]),
        b = r.L - base(r.B, r.P[r.P.length - 1]);
      for (const e of r.list)
        if (e.e.med) {
          const [x, z] = e.e.med;
          let bs = null;
          for (let s = 0; s <= r.L; s += 0.3) {
            const q = pt(r.P, r.S, s),
              D = hypot(q[0] - x, q[1] - z);
            if (!bs || D < bs[0]) bs = [D, s];
          }
          const q = pt(r.P, r.S, bs[1]);
          if (env.column(q[0], q[1], COL) === 2) put(r, { s: bs[1], d: 0, x: q[0], z: q[1], med: true });
        }
      if (r.L > 12)
        for (const [m, v] of r.marks)
          if (v.side?.length) {
            let c = null;
            for (let k = 0; k <= 5 && !c; k += 0.5)
              for (const s of [m + k, m - k])
                if (s > 1 && s < r.L - 1 && !r.cols.some((o) => abs(o.s - s) < 7) && (c = place(r, s))) break;
            if (c) put(r, c);
          }
      const fill = (p, q, deep = 0) => {
        if (q - p <= 21 || deep > 12) {
          if (q - p > SPAN) this.log.long.push([r2(q - p), r, p, q]);
          return;
        }
        const n = ceil((q - p) / 19),
          t = p + (q - p) / n;
        let c = null;
        const lo = max(0.8, p + 3),
          hi = min(r.L - 0.8, q - 3);
        for (let k = 0; k < 22 && !c; k += 0.5)
          for (const s of [t - k, t + k]) if (s >= lo && s <= hi && (c = place(r, s))) break;
        if (!c) {
          if (q - p > SPAN) this.log.long.push([r2(q - p), r, p, q]);
          return;
        }
        put(r, c);
        fill(p, c.s, deep + 1);
        fill(c.s, q, deep + 1);
      };
      r.cols.sort((x, y) => x.s - y.s);
      const F = [a, ...r.cols.map((c) => c.s), b];
      for (let i = 1; i < F.length; i++) fill(F[i - 1], F[i]);
      r.cols.sort((x, y) => x.s - y.s);
      r.gap = max(...[a, ...r.cols.map((c) => c.s), b].map((s, i, A) => (i ? s - A[i - 1] : 0)));
    }
  }

  /** Columns of a closed bridge from a along n: [] for a short one, null where the ground has no room for them. */
  tubeCols(a, n, len) {
    const { env } = this,
      cols = [];
    if (len <= SPAN) return cols;
    const m = ceil(len / 22),
      at = m === 2 ? [0.32, 0.68] : Array.from({ length: m - 1 }, (_, i) => (i + 1) / m);
    for (const f of m === 2 ? (len < 40 ? [0.5, 0.32, 0.68] : at) : at) {
      if (len < 40 && cols.length && m === 2 && max(cols[0].s, len - cols[0].s) <= SPAN) break;
      for (let k2 = 0; k2 < 7; k2 += 0.5) {
        let c = null;
        for (const t of [len * f - k2, len * f + k2])
          for (const d of [0, 0.6, -0.6, 1, -1]) {
            const x = a[0] + n[0] * t + n[1] * d,
              z = a[1] + n[1] * t - n[0] * d;
            if (
              !c &&
              !cols.some((q) => abs(q.s - t) < 4) &&
              env.column(x, z) === 1 &&
              !this.hubs.some((h) => inPoly(h.poly, x, z)) &&
              !this.R.some((r) => r.P.some((p, i) => i && segNear(r.P[i - 1], p, x, z) < r.w / 2 + 0.6))
            )
              c = { s: t, d, x, z };
          }
        if (c) {
          cols.push(c);
          break;
        }
      }
    }
    cols.sort((p, q) => p.s - q.s);
    const F = [0, ...cols.map((c) => c.s), len];
    return F.some((f, i) => i && f - F[i - 1] > SPAN) ? null : cols;
  }
  /** Closed bridges from station halls into buildings of this network (Net.hallWays), at a height where they pass over or under the own decks. */
  hallTubes(out) {
    const { net } = this,
      inn = new Set(this.tree.got.filter((v) => v.lot && this.adj(v).length).map((v) => v.lot.id)),
      done = (net.hallsDone ||= new Set());
    for (const v of this.tree.got) if (v.hall && this.adj(v).length) done.add(v.hall.name);
    for (const w of [...net.ways].sort((p, q) => inn.has(q.lot.id) - inn.has(p.lot.id))) {
      if (out.length > 2) break;
      if (done.has(w.hall.name) || out.some((t) => t.b.id === w.lot.id)) continue;
      const n = [w.d.nx, w.d.nz],
        a = [w.d.x, w.d.z];
      for (const [Y, l] of w.ys) {
        const len = l + 1.5 * w.tan,
          meets = (x, z, r, y0, y1) => {
            const t = max(0, min(len, (x - a[0]) * n[0] + (z - a[1]) * n[1]));
            return hypot(x - a[0] - n[0] * t, z - a[1] - n[1] * t) < r + 1.7 && Y - DECK - 0.4 < y1 && Y + 3.4 > y0;
          };
        let clash = false;
        for (const r of this.R) {
          const y0 = min(...r.Y.map((q) => q[1])) - DECK,
            y1 = max(...r.Y.map((q) => q[1])) + ROOM;
          for (let s = 0; s <= r.L && !clash; s += 1) {
            const p = pt(r.P, r.S, s);
            if (meets(p[0], p[1], r.w / 2, y0, y1)) clash = true;
          }
          if (clash) break;
        }
        if (!clash)
          clash =
            this.hubs.some(
              (h) =>
                h.poly.some((p) => meets(p[0], p[1], 0.6, h.y - DECK, h.y + ROOM + 0.3)) ||
                meets(h.v.x, h.v.z, 1, h.y - DECK, h.y + ROOM + 0.3),
            ) ||
            this.lift.some((q) => meets(q.x, q.z, q.w / 2 + 0.3, q.yb, q.y + ROOM + 0.5)) ||
            this.st.some((s) => {
              for (let t = s.t0; t <= s.t0 + s.run; t += 1) {
                const p = s.C(t);
                if (meets(p[0], p[1], s.w / 2, s.yb, s.y + ROOM)) return true;
              }
              return false;
            });
        if (!clash && this.ring) {
          const R = this.ring,
            y = this.y(R.at || R.C[0]);
          for (let k = 0; k < 40 && !clash; k++)
            clash = meets(R.n.x + cos(k * 0.157) * R.rc, R.n.z + sin(k * 0.157) * R.rc, 2, y - DECK, y + ROOM);
        }
        if (clash) continue;
        const cols = this.tubeCols(a, n, len);
        if (!cols) continue;
        out.push({
          a: { id: w.hall.id, x: w.hall.x, z: w.hall.z, hall: w.hall.name },
          b: w.lot,
          A: a,
          B: [a[0] + n[0] * len, a[1] + n[1] * len],
          y: Y,
          len,
          cols,
          n,
          sa: 'f',
          sb: w.s,
          ua: 0,
          ub: w.u,
          cov: w.d.cov || 0,
        });
        done.add(w.hall.name);
        break;
      }
    }
  }

  // ------------------------------------------------------------------ closed bridges between towers, one floor above the decks
  tubes(most) {
    const { env, net } = this,
      fac = net.fac,
      inn = new Set(this.tree.got.filter((v) => v.lot && this.adj(v).length).map((v) => v.lot.id)),
      out = [];
    this.tube = out;
    this.hallTubes(out);
    most += out.length;
    const tall = (l) =>
      l.h > 27 &&
      !l.use &&
      ['cbd_offices', 'cbd_towers', 'commercial', 'hotels', 'tech', 'civic', 'waterfront'].includes(
        fac.reg.byId.get(l.arch)?.family,
      );
    for (const v of this.tree.got) {
      if (out.length >= most) break;
      const l = v.lot;
      if (!l || !inn.has(l.id) || !tall(l) || out.some((t) => t.a.id === l.id || t.b.id === l.id)) continue;
      const e = this.adj(v)[0];
      if (!e) continue;
      const Y = this.y(this.V[e.a]) + 5.2;
      for (const s of ['f', 'l', 'r']) {
        if (out.some((t) => t.a.id === l.id)) break;
        const n = outward(l, s),
          half = sideLen(l, s) / 2 - 2;
        for (let k = 0; k * 1.5 < 2 * half; k++) {
          const u = (k % 2 ? -1 : 1) * ceil(k / 2) * 1.5;
          if (abs(u) > half) continue;
          const o = fac.door(l, s, u, Y - l.y, 1.5, 7);
          if (o === null) continue;
          const a = onSide(l, s, u, o);
          let hit = null;
          for (let t = 9; t < 42 && !hit; t += 1)
            hit = env.lotAt({ x: a[0] + n[0] * t, z: a[1] + n[1] * t, yaw: 0, w: 0.2, d: 0.2 }, 0, [l.id]);
          if (!hit || hit.pad || !tall(hit)) continue;
          let best = null;
          for (const q of ['f', 'l', 'r', 'b']) {
            const m = outward(hit, q);
            if (dot(m, n) > -0.998) continue;
            const c = onSide(hit, q, 0, 0),
              e2 = onSide(hit, q, 1, 0),
              w = (a[0] - c[0]) * (e2[0] - c[0]) + (a[1] - c[1]) * (e2[1] - c[1]),
              p = fac.door(hit, q, w, Y - hit.y, 1.5, 7);
            if (p !== null) best = { q, w, p, at: onSide(hit, q, w, p) };
          }
          if (!best) continue;
          const len = (best.at[0] - a[0]) * n[0] + (best.at[1] - a[1]) * n[1],
            b = [a[0] + n[0] * len, a[1] + n[1] * len];
          if (len < 9 || len > 44 || hypot(b[0] - best.at[0], b[1] - best.at[1]) > 0.2) continue;
          const r = Env.rect(a, b, 3.4);
          if (env.lotAt(r, 0.5, [l.id, hit.id])) continue;
          let clash = false,
            road = false;
          for (let t = 1; t < len; t += 2) {
            const x = a[0] + n[0] * t,
              z = a[1] + n[1] * t;
            if (env.hitsDeck(x, z, Y, 1.8)) clash = true;
            if (env.need(x, z) > Y) clash = true;
            if (env.at(x, z).some((g) => g.d < g.e.w / 2)) road = true;
          }
          if (clash || !road) continue;
          const cols = this.tubeCols(a, n, len);
          if (!cols) continue;
          out.push({ a: l, b: hit, A: a, B: b, y: Y, len, cols, n, sa: s, sb: best.q, ua: u, ub: best.w });
          inn.add(hit.id);
          break;
        }
      }
    }
  }
}
const hull = (p) => {
  const P = p.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]),
    c = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]),
    h = (L) => {
      const r = [];
      for (const q of L) {
        while (r.length > 1 && c(r[r.length - 2], r[r.length - 1], q) <= 0) r.pop();
        r.push(q);
      }
      r.pop();
      return r;
    };
  return [...h(P), ...h(P.reverse())];
};
const segNear = (a, b, x, z) => {
  const dx = b[0] - a[0],
    dz = b[1] - a[1],
    t = max(0, min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1)));
  return hypot(x - a[0] - dx * t, z - a[1] - dz * t);
};
export { r2, r3, SPAN, DECK, ROOM, hashN, Rng, part, R };
