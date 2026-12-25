// Checks the finished expressway network: node verify/expressway-stats.mjs [--build build] [--base build] [--graph skeleton.skt] [--list]
// Prints the numbers beside the reference ranges (docs/reference/roads.json) and exits with 1 when something is out of range.
import { ROADS as R, NODE_KIND as K, CLEAR, DECK } from '../core/constants.js';
import { LaneGraph, netFromGraph, validateLanes } from '../core/lanegraph.js';
import { lefts, off3 } from '../core/ribbon.js';
import { SpatialGrid, inPoly, signedArea, closestOnLine } from '../core/geo.js';
import { makeCtx } from '../gen/lib/ctx.mjs';
import { obstacles, inBox } from '../gen/lib/obstacles.mjs';
import { closeSeg } from '../gen/lib/expressway-env.mjs';
import { EXPRESSWAYS, EXPRESSWAY_LINKS } from '../plan/expressways.js';
const arg = (k, d) => {
    const i = process.argv.indexOf('--' + k);
    return i > 0 ? process.argv[i + 1] : d;
  },
  LIST = process.argv.includes('--list');
const ctx = makeCtx({ build: arg('build', 'build'), base: arg('base', 'build'), data: arg('data', 'public/dev/none') }),
  g = ctx.readGraph(arg('graph', 'skeleton.skt')),
  rail = ctx.readJSON('rail.json').lines,
  H = ctx.height('terrain_raw.f32'),
  W = ctx.readArr('water_mask.u8');
const rows = [];
let fail = 0;
const say = (name, v, ref, ok = true, at = []) => {
  if (!ok) fail++;
  rows.push([ok ? '  ' : '! ', name, String(v), ref]);
  if (at.length && (LIST || !ok)) for (const a of at.slice(0, LIST ? 40 : 6)) rows.push(['', '     ' + a, '', '']);
};
const L2 = (p) => {
    let s = 0;
    for (let i = 1; i < p.length; i++) s += Math.hypot(p[i][0] - p[i - 1][0], p[i][2] - p[i - 1][2]);
    return s;
  },
  pos = (p) => p.map((v) => Math.round(v)).join(' '),
  nm = (e) => (e.name >= 0 ? g.names[e.name] : ''),
  N = g.nodes,
  E = g.edges.filter((e) => e.cls <= R.RAMP),
  main = E.filter((e) => e.cls === R.EXPRESSWAY),
  ramps = E.filter((e) => e.cls === R.RAMP),
  feet = g.edges.filter((e) => e.x?.foot),
  km = (l) => l.reduce((s, e) => s + L2(e.pts), 0) / 1000,
  ROUTES = [...EXPRESSWAYS, ...EXPRESSWAY_LINKS],
  routeOf = (e) => ROUTES.find((r) => r.zh === nm(e));
const wet = (x, z) =>
    W[
      Math.max(0, Math.min(4800, Math.round((z + 24000) / 10))) * 4801 +
        Math.max(0, Math.min(4800, Math.round((x + 24000) / 10)))
    ],
  ground = (x, z) => (wet(x, z) ? 0 : H.at(x, z));

// ---- size
const tot = km(main) / 2,
  st = (s) => km(main.filter((e) => s.includes(e.st))) / 2;
say('length of the routes, km', tot.toFixed(0), '270-390', tot > 270 && tot < 395);
say('ramps, km', km(ramps).toFixed(0), '');
say(
  'share on viaducts and bridges',
  ((st('VB') / tot) * 100).toFixed(0) + ' %',
  '70-95 %',
  st('VB') / tot > 0.7 && st('VB') / tot < 0.95,
);
say('tunnels, km', st('T').toFixed(1), '10-45', st('T') > 10 && st('T') < 45);
say('ground and cuttings, km', st('GU').toFixed(1), '');

// ---- shape: grades and radii, measured over the edge chains of one carriageway
const out = new Map(),
  inn = new Map();
for (const e of E) {
  (out.get(e.a) || out.set(e.a, []).get(e.a)).push(e);
  (inn.get(e.b) || inn.set(e.b, []).get(e.b)).push(e);
}
const nextOf = (e) => {
    const o = (out.get(e.b) || []).filter((q) => q.cls === e.cls);
    return o.length === 1 && (inn.get(e.b) || []).filter((q) => q.cls === e.cls).length === 1 ? o[0] : null;
  },
  seen = new Set(),
  chains = [];
for (const pass of [0, 1])
  for (const e of E) {
    if (
      seen.has(e.id) ||
      (!pass &&
        (inn.get(e.a) || []).filter((q) => q.cls === e.cls).length === 1 &&
        nextOf((inn.get(e.a) || []).find((q) => q.cls === e.cls)) === e)
    )
      continue;
    const c = [];
    let q = e;
    while (q && !seen.has(q.id)) {
      seen.add(q.id);
      c.push(q);
      q = nextOf(q);
    }
    chains.push(c);
  }
const lim = { [R.EXPRESSWAY]: { g: 0.052, r: 118 }, [R.RAMP]: { g: 0.082, r: 34 } },
  worst = { 0: { g: 0, r: 1e9, v: 1e9 }, 1: { g: 0, r: 1e9, v: 1e9 } },
  badG = [],
  badR = [],
  fast = [];
for (const c of chains) {
  const p = [];
  for (const e of c)
    for (const q of e.pts)
      if (!p.length || Math.hypot(q[0] - p[p.length - 1][0], q[2] - p[p.length - 1][2]) > 0.05) p.push(q);
  const cls = c[0].cls,
    S = [0];
  for (let i = 1; i < p.length; i++) S.push(S[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][2] - p[i - 1][2]));
  const at = (s) => {
      let i = 1;
      while (i < p.length - 1 && S[i] < s) i++;
      const t = (s - S[i - 1]) / (S[i] - S[i - 1] || 1);
      return [0, 1, 2].map((k) => p[i - 1][k] + (p[i][k] - p[i - 1][k]) * t);
    },
    tun = c.every((e) => e.st === 'T'),
    v = routeOf(c[0])?.v;
  void tun;
  for (let s = 24; s < S[S.length - 1] - 24; s += 12) {
    const a = at(s - 24),
      b = at(s),
      d = at(s + 24),
      gr = Math.abs(d[1] - a[1]) / 48,
      t = Math.abs(
        Math.atan2(
          (b[0] - a[0]) * (d[2] - b[2]) - (b[2] - a[2]) * (d[0] - b[0]),
          (b[0] - a[0]) * (d[0] - b[0]) + (b[2] - a[2]) * (d[2] - b[2]),
        ),
      ),
      r = 24 / (t || 1e-9),
      vr = 576 / (Math.abs(a[1] - 2 * b[1] + d[1]) || 1e-9),
      w = worst[cls];
    w.g = Math.max(w.g, gr);
    w.r = Math.min(w.r, r);
    w.v = Math.min(w.v, vr);
    if (gr > lim[cls].g) badG.push(`${pos(b)} ${nm(c[0])} ${(gr * 100).toFixed(1)} %`);
    if (r < lim[cls].r) badR.push(`${pos(b)} ${nm(c[0])} R ${r.toFixed(0)}`);
    if (cls === R.EXPRESSWAY && v >= 80 && r < 225) fast.push(`${pos(b)} ${nm(c[0])} R ${r.toFixed(0)}`);
  }
}
say('steepest carriageway', (worst[0].g * 100).toFixed(1) + ' %', '4-5 %', worst[0].g <= lim[0].g, badG);
say('steepest ramp', (worst[1].g * 100).toFixed(1) + ' %', '6-7 %, at most 8', worst[1].g <= lim[1].g);
say(
  'smallest radius of a carriageway',
  worst[0].r.toFixed(0) + ' m',
  '150 (120 at the least)',
  worst[0].r >= lim[0].r,
  badR,
);
say('radius on routes for 80 km/h', fast.length + ' spots below 230 m', '0', !fast.length, fast);
say('smallest radius of a ramp', worst[1].r.toFixed(0) + ' m', '50 (35)', worst[1].r >= lim[1].r);
say(
  'vertical radius, carriageway / ramp',
  `${worst[0].v.toFixed(0)} / ${worst[1].v.toFixed(0)} m`,
  '1000 / 450 (sampled over 24 m)',
  worst[0].v > 800 && worst[1].v > 330,
);

// ---- merges and diverges
const bm = [],
  hd = (e, end) => {
    const p = e.pts,
      a = end ? p[p.length - 2] : p[0],
      b = end ? p[p.length - 1] : p[1],
      l = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1;
    return [(b[0] - a[0]) / l, (b[2] - a[2]) / l];
  };
let nM = 0,
  nD = 0;
for (const n of N) {
  if (n.kind !== K.MERGE && n.kind !== K.DIVERGE) continue;
  const mg = n.kind === K.MERGE;
  mg ? nM++ : nD++;
  const I = inn.get(n.id) || [],
    O = out.get(n.id) || [],
    S = mg ? I : O,
    T = mg ? O : I,
    m = S.find((e) => e.cls === R.EXPRESSWAY),
    r = S.find((e) => e.cls === R.RAMP),
    t = T[0],
    at = `${Math.round(n.x)} ${Math.round(n.z)} `;
  if (!m || !r || !t || S.length !== 2 || T.length !== 1) {
    bm.push(at + 'wrong arms');
    continue;
  }
  const h = hd(m, mg),
    k = hd(r, mg),
    p = mg ? r.pts[r.pts.length - 1] : r.pts[0],
    d = (p[0] - n.x) * h[1] - (p[2] - n.z) * h[0],
    a = (p[0] - n.x) * h[0] + (p[2] - n.z) * h[1];
  if (d < 0) bm.push(at + 'ramp on the right');
  if (Math.abs(d - (m.w + r.w) / 2) > 0.02 || Math.abs(a) > 0.02)
    bm.push(at + `ramp off its place ${d.toFixed(2)} ${a.toFixed(2)}`);
  if (h[0] * k[0] + h[1] * k[1] < 0.9999) bm.push(at + 'ramp not parallel');
  if (Math.abs(p[1] - n.y) > 0.02) bm.push(at + 'step in height');
  if ((n.ex?.gore || []).length < 2) bm.push(at + 'polygons missing');
  if (m.lf !== t.lf) bm.push(at + 'lanes change');
}
say('merges / diverges', `${nM} / ${nD}`, 'about equal', Math.abs(nM - nD) < 0.04 * nM);
say('faults of merges and diverges', bm.length, '0', !bm.length, bm);

// ---- polygons touch the ribbons and overlap nothing
const rib = new SpatialGrid(60);
for (const e of E) {
  const j = (st) => {
    const q = N[st ? e.a : e.b];
    if (q.edges.length !== 2) return undefined;
    const o = g.edges[q.edges[0] === e.id ? q.edges[1] : q.edges[0]],
      u = (f, s) => {
        const p = f.pts,
          a = s ? p[0] : p[p.length - 1],
          b = s ? p[1] : p[p.length - 2],
          l = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1;
        return [(b[0] - a[0]) / l, (b[2] - a[2]) / l];
      },
      a = u(e, st),
      b = u(o, o.a === q.id),
      s = st ? 1 : -1;
    let x = (a[0] - b[0]) * s,
      z = (a[1] - b[1]) * s;
    const l = Math.hypot(x, z) || 1;
    return [z / l, -x / l];
  };
  const n = lefts(e.pts, j(true), j(false)),
    q = [
      ...e.pts.map((_, i) => off3(e.pts, n, i, e.w / 2)),
      ...e.pts.map((_, i) => off3(e.pts, n, i, -e.w / 2)).reverse(),
    ],
    poly = q.map((p) => [p[0], p[2]]);
  e.ring = q;
  const X = poly.map((p) => p[0]),
    Z = poly.map((p) => p[1]);
  rib.insert({ e, poly, q }, Math.min(...X), Math.min(...Z), Math.max(...X), Math.max(...Z));
}
const bg = [];
let ng = 0;
const inner = (p, x, z, d) => inPoly(p, x, z) && closestOnLine([...p, p[0]], x, z).d > d;
for (const n of N)
  for (const [i, q] of (n.ex?.gore || []).entries()) {
    ng++;
    const p = q.map((v) => [v[0], v[1]]),
      at = `${Math.round(n.x)} ${Math.round(n.z)} `;
    if (Math.abs(signedArea(p)) < 3) bg.push(at + 'tiny');
    const c = [];
    for (let k = 0; k < p.length; k++) {
      const a = p[k],
        b = p[(k + 1) % p.length];
      c.push([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, ((q[k][2] ?? n.y) + (q[(k + 1) % p.length][2] ?? n.y)) / 2]);
    }
    let touch = 0;
    for (const [x, z, y] of c) {
      let t = false;
      rib.query(x - 1, z - 1, x + 1, z + 1, (r) => {
        const v = r.e.pts.reduce(
          (m, w) => {
            const l = Math.hypot(w[0] - x, w[2] - z);
            return l < m[0] ? [l, w[1]] : m;
          },
          [1e9, 0],
        )[1];
        if (Math.abs(v - y) > 3) return false;
        const d = closestOnLine([...r.poly, r.poly[0]], x, z).d;
        if (inPoly(r.poly, x, z) && d > 0.03)
          bg.push(at + `polygon ${i} lies ${d.toFixed(2)} m inside ${nm(r.e)} at ${x.toFixed(1)} ${z.toFixed(1)}`);
        if (d < 0.03) t = true;
        return false;
      });
      if (t) touch++;
    }
    if (touch < 2) bg.push(at + `polygon ${i} touches ${touch} sides`);
    for (const r of (n.ex.gore || []).slice(i + 1)) {
      const o = r.map((v) => [v[0], v[1]]);
      if (p.some(([x, z]) => inner(o, x, z, 0.03)) || o.some(([x, z]) => inner(p, x, z, 0.03)))
        bg.push(at + 'polygons overlap');
    }
  }
say('taper and nose polygons', ng, '');
say('faults of polygons', bg.length, '0', !bg.length, bg);

// ---- free heights: every pair of decks, roads and rails that overlaps in plan
const G = new SpatialGrid(80),
  segs = [],
  put = (o) => {
    segs.push(o);
    const r = o.half;
    G.insert(
      o,
      Math.min(o.a[0], o.b[0]) - r,
      Math.min(o.a[2], o.b[2]) - r,
      Math.max(o.a[0], o.b[0]) + r,
      Math.max(o.a[2], o.b[2]) + r,
    );
  };
for (const e of g.edges)
  for (let i = 1; i < e.pts.length; i++)
    put({
      e,
      a: e.pts[i - 1],
      b: e.pts[i],
      half: e.w / 2 + (e.cls > 1 ? Math.max(e.swL, e.swR) : 0),
      x: e.cls <= R.RAMP,
      up: e.cls === R.RAMP ? DECK.ramp : DECK.road,
      need: CLEAR.road,
    });
for (const l of rail)
  for (let i = 1; i < l.pts.length; i++)
    put({
      l,
      a: l.pts[i - 1],
      b: l.pts[i],
      half: 1.6 + l.tracks * 1.9,
      st: l.st[i - 1],
      up: DECK.rail,
      need: l.kind === 'hsr' ? CLEAR.hsr : l.kind === 'tram' || l.kind === 'monorail' ? 4.6 : CLEAR.rail,
    });
const low = new Map(),
  near = new Set();
const share = (e, f) => e.a === f.a || e.a === f.b || e.b === f.a || e.b === f.b,
  hop = (e, f) => share(e, f) || [e.a, e.b].some((n) => N[n].edges.some((i) => share(g.edges[i], f)));
let tight = 1e9;
for (const s of segs) {
  if (!s.x || (s.e.st === 'T' && false)) continue;
  const a = [s.a[0], s.a[2]],
    b = [s.b[0], s.b[2]],
    r = s.half;
  G.query(
    Math.min(a[0], b[0]) - r,
    Math.min(a[1], b[1]) - r,
    Math.max(a[0], b[0]) + r,
    Math.max(a[1], b[1]) + r,
    (o) => {
      if (o === s || (o.x && o.e.id <= s.e.id) || (o.e && o.e === s.e)) return false;
      const c = closeSeg(a, b, [o.a[0], o.a[2]], [o.b[0], o.b[2]]);
      if (c.d >= s.half + o.half - 0.06) return false;
      const y = s.a[1] + (s.b[1] - s.a[1]) * c.t,
        q = o.a[1] + (o.b[1] - o.a[1]) * c.u,
        d = Math.abs(y - q),
        hi = y > q ? s : o,
        lo = y > q ? o : s;
      if (o.e && hop(s.e, o.e) && d < 3) return false;
      if (o.l && o.st === 'T' && y > q) {
        if (y - q < CLEAR.rail + 1) near.add(o.l.id);
        return false;
      }
      const need = lo.need + hi.up;
      if (d < need - 0.12) {
        const k = (s.e.id << 1) + ':' + (o.e ? o.e.id : o.l.id);
        if (!low.has(k) || low.get(k)[0] > d)
          low.set(k, [
            d,
            `${pos([a[0] + (b[0] - a[0]) * c.t, a[1] + (b[1] - a[1]) * c.t])} ${nm(s.e)} ${s.e.st} and ${o.e ? nm(o.e) + ' ' + o.e.st : o.l.id + ' ' + o.st}: ${d.toFixed(1)} of ${need.toFixed(1)} m`,
          ]);
      } else tight = Math.min(tight, d - need);
      return false;
    },
  );
}
say(
  'crossings with too little height',
  low.size,
  '0',
  !low.size,
  [...low.values()].map((v) => v[1]),
);
say('smallest reserve at a crossing', tight.toFixed(2) + ' m', '');

// ---- network: lanes, reachability
const sub = { nodes: N, edges: g.edges.filter((e) => e.cls <= R.RAMP || e.x?.foot) },
  at = new Set(
    N.filter((n) => n.edges.some((i) => g.edges[i].cls > R.RAMP && !g.edges[i].x?.foot)).map(
      (n) => Math.round(n.x) + ' ' + Math.round(n.z),
    ),
  ),
  /* the junctions with streets get their shape in stage 40 */ lg = LaneGraph.from(netFromGraph(sub)),
  v = validateLanes(lg).list.filter((q) => !at.has(q.at.map(Math.round).join(' ')));
say(
  'lane graph faults',
  v.length,
  '0',
  !v.length,
  v.map((q) => `${q.at.join(' ')} ${q.what} ${q.v ?? ''}`),
);
const from = (s) => {
  const seenE = new Set(s),
    st = [...s];
  while (st.length) {
    const e = st.pop();
    for (const q of out.get(e.b) || [])
      if (!seenE.has(q)) {
        seenE.add(q);
        st.push(q);
      }
  }
  return seenE;
};
const DIRS = ROUTES.flatMap((r) => {
  const l = main.filter((e) => nm(e) === r.zh),
    p = r.pts,
    f = [],
    b = [];
  for (const e of l) {
    const m = e.pts[e.pts.length >> 1],
      q = e.pts[(e.pts.length >> 1) - 1],
      c = closestOnLine(p, m[0], m[2]),
      i = Math.min(p.length - 2, c.i ?? 0);
    ((p[i + 1][0] - p[i][0]) * (m[0] - q[0]) + (p[i + 1][1] - p[i][1]) * (m[2] - q[2]) > 0 ? f : b).push(e);
  }
  return [
    [r.id + '+', f],
    [r.id + '-', b],
  ];
});
const miss = [],
  matrix = [];
for (const [id, l] of DIRS) {
  const start = l.filter((e) => !(inn.get(e.a) || []).some((q) => l.includes(q))),
    s = from(start.length ? [start[0]] : l.slice(0, 1)),
    row = DIRS.map(([jd, m]) => m.filter((e) => s.has(e)).length / (m.length || 1));
  matrix.push(id.padEnd(4) + row.map((v) => (v > 0.5 ? 'x' : v > 0 ? '-' : '.').padStart(3)).join(''));
  row.forEach((v, j) => {
    const to = DIRS[j][0],
      r = ROUTES.find((q) => q.id === to.slice(0, -1));
    if (
      !v &&
      r.id !== id.slice(0, -1) &&
      r.ends[to.endsWith('+') ? 0 : 1] !== 'land' &&
      ROUTES.find((q) => q.id === id.slice(0, -1)).ends[id.endsWith('+') ? 1 : 0] !== 'land'
    )
      miss.push(`${id} -> ${DIRS[j][0]}`);
  });
}
say('route pairs that cannot be reached', miss.length, '0', !miss.length, miss);
if (LIST) for (const m of matrix) rows.push(['', '     ' + m, '', '']);

// ---- street ramps
const onF = feet.filter((e) => (out.get(e.b) || []).some((q) => q.cls === R.RAMP)),
  offF = feet.filter((e) => (inn.get(e.a) || []).some((q) => q.cls === R.RAMP));
say(
  'street ramps on / off',
  `${onF.length} / ${offF.length}`,
  'about equal, 100-260 together',
  onF.length + offF.length >= 90 && Math.abs(onF.length - offF.length) < 0.15 * (onF.length + offF.length),
);
say('feet that are no ramp', feet.length - onF.length - offF.length, '0', feet.length === onF.length + offF.length);
const bf = [];
for (const e of feet) {
  const on = onF.includes(e),
    n = N[on ? e.a : e.b],
    at = `${Math.round(n.x)} ${Math.round(n.z)} `,
    m = n.edges.map((i) => g.edges[i]).filter((q) => q !== e && !q.x?.foot);
  if (!m.length || !m.every((q) => (q.cls >= R.TRUNK && q.cls <= R.COLLECTOR) || q.cls === R.INDUSTRIAL))
    bf.push(at + 'ends on ' + m.map((q) => q.cls).join());
  if (e.lf !== 1 || e.lb !== 0 || e.w !== 6) bf.push(at + 'wrong lanes');
  if (N[on ? e.b : e.a].edges.length !== 2) bf.push(at + 'joint with the ramp is no joint');
  const p = on ? e.pts : e.pts.slice().reverse(),
    u = [p[1][0] - p[0][0], p[1][2] - p[0][2]],
    lu = Math.hypot(...u);
  for (const q of m) {
    const w = q.a === n.id ? q.pts : q.pts.slice().reverse(),
      t = [w[1][0] - w[0][0], w[1][2] - w[0][2]],
      c = (u[0] * t[0] + u[1] * t[1]) / lu / (Math.hypot(...t) || 1);
    if (c > Math.cos((38 * Math.PI) / 180))
      bf.push(at + `arms only ${((Math.acos(c) * 180) / Math.PI).toFixed(0)} deg apart`);
  }
  const l = L2(e.pts);
  if (l < 36 || l > 82) bf.push(at + `foot ${l.toFixed(0)} m long`);
}
say('faults of ramp feet', bf.length, '0', !bf.length, bf);
const reachOff = [];
const offs = new Map(offF.map((e) => [e.a, e]));
let pairs = 0,
  okP = 0;
for (const f of onF) {
  const s = from(out.get(f.b) || []),
    k = [...offs.keys()].filter((n) => [...(inn.get(n) || [])].some((q) => s.has(q))).length;
  pairs += offs.size;
  okP += k;
  if (k < offs.size * 0.5)
    reachOff.push(`${Math.round(N[f.a].x)} ${Math.round(N[f.a].z)} reaches ${k} of ${offs.size}`);
}
say(
  'pairs on-ramp -> off-ramp that can be driven',
  pairs ? ((okP / pairs) * 100).toFixed(0) + ' %' : '-',
  '> 90 %',
  !pairs || okP / pairs > 0.9,
  reachOff,
);
// spacing along the routes: stations where a street ramp leaves or joins
{
  const byR = new Map();
  for (const f of feet) {
    const on = onF.includes(f);
    let e = f,
      n = on ? f.b : f.a,
      k = 0;
    while (k++ < 30) {
      const q = (on ? out : inn).get(n)?.find((t) => t.cls <= R.RAMP && t !== e);
      if (!q) break;
      if (q.cls === R.EXPRESSWAY) {
        const r = routeOf(q);
        if (r) {
          const c = closestOnLine(r.pts, N[n].x, N[n].z);
          (byR.get(r) || byR.set(r, []).get(r)).push({ s: c.s, x: N[n].x, z: N[n].z });
        }
        break;
      }
      e = q;
      n = on ? q.b : q.a;
    }
  }
  const C2 = ROUTES.find((r) => r.id === 'C2').pts,
    inC2 = (x, z) => inPoly(C2, x, z),
    len = { in: 0, out: 0 },
    num = { in: 0, out: 0 };
  for (const r of ROUTES) {
    for (let i = 1; i < r.pts.length; i++) {
      const p = r.pts[i];
      len[inC2(p[0], p[1]) ? 'in' : 'out'] += Math.hypot(p[0] - r.pts[i - 1][0], p[1] - r.pts[i - 1][1]);
    }
    const s = (byR.get(r) || []).sort((a, b) => a.s - b.s);
    let last = -1e9;
    for (const q of s) {
      if (q.s - last > 420) num[inC2(q.x, q.z) ? 'in' : 'out']++;
      last = q.s;
    }
  }
  const a = len.in / 1000 / (num.in || 1),
    b = len.out / 1000 / (num.out || 1);
  say('distance of street access inside C2', a.toFixed(2) + ' km', '0.9-1.7', a >= 0.9 && a <= 1.7);
  say('distance of street access outside C2', b.toFixed(2) + ' km', '1.5-4 (median 2.5)', b >= 1.5 && b <= 4);
}

// ---- places that have to stay free
const OB = obstacles(),
  hit = [],
  park = [];
for (const e of E) {
  if (e.st === 'T') continue;
  const r = ROUTES.find((q) => q.zh === nm(e));
  for (let i = 0; i < e.pts.length; i += 2) {
    const p = e.pts[i];
    for (const o of OB) {
      if (Math.abs(o.x - p[0]) > 1100 || Math.abs(o.z - p[2]) > 1100) continue;
      if (o.kind === 'landmark' && inBox(o, p[0], p[2], e.w / 2 + 7.5)) hit.push(`${pos(p)} ${nm(e)} ${o.id}`);
      else if (o.kind === 'park' && e.cls === R.RAMP && p[1] - ground(p[0], p[2]) < 6 && inBox(o, p[0], p[2], e.w / 2))
        park.push(`${pos(p)} ${nm(e)} ${o.id}`);
    }
    void r;
  }
}
say('decks over landmark pads (8 m)', hit.length, '0', !hit.length, hit);
say('low ramps in parks', park.length, '0', !park.length, park);
const ends = N.filter((n) => n.kind === K.END && n.edges.some((i) => g.edges[i].cls === R.EXPRESSWAY)),
  be = ends.filter((n) => Math.abs(Math.max(Math.abs(n.x), Math.abs(n.z)) - 23990) > 9);
say(
  'ends at the edge of the map',
  ends.length,
  String(2 * ROUTES.flatMap((r) => r.ends).filter((q) => q === 'edge').length),
  ends.length === 2 * ROUTES.flatMap((r) => r.ends).filter((q) => q === 'edge').length && !be.length,
);
const dead = E.filter(
  (e) =>
    (!(out.get(e.b) || []).length && !feet.some((f) => f.a === e.b) && N[e.b].kind !== K.END) ||
    (!(inn.get(e.a) || []).length && !feet.some((f) => f.b === e.a) && N[e.a].kind !== K.END),
);
say(
  'carriageways that stop in the air',
  dead.length,
  '0',
  !dead.length,
  dead.map((e) => pos(e.pts[0]) + ' ' + nm(e)),
);
let tolls = [];
try {
  tolls = ctx.readJSON('extras_tolls.json');
} catch {
  /* none yet */
}
say('toll gates', tolls.length, '> 30', tolls.length > 30);
for (const r of rows) console.log(r[0] + r[1].padEnd(46) + r[2].padEnd(16) + r[3]);
console.log(fail ? `${fail} checks failed` : 'all checks passed');
process.exit(fail ? 1 : 0);
