// Tools for planning tour shots from the data of the city: smooth camera paths with clearance, chains of roads, bridges in the way.
import { worldOf } from './walk.world.js';
import { Track, smooth, blur, envelope, aim, nearTurn } from './controls.path.js';
import { ROADS as R } from '../../core/constants.js';
import { RailPath } from '../../core/railops.js';
const { min, max, abs, hypot, floor, sqrt, sin, cos, PI } = Math,
  HZ = 10,
  CELL = 100,
  key = (i, j) => (i + 512) * 1024 + j + 512;
export const lerp = (a, b, t) => a + (b - a) * t;
export const cbd = (k) => {
  const a = ['global_center', 'seiran_building', 'mizuho_spiral'].map((i) => k.L[i]).filter(Boolean);
  return a.length
    ? { x: a.reduce((s, l) => s + l.x, 0) / a.length, z: a.reduce((s, l) => s + l.z, 0) / a.length, y: a[0].y }
    : { x: -1500, z: 5200, y: 5 };
};

export class Kit {
  constructor(app) {
    this.app = app;
    this.W = worldOf(app);
    this.t0 = 0;
    this.lead = 1;
  } // lead: seconds until the shot that is being planned begins
  async load() {
    const j = (n) =>
        this.app.json(n).catch((e) => {
          console.warn('[tour]', n, e.message);
          return null;
        }),
      [majors, rail, rivers, marks, districts] = await Promise.all(
        ['majors.json', 'rail.json', 'rivers.json', 'landmarks.json', 'districts.json'].map(j),
      );
    await this.W.far.load();
    this.majors = (Array.isArray(majors) ? majors : []).filter((e) => e?.p?.length > 1);
    this.rivers = rivers?.rivers || [];
    this.works = rivers?.structures || [];
    this.L = Object.fromEntries((Array.isArray(marks) ? marks : []).map((l) => [l.id, l]));
    this.D = Object.fromEntries((Array.isArray(districts) ? districts : []).map((d) => [d.id, d]));
    this.lines = [];
    for (const l of (Array.isArray(rail) ? rail : rail?.lines) || [])
      try {
        this.lines.push({ ...l, path: new RailPath(l) });
      } catch {
        /* a line without geometry */
      }
    this.grid = new Map();
    this.have = new Set(this.majors.map((e) => e.id));
    const put = (this.put = (a, b, w, dep, over, e, s0, L) => {
      const g = { a, b, w, dep, over, e, s0, L };
      for (let i = floor((min(a[0], b[0]) - w) / CELL); i <= floor((max(a[0], b[0]) + w) / CELL); i++)
        for (let q = floor((min(a[2], b[2]) - w) / CELL); q <= floor((max(a[2], b[2]) + w) / CELL); q++) {
          const k = key(i, q),
            A = this.grid.get(k);
          if (A) A.push(g);
          else this.grid.set(k, [g]);
        }
    });
    for (const e of this.majors) this.deck(e);
    for (const l of this.lines) {
      const P = l.path;
      for (let i = 1; i < P.n; i++)
        if (P.st[i - 1] === 'V' || P.st[i - 1] === 'B')
          put(P.P[i - 1], P.P[i], (l.tracks || 2) * 2 + 2, 2.6, l.kind === 'monorail' ? 5 : 9);
    }
    return this;
  }
  /** Puts a bridge or viaduct of the road network into the grid. dep: from the road surface to the underside in the middle of a span. */
  deck(e) {
    if (e?.st !== 'V' && e?.st !== 'B') return;
    const dep =
        e.st === 'V' || e.cls <= R.RAMP
          ? 2.6
          : { cable: 2.2, arch: 1.5, truss: 1.4, canal: 1.9, stone: 1.8, wood: 1.2 }[e.br] || 1.7,
      w = e.w / 2 + max(e.swL || 0, e.swR || 0) + 1,
      over = e.br && !/girder|suspension|canal|stone|wood/.test(e.br) ? 16 : 6.5;
    let L = 0,
      s = 0;
    for (let i = 1; i < e.p.length; i++) L += hypot(e.p[i][0] - e.p[i - 1][0], e.p[i][2] - e.p[i - 1][2]);
    for (let i = 1; i < e.p.length; i++) {
      this.put(e.p[i - 1], e.p[i], w, dep, over, e, s, L);
      s += hypot(e.p[i][0] - e.p[i - 1][0], e.p[i][2] - e.p[i - 1][2]);
    }
  }
  /** Adds the small bridges and footways near a line, which only the tile files know. */
  async near(line, r = 80) {
    const step = max(1, floor(line.length / 24));
    for (let i = 0; i < line.length; i += step) await this.W.need(line[i][0], line[i][2], r);
    for (const t of this.W.t.values())
      for (const e of t.edges || [])
        if (e?.p?.length > 1 && !this.have.has(e.id)) {
          this.have.add(e.id);
          this.deck(e);
        }
    this.ways();
    await this.breath();
  }
  /** Elevated walkways of the tiles read so far ({ p: [[x, y, z]...], w }) become decks as well. */
  ways() {
    for (const t of this.W.t.values())
      for (const [n, w] of (t.ways || []).entries()) {
        const id = `${t.tx}_${t.tz}_${n}`;
        if (!(w?.p?.length > 1) || this.have.has(id)) continue;
        this.have.add(id);
        for (let i = 1; i < w.p.length; i++)
          if (w.p[i].length > 2)
            this.put(w.p[i - 1], w.p[i], (w.w > 0 ? w.w : 5) / 2 + 0.6, 1.3, 4.2, { way: 1, id }, 0, 0);
      }
  }
  /** Middle of the span of a road bridge closest to a crossing at (x, z), between the piers (see structures-bridge.js). null for viaducts and railways. */
  span(g, x, z) {
    const e = g.e;
    if (!e || e.st !== 'B') return null;
    const ux = g.b[0] - g.a[0],
      uz = g.b[2] - g.a[2],
      l = hypot(ux, uz) || 1,
      s0 = g.s0 + ((x - g.a[0]) * ux + (z - g.a[2]) * uz) / l,
      L = g.L,
      n = e.br === 'arch' ? L / 92 : e.br === 'truss' ? L / 75 : e.br === 'canal' ? (L > 46 ? L / 30 : 1) : L / 42,
      N = max(1, Math.round(n)),
      S = e.br === 'cable' ? [L > 230 ? 0.5 : 0.62] : Array.from({ length: N }, (_, i) => (i + 0.5) / N);
    let s = S[0] * L;
    for (const u of S) if (abs(u * L - s0) < abs(s - s0)) s = u * L;
    let t = 0;
    for (let i = 1; i < e.p.length; i++) {
      const a = e.p[i - 1],
        b = e.p[i],
        q = hypot(b[0] - a[0], b[2] - a[2]);
      if (s <= t + q || i === e.p.length - 1) {
        const f = (s - t) / (q || 1);
        return [a[0] + (b[0] - a[0]) * f, a[2] + (b[2] - a[2]) * f];
      }
      t += q;
    }
    return null;
  }
  /** Lets the picture go on when planning takes long. */
  async breath(ms = 4) {
    if (performance.now() - this.t0 > ms) {
      await new Promise((r) => setTimeout(r));
      this.t0 = performance.now();
    }
  }
  /** Decks over or under a point: cb(underside, top of everything on it, deck height, record). */
  decks(x, z, r, cb) {
    for (const g of this.grid.get(key(floor(x / CELL), floor(z / CELL))) || []) {
      const ux = g.b[0] - g.a[0],
        uz = g.b[2] - g.a[2],
        l = ux * ux + uz * uz || 1,
        t = max(0, min(1, ((x - g.a[0]) * ux + (z - g.a[2]) * uz) / l)),
        d = hypot(x - g.a[0] - ux * t, z - g.a[2] - uz * t);
      if (d < g.w + r) {
        const y = g.a[1] + (g.b[1] - g.a[1]) * t;
        cb(y - g.dep, y + g.over, y, g);
      }
    }
  }
  /** Curve through control points [x, y, z] (centripetal Catmull-Rom), one point every `step` metres. */
  curve(c, step = 4) {
    const o = [];
    for (let i = 0; i < c.length - 1; i++) {
      const p1 = c[i],
        p2 = c[i + 1],
        p0 = c[i - 1] || p1.map((v, k) => 2 * v - p2[k]),
        p3 = c[i + 2] || p2.map((v, k) => 2 * v - p1[k]),
        d = (a, b) => max(1e-3, sqrt(hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]))),
        t1 = d(p0, p1),
        t2 = t1 + d(p1, p2),
        t3 = t2 + d(p2, p3),
        n = max(1, Math.ceil(hypot(p2[0] - p1[0], p2[1] - p1[1], p2[2] - p1[2]) / step));
      for (let q = 0; q < n; q++) {
        const t = t1 + ((t2 - t1) * q) / n,
          m = (a, b, ta, tb, k) => a[k] + ((b[k] - a[k]) * (t - ta)) / (tb - ta);
        o.push(
          [0, 1, 2].map((k) => {
            const a1 = m(p0, p1, 0, t1, k),
              a2 = m(p1, p2, t1, t2, k),
              a3 = m(p2, p3, t2, t3, k),
              b1 = a1 + ((a2 - a1) * t) / t2,
              b2 = a2 + ((a3 - a2) * (t - t1)) / (t3 - t1);
            return b1 + ((b2 - b1) * (t - t1)) / (t2 - t1);
          }),
        );
      }
    }
    o.push(c[c.length - 1].slice());
    return o;
  }
  /** Circular path around a centre. Bearings in degrees (0 = north, 90 = east). */
  around(x, z, r0, r1, a0, a1, y0, y1, n = 40) {
    return Array.from({ length: n + 1 }, (_, i) => {
      const t = i / n,
        a = (lerp(a0, a1, t) * PI) / 180,
        r = lerp(r0, r1, t);
      return [x + sin(a) * r, lerp(y0, y1, smooth(t)), z - cos(a) * r];
    });
  }
  /** Puts a path height above ground or water into y. */
  above(line, h) {
    return line.map((p, i) => [
      p[0],
      this.W.floor(p[0], p[2]) + (typeof h === 'function' ? h(i / (line.length - 1)) : h),
      p[2],
    ]);
  }

  /** Camera track along a dense line [[x, y, z]...].
   *  T seconds; ease [start, end] speed at the ends as a share of the full speed; look(u, x, y, z, dx, dz) -> point looked at; fov number or [a, b];
   *  soft smoothing of the path in seconds, turn smoothing of the view; keep: { m, r, g } metres above roofs, around, above ground (m = null ignores roofs),
   *  marks: false ignores landmarks; decks: 'over' | 'under' | null = how bridges and viaducts are passed. */
  bake(
    line,
    {
      T = 16,
      ease = [0.55, 0.55],
      look,
      fov = 50,
      soft = 0.5,
      turn = 0.9,
      keep = { m: 25, r: 14, g: 6 },
      marks = true,
      decks = 'over',
      wide = 2.6,
    },
  ) {
    const n = Math.round(T * HZ) + 1,
      S = [0];
    for (let i = 1; i < line.length; i++)
      S.push(S[i - 1] + hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1], line[i][2] - line[i - 1][2]));
    const len = S[S.length - 1],
      sp = (t) => lerp(ease[0], 1, smooth(t / 0.24)) * lerp(ease[1], 1, smooth((1 - t) / 0.24)),
      A = [0];
    for (let i = 1; i < n; i++) A.push(A[i - 1] + (sp((i - 1) / (n - 1)) + sp(i / (n - 1))) / 2);
    let X = new Float64Array(n),
      Y = new Float64Array(n),
      Z = new Float64Array(n),
      k = 1;
    for (let i = 0; i < n; i++) {
      const s = (A[i] / A[n - 1]) * len;
      while (k < line.length - 1 && S[k] < s) k++;
      const t = S[k] > S[k - 1] ? (s - S[k - 1]) / (S[k] - S[k - 1]) : 0,
        a = line[k - 1],
        b = line[k];
      X[i] = lerp(a[0], b[0], t);
      Y[i] = lerp(a[1], b[1], t);
      Z[i] = lerp(a[2], b[2], t);
    }
    X = blur(X, soft * HZ);
    Z = blur(Z, soft * HZ);
    Y = blur(Y, soft * HZ * 1.6);
    const W = this.W,
      r = Math.round(wide * HZ),
      d = new Float64Array(n);
    if (decks === 'under') {
      for (let i = 0; i < n; i++) {
        d[i] = 0;
        const lo = W.floor(X[i], Z[i]) + (keep.g ?? 2);
        this.decks(X[i], Z[i], 5, (a, b) => {
          if (Y[i] > a - 1.4 && Y[i] < b + 1.5 && a - 1.4 > lo) d[i] = max(d[i], Y[i] - a + 1.4);
        });
      }
      const e = envelope(d, r);
      for (let i = 0; i < n; i++) Y[i] -= e[i];
    }
    for (let it = 0; it < 2; it++) {
      // what is still in the way is flown over
      for (let i = 0; i < n; i++) {
        let up = W.floor(X[i], Z[i]) + (keep.g ?? 2) - Y[i];
        if (keep.m !== null && keep.m !== undefined) {
          const t = marks ? W.top(X[i], Z[i], keep.r) : W.far.top(X[i], Z[i], keep.r);
          if (t > -1e8) up = max(up, t + keep.m - Y[i]);
        }
        if (decks)
          this.decks(X[i], Z[i], 3, (a, b) => {
            if (Y[i] > a - 1.3 && Y[i] < b + 1) up = max(up, b + 1.5 - Y[i]);
          });
        d[i] = max(0, up);
      }
      const e = envelope(d, r);
      for (let i = 0; i < n; i++) Y[i] += e[i];
    }
    const yaw = new Float64Array(n),
      pit = new Float64Array(n),
      D = new Float64Array(n * 6);
    for (let i = 0; i < n; i++) {
      const a = max(0, i - 3),
        b = min(n - 1, i + 3),
        dx = X[b] - X[a],
        dz = Z[b] - Z[a],
        l = hypot(dx, dz) || 1,
        q = look(i / (n - 1), X[i], Y[i], Z[i], dx / l, dz / l),
        w = aim(q[0] - X[i], q[1] - Y[i], q[2] - Z[i]);
      yaw[i] = i ? nearTurn(yaw[i - 1], w[0]) : w[0];
      pit[i] = w[1];
    }
    const ya = blur(yaw, turn * HZ),
      pi = blur(pit, turn * HZ);
    for (let i = 0; i < n; i++) {
      const o = i * 6;
      D[o] = X[i];
      D[o + 1] = Y[i];
      D[o + 2] = Z[i];
      D[o + 3] = ya[i];
      D[o + 4] = max(-85, min(60, pi[i]));
      D[o + 5] = Array.isArray(fov) ? lerp(fov[0], fov[1], smooth(i / (n - 1))) : fov;
    }
    return new Track(D, T);
  }
  /** Views used by bake: along the way (metres ahead, height difference), or at a point that may move. */
  ahead =
    (m, dy = 0, side = 0) =>
    (u, x, y, z, dx, dz) => [
      x + dx * m - dz * side,
      y + (typeof dy === 'function' ? dy(u) : dy),
      z + dz * m + dx * side,
    ];
  /** Looks at the point of a dense line that lies m metres further on: turns into bends early, as a driver does. */
  follow = (line, m, dy = 0) => {
    let i = 0;
    return (u, x, y, z) => {
      while (
        i < line.length - 1 &&
        hypot(line[i + 1][0] - x, line[i + 1][2] - z) <= hypot(line[i][0] - x, line[i][2] - z)
      )
        i++;
      let j = i,
        l = 0;
      while (j < line.length - 1 && l < m) {
        l += hypot(line[j + 1][0] - line[j][0], line[j + 1][2] - line[j][2]);
        j++;
      }
      const a = line[max(0, j - 1)],
        b = line[j],
        q = hypot(b[0] - a[0], b[2] - a[2]) || 1,
        r = max(0, m - l);
      return [
        b[0] + ((b[0] - a[0]) / q) * r,
        y + (typeof dy === 'function' ? dy(u) : dy),
        b[2] + ((b[2] - a[2]) / q) * r,
      ];
    };
  };
  at =
    (a, b = a) =>
    (u) => {
      const t = smooth(u);
      return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
    };
  /** Cross-fade of two views between u0 and u1. */
  mix =
    (f, g, u0, u1) =>
    (u, ...p) => {
      const t = smooth((u - u0) / (u1 - u0));
      if (t <= 0) return f(u, ...p);
      if (t >= 1) return g(u, ...p);
      const a = f(u, ...p),
        b = g(u, ...p),
        n = (q) => {
          const v = [q[0] - p[0], q[1] - p[1], q[2] - p[2]],
            l = hypot(...v) || 1;
          return v.map((c) => c / l);
        },
        A = n(a),
        B = n(b);
      return [0, 1, 2].map((i) => p[i] + 100 * lerp(A[i], B[i], t));
    };

  /** Is the camera free at a height over a deck or street? Counts buildings and decks in the way along a line of [x, y, z]. */
  hits(line, dy, own = 2.6) {
    let n = 0;
    for (const p of line) {
      const y = p[1] + dy;
      if (this.W.far.inside(p[0], y, p[2], 1.2) !== null) n++;
      this.decks(p[0], p[2], 2, (a, b, h) => {
        if (abs(h - p[1]) > own && y > a - 1.2 && y < b + 1) n++;
      });
    }
    return n;
  }
  /** How much city stands beside a line. */
  walls(line, r = 45) {
    let s = 0;
    for (const p of line) s += max(0, min(160, this.W.far.top(p[0], p[2], r) - p[1]));
    return s / line.length;
  }
  /** Elevated walkways that a rider along a street sees: metres of walkway within 13 m of the line for every 100 m of street, and how many cross over it. */
  crossed(line) {
    const S = new Set(),
      X = new Set();
    let l = 0,
      n = 0;
    for (let i = 0; i < line.length; i++) {
      const p = line[i],
        q = line[min(line.length - 1, i + 1)],
        hx = q[0] - p[0],
        hz = q[2] - p[2],
        h = hypot(hx, hz);
      l += h;
      this.decks(p[0], p[2], 13, (a, b, y, g) => {
        if (!g.e?.way || y < p[1] + 2.5) return;
        n++;
        S.add(g.e.id);
        const ux = g.b[0] - g.a[0],
          uz = g.b[2] - g.a[2];
        if (h && abs(ux * hz - uz * hx) > 0.7 * h * hypot(ux, uz)) X.add(g.e.id);
      });
    }
    return { ways: (S.size * 100) / max(100, l), cross: X.size, side: n / line.length };
  }
  /** Small lots with their front on a street: shops, bars and their signs stand there. Lots per 100 m of street, both sides. */
  shops(line, r = 13) {
    const S = new Set();
    let l = 0;
    for (let i = 1; i < line.length; i++) l += hypot(line[i][0] - line[i - 1][0], line[i][2] - line[i - 1][2]);
    for (const t of this.W.t.values()) {
      const F = t.lots;
      if (!F) continue;
      const x0 = t.tx * 500 - 24000,
        z0 = t.tz * 500 - 24000;
      if (!line.some((p) => p[0] > x0 - 40 && p[0] < x0 + 540 && p[2] > z0 - 40 && p[2] < z0 + 540)) continue;
      for (let o = 0; o < F.length; o += 9)
        if (F[o + 4] < 13 && F[o + 6] > 6)
          for (const p of line)
            if (hypot(F[o] - p[0], F[o + 2] - p[2]) < r + F[o + 5] / 2) {
              S.add(t.tx * 1e6 + t.tz * 1e8 + o);
              break;
            }
    }
    return (S.size * 100) / max(60, l);
  }
  /** Best stretch of elevated expressway of about `len` metres near a place, as [[x, y, z]...]. */
  async expressway(x, z, reach, len) {
    const E = this.majors.filter((e) => e.cls === R.EXPRESSWAY && e.st === 'V'),
      S = new Map(),
      k = (p) => `${Math.round(p[0] / 2)}_${Math.round(p[2] / 2)}`;
    for (const e of E) {
      const q = k(e.p[0]);
      if (S.has(q)) S.get(q).push(e);
      else S.set(q, [e]);
    }
    const next = (e) => {
      const p = e.p[e.p.length - 1],
        q = e.p[e.p.length - 2],
        hx = p[0] - q[0],
        hz = p[2] - q[2],
        hl = hypot(hx, hz) || 1;
      let best = null,
        f = 0.9;
      for (let i = -1; i < 2; i++)
        for (let j = -1; j < 2; j++)
          for (const o of S.get(`${Math.round(p[0] / 2) + i}_${Math.round(p[2] / 2) + j}`) || []) {
            if (o === e || hypot(o.p[0][0] - p[0], o.p[0][2] - p[2]) > 2.5) continue;
            const dx = o.p[1][0] - o.p[0][0],
              dz = o.p[1][2] - o.p[0][2],
              c = (dx * hx + dz * hz) / (hl * (hypot(dx, dz) || 1));
            if (c > f) {
              f = c;
              best = o;
            }
          }
      return best;
    };
    const near = E.filter((e) => hypot(e.p[0][0] - x, e.p[0][2] - z) < reach),
      step = max(1, floor(near.length / 90));
    let best = null;
    for (let i = 0; i < near.length; i += step) {
      await this.breath();
      let e = near[i],
        l = 0;
      const line = e.p.slice(),
        seen = new Set([e]);
      for (let q = 0; q < 200 && l < len; q++) {
        e = next(e);
        if (!e || seen.has(e)) break;
        seen.add(e);
        for (const p of e.p.slice(1)) {
          const a = line[line.length - 1];
          l += hypot(p[0] - a[0], p[2] - a[2]);
          line.push(p);
        }
      }
      if (l < len * 0.75) continue;
      const pr = this.dense(line, 25),
        s = this.walls(pr) - this.hits(pr, 4.4) * 60;
      if (!best || s > best.s) best = { s, line, l };
    }
    return best ? this.dense(best.line, 4) : null;
  }
  /** How much a line turns altogether, in degrees. */
  bends(line) {
    let s = 0;
    for (let i = 2; i < line.length; i++) {
      const a = aim(line[i - 1][0] - line[i - 2][0], 0, line[i - 1][2] - line[i - 2][2])[0],
        b = aim(line[i][0] - line[i - 1][0], 0, line[i][2] - line[i - 1][2])[0];
      s += abs(nearTurn(a, b) - a);
    }
    return s;
  }
  /** Biggest knot of elevated roads within reach: { x, z, y } of its middle. */
  knot(x, z, reach, cell = 420) {
    const G = new Map();
    for (const e of this.majors)
      if (e.cls <= R.RAMP && e.st !== 'T')
        for (let i = 1; i < e.p.length; i++) {
          const a = e.p[i - 1],
            b = e.p[i];
          if (hypot(a[0] - x, a[2] - z) > reach) continue;
          const l = hypot(b[0] - a[0], b[2] - a[2]) * (e.cls === R.RAMP ? 1.6 : 1);
          for (const o of [0, 0.5]) {
            const k = key(Math.round(a[0] / cell + o), Math.round(a[2] / cell + o)) * 2 + o * 2,
              g = G.get(k) || { l: 0, x: 0, z: 0, y0: 1e9, y1: -1e9 };
            g.l += l;
            g.x += a[0] * l;
            g.z += a[2] * l;
            g.y0 = min(g.y0, a[1]);
            g.y1 = max(g.y1, a[1]);
            G.set(k, g);
          }
        }
    let best = null;
    for (const g of G.values()) {
      const s = g.l - hypot(g.x / g.l - x, g.z / g.l - z) * 0.04;
      if (!best || s > best.s) best = { s, x: g.x / g.l, z: g.z / g.l, y: (g.y0 + g.y1) / 2 };
    }
    return best;
  }
  /** Long flight of stairs between houses, from its upper end down: [[x, y, z]...]. want: direction [dx, dz] in which the view should open. */
  async stairs(places, reach, want) {
    let best = null;
    for (const [x, z] of places) {
      await this.W.need(x, z, reach);
      const E = [];
      for (const t of this.W.t.values())
        for (const e of t.edges)
          if (e.cls === R.STAIR && e.p.length > 1 && hypot(e.p[0][0] - x, e.p[0][2] - z) < reach) E.push(e);
      for (const e of E) {
        await this.breath();
        const p = e.p[0][1] > e.p.at(-1)[1] ? e.p : e.p.slice().reverse(),
          L = this.dense(p, 3),
          n = L.length,
          a = L[0],
          b = L[n - 1],
          l = n * 3,
          h = a[1] - b[1];
        if (l < 55 || h < 9 || E.length < 1) continue;
        const q = [b[0] - a[0], b[2] - a[2]],
          g = hypot(...q) || 1,
          f = (q[0] * want[0] + q[1] * want[1]) / (g * hypot(...want)),
          s =
            min(h, 30) * 1.6 +
            min(l, 120) * 0.2 +
            this.shops(L, 16) * 1.3 +
            f * 26 -
            this.hits(L, 4) * 30 -
            (1 - g / l) * 200;
        if (!best || s > best.s) best = { s, L };
      }
    }
    return best?.L || null;
  }
  dense(line, step) {
    const o = [line[0].slice(0, 3)];
    let r = 0;
    for (let i = 1; i < line.length; i++) {
      const a = line[i - 1],
        b = line[i],
        l = hypot(b[0] - a[0], b[2] - a[2]);
      let s = step - r;
      for (; s < l; s += step) o.push([0, 1, 2].map((k) => lerp(a[k], b[k], s / l)));
      r = l - (s - step);
    }
    if (r > step * 0.3) o.push(line[line.length - 1].slice(0, 3));
    return o;
  }
  /** Best street near a place: a chain of edges that runs on without sharp corners, lined by tall fronts and free at height dy. */
  async street(x, z, reach, len, dy, classes, { kind = null, score = null, name = null } = {}) {
    await this.W.need(x, z, reach + 250);
    this.ways();
    const E = new Map(),
      N = new Map();
    for (const t of this.W.t.values())
      if (abs(t.tx * 500 - 23750 - x) < reach + 800 && abs(t.tz * 500 - 23750 - z) < reach + 800)
        for (const e of t.edges)
          if (
            e?.p?.length > 1 &&
            classes.includes(e.cls) &&
            (e.st === 'G' || e.st === 'B') &&
            (!kind || kind.includes(e.kind))
          ) {
            E.set(e.id, e);
            for (const n of [e.a, e.b]) {
              const A = N.get(n);
              if (A) A.push(e);
              else N.set(n, [e]);
            }
          }
    const grow = (e, fw, room) => {
      const out = [],
        seen = new Set([e.id]);
      let n = fw ? e.b : e.a,
        p = fw ? e.p : e.p.slice().reverse(),
        l = 0;
      while (l < room) {
        const a = p[p.length - 2],
          b = p[p.length - 1],
          hx = b[0] - a[0],
          hz = b[2] - a[2],
          hl = hypot(hx, hz) || 1;
        let best = null,
          f = 0.8;
        for (const o of N.get(n) || []) {
          if (seen.has(o.id)) continue;
          const q = o.a === n ? o.p : o.p.slice().reverse(),
            dx = q[1][0] - q[0][0],
            dz = q[1][2] - q[0][2],
            c =
              (dx * hx + dz * hz) / (hl * (hypot(dx, dz) || 1)) +
              (o.nm && o.nm === e.nm ? 0.1 : 0) +
              (o.cls === e.cls ? 0.05 : 0);
          if (c > f) {
            f = c;
            best = { o, q };
          }
        }
        if (!best) break;
        seen.add(best.o.id);
        for (const v of best.q.slice(1)) {
          l += hypot(v[0] - (out.at(-1) || b)[0], v[2] - (out.at(-1) || b)[2]);
          out.push(v);
        }
        p = best.q;
        n = best.o.a === n ? best.o.b : best.o.a;
      }
      return out;
    };
    const C = [...E.values()]
      .map((e) => ({ e, d: hypot(e.p[0][0] - x, e.p[0][2] - z) }))
      .filter((c) => c.d < reach)
      .sort((a, b) => a.d - b.d);
    const every = max(1, floor(C.length / 90));
    let best = null;
    for (let n = 0; n < C.length; n += every) {
      const { e, d } = C[n];
      await this.breath();
      let line = [...grow(e, false, len * 0.5).reverse(), ...e.p, ...grow(e, true, len)];
      line = this.dense(line, 4);
      const l = line.length * 4;
      if (l < min(len, 120)) continue;
      line = line.slice(0, Math.ceil(len / 4) + 1);
      const pr = line.filter((_, i) => i % 4 === 0),
        s =
          min(1, l / len) * 150 -
          this.hits(pr, dy) * 40 -
          d * 0.08 +
          (name?.test(e.nm || '') ? 90 : 0) +
          (score ? score(pr, line) : this.walls(pr, 24) + e.w * 1.5);
      if (!best || s > best.s) best = { s, line };
    }
    return best?.line || null;
  }
}
