// Worker side of stage 40: turns the pattern of one superblock into a clean street network.
import { HM, LU, ROADS as R, ROAD_LIST, ZONES as Z, ZONE_LIST } from '../../core/constants.js';
import { HeightField, CellGrid } from '../../core/heightfield.js';
import { Rng, hashN } from '../../core/rng.js';
import { polyLen, resample, inPoly, closestOnLine, offsetLine, bbox, dist2, area, centroid } from '../../core/geo.js';
import {
  planarize,
  contract,
  dropDoubles,
  dropAcute,
  dropSlivers,
  pruneDangles,
  components,
  drop,
} from '../../core/planar.js';
import * as kit from './street-kit.mjs';
import { moveStart } from './street-bend.mjs';

let S = null;
const mods = new Map();
export function init(sh) {
  S = {
    H: new HeightField(sh.T, HM.n, HM.res),
    W: sh.W,
    zo: new CellGrid(sh.Z, LU.n, LU.res),
    it: new CellGrid(sh.I, LU.n, LU.res),
  };
}
/** Street pattern module by name; `_default` when it does not exist yet. */
export async function pattern(name) {
  if (!mods.has(name)) {
    let m;
    try {
      m = await import(`../streets/${name}.mjs`);
    } catch (e) {
      if (e.code !== 'ERR_MODULE_NOT_FOUND') throw e;
      m = await import('../streets/_default.mjs');
    }
    mods.set(name, m);
  }
  return mods.get(name);
}

/** The superblock as patterns see it (docs/ARCHITECTURE.md section 9). */
export function makeSB(j) {
  const { H, W, zo, it } = S,
    hi = (x, z) =>
      Math.max(0, Math.min(HM.n - 1, Math.round((z + 24000) / 10))) * HM.n +
      Math.max(0, Math.min(HM.n - 1, Math.round((x + 24000) / 10))),
    a = ((j.d?.ang || 0) * Math.PI) / 180,
    allow = new Uint8Array(64);
  for (const z of ZONE_LIST) allow[z.id] = z.urban ? 1 : 0;
  for (const k of j.allow || []) allow[Z[k]] = 1;
  const sb = {
    ...j,
    u: [Math.cos(a), Math.sin(a)],
    v: [-Math.sin(a), Math.cos(a)],
    ang: a,
    rng: new Rng(hashN(j.id, 40)),
    box: bbox(j.poly),
    h: (x, z) => H.at(x, z),
    /** ground height averaged over about 25 m */ hs: (x, z) =>
      (H.at(x, z) * 2 + H.at(x + 12, z) + H.at(x - 12, z) + H.at(x, z + 12) + H.at(x, z - 12)) / 6,
    grad: (x, z, r = 15) => [(H.at(x + r, z) - H.at(x - r, z)) / (2 * r), (H.at(x, z + r) - H.at(x, z - r)) / (2 * r)],
    slope: (x, z, r = 15) => Math.hypot(...sb.grad(x, z, r)),
    water: (x, z) => W[hi(x, z)],
    zoneAt: (x, z) => ZONE_LIST[zo.at(x, z)].key,
    intAt: (x, z) => it.at(x, z) / 255,
    /** streets may run here: allowed zone and no open water */ ok: (x, z) => allow[zo.at(x, z)] === 1 && !W[hi(x, z)],
    inside: (x, z) => inPoly(j.poly, x, z) && !j.holes.some((h) => inPoly(h, x, z)),
  };
  return sb;
}
const RANK = {
  [R.TRUNK]: 9,
  [R.BOULEVARD]: 9,
  [R.AVENUE]: 8,
  [R.COLLECTOR]: 7,
  [R.INDUSTRIAL]: 7,
  [R.MOUNTAIN]: 7,
  [R.STREET]: 5,
  [R.SERVICE]: 4,
  [R.LANE]: 4,
  [R.ALLEY]: 3,
  [R.PEDESTRIAN]: 4.5,
  [R.STAIR]: 2,
};
const SPAN = {
  [R.COLLECTOR]: 75,
  [R.INDUSTRIAL]: 75,
  [R.STREET]: 62,
  [R.PEDESTRIAN]: 62,
  [R.LANE]: 0,
  [R.ALLEY]: 0,
  [R.SERVICE]: 0,
  [R.STAIR]: 0,
}; // longest bridge over canals and streams
const BRIDGE = { [R.STREET]: 90 },
  BANK = 20; /* a line that is meant as a bridge (bridge: 1) may be longer; closed or steep metres on each bank that a bridge takes along */
/** Cuts a line where no street can be: closed zones, water (short bridges stay), ground too steep (becomes stairs when short enough). */
export function clip(sb, l) {
  const L = polyLen(l.pts),
    n = Math.max(1, Math.ceil(L / 6)),
    p = resample(l.pts, L / n),
    g = ROAD_LIST[l.cls].grade * 1.3,
    st = p.map((q) => (sb.water(q[0], q[1]) ? 'w' : sb.ok(q[0], q[1]) ? 'o' : 'x')),
    h = p.map((q) => sb.hs(q[0], q[1])),
    stair = l.cls >= R.STREET && l.cls !== R.INDUSTRIAL && l.stairs !== false;
  for (let i = 1; i < n; i++)
    if (st[i] === 'o' && l.cls !== R.STAIR) {
      const a = Math.max(0, i - 2),
        b = Math.min(n, i + 2),
        s = Math.abs(h[b] - h[a]) / ((b - a) * (L / n));
      if (s > g) st[i] = s < 0.52 && stair ? 's' : s < 0.62 && l.cls < R.STREET && s < g * 1.6 ? 'o' : 'x';
    }
  const runs = [];
  for (let i = 0; i <= n; i++) {
    const r = runs[runs.length - 1];
    if (r && r.c === st[i]) r.b = i;
    else runs.push({ c: st[i], a: i, b: i });
  }
  const ds = L / n,
    span = (l.bridge && BRIDGE[l.cls]) || (SPAN[l.cls] ?? 62),
    size = (r) => (r.b - r.a + 1) * ds;
  // the strip of closed or steep cells beside a canal belongs to the bridge, else a small bridge falls into pieces at its banks
  if (span)
    for (let i = 1; i < runs.length - 1; i++) {
      const r = runs[i];
      if (r.c !== 'w' || size(r) > span) continue;
      let a = i,
        b = i;
      const take = (k, to) => {
        let m = 0;
        for (let j = i + k; j > 0 && j < runs.length - 1; j += k) {
          const q = runs[j];
          if (q.c === 'o' || (q.c === 's' && l.cls === R.PEDESTRIAN)) {
            to(j - k);
            return;
          }
          if (q.c !== 'w') m += size(q);
          if (m > BANK) return;
        }
      };
      take(-1, (j) => {
        a = j;
      });
      take(1, (j) => {
        b = j;
      });
      if (a === b || (runs[b].b - runs[a].a + 1) * ds > span) continue;
      runs.splice(a, b - a + 1, { c: 'w', a: runs[a].a, b: runs[b].b });
      i = a;
    }
  for (const [i, r] of runs.entries()) {
    const len = size(r);
    if (r.c === 'w') r.c = i && i < runs.length - 1 && len <= span ? 'o' : 'x';
    else if (r.c === 's') r.c = len < 14 ? 'o' : len < 110 ? 's' : 'x';
    else if (r.c === 'o' && len < 12 && runs[i - 1]?.c === 's' && runs[i + 1]?.c === 's') r.c = 's';
  }
  const out = [];
  for (const r of runs) {
    const q = out[out.length - 1];
    if (q && q.c === r.c) q.b = r.b;
    else if (r.c !== 'x') out.push({ ...r, j: q && q.b + 1 === r.a });
    else out.push(r);
  }
  return out
    .filter((r) => r.c !== 'x')
    .map((r) => {
      const a = r.j ? r.a - 1 : r.a,
        pts = p.slice(a, r.b + 1);
      return pts.length > 1
        ? { ...l, cls: r.c === 's' ? R.STAIR : l.cls, ...(r.c === 's' ? { lf: 0, lb: 0, sw: 0 } : {}), pts }
        : null;
    })
    .filter(Boolean);
}
/** Streets along rivers, parks, landmark pads and both banks of canals. */
function edgeStreets(sb, o) {
  const L = [],
    cls = o.edgeCls ?? (sb.int > 0.6 ? R.STREET : R.LANE),
    hw = kit.roadHalf(cls);
  for (const s of sb.sides)
    if (s.t !== 'road' && (s.t !== 'land' || s.edge) && polyLen(s.pts) > 50) {
      const c = s.t === 'land' && !o.edgeCls ? R.STREET : cls,
        d0 = kit.roadHalf(c) + (s.t === 'park' ? 1 : 2),
        q = resample(s.pts, 14);
      let best = null,
        low = Infinity;
      // the raster of yards and pads can reach over their outline: further in until the street is free, or as free as it gets
      for (let d = d0; d <= Math.max(d0, 24); d += 3.5) {
        const pts = offsetLine(q, -d);
        let n = 0,
          bad = 0;
        for (const p of resample(pts, 7))
          if (sb.inside(p[0], p[1])) {
            n++;
            if (!sb.ok(p[0], p[1]) && !sb.water(p[0], p[1])) bad++;
          }
        const v = n ? bad / n : 1;
        if (v < low - 0.02) {
          low = v;
          best = pts;
        }
        if (v < 0.004) break;
      }
      if (best) L.push({ cls: c, pts: best, pr: 40, edge: s.t });
    }
  for (const c of sb.canals)
    for (const k of [1, -1]) {
      let run = [];
      const end = () => {
        if (polyLen(run) > 40) L.push({ cls, pts: run, pr: 45, edge: 'canal' });
        run = [];
      };
      for (const q of offsetLine(c.pts, k * (c.half + hw + 0.5)))
        if (sb.inside(q[0], q[1])) run.push(q);
        else end();
      end();
    }
  return L;
}

/** Patterns that lay their own edge streets leave out the border of the map: a lane runs along it, so that the last blocks are closed and get houses like all others. */
const rimStreets = (sb, o) =>
  !o.lines.length || ['farm_rural', 'airport'].includes(sb.pat)
    ? []
    : sb.sides
        .filter((s) => s.t === 'border' && polyLen(s.pts) > 50)
        .map((s) => ({
          cls: R.LANE,
          pts: offsetLine(resample(s.pts, 14), -(kit.roadHalf(R.LANE) + 2)),
          pr: 40,
          edge: 'border',
        }));

/** Nodes, cleans and connects the lines of a pattern. Returns { nodes:[{x,z,ring?}], edges:[...] }: ring = id of the main road a node lies on. */
export function assemble(sb, o) {
  const src = [],
    ring = (s, extra) => src.push({ pts: s.pts, pr: 1e6, cls: s.cls ?? R.AVENUE, ...extra });
  const lined = o.lines.length > 0 && sb.pat !== 'farm_rural' && sb.pat !== 'airport'; // the border of the map is no line of its own where a street runs along it: the strip behind would count as a sliver and the street would go
  sb.sides.forEach((s) => {
    if (!lined || s.t !== 'border' || polyLen(s.pts) <= 50) ring(s, { side: s, late: s.t !== 'road' });
  });
  sb.inner.forEach((s) => ring(s, { side: s, inner: true, late: s.t !== 'road' })); // street ends go to other streets first
  for (const l of [...(o.noEdge ? rimStreets(sb, o) : edgeStreets(sb, o)), ...o.lines])
    if (l.pts.length > 1) src.push(...clip(sb, { ...l, pr: (l.pr ?? 0) + (RANK[l.cls] ?? 3) * 10 }));
  const minLen = o.minLen ?? 15,
    g = planarize(src, { snap: 3, endSnap: o.endSnap ?? 12 });
  for (const e of g.edges) {
    e.src = src[e.line];
    e.fix = !!e.src.side;
    if (!e.fix) {
      const m =
        e.pts.length > 2
          ? e.pts[e.pts.length >> 1]
          : [(e.pts[0][0] + e.pts[1][0]) / 2, (e.pts[0][1] + e.pts[1][1]) / 2];
      if (!sb.inside(m[0], m[1])) drop(g, e);
    }
  }
  const rank = (e) => (e.fix ? 1e9 : (e.src.pr || 0) * 1e4 + Math.min(9999, polyLen(e.pts))),
    mine = (v) => v.e.map((i) => g.edges[i]).filter((e) => !e.fix && !e.dead);
  const shift = (v, x, z) => {
    for (const e of mine(v))
      for (const end of [0, 1]) {
        if ((end ? e.b : e.a) !== v.id) continue;
        const p = moveStart(end ? e.pts.slice().reverse() : e.pts, x, z);
        e.pts = end ? p.reverse() : p;
      }
    v.x = x;
    v.z = z;
  };
  const join = (v, k) => {
    for (const e of mine(v)) {
      shift(v, k.x, k.z);
      if (e.a === v.id) e.a = k.id;
      if (e.b === v.id) e.b = k.id;
      v.e = v.e.filter((i) => i !== e.id);
      if (e.a === e.b) {
        e.dead = true;
        k.e = k.e.filter((i) => i !== e.id);
      } else k.e.push(e.id);
    }
  };
  /** A street that reaches a main road where no junction may be ends before it, as a cul-de-sac with a house at its end; only short ones go. */
  const free = (v, e, road) => {
    const need = 13 + (road.w || 14) / 2,
      L = polyLen(e.pts),
      rev = e.a !== v.id,
      p = rev ? e.pts.slice().reverse() : e.pts.slice();
    let cut = 0;
    if (L < need + 38 || e.a === e.b) return drop(g, e);
    const far = (q) => closestOnLine(road.pts, q[0], q[1]).d >= need;
    const r = resample(p, 6);
    let i = 0;
    while (i < r.length - 1 && !far(r[i])) {
      cut += dist2(r[i], r[i + 1]);
      i++;
    }
    if (L - cut < 38) return drop(g, e);
    let left = cut;
    while (p.length > 2 && dist2(p[0], p[1]) <= left) {
      left -= dist2(p[0], p[1]);
      p.shift();
    }
    const l = dist2(p[0], p[1]) || 1,
      t = Math.min(0.9, left / l);
    p[0] = [p[0][0] + (p[1][0] - p[0][0]) * t, p[0][1] + (p[1][1] - p[0][1]) * t];
    const n = { id: g.nodes.length, x: p[0][0], z: p[0][1], e: [e.id] };
    g.nodes.push(n);
    v.e = v.e.filter((k) => k !== e.id);
    if (rev) e.b = n.id;
    else e.a = n.id;
    e.pts = rev ? p.reverse() : p;
  };
  // places where streets meet the main roads: away from junctions and bridge heads, not too close to each other
  const S0 = new Map();
  for (const v of g.nodes) {
    const fe = v.e.map((i) => g.edges[i]).filter((e) => e.fix && !e.dead);
    if (!fe.length) continue;
    v.fix = true;
    if (!mine(v).length) continue;
    const sd = fe[0].src.side,
      corner = fe.some((e) => e.src.side !== sd) || fe.length === 1,
      road = fe.map((e) => e.src.side).find((s) => s.t === 'road');
    if (!road) {
      v.fix = false;
      continue;
    }
    v.road = road;
    const L = (road.len ??= polyLen(road.pts)),
      s = closestOnLine(road.pts, v.x, v.z).s,
      lo = road.c0 ?? 20,
      hi = L - (road.c1 ?? 20);
    if (!road.open || hi - lo < 2 || corner) {
      if (!road.open || hi - lo < 2 || polyLen(road.pts) < 60) {
        for (const e of mine(v)) free(v, e, road);
        continue;
      }
    }
    const t = Math.max(lo, Math.min(hi, s));
    if (Math.abs(t - s) > 45) {
      for (const e of mine(v)) free(v, e, road);
      continue;
    }
    if (Math.abs(t - s) > 0.05 || corner) {
      let k = v;
      if (corner) {
        k = { id: g.nodes.length, x: v.x, z: v.z, e: [], fix: true, road };
        g.nodes.push(k);
        join(v, k);
      }
      const q = kit.pointAt(road.pts, t);
      shift(k, q.x, q.z);
      (S0.get(road) || S0.set(road, []).get(road)).push([t, k]);
    } else (S0.get(road) || S0.set(road, []).get(road)).push([s, v]);
  }
  for (const l of S0.values()) {
    l.sort((a, b) => a[0] - b[0]);
    for (let i = 1; i < l.length; i++)
      if (l[i][0] - l[i - 1][0] < 22) {
        const w = (v) => Math.max(0, ...mine(v).map(rank)),
          [k, d] = w(l[i - 1][1]) >= w(l[i][1]) ? [l[i - 1], l[i]] : [l[i], l[i - 1]];
        join(d[1], k[1]);
        l[i] = k;
        l[i - 1] = k;
      }
  }
  const ends = o.minDead ?? 18;
  for (let r = 0; r < 6; r++)
    if (
      !(
        contract(g, minLen, rank) +
        dropDoubles(g, 9, rank) +
        dropAcute(g, o.acute ?? 0.52, rank, { reach: 13 }) +
        dropSlivers(g, o.minBlock ?? 260, o.minThick ?? 9, rank) +
        pruneDangles(g, ends, (e) => e.fix)
      )
    )
      break;
  // pieces without connection to a main road go
  const { comp } = components(g),
    good = new Set();
  for (const v of g.nodes) if (v.fix && v.road) good.add(comp[v.id]);
  for (const e of g.edges) if (e.fix) good.add(comp[e.a]);
  for (const e of g.edges) if (!e.dead && !e.fix && !good.has(comp[e.a])) drop(g, e);
  const id = new Map(),
    nodes = [],
    edges = [],
    N = (i) => {
      if (!id.has(i)) {
        const v = g.nodes[i];
        id.set(i, nodes.length);
        nodes.push({ x: v.x, z: v.z, ...(v.fix && v.road ? { ring: v.road.e } : {}) });
      }
      return id.get(i);
    };
  for (const e of g.edges) {
    if (e.dead || e.fix) continue;
    const { cls, lf, lb, sw, med, w, name, x } = e.src;
    edges.push({
      a: N(e.a),
      b: N(e.b),
      cls,
      pts: e.pts,
      o: { lf, lb, med, w, ...(sw !== undefined ? { swL: sw, swR: sw } : {}), name, x },
      line: e.line,
    });
  }
  // no hairpin at the very end of a street: moving its end to a junction can leave a point behind, and the road surface would lie there twice
  for (const e of edges)
    for (const k of [0, 1]) {
      const p = k ? e.pts.slice().reverse() : e.pts.slice();
      let cut = false;
      while (p.length > 2) {
        const ux = p[1][0] - p[0][0],
          uz = p[1][1] - p[0][1],
          vx = p[2][0] - p[1][0],
          vz = p[2][1] - p[1][1],
          l = Math.hypot(ux, uz) * Math.hypot(vx, vz) || 1;
        if ((ux * vx + uz * vz) / l > -0.34 || Math.hypot(ux, uz) > 30) break;
        p.splice(1, 1);
        cut = true;
      }
      if (cut) e.pts = k ? p.reverse() : p;
    }
  // roundabouts: the nearest free node with at least three streets
  for (const q of o.rounds || []) {
    const deg = nodes.map(() => 0);
    for (const e of edges) {
      deg[e.a]++;
      deg[e.b]++;
    }
    let b = -1,
      d = 14;
    nodes.forEach((n, i) => {
      const r = Math.hypot(n.x - q[0], n.z - q[1]);
      if (n.ring === undefined && deg[i] > 2 && r < d) {
        d = r;
        b = i;
      }
    });
    if (b >= 0) nodes[b].round = 1;
  }
  return { nodes, edges };
}
export async function job(j) {
  const sb = makeSB(j),
    m = await pattern(j.pat);
  let err = null,
    o;
  try {
    o = m.generate(sb, kit);
  } catch (e) {
    err = `${j.pat} #${j.id}: ${e.stack?.split('\n').slice(0, 3).join(' ')}`;
    o = (await pattern('_default')).generate(sb, kit);
  }
  if (!o?.lines) o = { lines: [] };
  return { id: j.id, err, areas: o.areas || [], ...assemble(sb, o) };
}
void area;
void centroid;
void LU;
