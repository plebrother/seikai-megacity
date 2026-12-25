// Kernel of verify/checks/doorsb.mjs: builds real lots and looks at doors and foundations as a walker would, from the triangles alone.
import { loadRegistry } from '../../src/buildings/index.js';
import { buildArchetype } from '../../src/engine/build.js';
import { MeshBuilder } from '../../core/meshbuilder.js';
import { lotOf } from './lods-kernel.mjs';
let reg;
export async function init() {
  reg = await loadRegistry();
  Error.stackTraceLimit = 24;
}
const DOOR = /at (?:\w+\.)?(door|entrance|shopFront|rollerDoor)\b/,
  DOCK = /at (?:\w+\.)?(loadingDock|dock\w*)\b/i,
  GATE = /at (?:\w+\.)?(gate|gateLeaf|schoolGate|terminalGate)\b/, // the leaf of a gate opens: no obstacle
  KIND = { door: 1, entrance: 2, shopFront: 3, rollerDoor: 4 };
/** Notes for every triangle which door drew it: the call stack is read once per change of colour. */
class Tagged extends MeshBuilder {
  constructor(c) {
    super(c);
    this.tag = 0;
    this.tags = [];
  }
  mat(id, p0, p1) {
    const s = new Error().stack,
      m = DOOR.exec(s);
    this.tag = m ? (DOCK.test(s) ? 9 : s.includes('at upperShop') ? 0 : KIND[m[1]]) : GATE.test(s) ? 8 : 0;
    return super.mat(id, p0, p1);
  }
  i3(a, b, c) {
    this.tags[this.ni / 3] = this.tag;
    super.i3(a, b, c);
  }
}
const C = 0.25,
  STEP = 0.4,
  HEAD = 1.75; // cell, highest step, free height
export function mesh(b, lod) {
  const mb = lod ? new MeshBuilder(1 << 14) : new Tagged(1 << 15);
  buildArchetype(reg.byId.get(b.arch), b, mb, lod);
  const n = mb.ni / 3,
    P = new Float32Array(n * 9),
    T = new Uint8Array(n),
    M = new Uint8Array(n);
  for (let t = 0; t < n; t++) {
    M[t] = mb.mat4[mb.idx[t * 3] * 4];
    for (let k = 0; k < 3; k++) for (let e = 0; e < 3; e++) P[t * 9 + k * 3 + e] = mb.pos[mb.idx[t * 3 + k] * 3 + e];
    T[t] = lod ? 0 : mb.tags[t];
  }
  return { P, T, M, n };
}
const normal = (P, o) => {
  const x1 = P[o + 3] - P[o],
    y1 = P[o + 4] - P[o + 1],
    z1 = P[o + 5] - P[o + 2],
    x2 = P[o + 6] - P[o],
    y2 = P[o + 7] - P[o + 1],
    z2 = P[o + 8] - P[o + 2],
    a = [y1 * z2 - z1 * y2, z1 * x2 - x1 * z2, x1 * y2 - y1 * x2],
    l = Math.hypot(...a);
  return l < 1e-7 ? null : [a[0] / l, a[1] / l, a[2] / l, l / 2];
};
/** Doors: groups of touching triangles drawn by one kind of door. foot, box, side they face. */
export function doors({ P, T, n }) {
  const B = [];
  for (let t = 0; t < n; t++)
    if (T[t] && T[t] !== 8) {
      const o = t * 9,
        N = normal(P, o);
      if (!N) continue;
      const q = { k: T[t], N, lo: [1e9, 1e9, 1e9], hi: [-1e9, -1e9, -1e9] };
      for (let i = 0; i < 9; i++) {
        const a = i % 3,
          v = P[o + i];
        if (v < q.lo[a]) q.lo[a] = v;
        if (v > q.hi[a]) q.hi[a] = v;
      }
      B.push(q);
    }
  const p = B.map((_, i) => i),
    root = (i) => {
      while (p[i] !== i) i = p[i] = p[p[i]];
      return i;
    },
    ord = B.map((_, i) => i).sort((i, j) => B[i].lo[0] - B[j].lo[0]),
    e = 0.06;
  for (let a = 0; a < ord.length; a++) {
    const u = B[ord[a]];
    for (let c = a + 1; c < ord.length; c++) {
      const v = B[ord[c]];
      if (v.lo[0] > u.hi[0] + e) break;
      if (
        u.k === v.k &&
        v.lo[1] <= u.hi[1] + e &&
        v.hi[1] >= u.lo[1] - e &&
        v.lo[2] <= u.hi[2] + e &&
        v.hi[2] >= u.lo[2] - e
      )
        p[root(ord[c])] = root(ord[a]);
    }
  }
  const G = new Map();
  B.forEach((q, i) => {
    const r = root(i),
      g = G.get(r) || { k: q.k, lo: [1e9, 1e9, 1e9], hi: [-1e9, -1e9, -1e9], n: {} };
    for (const a of [0, 1, 2]) {
      g.lo[a] = Math.min(g.lo[a], q.lo[a]);
      g.hi[a] = Math.max(g.hi[a], q.hi[a]);
    }
    if (Math.abs(q.N[1]) < 0.3) {
      const y = Math.round(Math.atan2(q.N[0], q.N[2]) / (Math.PI / 8)),
        up = (g.n[y] ||= { a: 0, x: 0, z: 0 });
      up.a += q.N[3];
      up.x += q.N[0] * q.N[3];
      up.z += q.N[2] * q.N[3];
    }
    G.set(r, g);
  });
  return [...G.values()]
    .filter((g) => g.hi[1] - g.lo[1] > 1.7 && Math.max(g.hi[0] - g.lo[0], g.hi[2] - g.lo[2]) > 0.6)
    .map((g) => {
      const f = Object.values(g.n).sort((a, c) => c.a - a.a)[0];
      if (!f) return null;
      const l = Math.hypot(f.x, f.z);
      return { k: g.k, foot: g.lo[1], lo: g.lo, hi: g.hi, nx: f.x / l, nz: f.z / l };
    })
    .filter(Boolean);
}
/** Floors (surfaces one can stand on) and walls per cell, and the cells a walker reaches from the street. */
export function walk({ P, T, n }, b) {
  const x0 = -b.w / 2 - 1.5,
    z0 = -b.d / 2 - 1.5,
    W = Math.ceil((b.w + 3) / C),
    D = Math.ceil((b.d + 3) / C),
    fl = Array.from({ length: W * D }, () => []),
    wl = Array.from({ length: W * D }, () => []);
  for (let t = 0; t < n; t++) {
    if (T[t] === 8) continue;
    const o = t * 9,
      N = normal(P, o);
    if (!N) continue;
    const ys = [P[o + 1], P[o + 4], P[o + 7]],
      lo = Math.min(...ys),
      hi = Math.max(...ys);
    if (lo > 6 || hi < -b.drop - 3) continue;
    const xs = [P[o], P[o + 3], P[o + 6]],
      zs = [P[o + 2], P[o + 5], P[o + 8]],
      i0 = Math.max(0, Math.floor((Math.min(...xs) - x0) / C)),
      i1 = Math.min(W - 1, Math.floor((Math.max(...xs) - x0) / C)),
      j0 = Math.max(0, Math.floor((Math.min(...zs) - z0) / C)),
      j1 = Math.min(D - 1, Math.floor((Math.max(...zs) - z0) / C));
    if (Math.abs(N[1]) > 0.5) {
      const den = (xs[1] - xs[0]) * (zs[2] - zs[0]) - (xs[2] - xs[0]) * (zs[1] - zs[0]);
      if (Math.abs(den) < 1e-9) continue;
      for (let j = j0; j <= j1; j++)
        for (let i = i0; i <= i1; i++) {
          const x = x0 + (i + 0.5) * C,
            z = z0 + (j + 0.5) * C,
            f = ((x - xs[0]) * (zs[2] - zs[0]) - (xs[2] - xs[0]) * (z - zs[0])) / den,
            g = ((xs[1] - xs[0]) * (z - zs[0]) - (x - xs[0]) * (zs[1] - zs[0])) / den;
          if (f < -0.001 || g < -0.001 || f + g > 1.002) continue;
          const y = ys[0] + f * (ys[1] - ys[0]) + g * (ys[2] - ys[0]);
          (N[1] > 0 ? fl : wl)[j * W + i].push(N[1] > 0 ? y : [y, y]);
        }
    } else if (hi - lo > 0.3) {
      // steep faces: cells their lower edge line passes; a triangle is cut into strips of one cell
      const E = [
        [0, 1],
        [1, 2],
        [2, 0],
      ];
      for (const [a, c] of E) {
        const L = Math.hypot(xs[c] - xs[a], zs[c] - zs[a]),
          m = Math.max(1, Math.ceil(L / (C * 0.45)));
        if (L < 0.02 && ys[a] === ys[c]) continue;
        for (let k = 0; k <= m; k++) {
          const x = xs[a] + ((xs[c] - xs[a]) * k) / m,
            z = zs[a] + ((zs[c] - zs[a]) * k) / m,
            i = Math.floor((x - x0) / C),
            j = Math.floor((z - z0) / C);
          if (i < 0 || j < 0 || i >= W || j >= D) continue;
          let u = 1e9,
            v = -1e9;
          for (const [p, q] of E) {
            const dx = xs[q] - xs[p],
              dz = zs[q] - zs[p],
              l2 = dx * dx + dz * dz;
            if (l2 < 1e-8) {
              if (Math.hypot(x - xs[p], z - zs[p]) < C * 0.3) {
                u = Math.min(u, ys[p], ys[q]);
                v = Math.max(v, ys[p], ys[q]);
              }
              continue;
            }
            const s = ((x - xs[p]) * dx + (z - zs[p]) * dz) / l2;
            if (s < -0.001 || s > 1.001 || Math.hypot(xs[p] + s * dx - x, zs[p] + s * dz - z) > C * 0.3) continue;
            const y = ys[p] + s * (ys[q] - ys[p]);
            u = Math.min(u, y);
            v = Math.max(v, y);
          }
          if (v - u > 0.05) wl[j * W + i].push([u, v]);
        }
      }
    }
  }
  for (let j = 0; j < D; j++)
    for (let i = 0; i < W; i++) {
      const z = z0 + (j + 0.5) * C,
        x = x0 + (i + 0.5) * C;
      if (z > b.d / 2) fl[j * W + i].push(b.front);
      else if (Math.abs(x) > b.w / 2 || z < -b.d / 2) fl[j * W + i].push(-0.05);
    }
  const F = fl.map((L, c) => {
    L.sort((p, q) => p - q);
    const r = [];
    for (const y of L)
      if (!r.length || y - r[r.length - 1][0] > 0.05) r.push([y, 0]);
      else r[r.length - 1][0] = y;
    return r.filter(([y], k) => {
      if (r.some(([v]) => v > y + 0.45 && v < y + HEAD)) return false;
      return !wl[c].some(([u, v]) => u < y + HEAD && v > y + 0.45);
    });
  });
  const Q = [];
  const seed = (i, j, y, e) => {
    for (const f of F[j * W + i])
      if (!f[1] && Math.abs(f[0] - y) < e) {
        f[1] = 1;
        Q.push([i, j, f[0]]);
      }
  };
  for (let i = 0; i < W; i++) seed(i, D - 1, b.front, 0.02);
  const side = (s) => {
    const i = s < 0 ? 0 : W - 1;
    for (let j = 0; j < D; j++) seed(i, j, -0.05, 0.02);
  };
  if (b.flags & 17) side(-1);
  if (b.flags & 33) side(1); // streets beside the lot (corner, side left, side right)
  while (Q.length) {
    const [i, j, y] = Q.pop();
    for (const [a, c] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      const u = i + a,
        v = j + c;
      if (u < 0 || v < 0 || u >= W || v >= D) continue;
      for (const f of F[v * W + u])
        if (!f[1] && Math.abs(f[0] - y) <= STEP) {
          f[1] = 1;
          Q.push([u, v, f[0]]);
        }
    }
  }
  /** The place before a door nobody reaches from the street: its size in cells, and whether a jump of 0.4 to 1.6 m without a wall is all that parts it from the reached ground (then steps are missing). */
  const yard = (x, z, y) => {
    const i = Math.floor((x - x0) / C),
      j = Math.floor((z - z0) / C),
      S = new Set(),
      Y = [];
    let gap = 0;
    for (const f of F[j * W + i] || [])
      if (!f[1] && Math.abs(f[0] - y) < 0.45) {
        S.add(f);
        Y.push([i, j, f[0]]);
        break;
      }
    while (Y.length) {
      const [p, q, h] = Y.pop();
      for (const [a, c] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]) {
        const u = p + a,
          v = q + c;
        if (Math.abs(x0 + (u + 0.5) * C) > b.w / 2 || z0 + (v + 0.5) * C < -b.d / 2 || v >= D) continue;
        for (const f of F[v * W + u]) {
          const e = Math.abs(f[0] - h);
          if (f[1]) {
            if (e > STEP && e < 1.6) gap = Math.max(gap, e);
          } else if (e <= STEP && !S.has(f)) {
            S.add(f);
            Y.push([u, v, f[0]]);
          }
        }
      }
    }
    return { n: S.size, gap };
  };
  return {
    yard,
    at: (x, z) => {
      const i = Math.floor((x - x0) / C),
        j = Math.floor((z - z0) / C);
      return i < 0 || j < 0 || i >= W || j >= D ? null : F[j * W + i];
    },
    raw: (x, z) => {
      const i = Math.floor((x - x0) / C),
        j = Math.floor((z - z0) / C);
      return i < 0 || j < 0 || i >= W || j >= D ? null : fl[j * W + i];
    },
  };
}
/** Foundations: seen from each side, every column that is covered just above the lot has to be covered down to the lower edge as well. Returns the worst hole in metres. */
function skirt({ P, n }, b, lod) {
  let worst = { h: 0 };
  const Y0 = -b.drop + 0.06;
  for (const [au, aw, sg, len, low] of [
    [0, 2, 1, b.w, Math.max(-b.drop, b.front - 0.02) + 0.06],
    [0, 2, -1, b.w, Y0],
    [2, 0, 1, b.d, Y0],
    [2, 0, -1, b.d, Y0],
  ]) {
    const W = Math.ceil(len / 0.3),
      H = Math.max(1, Math.ceil(-low / 0.12)),
      G = new Uint8Array(W * (H + 1)); // row H: 0.25 m above the lot
    for (let t = 0; t < n; t++) {
      const o = t * 9,
        ys = [P[o + 1], P[o + 4], P[o + 7]];
      if (Math.min(...ys) > 0.3) continue;
      const N = normal(P, o);
      if (!N || N[aw === 2 ? 2 : 0] * sg < 0.05) continue;
      const us = [P[o + au], P[o + 3 + au], P[o + 6 + au]],
        den = (us[1] - us[0]) * (ys[2] - ys[0]) - (us[2] - us[0]) * (ys[1] - ys[0]);
      if (Math.abs(den) < 1e-9) continue;
      const u0 = Math.max(0, Math.floor((Math.min(...us) + len / 2) / 0.3 - 0.5)),
        u1 = Math.min(W - 1, Math.ceil((Math.max(...us) + len / 2) / 0.3));
      for (let r = 0; r <= H; r++) {
        const y = r === H ? 0.25 : low + ((r + 0.5) * -low) / H;
        for (let u = u0; u <= u1; u++) {
          const x = -len / 2 + (u + 0.5) * 0.3,
            f = ((x - us[0]) * (ys[2] - ys[0]) - (us[2] - us[0]) * (y - ys[0])) / den,
            g = ((us[1] - us[0]) * (y - ys[0]) - (x - us[0]) * (ys[1] - ys[0])) / den;
          if (f > -0.001 && g > -0.001 && f + g < 1.001) G[r * W + u] = 1;
        }
      }
    }
    for (let u = 1; u < W - 1; u++) {
      if (lod < 2 ? false : !G[H * W + u]) continue;
      let c = 0;
      for (let r = 0; r < H; r++) if (!G[r * W + u]) c++;
      const h = (c * -low) / H;
      if (h > worst.h)
        worst = {
          h,
          side: aw === 2 ? (sg > 0 ? 'front' : 'back') : sg > 0 ? 'right' : 'left',
          u: -len / 2 + (u + 0.5) * 0.3,
        };
    }
  }
  return worst;
}
const NAME = ['', 'door', 'entrance', 'shop front', 'roller door'];
/** All tests on one lot. m0 may be a mesh with planted faults. */
export function judge(b, m0) {
  const out = [],
    G = walk(m0, b),
    D = doors(m0),
    s = { doors: 0, ground: 0, reached: 0, dock: 0, upper: 0, yard: 0 };
  for (const d of D) {
    if (d.k === 9) {
      s.dock++;
      continue;
    }
    s.doors++;
    const cx = (d.lo[0] + d.hi[0]) / 2,
      cz = (d.lo[2] + d.hi[2]) / 2,
      hw = Math.abs(d.nx) > Math.abs(d.nz) ? (d.hi[2] - d.lo[2]) / 2 : (d.hi[0] - d.lo[0]) / 2,
      dep = Math.abs(d.nx) > Math.abs(d.nz) ? (d.hi[0] - d.lo[0]) / 2 : (d.hi[2] - d.lo[2]) / 2,
      tx = d.nz,
      tz = -d.nx,
      up = d.foot > 1.6 ? (s.upper++, true) : false;
    if (!up) s.ground++;
    const Fl = [],
      Fo = [];
    let reach = false,
      seen = false,
      spot = null;
    const m = Math.max(1, Math.round((hw * 2) / 0.4));
    for (let i = 0; i <= m; i++) {
      let floor = -1e9,
        fo = -1e9;
      for (const e of [
        ...(dep > 0.3 ? [-dep, -dep / 2, 0] : []),
        0.3,
        0.55,
        0.8,
        1.05,
        1.3,
      ]) /* a canopy or a step belongs to the door: the place under it counts as well */ {
        const u = -hw + 0.2 + ((hw * 2 - 0.4) * i) / m,
          x = cx + tx * u + d.nx * (dep + e),
          z = cz + tz * u + d.nz * (dep + e),
          R = G.raw(x, z),
          A = G.at(x, z);
        if (!R) continue;
        seen = true;
        for (const y of R)
          if (y < d.foot + (e > 0 ? 0.9 : 0.3) && e < 0.6) {
            if (y > floor) floor = y;
            if (e > 0 && y > fo) fo = y;
          }
        if (!up)
          for (const f of A)
            if (Math.abs(f[0] - d.foot) < 0.45) {
              if (f[1]) reach = true;
              else if (e > 0 && !spot) spot = [x, z, f[0]];
            }
      }
      Fl.push(floor);
      Fo.push(fo);
    }
    const mid = (L, k) => L.sort((p, q) => p - q)[Math.floor(L.length * k)],
      floor = mid(Fl, 0.5),
      before = mid(Fo, 0.3); // the middle of all places along the door: a post or a crate does not count; buried is a door only when 7 of 10 places are too high (goods and pots stand before shops)
    const at = [cx, cz],
      what = `${NAME[d.k]} at ${cx.toFixed(1)}, ${cz.toFixed(1)}`;
    if (!seen) continue;
    if (up) {
      if (d.foot < 6 && floor < d.foot - 0.45)
        out.push({ kind: 'upper door over nothing', what, at, v: d.foot - Math.max(floor, -b.drop) });
      continue;
    }
    if (floor < d.foot - 0.4) out.push({ kind: 'door in the air', what, at, v: d.foot - Math.max(floor, -b.drop) });
    else if (before > d.foot + 0.3) out.push({ kind: 'door under the ground', what, at, v: before - d.foot });
    if (reach) {
      s.reached++;
      continue;
    }
    const y = spot && G.yard(...spot);
    out.push({
      kind: d.k === 2 || d.k === 3 ? 'entrance not reached' : 'other door not reached',
      what,
      at,
      v: y?.gap || 1,
      yard: d.k === 1 && y && y.n >= 40 && !y.gap,
    });
  }
  // a back door onto a closed yard of at least 2.5 m2 is reached through the building, as long as some door of the lot is reached from the street (or the back door is the only door of the kit on the lot: castles and halls draw their own portals)
  if (s.reached || out.every((o) => o.yard))
    for (let i = out.length - 1; i >= 0; i--)
      if (out[i].yard) {
        out.splice(i, 1);
        s.yard++;
      }
  return { out, s };
}
export function job(J, sh) {
  const R = [];
  for (const i of J.lots) {
    const b = lotOf(sh, i);
    try {
      const m = mesh(b, 0),
        { out, s } = judge(b, m);
      for (const lod of [0, 1, 2]) {
        const k = skirt(lod ? mesh(b, lod) : m, b, lod);
        if (k.h > 0.15)
          out.push({
            kind: `wall ends above the ground, lod ${lod}`,
            what: `${k.side} at ${k.u.toFixed(1)}`,
            at: [0, 0],
            v: k.h,
          });
      }
      if (!s.ground && s.dock + s.upper === 0) s.none = 1;
      R.push({
        id: J.id,
        i,
        at: [b.x, b.z],
        size: `${b.w.toFixed(1)}x${b.d.toFixed(1)} front ${b.front.toFixed(2)} drop ${b.drop.toFixed(2)} flags ${b.flags}`,
        out,
        s,
      });
    } catch (e) {
      R.push({
        id: J.id,
        i,
        at: [b.x, b.z],
        size: '',
        out: [{ kind: 'thrown', what: String(e).slice(0, 80), at: [0, 0], v: 1 }],
        s: {},
      });
    }
    if (J.plant) {
      const m = mesh(b, 0),
        F = R[R.length - 1],
        n0 = (k) => F.out.filter((o) => o.kind === k).length,
        raise = { ...m, P: m.P.slice() };
      for (let t = 0; t < m.n; t++) if (m.T[t] && m.T[t] < 8) for (const k of [1, 4, 7]) raise.P[t * 9 + k] += 0.9;
      const z = b.d / 2 - 0.1,
        X = b.w / 2 + 1.6,
        H = 4,
        wall = [-X, -5, z, X, -5, z, X, H, z, -X, -5, z, X, H, z, -X, H, z],
        P = new Float32Array(m.n * 9 + 18);
      P.set(m.P);
      P.set(wall, m.n * 9);
      const T = new Uint8Array(m.n + 2);
      T.set(m.T);
      const cut = { ...m, P: m.P.slice() };
      for (let t = 0; t < m.n; t++)
        if (Math.min(m.P[t * 9 + 1], m.P[t * 9 + 4], m.P[t * 9 + 7]) < -0.05)
          for (let k = 0; k < 9; k++) cut.P[t * 9 + k] = 0;
      const c = (x, k) => x.out.filter((o) => o.kind.startsWith(k)).length,
        f2 = { ...b, flags: 0 };
      F.plant = {
        raised: F.s.ground
          ? ((g) => c(g, 'door in the air') > c(F, 'door in the air') || g.s.reached < F.s.reached)(judge(b, raise))
          : null,
        walled:
          F.s.reached && !doors(m).some((d) => d.hi[2] > b.d / 2 - 1.5)
            ? /* a door right at the street would stand before the wall */ judge(f2, { P, T, n: m.n + 2 }).s.reached ===
              0
            : null,
        cut: b.drop > 0.4 ? skirt(cut, b, 0).h > 0.2 : null,
      };
      void n0;
    }
  }
  return R;
}
