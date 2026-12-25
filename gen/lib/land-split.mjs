// Cuts superblocks that hold several kinds of land (the outer face alone holds farms, forest, hillside housing and suburbs) into one superblock per street pattern,
// and very large ones into parts of the size of a neighbourhood. Used by stage 40.
//   const K = landKeys(zo, D, dist);   K.of(zoneKey, district) -> pattern name, K.d = Uint8Array over the land use raster (0 = no streets), K.names[k]
//   splitLand(r, K, { min, chunk }) -> null (nothing to do) or [{ poly, src, holes, holeSrc, pat }]; labels of new sides: { t: 'land', id: pattern on the other side or 'none', edge: true when
//   this side gets the street along the border }. Borders of two parts are the same line.
import { ZONE_LIST, WORLD } from '../../core/constants.js';
import { area, polyLen } from '../../core/geo.js';
import { region } from '../../core/polybool.js';

export const RES = 20,
  N = 2400;
const TOWN = new Set([
  'RES_LOW',
  'RES_MID',
  'RES_HIGH',
  'MIXED',
  'COMMERCIAL',
  'SUBURB',
  'OLDTOWN',
  'POOR',
  'HERITAGE',
]); // housing beside docks and works: the workers' quarter
const ZP = { INDUSTRIAL: 'industrial_super', PORT: 'port_yard', DANCHI: 'danchi_estate' },
  PLAIN = new Set(['organic_tokyo', 'suburb_loop', 'farm_rural', 'none', 'airport']),
  HILLY = new Set(['vertical_ladder', 'slum_maze', 'hillside_contour', 'temple_town', 'resort_loop']);
/** Street pattern for a zone in a district. */
export function patternOf(zone, d) {
  if (zone === 'FARM') return 'farm_rural';
  let p = d?.pat || 'none';
  if (ZP[zone] && PLAIN.has(p)) return ZP[zone];
  if ((p === 'port_yard' || p === 'industrial_super') && TOWN.has(zone)) p = 'grid_shitamachi';
  if (p === 'none' || p === 'airport') p = 'organic_tokyo';
  else if (p === 'farm_rural') p = 'suburb_loop';
  return zone === 'HILLSIDE' && !HILLY.has(p) ? 'hillside_contour' : p;
}
export function landKeys(zo, D, dist) {
  const names = [''],
    ix = new Map(),
    d = new Uint8Array(N * N),
    memo = new Map();
  for (let i = 0; i < d.length; i++) {
    const m = zo.d[i] * 65536 + D.d[i];
    let k = memo.get(m);
    if (k === undefined) {
      const z = ZONE_LIST[zo.d[i]];
      k = 0;
      if (z.urban || z.key === 'FARM') {
        const p = patternOf(z.key, dist.get(D.d[i]));
        if (!ix.has(p)) {
          ix.set(p, names.length);
          names.push(p);
        }
        k = ix.get(p);
      }
      memo.set(m, k);
    }
    d[i] = k;
  }
  return { d, names };
}
const CHUNK = {
  farm_rural: 0,
  industrial_super: 190,
  port_yard: 260,
  campus: 130,
  danchi_estate: 120,
  resort_loop: 200,
}; // hectares per part, 0 = never cut, others: `chunk`
export function splitLand(r, K, { min = 6, chunk = 85 } = {}) {
  let x0 = 1e9,
    z0 = 1e9,
    x1 = -1e9,
    z1 = -1e9;
  for (const p of r.poly) {
    if (p[0] < x0) x0 = p[0];
    if (p[0] > x1) x1 = p[0];
    if (p[1] < z0) z0 = p[1];
    if (p[1] > z1) z1 = p[1];
  }
  const M = 9,
    H = WORLD.half,
    i0 = Math.max(0, Math.floor((x0 + H) / RES) - M),
    j0 = Math.max(0, Math.floor((z0 + H) / RES) - M),
    i1 = Math.min(N - 1, Math.floor((x1 + H) / RES) + M),
    j1 = Math.min(N - 1, Math.floor((z1 + H) / RES) + M),
    w = i1 - i0 + 1,
    h = j1 - j0 + 1,
    n = w * h,
    cx = (i) => (i0 + i + 0.5) * RES - H,
    cz = (j) => (j0 + j + 0.5) * RES - H;
  // ---- cells inside the superblock: even-odd fill by rows
  const X = Array.from({ length: h }, () => []),
    key = new Uint8Array(n).fill(255);
  for (const L of [r.poly, ...r.holes])
    for (let a = L.length - 1, b = 0; b < L.length; a = b++) {
      let p = L[a],
        q = L[b];
      if (p[1] > q[1]) [p, q] = [q, p];
      const ja = Math.max(0, Math.ceil((p[1] + H) / RES - 0.5) - j0),
        jb = Math.min(h - 1, Math.ceil((q[1] + H) / RES - 0.5) - 1 - j0);
      for (let j = ja; j <= jb; j++) X[j].push(p[0] + ((q[0] - p[0]) * (cz(j) - p[1])) / (q[1] - p[1]));
    }
  let inside = 0;
  for (let j = 0; j < h; j++) {
    const s = X[j].sort((a, b) => a - b);
    for (let k = 0; k + 1 < s.length; k += 2)
      for (
        let i = Math.max(0, Math.ceil((s[k] + H) / RES - 0.5) - i0),
          e = Math.min(w - 1, Math.ceil((s[k + 1] + H) / RES - 0.5) - 1 - i0);
        i <= e;
        i++
      ) {
        key[j * w + i] = K.d[(j0 + j) * N + i0 + i];
        inside++;
      }
  }
  const used = new Set();
  for (let k = 0; k < n; k++) if (key[k] !== 255) used.add(key[k]);
  const live = [...used].filter((k) => k);
  if (!live.length) return null;
  const ha = (RES * RES) / 1e4,
    big = (k) => {
      const c = CHUNK[K.names[k]] ?? chunk;
      return c ? (c * 1.6) / ha : 1e12;
    };
  if (live.length === 1 && inside < big(live[0]) && (used.size === 1 || inside * ha < 150)) return null;
  // ---- narrow strips go to the land around them: the most frequent key within 80 m, twice
  if (used.size > 1) {
    const R = 4,
      S = new Float32Array(n),
      T = new Float32Array(n),
      best = new Float32Array(n),
      to = new Uint8Array(n);
    for (let pass = 0; pass < 2; pass++) {
      best.fill(0);
      to.fill(255);
      for (const k of used) {
        for (let j = 0; j < h; j++) {
          let s = 0;
          for (let i = -R; i < w; i++) {
            if (i + R < w && key[j * w + i + R] === k) s++;
            if (i - R - 1 >= 0 && key[j * w + i - R - 1] === k) s--;
            if (i >= 0) T[j * w + i] = s;
          }
        }
        for (let i = 0; i < w; i++) {
          let s = 0;
          for (let j = -R; j < h; j++) {
            if (j + R < h) s += T[(j + R) * w + i];
            if (j - R - 1 >= 0) s -= T[(j - R - 1) * w + i];
            if (j >= 0) S[j * w + i] = s;
          }
        }
        for (let q = 0; q < n; q++)
          if (key[q] !== 255) {
            const v = S[q] + (key[q] === k ? 0.5 : 0);
            if (v > best[q]) {
              best[q] = v;
              to[q] = k;
            }
          }
      }
      key.set(to);
    }
  }
  // ---- connected parts; small ones join the neighbour they touch most
  const lab = new Int32Array(n),
    Q = new Int32Array(n),
    D4 = [1, -1, w, -w];
  let comps = [];
  const okStep = (q, d) => !((d === 1 && q % w === w - 1) || (d === -1 && q % w === 0) || q + d < 0 || q + d >= n);
  const label = () => {
    lab.fill(0);
    comps = [null];
    for (let s = 0; s < n; s++) {
      if (key[s] === 255 || lab[s]) continue;
      const k = key[s],
        id = comps.length;
      let a = 0,
        b = 0;
      Q[b++] = s;
      lab[s] = id;
      while (a < b) {
        const q = Q[a++];
        for (const d of D4)
          if (okStep(q, d) && !lab[q + d] && key[q + d] === k) {
            lab[q + d] = id;
            Q[b++] = q + d;
          }
      }
      comps.push({ id, k, n: b, s });
    }
  };
  for (let pass = 0; pass < 4; pass++) {
    label();
    const small = new Set(comps.filter((c) => c && c.n < (c.k ? min : min * 0.6) / ha).map((c) => c.id));
    if (!small.size || comps.length === 2) break;
    const nb = new Map();
    for (let q = 0; q < n; q++)
      if (small.has(lab[q]))
        for (const d of D4)
          if (okStep(q, d) && lab[q + d] && lab[q + d] !== lab[q]) {
            const m = nb.get(lab[q]) || nb.set(lab[q], new Map()).get(lab[q]),
              o = lab[q + d];
            m.set(o, (m.get(o) || 0) + 1);
          }
    let moved = 0;
    const goal = new Map();
    for (const c of comps.filter((c) => c && small.has(c.id)).sort((a, b) => a.n - b.n)) {
      const m = nb.get(c.id);
      if (!m) continue;
      const t = [...m].sort((a, b) => b[1] - a[1])[0][0];
      if (comps[t].n > c.n || !small.has(t)) {
        goal.set(c.id, comps[t].k);
        moved++;
      }
    }
    if (!moved) break;
    for (let q = 0; q < n; q++) if (goal.has(lab[q])) key[q] = goal.get(lab[q]);
  }
  label(); // from here on labels are the parts of the result
  // ---- parts that are far too large: neighbourhoods around evenly spread middles, measured along the ground of the part
  for (const c of comps.slice(1)) {
    if (!c.k || c.n < big(c.k)) continue;
    const m = Math.max(2, Math.round(c.n / (big(c.k) / 1.6))),
      cells = [];
    for (let q = 0; q < n; q++) if (lab[q] === c.id) cells.push(q);
    const dist = new Int32Array(n).fill(1e9),
      own = new Int32Array(n),
      run = (S) => {
        for (const q of cells) dist[q] = 1e9;
        let a = 0,
          b = 0;
        S.forEach((s, i) => {
          if (dist[s] === 0) return;
          dist[s] = 0;
          own[s] = i;
          Q[b++] = s;
        });
        while (a < b) {
          const q = Q[a++];
          for (const d of D4)
            if (okStep(q, d) && lab[q + d] === c.id && dist[q + d] === 1e9) {
              dist[q + d] = dist[q] + 1;
              own[q + d] = own[q];
              Q[b++] = q + d;
            }
        }
      };
    const S = [cells[(cells.length * 0.37) | 0]];
    while (S.length < m) {
      run(S);
      let f = cells[0];
      for (const q of cells) if (dist[q] < 1e9 && dist[q] > dist[f]) f = q;
      S.push(f);
    }
    for (let t = 0; t < 7; t++) {
      run(S);
      const sx = new Float64Array(m),
        sz = new Float64Array(m),
        sn = new Float64Array(m);
      for (const q of cells) {
        const i = own[q];
        sx[i] += q % w;
        sz[i] += (q / w) | 0;
        sn[i]++;
      }
      const bd = new Float64Array(m).fill(1e18);
      for (const q of cells) {
        const i = own[q],
          e = ((q % w) - sx[i] / sn[i]) ** 2 + (((q / w) | 0) - sz[i] / sn[i]) ** 2;
        if (e < bd[i]) {
          bd[i] = e;
          S[i] = q;
        }
      }
    }
    run(S);
    const id0 = comps.length;
    for (let i = 0; i < m; i++) comps.push({ id: id0 + i, k: c.k, n: 0, s: S[i] });
    for (const q of cells) {
      lab[q] = id0 + own[q];
      comps[id0 + own[q]].n++;
    }
    c.n = 0;
  }
  if (
    comps.filter((c) => c && c.n && c.k).length === 1 &&
    comps.filter((c) => c && c.n && !c.k).reduce((s, c) => s + c.n, 0) * ha < 60
  )
    return null;
  // ---- the land outside gets the label of the nearest cell, so that borders run straight over the edge of the superblock
  {
    let a = 0,
      b = 0;
    for (let q = 0; q < n; q++) if (lab[q]) Q[b++] = q;
    const far = new Uint8Array(n);
    while (a < b) {
      const q = Q[a++];
      if (far[q] >= M) continue;
      for (const d of D4)
        if (okStep(q, d) && !lab[q + d]) {
          lab[q + d] = lab[q];
          far[q + d] = far[q] + 1;
          Q[b++] = q + d;
        }
    }
  }
  const box = comps.map(() => [1e9, 1e9, -1, -1]);
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const b = box[lab[j * w + i]];
      if (i < b[0]) b[0] = i;
      if (i > b[2]) b[2] = i;
      if (j < b[1]) b[1] = j;
      if (j > b[3]) b[3] = j;
    }
  const out = [];
  for (const c of comps) {
    if (!c || !c.n || !c.k) continue;
    const [a, b, e, f] = box[c.id],
      W = e - a + 9,
      V = f - b + 9,
      oi = a - 4,
      oj = b - 4,
      at = (i, j) => (i + oi < 0 || j + oj < 0 || i + oi >= w || j + oj >= h ? 0 : lab[(j + oj) * w + i + oi]);
    let F = new Float32Array(W * V),
      G = new Float32Array(W * V);
    for (let j = 0; j < V; j++) for (let i = 0; i < W; i++) F[j * W + i] = at(i, j) === c.id ? 1 : 0;
    for (let t = 0; t < 2; t++) {
      for (let j = 0; j < V; j++)
        for (let i = 0; i < W; i++) {
          const q = j * W + i,
            g = (d) => F[j * W + Math.min(W - 1, Math.max(0, i + d))];
          G[q] = (g(-2) + 4 * g(-1) + 6 * g(0) + 4 * g(1) + g(2)) / 16;
        }
      for (let j = 0; j < V; j++)
        for (let i = 0; i < W; i++) {
          const g = (d) => G[Math.min(V - 1, Math.max(0, j + d)) * W + i];
          F[j * W + i] = (g(-2) + 4 * g(-1) + 6 * g(0) + 4 * g(1) + g(2)) / 16;
        }
    }
    const loops = contour(F, W, V).map((L) => ({
      pts: L.map((p) => [cx(oi + p[0]), cz(oj + p[1])]),
      set: 1,
      src: L.map((p) => {
        const m = new Map();
        for (const [u, v] of [
          [0, 0],
          [1, 0],
          [0, 1],
          [1, 1],
          [-1, 0],
          [0, -1],
        ]) {
          const o = at(Math.floor(p[0]) + u, Math.floor(p[1]) + v);
          if (o !== c.id) m.set(o, (m.get(o) || 0) + 1);
        }
        const o = m.size ? comps[[...m].sort((x, y) => y[1] - x[1])[0][0]] : null;
        return LABEL(K, c, o);
      }),
    }));
    if (!loops.length) continue;
    const B = [cx(oi) - 60, cz(oj) - 60, cx(oi + W) + 60, cz(oj + V) + 60],
      base = [clip(r.poly, r.src, B), ...r.holes.map((q, i) => (touch(q, B) ? clip(q, r.holeSrc[i], B) : null))]
        .filter((q) => q && q.pts.length > 2)
        .map((q) => ({ ...q, set: 0 }));
    if (!base.length) continue;
    for (const p of region([...base, ...loops], (v) => v[0] > 0 && v[1] > 0, { minArea: 15000 })) {
      const A = area(p.poly) - p.holes.reduce((s, q) => s + area(q), 0);
      if (A / polyLen([...p.poly, p.poly[0]]) > 11) out.push({ ...p, pat: K.names[c.k], A });
    }
  }
  return out;
}
/** One object per kind of border, so that neighbouring segments with the same label make one side. The street along the border belongs to the town against farms, else to the part with the lower number. */
const LB = new Map();
function LABEL(K, c, o) {
  const id = o?.k ? K.names[o.k] : 'none',
    edge = !!o?.k && !(K.names[c.k] === 'farm_rural') && (id === 'farm_rural' || c.id < o.id),
    k = `${id}/${edge}/${o?.k ? o.id : 0}`;
  if (!LB.has(k)) LB.set(k, { t: 'land', id: o?.k ? id + '#' + o.id : id, pat: id, edge });
  return LB.get(k);
}
const touch = (L, B) => {
  let a = 1e9,
    b = 1e9,
    c = -1e9,
    d = -1e9;
  for (const p of L) {
    if (p[0] < a) a = p[0];
    if (p[0] > c) c = p[0];
    if (p[1] < b) b = p[1];
    if (p[1] > d) d = p[1];
  }
  return a < B[2] && c > B[0] && b < B[3] && d > B[1];
};
/** Polygon cut by the box B (Sutherland and Hodgman); src[i] = label of the segment that starts at point i. Pieces along the box are never seen, the box is larger than the part. */
function clip(pts, src, B) {
  let P = pts.map((p, i) => [p[0], p[1], src[i]]);
  for (const [ax, lim, s] of [
    [0, B[0], 1],
    [1, B[1], 1],
    [0, B[2], -1],
    [1, B[3], -1],
  ]) {
    const O = [],
      inn = (p) => (p[ax] - lim) * s >= 0;
    for (let i = 0; i < P.length; i++) {
      const p = P[i],
        q = P[(i + 1) % P.length],
        a = inn(p),
        b = inn(q);
      if (a) O.push(p);
      if (a !== b) {
        const t = (lim - p[ax]) / (q[ax] - p[ax]),
          x = p[0] + (q[0] - p[0]) * t,
          z = p[1] + (q[1] - p[1]) * t;
        O.push([x, z, p[2]]);
      }
    }
    P = O;
    if (!P.length) return null;
  }
  return { pts: P.map((p) => [p[0], p[1]]), src: P.map((p) => p[2]) };
}
/** Lines where F passes 0.5 between cell centres, closed, with the higher side on the left in (x, z). Two fields that add up to one give the same lines. */
export function contour(F, W, V) {
  const next = new Map(),
    P = new Map(),
    hk = (i, j) => (j * W + i) * 2,
    vk = (i, j) => (j * W + i) * 2 + 1,
    f = (i, j) => F[j * W + i],
    pt = (k) => {
      let p = P.get(k);
      if (!p) {
        const q = k >> 1,
          i = q % W,
          j = (q / W) | 0,
          a = F[q],
          b = k & 1 ? F[q + W] : F[q + 1],
          t = (0.5 - a) / (b - a || 1e-9);
        P.set(k, (p = k & 1 ? [i, j + t] : [i + t, j]));
      }
      return p;
    },
    link = (a, b) => next.set(a, b);
  for (let j = 0; j < V - 1; j++)
    for (let i = 0; i < W - 1; i++) {
      const a = f(i, j) > 0.5,
        b = f(i + 1, j) > 0.5,
        c = f(i + 1, j + 1) > 0.5,
        d = f(i, j + 1) > 0.5,
        m = (a ? 1 : 0) | (b ? 2 : 0) | (c ? 4 : 0) | (d ? 8 : 0);
      if (!m || m === 15) continue;
      const T = hk(i, j),
        R = vk(i + 1, j),
        B = hk(i, j + 1),
        L = vk(i, j); // top is the row j, z grows downwards in the index
      if (m === 5 || m === 10) {
        const mid = (f(i, j) + f(i + 1, j) + f(i + 1, j + 1) + f(i, j + 1)) / 4 > 0.5;
        if (m === 5) {
          if (mid) {
            link(T, R);
            link(B, L);
          } else {
            link(T, L);
            link(B, R);
          }
        } else if (mid) {
          link(L, T);
          link(R, B);
        } else {
          link(R, T);
          link(L, B);
        }
        continue;
      }
      const S = {
        1: [T, L],
        2: [R, T],
        3: [R, L],
        4: [B, R],
        6: [B, T],
        7: [B, L],
        8: [L, B],
        9: [T, B],
        11: [R, B],
        12: [L, R],
        13: [T, R],
        14: [L, T],
      }[m];
      link(S[0], S[1]);
    }
  const out = [],
    seen = new Set();
  for (const s of next.keys()) {
    if (seen.has(s)) continue;
    const L = [];
    let k = s;
    while (k !== undefined && !seen.has(k)) {
      seen.add(k);
      L.push(pt(k));
      k = next.get(k);
    }
    if (L.length > 5 && k === s) out.push(L);
  }
  return out;
}
