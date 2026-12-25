// Expressways and ramps: directions, lanes, merges and diverges, ramp ends in town, interchanges with all their turns, spacing, weaving, U-turns, tolls, parking areas.
// Works from net.skt, extras_tolls.json and extras_parkareas.json; limits from docs/reference/roads.json. The plan (plan/expressways.js) only says which ends lie at the map edge. About 10 s.
import { ROADS as R, NODE_KIND as K } from '../../core/constants.js';
import { closestOnLine, SpatialGrid, inPoly, segInt } from '../../core/geo.js';
import { EXPRESSWAYS } from '../../plan/expressways.js';
import {
  readNet,
  readJSON,
  arcsOf,
  strong,
  away,
  turnOf,
  atBorder,
  len2,
  median,
  r1,
  Faults,
} from '../lib/roadnet.mjs';
import { largest } from './connect.mjs';
export const title = 'expressways: directions, ramps, interchanges';
const EPS = 0.05,
  isX = (e) => e.cls === R.EXPRESSWAY,
  isR = (e) => e.cls === R.RAMP;
/** point at arc length s of a polyline [x, y, z] with heading */
const at = (p, S, s) => {
  let i = 1;
  while (i < p.length - 1 && S[i] < s) i++;
  const a = p[i - 1],
    b = p[i],
    l = S[i] - S[i - 1] || 1,
    t = Math.max(0, Math.min(1, (s - S[i - 1]) / l));
  return [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t,
    (b[0] - a[0]) / l,
    (b[2] - a[2]) / l,
  ];
};
const cum = (p) => {
  const S = [0];
  for (let i = 1; i < p.length; i++) S.push(S[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][2] - p[i - 1][2]));
  return S;
};
/** lateral (left +) and forward offset of a point from a pose */ const local = (q, x, z) => [
  (x - q[0]) * q[4] - (z - q[2]) * q[3],
  (x - q[0]) * q[3] + (z - q[2]) * q[4],
];
const join = (l) => {
  const p = [];
  for (const e of l)
    for (const q of e.pts)
      if (!p.length || Math.hypot(q[0] - p[p.length - 1][0], q[2] - p[p.length - 1][2]) > 0.02) p.push(q);
  return p;
};

export function inspect(g, V, tolls, parks) {
  const E = g.edges,
    N = g.nodes,
    F = new Faults(),
    M = {},
    X = E.filter(isX),
    RR = E.filter(isR),
    nm = (e) => (e.name >= 0 ? g.names[e.name] : ''),
    out = N.map(() => []),
    inn = N.map(() => []);
  for (const e of E)
    if (e.cls <= R.RAMP) {
      out[e.a].push(e);
      inn[e.b].push(e);
    }
  const feetAt = N.map(() => []);
  for (const e of E)
    if (e.x?.foot) {
      feetAt[e.a].push(e);
      feetAt[e.b].push(e);
    }
  const mid = (e) => e.pts[e.pts.length >> 1],
    bad = (kind, p, v, lim, w = 1, more = '') => F.add(kind, p[0] ?? p.x, p.length ? p[2] : p.z, v, lim, w, more);

  // ---- 1. one-way carriageways in pairs, the other one on the right
  const gap = [];
  let pairs = 0;
  for (const e of [...X, ...RR])
    if (!(e.lf > 0) || e.lb !== 0)
      bad('expressway or ramp with traffic in both directions', mid(e), `${e.lf}/${e.lb}`, 'n/0', 50, nm(e));
  for (const e of X) {
    const t = E[e.twin];
    if (!t || !isX(t)) {
      const p = mid(e);
      let near = false;
      for (const f of X)
        if (f !== e && nm(f) === nm(e) && Math.abs(mid(f)[0] - p[0]) + Math.abs(mid(f)[2] - p[2]) < 150 && f.twin < 0)
          near = true;
      if (!near) bad('carriageway without its opposite', p, 0, 1, 5, nm(e));
      continue;
    }
    const S = cum(e.pts),
      q = at(e.pts, S, S[S.length - 1] / 2),
      T = t.pts.map((p) => [p[0], p[2]]),
      c = closestOnLine(T, q[0], q[2]),
      a = T[c.i ?? 0],
      b = T[Math.min(T.length - 1, (c.i ?? 0) + 1)],
      l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1,
      cs = ((b[0] - a[0]) * q[3] + (b[1] - a[1]) * q[4]) / l,
      [lat] = local(q, c.x ?? a[0], c.z ?? a[1]);
    pairs++;
    gap.push(c.d - (e.w + t.w) / 2);
    if (cs > -0.9) bad('opposite carriageways do not run against each other', mid(e), r1(cs, 2), -1, 20, nm(e));
    if (lat > 0) bad('opposite carriageway on the left (traffic keeps left)', mid(e), r1(lat), '< 0', 30, nm(e));
    if (c.d < (e.w + t.w) / 2 - EPS) bad('carriageways overlap', mid(e), r1(c.d, 2), r1((e.w + t.w) / 2, 2), 10, nm(e));
  }
  M.carriageways = {
    km: r1(X.reduce((s, e) => s + len2(e.pts), 0) / 1000),
    pairs,
    gapMedian: r1(median(gap), 2),
    gapLeast: r1(Math.min(...gap), 2),
  };

  // ---- 2. every node of the expressways is one of the kinds a driver knows
  const kinds = { joint: 0, merge: 0, diverge: 0, edgeOfMap: 0, laneChange: 0, rampTakesOver: 0, foot: 0 },
    taper = [],
    gores = (n) => n.ex?.gore || [],
    extent = (poly, d) => {
      let a = 1e9,
        b = -1e9;
      for (const p of poly) {
        const t = p[0] * d[0] + p[1] * d[1];
        a = Math.min(a, t);
        b = Math.max(b, t);
      }
      return b - a;
    };
  for (const n of N) {
    const I = inn[n.id],
      O = out[n.id];
    if (!I.length && !O.length) continue;
    const other = n.edges.map((i) => E[i]).filter((e) => e.cls > R.RAMP),
      feet = other.filter((e) => e.x?.foot),
      wild = other.filter((e) => !e.x?.foot);
    if (wild.length && !(feet.length === 0 && I.length + O.length === 0)) {
      bad('a street hangs on an expressway or ramp', n, wild.length, 0, 100, `${nm(I[0] || O[0])}`);
      continue;
    }
    if (feet.length) {
      kinds.foot++;
      if (feet.length !== 1 || I.length + O.length !== 1 || !isR(I[0] || O[0]))
        bad(
          'odd joint between ramp and street',
          n,
          `${I.length} in, ${O.length} out, ${feet.length} feet`,
          '1 ramp, 1 foot',
          40,
        );
      continue;
    }
    if (I.length === 1 && O.length === 1) {
      const [a, b] = [I[0], O[0]],
        u = away(a, false),
        v = away(b, true),
        t = Math.abs(turnOf(u, v));
      if (t > 20) bad('kink between two pieces', n, r1(t), 20, t, nm(a));
      if (a.lf === b.lf && isX(a) === isX(b)) {
        kinds.joint++;
        continue;
      }
      if (isX(a) && isX(b)) kinds.laneChange++;
      else if (isX(a) !== isX(b)) kinds.rampTakesOver++;
      const l = Math.max(0, ...gores(n).map((q) => extent(q, v)));
      taper.push(l);
      if (l < V.merge_auxiliary_lane_taper_m.min)
        bad(
          'number of lanes changes without a taper',
          n,
          r1(l),
          V.merge_auxiliary_lane_taper_m.min,
          30,
          `${a.lf} to ${b.lf} lanes, ${nm(a)}`,
        );
      continue;
    }
    if (n.kind === K.MERGE && I.length === 2 && O.length === 1 && I.filter(isX).length === 1 && isX(O[0])) {
      kinds.merge++;
      if (I.find(isX).lf !== O[0].lf)
        bad('lanes of the carriageway change at a merge', n, `${I.find(isX).lf} to ${O[0].lf}`, 'equal', 20);
      continue;
    }
    if (n.kind === K.DIVERGE && O.length === 2 && I.length === 1 && O.filter(isX).length === 1 && isX(I[0])) {
      kinds.diverge++;
      if (O.find(isX).lf !== I[0].lf)
        bad('lanes of the carriageway change at a diverge', n, `${I[0].lf} to ${O.find(isX).lf}`, 'equal', 20);
      continue;
    }
    if (I.length + O.length === 1 && atBorder(n)) {
      kinds.edgeOfMap++;
      continue;
    }
    if (I.length + O.length === 1)
      bad(
        'expressway or ramp ends in the air',
        n,
        I.length ? 'no way on' : 'comes from nowhere',
        'merge, foot or map edge',
        80,
        nm(I[0] || O[0]),
      );
    else
      bad(
        'odd node on an expressway',
        n,
        `${I.length} in, ${O.length} out, kind ${n.kind}`,
        'merge or diverge',
        60,
        nm(I[0] || O[0]),
      );
  }
  M.nodes = { ...kinds, taperLeast: r1(Math.min(...taper), 1) };

  // ---- 3. carriageways as chains: number of the chain and station of every node
  const cw = new Map(),
    st = new Map(),
    chainLen = [],
    chains = [],
    nextX = (e) => out[e.b].find((q) => isX(q) && nm(q) === nm(e)),
    prevX = (e) => inn[e.a].find((q) => isX(q) && nm(q) === nm(e));
  for (const pass of [0, 1])
    for (const e of X) {
      if (cw.has(e.id) || (!pass && prevX(e))) continue;
      const c = [];
      let q = e,
        s = 0;
      while (q && !cw.has(q.id)) {
        cw.set(q.id, chains.length);
        c.push(q);
        q.s0 = s;
        if (!st.has(q.a)) st.set(q.a, s);
        s += len2(q.pts);
        st.set(q.b, st.get(q.b) ?? s);
        q = nextX(q);
      }
      chains.push({ l: c, name: nm(e), len: s, closed: q === e });
      chainLen.push(s);
    }
  const along = (c, a, b) => {
    let d = b - a;
    if (chains[c].closed) d = ((d % chains[c].len) + chains[c].len) % chains[c].len;
    return d;
  };

  // ---- 4. ramps from end to end
  const chain = [];
  {
    const seen = new Set();
    for (const e of RR) {
      if (seen.has(e.id)) continue;
      const p = inn[e.a].filter(isR);
      if (
        p.length === 1 &&
        out[e.a].filter(isR).length === 1 &&
        !inn[e.a].some(isX) &&
        !out[e.a].some(isX) &&
        N[e.a].edges.length === 2
      )
        continue;
      const c = [];
      let q = e;
      while (q && !seen.has(q.id)) {
        seen.add(q.id);
        c.push(q);
        const o = out[q.b].filter(isR);
        q = N[q.b].edges.length === 2 && o.length === 1 ? o[0] : null;
      }
      chain.push({ l: c, a: N[c[0].a], b: N[c[c.length - 1].b] });
    }
    for (const e of RR) if (!seen.has(e.id)) bad('ring of ramps without a way in', mid(e), 0, 1, 90, nm(e));
  }
  /** length of a polygon along the carriageway that begins (merge) or ends (diverge) at the node */ const extentOn = (
    e,
    fwd,
    poly,
  ) => {
    const l = [];
    let q = e,
      d = 0;
    while (q && d < 260) {
      l.push(q);
      d += len2(q.pts);
      q = fwd ? nextX(q) : prevX(q);
    }
    if (!fwd) l.reverse();
    const p = join(l).map((v) => [v[0], v[2]]);
    let a = 1e9,
      b = -1e9;
    for (const v of poly) {
      const s = closestOnLine(p, v[0], v[1]).s;
      a = Math.min(a, s);
      b = Math.max(b, s);
    }
    return b - a;
  };
  const parked = (c) =>
      (parks || []).some((q) =>
        c.l.some(
          (e) =>
            closestOnLine(
              e.pts.map((p) => [p[0], p[2]]),
              q.x,
              q.z,
            ).d < 2,
        ),
      ),
    onLen = [],
    offLen = [],
    noseL = [],
    tap = [],
    grade = [],
    radius = [],
    lens = { street: [], change: [] },
    limits = { short: 0 },
    move = [],
    spot = new Map();
  for (const c of chain) {
    const P = join(c.l),
      S = cum(P),
      L = S[S.length - 1],
      w = c.l[0].w,
      X0 = inn[c.a.id].find(isX),
      X1 = out[c.b.id].find(isX),
      Xa = out[c.a.id].find(isX),
      Xb = inn[c.b.id].find(isX),
      fa = feetAt[c.a.id][0],
      fb = feetAt[c.b.id][0];
    c.P = P;
    c.S = S;
    c.L = L;
    c.park = parked(c);
    c.from = X0 ? { x: X0, s: st.get(c.a.id), k: cw.get(X0.id) } : null;
    c.to = X1 ? { x: X1, s: st.get(c.b.id), k: cw.get(X1.id) } : null;
    c.fa = fa;
    c.fb = fb;
    const name = nm(c.l[0]),
      m = at(P, S, L / 2);
    void Xb;
    if (fa && fb) bad('ramp from street to street', m, 0, 1, 70, name);
    if (c.from && c.to && c.from.k === c.to.k && !c.park)
      bad('ramp leads back to the carriageway it came from', m, 0, 1, 70, name);
    (fa || fb ? lens.street : lens.change).push(L);
    // the lane beside the carriageway, the nose, the taper. rail: the carriageway seen from the node towards the free part of the ramp
    for (const [link, node, rail, back] of [
      [!!(X0 && Xa), c.a, Xa, false],
      [!!(X1 && Xb), c.b, Xb, true],
    ]) {
      if (!link) continue;
      const rl = [];
      {
        let q = rail,
          l = 0;
        while (q && l < 420) {
          rl.push(q);
          l += len2(q.pts);
          q = back ? prevX(q) : nextX(q);
        }
        if (back) rl.reverse();
      }
      const rp = join(rl).map((p) => [p[0], p[2]]),
        need = (rail.w + w) / 2,
        off = (s) => {
          const q = at(P, S, back ? L - s : s),
            k = closestOnLine(rp, q[0], q[2]),
            i = Math.min(rp.length - 2, k.i ?? 0),
            a = rp[i],
            b = rp[i + 1],
            l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1,
            d = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
          return [(q[0] - a[0]) * d[1] - (q[2] - a[1]) * d[0], q[3] * d[0] + q[4] * d[1]];
        };
      const [d0, h0] = off(0.01);
      if (d0 < 0) bad(back ? 'ramp joins on the right' : 'ramp leaves on the right', node, r1(d0), 'left', 60, name);
      if (h0 < 0.99) bad('ramp against the direction of the carriageway', node, r1(h0, 2), 1, 80, name);
      if (Math.abs(d0 - need) > 0.08)
        bad('ramp does not lie beside the carriageway at its node', node, r1(d0, 2), r1(need, 2), 10, name);
      let s = 0;
      while (s < Math.min(L, 400) && Math.abs(off(s)[0] - need) < 0.06) s += 2;
      let u = s;
      while (u < Math.min(L, 480) && off(u)[0] - need < 2.2) u += 2;
      const gp = gores(node).filter((_, i) => (node.ex.plain || []).includes(i)),
        t = Math.max(0, ...gp.map((q) => extentOn(back ? X1 : X0, back, q)));
      (back ? onLen : offLen).push(s);
      noseL.push(u - s);
      tap.push(t);
      c[back ? 'laneB' : 'laneA'] = u;
      const v = V[back ? 'merge_auxiliary_lane_length_m' : 'diverge_auxiliary_lane_length_m'];
      if (s < v.min)
        bad(
          back ? 'acceleration lane too short' : 'deceleration lane too short',
          node,
          r1(s, 0),
          v.min,
          v.min - s,
          name,
        );
      if (t < V[back ? 'merge_taper_length_m' : 'diverge_taper_length_m'].min * 0.96)
        bad('taper too short', node, r1(t, 0), V.merge_taper_length_m.min, 5, name);
    }
    // grade over 24 m, radius over 24 m steps (reference values for 40 km/h)
    let G = 0,
      gs = null,
      Rm = 1e9,
      rs = null;
    for (let s = 12; s <= L - 12; s += 8) {
      const a = at(P, S, s - 12),
        b = at(P, S, s + 12),
        q = at(P, S, s),
        v = Math.abs(b[1] - a[1]) / 24,
        x = q[0] - a[0],
        z = q[2] - a[2],
        x2 = b[0] - q[0],
        z2 = b[2] - q[2],
        t = Math.abs(Math.atan2(x * z2 - z * x2, x * x2 + z * z2)),
        r = 12 / (t || 1e-9);
      if (v > G) {
        G = v;
        gs = q;
      }
      if (r < Rm) {
        Rm = r;
        rs = q;
      }
    }
    grade.push(G * 100);
    radius.push(Rm);
    if (G * 100 > V.ramp_grade_max_pct.max + 0.25)
      bad('ramp too steep', gs, r1(G * 100), V.ramp_grade_max_pct.max, G * 100, name);
    if (Rm < V.ramp_radius_min_m.min)
      bad('ramp too tight', rs, r1(Rm), V.ramp_radius_min_m.min, V.ramp_radius_min_m.min - Rm, name);
    if (c.from && c.to && !c.park) move.push({ c, p: c.from.k, q: c.to.k, x: m[0], z: m[2] });
  }
  M.ramps = {
    n: chain.length,
    km: r1(RR.reduce((s, e) => s + len2(e.pts), 0) / 1000),
    toStreets: lens.street.length,
    betweenRoutes: lens.change.length,
    streetRampLength: {
      least: r1(Math.min(...lens.street), 0),
      median: r1(median(lens.street), 0),
      most: r1(Math.max(...lens.street), 0),
    },
    acceleration: { least: r1(Math.min(...onLen), 0), median: r1(median(onLen), 0) },
    deceleration: { least: r1(Math.min(...offLen), 0), median: r1(median(offLen), 0) },
    taperLeast: r1(Math.min(...tap), 0),
    noseLeast: r1(Math.min(...noseL), 0),
    gradeWorst: r1(Math.max(...grade)),
    over7pct: grade.filter((v) => v > V.ramp_grade_max_pct.typical).length,
    radiusLeast: r1(Math.min(...radius), 0),
    radiusBelow50: radius.filter((v) => v < V.ramp_radius_min_m.typical).length,
  };

  // ---- 5. feet: where ramps meet the street
  let on = 0,
    offR = 0;
  const angle = [],
    sig = [];
  for (const e of E) {
    if (!e.x?.foot) continue;
    const ra = out[e.b].find(isR),
      rb = inn[e.a].find(isR),
      ra2 = out[e.a].find(isR),
      rb2 = inn[e.b].find(isR),
      isOn = !!(ra || ra2),
      n = N[isOn ? (ra ? e.a : e.b) : rb ? e.b : e.a],
      p = mid(e);
    if (!ra && !rb && !ra2 && !rb2) {
      bad('ramp foot without a ramp', p, 0, 1, 60);
      continue;
    }
    isOn ? on++ : offR++;
    const right = isOn ? (ra ? e.lf > 0 && !e.lb : e.lb > 0 && !e.lf) : rb ? e.lf > 0 && !e.lb : e.lb > 0 && !e.lf;
    if (!right)
      bad(
        'foot of a ramp open against the traffic',
        p,
        `${e.lf}/${e.lb}`,
        'one way',
        100,
        isOn ? 'on-ramp' : 'off-ramp',
      );
    const arms = n.edges.map((i) => E[i]).filter((q) => q !== e && !q.x?.foot),
      road = arms.filter(
        (q) => (q.cls >= R.TRUNK && q.cls <= R.COLLECTOR) || q.cls === R.INDUSTRIAL || q.cls === R.MOUNTAIN,
      );
    if (road.length < 2)
      bad('ramp does not end at a junction with a main road', n, road.length, 2, 50, isOn ? 'on-ramp' : 'off-ramp');
    const u = away(e, e.a === n.id);
    let a = 180;
    for (const q of road) {
      const v = away(q, q.a === n.id);
      a = Math.min(a, (Math.acos(Math.max(-1, Math.min(1, u[0] * v[0] + u[1] * v[1]))) * 180) / Math.PI);
    }
    if (road.length) angle.push(a);
    /* slip roads may leave at a flat angle: junction_angle_deg is about main roads that cross, so this is only told */ if (
      n.ctrl === 1
    )
      sig.push(1);
  }
  M.feet = {
    on,
    off: offR,
    angleLeast: r1(Math.min(...angle), 0),
    angleMedian: r1(median(angle), 0),
    below60deg: angle.filter((v) => v < V.junction_angle_deg.min).length,
    below40deg: angle.filter((v) => v < 40).length,
    withSignals: sig.length,
  };
  if (Math.abs(on - offR) > 0.15 * (on + offR))
    bad('numbers of on-ramps and off-ramps differ', [0, 0, 0], `${on}/${offR}`, 'about equal', 5);

  // ---- 6. interchanges: where two routes cross or one ends on the other
  const sg = new SpatialGrid(300),
    cross = [];
  for (const e of X)
    if (e.twin < 0 || e.id < e.twin)
      for (let i = 1; i < e.pts.length; i++) {
        const a = e.pts[i - 1],
          b = e.pts[i];
        sg.insert(
          { e, a: [a[0], a[2]], b: [b[0], b[2]] },
          Math.min(a[0], b[0]),
          Math.min(a[2], b[2]),
          Math.max(a[0], b[0]),
          Math.max(a[2], b[2]),
        );
      }
  for (const e of X)
    if (e.twin < 0 || e.id < e.twin)
      for (let i = 1; i < e.pts.length; i++) {
        const a = [e.pts[i - 1][0], e.pts[i - 1][2]],
          b = [e.pts[i][0], e.pts[i][2]];
        sg.query(Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1]), (h) => {
          if (nm(h.e) <= nm(e)) return;
          const r = segInt(a, b, h.a, h.b);
          if (r && !cross.some((q) => q.A === nm(e) && q.B === nm(h.e) && Math.hypot(q.x - r.x, q.z - r.z) < 400))
            cross.push({ A: nm(e), B: nm(h.e), x: r.x, z: r.z, type: 'crossing' });
        });
      }
  for (const [k, c] of chains.entries()) {
    if (c.closed) continue;
    const e = c.l[c.l.length - 1],
      n = N[e.b];
    if (atBorder(n) || !out[n.id].some(isR)) continue;
    if (
      feetAt.some &&
      out[n.id].filter(isR).length === 1 &&
      chain.some((q) => q.a === n && q.fb) &&
      !move.some((q) => q.p === k)
    )
      continue; // ends in town: a landing
    const to = new Map();
    for (const m of move)
      if (m.p === k && chain.includes(m.c) && Math.hypot(m.x - n.x, m.z - n.z) < 1500)
        to.set(chains[m.q].name, (to.get(chains[m.q].name) || 0) + 1);
    const B = [...to].sort((a, b) => b[1] - a[1])[0]?.[0];
    if (!B) {
      bad('route ends without a connection', n, 0, 2, 60, c.name);
      continue;
    }
    cross.push({ A: c.name, B, x: n.x, z: n.z, type: 'end on a route', k });
  }
  const cwOf = (name) =>
      chains
        .map((c, k) => [c, k])
        .filter(([c]) => c.name === name)
        .map(([, k]) => k),
    full = { crossing: 0, 'end on a route': 0 },
    miss = [];
  for (const j of cross) {
    const A = cwOf(j.A),
      B = cwOf(j.B),
      has = (p, q) => move.some((m) => m.p === p && m.q === q && Math.hypot(m.x - j.x, m.z - j.z) < 1700),
      want = [];
    if (j.type === 'crossing') for (const p of A) for (const q of B) want.push([p, q], [q, p]);
    else {
      const inn2 = A.filter((k) => k !== j.k);
      for (const q of B) {
        want.push([j.k, q]);
        for (const p of inn2) want.push([q, p]);
      }
    }
    const no = want.filter(([p, q]) => !has(p, q));
    if (no.length === want.length && j.type === 'crossing') {
      bad('routes cross without an interchange', [j.x, 0, j.z], 0, want.length, 40, `${j.A} x ${j.B}`);
      continue;
    }
    if (!no.length) full[j.type]++;
    else
      for (const [p, q] of no) {
        miss.push(`${chains[p].name} > ${chains[q].name}`);
        bad(
          'interchange without one of its turns',
          [j.x, 0, j.z],
          want.length - no.length,
          want.length,
          45,
          `${chains[p].name} to ${chains[q].name}, ${heading(chains[p].l, j)} to ${heading(chains[q].l, j)}`,
        );
      }
  }
  function heading(l, j) {
    let b = null,
      d = 1e9;
    for (const e of l) {
      const p = mid(e),
        q = Math.hypot(p[0] - j.x, p[2] - j.z);
      if (q < d) {
        d = q;
        b = e;
      }
    }
    const v = away(b, true);
    return ['north', 'east', 'south', 'west'][Math.round((Math.atan2(v[0], -v[1]) * 2) / Math.PI + 4) % 4] + 'bound';
  }
  M.interchanges = {
    places: cross.length,
    crossings: cross.filter((j) => j.type === 'crossing').length,
    ends: cross.filter((j) => j.type !== 'crossing').length,
    complete: full,
    missingTurns: miss.length,
  };

  // ---- 7. spacing along the carriageways: weaving between merge and diverge, access, interchanges
  const weave = [],
    tight = [],
    byCw = chains.map(() => []);
  for (const c of chain) {
    if (c.from) byCw[c.from.k].push({ s: c.from.s, off: 1, l: c.laneA || 0, c, n: c.a });
    if (c.to) byCw[c.to.k].push({ s: c.to.s, off: 0, l: c.laneB || 0, c, n: c.b });
  }
  byCw.forEach((l, k) => {
    l.sort((a, b) => a.s - b.s);
    for (let i = 0; i < l.length; i++) {
      const p = l[i],
        q = l[(i + 1) % l.length];
      if (i === l.length - 1 && !chains[k].closed) break;
      if (p.off || !q.off || p === q) continue;
      const free = along(k, p.s, q.s),
        w = free + p.l + q.l;
      weave.push(w);
      tight.push(free);
      if (w < V.weaving_length_min_urban_m.min)
        bad(
          'weaving too short between an on-ramp and the next exit',
          p.n,
          r1(w, 0),
          V.weaving_length_min_urban_m.min,
          20,
          chains[k].name,
        );
      if (free < 2 * V.merge_taper_length_m.min)
        bad('tapers of an on-ramp and the next exit overlap', p.n, r1(free, 0), 150, 15, chains[k].name);
    }
  });
  const C2 = EXPRESSWAYS.find((r) => r.id === 'C2').pts,
    inC2 = (x, z) => inPoly(C2, x, z),
    names = [...new Set(chains.map((c) => c.name))],
    acc = { in: { km: 0, n: 0 }, out: { km: 0, n: 0 } },
    jd = [];
  for (const name of names) {
    const k = chains.reduce((b, c, i) => (c.name === name && (b < 0 || c.len > chains[b].len) ? i : b), -1),
      c = chains[k],
      line = join(c.l).map((p) => [p[0], p[2]]);
    for (let i = 1; i < line.length; i++)
      acc[inC2(line[i][0], line[i][1]) ? 'in' : 'out'].km +=
        Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]) / 1000;
    const near = (n) => closestOnLine(line, n.x, n.z),
      S = chain
        .filter((q) => (q.fa || q.fb) && !q.park)
        .map((q) => ({ n: q.fa ? q.b : q.a, x: q.fa ? q.to : q.from }))
        .filter((q) => q.x && chains[q.x.k].name === name)
        .map((q) => ({ s: near(q.n).s, x: q.n.x, z: q.n.z }))
        .sort((a, b) => a.s - b.s);
    let last = -1e9;
    for (const q of S) {
      if (q.s - last > 420) acc[inC2(q.x, q.z) ? 'in' : 'out'].n++;
      last = q.s;
    }
    const Js = cross
      .filter((j) => j.A === name || j.B === name)
      .map((j) => ({ s: near(j).s, j }))
      .sort((a, b) => a.s - b.s);
    for (let i = 1; i < Js.length; i++) {
      const d = Js[i].s - Js[i - 1].s;
      jd.push(d);
      if (d < V.expressway_junction_spacing_m.min)
        bad(
          'interchanges too close together',
          [Js[i].j.x, 0, Js[i].j.z],
          r1(d, 0),
          V.expressway_junction_spacing_m.min,
          8,
          name,
        );
    }
  }
  const ai = (acc.in.km / (acc.in.n || 1)) * 1000,
    ao = (acc.out.km / (acc.out.n || 1)) * 1000;
  M.spacing = {
    weavingLeast: r1(Math.min(...weave), 0),
    weavingMedian: r1(median(weave), 0),
    weavingBelow400: weave.filter((v) => v < V.weaving_length_min_urban_m.typical).length,
    betweenTapersLeast: r1(Math.min(...tight), 0) - 150,
    accessInsideC2_m: r1(ai, 0),
    accessOutsideC2_m: r1(ao, 0),
    interchangeMedian: r1(median(jd), 0),
    interchangeLeast: r1(Math.min(...jd), 0),
    interchangeMost: r1(Math.max(...jd), 0),
  };
  if (ai < V.expressway_ramp_spacing_inner_m.min || ai > V.expressway_ramp_spacing_inner_m.max)
    bad(
      'distance of street access inside C2',
      [0, 0, 0],
      r1(ai, 0),
      `${V.expressway_ramp_spacing_inner_m.min}-${V.expressway_ramp_spacing_inner_m.max}`,
      30,
    );
  if (ao < V.expressway_ramp_spacing_outer_m.min || ao > V.expressway_ramp_spacing_outer_m.max)
    bad(
      'distance of street access outside C2',
      [0, 0, 0],
      r1(ao, 0),
      `${V.expressway_ramp_spacing_outer_m.min}-${V.expressway_ramp_spacing_outer_m.max}`,
      30,
    );

  // ---- 8. turning round: from every exit to the opposite carriageway at the same place, over ramps and main roads; tunnels do not count, nobody can leave there. No reference value: more than two exits of the outer distance (max) and back is a trap
  const A = arcsOf(g),
    { comp, nc } = strong(A),
    big = largest(A, comp, nc).big,
    main = new Uint8Array(E.length),
    lim = V.expressway_ramp_spacing_outer_m.max * 4;
  for (const e of E) main[e.id] = e.cls <= R.RAMP || !e.dist ? 1 : 0;
  const ut = [];
  let noTurn = 0,
    beyond = 0,
    outside = 0;
  /** pieces that only cars from beyond the map use: no entry between the edge and here. Whoever leaves there comes back over the streets, the way is part of verify/checks/connect.mjs */ const fromOut =
    new Set();
  for (const c of chains)
    if (!c.closed && atBorder(N[c.l[0].a]))
      for (const e of c.l) {
        if (N[e.a].kind === K.MERGE) break;
        fromOut.add(e.id);
      }
  /** pieces of carriageway from which no exit follows before the edge of the map */ const offMap = new Set(),
    exits = [];
  for (const c of chains) {
    const l = c.l;
    if (!c.closed && atBorder(N[l[l.length - 1].b]) && !out[l[l.length - 1].b].length)
      for (let i = l.length - 1; i >= 0; i--) {
        offMap.add(l[i].id);
        if (N[l[i].a].kind === K.DIVERGE) break;
      }
    let run = 0,
      from = null;
    const end = (e) => {
      if (from && run > 0) {
        exits.push(run);
        if (run > V.expressway_ramp_spacing_outer_m.max)
          bad('long stretch without an exit', from, r1(run, 0), V.expressway_ramp_spacing_outer_m.max, 12, c.name);
      }
      run = 0;
      from = mid(e);
    };
    for (const e of l) {
      if (N[e.a].kind === K.DIVERGE || !from) end(e);
      if (e.st !== 'T') run += len2(e.pts);
    }
    end(l[l.length - 1]);
  }
  {
    const D = new Float64Array(A.n),
      stamp = new Uint32Array(A.n),
      done = new Uint32Array(A.n);
    let run = 0;
    for (const [k, c] of chains.entries()) {
      void k;
      let last = -1e9;
      for (const e of c.l) {
        if (e.s0 - last < 1500 || e.twin < 0) continue;
        last = e.s0;
        run++;
        const hv = [e.id * 2],
          hk = [0],
          goal = e.twin * 2;
        D[e.id * 2] = 0;
        stamp[e.id * 2] = run;
        let r = null;
        const push = (v, x) => {
            let i = hv.length;
            hv.push(v);
            hk.push(x);
            while (i) {
              const p = (i - 1) >> 1;
              if (hk[p] <= x) break;
              hv[i] = hv[p];
              hk[i] = hk[p];
              i = p;
            }
            hv[i] = v;
            hk[i] = x;
          },
          pop = () => {
            const v = hv[0],
              lv = hv.pop(),
              lk = hk.pop(),
              m = hv.length;
            if (m) {
              let i = 0;
              for (;;) {
                let q = 2 * i + 1;
                if (q >= m) break;
                if (q + 1 < m && hk[q + 1] < hk[q]) q++;
                if (hk[q] >= lk) break;
                hv[i] = hv[q];
                hk[i] = hk[q];
                i = q;
              }
              hv[i] = lv;
              hk[i] = lk;
            }
            return v;
          };
        while (hv.length) {
          const v = pop();
          if (done[v] === run) continue;
          done[v] = run;
          if (v === goal) {
            r = D[v];
            break;
          }
          if (D[v] > 80000) break;
          for (let i = A.off[v]; i < A.off[v + 1]; i++) {
            const w = A.next[i];
            if (!main[w >> 1] || A.kind[i] === 201) continue;
            const x = D[v] + (E[w >> 1].st === 'T' ? 0 : A.len[w >> 1]);
            if (done[w] !== run && (stamp[w] !== run || x < D[w])) {
              D[w] = x;
              stamp[w] = run;
              push(w, x);
            }
          }
        } // not over the edge of the map
        const p = mid(e);
        if (r === null) {
          if (offMap.has(e.id)) beyond++;
          else if (fromOut.has(e.twin)) outside++;
          else {
            noTurn++;
            bad('no way to turn round', p, 'none', 'any', 40, c.name);
          }
        } else {
          ut.push(r);
          if (r > lim) bad('long way to turn round', p, r1(r / 1000), r1(lim / 1000), r / lim, `km, ${c.name}`);
        }
      }
    }
  }
  M.spacing.longestWithoutExit = r1(Math.max(...exits), 0);
  M.uTurn = {
    places: ut.length + noTurn + beyond + outside,
    none: noTurn,
    otherSideOnlyFromOutside: outside,
    nextExitBeyondTheMap: beyond,
    medianKm: r1(median(ut) / 1000),
    p95Km: r1(median(ut, 0.95) / 1000),
    mostKm: r1(Math.max(...ut) / 1000),
  };

  // ---- 9. every piece in the network, tolls and parking areas on their lanes
  let cut = 0;
  for (const e of [...X, ...RR])
    if (comp[e.id * 2] !== big) {
      cut++;
      bad('expressway piece that nobody can reach or leave', mid(e), 0, 1, 60, nm(e));
    }
  M.cutOffPieces = cut;
  const G = new SpatialGrid(100);
  for (const e of [...X, ...RR])
    for (let i = 1; i < e.pts.length; i++) {
      const a = e.pts[i - 1],
        b = e.pts[i];
      G.insert({ e, a, b }, Math.min(a[0], b[0]), Math.min(a[2], b[2]), Math.max(a[0], b[0]), Math.max(a[2], b[2]));
    }
  const under = (q) => {
    let r = null;
    G.query(q.x - 4, q.z - 4, q.x + 4, q.z + 4, (h) => {
      const c = closestOnLine(
          [
            [h.a[0], h.a[2]],
            [h.b[0], h.b[2]],
          ],
          q.x,
          q.z,
        ),
        l = Math.hypot(h.b[0] - h.a[0], h.b[2] - h.a[2]) || 1,
        y = h.a[1] + (h.b[1] - h.a[1]) * Math.min(1, c.s / l);
      if (Math.abs(y - q.y) < 3 && (!r || c.d < r.d))
        r = {
          d: c.d,
          e: h.e,
          dy: y - q.y,
          cos: ((h.b[0] - h.a[0]) * Math.sin(q.yaw) + (h.b[2] - h.a[2]) * Math.cos(q.yaw)) / l,
        };
    });
    return r;
  };
  const paid = new Set();
  let tb = 0,
    th = 0;
  for (const t of tolls || []) {
    const r = under(t);
    if (r && r.d <= 0.6 && Math.abs(r.dy) > 0.3) {
      th++;
      paid.add(r.e.id);
      bad('toll gate floats above its road or sinks into it', [t.x, 0, t.z], r1(-r.dy, 2), 0.3, 25, t.name);
    } else if (!r || r.d > 0.6) {
      tb++;
      bad('toll gate beside its road', [t.x, 0, t.z], r ? r1(r.d, 2) : 'no road', 0.6, 20, t.name);
    } else if (r.cos < 0.98) {
      tb++;
      bad('toll gate against the traffic', [t.x, 0, t.z], r1(r.cos, 2), 1, 20, t.name);
    } else paid.add(r.e.id);
  }
  const onR = chain.filter((c) => c.fa),
    free = onR.filter((c) => !c.l.some((e) => paid.has(e.id)));
  for (const c of free) bad('on-ramp without a toll gate', c.a, 0, 1, 3, nm(c.l[0]));
  let pb = 0;
  for (const q of parks || []) {
    const r = under(q),
      c = r && chain.find((k) => k.l.includes(r.e));
    if (!r || !c || !c.from || !c.to || c.from.k !== c.to.k || comp[r.e.id * 2] !== big) {
      pb++;
      bad('parking area without way in and out on the same carriageway', [q.x, 0, q.z], 0, 1, 40, q.name);
    }
  }
  M.tolls = { gates: (tolls || []).length, wrong: tb, wrongHeight: th, onRampsWithout: free.length };
  M.parking = { areas: (parks || []).length, wrong: pb };
  const minor = new Set(['on-ramp without a toll gate']);
  return { pass: !F.l.some((q) => !minor.has(q.kind)), metrics: M, failures: F.list(), F };
}
export async function check({ build, ref }) {
  const g = readNet(build),
    r = inspect(
      g,
      ref('roads').values,
      readJSON(build, 'extras_tolls.json', null),
      readJSON(build, 'extras_parkareas.json', null),
    );
  delete r.F;
  return r;
}
