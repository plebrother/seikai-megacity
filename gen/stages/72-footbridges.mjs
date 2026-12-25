// Stage 72: single footbridges and pedestrian underpasses. Rules decide where people need one (docs/reference/pedestrian-vertical.md), gen/lib/footbridge-plan.mjs
// finds the exact measures. Writes the extras `footbridges` (records: src/layers/footbridges-geom.js), `foot_clear` ([x, z, yaw, w, d, y]: nothing may rise above the
// height y inside the rectangle, w across and d along yaw), adds terrain openings to `holes` and cuts the block grounds (`ground`) open at the stairs of underpasses.
import { ROADS as R, ZONES as Z, zoneOf, NODE_CTRL as NC } from '../../core/constants.js';
import { SpatialGrid } from '../../core/geo.js';
import { hash01 } from '../../core/rng.js';
import { canWrite } from '../../core/roadsignatlas.js';
import { nearestDistrict } from '../../core/districts.js';
import { loadRegistry } from '../../src/buildings/index.js';
import { kindOf } from '../../src/layers/rail-geom.js';
import { Env, rect, corners } from '../lib/footbridge-env.mjs';
import {
  roadSite,
  nodeSite,
  crossSite,
  underSite,
  openBlock,
  barred,
  lineLen,
  depthOf,
  CLEAR,
  D,
} from '../lib/footbridge-plan.mjs';
import { pointOn } from '../../core/lanes.js';

const HK = new Set([Z.VERTICAL]),
  ROUGH = new Set([Z.POOR, Z.INDUSTRIAL, Z.PORT]),
  NEW = new Set([Z.RES_HIGH, Z.TECH, Z.WATERFRONT, Z.PARK, Z.RESORT, Z.SUBURB, Z.DANCHI]),
  MAIN = new Set([R.TRUNK, R.BOULEVARD, R.AVENUE]);
class Near {
  constructor(c = 200) {
    this.G = new SpatialGrid(c);
  }
  add(x, z, v = {}) {
    const o = { x, z, ...v };
    this.G.insert(o, x, z, x, z);
    return o;
  }
  get(x, z, r, f = null) {
    let b = null,
      d = r;
    this.G.query(x - r, z - r, x + r, z + r, (o) => {
      const l = Math.hypot(o.x - x, o.z - z);
      if (l < d && (!f || f(o))) {
        d = l;
        b = o;
      }
    });
    return b && { o: b, d };
  }
}

/** A box that crosses a tile border is cut into short ones, because every tile only knows the items whose middle lies in it. */
function slices(q) {
  const P = corners(q),
    t = (v) => Math.floor((v + 24000) / 500),
    one = P.every((p) => t(p[0]) === t(q.x) && t(p[1]) === t(q.z));
  if (one) return [q];
  const n = Math.ceil(q.a / 1.5),
    a = q.a / n;
  return Array.from({ length: n }, (_, i) => {
    const u = -q.a + a * (2 * i + 1);
    return { ...q, x: q.x + q.ux * u, z: q.z + q.uz * u, a };
  });
}

export async function run(ctx) {
  const env = Object.assign(new Env(ctx), { cuts: new Map() }),
    { g } = env,
    log = {},
    sites = [],
    placed = new Near(400),
    get = (f, d) => {
      try {
        return f() ?? d;
      } catch {
        return d;
      }
    },
    inR = (x, z, m = 60) => ctx.inRegion(x - m, z - m, x + m, z + m);
  ctx.log('footbridges: data read');
  // ---- why people cross: schools, hospitals, temples, shops, stations
  const uses = new Near(),
    reg = await get(() => loadRegistry(), Promise.resolve(null)).catch(() => null),
    useOf = env.arch.map((a) => reg?.byId.get(a)?.use || null);
  for (let i = 0; i < env.F.length / 9; i++) {
    const u = useOf[env.U[i * 3]];
    if (u && u !== 'vacant' && u !== 'allotment') uses.add(env.F[i * 9], env.F[i * 9 + 2], { u });
  }
  const gate = [],
    exits = new Near(),
    stations = get(() => ctx.readJSON('extras_stations.json'), []);
  for (const s of stations) {
    exits.add(s.x, s.z, { rank: s.rank || 1, name: s.name, kind: s.kind, c: 1 });
    for (const e of s.exits || []) gate.push(e);
    for (const e of s.exits || []) exits.add(e.x, e.z, { rank: s.rank || 1, name: s.name, kind: s.kind });
  }
  // distance to the next signalled crossing along the roads
  const far = new Float32Array(g.nodes.length).fill(1e9),
    heap = [],
    push = (d, i) => {
      let k = heap.push([d, i]) - 1;
      while (k > 0) {
        const p = (k - 1) >> 1;
        if (heap[p][0] <= heap[k][0]) break;
        [heap[p], heap[k]] = [heap[k], heap[p]];
        k = p;
      }
    },
    pop = () => {
      const t = heap[0],
        l = heap.pop();
      if (heap.length) {
        heap[0] = l;
        let k = 0;
        for (;;) {
          let c = k * 2 + 1;
          if (c >= heap.length) break;
          if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++;
          if (heap[k][0] <= heap[c][0]) break;
          [heap[k], heap[c]] = [heap[c], heap[k]];
          k = c;
        }
      }
      return t;
    };
  const len = new Float32Array(g.edges.length);
  for (const e of g.edges) len[e.id] = lineLen(e.pts);
  for (const n of g.nodes)
    if (n.ctrl === NC.SIGNAL) {
      far[n.id] = 0;
      push(0, n.id);
    }
  while (heap.length) {
    const [d, i] = pop();
    if (d > far[i] || d > 600) continue;
    for (const k of g.nodes[i].edges) {
      const e = g.edges[k];
      if (!MAIN.has(e.cls) || e.st === 'T') continue;
      const j = e.a === i ? e.b : e.a,
        v = d + len[k];
      if (v < far[j]) {
        far[j] = v;
        push(v, j);
      }
    }
  }
  // ---- looks
  const design = (x, z, zn, span, land, h) => {
    if (HK.has(zn)) return h < 0.8 ? D.cover : D.concrete;
    const t = uses.get(x, z, 130, (o) => o.u === 'temple' || o.u === 'shrine');
    if (zn === Z.HERITAGE || (t && h < 0.6)) return D.red;
    if (land) return span > 34 || h < 0.6 ? D.cable : D.arch;
    if (ROUGH.has(zn)) return h < 0.45 ? D.pony : h < 0.85 ? D.girder : D.concrete;
    if (zn === Z.CBD || (zn === Z.CIVIC && h > 0.4))
      return h < 0.55 ? D.glass : h < 0.75 ? D.truss : h < 0.9 ? D.concrete : D.arch;
    if (zn === Z.COMMERCIAL) return h < 0.3 ? D.glass : h < 0.65 ? D.girder : h < 0.85 ? D.truss : D.concrete;
    if (NEW.has(zn)) return h < 0.3 ? D.arch : h < 0.55 ? D.concrete : h < 0.75 ? D.truss : D.girder;
    return h < 0.62 ? D.girder : h < 0.8 ? D.concrete : h < 0.92 ? D.arch : D.truss;
  };
  const nameAt = (x, z, own, k) => {
    const d = nearestDistrict(x, z),
      T = [own, exits.get(x, z, 220)?.o.name && exits.get(x, z, 220).o.name + '站', d.zh];
    for (const s of T) if (s && canWrite(s + '天桥')) return k === 'under' ? s : s + '天桥';
    return '';
  };
  const add = (S, x, z, why, own = '', gap = 0) => {
    const zn = env.zone(x, z),
      id = sites.length,
      info = {
        zn,
        int: Math.round(env.intensity(x, z) * 100) / 100,
        nm: nameAt(x, z, own, S.under ? 'under' : ''),
        why,
      },
      doors = S.keep.some((q) =>
        gate.some(
          (e) =>
            Math.abs((e.x - q.x) * q.ux + (e.z - q.z) * q.uz) < q.a + 1.6 &&
            Math.abs((e.x - q.x) * q.uz - (e.z - q.z) * q.ux) < q.b + 1.6,
        ),
      ),
      rec = doors ? null : S.under ? S.rec(id, info) : S.record(id, info);
    if (!rec) return false;
    for (const q of S.keep) env.take(q);
    for (const c of S.cut || []) if (c.i >= 0) (env.cuts.get(c.i) || env.cuts.set(c.i, []).get(c.i)).push(c.q);
    for (const [q] of S.under ? [] : S.clear.slice(-1)) env.take(q);
    sites.push({ rec, S });
    placed.add(x, z, { k: rec.k, gap });
    const k = rec.k + ':' + why;
    log[k] = (log[k] || 0) + 1;
    return true;
  };
  const urban = (x, z) => zoneOf(env.zone(x, z)).urban && env.intensity(x, z) > 0.12,
    hashAt = (x, z, k) => hash01(Math.round(x / 4), Math.round(z / 4), k);
  // ---- bridges around or across busy junctions
  const rings = [];
  for (const n of g.nodes) {
    if (n.ctrl !== NC.SIGNAL || n.edges.length !== 4 || n.ex?.scramble || !inR(n.x, n.z)) continue;
    const E = n.edges.map((i) => g.edges[i]);
    if (E.some((e) => e.cls > R.COLLECTOR || e.cls < R.TRUNK || e.st !== 'G' || e.x?.tram || e.x?.under)) continue;
    const wide = E.filter((e) => Math.min(e.swL, e.swR) >= 4.4).length;
    if (wide < 2 || !urban(n.x, n.z)) continue;
    const st = exits.get(n.x, n.z, 260);
    rings.push([
      env.intensity(n.x, n.z) +
        (0.03 * E.reduce((s, e) => s + e.w, 0)) / 4 +
        (st ? 0.25 : 0) +
        0.35 * hashAt(n.x, n.z, 1),
      n,
    ]);
  }
  rings.sort((a, b) => b[0] - a[0] || a[1].id - b[1].id);
  for (const [, n] of rings) {
    if (placed.get(n.x, n.z, 1700) || barred(env, n.x, n.z)) continue;
    const zn = env.zone(n.x, n.z),
      h = hashAt(n.x, n.z, 2),
      ds = HK.has(zn) || h > 0.8 ? D.concrete : ROUGH.has(zn) ? D.pony : zn === Z.CBD && h < 0.5 ? D.glass : D.girder,
      x = hashAt(n.x, n.z, 3) < 0.35;
    for (const X of [x, !x]) {
      const S = nodeSite(env, n, {
        ds: ds === D.pony ? D.girder : ds,
        x: X,
        clear: HK.has(zn) ? CLEAR.hk : CLEAR.road,
      });
      if (S && add(S, n.x, n.z, 'junction', '', 320)) break;
    }
  }
  // ---- across railways
  const lc = new Near();
  for (const e of g.edges)
    if (e.x?.lc) {
      const m = e.pts[e.pts.length >> 1];
      lc.add(m[0], m[2]);
    }
  const track = [];
  for (const p of env.rails) {
    if (
      (p.st !== 'G' && p.st !== 'U') ||
      ['tram', 'monorail', 'metro', 'funicular'].includes(p.kind) ||
      !p.p ||
      !inR(p.x, p.z, 200)
    )
      continue;
    const L = lineLen(p.p),
      h0 = (((p.tracks || 2) - 1) / 2) * kindOf(p.kind).sp + kindOf(p.kind).out + 0.6;
    for (let s = 12; s < L - 6; s += 12) {
      const q = pointOn(p.p, s);
      if (!inR(q.x, q.z) || !urban(q.x, q.z)) continue;
      const c = lc.get(q.x, q.z, 130),
        st = exits.get(q.x, q.z, 420),
        sch = uses.get(q.x, q.z, 260, (o) => o.u === 'school');
      track.push([
        (c && c.d > 12 ? 1 : 0) +
          (st && st.d > 120 ? 0.5 : 0) +
          (sch ? 0.4 : 0) +
          env.intensity(q.x, q.z) * 0.5 +
          0.5 * hashAt(q.x, q.z, 4),
        q,
        h0,
        p,
        c,
      ]);
    }
  }
  track.sort((a, b) => b[0] - a[0] || a[1].x - b[1].x);
  const halfAt = (q, h0) => {
    let h = h0;
    env.rail.query(q.x - 3, q.z - 3, q.x + 3, q.z + 3, (s) => {
      if (s.st !== 'T' && Math.hypot(s.a[0] - s.b[0], s.a[2] - s.b[2]) > 0) {
        const l = Math.hypot(s.b[0] - s.a[0], s.b[2] - s.a[2]) || 1,
          d = Math.abs((q.x - s.a[0]) * (s.b[2] - s.a[2]) - (q.z - s.a[2]) * (s.b[0] - s.a[0])) / l;
        if (d < 1.5) h = Math.max(h, s.half);
      }
    });
    return h;
  };
  let tries = 0;
  for (const [sc, q, h0, p, c] of track) {
    if (sc < 0.55 || placed.get(q.x, q.z, 420) || barred(env, q.x, q.z) || ++tries > 30000) continue;
    const hh = halfAt(q, h0);
    if (hh > 24) continue;
    const zn = env.zone(q.x, q.z),
      h = hashAt(q.x, q.z, 5),
      under = h < 0.3,
      top = q.y;
    let ok = false;
    for (const m of under ? ['u', 'b'] : ['b', 'u']) {
      if (m === 'u') {
        const U = underSite(env, q.x, q.z, q.dx, q.dz, hh, hh, top - 0.5, { gap: 0.75, cover: 0.9, reach: 9 });
        if (U) ok = add(U, q.x, q.z, 'railway', '', 300);
      } else {
        const ds = HK.has(zn)
            ? D.concrete
            : ROUGH.has(zn)
              ? h < 0.7
                ? D.pony
                : D.girder
              : h < 0.75
                ? D.girder
                : D.truss,
          S = crossSite(env, q.x, q.z, q.dx, q.dz, hh, hh, {
            k: 'rail',
            ds,
            y: top + CLEAR.rail,
            clear: CLEAR.rail,
            gaps: [0.4, 1.6, 3.2, 5.5, 8],
            want: h > 0.6 ? 'T' : 'L',
            net: 1,
          });
        if (S) ok = add(S, q.x, q.z, c ? 'crossing' : 'railway', '', 300);
      }
      if (ok) break;
    }
  }
  // ---- expressways in a trench, canals and streams with walls
  for (const e of g.edges) {
    if (e.st !== 'U' || e.lvl !== -1 || e.cls !== R.EXPRESSWAY || !e.pts.some((p) => inR(p[0], p[2]))) continue;
    const L = len[e.id];
    for (let s = 10; s < L - 5; s += 12) {
      const q = pointOn(e.pts, s);
      if (!inR(q.x, q.z) || !urban(q.x, q.z) || placed.get(q.x, q.z, 350) || barred(env, q.x, q.z)) continue;
      const T = e.twin >= 0 ? g.edges[e.twin] : null;
      let hl = e.w / 2 + 1,
        hr = hl;
      if (T) {
        let b = 1e9,
          o = 0;
        for (let k = 1; k < T.pts.length; k++) {
          const a = T.pts[k - 1],
            c = T.pts[k],
            l = Math.hypot(c[0] - a[0], c[2] - a[2]) || 1,
            d = Math.abs((q.x - a[0]) * (c[2] - a[2]) - (q.z - a[2]) * (c[0] - a[0])) / l,
            m = Math.hypot((a[0] + c[0]) / 2 - q.x, (a[2] + c[2]) / 2 - q.z);
          if (m < b) {
            b = m;
            o = ((a[0] + c[0]) / 2 - q.x) * q.dz - ((a[2] + c[2]) / 2 - q.z) * q.dx > 0 ? d : -d;
          }
        }
        if (o > 0) hl = o + T.w / 2 + 1;
        else hr = -o + T.w / 2 + 1;
      }
      const g0 = Math.max(
          env.y(q.x + q.dz * (hl + 2), q.z - q.dx * (hl + 2)),
          env.y(q.x - q.dz * (hr + 2), q.z + q.dx * (hr + 2)),
        ),
        ds = hashAt(q.x, q.z, 6) < 0.5 ? D.truss : D.concrete,
        t = depthOf(ds, hl + hr),
        S = crossSite(env, q.x, q.z, q.dx, q.dz, hl, hr, {
          k: 'cut',
          ds,
          y: Math.max(q.y + CLEAR.trench, g0 + 0.5 - t),
          clear: CLEAR.trench,
          gaps: [0.6, 1.8, 3.5, 6],
          want: 'L',
          net: 1,
          over: 1,
          skipRoad: (r) => r.cls <= R.RAMP && r.lvl < 0,
        });
      if (S) add(S, q.x, q.z, 'expressway', '', 300);
    }
  }
  const reach = [];
  for (const r of env.rv.rivers || [])
    for (let i = 2; i < r.pts.length - 2; i++) {
      const a = r.pts[i],
        b = r.pts[i + 1],
        l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
      if (a.w < 6 || a.w > 48 || !['canal', 'trench', 'wall'].includes(a.cs) || !inR(a.x, a.z) || !urban(a.x, a.z))
        continue;
      for (const f of [0, 0.5]) {
        const x = a.x + (b.x - a.x) * f,
          z = a.z + (b.z - a.z) * f,
          st = exits.get(x, z, 500),
          dz = env.zone(x, z);
        reach.push([
          (st ? 0.6 : 0) +
            (dz === Z.DANCHI || dz === Z.RES_HIGH || dz === Z.WATERFRONT ? 0.4 : 0) +
            0.4 * env.intensity(x, z) +
            0.4 * hashAt(x, z, 7),
          { x, z, dx: (b.x - a.x) / l, dz: (b.z - a.z) / l },
          a,
          r,
        ]);
      }
    }
  reach.sort((a, b) => b[0] - a[0] || a[1].x - b[1].x);
  for (const [, q, a, r] of reach) {
    if (placed.get(q.x, q.z, 480) || barred(env, q.x, q.z)) continue;
    const canal = r.kind === 'canal',
      hw = a.w / 2,
      zn = env.zone(q.x, q.z),
      h = hashAt(q.x, q.z, 8);
    if (env.road(rect(q.x, q.z, q.dx, q.dz, 55, 2), 0, (e) => e.st !== 'B')) continue;
    const crest = Math.max(
      a.crestL ?? -9,
      a.crestR ?? -9,
      env.y(q.x + q.dz * (hw + 5), q.z - q.dx * (hw + 5)),
      env.y(q.x - q.dz * (hw + 5), q.z + q.dx * (hw + 5)),
    );
    const ds =
        zn === Z.HERITAGE ||
        (zn === Z.OLDTOWN && h < 0.5) ||
        uses.get(q.x, q.z, 140, (o) => o.u === 'temple' || o.u === 'shrine')
          ? D.red
          : hw > 13
            ? h < 0.5
              ? D.arch
              : D.cable
            : h < 0.35
              ? D.arch
              : h < 0.6
                ? D.concrete
                : D.girder,
      t = depthOf(ds, a.w),
      S = crossSite(env, q.x, q.z, q.dx, q.dz, hw, hw, {
        k: 'water',
        ds,
        t,
        y: Math.max((a.level ?? 0) + (canal ? CLEAR.water : 2), crest + 0.55 - t),
        clear: canal ? CLEAR.water : 2,
        gaps: [1.2, 2.2, 3.4, 5, 7],
        want: h > 0.6 ? 'T' : 'L',
        reach: 12,
      });
    if (S) add(S, q.x, q.z, 'water', canWrite(r.zh || '') ? r.zh : '', 250);
  }
  // ---- over main roads
  const cand = [];
  let km = 0;
  for (const e of g.edges) {
    if (!MAIN.has(e.cls) || e.st !== 'G' || e.lvl !== 0 || e.x?.under || e.x?.tram || e.x?.lc) continue;
    const L = len[e.id],
      m = e.pts[e.pts.length >> 1];
    if (!inR(m[0], m[2], 200) || !urban(m[0], m[2])) continue;
    if (e.cls !== R.AVENUE) km += L / 1000;
    if (L - e.ta - e.tb < 22) continue;
    const best = [];
    for (let s = e.ta + 3; s < L - e.tb - 2; s += 7) {
      const q = pointOn(e.pts, s);
      if (!inR(q.x, q.z)) continue;
      const sig = Math.min(far[e.a] + s, far[e.b] + L - s),
        sch = uses.get(q.x, q.z, 150, (o) => o.u === 'school' || o.u === 'kindergarten'),
        hos = uses.get(q.x, q.z, 160, (o) => o.u === 'hospital'),
        st = exits.get(q.x, q.z, 170),
        av = e.cls === R.AVENUE;
      let v = 0,
        why = '';
      if (st && sig > 45) {
        v += 1.2 + 0.15 * st.o.rank;
        why = 'station';
      }
      if (hos && sig > 45) {
        v += 1.2;
        why ||= 'hospital';
      }
      if (sch && sig > 45) {
        v += sch.o.u === 'school' ? 1.3 : av ? 0 : 0.7;
        why ||= v > 0.6 ? 'school' : '';
      }
      if (sig > 200 && !av) {
        v += 1 + Math.min(0.5, (sig - 200) / 400);
        why ||= 'far';
      }
      if (!why || (av && v < 1.2)) continue;
      const shop =
        uses.get(q.x, q.z, 60, (o) => o.u === 'carpark') &&
        uses.get(q.x, q.z, 90, (o) => o.u === 'market' || o.u === 'hall');
      if (shop) v += 0.5;
      v += 0.5 * env.intensity(q.x, q.z) + 0.6 * hash01(e.id, Math.round(s));
      best.push([v, e, s, q, why]);
    }
    best.sort((a, b) => b[0] - a[0]);
    cand.push(...best.slice(0, 14));
  }
  cand.sort((a, b) => b[0] - a[0] || a[1].id - b[1].id || a[2] - b[2]);
  const goal = Math.max(1, Math.round(km / 1.2)),
    used = { main: 0, side: 0 };
  ctx.log('footbridges: town roads', km.toFixed(0), 'km, goal', goal, 'candidates', cand.length);
  for (const [, e, s, q, why] of cand) {
    const av = e.cls === R.AVENUE;
    if (av ? used.side >= goal * 0.45 : used.main >= goal) continue;
    if (placed.get(q.x, q.z, why === 'station' ? 460 : av ? 800 : 460) || barred(env, q.x, q.z)) continue;
    const zn = env.zone(q.x, q.z),
      h = hashAt(q.x, q.z, 9),
      h2 = hashAt(q.x, q.z, 10),
      E = { e, L: len[e.id] },
      hw = e.w / 2,
      clear = HK.has(zn) ? CLEAR.hk : CLEAR.road,
      own = e.name >= 0 ? g.names[e.name] : '';
    let S = null;
    const open = [
      [0, 1, hw + e.swL],
      [1, -1, hw + e.swR],
    ]
      .filter(([, sd, d]) => {
        const x = q.x + q.dz * sd * (d + 7),
          z = q.z - q.dx * sd * (d + 7),
          z0 = env.zone(x, z),
          b = env.block(x, z);
        return (
          (z0 === Z.PARK || z0 === Z.RIVERSIDE || NEW.has(z0) || (b && (b.k === 4 || b.k === 5 || b.k === 7))) &&
          !env.lot(rect(x, z, 1, 0, 3, 3))
        );
      })
      .map((o) => o[0]);
    if (open.length === 2 || h < 0.35) {
      let top = 1e9;
      for (const u of [-3, 0, 3]) top = Math.min(top, pointOn(e.pts, Math.max(0, s + u)).y);
      const side = (sd) => (u) => pointOn(e.pts, Math.max(0, Math.min(E.L, s + u))).y + 0.1;
      S = underSite(env, q.x, q.z, q.dx, q.dz, hw + e.swL, hw + e.swR, top, { gap: 0.7, cover: 0.95, side: side(1) });
    }
    for (const l of !S && open.length ? (open.length === 2 ? [2, ...open] : open) : []) {
      S = roadSite(env, E, s, {
        ds: design(q.x, q.z, zn, e.w, true, h),
        wd: 2.6,
        clear,
        land: l,
        rnd: h2,
        ramps: true,
        want: 'L',
      });
      if (S) break;
    }
    if (!S)
      S = roadSite(env, E, s, {
        ds: design(q.x, q.z, zn, e.w, false, h),
        wd: why === 'station' || zn === Z.CBD ? 3 : 2.2,
        clear,
        want: h2 < 0.5 ? 'T' : 'L',
        lift: why === 'station' && h2 < 0.7,
      });
    if (S && add(S, q.x, q.z, why, own, 400)) used[av ? 'side' : 'main']++;
  }
  // ---- output
  const F = sites.map((s) => s.rec),
    clear = [],
    holes = [],
    cuts = new Map();
  for (const { S } of sites) {
    for (const [q, y] of S.clear)
      for (const p of slices(q))
        clear.push({
          x: Math.round(p.x * 100) / 100,
          z: Math.round(p.z * 100) / 100,
          yaw: Math.round(Math.atan2(p.ux, p.uz) * 1e5) / 1e5,
          w: Math.round(p.b * 200) / 100,
          d: Math.round(p.a * 200) / 100,
          y: Math.round(y * 100) / 100,
        });
    for (const { i, q } of S.cut || []) {
      if (i >= 0) (cuts.get(i) || cuts.set(i, []).get(i)).push(q);
      const P = corners(q),
        X = P.map((p) => p[0]),
        Zz = P.map((p) => p[1]),
        t = (v) => Math.floor((v + 24000) / 500);
      for (let a = t(Math.min(...X) - 12); a <= t(Math.max(...X) + 12); a++)
        for (let b = t(Math.min(...Zz) - 12); b <= t(Math.max(...Zz) + 12); b++)
          holes.push({
            x: a * 500 - 23750,
            z: b * 500 - 23750,
            poly: P.map((p) => [Math.round(p[0] * 100) / 100, Math.round(p[1] * 100) / 100]),
            src: 'foot',
          });
    }
  }
  ctx.writeExtras('footbridges', F);
  ctx.writeExtras('foot_clear', clear);
  ctx.writeExtras('holes', [
    ...get(() => ctx.readJSON('extras_holes.json'), []).filter((h) => h.src !== 'foot'),
    ...holes,
  ]);
  if (cuts.size || env.opened)
    ctx.writeExtras(
      'ground',
      env.ground.map((it, i) => (cuts.has(i) ? openBlock(env, i, cuts.get(i)) : it)),
    );
  const ds = {};
  for (const r of F)
    if (r.k !== 'under') {
      const n = Object.keys(D)[r.ds];
      ds[n] = (ds[n] || 0) + 1;
    }
  ctx.log(
    'footbridges',
    F.length,
    JSON.stringify(log),
    'designs',
    JSON.stringify(ds),
    'ramps',
    F.filter((r) => r.sr || r.fr).length,
    'lifts',
    F.filter((r) => r.li).length,
    'open grounds',
    cuts.size,
    `main ${used.main}/${goal} side ${used.side}`,
  );
}
