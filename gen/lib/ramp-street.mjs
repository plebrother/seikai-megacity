// Ramps between the expressways and the main roads on the ground. Two kinds of sites: a trunk that runs below the viaduct (ramps come down beside it and join it at an acute
// angle) and a main road that crosses the route (ramps come down along the viaduct and end square on that road). Around one crossing there are up to four ramps.
import { ROADS as R, NODE_KIND as K } from '../../core/constants.js';
import { closestOnLine } from '../../core/geo.js';
import { Link, Tail, NOSE, OPEN, RAMP_W, LANE_OFF, LANE_ON } from './ramp-path.mjs';
const RF = 17,
  TH = 0.93,
  LEAD = 15; // foot beside a trunk: radius, angle to the trunk (53 degrees), straight start
const PARK = 17,
  BAYS = 120; // width and length of the deck of a parking area
const len2 = (p) => {
  let s = 0;
  for (let i = 1; i < p.length; i++) s += Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]);
  return s;
};
const main = (small) => (e) =>
  !e.x?.foot &&
  e.st === 'G' &&
  ((e.cls >= R.TRUNK && e.cls <= (small ? R.COLLECTOR : R.AVENUE)) || e.cls === R.INDUSTRIAL); // roads that may take a ramp
const ease = (u) => (u <= 0 ? 0 : u >= 1 ? 1 : 3 * u * u - 2 * u ** 3);
export class Street {
  constructor(B, g, env, place, log) {
    Object.assign(this, { B, g, env, place, log });
  }
  /** nearest ground main road edge at a point with the height of its axis; ok filters edges */
  roadAt(x, z, reach, ok) {
    let b = null;
    for (const q of this.env.roads([x, z], [x + 0.1, z], reach)) {
      const e = q.s.e;
      if (e.dead || !ok(e)) continue;
      const c = closestOnLine(
        e.pts.map((p) => [p[0], p[2]]),
        x,
        z,
      );
      if (c.d <= reach && (!b || c.d < b.d)) b = { e, d: c.d, s: c.s, y: q.y };
    }
    return b;
  }
  /** free distance along a road from arc position s of edge e to the next junctions on both sides */
  room(e, s) {
    const g = this.g,
      side = (e, n, l) => {
        for (let k = 0; k < 4 && l < 130; k++) {
          const q = g.nodes[n],
            o = q.edges.filter((i) => i !== e.id && !g.edges[i].dead);
          if (o.length !== 1) return l;
          e = g.edges[o[0]];
          l += g.length(e);
          n = e.a === n ? e.b : e.a;
        }
        return l;
      };
    return [side(e, e.a, s), side(e, e.b, g.length(e) - s)];
  }
  /** cuts the road (or takes a joint close by) and returns the new junction */
  node(e, s) {
    const g = this.g;
    for (const [n, d] of [
      [g.nodes[e.a], s],
      [g.nodes[e.b], g.length(e) - s],
    ])
      if (d < 14 && n.edges.length === 2) {
        n.kind = K.JUNCTION;
        return n;
      }
    const o = g.splitEdge(e, s);
    o.node.kind = K.JUNCTION;
    this.env.addRoad(o.e1);
    this.env.addRoad(o.e2);
    return o.node;
  }
  clear(p, low) {
    // nothing below a low ramp but ground
    for (const o of this.env.hit(p[0], p[1], low ? RAMP_W / 2 + 4 : 11)) if (low || o.kind === 'landmark') return false;
    if (!low) return true;
    if (this.env.wet(p[0], p[1])) return false;
    for (const s of this.near(p)) {
      const dx = p[0] - s.x,
        dz = p[1] - s.z,
        c = Math.cos(s.yaw || 0),
        n = Math.sin(s.yaw || 0),
        u = Math.abs(dx * n + dz * c),
        v = Math.abs(dx * c - dz * n);
      if (Math.min(u, v) < (s.width || 20) / 2 + 8 && Math.max(u, v) < (s.len || 200) / 2 + 12) return false;
    }
    return true;
  }
  near(p) {
    this.st ??= this.env.stations.filter((s) => s.kind !== 'subway');
    return this.st.filter((s) => Math.abs(s.x - p[0]) < 220 && Math.abs(s.z - p[1]) < 220);
  }
  /** One ramp. r: route, dir: carriageway, off: leaves the expressway, S: station of the foot on the road axis, D: distance of the ramp from the route axis,
   *  under: the road below runs along the route. n: junction or null while trying. Returns { ramp candidate, foot } or null. */
  plan(r, dir, off, S, D, under, y0) {
    const k = off ? 1 : -1,
      w = r.wAt(S),
      d0 = (w + RAMP_W) / 2 + OPEN,
      d1 = D - r.off,
      foot = [],
      at = (s, d) => {
        const q = r.car(s, dir, d);
        return [q.x, q.z, q];
      };
    if (d1 < d0 - 0.5) return null;
    // foot: from the joint to the road axis, stations count against the driving direction for off-ramps
    let ext;
    if (under) {
      const c = Math.cos(TH),
        a = RF * (1 - c),
        b = (D - a) / Math.tan(TH),
        arc = RF * Math.sin(TH);
      ext = LEAD + arc + b;
      const P = (t) => {
          // t: way from the joint
          if (t < LEAD) return [t, 0];
          const u = (t - LEAD) / RF;
          if (u < TH) return [LEAD + RF * Math.sin(u), RF * (1 - Math.cos(u))];
          const v = t - LEAD - RF * TH;
          return [LEAD + arc + v * c, a + v * Math.sin(TH)];
        },
        T = LEAD + RF * TH + (D - a) / Math.sin(TH);
      for (let i = 0; i <= 12; i++) {
        const [f, l] = P((T * i) / 12);
        foot.push(at(S - k * dir * (ext - f), d1 - l));
      }
    } else {
      ext = 48;
      for (let i = 0; i <= 6; i++) foot.push(at(S - k * dir * ext * (1 - i / 6), d1));
    }
    const J = S - k * dir * ext;
    return { d0, d1, J, foot, y0 };
  }
  /** Tries lengths of the free part between nose and joint; name for signs. */
  build(q, r, dir, off, name, skip) {
    const { d0, d1, J } = q,
      yj = q.y0,
      k = off ? 1 : -1,
      cands = [];
    for (const L of [185, 205, 225, 250, 280, 320])
      for (const sh of [55, 85]) {
        const l = Link.tip(r, dir, r.wrap(J - k * dir * L), off, off ? LANE_OFF : LANE_ON),
          tipS = J - k * dir * L;
        if (!this.B.free(l, 30)) continue;
        const line = [],
          n = Math.round(L / 7),
          m0 = (2 * OPEN) / NOSE;
        for (let i = 0; i <= n; i++) {
          const t = (L * i) / n,
            u = Math.min(1, t / sh),
            d = t >= sh ? d1 : d0 * (1 - ease(u)) + m0 * sh * (u ** 3 - 2 * u * u + u) + d1 * ease(u),
            p = r.car(r.wrap(tipS + k * dir * t), dir, d);
          line.push([p.x, p.z]);
        }
        const e = r.car(J, dir, d1),
          pose = { x: e.x, z: e.z, dx: e.dx, dz: e.dz, y: yj, g: 0 };
        cands.push(off ? { a: l, b: pose, line } : { a: pose, b: l, line: line.reverse() });
      }
    const low = (p) => this.clear(p, true);
    return this.B.best(
      name,
      cands.filter((c) => {
        const n = c.line.length,
          P = off ? c.line.slice(-Math.ceil(n * 0.55)) : c.line.slice(0, Math.ceil(n * 0.55));
        return P.every(low);
      }),
      { rmin: 40, floor: 0, g: 0.072, street: true, skipRoad: skip },
    );
  }
  /** All ramps that fit around station s of route r. road: 'under' when a trunk runs below, else the crossing road. want: least number of ramps, small: collector roads will do,
   *  turn: whoever leaves here can go back where he came from (exit of one carriageway, entry of the other). only: ramps of this carriageway alone (1 or -1, 0 = both).
   *  Afterwards one = the carriageway that alone got ramps, or 0. */
  site(r, s, under, want, small = false, turn = false, only = 0) {
    const g = this.g,
      n0 = this.B.ramps.length,
      m0 = this.B.links.length,
      made = [],
      ends = under
        ? [
            [
              s - 118,
              [
                [1, true],
                [-1, false],
              ],
            ],
            [
              s + 118,
              [
                [1, false],
                [-1, true],
              ],
            ],
          ]
        : [
            [
              s,
              [
                [1, true],
                [1, false],
              ],
            ],
            [
              s,
              [
                [-1, true],
                [-1, false],
              ],
            ],
          ];
    for (const [S0, jobs] of ends) {
      const S = r.wrap(S0),
        sd = jobs[0][0],
        ok = (e) => !e.x?.foot && e.st === 'G' && e.x?.under === r.id;
      let c, D, x, z, F;
      if (under) {
        c = r.at(S);
        F = this.roadAt(c.x, c.z, 9, ok);
        if (!F) continue;
        D = F.e.w / 2 + Math.max(F.e.swL, F.e.swR) + 4.4;
        x = c.x;
        z = c.z;
      } else {
        D = Math.max(31, r.off + (r.wAt(S) + RAMP_W) / 2 + OPEN + 1);
        const b = this.meet(r, S, sd, D - r.off, main(small));
        if (!b) continue;
        F = b.F;
        F.S = b.S;
        x = b.p.x;
        z = b.p.z;
      }
      const [ra, rb] = this.room(F.e, F.s);
      if (Math.min(ra, rb) < 100 || Math.min(F.s, g.length(F.e) - F.s) < 25) continue;
      const plans = [];
      for (const [dir, off] of jobs) {
        if (only && dir !== only) continue;
        const p = this.plan(r, dir, off, F.S ?? S, D, under, F.y);
        if (!p || !p.foot.every((v) => this.clear(v, true))) continue;
        const j = r.car(p.J, dir, p.d1),
          gy = this.env.H.at(j.x, j.z);
        p.y0 = Math.abs(gy - F.y) < 3 ? (gy + F.y) / 2 : F.y;
        plans.push([p, dir, off]);
      }
      for (const [p, dir, off] of plans) {
        const e0 = F.e,
          q = this.build(
            p,
            r,
            dir,
            off,
            `${r.zh} ${this.place(x, z)}${off ? '出口' : '入口'}`,
            (seg, i, n) => seg.e === e0 && (off ? i > n - 4 : i < 3),
          );
        if (q) {
          q.street = { off, r, S: F.S ?? S, dir };
          made.push({ q, p, F, off });
        }
      }
    }
    if (
      made.length < want ||
      (turn && !made.some((m) => m.off && made.some((q) => !q.off && q.q.street.dir !== m.q.street.dir)))
    ) {
      this.B.undo(n0, m0);
      return 0;
    }
    this.one = made.every((m) => m.q.street.dir === made[0].q.street.dir) ? made[0].q.street.dir : 0;
    this.feet(made);
    return made.length;
  }
  /** Cuts the junctions and adds the feet: both ramps of one place share the junction. made: [{ q ramp, p plan, F road place, off }] */
  feet(made) {
    const g = this.g,
      cut = new Map();
    for (const m of made) {
      const k = m.F;
      if (!cut.has(k)) {
        const p = m.p.foot[m.p.foot.length - 1],
          F = this.roadAt(p[0], p[1], 9, (e) => !e.x?.foot && e.st === 'G' && (!k.e.x?.under || e.x?.under));
        cut.set(k, F && this.node(F.e, F.s));
      }
      m.n = cut.get(k);
    }
    for (const m of made) {
      const { q, p, n, off } = m;
      if (!n) continue;
      const pose = off ? q.b : q.a,
        j = g.addNode(pose.x, pose.z, pose.y, K.JOINT);
      pose.node = j;
      const l = p.foot.length - 1,
        sx = n.x - p.foot[l][0],
        sz = n.z - p.foot[l][1],
        pts = p.foot.map((v, i) => [v[0] + sx * (i / l) ** 2, 0, v[1] + sz * (i / l) ** 2]);
      /* the junction may lie a little beside its place */ const L = len2(pts.map((v) => [v[0], v[2]]));
      let s = 0;
      pts.forEach((v, i) => {
        if (i) s += Math.hypot(v[0] - pts[i - 1][0], v[2] - pts[i - 1][2]);
        v[1] = pose.y + ((n.y - pose.y) * s) / L;
      });
      if (!off) pts.reverse();
      const e = g.addEdge(off ? j : n, off ? n : j, R.COLLECTOR, pts, {
        lf: 1,
        lb: 0,
        w: RAMP_W,
        swL: 0,
        swR: 0,
        med: 0,
        name: q.name,
        x: { foot: 1, noside: 1 },
      });
      this.env.addRoad(e);
      q.foot = e;
    }
  }
  /** Where a ground main road crosses the line beside carriageway dir (d metres left of its axis) near station s, not too askew: { F road place, S station, p } or null. */
  meet(r, s, dir, d, ok) {
    let b = null;
    for (let u = -60; u <= 60; u += 4) {
      const p = r.car(r.wrap(s + u), dir, d),
        F = this.roadAt(p.x, p.z, 4.2, ok);
      if (F && (!b || F.d < b.F.d)) b = { F, S: s + u, p };
    }
    if (!b) return null;
    const P = b.F.e.pts,
      i = Math.min(P.length - 2, this.seg(b.F.e, b.F.s)),
      dx = P[i + 1][0] - P[i][0],
      dz = P[i + 1][2] - P[i][2];
    return Math.abs(dx * b.p.dx + dz * b.p.dz) / Math.hypot(dx, dz) > 0.68 ? null : b;
  }
  /** A route that ends in town: finds the main road that takes over and cuts the carriageways back so that a ramp of at most 6 % reaches it. */
  landing(r, end) {
    const sg = end ? 1 : -1,
      D = 34;
    for (let s = end ? r.L - 5 : 5, k = 0; k < 500; k++, s -= 5 * sg) {
      const q = this.meet(r, s, sg, D - r.off, main(true)),
        w = q && this.meet(r, q.S, -sg, D - r.off, main(true));
      if (!w || [q, w].some((o) => Math.min(...this.room(o.F.e, o.F.s)) < 62)) continue;
      if (
        !this.plan(r, sg, true, q.S, D, false, 0)
          .foot.concat(this.plan(r, -sg, false, w.S, D, false, 0).foot)
          .every((v) => this.clear(v, true))
      )
        continue;
      for (let L = 200; L <= 420; L += 25) {
        const t = Math.round((q.S - sg * (48 + L)) / 25) * 25,
          l = Math.abs(q.S - t) - 48;
        if (t < 50 || t > r.L - 50) break;
        if (Math.abs(r.at(t).y - q.F.y) / (l - 35) > 0.056) continue;
        r.land = {
          end,
          t,
          D,
          sides: [
            [sg, true, q],
            [-sg, false, w],
          ],
        };
        if (end) r.to = { 1: t, [-1]: t };
        else r.from = { 1: t, [-1]: t };
        return true;
      }
    }
    this.log('no main road takes over from', r.id);
    return false;
  }
  /** the two ramps of a landing */
  land(r) {
    const { end, t, D, sides } = r.land,
      sg = end ? 1 : -1,
      made = [],
      P = sides.map(([dir, off, o]) => {
        const p = this.plan(r, dir, off, o.S, D, false, 0),
          j = r.car(p.J, dir, p.d1),
          gy = this.env.H.at(j.x, j.z);
        p.y0 = Math.abs(gy - o.F.y) < 3 ? (gy + o.F.y) / 2 : o.F.y;
        return { p, dir, off, F: o.F, l: Math.abs(p.J - t) };
      });
    for (const m of P) {
      const { p, dir, off, F, l } = m,
        n = Math.round(l / 7),
        T = new Tail(r, dir, t, off),
        e = r.car(p.J, dir, p.d1),
        pose = { x: e.x, z: e.z, dx: e.dx, dz: e.dz, y: p.y0, g: 0 },
        cands = [0.5, 0.65, 0.8].map((f) => {
          const line = [];
          for (let i = 0; i <= n; i++) {
            const u = (l * i) / n,
              c = r.car(t + sg * u, dir, p.d1 * ease((u - 12) / (f * l)));
            line.push([c.x, c.z]);
          }
          return off ? { a: T, b: pose, line } : { a: pose, b: T, line: line.reverse() };
        });
      const q = this.B.best(`${r.zh} ${this.place(pose.x, pose.z)}${off ? '出口' : '入口'}`, cands, {
        rmin: 40,
        floor: 0,
        g: 0.072,
        street: true,
        skipRoad: (sgm, i, k) => sgm.e === F.e && (off ? i > k - 4 : i < 3),
      });
      if (q) {
        q.street = { off, r, S: p.J, dir };
        made.push({ ...m, q });
      }
    }
    if (made.length < 2) this.log(`end of ${r.id}: ${made.length} of 2 ramps`, this.B.miss);
    this.feet(made);
    return made.length;
  }
  /** Parking area: a wide deck beside carriageway dir with bays on both sides, on a lane that leaves the route and joins it again. s: middle. */
  parking(r, dir, s, name) {
    const d0 = (r.wAt(s) + RAMP_W) / 2 + OPEN,
      d1 = r.wAt(s) / 2 + 3.4 + PARK / 2,
      W = 62,
      X = W + 46,
      L = 2 * X + BAYS,
      a = Link.tip(r, dir, r.wrap(s - (dir * L) / 2), true),
      b = Link.tip(r, dir, r.wrap(s + (dir * L) / 2), false);
    const no = (k) => (((this.no ??= {})[k] = (this.no[k] || 0) + 1), null);
    if (!this.B.free(a, 30) || !this.B.free(b, 30)) return no('link');
    const m = (2 * OPEN) / NOSE,
      line = [],
      n = Math.round(L / 7);
    const f = (t) => {
      const u = Math.min(1, t / W);
      return d0 * (1 - ease(u)) + m * W * (u ** 3 - 2 * u * u + u) + d1 * ease(u);
    };
    for (let i = 0; i <= n; i++) {
      const t = (L * i) / n,
        p = r.car(r.wrap(s + dir * (t - L / 2)), dir, f(Math.min(t, L - t)));
      line.push([p.x, p.z]);
    }
    if (line.some((p) => this.env.hit(p[0], p[1], 14).some((o) => o.kind === 'landmark'))) return no('pad');
    const q = this.B.best(name, [{ a, b, line, wide: [X, X + BAYS, PARK] }], { rmin: 60, g: 0.05, street: true });
    if (q) q.park = { name, s, dir };
    else no(this.B.miss);
    return q;
  }
  miss() {
    const m = JSON.stringify(this.no);
    this.no = {};
    return m;
  }
  seg(e, s) {
    let a = 0;
    for (let i = 1; i < e.pts.length; i++) {
      a += Math.hypot(e.pts[i][0] - e.pts[i - 1][0], e.pts[i][2] - e.pts[i - 1][2]);
      if (a >= s) return i - 1;
    }
    return e.pts.length - 2;
  }
}
/** Stations where a street ramp makes sense: junctions of the trunk below, or crossings with main roads. [{ s, under }] */
export function sites(r, g, env) {
  const o = [],
    add = (s, under) => {
      if (!o.some((q) => Math.abs(q.s - s) < 40)) o.push({ s, under });
    };
  for (const n of g.nodes) {
    const E = n.edges.map((i) => g.edges[i]).filter((e) => !e.dead);
    if (E.length < 3 || !E.some((e) => e.x?.under === r.id) || E.some((e) => e.x?.foot)) continue;
    const q = r.near(n.x, n.z);
    if (q.d < 12) add(q.s, true);
  }
  for (let i = 1; i < r.n; i++)
    for (const q of env.roads(r.C[i - 1], r.C[i], 0)) {
      const e = q.s.e;
      if (q.d > 0 || e.x?.under === r.id || e.cls === R.MOUNTAIN || e.st !== 'G' || e.x?.foot) continue;
      add(r.S[i], false);
    }
  return o.sort((a, b) => a.s - b.s);
}
