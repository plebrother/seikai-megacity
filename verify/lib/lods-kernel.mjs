// Kernel of the checks lodsa (houses) and usable for any other family: measures one archetype on real lots at lod 0, 1, 2 and as far boxes.
// The mesh is drawn from the four sides and from above with a small software renderer (orthographic, back faces culled), so that only what is really seen counts:
// a wall behind balconies has the colour of the balconies. Leaves, nets and shared props are left out; walls and roofs count above `hc` (2.6 m, over fences, cars and bicycle sheds).
import { loadRegistry } from '../../src/buildings/index.js';
import { buildArchetype, farArchetype } from '../../src/engine/build.js';
import { MeshBuilder } from '../../core/meshbuilder.js';
import { unpackInfo, ZONE_LIST } from '../../core/constants.js';
import { encSize, decSize, keepFar } from '../../core/farpack.js';
import { dayColor, farWall, toSrgb, toLin } from './daycolor.mjs';
let reg;
export async function init() {
  reg = await loadRegistry();
}
export const lotOf = (s, i) => {
  const o = i * 9,
    { F, U } = s,
    f = unpackInfo(U[i * 3 + 2]);
  return {
    i,
    x: F[o],
    y: F[o + 1],
    z: F[o + 2],
    yaw: F[o + 3],
    w: F[o + 4],
    d: F[o + 5],
    h: F[o + 6],
    drop: F[o + 7],
    front: F[o + 8],
    arch: s.names[U[i * 3]],
    seed: U[i * 3 + 1],
    floors: f.floors,
    zone: ZONE_LIST[f.zone].key,
    int: f.intensity,
    flags: f.flags,
  };
};
const SKIP = new Set([23, 26, 27]),
  DIRS = [
    ['f', 0, 1, 2, 1],
    ['b', 0, 1, 2, -1],
    ['r', 2, 1, 0, 1],
    ['l', 2, 1, 0, -1],
    ['t', 0, 2, 1, 1],
  ]; // name, axis of u, axis of v, axis of depth, sign
/** Draws triangles P (9 numbers each) with colours C (linear) and returns the measures. */
function measure(P, C, n, b) {
  let lo = [1e9, 1e9, 1e9],
    hi = [-1e9, -1e9, -1e9];
  for (let t = 0; t < n * 9; t++) {
    const a = t % 3;
    if (P[t] < lo[a]) lo[a] = P[t];
    if (P[t] > hi[a]) hi[a] = P[t];
  }
  lo[0] = Math.max(lo[0], -b.w / 2 - 1.5);
  hi[0] = Math.min(hi[0], b.w / 2 + 1.5);
  lo[2] = Math.max(lo[2], -b.d / 2 - 1.5);
  hi[2] = Math.min(hi[2], b.d / 2 + 1.5);
  lo[1] = 0;
  const R = { wall: {} },
    step = (e) => Math.max(0.1, e / 190),
    N = new Float32Array(n * 3);
  for (let t = 0; t < n; t++) {
    const o = t * 9,
      x1 = P[o + 3] - P[o],
      y1 = P[o + 4] - P[o + 1],
      z1 = P[o + 5] - P[o + 2],
      x2 = P[o + 6] - P[o],
      y2 = P[o + 7] - P[o + 1],
      z2 = P[o + 8] - P[o + 2],
      nx = y1 * z2 - z1 * y2,
      ny = z1 * x2 - x1 * z2,
      nz = x1 * y2 - y1 * x2,
      l = Math.hypot(nx, ny, nz) || 1;
    N[t * 3] = nx / l;
    N[t * 3 + 1] = ny / l;
    N[t * 3 + 2] = nz / l;
  }
  for (const [name, au, av, aw, sg] of [DIRS[4], ...DIRS.slice(0, 4)]) {
    const su = step(hi[au] - lo[au]),
      sv = step(hi[av] - lo[av]),
      W = Math.max(1, Math.ceil((hi[au] - lo[au]) / su)),
      H = Math.max(1, Math.ceil((hi[av] - lo[av]) / sv)),
      Z = new Float32Array(W * H).fill(-1e9),
      I = new Int32Array(W * H).fill(-1);
    for (let t = 0; t < n; t++) {
      const nw = N[t * 3 + aw] * sg;
      if (nw < 0.02) continue;
      const o = t * 9,
        U = [0, 3, 6].map((k) => (P[o + k + au] - lo[au]) / su - 0.5),
        V = [0, 3, 6].map((k) => (P[o + k + av] - lo[av]) / sv - 0.5),
        D = [0, 3, 6].map((k) => P[o + k + aw] * sg),
        u0 = Math.max(0, Math.ceil(Math.min(...U))),
        u1 = Math.min(W - 1, Math.floor(Math.max(...U))),
        v0 = Math.max(0, Math.ceil(Math.min(...V))),
        v1 = Math.min(H - 1, Math.floor(Math.max(...V)));
      if (u0 > u1 || v0 > v1) continue;
      const den = (U[1] - U[0]) * (V[2] - V[0]) - (U[2] - U[0]) * (V[1] - V[0]);
      if (Math.abs(den) < 1e-9) continue;
      const k = 1 / den;
      for (let v = v0; v <= v1; v++)
        for (let u = u0; u <= u1; u++) {
          const p = ((u - U[0]) * (V[2] - V[0]) - (U[2] - U[0]) * (v - V[0])) * k,
            q = ((U[1] - U[0]) * (v - V[0]) - (u - U[0]) * (V[1] - V[0])) * k;
          if (p < -1e-6 || q < -1e-6 || p + q > 1.000001) continue;
          const d = D[0] + p * (D[1] - D[0]) + q * (D[2] - D[0]),
            i = v * W + u;
          if (d > Z[i]) {
            Z[i] = d;
            I[i] = t;
          }
        }
    }
    const ca = su * sv,
      col = [0, 0, 0];
    let A = 0;
    if (name === 't') {
      const Hh = Z.slice().sort();
      let top = 0;
      {
        let a = 0;
        for (let i = Hh.length - 1; i >= 0; i--) {
          a += ca;
          if (a >= 1.2) {
            top = Hh[i];
            break;
          }
        }
      }
      const hc = (R.hc = top > 3.6 ? 2.6 : top * 0.6),
        cu = new Float32Array(W),
        cv = new Float32Array(H);
      let vol = 0;
      const gc = [0, 0, 0],
        eu = Math.max(1, Math.round(0.4 / su)),
        ev = Math.max(1, Math.round(0.4 / sv));
      let ga = 0,
        body = 0;
      for (let v = 0; v < H; v++)
        for (let u = 0; u < W; u++) {
          const i = v * W + u;
          if (I[i] >= 0) {
            ga += ca;
            for (let k = 0; k < 3; k++) gc[k] += C[I[i] * 3 + k] * ca;
          }
          if (Z[i] <= hc) continue;
          if (
            u >= eu &&
            u < W - eu &&
            v >= ev &&
            v < H - ev &&
            Math.min(Z[i], Z[i - eu], Z[i + eu], Z[i - ev * W], Z[i + ev * W]) > Math.max(hc, 2.6)
          )
            body += ca;
          A += ca;
          vol += Z[i] * ca;
          cu[u] += sv;
          cv[v] += su;
          const t = I[i];
          for (let k = 0; k < 3; k++) col[k] += C[t * 3 + k] * ca;
        }
      R.area = A;
      R.body = body;
      R.ground = ga ? gc.map((x) => toSrgb(x / ga)) : null;
      R.mean = A ? vol / A : 0;
      {
        let a = 0;
        const lim = Math.max(1.2, A * 0.03);
        for (let i = Hh.length - 1; i >= 0; i--) {
          a += ca;
          if (a >= lim) {
            R.top = Hh[i];
            break;
          }
        }
      }
      R.roof = A ? col.map((x) => toSrgb(x / A)) : null;
      const need = (e) => Math.max(1.2, 0.25 * e),
        ex = (c, o0, s, e) => {
          let a = 0,
            z = c.length - 1;
          while (a < z && c[a] < e) a++;
          while (z > a && c[z] < e) z--;
          return [o0 + a * s, o0 + (z + 1) * s];
        };
      const mu = Math.max(...cu),
        mv = Math.max(...cv);
      R.x = ex(cu, lo[0], su, need(mu));
      R.z = ex(cv, lo[2], sv, need(mv));
      R.seen = [R.hc, 2.8, 9].map((h) => {
        cu.fill(0);
        cv.fill(0);
        let n = 0;
        for (let v = 0; v < H; v++)
          for (let u = 0; u < W; u++)
            if (Z[v * W + u] > h) {
              cu[u] += sv;
              cv[v] += su;
              n++;
            }
        return n * ca < 1.2
          ? null
          : [...ex(cu, lo[0], su, need(Math.max(...cu))), ...ex(cv, lo[2], sv, need(Math.max(...cv)))];
      });
      continue;
    } /* seen: outline of what is higher than two pixels at the distance of the change */
    for (let v = 0; v < H; v++) {
      const y = lo[1] + (v + 0.5) * sv;
      if (y < R.hc) continue;
      for (let u = 0; u < W; u++) {
        const t = I[v * W + u];
        if (t < 0 || N[t * 3 + aw] * sg < 0.75) continue;
        A += ca;
        for (let k = 0; k < 3; k++) col[k] += C[t * 3 + k] * ca;
      }
    }
    R.wall[name] = A > 1 ? [...col.map((x) => toSrgb(x / A)), A] : null;
  }
  return R;
}
export function meshMeasure(b, lod, stat) {
  const mb = new MeshBuilder(1 << 14);
  buildArchetype(reg.byId.get(b.arch), b, mb, lod);
  const m = mb.finish();
  if (!m) return null;
  const nt = m.idx.length / 3,
    P = new Float32Array(nt * 9),
    C = new Float32Array(nt * 3),
    memo = new Map();
  let n = 0;
  if (stat) stat.tris = nt;
  for (let t = 0; t < nt; t++) {
    const i = m.idx[t * 3],
      k = i * 4;
    if (SKIP.has(m.mat[k])) continue;
    for (let j = 0; j < 3; j++) {
      const v = m.idx[t * 3 + j] * 3;
      for (let a = 0; a < 3; a++) P[n * 9 + j * 3 + a] = m.pos[v + a];
    }
    const key = `${m.mat[k]},${m.mat[k + 1]},${m.mat[k + 2]},${m.mat[k + 3]},${m.col[k]},${m.col[k + 1]},${m.col[k + 2]}`;
    let c = memo.get(key);
    if (!c)
      memo.set(
        key,
        (c = dayColor(m.mat[k], m.col[k], m.col[k + 1], m.col[k + 2], m.mat[k + 1], m.mat[k + 2], m.mat[k + 3])),
      );
    C.set(c, n * 3);
    n++;
  }
  return measure(P, C, n, b);
}
/** The boxes as gen/stages/90-bake.mjs writes them (small parts of low buildings are left out) in the precision of data/far.skt. */
export function farMeasure(b) {
  const f = farArchetype(reg.byId.get(b.arch), b);
  let L = f.boxes || [[0, 0, b.w, b.d, 0, b.h]];
  if (L.length > 1 && b.h < 32)
    L = keepFar(
      L.map((q) => q[2] * q[3] * (q[5] - q[4])),
      L.map((q) => Math.max(q[2], q[3])),
    ).map((k) => L[k]);
  const P = [],
    C = [],
    pal = f.roof,
    wall = farWall(f.fac, f.color),
    roof = [toLin(pal >> 16), toLin((pal >> 8) & 255), toLin(pal & 255)];
  for (const [cx, cz, w0, d0, y0, y1] of L) {
    const w = decSize(encSize(w0)) / 2,
      d = decSize(encSize(d0)) / 2,
      m = new MeshBuilder(64);
    m.box(cx - w, y0 > 0 ? y0 : -b.drop, cz - d, cx + w, y1, cz + d);
    for (let t = 0; t < m.ni; t++) {
      const v = m.idx[t] * 3;
      P.push(m.pos[v], m.pos[v + 1], m.pos[v + 2]);
      if (t % 3 === 0) C.push(...(m.nor[m.idx[t] * 4 + 1] > 60 ? roof : wall));
    }
  }
  const r = measure(P, C, C.length / 3, b);
  r.roofRaw = [(f.roof >> 16) / 255, ((f.roof >> 8) & 255) / 255, (f.roof & 255) / 255];
  return r;
}
const dist = (a, b) => (a && b ? Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) : 0);
/** Differences of two levels: metres beyond nothing, colour distance. */
export function compare(a, b, lot, far, s = far ? 2 : 0) {
  const p = a.seen[s],
    r = b.seen[s],
    o = {
      seen: [
        p && r
          ? Math.max(...p.map((v, k) => Math.abs(v - r[k])))
          : p || r
            ? Math.max(0, (p ? a : b).top - [2.6, 2.8, 9][s])
            : 0,
        0,
        0,
      ],
    };
  return Object.assign(o, differ(a, b, lot, far));
}
function differ(a, b, lot, far) {
  const o = {},
    q = (k, d, size) => {
      o[k] = [Math.abs(d), Math.max(0.6, 0.04 * size), d];
    },
    sx = a.x[1] - a.x[0],
    sz = a.z[1] - a.z[0],
    body = (far ? a.body : Math.max(a.body, b.body)) > Math.max(9, 0.08 * lot.w * lot.d);
  /* body: higher than a fence and wider than 0.8 m, so nets, cars and masts are none */ if (body) {
    q('left', b.x[0] - a.x[0], sx);
    q('right', b.x[1] - a.x[1], sx);
    q('back', b.z[0] - a.z[0], sz);
    q('front', b.z[1] - a.z[1], sz);
    q('top', b.top - a.top, a.top);
    q('mean height', b.mean - a.mean, a.mean);
  } else {
    o.open = [0, 1, 0];
    if (a.ground && b.ground)
      o.ground = [
        dist(a.ground, b.ground),
        0.08,
        a.ground.map((v) => +v.toFixed(2)) + ' > ' + b.ground.map((v) => +v.toFixed(2)),
      ];
    return o;
  }
  const tot = Object.values(a.wall).reduce((s, w) => s + (w ? w[3] : 0), 0);
  if (far) {
    const all = (m) => {
        const c = [0, 0, 0];
        let A = 0;
        for (const w of Object.values(m.wall))
          if (w) {
            A += w[3];
            for (let k = 0; k < 3; k++) c[k] += w[k] * w[3];
          }
        return A ? c.map((v) => v / A) : null;
      },
      p = all(a),
      r = all(b);
    if (p && r) o.walls = [dist(p, r), 0.08, p.map((v) => +v.toFixed(2)) + ' > ' + r.map((v) => +v.toFixed(2))];
  } else
    for (const k of 'frbl') {
      const p = a.wall[k],
        r = b.wall[k];
      if (p && r && p[3] > 0.08 * tot && r[3] > 2)
        o['wall ' + k] = [
          dist(p, r),
          0.08,
          p.slice(0, 3).map((v) => +v.toFixed(2)) + ' > ' + r.slice(0, 3).map((v) => +v.toFixed(2)),
        ];
    }
  if (a.roof && b.roof)
    o.roof = [dist(a.roof, b.roof), 0.08, a.roof.map((v) => +v.toFixed(2)) + ' > ' + b.roof.map((v) => +v.toFixed(2))];
  return o;
}
export function job(J, s) {
  const rows = [];
  for (const i of J.lots) {
    const b = lotOf(s, i),
      st = {},
      L = [meshMeasure(b, 0, st), meshMeasure(b, 1), meshMeasure(b, 2)],
      F = farMeasure(b);
    if (L.some((l) => !l)) {
      rows.push({ i, empty: true });
      continue;
    }
    rows.push({
      i,
      at: [+b.x.toFixed(1), +b.z.toFixed(1)],
      size: `${b.w.toFixed(1)}x${b.d.toFixed(1)} fl ${b.floors}`,
      d: [compare(L[0], L[1], b), compare(L[1], L[2], b, false, 1), compare(L[2], F, b, true)],
    });
  }
  return { id: J.id, city: J.city, rows };
}
