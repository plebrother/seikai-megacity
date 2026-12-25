// Where people can walk. Turns tile files (edges, nodes, land use, stations) and streamed cells (walk polygons, blocks, props) into LINKS. Pure JS,
// used by pedestrians-worker.js and by tests.
//
// Link: a centre line with a usable width. { id, kind (KIND), P: Float64Array of [x, y, z, nx, nz, s] per point (n: left normal of the direction
// of travel 0 -> len, scaled for mitres), len, lo, hi (lateral range people like, left is positive), elo, ehi (paved border: what they may use to get
// round something), dens (people per metre at a busy hour), zone, ia, ib (id under which other links find the two ends), oa, ob (id of what follows), br: [[s, link id, s there]...] branches }
// Ports connect links across tiles: an edge side registers E(port), a corner C(port); each looks for the other one.
import { ROADS as R, ROAD_LIST, LAYER, NODE_CTRL, ZONES, ZONE_LIST, TILE } from '../../core/constants.js';
import { edgeRibbon, off3 } from '../../core/ribbon.js';
import { junctionLayout, onArm } from '../../core/junction.js';
import { signalPlan } from '../../core/signals.js';
import { inPoly } from '../../core/geo.js';
import { openGround, groundAt } from '../../core/ground.js';
import { hash01 } from '../../core/rng.js';

export const KIND = { WALK: 0, LANE: 1, PED: 2, STAIR: 3, CORNER: 4, CROSS: 5, DECK: 6, PARK: 7 };
export const PS = 6;
const vkey = (x, y, z) => `${Math.round(x * 50)},${Math.round(y * 50)},${Math.round(z * 50)}`;
const { hypot, abs, min, max, floor, ceil } = Math,
  clamp = (v, a, b) => max(a, min(b, v)),
  SW = LAYER.SIDEWALK;
// people per metre of sidewalk at a busy hour in the best part of a zone
const DENS = {
  CBD: 0.17,
  COMMERCIAL: 0.3,
  MIXED: 0.13,
  RES_HIGH: 0.07,
  RES_MID: 0.055,
  RES_LOW: 0.026,
  DANCHI: 0.045,
  OLDTOWN: 0.085,
  POOR: 0.04,
  INDUSTRIAL: 0.012,
  PORT: 0.007,
  AIRPORT: 0.04,
  PARK: 0.05,
  CIVIC: 0.09,
  HILLSIDE: 0.026,
  VERTICAL: 0.26,
  WATERFRONT: 0.1,
  FOREST: 0.001,
  FARM: 0.002,
  SUBURB: 0.022,
  RESORT: 0.2,
  HERITAGE: 0.12,
  TECH: 0.07,
  RAILYARD: 0.004,
  RIVERSIDE: 0.02,
};
// streets with a character (edge field x.kind): dens at least this, people of that zone, rim = metres on each side that signs, doors and lanterns take, half = half width between the stalls, eve: alive in the evening, roof: dry in the rain
const STREETS = {
  arcade: { dens: 0.3, zone: 'COMMERCIAL', rim: 1.05, roof: 1 },
  mall: { dens: 0.28, zone: 'COMMERCIAL', rim: 1.05 },
  market: { dens: 0.55, zone: 'OLDTOWN', rim: 1.05, half: 1.05 },
  yokocho: { dens: 0.3, zone: 'COMMERCIAL', rim: 0.7, eve: 1 },
  sando: { dens: 0.24, zone: 'HERITAGE', rim: 1.15 },
  promenade: { dens: 0.12, zone: 'WATERFRONT', rim: 1.05 },
  greenway: { dens: 0.05, zone: 'PARK', rim: 0.8 },
  mews: { dens: 0.04, rim: 0.8 },
};
const portOf = (e, end, side) => (e * 2 + end) * 2 + (side > 0 ? 1 : 0),
  E = (p) => p * 2,
  C = (p) => p * 2 + 1;

/** Walking band beside a carriageway: d = middle, measured outwards from the edge of the carriageway, half width, paved borders. null: nobody walks there. */
export function band(cls, st, w, sw) {
  if (st === 'T' || cls <= R.RAMP || cls === R.MOUNTAIN) return null;
  if (cls === R.PEDESTRIAN || cls === R.STAIR)
    return { d: -w / 4, half: w / 4, kind: cls === R.STAIR ? KIND.STAIR : KIND.PED, y: LAYER.ROAD, a: 0.3, b: 0.3 };
  if (sw >= 1.2) {
    const k = sw >= 3.4 ? 1.25 : sw >= 2.4 ? 0.95 : 0.62,
      b = max(k + 0.1, sw - 0.38);
    return { d: (k + b) / 2, half: (b - k) / 2, kind: KIND.WALK, y: SW, a: k - 0.3, b: sw - 0.3 - b };
  } // the kerb strip belongs to lamps, trees and benches
  if (cls === R.LANE || cls === R.ALLEY || cls === R.SERVICE || cls === R.STREET)
    return { d: -0.4, half: 0.1, kind: KIND.LANE, y: LAYER.ROAD, a: 0.75, b: 0.02 }; // no sidewalk: people keep to the very edge
  return null;
}
/** Polyline [[x, y, z]...] or [[x, y, z, nx, nz]...] to link points; missing normals are computed. */
function points(L) {
  const Q = L.filter((p, i) => !i || hypot(p[0] - L[i - 1][0], p[2] - L[i - 1][2]) > 0.004),
    n = Q.length;
  if (n < 2) return null;
  const P = new Float64Array(n * PS);
  let s = 0;
  for (let i = 0; i < n; i++) {
    const q = Q[i];
    if (i) s += hypot(q[0] - Q[i - 1][0], q[2] - Q[i - 1][2]);
    let nx = q[3],
      nz = q[4];
    if (nx === undefined) {
      const a = Q[max(0, i - 1)],
        b = Q[min(n - 1, i + 1)];
      let ax = q[0] - a[0],
        az = q[2] - a[2],
        bx = b[0] - q[0],
        bz = b[2] - q[2];
      const la = hypot(ax, az),
        lb = hypot(bx, bz);
      if (la) {
        ax /= la;
        az /= la;
      }
      if (lb) {
        bx /= lb;
        bz /= lb;
      }
      if (!la) {
        ax = bx;
        az = bz;
      }
      if (!lb) {
        bx = ax;
        bz = az;
      }
      nx = az + bz;
      nz = -ax - bx;
      const l = hypot(nx, nz) || 1;
      nx /= l;
      nz /= l;
      const m = 1 / max(0.6, nx * az - nz * ax);
      nx *= m;
      nz *= m;
    }
    P.set([q[0], q[1], q[2], nx, nz, s], i * PS);
    if (!Number.isFinite(q[0] + q[1] + q[2] + nx + nz)) return null;
  }
  return { P, len: s };
}
/** Nearest place on a link: { s, lat, d (distance to the centre line), y }. */
export function project(L, x, z, out = {}) {
  const P = L.P;
  out.d = Infinity;
  for (let o = 0; o + PS < P.length; o += PS) {
    const dx = P[o + PS] - P[o],
      dz = P[o + PS + 2] - P[o + 2],
      l2 = dx * dx + dz * dz,
      u = clamp(((x - P[o]) * dx + (z - P[o + 2]) * dz) / l2, 0, 1),
      ex = x - P[o] - dx * u,
      ez = z - P[o + 2] - dz * u,
      d = hypot(ex, ez);
    if (d < out.d) {
      out.d = d;
      out.s = P[o + 5] + (P[o + PS + 5] - P[o + 5]) * u;
      out.lat = (ex * dz - ez * dx) / Math.sqrt(l2);
      out.y = P[o + 1] + (P[o + PS + 1] - P[o + 1]) * u;
    }
  }
  return out;
}
export function at(L, s, lat = 0) {
  const P = L.P,
    n = P.length / PS;
  let i = 1;
  while (i < n - 1 && P[i * PS + 5] < s) i++;
  const a = (i - 1) * PS,
    b = i * PS,
    u = (s - P[a + 5]) / (P[b + 5] - P[a + 5]),
    m = (k) => P[a + k] + (P[b + k] - P[a + k]) * u;
  return [m(0) + m(3) * lat, m(1), m(2) + m(4) * lat];
}

const WORLD = 6e4,
  ok3 = (p) => Array.isArray(p) && abs(p[0]) < WORLD && abs(p[1]) < WORLD && abs(p[2]) < WORLD,
  num = (v) => (v > 0 && v < 2000 ? v : 0),
  list = (a, f) => (Array.isArray(a) ? a.filter((o) => o && typeof o === 'object' && f(o)) : []);
const kept = new WeakMap();
/** Records of a tile that can be used; a broken one is left out and costs nobody else his way. */
function clean(t) {
  let c = kept.get(t);
  if (c) return c;
  const m = t.meta || {},
    fin = (o) => abs(o.x) < WORLD && abs(o.z) < WORLD;
  c = {
    edges: list(
      m.edges,
      (e) =>
        Number.isFinite(e.id) &&
        Array.isArray(e.p) &&
        e.p.length > 1 &&
        e.p.every(ok3) &&
        e.w > 0 &&
        e.w < 200 &&
        ROAD_LIST[e.cls],
    ).map((e) => ({ ...e, ta: num(e.ta), tb: num(e.tb), swL: num(e.swL), swR: num(e.swR), med: num(e.med) })),
    nodes: list(
      m.nodes,
      (n) =>
        fin(n) &&
        abs(n.y) < WORLD &&
        Number.isFinite(n.id) &&
        Array.isArray(n.arms) &&
        n.arms.every(
          (a) => a && abs(a.dx) <= 1.01 && abs(a.dz) <= 1.01 && a.w > 0 && a.w < 200 && a.t >= 0 && a.t < 2000,
        ),
    ),
    stations: list(m.stations, fin),
    ground: list(
      m.ground,
      (g) => fin(g) && Array.isArray(g.p) && g.p.length > 8 && g.p.length % 3 === 0 && g.p.every((v) => abs(v) < 2e5),
    ),
    rail: list(m.rail, (r) => Array.isArray(r.p) && r.p.length > 1 && r.p.every(ok3)),
    banks: list(m.banks, (b) => Array.isArray(b.p) && b.p.length > 1 && b.p.every((q) => q && fin(q))),
  };
  kept.set(t, c);
  return c;
}

export class NavBuilder {
  constructor() {
    this.next = 1;
    this.tiles = new Map();
  }
  link(o, line) {
    const q = points(line);
    if (!q || q.len < 0.3) return null;
    return {
      id: this.next++,
      br: [],
      dens: 0,
      zone: 0,
      node: -1,
      arm: -1,
      ia: 0,
      ib: 0,
      oa: 0,
      ob: 0,
      ...o,
      P: q.P,
      len: q.len,
    };
  }

  /** t: parseTile() result, near: parsed tiles around it (t included). Returns { links, joins }. */
  tile(key, t, near) {
    const out = [],
      joins = [],
      st = [],
      byId = new Map(),
      nodes = new Map(),
      ends = new Map(),
      x0 = t.ox,
      z0 = t.oz,
      mine = (x, z) => x >= x0 && x < x0 + TILE && z >= z0 && z < z0 + TILE;
    for (const n of near) {
      const c = clean(n);
      for (const e of c.edges) byId.set(e.id, e);
      for (const q of c.nodes) {
        nodes.set(q.id, q);
        if (q.scramble) st.push(q);
      }
      st.push(...c.stations);
    }
    const lu = t.A.lu,
      zone = (x, z) =>
        lu ? lu[clamp(floor((z - z0) / 20), 0, 24) * 25 + clamp(floor((x - x0) / 20), 0, 24)] : ZONES.MIXED;
    const dens = (x, z, zn) => {
      let k = 1;
      for (const s of st) {
        const d = hypot(s.x - x, s.z - z);
        if (d < 260) k = max(k, 1 + (s.scramble ? 2.4 : 1.3) * (1 - d / 260));
      }
      return (DENS[ZONE_LIST[zn]?.key] ?? 0.004) * k;
    };
    // --- sides of the streets
    const M = clean(t);
    for (const e of M.edges) {
      let rb = null;
      try {
        rb = edgeRibbon(e);
      } catch {
        /* odd edge */
      }
      if (!(rb?.p?.length > 1)) continue;
      const m = rb.p[rb.p.length >> 1],
        ch = STREETS[e.x?.kind],
        land = zone(m[0], m[2]),
        zn = ch?.zone ? ZONES[ch.zone] : land,
        D = max(dens(m[0], m[2], land), ch?.dens || 0) * (0.75 + 0.5 * hash01(e.id, 5));
      const foot = e.cls === R.PEDESTRIAN || e.cls === R.STAIR;
      for (const side of foot ? [1] : [1, -1]) {
        const b = band(e.cls, e.st, e.w, side > 0 ? e.swL || 0 : e.swR || 0);
        if (!b) continue;
        const d = foot ? 0 : (e.w / 2 + b.d) * side,
          half = foot
            ? min(
                max(min(0.4, e.w / 2 - 0.55), 0.15, e.w / 2 - (e.cls === R.STAIR ? 0.45 : (ch?.rim ?? 1.05))),
                ch?.half ?? 99,
              )
            : b.half,
          road = b.a,
          back = b.b,
          wide = foot ? clamp(half * 1.05, 0.5, 3.2) : b.kind === KIND.LANE ? 0.4 : clamp(half * 1.1 + 0.45, 0.7, 1.7);
        const L = this.link(
          {
            kind: b.kind,
            dens:
              D *
              wide *
              (e.cls <= R.BOULEVARD || e.cls === R.AVENUE ? 1.15 : 1) *
              (foot && e.cls === R.PEDESTRIAN ? 1.6 : 1),
            zone: zn,
            eve: ch?.eve || 0,
            roof: ch?.roof || 0,
            lo: -half,
            hi: half,
            elo: -half - (foot || side < 0 ? back : road),
            ehi: half + (foot || side > 0 ? back : road),
            edge: e.id,
            side,
            trim: e.ta || 0,
            ia: E(portOf(e.id, 0, side)),
            ib: E(portOf(e.id, 1, side)),
            oa: C(portOf(e.id, 0, side)),
            ob: C(portOf(e.id, 1, side)),
          },
          rb.p.map((_, i) => {
            const q = off3(rb.p, rb.n, i, d, b.y);
            return [q[0], q[1], q[2], rb.n[i][0] * rb.n[i][2], rb.n[i][1] * rb.n[i][2]];
          }),
        );
        if (!L) continue;
        if (foot) {
          L.ia2 = E(portOf(e.id, 0, -1));
          L.ib2 = E(portOf(e.id, 1, -1));
          L.oa2 = C(portOf(e.id, 0, -1));
          L.ob2 = C(portOf(e.id, 1, -1));
        }
        out.push(L);
      }
    }
    // --- junctions; nodes that are missing in the data are put together from the edge ends that meet there
    for (const e of byId.values())
      for (const end of [0, 1]) {
        const id = end ? e.b : e.a;
        if (id === undefined || nodes.has(id)) continue;
        const p = end ? e.p[e.p.length - 1] : e.p[0];
        if (!mine(p[0], p[2])) continue;
        let q = ends.get(id);
        if (!q) ends.set(id, (q = { id, x: p[0], y: p[1], z: p[2], k: 1, c: 0, arms: [] }));
        q.arms.push(armOf(e, end));
      }
    for (const n of [...M.nodes, ...ends.values()]) {
      const from = out.length;
      try {
        this.node(n, byId, out, joins, zone, dens);
      } catch {
        out.length = from;
      }
    }
    // --- parks and river banks
    const walls = [];
    for (const n of near) {
      const F = n.A.b_f32 || [];
      for (let o = 0; o < F.length; o += 9)
        walls.push({
          x: F[o],
          z: F[o + 2],
          c: Math.cos(F[o + 3]),
          s: Math.sin(F[o + 3]),
          hw: F[o + 4] / 2 + 0.6,
          hd: F[o + 5] / 2 + 0.6,
        });
    }
    try {
      this.park(t, near, walls, out, zone, dens);
    } catch {
      /* odd land use */
    }
    for (const g of M.ground)
      if (g.k === 7)
        try {
          this.garden(g, walls, out);
        } catch {
          /* odd outline */
        }
    // corners of the ground between the lots: the layer that draws it reports its triangles as walkable, but it is private land
    const land = new Set();
    for (const g of M.ground)
      for (let i = 0; i < g.p.length; i += 3)
        land.add(vkey(g.x + g.p[i] / 100, g.p[i + 2] / 100, g.z + g.p[i + 1] / 100));
    const T = { out: out.slice(), land, edges: M.edges };
    this.tiles.set(key, T);
    if (this.tiles.size > 60) this.tiles.delete(this.tiles.keys().next().value);
    return { links: out, joins };
  }

  node(n, byId, out, joins, zone, dens) {
    const A = (n.arms || []).filter((a) => a && Number.isFinite(a.dx + a.dz + a.w) && byId.has(a.e));
    if (A.length < 2 || A.length !== n.arms.length) return;
    const zn = zone(n.x, n.z),
      base = { zone: zn, dens: dens(n.x, n.z, zn) * 0.8, node: n.id },
      side = (a, out1) => {
        const e = byId.get(a.e),
          b = band(a.cls, e.st, a.w, (out1 > 0 ? a.swL : a.swR) || 0);
        return b && { ...b, port: portOf(a.e, a.end ? 1 : 0, a.end ? -out1 : out1) };
      };
    const L = junctionLayout(n, A),
      corner = [];
    if (A.length === 2 && !L.poly.length) {
      for (const s of [1, -1]) {
        const p = side(A[0], -s),
          q = side(A[1], s);
        if (p && q) joins.push([C(p.port), E(q.port)], [C(q.port), E(p.port)]);
      }
      return;
    }
    const put = (a, b, sa, sb, line) => {
      if (!sa || !sb) return null;
      const h = min(0.8, sa.half, sb.half),
        l = this.link(
          {
            ...base,
            kind: KIND.CORNER,
            lo: -h,
            hi: h,
            elo: -h - min(sa.a, sb.a, 0.5),
            ehi: h + min(sa.b, sb.b, 0.3),
            ia: C(sa.port),
            ib: C(sb.port),
            oa: E(sa.port),
            ob: E(sb.port),
          },
          line,
        );
      if (l) {
        l.dens *= sa.kind === KIND.LANE || sb.kind === KIND.LANE ? 0.4 : 1;
        corner.push({ l, a, b });
        out.push(l);
      }
      return l;
    };
    const yAt = (sa, sb) => {
      if (sa.y === sb.y) return () => n.y + sa.y;
      return (x, z) => n.y + (L.walks.some((w) => inPoly(w, x, z)) ? SW : LAYER.ROAD);
    };
    if (L.bend) {
      const { rows, a, b } = L.bend;
      for (const g of [1, -1]) {
        const sa = side(A[a.i], -g),
          sb = side(A[b.i], g);
        if (!sa || !sb) continue;
        const ya = n.y + sa.y,
          yb = n.y + sb.y,
          l = rows.map((p) => {
            const d = (a.hw + sa.d + (b.hw + sb.d - a.hw - sa.d) * p[4]) * g;
            return [p[0] + p[2] * d, p[4] < 0.5 ? ya : yb, p[1] + p[3] * d];
          });
        if (g > 0) put(a.i, b.i, sa, sb, l);
        else put(b.i, a.i, sb, sa, l.reverse());
      }
    } else
      for (const q of L.corners) {
        const { a, b } = q,
          sa = side(A[a.i], -1),
          sb = side(A[b.i], 1);
        if (!sa || !sb || q.kind === 'bad') continue;
        const y = yAt(sa, sb),
          on = (p, r, u) => {
            const dx = p[0] - n.x,
              dz = p[1] - n.z,
              s = dx * r.dx + dz * r.dz;
            return s > r.t - 0.05 && abs(dz * r.dx - dx * r.dz - u) < 0.4;
          };
        const raw = [
            onArm(L.O, a, a.t, a.hw + sa.d),
            ...q.path(sa.d, sb.d).filter((p) => !on(p, a, a.hw + sa.d) && !on(p, b, -b.hw - sb.d)),
            onArm(L.O, b, b.t, -b.hw - sb.d),
          ],
          line = [];
        for (let i = 0; i < raw.length; i++) {
          const p = raw[i],
            o = raw[i - 1];
          if (o && sa.y !== sb.y) {
            const m = ceil(hypot(p[0] - o[0], p[1] - o[1]) / 0.2);
            for (let k = 1; k < m; k++) {
              const x = o[0] + ((p[0] - o[0]) * k) / m,
                z = o[1] + ((p[1] - o[1]) * k) / m;
              line.push([x, y(x, z), z]);
            }
          }
          line.push([p[0], y(p[0], p[1]), p[1]]);
        }
        put(a.i, b.i, sa, sb, line);
      }
    // --- crossings run from the corner right of an arm to the corner left of it
    const plan = (n.c ?? n.ctrl) === NODE_CTRL.SIGNAL ? signalPlan(n) : null,
      right = (i) => corner.find((c) => c.a === i),
      left = (i) => corner.find((c) => c.b === i),
      q = {};
    const tie = (l, end, c, x, z) => {
      project(c.l, x, z, q);
      if (q.d > 1.2) return false;
      const s = clamp(q.s, 0.05, c.l.len - 0.05);
      c.l.br.push([s, l.id, end ? l.len : 0]);
      l[end ? 'tb' : 'ta'] = [c.l.id, s];
      return true;
    };
    const cross = (a, sm, half, sig) => {
      const c0 = right(a.i),
        c1 = left(a.i),
        sa = side(A[a.i], -1),
        sb = side(A[a.i], 1);
      if (!c0 || !c1 || !sa || !sb) return;
      const u0 = a.hw + sa.d,
        u1 = -a.hw - sb.d,
        up = n.y + SW,
        dn = n.y + LAYER.ROAD,
        pt = (u, y) => {
          const p = onArm(L.O, a, sm, u);
          return [p[0], y, p[1]];
        },
        line = [];
      if (sa.d > 0) line.push(pt(u0, up), pt(a.hw + 0.03, up), pt(a.hw - 0.03, dn));
      else line.push(pt(u0, dn));
      if (sb.d > 0) line.push(pt(-a.hw + 0.03, dn), pt(-a.hw - 0.03, up), pt(u1, up));
      else line.push(pt(u1, dn));
      const cars = ROAD_LIST[a.cls].lw > 0,
        l = this.link(
          {
            ...base,
            scr: n.scramble ? 1 : 0,
            dens: 0,
            kind: KIND.CROSS,
            lo: -half,
            hi: half,
            elo: -half - 0.15,
            ehi: half + 0.15,
            arm: a.i,
            k0: max(0, sa.d),
            k1: 0,
            sig: sig ? { plan, arm: a.i } : null,
            yield: !sig && cars ? 1 : 0,
            back0: max(0, sa.half + sa.b),
            back1: max(0, sb.half + sb.b),
          },
          line,
        );
      if (!l) return;
      l.k1 = l.len - max(0, sb.d);
      const A0 = onArm(L.O, a, sm, u0),
        A1 = onArm(L.O, a, sm, u1),
        n0 = c0.l.br.length;
      if (!tie(l, 0, c0, ...A0)) return;
      if (!tie(l, 1, c1, ...A1)) {
        c0.l.br.length = n0;
        return;
      }
      out.push(l);
    };
    if (!L.bend)
      for (const a of L.arms) {
        const c = L.cross.find((k) => k.arm === a.i);
        if (c) cross(a, (c.s0 + c.s1) / 2, max(0.3, c.wid / 2 - 0.35), !!plan);
        else if (
          A.length > 2 &&
          !plan &&
          (a.cls === R.LANE || a.cls === R.ALLEY || a.cls === R.SERVICE || a.cls === R.PEDESTRIAN || a.cls === R.STAIR)
        )
          cross(a, min(a.t - 0.05, max(a.soft + 0.5, a.g + 0.3)), 0.35, false); // small streets without markings are crossed at their mouth
      }
    for (const c of L.cross) if (c.arm < 0) this.free(n, c, corner, out, base, null, 1);
    if (plan?.phases.some((_, k) => !plan.arm.includes(k)))
      for (const d of L.diagonals)
        this.free(n, { ...d, len: d.len + 2.4 }, corner, out, base, { plan, arm: -1, n: A.length }, 0);
  }
  /** Crossing that is not tied to an arm: middle of a junction, or a diagonal of a scramble crossing. */
  free(n, c, corner, out, base, sig, yields) {
    const q = {},
      pt = (k) => [c.x + (c.ux * c.len * k) / 2, c.z + (c.uz * c.len * k) / 2],
      ends = [-1, 1].map((k) => {
        const p = pt(k);
        let b = null;
        for (const o of corner) {
          project(o.l, p[0], p[1], q);
          if (q.d < 3.5 && (!b || q.d < b.d)) b = { l: o.l, d: q.d, s: q.s, p: at(o.l, q.s) };
        }
        return b;
      });
    if (!ends[0] || !ends[1] || ends[0].l === ends[1].l) return;
    const [a, b] = ends,
      dx = b.p[0] - a.p[0],
      dz = b.p[2] - a.p[2],
      len = hypot(dx, dz),
      k = 1.0,
      up = a.p[1],
      dn = n.y + LAYER.ROAD,
      P = (s, y) => [a.p[0] + (dx * s) / len, y, a.p[2] + (dz * s) / len];
    if (len < 4) return;
    const h = max(0.4, c.wid / 2 - 0.4);
    const l = this.link(
      {
        ...base,
        scr: n.scramble ? 1 : 0,
        dens: 0,
        kind: KIND.CROSS,
        lo: -h,
        hi: h,
        elo: -h - 0.2,
        ehi: h + 0.2,
        arm: -1,
        k0: k,
        k1: len - k,
        sig,
        yield: yields,
        back0: n.scramble ? 1.5 : 0.6,
        back1: n.scramble ? 1.5 : 0.6,
      },
      [P(0, up), P(k, up), P(k + 0.06, dn), P(len - k - 0.06, dn), P(len - k, b.p[1]), P(len, b.p[1])],
    );
    if (!l) return;
    a.l.br.push([a.s, l.id, 0]);
    b.l.br.push([b.s, l.id, l.len]);
    l.ta = [a.l.id, a.s];
    l.tb = [b.l.id, b.s];
    out.push(l);
  }

  /** Loose net of strolling lines over open ground of parks. */
  park(t, near, walls, out, zone, dens) {
    const S = 25,
      N = TILE / S,
      lu = t.A.lu;
    if (!lu || !t.h) return;
    const isP = (z) => z === ZONES.PARK || z === ZONES.RIVERSIDE;
    if (!lu.some?.((z) => isP(z))) return;
    const ok = [],
      roads = [];
    for (const n of near) {
      const c = clean(n);
      for (const e of c.edges)
        if (e.st !== 'T')
          for (let i = 1; i < e.p.length; i++)
            roads.push([e.p[i - 1], e.p[i], e.w / 2 + max(e.swL || 0, e.swR || 0) + 0.6, e.id]);
      for (const r of c.rail) for (let i = 1; i < r.p.length; i++) roads.push([r.p[i - 1], r.p[i], 8]);
      for (const b of c.banks)
        for (let i = 1; i < b.p.length; i++)
          roads.push([[b.p[i - 1].x, 0, b.p[i - 1].z], [b.p[i].x, 0, b.p[i].z], (num(b.p[i].w) || 10) / 2 + 4]);
    }
    const R0 = roads.filter(
      ([a, b, w]) =>
        max(a[0], b[0]) + w > t.ox &&
        min(a[0], b[0]) - w < t.ox + TILE &&
        max(a[2], b[2]) + w > t.oz &&
        min(a[2], b[2]) - w < t.oz + TILE,
    );
    const W0 = walls.filter(
      (b) => b.x > t.ox - 60 && b.x < t.ox + TILE + 60 && b.z > t.oz - 60 && b.z < t.oz + TILE + 60,
    );
    const good = (x, z, own) => {
      if (
        x < t.ox + 1 ||
        z < t.oz + 1 ||
        x > t.ox + TILE - 1 ||
        z > t.oz + TILE - 1 ||
        !isP(zone(x, z)) ||
        t.h.at(x, z) < 0.6 ||
        t.h.slope(x, z, 3) > 0.2
      )
        return false;
      for (const [a, b, w, id] of R0) if (id !== own && segDist(x, z, a, b) < w) return false;
      return !built(W0, x, z);
    };
    for (let j = 0; j < N; j++)
      for (let i = 0; i < N; i++) {
        const x = t.ox + (i + 0.2 + 0.6 * hash01(t.meta.tx, t.meta.tz, i, j, 1)) * S,
          z = t.oz + (j + 0.2 + 0.6 * hash01(t.meta.tx, t.meta.tz, i, j, 2)) * S;
        ok.push(good(x, z) ? { x, z, l: [] } : null);
      }
    const joint = (a, b) => {
      const l = hypot(b.x - a.x, b.z - a.z),
        m = max(2, ceil(l / 2)),
        line = [];
      for (let k = 0; k <= m; k++) {
        const x = a.x + ((b.x - a.x) * k) / m,
          z = a.z + ((b.z - a.z) * k) / m;
        if (!good(x, z)) return;
        line.push([x, t.h.at(x, z), z]);
      }
      const zn = zone(a.x, a.z),
        L = this.link(
          { kind: KIND.PARK, zone: zn, dens: dens(a.x, a.z, zn) * 0.6, lo: -0.9, hi: 0.9, elo: -1.6, ehi: 1.6 },
          line,
        );
      if (!L) return;
      a.l.push([L, 0]);
      b.l.push([L, 1]);
      out.push(L);
    };
    for (let j = 0; j < N; j++)
      for (let i = 0; i < N; i++) {
        const a = ok[j * N + i];
        if (!a) continue;
        if (i + 1 < N && ok[j * N + i + 1]) joint(a, ok[j * N + i + 1]);
        if (j + 1 < N && ok[(j + 1) * N + i]) joint(a, ok[(j + 1) * N + i]);
        if (hash01(i, j, 9) < 0.4 && i + 1 < N && j + 1 < N && ok[(j + 1) * N + i + 1])
          joint(a, ok[(j + 1) * N + i + 1]);
      }
    this.gates(ok.filter(Boolean), out, 34, 30, good, (x, z) => t.h.at(x, z), { zone: ZONES.PARK, dens: 0.02 });
    this.knot(ok);
  }

  /** Links that end in the same point of a net lead into each other. */
  knot(N) {
    for (const a of N)
      if (a && a.l.length > 1)
        for (const [L, end] of a.l)
          L[end ? 'mb' : 'ma'] = a.l.filter((q) => q[0] !== L).map(([q, e]) => [q.id, e ? q.len : 0]);
  }
  /** Ways from the sidewalks into a net of points { x, z, l }: at most `far` long and at least `apart` metres from each other. */
  gates(N, out, far, apart, good, y, o) {
    const S = out.filter((L) => L.kind <= KIND.PED),
      cand = [],
      used = [],
      q = {};
    for (const a of N) {
      let b = null;
      for (const L of S) {
        const v = bb(L);
        if (a.x < v[0] - far || a.x > v[2] + far || a.z < v[1] - far || a.z > v[3] + far) continue;
        project(L, a.x, a.z, q);
        const lat = clamp(q.lat, L.lo, L.hi),
          d = abs(q.lat - lat);
        if (q.s < 1 || q.s > L.len - 1 || q.d > abs(q.lat) + 0.1 || d < 0.6 || d > far || (b && d > b.d)) continue;
        b = { a, L, s: q.s, lat, d, rim: (q.lat > 0 ? L.ehi - lat : lat - L.elo) + 0.4 };
      }
      if (b) cand.push(b);
    }
    cand.sort((a, b) => a.d - b.d);
    for (const { a, L, s, lat, d, rim } of cand) {
      const p = at(L, s, lat);
      if (used.some((u) => hypot(u[0] - p[0], u[2] - p[2]) < apart)) continue;
      const m = max(1, ceil((d - rim) / 1.5)),
        line = [p];
      let ok = d > rim;
      if (ok) line.push([p[0] + ((a.x - p[0]) * (rim - 0.35)) / d, p[1], p[2] + ((a.z - p[2]) * (rim - 0.35)) / d]);
      for (let k = 0; k <= m && ok; k++) {
        const u = (rim + ((d - rim) * k) / m) / d,
          x = p[0] + (a.x - p[0]) * u,
          z = p[2] + (a.z - p[2]) * u,
          h = y(x, z);
        ok = Number.isFinite(h) && good(x, z, L.edge) && abs(h - line[line.length - 1][1]) < 0.55;
        line.push([x, h, z]);
      }
      const G = ok && this.link({ kind: KIND.PARK, lo: -0.45, hi: 0.45, elo: -0.9, ehi: 0.9, ...o }, line);
      if (!G) continue;
      used.push(p);
      a.l.push([G, 1]);
      G.ma = [[L.id, s]];
      L.br.push([s, G.id, 0]);
      out.push(G);
    }
  }
  /** Neighbourhood park inside a block (ground of kind 7): a small net of paths with gates to the sidewalks around it. */
  garden(g, walls, out) {
    const G = openGround(g),
      P = G.P,
      n = P.length;
    let x0 = Infinity,
      z0 = Infinity,
      x1 = -Infinity,
      z1 = -Infinity;
    for (const p of P) {
      x0 = min(x0, p[0]);
      z0 = min(z0, p[1]);
      x1 = max(x1, p[0]);
      z1 = max(z1, p[1]);
    }
    if (!(x1 - x0 > 7 && z1 - z0 > 7 && x1 - x0 < TILE)) return;
    const W = walls.filter((b) => b.x > x0 - 50 && b.x < x1 + 50 && b.z > z0 - 50 && b.z < z1 + 50),
      rim = (x, z) => {
        let d = Infinity;
        for (let i = 0; i < n; i++) {
          const a = P[i],
            b = P[(i + 1) % n];
          d = min(d, segDist(x, z, [a[0], 0, a[1]], [b[0], 0, b[1]]));
        }
        return d;
      };
    const inside = (x, z) => inPoly(P, x, z) && !built(W, x, z),
      S = 8.5,
      nx = ceil((x1 - x0) / S),
      nz = ceil((z1 - z0) / S),
      N = [],
      cell = (i, j) => (i < nx && j < nz ? N[j * nx + i] : null);
    for (let j = 0; j < nz; j++)
      for (let i = 0; i < nx; i++) {
        const x = x0 + (i + 0.3 + 0.4 * hash01(g.x, g.z, i, j, 1)) * S,
          z = z0 + (j + 0.3 + 0.4 * hash01(g.x, g.z, i, j, 2)) * S;
        N.push(inside(x, z) && rim(x, z) > 1.7 ? { x, z, l: [] } : null);
      }
    const joint = (a, b) => {
      if (!a || !b) return;
      const m = ceil(hypot(b.x - a.x, b.z - a.z) / 1.5),
        line = [];
      for (let k = 0; k <= m; k++) {
        const x = a.x + ((b.x - a.x) * k) / m,
          z = a.z + ((b.z - a.z) * k) / m,
          y = groundAt(G, x, z);
        if (!Number.isFinite(y) || !inside(x, z) || rim(x, z) < 1.4) return;
        line.push([x, y, z]);
      }
      const L = this.link(
        { kind: KIND.PARK, zone: ZONES.PARK, dens: 0.05, lo: -0.7, hi: 0.7, elo: -1.2, ehi: 1.2 },
        line,
      );
      if (L) {
        a.l.push([L, 0]);
        b.l.push([L, 1]);
        out.push(L);
      }
    };
    for (let j = 0; j < nz; j++)
      for (let i = 0; i < nx; i++) {
        const a = cell(i, j);
        joint(a, cell(i + 1, j));
        joint(a, cell(i, j + 1));
        if (hash01(i, j, g.x) < 0.3) joint(a, cell(i + 1, j + 1));
      }
    this.gates(
      N.filter((a) => a?.l.length),
      out,
      13,
      14,
      (x, z) => inside(x, z),
      (x, z) => groundAt(G, x, z),
      { zone: ZONES.PARK, dens: 0.02 },
    );
    this.knot(N);
  }

  /** Streamed cell of a tile: walks (arrays of polygons), box (Float32Array x, z, yaw, w, d, y0, y1 per solid thing), seats (x, y, z, yaw), stops. Returns new links, obstacles, seats, queues, extra branches. */
  cell(key, c) {
    const T = this.tiles.get(key);
    if (!T) return null;
    this.zoneNow = c.zone ?? 0;
    const res = { links: [], obs: [], seats: [], queues: [], br: [] },
      q = {};
    for (const p of c.walks || []) {
      if (p?.quiet) continue;
      if (p?.length === 3 && p.every((v) => ok3(v) && T.land.has(vkey(v[0], v[1], v[2])))) continue;
      const L = this.deck(p, T.edges);
      if (L) res.links.push(L);
    }
    // decks that touch end to end, or that end on a sidewalk
    const mine = new Set(res.links),
      D = res.links.slice();
    T.decks ||= [];
    for (const dz of [-96, 0, 96]) for (const dx of [-1, 0, 1]) D.push(...(this.tiles.get(key + dx + dz)?.decks || []));
    T.decks.push(...res.links);
    for (const L of res.links)
      for (const end of [0, 1]) {
        const p = at(L, end ? L.len : 0),
          m = [];
        for (const o of D) {
          if (o === L) continue;
          project(o, p[0], p[2], q);
          if (q.d < 0.9 && abs(q.y - p[1]) < 0.45) {
            m.push([o.id, q.s]);
            if (!mine.has(o)) res.br.push([o.id, q.s, L.id, end ? L.len : 0]);
          }
        }
        L[end ? 'mb' : 'ma'] = m;
      }
    const ground = T.out.slice();
    for (const dz of [-96, 0, 96])
      for (const dx of [-1, 0, 1]) if (dx || dz) ground.push(...(this.tiles.get(key + dx + dz)?.out || [])); // a stair can end on the sidewalk of the next tile
    const near = (x, z, r) => {
      let b = null;
      for (const L of ground) {
        if (
          L.kind === KIND.CROSS ||
          !(L.kind <= KIND.CORNER || L.kind === KIND.PARK) ||
          x < bb(L)[0] - r ||
          x > L.bb[2] + r ||
          z < L.bb[1] - r ||
          z > L.bb[3] + r
        )
          continue;
        project(L, x, z, q);
        const d = max(0, q.d - L.hi);
        if (d < r && (!b || d < b.d)) b = { L, d, s: q.s, lat: q.lat, y: q.y };
      }
      return b;
    };
    for (const L of res.links)
      for (const end of [0, 1]) {
        if ((end ? L.mb : L.ma).length) continue;
        const p = at(L, end ? L.len : 0),
          b = near(p[0], p[2], 1.8);
        if (b && abs(b.y - p[1]) < 0.5) {
          res.br.push([b.L.id, b.s, L.id, end ? L.len : 0]);
          L[end ? 'mb' : 'ma'].push([b.L.id, b.s]);
        }
      }
    const all = [...T.out, ...res.links],
      B = c.box || [];
    for (const L of all) bb(L);
    for (let o = 0; o < B.length; o += 7) {
      const x = B[o],
        z = B[o + 1],
        C1 = Math.cos(B[o + 2]),
        S1 = Math.sin(B[o + 2]),
        w = B[o + 3] / 2,
        d = B[o + 4] / 2,
        r = hypot(w, d),
        y0 = B[o + 5],
        y1 = B[o + 6];
      for (const L of all) {
        if (L.kind === KIND.CROSS || x + r < L.bb[0] || x - r > L.bb[2] || z + r < L.bb[1] || z - r > L.bb[3]) continue;
        project(L, x, z, q);
        if (q.d > r + 4 || q.y < y0 - 0.4 || q.y > y1 - 0.12) continue;
        let s0 = Infinity,
          s1 = -Infinity,
          l0 = Infinity,
          l1 = -Infinity;
        const cs = q.s,
          k = segDir(L, cs),
          p0 = at(L, clamp(cs, 0, L.len));
        for (const [a, b] of [
          [1, 1],
          [1, -1],
          [-1, 1],
          [-1, -1],
        ]) {
          const px = x + a * w * C1 + b * d * S1 - p0[0],
            pz = z - a * w * S1 + b * d * C1 - p0[2],
            u = px * k[0] + pz * k[1],
            v = px * k[1] - pz * k[0];
          s0 = min(s0, cs + u);
          s1 = max(s1, cs + u);
          l0 = min(l0, v);
          l1 = max(l1, v);
        }
        if (s1 < 0 || s0 > L.len || l1 < L.elo || l0 > L.ehi) continue;
        res.obs.push(L.id, s0, s1, l0, l1);
      }
    }
    for (let o = 0; o + 3 < (c.seats || []).length; o += 4) {
      const [x, y, z, yaw] = c.seats.subarray(o, o + 4),
        b = near(x + Math.sin(yaw) * 0.7, z + Math.cos(yaw) * 0.7, 2.2);
      if (b && abs(b.y - y) < 0.7) res.seats.push([x, y, z, yaw, b.L.id, b.s, clamp(b.lat, b.L.lo, b.L.hi)]);
    }
    for (const s of c.stops || []) {
      const L = T.out.find((l) => l.edge === s.edge && l.side === s.side && l.kind === KIND.WALK);
      if (!L) continue;
      project(L, s.x, s.z, q);
      const dir = s.side > 0 ? 1 : -1,
        kerb = s.side > 0 ? L.lo : L.hi,
        spots = [];
      for (let u = s.big ? 3 : 0.8; u < 11 && spots.length < 8; u += 0.78) {
        const sp = q.s - dir * u;
        if (sp < 0.5 || sp > L.len - 0.5) break;
        let hit = false;
        for (let o = 0; o < res.obs.length; o += 5)
          if (
            res.obs[o] === L.id &&
            sp > res.obs[o + 1] - 0.35 &&
            sp < res.obs[o + 2] + 0.35 &&
            kerb > res.obs[o + 3] - 0.3 &&
            kerb < res.obs[o + 4] + 0.3
          )
            hit = true;
        if (!hit) spots.push(sp);
      }
      if (spots.length > 1) res.queues.push({ link: L.id, dir, lat: kerb, spots });
    }
    return res;
  }
  /** One convex walk polygon to a link along its slope or its longer side. Road decks are left out: the edges take care of them. */
  deck(p, edges) {
    if (!(p?.length > 2) || !p.every(ok3)) return null;
    const n = p.length,
      cx = p.reduce((s, v) => s + v[0], 0) / n,
      cy = p.reduce((s, v) => s + v[1], 0) / n,
      cz = p.reduce((s, v) => s + v[2], 0) / n;
    for (const e of edges) {
      if (e.st === 'T') continue;
      for (let i = 1; i < e.p.length; i++) {
        const a = e.p[i - 1],
          b = e.p[i];
        if (abs((a[1] + b[1]) / 2 - cy) < 2 && segDist(cx, cz, a, b) < e.w / 2 + 0.3) return null;
      }
    }
    let A, B, hw;
    const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2],
      len = (a, b) => hypot(a[0] - b[0], a[2] - b[2]);
    if (n === 4) {
      const a0 = mid(p[0], p[1]),
        a1 = mid(p[2], p[3]),
        b0 = mid(p[1], p[2]),
        b1 = mid(p[3], p[0]),
        da = abs(a0[1] - a1[1]),
        db = abs(b0[1] - b1[1]),
        first = max(da, db) > 0.25 ? da > db : len(a0, a1) >= len(b0, b1);
      if (first) {
        A = a0;
        B = a1;
        hw = min(len(p[0], p[1]), len(p[2], p[3])) / 2;
      } else {
        A = b0;
        B = b1;
        hw = min(len(p[1], p[2]), len(p[3], p[0])) / 2;
      }
    } else {
      let best = 0,
        ux = 1,
        uz = 0;
      for (let i = 0; i < n; i++) {
        const q = p[(i + 1) % n],
          l = len(p[i], q);
        if (l > best) {
          best = l;
          ux = (q[0] - p[i][0]) / l;
          uz = (q[2] - p[i][2]) / l;
        }
      }
      let s0 = -Infinity,
        s1 = Infinity,
        w = Infinity;
      const sg =
        p.reduce((s, v, i) => {
          const q = p[(i + 1) % n];
          return s + v[0] * q[2] - q[0] * v[2];
        }, 0) > 0
          ? 1
          : -1;
      for (let i = 0; i < n; i++) {
        const q = p[(i + 1) % n],
          l = len(p[i], q);
        if (l < 1e-6) continue;
        const nx = (-(q[2] - p[i][2]) / l) * sg,
          nz = ((q[0] - p[i][0]) / l) * sg,
          h = (cx - p[i][0]) * nx + (cz - p[i][2]) * nz,
          k = ux * nx + uz * nz;
        if (k > 0.2) s0 = max(s0, -h / k);
        else if (k < -0.2) s1 = min(s1, -h / k);
        else w = min(w, h);
      }
      if (!(s1 > s0) || !Number.isFinite(s1 - s0)) return null;
      A = [cx + ux * s0 * 0.96, cy, cz + uz * s0 * 0.96];
      B = [cx + ux * s1 * 0.96, cy, cz + uz * s1 * 0.96];
      hw = Number.isFinite(w) ? w * 0.8 : (s1 - s0) * 0.2;
    }
    if (hw < 0.4 || len(A, B) < 0.5) return null;
    const m = hw > 1.6 ? 0.95 : hw > 0.8 ? 0.4 : 0.3,
      h = max(0.05, hw - m),
      z = this.zoneNow;
    return this.link(
      {
        kind: KIND.DECK,
        zone: z,
        dens: abs(A[1] - B[1]) > 0.4 ? 0.05 : clamp(0.045 * hw, 0.03, 0.22),
        lo: -h,
        hi: h,
        elo: -h - m + 0.28,
        ehi: h + m - 0.28,
      },
      [A, B],
    );
  }
}
/** Is the point on a lot with a building? */
const built = (W, x, z) => {
  for (const b of W) {
    const dx = x - b.x,
      dz = z - b.z;
    if (abs(dx * b.c - dz * b.s) < b.hw && abs(dx * b.s + dz * b.c) < b.hd) return true;
  }
  return false;
};
const bb = (L) => {
  if (L.bb) return L.bb;
  const P = L.P,
    b = [Infinity, Infinity, -Infinity, -Infinity];
  for (let o = 0; o < P.length; o += PS) {
    b[0] = min(b[0], P[o]);
    b[1] = min(b[1], P[o + 2]);
    b[2] = max(b[2], P[o]);
    b[3] = max(b[3], P[o + 2]);
  }
  b[0] -= 3;
  b[1] -= 3;
  b[2] += 3;
  b[3] += 3;
  return (L.bb = b);
};
function segDir(L, s) {
  const P = L.P,
    n = P.length / PS;
  let i = 1;
  while (i < n - 1 && P[i * PS + 5] < s) i++;
  const a = (i - 1) * PS,
    b = i * PS,
    l = P[b + 5] - P[a + 5];
  return [(P[b] - P[a]) / l, (P[b + 2] - P[a + 2]) / l];
}
function segDist(x, z, a, b) {
  const dx = b[0] - a[0],
    dz = b[2] - a[2],
    l = dx * dx + dz * dz || 1e-9,
    u = clamp(((x - a[0]) * dx + (z - a[2]) * dz) / l, 0, 1);
  return hypot(x - a[0] - dx * u, z - a[2] - dz * u);
}
function armOf(e, end) {
  const p = end ? e.p.slice().reverse() : e.p,
    t = (end ? e.tb : e.ta) || 0;
  let q = p[p.length - 1],
    s = 0;
  for (let i = 1; i < p.length; i++) {
    s += hypot(p[i][0] - p[i - 1][0], p[i][2] - p[i - 1][2]);
    if (s >= max(1, t * 0.98)) {
      q = p[i];
      break;
    }
  }
  const dx = q[0] - p[0][0],
    dz = q[2] - p[0][2],
    l = hypot(dx, dz) || 1;
  return {
    e: e.id,
    end,
    dx: dx / l,
    dz: dz / l,
    w: e.w,
    swL: (end ? e.swR : e.swL) || 0,
    swR: (end ? e.swL : e.swR) || 0,
    t,
    cls: e.cls,
    li: end ? e.lf : e.lb,
    lo: end ? e.lb : e.lf,
    med: e.med || 0,
    st: e.st,
  };
}
