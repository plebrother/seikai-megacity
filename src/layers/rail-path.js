// A rail piece as a path that can be sampled at any arc position, and sweeps of cross-sections along it.
// d = lateral offset (left positive), dy = height above the rail top. Every point is linear in d between two path vertices, so
// parts that are cut at different places still share exactly the same border lines.
import { lefts } from '../../core/ribbon.js';
import { trackOffsets, trackOffset, kindOf, FUNI, passHalf } from './rail-geom.js';

export class Path {
  constructor(pc) {
    const a = pc.pre ? 1 : 0,
      b = pc.p.length - (pc.post ? 1 : 0),
      N = lefts(pc.p),
      v = [];
    let s = 0;
    this.pc = pc;
    this.k = kindOf(pc.kind);
    for (let i = a; i < b; i++) {
      const p = pc.p[i],
        q = pc.p[i - 1];
      if (i > a) {
        const l = Math.hypot(p[0] - q[0], p[2] - q[2]);
        if (l < 0.02) continue;
        s += l;
      }
      const n = N[i],
        m = pc.lim?.[i - a];
      v.push({ s, x: p[0], y: p[1], z: p[2], nx: n[0] * n[2], nz: n[1] * n[2], L: m?.[0] || 60, R: m?.[1] || 60 });
    }
    this.len = s;
    const ext = (o, i, e) => {
      const f = v[i],
        g = v[i ? i - 1 : 1],
        l = Math.hypot(f.x - g.x, f.z - g.z) || 1;
      return { ...f, s: f.s + o * e, x: f.x + ((f.x - g.x) / l) * e, z: f.z + ((f.z - g.z) / l) * e };
    };
    if (v.length > 1) {
      const A = pc.e0 && ext(-1, 0, pc.e0),
        B = pc.e1 && ext(1, v.length - 1, pc.e1);
      if (A) v.unshift(A);
      if (B) v.push(B);
    }
    this.v = v;
    this.ok = v.length > 1 && v.every((q) => Number.isFinite(q.x + q.y + q.z));
    if (!this.ok) return;
    this.s0 = v[0].s;
    this.s1 = v[v.length - 1].s;
    this.tracks = trackOffsets(pc.kind, pc.tracks).length;
    this.sta = (pc.sta || []).filter((q) => q.kind !== 'under' || pc.st !== 'T'); // 'under' is also the platform in a deep open cutting
    // parts not taken by another line
    this.free = [[this.s0, this.s1]];
    for (const [c0, c1] of pc.cut || [])
      this.free = this.free.flatMap(([p, q]) =>
        c1 <= p || c0 >= q
          ? [[p, q]]
          : [
              [p, c0],
              [c1, q],
            ].filter(([m, n]) => n - m > 3),
      );
  }
  _seg(s) {
    const v = this.v;
    let i = 1;
    while (i < v.length - 1 && s > v[i].s) i++;
    return i;
  }
  /** Interpolated vertex at arc s: { s,x,y,z,nx,nz,L,R } plus heading hx,hz and yaw when dir is set. */
  at(s, dir = true) {
    const i = this._seg(s),
      a = this.v[i - 1],
      b = this.v[i],
      t = (s - a.s) / (b.s - a.s),
      m = (k) => a[k] + (b[k] - a[k]) * t,
      o = { s, x: m('x'), y: m('y'), z: m('z'), nx: m('nx'), nz: m('nz'), L: m('L'), R: m('R') };
    if (dir) {
      const l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
      o.hx = (b.x - a.x) / l;
      o.hz = (b.z - a.z) / l;
      o.yaw = Math.atan2(o.hx, o.hz);
      o.g = (b.y - a.y) / l;
    }
    return o;
  }
  /** World point at arc s, offset d, height dy over the rail. */
  pt(s, d, dy = 0) {
    const q = this.at(s, false);
    return [q.x + q.nx * d, q.y + dy, q.z + q.nz * d];
  }
  /** Points from s0 to s1 with all vertices in between and an extra point every `step` metres if given. */
  run(s0, s1, step = 0) {
    const S = [s0];
    for (const q of this.v) if (q.s > s0 + 0.05 && q.s < s1 - 0.05) S.push(q.s);
    S.push(s1);
    if (step)
      for (let i = S.length - 1; i > 0; i--) {
        const n = Math.ceil((S[i] - S[i - 1]) / step - 0.01);
        for (let k = n - 1; k > 0; k--) S.splice(i, 0, S[i - 1] + ((S[i] - S[i - 1]) * k) / n);
      }
    return S.map((s) => this.at(s, false));
  }
  has(s) {
    return s >= this.s0 && s < this.s1 && this.free.some(([a, b]) => s >= a && s <= b);
  }
  near(s) {
    return this.sta.map((q) => ({ ...q, u: s - q.c }));
  }
  /** Lateral track offsets at arc s, island stations included. */
  off(s) {
    const n = this.near(s),
      isl = n.some((q) => q.platform === 'island');
    return Array.from({ length: this.tracks }, (_, i) => trackOffset(this.pc.kind, this.pc.tracks, i, isl ? n : null));
  }
  offI(i, s) {
    return trackOffset(this.pc.kind, this.pc.tracks, i, this.near(s));
  }
  /** True where the tracks change their spacing: sweeps need closer points there. */
  bends(s0, s1) {
    return this.sta.some((q) => q.platform === 'island' && s1 > q.c - q.len / 2 - 105 && s0 < q.c + q.len / 2 + 105);
  }
  /** Passing loop of the single-track mountain line: offset of the second track, or null away from stations. */
  loop(s0, s1) {
    if (this.pc.kind !== 'mountain' || this.tracks > 1) return null;
    const q = this.sta.find((v) => (s0 + s1) / 2 > v.c - v.len / 2 - 60 && (s0 + s1) / 2 < v.c + v.len / 2 + 60);
    if (!q) return null;
    const sp = this.k.sp;
    return (r) => {
      const t = Math.max(0, Math.min(1, (q.len / 2 + 60 - Math.abs(r.s - q.c)) / 45));
      return -sp * t * t * (3 - 2 * t);
    };
  }
  /** Both tracks of the passing loop of a funicular, or null away from its middle. */
  pass(s0, s1) {
    const m = this.pc.mid;
    return m === undefined || Math.abs((s0 + s1) / 2 - m) > FUNI.flat + FUNI.taper
      ? null
      : [(r) => passHalf(r.s - m), (r) => -passHalf(r.s - m)];
  }
  /** The station whose platform covers arc s. */
  station(s) {
    return this.sta.find((q) => Math.abs(s - q.c) < q.len / 2) || null;
  }
}
const V = (r, d, y) => [r.x + r.nx * d, r.y + y, r.z + r.nz * d],
  ev = (f, r) => (typeof f === 'function' ? f(r) : f);
/** Sweeps the open profile [[d, dy], ...] along run R. The outside is on the right hand when the profile is drawn looking forward
 *  (over the top from right to left, down on the left, back underneath). Numbers or functions of the run point. */
export function sweep(mb, R, prof) {
  let pv = null;
  for (const r of R) {
    const c = prof.map((q) => [ev(q[0], r), ev(q[1], r)]);
    if (pv) {
      const p = pv.r,
        u0 = p.s,
        u1 = r.s;
      let acc = 0;
      for (let k = 1; k < c.length; k++) {
        const a0 = pv.c[k - 1],
          b0 = pv.c[k],
          a1 = c[k - 1],
          b1 = c[k],
          w = Math.hypot(b0[0] - a0[0], b0[1] - a0[1]);
        if (w < 1e-4 && Math.hypot(b1[0] - a1[0], b1[1] - a1[1]) < 1e-4) continue;
        const wall = Math.abs(b0[1] - a0[1]) > Math.abs(b0[0] - a0[0]),
          va = wall ? a0[1] : acc,
          vb = wall ? b0[1] : acc + w;
        acc += w;
        mb.quad(
          V(p, a0[0], a0[1]),
          V(r, a1[0], a1[1]),
          V(r, b1[0], b1[1]),
          V(p, b0[0], b0[1]),
          wall
            ? [
                [u0, va],
                [u1, wall ? a1[1] : va],
                [u1, wall ? b1[1] : vb],
                [u0, vb],
              ]
            : [
                [va, u0],
                [va, u1],
                [vb, u1],
                [vb, u0],
              ],
        );
      }
    }
    pv = { r, c };
  }
}
/** Swept closed profile with end caps (convex sections only). ends: 'ab' = cap at the start and at the end. */
export function bar(mb, R, prof, ends = 'ab') {
  sweep(mb, R, [...prof, prof[0]]);
  if (ends.includes('a')) cap(mb, R, 0, prof);
  if (ends.includes('b')) cap(mb, R, 1, prof);
}
/** Rectangle section between lateral d0 < d1 and heights y0 < y1. faces out of 't' top, 'b' bottom, 'l' left, 'r' right, 'a' start, 'e' end. */
export function rail(mb, R, d0, d1, y0, y1, faces = 'tlr') {
  if (faces.includes('t'))
    sweep(mb, R, [
      [d0, y1],
      [d1, y1],
    ]);
  if (faces.includes('l'))
    sweep(mb, R, [
      [d1, y1],
      [d1, y0],
    ]);
  if (faces.includes('b'))
    sweep(mb, R, [
      [d1, y0],
      [d0, y0],
    ]);
  if (faces.includes('r'))
    sweep(mb, R, [
      [d0, y0],
      [d0, y1],
    ]);
  const q = [
    [d0, y0],
    [d0, y1],
    [d1, y1],
    [d1, y0],
  ];
  if (faces.includes('a')) cap(mb, R, 0, q);
  if (faces.includes('e')) cap(mb, R, 1, q);
}
/** Cross-section polygon at the start (end = 0, facing backwards) or the end of a run. */
export function cap(mb, R, end, prof) {
  const r = end ? R[R.length - 1] : R[0],
    o = end ? R[R.length - 2] : R[1],
    fx = r.x - o.x,
    fz = r.z - o.z,
    P = prof.map((q) => V(r, ev(q[0], r), ev(q[1], r)));
  for (let i = 1; i < P.length - 1; i++) {
    const a = P[0],
      b = P[i],
      c = P[i + 1],
      x1 = b[0] - a[0],
      y1 = b[1] - a[1],
      z1 = b[2] - a[2],
      x2 = c[0] - a[0],
      y2 = c[1] - a[1],
      z2 = c[2] - a[2],
      nx = y1 * z2 - z1 * y2,
      nz = x1 * y2 - y1 * x2;
    if (Math.hypot(nx, nz) < 1e-6) continue;
    if (nx * fx + nz * fz > 0) mb.tri(a, b, c);
    else mb.tri(a, c, b);
  }
}
/** Local frame at a path point: +x left, +y up, +z forward (turn rotates it). Call mb.pop() afterwards. */
export const frame = (mb, q, d = 0, dy = 0, turn = 0) =>
  mb
    .push()
    .translate(q.x + q.nx * d, q.y + dy, q.z + q.nz * d)
    .rotateY(q.yaw + turn);
