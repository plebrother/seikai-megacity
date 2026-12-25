// Stage 52: coordinates the traffic signals along the main roads. In: net.skt, out: net.skt with ex.sg = [cycle, offset] at signalled nodes (read by signalPlan() of core/signals.js).
import { ROADS as R, NODE_CTRL as C } from '../../core/constants.js';
import { polyLen } from '../../core/geo.js';
import { armsOf } from '../lib/netfaces.mjs';
import { coordinate } from '../lib/signal-waves.mjs';
export async function run(ctx) {
  const g = ctx.readGraph('net.skt'),
    head = (a, b) => {
      const x = b[0] - a[0],
        z = b[2] - a[2],
        l = Math.hypot(x, z) || 1;
      return [x / l, z / l];
    };
  const roads = g.edges
    .filter((e) => !e.dead && e.lvl === 0 && ((e.cls >= R.TRUNK && e.cls <= R.COLLECTOR) || e.cls === R.INDUSTRIAL))
    .map((e) => {
      const p = e.pts,
        n = p.length - 1;
      return [
        e.id,
        e.a,
        e.b,
        e.cls,
        polyLen(p.map((q) => [q[0], q[2]])),
        e.lf,
        e.lb,
        head(p[0], p[1]),
        head(p[n], p[n - 1]),
      ];
    });
  let off = 0;
  for (const q of g.nodes)
    if (!q.dead && q.ctrl === C.SIGNAL && armsOf(g, q).filter((a) => a.li || a.lo).length < 3) {
      q.ctrl = C.NONE;
      if (q.ex?.sg) delete q.ex.sg;
      off++;
    } // a road that only meets a footpath needs no signals
  const nodes = g.nodes
    .filter((q) => !q.dead && q.ctrl === C.SIGNAL && q.edges.length > 2)
    .map((q) => ({ id: q.id, x: q.x, z: q.z, scramble: q.ex?.scramble, arms: armsOf(g, q) }));
  const o = coordinate(nodes, roads);
  for (const [id, sg] of o.sg) g.nodes[id].ex = { ...g.nodes[id].ex, sg };
  ctx.writeGraph('net.skt', g);
  ctx.log(
    `signals ${nodes.length}, taken away ${off} where no roads meet, links ${o.links}, against the wave in both directions ${(o.before * 100).toFixed(1)} % before, ${(o.after * 100).toFixed(1)} % after`,
  );
}
