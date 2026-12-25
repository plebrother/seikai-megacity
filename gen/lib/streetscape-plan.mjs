// What gen/stages/79-streetscape.mjs computes once for the whole city: which edges form one street, where its ends and gates are, what hangs over it or cuts through it,
// where the water lies beside a promenade, which end of an approach leads to the temple. Pure functions of the artifacts, nothing here throws on missing fields.
import { ROADS as R } from '../../core/constants.js';
import { SpatialGrid } from '../../core/geo.js';
import { hashN, hash01, hashStr } from '../../core/rng.js';
import { edgeRibbon } from '../../core/ribbon.js';
import { pointOn } from '../../core/lanes.js';
import { canWrite, STREET_NAMES } from '../../core/roadsignatlas.js';
import { KINDS, isLadder } from '../../src/layers/streetscape-geom.js';

const r1 = (v) => Math.round(v * 10) / 10,
  r2 = (v) => Math.round(v * 100) / 100,
  { hypot, min, max, abs, floor } = Math;
/** Place under which the bake files an edge (same rule as stage 90). */
export const midOf = (e) =>
  e.pts.length === 2
    ? [(e.pts[0][0] + e.pts[1][0]) / 2, (e.pts[0][2] + e.pts[1][2]) / 2]
    : [e.pts[e.pts.length >> 1][0], e.pts[e.pts.length >> 1][2]];
const NAMES = {
  yokocho: ['月见小路', '花见小路', '酒场横丁', '市场横丁', '月光小路', '三角小路'],
  market: ['云雀市场', '夕凪市场', '镜町市场', '朝日市场'],
  sando: ['寺前参道', '参道'],
  greenway: ['樱绿道', '花川绿道'],
};
/** A name that the glyph atlas can show: the own one, the own one without 商店街, or a stand-in that stays the same for the whole street. */
export function nameFor(kind, name, h) {
  if (name && canWrite(name)) return name;
  const s = name ? name.replace(/(团地)?(中央|东|西|南|北)?商店街$/, '') : '';
  if (s.length > 1 && canWrite(s + '通')) return /[通街道町坂]$/.test(s) ? s : s + '通';
  const L = (NAMES[kind] || STREET_NAMES).filter(canWrite);
  return (L.length ? L : STREET_NAMES)[h % (L.length || STREET_NAMES.length)] || '';
}

/** Everything that is above, across or beside the streets, for one question: how much free height is there at a place? */
export class Over {
  constructor({ g, rail = [], stations = [], skywalks = [], boxes = [] }) {
    this.S = new SpatialGrid(80);
    this.B = new SpatialGrid(80);
    const seg = (a, b, half, under, id = -1, flat = 0) =>
      this.S.insert(
        { a, b, half, under, id, flat },
        min(a[0], b[0]) - half,
        min(a[2], b[2]) - half,
        max(a[0], b[0]) + half,
        max(a[2], b[2]) + half,
      );
    const ok = (p) => Array.isArray(p) && p.length > 1 && p.every((q) => Number.isFinite(q[0] + q[1] + q[2]));
    for (const e of g.edges) {
      if (!(e.st === 'V' || e.st === 'B' || e.lvl > 0) || !ok(e.pts)) continue;
      const h = e.w / 2 + max(e.swL || 0, e.swR || 0) + 0.9;
      for (let i = 1; i < e.pts.length; i++) seg(e.pts[i - 1], e.pts[i], h, 2, e.id);
    }
    for (const r of rail) {
      if (r.st === 'T' || !ok(r.p)) continue;
      const up = r.st === 'V' || r.st === 'B',
        h = (r.tracks || 2) * 2.1 + 2.2;
      for (let i = 1; i < r.p.length; i++)
        seg(r.p[i - 1], r.p[i], up ? h : r.kind === 'tram' ? 3 : h, up ? 2.5 : 0, -1, up ? 0 : 1);
    }
    for (const s of stations) {
      if (s.kind === 'under' || !Number.isFinite(s.x + s.z + s.y + s.yaw)) continue;
      const l = (s.len || 200) / 2 + 3,
        dx = Math.sin(s.yaw) * l,
        dz = Math.cos(s.yaw) * l;
      seg(
        [s.x - dx, s.y, s.z - dz],
        [s.x + dx, s.y, s.z + dz],
        (s.width || 18) / 2 + 2,
        s.kind === 'elevated' ? 3 : 0,
        -1,
        s.kind === 'elevated' ? 0 : 1,
      );
    }
    for (const w of skywalks)
      if (ok(w.p)) for (let i = 1; i < w.p.length; i++) seg(w.p[i - 1], w.p[i], (w.w || 5) / 2 + 0.8, 1.2);
    for (const b of boxes) {
      const r = hypot(b.w, b.d) / 2 + 1;
      if (Number.isFinite(b.x + b.z + r))
        this.B.insert({ ...b, s: Math.sin(b.yaw || 0), c: Math.cos(b.yaw || 0) }, b.x - r, b.z - r, b.x + r, b.z + r);
    }
  }
  /** What lies near a rectangle, for many questions about places inside it. */
  local(x0, z0, x1, z1, m = 1) {
    const S = [],
      B = [];
    this.S.query(x0 - m, z0 - m, x1 + m, z1 + m, (o) => {
      const h = o.half + m;
      if (
        min(o.a[0], o.b[0]) - h < x1 &&
        max(o.a[0], o.b[0]) + h > x0 &&
        min(o.a[2], o.b[2]) - h < z1 &&
        max(o.a[2], o.b[2]) + h > z0
      )
        S.push(o);
    });
    this.B.query(x0 - m, z0 - m, x1 + m, z1 + m, (b) => {
      const r = hypot(b.w, b.d) / 2 + m;
      if (b.x - r < x1 && b.x + r > x0 && b.z - r < z1 && b.z + r > z0) B.push(b);
    });
    return { S, B };
  }
  /** Free height above the ground height y at (x, z), 0 = closed, 99 = open sky. m: margin in metres. */
  at(x, z, y, m = 0.4, self = -1, near = this.local(x, z, x, z, m)) {
    let h = 99;
    const put = (v) => {
      if (v < h) h = v;
    };
    for (const o of near.S) {
      if (o.id === self && self >= 0) continue;
      const dx = o.b[0] - o.a[0],
        dz = o.b[2] - o.a[2],
        u = max(0, min(1, ((x - o.a[0]) * dx + (z - o.a[2]) * dz) / (dx * dx + dz * dz || 1)));
      if (hypot(x - o.a[0] - dx * u, z - o.a[2] - dz * u) > o.half + m) continue;
      const v = o.a[1] + (o.b[1] - o.a[1]) * u - y;
      if (o.flat) {
        if (v > -3.5) put(v > 4 ? v - 1 : 0);
      } else if (v > 1) put(v - o.under);
    }
    for (const b of near.B) {
      const dx = x - b.x,
        dz = z - b.z;
      if (abs(dx * b.s + dz * b.c) > b.d / 2 + m || abs(dx * b.c - dz * b.s) > b.w / 2 + m) continue;
      const v = b.y0 - y;
      if (b.y1 !== undefined && b.y1 < y + 0.1) continue;
      put(v < 2.2 ? 0 : v - 0.1);
    }
    return h;
  }
}

/** Records of all streets with a character: [{ x, z, e, v, c: [end a, end b], nm, f, ov, ... }], see streetscape-geom.js. */
export function plan({ g, over, zone, district, areas = [], shore = null, inR = () => true, log = () => {} }) {
  const E = [],
    byN = new Map();
  for (const e of g.edges) {
    if (e.dead || !e.pts || e.pts.length < 2 || e.st !== 'G' || e.lvl) continue;
    const [x, z] = midOf(e);
    let k = e.x?.kind;
    if (k) {
      if (!KINDS[k] || (e.cls !== R.PEDESTRIAN && e.cls !== R.STAIR && k !== 'mews')) continue;
    } else if (e.cls === R.STAIR && !e.x?.esc && isLadder(e.w, zone(x, z), district(x, z))) k = 'ladder';
    else continue;
    const q = { e, k, x, z, up: null };
    E.push(q);
    for (const n of [e.a, e.b]) (byN.get(n) || byN.set(n, []).get(n)).push(q);
  }
  // streets: at every node each edge goes on in the straightest edge of its kind, when both think so
  const dir = (q, n) => {
      const p = q.e.pts,
        end = q.e.b === n,
        a = end ? p[p.length - 1] : p[0],
        i = end ? p.length - 2 : 1,
        b = p[i],
        l = hypot(b[0] - a[0], b[2] - a[2]) || 1;
      return [(b[0] - a[0]) / l, (b[2] - a[2]) / l];
    },
    root = (q) => {
      while (q.up) q = q.up;
      return q;
    };
  for (const q of E) q.next = [null, null];
  for (const [n, L] of byN) {
    if (L.length < 2) continue;
    const D = L.map((q) => dir(q, n)),
      best = L.map((q, i) => {
        let b = -1,
          m = 0.5;
        L.forEach((p, j) => {
          if (j === i || p.k !== q.k || p === q) return;
          const v = -(D[i][0] * D[j][0] + D[i][1] * D[j][1]);
          if (v > m) {
            m = v;
            b = j;
          }
        });
        return b;
      });
    best.forEach((j, i) => {
      if (j < 0 || best[j] !== i) return;
      const q = L[i],
        p = L[j];
      q.next[q.e.b === n ? 1 : 0] = p;
      if (i < j) {
        const a = root(q),
          b = root(p);
        if (a !== b) b.up = a;
      }
    });
  }
  const C = new Map();
  for (const q of E) {
    const r = root(q),
      s = C.get(r) || C.set(r, { L: 0, names: new Map(), x: 1e9, z: 1e9, q: [] }).get(r);
    q.s = s;
    s.q.push(q);
    const l = g.length(q.e);
    s.L += l;
    if (q.e.name >= 0) {
      const nm = g.names[q.e.name];
      s.names.set(nm, (s.names.get(nm) || 0) + l);
    }
    if (q.x < s.x || (q.x === s.x && q.z < s.z)) {
      s.x = q.x;
      s.z = q.z;
    }
  }
  const tem = new SpatialGrid(60);
  for (const a of areas) if (a?.kind === 'sando' && Number.isFinite(a.x + a.z)) tem.insert(a, a.x, a.z, a.x, a.z);
  for (const [r, s] of C) {
    s.v = hashN(Math.round(s.x), Math.round(s.z), 79) >>> 0;
    let nm = '',
      m = 0;
    for (const [k, l] of s.names)
      if (l > m || (l === m && k < nm)) {
        m = l;
        nm = k;
      }
    s.nm = nameFor(r.k, nm, s.v >>> 8);
    s.f = ['arcade', 'mall', 'market', 'sando', 'yokocho'].includes(r.k) && hash01(s.v, 20) < 0.05;
  }
  const out = [];
  let gates = 0,
    shut = 0;
  for (const q of E) {
    const { e, k, s } = q;
    if (!inR(q.x, q.z)) continue;
    const p = e.pts,
      rb = edgeRibbon({ p, ta: e.ta || 0, tb: e.tb || 0, w: e.w });
    if (!rb) continue;
    const L = rb.L,
      h = e.w / 2,
      o = { x: r2(q.x), z: r2(q.z), e: e.id, v: s.v % 65536, c: [], nm: s.nm };
    if (k === 'ladder') o.k = 1;
    if (s.f) o.f = 1;
    // ends: 'c' goes on without a gap, 'x' goes on behind a crossing, 'g' a gate stands here, 'd' dead end
    for (const end of [0, 1]) {
      const n = end ? e.b : e.a,
        trim = end ? e.tb : e.ta,
        N = g.nodes[n],
        nx = q.next[end],
        deg = N.edges.length,
        big = N.edges.some((i) => g.edges[i].cls <= R.COLLECTOR);
      const c = nx && !(trim > 0) && deg === 2 ? 'c' : nx && !big ? 'x' : deg < 2 ? 'd' : 'g';
      o.c.push(c);
      if (c === 'g') gates++;
    }
    if (k === 'sando')
      for (const end of [0, 1]) {
        const P = end ? p[p.length - 1] : p[0];
        tem.query(P[0] - 26, P[2] - 26, P[0] + 26, P[2] + 26, (a) => {
          const d = hypot(a.x - P[0], a.z - P[2]);
          if (d < 26 && !(o.td < d)) {
            o.td = d;
            o.te = end;
            o.sh = a.sacred === 'shrine' ? 1 : 0;
          }
        });
      }
    delete o.td;
    // free height, sampled every 2 m across the whole width
    const ov = [];
    let bx = 1e9,
      bz = 1e9,
      cx = -1e9,
      cz = -1e9;
    for (const u of rb.p) {
      bx = min(bx, u[0]);
      cx = max(cx, u[0]);
      bz = min(bz, u[2]);
      cz = max(cz, u[2]);
    }
    const nb = over.local(bx, bz, cx, cz, h + 1.5),
      any = nb.B.length || nb.S.some((u) => u.id !== e.id),
      n = Math.max(1, Math.ceil(L / 2));
    let run = null;
    for (let i = 0; any && i <= n; i++) {
      const c = (L * i) / n;
      let m = 99;
      for (const d of [h - 0.3, 0, 0.3 - h]) {
        const u = pointOn(rb.p, c, d);
        m = min(m, over.at(u.x, u.z, u.y, 0.6, e.id, nb));
      }
      m = m > 13 ? 99 : m < 2.6 ? 0 : floor(m * 2) / 2;
      if (run && run[2] === m) run[1] = c;
      else {
        run = [c, c, m];
        ov.push(run);
      }
    }
    const lim = ov.filter((v) => v[2] < 99).map(([a, b, m]) => [r1(max(0, a - L / n)), r1(min(L, b + L / n)), m]);
    if (lim.length) {
      o.ov = lim;
      if (lim.some((v) => !v[2])) shut++;
    }
    if (shore && k === 'promenade') {
      const w = shore(rb.p, L, h, pointOn);
      if (w) Object.assign(o, w);
    }
    out.push(o);
  }
  log('streets with a character', C.size, 'edges', out.length, 'gates', gates, 'edges with closed stretches', shut);
  return out;
}
export { hashStr };
