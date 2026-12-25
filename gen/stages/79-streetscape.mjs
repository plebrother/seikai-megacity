// Stage 79: what the streets with a character and the places need to know beyond their own tile. Writes the extras
//   streetscape  one record per street edge (gates, continuity, free heights, water side, temple end), see src/layers/streetscape-geom.js
//   ssplace      single things on squares, station forecourts, green belts: { x, z, y, a: yaw, k: prop, r: radius, s: seed, t: tree in it }
//   sspave       paving plates { x, z, u, v: axis, w, d, y: [4 corner heights], c: colour }, sshedge { x, z, p: [[x, y, z]...], k: 1 wall }
//   sspipe       pipe racks { x, z, p: [[x, y, z]...] feet every 7 m, v, e: 1 begins, 2 ends }, sssiding { x, z, a, b, y: bed, g: lowest ground, v }
import { SpatialGrid } from '../../core/geo.js';
import { Env } from '../lib/footbridge-env.mjs';
import { plan, Over } from '../lib/streetscape-plan.mjs';
import { Places } from '../lib/streetscape-places.mjs';

const KEYS = ['streetscape', 'ssplace', 'sspave', 'sshedge', 'sspipe', 'sssiding'],
  HARD = 'WFQPAMCTS';
export async function run(ctx) {
  const t0 = performance.now(),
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
    out = Object.fromEntries(KEYS.map((k) => [k, []])),
    guard = (what, f) => {
      try {
        f();
      } catch (e) {
        ctx.log('streetscape:', what, 'left out:', e.message);
      }
    };
  const env = get(() => new Env(ctx), null);
  if (!env) {
    for (const k of KEYS) ctx.writeExtras(k, []);
    return ctx.log('streetscape: no streets yet');
  }
  const { g } = env,
    inR = (x, z) => ctx.inRegion(x, z);
  const boxes = [],
    near = (o) => Number.isFinite(o?.x + o?.z);
  for (const c of json('extras_sky_clear.json'))
    if (near(c))
      boxes.push({ x: c.cx ?? c.x, z: c.cz ?? c.z, yaw: c.yaw, w: c.w, d: c.d, y0: c.y0 ?? c.y ?? 0, y1: c.y1 });
  for (const c of json('extras_foot_clear.json'))
    if (near(c))
      boxes.push({ x: c.cx ?? c.x, z: c.cz ?? c.z, yaw: c.yaw, w: c.w, d: c.d, y0: c.y ?? c.y0 ?? 0, y1: c.y1 });
  for (const c of json('extras_wfkeep.json'))
    if (near(c)) boxes.push({ x: c.x, z: c.z, yaw: c.a, w: c.w, d: c.d, y0: -1e3 });
  const over = new Over({
      g,
      rail: json('extras_rail.json'),
      stations: json('extras_stations.json'),
      skywalks: json('extras_skywalks.json'),
      boxes,
    }),
    sb = json('superblocks.json'),
    areas = sb.flatMap((s) => s.areas || []);
  ctx.log('streetscape: data read', ((performance.now() - t0) / 1000).toFixed(1), 's');
  // ---- streets
  const wall = new SpatialGrid(40);
  for (const r of json('extras_wfront.json'))
    if (HARD.includes(r.t) && r.p?.length % 8 === 0) {
      let a = null;
      for (let i = 0; i < r.p.length; i += 8) {
        const b = [r.x + r.p[i] / 100, r.z + r.p[i + 1] / 100];
        if (a)
          wall.insert(
            { a, b },
            Math.min(a[0], b[0]) - 1,
            Math.min(a[1], b[1]) - 1,
            Math.max(a[0], b[0]) + 1,
            Math.max(a[1], b[1]) + 1,
          );
        a = b;
      }
    }
  const walled = (x, z) => {
    let h = false;
    wall.query(x - 4, z - 4, x + 4, z + 4, (s) => {
      const dx = s.b[0] - s.a[0],
        dz = s.b[1] - s.a[1],
        u = Math.max(0, Math.min(1, ((x - s.a[0]) * dx + (z - s.a[1]) * dz) / (dx * dx + dz * dz || 1)));
      if (Math.hypot(x - s.a[0] - dx * u, z - s.a[1] - dz * u) < 4) h = true;
    });
    return h;
  };
  const pt = (x, z) => ({ x, z, ux: 1, uz: 0, a: 0.1, b: 0.1 }),
    wetAt = (x, z) => env.wet(pt(x, z), 0.2),
    shut = (x, z) => env.lot(pt(x, z), 0.3) || env.road(pt(x, z), 0.5, (e) => e.lvl > 0);
  const shore = (p, L, h, at) => {
    let best = null;
    for (const side of [1, -1]) {
      const run = [];
      let n = 0,
        m = 0;
      for (let s = 1; s < L; s += 3) {
        m++;
        const q = at(p, s, side * h);
        let w = 0;
        for (const d of [2, 5, 9, 14, 20, 27]) {
          const v = at(p, s, side * (h + d));
          if (wetAt(v.x, v.z)) {
            w = d;
            break;
          }
          if (shut(v.x, v.z)) break;
        }
        if (!w) continue;
        n++;
        if (w > 9 || walled(q.x, q.z)) continue;
        const l = run[run.length - 1];
        if (l && s - l[1] < 3.6) l[1] = s;
        else run.push([s, s]);
      }
      if (n > 0.35 * m && (!best || n > best.n))
        best = {
          n,
          ws: side,
          wr: run.map(([a, b]) => [
            Math.round(Math.max(0, a - 1.5) * 10) / 10,
            Math.round(Math.min(L, b + 1.5) * 10) / 10,
          ]),
        };
    }
    if (!best) return null;
    const { n, ...r } = best;
    void n;
    if (!r.wr.length) delete r.wr;
    return r;
  };
  guard('streets', () => {
    out.streetscape = plan({
      g,
      over,
      zone: (x, z) => env.zone(x, z),
      district: (x, z) => env.dist?.at(x, z) ?? -1,
      areas,
      shore,
      inR,
      log: (...a) => ctx.log(...a),
    });
  });
  ctx.log('streetscape: streets', ((performance.now() - t0) / 1000).toFixed(1), 's');
  // ---- places
  const P = new Places(env, over),
    trees = new SpatialGrid(40);
  let n = 0,
    bare = 0;
  for (const s of sb)
    for (const a of s.areas || []) {
      const c = Number.isFinite(a.x) ? [a.x, a.z] : a.pts?.[0];
      if (!c || !(Number.isFinite(a.x) ? inR(a.x, a.z) : a.pts.some((p) => inR(p[0], p[1])))) continue;
      const k = a.kind === 'station' || a.kind === 'square' ? a.kind : a.role === 'square' ? 'civic' : a.type;
      guard(k, () => {
        if (k === 'station' || k === 'square' || k === 'civic') {
          n++;
          if (!P.square(a, k)) bare++;
        } else if (k === 'pipes') P.pipes(a.pts);
        else if (k === 'siding') P.sidings(a.pts);
        else if (k === 'belt') P.belt(a, () => false);
      });
    }
  void trees;
  guard('hedges', () => {
    for (let i = 0; i < env.ground.length; i++) {
      const q = env.ground[i];
      if (Math.hypot(q.x + 4350, q.z - 5450) > 820 && Math.hypot(q.x - 4500, q.z + 12600) > 1000) continue;
      if ((q.k !== 0 && q.k !== 4) || !inR(q.x, q.z)) continue;
      P.hedges(i);
    }
  });
  out.ssplace = P.items;
  out.sspave = P.pave;
  out.sshedge = P.hedge;
  out.sspipe = P.pipe;
  out.sssiding = P.siding;
  for (const k of KEYS)
    ctx.writeExtras(
      k,
      out[k].filter((o) => inR(o.x, o.z)),
    );
  ctx.log(
    'streetscape:',
    n,
    'squares, without anything',
    bare,
    '|',
    KEYS.map((k) => k + ' ' + out[k].length).join(', '),
    '|',
    JSON.stringify(P.n),
    '|',
    ((performance.now() - t0) / 1000).toFixed(1),
    's',
  );
}
