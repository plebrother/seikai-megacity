// Finds the piers of roads: chains of elevated edges, the price of a support at every place along them, and the cheapest row of supports (dynamic programming).

import { hash01 } from '../../core/rng.js';
import { at, isFast } from '../../src/layers/structures-util.js';
import { styleOf, webs, LIP } from '../../src/layers/structures-viaduct.js';
import { clamp, TYPES as T } from './piers-env.mjs';

const r2 = (v) => Math.round(v * 100) / 100,
  r3 = (v) => Math.round(v * 1000) / 1000,
  STEP = 2.5,
  SEAT = 0.24;
/** Spans per type: n usual, lo..hi normal range, x longest one over a crossing. */
export const RULE = {
  box: { n: 42, lo: 30, hi: 60, x: 90 },
  girder: { n: 37, lo: 25, hi: 50, x: 90 },
  ramp: { n: 34, lo: 22, hi: 50, x: 90 },
  bridge: { n: 42, lo: 22, hi: 60, x: 95 },
  canal: { n: 30, lo: 16, hi: 46, x: 70 },
  arch: { n: 88, lo: 45, hi: 112, x: 150 },
  truss: { n: 75, lo: 40, hi: 98, x: 130 },
  rail: { n: 23, lo: 13, hi: 32, x: 60 },
  frame: { n: 10, lo: 6, hi: 15, x: 60 },
  mono: { n: 23, lo: 15, hi: 32, x: 60 },
  river: { n: 50, lo: 22, hi: 75, x: 100 },
};
/** Price of a span. end: it rests on an abutment, end spans may be shorter. */
export function spanCost(L, U, end = false) {
  const l = end && L < U.n ? Math.min(U.n, L * 1.7) : L;
  if (l < U.lo) return 0.5 + (U.lo - l) * 0.22 + (L < 5 && !end ? 4 : 0);
  if (l <= U.hi) {
    const v = (l - U.n) / (l < U.n ? U.n - U.lo : U.hi - U.n);
    return v * v * 0.5;
  }
  if (l <= U.x) return 0.9 + ((l - U.hi) / (U.x - U.hi)) * 2.6;
  return 9 + (l - U.x) * 0.6;
}
/**
 * Cheapest row of supports. P: places [{ s, c, solid?, must?, U }] in rising order (c = price, solid = lies on the ground, must = given support), from / to: ends
 * [s, 'sup' | 'free']. rule(s) = span rule there. Returns the chosen places.
 */
export function row(P, from, to, rule) {
  const n = P.length,
    D = new Float64Array(n + 1).fill(Infinity),
    B = new Int32Array(n + 1).fill(-1),
    REACH = 125,
    hang = (L) => (L < 6 ? L * L * 0.03 : 3 + L);
  let must = -1;
  const end = (L, kind, U) => (kind === 'free' ? hang(L) : L < 1.5 ? 0.2 : spanCost(L, U, true));
  for (let i = 0; i <= n; i++) {
    const last = i === n,
      q = P[i],
      s = last ? to[0] : q.s,
      own = last ? 0 : q.solid ? 0 : q.must ? 0 : q.c + 0.12;
    let b = Infinity,
      k = -1;
    const try_ = (v, j) => {
      if (v < b) {
        b = v;
        k = j;
      }
    };
    if (must < 0)
      try_(
        last
          ? to[1] === 'sup' && from[1] === 'sup'
            ? s - from[0] < 3
              ? 0
              : spanCost(s - from[0], rule(s), true)
            : 12 + s - from[0]
          : q.solid && s - from[0] < 7
            ? 0
            : end(s - from[0], from[1], rule((s + from[0]) / 2)),
        -1,
      );
    let hit = false;
    for (let j = i - 1; j >= 0; j--) {
      const p = P[j],
        L = s - p.s;
      if (L > REACH && hit) break;
      if (D[j] < Infinity) {
        hit = true;
        const U = rule((s + p.s) / 2);
        let c = last
          ? p.solid && L < 7
            ? 0
            : end(L, to[1], U)
          : p.solid && q.solid && j === i - 1 && L < 7
            ? 0
            : spanCost(L, U, p.solid || q.solid);
        if (!last && p.solid !== q.solid && L < 3.2) c += 3;
        try_(D[j] + c, j);
      }
      if (j === must) break;
    }
    D[i] = b + own;
    B[i] = k;
    if (!last && q.must) must = i;
  }
  const o = [];
  for (let i = B[n]; i >= 0; i = B[i]) o.push(P[i]);
  return o.reverse();
}

export class Roads {
  constructor(env) {
    this.env = env;
    this.g = env.g;
    this.order = new Map();
    this.piers = [];
    this.haunch = new Map();
    this.fixed = new Map();
    this.place = new Map();
    this.info = new Map();
    this.stats = { long: 0 };
    for (const D of env.decks.values()) {
      const e = D.e;
      const hang = (!isFast(e) && e.st === 'B') || (e.st === 'B' && e.br && e.br !== 'girder'),
        st = styleOf({ ...e, hL: D.hL, hR: D.hR, nm: D.nm ?? e.nm ?? '' });
      if (hang) {
        st.kind = 'box';
        st.depth = { canal: 1.9, arch: 1.33, truss: 1.23, cable: 1.9 }[e.br] || 2.78;
      }
      this.info.set(e.id, { D, st, hang });
    }
  }
  /** The edge that goes straight on beyond an end (1 = b) of a deck, of the same way of building: { D, end: where it is entered }. */
  next(D, end, same) {
    const e = D.e,
      n = this.g.nodes[end ? e.b : e.a],
      P = D.f.p,
      a = end ? P[P.length - 1] : P[0],
      b = end ? P[P.length - 2] : P[1],
      l = Math.hypot(a[0] - b[0], a[2] - b[2]) || 1,
      ux = (a[0] - b[0]) / l,
      uz = (a[2] - b[2]) / l;
    let best = null,
      bc = 0.93;
    for (const i of n.edges || []) {
      const o = this.env.decks.get(i);
      if (!o || i === e.id || !same(o)) continue;
      for (const k of [0, 1]) {
        if ((k ? o.e.b : o.e.a) !== n.id) continue;
        const Q = o.f.p,
          c = k ? Q[Q.length - 1] : Q[0],
          d = k ? Q[Q.length - 2] : Q[1],
          m = Math.hypot(d[0] - c[0], d[2] - c[2]) || 1,
          cos = ((d[0] - c[0]) * ux + (d[2] - c[2]) * uz) / m;
        if (Math.hypot(c[0] - a[0], c[2] - a[2]) > 1.2 || Math.abs(c[1] - a[1]) > 0.6) continue;
        const v = cos + (o.e.cls === e.cls ? 0.05 : 0) + (Math.abs(o.hL - D.hL) < 0.1 ? 0.02 : 0);
        if (v > bc) {
          bc = v;
          best = { D: o, end: k };
        }
      }
    }
    return best;
  }
  /** Rows of edges: { list: [{ D, rev, off }], L, ends: ['sup' | 'free', ...] }. */
  chains(same) {
    const seen = new Set(),
      out = [];
    for (const D of [...this.env.decks.values()].filter(same)) {
      if (seen.has(D.id)) continue;
      const walk = (end) => {
        const o = [];
        let c = D,
          k = end;
        for (;;) {
          const n = this.next(c, k, same);
          if (!n || seen.has(n.D.id) || n.D === D || o.some((q) => q.D === n.D)) return [o, n?.D === D];
          const back = this.next(n.D, n.end, same);
          if (back?.D !== c) return [o, false];
          o.push({ D: n.D, rev: n.end === 1 });
          c = n.D;
          k = 1 - n.end;
        }
      };
      const [fw, ring] = walk(1),
        bw = ring ? [] : walk(0)[0],
        list = [...bw.reverse().map((q) => ({ D: q.D, rev: !q.rev })), { D, rev: false }, ...fw];
      let off = 0;
      for (const q of list) {
        seen.add(q.D.id);
        q.off = off;
        off += q.D.f.L;
      }
      const ch = { list, L: off, ends: [this.ending(list[0], 0), this.ending(list[list.length - 1], 1)] };
      for (const q of list) this.place.set(q.D.id, { ch, q });
      out.push(ch);
    }
    return out;
  }
  /** What carries the end of a row: abutment or a neighbouring deck ('sup'), or nothing ('free'). */
  ending(q, last) {
    const e = q.D.e,
      end = last ? !q.rev : q.rev,
      n = this.g.nodes[end ? e.b : e.a],
      o = (n.edges || [])
        .filter((i) => i !== e.id)
        .map((i) => this.g.edges[i])
        .filter((x) => x && !x.dead);
    if (!o.length) return 'free';
    if (o.some((x) => x.st !== 'V' && x.st !== 'B')) return 'sup';
    return o.some((x) => this.info.get(x.id)?.hang) && !this.info.get(e.id).hang ? 'free' : 'sup';
  }
  /** Section of a row at arc s: { D, ls, q, rev }. */
  at(ch, s) {
    let k = 0;
    while (k < ch.list.length - 1 && s > ch.list[k].off + ch.list[k].D.f.L) k++;
    const c = ch.list[k],
      t = s - c.off,
      ls = c.rev ? c.D.f.L - t : t;
    return { D: c.D, ls, q: at(c.D.f, ls), rev: c.rev };
  }
  arc(id, ls) {
    const { ch, q } = this.place.get(id);
    return [ch, q.off + (q.rev ? q.D.f.L - ls : ls)];
  }

  // ---------------------------------------------------------------------------------------------- one support of a viaduct
  /** Best support at a section of a deck, or { carried } when a frame of another row stands there, or null. force: also where the neighbour is finished. */
  support(D, q, phi = 0, force = false, far = 0) {
    const env = this.env,
      me = this.info.get(D.id),
      n = Math.hypot(q.vx, q.vz) || 1,
      lx = q.vx / n,
      lz = q.vz / n,
      cs = Math.cos(phi),
      sn = Math.sin(phi),
      ux = lx * cs + q.dx * sn,
      uz = lz * cs + q.dz * sn,
      all = env.around(D.id, q, 44),
      dep = (o) => this.info.get(o.e.id)?.st.depth ?? 2;
    const X = env.across(all, q.x, q.z, ux, uz, 45),
      i0 = X.findIndex((o) => o.D === D),
      self =
        i0 >= 0
          ? X[i0]
          : { e: D.e, D, s: q.s, d: 0, a: -D.hR / cs, b: D.hL / cs, y: q.y, hx: q.dx, hz: q.dz, w: 1 / cs, fw: true };
    if (i0 < 0) {
      X.push(self);
      X.sort((a, b) => a.d - b.d);
    }
    const par = (o) => Math.abs(o.hx * q.dx + o.hz * q.dz) > 0.955 && !this.info.get(o.e.id)?.hang,
      i = X.indexOf(self),
      L = [self];
    if (!force)
      for (let k = i + 1; k < X.length; k++) {
        const p = L[L.length - 1];
        if (par(X[k]) && Math.abs(X[k].y - p.y) < 0.9 && X[k].a - p.b < 7.5) L.push(X[k]);
      }
    if (!force)
      for (let k = i - 1; k >= 0; k--)
        if (par(X[k]) && Math.abs(X[k].y - L[0].y) < 0.9 && L[0].a - X[k].b < 7.5) L.unshift(X[k]);
    const mine = this.order.get(this.place.get(D.id)?.ch) ?? 1e9,
      isDone = (o) => (this.order.get(this.place.get(o.e.id)?.ch) ?? 1e9) < mine,
      a = L[0].a,
      b = L[L.length - 1].b,
      hs = (b - a) / 2,
      c = (a + b) / 2,
      inside = (o) => par(o) && !L.includes(o) && o.b > a + 1 && o.a < b - 1;
    if (hs > 30) return null;
    if (!force && L.some((o) => o !== self && isDone(o))) return { carried: 1 };
    if (!force && X.some((o) => inside(o) && o.y - q.y > 4 && o.y - q.y < 12 && isDone(o))) return { carried: 1 };
    const list = force ? [self] : L,
      under = force ? [] : X.filter((o) => inside(o) && q.y - o.y > 4 && q.y - o.y < 12 && !isDone(o)),
      own = new Set([...L, ...under].map((o) => o.e.id));
    const yU = Math.min(...list.map((o) => o.y - dep(o))),
      yS = Math.min(...list.map((o) => o.y)),
      top = yU - SEAT,
      gy = env.H.at(q.x, q.z),
      tall = 1 + clamp((yU - gy - 14) * 0.018, 0, 0.6),
      big = clamp(0.62 + hs * 0.075, 0.8, 1.6) * tall,
      thin0 = clamp(0.5 + hs * 0.05, 0.62, 1.15) * tall,
      thin = thin0;
    if (yU - gy < 1.05) return null;
    const hMax = Math.max(0.5, (top - gy) * 0.5);
    const W0 = Math.max(Math.abs(a), Math.abs(b)),
      O = (W0 + far > 27 ? env.around(D.id, q, W0 + far + 17) : all).filter((o) => o.far < W0 + far + 17),
      I = O.filter((o) => o.far < W0 + 3);
    const foot = (d, r) =>
        env.foot(Math.abs(d) < W0 + 0.5 ? I : O, q.x + ux * d, q.z + uz * d, Math.max(r, halfOf(r)), top, own),
      wide = (b - a) * cs,
      hcN = clamp(0.9 + wide * 0.05, 1.05, 2) * Math.sqrt(tall),
      foreign = O.some(
        (o) =>
          o.t === T.ROAD || o.t === T.TRACK || o.t === T.CUT || (o.t === T.DECK && !own.has(o.rail ? o.line : o.id)),
      ),
      rooms = new Map(),
      lowU = under.length ? Math.min(...under.map((o) => o.y - dep(o))) : 0,
      highU = under.length ? Math.max(...under.map((o) => o.y)) : 0;
    /** Crosshead from x0 to x1: its height, or integrated into the deck when there is no headroom below it. */
    const head = (x0, x1, h, r) => {
      h = Math.min(h, hMax);
      let need = -1e9;
      const P = (d) => [q.x + ux * d, q.z + uz * d];
      if (foreign)
        for (let k = Math.floor(x0 / 1.2 + 0.3); k <= x1 / 1.2 + 0.7; k++)
          need = Math.max(
            need,
            rooms.has(k) ? rooms.get(k) : (rooms.set(k, env.headroom(O, ...P(k * 1.2), yS, own)), rooms.get(k)),
          );
      let lo = under.length ? Math.max(need, highU + 4.7) : need,
        av = top - lo,
        o;
      const low = { need };
      if (under.length) {
        const u = lowU - SEAT - need;
        if (u < 0.8) return null;
        low.hl = Math.min(hcN, u);
      }
      if (av >= h) o = { hc: h, c: 0, slack: Math.min(9, av - h) };
      else if (av >= Math.min(0.9, h)) o = { hc: av, c: 0.25, slack: 0 };
      else if (lo <= yU - 0.22) o = { int: 1, hc: yS - yU - LIP - 0.12 + 0.22, c: 0.8, slack: yU - 0.22 - lo };
      else o = { int: 1, hc: yS - yU - LIP - 0.12 + 0.22, c: 2 + (lo - yU) * 1.5, slack: 0 };
      const y1 = o.int ? yS - LIP - 0.12 : top,
        y0 = y1 - o.hc,
        hf = halfOf(r) * 1.12,
        A = P(x0),
        B = P(x1);
      if (foreign && env.beamHits(O, ...A, ...B, hf, y0, y1, own)) return null;
      if (under.length && env.beamHits(O, ...A, ...B, hf, lowU - SEAT - low.hl, lowU - SEAT, own)) return null;
      return { ...o, ...low, y1 };
    };
    let best = null;
    const put = (cost, k, cols, r, x0, x1, h) => {
        if (!(cost < Infinity) || (best && best.c <= cost)) return;
        const H = head(x0, x1, h, r);
        if (!H || (best && best.c <= cost + H.c)) return;
        const yb = Math.min(...cols.map((d) => H.y1 - H.hc - env.H.at(q.x + ux * d, q.z + uz * d)));
        if (yb < 0.35) return;
        best = { ...H, c: cost + H.c, k, cols, r, x0, x1, q, phi, ux, uz, list, under, hs, yS, yU, lowU };
      },
      base = Math.abs(phi) * 1.2,
      w1 = clamp(hs * 0.56, 0, 9);
    if (!under.length) {
      if (hs <= 17)
        for (const [m, w] of this.medians(I, q, ux, uz, a, b)) {
          const r = Math.min(big, w / 2 - 0.38),
            e = Math.abs(m - c);
          if (r >= 0.68 && e <= hs * 0.42 + 0.6)
            put(
              base + e * 0.22 + (big - r) * 0.5 + (hs > 10.5 ? 0.5 + (hs - 10.5) * 0.05 : 0) + foot(m, r),
              'single',
              [m],
              r,
              a + 0.45,
              b - 0.45,
              hcN * 1.3,
            );
        }
      if (hs <= 13)
        for (let d = 0; d <= Math.min(hs * 0.32, 3.2); d += 0.5) {
          for (const x of d ? [c + d, c - d] : [c])
            put(
              base + d * 0.5 + (hs > 10.5 ? 0.6 : 0) + foot(x, big),
              'single',
              [x],
              big,
              a + 0.45,
              b - 0.45,
              hcN * 1.25,
            );
          if (best && best.c < base + d * 0.5 + 0.3) break;
        }
      if (best && best.c < base + 0.3) return best;
      if (hs > 4.2)
        for (const w of [w1, w1 * 0.75, w1 * 1.3, w1 * 1.6]) {
          if (w < 2.6 || w > hs - thin - 0.3 || (best && best.c < base + 0.62)) continue;
          for (const o of [0, 1, -1, 2, -2]) {
            if (Math.abs(o) + w > hs - thin) continue;
            const f = foot(c - w + o, thin);
            if (f < Infinity)
              put(
                base + 0.45 + Math.abs(o) * 0.15 + Math.abs(w - w1) * 0.05 + f + foot(c + w + o, thin),
                'twin',
                [c - w + o, c + w + o],
                thin,
                a + 0.5,
                b - 0.5,
                hcN,
              );
          }
        }
    }
    // one strong column beside the deck: its head reaches out under it like a bracket
    if (!under.length && hs < 9 && (!best || best.c > 2.4))
      for (let d = Math.max(1, hs * 0.32); d <= hs + 4; d += 0.5)
        for (const x of [c + d, c - d]) {
          const r = big * 1.2;
          put(
            base + 1.9 + d * 0.13 + foot(x, r),
            'single',
            [x],
            r,
            Math.min(x - r, a + 0.5),
            Math.max(x + r, b - 0.5),
            hcN * 1.25 + d * 0.04,
          );
        }
    if (!best || best.c > 1.6) {
      for (const thin of [thin0, 0.68]) {
        if (thin === 0.68 && (thin0 < 0.75 || (best && best.c < 3))) break;
        const ua = under.length ? Math.min(...under.map((u) => u.a)) - thin - 0.75 : 1e9,
          ub = under.length ? Math.max(...under.map((u) => u.b)) + thin + 0.75 : -1e9,
          lo = Math.min(ua, c - Math.max(1.6, hs * 0.3)),
          hi = Math.max(ub, c + Math.max(1.6, hs * 0.3)),
          side = (from, dir) => {
            const o = [];
            for (let d = 0; d < hs + 15 + far && o.length < 5; d += 0.5) {
              const x = from + dir * d,
                f = foot(x, thin);
              if (f < Infinity && !(o.length && o[o.length - 1][1] <= f + 0.05)) o.push([x, f]);
            }
            return o;
          },
          A = side(lo, -1),
          B = side(hi, 1);
        for (const [l, fl] of A)
          for (const [r, fr] of B) {
            const w = r - l;
            if (w > 40 + far) continue;
            const x0 = Math.min(l - thin, a + 0.5),
              x1 = Math.max(r + thin, b - 0.5),
              out = Math.max(0, a - l) + Math.max(0, r - b);
            let cols = [l, r],
              add = 0;
            if (w > 24) {
              let m = null;
              for (let d = 0; d < w * 0.16 && m === null; d += 0.5)
                for (const x of [(l + r) / 2 + d, (l + r) / 2 - d])
                  if (foot(x, thin) < 0.8) {
                    m = x;
                    break;
                  }
              if (m !== null) cols = [l, m, r];
              else add = (w - 24) * 0.12;
            }
            put(
              base + (under.length ? 0.1 : 1) + out * 0.09 + add + fl + fr,
              'portal',
              cols,
              thin,
              x0,
              x1,
              hcN * (w > 40 ? 1.5 : w > 18 ? 1.2 : 1),
            );
          }
      }
    }
    return best;
  }
  /** Medians of roads that run along below a section: [[offset, width]...]. */
  medians(O, q, ux, uz, a, b) {
    const o = [];
    for (const r of O) {
      if (r.t !== T.ROAD || !(r.med >= 2)) continue;
      const dx = r.bx - r.ax,
        dz = r.bz - r.az,
        den = ux * dz - uz * dx,
        l = Math.hypot(dx, dz) || 1;
      if (Math.abs(den) < l * 0.8) continue;
      const wx = r.ax - q.x,
        wz = r.az - q.z,
        d = (wx * dz - wz * dx) / den,
        k = (wx * uz - wz * ux) / den;
      if (k < 0 || k > 1 || d < a + 0.5 || d > b - 0.5 || o.some((v) => Math.abs(v[0] - d) < 0.2)) continue;
      o.push([d, r.med]);
    }
    return o;
  }
  /** Skew angles worth a try: heads that run along the road, track or river below. */
  skews(q) {
    const o = [];
    for (const r of this.env.near(q.x, q.z, 12)) {
      if (r.t !== T.ROAD && r.t !== T.TRACK && r.t !== T.CUT && r.t !== T.RIVER) continue;
      const l = Math.hypot(r.bx - r.ax, r.bz - r.az) || 1;
      let hx = (r.bx - r.ax) / l,
        hz = (r.bz - r.az) / l;
      const n = Math.hypot(q.vx, q.vz) || 1,
        lx = q.vx / n,
        lz = q.vz / n;
      let c = hx * lx + hz * lz;
      if (c < 0) {
        c = -c;
        hx = -hx;
        hz = -hz;
      }
      const p = Math.asin(clamp(hx * q.dx + hz * q.dz, -1, 1));
      if (c < 0.7 || Math.abs(p) < 0.12 || o.some((v) => Math.abs(v - p) < 0.12)) continue;
      o.push(p);
      if (o.length > 1) break;
    }
    return o;
  }

  /** Places along a row where a support may stand, one every STEP metres. */
  sections(ch) {
    const env = this.env,
      M = Math.max(1, Math.round(ch.L / STEP)),
      S = [];
    for (let k = 0; k < M; k++) {
      const s = ((k + 0.5) * ch.L) / M,
        x = this.at(ch, s);
      S.push({
        s,
        x,
        edge: Math.min(x.ls, x.D.f.L - x.ls),
        solid: x.q.y - env.H.at(x.q.x, x.q.z) < this.info.get(x.D.id).st.depth + 1.1,
        c: Infinity,
      });
    }
    return S;
  }
  /** Finds the best support for the places from..to of a row. */
  rate(ch, S, from, to) {
    for (let k = from; k < to; k++) {
      const u = S[k];
      u.b = null;
      u.carried = 0;
      if (u.solid || [1, 2].some((d) => S[k - d]?.solid || S[k + d]?.solid)) continue;
      let b = this.support(u.x.D, u.x.q);
      if (b?.carried) {
        u.carried = 1;
        continue;
      }
      if (!b || b.c > 0.9)
        for (const p of this.skews(u.x.q)) {
          const v = this.support(u.x.D, u.x.q, p);
          if (v && !v.carried && (!b || v.c < b.c)) b = v;
        }
      if (!b || b.c > 2.8) {
        const v = this.support(u.x.D, u.x.q, 0, true);
        if (v && (!b || v.c + 1 < b.c)) {
          b = v;
          b.c += 1;
        }
      }
      u.b = b;
    }
  }
  /** A support as plain data for the way between threads, and back. */
  strip(b) {
    const o = (l) => l.map((q) => [q.D.id, q.s, q.d, q.w, q.fw ? 1 : 0, q.y]);
    return [
      b.c,
      b.k,
      b.cols,
      b.r,
      b.x0,
      b.x1,
      b.hc,
      b.int ? 1 : 0,
      b.slack,
      b.y1,
      b.hl ?? 0,
      b.phi,
      b.ux,
      b.uz,
      b.hs,
      b.yS,
      b.yU,
      b.lowU,
      o(b.list),
      o(b.under),
    ];
  }
  revive(v, x) {
    const o = (l) =>
      l.map(([id, s, d, w, fw, y]) => {
        const D = this.env.decks.get(id);
        return { D, e: D.e, s, d, w, fw: !!fw, y };
      });
    return {
      c: v[0],
      k: v[1],
      cols: v[2],
      r: v[3],
      x0: v[4],
      x1: v[5],
      hc: v[6],
      int: v[7],
      slack: v[8],
      y1: v[9],
      hl: v[10],
      phi: v[11],
      ux: v[12],
      uz: v[13],
      hs: v[14],
      yS: v[15],
      yU: v[16],
      lowU: v[17],
      list: o(v[18]),
      under: o(v[19]),
      q: x.q,
    };
  }
  /** Supports of a row of viaduct edges. pre: rated places from the worker threads (0 = carried by another row, null = no place). */
  viaduct(ch, pre = null) {
    const env = this.env,
      rule = (s) => {
        const q = this.at(ch, s),
          st = this.info.get(q.D.id).st;
        return RULE[st.ramp ? 'ramp' : st.kind === 'box' ? 'box' : 'girder'];
      },
      fixed = [];
    for (const { D, off, rev } of ch.list)
      for (const s of this.fixed.get(D.id) || []) fixed.push({ s: off + (rev ? D.f.L - s : s), must: 1, c: 0 });
    fixed.sort((a, b) => a.s - b.s);
    const S = this.sections(ch);
    if (pre)
      S.forEach((u, k) => {
        const v = pre[k];
        if (v === 0) u.carried = 1;
        else if (v) {
          u.b = this.revive(v, u.x);
          u.c = u.b.c;
        }
      });
    else this.rate(ch, S, 0, S.length);
    S.forEach((u, k) => {
      if (u.solid) {
        u.c = 0;
        return;
      }
      const b = u.b;
      if (b && pre && env.clash(b.q, b.ux, b.uz, b.cols, b.r, b.x0, b.x1, halfOf(b.r), b.y1 - b.hc, b.y1)) {
        this.rate(ch, S, k, k + 1);
        this.stats.again = (this.stats.again || 0) + 1;
      }
      u.c = u.b ? u.b.c + (u.edge < 1.2 ? 0.2 : 0) : Infinity;
    });
    const solve = () =>
      row(
        [...S.filter((u) => u.c < Infinity), ...fixed].sort((a, b) => a.s - b.s),
        [0, ch.ends[0]],
        [ch.L, ch.ends[1]],
        rule,
      );
    let P = solve();
    // stretches beside a finished row that gave no support here: own columns below the own deck
    const holes = () => {
      const o = [];
      let p = 0;
      for (const q of [...P, { s: ch.L }]) {
        if (q.s - p > 72) o.push([p, q.s]);
        p = q.s;
      }
      return o;
    };
    let again = false;
    for (const [a, b] of holes())
      for (const u of S)
        if (u.s > a && u.s < b && u.carried) {
          const v = this.support(u.x.D, u.x.q, 0, true);
          if (v) {
            u.b = v;
            u.c = v.c + 1.5;
            again = true;
          }
        }
    if (again) P = solve();
    // still nothing for more than 90 m: portals of up to 54 m across everything below
    again = false;
    for (const [a, b] of holes())
      if (b - a > 90)
        for (const u of S)
          if (u.s > a && u.s < b && !(u.c < Infinity)) {
            let v = null;
            for (const p of [0, ...this.skews(u.x.q)])
              for (const f of [false, true]) {
                const t = this.support(u.x.D, u.x.q, p, f, 14);
                if (t && !t.carried && (!v || t.c < v.c)) v = t;
              }
            if (v) {
              u.b = v;
              u.c = v.c + 1;
              again = true;
              this.stats.wide = (this.stats.wide || 0) + 1;
            }
          }
    if (again) P = solve();
    ch.row = P;
    const sup = [ch.ends[0] === 'sup' ? 0 : null, ...P.map((p) => p.s), ch.ends[1] === 'sup' ? ch.L : null].filter(
      (v) => v !== null,
    );
    ch.sup = sup;
    P.forEach((p, i) => {
      if (!p.b) return;
      const prev = i ? P[i - 1].s : 0,
        nx = i < P.length - 1 ? P[i + 1].s : ch.L,
        l = Math.max(P[i - 1]?.solid ? 0 : p.s - prev, P[i + 1]?.solid ? 0 : nx - p.s);
      this.build(ch, p, l, Math.min(p.s - prev, nx - p.s));
    });
  }
  /** Turns a chosen support into a record, tells the other decks on it and thickens long girders above it. */
  build(ch, p, span, short) {
    const env = this.env,
      b = p.b,
      me = this.info.get(p.x.D.id),
      dmin = Math.min(...b.list.map((o) => this.info.get(o.e.id).st.depth)),
      q = b.q,
      m = (b.x0 + b.x1) / 2,
      x = q.x + b.ux * m,
      z = q.z + b.uz * m,
      len = Math.min(clamp(span * 0.32, 8, 26), short * 0.92);
    let ex = clamp((span - 21 * dmin) * 0.045, 0, 1.3);
    if (b.under.length || ex < 0.12 || len < 6 || me.hang) ex = 0;
    if (ex) {
      ex = Math.min(ex, b.slack);
      for (const d of [-1, 1])
        for (let t = 2.5; t < len; t += 3) {
          const c = this.at(ch, clamp(p.s + d * t, 0, ch.L)),
            O = env.near(c.q.x, c.q.z, 16),
            own = new Set(b.list.map((o) => o.e.id));
          for (const { D } of ch.list) own.add(D.id);
          const need = env.headroom(O, c.q.x, c.q.z, c.q.y, own);
          if (need > -1e8)
            ex = Math.min(ex, Math.max(0, (c.q.y - this.info.get(c.D.id).st.depth - need) / (1 - t / len) ** 2));
        }
      ex = Math.floor(ex * 100) / 100;
      if (ex < 0.12) ex = 0;
    }
    const y1 = b.int ? b.y1 : b.y1 - ex,
      yBot = b.y1 - b.hc - ex,
      hf = halfOf(b.r),
      O = env.near(x, z, b.hs + 24),
      yaw = Math.atan2(-b.uz, b.ux),
      own = new Set([...b.list, ...b.under].map((o) => o.e.id)),
      legs = b.cols.map((d) => {
        const lx = q.x + b.ux * d,
          lz = q.z + b.uz * d,
          w = env.water(lx, lz, O),
          g = env.ground(lx, lz, O, yBot);
        const road = O.some((o) => o.t === T.ROAD && near(o, lx, lz) < o.half + b.r + 2.4),
          f = (road ? 1 : 0) | (g.road ? 2 : 0) | (w && g.y < w.level ? 4 : 0);
        return { d: d - m, x: lx, z: lz, y: g.y, f: f | this.room(O, lx, lz, b, g, f, own), w: f & 4 ? w.level : null };
      });
    if (Math.min(...legs.map((l) => yBot - l.y)) < 0.1) return; // the ground of the block reaches the head: the deck lies on it
    const bears = (list, lift) =>
        list.flatMap((o) => {
          const st = this.info.get(o.e.id).st,
            D = o.D,
            B = webs(D, st),
            y = o.y - st.depth - (st.kind === 'box' ? 0 : 0.09) - lift;
          return B.map((w) => [r2(o.d - m + (o.fw ? 1 : -1) * w * o.w), r2(y)]);
        }),
      wl = legs.find((l) => l.w !== null)?.w;
    const rec = {
      x: r2(x),
      z: r2(z),
      yaw: r3(yaw),
      k: b.k,
      w: r2(b.x1 - b.x0),
      d: r2(2 * hf * 1.12),
      y0: r2(Math.min(...legs.map((l) => l.y))),
      y1: r2(y1),
      h: r2(b.int ? b.hc + ex : b.hc),
      legs: legs.map((l) => {
        const v = l.w === null ? env.drop(l.x, l.z, b.r, l.y) : 0;
        return [r2(b.ux * l.d), r2(b.uz * l.d), r2(b.r), r2(l.y), l.f, ...(v ? [v] : [])];
      }),
      own: p.x.D.id,
      s: ['rect', 'flare', 'steel', 'round'].indexOf(me.st.pier),
      c: me.st.paint,
    };
    if (b.int) rec.int = 1;
    else rec.b = bears(b.list, ex);
    if (wl !== undefined) rec.wl = r2(wl);
    if (b.under.length) rec.u = { y1: r2(b.lowU - SEAT), h: r2(b.hl), b: bears(b.under, 0) };
    this.piers.push(rec);
    for (const l of legs) env.leg(l.x, l.z, Math.max(b.r, hf), y1);
    env.beam(q.x + b.ux * b.x0, q.z + b.uz * b.x0, q.x + b.ux * b.x1, q.z + b.uz * b.x1, hf * 1.12, yBot);
    if (b.under.length)
      env.beam(
        q.x + b.ux * b.x0,
        q.z + b.uz * b.x0,
        q.x + b.ux * b.x1,
        q.z + b.uz * b.x1,
        hf * 1.12,
        b.lowU - SEAT - b.hl,
      );
    for (const o of [...b.list, ...b.under]) {
      if (o.D !== p.x.D) (this.fixed.get(o.e.id) || this.fixed.set(o.e.id, []).get(o.e.id)).push(o.s);
      if (ex && b.list.includes(o)) this.thicken(o.e.id, o.s, ex, len);
    }
  }
  /** What fits beside a foot: 8 a fence or hedge all around, 16 and 32 posts before and behind it. */
  room(O, x, z, b, g, f, own) {
    if (f & 4) return 0;
    const env = this.env,
      px = -b.uz,
      pz = b.ux,
      hf = halfOf(b.r),
      ok = (u, v, r) => {
        const X = x + b.ux * u + px * v,
          Z = z + b.uz * u + pz * v;
        return (
          env.foot(O, X, Z, r, g.y + 1.2, own, 1) < 0.3 &&
          Math.abs(env.ground(X, Z, O, g.y + 2).y - g.y) < 0.35 &&
          !env.water(X, Z, O)
        );
      };
    if (f & 1)
      return (ok(0, hf + 1.0, 0.75) && ok(b.r * 0.6, hf + 1, 0.2) ? 16 : 0) | (ok(0, -hf - 1.0, 0.75) ? 32 : 0);
    if (f & 2) return 0;
    const W = b.r + 1.35,
      D = hf + 1.35;
    for (const u of [-W, 0, W]) for (const v of [-D, 0, D]) if ((u || v) && !ok(u, v, 0.35)) return 0;
    return 8;
  }
  /** Notes a deeper girder: ex metres at arc ls of an edge, fading out over len metres, on this edge and the next ones of its row. */
  thicken(id, ls, ex, len) {
    const pl = this.place.get(id);
    if (!pl) return;
    const [ch, s] = this.arc(id, ls);
    for (const { D, off, rev } of ch.list) {
      if (s + len < off || s - len > off + D.f.L) continue;
      (this.haunch.get(D.id) || this.haunch.set(D.id, []).get(D.id)).push([
        r2(rev ? D.f.L - (s - off) : s - off),
        r2(ex),
        r2(len),
      ]);
    }
  }

  // ---------------------------------------------------------------------------------------------- street bridges
  /** Wall pier across a bridge at a section: { c, yaw, len } or null. */
  wall(D, q, th, own) {
    const env = this.env,
      n = Math.hypot(q.vx, q.vz) || 1;
    let ux = q.vx / n,
      uz = q.vz / n,
      W = D.hL + D.hR,
      len = W * 0.86;
    const mid = (D.hL - D.hR) / 2,
      x = q.x + q.vx * mid,
      z = q.z + q.vz * mid,
      O = env.near(x, z, W / 2 + 12),
      w = env.water(x, z, O);
    if (w && (w.dx || w.dz)) {
      const l = Math.hypot(w.dx, w.dz);
      let dx = w.dx / l,
        dz = w.dz / l,
        cs = dx * ux + dz * uz;
      if (cs < 0) {
        cs = -cs;
        dx = -dx;
        dz = -dz;
      }
      if (cs > 0.62) {
        ux = dx;
        uz = dz;
        len = (W * 0.84) / cs;
      }
    }
    let c = 0;
    const m = Math.max(2, Math.ceil(len / 2)),
      top = q.y - 1.2;
    for (let i = 0; i <= m; i++) {
      const d = (i / m - 0.5) * len,
        f = env.foot(O, x + ux * d, z + uz * d, th / 2 + 0.1, top, own);
      if (f === Infinity) return null;
      c = Math.max(c, f);
    }
    if (
      top -
        Math.max(env.H.at(x + ux * len * 0.5, z + uz * len * 0.5), env.H.at(x - ux * len * 0.5, z - uz * len * 0.5)) <
        1.2 &&
      !w
    )
      return null;
    const g = env.H.at(x, z);
    return {
      c: w ? c * 0.5 : c,
      yaw: Math.atan2(-uz, ux),
      len,
      x,
      z,
      ux,
      uz,
      y0: Math.min(g, ...[-0.4, 0.4].map((k) => env.H.at(x + ux * len * k, z + uz * len * k))),
      wl: w ? w.level : null,
    };
  }
  /** Supports of a row of bridges of one type. Returns nothing, notes places per edge in this.spots. */
  bridge(ch) {
    const T0 = this.typeOf(ch.list[0].D),
      U = RULE[T0 === 'girder' ? 'bridge' : T0],
      one = (D) => (T0 === 'canal' ? D.f.L <= 46 : false);
    this.spots ||= new Map();
    for (const { D } of ch.list) this.spots.set(D.id, { p: [], y: [], t: undefined });
    const own = new Set(ch.list.map((q) => q.D.id)),
      th = { arch: 2.4, truss: 2.2, cable: 1.7 }[T0] || 1.7;
    if (T0 === 'suspension') return;
    if (T0 === 'cable') {
      for (const { D } of ch.list) this.cable(D, own);
      return;
    }
    const M = Math.max(1, Math.round(ch.L / 1.5)),
      S = [];
    for (let k = 0; k < M; k++) {
      const s = ((k + 0.5) * ch.L) / M,
        x = this.at(ch, s),
        b = this.wall(x.D, x.q, th, own);
      if (b) S.push({ s, x, b, c: b.c });
    }
    if (ch.L > U.hi)
      for (let k = 0; k < M; k += 2) {
        const s = ((k + 0.5) * ch.L) / M;
        if (S.some((u) => Math.abs(u.s - s) < 4)) continue;
        const x = this.at(ch, s),
          b = this.support(x.D, x.q, 0, true);
        if (b) S.push({ s, x, gate: b, c: b.c + 1.5 });
      }
    S.sort((a, b) => a.s - b.s); // frames where no wall fits
    const joints =
      T0 === 'girder'
        ? []
        : ch.list
            .slice(1)
            .map((q) => q.off)
            .filter((o) => {
              const k = ch.list.findIndex((q) => q.off === o);
              return !(one(ch.list[k].D) && ch.list[k].D.f.L < 1);
            })
            .map((s) => {
              const x = this.at(ch, s),
                b = this.wall(x.D, x.q, th, own);
              return b ? { s, x, b, c: 0, must: 1 } : null;
            })
            .filter(Boolean);
    let P;
    const single = ch.L <= (T0 === 'canal' ? 46 : T0 === 'arch' ? 138 : T0 === 'truss' ? 112 : 62) && !joints.length;
    if (single) P = [];
    else
      P = row(
        [...S.filter((u) => !joints.some((j) => Math.abs(j.s - u.s) < 1)), ...joints].sort((a, b) => a.s - b.s),
        [0, 'sup'],
        [ch.L, 'sup'],
        () => U,
      );
    ch.sup = [0, ...P.map((p) => p.s), ch.L];
    ch.type = T0;
    for (const p of P) {
      if (p.gate) this.build(ch, { ...p, b: p.gate }, 0, 0);
      else this.wallRec(p.b, p.x.D, p.x.q, th);
      for (const { D, off, rev } of ch.list) {
        const t = p.s - off,
          ls = rev ? D.f.L - t : t;
        if (t < -70 || t > D.f.L + 70) continue;
        const o = this.spots.get(D.id),
          mine = p.x.D === D && p.b ? 1 : 0;
        o.p.push([r2(clamp(ls, -70, D.f.L + 70)), mine, ...(mine ? [r3(p.b.yaw), r2(p.b.len)] : [])]);
      }
    }
    const m = Math.max(...ch.sup.slice(1).map((s, i) => s - ch.sup[i]));
    for (const { D } of ch.list) {
      const o = this.spots.get(D.id);
      o.p.sort((a, b) => a[0] - b[0]);
      if (T0 === 'girder') o.m = r2(m);
    }
  }
  typeOf(D) {
    const b = D.e.br;
    return ['girder', 'arch', 'truss', 'cable', 'suspension', 'canal'].includes(b) ? b : 'girder';
  }
  wallRec(b, D, q, th) {
    const l = b.len / 2;
    this.piers.push({
      x: r2(b.x),
      z: r2(b.z),
      yaw: r3(b.yaw),
      k: 'wall',
      w: r2(b.len),
      d: th,
      y0: r2(b.y0),
      y1: r2(q.y - 1.2),
      legs: [-1, -0.5, 0, 0.5, 1].map((i) => [r2(b.ux * i * l), r2(b.uz * i * l), th / 2]),
      own: D.id,
      ...(b.wl !== null ? { wl: r2(b.wl) } : {}),
    });
    this.env.beam(b.x - b.ux * l, b.z - b.uz * l, b.x + b.ux * l, b.z + b.uz * l, th / 2, -1e3);
  }
  /** Pylons of a cable-stayed bridge beside the deck, moved off roads and tracks, and the piers of its side spans. */
  cable(D, own) {
    const env = this.env,
      { e, f } = D,
      L = f.L,
      two = L > 230,
      S0 = two ? [0.23, 0.77] : [hash01(e.id, 5, 3) < 0.5 ? 0.5 : 0.4],
      main = two ? L * 0.54 : L * 0.5,
      H = clamp(main * (two ? 0.27 : 0.4), 16, 95),
      lw = clamp(H * 0.03, 0.9, 1.9),
      xl = D.hL + 0.42 + 0.95 + 0.55 + lw,
      xr = -D.hR - 0.42 - 0.95 - 0.55 - lw,
      o = this.spots.get(D.id);
    o.t = [];
    for (const k of S0) {
      let best = null;
      for (let d = 0; d <= L * 0.14 && !best; d += 1.5)
        for (const s of d ? [k * L + d, k * L - d] : [k * L]) {
          const q = at(f, s),
            n = Math.hypot(q.vx, q.vz),
            O = env.near(q.x, q.z, 40),
            c = [xl, xr].map((v) => env.foot(O, q.x + (q.vx / n) * v, q.z + (q.vz / n) * v, lw * 1.2, q.y, own));
          if (c[0] + c[1] < Infinity) {
            best = { s, q, n, O };
            break;
          }
        }
      if (!best) {
        this.stats.noPylon = (this.stats.noPylon || 0) + 1;
        const s = k * L;
        o.t.push(r2(s));
        continue;
      }
      const { q, n } = best;
      o.t.push(r2(best.s));
      const ux = q.vx / n,
        uz = q.vz / n,
        m = (xl + xr) / 2,
        legs = [xl, xr].map((v) => [
          r2(ux * (v - m)),
          r2(uz * (v - m)),
          r2(lw),
          r2(env.ground(q.x + ux * v, q.z + uz * v, best.O).y),
        ]),
        wl = env.water(q.x, q.z, best.O);
      this.piers.push({
        x: r2(q.x + ux * m),
        z: r2(q.z + uz * m),
        yaw: r3(q.yaw),
        k: 'pylon',
        w: r2(xl - xr + 2 * lw),
        d: r2(2 * lw),
        y0: Math.min(legs[0][3], legs[1][3]),
        y1: r2(q.y - 1.9),
        legs,
        own: e.id,
        ...(wl ? { wl: r2(wl.level) } : {}),
      });
      for (const l of legs) env.leg(q.x + ux * m + l[0], q.z + uz * m + l[1], lw, 1e3);
    }
    const n = Math.max(1, Math.round(L / 60));
    if (!two || o.t[0] > 70)
      for (let k = 1; k < n; k++) {
        const s0 = (k * L) / n;
        if (o.t.some((t) => Math.abs(t - s0) < 38) || (two && s0 > o.t[0] && s0 < o.t[1])) continue;
        for (let d = 0; d < 16; d += 1.5) {
          let ok = false;
          for (const s of d ? [s0 + d, s0 - d] : [s0]) {
            if (o.t.some((t) => Math.abs(t - s) < 28)) continue;
            const q = at(f, s),
              b = this.wall(D, q, 1.7, own);
            if (b) {
              this.wallRec(b, D, q, 1.7);
              o.p.push([r2(s), 1, r3(b.yaw), r2(b.len)]);
              ok = true;
              break;
            }
          }
          if (ok) break;
        }
      }
    o.p.sort((a, b) => a[0] - b[0]);
    ch0(this, D, o);
  }
  /** Column below an elevated junction. */
  node(n) {
    const env = this.env,
      E = n.edges.map((i) => this.g.edges[i]),
      own = new Set(n.edges),
      O = env.near(n.x, n.z, 30).filter((o) => !(o.t === T.POLY && o.n === n.id)),
      w = env.water(n.x, n.z, O);
    if (n.y - env.H.at(n.x, n.z) < 2 && !w) return null;
    const lim = Math.min(6, 0.8 * Math.max(...E.map((e) => e.w / 2 + Math.max(e.swL || 0, e.swR || 0)))) * 0.745 - 1.45;
    for (let d = 0; d <= Math.max(0, lim); d += 0.5)
      for (let a = 0; a < (d ? 12 : 1); a++) {
        const x = n.x + Math.cos((a * Math.PI) / 6) * d,
          z = n.z + Math.sin((a * Math.PI) / 6) * d;
        if (env.foot(O, x, z, 1.5, n.y - 1.2, own) < Infinity) {
          const y = env.ground(x, z, O, n.y - 2).y;
          env.leg(x, z, 1.4, n.y);
          return {
            x: r2(x),
            z: r2(z),
            yaw: 0,
            k: 'node',
            w: 2.8,
            d: 2.8,
            y0: r2(y),
            y1: r2(n.y - 1.2),
            legs: [[0, 0, 1.4, r2(y), 0]],
            own: n.id,
          };
        }
      }
    return null;
  }
}
const ch0 = (R0, D, o) => {
  const c = R0.place.get(D.id).ch;
  c.sup = [0, ...o.t, ...o.p.map((p) => p[0]), D.f.L].sort((a, b) => a - b);
  c.type = 'cable';
};
const near = (o, x, z) => {
  const dx = o.bx - o.ax,
    dz = o.bz - o.az,
    t = clamp(((x - o.ax) * dx + (z - o.az) * dz) / (dx * dx + dz * dz || 1), 0, 1);
  return Math.hypot(x - o.ax - dx * t, z - o.az - dz * t);
};
/** Half thickness of a column along the road, for a half width r across it. */
export const halfOf = (r) => clamp(r * 1.05, 0.7, Math.max(1.25, r * 0.9));
