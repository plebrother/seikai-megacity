// Helpers of the street pattern vertical_ladder: a direction field that follows the contour lines on slopes and the main roads on flat land, evenly spaced lines through it,
// and the line of the hillside escalator. Plan coordinates [x, z], angles in radians.
import { DISTRICTS } from '../../plan/districts.js';
const H2 = Math.PI / 2,
  clamp = (v, a, b) => (v < a ? a : v > b ? b : v),
  smooth = (a, b, v) => {
    const t = clamp((v - a) / (b - a), 0, 1);
    return t * t * (3 - 2 * t);
  };
export { clamp, smooth };
/** Angle folded to -45..45 degrees: a street and the streets square to it are the same for a grid. */
const fold = (a) => a - Math.round(a / H2) * H2;

/** Direction field over one superblock. fam 0: streets along the slope or the shore, fam 1: square to them. */
export class Field {
  constructor(sb, kit) {
    const b = sb.box,
      big = sb.area > 6e5,
      c = (this.c = big ? 20 : 15);
    this.x0 = b.x0 - 3 * c;
    this.z0 = b.z0 - 3 * c;
    const nx = (this.nx = Math.ceil((b.x1 - b.x0) / c) + 7),
      nz = (this.nz = Math.ceil((b.z1 - b.z0) / c) + 7),
      n = nx * nz,
      h = new Float32Array(n);
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) h[j * nx + i] = sb.h(this.x0 + i * c, this.z0 + j * c);
    const r = Math.max(1, Math.round(34 / c));
    this.blur(h, r);
    this.blur(h, r);
    this.h = h;
    const A = (this.A = new Float32Array(n)),
      B = (this.B = new Float32Array(n)),
      S = (this.S = new Float32Array(n));
    // directions of the main roads and the shore: sample points with weight
    const P = [];
    for (const s of [...sb.sides, ...sb.inner]) {
      if (s.t !== 'road' && s.t !== 'water') continue;
      const L = kit.polyLen(s.pts);
      if (L < 30) continue;
      const k = s.t === 'water' ? 1 : s.cls <= 4 ? 1.6 : 1,
        q = kit.resample(s.pts, 24);
      for (let i = 1; i < q.length; i++) {
        const dx = q[i][0] - q[i - 1][0],
          dz = q[i][1] - q[i - 1][1],
          l = Math.hypot(dx, dz);
        if (l > 1) P.push([(q[i][0] + q[i - 1][0]) / 2, (q[i][1] + q[i - 1][1]) / 2, Math.atan2(dz, dx), l * k, s]);
      }
    }
    this.P = P;
    let c4 = 0,
      s4 = 0,
      w4 = 0;
    for (const p of P) {
      c4 += p[3] * Math.cos(4 * p[2]);
      s4 += p[3] * Math.sin(4 * p[2]);
      w4 += p[3];
    }
    const R0 = w4 ? Math.hypot(c4, s4) / w4 : 0,
      d0 = fold(Math.atan2(s4, c4) / 4 - sb.ang),
      base = (this.base = sb.ang + (R0 > 0.25 || !big ? d0 : 0) * (big ? 0.5 : 1));
    // flat land: the axis of the quarter, bent towards the main roads nearby. Coarse grid, 60 m
    const C = 60,
      mx = Math.ceil((nx * c) / C) + 2,
      mz = Math.ceil((nz * c) / C) + 2,
      D = new Float32Array(mx * mz),
      step = Math.max(1, Math.floor(P.length / 500));
    for (let j = 0; j < mz; j++)
      for (let i = 0; i < mx; i++) {
        const x = this.x0 + i * C,
          z = this.z0 + j * C;
        let sw = 0.004,
          sd = 0;
        for (let k = 0; k < P.length; k += step) {
          const p = P[k],
            d2 = (p[0] - x) ** 2 + (p[1] - z) ** 2;
          if (d2 > 9e4) continue;
          const f = fold(p[2] - base),
            w = (p[3] * step * Math.cos(2 * f) ** 2) / (d2 + 2500) / 24;
          sw += w;
          sd += w * f;
        }
        D[j * mx + i] = sd / sw;
      }
    const flat = (x, z) => {
      const u = (x - this.x0) / C,
        v = (z - this.z0) / C,
        i = clamp(Math.floor(u), 0, mx - 2),
        j = clamp(Math.floor(v), 0, mz - 2),
        a = u - i,
        d = v - j,
        k = j * mx + i;
      return base + (D[k] * (1 - a) + D[k + 1] * a) * (1 - d) + (D[k + mx] * (1 - a) + D[k + mx + 1] * a) * d;
    };
    const NA = new Float32Array(n),
      NB = new Float32Array(n),
      NW = new Float32Array(n); // main road next to a cell
    for (const p of P) {
      const i0 = Math.round((p[0] - this.x0) / c),
        j0 = Math.round((p[1] - this.z0) / c),
        q = Math.ceil(60 / c);
      for (let j = Math.max(0, j0 - q); j <= Math.min(nz - 1, j0 + q); j++)
        for (let i = Math.max(0, i0 - q); i <= Math.min(nx - 1, i0 + q); i++) {
          const d = Math.hypot(this.x0 + i * c - p[0], this.z0 + j * c - p[1]),
            w = Math.exp(-((d / 34) ** 2));
          if (w < 0.05) continue;
          const k = j * nx + i;
          NA[k] += w * Math.cos(2 * p[2]);
          NB[k] += w * Math.sin(2 * p[2]);
          NW[k] = Math.max(NW[k], w);
        }
    }
    for (let j = 0; j < nz; j++)
      for (let i = 0; i < nx; i++) {
        const k = j * nx + i,
          il = Math.max(0, i - 1),
          ir = Math.min(nx - 1, i + 1),
          jl = Math.max(0, j - 1),
          jr = Math.min(nz - 1, j + 1),
          gx = (h[j * nx + ir] - h[j * nx + il]) / ((ir - il) * c),
          gz = (h[jr * nx + i] - h[jl * nx + i]) / ((jr - jl) * c),
          s = Math.hypot(gx, gz),
          w = smooth(0.03, 0.075, s),
          f = flat(this.x0 + i * c, this.z0 + j * c),
          t = Math.atan2(gx, -gz);
        S[k] = s;
        let a = w * Math.cos(2 * t) + (1 - w) * Math.cos(2 * f),
          b2 = w * Math.sin(2 * t) + (1 - w) * Math.sin(2 * f);
        const m = Math.hypot(a, b2) || 1;
        a /= m;
        b2 /= m;
        const q = Math.hypot(NA[k], NB[k]);
        if (q > 0.05) {
          const na = NA[k] / q,
            nb = NB[k] / q,
            cs = a * na + b2 * nb,
            e = 0.85 * NW[k] * smooth(0.25, 0.7, Math.abs(cs)) * (1 - 0.45 * w) * Math.sign(cs);
          a += e * na * 3;
          b2 += e * nb * 3;
        }
        const l = Math.hypot(a, b2) || 1;
        A[k] = a / l;
        B[k] = b2 / l;
      }
    this.blur(A, 1);
    this.blur(B, 1);
    this.fx = Math.cos(base);
    this.fz = Math.sin(base);
  }
  blur(a, r) {
    const { nx, nz } = this,
      t = new Float32Array(Math.max(nx, nz)),
      run = (o, st, n) => {
        let s = 0,
          m = 0;
        for (let i = 0; i < Math.min(r, n); i++) {
          s += a[o + i * st];
          m++;
        }
        for (let i = 0; i < n; i++) {
          if (i + r < n) {
            s += a[o + (i + r) * st];
            m++;
          }
          if (i - r - 1 >= 0) {
            s -= a[o + (i - r - 1) * st];
            m--;
          }
          t[i] = s / m;
        }
        for (let i = 0; i < n; i++) a[o + i * st] = t[i];
      };
    for (let j = 0; j < nz; j++) run(j * nx, 1, nx);
    for (let i = 0; i < nx; i++) run(i, nx, nz);
  }
  at(G, x, z) {
    const { nx, nz, c } = this,
      u = (x - this.x0) / c,
      v = (z - this.z0) / c,
      i = clamp(Math.floor(u), 0, nx - 2),
      j = clamp(Math.floor(v), 0, nz - 2),
      a = clamp(u - i, 0, 1),
      d = clamp(v - j, 0, 1),
      k = j * nx + i;
    return (G[k] * (1 - a) + G[k + 1] * a) * (1 - d) + (G[k + nx] * (1 - a) + G[k + nx + 1] * a) * d;
  }
  slope(x, z) {
    return this.at(this.S, x, z);
  }
  /** Unit direction of a family. Family 0 points along the axis of the quarter, family 1 is turned by +90 degrees. */
  dir(fam, x, z) {
    const a = this.at(this.A, x, z),
      b = this.at(this.B, x, z),
      t = Math.hypot(a, b) < 0.05 ? this.base : Math.atan2(b, a) / 2;
    let dx = Math.cos(t),
      dz = Math.sin(t);
    if (dx * this.fx + dz * this.fz < 0) {
      dx = -dx;
      dz = -dz;
    }
    return fam ? [-dz, dx] : [dx, dz];
  }
}

/** Points of lines in a raster of 40 m: how near is the next line of the same family? */
export class Near {
  constructor() {
    this.m = new Map();
    this.c = 40;
    this.R = 0;
  }
  key(x, z) {
    return Math.floor((x + 3e4) / this.c) * 4096 + Math.floor((z + 3e4) / this.c);
  }
  add(x, z, id, r = 0, i = 0) {
    const k = this.key(x, z);
    let l = this.m.get(k);
    if (!l) this.m.set(k, (l = []));
    l.push([x, z, id, r, i]);
    if (r > this.R) this.R = r;
  }
  /** nearest point closer than d metres (minus the half width r stored with the points): [x, z, id, r, i, distance] or null; skip(id, i) leaves points out */
  get(x, z, d, skip) {
    const { c } = this,
      n = d + this.R,
      i1 = Math.floor((x + 3e4 + n) / c),
      j0 = Math.floor((z + 3e4 - n) / c),
      j1 = Math.floor((z + 3e4 + n) / c);
    let b = null,
      bd = d;
    for (let i = Math.floor((x + 3e4 - n) / c); i <= i1; i++)
      for (let j = j0; j <= j1; j++) {
        const l = this.m.get(i * 4096 + j);
        if (l)
          for (const p of l) {
            const dx = p[0] - x,
              dz = p[1] - z,
              m = bd + p[3];
            if (dx > m || dx < -m || dz > m || dz < -m) continue;
            const q = Math.sqrt(dx * dx + dz * dz) - p[3];
            if (q < bd && !(skip && skip(p[2], p[4]))) {
              bd = q;
              b = p;
            }
          }
      }
    return b && [...b, bd];
  }
}

/** Outline and main roads inside as segments, for exact hits. */
export class Walls {
  constructor(sb) {
    this.m = new Map();
    const add = (s, inner) => {
      for (let i = 1; i < s.pts.length; i++) {
        const a = s.pts[i - 1],
          b = s.pts[i],
          q = { a, b, s, inner };
        for (let x = Math.floor(Math.min(a[0], b[0]) / 50); x <= Math.floor(Math.max(a[0], b[0]) / 50); x++)
          for (let z = Math.floor(Math.min(a[1], b[1]) / 50); z <= Math.floor(Math.max(a[1], b[1]) / 50); z++) {
            const k = (x + 600) * 4096 + z + 600;
            let l = this.m.get(k);
            if (!l) this.m.set(k, (l = []));
            l.push(q);
          }
      }
    };
    for (const s of sb.sides) add(s, false);
    for (const s of sb.inner) add(s, true);
  }
  /** first wall between two points: { x, z, t, side, inner, sin (sine of the angle) } or null */
  hit(x0, z0, x1, z1) {
    let best = null;
    const dx = x1 - x0,
      dz = z1 - z0;
    for (let x = Math.floor(Math.min(x0, x1) / 50); x <= Math.floor(Math.max(x0, x1) / 50); x++)
      for (let z = Math.floor(Math.min(z0, z1) / 50); z <= Math.floor(Math.max(z0, z1) / 50); z++) {
        const l = this.m.get((x + 600) * 4096 + z + 600);
        if (l)
          for (const q of l) {
            const ex = q.b[0] - q.a[0],
              ez = q.b[1] - q.a[1],
              den = dx * ez - dz * ex;
            if (Math.abs(den) < 1e-9) continue;
            const t = ((q.a[0] - x0) * ez - (q.a[1] - z0) * ex) / den,
              u = ((q.a[0] - x0) * dz - (q.a[1] - z0) * dx) / den;
            if (t < 0 || t > 1 || u < 0 || u > 1 || (best && t >= best.t)) continue;
            best = {
              t,
              x: x0 + dx * t,
              z: z0 + dz * t,
              side: q.s,
              inner: q.inner,
              sin: Math.abs(den) / (Math.hypot(dx, dz) * Math.hypot(ex, ez) || 1),
            };
          }
      }
    return best;
  }
}

/** Evenly spaced lines of one family (after Jobard and Lefer). sep(x, z): wished distance; roots: [[x, z, gen]...] in order of importance; near: Near with the lines and roads that are there.
 *  Returns [{ pts, gen, id, ends: [{ t: 'road' | 'near' | 'zone', side?, q? } x 2], root }]. */
export function lines(
  sb,
  F,
  W,
  near,
  fam,
  roots,
  sep,
  { stop = 0.62, start = 0.82, min = 60, max = 6000, id0 = 1, jitter = () => 1, tag = '' } = {},
) {
  const out = [],
    st = 10;
  let id = id0;
  const walk = (x, z, sg, mine) => {
    const P = [];
    let [dx, dz] = F.dir(fam, x, z);
    dx *= sg;
    dz *= sg;
    let end = { t: 'zone' },
      dry = 0;
    const skip = (k, i) => k === mine && i * sg >= -8;
    for (let s = 0; s < max; s += st) {
      let [ex, ez] = F.dir(fam, x + (dx * st) / 2, z + (dz * st) / 2);
      if (ex * dx + ez * dz < 0) {
        ex = -ex;
        ez = -ez;
      }
      if (ex * dx + ez * dz < 0.6) break;
      const X = x + ex * st,
        Z = z + ez * st,
        h = W.hit(x, z, X, Z);
      dx = ex;
      dz = ez;
      if (h && (!h.inner || !h.side.open)) {
        if (h.side.t === 'road' && h.side.open) {
          P.push([h.x + dx * 1.5, h.z + dz * 1.5]);
          end = { t: 'road', side: h.side, x: h.x, z: h.z, sin: h.sin };
        } else {
          end = { t: h.side.t === 'road' || h.side.id === 'none' ? 'zone' : h.side.t, side: h.side, x: h.x, z: h.z };
          if (h.side.t === 'land') P.push([h.x, h.z]);
        }
        break;
      }
      if (!sb.ok(X, Z)) {
        if (++dry > 1) {
          P.length = Math.max(0, P.length - 1);
          break;
        }
      } else dry = 0;
      const q = near.get(X, Z, sep(X, Z) * stop, skip);
      if (q) {
        end = { t: 'near', q, x: X, z: Z };
        break;
      }
      x = X;
      z = Z;
      P.push([x, z]);
    }
    return [P, end];
  };
  const Q = roots.slice();
  for (let i = 0; i < Q.length; i++) {
    const [x, z, gen, k] = Q[i];
    if (!sb.inside(x, z) || !sb.ok(x, z)) continue;
    if (near.get(x, z, sep(x, z) * (k ?? start))) continue;
    const [a, ea] = walk(x, z, -1, id),
      [b, eb] = walk(x, z, 1, id),
      pts = [...a.reverse(), [x, z], ...b];
    let L = 0;
    for (let j = 1; j < pts.length; j++) L += Math.hypot(pts[j][0] - pts[j - 1][0], pts[j][1] - pts[j - 1][1]);
    if (L < min) continue;
    const l = { pts, gen, id: id++, ends: [ea, eb], len: L, tag };
    out.push(l);
    pts.forEach((p, j) => near.add(p[0], p[1], l.id, 0, j - a.length));
    const m = pts.length >> 1,
      kids = [];
    for (let j = 1; j < pts.length - 1; j += 3) kids.push(j);
    kids.sort((p, q) => Math.abs(p - m) - Math.abs(q - m)); // children beside it, from the middle outwards
    for (const sg of gen >= 0 ? [1, -1] : [-1, 1])
      for (const j of kids) {
        const p = pts[j],
          n = F.dir(1 - fam, p[0], p[1]),
          d = sep(p[0], p[1]) * jitter(gen + sg) * sg;
        Q.push([p[0] + n[0] * d, p[1] + n[1] * d, gen + sg]);
      }
  }
  return out;
}

/** Fewer points: Douglas and Peucker with a tolerance per line. */
export function simple(p, tol) {
  if (p.length < 3) return p;
  const keep = new Uint8Array(p.length);
  keep[0] = keep[p.length - 1] = 1;
  const S = [[0, p.length - 1]];
  while (S.length) {
    const [a, b] = S.pop(),
      dx = p[b][0] - p[a][0],
      dz = p[b][1] - p[a][1],
      l = Math.hypot(dx, dz) || 1;
    let m = tol,
      k = -1;
    for (let i = a + 1; i < b; i++) {
      const d = Math.abs((p[i][0] - p[a][0]) * dz - (p[i][1] - p[a][1]) * dx) / l;
      if (d > m) {
        m = d;
        k = i;
      }
    }
    if (k > 0) {
      keep[k] = 1;
      S.push([a, k], [k, b]);
    }
  }
  return p.filter((_, i) => keep[i]);
}

/** Line of the hillside escalator 半山自动扶梯, 800 m from the shore road to 半山. Depends on the land only, so that all superblocks (and other patterns) get the same one: { pts, dir } or null. */
let ESC;
export function escalator(sb) {
  if (ESC !== undefined) return ESC;
  const a = DISTRICTS.find((d) => d.zh === '鹭湾'),
    b = DISTRICTS.find((d) => d.zh === '半山');
  ESC = null;
  if (!a || !b) return ESC;
  let best = 1e9;
  const n = 32,
    L = 800;
  for (let x = Math.min(a.x, b.x) - 300; x <= Math.max(a.x, b.x); x += 40)
    for (let k = -7; k <= 7; k++) {
      const t = a.ang * (Math.PI / 180) - H2 + k * 0.05,
        dx = Math.cos(t),
        dz = Math.sin(t);
      let z = a.z + 500;
      for (let i = 0; i < 160 && (sb.h(x, z) < 7.5 || sb.water(x, z)); i++) z -= 8;
      if (sb.h(x, z) > 14 || !sb.ok(x, z)) continue; // foot at the shore road, 7 to 8 m above the sea
      let c = 0,
        h0 = sb.hs(x, z),
        h1 = h0,
        bad = false;
      for (let i = 1; i <= n && !bad; i++) {
        const X = x + (dx * L * i) / n,
          Z = z + (dz * L * i) / n,
          h = sb.hs(X, Z),
          g = (h - h1) / (L / n);
        if (sb.water(X, Z) || g > 0.5 || !sb.ok(X, Z)) bad = true;
        c +=
          (g - 0.17) ** 2 +
          (sb.zoneAt(X, Z) === 'HILLSIDE' || Math.hypot(X - b.x, Z - b.z) / b.r < Math.hypot(X - a.x, Z - a.z) / a.r
            ? 0.02
            : 0);
        h1 = h;
      }
      if (bad) continue;
      const rise = h1 - h0;
      c =
        c / n +
        (Math.max(0, 100 - rise, rise - 135) / 100) ** 2 +
        0.004 * Math.abs(k) +
        Math.max(0, Math.hypot(x + (dx * L) / 2 - (a.x + b.x) / 2, z + (dz * L) / 2 - (a.z + b.z) / 2) - 300) / 9000;
      if (c < best) {
        best = c;
        ESC = { x, z, dx, dz, L, rise };
      }
    }
  return ESC;
}
