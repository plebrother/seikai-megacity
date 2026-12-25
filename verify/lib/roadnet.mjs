// The finished road network (net.skt) as a car sees it, for verify/checks/{connect,ramps,directions}.mjs. Own rules, nothing from the generator.
// An arc is one driving direction of one edge: arc = edge * 2 + (0: a -> b, 1: b -> a). next: legal movements from arc to arc.
import fs from 'node:fs';
import path from 'node:path';
import { RoadGraph } from '../../core/graph.js';
import { decodePack } from '../../core/pack.js';
import { laneTurns } from '../../core/lanes.js';
import { inPoly, bbox } from '../../core/geo.js';
import { ROADS as R, NODE_KIND as K, WORLD } from '../../core/constants.js';
import { DISTRICTS } from '../../plan/masterplan.js';

const WALK = new Set(['arcade', 'mall', 'market', 'yokocho', 'greenway', 'promenade']),
  LEAST = 2.7; // LEAST: narrowest lane that is kept as a passage for cars, roads.json street_width_old_quarter_m.min
/** Can a car use this edge? Two-way lanes in which two cars have to wait for each other count too: people live there. */
export const cars = (e) =>
  (e.lf > 0 || e.lb > 0) &&
  e.cls !== R.PEDESTRIAN &&
  e.cls !== R.STAIR &&
  e.w - (e.x?.pl || 0) - (e.x?.pr || 0) >= LEAST - 1e-3 &&
  !WALK.has(e.x?.kind);
export const readNet = (build, file = 'net.skt') => RoadGraph.decode(fs.readFileSync(path.join(build, file)));
export const readPack = (build, file) => decodePack(fs.readFileSync(path.join(build, file)));
export const readJSON = (build, file, d) => {
  const f = path.join(build, file);
  return fs.existsSync(f) || d === undefined ? JSON.parse(fs.readFileSync(f, 'utf8')) : d;
};
/** length in plan */ export const len2 = (p) => {
  let s = 0;
  for (let i = 1; i < p.length; i++) s += Math.hypot(p[i][0] - p[i - 1][0], p[i][2] - p[i - 1][2]);
  return s;
};
/** unit vector from a to b */ const unit = (a, b) => {
  const x = b[0] - a[0],
    z = b[2] - a[2],
    l = Math.hypot(x, z) || 1;
  return [x / l, z / l];
};
/** direction of an edge away from one of its ends */
export const away = (e, atA) => {
  const p = e.pts,
    m = p.length;
  let k = 1;
  if (atA) {
    while (k < m - 1 && Math.hypot(p[k][0] - p[0][0], p[k][2] - p[0][2]) < 0.5) k++;
    return unit(p[0], p[k]);
  }
  while (k < m - 1 && Math.hypot(p[m - 1 - k][0] - p[m - 1][0], p[m - 1 - k][2] - p[m - 1][2]) < 0.5) k++;
  return unit(p[m - 1], p[m - 1 - k]);
};
export const atBorder = (n) => Math.max(Math.abs(n.x), Math.abs(n.z)) > WORLD.half - 60;
/** Angle in degrees between the way in and the way out, + = to the left (traffic keeps left, x east, z south). u: arm of arrival, v: arm of departure, both away from the node. */
export const turnOf = (u, v) => (Math.atan2(u[0] * v[1] - u[1] * v[0], -(u[0] * v[0] + u[1] * v[1])) * 180) / Math.PI;
const BACK = 166; // sharper than this nobody turns (core/junction.js: 2.9 rad)

/** Arcs and legal movements. open: the network goes on beyond the map, a carriageway that leaves it comes back on the other one. */
export function arcsOf(g, { open = true } = {}) {
  const E = g.edges,
    N = g.nodes,
    n = E.length * 2,
    use = new Uint8Array(n),
    len = new Float32Array(E.length),
    from = new Int32Array(n),
    to = new Int32Array(n);
  for (const e of E) {
    const i = e.id * 2;
    len[e.id] = len2(e.pts);
    from[i] = to[i + 1] = e.a;
    to[i] = from[i + 1] = e.b;
    if (cars(e)) {
      use[i] = e.lf > 0 ? 1 : 0;
      use[i + 1] = e.lb > 0 ? 1 : 0;
    }
  }
  const off = new Uint32Array(n + 1),
    L = [],
    kind = []; // kind: angle of the movement, 200 = turning round at the end of a road, 201 = beyond the map
  const inn = N.map(() => []),
    out = N.map(() => []);
  for (let i = 0; i < n; i++)
    if (use[i]) {
      out[from[i]].push(i);
      inn[to[i]].push(i);
    }
  const border = N.filter((q) => atBorder(q) && q.edges.length === 1),
    blocked = []; // movements that no lane serves
  const arm = (i, arrive) => away(E[i >> 1], arrive ? (i & 1) === 1 : (i & 1) === 0);
  for (let i = 0; i < n; i++) {
    off[i] = L.length;
    if (!use[i]) continue;
    const e = E[i >> 1],
      v = to[i],
      O = out[v],
      node = N[v],
      lanes = i & 1 ? e.lb : e.lf;
    let any = 0;
    if (node.kind === K.MERGE || node.kind === K.DIVERGE) {
      for (const j of O)
        if (j >> 1 !== i >> 1) {
          L.push(j);
          kind.push(0);
          any++;
        }
    } else {
      const u = arm(i, true),
        c = O.filter((j) => j >> 1 !== i >> 1).map((j) => [j, turnOf(u, arm(j, false))]),
        bit = (a) => (Math.abs(a) < 37.2 ? 2 : a > 0 ? 1 : 4),
        legal = c.filter((q) => Math.abs(q[1]) < BACK),
        turns = legal.reduce((m, q) => m | bit(q[1]), 0);
      let served = 0;
      for (let k = 0; k < lanes; k++) served |= laneTurns(lanes, k, turns);
      for (const [j, a] of legal)
        if (served & bit(a)) {
          L.push(j);
          kind.push(Math.round(a));
          any++;
        } else blocked.push([i, j]);
      if (!any)
        for (const [j, a] of c) {
          L.push(j);
          kind.push(Math.round(a));
          any++;
        } // a hairpin where nothing else is possible
    }
    if (!any && out[v].includes(i ^ 1)) {
      L.push(i ^ 1);
      kind.push(200);
      any++;
    }
    if (!any && open && node.edges.length === 1 && atBorder(node))
      for (const q of border)
        if (q !== node && Math.hypot(q.x - node.x, q.z - node.z) < 60)
          for (const j of out[q.id]) {
            L.push(j);
            kind.push(201);
            any++;
          }
  }
  off[n] = L.length;
  return { n, use, len, from, to, off, next: Uint32Array.from(L), kind: Int16Array.from(kind), inn, out, blocked };
}
/** Strongly connected components (Tarjan without recursion). comp: number of the component per arc, -1 = no arc. */
export function strong({ n, use, off, next }) {
  const comp = new Int32Array(n).fill(-1),
    low = new Int32Array(n),
    num = new Int32Array(n),
    st = new Int32Array(n),
    on = new Uint8Array(n),
    cs = new Int32Array(n),
    cp = new Uint32Array(n);
  let t = 0,
    nc = 0,
    sp = 0;
  for (let r = 0; r < n; r++) {
    if (!use[r] || num[r]) continue;
    let d = 0;
    cs[0] = r;
    cp[0] = off[r];
    num[r] = low[r] = ++t;
    st[sp++] = r;
    on[r] = 1;
    while (d >= 0) {
      const v = cs[d];
      if (cp[d] < off[v + 1]) {
        const w = next[cp[d]++];
        if (!num[w]) {
          d++;
          cs[d] = w;
          cp[d] = off[w];
          num[w] = low[w] = ++t;
          st[sp++] = w;
          on[w] = 1;
        } else if (on[w]) low[v] = Math.min(low[v], num[w]);
      } else {
        if (low[v] === num[v]) {
          let w;
          do {
            w = st[--sp];
            on[w] = 0;
            comp[w] = nc;
          } while (w !== v);
          nc++;
        }
        d--;
        if (d >= 0) low[cs[d]] = Math.min(low[cs[d]], low[v]);
      }
    }
  }
  return { comp, nc };
}
/** Street pattern at a place of a minor street, and whether its author has finished it. Unfinished: no module in gen/streets, or named with --unfinished a,b */
export function patterns(build) {
  const i = process.argv.indexOf('--unfinished'),
    named = new Set(i > 0 ? process.argv[i + 1].split(',') : []),
    has = new Map(),
    SB = readJSON(build, 'superblocks.json', []).map((s) => ({ ...s, b: bbox(s.poly) })),
    G = new Map(),
    D = new Map(DISTRICTS.map((d) => [d.id, d.pat]));
  for (const s of SB)
    for (let x = Math.floor(s.b.x0 / 500); x <= Math.floor(s.b.x1 / 500); x++)
      for (let z = Math.floor(s.b.z0 / 500); z <= Math.floor(s.b.z1 / 500); z++) {
        const k = x * 1000 + z;
        (G.get(k) || G.set(k, []).get(k)).push(s);
      }
  const at = (x, z, dist) => {
    for (const s of G.get(Math.floor(x / 500) * 1000 + Math.floor(z / 500)) || [])
      if (
        x >= s.b.x0 &&
        x <= s.b.x1 &&
        z >= s.b.z0 &&
        z <= s.b.z1 &&
        inPoly(s.poly, x, z) &&
        !s.holes.some((h) => inPoly(h, x, z))
      )
        return s.pat;
    return D.get(dist) || '';
  };
  const open = (p) => {
    if (!has.has(p)) has.set(p, named.has(p) || !fs.existsSync(new URL(`../../gen/streets/${p}.mjs`, import.meta.url)));
    return has.get(p);
  };
  return {
    at,
    open,
    of: (e) => {
      const p = e.pts[e.pts.length >> 1],
        q = e.pts[(e.pts.length >> 1) - 1];
      return at((p[0] + q[0]) / 2, (p[2] + q[2]) / 2, e.dist);
    },
  };
}
export const median = (a, q = 0.5) => {
  if (!a.length) return NaN;
  const s = Float64Array.from(a).sort();
  return s[Math.min(s.length - 1, Math.floor(q * s.length))];
};
export const r1 = (v, d = 1) => +v.toFixed(d);
/** Collects failures, worst first, at most 200. */
export class Faults {
  constructor() {
    this.l = [];
    this.n = {};
  }
  add(kind, x, z, value, limit, bad = 1, more = '') {
    this.n[kind] = (this.n[kind] || 0) + 1;
    this.l.push({
      kind,
      bad,
      q: { what: kind + (more ? ': ' + more : ''), at: [Math.round(x), Math.round(z)], value, limit },
    });
  }
  count(kind) {
    return this.n[kind] || 0;
  }
  /** worst first, every kind gets its share of the places */
  list(max = 200) {
    const by = new Map();
    for (const f of this.l.sort((a, b) => b.bad - a.bad)) (by.get(f.kind) || by.set(f.kind, []).get(f.kind)).push(f.q);
    const o = [];
    for (let i = 0; o.length < max && o.length < this.l.length; i++)
      for (const l of by.values()) if (i < l.length && o.length < max) o.push(l[i]);
    return o;
  }
}
