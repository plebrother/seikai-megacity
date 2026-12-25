// What a tile cannot see of the land along its railways: a piece of track reaches up to 100 m into the neighbouring tiles, whose streets and
// ground heights are not loaded with it. run(ctx) is a generator stage (after 55-blocks) that writes extras `railnear`, one item at a time either
//   { x, z, road: { id, w, swL, swR, med, st, lvl, p } }   part of a street of another tile close to the track (level crossings, columns that keep off the roadway)
//   { x, z, node: { id, y, poly } }                        a junction of another tile
//   { x, z, line, i0, g: [[left, middle, right], ...] }    ground heights at the own points of a piece, 10 m to the left, below, 10 m to the right
// near(items) is the reading side for the rail layer. Without these extras everything still works inside each tile.
import { SpatialGrid } from '../../core/geo.js';
import { lefts } from '../../core/ribbon.js';
import { tileOf } from '../../core/constants.js';
import { trackOffsets, kindOf, platforms } from './rail-geom.js';
import { Path } from './rail-path.js';
import { planYard } from './rail-yard.js';
import { lateral } from './rail-track.js';
import { BORE } from './rail-cross.js';

const SIDE = 10,
  r2 = (v) => Math.round(v * 100) / 100,
  r3 = (v) => Math.round(v * 1000) / 1000,
  key = (x, z) => tileOf(x) + tileOf(z) * 96;
export function collect({ edges, nodes, poly, height, pieces }) {
  const G = new SpatialGrid(60),
    out = [],
    seen = new Set();
  for (const pc of pieces) {
    if (pc.st === 'T' || pc.kind === 'metro') continue;
    const a = pc.pre ? 1 : 0,
      b = pc.p.length - (pc.post ? 1 : 0),
      k = key(pc.x, pc.z),
      tx = tileOf(pc.x),
      tz = tileOf(pc.z),
      N = lefts(pc.p),
      sta = (pc.sta || []).some((s) => s.c > -s.len / 2 - 20 && s.c < 220 + s.len / 2),
      r =
        Math.max(
          trackOffsets(pc.kind, pc.tracks)[0] + kindOf(pc.kind).out,
          sta ? Math.max(...pc.sta.map((s) => (s.width || 18) / 2 + 6)) : 0,
        ) + 9;
    const far = pc.p.slice(a, b).some((q) => {
      const u = q[0] + 24000 - tx * 500,
        v = q[2] + 24000 - tz * 500;
      return u < 12 || u > 488 || v < 12 || v > 488;
    });
    if (!far) continue;
    out.push({
      x: pc.x,
      z: pc.z,
      line: pc.line,
      i0: pc.i0,
      g: pc.p.slice(a, b).map((q, i) => {
        const n = N[a + i];
        return [SIDE, 0, -SIDE].map((d) => r2(height.at(q[0] + n[0] * d, q[2] + n[1] * d)));
      }),
    });
    for (let i = 1; i < pc.p.length; i++) {
      const p = pc.p[i - 1],
        q = pc.p[i];
      G.insert(
        { p, q, r, k, x: pc.x, z: pc.z },
        Math.min(p[0], q[0]) - r,
        Math.min(p[2], q[2]) - r,
        Math.max(p[0], q[0]) + r,
        Math.max(p[2], q[2]) + r,
      );
    }
  }
  for (const e of edges) {
    if (!e || e.dead || e.st === 'T' || e.pts.length < 2) continue;
    const n = e.pts.length,
      m = e.pts[n >> 1],
      own = n === 2 ? key((e.pts[0][0] + e.pts[1][0]) / 2, (e.pts[0][2] + e.pts[1][2]) / 2) : key(m[0], m[2]),
      h = e.w / 2 + Math.max(e.swL || 0, e.swR || 0),
      hit = new Map();
    for (let i = 1; i < n; i++) {
      const p = e.pts[i - 1],
        q = e.pts[i];
      G.query(
        Math.min(p[0], q[0]) - h,
        Math.min(p[2], q[2]) - h,
        Math.max(p[0], q[0]) + h,
        Math.max(p[2], q[2]) + h,
        (s) => {
          if (s.k === own) return;
          const o = hit.get(s.k);
          if (!o) hit.set(s.k, { s, a: i - 1, b: i });
          else {
            o.a = Math.min(o.a, i - 1);
            o.b = Math.max(o.b, i);
          }
        },
      );
    }
    for (const [k, { s, a, b }] of hit) {
      if (seen.has(e.id + ':' + k)) continue;
      seen.add(e.id + ':' + k);
      out.push({
        x: s.x,
        z: s.z,
        road: {
          id: e.id,
          w: r2(e.w),
          swL: r2(e.swL || 0),
          swR: r2(e.swR || 0),
          med: r2(e.med || 0),
          st: e.st,
          lvl: e.lvl,
          p: e.pts.slice(Math.max(0, a - 1), b + 2).map((q) => [r3(q[0]), r3(q[1]), r3(q[2])]),
        },
      });
    }
  }
  for (const q of nodes) {
    const own = key(q.x, q.z),
      hit = new Set();
    G.query(q.x - 14, q.z - 14, q.x + 14, q.z + 14, (s) => {
      if (s.k === own || hit.has(s.k)) return;
      hit.add(s.k);
      const P = poly(q.id);
      if (P?.length > 2)
        out.push({ x: s.x, z: s.z, node: { id: q.id, y: r3(q.y), poly: P.map((v) => [r3(v[0]), r3(v[1])]) } });
    });
  }
  return out;
}
/** Terrain cut-outs along the railway, extras `holes`: [{ x, z, poly }] once per tile they touch. The terrain has a point every 10 m, so beside retaining
 *  walls and above tunnel mouths it would stand in the track. The rim of a cut lies under the coping of the wall or inside the shell of the tunnel. */
export function holes(pieces, height) {
  const o = [],
    put = (poly) => {
      let x0 = 1e9,
        z0 = 1e9,
        x1 = -1e9,
        z1 = -1e9;
      for (const [x, z] of poly) {
        x0 = Math.min(x0, x);
        x1 = Math.max(x1, x);
        z0 = Math.min(z0, z);
        z1 = Math.max(z1, z);
      }
      const p = poly.map((q) => [r2(q[0]), r2(q[1])]);
      for (let j = tileOf(z0 - 1); j <= tileOf(z1 + 1); j++)
        for (let i = tileOf(x0 - 1); i <= tileOf(x1 + 1); i++)
          o.push({ x: i * 500 - 23750, z: j * 500 - 23750, poly: p });
    },
    num = (f, r) => (typeof f === 'function' ? f(r) : f);
  for (const pc of pieces) {
    if ((pc.st !== 'G' && pc.st !== 'U') || pc.kind === 'tram' || pc.kind === 'metro' || pc.kind === 'monorail')
      continue;
    const P = new Path(pc);
    if (!P.ok) continue;
    const side = (s) => {
      const r = P.at(s, false),
        lat = lateral(P, s, s);
      let l = num(lat.wl, r),
        q = num(lat.wr, r);
      const st = P.station(s);
      if (st)
        for (const p of platforms(pc.kind, pc.tracks, st, r.L, r.R))
          if (p.side > 0) l = Math.max(l, p.hi);
          else if (p.side < 0) q = Math.max(q, -p.lo);
      return [l + 0.12, q + 0.12];
    };
    let run = null;
    const end = () => {
      if (!run) return;
      for (let i = 0; i < run.length - 1; i += 5) {
        const [a, b] = [run[i], run[Math.min(run.length - 1, i + 5)]],
          [l0, r0] = side(a),
          [l1, r1] = side(b),
          v = (s, d) => {
            const p = P.pt(s, d);
            return [p[0], p[2]];
          },
          l = Math.min(l0, l1),
          r = Math.min(r0, r1);
        put([v(a, l), v(b, l), v(b, -r), v(a, -r)]);
      }
      run = null;
    };
    const m = Math.max(1, Math.round((P.s1 - P.s0) / 2));
    for (let i = 0; i <= m; i++) {
      const s = P.s0 + ((P.s1 - P.s0) * i) / m,
        q = P.at(Math.min(s, P.s1 - 1e-3), false),
        [l, r] = side(Math.min(s, P.s1 - 1e-3));
      if (
        [-1, -0.66, -0.33, 0, 0.33, 0.66, 1].some((k) => {
          const d = k > 0 ? k * l : k * r;
          return height(q.x + q.nx * d, q.z + q.nz * d) > q.y - 0.72;
        })
      )
        (run ||= [Math.max(P.s0, s - 1)]).push(s);
      else end();
    }
    end();
    for (const e of [0, 1])
      if (pc.nb?.[e] === 'T') {
        const q = P.at(e ? P.s1 - 0.01 : P.s0 + 0.01),
          dir = e ? 1 : -1,
          lat = lateral(P, q.s, q.s),
          l = num(lat.wl, q) + 0.1 + BORE.wall / 2,
          r = num(lat.wr, q) + 0.1 + BORE.wall / 2,
          v = (d, t) => [q.x + q.nx * d + q.hx * dir * t, q.z + q.nz * d + q.hz * dir * t],
          Hr = BORE.crown(pc.kind) + BORE.roof - 0.15;
        let from = null;
        for (let t = 0.2; t <= BORE.depth + 0.01; t += 0.98) {
          const inside =
            t < BORE.depth - 0.9 &&
            [-1, -0.5, 0, 0.5, 1].some((k) => {
              const h = height(...v(k > 0 ? k * l : k * r, t)) - q.y;
              return h > -0.8 && h < Hr;
            });
          if (inside) from ??= t;
          else if (from !== null) {
            put([v(l, from), v(l, t), v(-r, t), v(-r, from)]);
            from = null;
          }
        }
      }
  }
  return o;
}
export async function run(ctx) {
  const g = ctx.readGraph('net.skt'),
    J = ctx.readPack('junctions.skt').arrays,
    T = ctx.height('terrain.f32');
  const pieces = ctx.readJSON('extras_rail.json'),
    cuts = holes(pieces, (x, z) => T.at(x, z));
  let others = [];
  try {
    others = ctx.readJSON('extras_holes.json').filter((q) => q.src !== 'rail');
  } catch {
    /* nobody else cuts the terrain */
  }
  ctx.writeExtras('holes', [...others, ...cuts.map((q) => ({ ...q, src: 'rail' }))]);
  ctx.log('terrain cut-outs of the railway:', cuts.length);
  const items = collect({
    edges: g.edges,
    nodes: g.nodes,
    height: T,
    pieces,
    poly: (i) => {
      const o = [];
      for (let k = J.off[i]; k < J.off[i + 1]; k++) o.push([J.P[k * 2], J.P[k * 2 + 1]]);
      return o;
    },
  });
  let yards = [];
  try {
    yards = ctx.readJSON('extras_railyards.json') || [];
  } catch {
    /* no yards planned */
  }
  for (const y of yards) if (y.w && y.d && !y.p) items.push(...planYard(y, yards));
  ctx.writeExtras('railnear', items);
  ctx.log(
    'land along the railway:',
    items.filter((q) => q.road).length,
    'streets,',
    items.filter((q) => q.node).length,
    'junctions of other tiles',
  );
}
/** { roads, nodes, h(x, z) } from t.meta.railnear: h gives the ground beside a piece outside its own tile, or null. */
export function near(items = [], pieces = []) {
  const G = new SpatialGrid(60),
    by = new Map(pieces.map((p) => [p.line + ':' + p.i0, p]));
  for (const it of items) {
    const pc = it.g && by.get(it.line + ':' + it.i0);
    if (!pc) continue;
    const a = pc.pre ? 1 : 0,
      N = lefts(pc.p);
    for (let i = 1; i < it.g.length; i++) {
      const p = pc.p[a + i - 1],
        q = pc.p[a + i];
      G.insert(
        { p, q, n: N[a + i], g0: it.g[i - 1], g1: it.g[i] },
        Math.min(p[0], q[0]) - 34,
        Math.min(p[2], q[2]) - 34,
        Math.max(p[0], q[0]) + 34,
        Math.max(p[2], q[2]) + 34,
      );
    }
  }
  return {
    roads: items.filter((q) => q.road).map((q) => q.road),
    nodes: items.filter((q) => q.node).map((q) => q.node),
    h(x, z) {
      let best = 34,
        y = null;
      G.query(x, z, x, z, ({ p, q, g0, g1 }) => {
        const dx = q[0] - p[0],
          dz = q[2] - p[2],
          l2 = dx * dx + dz * dz || 1,
          t = Math.max(0, Math.min(1, ((x - p[0]) * dx + (z - p[2]) * dz) / l2)),
          ex = x - p[0] - dx * t,
          ez = z - p[2] - dz * t,
          d = Math.hypot(ex, ez);
        if (d >= best) return;
        best = d;
        const side = (ex * dz - ez * dx) / Math.sqrt(l2),
          k = Math.min(1, Math.abs(side) / SIDE),
          at = (g) => g[1] + (g[side > 0 ? 0 : 2] - g[1]) * k;
        y = at(g0) + (at(g1) - at(g0)) * t;
      });
      return y;
    },
  };
}
