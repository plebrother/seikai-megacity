// Tools of the road layer: frames (cross sections along a road), strips and walls swept along them, the marking painter, colours.
// Lateral offsets d are metres left of the heading (negative = right). Heights are relative to the road surface.
import { ROADS as R, ROAD_LIST, LAYER, ZONE_LIST, CELL, roadWidth } from '../../core/constants.js';
import { M } from '../../core/matids.js';
import { hashN, hash01, hashStr } from '../../core/rng.js';
import { len3, cut3, lefts } from '../../core/ribbon.js';

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v),
  lerp = (a, b, t) => a + (b - a) * t;
export const fin = Number.isFinite,
  num = (v, lo = 0, hi = 1e5) => (fin(v) ? clamp(v, lo, hi) : 0);
/** A point with at least n coordinates inside the world. */
export const isPoint = (q, n = 3) => {
  if (!Array.isArray(q)) return false;
  for (let i = 0; i < n; i++) if (!(Math.abs(q[i]) < 1e5) || !fin(q[i])) return false;
  return true;
};
export const foot = (cls) => cls === R.PEDESTRIAN || cls === R.STAIR;
export const mix = (a, b, t) => {
  let o = 0;
  for (const s of [16, 8, 0]) o |= Math.round(lerp((a >> s) & 255, (b >> s) & 255, t)) << s;
  return o;
};
/** Same hue, brighter or darker: k = 1 +- a few percent. */
export const tone = (c, k) => {
  let o = 0;
  for (const s of [16, 8, 0]) o |= clamp(Math.round(((c >> s) & 255) * k), 0, 255) << s;
  return o;
};
export const WHITE = 0xf8f8f4,
  YELLOW = 0xf2c33c,
  TACT = 0xf0ce4a,
  KERB = 0.15; // KERB: width of the kerb stone

// ------------------------------------------------------------------------------------------------ frames
// Section: { x, y, z, vx, vz (left vector, mitred), s (arc position), f (0..1 along the frame) }. Points p + v * d are linear between
// sections, so everything swept along the same frame shares its borders exactly.
/** Drops points that lie within tol of the chord; ky: how much stricter it is in height, because the ground beside the road is not thinned. */
function thin(p, tol, ky = 1) {
  if (p.length < 3) return p;
  const keep = new Uint8Array(p.length),
    st = [[0, p.length - 1]];
  keep[0] = keep[p.length - 1] = 1;
  while (st.length) {
    const [i, j] = st.pop(),
      a = p[i],
      b = p[j],
      dx = b[0] - a[0],
      dy = b[1] - a[1],
      dz = b[2] - a[2],
      l2 = dx * dx + dy * dy + dz * dz || 1;
    let m = tol,
      k = -1;
    for (let q = i + 1; q < j; q++) {
      const c = p[q],
        t = clamp(((c[0] - a[0]) * dx + (c[1] - a[1]) * dy + (c[2] - a[2]) * dz) / l2, 0, 1),
        d = Math.hypot(c[0] - a[0] - dx * t, (c[1] - a[1] - dy * t) * ky, c[2] - a[2] - dz * t);
      if (d > m) {
        m = d;
        k = q;
      }
    }
    if (k > 0) {
      keep[k] = 1;
      st.push([i, k], [k, j]);
    }
  }
  return p.filter((_, i) => keep[i]);
}
/** Frame through points [x,y,z] with left normals n [nx,nz,miter]. wide: full width of the road; graded bends get extra sections so
 *  that the flat triangles stay within `tol` metres of the ruled surface (markings and patches rely on it). */
export function frameOf(p, n, wide = 8, tol = 0.007) {
  const S = [];
  let s = 0;
  for (let i = 0; i < p.length; i++) {
    const v = [n[i][0] * n[i][2], n[i][1] * n[i][2]];
    if (i) {
      const a = S[S.length - 1],
        l = Math.hypot(p[i][0] - a.x, p[i][2] - a.z);
      if (l < 1e-4) continue;
      const dy = p[i][1] - a.y,
        k = tol
          ? clamp(Math.ceil(((Math.abs(dy) / l) * wide * Math.hypot(v[0] - a.vx, v[1] - a.vz)) / 4 / tol), 1, 12)
          : 1;
      for (let j = 1; j < k; j++) {
        const t = j / k;
        S.push({
          x: lerp(a.x, p[i][0], t),
          y: a.y + dy * t,
          z: lerp(a.z, p[i][2], t),
          vx: lerp(a.vx, v[0], t),
          vz: lerp(a.vz, v[1], t),
          s: s + l * t,
        });
      }
      s += l;
    }
    S.push({ x: p[i][0], y: p[i][1], z: p[i][2], vx: v[0], vz: v[1], s });
  }
  for (const q of S) q.f = s ? q.s / s : 0;
  tight(S, wide);
  return { S, L: s };
}
/** Bends that are sharper than the road is wide: the border inside stops at the centre of the bend (cl left, cr right: largest offset at a section) instead of running
 *  backwards over itself. Before and behind the bend a section is added where the borders of the two straight pieces meet. */
function tight(S, wide) {
  const h = wide / 2,
    lim = (a, b) => {
      const hx = b.x - a.x,
        hz = b.z - a.z,
        k = ((b.vx - a.vx) * hx + (b.vz - a.vz) * hz) / (hx * hx + hz * hz || 1);
      return k ? -0.97 / k : 1e9;
    },
    runs = [];
  for (let i = 1; i < S.length; i++) {
    const d = lim(S[i - 1], S[i]);
    if (Math.abs(d) > h) continue;
    const r = runs[runs.length - 1],
      side = Math.sign(d);
    if (r && r.side === side && r.i1 === i - 1) {
      r.i1 = i;
      r.d = Math.min(r.d, Math.abs(d));
    } else runs.push({ i0: i - 1, i1: i, side, d: Math.abs(d) });
  }
  for (const r of runs.reverse()) {
    const dir = (a, b) => {
        const l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
        return [(b.x - a.x) / l, (b.z - a.z) / l];
      },
      u = r.i0 ? dir(S[r.i0 - 1], S[r.i0]) : dir(S[0], S[1]),
      v = r.i1 < S.length - 1 ? dir(S[r.i1], S[r.i1 + 1]) : dir(S[r.i1 - 1], S[r.i1]),
      x = (h - r.d) * Math.tan(Math.min(2.7, Math.acos(clamp(u[0] * v[0] + u[1] * v[1], -1, 1))) / 2) + 0.02,
      key = r.side > 0 ? 'cl' : 'cr';
    for (let i = r.i0; i <= r.i1; i++) S[i][key] = r.d;
    const put = (i, s) => {
      const p = S[i - 1],
        q = S[i],
        t = (s - p.s) / (q.s - p.s);
      S.splice(i, 0, {
        x: lerp(p.x, q.x, t),
        y: lerp(p.y, q.y, t),
        z: lerp(p.z, q.z, t),
        vx: lerp(p.vx, q.vx, t),
        vz: lerp(p.vz, q.vz, t),
        s,
        f: lerp(p.f, q.f, t),
      });
    };
    if (r.i1 < S.length - 1 && S[r.i1 + 1].s - S[r.i1].s > x + 0.05) put(r.i1 + 1, S[r.i1].s + x);
    if (r.i0 && S[r.i0].s - S[r.i0 - 1].s > x + 0.05) put(r.i0, S[r.i0].s - x);
  }
}
const lim = (d, q) => (d > 0 ? (q.cl < d ? q.cl : d) : q.cr < -d ? -q.cr : d);
/** Frame of the drawable part of an edge. A trimmed end sits exactly on the end line of its junction: node + direction * trim, also when
 *  the edge bends before that line: points that would lead back into the junction are left out. */
export function edgeFrame(e, lod) {
  const L = len3(e.p);
  if (L - e.ta - e.tb < 0.3) return null;
  const cut = e.ta || e.tb ? cut3(e.p, e.ta, L - e.tb) : e.p,
    k = e.p.length - 1,
    wide = e.w + e.swL + e.swR;
  const fix = (i, j, t) => {
    const a = e.p[i],
      b = e.p[j],
      l = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1,
      dx = (b[0] - a[0]) / l,
      dz = (b[2] - a[2]) / l;
    return {
      q: [a[0] + dx * t, a[2] + dz * t],
      n: i ? [-dz, dx] : [dz, -dx],
      ahead: (p) => (p[0] - a[0]) * dx + (p[2] - a[2]) * dz - t,
    };
  };
  const A = e.ta > 0 ? fix(0, 1, e.ta) : null,
    B = e.tb > 0 ? fix(k, k - 1, e.tb) : null;
  let p = cut.slice(1, -1),
    s = cut[0],
    q = cut[cut.length - 1];
  if (A) {
    s = [A.q[0], s[1], A.q[1]];
    while (p.length && A.ahead(p[0]) < 0.05) p.shift();
  }
  if (B) {
    q = [B.q[0], q[1], B.q[1]];
    while (p.length && B.ahead(p[p.length - 1]) < 0.05) p.pop();
  }
  p = [s, ...p, q].filter((v, i, o) => !i || i === o.length - 1 || (apart(v, o[i - 1]) && apart(v, o[o.length - 1])));
  if (!apart(p[0], p[p.length - 1])) return null;
  const n0 = A ? A.n : e.ja,
    n1 = B ? B.n : e.jb;
  p = unfold(p, n0, n1, e.w * 0.36, -e.w * 0.36);
  const n = lefts(p, n0, n1),
    t = thin(p, lod === 0 ? 0.004 : lod === 1 ? 0.06 : 0.4, lod === 0 ? 1 : lod === 1 ? 3 : 10),
    tol = lod < 2 ? 0.007 : 0;
  return t.length === p.length ? frameOf(p, n, wide, tol) : frameOf(t, lefts(t, n[0], n[n.length - 1]), wide, tol);
}
/** Leaves out points at which a border (offsets dl, dr) would run backwards: a bend sharper than the road is wide. */
function unfold(p, n0, n1, dl, dr) {
  for (let g = 0; g < 12 && p.length > 2; g++) {
    const n = lefts(p, n0, n1);
    let k = -1;
    for (let i = 1; i < p.length && k < 0; i++) {
      const a = p[i - 1],
        b = p[i],
        u = n[i - 1],
        v = n[i],
        hx = b[0] - a[0],
        hz = b[2] - a[2],
        l = hx * hx + hz * hz;
      for (const d of [dl, dr])
        if (l + d * ((v[0] * v[2] - u[0] * u[2]) * hx + (v[1] * v[2] - u[1] * u[2]) * hz) < 0.02 * l)
          k = i === p.length - 1 ? i - 1 : i;
    }
    if (k < 0) return p;
    p = p.filter((_, i) => i !== k);
  }
  return p;
}
const apart = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]) > 0.003;
/** Section at arc position s. */
export function at(F, s) {
  const S = F.S;
  let a = 0,
    b = S.length - 1;
  if (s <= 0) return S[0];
  if (s >= F.L) return S[b];
  while (b - a > 1) {
    const m = (a + b) >> 1;
    if (S[m].s <= s) a = m;
    else b = m;
  }
  const p = S[a],
    q = S[b],
    t = (s - p.s) / (q.s - p.s || 1);
  if (t < 1e-6) return p;
  const r = {
    x: lerp(p.x, q.x, t),
    y: lerp(p.y, q.y, t),
    z: lerp(p.z, q.z, t),
    vx: lerp(p.vx, q.vx, t),
    vz: lerp(p.vz, q.vz, t),
    s,
    f: lerp(p.f, q.f, t),
  };
  for (const k of ['cl', 'cr']) if (p[k] !== undefined || q[k] !== undefined) r[k] = lerp(p[k] ?? 20, q[k] ?? 20, t);
  return r;
}
/** Sections from s0 to s1, with everything in between. */
export function part(F, s0, s1) {
  if (s0 <= 1e-6 && s1 >= F.L - 1e-6) return F.S;
  const o = [at(F, s0)];
  for (const q of F.S) if (q.s > s0 + 1e-4 && q.s < s1 - 1e-4) o.push(q);
  o.push(at(F, s1));
  return o;
}
export const pos = (q, d, dy = 0) => {
  d = lim(d, q);
  return [q.x + q.vx * d, q.y + dy, q.z + q.vz * d];
};
/** Unit heading at section q of a frame. */
export function heading(F, s) {
  const a = at(F, Math.max(0, s - 0.3)),
    b = at(F, Math.min(F.L, s + 0.3)),
    l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
  return [(b.x - a.x) / l, (b.z - a.z) / l];
}
const val = (o, q) => (typeof o === 'function' ? o(q) : o);

/** Flat strip between offsets dL > dR along sections S, facing up. Offsets and dy: number or function of the section. */
export function band(mb, S, dL, dR, dy = 0) {
  const n = S.length,
    base = mb.nv;
  if (n < 2) return;
  if (typeof dL === 'number' && typeof dR === 'number' && dL - dR < 1e-4) return;
  for (let i = 0; i < n; i++) {
    const q = S[i],
      a = S[i ? i - 1 : 0],
      b = S[i < n - 1 ? i + 1 : n - 1],
      hx = b.x - a.x,
      hz = b.z - a.z,
      l2 = hx * hx + hz * hz || 1,
      h = val(dy, q),
      g = (b.y + val(dy, b) - a.y - val(dy, a)) / l2,
      l = lim(val(dL, q), q),
      r = lim(val(dR, q), q);
    mb.v(q.x + q.vx * r, q.y + h, q.z + q.vz * r, -g * hx, 1, -g * hz, r, q.s);
    mb.v(q.x + q.vx * l, q.y + h, q.z + q.vz * l, -g * hx, 1, -g * hz, l, q.s);
    if (i && (l - r > 1e-4 || val(dL, S[i - 1]) - val(dR, S[i - 1]) > 1e-4)) {
      const k = base + i * 2;
      mb.i3(k - 2, k, k + 1);
      mb.i3(k - 2, k + 1, k - 1);
    }
  }
}
/** Vertical strip at offset d from y0 to y1, visible from the left (side 1) or from the right (side -1). */
export function face(mb, S, d, y0, y1, side) {
  for (let i = 1; i < S.length; i++) {
    const p = S[i - 1],
      q = S[i],
      dp = val(d, p),
      dq = val(d, q),
      a0 = val(y0, p),
      a1 = val(y1, p),
      b0 = val(y0, q),
      b1 = val(y1, q);
    if (a1 - a0 < 1e-4 && b1 - b0 < 1e-4) continue;
    const A = pos(p, dp, a0),
      B = pos(q, dq, b0),
      C = pos(q, dq, b1),
      D = pos(p, dp, a1),
      u = [p.s, a0],
      v = [q.s, b0],
      w = [q.s, b1],
      x = [p.s, a1];
    if (side > 0) mb.quad(B, A, D, C, [v, u, x, w]);
    else mb.quad(A, B, C, D, [u, v, w, x]);
  }
}
/** Closes a raised strip at one section; the face looks along (dir 1) or against (-1) the heading. */
export function capAt(mb, q, dL, dR, y0, y1, dir) {
  const a = pos(q, dL, y0),
    b = pos(q, dR, y0),
    c = pos(q, dR, y1),
    d = pos(q, dL, y1);
  if (dir > 0) mb.quad(b, a, d, c);
  else mb.quad(a, b, c, d);
}
/** Convex or simple polygon [[x, z]...] on the plane y (number or function), facing up. */
export const flat = (mb, P, y) => {
  if (P.length > 2) mb.poly(P, y);
};

// ------------------------------------------------------------------------------------------------ convex pieces in the (s, d) plane
const cross = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
export const area2 = (P) => {
  let s = 0;
  for (let i = 0; i < P.length; i++) {
    const a = P[i],
      b = P[(i + 1) % P.length];
    s += a[0] * b[1] - b[0] * a[1];
  }
  return s;
};
export const ccw = (P) => (area2(P) < 0 ? P.slice().reverse() : P);
/** Splits a convex polygon at the line a -> b: [left part, right part]. */
function split(P, a, b) {
  const l = [],
    r = [];
  for (let i = 0; i < P.length; i++) {
    const p = P[i],
      q = P[(i + 1) % P.length],
      u = cross(a, b, p),
      v = cross(a, b, q);
    if (u >= 0) l.push(p);
    if (u <= 0) r.push(p);
    if ((u > 0 && v < 0) || (u < 0 && v > 0)) {
      const t = u / (u - v),
        c = [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
      l.push(c);
      r.push(c);
    }
  }
  return [l, r];
}
const solid = (P) => P.length > 2 && Math.abs(area2(P)) > 2e-3;
/** Convex polygon minus a convex counter-clockwise polygon: convex pieces that do not overlap. */
export function minus(P, Q) {
  const o = [];
  let in_ = P;
  for (let i = 0; i < Q.length && solid(in_); i++) {
    const [l, r] = split(in_, Q[i], Q[(i + 1) % Q.length]);
    if (solid(r)) o.push(r);
    in_ = l;
  }
  return solid(in_) ? o : [P];
}
export function clip(P, Q) {
  for (let i = 0; i < Q.length && P.length > 2; i++) P = split(P, Q[i], Q[(i + 1) % Q.length])[0];
  return solid(P) ? P : null;
}

// ------------------------------------------------------------------------------------------------ paint
/** Paints markings on a frame. Everything is reserved in the (s, d) plane first, so that two markings never overlap. */
export class Paint {
  /** road: asphalt colour, wear 0..1: how much of the road shows through, gaps: [[s0, s1]...] without any marking; absurd slopes stay without paint as well. */
  constructor(mb, F, lod, { road = 0x8f97a3, wear = 0.08, gaps = [], y = LAYER.MARKING } = {}) {
    this.mb = mb;
    this.F = F;
    this.lod = lod;
    this.road = road;
    this.wear = wear;
    this.gaps = gaps.slice();
    this.y = y;
    this.used = [];
    const S = F.S;
    for (let i = 1; i < S.length; i++)
      if (Math.abs(S[i].y - S[i - 1].y) > 0.6 * (S[i].s - S[i - 1].s)) this.gaps.push([S[i - 1].s - 0.1, S[i].s + 0.1]);
  }
  /** thin lines are drawn wider and paler on lod 1, so that they do not crawl. */
  use(col, thin_ = false) {
    this.mb.use(mix(col, this.road, clamp(this.wear + (this.lod && thin_ ? 0.42 : 0), 0, 0.9)), M.PLAIN);
  }
  free(s0, s1, d0, d1) {
    for (const g of this.gaps) if (s0 < g[1] && s1 > g[0]) return false;
    for (const u of this.used) if (s0 < u[1] && s1 > u[0] && d0 < u[3] && d1 > u[2]) return false;
    return s0 >= -1e-6 && s1 <= this.F.L + 1e-6;
  }
  take(s0, s1, d0, d1) {
    if (!this.free(s0, s1, d0, d1)) return false;
    this.used.push([s0, s1, d0, d1]);
    return true;
  }
  runs(s0, s1) {
    let o = [[Math.max(0, s0), Math.min(this.F.L, s1)]];
    for (const g of this.gaps)
      o = o.flatMap(([a, b]) =>
        g[0] >= b || g[1] <= a
          ? [[a, b]]
          : [
              [a, g[0]],
              [g[1], b],
            ],
      );
    return o.filter((r) => r[1] - r[0] > 0.12);
  }
  strip(d, s0, s1, w, col) {
    const W = this.lod ? Math.max(w, 0.26) : w,
      S = part(this.F, s0, s1);
    this.use(col, w < 0.26);
    if (typeof d === 'function')
      band(
        this.mb,
        S,
        (q) => d(q) + W / 2,
        (q) => d(q) - W / 2,
        this.y,
      );
    else band(this.mb, S, d + W / 2, d - W / 2, this.y);
  }
  /** Solid line of width w at offset d (number or function of the section). */
  line(d, s0, s1, w = 0.15, col = WHITE) {
    const v = typeof d === 'number' ? d : d(at(this.F, (s0 + s1) / 2));
    for (const [a, b] of this.runs(s0, s1)) {
      if (typeof d === 'number' && !this.take(a, b, v - w / 2, v + w / 2)) continue;
      this.strip(d, a, b, w, col);
    }
  }
  /** Dashes: whole dashes only, the rhythm is stretched a little so that it ends as it began. */
  dash(d, s0, s1, on, off, w = 0.15, col = WHITE, miss = null) {
    for (const [a, b] of this.runs(s0, s1)) {
      const l = b - a,
        n = Math.round((l + off) / (on + off));
      if (n < 1) continue;
      const p = (l + off) / n,
        k = (on * p) / (on + off);
      if (k > l + 1e-6) continue;
      if (typeof d === 'number' && !this.take(a, b, d - w / 2, d + w / 2)) continue;
      for (let i = 0; i < n; i++) if (!miss?.(i)) this.strip(d, a + i * p, Math.min(b, a + i * p + k), w, col);
    }
  }
  /** Convex polygon [[s, d]...], cut at the sections of the frame. */
  poly(P, col) {
    this.use(col);
    const S = this.F.S;
    let s0 = Infinity,
      s1 = -Infinity;
    for (const p of P) {
      s0 = Math.min(s0, p[0]);
      s1 = Math.max(s1, p[0]);
    }
    if (s0 < -1e-6 || s1 > this.F.L + 1e-6) return;
    let rest = ccw(P);
    for (const q of S)
      if (q.s > s0 + 1e-3 && q.s < s1 - 1e-3) {
        const [l, r] = split(rest, [q.s, -1e3], [q.s, 1e3]);
        if (l.length > 2) this.tile(l);
        rest = r;
        if (rest.length < 3) return;
      }
    this.tile(rest);
  }
  tile(P) {
    const mb = this.mb,
      b = mb.nv;
    for (const p of P) {
      const q = at(this.F, p[0]);
      mb.v(q.x + q.vx * p[1], q.y + this.y, q.z + q.vz * p[1], 0, 1, 0, p[1], p[0]);
    }
    for (let i = 2; i < P.length; i++) mb.i3(b, b + i - 1, b + i);
  }
  rect(s0, s1, d0, d1, col) {
    this.poly(
      [
        [s0, d0],
        [s1, d0],
        [s1, d1],
        [s0, d1],
      ],
      col,
    );
  }
  /** Sign made of convex pieces [x right of the driver, y ahead]; dir 1: the driver goes along the heading. False when there is no room. */
  sign(P, s, dir, d, col, pad = 0.2) {
    let x0 = Infinity,
      x1 = -Infinity,
      y1 = 0;
    for (const q of P)
      for (const p of q) {
        x0 = Math.min(x0, p[0]);
        x1 = Math.max(x1, p[0]);
        y1 = Math.max(y1, p[1]);
      }
    const a = dir > 0 ? s : s - y1,
      b = a + y1,
      e = Math.max(-x0, x1);
    if (!this.take(a - pad, b + pad, d - e, d + e)) return false;
    for (const q of P)
      this.poly(
        q.map((p) => [s + dir * p[1], d - dir * p[0]]),
        col,
      );
    return true;
  }
}

// ------------------------------------------------------------------------------------------------ colours
//            asphalt lanes   sidewalk, pattern (0 slabs 1 bricks 2 plaza 3 setts), border band, wear
const LOOK = {
    CBD: [0x8a93a1, 0x9ba2ad, 0xdadcdc, 2, 0xc3ccd4, 0.02],
    COMMERCIAL: [0x8e95a1, 0xa3a7af, 0xe3d9ca, 0, 0xd9b49c, 0.08],
    MIXED: [0x9098a3, 0xa5aab1, 0xdcd7cd, 0, 0xcdc9c2, 0.1],
    RES_HIGH: [0x8e97a4, 0xa2a8b0, 0xd6dadb, 1, 0xc8b8a8, 0.05],
    RES_MID: [0x9199a4, 0xa5aab0, 0xdad7cf, 0, 0xcbcdca, 0.1],
    RES_LOW: [0x949ba5, 0xa8acb1, 0xd9d8d2, 0, 0xcfd2d0, 0.12],
    DANCHI: [0x959ba4, 0xa9adb1, 0xd6d6d0, 0, 0xc6cbc8, 0.16],
    OLDTOWN: [0x969a9f, 0xacacac, 0xddd2c1, 1, 0xc9a98c, 0.18],
    POOR: [0x9a9c9f, 0xaeaba6, 0xcfccc4, 0, 0xbebbb4, 0.32],
    INDUSTRIAL: [0x989a9f, 0xa9a9a9, 0xcfcfca, 0, 0xbfc2c2, 0.3],
    PORT: [0x979ba2, 0xa8abad, 0xced2d2, 0, 0xbcc4c8, 0.26],
    CIVIC: [0x8c95a2, 0xa1a7b0, 0xdfd9cc, 2, 0xcbbfae, 0.03],
    HILLSIDE: [0x939aa3, 0xa8abb0, 0xdad5ca, 0, 0xc6c0b4, 0.14],
    VERTICAL: [0x8d95a2, 0xa1a6ae, 0xd9d6d4, 1, 0xc7bdc0, 0.1],
    WATERFRONT: [0x8b95a3, 0xa0a8b2, 0xd8dee0, 2, 0xb5cbd4, 0.03],
    SUBURB: [0x929aa5, 0xa6abb2, 0xdcdad3, 0, 0xcfcdc2, 0.08],
    RESORT: [0x8f97a3, 0xa4a8b0, 0xe9dccb, 1, 0xe0b49a, 0.05],
    HERITAGE: [0x97999d, 0xaeaaa4, 0xd8cdbc, 3, 0xb9a894, 0.12],
    TECH: [0x8a94a2, 0x9fa6b0, 0xd9dfe1, 2, 0xb8d0cc, 0.03],
  },
  DEF = [0x929aa4, 0xa6aab0, 0xd6d6d0, 0, 0xc8cbca, 0.14];
/** Colours of a road at (x, z). int: prosperity 0..1. seed keeps neighbouring blocks slightly different. */
export function look(t, x, z, cls, seed) {
  const key = ZONE_LIST[t.zone(x, z)]?.key || 'NONE',
    L = LOOK[key] || DEF,
    int = prosper(t, x, z),
    k = 1 + (hash01(seed, 71) - 0.5) * 0.045,
    old = clamp(L[5] + (0.5 - int) * 0.22, 0, 0.45);
  let a = cls <= R.STREET || cls === R.INDUSTRIAL || cls === R.MOUNTAIN ? L[0] : L[1];
  if (cls <= R.RAMP) a = 0x8b94a2;
  if (cls === R.MOUNTAIN) a = 0x8f979f;
  if (cls === R.INDUSTRIAL) a = mix(a, 0xa39f99, 0.4);
  if (cls === R.STREET) a = mix(L[0], L[1], 0.35);
  return {
    key,
    int,
    old,
    road: tone(mix(a, 0xa7a49e, old * 0.5), k),
    walk: tone(mix(L[2], 0xc6c3bb, old * 0.5), 1 + (hash01(seed, 72) - 0.5) * 0.04),
    pat: L[3],
    trim: mix(L[4], 0xbdbab3, old * 0.6),
    kerb: mix(0xdde2e5, 0xc4c6c4, old),
    gutter: mix(0xcbd3da, 0xb9bbbb, old),
    wear: clamp(old * 0.75 + (cls === R.INDUSTRIAL ? 0.16 : 0.03), 0.03, 0.5),
  };
}
/** Mean intensity of the lots in the 250 m cell around (x, z): the same on every level of detail. */
export function prosper(t, x, z) {
  t.prosper ||= new Map();
  const i = clamp(Math.floor((x - t.ox) / CELL), 0, 1),
    j = clamp(Math.floor((z - t.oz) / CELL), 0, 1),
    k = i + j * 2;
  let v = t.prosper.get(k);
  if (v === undefined) {
    let s = 0,
      n = 0;
    for (const b of t.buildings)
      if ((b.x - t.ox >= CELL ? 1 : 0) === i && (b.z - t.oz >= CELL ? 1 : 0) === j) {
        s += b.int;
        n++;
      }
    v = n > 3 ? s / n : 0.5;
    t.prosper.set(k, v);
  }
  return v;
}
/** Decision that is the same along a whole named street. */
export const streetHash = (e, tag) => hash01(e.nm ? hashStr(e.nm) : hashN(e.id >> 5, e.cls), tag);
/** Edge record with every field in range, or null when it is unusable. */
export function sane(e) {
  if (!e || !Array.isArray(e.p) || e.p.length < 2 || !ROAD_LIST[e.cls]) return null;
  for (const q of e.p) if (!isPoint(q)) return null;
  const vec = (v) => (Array.isArray(v) && fin(v[0]) && fin(v[1]) && Math.hypot(v[0], v[1]) > 0.5 ? v : undefined),
    lf = num(e.lf, 0, 6),
    lb = num(e.lb, 0, 6),
    w = num(e.w, 0, 90) > 1 ? num(e.w, 0, 90) : roadWidth(e.cls, lf, lb, num(e.med, 0, 40));
  return {
    ...e,
    id: num(e.id, 0, 4e9),
    lf,
    lb,
    w,
    swL: num(e.swL, 0, 30),
    swR: num(e.swR, 0, 30),
    med: Math.min(num(e.med, 0, 40), w * 0.6),
    ta: num(e.ta),
    tb: num(e.tb),
    pl: num(e.pl, 0, 6),
    pr: num(e.pr, 0, 6),
    na: num(e.na, 0, 255) | 0,
    nb: num(e.nb, 0, 255) | 0,
    ja: vec(e.ja),
    jb: vec(e.jb),
    nm: typeof e.nm === 'string' ? e.nm : '',
    st: 'GBVTU'.includes(e.st) ? e.st : 'G',
  };
}
