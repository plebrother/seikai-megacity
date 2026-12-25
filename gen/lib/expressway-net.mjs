// Turns routes and ramps into edges and nodes of the road graph: one line per carriageway, cut at merges, diverges, structure changes and every 180 m.
// Lanes beside a carriageway are the carriageway moved sideways point by point, so both ribbons share their border exactly.
import { ROADS as R, NODE_KIND as K, roadWidth } from '../../core/constants.js';
import { lefts } from '../../core/ribbon.js';
import { bridgeDeck, MAIN_BRIDGE } from '../../plan/landmarks.js';
import { Link, Tail, TAPER, NOSE } from './ramp-path.mjs';
const FLAT = 1.5,
  MAX = 190,
  DROP = 60; // straight piece on both sides of a node, longest edge, length of a lane drop
const D2 = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);
/** Structure letters for heights d above the ground; open: open land, wet: water below; runs shorter than `min` metres join their neighbours. */
export function letters(d, open, wet, S, min = 45) {
  const n = d.length,
    L = new Array(n);
  for (let i = 0; i < n; i++)
    L[i] = wet[i] ? 'V' : d[i] > (open[i] ? 5 : 2.4) ? 'V' : d[i] > -2.2 ? 'G' : d[i] > -8.3 ? 'U' : 'T';
  for (let k = 0; k < 4; k++)
    for (let i = 0; i < n;) {
      let j = i;
      while (j + 1 < n && L[j + 1] === L[i]) j++;
      const l = S[Math.min(n - 1, j + 1)] - S[i],
        a = i ? L[i - 1] : null,
        b = j < n - 1 ? L[j + 1] : null;
      if (
        l < min &&
        (a || b) &&
        !(a === 'V' && b === 'V' && L[i] !== 'G') &&
        !((a === 'V' && b === 'U') || (a === 'U' && b === 'V'))
      ) {
        let c = a && b ? (L[i] === 'G' ? (a === 'V' || b === 'V' ? 'V' : a) : a) : a || b;
        if (L[i] === 'V' && c === 'G' && Math.max(...Array.from(d.slice(i, j + 1))) > 6.6) c = 'V';
        L.fill(c, i, j + 1);
      }
      i = j + 1;
    }
  return L;
}
const BR = ['girder', 'truss', 'arch', 'girder'];
export class Net {
  constructor(g, env, log) {
    this.g = g;
    this.env = env;
    this.log = log;
    this.gores = 0;
  }
  /** Fixed stations, points, heights and normals of a route; links: all Links on it, cuts: more stations that need a node. */
  layout(r, links, cuts = []) {
    const flat = new Set([...links.map((l) => +l.s.toFixed(3)), ...cuts.map((s) => +s.toFixed(3))]),
      plain = new Set(),
      L = r.L;
    if (r.closed) flat.add(0);
    for (const l of links) for (const t of [l.lane, l.lane + NOSE]) plain.add(+l.st(t).toFixed(3));
    for (const l of links) plain.add(+r.wrap(l.s - l.k * l.dir * TAPER).toFixed(3));
    let P = r.S.slice(0, r.closed ? -1 : undefined).map((s, i) => ({
      s,
      x: r.C[i][0],
      z: r.C[i][1],
      y: r.y[i],
      base: true,
      end: !r.closed && (i === 0 || i === r.n - 1),
    }));
    const gapTo = (a, b) => {
      let d = Math.abs(a - b);
      return r.closed ? Math.min(d, L - d) : d;
    };
    const special = [...flat]
      .map((s) => [s, 1])
      .concat([...plain].filter((s) => ![...flat].some((f) => gapTo(f, s) < 4)).map((s) => [s, 0]));
    P = P.filter((p) => p.end || !special.some(([s, f]) => gapTo(p.s, s) < (f ? 5.5 : 3.5)));
    for (const [s, f] of special) {
      if (!r.closed && (s < 0.5 || s > L - 0.5)) continue;
      const q = r.at(s),
        a = r.at(s - FLAT).y,
        b = r.at(s + FLAT).y;
      if (f)
        for (const k of [-1, 0, 1])
          P.push({
            s: r.closed ? (s + k * FLAT + L) % L : s + k * FLAT,
            x: q.x + q.dx * k * FLAT,
            z: q.z + q.dz * k * FLAT,
            y: k ? q.y + (k * (b - a)) / 2 : q.y,
            node: k === 0,
          });
      else P.push({ s, x: q.x, z: q.z, y: q.y });
    }
    P.sort((a, b) => a.s - b.s);
    if (r.closed) P.push({ ...P[0], s: L });
    P[0].node = P[P.length - 1].node = true;
    r.P = P;
    const p3 = P.map((p) => [p.x, p.y, p.z]);
    r.N = lefts(p3);
    const n = P.length,
      gr = P.map((p) => this.env.ground(p.x, p.z)),
      wet = P.map((p) => this.env.wet(p.x, p.z)),
      open = P.map((p) => {
        const [i, t] = r.idx(p.s);
        return !r.city[t < 0.5 ? i : i + 1];
      }),
      tun = P.map((p) => (r.tunnels || []).some(([a, b]) => p.s > a && p.s < b));
    const d = P.map((p, i) => p.y - gr[i]),
      Lt = letters(
        d,
        open,
        wet,
        P.map((p) => p.s),
      );
    for (let i = 0; i < n; i++) if (Lt[i] === 'T' && !tun[i] && d[i] > -11) Lt[i] = 'U';
    P.forEach((p, i) => {
      p.st = Lt[i];
      p.d = d[i];
      p.br = '';
      p.wet = wet[i];
    });
    // one complete bridge per river, the ends stand on the banks
    let bi = 0;
    for (let i = 0; i < n;) {
      if (!wet[i]) {
        i++;
        continue;
      }
      let j = i;
      while (j + 1 < n && (wet[j + 1] || (j + 2 < n && wet[j + 2]))) j++;
      const len = P[j].s - P[i].s;
      if (len > 26 && len < 420 && P[i].st === 'V') {
        let a = i,
          b = j;
        while (a > 0 && P[i].s - P[a].s < 16) a--;
        while (b < n - 1 && P[b].s - P[j].s < 16) b++;
        const kind = BR[bi++ % BR.length];
        for (let k = a; k < b; k++) {
          P[k].st = 'B';
          P[k].br = kind;
          P[k].river = bi;
        }
      }
      i = j + 1;
    }
    if (r.id === 'N1') {
      const c = r.near(MAIN_BRIDGE.cx, MAIN_BRIDGE.cz).s;
      for (const p of P) {
        const q = p.s - c;
        if (q >= -MAIN_BRIDGE.half - 1 && q < MAIN_BRIDGE.half - 1) {
          p.st = 'B';
          p.br = 'suspension';
          p.y = bridgeDeck(q).y;
        }
      }
    }
    // no change of the structure within a merge: the letter at its node counts
    for (const l of links) {
      const [a, b] = l.range(4),
        m = P.findIndex((p) => p.node && Math.abs(p.s - l.s) < 0.01),
        c = P[m];
      if (c.st === 'B') continue;
      for (const p of P)
        if (p.s >= a && p.s <= b && p.st !== 'B') {
          p.st = c.st;
        }
    }
    // nodes: structure changes first (moved to a near node), then even cuts
    const near = (i, m) => {
      for (let k = 0; k < n; k++) if (P[k].node && Math.abs(P[k].s - P[i].s) < m && k !== i) return k;
      return -1;
    };
    for (let i = 1; i < n - 1; i++)
      if (P[i].st !== P[i - 1].st || P[i].river !== P[i - 1].river) {
        const k = near(i, 14);
        if (k > 0 && k < n - 1 && P[i].st !== 'B' && P[i - 1].st !== 'B') {
          if (k > i) for (let u = i; u < k; u++) P[u].st = P[i - 1].st;
          else for (let u = k; u < i; u++) P[u].st = P[i].st;
        } else P[i].node = true;
      }
    for (let i = 0; i < n - 1;) {
      let j = i + 1;
      while (!P[j].node) j++;
      const l = P[j].s - P[i].s,
        m = P[i].st === 'B' ? 1 : Math.ceil(l / MAX);
      for (let k = 1; k < m; k++) {
        const s = P[i].s + (l * k) / m;
        let b = i + 1;
        for (let u = i + 1; u < j; u++) if (Math.abs(P[u].s - s) < Math.abs(P[b].s - s) && P[u].base) b = u;
        if (b > i && b < j) P[b].node = true;
      }
      i = j;
    }
  }
  /** point of a carriageway of a route at layout index i, d metres to the left of its axis (own heading) */
  pt(r, dir, i, d = 0) {
    const p = r.P[i],
      n = r.N[i],
      o = (r.off + d) * n[2] * dir;
    return [p.x + n[0] * o, p.y, p.z + n[1] * o];
  }
  index(r, s, node = false) {
    let b = -1,
      m = node ? 0.6 : 7;
    r.P.forEach((p, i) => {
      const d = Math.abs(p.s - s);
      if (d < m && (!node || p.node)) {
        m = d;
        b = i;
      }
    });
    return b;
  }
  /** Edges of both carriageways. from / to: stations where they begin and end (ramps go on from there). */
  route(r) {
    const g = this.g,
      P = r.P,
      n = P.length;
    r.nodes = {};
    const ei = {};
    for (const dir of [1, -1]) {
      const a = r.from?.[dir] !== undefined ? this.index(r, r.from[dir], true) : 0,
        b = r.to?.[dir] !== undefined ? this.index(r, r.to[dir], true) : n - 1,
        N = (r.nodes[dir] = new Map()),
        at = (i) => {
          const k = r.closed && i === n - 1 ? 0 : i;
          if (!N.has(k)) {
            const q = this.pt(r, dir, k);
            N.set(
              k,
              g.addNode(
                q[0],
                q[2],
                q[1],
                !r.closed && (k === 0 || k === n - 1) && (i === a || i === b) && r.def.ends[k ? 1 : 0] === 'edge'
                  ? K.END
                  : K.JOINT,
              ),
            );
          }
          return N.get(k);
        };
      const S = [];
      for (let i = a; i <= b; i++) if (P[i].node) S.push(i);
      r.span ??= {};
      r.span[dir] = [a, b];
      for (let k = 1; k < S.length; k++) {
        const i0 = S[k - 1],
          i1 = S[k],
          w = P[i0],
          lanes = r.lanesAt((w.s + P[i1].s) / 2),
          pts = [];
        for (let i = i0; i <= i1; i++) pts.push(this.pt(r, dir, i));
        if (dir < 0) pts.reverse();
        const u = at(dir > 0 ? i0 : i1),
          v = at(dir > 0 ? i1 : i0),
          d = Math.max(...P.slice(i0, i1 + 1).map((p) => p.d));
        const e = g.addEdge(u, v, R.EXPRESSWAY, pts, {
          st: w.st,
          br: w.br || '',
          lvl: w.st === 'G' ? 0 : w.st === 'U' || w.st === 'T' ? -1 : d > 15.6 ? 2 : 1,
          lf: lanes,
          lb: 0,
          name: r.zh,
          w: roadWidth(R.EXPRESSWAY, lanes, 0, 0),
        });
        e.ref = { r, dir, i0, i1 };
        (ei[dir] ??= new Map()).set(i0 + ':' + i1, e);
        r.edges ??= [];
        r.edges.push(e);
      }
    }
    for (const [k, e] of ei[1] || []) {
      const t = ei[-1]?.get(k);
      if (t) {
        e.twin = t.id;
        t.twin = e.id;
      }
    }
  }
  /** opens the left side of a carriageway between two stations */
  open(r, dir, s0, s1, side = 1) {
    const cum = (e) => {
        const o = [0];
        for (let i = 1; i < e.pts.length; i++) o.push(o[i - 1] + D2(e.pts[i], e.pts[i - 1]));
        return o;
      },
      lo = Math.min(s0, s1),
      hi = Math.max(s0, s1),
      [a, b] = r.closed && hi - lo > r.L / 2 ? [hi, lo + r.L] /* across the seam of a ring */ : [lo, hi];
    for (const e of r.edges) {
      if (e.ref.dir !== dir) continue;
      const { i0, i1 } = e.ref,
        S = r.P,
        len = cum(e),
        at = (s) => {
          for (let i = i0; i < i1; i++)
            if (s <= S[i + 1].s + 1e-6) {
              const t = Math.max(0, Math.min(1, (s - S[i].s) / (S[i + 1].s - S[i].s))),
                k = dir > 0 ? i - i0 : i1 - i - 1,
                u = dir > 0 ? t : 1 - t;
              return len[k] + (len[k + 1] - len[k]) * u;
            }
          return dir > 0 ? len[len.length - 1] : 0;
        };
      for (const sh of r.closed ? [0, r.L, -r.L] : [0]) {
        const u = Math.max(a + sh, S[i0].s),
          v = Math.min(b + sh, S[i1].s);
        if (v - u < 0.3) continue;
        const p = at(u),
          q = at(v);
        (e.x ??= {}).op = [...(e.x.op || []), [side, +Math.min(p, q).toFixed(3), +Math.max(p, q).toFixed(3)]];
      }
    }
  }
  /** A carriageway loses (gains) a lane at station s, its narrow part lies on the side `to` (1: rising stations): slim polygons beside it. */
  narrowing(r, dir, s, to) {
    const N = r.nodes[dir].get(this.index(r, s, true)),
      a = r.wAt(s + to * 5) / 2,
      b = r.wAt(s - to * 5) / 2,
      i0 = this.index(r, s, true),
      I = [i0];
    if (!N) return;
    while (Math.abs(r.P[I[I.length - 1]].s - s) < DROP) I.push(I[I.length - 1] + to);
    const L = Math.abs(r.P[I[I.length - 1]].s - s),
      pt = (i, d) => {
        const p = this.pt(r, dir, i, d);
        return [+p[0].toFixed(3), +p[2].toFixed(3), +p[1].toFixed(3)];
      };
    for (const sd of [1, -1]) {
      (N.ex ??= {}).gore = [
        ...(N.ex.gore || []),
        [
          ...I.map((i) => pt(i, sd * a)),
          ...I.slice(0, -1)
            .reverse()
            .map((i) => pt(i, sd * (a + (b - a) * (1 - Math.abs(r.P[i].s - s) / L)))),
        ],
      ];
      this.gores++;
      this.open(r, dir, s, s + to * L, sd);
    }
  }
  /** layout indices from station s0 to s1 in the driving direction dir */
  run(r, dir, s0, s1) {
    const a = this.index(r, r.wrap(s0)),
      b = this.index(r, r.wrap(s1)),
      n = r.P.length,
      o = [];
    if (a < 0 || b < 0) throw new Error(`station missing on ${r.id} ${s0} ${s1}`);
    for (let i = a, k = 0; k < n; k++) {
      o.push(i);
      if (i === b) break;
      i += dir;
      if (r.closed) {
        if (i >= n - 1 && dir > 0) i = 0;
        else if (i < 0) i = n - 2;
      }
    }
    return o;
  }
  /** Ground roads that cross a cutting get a bridge of their own. */
  overpasses() {
    const g = this.g,
      cut = new Map();
    for (const e of g.edges) {
      if (e.dead || e.cls > R.RAMP || e.st !== 'U') continue;
      for (let i = 1; i < e.pts.length; i++) {
        const a = e.pts[i - 1],
          b = e.pts[i];
        for (const q of this.env.roads([a[0], a[2]], [b[0], b[2]], e.w / 2 + 2)) {
          const f = q.s.e,
            y = a[1] + (b[1] - a[1]) * q.t;
          if (f.st !== 'G' || q.y - y < 5) continue;
          let s = 0;
          for (let k = 1; k < q.s.i; k++) s += D2(f.pts[k], f.pts[k - 1]);
          const c = [a[0] + (b[0] - a[0]) * q.t, a[2] + (b[2] - a[2]) * q.t],
            p = f.pts[q.s.i - 1],
            r = f.pts[q.s.i],
            l = D2(p, r) || 1;
          s += Math.max(0, Math.min(l, ((c[0] - p[0]) * (r[0] - p[0]) + (c[1] - p[2]) * (r[2] - p[2])) / l));
          const o = cut.get(f) || [1e9, -1e9];
          cut.set(f, [Math.min(o[0], s), Math.max(o[1], s)]);
        }
      }
    }
    for (const [f, [a, b]] of cut) {
      const L = g.length(f),
        s0 = a - 13,
        s1 = b + 13;
      let e = f;
      if (s1 < L - 6) e = g.splitEdge(e, s1).e1;
      if (s0 > 6) e = g.splitEdge(e, s0).e2;
      e.st = 'B';
      e.br = 'girder';
      e.x = { ...(e.x || {}), hold: 1 };
    }
    return cut.size;
  }
  /** A ramp with its lanes, noses, polygons and barrier openings. y of the free part: q.y. */
  ramp(q) {
    const g = this.g,
      pts = [],
      mark = [],
      w = q.w,
      head = q.a instanceof Link ? q.a : null,
      tail = q.b instanceof Link ? q.b : null,
      side = (l) => {
        const k = l.k * l.dir,
          I = this.run(l.r, k, l.s, l.st(l.lane + NOSE));
        return I.map((i) => {
          let t = Math.abs(l.r.P[i].s - l.s);
          if (l.r.closed) t = Math.min(t, l.r.L - t);
          return { i, t, p: this.pt(l.r, l.dir, i, l.d + l.gap(t)), st: l.r.P[i].st };
        });
      };
    const H = head && side(head),
      Tl = tail && side(tail).reverse();
    if (H)
      for (const h of H) {
        pts.push(h.p);
        mark.push(h.st === 'B' ? 'V' : h.st);
      }
    const F = q.F,
      m = F.length;
    for (let i = H ? 1 : 0; i < (Tl ? m - 1 : m); i++) {
      pts.push([F[i][0], q.y[i], F[i][1]]);
      mark.push(null);
    }
    if (Tl)
      for (const h of Tl) {
        pts.push(h.p);
        mark.push(h.st === 'B' ? 'V' : h.st);
      }
    const n = pts.length,
      S = [0],
      beyond = (l, k) => this.pt(l.r, l.dir, this.index(l.r, l.s, true) + k * l.dir),
      way = [
        ...(q.a instanceof Tail ? [beyond(q.a, -1)] : []),
        ...pts,
        ...(q.b instanceof Tail ? [beyond(q.b, 1)] : []),
      ];
    for (let i = 1; i < n; i++) S.push(S[i - 1] + D2(pts[i], pts[i - 1]));
    const nor = lefts(way).slice(q.a instanceof Tail ? 1 : 0),
      border = (i, d) => [pts[i][0] + nor[i][0] * nor[i][2] * d, pts[i][2] + nor[i][1] * nor[i][2] * d, pts[i][1]],
      L = S[n - 1],
      op = [];
    // ---- structure
    const d = pts.map((p) => p[1] - this.env.ground(p[0], p[2])),
      wet = pts.map((p) => this.env.wet(p[0], p[2])),
      open = pts.map((p) => this.env.open(p[0], p[2]) && !wet[pts.indexOf(p)]),
      Lt = letters(
        d,
        open.map(() => false),
        wet,
        S,
      );
    mark.forEach((c, i) => {
      if (c) Lt[i] = c;
    });
    if (Lt[0] !== Lt[1]) Lt[0] = Lt[1];
    // ---- nodes: both ends, structure changes, even cuts
    const cut = new Set([0, n - 1]);
    for (let i = 1; i < n - 1; i++) if (Lt[i] !== Lt[i - 1]) cut.add(i);
    if (q.low) {
      let b = 1;
      for (let i = 1; i < n - 1; i++)
        if (Math.abs(S[i] - (q.low > 0 ? L - q.low : -q.low)) < Math.abs(S[b] - (q.low > 0 ? L - q.low : -q.low)))
          b = i;
      cut.add(b);
    }
    const h0 = H ? H.length - 1 : 0,
      W = q.wide && q.wide.slice(0, 2).map((s) => h0 + Math.round(s / q.h));
    if (W) for (const i of W) cut.add(i);
    let C = [...cut].sort((a, b) => a - b);
    C = C.filter((c, k) => !k || W?.includes(c) || k === C.length - 1 || (S[c] - S[C[k - 1]] > 14 && L - S[c] > 14));
    const all = [];
    C.forEach((c, k) => {
      if (k) {
        const a = C[k - 1],
          l = S[c] - S[a],
          m = Math.ceil(l / MAX);
        for (let u = 1; u < m; u++) {
          const s = S[a] + (l * u) / m;
          let b = a + 1;
          for (let i = a + 1; i < c; i++) if (Math.abs(S[i] - s) < Math.abs(S[b] - s)) b = i;
          all.push(b);
        }
      }
      all.push(c);
    });
    const node = [];
    const end = (l, first) => {
      if (l instanceof Link) return l.r.nodes[l.dir].get(this.index(l.r, l.s, true));
      if (l instanceof Tail) return l.r.nodes[l.dir].get(this.index(l.r, l.s, true));
      return (
        l.node || g.addNode(pts[first ? 0 : n - 1][0], pts[first ? 0 : n - 1][2], pts[first ? 0 : n - 1][1], K.JOINT)
      );
    };
    q.edges = [];
    q.S = S;
    q.pts = pts;
    q.first = end(q.a, true);
    q.last = end(q.b, false);
    node.push(q.first);
    for (let k = 1; k < all.length - 1; k++) {
      const p = pts[all[k]];
      node.push(g.addNode(p[0], p[2], p[1], K.JOINT));
    }
    node.push(q.last);
    // ---- polygons
    const gore = (N, poly, plain) => {
      const x = (N.ex ??= {});
      if (plain) x.plain = [...(x.plain || []), (x.gore || []).length];
      x.gore = [...(x.gore || []), poly.map((p) => p.map((v) => +v.toFixed(3)))];
      this.gores++;
    }; // ex.plain: numbers of the tapers, which are driven on
    for (const [l, ks, node0, first] of [
      [head, H, q.first, true],
      [tail, Tl && Tl.slice().reverse(), q.last, false],
    ]) {
      if (!l) continue;
      node0.kind = first ? K.DIVERGE : K.MERGE;
      const r = l.r,
        k = l.k * l.dir,
        bd = (i, e = 0) => {
          const p = this.pt(r, l.dir, i, r.wAt(l.s) / 2 + e);
          return [p[0], p[2], p[1]];
        };
      const I = this.run(r, -k, l.s, l.s - k * TAPER),
        len = (i) => {
          let t = Math.abs(r.P[i].s - l.s);
          return r.closed ? Math.min(t, r.L - t) : t;
        },
        inner = I.map((i) => bd(i)),
        outer = I.slice(0, -1).map((i) => bd(i, w * (1 - len(i) / TAPER)));
      gore(node0, [...inner, ...outer.reverse()], true);
      const J = ks.filter((h) => h.t >= l.lane - 0.01),
        idx = (h) => (first ? H.indexOf(h) : n - Tl.length + Tl.indexOf(h)),
        A = J.map((h) => bd(h.i)),
        Z = J.slice(1).map((h) => border(idx(h), -w / 2));
      gore(node0, [...A, ...Z.reverse()]);
      this.open(r, l.dir, l.s - k * TAPER, l.st(l.lane + NOSE));
      const e = S[idx(J[J.length - 1])];
      op.push(first ? [-1, 0, e] : [-1, e, L]);
    }
    const flare = (N, i0, st, o) => {
      // a wide deck narrows to one lane (or grows from it) in the direction st from point i0
      let j = i0;
      const far = Math.min(DROP, L * 0.4);
      while (Math.abs(S[j] - S[i0]) < far && S[j + st] !== undefined) j += st;
      for (const sd of [1, -1]) {
        const A = [],
          Z = [];
        for (let i = i0; i !== j + st; i += st) {
          A.push(border(i, (sd * w) / 2));
          const t = 1 - Math.abs(S[i] - S[i0]) / Math.abs(S[j] - S[i0]);
          if (i !== j) Z.push(border(i, sd * (w / 2 + (o - w / 2) * t)));
        }
        gore(N, [...A, ...Z.reverse()]);
        op.push([sd, Math.min(S[i0], S[j]), Math.max(S[i0], S[j])]);
      }
    };
    if (q.a instanceof Tail) flare(q.first, 0, 1, q.a.r.wAt(q.a.s) / 2);
    if (q.b instanceof Tail) flare(q.last, n - 1, -1, q.b.r.wAt(q.b.s) / 2);
    if (W) {
      flare(node[all.indexOf(W[0])], W[0], -1, q.wide[2] / 2);
      flare(node[all.indexOf(W[1])], W[1], 1, q.wide[2] / 2);
    }
    // ---- edges
    for (let k = 1; k < all.length; k++) {
      const a = all[k - 1],
        b = all[k],
        st = Lt[Math.min(a + (k > 1 ? 0 : 1), b - 1)],
        D = Math.max(...d.slice(a, b + 1)),
        x = {},
        o = op
          .map(([s, u, v]) => [s, +(Math.max(u, S[a]) - S[a]).toFixed(3), +(Math.min(v, S[b]) - S[a]).toFixed(3)])
          .filter((t) => t[2] - t[1] > 0.3);
      if (o.length) x.op = o;
      const wd = W && a >= W[0] && b <= W[1] ? q.wide[2] : w;
      if (wd > w) x.pl = x.pr = +((wd - w) / 2).toFixed(2);
      const e = g.addEdge(node[k - 1], node[k], R.RAMP, pts.slice(a, b + 1), {
        st,
        lvl: st === 'G' ? 0 : st === 'U' || st === 'T' ? -1 : D > 15.6 ? 2 : 1,
        lf: q.lanes,
        lb: 0,
        w: wd,
        name: q.name,
        x: Object.keys(x).length ? x : null,
      });
      e.ramp = q;
      q.edges.push(e);
    }
    return q;
  }
}
