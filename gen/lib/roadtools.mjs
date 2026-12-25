// Tools shared by the road stages: slope aware routing, splitting edges by structure (ground, bridge, tunnel).
import { cut3, len3 } from '../../core/ribbon.js';
import { chaikin, resample } from '../../core/geo.js';
import { hashN } from '../../core/rng.js';
import { NODE_KIND as K } from '../../core/constants.js';

/** The alignment tool for roads in the hills: routeRoad() finds a course with its own height, hairpins and tunnels, serpentine() lays zigzags down a slope, fair() rounds curves to a smallest radius. */
export { routeRoad, serpentine } from './arterial-route.mjs';
export { fair, minRadius } from './arterial-align.mjs';

/** Cheapest road from a to b ([x,z]) whose ground grade stays near gmax; makes hairpins on steep slopes. Direction aware A* on a grid.
 *  o: gmax, cell, wet(x,z), hit(x,z) (forbidden), margin, side (cost of side slopes). Returns [[x,z]..] or null. */
export function routeSlope(H, a, b, o = {}) {
  const { gmax = 0.1, cell = 25, wet = () => 0, hit = () => false, margin = 2200, side = 1.2 } = o,
    x0 = Math.min(a[0], b[0]) - margin,
    z0 = Math.min(a[1], b[1]) - margin,
    nx = Math.ceil((Math.max(a[0], b[0]) + margin - x0) / cell),
    nz = Math.ceil((Math.max(a[1], b[1]) + margin - z0) / cell),
    N = nx * nz;
  const D = [];
  for (const [i, j] of [
    [1, 0],
    [2, 1],
    [1, 1],
    [1, 2],
    [0, 1],
    [-1, 2],
    [-1, 1],
    [-2, 1],
    [-1, 0],
    [-2, -1],
    [-1, -1],
    [-1, -2],
    [0, -1],
    [1, -2],
    [1, -1],
    [2, -1],
  ])
    D.push([i, j, Math.hypot(i, j) * cell]);
  const Y = new Float32Array(N).fill(NaN),
    yAt = (k) => {
      let y = Y[k];
      if (y !== y) {
        const x = x0 + (k % nx) * cell,
          z = z0 + ((k / nx) | 0) * cell,
          c = cell * 0.8;
        y = (H.at(x, z) * 2 + H.at(x + c, z) + H.at(x - c, z) + H.at(x, z + c) + H.at(x, z - c)) / 6;
        if (hit(x, z)) y = 1e9;
        else if (wet(x, z)) y = 2e9;
        Y[k] = y;
      }
      return y;
    };
  const idx = (p) => Math.round((p[1] - z0) / cell) * nx + Math.round((p[0] - x0) / cell),
    S = idx(a),
    T = idx(b),
    tx = T % nx,
    tz = (T / nx) | 0,
    yT = H.at(b[0], b[1]),
    cost = new Float32Array(N * 16).fill(1e9),
    from = new Int32Array(N * 16).fill(-1),
    done = new Uint8Array(N * 16);
  Y[S] = H.at(a[0], a[1]);
  Y[T] = yT;
  const h = (k) => {
    const d = Math.hypot((k % nx) - tx, ((k / nx) | 0) - tz) * cell,
      y = yAt(k);
    return Math.max(d, y < 1e8 ? Math.abs(y - yT) / (gmax * 1.15) : 0);
  };
  const hp = [],
    hk = [],
    push = (s, f) => {
      let i = hp.length;
      hp.push(f);
      hk.push(s);
      while (i) {
        const p = (i - 1) >> 1;
        if (hp[p] <= f) break;
        hp[i] = hp[p];
        hk[i] = hk[p];
        i = p;
      }
      hp[i] = f;
      hk[i] = s;
    },
    pop = () => {
      const r = hk[0],
        f = hp.pop(),
        s = hk.pop(),
        n = hp.length;
      if (n) {
        let i = 0;
        for (;;) {
          let c = 2 * i + 1;
          if (c >= n) break;
          if (c + 1 < n && hp[c + 1] < hp[c]) c++;
          if (hp[c] >= f) break;
          hp[i] = hp[c];
          hk[i] = hk[c];
          i = c;
        }
        hp[i] = f;
        hk[i] = s;
      }
      return r;
    };
  for (let d = 0; d < 16; d++) {
    cost[S * 16 + d] = 0;
    push(S * 16 + d, h(S));
  }
  let end = -1,
    guard = 0;
  while (hp.length && guard++ < 4e6) {
    const s = pop();
    if (done[s]) continue;
    done[s] = 1;
    const k = s >> 4,
      d0 = s & 15;
    if (k === T) {
      end = s;
      break;
    }
    const i = k % nx,
      j = (k / nx) | 0,
      y = yAt(k);
    for (let t = -3; t <= 3; t++) {
      const d = (d0 + t + 16) & 15,
        [di, dj, l] = D[d],
        I = i + di,
        J = j + dj;
      if (I < 1 || J < 1 || I >= nx - 1 || J >= nz - 1) continue;
      const q = J * nx + I,
        yq = yAt(q);
      if (yq > 1.5e9) {
        continue;
      }
      if (yq > 1e8) continue;
      const gr = Math.abs(yq - y) / l;
      if (gr > gmax * 1.35) continue;
      const m = [
          J * nx + I + (Math.abs(di) > Math.abs(dj) ? nx : 1),
          J * nx + I - (Math.abs(di) > Math.abs(dj) ? nx : 1),
        ],
        sl = Math.min(1, Math.abs((yAt(m[0]) % 1e8) - (yAt(m[1]) % 1e8)) / (2 * cell)),
        c = cost[s] + l * (1 + 2.2 * (gr / gmax) ** 3 + side * sl + Math.abs(t) * 0.12 + (Math.abs(t) === 3 ? 0.5 : 0)),
        n = q * 16 + d;
      if (c < cost[n]) {
        cost[n] = c;
        from[n] = s;
        push(n, c + h(q));
      }
    }
  }
  if (end < 0) return null;
  const p = [];
  for (let s = end; s >= 0; s = from[s]) {
    const k = s >> 4;
    p.push([x0 + (k % nx) * cell, z0 + ((k / nx) | 0) * cell]);
  }
  p.reverse();
  p[0] = a.slice();
  p[p.length - 1] = b.slice();
  return resample(chaikin(p, 3), 14);
}

/** Bridge type from length, class and place; stable for one crossing. */
export function bridgeType(len, cls, x, z) {
  const h = hashN(Math.round(x), Math.round(z), 77) % 100;
  if (len < 45) return 'canal';
  if (len < 90) return h < 55 ? 'girder' : 'arch';
  if (len < 200) return h < 40 ? 'arch' : h < 70 ? 'girder' : 'truss';
  return cls <= 4 && h < 30 ? 'cable' : h < 65 ? 'arch' : h < 85 ? 'truss' : 'girder';
}

/** Cuts edges where the structure changes: over water or more than `up` metres above ground = B, more than `down` metres below = T, else G.
 *  Uses the final heights. New joints get NODE_KIND.JOINT. */
export function splitStructures(g, { H, wet, up = 3.4, down = 8, filter = () => true }) {
  for (const e of g.edges.slice()) {
    if (e.dead || !filter(e)) continue;
    const L = len3(e.pts),
      n = Math.max(2, Math.ceil(L / 4)),
      st = [];
    const at = (s) => cut3(e.pts, Math.max(0, s - 0.01), Math.min(L, s + 0.01))[0];
    let was = null;
    for (let i = 0; i <= n; i++) {
      const q = at((i / n) * L),
        y = H.at(q[0], q[2]),
        w = [0, 1 / 3, 2 / 3].some((t) => wet(q[0] + ((was || q)[0] - q[0]) * t, q[2] + ((was || q)[2] - q[2]) * t));
      was = q;
      st.push(w ? 'B' : q[1] - y > up ? 'b' : y - q[1] > down ? 'T' : 'G');
    }
    const ds = L / n,
      grow = Math.ceil(9 / ds),
      s2 = st.slice();
    for (let i = 0; i <= n; i++)
      if (st[i] === 'B') for (let k = -grow; k <= grow; k++) if (s2[i + k] === 'G') s2[i + k] = 'b';
    let R = [];
    for (let i = 0; i <= n; i++) {
      const c = s2[i].toUpperCase(),
        w = st[i] === 'B' ? 1 : 0,
        r = R[R.length - 1];
      if (r && r.c === c) {
        r.i1 = i;
        r.w += w;
      } else R.push({ c, i0: i, i1: i, w });
    }
    const len = (r) => (r.i1 - r.i0 + 1) * ds,
      merge = () => {
        const o = [];
        for (const r of R) {
          const q = o[o.length - 1];
          if (q && q.c === r.c) {
            q.i1 = r.i1;
            q.w += r.w;
          } else o.push(r);
        }
        R = o;
      };
    for (const r of R) {
      if (r.c === 'B' && !r.w && len(r) < 36) r.c = 'G';
      if (r.c === 'T' && len(r) < 60) r.c = 'G';
    }
    merge();
    for (let i = 1; i < R.length - 1; i++)
      if (R[i].c === 'G' && len(R[i]) < 26 && R[i - 1].c === 'B' && R[i + 1].c === 'B') R[i].c = 'B';
    merge();
    // a junction never sits on a bridge head: keep 16 m of ground at real junctions unless the water starts there
    if (R.length > 1 && L - e.ta - e.tb < R.length * 2 + 3)
      R = [R.find((r) => r.w) || R.reduce((a, b) => (len(b) > len(a) ? b : a))]; // no room for heads between the junctions: one kind for the whole edge
    if (R.length === 1) {
      e.st = R[0].c;
      if (e.st === 'B') e.br ||= bridgeType(L, e.cls, e.pts[0][0], e.pts[0][2]);
      continue;
    }
    g.removeEdge(e);
    const o = { ...e };
    delete o.dead;
    let prev = g.nodes[e.a],
      s0 = 0;
    R.forEach((r, i) => {
      const last = i === R.length - 1,
        s1 = last ? L : Math.max(s0 + 1, e.ta + 1 + i, Math.min(L - e.tb - R.length + i, ((r.i1 + 0.5) / n) * L)),
        p = cut3(e.pts, s0, s1),
        q = p[p.length - 1],
        nd = last ? g.nodes[e.b] : g.addNode(q[0], q[2], q[1], K.JOINT);
      g.addEdge(prev, nd, e.cls, p, {
        ...o,
        st: r.c,
        br: r.c === 'B' ? bridgeType(s1 - s0, e.cls, q[0], q[2]) : '',
        ta: i ? 0 : e.ta,
        tb: last ? e.tb : 0,
      });
      prev = nd;
      s0 = s1;
    });
  }
  return g;
}
