// Geometry lint: finds surfaces that would flicker (z fighting) and other mesh defects. Pure JS.
import { MAT_NAMES } from './matids.js';
/**
 * Finds pairs of triangles that face the same way, are closer than `gap` metres and overlap.
 * Pairs with identical colour and material are invisible when they fight and are only counted.
 * Returns { area, pairs, benign, worst: [{at,gap,area,a,b}] }  (area in m^2 of visible fighting)
 * Triangles go into a hash table by direction (steps of 1/20), distance of their plane (0.25 m) and cell in that plane (2, 16 or 128 m by size); typed arrays only, a quarter tile with 800 000 triangles takes under a second.
 */
export function coplanar(m, { gap = 0.008, minArea = 0.003, max = 12 } = {}) {
  const P = m.pos,
    I = m.idx,
    nt = I.length / 3,
    N = new Float64Array(nt * 4),
    box = new Float32Array(nt * 6),
    size = new Uint8Array(nt),
    cell = [2, 16, 128];
  let live = 0;
  for (let t = 0; t < nt; t++) {
    const a = I[t * 3] * 3,
      b = I[t * 3 + 1] * 3,
      c = I[t * 3 + 2] * 3,
      x0 = P[a],
      y0 = P[a + 1],
      z0 = P[a + 2],
      x1 = P[b] - x0,
      y1 = P[b + 1] - y0,
      z1 = P[b + 2] - z0,
      x2 = P[c] - x0,
      y2 = P[c + 1] - y0,
      z2 = P[c + 2] - z0;
    const nx = y1 * z2 - z1 * y2,
      ny = z1 * x2 - x1 * z2,
      nz = x1 * y2 - y1 * x2,
      l = Math.sqrt(nx * nx + ny * ny + nz * nz);
    if (!(l >= 2 * minArea)) {
      size[t] = 9;
      continue;
    }
    live++;
    N[t * 4] = nx / l;
    N[t * 4 + 1] = ny / l;
    N[t * 4 + 2] = nz / l;
    N[t * 4 + 3] = (nx * x0 + ny * y0 + nz * z0) / l;
    for (let k = 0; k < 3; k++) {
      const p = P[a + k],
        q = P[b + k],
        r = P[c + k];
      box[t * 6 + k] = p < q ? (p < r ? p : r) : q < r ? q : r;
      box[t * 6 + 3 + k] = p > q ? (p > r ? p : r) : q > r ? q : r;
    }
  }
  const bits = Math.max(10, Math.min(24, Math.ceil(Math.log2(live * 2 + 1)))),
    mask = (1 << bits) - 1,
    head = new Int32Array(mask + 1);
  let next = new Int32Array(live * 4 + 1024),
    who = new Int32Array(next.length),
    n = 1; // entry 0 = none
  const hash = (d, x, y, o, L) => {
    let h =
      Math.imul(d, 0x9e3779b1) ^ Math.imul(x, 0x85ebca6b) ^ Math.imul(y, 0xc2b2ae35) ^ Math.imul(o * 4 + L, 0x27d4eb2f);
    h ^= h >>> 15;
    h = Math.imul(h, 0x2c1b3c6d);
    return (h ^ (h >>> 13)) & mask;
  };
  const D = new Int32Array(8);
  /** Direction classes of a triangle: those within 0.004 of its normal. */ const classes = (t) => {
    let c = 0;
    const x = N[t * 4],
      y = N[t * 4 + 1],
      z = N[t * 4 + 2],
      xa = Math.round((x - 0.004) * 20) + 32,
      xb = Math.round((x + 0.004) * 20) + 32,
      ya = Math.round((y - 0.004) * 20) + 32,
      yb = Math.round((y + 0.004) * 20) + 32,
      za = Math.round((z - 0.004) * 20) + 32,
      zb = Math.round((z + 0.004) * 20) + 32;
    for (let i = xa; i <= xb; i++)
      for (let j = ya; j <= yb; j++) for (let k = za; k <= zb; k++) D[c++] = i * 4096 + j * 64 + k;
    return c;
  };
  /** The axis along which a class of directions is projected. */ const axis = (d) => {
    const x = Math.abs((d >> 12) - 32),
      y = Math.abs(((d >> 6) & 63) - 32),
      z = Math.abs((d & 63) - 32);
    return x > y ? (x > z ? 0 : 2) : y > z ? 1 : 2;
  };
  // the size of a triangle is measured in its own plane, the same for every class of directions
  for (let t = 0; t < nt; t++) {
    if (size[t] === 9) continue;
    const s = Math.max(box[t * 6 + 3] - box[t * 6], box[t * 6 + 4] - box[t * 6 + 1], box[t * 6 + 5] - box[t * 6 + 2]);
    size[t] = s < 6 ? 0 : s < 48 ? 1 : 2;
  }
  for (let t = 0; t < nt; t++) {
    const L = size[t];
    if (L === 9) continue;
    const o = Math.round(N[t * 4 + 3] / 0.25),
      c = cell[L],
      k = classes(t);
    for (let i = 0; i < k; i++) {
      const d = D[i],
        ax = axis(d),
        u = (ax + 1) % 3,
        v = (ax + 2) % 3,
        x1 = Math.floor(box[t * 6 + 3 + u] / c),
        y0 = Math.floor(box[t * 6 + v] / c),
        y1 = Math.floor(box[t * 6 + 3 + v] / c);
      for (let x = Math.floor(box[t * 6 + u] / c); x <= x1; x++)
        for (let y = y0; y <= y1; y++) {
          const h = hash(d, x, y, o, L);
          if (n === who.length) {
            const w = new Int32Array(n * 2),
              e = new Int32Array(n * 2);
            w.set(who);
            e.set(next);
            who = w;
            next = e;
          }
          who[n] = t;
          next[n] = head[h];
          head[h] = n++;
        }
    }
  }
  let area = 0,
    pairs = 0,
    benign = 0;
  const worst = [],
    stamp = new Int32Array(nt).fill(-1),
    look = (t) => {
      const i = I[t * 3],
        k = i * 4;
      return {
        mat: MAT_NAMES[m.mat[k]] ?? m.mat[k],
        color: '#' + [m.col[k], m.col[k + 1], m.col[k + 2]].map((v) => v.toString(16).padStart(2, '0')).join(''),
        id: (m.mat[k] << 24) ^ (m.col[k] << 16) ^ (m.col[k + 1] << 8) ^ m.col[k + 2],
      };
    };
  for (let t = 0; t < nt; t++) {
    const L0 = size[t];
    if (L0 === 9) continue;
    const nx = N[t * 4],
      ny = N[t * 4 + 1],
      nz = N[t * 4 + 2],
      w0 = N[t * 4 + 3],
      oa = Math.round(w0 / 0.25 - 0.04),
      ob = Math.round(w0 / 0.25 + 0.04),
      k = classes(t);
    for (let i = 0; i < k; i++) {
      const d = D[i],
        ax = axis(d),
        u = (ax + 1) % 3,
        v = (ax + 2) % 3,
        bu0 = box[t * 6 + u],
        bv0 = box[t * 6 + v],
        bu1 = box[t * 6 + 3 + u],
        bv1 = box[t * 6 + 3 + v];
      for (let L = L0; L < 3; L++) {
        const c = cell[L],
          x1 = Math.floor(bu1 / c),
          y0 = Math.floor(bv0 / c),
          y1 = Math.floor(bv1 / c);
        for (let x = Math.floor(bu0 / c); x <= x1; x++)
          for (let y = y0; y <= y1; y++)
            for (let o = oa; o <= ob; o++)
              for (let e = head[hash(d, x, y, o, L)]; e; e = next[e]) {
                const s = who[e];
                if (s === t || stamp[s] === t || size[s] < L0 || (size[s] === L0 && s < t)) continue;
                const f = w0 - N[s * 4 + 3];
                if (f > gap + 0.06 || f < -gap - 0.06) continue;
                if (
                  box[s * 6 + u] >= bu1 ||
                  box[s * 6 + 3 + u] <= bu0 ||
                  box[s * 6 + v] >= bv1 ||
                  box[s * 6 + 3 + v] <= bv0
                )
                  continue;
                stamp[s] = t;
                if (nx * N[s * 4] + ny * N[s * 4 + 1] + nz * N[s * 4 + 2] < 0.9995) continue;
                const flat = overlap(P, I, t, s, u, v);
                if (!flat) continue;
                const kk = Math.abs(N[t * 4 + ax]),
                  A = flat / kk;
                if (A < minArea) continue;
                const w = (w0 - N[t * 4 + u] * CX - N[t * 4 + v] * CY) / N[t * 4 + ax],
                  w2 = (N[s * 4 + 3] - N[s * 4 + u] * CX - N[s * 4 + v] * CY) / N[s * 4 + ax],
                  g = Math.abs(w - w2) * kk;
                if (g > gap) continue;
                const la = look(t),
                  lb = look(s);
                if (la.id === lb.id) {
                  benign++;
                  continue;
                }
                pairs++;
                area += A;
                const at = [0, 0, 0];
                at[u] = CX;
                at[v] = CY;
                at[ax] = w;
                worst.push({
                  at: at.map((q) => +q.toFixed(2)),
                  n: [nx, ny, nz].map((q) => +q.toFixed(2)),
                  gap: +g.toFixed(4),
                  area: +A.toFixed(3),
                  a: `${la.mat} ${la.color}`,
                  b: `${lb.mat} ${lb.color}`,
                  ta: t,
                  tb: s,
                });
                if (worst.length > 400) {
                  worst.sort((p, q) => q.area - p.area);
                  worst.length = 60;
                }
              }
      }
    }
  }
  worst.sort((a, b) => b.area - a.area);
  return { area: +area.toFixed(3), pairs, benign, worst: worst.slice(0, max) };
}
/** Decides about candidate pairs that the graphics card has found (verify/lib/gpulint.mjs), with the rules and the full precision of coplanar(): same result, the ones of equal area in another order. list: two triangle numbers per pair, the smaller triangle first. */
export function checkPairs(m, list, { gap = 0.008, minArea = 0.003, max = 12 } = {}) {
  const P = m.pos,
    I = m.idx,
    nt = I.length / 3,
    known = new Map(),
    seen = new Set(),
    worst = [];
  let area = 0,
    pairs = 0;
  const tri = (t) => {
    let q = known.get(t);
    if (q !== undefined) return q;
    const a = I[t * 3] * 3,
      b = I[t * 3 + 1] * 3,
      c = I[t * 3 + 2] * 3,
      x0 = P[a],
      y0 = P[a + 1],
      z0 = P[a + 2],
      x1 = P[b] - x0,
      y1 = P[b + 1] - y0,
      z1 = P[b + 2] - z0,
      x2 = P[c] - x0,
      y2 = P[c + 1] - y0,
      z2 = P[c + 2] - z0,
      nx = y1 * z2 - z1 * y2,
      ny = z1 * x2 - x1 * z2,
      nz = x1 * y2 - y1 * x2,
      l = Math.sqrt(nx * nx + ny * ny + nz * nz);
    if (!(l >= 2 * minArea)) {
      known.set(t, null);
      return null;
    }
    const N = [nx / l, ny / l, nz / l],
      w = (nx * x0 + ny * y0 + nz * z0) / l,
      box = [0, 1, 2]
        .map((k) => Math.min(P[a + k], P[b + k], P[c + k]))
        .concat([0, 1, 2].map((k) => Math.max(P[a + k], P[b + k], P[c + k]))),
      D = [],
      r = (v) => Math.round(v * 20) + 32;
    for (let i = r(N[0] - 0.004); i <= r(N[0] + 0.004); i++)
      for (let j = r(N[1] - 0.004); j <= r(N[1] + 0.004); j++)
        for (let k = r(N[2] - 0.004); k <= r(N[2] + 0.004); k++) D.push(i * 4096 + j * 64 + k);
    const k = I[t * 3],
      g = k * 4;
    q = {
      N,
      w,
      box,
      D,
      o: Math.round(w / 0.25),
      id: (m.mat[g] << 24) ^ (m.col[g] << 16) ^ (m.col[g + 1] << 8) ^ m.col[g + 2],
      name: `${MAT_NAMES[m.mat[g]] ?? m.mat[g]} #${[m.col[g], m.col[g + 1], m.col[g + 2]].map((v) => v.toString(16).padStart(2, '0')).join('')}`,
    };
    known.set(t, q);
    return q;
  };
  for (let i = 0; i < list.length; i += 2) {
    const t = list[i],
      s = list[i + 1],
      key = t * nt + s;
    if (seen.has(key)) continue;
    seen.add(key);
    const A = tri(t),
      B = tri(s);
    if (!A || !B || A.id === B.id || B.o < Math.round(A.w / 0.25 - 0.04) || B.o > Math.round(A.w / 0.25 + 0.04))
      continue;
    const f = A.w - B.w;
    if (f > gap + 0.06 || f < -gap - 0.06) continue;
    for (const d of A.D) {
      if (!B.D.includes(d)) continue;
      const dx = Math.abs((d >> 12) - 32),
        dy = Math.abs(((d >> 6) & 63) - 32),
        dz = Math.abs((d & 63) - 32),
        ax = dx > dy ? (dx > dz ? 0 : 2) : dy > dz ? 1 : 2,
        u = (ax + 1) % 3,
        v = (ax + 2) % 3;
      if (B.box[u] >= A.box[3 + u] || B.box[3 + u] <= A.box[u] || B.box[v] >= A.box[3 + v] || B.box[3 + v] <= A.box[v])
        continue;
      if (A.N[0] * B.N[0] + A.N[1] * B.N[1] + A.N[2] * B.N[2] < 0.9995) break;
      const flat = overlap(P, I, t, s, u, v);
      if (!flat) break;
      const kk = Math.abs(A.N[ax]),
        q = flat / kk;
      if (q < minArea) break;
      const w = (A.w - A.N[u] * CX - A.N[v] * CY) / A.N[ax],
        w2 = (B.w - B.N[u] * CX - B.N[v] * CY) / B.N[ax],
        g = Math.abs(w - w2) * kk;
      if (g > gap) break;
      pairs++;
      area += q;
      const at = [0, 0, 0];
      at[u] = CX;
      at[v] = CY;
      at[ax] = w;
      worst.push({
        at: at.map((e) => +e.toFixed(2)),
        n: A.N.map((e) => +e.toFixed(2)),
        gap: +g.toFixed(4),
        area: +q.toFixed(3),
        a: A.name,
        b: B.name,
        ta: t,
        tb: s,
      });
      break;
    }
  }
  worst.sort((a, b) => b.area - a.area);
  return { area: +area.toFixed(3), pairs, benign: 0, worst: worst.slice(0, max) };
}
let CX = 0,
  CY = 0,
  QA = new Float64Array(20),
  QB = new Float64Array(20);
/** Common area of two triangles seen along one axis (convex clip, no memory used); its middle goes to CX, CY. */
function overlap(P, I, t, s, u, v) {
  const a = I[s * 3] * 3;
  let b = I[s * 3 + 1] * 3,
    c = I[s * 3 + 2] * 3;
  if ((P[b + u] - P[a + u]) * (P[c + v] - P[a + v]) - (P[b + v] - P[a + v]) * (P[c + u] - P[a + u]) < 0) {
    const h = b;
    b = c;
    c = h;
  }
  let q = QA,
    r = QB,
    n = 3;
  for (let k = 0; k < 3; k++) {
    const i = I[t * 3 + k] * 3;
    q[k * 2] = P[i + u];
    q[k * 2 + 1] = P[i + v];
  }
  for (let i = 0; i < 3 && n > 2; i++) {
    const e = i === 0 ? a : i === 1 ? b : c,
      f = i === 0 ? b : i === 1 ? c : a,
      x0 = P[e + u],
      y0 = P[e + v],
      nx = -(P[f + v] - y0),
      ny = P[f + u] - x0;
    let m = 0;
    for (let j = 0; j < n; j++) {
      const j2 = j + 1 === n ? 0 : j + 1,
        cx = q[j * 2],
        cy = q[j * 2 + 1],
        dx = q[j2 * 2],
        dy = q[j2 * 2 + 1],
        dc = (cx - x0) * nx + (cy - y0) * ny,
        dd = (dx - x0) * nx + (dy - y0) * ny;
      if (dc >= 0) {
        r[m * 2] = cx;
        r[m * 2 + 1] = cy;
        m++;
      }
      if (dc >= 0 !== dd >= 0) {
        const g = dc / (dc - dd);
        r[m * 2] = cx + (dx - cx) * g;
        r[m * 2 + 1] = cy + (dy - cy) * g;
        m++;
      }
    }
    const h = q;
    q = r;
    r = h;
    n = m;
  }
  if (n < 3) return 0;
  let A = 0,
    sx = 0,
    sy = 0;
  for (let j = 0; j < n; j++) {
    sx += q[j * 2];
    sy += q[j * 2 + 1];
  }
  for (let j = 1; j < n - 1; j++)
    A += (q[j * 2] - q[0]) * (q[j * 2 + 3] - q[1]) - (q[j * 2 + 1] - q[1]) * (q[j * 2 + 2] - q[0]);
  A = Math.abs(A) / 2;
  CX = sx / n;
  CY = sy / n;
  return A > 1e-6 ? A : 0;
}
/** Numeric sanity: NaN, giant coordinates, degenerate share. */
export function sanity(m) {
  let nan = 0,
    deg = 0;
  for (const v of m.pos) if (!Number.isFinite(v) || Math.abs(v) > 1e5) nan++;
  const P = m.pos,
    I = m.idx;
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t] * 3,
      b = I[t + 1] * 3,
      c = I[t + 2] * 3;
    const x1 = P[b] - P[a],
      y1 = P[b + 1] - P[a + 1],
      z1 = P[b + 2] - P[a + 2],
      x2 = P[c] - P[a],
      y2 = P[c + 1] - P[a + 1],
      z2 = P[c + 2] - P[a + 2];
    if (Math.hypot(y1 * z2 - z1 * y2, z1 * x2 - x1 * z2, x1 * y2 - y1 * x2) < 1e-9) deg++;
  }
  return { nan, degenerate: deg, tris: I.length / 3 };
}
