// Stage 80: works in the streets and standing vehicles at the kerb. Reads the street graph, lots, zones, stations and the places of stage 79. Writes the extras
//   roadworks   one record per site: { x, z, y: road on the axis in the middle, g: grade along a, yaw: heading of the traffic on that side, e: edge, k: type, v: variant, L, h: half carriageway, c: free road from the axis to the closed part, sw: sidewalk, zn, sd }
//               type 0 kerb lane closed, 1 half of a two-way street closed (guards let the directions through by turns), 2 lane beside the median closed, 3 building pit in the middle of an avenue
//   kerbside    one record per group: { x, z, y, g, yaw, h, k: kind, L, w, sw, e, sd, i: [[prop, a, v, turn, seed]...] } or, on a square, { ..., k: 'plaza', h: 0 }
//               frame of both: a = metres forward along yaw, v = metres to the left of the axis; the kerb is at v = h
//   lane_closed, kerb_busy   the same places for the traffic, see core/lanes.js (withObstacles, wayRound)
// Everything is decided per edge or per square of 1.2 km from hashes, so a run of one region gives the same result as the whole city.
import { ROADS as R, ROAD_LIST, ZONE_LIST } from '../../core/constants.js';
import { Rng, hash01, hashN, hashStr } from '../../core/rng.js';
import { SpatialGrid } from '../../core/geo.js';
import { laneOffset, laneCount, pointOn, wayRound } from '../../core/lanes.js';
import { Env, rect } from '../lib/footbridge-env.mjs';

const cm = (v) => Math.round(v * 100) / 100,
  r4 = (v) => Math.round(v * 1e4) / 1e4,
  { hypot, abs, min, max, floor, round, atan2, PI } = Math,
  KEYS = ['roadworks', 'kerbside', 'lane_closed', 'kerb_busy'];
// how lively the kerb is, groups per km of a STREET before the factor 2.6 for the many short edges that cannot carry anything
const RATE = {
  CBD: 7,
  COMMERCIAL: 9,
  MIXED: 6,
  RES_HIGH: 4,
  RES_MID: 4,
  RES_LOW: 2.4,
  DANCHI: 3,
  OLDTOWN: 5,
  POOR: 4.5,
  INDUSTRIAL: 5,
  PORT: 3,
  CIVIC: 4,
  HILLSIDE: 1.6,
  VERTICAL: 8,
  WATERFRONT: 5,
  SUBURB: 2.2,
  RESORT: 6,
  HERITAGE: 3,
  TECH: 4,
  FARM: 0.5,
};
const HOMES = new Set(['RES_LOW', 'HILLSIDE', 'SUBURB', 'RES_MID', 'FARM', 'INDUSTRIAL', 'PORT']),
  SHOPS = new Set(['CBD', 'COMMERCIAL', 'MIXED', 'VERTICAL', 'RESORT', 'WATERFRONT', 'OLDTOWN']);
const NEED = new Set(['bays', 'rank', 'bus', 'scoot', 'bikes', 'food']); // only beside a real sidewalk
const HIGH = { bus: 3.8, truck: 3.3, removal: 3.3, food: 3.2, gtruck: 3 }; // metres up to the top, everything else 2.3
/** id: half width, half length, how common for [poor, plain, rich] */
const CARS = {
    car_kei: [0.76, 1.75, 5, 4, 1],
    car_compact: [0.87, 2.0, 4, 5, 3],
    car_sedan: [0.92, 2.35, 3, 4, 5],
    car_wagon: [0.92, 2.4, 2, 3, 3],
    car_suv: [0.97, 2.35, 1, 3, 5],
    car_minivan: [0.97, 2.45, 2, 4, 3],
    car_sport: [0.95, 2.2, 0, 0.6, 2],
    car_retro: [0.83, 1.9, 1.2, 0.8, 1],
    truck_kei: [0.78, 1.72, 4, 1.5, 0.3],
  },
  IDS = Object.keys(CARS);

export async function run(ctx) {
  const t0 = performance.now(),
    out = Object.fromEntries(KEYS.map((k) => [k, []])),
    get = (f, d) => {
      try {
        return f() ?? d;
      } catch {
        return d;
      }
    },
    json = (n) => {
      const v = get(() => ctx.readJSON(n), []);
      return Array.isArray(v) ? v : [];
    },
    guard = (n, f) => {
      try {
        f();
      } catch (e) {
        ctx.log('streetlife:', n, 'failed:', e.message);
      }
    };
  const env = get(() => new Env(ctx), null),
    end = () => {
      for (const k of KEYS) ctx.writeExtras(k, out[k]);
    };
  if (!env?.g) {
    end();
    return ctx.log('streetlife: no streets yet');
  }
  const S = new Life(ctx, env, out),
    g = env.g;
  guard('stations', () =>
    S.near(
      json('extras_stations.json'),
      get(() => ctx.readJSON('special_lots.json').lots, []),
    ),
  );
  S.overhead([...json('extras_sky_clear.json'), ...json('extras_foot_clear.json')]);
  guard('works', () => S.works());
  const t1 = performance.now();
  for (const e of g.edges) {
    const p = e.pts,
      m = p[p.length >> 1];
    if (!m || !ctx.inRegion(m[0], m[2])) continue;
    try {
      S.kerb(e);
    } catch (err) {
      S.count('failed');
      S.err ||= err.message;
    }
  }
  guard('squares', () => S.squares(json('superblocks.json'), json('extras_ssplace.json')));
  end();
  ctx.log(
    'streetlife:',
    KEYS.map((k) => `${k} ${out[k].length}`).join(', '),
    JSON.stringify(S.n),
    S.err || '',
    `works ${((t1 - t0) / 1000).toFixed(1)} s, all ${((performance.now() - t0) / 1000).toFixed(1)} s`,
  );
}

class Life {
  constructor(ctx, env, out) {
    this.ctx = ctx;
    this.env = env;
    this.g = env.g;
    this.out = out;
    this.n = {};
    this.used = new Set();
    this.pois = new SpatialGrid(200);
    this.roofs = new SpatialGrid(60);
  }
  count(k) {
    this.n[k] = (this.n[k] || 0) + 1;
  }
  near(stations, lots) {
    for (const s of stations)
      for (const q of s?.exits?.length ? s.exits : [s])
        if (Number.isFinite(q?.x + q?.z)) this.pois.insert({ x: q.x, z: q.z, k: 'station', r: 0 }, q.x, q.z, q.x, q.z);
    for (const [k, x, z, w, d] of lots)
      if ((k === 'school' || k === 'kindergarten' || k === 'police' || k === 'hospital') && Number.isFinite(x + z))
        this.pois.insert({ x, z, k: k === 'kindergarten' ? 'school' : k, r: max(w, d) / 2 || 10 }, x, z, x, z);
  }
  poi(x, z, k, d) {
    let b = null,
      m = d;
    this.pois.query(x - d - 90, z - d - 90, x + d + 90, z + d + 90, (o) => {
      if (o.k !== k) return;
      const l = hypot(o.x - x, o.z - z) - o.r;
      if (l < m) {
        m = l;
        b = o;
      }
    });
    return b;
  }
  zone(x, z) {
    return ZONE_LIST[this.env.zone(x, z)]?.key || 'NONE';
  }
  /** Ground facts of an edge that may carry something, null otherwise. */
  edge(e) {
    if (e.st !== 'G' || e.lvl || e.dead || !(e.lf + e.lb) || e.w < 5.4 || e.pts.length < 2) return null;
    const x = e.x || {};
    if (x.kind || x.tram || x.lc || x.foot || x.op || x.pl || x.pr || e.pl || e.pr || x.hold || x.under || x.turn)
      return null;
    const L = this.len(e.pts),
      c0 = e.ta || 0,
      c1 = L - (e.tb || 0);
    return c1 - c0 < 40 ? null : { e, L, c0, c1 };
  }
  len(p) {
    let s = 0;
    for (let i = 1; i < p.length; i++) s += hypot(p[i][0] - p[i - 1][0], p[i][2] - p[i - 1][2]);
    return s;
  }
  /** Straight and evenly sloping piece [s0, s1] of an edge as a frame, null where the road bends by more than off metres or is steeper than grade. */
  frame(e, s0, s1, dir, grade = 0.035, off = 0.1, dy = 0.012) {
    const a = pointOn(e.pts, s0),
      b = pointOn(e.pts, s1),
      l = hypot(b.x - a.x, b.z - a.z);
    if (l < (s1 - s0) * 0.995) return null;
    const g = (b.y - a.y) / l;
    if (abs(g) > grade) return null;
    const ux = (b.x - a.x) / l,
      uz = (b.z - a.z) / l;
    for (let s = s0 + 1; s < s1; s += 1.5) {
      const q = pointOn(e.pts, s),
        t = (q.x - a.x) * ux + (q.z - a.z) * uz;
      if (abs((q.x - a.x) * uz - (q.z - a.z) * ux) > off || abs(q.y - a.y - t * g) > dy) return null;
    }
    return {
      x: (a.x + b.x) / 2,
      z: (a.z + b.z) / 2,
      y: (a.y + b.y) / 2,
      g: g * dir,
      ux: ux * dir,
      uz: uz * dir,
      yaw: atan2(ux * dir, uz * dir),
    };
  }
  mid(e) {
    const p = e.pts,
      a = p[0],
      b = p[1],
      m = p.length === 2 ? [(a[0] + b[0]) / 2, 0, (a[2] + b[2]) / 2] : p[p.length >> 1];
    return { x: cm(m[0]), z: cm(m[2]), edge: e.id };
  } // the tile that holds the edge
  /** Is the space above a rectangle open for h metres? Roads, railways and footbridges count as roofs. */
  sky(q) {
    const e = this.env;
    return !e.over(q, 0.5) && !e.track(q, 0.5) && !e.walkway(q.x, q.z, q.a);
  }
  /** Boxes that walkways, escalators and footbridges keep for themselves: { x|cx, z|cz, yaw, w, d, y|y0 }. */
  overhead(L) {
    for (const o of L) {
      const x = o?.cx ?? o?.x,
        z = o?.cz ?? o?.z,
        r = hypot(o?.w, o?.d) / 2;
      if (Number.isFinite(x + z + r + o.yaw))
        this.roofs.insert(
          { q: rect(x, z, Math.sin(o.yaw), Math.cos(o.yaw), o.d / 2 + 0.25, o.w / 2 + 0.25), y: o.y0 ?? o.y ?? -99 },
          x - r - 1,
          z - r - 1,
          x + r + 1,
          z + r + 1,
        );
    }
  }
  /** Does one of them come lower than top over the rectangle? */
  roof(q, top) {
    const r = hypot(q.a, q.b),
      w = (o, X, Z) => o.a * abs(o.ux * X + o.uz * Z) + o.b * abs(o.uz * X - o.ux * Z);
    let hit = false;
    this.roofs.query(q.x - r, q.z - r, q.x + r, q.z + r, ({ q: o, y }) => {
      if (hit || y > top + 0.15) return;
      for (const [X, Z] of [
        [q.ux, q.uz],
        [q.uz, -q.ux],
        [o.ux, o.uz],
        [o.uz, -o.ux],
      ])
        if (abs((o.x - q.x) * X + (o.z - q.z) * Z) >= w(q, X, Z) + w(o, X, Z)) return;
      hit = true;
    });
    return hit;
  }
  /** May the piece [s0, s1] on `side` be shut without standing where a bus stop can be (gen: src/layers/furniture.js puts it at the head of the block)? */
  bus(E, side, s0, s1) {
    const { e, c0, c1 } = E;
    if (e.cls < R.TRUNK || e.cls > R.COLLECTOR) return true;
    return side > 0 ? s0 > c0 + 36 : s1 < c1 - 36;
  }

  // ------------------------------------------------------------------------------------------------ works
  works() {
    const G = 1220,
      cells = new Map(),
      n = Math.ceil(48000 / G),
      { region } = this.ctx;
    for (const e of this.g.edges) {
      if (e.cls < R.TRUNK || e.cls > R.STREET || e.st !== 'G' || e.lvl || e.dead) continue;
      const m = this.mid(e),
        i = floor((m.x + 24000) / G),
        j = floor((m.z + 24000) / G);
      if (
        region &&
        ((i + 1) * G - 24000 < region.x0 ||
          i * G - 24000 > region.x1 ||
          (j + 1) * G - 24000 < region.z0 ||
          j * G - 24000 > region.z1)
      )
        continue;
      const E = this.edge(e);
      if (!E || E.c1 - E.c0 < 78) continue;
      const k = j * n + i;
      let c = cells.get(k);
      if (!c) cells.set(k, (c = []));
      c.push([hash01(e.id, 801), E]);
    }
    for (const [k, C] of [...cells].sort((a, b) => a[0] - b[0])) {
      const u = hash01(k, 802),
        z = this.zone(
          ...(() => {
            const m = this.mid(C[0][1].e);
            return [m.x, m.z];
          })(),
        ),
        city = SHOPS.has(z);
      C.sort((a, b) => a[0] - b[0] || a[1].e.id - b[1].e.id);
      const wish =
        u < (city ? 0.4 : 0.2)
          ? [3, 0, 2, 5, 6]
          : u < 0.55
            ? [0, 2, 3, 5, 6]
            : u < 0.67
              ? [2, 0, 5, 6]
              : u < 0.83
                ? [5, 6, 0]
                : [6, 5, 0];
      let done = false;
      for (const w of wish) {
        let tries = 0;
        for (const [, E] of C) {
          if (done || tries > 60) break;
          const c = E.e.cls;
          if (
            w === 5
              ? c !== R.COLLECTOR
              : w === 6
                ? c !== R.STREET
                : w === 2
                  ? c !== R.TRUNK && c !== R.BOULEVARD
                  : w === 0
                    ? c !== R.AVENUE && c !== R.TRUNK
                    : c !== R.AVENUE
          )
            continue;
          tries++;
          if (this.site(E, w > 4 ? 1 : w)) done = true;
        }
        if (done) break;
      }
    }
  }
  site(E, k) {
    const { e, c0, c1 } = E,
      len = c1 - c0,
      u = hash01(e.id, 803),
      h = e.w / 2,
      c = ROAD_LIST[e.cls],
      one = !(e.lf && e.lb),
      side = one ? (e.lf ? 1 : -1) : hash01(e.id, 804) < 0.5 ? 1 : -1,
      n = laneCount(e, side);
    if (this.used.has(e.id) || e.w < 5.9) return false;
    const M = this.mid(e),
      zn = this.zone(M.x, M.z),
      add = (o) => this.out.lane_closed.push({ ...M, ...o, s0: cm(o.s0), s1: cm(o.s1), w: cm(o.w) }),
      up = 46 /* an articulated lorry of 16.5 m has to be off the junction and still 1.4 lengths before the closed piece to slide over */,
      down = k === 1 ? 26 : 30;
    let s0, s1, w, L;
    if (k === 1) {
      if (n !== 1 || one || (e.cls === R.COLLECTOR && e.med)) return false;
      w = e.cls === R.COLLECTOR ? 3.6 : e.w > 5.9 ? 2.6 : 0;
      if (!w || e.w - w < 3.3) return false;
    } else if (k === 0) {
      if (n < 2) return false;
      w = c.sh + c.lw;
    } else if (k === 2) {
      if (n < 2 || !(e.med > 0)) return false;
      w = 0;
    } else {
      if (e.lf !== 2 || e.lb !== 2 || e.med > 0.1 || !this.poi(M.x, M.z, 'station', 1500)) return false;
      w = 0;
    }
    L =
      k === 3 ? min(84, len - 2 * up) : k === 1 ? min(24 + 16 * u, len - 2 * down) : min(32 + 30 * u, len - up - down);
    if (L < (k === 3 ? 46 : k === 1 ? 20 : 28)) return false;
    const lo = k === 3 ? up : k === 1 ? down : side > 0 ? up : down,
      hi = len - (k === 3 ? up : k === 1 ? down : side > 0 ? down : up);
    s0 = c0 + lo + (hi - lo - L) * hash01(e.id, 805);
    s1 = s0 + L;
    if (k < 2 && (!this.bus(E, side, s0, s1) || (side > 0 ? e.swL : e.swR) < 1.2)) return false;
    const F = this.frame(e, s0, s1, side, 0.03);
    if (!F) return false;
    const ln = laneOffset(e, side, n - 1) * side,
      q = rect(F.x, F.z, F.ux, F.uz, L / 2, h);
    if (
      this.env.lot(q, 0) ||
      this.env.node(rect(F.x, F.z, F.ux, F.uz, L / 2 + 5, h), 0.5) ||
      !this.sky(q) ||
      this.roof(q, F.y + (k === 3 ? 22 : 3.3))
    )
      return false;
    this.used.add(e.id);
    const lw = c.lw / 2;
    if (k === 3) {
      add({ side: 1, lane: 1, s0, s1, w: 0 });
      add({ side: -1, lane: 1, s0, s1, w: 0 });
    } else add({ side, lane: k === 2 ? n - 1 : 0, s0, s1, w });
    this.out.roadworks.push({
      x: cm(F.x),
      z: cm(F.z),
      y: r4(F.y),
      g: r4(F.g),
      yaw: r4(F.yaw),
      e: e.id,
      k,
      v: floor(hash01(e.id, 807) * 4),
      L: cm(L),
      h: cm(h),
      c: cm(k === 2 ? ln - lw : k === 3 ? ln + lw : h - w),
      t: cm(k === 2 ? ln + lw : h),
      sw: cm(side > 0 ? e.swL : e.swR),
      zn,
      sd: hashN(e.id, 808) & 0xffff,
    });
    this.count('site' + k);
    return true;
  }

  // ------------------------------------------------------------------------------------------------ at the kerb
  /** Pieces of the kerb of `side` between s0 and s1 in front of the middle of a lot: gates, garages, doors. */
  gates(E, side, homes) {
    const { e } = E,
      h = e.w / 2 + (side > 0 ? e.swL : e.swR),
      o = [],
      F = this.env.F;
    let s = 0;
    for (let i = 1; i < e.pts.length; i++) {
      const a = e.pts[i - 1],
        b = e.pts[i],
        l = hypot(b[0] - a[0], b[2] - a[2]);
      if (l < 0.05) continue;
      const ux = (b[0] - a[0]) / l,
        uz = (b[2] - a[2]) / l,
        q = rect(
          (a[0] + b[0]) / 2 + uz * side * (h + 2.5),
          (a[2] + b[2]) / 2 - ux * side * (h + 2.5),
          ux,
          uz,
          l / 2,
          2.4,
        );
      this.env.lots.query(...this.env.bound(q, 1), (k) => {
        const f = k * 9,
          S = Math.sin(F[f + 3]),
          C = Math.cos(F[f + 3]),
          dx = F[f] - a[0],
          dz = F[f + 2] - a[2],
          t = dx * ux + dz * uz,
          d = (dx * uz - dz * ux) * side,
          ax = (abs(C * ux - S * uz) * F[f + 4]) / 2 + (abs(S * ux + C * uz) * F[f + 5]) / 2,
          ay = (abs(C * uz + S * ux) * F[f + 4]) / 2 + (abs(S * uz - C * ux) * F[f + 5]) / 2;
        if (d < 0 || d - ay > h + 5 || t + ax < 0 || t - ax > l) return false;
        const m = min(homes ? 2.7 : 2.2, 0.3 * 2 * ax);
        o.push([s + t - ax + m, s + t + ax - m]);
        return false;
      });
      s += l;
    }
    return o;
  }
  kerb(e) {
    if (e.cls < R.AVENUE || e.cls > R.LANE || this.used.has(e.id)) return;
    const E = this.edge(e);
    if (!E) return;
    const { c0, c1 } = E,
      len = c1 - c0,
      m = pointOn(e.pts, (c0 + c1) / 2),
      zn = this.zone(m.x, m.z),
      base = RATE[zn];
    if (!base) return;
    const C = e.cls,
      wide = C <= R.COLLECTOR,
      one = !(e.lf && e.lb);
    if (C === R.LANE && e.w < 5.45) return;
    if (one && laneCount(e, e.lf ? 1 : -1) < 2 && e.w < 5.9) return;
    const nm = this.g.names?.[e.name] || '',
      sh = nm ? hashStr(nm) : hashN(e.id >> 5, C);
    if (wide && hash01(sh, 7) < 0.55) return; // marked cycle lane
    const rng = new Rng(hashN(e.id, 811)),
      it = this.env.intensity(m.x, m.z),
      st = this.poi(m.x, m.z, 'station', 170),
      sc = this.poi(m.x, m.z, 'school', 45),
      po = this.poi(m.x, m.z, 'police', 22),
      rate =
        2.6 * base * (0.55 + 0.9 * it) * (C === R.LANE ? 0.35 : C === R.COLLECTOR ? 1.25 : C === R.AVENUE ? 0.5 : 1);
    let n = floor((rate * len) / 1000 + rng.next());
    if ((st && wide) || (po && C !== R.LANE)) n = max(n, 1);
    if (sc && C <= R.STREET) this.school(E, sc);
    if (!n) return;
    n = min(n, C === R.AVENUE ? 1 : max(1, min(4, floor(len / 62))));
    const side = one ? (e.lf ? 1 : -1) : rng.chance(0.5) ? 1 : -1,
      sw = side > 0 ? e.swL : e.swR,
      homes = HOMES.has(zn),
      gates = homes || sw < 1 || C >= R.STREET ? this.gates(E, side, homes) : [],
      taken = [];
    let first =
      st && wide ? (C === R.AVENUE && rng.chance(0.5) ? 'bus' : 'rank') : po && C !== R.LANE ? 'police' : null;
    for (let k = 0; k < n; k++)
      for (let t = 0; t < 4; t++) {
        const G = this.group(first || this.pick(rng, zn, C, it), rng, E, zn, it, sw < 1.2 ? 0.62 : 0.2);
        if (!G || (sw < 1.2 && NEED.has(G.k))) continue;
        /* without a sidewalk people walk between the vehicle and the wall */ if (
          this.place(E, side, G, rng, gates, taken, sw)
        ) {
          first = null;
          break;
        }
        if (t === 1) first = null;
      }
  }
  pick(rng, zn, C, it) {
    const shop = SHOPS.has(zn),
      T =
        C === R.LANE
          ? { park: 6, garbage: 2, deliver1: shop ? 2 : 1, scoot: shop ? 2 : 0.5 }
          : C === R.STREET
            ? {
                park: 3,
                garbage: zn === 'CBD' ? 0.2 : 1.1,
                deliver: shop ? 4 : 1.6,
                truck: shop ? 1.6 : 0.3,
                removal: shop ? 0.4 : 1.2,
                scoot: shop ? 2 : 0.6,
                gtruck: 0.35,
                crew: 0.5,
                food: shop ? 0.4 : 0.1,
              }
            : C === R.COLLECTOR
              ? { bays: 6, deliver: 2, truck: 1.4, scoot: shop ? 2 : 0.5, gtruck: 0.3, crew: 0.5, food: shop ? 1 : 0.3 }
              : { deliver: 2, truck: 2, crew: 0.6 };
    void it;
    let s = 0;
    for (const k in T) s += T[k];
    let u = rng.next() * s;
    for (const k in T) if ((u -= T[k]) < 0) return k;
    return 'park';
  }
  car(rng, it, prev, most = 9) {
    const q = it < 0.3 ? 2 : it < 0.68 ? 3 : 4;
    let s = 0;
    const ok = IDS.filter((k) => k !== prev && CARS[k][0] * 2 <= most);
    for (const k of ok) s += CARS[k][q];
    let u = rng.next() * s;
    for (const k of ok) if ((u -= CARS[k][q]) < 0) return k;
    return ok[0];
  }
  /** What stands there: { k, L, w, i: [[prop, a from the rear end, distance of its middle from the kerb, turn, seed]...] }. o: gap to the kerb. */
  group(k, rng, E, zn, it, o) {
    const sd = () => rng.i(0, 255),
      i = [],
      lane = E.e.cls === R.LANE,
      poor = zn === 'POOR' ? 0.1 : it;
    let L = 0,
      w = 0;
    const row = (n, gap, most) => {
      let id = null,
        last = -1;
      for (let q = 0; q < n; q++) {
        id = this.car(rng, poor, id, most);
        const [b, l] = CARS[id];
        let s = sd();
        if (s % 8 === last % 8) s = (s + 3) & 255;
        last = s;
        if (q) L += gap;
        i.push([id, L + l, o + b, 0, s]);
        L += 2 * l;
        w = max(w, o + 2 * b);
      }
    };
    if (k === 'park') row(lane ? 1 : rng.i(1, 3), 1.3, lane ? 1.6 : 9);
    else if (k === 'bays') {
      const n = rng.i(3, 6);
      let id = null,
        last = -1,
        c = 0;
      for (let q = 0; q < n; q++)
        if (rng.chance(0.72) || (q === n - 1 && !c)) {
          c++;
          id = this.car(rng, poor, id);
          const [b] = CARS[id];
          let s = sd();
          if (s % 8 === last % 8) s = (s + 3) & 255;
          last = s;
          i.push([id, q * 5.8 + 2.9 + rng.f(-0.12, 0.12), 0.22 + b, 0, s]);
        }
      L = n * 5.8;
      w = 2.2;
    } else if (k === 'deliver') {
      i.push(
        ['van_delivery', 5.7, o + 1.02, 0, sd()],
        ['ks_van_open', 5.7, o + 1.02, 0, 0],
        ['ks_trolley', 1.35, o + 0.75, rng.f(-0.3, 0.3), 0],
        ['ks_courier', 1.6, o + 1.6, rng.f(0.6, 1.4), 0],
      );
      if (rng.chance(0.6)) i.push(['ks_parcels', 0.45, o + 0.65, rng.f(-0.2, 0.2), 0]);
      L = 8.15;
      w = o + 2.05;
    } else if (k === 'deliver1') {
      i.push(
        ['truck_kei', 3.7, o + 0.78, 0, sd()],
        ['ks_parcels', 1.05, o + 0.6, 1.57, 0],
        ['ks_courier', 0.35, o + 0.7, 0.2, 0],
      );
      L = 5.45;
      w = o + 1.58;
    } else if (k === 'truck') {
      i.push(
        [rng.chance(0.5) ? 'truck_box' : 'truck_fridge', 6.1, o + 1.28, 0, sd()],
        ['ks_trolley', 1.6, o + 0.8, rng.f(-0.3, 0.3), 0],
        ['ks_courier', 1.5, o + 1.7, 2, 0],
      );
      if (rng.chance(0.5)) i.push(['ks_parcels', 0.6, o + 0.75, 0, 0]);
      L = 9.35;
      w = o + 2.56;
    } else if (k === 'removal') {
      i.push(
        ['truck_box', 9.4, o + 1.28, 0, sd()],
        ['ks_moving', 9.4, o + 1.28, 0, 0],
        ['ks_furniture', 1.6, o + 0.62, 1.5708, sd()],
        ['ks_mover', 3.45, o + 1.35, -0.4, 0],
        ['ks_mover', 1.2, o + 1.75, 2.2, 0],
      );
      L = 12.7;
      w = o + 2.56;
    } else if (k === 'garbage') {
      i.push([['ks_bags', 'ks_bags_cage', 'ks_bags_none'][rng.i(0, 2)], 1.15, 0.52, -1.5708, sd()]);
      L = 2.3;
      w = 1.05;
    } else if (k === 'gtruck') {
      i.push(
        ['garbage_truck', 6.2, o + 1.3, 0, sd()],
        ['ks_bags', 0.75, o + 0.75, 3.1416, sd()],
        ['ks_binman', 1.95, o + 1.2, 0.3, 0],
      );
      L = 9.6;
      w = o + 2.6;
    } else if (k === 'scoot') {
      const n = rng.i(4, 8),
        bikes = rng.chance(0.5);
      for (let q = 0; q < n; q++)
        if (rng.chance(0.86))
          i.push([bikes ? 'bicycle_parked' : 'ks_scooter', 0.7 + q * 0.72, 1.08, 1.5708 + rng.f(-0.06, 0.06), sd()]);
      if (!i.length) return null;
      L = 0.7 + n * 0.72;
      w = 2.08;
      if (lane) return null;
      return { k: bikes ? 'bikes' : 'scoot', L, w, i };
    } else if (k === 'crew') {
      i.push(
        ['truck_kei', 6.5, o + 0.95, 0, sd()],
        ['rw_manhole', 2.9, o + 1.0, 0, 0],
        ['rw_man_look', 4.35, o + 0.8, 3.4, 0],
        ['rw_cone', 0.3, o + 0.35, 0, 0],
        ['rw_cone_lamp', 0.75, o + 1.75, 0, 0],
        ['rw_cone', 4.5, o + 1.85, 0, 0],
        ['rw_cone', 8.6, o + 1.75, 0, 0],
      );
      L = 8.9;
      w = o + 2.05;
    } else if (k === 'food') {
      i.push(['truck_food', 3.3, 1.42, 0, sd()]);
      L = 6.6;
      w = 2.66;
      if ((E.e.swL + E.e.swR) / 2 < 2.4) return null;
    } else if (k === 'rank') {
      const n = rng.i(3, 5);
      for (let q = 0; q < n; q++) i.push([rng.chance(0.5) ? 'taxi' : 'taxi_sedan', q * 5.7 + 2.8, 1.24, 0, sd()]);
      L = n * 5.7;
      w = 2.25;
    } else if (k === 'bus') {
      i.push([rng.chance(0.75) ? 'bus_city' : 'bus_coach', 7.2, 1.72, 0, sd()]);
      L = 14.2;
      w = 3.2;
    } else if (k === 'police') {
      i.push(
        ['police', 3.9, o + 1.02, 0, 0],
        ['rw_cone', 0.5, o + 0.6, 0, 0],
        ['rw_cone', 0.6, o + 1.6, 0, 0],
        ['rw_cone', 7.1, o + 1.1, 0, 0],
      );
      L = 7.5;
      w = o + 2.05;
    } else return null;
    return { k, L, w, i };
  }
  place(E, side, G, rng, gates, taken, sw) {
    const { e, c0, c1 } = E,
      { L, w } = G,
      h = e.w / 2,
      n = laneCount(e, side);
    if (e.w - w < 3.25) return false;
    const dir = side,
      wb = min(w + 0.12, e.w - 3.25) /* what the traffic keeps free, a little more for bends */,
      way = wayRound(e, { side, s0: 0, s1: L, w: wb }, (d, i) => laneOffset(e, d, i)),
      pad = n > 1 ? 0 : way.pinch ? 10 : 7,
      up = n > 1 ? 46 : -way.a + pad,
      down = n > 1 ? 24 : way.b - L + pad;
    if (n > 1 && way.shut.length >= n) return false;
    const lo = c0 + max(12, side > 0 ? up : down),
      hi = c1 - max(12, side > 0 ? down : up) - L;
    if (hi < lo) return false;
    const tries = [];
    for (let t = 0; t < 6; t++) tries.push(rng.f(lo, hi));
    for (const [a, b] of gates.slice(0, 30)) {
      tries.push(b + 0.1, a - L - 0.1);
    }
    for (const s0 of tries) {
      const s1 = s0 + L;
      if (
        s0 < lo ||
        s0 > hi ||
        !this.bus(E, side, s0, s1) ||
        taken.some(([a, b]) => s1 > a - 26 && s0 < b + 26) ||
        (G.k !== 'bays' && G.k !== 'rank'
          ? gates.some(([a, b]) => s1 > a && s0 < b)
          : gates.length && HOMES.has(this.zone(e.pts[0][0], e.pts[0][2])) && gates.some(([a, b]) => s1 > a && s0 < b))
      )
        continue;
      const F = this.frame(e, s0, s1, dir, 0.03, 0.09);
      if (!F) continue;
      const q = rect(F.x + F.uz * (h - w / 2), F.z - F.ux * (h - w / 2), F.ux, F.uz, L / 2, w / 2);
      if (
        this.env.lot(q, 0.05) ||
        this.env.node(q, 5.5) ||
        this.env.track(q, 0.3) ||
        this.env.road(q, -0.3, (o) => o === e || o.id === e.id) ||
        this.roof(q, F.y + (HIGH[G.k] || 2.3))
      )
        continue;
      taken.push([s0, s1]);
      const M = this.mid(e);
      this.out.kerb_busy.push({ ...M, side, s0: cm(s0), s1: cm(s1), w: cm(wb) });
      this.count(G.k);
      this.out.kerbside.push({
        x: cm(F.x),
        z: cm(F.z),
        y: r4(F.y),
        g: r4(F.g),
        yaw: r4(F.yaw),
        h: cm(h),
        k: G.k,
        L: cm(L),
        w: cm(w),
        sw: cm(sw),
        e: e.id,
        sd: rng.i(0, 65535),
        i: G.i.map(([id, a, v, r, s]) => [id, cm(a - L / 2), cm(h - v), cm(r), s]),
      });
      return true;
    }
    return false;
  }
  /** Lollipop lady and children on the sidewalk beside the crossing next to a school. */
  school(E, sc) {
    const { e, c0, c1, L } = E,
      g = this.g,
      a = g.nodes[e.a],
      b = g.nodes[e.b];
    for (const [s, side, on] of [
      [c0 + 2.2, 1, e.ta > 2],
      [c1 - 2.2, 1, e.tb > 2],
      [c0 + 2.2, -1, e.ta > 2],
      [c1 - 2.2, -1, e.tb > 2],
    ]) {
      void a;
      void b;
      void L;
      const sw = side > 0 ? e.swL : e.swR;
      if (!on || sw < 1.9) continue;
      const q = pointOn(e.pts, s, side * (e.w / 2 + 0.75));
      if (hypot(q.x - sc.x, q.z - sc.z) - sc.r > 60) continue;
      const k = `${round(q.x / 60)},${round(q.z / 60)}`;
      if (this.used.has(k)) return;
      const F = this.frame(e, s - 0.9, s + 0.9, side, 0.03);
      if (!F) continue;
      this.used.add(k);
      this.out.kerbside.push({
        x: cm(F.x),
        z: cm(F.z),
        y: r4(F.y),
        g: r4(F.g),
        yaw: r4(F.yaw),
        h: cm(e.w / 2),
        k: 'school',
        L: 1.8,
        w: 0,
        sw: cm(sw),
        e: e.id,
        sd: hashN(e.id, 5) & 0xffff,
        i: [['ks_school', 0, cm(e.w / 2 + 0.55), cm(-PI / 2), 0]],
      });
      this.count('school');
      return;
    }
  }
  /** Food vans, stalls and lanterns on squares, between what stage 79 has put there. */
  squares(sb, items) {
    const P = new SpatialGrid(40),
      env = this.env;
    for (const o of items) if (Number.isFinite(o?.x + o?.z)) P.insert(o, o.x - 8, o.z - 8, o.x + 8, o.z + 8);
    const free = (q, r) => {
      let hit = false;
      P.query(q.x, q.z, q.x, q.z, (o) => {
        const dx = o.x - q.x,
          dz = o.z - q.z;
        if (
          max(0, abs(dx * q.ux + dz * q.uz) - q.a) ** 2 + max(0, abs(dx * q.uz - dz * q.ux) - q.b) ** 2 <
          ((o.r || 1) + r) ** 2
        )
          hit = true;
      });
      return !hit && env.free(q, { lot: 2.6, road: 0.4, node: 5.5, rail: 0.6, wet: 1.5 });
    };
    for (const s of sb)
      for (const a of s.areas || []) {
        if (
          !['station', 'square', 'civic', 'market', 'hall'].includes(a.kind) ||
          !Number.isFinite(a.x + a.z) ||
          !this.ctx.inRegion(a.x, a.z)
        )
          continue;
        const rng = new Rng(hashN(round(a.x), round(a.z), 821)),
          B = env.block(a.x, a.z);
        if (!B) continue;
        const yaw = rng.pick([0, 1, 2, 3]) * (PI / 2) + 0.0,
          want = rng.i(2, 5);
        let n = 0;
        const ring = env.ground[B.i],
          X = [];
        for (let i = 0; i + 5 < ring.p.length && i < 60; i += 3)
          X.push([
            atan2(ring.p[i + 3] - ring.p[i], ring.p[i + 4] - ring.p[i + 1]),
            hypot(ring.p[i + 3] - ring.p[i], ring.p[i + 4] - ring.p[i + 1]),
          ]);
        X.sort((p, q) => q[1] - p[1]);
        const y0 = (X[0]?.[0] || 0) + yaw,
          ux = Math.sin(y0),
          uz = Math.cos(y0);
        for (let t = 0; t < 160 && n < want; t++) {
          const van = n === 0,
            x = a.x + rng.f(-46, 46),
            z = a.z + rng.f(-46, 46),
            q = rect(x, z, ux, uz, van ? 3.2 : 1.6, van ? 2.7 : 2.3);
          if (!free(q, 0.6)) continue;
          const [lo, hi] = env.relief(q);
          if (hi - lo > 0.07 || env.block(x, z)?.i !== B.i || env.walkway(x, z, 6) || this.roof(q, hi + 3.3)) continue;
          n++;
          const o = { x, z, r: van ? 3.6 : 2.7 };
          P.insert(o, x - 8, z - 8, x + 8, z + 8);
          this.out.kerbside.push({
            x: cm(x),
            z: cm(z),
            y: r4(lo),
            g: 0,
            yaw: r4(y0),
            h: 0,
            k: 'plaza',
            L: van ? 6.4 : 3.2,
            w: van ? 5.4 : 4.6,
            sw: 0,
            e: -1,
            sd: rng.i(0, 65535),
            i: van
              ? [
                  ['truck_food', 0, -0.9, 0, rng.i(0, 255)],
                  ['ks_menu', 2.3, 1.75, 1.3, 0],
                  ['ks_customer', 0.35, 1.7, -1.5, 0],
                  ['ks_customer_b', -0.5, 1.95, -1.7, 0],
                ]
              : [
                  ['ks_stall', 0, -0.9, 1.5708, rng.i(0, 255)],
                  [rng.pick(['ks_customer', 'ks_customer_b', 'ks_customer_c']), 0.3, 0.95, -1.6, 0],
                ],
          });
          this.count(van ? 'foodvan' : 'stall');
        }
      }
  }
}
