// Junction records and lanes at a place: node verify/node-at.mjs public/data x z [radius]
import { load } from './lib/traffic-kernel.mjs';
import { LaneGraph } from '../core/lanegraph.js';
import { ROAD_LIST } from '../core/constants.js';
const [data, X, Z, r = 30] = process.argv.slice(2),
  T = (v) => Math.floor((+v + 24000) / 500),
  net = load(data, T(X) - 2, T(Z) - 2, T(X) + 2, T(Z) + 2),
  g = LaneGraph.from(net),
  E = new Map(net.edges.map((e) => [e.id, e]));
for (const n of net.nodes) {
  if (Math.hypot(n.x - X, n.z - Z) > +r) continue;
  const N = g.nodes.get(n.id);
  console.log(
    `node ${n.id} ${n.x.toFixed(1)},${n.z.toFixed(1)} y ${n.y?.toFixed(1)} c ${n.c} built ${!!N?.built} conns ${N?.conns.length} plan ${!!N?.plan} poly ${n.poly?.length || 0}`,
  );
  n.arms.forEach((a, k) => {
    const e = E.get(a.e),
      G = g.edges.get(a.e);
    let L = 0;
    if (e) for (let i = 1; i < e.p.length; i++) L += Math.hypot(e.p[i][0] - e.p[i - 1][0], e.p[i][2] - e.p[i - 1][2]);
    console.log(
      `   arm ${k} e ${a.e} ${ROAD_LIST[a.cls].key} st ${e?.st} w ${a.w} lf ${e?.lf} lb ${e?.lb} li ${a.li} lo ${a.lo} t ${a.t?.toFixed(1)} dir ${a.dx.toFixed(2)},${a.dz.toFixed(2)} L ${L.toFixed(0)} F ${G?.F.length} B ${G?.B.length} from ${N ? N.conns.filter((c) => c.arm === k).length : '-'} to ${N ? N.conns.filter((c) => c.outArm === k).length : '-'}`,
    );
  });
}
