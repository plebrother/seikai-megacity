// Trams run in the street. Where the road lies higher than the tram line the rail layer lifts the paving of the tracks to the road
// (tramTrack in src/layers/rail-cross.js); the same lift is worked out here from the road network of the streamed tiles.
import { inPoly } from '../../core/geo.js';
import { TILE } from '../../core/constants.js';

/** Height of the street (sidewalks included) at a point, null beside it. Same rule as roadAt in src/layers/rail.js. */
export function streetAt(net, x, z, yMax) {
  for (const n of net.nodes || [])
    if (n.poly?.length > 2 && n.y < yMax && Math.abs(n.x - x) < 60 && Math.abs(n.z - z) < 60 && inPoly(n.poly, x, z))
      return n.y;
  let best = null,
    bd = 1e9;
  for (const e of net.edges || []) {
    if (e.st === 'T' || !Array.isArray(e.p)) continue;
    const h = (e.w || 6) / 2 + Math.max(e.swL || 0, e.swR || 0);
    for (let i = 1; i < e.p.length; i++) {
      const p = e.p[i - 1],
        q = e.p[i],
        dx = q[0] - p[0],
        dz = q[2] - p[2],
        k = Math.max(0, Math.min(1, ((x - p[0]) * dx + (z - p[2]) * dz) / (dx * dx + dz * dz || 1))),
        d = Math.hypot(x - p[0] - dx * k, z - p[2] - dz * k),
        y = p[1] + (q[1] - p[1]) * k;
      if (d < h && d < bd && y < yMax) {
        bd = d;
        best = y;
      }
    }
  }
  return best;
}
export class StreetLift {
  /** ops: the tram lines of the network. The points of a tile are worked out once, when its first cell is shown. */
  constructor(app, ops) {
    const todo = new Map(),
      q = [0, 0, 0],
      tile = (tx, tz) => tx * 1000 + tz;
    for (const op of ops) {
      const { S, n } = op.path;
      op.raise = [];
      for (let i = 0; i < n - 1; i++) {
        // the same points as Path.run(.., 5) in src/layers/rail-path.js
        const m = Math.max(1, Math.ceil((S[i + 1] - S[i]) / 5 - 0.01)),
          R = new Float32Array(m + 1);
        op.raise.push(R);
        for (let k = 0; k <= m; k++) {
          const s = S[i] + ((S[i + 1] - S[i]) * k) / m;
          op.path.at(s, 0, q);
          const id = tile(Math.floor((q[0] + 24000) / TILE), Math.floor((q[2] + 24000) / TILE));
          if (!todo.has(id)) todo.set(id, []);
          todo.get(id).push({ op, s, R, k });
        }
      }
    }
    if (todo.size)
      app.tiles?.onCell?.((ev, c) => {
        const id = tile(c.tx, c.tz),
          net = c.data?.net,
          l = net && todo.get(id);
        if (!l) return;
        todo.delete(id);
        for (const p of l) p.R[p.k] = StreetLift.sample(p.op, p.s, net);
      });
  }
  static sample(op, s, net) {
    const q = [0, 0, 0];
    let v = -Infinity;
    for (const t of op.tracks) {
      op.path.at(s, t.off(s), q);
      const y = streetAt(net, q[0], q[2], q[1] + 2.5);
      if (y !== null) v = Math.max(v, y - q[1]);
    }
    return v === -Infinity ? 0 : v;
  }
}
