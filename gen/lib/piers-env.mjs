// What stands on the ground below and beside elevated roads and railways: streets with kerbs, sidewalks and medians, junctions, tracks, lots, station exits,
// rivers with their navigation channel, tunnels, other decks and the piers placed so far. Only cells of 50 m near a deck are filled.
import { ROADS as R, HM } from '../../core/constants.js';
import { inPoly } from '../../core/geo.js';
import { openGround, groundAt } from '../../core/ground.js';
import { jointNormal } from './netfaces.mjs';
import { frame } from '../../src/layers/structures-util.js';
import { trackOffsets, kindOf } from '../../src/layers/rail-geom.js';
import { HeightField } from '../../core/heightfield.js';
// own copies of the two helpers of parallel.mjs: a worker cannot import that file from its kernel
const sharedArr = (T, n) => new T(new SharedArrayBuffer(n * T.BYTES_PER_ELEMENT)),
  sharedCopy = (a) => {
    const s = sharedArr(a.constructor, a.length);
    s.set(a);
    return s;
  };
import * as PLAN from '../../plan/masterplan.js';

const N = 960,
  C = 50,
  W0 = -24000,
  cl = (v) => Math.max(0, Math.min(N - 1, Math.floor((v - W0) / C)));
export const KERB = 0.6,
  TRACK = 3,
  LOT = 1,
  PASS = 1.5; // free distance to kerbs, track centres and lots, free width left on a sidewalk
export const HEAD = { road: 4.7, rail: 5.3 }; // headroom under a crosshead above a carriageway and above the rails
const T = {
  ROAD: 1,
  CUT: 2,
  TUBE: 3,
  DECK: 4,
  TRACK: 5,
  POLY: 6,
  LOT: 7,
  DISC: 8,
  BOX: 9,
  RIVER: 10,
  FAIR: 11,
  LEG: 12,
  BEAM: 13,
};
export const TYPES = T;
// fields of a record as numbers, for the worker threads
const FIELDS = [
  't',
  'ax',
  'ay',
  'az',
  'bx',
  'by',
  'bz',
  'half',
  'ext',
  'med',
  'br',
  'swL',
  'swR',
  'und',
  'id',
  'rail',
  'metro',
  'up',
  'wa',
  'wb',
  'x',
  'z',
  'c',
  's',
  'w',
  'd',
  'r',
  'R',
  'y',
  'n',
  'm',
  'k',
];
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
/** Math.hypot is ten times slower than this. */
const hyp = (a, b) => Math.sqrt(a * a + b * b);
/** One record: all of them have the same fields in the same order, which makes the loops over mixed lists several times faster. */
class Rec {
  constructor(o) {
    this.t = o.t;
    this.q = 0;
    this.k = o.k;
    this.far = 0;
    this.mx = this.mz = 0;
    this.mr = undefined;
    this.ax = o.ax;
    this.ay = o.ay;
    this.az = o.az;
    this.bx = o.bx;
    this.by = o.by;
    this.bz = o.bz;
    this.half = o.half;
    this.ext = o.ext;
    this.med = o.med;
    this.br = o.br;
    this.swL = o.swL;
    this.swR = o.swR;
    this.und = o.und;
    this.id = o.id;
    this.rail = o.rail;
    this.metro = o.metro;
    this.up = o.up;
    this.wa = o.wa;
    this.wb = o.wb;
    this.x = o.x;
    this.z = o.z;
    this.c = o.c;
    this.s = o.s;
    this.w = o.w;
    this.d = o.d;
    this.r = o.r;
    this.R = o.R;
    this.y = o.y;
    this.n = o.n;
    this.m = o.m;
    this.line = o.line;
    this.pad = o.pad;
    this.kind = o.kind;
    this.P = o.P;
    this.y0 = o.y0;
    this.y1 = o.y1;
  }
}
/** Distance from (x, z) to segment a-b of the record o; o.k = place along it, 0..1. */
const dist = (o, x, z) => {
  const dx = o.bx - o.ax,
    dz = o.bz - o.az,
    l2 = dx * dx + dz * dz || 1e-9,
    t = clamp(((x - o.ax) * dx + (z - o.az) * dz) / l2, 0, 1);
  o.k = t;
  return hyp(x - o.ax - dx * t, z - o.az - dz * t);
};
const boxDist = (o, x, z) => {
  const dx = x - o.x,
    dz = z - o.z,
    u = Math.abs(dx * o.c - dz * o.s) - o.w,
    v = Math.abs(dx * o.s + dz * o.c) - o.d;
  return u > 0 || v > 0 ? hyp(Math.max(0, u), Math.max(0, v)) : Math.max(u, v);
};
const polyDist = (P, x, z) => {
  let b = 1e9;
  for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
    const ax = P[j][0],
      az = P[j][1],
      dx = P[i][0] - ax,
      dz = P[i][1] - az,
      t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1e-9), 0, 1);
    b = Math.min(b, hyp(x - ax - dx * t, z - az - dz * t));
  }
  return inPoly(P, x, z) ? -b : b;
};
/** Half width of the part of a river that ships need: small canals and brooks completely, wide rivers a channel in the middle. */
export const channelHalf = (w, kind) => (w < (kind === 'canal' ? 26 : 16) ? w / 2 + 0.5 : clamp(w * 0.26, 8, 24));

export class Env {
  constructor(ctx) {
    const get = (f, d) => {
      try {
        return f() ?? d;
      } catch {
        return d;
      }
    };
    this.ctx = ctx;
    const g = (this.g = ctx.readGraph('net.skt')),
      H = (this.H = ctx.height('terrain.f32'));
    this.g = g;
    this.mask = get(() => ctx.readArr('water_mask.u8'), null);
    this.level = get(() => ctx.readArr('water_level.f32'), null);
    this.zones = get(() => ctx.lu(), null);
    this.pieces = get(() => ctx.readJSON('extras_rail.json'), []).filter(
      (p) => p && Array.isArray(p.p) && p.p.length > 1,
    );
    this.flag = new Uint8Array(N * N);
    this.cells = new Map();
    this.stamp = 0;
    this.dyn = new Map();
    this.count = 0;
    this.memo = null;
    const mark = (x0, z0, x1, z1) => {
        for (let z = cl(z0); z <= cl(z1); z++) for (let x = cl(x0); x <= cl(x1); x++) this.flag[z * N + x] = 1;
      },
      R0 = 36;
    // decks: every elevated road edge with its drawable frame, every elevated piece of railway is an obstacle for the others
    const near = (x0, z0, x1, z1) => ctx.inRegion(x0 - 700, z0 - 700, x1 + 700, z1 + 700);
    this.decks = new Map();
    for (const e of g.edges) {
      if (!e || e.dead || (e.st !== 'V' && e.st !== 'B') || !(e.pts?.length > 1)) continue;
      const b = bounds(e.pts);
      if (!near(...b)) continue;
      const f = get(
        () =>
          frame({ p: e.pts, ta: e.ta || 0, tb: e.tb || 0, ja: jointNormal(g, e, true), jb: jointNormal(g, e, false) }),
        null,
      );
      if (!f || !(f.L > 0.5)) continue;
      this.decks.set(e.id, {
        e,
        f,
        id: e.id,
        nm: e.name >= 0 ? g.names[e.name] : '',
        hL: e.w / 2 + (e.swL || 0),
        hR: e.w / 2 + (e.swR || 0),
      });
      for (let i = 1; i < f.p.length; i++) {
        const p = f.p[i - 1],
          q = f.p[i];
        mark(
          Math.min(p[0], q[0]) - R0,
          Math.min(p[2], q[2]) - R0,
          Math.max(p[0], q[0]) + R0,
          Math.max(p[2], q[2]) + R0,
        );
      }
    }
    for (const p of this.pieces)
      if ((p.st === 'V' || p.st === 'B') && p.kind !== 'metro' && near(...bounds(p.p)))
        for (let i = 1; i < p.p.length; i++) {
          const a = p.p[i - 1],
            b = p.p[i];
          mark(
            Math.min(a[0], b[0]) - R0,
            Math.min(a[2], b[2]) - R0,
            Math.max(a[0], b[0]) + R0,
            Math.max(a[2], b[2]) + R0,
          );
        }
    const hit = (x0, z0, x1, z1) => {
        for (let z = cl(z0); z <= cl(z1); z++)
          for (let x = cl(x0); x <= cl(x1); x++) if (this.flag[z * N + x]) return true;
        return false;
      },
      seg = (t, a, b, h, o) => {
        if (
          !hit(Math.min(a[0], b[0]) - h, Math.min(a[2], b[2]) - h, Math.max(a[0], b[0]) + h, Math.max(a[2], b[2]) + h)
        )
          return;
        const r = Object.assign({ t, ax: a[0], ay: a[1], az: a[2], bx: b[0], by: b[1], bz: b[2], k: 0, q: 0 }, o);
        this.put(
          r,
          Math.min(a[0], b[0]) - h,
          Math.min(a[2], b[2]) - h,
          Math.max(a[0], b[0]) + h,
          Math.max(a[2], b[2]) + h,
        );
      };
    // roads and junctions
    for (const e of g.edges) {
      if (!e || e.dead || !(e.pts?.length > 1)) continue;
      const half = e.w / 2,
        sw = Math.max(e.swL || 0, e.swR || 0),
        t = e.st === 'T' ? T.TUBE : e.st === 'U' ? T.CUT : e.st === 'G' ? T.ROAD : T.DECK,
        P = (t === T.DECK && this.decks.get(e.id)?.f.p) || e.pts;
      for (let i = 1; i < P.length; i++)
        seg(t, P[i - 1], P[i], half + sw + 3, {
          id: e.id,
          half,
          ext: half + sw,
          swL: e.swL || 0,
          swR: e.swR || 0,
          und: e.x?.under ? 1 : 0,
          med: t === T.ROAD ? e.med || 0 : 0,
          br: t === T.DECK && ['arch', 'truss', 'cable'].includes(e.br) ? 1.7 : 0,
        });
    }
    const J = get(() => ctx.readPack('junctions.skt').arrays, null);
    if (J)
      for (const n of g.nodes) {
        const a = J.off[n.id],
          b = J.off[n.id + 1];
        if (!(b - a > 2)) continue;
        if (!this.flag[cl(n.z) * N + cl(n.x)]) continue;
        const P = [];
        let x0 = 1e9,
          z0 = 1e9,
          x1 = -1e9,
          z1 = -1e9;
        for (let k = a; k < b; k++) {
          const x = J.P[k * 2],
            z = J.P[k * 2 + 1];
          P.push([x, z]);
          x0 = Math.min(x0, x);
          x1 = Math.max(x1, x);
          z0 = Math.min(z0, z);
          z1 = Math.max(z1, z);
        }
        this.put(
          { t: T.POLY, P, y: n.y, n: n.id, x: (x0 + x1) / 2, z: (z0 + z1) / 2, R: hyp(x1 - x0, z1 - z0) / 2 },
          x0 - 3,
          z0 - 3,
          x1 + 3,
          z1 + 3,
        );
      }
    // railways: tracks, stations, exits, yards, tunnels
    for (const p of this.pieces) {
      const k = kindOf(p.kind),
        o = trackOffsets(p.kind, p.tracks)[0],
        under = p.st === 'T' || p.kind === 'metro',
        up = p.st === 'V' || p.st === 'B',
        a0 = p.pre ? 1 : 0,
        b0 = p.p.length - (p.post ? 1 : 0);
      if (under && p.kind === 'metro') continue;
      for (let i = a0 + 1; i < b0; i++)
        seg(under ? T.TUBE : up ? T.DECK : T.TRACK, p.p[i - 1], p.p[i], o + k.out + 4, {
          line: p.line,
          half: o,
          ext: o + k.out + (up ? 0 : 0.25),
          rail: 1,
          br: p.st === 'B' ? 0.4 : 0,
        });
    }
    for (const l of get(() => ctx.readJSON('rail.json'), {}).lines || [])
      if (l.kind === 'metro')
        for (let i = 1; i < l.pts.length; i++)
          seg(T.TUBE, l.pts[i - 1], l.pts[i], 8, { line: l.id, half: 2, ext: 5, rail: 1, metro: 1 });
    const box = (x, z, yaw, w, d, o) => {
      const c = Math.cos(yaw || 0),
        s = Math.sin(yaw || 0),
        X = (Math.abs(c) * w + Math.abs(s) * d) / 2 + 3,
        Z = (Math.abs(s) * w + Math.abs(c) * d) / 2 + 3;
      this.put({ t: T.BOX, x, z, c, s, w: w / 2, d: d / 2, ...o }, x - X, z - Z, x + X, z + Z);
    };
    for (const s of get(() => ctx.readJSON('extras_stations.json'), [])) {
      for (const e of s.exits || [])
        this.put({ t: T.DISC, x: e.x, z: e.z, r: 2.6 }, e.x - 5, e.z - 5, e.x + 5, e.z + 5);
      if (s.kind !== 'under' && Number.isFinite(s.yaw))
        box(s.x, s.z, s.yaw, (s.width || 18) + 1, (s.len || 200) + 6, { line: s.line, m: 0.4 });
    }
    for (const y of get(() => ctx.readJSON('extras_railyards.json'), [])) {
      const P = y.p || y.track;
      if (Array.isArray(P) && Array.isArray(P[0]))
        for (let i = 1; i < P.length; i++)
          seg(T.TRACK, P[i - 1], P[i], 6, { line: 'yard', half: 0, ext: 2.6, rail: 1 });
    }
    // lots and landmark pads
    const F = get(() => ctx.readPack('buildings.skt'), null)?.arrays.b_f32 || new Float32Array(0);
    for (let o = 0; o < F.length; o += 9)
      if (this.flag[cl(F[o + 2]) * N + cl(F[o])] || Math.max(F[o + 4], F[o + 5]) > 40) {
        const x = F[o],
          z = F[o + 2],
          c = Math.cos(F[o + 3]),
          s = Math.sin(F[o + 3]),
          w = F[o + 4],
          d = F[o + 5],
          X = (Math.abs(c) * w + Math.abs(s) * d) / 2 + 3,
          Z = (Math.abs(s) * w + Math.abs(c) * d) / 2 + 3;
        this.put({ t: T.LOT, x, z, c, s, w: w / 2, d: d / 2 }, x - X, z - Z, x + X, z + Z);
      }
    for (const l of PLAN.LANDMARKS || [])
      if (!['sakaya_crossing', 'rainbow_bridge', 'clock_street', 'airport', 'container_port'].includes(l.id))
        box(l.x, l.z, l.yaw, l.w, l.d, { pad: l.id, m: 0.5 });
    // water
    const rv = get(() => ctx.readJSON('rivers.json'), {});
    for (const r of rv.rivers || [])
      for (let i = 1; i < r.pts.length; i++) {
        const a = r.pts[i - 1],
          b = r.pts[i];
        seg(T.RIVER, [a.x, a.level ?? 0, a.z], [b.x, b.level ?? 0, b.z], Math.max(a.w, b.w) / 2 + 4, {
          wa: a.w,
          wb: b.w,
          kind: r.kind,
        });
      }
    for (const f of PLAN.FAIRWAYS || []) {
      const P = f.pts || [];
      for (let i = 1; i < P.length; i++)
        seg(T.FAIR, [P[i - 1][0], 0, P[i - 1][1]], [P[i][0], 0, P[i][1]], f.w / 2, { half: f.w / 2 });
    }
    // block grounds, opened when a foot needs them
    this.tin = new Map();
    this.grounds = get(() => ctx.readJSON('extras_ground.json'), []);
    this.gc = new Map();
    this.grounds.forEach((it, i) => {
      const p = it.o || it.p;
      if (!(p?.length > 8)) return;
      let x0 = 1e9,
        z0 = 1e9,
        x1 = -1e9,
        z1 = -1e9;
      for (let k = 0; k < p.length; k += 3) {
        const u = it.x + p[k] / 100,
          v = it.z + p[k + 1] / 100;
        if (u < x0) x0 = u;
        if (u > x1) x1 = u;
        if (v < z0) z0 = v;
        if (v > z1) z1 = v;
      }
      for (let z = cl(z0); z <= cl(z1); z++)
        for (let x = cl(x0); x <= cl(x1); x++) {
          const c = z * N + x;
          if (!this.flag[c]) continue;
          let l = this.gc.get(c);
          if (!l) this.gc.set(c, (l = []));
          l.push(i);
        }
    });
  }
  put(o, x0, z0, x1, z1, M = this.cells) {
    o = new Rec(o);
    for (let z = cl(z0); z <= cl(z1); z++)
      for (let x = cl(x0); x <= cl(x1); x++) {
        const c = z * N + x;
        if (!this.flag[c]) continue;
        let l = M.get(c);
        if (!l) M.set(c, (l = []));
        l.push(o);
      }
  }
  /** Everything within r of (x, z), each record once. placed: only the piers of this run. */
  near(x, z, r, placed = false) {
    const t = ++this.stamp,
      out = [];
    for (let j = cl(z - r); j <= cl(z + r); j++)
      for (let i = cl(x - r); i <= cl(x + r); i++) {
        const c = j * N + i,
          a = placed ? null : this.cells.get(c),
          b = this.dyn.size ? this.dyn.get(c) : null;
        if (a)
          for (const o of a)
            if (o.q !== t) {
              o.q = t;
              out.push(o);
            }
        if (b)
          for (const o of b)
            if (o.q !== t) {
              o.q = t;
              out.push(o);
            }
      }
    return out;
  }
  /** The static surroundings in shared memory for worker threads, and back. */
  pack() {
    const seen = new Set(),
      all = [],
      pts = [];
    for (const l of this.cells.values())
      for (const o of l)
        if (!seen.has(o)) {
          seen.add(o);
          all.push(o);
        }
    const lines = [...new Set(all.map((o) => o.line).filter((v) => v !== undefined))],
      W = FIELDS.length + 3,
      A = sharedArr(Float64Array, all.length * W);
    all.forEach((o, i) => {
      FIELDS.forEach((f, k) => {
        const v = o[f];
        A[i * W + k] = v === undefined ? NaN : v === true ? 1 : v === false ? 0 : v;
      });
      const k = i * W + FIELDS.length;
      A[k] = o.line === undefined ? NaN : lines.indexOf(o.line);
      A[k + 1] = o.P ? pts.length : NaN;
      A[k + 2] = (o.pad ? 1 : 0) + (o.kind === 'canal' ? 2 : 0) + (o.P ? 4 * o.P.length : 0);
      if (o.P) for (const p of o.P) pts.push(p[0], p[1]);
    });
    const C0 = [],
      off = [],
      idx = [],
      id = new Map(all.map((o, i) => [o, i]));
    for (const [c, l] of this.cells) {
      C0.push(c);
      off.push(idx.length);
      for (const o of l) idx.push(id.get(o));
    }
    off.push(idx.length);
    return {
      A,
      lines,
      pts: sharedCopy(Float64Array.from(pts)),
      cells: sharedCopy(Int32Array.from(C0)),
      off: sharedCopy(Int32Array.from(off)),
      idx: sharedCopy(Int32Array.from(idx)),
      H: sharedCopy(this.H.d),
      n: this.H.n,
      res: this.H.res,
      decks: [...this.decks.values()].map((D) => ({
        id: D.id,
        hL: D.hL,
        hR: D.hR,
        f: D.f,
        e: {
          id: D.e.id,
          cls: D.e.cls,
          st: D.e.st,
          br: D.e.br,
          lvl: D.e.lvl,
          w: D.e.w,
          swL: D.e.swL,
          swR: D.e.swR,
          nm: D.nm,
        },
      })),
    };
  }
  static open(S) {
    const E = Object.create(Env.prototype),
      W = FIELDS.length + 3,
      all = [];
    for (let i = 0; i * W < S.A.length; i++) {
      const o = { q: 0 },
        k = i * W + FIELDS.length;
      FIELDS.forEach((f, j) => {
        const v = S.A[i * W + j];
        if (v === v) o[f] = v;
      });
      if (S.A[k] === S.A[k]) o.line = S.lines[S.A[k]];
      const b = S.A[k + 2];
      if (b & 1) o.pad = 1;
      if (o.wa !== undefined) o.kind = b & 2 ? 'canal' : 'river';
      if (b >= 4) {
        o.P = [];
        for (let j = 0; j < b >> 2; j++) o.P.push([S.pts[S.A[k + 1] + j * 2], S.pts[S.A[k + 1] + j * 2 + 1]]);
      }
      all.push(new Rec(o));
    }
    E.cells = new Map();
    E.flag = new Uint8Array(N * N);
    for (let i = 0; i < S.cells.length; i++) {
      E.flag[S.cells[i]] = 1;
      const l = [];
      for (let k = S.off[i]; k < S.off[i + 1]; k++) l.push(all[S.idx[k]]);
      E.cells.set(S.cells[i], l);
    }
    E.dyn = new Map();
    E.stamp = E.count = 0;
    E.memo = null;
    E.H = new HeightField(S.H, S.n, S.res);
    E.decks = new Map(S.decks.map((D) => [D.id, D]));
    return E;
  }
  /** Does a support (columns at offsets d along u from q, head x0..x1 between y0 and y1) touch a pier that stands already? */
  clash(q, ux, uz, cols, r, x0, x1, hf, y0, y1) {
    const O = this.near(q.x, q.z, 30, true);
    if (!O.length) return false;
    for (const o of O) {
      if (o.t === T.LEG) {
        for (const d of cols)
          if (hyp(q.x + ux * d - o.x, q.z + uz * d - o.z) < o.r + Math.max(r, hf) + 0.5) return true;
        if (
          x1 > x0 &&
          o.y1 > y0 &&
          dist({ ax: q.x + ux * x0, az: q.z + uz * x0, bx: q.x + ux * x1, bz: q.z + uz * x1 }, o.x, o.z) <
            o.r + hf + 0.2
        )
          return true;
      } else if (o.y0 < y1)
        for (const d of cols) if (dist(o, q.x + ux * d, q.z + uz * d) < o.half + Math.max(r, hf) + 0.3) return true;
    }
    return false;
  }
  /** Records within r of the point q of the deck `id`. Neighbouring places share one search until a new pier stands. */
  around(id, q, r) {
    const k = id + ':' + Math.round(q.s / 24),
      c = this.memo;
    let L = c && c.k === k && c.v === this.count && c.r >= r ? c.L : null;
    if (!L) {
      L = this.near(q.x, q.z, r + 26);
      this.memo = { k, v: this.count, L, r };
    }
    const o = [];
    for (const e of L) {
      let d;
      if (e.ax !== undefined) {
        if (e.mr === undefined) {
          e.mx = (e.ax + e.bx) / 2;
          e.mz = (e.az + e.bz) / 2;
          e.mr =
            hyp(e.bx - e.ax, e.bz - e.az) / 2 +
            (e.ext !== undefined ? e.ext : e.wa !== undefined ? Math.max(e.wa, e.wb) / 2 : e.half || 0);
        }
        const X = q.x - e.mx,
          Z = q.z - e.mz,
          m = e.mr + r;
        if (X * X + Z * Z > m * m) continue;
        d =
          dist(e, q.x, q.z) -
          (e.ext !== undefined ? e.ext : e.wa !== undefined ? Math.max(e.wa, e.wb) / 2 : e.half || 0);
      } else d = hyp(q.x - e.x, q.z - e.z) - (e.R !== undefined ? e.R : e.w !== undefined ? hyp(e.w, e.d) : e.r || 0);
      if (d < r) {
        e.far = d;
        o.push(e);
      }
    }
    return o;
  }
  zone(x, z) {
    return this.zones ? this.zones.at(x, z) : 0;
  }
  /** Water at a place: { level, sea } or null. */
  water(x, z, O = this.near(x, z, 4)) {
    for (const o of O)
      if (o.t === T.RIVER) {
        const d = dist(o, x, z);
        if (d < (o.wa + (o.wb - o.wa) * o.k) / 2 + 0.6)
          return { level: o.ay + (o.by - o.ay) * o.k, dx: o.bx - o.ax, dz: o.bz - o.az };
      }
    const i = Math.round((z + 24000) / 10) * HM.n + Math.round((x + 24000) / 10),
      v = this.mask ? this.mask[i] : 0;
    if ((v === 1 || v === 3) && this.H.at(x, z) < (v === 1 ? 0 : (this.level?.[i] ?? 0)))
      return { level: v === 1 ? 0 : Number.isFinite(this.level?.[i]) ? this.level[i] : 0, dx: 0, dz: 0 };
    return null;
  }
  /** Ground a column stands on: { y, road: on a sidewalk or median }. */
  ground(x, z, O = this.near(x, z, 4), yMax = 1e9) {
    let y = this.H.at(x, z),
      road = false;
    for (const o of O)
      if (o.t === T.ROAD) {
        const d = dist(o, x, z),
          v = o.ay + (o.by - o.ay) * o.k;
        if (d < o.ext && v < yMax) {
          const left = (x - o.ax) * (o.bz - o.az) - (z - o.az) * (o.bx - o.ax) > 0;
          if (d < o.half + (left ? o.swL : o.swR)) {
            y = v + 0.15;
            road = true;
          }
        }
      }
    if (road) return { y, road };
    for (const i of this.gc.get(cl(z) * N + cl(x)) || []) {
      let G = this.tin.get(i);
      if (!G) {
        const it = this.grounds[i];
        this.tin.set(i, (G = openGround(it.o ? { ...it, p: it.o } : it)));
      }
      const v = groundAt(G, x, z);
      if (Number.isFinite(v)) return { y: Math.max(y, v), road: false };
    }
    return { y, road: false };
  }
  /**
   * Price of a column of radius r at (x, z) that ends at height y (0 = perfect place, Infinity = forbidden). own: edges and lines it carries.
   * tall: how far the column reaches above the ground, for the width of sidewalks that has to stay free.
   */
  foot(O, x, z, r, y, own) {
    let c = 0,
      wet = false;
    for (const o of O) {
      if (o.mr !== undefined) {
        const X = x - o.mx,
          Z = z - o.mz,
          m = o.mr + r + 3;
        if (X * X + Z * Z > m * m && o.t !== T.FAIR) continue;
      }
      switch (o.t) {
        case T.ROAD: {
          const d = dist(o, x, z),
            v = o.ay + (o.by - o.ay) * o.k;
          if (v > y - 1 || d > o.ext + r + 1) break;
          if (o.med >= 2 && d + r + 0.35 <= o.med / 2) {
            c += o.und ? 0 : 0.25;
            break;
          }
          if (d < o.half + KERB + r) return Infinity;
          const sw = (x - o.ax) * (o.bz - o.az) - (z - o.az) * (o.bx - o.ax) > 0 ? o.swL : o.swR;
          if (sw > 0 && d - r < o.half + sw + 0.15) {
            const free = o.half + sw - d - r;
            if (free < 1.1) return Infinity;
            c += free < PASS ? 0.95 : 0.35;
          }
          break;
        }
        case T.CUT: {
          const d = dist(o, x, z);
          if (d < o.ext + r + 1.4) return Infinity;
          break;
        }
        case T.TUBE: {
          const d = dist(o, x, z);
          if (d > o.ext + r + 1.4) break;
          const top = o.ay + (o.by - o.ay) * o.k + (o.metro ? 5 : 7.5);
          if (top > this.H.at(x, z) - 7) return Infinity;
          break;
        }
        case T.DECK: {
          if (own.has(o.rail ? o.line : o.id)) break;
          const d = dist(o, x, z),
            v = o.ay + (o.by - o.ay) * o.k;
          if (v < y + (o.rail ? 0.5 : 0.9) && d < o.ext + r + 0.7 + o.br) return Infinity;
          break;
        }
        case T.TRACK: {
          const d = dist(o, x, z),
            v = o.ay + (o.by - o.ay) * o.k;
          if (own.has(o.line) || v > y) break;
          if (d < Math.max(o.half + TRACK, o.ext) + r + 0.1) return Infinity;
          if (d < o.half + TRACK + r + 0.6) c += 0.2;
          break;
        }
        case T.POLY: {
          if (o.y > y - 1 || hyp(x - o.x, z - o.z) > o.R + r + 4) break;
          const d = polyDist(o.P, x, z);
          if (d < KERB + r) return Infinity;
          if (d < 4 + r) c += 0.25;
          break;
        }
        case T.LOT: {
          const d = boxDist(o, x, z);
          if (d < r + 0.4) return Infinity;
          if (d < r + LOT) c += 2.5;
          break;
        }
        case T.DISC:
          if (hyp(x - o.x, z - o.z) < o.r + r) return Infinity;
          break;
        case T.BOX: {
          if (o.line !== undefined && own.has(o.line)) break;
          const d = boxDist(o, x, z);
          if (d < r + o.m) {
            if (o.pad) {
              c += 6;
              break;
            }
            return Infinity;
          }
          break;
        }
        case T.RIVER: {
          const d = dist(o, x, z),
            w = o.wa + (o.wb - o.wa) * o.k;
          if (d > w / 2 + r + 2) break;
          if (d < channelHalf(w, o.kind) + r) {
            if (w < 70 || d + r > w * 0.2 - 6) return Infinity;
            wet = true;
            c += 2;
            break;
          } // the middle between the two lanes of a wide river is the last resort
          if (d < w / 2 + 0.6) {
            wet = true;
            if (w / 2 - d < r + 1) c += 0.5;
          } else c += 0.4;
          break;
        }
        case T.FAIR: {
          const d = dist(o, x, z);
          if (d < 34 + r) return Infinity;
          if (d < o.half) c += 0.3;
          break;
        }
        case T.LEG:
          if (hyp(x - o.x, z - o.z) < o.r + r + 0.5) return Infinity;
          break;
        case T.BEAM: {
          const d = dist(o, x, z);
          if (d < o.half + r + 0.3 && o.y0 < y) return Infinity;
          break;
        }
      }
    }
    return c + (wet ? 0.8 : 0);
  }
  /** Lowest height the underside of a beam may have above (x, z): over carriageways, tracks and foreign decks. */
  headroom(O, x, z, y, own) {
    let m = -1e9;
    for (const o of O) {
      if (o.t === T.POLY) {
        if (o.y < y - 1.5 && hyp(x - o.x, z - o.z) < o.R + 0.3 && polyDist(o.P, x, z) < 0.3)
          m = Math.max(m, o.y + HEAD.road);
        continue;
      }
      if (o.t !== T.ROAD && o.t !== T.CUT && o.t !== T.TRACK && o.t !== T.DECK) continue;
      if (own.has(o.rail ? o.line : o.id)) continue;
      const d = dist(o, x, z),
        v = o.ay + (o.by - o.ay) * o.k;
      if (v > y - 1.5) continue;
      if (o.rail ? d < o.half + 1.9 : d < (o.t === T.DECK ? o.ext + 0.5 : o.half + 0.2))
        m = Math.max(m, v + (o.rail ? HEAD.rail : HEAD.road));
    }
    return m;
  }
  /** Does a beam between two points at the heights y0..y1 run into a column or another deck? */
  beamHits(O, ax, az, bx, bz, half, y0, y1, own) {
    const n = Math.max(1, Math.ceil(hyp(bx - ax, bz - az) / 1.5));
    for (const o of O) {
      if (o.t === T.LEG) {
        if (o.y1 > y0 && dist({ ax, az, bx, bz }, o.x, o.z) < o.r + half + 0.2) return true;
        continue;
      }
      if (o.t === T.LOT) {
        for (let i = 0; i <= n; i++)
          if (boxDist(o, ax + ((bx - ax) * i) / n, az + ((bz - az) * i) / n) < 0.3) return true;
        continue;
      }
      if (o.t !== T.DECK || own.has(o.rail ? o.line : o.id)) continue;
      for (let i = 0; i <= n; i++) {
        const d = dist(o, ax + ((bx - ax) * i) / n, az + ((bz - az) * i) / n),
          v = o.ay + (o.by - o.ay) * o.k;
        if (d < o.ext + 0.6 && v + 1.1 > y0 && v - (o.rail ? 1.9 : 2.5) < y1) return true;
      }
    }
    return false;
  }
  /** How far a column has to reach below its foot at height y to end in the terrain as well: 0 or metres (block grounds and sidewalks can lie above it). */
  drop(x, z, r, y) {
    let h = this.H.at(x, z);
    for (const [a, b] of [
      [r, 0],
      [-r, 0],
      [0, r],
      [0, -r],
    ])
      h = Math.min(h, this.H.at(x + a, z + b));
    return y - h > 0.7 ? Math.round((y - h) * 100 + 30) / 100 : 0;
  }
  leg(x, z, r, y1) {
    this.count++;
    this.put({ t: T.LEG, x, z, r, y1 }, x - r - 4, z - r - 4, x + r + 4, z + r + 4, this.dyn);
  }
  beam(ax, az, bx, bz, half, y0) {
    this.count++;
    this.put(
      { t: T.BEAM, ax, az, bx, bz, half, y0, k: 0 },
      Math.min(ax, bx) - 4,
      Math.min(az, bz) - 4,
      Math.max(ax, bx) + 4,
      Math.max(az, bz) + 4,
      this.dyn,
    );
  }
  /** Decks of roads met by the line through (x, z) along the unit vector (ux, uz): [{ e, f, s, d, a, b, y, cos }] sorted by offset. hx, hz: heading to compare with. */
  across(O, x, z, ux, uz, reach) {
    const o = [],
      seen = new Set();
    for (const r of O) {
      if (r.t !== T.DECK || r.rail || r.id === undefined) continue;
      const D = this.decks.get(r.id);
      if (!D) continue;
      const ha = (r.ax - x) * -uz + (r.az - z) * ux,
        hb = (r.bx - x) * -uz + (r.bz - z) * ux;
      if (ha * hb > 0 || ha === hb) continue;
      const k = ha / (ha - hb),
        px = r.ax + (r.bx - r.ax) * k,
        pz = r.az + (r.bz - r.az) * k,
        d = (px - x) * ux + (pz - z) * uz;
      if (Math.abs(d) > reach || seen.has(r.id)) continue;
      seen.add(r.id);
      const l = hyp(r.bx - r.ax, r.bz - r.az) || 1,
        hx = (r.bx - r.ax) / l,
        hz = (r.bz - r.az) / l,
        cos = -hx * uz + hz * ux,
        w = 1 / Math.max(0.3, Math.abs(cos)),
        fw = cos > 0;
      let s = 0;
      for (let i = 1; i < D.f.p.length; i++)
        if (D.f.p[i - 1][0] === r.ax && D.f.p[i - 1][2] === r.az) {
          s = D.f.s[i - 1] + l * k;
          break;
        }
      o.push({
        e: D.e,
        D,
        s,
        d,
        a: d - (fw ? D.hR : D.hL) * w,
        b: d + (fw ? D.hL : D.hR) * w,
        y: r.ay + (r.by - r.ay) * k,
        hx,
        hz,
        w,
        fw,
      });
    }
    return o.sort((p, q) => p.d - q.d || p.e.id - q.e.id);
  }
}
export function bounds(p) {
  let a = 1e9,
    b = 1e9,
    c = -1e9,
    d = -1e9;
  for (const q of p) {
    a = Math.min(a, q[0]);
    b = Math.min(b, q[2]);
    c = Math.max(c, q[0]);
    d = Math.max(d, q[2]);
  }
  return [a, b, c, d];
}
export const isFast = (e) => e.cls === R.EXPRESSWAY || e.cls === R.RAMP;
