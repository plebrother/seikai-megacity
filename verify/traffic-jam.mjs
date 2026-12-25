// Heads of the queues that do not move in one area of the simulation, with the reason: node verify/traffic-jam.mjs public/data x z minutes [stands longer than s] [x,z,radius]
import { simulate } from './lib/traffic-kernel.mjs';
if (process.env.ALIAS) console.log('ALIAS ' + process.env.ALIAS);
const [data, X, Z, mins, lim = 150, box] = process.argv.slice(2),
  Bx = box?.split(',').map(Number);
simulate(
  {
    name: 'x',
    x: +X,
    z: +Z,
    r: 1000,
    minutes: +mins,
    hour: 8.5,
    seed: 7,
    inspect: (sim, st) => {
      if (process.env.WHO) {
        globalThis.DBG = new Map(process.env.WHO.split(',').map((q) => [+q, null]));
        sim.step();
        for (const [k, v] of globalThis.DBG)
          console.log(
            k,
            JSON.stringify(v),
            'lead lane',
            v && v.lead >= 0
              ? (sim.lane[v.lead]?.conn ? 'conn n' + sim.lane[v.lead].node.id : 'edge ' + sim.lane[v.lead]?.e.id) +
                  ' s ' +
                  sim.s[v.lead].toFixed(1) +
                  ' len ' +
                  sim.lenA[v.lead]
              : '-',
          );
        return;
      }
      const S = [];
      for (let i = 0; i < 2500; i++)
        if (st[i] > +lim && (!Bx || Math.hypot(sim.pose[i * 12 + 6] - Bx[0], sim.pose[i * 12 + 8] - Bx[1]) < Bx[2]))
          S.push(i);
      console.log('stuck', S.length);
      const K = sim.path.length / 2500;
      let shown = 0;
      const desc = (l) =>
        l
          ? l.conn
            ? `conn n${l.node.id} ${l.arm}.${l.from.idx}>${l.outArm}.${l.to.idx}t${l.turn} len ${l.len.toFixed(0)}`
            : `edge ${l.e.id}${l.dir > 0 ? 'F' : 'B'}${l.idx} len ${l.len.toFixed(0)}`
          : '-';
      for (const i of S) {
        const l = sim.lane[i];
        let n = sim.ahead[i],
          gap = 1e9;
        if (n >= 0) {
          const k = n < 2500 ? n : n - 2500;
          gap = sim.sOf(n) - sim.lenA[k] - sim.s[i];
        }
        if (gap < (process.env.ALL ? -1 : 8)) continue;
        if (shown++ > 40) break;
        const p = Array.from({ length: 5 }, (_, k) => sim.path[i * K + k]),
          c = p.find((q) => q?.conn && q !== l),
          o = i * 12;
        const N = c?.node;
        console.log(
          `#${i} st ${st[i].toFixed(0)} wait ${sim.wait[i].toFixed(0)} len ${sim.lenA[i].toFixed(1)} at ${sim.pose[o + 6].toFixed(0)},${sim.pose[o + 8].toFixed(0)} on ${desc(l)} s ${sim.s[i].toFixed(1)} stop ${(l.stop || 0).toFixed(1)} want ${sim.want[i]} stopAt ${sim.stopAt[i].toFixed?.(0)} | next ${p.slice(1).map(desc).join(' > ')} gates ${JSON.stringify((l.gates || []).map((u) => [u.id, +u.s.toFixed(1), +u.s1.toFixed(1), sim.gateClosed(u.id)]))} | plan ${N?.plan ? 'sig ' + sim.sig(N, c.arm).toFixed(0) : 'no role ' + c?.from.role}`,
        );
        if (c) {
          const why = [];
          if (!sim.room(i, c))
            why.push(
              'no room: to.last ' +
                (c.to.last >= 0
                  ? `#${c.to.last % 2500} s ${sim.sOf(c.to.last).toFixed(1)} v ${sim.v[c.to.last % 2500].toFixed(1)} st ${st[c.to.last % 2500].toFixed(0)}`
                  : '-') +
                ` pend ${c.to.pend}`,
            );
          if (sim.coming(i, c, -(l.len - sim.s[i]))) why.push('coming');
          if (sim.met(i, c, -(l.len - sim.s[i]), -1, 1e9)) why.push('met');
          if (N.sv >= 0 && N.sv !== i) why.push(`sv #${N.sv} st ${st[N.sv].toFixed(0)}`);
          if (c.to.tight) why.push('tight');
          if (!sim.fits(i, c.to)) why.push('does not fit behind');
          for (let q = c.g; q >= 0; q = sim.gN[q]) if (sim.gH[q] < 1e9) why.push('held on c by #' + ((q / 3) | 0));
          for (const f of c.conf)
            for (let q = f.o.g; q >= 0; q = sim.gN[q]) {
              const k = (q / 3) | 0;
              if (k !== i)
                why.push(
                  `#${k} has ${desc(f.o)} gS ${sim.gS[q].toFixed(0)} hold ${sim.gH[q] < 1e9 ? sim.gH[q].toFixed(0) : '-'} st ${st[k].toFixed(0)}${f.sib ? ' sib' : ''}`,
                );
            }
          console.log('     why:', why.slice(0, 7).join(' ; ') || 'nothing found');
        }
      }
    },
  },
  { data },
);
