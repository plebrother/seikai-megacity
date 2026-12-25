// Where is the wall? Builds the real archetype of a lot once and looks at it from the street like a range finder: a grid of distances for
// every side, 0.25 m wide. A walkway door is put where the wall is flat over the door and nothing sticks out into the bridge.
import { MeshBuilder } from '../../core/meshbuilder.js';
import { buildArchetype } from '../../src/engine/build.js';
import { Rng } from '../../core/rng.js';

const { min, max, abs, floor, ceil, hypot } = Math,
  Q = 0.25,
  DEEP = 14,
  LOW = 3,
  HIGH = 22;
/** Frames of the four sides: along (a) and outward (n) in lot coordinates, both seen as x, z. Along runs to the right for somebody who looks at the wall from outside. */
export const SIDES = {
  f: { a: [1, 0], n: [0, 1] },
  b: { a: [-1, 0], n: [0, -1] },
  r: { a: [0, -1], n: [1, 0] },
  l: { a: [0, 1], n: [-1, 0] },
};
export const sideLen = (l, s) => (s === 'f' || s === 'b' ? l.w : l.d),
  sideOut = (l, s) => (s === 'f' || s === 'b' ? l.d : l.w) / 2;
/** World position of a point on a side: u along the wall from its middle, o metres outside of the lot line. */
export function onSide(l, s, u, o) {
  const S = SIDES[s],
    q = sideOut(l, s) + o,
    x = S.a[0] * u + S.n[0] * q,
    z = S.a[1] * u + S.n[1] * q,
    c = Math.cos(l.yaw),
    k = Math.sin(l.yaw);
  return [l.x + x * c + z * k, l.z - x * k + z * c];
}
export function outward(l, s) {
  const n = SIDES[s].n,
    c = Math.cos(l.yaw),
    k = Math.sin(l.yaw);
  return [n[0] * c + n[1] * k, -n[0] * k + n[1] * c];
}

export class Facades {
  constructor(reg) {
    this.reg = reg;
    this.geo = new Map();
    this.maps = new Map();
  }
  mesh(l) {
    let g = this.geo.get(l.id);
    if (g === undefined) {
      g = null;
      const a = this.reg.byId.get(l.arch);
      if (a)
        try {
          const mb = new MeshBuilder(1 << 14);
          buildArchetype(a, { ...l }, mb, 0);
          g = { p: mb.pos.slice(0, mb.nv * 3), i: mb.idx.slice(0, mb.ni) };
        } catch {
          g = null;
        }
      this.geo.set(l.id, g);
    }
    return g;
  }
  /** Distances of the outermost surface from the lot line (negative = behind it), rows upwards from LOW above the lot base. */
  map(l, s) {
    const k = l.id + s;
    let m = this.maps.get(k);
    if (m !== undefined) return m;
    const g = this.mesh(l);
    if (!g) {
      this.maps.set(k, null);
      return null;
    }
    const S = SIDES[s],
      L = sideLen(l, s),
      O = sideOut(l, s),
      nu = ceil(L / Q),
      nv = ceil((HIGH - LOW) / Q),
      D = new Float32Array(nu * nv).fill(-99),
      P = g.p,
      I = g.i,
      u0 = -L / 2;
    const put = (u, y, d) => {
      const i = floor((u - u0) / Q),
        j = floor((y - LOW) / Q);
      if (i >= 0 && j >= 0 && i < nu && j < nv && d > D[j * nu + i]) D[j * nu + i] = d;
    };
    const T = [
      [0, 0, 0],
      [0, 0, 0],
      [0, 0, 0],
    ];
    for (let t = 0; t < I.length; t += 3) {
      let lo = 1e9,
        hi = -1e9,
        far = -1e9;
      for (let c = 0; c < 3; c++) {
        const o = I[t + c] * 3,
          x = P[o],
          y = P[o + 1],
          z = P[o + 2],
          v = T[c];
        v[0] = x * S.a[0] + z * S.a[1];
        v[1] = y;
        v[2] = x * S.n[0] + z * S.n[1] - O;
        lo = min(lo, y);
        hi = max(hi, y);
        far = max(far, v[2]);
      }
      if (hi < LOW || lo > HIGH || far < -DEEP) continue;
      const [A, B, C] = T;
      for (const [a, b] of [
        [A, B],
        [B, C],
        [C, A],
      ]) {
        const n = min(600, ceil(hypot(b[0] - a[0], b[1] - a[1]) / 0.18) + 1);
        for (let i = 0; i <= n; i++) {
          const w = i / n;
          put(a[0] + (b[0] - a[0]) * w, a[1] + (b[1] - a[1]) * w, a[2] + (b[2] - a[2]) * w);
        }
      }
      const det = (B[0] - A[0]) * (C[1] - A[1]) - (C[0] - A[0]) * (B[1] - A[1]);
      if (abs(det) < 0.01) continue; // seen edge on, or tiny
      const i0 = max(0, floor((min(A[0], B[0], C[0]) - u0) / Q)),
        i1 = min(nu - 1, floor((max(A[0], B[0], C[0]) - u0) / Q)),
        j0 = max(0, floor((lo - LOW) / Q)),
        j1 = min(nv - 1, floor((hi - LOW) / Q));
      for (let j = j0; j <= j1; j++)
        for (let i = i0; i <= i1; i++) {
          const u = u0 + (i + 0.5) * Q - A[0],
            y = LOW + (j + 0.5) * Q - A[1],
            b = (u * (C[1] - A[1]) - (C[0] - A[0]) * y) / det,
            c = ((B[0] - A[0]) * y - u * (B[1] - A[1])) / det;
          if (b < -1e-6 || c < -1e-6 || b + c > 1 + 1e-6) continue;
          const d = A[2] + b * (B[2] - A[2]) + c * (C[2] - A[2]);
          if (d > D[j * nu + i]) D[j * nu + i] = d;
        }
    }
    m = { D, nu, nv, u0, L };
    this.maps.set(k, m);
    return m;
  }
  /** Is there a wall for a door of a bridge with half width h whose floor lies y above the lot base, at u? Returns the distance of the wall from the lot line or null.
   *  reach: how far behind the lot line it may be. The whole bridge (girder to roof) must be free in front of it. */
  door(l, s, u, y, h, reach = 9) {
    const m = this.map(l, s);
    if (!m || abs(u) > m.L / 2 - h - 0.35 || y - 1 < LOW || y + 3.4 > HIGH) return null;
    const { D, nu, u0 } = m,
      i0 = floor((u - h - 0.3 - u0) / Q),
      i1 = floor((u + h + 0.3 - u0) / Q),
      row = (v) => floor((v - LOW) / Q);
    let top = -99;
    for (let j = row(y - 0.85); j <= row(y + 3.35); j++) for (let i = i0; i <= i1; i++) top = max(top, D[j * nu + i]);
    if (top < -reach) return null;
    let ok = 0,
      n = 0;
    const a = floor((u - 1.15 - u0) / Q),
      b = floor((u + 1.15 - u0) / Q);
    for (let j = row(y + 0.1); j <= row(y + 2.5); j++)
      for (let i = a; i <= b; i++) {
        n++;
        if (D[j * nu + i] > top - 0.45) ok++;
      }
    return ok > n * 0.9 ? top : null;
  }
  /** Docking points of podium terraces: [{ u, y, o, w }], u along the front, y above the lot base, o from the front line. */
  docks(l) {
    const a = this.reg.byId.get(l.arch);
    if (typeof a?.skywalk !== 'function') return [];
    try {
      return (a.skywalk({ ...l, floorH: a.floorH, seed: l.seed >>> 0 }, new Rng(l.seed >>> 0)) || [])
        .filter((q) => [q.x, q.y, q.z].every(Number.isFinite))
        .map((q) => ({ u: q.x, y: q.y, o: q.z - l.d / 2, w: q.w || 4 }));
    } catch {
      return [];
    }
  }
  free(l) {
    this.geo.delete(l.id);
  }
}
