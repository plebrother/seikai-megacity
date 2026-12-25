// Streets that follow the land, for gen/streets/hillside_contour.mjs. Order of work: Land (smoothed relief and a direction field that mixes contour lines, nearby main roads, streams and the axis of the
// district), edges of streams and parks, climbing roads from the gates with hairpins, contour streets at even distances (evenly spaced stream lines of the field), links between them (lanes where the grade
// allows it, stairs where not), diagonal ramps for contour streets that no car could reach, culs-de-sac into deep blocks.
import { polyLen, resample, inPoly, chaikin } from '../../core/geo.js';
import { hashN } from '../../core/rng.js';
import { ROADS as R } from '../../core/constants.js';
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v),
  smooth = (a, b, v) => {
    const t = clamp((v - a) / (b - a), 0, 1);
    return t * t * (3 - 2 * t);
  };
const dot = (a, b) => a[0] * b[0] + a[1] * b[1],
  unit = (x, z) => {
    const l = Math.hypot(x, z) || 1;
    return [x / l, z / l];
  };
/** Turns the unit vector d towards e by at most m radians. */
const turnTo = (d, e, m) => {
  const c = clamp(dot(d, e), -1, 1),
    a = Math.acos(c);
  if (a <= m) return e;
  const s = d[0] * e[1] - d[1] * e[0] >= 0 ? m : -m,
    C = Math.cos(s),
    S = Math.sin(s);
  return [d[0] * C - d[1] * S, d[0] * S + d[1] * C];
};

/** Relief of a superblock on a raster of about 12 m, smoothed over about 40 m, with the direction field of its streets. */
export class Land {
  constructor(sb, { blur = 2, axis = 0.3, flat = 0.018, steep = 0.075, wave = 0.24, rim = [85, 1.1] } = {}) {
    this.sb = sb;
    const b = sb.box,
      W = b.x1 - b.x0 + 80,
      D = b.z1 - b.z0 + 80,
      c = (this.c = Math.max(12, Math.sqrt((W * D) / 160000))),
      nx = (this.nx = Math.ceil(W / c) + 2),
      nz = (this.nz = Math.ceil(D / c) + 2),
      n = nx * nz;
    this.x0 = b.x0 - 40;
    this.z0 = b.z0 - 40;
    const h = new Float32Array(n),
      st = (this.st = new Int8Array(n).fill(-1)); // state: -1 outside, 0 closed (zone, water), 1 free, +2 when the outline runs through the cell
    for (const [poly, v] of [[sb.poly, 1], ...sb.holes.map((q) => [q, -1])])
      for (let j = 0; j < nz; j++) {
        const z = this.z0 + j * c,
          X = [];
        for (let i = 0, k = poly.length - 1; i < poly.length; k = i++)
          if (poly[i][1] > z !== poly[k][1] > z)
            X.push(poly[i][0] + ((poly[k][0] - poly[i][0]) * (z - poly[i][1])) / (poly[k][1] - poly[i][1]));
        X.sort((p, q) => p - q);
        for (let k = 0; k + 1 < X.length; k += 2)
          for (let i = Math.max(0, Math.ceil((X[k] - this.x0) / c)); i < nx && this.x0 + i * c <= X[k + 1]; i++)
            st[j * nx + i] = v;
      }
    let land = 0;
    for (let j = 0; j < nz; j++)
      for (let i = 0; i < nx; i++) {
        const x = this.x0 + i * c,
          z = this.z0 + j * c,
          k = j * nx + i;
        h[k] = sb.h(x, z);
        if (st[k] === 1) {
          if (sb.ok(x, z)) land++;
          else st[k] = 0;
        }
      }
    this.land = land * c * c;
    this.rim = new Uint8Array(n);
    for (const poly of [sb.poly, ...sb.holes])
      for (let i = 0; i < poly.length; i++) {
        const a = poly[i],
          q = poly[(i + 1) % poly.length],
          l = Math.hypot(q[0] - a[0], q[1] - a[1]),
          m = Math.max(1, Math.ceil(l / (c * 0.7)));
        for (let k = 0; k < m; k++) {
          const I = Math.round((a[0] + ((q[0] - a[0]) * k) / m - this.x0) / c),
            J = Math.round((a[1] + ((q[1] - a[1]) * k) / m - this.z0) / c);
          for (let v = J - 1; v <= J + 1; v++)
            for (let u = I - 1; u <= I + 1; u++) if (u >= 0 && v >= 0 && u < nx && v < nz) this.rim[v * nx + u] = 1;
        }
      }
    const box = (A, r) => {
      const T = new Float32Array(n);
      for (let q = 0; q < 2; q++) {
        for (let j = 0; j < nz; j++)
          for (let i = 0; i < nx; i++) {
            let s = 0,
              m = 0;
            for (let k = Math.max(0, i - r); k <= Math.min(nx - 1, i + r); k++) {
              s += A[j * nx + k];
              m++;
            }
            T[j * nx + i] = s / m;
          }
        for (let i = 0; i < nx; i++)
          for (let j = 0; j < nz; j++) {
            let s = 0,
              m = 0;
            for (let k = Math.max(0, j - r); k <= Math.min(nz - 1, j + r); k++) {
              s += T[k * nx + i];
              m++;
            }
            A[j * nx + i] = s / m;
          }
      }
    };
    this.h1 = h.slice();
    box(this.h1, 1);
    box(h, blur);
    this.h = h;
    const gx = (this.gx = new Float32Array(n)),
      gz = (this.gz = new Float32Array(n)),
      a = (this.a = new Float32Array(n)),
      e = (this.e = new Float32Array(n)),
      w = new Float32Array(n);
    for (let j = 0; j < nz; j++)
      for (let i = 0; i < nx; i++) {
        const k = j * nx + i,
          i0 = Math.max(0, i - 1),
          i1 = Math.min(nx - 1, i + 1),
          j0 = Math.max(0, j - 1),
          j1 = Math.min(nz - 1, j + 1);
        gx[k] = (h[j * nx + i1] - h[j * nx + i0]) / ((i1 - i0) * c);
        gz[k] = (h[j1 * nx + i] - h[j0 * nx + i]) / ((j1 - j0) * c);
      }
    // direction field as doubled angles, so that opposite directions are the same: contour lines, axis of the district with slow waves, roads and streams nearby
    const ph = [
      sb.rng.f(0, 6.3),
      sb.rng.f(0, 6.3),
      sb.rng.f(0.004, 0.0075),
      sb.rng.f(0.004, 0.0075),
      sb.rng.f(0.015, 0.021),
      sb.rng.f(0.015, 0.021),
    ];
    for (let j = 0; j < nz; j++)
      for (let i = 0; i < nx; i++) {
        const k = j * nx + i,
          x = this.x0 + i * c,
          z = this.z0 + j * c,
          s = Math.hypot(gx[k], gz[k]),
          t =
            sb.ang +
            0.3 * Math.sin(x * ph[2] + ph[0]) +
            0.3 * Math.sin(z * ph[3] + ph[1]) +
            wave * Math.sin(x * ph[4] + ph[1] + 1.3 * Math.sin(z * 0.008)) +
            wave * Math.sin(z * ph[5] + ph[0]);
        a[k] = Math.cos(2 * t) * axis;
        e[k] = Math.sin(2 * t) * axis;
        if (s > 1e-4) {
          const v = 0.5 * smooth(0.004, flat, s) + 2.6 * smooth(flat, steep, s),
            X = -gz[k] / s,
            Z = gx[k] / s;
          a[k] += v * (X * X - Z * Z);
          e[k] += v * 2 * X * Z;
        }
      }
    const splat = (pts, reach, k0) => {
      if (pts.length < 2) return;
      const q = resample(pts, c),
        r = Math.ceil(reach / c);
      for (let i = 1; i < q.length; i++) {
        const [X, Z] = unit(q[i][0] - q[i - 1][0], q[i][1] - q[i - 1][1]),
          I = Math.round((q[i][0] - this.x0) / c),
          J = Math.round((q[i][1] - this.z0) / c);
        for (let v = Math.max(0, J - r); v <= Math.min(nz - 1, J + r); v++)
          for (let u = Math.max(0, I - r); u <= Math.min(nx - 1, I + r); u++) {
            const f = k0 * (1 - Math.hypot(u - I, v - J) / (r + 0.5));
            if (f > w[v * nx + u]) {
              w[v * nx + u] = f;
              this.nd ||= new Float32Array(n * 2);
              this.nd[(v * nx + u) * 2] = X * X - Z * Z;
              this.nd[(v * nx + u) * 2 + 1] = 2 * X * Z;
            }
          }
      }
    };
    for (const s of [...sb.sides, ...sb.inner]) if (s.t !== 'border') splat(s.pts, rim[0], rim[1]);
    for (const s of sb.canals) splat(s.pts, 90, 1.6);
    if (this.nd)
      for (let k = 0; k < n; k++)
        if (w[k] > 0) {
          a[k] += w[k] * this.nd[k * 2];
          e[k] += w[k] * this.nd[k * 2 + 1];
        }
    box(a, 1);
    box(e, 1);
  }
  at(A, x, z) {
    const { nx, nz, c } = this,
      u = clamp((x - this.x0) / c, 0, nx - 1.001),
      v = clamp((z - this.z0) / c, 0, nz - 1.001),
      i = u | 0,
      j = v | 0,
      f = u - i,
      g = v - j,
      k = j * nx + i;
    return (A[k] * (1 - f) + A[k + 1] * f) * (1 - g) + (A[k + nx] * (1 - f) + A[k + nx + 1] * f) * g;
  }
  hs(x, z) {
    return this.at(this.h1, x, z);
  }
  slope(x, z) {
    return Math.hypot(this.at(this.gx, x, z), this.at(this.gz, x, z));
  }
  up(x, z) {
    return unit(this.at(this.gx, x, z), this.at(this.gz, x, z));
  }
  /** Gradient of the relief as it is under a street (less smoothed than slope and up): [slope, up x, up z]. */
  fine(x, z) {
    const gx = (this.hs(x + 9, z) - this.hs(x - 9, z)) / 18,
      gz = (this.hs(x, z + 9) - this.hs(x, z - 9)) / 18,
      s = Math.hypot(gx, gz);
    return s > 1e-6 ? [s, gx / s, gz / s] : [0, 1, 0];
  }
  /** Main direction of the streets at a place, on the side of the unit vector d. */
  dir(x, z, d) {
    const t = Math.atan2(this.at(this.e, x, z), this.at(this.a, x, z)) / 2,
      v = [Math.cos(t), Math.sin(t)];
    return d && dot(v, d) < 0 ? [-v[0], -v[1]] : v;
  }
  /** -1 outside, 0 closed land or water, 1 free. */
  state(x, z) {
    const i = Math.round((x - this.x0) / this.c),
      j = Math.round((z - this.z0) / this.c);
    if (i < 0 || j < 0 || i >= this.nx || j >= this.nz) return -1;
    const k = j * this.nx + i;
    if (this.rim[k]) return this.sb.inside(x, z) ? (this.sb.ok(x, z) ? 1 : 0) : -1;
    return this.st[k] < 1 ? this.st[k] : this.sb.water(x, z) ? 0 : 1;
  }
}

const CELL = 32,
  key = (i, j) => (i + 2048) * 8192 + j + 2048;
/** Streets drawn so far, as samples about 8 m apart in a grid, with the places of their junctions. */
export class Net {
  constructor() {
    this.L = [];
    this.g = new Map();
    this.links = [];
  }
  add(l) {
    l.id = this.L.length;
    const n = Math.max(1, Math.round(polyLen(l.pts) / 8));
    l.P = resample(l.pts, polyLen(l.pts) / n);
    l.S = [0];
    for (let i = 1; i < l.P.length; i++)
      l.S.push(l.S[i - 1] + Math.hypot(l.P[i][0] - l.P[i - 1][0], l.P[i][1] - l.P[i - 1][1]));
    l.len = l.S[l.S.length - 1];
    l.J ||= [];
    this.L.push(l);
    for (let i = 0; i < l.P.length; i++) {
      const p = l.P[i],
        k = key(Math.floor(p[0] / CELL), Math.floor(p[1] / CELL));
      let c = this.g.get(k);
      if (!c) this.g.set(k, (c = []));
      c.push(l, i);
    }
    return l;
  }
  dirAt(l, i) {
    const P = l.P,
      a = P[Math.max(0, i - 1)],
      b = P[Math.min(P.length - 1, i + 1)];
    return unit(b[0] - a[0], b[1] - a[1]);
  }
  /** Nearest sample within r of a line that passes the filter: { l, i, d } or null. */
  near(x, z, r, pass) {
    let bl = null,
      bi = 0,
      bd = r * r;
    const i0 = Math.floor((x - r) / CELL),
      i1 = Math.floor((x + r) / CELL),
      j1 = Math.floor((z + r) / CELL);
    for (let j = Math.floor((z - r) / CELL); j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const c = this.g.get(key(i, j));
        if (!c) continue;
        for (let k = 0; k < c.length; k += 2) {
          const p = c[k].P[c[k + 1]],
            a = p[0] - x,
            b = p[1] - z,
            d = a * a + b * b;
          if (d < bd && (!pass || pass(c[k], c[k + 1]))) {
            bd = d;
            bl = c[k];
            bi = c[k + 1];
          }
        }
      }
    return bl && { l: bl, i: bi, d: Math.sqrt(bd) };
  }
  /** Foot of a point on a line near sample i: { x, z, s, t: direction }. */
  foot(l, i, x, z) {
    let b = null;
    for (let k = Math.max(1, i); k <= Math.min(l.P.length - 1, i + 1); k++) {
      const p = l.P[k - 1],
        q = l.P[k],
        dx = q[0] - p[0],
        dz = q[1] - p[1],
        t = clamp(((x - p[0]) * dx + (z - p[1]) * dz) / (dx * dx + dz * dz || 1), 0, 1),
        X = p[0] + dx * t,
        Z = p[1] + dz * t,
        d = Math.hypot(X - x, Z - z);
      if (!b || d < b.d) b = { d, x: X, z: Z, s: l.S[k - 1] + (l.S[k] - l.S[k - 1]) * t, t: unit(dx, dz) };
    }
    return b || { d: 0, x, z, s: 0, t: [1, 0] };
  }
  pos(l, s) {
    let i = 1;
    while (i < l.P.length - 1 && l.S[i] < s) i++;
    const t = clamp((s - l.S[i - 1]) / (l.S[i] - l.S[i - 1] || 1), 0, 1),
      p = l.P[i - 1],
      q = l.P[i];
    return { x: p[0] + (q[0] - p[0]) * t, z: p[1] + (q[1] - p[1]) * t, t: unit(q[0] - p[0], q[1] - p[1]) };
  }
  /** Distance along the line to its next junction. */
  room(l, s) {
    let d = 1e9;
    for (const q of l.J) d = Math.min(d, Math.abs(q - s));
    return d;
  }
}

/** Draws the network. o: see gen/streets/hillside_contour.mjs. Returns { land, net, out } with out = lines for the kernel. */
export function contourNet(sb, o) {
  const { rng } = sb,
    land = new Land(sb, o.field),
    net = new Net(),
    ns = hashN(sb.id, 9) % 1000,
    hill = (x, z) => smooth(0.05, 0.16, land.slope(x, z));
  const wave = (x, z) => Math.sin(x / 143 + ns) * Math.cos(z / 171 - ns * 1.7),
    sepAt = (x, z) => (o.sep[0] + (o.sep[1] - o.sep[0]) * hill(x, z)) * (1 + 0.13 * wave(x, z)),
    road = (l) => l.k === 'side' && l.open;
  // ---- what is there already: main roads, edges of parks and water, streams with a road on one side and a path on the other
  for (const s of [...sb.sides, ...sb.inner])
    if (s.t !== 'border' && polyLen(s.pts) > 12)
      net.add({
        k: 'side',
        t: s.t,
        open: s.t === 'road' && s.open,
        land: s.t === 'land' && s.id !== 'none' && !s.edge,
        car: s.t === 'road' && s.open,
        pts: s.pts,
        root: s.t === 'road' && s.open,
      });
  const runs = (pts, min = 40) => {
    const out = [];
    let r = [];
    const end = () => {
      if (r.length > 1 && polyLen(r) > min) out.push(r);
      r = [];
    };
    for (const p of pts)
      if (land.state(p[0], p[1]) === 1) r.push(p);
      else end();
    end();
    return out;
  };
  for (const s of sb.sides)
    if (s.t === 'land' && s.edge && polyLen(s.pts) > 50)
      for (const r of runs(soft(shift(resample(s.pts, 12), s.id === 'farm_rural' ? 20 : 6.5)), 40))
        net.add({ k: 'line', edge: 'land', car: true, root: true, pts: r }); // the street along the border to the next quarter is ours: towards fields one row of lots stands behind it
  if (!o.bare) {
    for (const c of sb.canals)
      for (const [k, side] of [1, -1].entries())
        for (const r of runs(besideStream(c, side, k ? 4.5 : 5.5), 60))
          net.add({ k: 'line', edge: 'canal', car: !k, path: !!k, pts: r }); // the second bank keeps a path
    for (const s of sb.sides)
      if (!['road', 'land', 'border'].includes(s.t) && polyLen(s.pts) > 90)
        for (const r of runs(shift(chaikin(resample(s.pts, 16)), s.t === 'park' ? 4 : 5), 80))
          if (!net.near(r[r.length >> 1][0], r[r.length >> 1][1], 16, (l) => l.k !== 'side' || l.open))
            net.add({ k: 'line', edge: s.t, car: true, pts: r });
  }

  const ST = 9;
  /** Follows the field from a point until something ends the street. */
  function trace(x, z, d, sep, own) {
    const P = [[x, z]],
      rm = o.rmin ?? 17;
    let len = 0,
      end = { k: 'max' };
    while (len < (o.maxLen ?? 1600)) {
      const [px, pz] = P[P.length - 1];
      let e = land.dir(px + d[0] * ST * 0.5, pz + d[1] * ST * 0.5, d);
      const F = land.fine(px + d[0] * 6, pz + d[1] * 6),
        s = F[0],
        u = [F[1], F[2]],
        g = s * dot(e, u),
        G = o.along;
      if (Math.abs(g) > G) {
        const q = [-u[1], u[0]],
          k = dot(q, e) < 0 ? -1 : 1,
          si = (Math.sign(g) * G) / s,
          co = Math.sqrt(1 - si * si);
        e = [u[0] * si + q[0] * k * co, u[1] * si + q[1] * k * co];
      }
      if (dot(d, e) < 0.17) {
        end = { k: 'turn' };
        break;
      }
      d = turnTo(d, e, ST / rm);
      const nx = px + d[0] * ST,
        nz = pz + d[1] * ST,
        v = land.state(nx, nz);
      if (v < 0) {
        P.push([nx, nz], [nx + d[0] * 9, nz + d[1] * 9]);
        end = { k: 'edge' };
        break;
      }
      if (!v || s > o.cliff) {
        end = { k: 'closed' };
        break;
      }
      const q = net.near(nx, nz, sep * 0.62, (l, i) => {
        const p = l.P[i],
          t = Math.abs(dot(net.dirAt(l, i), d)),
          D = Math.hypot(p[0] - nx, p[1] - nz);
        return t > 0.72 ? (p[0] - nx) * d[0] + (p[1] - nz) * d[1] > -sep * 0.4 : l.k !== 'side' && D < 15;
      });
      if (q) {
        end = { k: 'near', q };
        if (q.d < 15) P.push([nx, nz]);
        break;
      }
      if (len > 18) {
        const w = net.near(nx, nz, 9, (l) => l.k === 'side');
        if (w && Math.abs(dot(net.dirAt(w.l, w.i), d)) < 0.8) {
          P.push([nx, nz], [nx + d[0] * 7, nz + d[1] * 7]);
          end = { k: 'edge' };
          break;
        }
      }
      let self = false;
      for (const Q of [P, own])
        for (let i = 0; i < Q.length - (Q === P ? 14 : 0); i++)
          if (Math.hypot(Q[i][0] - nx, Q[i][1] - nz) < sep * 0.5 && (Q === P || len > 130)) self = true;
      if (self) {
        end = { k: 'self' };
        break;
      }
      P.push([nx, nz]);
      len += ST;
    }
    return { P, end };
  }
  /** Bends the end of a street so that it meets another one at a good angle. */
  function join(P, q, back = 2) {
    const p = P[Math.max(0, P.length - 1 - back)],
      f = net.foot(q.l, q.i, p[0], p[1]),
      a = P[Math.max(0, P.length - 2 - back)],
      d = unit(p[0] - a[0], p[1] - a[1]),
      n = unit(p[0] - f.x, p[1] - f.z),
      t = dot(d, f.t) < 0 ? [-f.t[0], -f.t[1]] : f.t,
      m = f.d,
      sh = Math.min(m * 0.45, 14),
      g0 = net.foot(q.l, q.i, f.x + t[0] * sh, f.z + t[1] * sh);
    void n;
    const side = f.t[0] * n[1] - f.t[1] * n[0] > 0 ? 1 : -1,
      at = q.l.k === 'side' ? g0.s : place(q.l, g0.s, side);
    if (at === null) return null;
    const w = at === g0.s ? null : net.pos(q.l, at),
      g = w ? { x: w.x, z: w.z, s: at, t: w.t } : g0;
    g.side = side;
    P.length = Math.max(1, P.length - back);
    const l = Math.hypot(g.x - p[0], g.z - p[1]);
    if (l > 14)
      P.push([
        p[0] + (d[0] * 0.55 + ((g.x - p[0]) / l) * 0.45) * l * 0.4,
        p[1] + (d[1] * 0.55 + ((g.z - p[1]) / l) * 0.45) * l * 0.4,
      ]);
    P.push([g.x, g.z]);
    return g;
  }
  /** Is a junction at s on line l too close to the next ones? Junctions are level, so the pieces between them must take the whole rise at the grade of the street. */
  const J0 = (l, s) => {
      const p = net.pos(l, s);
      return land.hs(p.x, p.z);
    },
    tight = (l, s, w = 24) => {
      let h = null;
      const G = l.k === 'climb' ? 0.115 : 0.13,
        T = 15;
      for (const q of l.J) {
        const L = Math.abs(q - s);
        if (L < w) return true;
        if (L > 75) continue;
        h ??= J0(l, s);
        const r = Math.abs(J0(l, q) - h);
        if (r > 0.35 && r > (L - T) * G) return true;
      }
      return false;
    };
  /** Place on line l near s where a street may join from side k: s itself, an old junction with a free side, or null. */
  const place = (l, s, k) => {
      if (!tight(l, s)) return s;
      let b = null;
      for (const q of l.J) if (Math.abs(q - s) < 30 && (b === null || Math.abs(q - s) < Math.abs(b - s))) b = q;
      return b === null || (l.arms || []).some((a) => a[1] === k && Math.abs(a[0] - b) < 3) ? null : b;
    },
    arm = (l, s, k) => {
      l.J.push(s);
      (l.arms ||= []).push([s, k]);
    };
  const gradeOf = (a, b) =>
    Math.abs(land.hs(a[0], a[1]) - land.hs(b[0], b[1])) / (Math.hypot(a[0] - b[0], a[1] - b[1]) || 1);

  /** A road that crosses the contour lines: straight on gentle ground, at the grade g diagonally on steep land, with hairpins. */
  function climb(x, z, d, { g, max = 900, meet = 13, pass = () => true, flips = true, sg = rng.chance(0.5) ? 1 : -1 }) {
    const P = [[x, z]],
      S = 6;
    let len = 0,
      run = 0,
      want = o.flip[0] + rng.f(0, o.flip[1] - o.flip[0]),
      up = 0,
      bend = 0,
      end = { k: 'max' },
      gentle = 0;
    d = unit(d[0], d[1]);
    while (len < max) {
      const [px, pz] = P[P.length - 1],
        m = land.dir(px, pz),
        F = land.fine(px + d[0] * 4, pz + d[1] * 4),
        s = F[0],
        u = [F[1], F[2]];
      let e = [-m[1], m[0]];
      if (dot(e, d) < 0) e = [-e[0], -e[1]];
      if (up && dot(e, u) * up < 0 && s > 0.04) e = [-e[0], -e[1]];
      const k = s * dot(e, u);
      if (Math.abs(k) > g) {
        if (!up) {
          up = Math.sign(k);
          const c = [-u[1], u[0]];
          if (Math.abs(dot(c, d)) > 0.25) sg = Math.sign(dot(c, d));
        }
        gentle = 0;
        const si = Math.min(1, g / s) * up,
          co = Math.sqrt(1 - si * si);
        if (flips && run > want && !bend) {
          sg = -sg;
          run = 0;
          bend = 1;
          want = o.flip[0] + rng.f(0, o.flip[1] - o.flip[0]);
        }
        e = [u[0] * si - u[1] * sg * co, u[1] * si + u[0] * sg * co];
        run += S;
        if (bend && dot(d, e) > 0.9) bend = 0;
      } else if (++gentle > 14) {
        up = 0;
        run = 0;
      }
      if (!bend && dot(d, e) < -0.2) e = d;
      d = turnTo(d, e, S / (bend ? 12.5 : 22));
      const nx = px + d[0] * S,
        nz = pz + d[1] * S,
        v = land.state(nx, nz);
      if (v < 0) {
        P.push([nx, nz], [nx + d[0] * 8, nz + d[1] * 8]);
        end = { k: 'edge' };
        break;
      }
      if (!v || s > o.cliff) {
        end = { k: 'closed' };
        break;
      }
      const q = len > 24 ? net.near(nx, nz, meet, (l) => pass(l)) : null;
      if (q) {
        end = { k: 'near', q };
        break;
      }
      let self = false;
      for (let i = 0; i < P.length - 16; i++) if (Math.hypot(P[i][0] - nx, P[i][1] - nz) < 17) self = true;
      if (self) {
        end = { k: 'self' };
        break;
      }
      P.push([nx, nz]);
      len += S;
    }
    return { P, end, len };
  }

  // ---- climbing roads from the gates, far apart; the best gates look across the contour lines
  const doors = sb.gates.slice();
  for (const s of sb.sides)
    if (s.t === 'land' && s.id !== 'none') {
      const L = polyLen(s.pts),
        n = Math.max(1, Math.round(L / 140)),
        P = resample(s.pts, 10);
      if (L > 50)
        for (let k = 0; k < n; k++) {
          const i = clamp(Math.round(((k + rng.f(0.3, 0.7)) / n) * (P.length - 1)), 1, P.length - 1),
            t = unit(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]);
          doors.push({ x: P[i][0], z: P[i][1], dx: -t[1], dz: t[0], cls: R.LANE, land: 1 });
        }
    } // ways to the next quarter
  const G = doors
    .map((g) => {
      const m = land.dir(g.x, g.z),
        a = Math.abs(g.dx * m[0] + g.dz * m[1]);
      return { g, across: 1 - a, used: 0, w: (g.cls === R.COLLECTOR ? 0.35 : 0) + (1 - a) + rng.f(0, 0.25) };
    })
    .filter((q) => land.state(q.g.x + q.g.dx * 14, q.g.z + q.g.dz * 14) === 1);
  const spines = [],
    ns0 = Math.round(land.land / (o.spine * 1e4));
  for (const q of G.slice().sort((p, r) => r.w - p.w)) {
    if (spines.length >= ns0) break;
    if (q.across < (land.slope(q.g.x + q.g.dx * 40, q.g.z + q.g.dz * 40) > 0.09 ? 0.12 : 0.45)) continue;
    if (spines.some((s) => s.pts.some((p) => Math.hypot(p[0] - q.g.x, p[1] - q.g.z) < o.spineGap))) continue;
    const g = q.g,
      own = net.near(g.x + g.dx * 14, g.z + g.dz * 14, 15, (l) => l.edge)?.l;
    let r = null,
      gain = -1; // both ways round the slope are tried, the one that gains more height wins
    for (const sg of [1, -1]) {
      const t = climb(g.x + g.dx * 2, g.z + g.dz * 2, [g.dx, g.dz], {
          g: o.climb,
          max: 2200,
          meet: 13,
          sg,
          pass: (l) => l !== own && (l.k === 'climb' || l.edge),
        }),
        e = t.P[t.P.length - 1],
        v = t.len * 0.05 + Math.abs(land.hs(e[0], e[1]) - land.hs(g.x, g.z));
      if (v > gain) {
        gain = v;
        r = t;
      }
      if (land.slope(g.x + g.dx * 40, g.z + g.dz * 40) < 0.05) break;
    }
    if (r.len < 110) continue;
    if (r.end.k === 'near') join(r.P, r.end.q, 1);
    r.P[0] = [g.x, g.z];
    q.used = 1;
    const h = r.P.map((p) => land.slope(p[0], p[1]));
    spines.push(
      net.add({
        k: 'climb',
        J: [0],
        car: true,
        main: true,
        root: true,
        steep: h.filter((v) => v > 0.13).length / h.length,
        pts: r.P,
        ends: [1, r.end.k === 'edge' || r.end.k === 'near' ? 1 : 0],
      }),
    );
  }

  // ---- contour streets: from gates that look along the field, then side by side
  const accept = (x, z, sep, d0, gate) => {
    const d = d0 || land.dir(x, z),
      A = trace(x, z, d, sep, []),
      B = gate ? { P: [[x, z]], end: { k: 'gate' } } : trace(x, z, [-d[0], -d[1]], sep, A.P);
    if (
      A.end.k === 'self' &&
      B.P.length < 3 &&
      Math.hypot(A.P[A.P.length - 1][0] - x, A.P[A.P.length - 1][1] - z) < 40
    ) {
      A.P.push([x, z]);
      A.end = { k: 'ring' };
    }
    const n = (A.P.length + B.P.length - 2) * ST;
    if (n < o.minLen) return null;
    const ends = [];
    for (const q of [B, A]) {
      let on = q.end.k === 'edge' || q.end.k === 'gate' || q.end.k === 'ring' ? 1 : 0;
      if (q.end.k === 'near' && q.P.length > 2) {
        const p = q.P[q.P.length - 1],
          f = net.foot(q.end.q.l, q.end.q.i, p[0], p[1]),
          l = q.end.q.l,
          can = l.k !== 'side',
          gr = gradeOf(q.P[Math.max(0, q.P.length - 3)], [f.x, f.z]);
        if (can && gr < 0.125 && (f.d < 20 || (gr < 0.1 && rng.chance(o.joinEnds)))) {
          const j = join(q.P, q.end.q, f.d < 20 ? 2 : 1);
          if (j) {
            q.at = [l, j.s, j.side];
            on = 1;
            arm(l, j.s, j.side);
          }
        }
      }
      ends.push(on);
    }
    const pts = [...B.P.slice(1).reverse(), ...A.P],
      l = net.add({ k: 'line', car: true, pts: polyLen(pts) > 40 ? soft(pts) : pts, ends });
    if (ends[0]) l.J.push(0);
    if (ends[1]) l.J.push(l.len);
    l.meets = [A, B].filter((q) => q.at).map((q) => q.at[0]);
    l.root = [A, B].some(
      (q) =>
        q.end.k === 'gate' ||
        (q.end.k === 'edge' && net.near(q.P[q.P.length - 1][0], q.P[q.P.length - 1][1], 26, (m) => road(m) || m.land)),
    );
    return l;
  };
  const Q = [],
    push = (l) => {
      for (let i = 1; i < l.P.length - 1; i += 3) {
        const p = l.P[i],
          t = net.dirAt(l, i),
          s = sepAt(p[0], p[1]);
        for (const k of [1, -1]) Q.push([p[0] - t[1] * k * s, p[1] + t[0] * k * s, t]);
      }
    };
  for (const l of net.L.slice()) if (l.k !== 'climb') push(l);
  for (const q of G) {
    if (q.used || q.across > 0.35) continue;
    const { g } = q,
      s = sepAt(g.x, g.z),
      x = g.x + g.dx * 16,
      z = g.z + g.dz * 16;
    if (net.near(x, z, s * 0.8, (l, i) => l.k !== 'side' || Math.abs(dot(net.dirAt(l, i), [g.dx, g.dz])) > 0.7))
      continue;
    const l = accept(g.x, g.z, s, [g.dx, g.dz], true);
    if (l) {
      q.used = 1;
      push(l);
    }
  }
  for (let h = 0; h < Q.length && h < 60000; h++) {
    const [x, z, t] = Q[h];
    if (land.state(x, z) !== 1 || land.slope(x, z) > o.cliff * 0.9) continue;
    const d = land.dir(x, z, t),
      s = sepAt(x, z);
    if (
      net.near(x, z, s * 0.9, (l, i) =>
        l.k === 'line' || Math.abs(dot(net.dirAt(l, i), d)) > 0.72
          ? true
          : Math.hypot(l.P[i][0] - x, l.P[i][1] - z) < 14,
      )
    )
      continue;
    const l = accept(x, z, s, null, false);
    if (l) push(l);
  }

  // ---- links: rays across the strips between neighbouring streets
  const pin = (l, s) => l.J.push(s),
    LK = net.links,
    ray = (l, s, k, far) => {
      const p = net.pos(l, s),
        n = [-p.t[1] * k, p.t[0] * k];
      let wet = 0;
      for (let r = 11; r < far; r += 6) {
        const x = p.x + n[0] * r,
          z = p.z + n[1] * r,
          v = land.state(x, z);
        if (v < 0) {
          const q = net.near(x, z, 9, (m) => m !== l && m.k === 'side');
          return q ? { p, n, q, f: net.foot(q.l, q.i, x, z), wet } : null;
        }
        if (!v) {
          if (sb.water(x, z) && wet < 9) {
            wet++;
            continue;
          }
          return null;
        }
        const q = net.near(x, z, 7, (m) => m !== l);
        if (q) return { p, n, q, f: net.foot(q.l, q.i, x, z), wet };
      }
      return null;
    };
  const LG = new Map(),
    lkey = (x, z) => key(Math.floor(x / 100), Math.floor(z / 100)),
    note = (q) => {
      LK.push(q);
      const k = lkey(q.x, q.z);
      (LG.get(k) || LG.set(k, []).get(k)).push(q);
    },
    around = (x, z) => {
      const o = [];
      for (let i = -2; i <= 2; i++)
        for (let j = -2; j <= 2; j++) {
          const c = LG.get(lkey(x + i * 100, z + j * 100));
          if (c) o.push(...c);
        }
      return o;
    };
  const clash = (x, z, d, L) =>
    around(x, z).some((q) => {
      const a = q.x - x,
        b = q.z - z;
      if (Math.abs(a) > 200 || Math.abs(b) > 200) return false;
      const al = Math.abs(a * d[0] + b * d[1]),
        ac = Math.abs(-a * d[1] + b * d[0]);
      return al < L && ac < 26;
    });
  const gateAt = (l, x, z) => {
    let b = null,
      bd = 34;
    for (const q of G) {
      const d = Math.hypot(q.g.x - x, q.g.z - z);
      if (d < bd) {
        bd = d;
        b = q;
      }
    }
    return b;
  };
  /** Does a ridge or a gully lie between two places? No stairs or lanes up and down again. */
  const hump = (a, b, L) => {
    const h0 = land.hs(a[0], a[1]),
      h1 = land.hs(b[0], b[1]),
      m = Math.max(3.4, L * 0.085);
    for (const t of [0.25, 0.5, 0.75])
      if (Math.abs(land.hs(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t) - h0 - (h1 - h0) * t) > m) return true;
    return false;
  };
  /** A way into a main road where the plan has no gate: well away from its ends and from the other gates. */
  const newGate = (m, f, p) => {
    if (f.s < 45 || f.s > m.len - 45 || G.some((q) => Math.hypot(q.g.x - f.x, q.g.z - f.z) < 58)) return null;
    const d = unit(p.x - f.x, p.z - f.z),
      q = { g: { x: f.x, z: f.z, dx: d[0], dz: d[1], cls: R.LANE }, across: 1, used: 0, w: 0 };
    G.push(q);
    return q;
  };
  function link(l, s, k, mode) {
    const far = o.sep[0] * 2.1,
      h = ray(l, s, k, far);
    if (!h || h.q.l === l) return false;
    const m = h.q.l,
      { p, f } = h;
    if (m.k === 'side' && !m.open && !m.land) return false;
    let x = f.x,
      z = f.z,
      sj = f.s,
      gt = null;
    if (m.land) sj = 1e6;
    else if (m.k === 'side') {
      gt = gateAt(m, x, z) || newGate(m, f, p);
      if (!gt || Math.abs((gt.g.x - x) * p.t[0] + (gt.g.z - z) * p.t[1]) > 30) return false;
      x = gt.g.x;
      z = gt.g.z;
      sj = 1e6;
    }
    const L = Math.hypot(x - p.x, z - p.z),
      d = [(x - p.x) / L, (z - p.z) / L];
    if (L < (o.minLink ?? 20) || Math.abs(dot(d, p.t)) > 0.62 || Math.abs(dot(d, f.t)) > 0.62) return false;
    const mx = (x + p.x) / 2,
      mz = (z + p.z) / 2,
      gr = gradeOf([p.x, p.z], [x, z]),
      steep = (gr * L) / Math.max(5, L - (gt || m.land ? 18 : 14)) > 0.13,
      B = (steep ? o.block[1] : o.block[0]) * (0.85 + 0.3 * rng.next());
    if (clash(mx, mz, p.t, B * 0.72)) return false;
    const a = net.room(l, s),
      b = gt || m.land ? 1e9 : net.room(m, sj),
      al = steep ? o.cross[1] : o.cross[0];
    for (const [w, ll, ss] of [
      [a, l, s],
      [b, m, sj],
    ])
      if (w < 1e8 && (w < 3 || tight(ll, ss))) {
        if (w > 3 || mode === 0 || !rng.chance(al)) return false;
      }
    if (gr > 0.42 || hump([p.x, p.z], [x, z], L)) return false;
    const wet = h.wet > 0;
    if (wet && around(mx, mz).some((q) => q.wet && Math.hypot(q.x - mx, q.z - mz) < 190)) return false;
    pin(l, s);
    if (m.land) {
      x += d[0] * 2;
      z += d[1] * 2;
    } else if (!gt) pin(m, sj);
    else gt.used++;
    note({
      x: mx,
      z: mz,
      a: l,
      b: m,
      pts: [
        [p.x, p.z],
        [x, z],
      ],
      steep,
      gr,
      wet,
      L,
    });
    return true;
  }
  // gates first: a way in from every gate that is still free
  for (const q of G) {
    if (q.used) continue;
    const { g } = q;
    let best = null;
    for (let r = 14; r < o.sep[0] * 1.9 && !best; r += 6) {
      const x = g.x + g.dx * r,
        z = g.z + g.dz * r;
      if (land.state(x, z) !== 1) break;
      best = net.near(x, z, 8, (l) => l.k !== 'side');
      if (best) best = { l: best.l, f: net.foot(best.l, best.i, x, z) };
    }
    if (!best) continue;
    const { l, f } = best,
      L = Math.hypot(f.x - g.x, f.z - g.z),
      gr = gradeOf([g.x, g.z], [f.x, f.z]);
    let s = f.s;
    const J = l.J.reduce((m, v) => (Math.abs(v - s) < Math.abs(m - s) ? v : m), 1e9);
    if (Math.abs(J - s) < 24 || tight(l, s)) {
      if (Math.abs(J - s) > 12 || !rng.chance(0.5)) continue;
      s = J;
    }
    const p = net.pos(l, s);
    if (gr > 0.45 || L < 12 || hump([p.x, p.z], [g.x, g.z], L)) continue;
    q.used = 1;
    l.J.push(s);
    note({
      x: (p.x + g.x) / 2,
      z: (p.z + g.z) / 2,
      a: l,
      b: null,
      pts: [
        [p.x, p.z],
        [g.x, g.z],
      ],
      steep: (gr * L) / Math.max(5, L - 18) > 0.13,
      gr,
      L,
      gate: true,
    });
  }
  const lines = net.L.filter((l) => l.k !== 'side');
  for (const l of lines)
    for (const k of [1, -1]) {
      let s = rng.f(14, o.block[0] * 0.7);
      while (s < l.len - 8) {
        let ok = false;
        for (const v of [0, 9, -9, 18, -18, 27, -27])
          if (s + v > 4 && s + v < l.len - 4 && link(l, s + v, k, v ? 1 : 0)) {
            ok = true;
            break;
          }
        if (!ok && rng.chance(0.3)) ok = l.J.some((j) => Math.abs(j - s) < 40 && link(l, j, k, 1));
        s += ok ? o.block[0] * rng.f(0.75, 1.3) : 21;
      }
    }

  // ---- every street needs a way for cars to the main roads
  const par = net.L.map((_, i) => i).concat(net.L.length),
    top = net.L.length,
    find = (i) => {
      while (par[i] !== i) i = par[i] = par[par[i]];
      return i;
    },
    uni = (a, b) => {
      par[find(a)] = find(b);
    };
  for (const l of net.L) {
    if (l.k === 'side' ? l.open || l.land : l.root) uni(l.id, top);
    for (const m of l.meets || []) uni(l.id, m.id);
  }
  for (const q of LK) if (!q.steep && !q.a.path && !q.b?.path) uni(q.a.id, q.b ? q.b.id : top);
  for (const l of lines)
    if (l.k === 'climb')
      for (const p of l.P)
        net.near(p[0], p[1], 9, (m) => {
          if (m.k === 'line') uni(l.id, m.id);
          return false;
        });
  const ramps = [];
  for (let pass = 0; pass < 3; pass++)
    for (const l of lines) {
      if (find(l.id) === find(top) || l.path || l.len < 60) continue;
      let best = null;
      for (let i = 2; i < l.P.length - 2; i += 3) {
        const p = l.P[i],
          t = net.dirAt(l, i),
          u = land.up(p[0], p[1]);
        if (tight(l, l.S[i], 20)) continue;
        for (const v of [1, -1])
          for (const sg of [1, -1]) {
            const sl = land.slope(p[0], p[1]),
              si = Math.min(0.94, 0.104 / (sl || 1e-6)),
              co = Math.sqrt(1 - si * si),
              d = unit(u[0] * v * Math.max(si, 0.55) - u[1] * sg * co, u[1] * v * Math.max(si, 0.55) + u[0] * sg * co);
            void t;
            const r = climb(p[0], p[1], d, {
              g: 0.104,
              max: best ? Math.min(230, best.len - 5) : 230,
              meet: 11,
              flips: false,
              sg,
              pass: (m) => m !== l && (m.k !== 'side' || m.open),
            });
            if (r.end.k !== 'near' || r.P.length < 5) continue;
            const m = r.end.q.l;
            if (find(m.id) !== find(top)) continue;
            if (m.k === 'side') {
              const e = r.P[r.P.length - 1],
                gt = gateAt(m, e[0], e[1]);
              if (!gt || Math.hypot(gt.g.x - e[0], gt.g.z - e[1]) > 28) continue;
            }
            best = { len: r.len, r, s: l.S[i], m };
          }
      }
      if (!best) continue;
      const j = join(best.r.P, best.r.end.q, 2);
      if (!j) continue;
      l.J.push(best.s);
      if (best.m.k !== 'side') arm(best.m, j.s, j.side);
      ramps.push(best.r.P);
      uni(l.id, top);
    }

  // ---- culs-de-sac and private drives into deep blocks
  const culs = [];
  for (const l of lines) {
    if (l.path) continue;
    for (const k of [1, -1])
      for (let s = rng.f(20, 60); s < l.len - 15; s += rng.f(26, 48)) {
        if (tight(l, s, 22)) continue;
        const h = ray(l, s, k, o.sep[0] * 2.4),
          D = h ? Math.hypot(h.f.x - h.p.x, h.f.z - h.p.z) : 0,
          p = net.pos(l, s),
          n = [-p.t[1] * k, p.t[0] * k];
        if (D && D < o.sep[0] * 0.93) continue;
        if (!rng.chance(D > o.sep[0] * 1.3 || !D ? 0.85 : o.culs)) continue;
        const L = clamp((D || 70) * rng.f(0.42, 0.6), 24, 52),
          e = [p.x + n[0] * L, p.z + n[1] * L],
          g = gradeOf([p.x, p.z], e);
        if (land.state(e[0], e[1]) !== 1 || land.state(p.x + n[0] * L * 1.4, p.z + n[1] * L * 1.4) !== 1 || g > 0.14)
          continue;
        const c = [p.x + n[0] * L * 0.6, p.z + n[1] * L * 0.6];
        if (
          around(c[0], c[1]).some((q) => Math.hypot(q.x - c[0], q.z - c[1]) < 34) ||
          culs.some((q) => Math.hypot(q.c[0] - c[0], q.c[1] - c[1]) < 38) ||
          net.near(e[0], e[1], 19, () => true)
        )
          continue;
        l.J.push(s);
        const sg = rng.sign() * 14,
          hook = rng.chance(0.16) && L > 34 ? [e[0] + p.t[0] * sg, e[1] + p.t[1] * sg] : null;
        culs.push({ c, L, pts: hook && land.state(hook[0], hook[1]) === 1 ? [[p.x, p.z], e, hook] : [[p.x, p.z], e] });
      }
  }
  return { land, net, lines, links: LK, ramps, culs, spines, car: (l) => find(l.id) === find(top) };
}

/** Cuts a line into pieces by its grade over about 45 m: [{ pts, g: 0 gentle, 1 for lanes only, 2 for stairs }]. Short steep or gentle pieces join their neighbours. */
export function byGrade(land, pts, g0 = 0.1, g1 = 0.135) {
  const P = resample(pts, Math.min(12, polyLen(pts) / 3)),
    n = P.length - 1,
    H = P.map((p) => land.hs(p[0], p[1])),
    step = polyLen(P) / n,
    w = Math.max(1, Math.round(22 / step)),
    c = [];
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - w + 1),
      b = Math.min(n, i + w),
      g = Math.abs(H[b] - H[a]) / ((b - a) * step);
    c.push(g > g1 ? 2 : g > g0 ? 1 : 0);
  }
  const cut = () => {
    const o = [];
    for (let i = 0; i < n; i++)
      if (o.length && o[o.length - 1].g === c[i]) o[o.length - 1].b = i + 1;
      else o.push({ g: c[i], a: i, b: i + 1 });
    return o;
  };
  let o = cut();
  for (let k = 0; k < 20 && o.length > 1; k++) {
    const i = o.findIndex((q) => (q.b - q.a) * step < 40);
    if (i < 0) break;
    const g = Math.max(o[i - 1]?.g ?? 0, o[i + 1]?.g ?? 0);
    for (let j = o[i].a; j < o[i].b; j++) c[j] = g === o[i].g ? Math.min(o[i - 1]?.g ?? 9, o[i + 1]?.g ?? 9) : g;
    o = cut();
  }
  return o.map((q) => ({ g: q.g, pts: P.slice(q.a, q.b + 1) }));
}
/** Takes the small wiggles out of a street; the ends stay. */
export const soft = (p) => {
  const q = p.map((v) => v.slice());
  for (let k = 0; k < 2; k++)
    for (let i = 1; i < q.length - 1; i++)
      for (const a of [0, 1]) q[i][a] = q[i][a] * 0.5 + (q[i - 1][a] + q[i + 1][a]) * 0.25;
  return q;
};
/** A line d metres to the inner side (left in x, z) of an outline piece. */
export const shift = (p, d) => {
  const o = [];
  for (let i = 0; i < p.length; i++) {
    const a = p[Math.max(0, i - 1)],
      b = p[Math.min(p.length - 1, i + 1)],
      [x, z] = unit(b[0] - a[0], b[1] - a[1]),
      q = [p[i][0] - z * d, p[i][1] + x * d],
      l = o[o.length - 1];
    if (!l || (q[0] - l[0]) * x + (q[1] - l[1]) * z > 1) o.push(q);
  }
  return o;
};
/** The street beside a winding stream: it does not copy every bend, it runs along the outer edge of the meanders. */
export function besideStream(c, side, gap) {
  const L = polyLen(c.pts);
  if (L < 60) return [];
  const P = resample(c.pts, 10),
    n = P.length,
    w = 9,
    M = P.map((_, i) => {
      let x = 0,
        z = 0,
        m = 0;
      for (let k = Math.max(0, i - w); k <= Math.min(n - 1, i + w); k++) {
        const f = w + 1 - Math.abs(k - i);
        x += P[k][0] * f;
        z += P[k][1] * f;
        m += f;
      }
      return [x / m, z / m];
    });
  const N = M.map((_, i) => {
      const a = M[Math.max(0, i - 1)],
        b = M[Math.min(n - 1, i + 1)],
        [x, z] = unit(b[0] - a[0], b[1] - a[1]);
      return [-z * side, x * side];
    }),
    D = M.map((m, i) => {
      let d = 0;
      for (let k = Math.max(0, i - 7); k <= Math.min(n - 1, i + 7); k++)
        d = Math.max(d, (P[k][0] - m[0]) * N[i][0] + (P[k][1] - m[1]) * N[i][1]);
      return d;
    }),
    E = D.map((_, i) => {
      let s = 0,
        m = 0;
      for (let k = Math.max(0, i - 6); k <= Math.min(n - 1, i + 6); k++) {
        s += D[k];
        m++;
      }
      return Math.max(s / m, D[i] * 0.85);
    });
  return M.map((m, i) => [m[0] + N[i][0] * (E[i] + c.half + gap), m[1] + N[i][1] * (E[i] + c.half + gap)]);
}
void inPoly;
