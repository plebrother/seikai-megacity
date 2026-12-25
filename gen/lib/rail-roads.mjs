// What the railway changes about the main roads: trams get the middle of a street, busy roads dive below ground level track, quiet ones cross it on the level.
import { ROADS as R, ROAD_LIST, NODE_KIND, roadWidth } from '../../core/constants.js';
import { arcs, even, DS, at } from './rail-align.mjs';
import { ROAD_BELOW } from './rail-profile.mjs';
const hyp = Math.hypot,
  r3 = (v) => Math.round(v * 1000) / 1000,
  clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const segDist = (x, z, a, b) => {
  const dx = b[0] - a[0],
    dz = b[1] - a[1],
    t = clamp(((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1), 0, 1);
  return hyp(x - a[0] - dx * t, z - a[1] - dz * t);
};
const lineDist = (x, z, p) => {
  let d = 1e9;
  for (let i = 1; i < p.length; i++) d = Math.min(d, segDist(x, z, p[i - 1], p[i]));
  return d;
};

// ------------------------------------------------------------------------------------------------ trams
export const TRAM = { strip: 10.4, r: 32, rmin: 25, above: 8, below: 7.7 }; // height differences to other lines that leave room for a tram
/** Way of a tram through the main roads, close to the wanted line. Returns [{ e, back }...] or null. */
export function tramRoute(g, want, avoid = new Set()) {
  let x0 = 1e9,
    z0 = 1e9,
    x1 = -1e9,
    z1 = -1e9;
  for (const [x, z] of want) {
    x0 = Math.min(x0, x - 900);
    x1 = Math.max(x1, x + 900);
    z0 = Math.min(z0, z - 900);
    z1 = Math.max(z1, z + 900);
  }
  const inb = (n) => n.x > x0 && n.x < x1 && n.z > z0 && n.z < z1,
    F = { [R.AVENUE]: 1, [R.TRUNK]: 1.25, [R.BOULEVARD]: 1.1, [R.COLLECTOR]: 1.6, [R.INDUSTRIAL]: 2 },
    E = [];
  for (const e of g.edges) {
    if (
      e.dead ||
      e.lvl !== 0 ||
      (e.st !== 'G' && e.st !== 'B') ||
      !F[e.cls] ||
      !e.lf ||
      !e.lb ||
      e.x?.foot ||
      avoid.has(e)
    )
      continue;
    const a = g.nodes[e.a],
      b = g.nodes[e.b];
    if (!inb(a) || !inb(b)) continue;
    let L = 0,
      c = 0;
    for (let i = 1; i < e.pts.length; i++) {
      const p = e.pts[i - 1],
        q = e.pts[i],
        l = hyp(q[0] - p[0], q[2] - p[2]),
        d = lineDist((p[0] + q[0]) / 2, (p[2] + q[2]) / 2, want),
        gr = Math.abs(q[1] - p[1]) / (l || 1);
      L += l;
      c += l * (1 + (d / 240) ** 1.5 + (gr > 0.05 ? (gr - 0.05) * 260 : 0));
    }
    const own = e.x?.tram || (g.names[e.name] || '').includes('电车') ? 0.4 : 1,
      n = e.pts.length,
      dir = (p, q) => {
        const l = hyp(q[0] - p[0], q[2] - p[2]) || 1;
        return [(q[0] - p[0]) / l, (q[2] - p[2]) / l];
      };
    E.push({ e, L, c: c * F[e.cls] * own, d0: dir(e.pts[0], e.pts[1]), d1: dir(e.pts[n - 2], e.pts[n - 1]) });
  }
  const by = new Map();
  E.forEach((q, i) => {
    for (const [n, back] of [
      [q.e.a, 0],
      [q.e.b, 1],
    ]) {
      if (!by.has(n)) by.set(n, []);
      by.get(n).push(i * 2 + back);
    }
  });
  const near = (p) => {
      let b = null,
        bd = 1e9;
      for (const n of by.keys()) {
        const q = g.nodes[n],
          d = hyp(q.x - p[0], q.z - p[1]) + (by.get(n).length < 2 ? 40 : 0);
        if (d < bd) {
          bd = d;
          b = n;
        }
      }
      return b;
    },
    A = near(want[0]),
    Z = near(want[want.length - 1]);
  if (A === null || A === Z) return null;
  const D = new Map(),
    prev = new Map(),
    heap = [],
    push = (c, k) => {
      heap.push([c, k]);
      let i = heap.length - 1;
      while (i) {
        const p = (i - 1) >> 1;
        if (heap[p][0] <= heap[i][0]) break;
        [heap[p], heap[i]] = [heap[i], heap[p]];
        i = p;
      }
    },
    pop = () => {
      const t = heap[0],
        l = heap.pop();
      if (heap.length) {
        heap[0] = l;
        let i = 0;
        for (;;) {
          let m = i;
          for (const c of [2 * i + 1, 2 * i + 2]) if (c < heap.length && heap[c][0] < heap[m][0]) m = c;
          if (m === i) break;
          [heap[m], heap[i]] = [heap[i], heap[m]];
          i = m;
        }
      }
      return t;
    };
  for (const k of by.get(A)) {
    const c = E[k >> 1].c;
    D.set(k, c);
    push(c, k);
  }
  let end = -1;
  while (heap.length) {
    const [c, k] = pop();
    if (c > D.get(k) + 1e-9) continue;
    const q = E[k >> 1],
      back = k & 1,
      to = back ? q.e.a : q.e.b;
    if (to === Z) {
      end = k;
      break;
    }
    const u = back ? [-q.d0[0], -q.d0[1]] : q.d1;
    for (const m of by.get(to)) {
      if (m >> 1 === k >> 1) continue;
      const w = E[m >> 1],
        v = m & 1 ? [-w.d1[0], -w.d1[1]] : w.d0,
        cos = u[0] * v[0] + u[1] * v[1];
      if (cos < -0.35) continue;
      const nc = c + w.c + 120 * (1 - cos) + 480 * (1 - cos) ** 2 + 4;
      if (nc < (D.get(m) ?? 1e18)) {
        D.set(m, nc);
        prev.set(m, k);
        push(nc, m);
      }
    }
  }
  if (end < 0) return null;
  const way = [];
  for (let k = end; k !== undefined; k = prev.get(k)) way.unshift({ e: E[k >> 1].e, back: !!(k & 1) });
  return way;
}
/** Polyline with every bend sharper than about 8 degrees replaced by a curve of radius r that starts and ends on the old line. p: [[x, y, z]...]. */
function roundBends(p, r) {
  const S = [0];
  for (let i = 1; i < p.length; i++) S.push(S[i - 1] + hyp(p[i][0] - p[i - 1][0], p[i][2] - p[i - 1][2]));
  const L = S[S.length - 1],
    pt = (s) => {
      let i = 1;
      while (i < p.length - 1 && S[i] < s) i++;
      const t = clamp((s - S[i - 1]) / (S[i] - S[i - 1] || 1), 0, 1);
      return [0, 1, 2].map((k) => p[i - 1][k] + (p[i][k] - p[i - 1][k]) * t);
    },
    dir = (s) => {
      const a = pt(Math.max(0, s - 4)),
        b = pt(Math.min(L, s + 4)),
        l = hyp(b[0] - a[0], b[2] - a[2]) || 1;
      return [(b[0] - a[0]) / l, (b[2] - a[2]) / l];
    };
  const C = [];
  for (let i = 1; i < p.length - 1; i++) {
    const a = dir(S[i] - 7),
      b = dir(S[i] + 7),
      th = Math.acos(clamp(a[0] * b[0] + a[1] * b[1], -1, 1));
    if (th < 0.14) continue;
    const T = Math.max(8, r * Math.tan(Math.min(1.35, th) / 2) * 1.08),
      l = C[C.length - 1];
    if (l && S[i] - T < l[1] + 2) l[1] = Math.max(l[1], S[i] + T);
    else C.push([S[i] - T, S[i] + T]);
  }
  const o = [],
    cut = (a, b) => {
      for (let s = a; ; s += 6) {
        const g = Math.min(s, b);
        o.push(pt(g));
        if (g >= b) break;
      }
    };
  let from = 0;
  for (const [a0, b0] of C) {
    const a = Math.max(from, a0, 0),
      b = Math.min(b0, L);
    if (b - a < 4) continue;
    if (a > from + 1) cut(from, a);
    const A = pt(a),
      B = pt(b),
      u = dir(Math.max(0, a - 3)),
      v = dir(Math.min(L, b + 3)),
      w = hyp(B[0] - A[0], B[2] - A[2]),
      cos = clamp(u[0] * v[0] + u[1] * v[1], -1, 1),
      k = (w * 4) / (3 * (1 + Math.sqrt((1 + cos) / 2))) / 1;
    for (let i = 0; i <= 12; i++) {
      const t = i / 12,
        m = 1 - t,
        c = [m * m * m, 3 * m * m * t, 3 * m * t * t, t * t * t],
        f = (k / 2) * 1;
      o.push([
        A[0] * (c[0] + c[1]) + u[0] * f * c[1] + B[0] * (c[2] + c[3]) - v[0] * f * c[2],
        A[1] + (B[1] - A[1]) * t,
        A[2] * (c[0] + c[1]) + u[1] * f * c[1] + B[2] * (c[2] + c[3]) - v[1] * f * c[2],
      ]);
    }
    from = b;
  }
  cut(from, L);
  return o.filter((q, i) => !i || hyp(q[0] - o[i - 1][0], q[2] - o[i - 1][2]) > 0.3);
}
/** Gives the points of the streets a tram uses the height of its track; side streets reach the new height of the junction within 45 m. */
function gradeStreet(g, edges, P, Y) {
  const G = new Map(),
    key = (x, z) => Math.floor(x / 40) * 4096 + Math.floor(z / 40);
  P.forEach((p, i) => {
    const k = key(p[0], p[1]);
    if (!G.has(k)) G.set(k, []);
    G.get(k).push(i);
  });
  const yAt = (x, z) => {
    let b = -1,
      bd = 30;
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++)
        for (const q of G.get(key(x + i * 40, z + j * 40)) || []) {
          const d = hyp(P[q][0] - x, P[q][1] - z);
          if (d < bd) {
            bd = d;
            b = q;
          }
        }
    if (b < 0) return null;
    let r = null,
      rd = 1e9;
    for (const k of [b - 1, b]) {
      if (k < 0 || k > P.length - 2) continue;
      const dx = P[k + 1][0] - P[k][0],
        dz = P[k + 1][1] - P[k][1],
        t = clamp(((x - P[k][0]) * dx + (z - P[k][1]) * dz) / (dx * dx + dz * dz || 1), 0, 1),
        d = hyp(x - P[k][0] - dx * t, z - P[k][1] - dz * t);
      if (d < rd) {
        rd = d;
        r = Y[k] + (Y[k + 1] - Y[k]) * t;
      }
    }
    return r;
  };
  const own = new Set(edges),
    nodes = new Set(edges.flatMap((e) => [e.a, e.b]));
  for (const e of own)
    for (const p of e.pts) {
      const y = yAt(p[0], p[2]);
      if (y !== null) p[1] = r3(y);
    }
  for (const n of nodes) {
    const q = g.nodes[n],
      y = yAt(q.x, q.z);
    if (y === null) continue;
    q.y = r3(y);
    for (const i of q.edges) {
      const e = g.edges[i];
      if (e.dead) continue;
      const p = e.a === n ? e.pts : e.pts.slice().reverse(),
        d0 = q.y - p[0][1];
      if (own.has(e) || Math.abs(d0) < 1e-3) {
        p[0][1] = q.y;
        continue;
      }
      let s = 0;
      const ys = p.map((v) => v[1]);
      for (let k = 0; k < p.length - 1; k++) {
        if (k) s += hyp(p[k][0] - p[k - 1][0], p[k][2] - p[k - 1][2]);
        if (s > 45) break;
        p[k][1] = r3(ys[k] + d0 * (1 - s / 45));
      }
      p[0][1] = q.y;
    }
  }
}
/** Lays a tram line into the streets of its route: line like those of alignRails with y, stops named after the stations they serve. pads: rectangles of the landmarks, streets that touch them are left out. */
export function layTram(g, r, others, log = () => {}, pads = []) {
  const want = r.streets.map((p) => [p[0] * 1000, p[1] * 1000]),
    avoid = new Set(
      others.flatMap((o) =>
        (o.cr || [])
          .filter((c) => {
            const h = o.y[clamp(Math.round((c.s / o.L) * (o.P.length - 1)), 0, o.P.length - 1)] - c.y;
            return h < TRAM.above && h > -TRAM.below;
          })
          .map((c) => c.e),
      ),
    );
  for (const p of pads) {
    const cs = Math.cos(p.yaw || 0),
      sn = Math.sin(p.yaw || 0),
      R0 = hyp(p.w, p.d) / 2 + 40;
    for (const e of g.edges)
      if (!e.dead)
        for (let i = 1; i < e.pts.length; i++) {
          const a = e.pts[i - 1],
            b = e.pts[i],
            n = Math.ceil(hyp(b[0] - a[0], b[2] - a[2]) / 5);
          if (hyp(a[0] - p.x, a[2] - p.z) > R0 + 200) continue;
          for (let k = 0; k <= n; k++) {
            const x = a[0] + ((b[0] - a[0]) * k) / (n || 1) - p.x,
              z = a[2] + ((b[2] - a[2]) * k) / (n || 1) - p.z;
            if (Math.abs(x * cs - z * sn) < p.w / 2 + 6 && Math.abs(x * sn + z * cs) < p.d / 2 + 6) {
              avoid.add(e);
              break;
            }
          }
        }
  }
  const way = tramRoute(g, want, avoid);
  if (!way) {
    log('tram', r.id, 'finds no way through the main roads');
    return null;
  }
  const raw = [],
    nodes = [];
  for (const { e, back } of way) {
    const p = back ? e.pts.slice().reverse() : e.pts;
    nodes.push([p[0][0], p[0][2]]);
    for (const q of p) {
      const l = raw[raw.length - 1];
      if (!l || hyp(q[0] - l[0], q[2] - l[2]) > 0.2) raw.push(q.slice());
    }
  }
  const c = roundBends(raw, TRAM.r),
    P2 = c.map((q) => [q[0], q[2]]),
    Sc = arcs(P2),
    P = even(P2);
  let S = arcs(P),
    L = S[S.length - 1];
  const y = new Float64Array(P.length);
  let j = 0;
  for (let i = 0; i < P.length; i++) {
    const s = (S[i] / L) * Sc[Sc.length - 1];
    while (j < Sc.length - 2 && Sc[j + 1] < s) j++;
    y[i] = c[j][1] + (c[j + 1][1] - c[j][1]) * clamp((s - Sc[j]) / (Sc[j + 1] - Sc[j] || 1), 0, 1);
  }
  // vertical rounding over 60 m; the street takes the same heights (gradeStreet)
  let Y = y.slice();
  const h = 6;
  for (let i = 0; i < Y.length; i++) {
    let s = 0,
      n = 0;
    for (let k = -h; k <= h; k++) {
      const q = y[i + k];
      if (q !== undefined) {
        s += q;
        n++;
      }
    }
    if (i >= h && i < Y.length - h) Y[i] = s / n;
  }
  gradeStreet(
    g,
    way.map((q) => q.e),
    P,
    Y,
  );
  // the track ends a little before the junctions at both ends of the route: where the street turns there, its curve would leave the track beside the road
  {
    const c = Math.ceil(30 / (L / (P.length - 1)));
    if (P.length > 20 * c) {
      P.splice(P.length - c, c);
      P.splice(0, c);
      Y = Y.slice(c, Y.length - c);
      S = arcs(P);
      L = S[S.length - 1];
    }
  }
  for (const { e } of way) {
    const cl = ROAD_LIST[e.cls];
    e.x = { ...(e.x || {}), tram: 1, hold: 1 };
    const n = e.cls === R.TRUNK || e.cls === R.BOULEVARD ? Math.max(1, Math.min(2, e.lf)) : 1;
    e.lf = n;
    e.lb = n;
    e.med = 0;
    e.w = roadWidth(e.cls, n, n, 0) + TRAM.strip;
    e.swL = Math.max(2.5, Math.min(e.swL, cl.sw));
    e.swR = Math.max(2.5, Math.min(e.swR, cl.sw));
  }
  const l = {
    ...r,
    tracks: r.tracks || 2,
    closed: false,
    P,
    S,
    L,
    y: Y,
    zt: Y,
    zlo: Y,
    wat: new Array(P.length).fill(null),
    fol: [],
    warn: [],
    str: [],
    cr: [],
    tram: way.map((q) => q.e),
    sta: [],
    open0: false,
    open1: false,
    hw: new Float32Array(P.length).fill(3.2),
  };
  // stops 250 to 400 m apart, on a straight and level stretch near a junction, not inside it
  const names = r.stations.map((s) => s[0]),
    n = clamp(Math.round(L / (r.gap || 330)), 2, names.length - 1),
    H = 16,
    bend = (s) => {
      const q = [-1, -0.5, 0, 0.5, 1].map((t) => at(l, clamp(s + t * (H + 4), 0, L)));
      let m = 0;
      for (const a of q) for (const b of q) m = Math.max(m, Math.acos(clamp(a.dx * b.dx + a.dz * b.dz, -1, 1)));
      return m;
    },
    jn = nodes.map(([x, z]) => {
      let b = 0,
        bd = 1e9;
      P.forEach((p, i) => {
        const d = hyp(p[0] - x, p[1] - z);
        if (d < bd) {
          bd = d;
          b = S[i];
        }
      });
      return b;
    });
  let last = -1e9;
  for (let k = 0; k <= n; k++) {
    const s0 = clamp((L * k) / n, H + 8, L - H - 8);
    let b = s0,
      bc = 1e9;
    for (const far of [140, 200, 260])
      if (bc > 9)
        for (let u = -far; u <= far; u += 5) {
          /* farther away only when nothing near is straight */ const s = s0 + u;
          if (
            s < H + 8 ||
            s > L - H - 8 ||
            s - last < (k === n ? 60 : 205) ||
            (k === 0 && s > H + 100) ||
            (k === n && s < L - H - 100)
          )
            continue;
          const jd = Math.min(...jn.map((q) => Math.abs(q - s))),
            cst = bend(s) * 90 + (bend(s) > 0.1 ? 9 : 0) + (jd < H + 16 ? 4 : jd > 90 ? 0.6 : 0) + Math.abs(u) / 110;
          if (cst < bc) {
            bc = cst;
            b = s;
          }
        }
    if (bc > 1e8 || (bc > 9 && k > 0 && k < n)) continue;
    /* no stop in a curve: the gap stays within the usual 200 to 800 m */ last = b;
    const e = at(l, b);
    l.sta.push({
      name: '',
      len: 32,
      width: 9,
      platform: 'side',
      plan: {},
      s: b,
      x: e.x,
      z: e.z,
      yaw: Math.atan2(e.dx, e.dz),
    });
  }
  const z = l.sta.length - 1;
  if (z > 1 && l.sta[z].s - l.sta[z - 1].s < 205) l.sta.splice(z - 1, 1); // the terminus matters more than the stop before it
  const free = new Set(names),
    near = others.flatMap((o) =>
      o.kind === 'freight' || o.kind === 'hsr' ? [] : o.sta.map((q) => ({ n: q.name, x: q.x, z: q.z })),
    ),
    pairs = [];
  for (const q of l.sta)
    for (const o of near) {
      const d = hyp(q.x - o.x, q.z - o.z);
      if (d < 260) pairs.push([d, q, o.n]);
    }
  const used = new Set();
  for (const [, q, n] of pairs.sort((a, b) => a[0] - b[0]))
    if (!q.name && !used.has(n)) {
      q.name = n;
      used.add(n);
      free.delete(n);
    }
  const other = new Set(near.map((o) => o.n)),
    rest = names.filter((n) => free.has(n) && !other.has(n));
  const m = l.sta.filter((q) => !q.name);
  m.forEach((q, i) => {
    q.name = rest[Math.min(rest.length - 1, Math.round((i * (rest.length - 1)) / Math.max(1, m.length - 1)))];
  }); // stops keep the order of the plan
  const dup = new Set();
  for (const q of l.sta) {
    while (dup.has(q.name)) {
      const b = q.name || names[0];
      q.name =
        names.find((n) => !dup.has(n) && !other.has(n) && !l.sta.some((w) => w.name === n)) ||
        ['东', '西', '上', '下', '北', '南'].map((k) => b + k).find((n) => !dup.has(n) && !other.has(n)) ||
        b + '口';
    }
    dup.add(q.name);
  }
  return l;
}

// ------------------------------------------------------------------------------------------------ roads across the track
const UNDER = { grades: [0.06, 0.07, 0.08], round: 12, max: 420, end: 24 };
/** Main roads that meet track at the same height. lines: solved lines with l.cr of roadCrossings(). Changes the graph: x.lc on level crossings, G U T U G where a road dives below. */
export function crossRoads(g, lines, log = () => {}) {
  const by = new Map(),
    out = { level: 0, under: 0, failed: [] };
  for (const l of lines)
    for (const c of l.cr || []) {
      if (c.e.dead) continue;
      const i = clamp(Math.round((c.s / l.L) * (l.P.length - 1)), 0, l.P.length - 1),
        y = l.y[i],
        h = y - c.y;
      if (Math.abs(h) > 2.2) continue;
      if (!by.has(c.e)) by.set(c.e, []);
      by.get(c.e).push({ l, c, y, hw: l.hw[i] });
    }
  for (const [e, list] of by) {
    const S = [0];
    for (let i = 1; i < e.pts.length; i++)
      S.push(S[i - 1] + hyp(e.pts[i][0] - e.pts[i - 1][0], e.pts[i][2] - e.pts[i - 1][2]));
    const L = S[S.length - 1],
      half = e.w / 2 + Math.max(e.swL, e.swR),
      y0 = (s) => {
        let i = 1;
        while (i < S.length - 1 && S[i] < s) i++;
        const t = clamp((s - S[i - 1]) / (S[i] - S[i - 1] || 1), 0, 1);
        return [0, 1, 2].map((k) => e.pts[i - 1][k] + (e.pts[i][k] - e.pts[i - 1][k]) * t);
      };
    const lv = list.filter((q) => q.c.quiet),
      dive = list.filter((q) => !q.c.quiet),
      mark = (q) => {
        out.level++;
        e.x = { ...(e.x || {}), lc: [...new Set([...(e.x?.lc || []), q.l.id])] };
      };
    if (!dive.length) {
      lv.forEach(mark);
      continue;
    }
    const all = lv.length ? list : dive,
      X = all
        .map((q) => ({
          s: S[q.c.i - 1] + (S[q.c.i] - S[q.c.i - 1]) * q.c.u,
          y: q.y - ROAD_BELOW - 0.12,
          b: (q.hw + 2) / q.c.sin + half * Math.sqrt(Math.max(0, 1 / q.c.sin ** 2 - 1)),
        }))
        .sort((a, b) => a.s - b.s);
    let done = null;
    for (const gr of UNDER.grades) {
      const n = Math.max(4, Math.round(L / 2)),
        raw = Array.from({ length: n + 1 }, (_, i) => {
          const s = (L * i) / n,
            r = y0(s)[1];
          return Math.max(0, ...X.map((x) => r - x.y - gr * Math.max(0, Math.abs(s - x.s) - x.b - UNDER.round)));
        }),
        w = Math.round(UNDER.round / (L / n)),
        y = raw.map((_, i) => {
          let a = 0,
            m = 0;
          for (let k = -w; k <= w; k++)
            if (raw[i + k] !== undefined) {
              a += raw[i + k];
              m++;
            }
          return a / m;
        });
      /* raw, y: how far the road lies below its old height */ let a = 0,
        b = n;
      while (a < n && y[a] < 0.03) a++;
      while (b > 0 && y[b] < 0.03) b--;
      const s1 = (L * (a - 1)) / n - 2,
        s2 = (L * (b + 1)) / n + 2;
      if (s1 < UNDER.end || s2 > L - UNDER.end || s2 - s1 > UNDER.max + (X[X.length - 1].s - X[0].s)) continue;
      done = {
        s1,
        s2,
        y: (s) => {
          const q = clamp((s / L) * n, 0, n - 1e-6),
            i = Math.floor(q);
          return y0(s)[1] - y[i] - (y[i + 1] - y[i]) * (q - i);
        },
        gr,
      };
      break;
    }
    if (!done) {
      if (process.env.RAIL_DEBUG)
        console.log(
          'no underpass',
          ROAD_LIST[e.cls].key,
          'L',
          L.toFixed(0),
          JSON.stringify(X.map((x) => [x.s | 0, +(y0(x.s)[1] - x.y).toFixed(1), x.b | 0])),
          all
            .map((q) => q.l.id + ' ' + (q.y - q.c.y).toFixed(1) + (q.c.quiet ? ' quiet' : '') + (q.c.fit ? ' fit' : ''))
            .join(),
        );
      for (const q of all)
        if (q.c.sin > 0.7 && q.l.kind !== 'hsr') mark(q);
        else
          out.failed.push(
            `${q.l.id} ${ROAD_LIST[e.cls].key} at ${q.c.x.toFixed(0)},${q.c.z.toFixed(0)} sin ${q.c.sin.toFixed(2)}`,
          );
      continue;
    }
    const T = [];
    for (const x of X) {
      const t = [x.s - x.b, x.s + x.b],
        l = T[T.length - 1];
      if (l && t[0] < l[1] + 30) l[1] = Math.max(l[1], t[1]);
      else T.push(t);
    }
    const cut = [
      [0, 'G', 0],
      [done.s1, 'U', -1],
    ];
    for (const [a, b] of T) cut.push([a, 'T', -1], [b, 'U', -1]);
    cut.push([done.s2, 'G', 0], [L]);
    const a = g.nodes[e.a],
      b = g.nodes[e.b],
      x = e.x ? { ...e.x } : null;
    if (x) delete x.lc;
    g.removeEdge(e);
    let from = a;
    for (let k = 0; k < cut.length - 1; k++) {
      const [s, st, lvl] = cut[k],
        t = cut[k + 1][0],
        ends = new Set([s, t]),
        at = [s, t];
      S.forEach((v) => {
        if (v > s + 3 && v < t - 3) at.push(v);
      });
      if (lvl) for (let v = s + 9; v < t - 4; v += 9) if (!at.some((q) => Math.abs(q - v) < 3)) at.push(v);
      at.sort((p, q) => p - q);
      void ends;
      const pts = at.map((v) => {
        const p = y0(v);
        return [r3(p[0]), r3(lvl ? done.y(v) : p[1]), r3(p[2])];
      });
      const last = k === cut.length - 2;
      if (k === 0) pts[0] = e.pts[0].slice();
      if (last) pts[pts.length - 1] = e.pts[e.pts.length - 1].slice();
      const p = pts[pts.length - 1];
      if (!lvl && !last) p[1] = r3(y0(t)[1]);
      if (lvl && cut[k + 1][2] === 0) p[1] = r3(y0(t)[1]);
      if (lvl && cut[k - 1][2] === 0) pts[0][1] = r3(y0(s)[1]);
      const to = last ? b : g.addNode(p[0], p[2], p[1], NODE_KIND.JOINT);
      g.addEdge(from, to, e.cls, pts, {
        lf: e.lf,
        lb: e.lb,
        med: e.med,
        swL: e.swL,
        swR: e.swR,
        w: e.w,
        name: e.name,
        dist: e.dist,
        st,
        lvl,
        x,
      });
      from = to;
    }
    out.under++;
  }
  log(
    'main roads across ground track: level crossings',
    out.level,
    'underpasses',
    out.under,
    'without a solution',
    out.failed.length,
    out.failed.slice(0, 6).join(' | '),
  );
  return out;
}
/** Main roads that pass below a deck with little room to spare on ground that lies much higher or lower than the road: there stage 50 would lift the road towards the ground and take the
 *  free height. The stretch under the track keeps its height (x.hold), the slopes come after it. Call it when nothing else changes the lines. */
export function holdBelow(g, lines, H, log = () => {}) {
  const by = new Map();
  for (const l of lines)
    for (const c of l.cr || []) {
      if (c.e.dead || c.e.lvl !== 0 || c.e.st !== 'G' || c.e.x?.hold || c.e.dist) continue;
      const h = l.y[clamp(Math.round((c.s / l.L) * (l.P.length - 1)), 0, l.P.length - 1)] - c.y;
      if (h < 5 || h > ROAD_BELOW + 1.6) continue;
      if (!by.has(c.e)) by.set(c.e, []);
      by.get(c.e).push(c);
    }
  let n = 0;
  for (const [e, list] of by) {
    const S = [0];
    for (let i = 1; i < e.pts.length; i++)
      S.push(S[i - 1] + hyp(e.pts[i][0] - e.pts[i - 1][0], e.pts[i][2] - e.pts[i - 1][2]));
    const L = S[S.length - 1],
      R1 = [];
    for (const c of list) {
      const s = S[c.i - 1] + (S[c.i] - S[c.i - 1]) * c.u,
        off = Math.max(
          0,
          ...e.pts.map((p, i) => (Math.abs(S[i] - s) < 170 ? Math.abs(p[1] - Math.max(0, H.at(p[0], p[2]))) : 0)),
        );
      if (off < 5) continue;
      const a = s - c.half - 4,
        b = s + c.half + 4,
        q = R1[R1.length - 1];
      if (q && a < q[1] + 40) q[1] = Math.max(q[1], b);
      else R1.push([a, b]);
    }
    let f = e,
      from = 0;
    for (let [a, b] of R1.sort((p, q) => p[0] - q[0])) {
      a = Math.max(from, a < 40 ? 0 : a);
      b = b > L - 40 ? L : b;
      if (a - from > 1) {
        const r = g.splitEdge(f, a - from);
        r.node.kind = NODE_KIND.JOINT;
        f = r.e2;
        from = a;
      }
      let keep = f;
      if (L - b > 1) {
        const r = g.splitEdge(f, b - from);
        r.node.kind = NODE_KIND.JOINT;
        keep = r.e1;
        f = r.e2;
        from = b;
      }
      keep.x = { ...(keep.x || {}), hold: 1 };
      n++;
    }
  }
  log('main roads that keep their height below a deck', n);
  return n;
}
void DS;
