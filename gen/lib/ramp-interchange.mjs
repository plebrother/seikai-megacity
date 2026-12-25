// Interchanges between two routes. tee(): one route ends on the other, all four turns are direct ramps. cross(): both go on, left turns are direct, right turns swing
// round the middle like the blades of a turbine, so that no ramp crosses another one and two levels are enough. Many shapes are tried, the best one is built.
import { Link, Tail, Ramp, oneBend, through, TAPER, NOSE, LANE_ON } from './ramp-path.mjs';
import { level, sideDecks, freeDecks } from './ramp-level.mjs';
const mod = (r, d) => (r.closed ? ((((d + r.L / 2) % r.L) + r.L) % r.L) - r.L / 2 : d);
export class Builder {
  constructor(env, D, log) {
    this.env = env;
    this.D = D;
    this.log = log;
    this.ramps = [];
    this.links = [];
  }
  /** May a link be built there: on the route, in the open air, away from others on the same side? */
  free(l, more = 45) {
    if (!(l instanceof Link)) return true;
    const r = l.r,
      [a, b] = l.range(),
      lo = r.from?.[l.dir] ?? 0,
      hi = r.to?.[l.dir] ?? r.L;
    if (!r.closed && (a < lo + 5 || b > hi - 5)) return false;
    if (r.narrow?.some((n) => n.some((s) => s > 1 && s < r.L - 1 && a < s + 45 && b > s - 45))) return false;
    for (let s = a; s <= b; s += 12) {
      const q = r.at(s),
        g = this.env.ground(q.x, q.z);
      if (q.y < g - 7.5) return false;
    }
    return !this.links.some((k) => {
      if (k.r !== r || k.dir !== l.dir) return false;
      const [c, d] = k.range(),
        m = mod(r, (c + d) / 2 - (a + b) / 2);
      return Math.abs(m) < (d - c + b - a) / 2 + more;
    });
  }
  /** the shape of a ramp with its cost, or null when it cannot be built like that */
  shape(o, opt) {
    if (!o.pi && !o.line) return null;
    const r = new Ramp(o);
    if (r.rmin < (opt.rmin ?? 48)) return this.why('radius');
    let c = r.len / 60 + 260 / Math.min(r.rmin, 200);
    for (let i = 0; i < r.F.length; i += 2) {
      for (const h of this.env.hit(r.F[i][0], r.F[i][1], 11)) {
        if (h.kind === 'landmark') return this.why('pad');
        c += h.kind === 'yard' ? 1.5 : 0.35;
      }
    }
    return { r, c };
  }
  /** heights and final cost */
  lift({ r, c }, opt) {
    for (const l of [r.a, r.b]) if (l instanceof Link && this.clash(r, l)) return this.why('side');
    const q = level(r, this.D, this.env, opt);
    if (!q) return this.why('level');
    return { r, q, c: c + Math.max(0, q.cost) * 0.35 + q.x * 0.7 };
  }
  why(k) {
    this.reasons[k] = (this.reasons[k] || 0) + 1;
    return null;
  }
  /** does the lane beside a carriageway hit a deck at a similar height? */
  clash(r, l) {
    const p = [];
    for (let t = -72; t <= l.lane + NOSE; t += 12) {
      const q = l.at(t);
      p.push([q.x, q.z, q.y]);
    }
    const own = l.r.id + (l.dir > 0 ? '+' : '-');
    for (let i = 1; i < p.length; i++)
      for (const q of this.D.near(p[i - 1], p[i], r.w / 2 + 0.8, own)) if (Math.abs(q.y - p[i][2]) < 6.4) return true;
    return false;
  }
  add(r) {
    r.id = 'q' + this.ramps.length;
    this.ramps.push(r);
    for (const l of [r.a, r.b]) if (l instanceof Link) this.links.push(l);
    r.decks = [...sideDecks(this.D, r), ...freeDecks(this.D, r)];
    return r;
  }
  undo(n, m) {
    for (const r of this.ramps.splice(n)) this.D.drop(r.decks);
    this.links.length = m;
  }
  /** builds the best of the candidates */
  best(name, cands, opt = {}) {
    this.reasons = {};
    const L = cands
        .map((o) => this.shape({ name, ...o }, opt))
        .filter(Boolean)
        .sort((p, q) => p.c - q.c),
      ok = [];
    for (let i = 0; i <= L.length; i++) {
      // cheapest first; a shape is final when no other one can be cheaper any more
      ok.sort((p, q) => p.c - q.c);
      while (ok.length && (i === L.length || ok[0].c <= L[i].c)) {
        const b = ok.shift(),
          f = b.q.solve();
        if (!f) {
          this.why('curve');
          continue;
        }
        b.r.y = f.y;
        b.r.fit = f;
        b.r.cost = b.c;
        return this.add(b.r);
      }
      if (i < L.length) {
        const q = this.lift(L[i], opt);
        if (q) ok.push(q);
      }
    }
    this.miss = name + ' ' + JSON.stringify(this.reasons);
    return null;
  }
}
/** Bends a -> b with one curve of radius R; for wide swings the corner may be cut. */
const LEFT = [260, 330, 400, 470, 540, 610, 680, 760, 850];
const bend = (a, b, R, Rmin) => {
  const q = oneBend(a.tip(), b.tip(), R, Rmin);
  return q && { a, b, pi: q.pi };
};
/** Heading of the radial route away from the ring and the carriageways of the ring as seen from it. */
export function teeFrame(ring, rad, x, end) {
  const p = rad.at(end ? rad.L - 120 : 120),
    v = end ? [-p.dx, -p.dz] : [p.dx, p.dz],
    q = ring.at(x.sr),
    near = -v[1] * q.dx + v[0] * q.dz > 0 ? 1 : -1;
  return { v, near, far: -near, inn: end ? 1 : -1, out: end ? -1 : 1, st: (d) => (end ? rad.L - d : d) };
}
/** Three lane routes have two lanes where they end on another one. */
export function narrowEnd(rad, end) {
  if (rad.lanes < 3) return;
  const d = 254 + NOSE + LANE_ON + TAPER + 80;
  (rad.narrow ??= []).push(end ? [Math.floor((rad.L - d) / 25) * 25, rad.L, 2] : [0, Math.ceil(d / 25) * 25, 2]);
}
/** ring goes on, rad ends on it at station x.sr of the ring. end: 0 the start, 1 the end of rad. */
export function tee(B, ring, rad, x, end, o = {}) {
  const f = teeFrame(ring, rad, x, end),
    at = (dir, e) => ring.wrap(x.sr + dir * e),
    nm = (a, b) => a.zh + '→' + b.zh,
    n0 = B.ramps.length,
    m0 = B.links.length;
  let best = null;
  const R = o.r || [70, 90, 120],
    miss = [];
  for (const dT of o.tail || [150, 190, 240])
    for (const first of [0, 1]) {
      rad.from ??= {};
      rad.to ??= {};
      if (end) {
        rad.to[f.inn] = f.st(dT);
        rad.to[f.out] = f.st(dT);
      } else {
        rad.from[f.inn] = f.st(dT);
        rad.from[f.out] = f.st(dT);
      }
      const ok = (l) => B.free(l) && l,
        from = (l, E, rs, lo) =>
          (ok(l) ? E.map(ok).filter(Boolean) : [])
            .flatMap((t) => rs.map((r) => ((l.off ?? l.start) ? bend(l, t, r, lo) : bend(t, l, r, lo))))
            .filter(Boolean);
      const L = [130, 180, 240, 300, 380, 480, 600],
        Q = [170, 220, 280, 350, 430],
        W = [60, 90, 130, 200, 320],
        on = (dir, e, off) => Link.tip(ring, dir, at(dir, off ? -e : e), off);
      const jobs = [
        () =>
          B.best(
            nm(rad, ring),
            from(
              Link.tip(rad, f.inn, f.st(dT + 14), true),
              L.map((e) => on(f.near, e, false)),
              W,
              48,
            ),
            o,
          ),
        () =>
          B.best(
            nm(ring, rad),
            from(
              Link.tip(rad, f.out, f.st(dT + 14), false),
              L.map((e) => on(f.near, e, true)),
              W,
              48,
            ),
            o,
          ),
        () =>
          B.best(
            nm(rad, ring),
            from(
              new Tail(rad, f.inn, f.st(dT), true),
              Q.map((e) => on(f.far, e, false)),
              R,
              48,
            ),
            o,
          ),
        () =>
          B.best(
            nm(ring, rad),
            from(
              new Tail(rad, f.out, f.st(dT), false),
              Q.map((e) => on(f.far, e, true)),
              R,
              48,
            ),
            o,
          ),
      ];
      const got = [jobs[0](), jobs[1](), ...(first ? [jobs[3](), jobs[2]()] : [jobs[2](), jobs[3]()])],
        c = got.reduce((s, r) => s + (r ? r.cost : 1000), 0);
      if (got.includes(null)) miss.push(B.miss);
      if (!best || c < best.c) best = { c, dT, ramps: B.ramps.slice(n0) };
      B.undo(n0, m0);
    }
  if (end) {
    rad.to[1] = rad.to[-1] = rad.L - best.dT;
  } else {
    rad.from[1] = rad.from[-1] = best.dT;
  }
  for (const r of best.ramps) B.add(r);
  if (best.ramps.length < 4)
    B.log(`tee ${rad.id} on ${ring.id}: ${best.ramps.length} of 4 ramps`, miss.slice(-3).join(' | '));
  return best;
}
/** Both routes go on. p, q: routes, x: { sa, sb } their stations at the crossing. */
export function cross(B, p, q, x, o = {}) {
  const n0 = B.ramps.length,
    m0 = B.links.length,
    u = p.at(x.sa),
    v = q.at(x.sb),
    c = [(u.x + v.x) / 2, (u.z + v.z) / 2],
    miss = [];
  let best = null;
  const arms = [
      [p, x.sa, 1, u],
      [q, x.sb, 1, v],
      [p, x.sa, -1, u],
      [q, x.sb, -1, v],
    ].map(([r, s, dir, t]) => ({ r, s, dir, h: [t.dx * dir, t.dz * dir] })),
    right = (a, b) => a.h[0] * b.h[1] - a.h[1] * b.h[0] > 0,
    nm = (a, b) => a.r.zh + '→' + b.r.zh;
  const pairs = arms.flatMap((a) => arms.filter((b) => b.r !== a.r).map((b) => ({ a, b, right: right(a, b) }))),
    tip = (a, e, off) => Link.tip(a.r, a.dir, a.r.wrap(a.s + a.dir * e), off);
  const mix = (a, b, i, j) => [c[0] + a.h[0] * i + b.h[0] * j, c[1] + a.h[1] * i + b.h[1] * j];
  for (const D of o.size || [130, 160, 200, 240, 290]) {
    let jobs = [...pairs.filter((k) => k.right), ...pairs.filter((k) => !k.right)].map((k) => ({
        ...k,
        name: nm(k.a, k.b),
      })),
      first = [];
    for (let round = 0; round < 3; round++) {
      // ramps that found no way go first in the next round
      const got = [],
        lost = [];
      jobs = [...first, ...jobs.filter((k) => !first.includes(k))];
      for (const k of jobs) {
        const { a, b } = k,
          open = (l) => B.free(l),
          S = (k.right ? [1.45, 1.7, 2.0].map((e) => e * D) : LEFT).map((e) => tip(a, -e, true)).filter(open),
          T = (k.right ? [1.35, 1.7, 2.1].map((e) => e * D) : LEFT).map((e) => tip(b, e, false)).filter(open);
        const r = B.best(
          k.name,
          k.right
            ? [0.62, 0.74, 0.86].flatMap((f) =>
                S.flatMap((A) =>
                  T.map((E) => {
                    const d2 = D * f;
                    return {
                      a: A,
                      b: E,
                      pi: through(
                        A.tip(),
                        [
                          [...mix(a, b, 0.1 * D, -1.04 * D), D * 0.62],
                          [...mix(a, b, 1.05 * d2, -0.12 * d2), D * 0.8],
                        ],
                        E.tip(),
                        25,
                        240,
                      ).pi,
                    };
                  }),
                ),
              )
            : S.slice(0, 5)
                .flatMap((A) => T.slice(0, 5).flatMap((E) => [400, 220, 130].map((R) => bend(A, E, R, 80))))
                .filter(Boolean),
          o,
        );
        got.push(r);
        if (!r) lost.push(k);
      }
      const cost = got.reduce((t, r) => t + (r ? r.cost : 1000), 0) + D / 60;
      if (lost.length) miss.push(D + ': ' + B.miss);
      if (!best || cost < best.cost) best = { cost, D, ramps: B.ramps.slice(n0) };
      B.undo(n0, m0);
      if (!lost.length || lost.every((k) => first.includes(k))) break;
      first = [...lost, ...first.filter((k) => !lost.includes(k))];
    }
    if (best.cost < 1000 && D >= 160) break;
  }
  for (const r of best.ramps) B.add(r);
  if (best.ramps.length < 8)
    B.log(`crossing ${p.id} x ${q.id}: ${best.ramps.length} of 8 ramps`, miss.slice(-3).join(' | '));
  return best;
}
