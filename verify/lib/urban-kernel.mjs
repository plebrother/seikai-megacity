// Worker side of verify/checks/variety.mjs and lots.mjs. Shared: F, U (buildings.skt), order / start (lots sorted into square cells of C metres, CN cells a side), col, roof (written by job kind 'colour').
import { loadRegistry } from '../../src/buildings/index.js';
import { farArchetype } from '../../src/engine/build.js';
import { ZONE_LIST, unpackInfo } from '../../core/constants.js';
let S = null,
  arch = [];
export async function init(sh) {
  S = sh;
  if (sh.ids) {
    const reg = await loadRegistry();
    arch = sh.ids.map((id) => reg.byId.get(id));
  }
}
const rect = (o, i) => ({ x: o[i * 9], z: o[i * 9 + 2], a: o[i * 9 + 3], w: o[i * 9 + 4], d: o[i * 9 + 5] });
/** Depth in metres by which two rectangles overlap (0 = apart): smallest overlap over the four axes. */
export function depth(p, q) {
  let m = 1e9;
  for (const r of [p, q])
    for (const t of [r.a, r.a + Math.PI / 2]) {
      const c = Math.cos(t),
        s = Math.sin(t),
        h = (v) =>
          (v.w / 2) * Math.abs(Math.cos(v.a) * c + Math.sin(v.a) * s) +
          (v.d / 2) * Math.abs(Math.sin(v.a) * c - Math.cos(v.a) * s),
        o = h(p) + h(q) - Math.abs((p.x - q.x) * c - (p.z - q.z) * s);
      if (o <= 0) return 0;
      if (o < m) m = o;
    }
  return m;
}
/** Corners of a lot, front edge (+z) first. */
export function corners(r) {
  const c = Math.cos(r.a),
    s = Math.sin(r.a),
    P = (u, v) => [r.x + u * c + v * s, r.z - u * s + v * c];
  return [P(-r.w / 2, r.d / 2), P(r.w / 2, r.d / 2), P(r.w / 2, -r.d / 2), P(-r.w / 2, -r.d / 2)];
}
/** Ground covered by boxes [x, z, w, d], which may lie in each other, inside a lot of w x d. */
function union(B, w, d) {
  if (!B.length) return 0;
  const cl = (v, m) => Math.max(-m / 2, Math.min(m / 2, v)),
    R = B.map(([x, z, a, b]) => [cl(x - a / 2, w), cl(x + a / 2, w), cl(z - b / 2, d), cl(z + b / 2, d)]),
    X = [...new Set(R.flatMap((q) => [q[0], q[1]]))].sort((a, b) => a - b);
  let s = 0;
  for (let i = 1; i < X.length; i++) {
    const m = (X[i] + X[i - 1]) / 2,
      L = R.filter((q) => q[0] < m && q[1] > m)
        .map((q) => [q[2], q[3]])
        .sort((a, b) => a[0] - b[0]);
    let e = -1e9,
      t = 0;
    for (const [a, b] of L) {
      if (b <= e) continue;
      t += b - Math.max(a, e);
      e = b;
    }
    s += t * (X[i] - X[i - 1]);
  }
  return s;
}
export async function job(j) {
  const { F, U } = S;
  if (j.kind === 'colour') {
    for (const i of j.list) {
      const a = arch[U[i * 3]];
      if (!a) continue;
      const o = i * 9,
        f = unpackInfo(U[i * 3 + 2]);
      let r = null;
      try {
        r = farArchetype(a, {
          w: F[o + 4],
          d: F[o + 5],
          h: F[o + 6],
          drop: F[o + 7],
          front: F[o + 8],
          floors: f.floors,
          seed: U[i * 3 + 1],
          zone: ZONE_LIST[f.zone].key,
          int: f.intensity,
          flags: f.flags,
        });
      } catch {
        /* counted as colourless */
      }
      S.col[i] = r?.color ?? 0xffffffff;
      S.roof[i] = r?.roof ?? 0xffffffff;
    }
    return 0;
  }
  if (j.kind === 'foot') {
    let foot = 0,
      gfa = 0;
    for (const i of j.list) {
      const o = i * 9,
        f = unpackInfo(U[i * 3 + 2]),
        w = F[o + 4],
        d = F[o + 5];
      let c = 0;
      try {
        const r = farArchetype(arch[U[i * 3]], {
          w,
          d,
          h: F[o + 6],
          drop: F[o + 7],
          front: F[o + 8],
          floors: f.floors,
          seed: U[i * 3 + 1],
          zone: ZONE_LIST[f.zone].key,
          int: f.intensity,
          flags: f.flags,
        });
        c = union(
          (r?.boxes || [[0, 0, w, d, 0]]).filter((q) => !(q[4] > 0)),
          w,
          d,
        );
      } catch {
        c = w * d;
      }
      c = Math.min(c, w * d);
      foot += c;
      gfa += c * f.floors * 0.93;
    }
    return [foot, gfa];
  }
  if (j.kind === 'beside') {
    // pairs of lots that stand side by side in one row: [i, j, ...]; j stands on the +x side of i
    const out = [],
      { CN, C, start, order } = S;
    for (let cz = j.from; cz < j.to; cz++)
      for (let cx = 0; cx < CN; cx++) {
        const k = cz * CN + cx;
        for (let q = start[k]; q < start[k + 1]; q++) {
          const i = order[q],
            p = rect(F, i),
            c = Math.cos(p.a),
            s = Math.sin(p.a);
          let best = -1,
            bg = 3;
          const R = Math.ceil((p.w / 2 + 40) / C);
          for (let z = Math.max(0, cz - R); z <= Math.min(CN - 1, cz + R); z++)
            for (let x = Math.max(0, cx - R); x <= Math.min(CN - 1, cx + R); x++)
              for (let e = start[z * CN + x]; e < start[z * CN + x + 1]; e++) {
                const v = order[e];
                if (v === i) continue;
                const dx = F[v * 9] - p.x,
                  dz = F[v * 9 + 2] - p.z,
                  u = dx * c - dz * s;
                if (u <= 0) continue;
                const w = dx * s + dz * c,
                  gap = u - (p.w + F[v * 9 + 4]) / 2;
                if (gap > bg || gap < -2) continue;
                if (Math.abs(w) > (p.d + F[v * 9 + 5]) * 0.3) continue;
                if (Math.cos(F[v * 9 + 3] - p.a) < 0.9) continue;
                bg = gap;
                best = v;
              }
          if (best >= 0) out.push(i, best);
        }
      }
    return Uint32Array.from(out);
  }
  if (j.kind === 'overlap') return overlap(j);
}
// ---------------------------------------------------------------- lots against lots, roads, rails, rivers, sea
const segRect = (r, ax, az, bx, bz) => {
  // distance between a rectangle and a segment (0 when they touch), in the frame of the rectangle
  const c = Math.cos(r.a),
    s = Math.sin(r.a),
    L = (x, z) => [(x - r.x) * c - (z - r.z) * s, (x - r.x) * s + (z - r.z) * c],
    A = L(ax, az),
    B = L(bx, bz),
    X = r.w / 2,
    Z = r.d / 2,
    f = (t) => {
      const x = A[0] + (B[0] - A[0]) * t,
        z = A[1] + (B[1] - A[1]) * t;
      return Math.hypot(Math.max(0, Math.abs(x) - X), Math.max(0, Math.abs(z) - Z));
    };
  let lo = 0,
    hi = 1;
  for (let i = 0; i < 26; i++) {
    const a = lo + (hi - lo) / 3,
      b = hi - (hi - lo) / 3;
    if (f(a) <= f(b)) hi = b;
    else lo = a;
  }
  return Math.min(f((lo + hi) / 2), f(0), f(1));
}; // the distance to a convex set is convex along the segment
/** How deep a lot reaches into the polygon of a junction: largest distance of a point of its outline (every metre) or its middle from the border of the polygon, points inside only. */
function inJunction(p, G, cx, cz, nr) {
  const { jo, jp, jn } = S;
  let m = 0;
  const seen = new Set(),
    rad = Math.hypot(p.w, p.d) / 2,
    K = corners({ ...p, w: p.w - 0.02, d: p.d - 0.02 });
  let pts = null;
  for (let z = Math.max(0, cz - 1); z <= Math.min(G.CN - 1, cz + 1); z++)
    for (let x = Math.max(0, cx - 1); x <= Math.min(G.CN - 1, cx + 1); x++)
      for (let e = G.start[z * G.CN + x]; e < G.start[z * G.CN + x + 1]; e++) {
        const v = G.order[e];
        if (seen.has(v)) continue;
        seen.add(v);
        const a = jo[v],
          b = jo[v + 1];
        if (b - a < 3) continue;
        let x0 = 1e9,
          x1 = -1e9,
          z0 = 1e9,
          z1 = -1e9;
        for (let k = a; k < b; k++) {
          const X = jp[k * jn],
            Y = jp[k * jn + 1];
          if (X < x0) x0 = X;
          if (X > x1) x1 = X;
          if (Y < z0) z0 = Y;
          if (Y > z1) z1 = Y;
        }
        if (p.x + rad < x0 || p.x - rad > x1 || p.z + rad < z0 || p.z - rad > z1) continue;
        if (!pts) {
          pts = [[p.x, p.z]];
          for (let i = 0; i < 4; i++) {
            const A = K[i],
              B = K[(i + 1) % 4],
              n = Math.max(1, Math.ceil(Math.hypot(B[0] - A[0], B[1] - A[1])));
            for (let t = 0; t < n; t++) pts.push([A[0] + ((B[0] - A[0]) * t) / n, A[1] + ((B[1] - A[1]) * t) / n]);
          }
        }
        for (const [X, Y] of pts) {
          if (X < x0 || X > x1 || Y < z0 || Y > z1) continue;
          let ins = false,
            d = 1e9;
          for (let k = a, l = b - 1; k < b; l = k++) {
            const ax = jp[l * jn],
              az = jp[l * jn + 1],
              bx = jp[k * jn],
              bz = jp[k * jn + 1];
            if (az > Y !== bz > Y && X < ax + ((Y - az) * (bx - ax)) / (bz - az)) ins = !ins;
            const dx = bx - ax,
              dz = bz - az,
              t = Math.max(0, Math.min(1, ((X - ax) * dx + (Y - az) * dz) / (dx * dx + dz * dz || 1)));
            d = Math.min(d, Math.hypot(ax + dx * t - X, az + dz * t - Y));
          }
          if (ins && d > m) m = d;
        }
      }
  return m;
}
function overlap({ from, to }) {
  const { F, CN, C, start, order, seg, sstart, sorder, water, wn } = S,
    bad = [],
    M = { lot: 0, road: 0, rail: 0, river: 0, mask: 0, none: 0, junction: 0 },
    front = new Float32Array(0),
    far = [];
  for (let cz = from; cz < to; cz++)
    for (let cx = 0; cx < CN; cx++) {
      const k = cz * CN + cx;
      for (let q = start[k]; q < start[k + 1]; q++) {
        const i = order[q],
          p = rect(F, i),
          rad = Math.hypot(p.w, p.d) / 2;
        const R = Math.ceil((rad + S.maxr) / C);
        for (let z = cz; z <= Math.min(CN - 1, cz + R); z++)
          for (let x = z === cz ? cx : Math.max(0, cx - R); x <= Math.min(CN - 1, cx + R); x++) {
            const kk = z * CN + x;
            for (let e = start[kk]; e < start[kk + 1]; e++) {
              const v = order[e];
              if (kk === k && v <= i) continue;
              if (Math.hypot(F[v * 9] - p.x, F[v * 9 + 2] - p.z) > rad + Math.hypot(F[v * 9 + 4], F[v * 9 + 5]) / 2)
                continue;
              const o = depth(p, rect(F, v));
              if (o > S.tol) {
                M.lot++;
                bad.push([0, i, v, o]);
              }
            }
          }
        // linear things: seg holds [ax, az, bx, bz, half width at a, half width at b, kind (1 road, 2 rail, 3 river)] in cells of the same grid
        let near = 1e9;
        const nr = Math.ceil((rad + 45) / C),
          inner = (S.U[i * 3 + 2] >>> 24) & 64,
          fx = p.x + Math.sin(p.a) * (p.d / 2),
          fz = p.z + Math.cos(p.a) * (p.d / 2),
          seen = new Set();
        let we = -1;
        const worst = [0, 0, 0, 0]; // roads and rails are flat ended pieces, rivers have round joints
        for (let z = Math.max(0, cz - nr); z <= Math.min(CN - 1, cz + nr); z++)
          for (let x = Math.max(0, cx - nr); x <= Math.min(CN - 1, cx + nr); x++)
            for (let e = sstart[z * CN + x]; e < sstart[z * CN + x + 1]; e++) {
              const v = sorder[e];
              if (seen.has(v)) continue;
              seen.add(v);
              const o = v * 7,
                ax = seg[o],
                az = seg[o + 1],
                bx = seg[o + 2],
                bz = seg[o + 3],
                h = Math.min(seg[o + 4], seg[o + 5]),
                kd = seg[o + 6];
              const dx = bx - ax,
                dz = bz - az,
                t = Math.max(0, Math.min(1, ((p.x - ax) * dx + (p.z - az) * dz) / (dx * dx + dz * dz || 1))),
                dc = Math.hypot(ax + dx * t - p.x, az + dz * t - p.z);
              if (kd === 4) {
                if (inner) continue;
                if (p.w * p.d > 900) near = Math.min(near, segRect(p, ax, az, bx, bz) - h - 3);
                else {
                  const u = Math.max(0, Math.min(1, ((fx - ax) * dx + (fz - az) * dz) / (dx * dx + dz * dz || 1)));
                  near = Math.min(near, Math.hypot(ax + dx * u - fx, az + dz * u - fz) - h - 3);
                }
                continue;
              }
              if (dc > rad + h) continue;
              const L = Math.hypot(dx, dz),
                dep =
                  kd === 3
                    ? h - segRect(p, ax, az, bx, bz)
                    : depth(p, { x: (ax + bx) / 2, z: (az + bz) / 2, a: Math.atan2(-dz, dx), w: L, d: 2 * h });
              if (dep > worst[kd]) {
                worst[kd] = dep;
                if (kd === 1) we = v;
              }
            }
        if (S.js) {
          const G = S.js,
            j = inJunction(p, G, cx, cz, nr);
          if (j > S.tol) {
            M.junction++;
            bad.push([5, i, -1, j]);
          }
        }
        for (const kd of [1, 2, 3])
          if (worst[kd] > S.tol) {
            M[['', 'road', 'rail', 'river'][kd]]++;
            bad.push([kd, i, kd === 1 ? we : -1, worst[kd]]);
          }
        const wet = [[p.x, p.z], ...corners({ ...p, w: p.w - 1, d: p.d - 1 })].filter(
          ([x, z]) => water[Math.round((z + 24000) / 10) * wn + Math.round((x + 24000) / 10)] === 1,
        ).length;
        if (wet >= 2) {
          M.mask++;
          bad.push([4, i, -1, wet]);
        }
        if (!inner && near > 9) {
          M.none++;
          if (far.length < 300) far.push([i, Math.min(near, 999)]);
        }
      }
    }
  bad.sort((a, b) => b[3] - a[3]);
  return { M, bad: bad.slice(0, 200), far };
}
