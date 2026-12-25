// Outlines of the land between the streets. Shared by stage 50 (corner lines), stage 55 (blocks) and the bake (arms, joint normals).
import { ROADS as R } from '../../core/constants.js';
import { edgeRibbon, off3 } from '../../core/ribbon.js';

/** Streets that bound blocks: level 0, not in a tunnel or on a viaduct. */
export const bounds = (e) => !e.dead && e.lvl === 0 && e.cls >= R.TRUNK && e.st !== 'T' && e.st !== 'V';
const r6 = (v) => Math.round(v * 1e6) / 1e6;
/** Arms of a node in the order of node.edges, as core/junction.js wants them. */
export const armsOf = (g, q) =>
  q.edges.map((ei) => {
    const e = g.edges[ei],
      st = e.a === q.id,
      a = st ? e.pts[0] : e.pts[e.pts.length - 1],
      b = st ? e.pts[1] : e.pts[e.pts.length - 2],
      l = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1;
    return {
      e: ei,
      end: st ? 0 : 1,
      dx: r6((b[0] - a[0]) / l),
      dz: r6((b[2] - a[2]) / l),
      w: e.w,
      swL: st ? e.swL : e.swR,
      swR: st ? e.swR : e.swL,
      t: st ? e.ta : e.tb,
      cls: e.cls,
      li: st ? e.lb : e.lf,
      lo: st ? e.lf : e.lb,
      med: e.med,
      st: e.st,
      ...(e.lvl ? { lvl: e.lvl } : {}),
    };
  });
/** Left normal both ribbons use at a plain joint of two edges (no junction polygon), so that they end on the same line. */
export function jointNormal(g, e, st) {
  const q = g.nodes[st ? e.a : e.b];
  if (q.edges.length !== 2 || (st ? e.ta : e.tb) > 0) return undefined;
  const o = g.edges[q.edges[0] === e.id ? q.edges[1] : q.edges[0]],
    u = (f, s) => {
      const p = f.pts,
        a = s ? p[0] : p[p.length - 1],
        b = s ? p[1] : p[p.length - 2],
        l = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1;
      return [(b[0] - a[0]) / l, (b[2] - a[2]) / l];
    },
    A = u(e, st),
    B = u(o, o.a === q.id),
    dx = (A[0] - B[0]) * (st ? 1 : -1),
    dz = (A[1] - B[1]) * (st ? 1 : -1),
    l = Math.hypot(dx, dz);
  return l > 0.2 ? [Math.round((dz / l) * 1e5) / 1e5, Math.round((-dx / l) * 1e5) / 1e5] : undefined;
}
/** Lot side of every corner of a junction layout. Result by arm (input order): points between this arm and the next one (ascending angle),
 *  ordered from the next arm back to this one, without the ribbon ends. */
export function cornerPaths(L) {
  const o = L.arms.map(() => null),
    Bn = L.bend;
  if (Bn) {
    const { rows, a, b } = Bn,
      side = (g, u, v) =>
        rows.map((p) => {
          const d = (u + (v - u) * p[4]) * g;
          return [p[0] + p[2] * d, p[1] + p[3] * d];
        });
    o[a.i] = side(1, a.WR, b.WL).reverse().slice(1, -1);
    o[b.i] = side(-1, a.WL, b.WR).slice(1, -1);
    return o;
  }
  if (!L.poly.length) return o;
  for (const q of L.corners) {
    const walk = q.WA > q.hA || q.WB > q.hB;
    o[q.a.i] =
      q.kind === 'bad'
        ? []
        : q.kind === 'fillet'
          ? walk
            ? [q.apex]
            : q.path(0, 0).slice(1, -1).reverse()
          : q.outer.slice(1, -1).reverse();
  }
  return o;
}

/** Walks around every face of the street network along the outer lines of sidewalks and kerbs.
 *  J: arrays of junctions.skt. Returns [{ p: [[x, z, y]...], lab: [edge id or -1 per segment] , area }], positive area = land with the interior on the
 *  left in (x,z), negative = outside of a separate piece of network. y is the road surface height. */
export function traceFaces(g, J, use = bounds) {
  const E = g.edges,
    on = new Uint8Array(E.length),
    out = g.nodes.map(() => null),
    pos = new Int32Array(E.length * 2).fill(-1),
    slot = new Int32Array(E.length * 2).fill(-1);
  for (const e of E) if (use(e) && e.a !== e.b) on[e.id] = 1;
  for (const q of g.nodes) {
    const l = [];
    q.edges.forEach((i, k) => {
      if (!on[i]) return;
      const e = E[i],
        st = e.a === q.id,
        a = st ? e.pts[0] : e.pts[e.pts.length - 1],
        b = st ? e.pts[1] : e.pts[e.pts.length - 2],
        h = i * 2 + (st ? 0 : 1);
      slot[h] = k;
      l.push([Math.atan2(b[2] - a[2], b[0] - a[0]), h]);
    });
    l.sort((a, b) => a[0] - b[0] || slot[a[1]] - slot[b[1]]);
    l.forEach((v, k) => {
      pos[v[1]] = k;
    });
    out[q.id] = l.map((v) => v[1]);
  }
  const line = (h) => {
    const e = E[h >> 1],
      fw = !(h & 1),
      rb = edgeRibbon({ p: e.pts, ta: e.ta, tb: e.tb, ja: jointNormal(g, e, true), jb: jointNormal(g, e, false) });
    if (!rb) return [];
    const d = fw ? -(e.w / 2 + e.swR) : e.w / 2 + e.swL,
      o = rb.p.map((_, i) => {
        const v = off3(rb.p, rb.n, i, d);
        return [v[0], v[2], v[1]];
      });
    return fw ? o : o.reverse();
  };
  const seen = new Uint8Array(E.length * 2),
    F = [];
  for (let h0 = 0; h0 < seen.length; h0++) {
    if (!on[h0 >> 1] || seen[h0]) continue;
    const p = [],
      lab = [];
    let h = h0;
    do {
      seen[h] = 1;
      const e = E[h >> 1],
        v = g.nodes[h & 1 ? e.a : e.b],
        l = out[v.id],
        k = pos[h ^ 1],
        n = l[(k + l.length - 1) % l.length],
        L = line(h);
      L.forEach((q, i) => {
        p.push(q);
        lab.push(i < L.length - 1 ? e.id : -1);
      });
      const all = l.length === v.edges.length,
        c = J.aoff[v.id] + slot[n];
      if (all)
        for (let i = J.coff[c]; i < J.coff[c + 1]; i++) {
          p.push([J.C[i * 2], J.C[i * 2 + 1], v.y]);
          lab.push(-1);
        }
      h = n;
    } while (h !== h0);
    let A = 0;
    for (let i = 0; i < p.length; i++) {
      const a = p[i],
        b = p[(i + 1) % p.length];
      A += a[0] * b[1] - b[0] * a[1];
    }
    F.push({ p, lab, area: A / 2 });
  }
  return F;
}
