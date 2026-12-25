// One-way streets, joints of carriageways, names and route numbers of roads, and the density of the street network by pattern.
// Works from net.skt, blocks.skt, superblocks.json; reference numbers from docs/reference/roads.json. About 15 s.
import { ROADS as R, ROAD_LIST } from '../../core/constants.js';
import { SpatialGrid, segInt } from '../../core/geo.js';
import {
  cars,
  readNet,
  readPack,
  arcsOf,
  strong,
  patterns,
  away,
  turnOf,
  atBorder,
  len2,
  median,
  r1,
  Faults,
} from '../lib/roadnet.mjs';
import { largest, flood } from './connect.mjs';
export const title = 'one-way streets, names and street density';
const isMain = (e) => e.cls >= R.TRUNK && !e.dist && !e.x?.foot,
  one = (e) => e.lf > 0 !== e.lb > 0,
  mid = (e) => {
    const k = e.pts.length >> 1,
      a = e.pts[k - 1],
      b = e.pts[k];
    return [(a[0] + b[0]) / 2, 0, (a[2] + b[2]) / 2];
  };
/** Patterns whose module lays neighbouring one-way streets in turn (dir = -dir from row to row): there most neighbours have to run against each other. Everywhere else the share is only told. */
const GAP = 1700; // metres: a road whose next piece is further away than the most distant neighbours among its junctions (expressway_ramp_spacing_inner_m.max is the longest distance between two access points in town) reads as another road. There is no reference figure for this
const TURNS = new Set(['grid_shitamachi', 'temple_town']),
  TURN_MIN = 0.55; // half would be chance
/** Which figure of docs/reference/roads.json a pattern is measured against. The figures count public roads (roads.md: "private lanes are not counted"), so the length that counts here is that of
 *  streets for cars from 4 m on, the least width of a public road (Building Standards Act, art. 42; fire_access_width_m), over the net land: blocks plus road surface. verify/street-stats.mjs
 *  compares alleys, footpaths and stairs with the same figures and so finds the old quarters 10 to 15 % too dense: there its range is wrong, not the city. Ranges of quarters without a figure of
 *  their own come from the nearest one: rows of slabs, campus and resorts have large blocks and need no more than the centre and no less than half of the industry's lower end. */
const DENSITY = {
  low: 'road_density_low_rise_quarter_km_per_km2',
  centre: 'road_density_centre_km_per_km2',
  industry: 'road_density_industry_port_km_per_km2',
};
const KIND = {
  grid_shitamachi: 'low',
  organic_tokyo: 'low',
  temple_town: 'low',
  suburb_loop: 'low',
  hillside_contour: 'low',
  radial_garden: 'low',
  london_crescent: 'low',
  slum_maze: 'low',
  grid_cbd: 'centre',
  grid_commercial: 'low',
  vertical_ladder: 'centre',
  waterfront_canal: 'centre',
  industrial_super: 'industry',
  port_yard: 'industry',
  danchi_estate: 'open',
  campus: 'open',
  resort_loop: 'open',
  farm_rural: 'farm',
};

/** One-way streets: ways in and out, joints, neighbours. */
export function streets(g, P, F, M) {
  const E = g.edges,
    N = g.nodes,
    A = arcsOf(g),
    { comp, nc } = strong(A),
    { big } = largest(A, comp, nc),
    main = new Uint8Array(A.n);
  for (let i = 0; i < A.n; i++) if (A.use[i] && comp[i] === big) main[i] = 1;
  const f = flood(A, main),
    b = flood(A, main, true),
    nm = (e) => (e.name >= 0 ? g.names[e.name] : '');
  let km = 0,
    oneKm = 0,
    n1 = 0;
  const trap = { noWayOut: [0, 0], noWayIn: [0, 0] };
  for (const e of E) {
    if (!cars(e) || e.cls <= R.RAMP) continue;
    const l = len2(e.pts) / 1000;
    km += l;
    if (!one(e)) continue;
    oneKm += l;
    n1++;
    const i = e.id * 2 + (e.lf > 0 ? 0 : 1);
    if (main[i] || P.open(P.of(e))) continue;
    const k = f[i] && !b[i] ? 'noWayOut' : b[i] && !f[i] ? 'noWayIn' : null;
    if (!k) continue;
    trap[k][0]++;
    trap[k][1] += l;
    F.add(
      k === 'noWayOut' ? 'one-way street that leads into a trap' : 'one-way street that nobody can enter',
      ...at(mid(e)),
      r1(l * 1000, 0),
      0,
      5 + l * 10,
      `m, ${ROAD_LIST[e.cls].key}`,
    );
  }
  function at(p) {
    return [p[0], p[2]];
  }
  // nodes where all directions meet or part, and joints without a junction
  let sinks = 0,
    springs = 0,
    flips = 0,
    lanes = 0,
    facing = 0;
  for (const v of N) {
    const I = A.inn[v.id],
      O = A.out[v.id];
    if (!I.length && !O.length) continue;
    const arms = [...new Set([...I, ...O].map((i) => i >> 1))].map((i) => E[i]);
    if (atBorder(v) || P.open(P.at(v.x, v.z, arms[0].dist))) continue;
    if (!O.length) {
      sinks++;
      F.add('all one-way streets lead to this place, none away', v.x, v.z, I.length, 'a way out', 8 + I.length);
      continue;
    }
    if (!I.length) {
      springs++;
      F.add('all one-way streets lead away from this place, none here', v.x, v.z, O.length, 'a way in', 7 + O.length);
      continue;
    }
    if (arms.length !== 2) {
      if (arms.length > 2 && I.length < arms.length) {
        const inOnly = arms.filter((e) => one(e) && I.includes(e.id * 2 + (e.lf > 0 ? 0 : 1)));
        for (let i = 0; i < inOnly.length; i++)
          for (let j = 0; j < i; j++)
            if (Math.abs(turnOf(away(inOnly[i], inOnly[i].a === v.id), away(inOnly[j], inOnly[j].a === v.id))) < 20)
              facing++;
      }
      continue;
    }
    const [p, q] = arms;
    if (p.cls <= R.RAMP || q.cls <= R.RAMP || p.x?.foot || q.x?.foot) continue;
    const inn = (e) => (e.a === v.id ? e.lb : e.lf),
      out = (e) => (e.a === v.id ? e.lf : e.lb);
    if (one(p) !== one(q)) {
      flips++;
      F.add(
        'street for both directions becomes one-way without a junction',
        v.x,
        v.z,
        `${inn(p)}/${out(p)} to ${out(q)}/${inn(q)}`,
        'equal',
        3,
      );
    } else if (isMain(p) && isMain(q) && (inn(p) !== out(q) || out(p) !== inn(q))) {
      lanes++;
      if (Math.abs(inn(p) - out(q)) > 1 || Math.abs(out(p) - inn(q)) > 1)
        F.add(
          'more than one lane begins or ends at once on a main road',
          v.x,
          v.z,
          `${inn(p)}/${out(p)} to ${out(q)}/${inn(q)}`,
          'one lane',
          4,
          nm(p),
        );
    }
  }
  // one-way main roads need their other half beside them
  let lone = 0;
  for (const e of E)
    if (isMain(e) && one(e)) {
      const t = E[e.twin];
      if (!t || !one(t)) {
        lone++;
        F.add(
          'one-way main road without the opposite carriageway',
          ...at(mid(e)),
          `${e.lf}/${e.lb}`,
          'a pair',
          30,
          nm(e),
        );
      }
    }
  M.oneWay = {
    km: r1(oneKm, 0),
    shareOfLength: r1((100 * oneKm) / km),
    streets: n1,
    trapsNoWayOut: trap.noWayOut[0],
    trapsNoWayIn: trap.noWayIn[0],
    trapKm: r1(trap.noWayOut[1] + trap.noWayIn[1], 2),
    sinks,
    springs,
    changesWithoutJunction: flips,
    facingAtJunctions: facing,
    laneChangesOnMainRoads: lanes,
    loneCarriageways: lone,
  };
  // neighbours: the next parallel street on both sides
  const G = new SpatialGrid(60),
    L = [];
  for (const e of E) {
    if (!cars(e) || e.cls < R.STREET || e.lvl || e.st !== 'G') continue;
    for (let i = 1; i < e.pts.length; i++) {
      const p = e.pts[i - 1],
        q = e.pts[i];
      G.insert(
        { e, a: [p[0], p[2]], b: [q[0], q[2]] },
        Math.min(p[0], q[0]),
        Math.min(p[2], q[2]),
        Math.max(p[0], q[0]),
        Math.max(p[2], q[2]),
      );
    }
    if (one(e) && len2(e.pts) >= 36) L.push(e);
  }
  const S = new Map();
  for (const e of L) {
    const k = e.pts.length >> 1,
      p = e.pts[k - 1],
      q = e.pts[k],
      l = Math.hypot(q[0] - p[0], q[2] - p[2]) || 1,
      s = e.lf > 0 ? 1 : -1,
      d = [((q[0] - p[0]) / l) * s, ((q[2] - p[2]) / l) * s],
      m = mid(e);
    for (const w of [1, -1]) {
      const n = [d[1] * w, -d[0] * w],
        a = [m[0] + n[0] * 3, m[2] + n[1] * 3],
        b2 = [m[0] + n[0] * 95, m[2] + n[1] * 95];
      let h = null;
      G.query(Math.min(a[0], b2[0]), Math.min(a[1], b2[1]), Math.max(a[0], b2[0]), Math.max(a[1], b2[1]), (t) => {
        if (t.e === e) return;
        const r = segInt(a, b2, t.a, t.b);
        if (r && (!h || r.t < h.t)) h = { t: r.t, e: t.e, dx: t.b[0] - t.a[0], dz: t.b[1] - t.a[1] };
      });
      if (!h || !one(h.e)) continue;
      const c = ((h.dx * d[0] + h.dz * d[1]) / (Math.hypot(h.dx, h.dz) || 1)) * (h.e.lf > 0 ? 1 : -1);
      if (Math.abs(c) < 0.94) continue;
      const pat = P.of(e),
        z = S.get(pat) || { n: 0, opp: 0 };
      z.n++;
      if (c < 0) z.opp++;
      S.set(pat, z);
    }
  }
  M.neighboursRunAgainst = {};
  for (const [k, z] of [...S].sort((x, y) => y[1].n - x[1].n)) {
    if (z.n < 60) continue;
    const v = z.opp / z.n;
    M.neighboursRunAgainst[k] = r1(v, 2);
    if (TURNS.has(k) && !P.open(k) && v < TURN_MIN)
      F.add('neighbouring one-way streets do not alternate', 0, 0, r1(v, 2), TURN_MIN, 10, k);
  }
}

/** Names of main roads and expressways: one name, one road, without gaps. */
export function names(g, F, M) {
  const E = g.edges,
    N = g.nodes,
    X = (e) => e.cls === R.EXPRESSWAY,
    use = (e) => isMain(e) || X(e),
    by = new Map(),
    cut = { without: 0, withoutKm: 0, atJoints: 0, sandwich: 0, bridges: 0, pieces: 0, forks: 0 },
    nm = (e) => (e.name >= 0 ? g.names[e.name] : '');
  let km = 0;
  for (const e of E) {
    if (!use(e)) continue;
    const l = len2(e.pts) / 1000;
    km += l;
    if (!nm(e)) {
      cut.without++;
      cut.withoutKm += l;
      F.add('main road without a name', mid(e)[0], mid(e)[2], '', 'a name', 5 + l * 10, ROAD_LIST[e.cls].key);
      continue;
    }
    (by.get(nm(e)) || by.set(nm(e), []).get(nm(e))).push(e);
  }
  const straight = (v, e, f) => Math.abs(turnOf(away(e, e.a === v.id), away(f, f.a === v.id)));
  for (const v of N) {
    const A = v.edges.map((i) => E[i]).filter(use);
    if (
      A.length === 2 &&
      v.edges.length === 2 &&
      nm(A[0]) !== nm(A[1]) &&
      nm(A[0]) &&
      nm(A[1]) &&
      !X(A[0]) &&
      straight(v, A[0], A[1]) < 25
    ) {
      if (/桥$/.test(nm(A[0]) + '\n' + nm(A[1])) || nm(A[0]).endsWith('桥')) {
        cut.bridges++;
        continue;
      }
      /* a big bridge has a name of its own */ cut.atJoints++;
      F.add('name of a main road changes between two junctions', v.x, v.z, nm(A[1]), nm(A[0]), 6);
    }
  }
  // connected pieces of one name. Ring roads and roads along a river stop where another main road takes their line and go on behind it
  const runs = [],
    shortRuns = [];
  for (const [name, l] of by) {
    const up = new Map(),
      at = (i) => {
        let r = i;
        while (up.get(r) !== r) r = up.get(r);
        up.set(i, r);
        return r;
      };
    for (const e of l) for (const v of [e.a, e.b]) if (!up.has(v)) up.set(v, v);
    for (const e of l) up.set(at(e.a), at(e.b));
    if (l.some(X)) for (const e of l) if (e.twin >= 0 && up.has(E[e.twin].a)) up.set(at(e.a), at(E[e.twin].a));
    const C = new Map();
    for (const e of l) {
      const r = at(e.a),
        q = C.get(r) || { km: 0, e: [], v: new Set() };
      q.km += len2(e.pts) / 1000;
      q.e.push(e);
      q.v.add(e.a);
      q.v.add(e.b);
      C.set(r, q);
    }
    const Q = [...C.values()].sort((a, b) => b.km - a.km);
    let total = 0;
    for (const q of Q) total += q.km;
    for (const q of Q) q.gap = 1e9;
    for (let i = 1; i < Q.length; i++)
      for (let j = 0; j < i; j++) {
        let d = 1e9;
        for (const a of Q[i].v) for (const b of Q[j].v) d = Math.min(d, Math.hypot(N[a].x - N[b].x, N[a].z - N[b].z));
        Q[i].gap = Math.min(Q[i].gap, d);
        Q[j].gap = Math.min(Q[j].gap, d);
      } // to the nearest other piece
    if (Q.length > 1)
      for (const q of Q.slice(1)) {
        cut.pieces++;
        cut.gapMostM = Math.max(cut.gapMostM || 0, Math.round(q.gap));
        if (q.gap > GAP) {
          const e = q.e[q.e.length >> 1];
          F.add(
            'one name on two roads without connection',
            mid(e)[0],
            mid(e)[2],
            r1(q.gap, 0),
            GAP,
            Math.min(9, q.gap / 200),
            `m apart, ${name}`,
          );
        }
      }
    runs.push(total);
    if (total < 0.15) shortRuns.push(name);
    if (!l.some(X))
      for (const v of new Set(l.flatMap((e) => [e.a, e.b]))) {
        const k = N[v].edges.filter((i) => use(E[i]) && nm(E[i]) === name).length;
        if (k > 2) {
          cut.forks++;
          if (k > 3 || cut.forks < 0)
            F.add('one name on more than two arms of a junction', N[v].x, N[v].z, k, 2, 2, name);
        }
      }
  }
  // A, B, A: a short stretch of another name inside a road that goes on straight
  for (const e of E) {
    if (!isMain(e) || !nm(e) || len2(e.pts) > 400) continue;
    const end = (v) => {
        let b = null;
        for (const i of N[v].edges) {
          const f = E[i];
          if (f === e || !isMain(f)) continue;
          const t = straight(N[v], e, f);
          if (t < 30 && (!b || t < b.t)) b = { t, f };
        }
        return b?.f;
      },
      p = end(e.a),
      q = end(e.b);
    if (p && q && nm(p) === nm(q) && nm(p) && nm(p) !== nm(e) && ROAD_LIST[p.cls].pr >= ROAD_LIST[e.cls].pr) {
      cut.sandwich++;
      F.add('short stretch of another name inside a road', mid(e)[0], mid(e)[2], nm(e), nm(p), 5);
    }
  }
  // a road keeps its class, and with it the kind of its route number
  let mixed = 0;
  for (const [name, l] of by) {
    if (l.some(X)) continue;
    const big = l.filter((e) => e.cls <= R.BOULEVARD).reduce((s, e) => s + len2(e.pts), 0),
      all = l.reduce((s, e) => s + len2(e.pts), 0);
    if (big > 0 && big < all * 0.98) {
      mixed++;
      M.mixedNames ??= [];
      if (M.mixedNames.length < 12) M.mixedNames.push(`${name} ${r1((100 * big) / all, 0)} % trunk`);
    }
  }
  M.names = {
    roads: by.size,
    km: r1(km, 0),
    ...cut,
    withoutKm: r1(cut.withoutKm, 2),
    lengthMedianKm: r1(median(runs), 2),
    longestKm: r1(Math.max(...runs)),
    shorterThan150m: shortRuns.length,
    trunkOnlyInPart: mixed,
  };
}

/** Length of streets per net land, by pattern and district, against the reference figures. */
export function density(g, P, V, B, F, M) {
  const S = new Map(),
    add = (k) => S.get(k) || S.set(k, { pub: 0, all: 0, road: 0, block: 0, x: 0, z: 0, n: 0 }).get(k);
  for (const e of g.edges) {
    if (e.cls <= R.RAMP || e.lvl > 0 || e.st === 'T') continue;
    const m = mid(e),
      p = P.at(m[0], m[2], e.dist);
    if (!p) continue;
    const l = len2(e.pts),
      s = add(p);
    s.all += l;
    if (cars(e) && e.cls !== R.ALLEY && e.w >= V.fire_access_width_m.min - 0.01) s.pub += l;
    s.road += l * (e.w + e.swL + e.swR);
  }
  const { bi, bf } = B.arrays;
  for (let i = 0; i < bi.length / 5; i++) {
    if (bi[i * 5 + 1] === 1) continue;
    const p = P.at(bf[i * 4], bf[i * 4 + 1], -1);
    if (p) add(p).block += bf[i * 4 + 2];
  }
  M.density = {};
  const lo = V[DENSITY.low],
    ce = V[DENSITY.centre],
    ind = V[DENSITY.industry],
    range = {
      low: [lo.min, lo.max],
      centre: [ce.min, ce.max],
      industry: [ind.min, ind.max],
      open: [ind.min, lo.max],
      farm: [0, ind.max],
    };
  for (const [p, s] of [...S].sort((a, b) => b[1].block - a[1].block)) {
    const land = (s.block + s.road) / 1e6,
      k = KIND[p];
    if (land < 0.5 || !k) continue;
    const v = s.pub / 1000 / land,
      a = s.all / 1000 / land,
      r = range[k];
    M.density[p] = `${r1(v)} of ${r1(a)} (${r[0]}-${r[1]})${P.open(p) ? ' unfinished' : ''}`;
    if (!P.open(p) && (v < r[0] || v > r[1]))
      F.add('street density out of range', 0, 0, r1(v), r.join('-'), 6, `km/km2, ${p}`);
  }
}
export async function check({ build, ref }) {
  const g = readNet(build),
    P = patterns(build),
    F = new Faults(),
    M = {};
  streets(g, P, F, M);
  names(g, F, M);
  density(g, P, ref('roads').values, readPack(build, 'blocks.skt'), F, M);
  return { pass: !F.l.length, metrics: M, failures: F.list() };
}
