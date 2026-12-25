// The choice of links. Streets become a graph of possible decks: one line along each side of a street (over the sidewalk, 1.2 m off the houses), a crossing at every
// arm of a junction, more crossings between junctions on wide or long streets. Buildings, podium terraces and station halls hang on these lines with their doors.
// A tree grows from the station to the building that brings most for the metres it costs, until enough buildings are connected.
import { ROADS as R, ZONE_LIST, BFLAG } from '../../core/constants.js';
import { SpatialGrid } from '../../core/geo.js';
import { Env, FRONT, COL, leftOf } from './skywalk-env.mjs';
import { SIDES, onSide, outward, sideLen } from './skywalk-facade.mjs';

const { min, max, abs, hypot, sqrt, ceil, floor, round } = Math,
  d2 = (a, b) => hypot(a[0] - b[0], a[1] - b[1]);
export const cum = (p) => {
  const S = [0];
  for (let i = 1; i < p.length; i++) S.push(S[i - 1] + d2(p[i], p[i - 1]));
  return S;
};
/** Point at arc s of a polyline with its cumulated lengths: [x, z, dx, dz]. */
export function pt(p, S, s) {
  let i = 1;
  while (i < p.length - 1 && S[i] < s) i++;
  const l = S[i] - S[i - 1] || 1,
    t = (s - S[i - 1]) / l,
    a = p[i - 1],
    b = p[i];
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, (b[0] - a[0]) / l, (b[1] - a[1]) / l];
}
export function part(p, S, s0, s1) {
  const o = [pt(p, S, s0).slice(0, 2)];
  for (let i = 1; i < p.length - 1; i++) if (S[i] > s0 + 0.05 && S[i] < s1 - 0.05) o.push(p[i]);
  o.push(pt(p, S, s1).slice(0, 2));
  return o;
}
function project(p, S, x, z) {
  let b = 1e9,
    r = 0,
    o = null;
  for (let i = 1; i < p.length; i++) {
    const a = p[i - 1],
      c = p[i],
      dx = c[0] - a[0],
      dz = c[1] - a[1],
      l = S[i] - S[i - 1] || 1e-9,
      t = max(0, min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (l * l))),
      d = hypot(x - a[0] - dx * t, z - a[1] - dz * t);
    if (d < b) {
      b = d;
      r = S[i - 1] + l * t;
      o = [dx / l, dz / l];
    }
  }
  return { d: b, s: r, dir: o };
}
/** Fewer points, at most e off. */
export function simple(p, e) {
  if (p.length < 3) return p;
  const a = p[0],
    b = p[p.length - 1],
    l = d2(a, b) || 1;
  let k = 0,
    m = e;
  for (let i = 1; i < p.length - 1; i++) {
    const d = abs((b[0] - a[0]) * (p[i][1] - a[1]) - (b[1] - a[1]) * (p[i][0] - a[0])) / l;
    if (d > m) {
      m = d;
      k = i;
    }
  }
  return k ? [...simple(p.slice(0, k + 1), e).slice(0, -1), ...simple(p.slice(k), e)] : [a, b];
}

export const SPAN = 24;
const WIDE = { [R.TRUNK]: 4, [R.BOULEVARD]: 4, [R.AVENUE]: 4, [R.COLLECTOR]: 3.6, [R.STREET]: 3 },
  BUSY = new Set(['CBD', 'COMMERCIAL', 'VERTICAL', 'MIXED', 'WATERFRONT', 'RESORT', 'CIVIC', 'TECH']);
const FAMILY = {
  cbd_towers: 1.2,
  cbd_offices: 1,
  commercial: 1.25,
  vertical_podium: 2.2,
  hotels: 1.3,
  station_front: 1.9,
  vertical_hk: 0.85,
  res_tower: 0.75,
  civic: 0.8,
  tech: 0.7,
  shopstreet: 0.35,
  waterfront: 0.6,
  generic: 0.6,
  res_mid: 0.25,
};

export class Net {
  constructor(env, fac, area, bad) {
    this.env = env;
    this.fac = fac;
    this.area = area;
    this.bad = bad;
    this.V = [];
    this.E = [];
    this.lines = [];
    this.chains();
    this.corners();
    this.along();
    this.cross();
    this.hallWays();
    this.doors();
    this.stations();
    this.edges();
  }
  vertex(x, z, o = {}) {
    const v = { id: this.V.length, x, z, E: [], ...o };
    this.V.push(v);
    return v;
  }
  link(a, b, kind, path, cost, o = {}) {
    const key = `${kind}:${path
      .flat()
      .map((v) => round(v * 2))
      .join(',')}`;
    if (this.bad.has(key) || !Number.isFinite(cost)) return null;
    const S = cum(path),
      e = { id: this.E.length, a: a.id, b: b.id, kind, path, len: S[S.length - 1], cost, key, w: 4, ...o };
    this.E.push(e);
    a.E.push(e);
    b.E.push(e);
    return e;
  }

  // ------------------------------------------------------------------ streets
  /** Streets from junction to junction with everything measured along their middle line. */
  chains() {
    const { env } = this;
    this.J = new Map();
    this.chain = [];
    for (const n of env.A.nodes) {
      const L = n.arms
        .map((a, i) => ({ ...a, i, E: env.edge.get(a.e) }))
        .filter((a) => a.E && a.E.lvl <= 0 && a.E.st !== 'V' && a.E.st !== 'T')
        .sort((a, b) => Math.atan2(a.dz, a.dx) - Math.atan2(b.dz, b.dx) || a.i - b.i);
      if (L.length) this.J.set(n.id, { n, L, C: L.map(() => null) });
    }
    const seen = new Set();
    for (const j of this.J.values()) {
      if (j.L.length === 2) continue;
      j.L.forEach((arm, k) => {
        if (seen.has(j.n.id + ':' + arm.e)) return;
        const parts = [],
          pts = [];
        let e = arm.E,
          at = j.n.id,
          end = null,
          kb = -1,
          guard = 0;
        while (guard++ < 80) {
          const rev = (e.b === at && e.a !== at) || (e.a === at && e.b === at && false),
            p = rev ? e.p.slice().reverse() : e.p;
          parts.push({ e, rev, i0: Math.max(0, pts.length - 1) });
          for (const q of pts.length ? p.slice(1) : p) pts.push(q);
          at = rev ? e.a : e.b;
          const q = this.J.get(at);
          if (!q) break;
          kb = q.L.findIndex((a) => a.e === e.id);
          if (q.L.length !== 2) {
            end = q;
            break;
          }
          e = q.L[1 - kb].E;
          if (!e || parts.some((v) => v.e === e)) break;
        }
        seen.add(j.n.id + ':' + arm.e);
        if (end) seen.add(end.n.id + ':' + parts[parts.length - 1].e.id);
        const P = pts.map((q) => [q[0], q[2]]),
          S = cum(P),
          f = parts[0].e,
          l = parts[parts.length - 1],
          c = {
            id: this.chain.length,
            parts,
            pts,
            P,
            S,
            L: S[S.length - 1],
            a: j,
            ka: k,
            b: end,
            kb,
            cls: max(...parts.map((v) => v.e.cls)),
            wide: max(...parts.map((v) => v.e.w)),
            med: min(...parts.map((v) => v.e.med || 0)),
            ta: parts[0].rev ? f.tb : f.ta,
            tb: l.rev ? l.e.ta : l.e.tb,
            name: f.nm,
            lines: {},
          };
        c.sw = [1, -1].map((sd) => min(...parts.map((v) => (sd > 0 !== v.rev ? v.e.swL : v.e.swR) || 0)));
        c.kind = parts.find((v) => v.e.x?.kind)?.e.x.kind;
        c.tram = parts.some((v) => v.e.x?.tram);
        c.W = WIDE[c.cls] || 0;
        let g = 0;
        for (let i = 1; i < pts.length; i++) {
          const d = S[i] - S[i - 1];
          if (d > 3) g = max(g, abs(pts[i][1] - pts[i - 1][1]) / d);
        }
        c.grade = g;
        const m = pts[pts.length >> 1];
        c.zone = ZONE_LIST[env.cell('Z', m[0], m[2])]?.key;
        c.ok =
          c.W > 0 &&
          !c.kind &&
          parts.every((v) => v.e.st === 'G' && v.e.lvl === 0) &&
          g < 0.085 &&
          c.L > 12 &&
          (c.cls < R.STREET || BUSY.has(c.zone));
        c.sides = [1, -1].map((_, i) => c.ok && c.sw[i] >= 1.95);
        this.chain.push(c);
        arm.c = c;
        arm.at = 0;
        if (end) {
          end.L[kb].c = c;
          end.L[kb].at = 1;
        }
      });
    }
    // both sides of a narrow street would touch: keep the side with more front
    for (const c of this.chain)
      if (c.sides[0] && c.sides[1] && 2 * this.off(c, 0) < c.W + 2) {
        const n = [0, 0];
        for (const i of [0, 1]) {
          const q = this.offset(c, i, -4),
            S = cum(q);
          for (let s = 6; s < S[S.length - 1]; s += 12) {
            const [x, z] = pt(q, S, s),
              l = env.lotAt({ x, z, yaw: 0, w: 0.2, d: 0.2 });
            if (l) n[i] += this.worth(l);
          }
        }
        c.sides[n[0] >= n[1] ? 1 : 0] = false;
        c.front = n[0] + n[1];
      }
    // green decks: near a big station the walkway of a narrow street may take its whole width, with trees and pavilions
    if (process.env.SKY_DEBUG && this.area.decks) {
      const S = this.chain.filter((c) => c.cls === R.STREET && c.L > 45 && c.L < 150);
      console.log(
        'fronts',
        this.area.name,
        S.map((c) => c.front ?? -1)
          .sort((a, b) => b - a)
          .slice(0, 12)
          .map((v) => v.toFixed(2))
          .join(' '),
      );
    }
    if (this.area.decks)
      for (const c of this.chain
        .filter(
          (c) =>
            c.cls === R.STREET &&
            c.front > 1.5 &&
            c.L > 45 &&
            c.L < 150 &&
            2 * this.off(c, 0) + c.W > 6.5 &&
            min(...c.sw) >= 1.95,
        )
        .map((c) => {
          const m = pt(c.P, c.S, c.L / 2),
            a = pt(c.P, c.S, 0),
            b = pt(c.P, c.S, c.L);
          return {
            c,
            v: c.front / (150 + hypot(m[0] - this.area.hx, m[1] - this.area.hz)),
            straight: a[2] * b[2] + a[3] * b[3],
          };
        })
        .filter((q) => q.straight > 0.985)
        .sort((a, b) => b.v - a.v || a.c.id - b.c.id)
        .slice(0, this.area.decks)
        .map((q) => q.c)) {
        c.W = Math.floor((2 * this.off(c, 0) + c.W) * 10) / 10;
        c.deck = true;
        c.sides = [true, false];
        if (process.env.SKY_DEBUG) console.log('deck', this.area.name, c.id, c.W, c.L, c.front);
      }
  }
  half(v, sd) {
    return v.e.w / 2 + ((sd > 0 !== v.rev ? v.e.swL : v.e.swR) || 0);
  }
  off(c, i) {
    return min(...c.parts.map((v) => this.half(v, i ? -1 : 1))) - FRONT - c.W / 2;
  }
  /** Line beside a chain, `inn` metres inside of the building line (i = 0 left, 1 right). */
  offset(c, i, inn) {
    const sd = i ? -1 : 1,
      o = [];
    const P = c.P,
      n = P.length;
    let k = 0;
    for (let j = 0; j < n; j++) {
      while (k < c.parts.length - 1 && j >= c.parts[k + 1].i0) k++;
      const a = P[max(0, j - 1)],
        q = P[j],
        b = P[min(n - 1, j + 1)],
        u = [q[0] - a[0], q[1] - a[1]],
        v = [b[0] - q[0], b[1] - q[1]],
        lu = hypot(...u),
        lv = hypot(...v),
        x = (lu ? u[0] / lu : 0) + (lv ? v[0] / lv : 0),
        z = (lu ? u[1] / lu : 0) + (lv ? v[1] / lv : 0),
        l = hypot(x, z) || 1,
        N = leftOf(x / l, z / l),
        cs = lu && lv ? max(0.5, sqrt((1 + (u[0] * v[0] + u[1] * v[1]) / (lu * lv)) / 2)) : 1,
        h = ((this.half(c.parts[k], sd) - inn) * sd) / cs;
      o.push([q[0] + N[0] * h, q[1] + N[1] * h]);
    }
    return o;
  }
  /** Corner points of the junctions: where the lines of two neighbouring streets meet, between arm k and the next one clockwise from above. */
  corners() {
    for (const j of this.J.values()) {
      const { n, L } = j,
        N = L.length;
      if (N < 3 || max(abs(n.x - this.area.x), abs(n.z - this.area.z)) > this.area.r + 40) continue;
      const use = (a, i) => a.c && a.c.sides[a.at ? 1 - i : i],
        off = (a, i) => {
          const sw = i ? a.swR : a.swL;
          return use(a, i) ? a.w / 2 + sw - FRONT - a.c.W / 2 : max(a.w / 2 + 0.6, a.w / 2 + sw - FRONT - 1.5);
        }; // i: 0 left, 1 right, looking away from the node
      for (let k = 0; k < N; k++) {
        const a = L[k],
          b = L[(k + 1) % N];
        if (!use(a, 1) && !use(b, 0)) continue;
        let th = Math.atan2(b.dz, b.dx) - Math.atan2(a.dz, a.dx);
        if (th <= 0) th += 2 * Math.PI;
        const oa = off(a, 1),
          ob = off(b, 0),
          ra = [-a.dz, a.dx],
          lb = [b.dz, -b.dx];
        let p;
        if (abs(th - Math.PI) < 0.21) {
          const m = (oa + ob) / 2;
          p = [n.x + ((ra[0] + lb[0]) / 2) * m, n.z + ((ra[1] + lb[1]) / 2) * m];
        } else {
          if (th < 0.68 || th > 5.4) continue;
          const sn = Math.sin(th),
            s = (ob + oa * Math.cos(th)) / sn;
          p = [n.x + a.dx * s + ra[0] * oa, n.z + a.dz * s + ra[1] * oa];
        }
        if (hypot(p[0] - n.x, p[1] - n.z) > 42) continue;
        j.C[k] = this.vertex(p[0], p[1], { j, k, y0: n.y });
      }
    }
  }
  along() {
    for (const c of this.chain)
      for (const i of [0, 1]) {
        if (!c.sides[i]) continue;
        const A = i ? c.a.C[c.ka] : c.a.C[(c.ka + c.a.L.length - 1) % c.a.L.length],
          B = c.b ? (i ? c.b.C[(c.kb + c.b.L.length - 1) % c.b.L.length] : c.b.C[c.kb]) : null;
        if (!A || !B || A === B) continue;
        const o = this.offset(c, i, FRONT + c.W / 2),
          S = cum(o),
          s0 = project(o, S, A.x, A.z).s,
          s1 = project(o, S, B.x, B.z).s;
        if (s1 - s0 < 5) continue;
        const mid = part(o, S, s0, s1)
            .slice(1, -1)
            .filter((q) => hypot(q[0] - A.x, q[1] - A.z) > 3 && hypot(q[0] - B.x, q[1] - B.z) > 3),
          path = simple([[A.x, A.z], ...mid, [B.x, B.z]], 0.12),
          T = cum(path);
        const ln = {
          id: this.lines.length,
          c,
          i,
          path,
          S: T,
          L: T[T.length - 1],
          cuts: [
            { s: 0, v: A },
            { s: T[T.length - 1], v: B },
          ],
          w: c.W,
        };
        c.lines[i] = ln;
        this.lines.push(ln);
      }
    this.grid = new SpatialGrid(40);
    for (const ln of this.lines)
      for (let k = 1; k < ln.path.length; k++) {
        const a = ln.path[k - 1],
          b = ln.path[k];
        this.grid.insert(ln, min(a[0], b[0]) - 14, min(a[1], b[1]) - 14, max(a[0], b[0]) + 14, max(a[1], b[1]) + 14);
      }
  }
  /** Offsets (left positive, seen in direction dx, dz) from the middle of a deck along line ln where columns stand in the furniture strip: just behind the kerb first. */
  strip(ln, dx, dz) {
    const q = ln.c.sw[ln.i] - FRONT - ln.w / 2,
      a = ln.path[0],
      b = ln.path[ln.path.length - 1],
      g = (ln.i ? -1 : 1) * (dx * (b[0] - a[0]) + dz * (b[1] - a[1]) < 0 ? -1 : 1),
      o = [0.82, 1.02, 1.35].map((t) => g * (t - q));
    if (q >= 0.9) o.unshift(0);
    return o;
  }
  /** Building side distance of columns: 0.8 m, on two metre sidewalks 0.5 m. */
  tight(ln) {
    return ln.c.sw[ln.i] < 2.6 ? 0.45 : 0.8;
  }
  /** Longest stretch of a line between places for columns, for the piece s0..s1. */
  gapOf(ln, s0, s1) {
    if (!ln.ok) {
      ln.ok = [];
      for (let s = 0.5; s < ln.L; s += 1.5) {
        const [x, z, dx, dz] = pt(ln.path, ln.S, s);
        if (this.strip(ln, dx, dz).some((D) => this.env.column(x + dz * D, z - dx * D, COL, 0.5, this.tight(ln)) === 1))
          ln.ok.push(s);
      }
    }
    let p = max(-3, s0 - 12),
      g = 0;
    for (const s of ln.ok) {
      if (s < p) continue;
      if (s > s1 + 12) break;
      g = max(g, s - p);
      p = s;
    }
    return max(g, min(s1 + 12, ln.L + 3) - p);
  }
  cut(ln, s, gap = 3.7, o = {}) {
    for (const q of ln.cuts) if (abs(q.s - s) < gap) return null;
    const [x, z] = pt(ln.path, ln.S, s),
      v = this.vertex(x, z, { ln, s, ...o });
    ln.cuts.push({ s, v });
    return v;
  }

  // ------------------------------------------------------------------ crossings
  /** A place for a column close to a point (deck of width w along dir), or null. */
  spot(x, z, r = 3.4) {
    const k = round(x * 4) + ':' + round(z * 4) + ':' + r;
    const M = (this.spots ||= new Map());
    if (M.has(k)) return M.get(k);
    let best = null;
    for (let q = 0; q <= r && !best; q += 0.6) {
      const n = q ? ceil(q * 6) : 1;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * 6.2832 + q,
          X = x + Math.cos(a) * q,
          Z = z + Math.sin(a) * q;
        if (this.env.column(X, Z) === 1) {
          best = [X, Z];
          break;
        }
      }
    }
    M.set(k, best);
    return best;
  }
  cross() {
    const { env } = this,
      put = (A, B, arm, k) => {
        if (!A || !B || A === B) return;
        const l = d2([A.x, A.z], [B.x, B.z]);
        if (l < 2 || l > 46) return;
        const big = arm.w > 6.5;
        if (big) {
          const p = this.spot(A.x, A.z),
            q = this.spot(B.x, B.z);
          if (!p || !q) return;
          if (d2(p, q) > 24) return;
        }
        this.link(
          A,
          B,
          'cross',
          [
            [A.x, A.z],
            [B.x, B.z],
          ],
          (big ? 14 : 3) + l * (big ? 1.5 : 1.1),
          { c: arm.c, k, w: arm.c?.deck ? 4 : min(4, max(3, arm.c?.W || 3.6)) },
        );
      };
    for (const j of this.J.values()) {
      const N = j.L.length;
      if (N < 3) continue;
      j.L.forEach((arm, k) => {
        const c = arm.c;
        if (c?.kind || (arm.cls === R.STAIR && arm.w > 6) || arm.cls === R.RAMP || arm.cls === R.EXPRESSWAY) return;
        put(j.C[(k + N - 1) % N], j.C[k], arm, k);
      });
    }
    for (const c of this.chain) {
      const a = c.lines[0],
        b = c.lines[1];
      if (!a || !b) continue;
      const at = new Set();
      if (c.med >= 2 && c.wide > 20) {
        at.add(c.ta + 4);
        at.add(c.L - c.tb - 4);
      }
      if (c.L > 130) for (let k = 1, n = floor(c.L / 85); k <= n; k++) at.add((c.L * k) / (n + 1));
      for (const s of [...at].sort((x, y) => x - y)) {
        if (s < 8 || s > c.L - 8) continue;
        const [x, z, dx, dz] = pt(c.P, c.S, s),
          N = leftOf(dx, dz),
          hit = [a, b].map((ln, i) => {
            const p = project(ln.path, ln.S, x + N[0] * 12 * (i ? -1 : 1), z + N[1] * 12 * (i ? -1 : 1));
            return p.s;
          });
        if ([a, b].some((ln, i) => hit[i] < 7 || hit[i] > ln.L - 7)) continue;
        const pa = pt(a.path, a.S, hit[0]),
          pb = pt(b.path, b.S, hit[1]),
          p = this.spot(pa[0], pa[1]),
          q = this.spot(pb[0], pb[1]);
        if (!p || !q) continue;
        const m = d2(p, q);
        let med = null;
        if (m > 24) {
          if (c.med < 2 || env.column(x, z, 0.35) !== 2) continue;
          med = [x, z];
        }
        const va = this.cut(a, hit[0], 6),
          vb = va && this.cut(b, hit[1], 6);
        if (vb)
          this.link(
            va,
            vb,
            'cross',
            [
              [va.x, va.z],
              [vb.x, vb.z],
            ],
            26 + d2(pa, pb) * 1.4,
            { c, w: c.W, med, mid: 1 },
          );
      }
    }
  }

  // ------------------------------------------------------------------ buildings
  /** What a building brings: floor space, use, distance to the stations. */
  worth(l) {
    const a = this.fac.reg.byId.get(l.arch),
      f = l.use ? 0 : (FAMILY[a?.family] ?? 0);
    if (!f || (l.h < 9.5 && a.family !== 'vertical_podium') || (a.zones && Object.keys(a.zones).length === 0)) return 0;
    const g = (l.w * l.d * l.floors) / 1000;
    let near = 0;
    for (const s of this.env.A.stations)
      near = max(near, Math.exp(-hypot(s.x - l.x, s.z - l.z) / 260) * (s.lineKind === 'tram' ? 0.4 : 1));
    return f * (14 + 13 * Math.log2(1 + g)) * (0.75 + 0.6 * near);
  }
  doors() {
    const { env, area } = this,
      C = [];
    for (const l of env.A.lots) {
      if (l.w < 11 || l.d < 8 || hypot(l.x - area.x, l.z - area.z) > area.r + 60) continue;
      let p = this.worth(l);
      if (p <= 14) continue;
      const w = this.ways.find((q) => q.lot.id === l.id);
      if (w) p += 60 + 15 * w.hall.rank;
      C.push([p, l]);
    }
    C.sort((a, b) => b[0] - a[0] || a[1].id - b[1].id);
    this.B = [];
    let tested = 0;
    for (const [prize, l] of C) {
      if (this.B.length > 5 * area.n + 30 || tested > 9 * area.n + 60) break;
      const docks = this.fac.docks(l),
        D = [],
        sides = (l.flags & BFLAG.INNER ? [] : ['f']).concat(
          docks.length ? [] : [...(l.flags & BFLAG.SIDE_L ? ['l'] : []), ...(l.flags & BFLAG.SIDE_R ? ['r'] : [])],
        );
      let looked = false;
      for (const s of sides) {
        const n = outward(l, s),
          len = sideLen(l, s),
          m = onSide(l, s, 0, 0);
        let ln = null,
          bd = 13;
        this.grid.query(m[0] + n[0] * 5, m[1] + n[1] * 5, m[0] + n[0] * 5, m[1] + n[1] * 5, (q) => {
          const p = project(q.path, q.S, m[0] + n[0] * 3, m[1] + n[1] * 3),
            o = pt(q.path, q.S, p.s),
            dn = (o[0] - m[0]) * n[0] + (o[1] - m[1]) * n[1];
          if (dn > 0.8 && dn < 11 && abs(p.dir[0] * n[0] + p.dir[1] * n[1]) < 0.2 && p.d < bd) {
            bd = p.d;
            ln = q;
          }
        });
        if (!ln) continue;
        const hw = 1.5,
          tryAt = (u, y, o, fix) => {
            const a = onSide(l, s, u, o),
              q = this.ray(ln, a, n);
            if (!q || q.s < 4 || q.s > ln.L - 4 || q.t < 1 || q.t > 13) return false;
            const S = [
                [a[0], a[1]],
                [q.x, q.z],
              ],
              r = Env.rect(S[0], S[1], 2 * hw + 0.3);
            if (env.lotAt(r, 0.25, [l.id])) return false;
            const v = this.cut(ln, q.s, 3.9);
            if (!v) return false;
            D.push({ lot: l, s, u, o, fix, v, n, path: [[v.x, v.z], a], len: q.t });
            return true;
          };
        if (s === 'f' && docks.length) {
          let k = 0;
          for (const q of docks) if (k < 2 && tryAt(q.u, null, q.o, q.y)) k++;
          continue;
        }
        if (!looked) {
          looked = true;
          tested++;
        }
        const y = env.need(...onSide(l, s, 0, 8)),
          base = (Number.isFinite(y) ? y : l.y + 6.3) - l.y;
        const half = len / 2 - hw - 0.6,
          order = [];
        for (let k = 0; k <= half * 2; k += 0.75) order.push(k % 1.5 ? -floor(k / 0.75 + 1) * 0.375 : k / 2);
        const pick = order
          .map((u) => ({ u, d: this.fac.door(l, s, u, base, hw) }))
          .filter((q) => q.d !== null && this.fac.door(l, s, q.u, base + 0.6, hw) !== null)
          .sort((a, b) => (abs(a.d - b.d) > 0.6 ? b.d - a.d : abs(abs(a.u) - len * 0.2) - abs(abs(b.u) - len * 0.2)));
        for (const q of pick.slice(0, 5)) if (tryAt(q.u, base, q.d)) break;
      }
      if (D.length) {
        const v = this.vertex(l.x, l.z, { lot: l, prize });
        this.B.push(v);
        for (const d of D)
          this.link(d.v, v, 'door', d.path, d.len * 1.6 + 4, { door: d, w: d.fix === undefined ? 3 : 3.4 });
        if (l.w * l.d < 420 || l.h < 14) v.end = true;
      }
      this.fac.free(l);
    }
  }
  ray(ln, a, n) {
    for (let i = 1; i < ln.path.length; i++) {
      const p = ln.path[i - 1],
        q = ln.path[i],
        dx = q[0] - p[0],
        dz = q[1] - p[1],
        det = dx * n[1] - dz * n[0];
      if (abs(det) < 1e-6) continue;
      const wx = a[0] - p[0],
        wz = a[1] - p[1],
        u = (wx * n[1] - wz * n[0]) / det,
        t = (wx * dz - wz * dx) / det;
      if (u >= 0 && u <= 1 && t > 0)
        return { s: ln.S[i - 1] + u * (ln.S[i] - ln.S[i - 1]), t, x: a[0] + n[0] * t, z: a[1] + n[1] * t };
    }
    return null;
  }

  // ------------------------------------------------------------------ stations
  /** Closed bridges from the wall of a station hall straight into the building opposite, as between a station and its department store: ways = [{ hall, d, lot, s, u, ys: [[height, wall], ...], len, tan, score }].
   *  Only where the building has a wall that faces the hall and the air between them is free; the building joins the network by its own doors, the bridge is laid by Build.hallTubes(). */
  hallWays() {
    const { env, fac, area } = this;
    this.ways = [];
    for (const h of env.A.halls || []) {
      if (hypot(h.x - area.x, h.z - area.z) > area.r + 80) continue;
      for (const d of h.doors) {
        if ((d.cov || 0) > 1) continue;
        /* the outer columns of the station stand there */ const n = [d.nx, d.nz];
        let hit = null;
        for (let t = 3; t < 62 && !hit; t += 0.5)
          hit = env.lotAt({ x: d.x + n[0] * t, z: d.z + n[1] * t, yaw: 0, w: 0.1, d: 0.1 }, 0);
        if (!hit || hit.pad || hit.h < 12 || this.worth(hit) <= 14) continue;
        for (const s of ['f', 'l', 'r', 'b']) {
          const m = outward(hit, s),
            c = m[0] * n[0] + m[1] * n[1];
          if (c > -0.976) continue;
          const p = onSide(hit, s, 0, 0),
            q = onSide(hit, s, 1, 0),
            l0 = ((p[0] - d.x) * m[0] + (p[1] - d.z) * m[1]) / c,
            u = (d.x + n[0] * l0 - p[0]) * (q[0] - p[0]) + (d.z + n[1] * l0 - p[1]) * (q[1] - p[1]);
          if (l0 < 3.4) continue;
          const ys = [];
          for (let y = d.y0 + 3.7; y <= d.low - 3.3; y += 0.15) {
            const o = fac.door(hit, s, u, y - hit.y, 1.5, 7);
            if (o === null) continue;
            const len = l0 + o / c;
            if (len < 3.4 || len > 62) continue;
            let ok = true;
            for (let t = 0.5; t < len && ok; t += 1.2)
              for (const k of [-1.7, 0, 1.7]) {
                const x = d.x + n[0] * t + n[1] * k,
                  z = d.z + n[1] * t - n[0] * k;
                if (env.need(x, z) > y || (t > (d.cov || 0) + 5.6 && env.hitsDeck(x, z, y, 0.6, 3.2))) {
                  ok = false;
                  break;
                }
              }
            if (!ok) continue;
            const r = Env.rect([d.x, d.z], [d.x + n[0] * len, d.z + n[1] * len], 3.4);
            if (!env.lotAt(r, 0.5, [hit.id])) ys.push([y, len]);
          }
          if (ys.length)
            this.ways.push({
              hall: h,
              d,
              lot: hit,
              s,
              u,
              ys,
              tan: Math.sqrt(max(0, 1 - c * c)) / -c,
              score: h.rank * 12 + this.worth(hit) * 0.3 - l0 * 0.6,
            });
          break;
        }
      }
    }
    this.ways.sort((a, b) => b.score - a.score);
  }
  /** Halls of elevated stations: doors in the long walls below the platforms (area.halls, measured by hallDoors() in the stage), a bridge straight away from the tracks to the next line. */
  stations() {
    const { env } = this,
      over = (x, z) => env.hitsDeck(x, z, max(env.need(x, z), env.h(x, z) + 5), 2.4);
    this.ST = [];
    for (const h of env.A.halls || []) {
      if (hypot(h.x - this.area.x, h.z - this.area.z) > this.area.r + 80) continue;
      const v = this.vertex(h.x, h.z, { hall: h, prize: 70 + 25 * h.rank });
      let k = 0;
      for (const d of h.doors) {
        let best = null;
        for (const ln of this.lines) {
          const q = this.ray(ln, [d.x, d.z], [d.nx, d.nz]);
          if (
            q &&
            q.t < 75 &&
            q.t > 3 &&
            q.s > 4 &&
            q.s < ln.L - 4 &&
            (!best || q.t < best.q.t) &&
            !over(q.x, q.z) &&
            !over(...pt(ln.path, ln.S, q.s - 4)) &&
            !over(...pt(ln.path, ln.S, q.s + 4))
          )
            best = { q, ln };
        }
        if (!best) continue;
        const { q, ln } = best,
          a = pt(ln.path, ln.S, q.s);
        if (abs(a[2] * d.nx + a[3] * d.nz) > 0.72) continue;
        const r = Env.rect([d.x + d.nx * 0.5, d.z + d.nz * 0.5], [q.x, q.z], 4.2);
        if (env.lotAt(r, 0.8)) continue;
        const u = this.cut(ln, q.s, 4.4);
        if (!u) continue;
        this.link(
          u,
          v,
          'door',
          [
            [u.x, u.z],
            [d.x, d.z],
          ],
          q.t * 1.3 + 4,
          { door: { hall: h, n: [d.nx, d.nz], y: d.y, len: q.t }, w: 3.6 },
        );
        k++;
      }
      if (k) this.ST.push(v);
    }
  }
  /** Lines cut at all their doors and crossings. */
  edges() {
    for (const ln of this.lines) {
      ln.cuts.sort((a, b) => a.s - b.s);
      for (let i = 1; i < ln.cuts.length; i++) {
        const a = ln.cuts[i - 1],
          b = ln.cuts[i],
          path = part(ln.path, ln.S, a.s, b.s),
          l = b.s - a.s;
        if (l < 0.5) continue;
        if (this.gapOf(ln, a.s, b.s) > SPAN - 3) {
          this.no('columns');
          continue;
        }
        if (!this.free(path, ln.w)) continue;
        this.link(
          a.v,
          b.v,
          'along',
          path,
          l * (ln.c.deck ? 0.7 : ln.c.cls >= R.STREET ? 1.9 : ln.c.cls === R.COLLECTOR ? 1.15 : 1),
          { ln, s0: a.s, s1: b.s, w: ln.w, c: ln.c },
        );
      }
    }
    for (const e of [...this.E]) if (e.kind === 'cross' && !this.free(e.path, e.w)) this.drop(e);
  }
  /** Takes everything within m metres of finished walkways out of the choice: points [x, z]. */
  close_off(P, lots, m) {
    const G = new SpatialGrid(20);
    for (const p of P) G.insert(p, p[0] - m, p[1] - m, p[0] + m, p[1] + m);
    const hit = (x, z) => G.query(x, z, x, z, (p) => hypot(p[0] - x, p[1] - z) < m);
    for (const e of this.E)
      if (
        Number.isFinite(e.cost) &&
        (lots.has(this.V[e.b].lot?.id) ||
          (() => {
            const S = cum(e.path),
              n = ceil(e.len / 5);
            for (let i = 0; i <= n; i++) {
              const q = pt(e.path, S, (e.len * i) / n);
              if (hit(q[0], q[1])) return true;
            }
            return false;
          })())
      )
        this.drop(e);
  }
  drop(e) {
    e.cost = Infinity;
    for (const i of [e.a, e.b]) this.V[i].E = this.V[i].E.filter((q) => q !== e);
  }
  no(k) {
    this.why ||= {};
    this.why[k] = (this.why[k] || 0) + 1;
    return false;
  }
  /** No lot, track, station or elevated road in the way of a deck. */
  free(path, w) {
    const { env } = this,
      S = cum(path);
    for (let i = 1; i < path.length; i++) if (env.lotAt(Env.rect(path[i - 1], path[i], w), 0.75)) return this.no('lot');
    let top = -Infinity;
    const Q = [];
    for (let s = 0, n = ceil(S[S.length - 1] / 3); s <= n; s++) {
      const [x, z, dx, dz] = pt(path, S, (S[S.length - 1] * s) / n);
      if (env.track(x, z, w / 2 + 0.5)) return this.no('track');
      Q.push([x, z, dx, dz]);
      for (const o of [-w / 2, 0, w / 2]) top = max(top, env.need(x + dz * o, z - dx * o));
    }
    for (const [x, z, dx, dz] of Q)
      for (const o of [-w / 2, w / 2])
        if (env.hitsDeck(x + dz * o, z - dx * o, max(top === -Infinity ? -1e9 : top, env.h(x, z) + 5)))
          return this.no('overhead');
    return true;
  }

  // ------------------------------------------------------------------ growth
  /** Cheapest ways from the tree to everywhere. Doors of small buildings are ends, others may be walked through. */
  reach(from) {
    const n = this.V.length,
      D = new Float64Array(n).fill(Infinity),
      P = new Array(n).fill(null),
      H = [];
    const push = (d, v) => {
        let i = H.length;
        H.push([d, v]);
        while (i) {
          const p = (i - 1) >> 1;
          if (H[p][0] <= H[i][0]) break;
          [H[p], H[i]] = [H[i], H[p]];
          i = p;
        }
      },
      pop = () => {
        const r = H[0],
          l = H.pop();
        if (H.length) {
          H[0] = l;
          let i = 0;
          for (;;) {
            let a = 2 * i + 1;
            if (a >= H.length) break;
            if (a + 1 < H.length && H[a + 1][0] < H[a][0]) a++;
            if (H[i][0] <= H[a][0]) break;
            [H[a], H[i]] = [H[i], H[a]];
            i = a;
          }
        }
        return r;
      };
    for (const v of from) {
      D[v] = 0;
      push(0, v);
    }
    while (H.length) {
      const [d, u] = pop();
      if (d > D[u]) continue;
      const U = this.V[u];
      if (d > 0 && U.end) continue;
      for (const e of U.E) {
        const w = e.a === u ? e.b : e.a,
          c = d + e.cost + (U.lot && d > 0 ? 18 : 0);
        if (c < D[w]) {
          D[w] = c;
          P[w] = e;
          push(c, w);
        }
      }
    }
    return { D, P };
  }
  grow(root) {
    const T = new Set([root.id]),
      used = new Set(),
      got = [],
      n = this.area.n;
    if (root.hall) got.push(root);
    const goals = [...this.B, ...this.ST],
      add = (v, P) => {
        for (let u = v.id; !T.has(u);) {
          const e = P[u];
          T.add(u);
          used.add(e);
          u = e.a === u ? e.b : e.a;
        }
        got.push(v);
      },
      door = (v) => !!v.hall || this.ways.some((w) => w.lot.id === v.lot?.id);
    let asked = n < 9 || door(root); // the way to a station is laid when a good half of the buildings hang together
    while (got.length < n) {
      const { D, P } = this.reach(T);
      if (!asked && got.length >= n * 0.55) {
        asked = true;
        if (!got.some(door)) {
          let h = null;
          for (const v of goals) if (door(v) && D[v.id] < 700 && (!h || D[v.id] < D[h.id])) h = v;
          if (h) {
            add(h, P);
            continue;
          }
        }
      }
      let best = null,
        br = this.area.min || 0.13;
      for (const v of goals) {
        if (T.has(v.id) || !Number.isFinite(D[v.id])) continue;
        const r = v.prize / (D[v.id] + 16);
        if (r > br) {
          br = r;
          best = v;
        }
      }
      if (!best) break;
      add(best, P);
    }
    return { T, used, got };
  }
  /** Corners where stairs can come down: on the tree or one or two links away from it, on a sidewalk of at least 3.3 m whose line is not used. Adds the links that lead there. */
  sites(t, most) {
    t.tight = false;
    this.seekSites(t, most, 3.3);
    if (t.sites.length < 4) {
      const had = t.sites;
      this.seekSites(t, 5 - had.length, 2.45, had);
      t.tight = t.sites.length > had.length;
    }
  }
  seekSites(t, most, least, had = []) {
    const { env } = this,
      { used, T } = t,
      out = [...had],
      D = new Map(),
      P = new Map(),
      Q = [];
    for (const i of T) {
      D.set(i, 0);
      Q.push(i);
    }
    while (Q.length) {
      Q.sort((a, b) => D.get(b) - D.get(a));
      const u = Q.pop();
      for (const e of this.V[u].E) {
        if (e.kind === 'door' || used.has(e)) continue;
        const w = e.a === u ? e.b : e.a,
          d = D.get(u) + e.cost;
        if (d < 320 && d < (D.get(w) ?? 1e9)) {
          D.set(w, d);
          P.set(w, e);
          Q.push(w);
        }
      }
    }
    const at = new Map();
    for (const ln of this.lines)
      if (ln.c.sw[ln.i] >= least)
        ln.cuts.forEach((c, i) => {
          if (D.has(c.v.id)) {
            let a = at.get(c.v.id);
            if (!a) at.set(c.v.id, (a = []));
            for (const dir of [1, -1]) if (dir > 0 ? ln.L - c.s > 24 : c.s > 24) a.push({ ln, s: c.s, dir, i });
          }
        });
    const C = [];
    for (const [id, a] of at) {
      const v = this.V[id];
      let near = 0;
      for (const s of env.A.stations) {
        const d = hypot(s.x - v.x, s.z - v.z);
        near = max(near, d < 150 ? (s.lineKind === 'tram' ? 25 * (d < 60) : 30) * (1 - d / 200) : 0);
      }
      for (const e of env.exits) if (hypot(e[0] - v.x, e[1] - v.z) < 45) near = max(near, 30);
      for (const q of a) {
        const s1 = q.s + q.dir * 21;
        if (
          this.V.length &&
          [...q.ln.cuts].some(
            (c) => c.v !== v && (c.s - q.s) * q.dir > 0 && (c.s - s1) * q.dir < 0 && c.v.E.some((e) => used.has(e)),
          )
        )
          continue;
        const next = q.ln.cuts[q.i + q.dir];
        if (next && v.E.some((e) => used.has(e) && e.ln === q.ln && (e.a === next.v.id || e.b === next.v.id))) continue;
        const e = P.get(id),
          free2 = e?.kind === 'cross' && a.some((o) => o.ln !== q.ln && o.ln.c.sw[o.ln.i] >= 3.4) ? 22 : 0;
        C.push({ v, q, far: D.get(id), score: near + free2 - D.get(id) * 0.6 + q.ln.c.sw[q.ln.i] * 3 });
      }
    }
    C.sort((a, b) => b.score - a.score || a.v.id - b.v.id);
    for (const c of C) {
      if (out.length >= most + had.length || (c.far > 130 && out.length > 1)) break;
      if (out.some((o) => hypot(o.v.x - c.v.x, o.v.z - c.v.z) < 85)) continue;
      const way = [];
      let u = c.v.id,
        ok = true;
      while (!T.has(u)) {
        const e = P.get(u);
        way.push(e);
        u = e.a === u ? e.b : e.a;
      }
      const s1 = c.q.s + c.q.dir * 21;
      for (const e of way)
        if (e.ln === c.q.ln && min(e.s1, max(c.q.s, s1)) - max(e.s0, min(c.q.s, s1)) > 0.5) ok = false;
      for (const o of out)
        if (
          way.some(
            (e) =>
              e.ln === o.q.ln &&
              min(e.s1, max(o.q.s, o.q.s + o.q.dir * 21)) - max(e.s0, min(o.q.s, o.q.s + o.q.dir * 21)) > 0.5,
          )
        )
          ok = false;
      if (!ok) continue;
      for (const e of way) {
        used.add(e);
        T.add(e.a);
        T.add(e.b);
      }
      out.push(c);
    }
    t.sites = out;
  }
  /** Extra links that close rings: where the way round is long and the gap is short. */
  close(t, most) {
    const { used, T } = t,
      cand = this.E.filter(
        (e) =>
          Number.isFinite(e.cost) &&
          !used.has(e) &&
          e.kind !== 'door' &&
          T.has(e.a) &&
          T.has(e.b) &&
          !this.V[e.a].lot &&
          !this.V[e.b].lot &&
          e.len > 3 &&
          e.len < 70,
      );
    let k = 0;
    cand.sort((a, b) => a.cost - b.cost || a.id - b.id);
    for (const e of cand) {
      if (k >= most) break;
      const D = new Map([[e.a, 0]]),
        Q = [e.a];
      let ok = true;
      while (Q.length) {
        Q.sort((a, b) => D.get(b) - D.get(a));
        const u = Q.pop();
        if (u === e.b) {
          ok = false;
          break;
        }
        if (D.get(u) > 4 * e.cost + 90) break;
        for (const f of this.V[u].E)
          if (used.has(f)) {
            const w = f.a === u ? f.b : f.a,
              d = D.get(u) + f.len;
            if (d < (D.get(w) ?? 1e9)) {
              D.set(w, d);
              Q.push(w);
            }
          }
      }
      if (ok) {
        used.add(e);
        k++;
      }
    }
  }
}
export { COL, SIDES };
