// Stage 82: toll plazas on the main line and the bays of the parking areas. In: net.skt, buildings.skt, terrain.f32, extras tolls / parkareas / rail / skywalks. Out: the same net.skt and extras_tolls.json with
//   edge.x.plaza { s, w, a, t, p: [[s, [d, x, z, y], ...], ...] }  the deck of a carriageway is w metres wider on its left side: full width from s - a to s + a, tapers of t metres before and behind it,
//                 p = piers: arc position, then per column the distance from the old border of the deck, the place and the height of the ground. The field op opens the parapet along the whole edge; src/layers/tollgates.js draws deck, piers, parapet, lamps and gate.
//   edge.x.pk = [] on the wide edges of parking areas: the roads layer paints no kerb bays there, tollgates.js paints the bays itself.
//   tolls with main: 1 moved to that place, with plaza: 1. A route without a free place keeps its gate over two lanes. Runs again on its own output without harm.
import { ROADS as R } from '../../core/constants.js';
import { SpatialGrid } from '../../core/geo.js';
import { len3 } from '../../core/ribbon.js';
import { pointOn } from '../../core/lanes.js';

const W = 9.45,
  A = 23,
  T = 34,
  DEPTH = 2.6,
  r2 = (v) => Math.round(v * 100) / 100,
  r4 = (v) => Math.round(v * 1e4) / 1e4;
export const shift = (q, s) => q.w * Math.max(0, Math.min(1, (q.a + q.t - Math.abs(s - q.s)) / q.t));
export async function run(ctx) {
  if (!ctx.has('net.skt') || !ctx.has('buildings.skt') || !ctx.has('extras_tolls.json'))
    return ctx.log('no network, buildings or toll gates yet: nothing to do');
  const g = ctx.readGraph('net.skt'),
    read = (n) => {
      try {
        return ctx.readJSON(n);
      } catch {
        return [];
      }
    },
    tolls = read('extras_tolls.json'),
    H = ctx.height('terrain.f32'),
    F = ctx.readPack('buildings.skt').arrays.b_f32;
  let bays = 0;
  for (const e of g.edges)
    if (e.cls === R.RAMP && (e.x?.pl || 0) > 4 && (e.x?.pr || 0) > 4) {
      e.x.pk = [];
      bays++;
    }
  for (const e of g.edges)
    if (e.x?.plaza) {
      delete e.x.plaza;
      delete e.x.op;
    }
  ctx.log('network and lots read');
  // ---- edges that could carry a plaza: per gate name pairs of straight, level viaduct carriageways of the same route, outside the middle of the city
  const main = tolls.filter((q) => q.main),
    names = [...new Set(main.map((q) => q.name))],
    sites = new Map(),
    fast = g.edges.filter((e) => e.cls === R.EXPRESSWAY),
    CELL = 60,
    cells = new Set();
  for (const name of names) {
    const o = main.find((q) => q.name === name),
      L = [];
    sites.set(name, L);
    let route = null,
      d0 = 1e9;
    for (const e of fast)
      for (const v of e.pts) {
        const d = Math.hypot(v[0] - o.x, v[2] - o.z);
        if (d < d0) {
          d0 = d;
          route = e.name;
        }
      }
    for (const e of fast) {
      const f = g.edges[e.twin];
      if (
        e.name !== route ||
        !f ||
        f.id < e.id ||
        [e, f].some(
          (q) => q.st !== 'V' || q.lf !== 2 || q.lb || q.w !== o.w || q.x?.op?.length || len3(q.pts) < 2 * (A + T) + 6,
        )
      )
        continue;
      const a = e.pts[0],
        b = e.pts[e.pts.length - 1],
        len = len3(e.pts),
        m = pointOn(e.pts, len / 2),
        n = pointOn(f.pts, len3(f.pts) / 2),
        far = Math.hypot(m.x - o.x, m.z - o.z);
      if (
        far > 9000 ||
        Math.max(Math.abs(m.x), Math.abs(m.z)) > 22800 ||
        Math.hypot(m.x + 1350, m.z - 4900) < 0.8 * Math.hypot(o.x + 1350, o.z - 4900) ||
        !ctx.inRegion(m.x - 1, m.z - 1, m.x + 1, m.z + 1)
      )
        continue;
      const bow =
          Math.abs((m.x - a[0]) * (b[2] - a[2]) - (m.z - a[2]) * (b[0] - a[0])) / Math.hypot(b[0] - a[0], b[2] - a[2]),
        grade = Math.abs(b[1] - a[1]) / len;
      if (bow > 2.5 || grade > 0.022) continue;
      L.push({ e, f, m, n, far, v: far / 700 + bow * 0.5 + grade * 60 });
      for (const q of [e, f])
        for (let s = 0; s < len; s += 20) {
          const c = pointOn(q.pts, s),
            i = Math.floor(c.x / CELL),
            j = Math.floor(c.z / CELL);
          for (let u = -1; u < 2; u++) for (let v = -1; v < 2; v++) cells.add((i + u) * 4096 + j + v);
        }
    }
    L.sort((p, q) => p.v - q.v || p.e.id - q.e.id);
  }
  // ---- what stands beside them: lots with their tops, everything that is swept along a line
  const lots = new SpatialGrid(60),
    ways = new SpatialGrid(60),
    here = (x0, z0, x1, z1) => {
      for (let i = Math.floor(x0 / CELL); i <= Math.floor(x1 / CELL); i++)
        for (let j = Math.floor(z0 / CELL); j <= Math.floor(z1 / CELL); j++) if (cells.has(i * 4096 + j)) return true;
      return false;
    };
  for (let o = 0; o < F.length; o += 9) {
    const r = Math.hypot(F[o + 4], F[o + 5]) / 2,
      b = [F[o] - r, F[o + 2] - r, F[o] + r, F[o + 2] + r];
    if (here(...b)) lots.insert(o, ...b);
  }
  const way = (p, h, e) => {
    for (let i = 1; i < p.length; i++) {
      const a = p[i - 1],
        c = p[i],
        b = [Math.min(a[0], c[0]) - h, Math.min(a[2], c[2]) - h, Math.max(a[0], c[0]) + h, Math.max(a[2], c[2]) + h];
      if (here(...b)) ways.insert({ a, b: c, h, e }, ...b);
    }
  };
  for (const e of g.edges) if (e.st !== 'T') way(e.pts, e.w / 2 + Math.max(e.swL, e.swR), e);
  for (const q of read('extras_rail.json'))
    if (q.st !== 'T' && q.p?.length > 1) way(q.p, (q.tracks || 2) * 2.2 + 1, null);
  /** Things within r metres of (x, z): highest roof, and the lines with their height. */
  const lotTop = (x, z, r) => {
    let y = -1e9;
    lots.query(x - r, z - r, x + r, z + r, (o) => {
      const c = Math.cos(F[o + 3]),
        s = Math.sin(F[o + 3]),
        u = x - F[o],
        v = z - F[o + 2];
      if (Math.abs(u * c - v * s) < F[o + 4] / 2 + r && Math.abs(u * s + v * c) < F[o + 5] / 2 + r)
        y = Math.max(y, F[o + 1] + F[o + 6]);
    });
    return y;
  };
  const lines = (x, z, r, own, f) =>
    ways.query(x - r, z - r, x + r, z + r, (o) => {
      if (own.includes(o.e)) return;
      const dx = o.b[0] - o.a[0],
        dz = o.b[2] - o.a[2],
        q = dx * dx + dz * dz || 1,
        u = Math.max(0, Math.min(1, ((x - o.a[0]) * dx + (z - o.a[2]) * dz) / q));
      if (Math.hypot(x - o.a[0] - dx * u, z - o.a[2] - dz * u) < o.h + r) f(o.a[1] + (o.b[1] - o.a[1]) * u);
    });
  /** Judges the left side of edge e with the middle of the plaza at s: { cost, p } or null. */
  const side = (e, s, own) => {
    const q = { s, w: W, a: A, t: T },
      h = e.w / 2;
    let cost = 0;
    for (let k = s - A - T + 4; k <= s + A + T - 4; k += 5)
      for (let d = 1.5; d < shift(q, k) + 1.5; d += 2.7) {
        const c = pointOn(e.pts, k, h + d),
          low = c.y - DEPTH,
          free = low - H.at(c.x, c.z),
          top = lotTop(c.x, c.z, 1);
        if (free < 1.4 || top > low - 0.6 || (free < 5 && top > -1e8)) return null;
        let bad = false;
        lines(c.x, c.z, 0.8, own, (y) => {
          if (y > c.y - 7.8) bad = true;
          else cost += 0.35;
        });
        if (bad) return null;
        if (lotTop(c.x, c.z, 0.4) > -1e8) cost += 0.12;
      }
    const p = [];
    for (const k0 of [-A + 2, 0, A - 2]) {
      let best = null;
      for (const dk of [0, 2, -2, 4, -4, 6, -6, 8, -8, 10, -10])
        for (const [i, D] of [[2.9, 7.4], [5.1], [1.6, 8.2], [4.2, 8.2], [1.6, 6.4]].entries()) {
          const v = Math.abs(dk) + i * 3;
          if (best && v >= best.v) continue;
          const P = D.map((d) => ({ d, ...pointOn(e.pts, s + k0 + dk, h + d) }));
          let ok = true;
          for (const c of P) {
            if (lotTop(c.x, c.z, 1.2) > -1e8) ok = false;
            lines(c.x, c.z, 1.2, own, (y) => {
              if (y < c.y - 1) ok = false;
            });
          }
          if (ok) best = { v, r: [r2(s + k0 + dk), ...P.map((c) => [c.d, r2(c.x), r2(c.z), r2(H.at(c.x, c.z))])] };
        }
      if (!best) return null;
      p.push(best.r);
      cost += best.v * 0.1;
    }
    return { cost, p };
  };
  let made = 0;
  const out = tolls.filter((q) => !q.main);
  for (const name of names) {
    const old = main.filter((q) => q.name === name),
      o = old[0];
    let best = null;
    for (const { e, f, v } of sites.get(name)) {
      if (best && v >= best.v) break;
      const own = [e, f],
        L = len3(e.pts),
        K = len3(f.pts),
        room = Math.min(L, K) / 2 - A - T - 3;
      for (const u of [0, 15, -15, 30, -30]) {
        if (Math.abs(u) > room) continue;
        const P = side(e, L / 2 + u, own),
          Q = P && side(f, K / 2 - u, own);
        if (!Q) continue;
        const c = v + Math.abs(u) / 60 + (P.cost + Q.cost) * 0.12;
        if (!best || c < best.v)
          best = {
            v: c,
            u: [
              [e, L / 2 + u, P],
              [f, K / 2 - u, Q],
            ],
          };
      }
    }
    if (!best) {
      ctx.log(name, 'none of', sites.get(name).length, 'places is free for a wide plaza: gate over two lanes');
      out.push(...old.map(({ plaza, ...q }) => q));
      continue;
    }
    for (const [e, s, P] of best.u) {
      const m = pointOn(e.pts, s);
      e.x = { ...(e.x || {}), op: [[1, 0, r2(len3(e.pts) + 0.01)]], plaza: { s: r2(s), w: W, a: A, t: T, p: P.p } };
      out.push({
        x: r2(m.x),
        z: r2(m.z),
        y: r2(m.y),
        yaw: r4(Math.atan2(m.dx, m.dz)),
        lanes: 2,
        w: e.w,
        main: 1,
        plaza: 1,
        name,
      });
    }
    made++;
    const c = pointOn(best.u[0][0].pts, best.u[0][1]);
    ctx.log(
      name,
      'plaza at',
      c.x.toFixed(0),
      c.z.toFixed(0),
      Math.hypot(c.x - o.x, c.z - o.z).toFixed(0),
      'm from the old gate, value',
      best.v.toFixed(2),
    );
  }
  ctx.writeGraph('net.skt', g);
  ctx.writeExtras('tolls', out);
  ctx.log('plazas', made, 'edges of parking areas', bays);
}
