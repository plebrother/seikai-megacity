// Worker side of stage 50. Jobs: { k: 'j' } junction trims for a batch of nodes, { k: 'l' } final junction polygons and corner lines from the baked trims,
// { k: 'h' } heights of one connected group of streets.
import { HM, ROADS as R } from '../../core/constants.js';
import { HeightField } from '../../core/heightfield.js';
import { computeJunction, junctionLayout } from '../../core/junction.js';
import { cornerPaths } from './netfaces.mjs';
import { Relax } from './relax.mjs';
let S = null;
export function init(sh) {
  if (sh?.T) S = { H: new HeightField(sh.T, HM.n, HM.res), W: sh.W, WL: sh.WL, LOW: sh.LOW };
}
const hi = (x, z) =>
  Math.max(0, Math.min(HM.n - 1, Math.round((z + 24000) / 10))) * HM.n +
  Math.max(0, Math.min(HM.n - 1, Math.round((x + 24000) / 10)));
/** Highest grade a street may have, by class (design value of the generator; validators allow a little more). */
export const GMAX = {
  [R.TRUNK]: 0.055,
  [R.BOULEVARD]: 0.055,
  [R.AVENUE]: 0.065,
  [R.COLLECTOR]: 0.08,
  [R.STREET]: 0.105,
  [R.LANE]: 0.13,
  [R.ALLEY]: 0.155,
  [R.MOUNTAIN]: 0.1,
  [R.INDUSTRIAL]: 0.05,
  [R.PEDESTRIAN]: 0.08,
  [R.STAIR]: 0.5,
  [R.SERVICE]: 0.07,
};
export const ARM = 10,
  NODE = 7; // numbers per arm: dx dz hw swL swR cls li lo med max; per node: x z ctrl kind scramble turn arms
export function job(j) {
  return j.k === 'j' ? junctions(j) : j.k === 'l' ? layouts(j) : heights(j);
}
const unpack = (N, A, i, q) => {
  const o = i * NODE,
    arms = [];
  for (let k = 0; k < N[o + 6]; k++) {
    const a = (q + k) * ARM;
    arms.push({
      id: k,
      dx: A[a],
      dz: A[a + 1],
      hw: A[a + 2],
      swL: A[a + 3],
      swR: A[a + 4],
      cls: A[a + 5],
      li: A[a + 6],
      lo: A[a + 7],
      med: A[a + 8],
      max: A[a + 9],
      t: A[a + 9],
    });
  }
  return [{ x: N[o], z: N[o + 1], ctrl: N[o + 2], kind: N[o + 3], scramble: N[o + 4], turn: N[o + 5] }, arms];
};
function junctions({ N, A, plan = false }) {
  const n = N.length / NODE,
    t = new Float32Array(A.length / ARM),
    ap = new Uint8Array(t.length);
  let q = 0,
    tight = 0,
    bad = 0;
  for (let i = 0; i < n; i++) {
    const [node, arms] = unpack(N, A, i, q),
      r = computeJunction(node, arms, { plan });
    arms.forEach((_, k) => {
      t[q + k] = r.trims[k];
      ap[q + k] = r.approach[k] || 0;
      if (!(r.trims[k] >= 0)) {
        bad++;
        t[q + k] = 0;
      }
    });
    tight += r.tight.length;
    q += arms.length;
  }
  return { t, ap, tight, bad };
}
/** off / P: polygon per node. coff / C: per arm the lot side of the corner between this arm and the next one (ascending angle), from the next arm back to this one. */
function layouts({ N, A }) {
  const n = N.length / NODE,
    off = new Uint32Array(n + 1),
    P = [],
    coff = new Uint32Array(A.length / ARM + 1),
    C = [];
  let q = 0;
  for (let i = 0; i < n; i++) {
    const [node, arms] = unpack(N, A, i, q),
      L = junctionLayout(node, arms),
      c = cornerPaths(L);
    for (const p of L.poly) P.push(p[0], p[1]);
    off[i + 1] = P.length / 2;
    arms.forEach((_, k) => {
      for (const p of c[k] || []) C.push(p[0], p[1]);
      coff[q + k + 1] = C.length / 2;
    });
    q += arms.length;
  }
  return { off, P: Float64Array.from(P), coff, C: Float64Array.from(C) };
}
/** nodes: { x, z, y (NaN = free), w } flat [x,z,y,w]; edges: { a, b, cls, p: flat [x,z,y?..], ta, tb, keep }. Between a node and its trim the road is level, so the
 *  slope only starts at the trim. Returns heights of the nodes and of every edge point. */
function heights({ N, E, it = 220 }) {
  const { H, W, WL, LOW } = S,
    sm = (x, z) => {
      const c = H.at(x, z),
        q = (u, v) => (W[hi(u, v)] ? c : H.at(u, v));
      return (c * 2 + q(x + 14, z) + q(x - 14, z) + q(x, z + 14) + q(x, z - 14)) / 6;
    },
    /* the bed of the sea or of a canal does not count */ r = new Relax(),
    n = N.length / 4;
  const wat = (x, z) => {
      const k = hi(x, z),
        w = W[k];
      if (!w) return null;
      const l = WL[k] || 0;
      if (w === 2)
        for (const [a, b] of [
          [14, 0],
          [0, 14],
          [10, 10],
          [10, -10],
        ])
          if (!W[hi(x + a, z + b)] && !W[hi(x - a, z - b)])
            return {
              lo: Math.max(
                LOW ? LOW[k] : -1e9,
                Math.min(l + 5.9, Math.max(l + 3.7, Math.max(H.at(x + a, z + b), H.at(x - a, z - b)) + 1.9)),
              ),
            };
      return { lo: Math.max(LOW ? LOW[k] : -1e9, l + (w === 2 ? 5.9 : 3.9)) };
    },
    deep = (x, z) => {
      const k = hi(x, z);
      return W[k] && LOW && LOW[k] > -1e8 ? { lo: LOW[k] } : null;
    };
  // on dry land: above the spring tide in the low districts, and above the water of a lake or moat close by, whose bank would sink with the road
  const dry = (x, z) => {
    const k = hi(x, z);
    if (W[k]) return null;
    let t = H.at(x, z),
      lo = -1e9;
    for (const [a, b] of [
      [14, 0],
      [-14, 0],
      [0, 14],
      [0, -14],
    ])
      if (!W[hi(x + a, z + b)]) t = Math.max(t, H.at(x + a, z + b));
    if (t < 8) lo = Math.min(2.3, t);
    for (let b = -3; b <= 3; b++)
      for (let a = -3; a <= 3; a++) {
        const q = k + b * HM.n + a;
        if (W[q] === 3 && t > WL[q] - 1.5 && WL[q] + 0.8 > lo) lo = WL[q] + 0.8;
      }
    return lo > -1e8 ? { lo } : null;
  }; // a brook: 0.6 m free above its banks, a river: above the dikes
  for (let i = 0; i < n; i++) {
    const o = i * 4,
      x = N[o],
      z = N[o + 1],
      y = N[o + 2];
    if (y === y) r.add(y, { fix: N[o + 3] >= 1, w: N[o + 3], ...(deep(x, z) || dry(x, z)) });
    else {
      const b = wat(x, z) || dry(x, z);
      r.add(b ? Math.max(b.lo, W[hi(x, z)] ? -1e9 : sm(x, z) + 0.12) : sm(x, z) + 0.12, { w: 0.07, ...b });
    }
  }
  const ids = E.map((e) => {
    const p = e.p,
      m = p.length / 3,
      id = new Int32Array(m),
      s = new Float64Array(m);
    for (let i = 1; i < m; i++) s[i] = s[i - 1] + Math.hypot(p[i * 3] - p[i * 3 - 3], p[i * 3 + 1] - p[i * 3 - 2]);
    const L = s[m - 1],
      g = Math.min(e.lim || 9, GMAX[e.cls] ?? 0.1),
      u = (i) => Math.max(0, Math.min(L - e.ta - e.tb, s[i] - e.ta));
    let last = e.a,
      lu = 0;
    for (let i = 0; i < m; i++) {
      if (s[i] <= e.ta + 0.02) {
        id[i] = e.a;
        continue;
      }
      if (s[i] >= L - e.tb - 0.02) {
        id[i] = e.b;
        continue;
      }
      const x = p[i * 3],
        z = p[i * 3 + 1],
        y = p[i * 3 + 2],
        wt = W[hi(x, z)],
        b = e.keep ? (e.hold ? null : deep(x, z) || dry(x, z)) : wat(x, z) || dry(x, z),
        q = e.pin?.find((v) => s[i] > v[0] - 0.05 && s[i] < v[1] + 0.05);
      id[i] = q
        ? r.add(q[2], { fix: true, w: 1 })
        : r.add(e.keep ? y : b && wt ? b.lo : sm(x, z) + 0.12, {
            fix: !!e.hold && e.keep > 0,
            w: e.keep || 0.05,
            ...b,
          });
      r.link(last, id[i], u(i) - lu, g);
      last = id[i];
      lu = u(i);
    }
    r.link(last, e.b, Math.max(0.5, L - e.ta - e.tb - lu), g);
    return id;
  });
  const { y, over } = r.solve(it);
  return {
    ny: Float64Array.from(y.subarray(0, n)),
    ey: ids.map((id) => Float32Array.from(id, (k) => y[k])),
    over,
    links: r.A.length,
  };
}
