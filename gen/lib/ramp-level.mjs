// Which deck passes above which: heights of ramps between all roads, rails and decks that are already there.
import { CLEAR, DECK } from '../../core/constants.js';
import { SpatialGrid } from '../../core/geo.js';
import { closeSeg } from './expressway-env.mjs';
import { solveProfile, reach } from './expressway-profile.mjs';
import { Tail } from './ramp-path.mjs';
const SIDE = 1.1,
  AIR = 0.2; // free strip that makes two decks independent, reserve on every clearance
/** All decks with their heights. */
export class Decks {
  constructor() {
    this.g = new SpatialGrid(60);
  }
  add(id, pts, w, ramp = false) {
    const l = [];
    for (let i = 1; i < pts.length; i++) {
      const p = pts[i - 1],
        q = pts[i],
        s = { id, a: [p[0], p[1]], b: [q[0], q[1]], ya: p[2], yb: q[2], half: w / 2, ramp, i },
        r = w / 2;
      this.g.insert(
        s,
        Math.min(p[0], q[0]) - r,
        Math.min(p[1], q[1]) - r,
        Math.max(p[0], q[0]) + r,
        Math.max(p[1], q[1]) + r,
      );
      l.push(s);
    }
    return l;
  }
  drop(l) {
    for (const s of l) s.dead = true;
  }
  near(a, b, r, skip) {
    const o = [];
    this.g.query(
      Math.min(a[0], b[0]) - r,
      Math.min(a[1], b[1]) - r,
      Math.max(a[0], b[0]) + r,
      Math.max(a[1], b[1]) + r,
      (s) => {
        if (s.dead || s.id === skip || skip?.has?.(s.id)) return false;
        const c = closeSeg(a, b, s.a, s.b);
        if (c.d < r + s.half) o.push({ s, d: c.d, t: c.t, y: s.ya + (s.yb - s.ya) * c.u });
        return false;
      },
    );
    return o;
  }
}
export const routeDecks = (D, r) => {
  for (const dir of [1, -1]) {
    const a = r.from?.[dir] ?? 0,
      b = r.to?.[dir] ?? r.L,
      id = r.id + (dir > 0 ? '+' : '-');
    let p = [],
      w = r.wAt(a);
    for (let s = a; ; s = Math.min(b, s + 12.5)) {
      const q = r.car(s, dir);
      p.push([q.x, q.z, q.y]);
      if (s >= b || r.wAt(s) !== w) {
        D.add(id, p, w);
        p = [p[p.length - 1]];
        w = r.wAt(s);
      }
      if (s >= b) break;
    }
  }
};
/** Ways to lay the free part of a ramp above or below everything it crosses, checked with straight grades. opt: g largest grade, floor: least height above ground, the ends
 *  come from the poses. Returns { cost, x: number of decks crossed, solve() -> { y, off, grade } | null } or null. */
export function level(ramp, D, env, opt = {}) {
  const g = opt.g ?? 0.07,
    F = ramp.F,
    n = F.length,
    h = ramp.h,
    lo = new Float64Array(n).fill(-1e4),
    hi = new Float64Array(n).fill(1e4),
    want = new Float64Array(n),
    X = [],
    open = new Map(),
    A = ramp.A,
    B = ramp.B,
    skip = new Set([ramp.id]);
  for (const e of [ramp.a, ramp.b]) if (e instanceof Tail) skip.add(e.r.id + (e.dir > 0 ? '+' : '-'));
  for (let i = 0; i < n; i++) {
    const y = env.ground(F[i][0], F[i][1]);
    want[i] = y + 11;
    if (opt.floor !== 0)
      lo[i] = y + (opt.floor ?? (env.open(F[i][0], F[i][1]) && !env.wet(F[i][0], F[i][1]) ? -6 : 5.6));
  }
  const either = (id, i, over, under) => {
    let c = open.get(id);
    if (!c || c.i1 < i - 2) {
      c = { i0: i, i1: i, over: [], under: [] };
      open.set(id, c);
      X.push(c);
    }
    c.i1 = i;
    for (const k of [i, i + 1]) {
      c.over.push([k, over]);
      c.under.push([k, under]);
    }
  }; // something that may be passed above or below
  for (let i = 0; i + 1 < n; i++) {
    const a = F[i],
      b = F[i + 1],
      half = ramp.hw(i);
    for (const q of env.roads(a, b, half + 0.8)) {
      if (opt.skipRoad?.(q.s, i, n)) continue;
      const y = q.y + CLEAR.road + DECK.ramp + 0.35;
      for (const k of [i, i + 1]) lo[k] = Math.max(lo[k], y);
    }
    for (const q of env.rails(a, b, half + 0.5)) {
      if (q.s.st === 'T' || q.y < want[i] - 18) continue;
      const y = q.y + env.overRail(q.s, DECK.ramp) + 0.3;
      if (opt.street && (q.s.st === 'V' || q.s.st === 'B')) {
        either(q.s.l.id, i, y, q.y - CLEAR.road - DECK.rail - AIR);
        continue;
      }
      for (const k of [i, i + 1]) lo[k] = Math.max(lo[k], y);
    }
    const seen = new Map();
    for (const q of D.near(a, b, half + SIDE, skip)) {
      const e = seen.get(q.s.id);
      if (!e) seen.set(q.s.id, { up: q.y, dn: q.y, s: q.s });
      else {
        e.up = Math.max(e.up, q.y);
        e.dn = Math.min(e.dn, q.y);
      }
    }
    for (const [id, q] of seen)
      either(id, i, q.up + CLEAR.road + DECK.ramp + AIR, q.dn - CLEAR.road - (q.s.ramp ? DECK.ramp : DECK.road) - AIR);
  }
  const set = (i, y) => {
    lo[i] = hi[i] = y;
  };
  set(0, A.y);
  set(1, A.y + A.g * h);
  set(n - 1, B.y);
  set(n - 2, B.y - B.g * h);
  if (X.length > 9) return null;
  const list = [];
  for (let m = 0; m < 1 << X.length; m++) {
    const l = Float64Array.from(lo),
      u = Float64Array.from(hi);
    X.forEach((c, k) => {
      if ((m >> k) & 1) for (const [i, y] of c.under) u[i] = Math.min(u[i], y);
      else for (const [i, y] of c.over) l[i] = Math.max(l[i], y);
    });
    let bad = false;
    for (let i = 0; i < n && !bad; i++) if (l[i] > u[i] + 0.01) bad = true;
    if (bad) continue;
    const r = reach(l, u, h, g * 0.94);
    if (!r) continue;
    let c = 0;
    for (let i = 0; i < n; i++) c = Math.max(c, r.lo[i] - want[i]);
    list.push({ m, l, u, r, c });
  }
  if (!list.length) return null;
  list.sort((a, b) => a.c - b.c);
  return {
    cost: list[0].c,
    x: X.length,
    solve() {
      for (const q of list.slice(0, 5)) {
        const w = want.map((v, i) => Math.max(q.r.lo[i], Math.min(q.r.hi[i], v))),
          s = solveProfile({ h, lo: q.l, hi: q.u, want: w, pull: 0.0006, g, crest: 450, sag: 450, it: 1200 });
        if (s.off < 0.16) return s;
      }
      return null;
    },
  };
}
/** Deck strips of the lanes and noses of a ramp. */
export function sideDecks(D, ramp) {
  const s = ramp.sides(),
    l = [];
  for (const [k, p] of Object.entries(s))
    if (p.length)
      l.push(
        ...D.add(
          ramp.id,
          p.map((q) => [q[0], q[1], q[2]]),
          ramp.w,
          true,
        ).map((q) => ((q.side = k), q)),
      );
  return l;
}
export const freeDecks = (D, ramp) => {
  const l = [],
    F = ramp.F;
  for (let i = 0, j; i < F.length - 1; i = j) {
    for (j = i + 1; j < F.length - 1 && ramp.hw(j) === ramp.hw(i);) j++;
    l.push(
      ...D.add(
        ramp.id,
        F.slice(i, j + 1).map((p, k) => [p[0], p[1], ramp.y[i + k]]),
        2 * ramp.hw(i),
        true,
      ),
    );
  }
  return l;
};
