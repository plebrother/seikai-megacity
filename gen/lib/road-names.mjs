// Names of main roads change at junctions only. In: road graph with small streets. Used by stage 40 once the streets hang on the main roads.
// Two roads far apart never have the same name.
import { ROADS as R } from '../../core/constants.js';
/** Where a main road changes its name at a mere point of the line, the shorter of the two stretches up to the next junction takes the name of the other one. A big bridge keeps its own name.
 *  Returns the number of places changed. */
export function evenNames(g) {
  const E = g.edges,
    N = g.nodes,
    main = (e) => !e.dead && e.cls >= R.TRUNK && !e.dist && !e.x?.foot && e.name >= 0,
    other = (e, v) => (e.a === v ? e.b : e.a),
    bridge = (e) => /桥$/.test(g.names[e.name] || '');
  let made = 0;
  /** the road from node v over edge e up to the next junction: { l: edges, L: metres, end: node, next: main road that goes on there } */
  const run = (v, e) => {
    const l = [e];
    let L = g.length(e),
      w = other(e, v);
    while (N[w].edges.length === 2 && l.length < 400) {
      const f = E[N[w].edges.find((i) => i !== l[l.length - 1].id)];
      if (!f || !main(f) || f.name !== e.name || f === e) break;
      l.push(f);
      L += g.length(f);
      w = other(f, w);
    }
    return { l, L, end: w };
  };
  /** name n on so many arms of the junction at the end of a stretch */ const arms = (r, n) =>
    N[r.end].edges.filter((i) => !r.l.includes(E[i]) && main(E[i]) && E[i].name === n).length;
  for (let pass = 0; pass < 6; pass++) {
    let n = 0;
    for (const v of N) {
      if (v.edges.length !== 2) continue;
      const [a, b] = v.edges.map((i) => E[i]);
      if (a === b || !main(a) || !main(b) || a.name === b.name || bridge(a) || bridge(b)) continue;
      const A = run(v.id, a),
        B = run(v.id, b),
        pick = [
          [A, b.name],
          [B, a.name],
        ].sort((p, q) => Math.min(2, arms(p[0], p[1])) - Math.min(2, arms(q[0], q[1])) || p[0].L - q[0].L)[0];
      for (const e of pick[0].l) e.name = pick[1];
      n++;
    }
    made += n;
    if (!n) break;
  }
  // a road that forks keeps its name on the two arms that go straight on; the others are named after the side they lead to, up to the next junction
  for (const v of N) {
    if (v.edges.length < 3) continue;
    const by = new Map();
    for (const i of v.edges) if (main(E[i])) (by.get(E[i].name) || by.set(E[i].name, []).get(E[i].name)).push(E[i]);
    for (const [id, l] of by) {
      if (l.length < 3) continue;
      const D = l.map((e) => {
        const p = e.a === v.id ? e.pts : e.pts.slice().reverse(),
          q = p[Math.min(p.length - 1, 2)],
          d = Math.hypot(q[0] - v.x, q[2] - v.z) || 1;
        return [(q[0] - v.x) / d, (q[2] - v.z) / d];
      });
      let pair = [0, 1],
        c = 2;
      for (let i = 0; i < l.length; i++)
        for (let j = i + 1; j < l.length; j++) {
          const k = D[i][0] * D[j][0] + D[i][1] * D[j][1];
          if (k < c) {
            c = k;
            pair = [i, j];
          }
        }
      l.forEach((e, i) => {
        if (pair.includes(i)) return;
        const [x, z] = D[i],
          own = g.names[id],
          side =
            Math.abs(x) > Math.abs(z)
              ? [x > 0 ? '东' : '西', z > 0 ? '南' : '北']
              : [z > 0 ? '南' : '北', x > 0 ? '东' : '西'],
          name = [...side, '新', '支'].map((k) => k + own).find((n) => !g.nameIdx.has(n));
        if (!name) return;
        const k = g.nameId(name);
        for (const f of run(v.id, e).l) f.name = k;
        made++;
      });
    }
  }
  return made;
}
/** One name on two roads without connection, further apart than `far` metres: the smaller one is named after the side it lies on (西环状4号). Expressways keep their names. Returns the number of roads named anew. */
export function partNames(g, far = 1700) {
  const E = g.edges,
    N = g.nodes,
    by = new Map();
  let made = 0;
  for (const e of E)
    if (!e.dead && e.cls >= R.TRUNK && !e.dist && !e.x?.foot && e.name >= 0)
      (by.get(e.name) || by.set(e.name, []).get(e.name)).push(e);
  for (const [id, l] of [...by]) {
    const up = new Map(),
      at = (i) => {
        let r = i;
        while (up.get(r) !== r) r = up.get(r);
        up.set(i, r);
        return r;
      };
    for (const e of l) for (const v of [e.a, e.b]) if (!up.has(v)) up.set(v, v);
    for (const e of l) up.set(at(e.a), at(e.b));
    const C = new Map();
    for (const e of l) {
      const r = at(e.a),
        q = C.get(r) || { L: 0, e: [], v: new Set() };
      q.L += g.length(e);
      q.e.push(e);
      q.v.add(e.a).add(e.b);
      C.set(r, q);
    }
    if (C.size < 2) continue;
    const mid = (q) => {
        let x = 0,
          z = 0;
        for (const v of q.v) {
          x += N[v].x;
          z += N[v].z;
        }
        return [x / q.v.size, z / q.v.size];
      },
      near = (a, b) => {
        for (const v of a.v) for (const w of b.v) if (Math.hypot(N[v].x - N[w].x, N[v].z - N[w].z) <= far) return true;
        return false;
      };
    // groups of pieces that belong together: each within reach of the next
    const G = [];
    for (const q of [...C.values()].sort((a, b) => b.L - a.L)) {
      const m = G.filter((o) => o.some((r) => near(r, q))),
        o = [q, ...m.flat()];
      for (const r of m) G.splice(G.indexOf(r), 1);
      G.push(o);
    }
    if (G.length < 2) continue;
    const size = (o) => o.reduce((t, q) => t + q.L, 0);
    G.sort((a, b) => size(b) - size(a));
    const c0 = mid(G[0][0]);
    for (const o of G.slice(1)) {
      const c = mid(o[0]),
        dx = c[0] - c0[0],
        dz = c[1] - c0[1],
        own = g.names[id],
        sides =
          Math.abs(dx) > Math.abs(dz)
            ? [dx > 0 ? '东' : '西', dz > 0 ? '南' : '北']
            : [dz > 0 ? '南' : '北', dx > 0 ? '东' : '西'],
        name = [...sides, '新'].map((k) => k + own).find((n) => !g.nameIdx.has(n));
      if (!name) continue;
      const k = g.nameId(name);
      for (const q of o) for (const e of q.e) e.name = k;
      made++;
    }
  }
  return made;
}
