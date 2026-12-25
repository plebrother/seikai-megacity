// Tools of the layer `streetscape`: placing props along a street with all checks, merged trees, sweeps with four sides, the record of what was placed (for the test).
import { M } from '../../core/matids.js';
import { inPoly } from '../../core/geo.js';
import { hashN, hash01 } from '../../core/rng.js';
import { buildProp } from '../engine/props.js';
import { props as TREES } from '../props/trees.js';
import { props as OWN } from '../props/streetscape.js';
import { props as STREET } from '../props/street.js';
import { props as PARK } from '../props/park.js';
import { props as TRAINS } from '../props/trains.js';
import { band, face, capAt, pos, at } from './roads.kit.js';
import { footClear } from './footbridges-geom.js';
import { recordOf } from './streetscape-geom.js';

const DEFS = { ...STREET, ...PARK, ...TRAINS, ...TREES, ...OWN },
  { min, max, abs, hypot, PI } = Math;
/** The test sets probe.on = [] and finds every gate, roof and thing of a cell in it. */
export const probe = { on: null };
const T = new Map(),
  template = (id, lod) => {
    const k = id + lod;
    let r = T.get(k);
    if (r === undefined) {
      r = DEFS[id] ? buildProp(DEFS[id], id, lod) : null;
      if (r)
        r = {
          nv: r.pos.length / 3,
          ni: r.idx.length,
          pos: r.pos,
          nor: r.nor,
          col: r.col,
          uv: r.uv,
          mat4: r.mat,
          idx: r.idx,
          box: r.box,
        };
      T.set(k, r);
    }
    return r;
  };
export const sizeOf = (id) => template(id, 0)?.box;
/** Template with a tint worked into its colours, leaves as on the instances (leafTint of src/systems/foliage.js). */
function tinted(id, lod, k) {
  const q = `${id}${lod}#${k}`;
  let r = T.get(q);
  if (r !== undefined) return r;
  const o = template(id, lod);
  if (!o) {
    T.set(q, null);
    return null;
  }
  const t = DEFS[id].tint?.[k] ?? 0xffffff,
    a = (t >> 16) / 255,
    b = ((t >> 8) & 255) / 255,
    c = (t & 255) / 255,
    pink = a > b * 1.04,
    col = new Uint8Array(o.col.length);
  for (let i = 0; i < o.nv; i++) {
    const j = i * 4;
    let x = o.col[j],
      y = o.col[j + 1],
      z = o.col[j + 2];
    if (pink && y > x && o.mat4[j] === M.LEAVES) {
      const d = y - x,
        f = 1 + (d / 255) * 1.7;
      x = min(255, (x + d) * f);
      y = min(255, y * f);
      z = min(255, (z + d * 0.4) * f);
    }
    col[j] = x * a;
    col[j + 1] = y * b;
    col[j + 2] = z * c;
    col[j + 3] = o.col[j + 3];
  }
  r = { ...o, col };
  T.set(q, r);
  return r;
}
export const GIVEN = {
  zelkova: 'tree_zelkova',
  ginkgo: 'tree_ginkgo',
  sakura: 'tree_sakura_st',
  camphor: 'tree_camphor',
  palm: 'tree_palm',
  pine: 'tree_pine',
  none: '',
};
const CROWN = {};
const crownOf = (id) =>
  (CROWN[id] ||= (() => {
    const b = template(id, 0).box;
    return { r: max(-b[0], b[3], -b[2], b[5]), top: b[4] };
  })());

/** Downward facing strip. */
export function under(mb, S, dL, dR, dy) {
  for (let i = 1; i < S.length; i++) {
    const p = S[i - 1],
      q = S[i];
    mb.quad(pos(p, dL, dy), pos(q, dL, dy), pos(q, dR, dy), pos(p, dR, dy));
  }
}
/** Bar with a rectangular section along S between offsets dL > dR and heights y0 < y1 above the road. */
export function bar(mb, S, dL, dR, y0, y1, { bottom = true, caps = true } = {}) {
  band(mb, S, dL, dR, y1);
  face(mb, S, dL, y0, y1, 1);
  face(mb, S, dR, y0, y1, -1);
  if (bottom) under(mb, S, dL, dR, y0);
  if (caps) {
    capAt(mb, S[0], dL, dR, y0, y1, -1);
    capAt(mb, S[S.length - 1], dL, dR, y0, y1, 1);
  }
}
/** Beam from a to b with square section, seen from outside. */
export { beam } from '../props/street.kit.js';
/** Thin inlay (disc or lens) on a street: half length r along it, half width w across, centred at (s, d), dy above the surface. */
export function lens(mb, S, s, d, r, w, dy, n = 8) {
  const A = [];
  for (let i = 0; i <= n; i++) A.push(at(S.F, s - r + (2 * r * i) / n));
  const f = (q) => w * Math.sqrt(max(0, 1 - ((q.s - s) / r) ** 2));
  band(
    mb,
    A,
    (q) => d + f(q),
    (q) => d - f(q),
    dy,
  );
}

export class Kit {
  constructor(t, lod, out) {
    this.t = t;
    this.lod = lod;
    this.out = out;
    this.mb = out.mesh('city');
    this.lamps = [];
    this.roads = [...(t.meta.edges || []), ...(t.meta.nb?.edges || [])].filter(
      (e) => e?.p?.length > 1 && (e.st === 'G' || e.st === undefined) && !e.lvl,
    );
    this.nodes = (t.meta.nodes || []).filter((n) => n.poly?.length > 2);
  }
  /** Limits the obstacles to those near a street. */
  focus(S) {
    this.S = S;
    let x0 = 1e9,
      z0 = 1e9,
      x1 = -1e9,
      z1 = -1e9;
    for (const q of S.F.S) {
      x0 = min(x0, q.x);
      x1 = max(x1, q.x);
      z0 = min(z0, q.z);
      z1 = max(z1, q.z);
    }
    const m = S.h + 9;
    x0 -= m;
    z0 -= m;
    x1 += m;
    z1 += m;
    const near = (P) => {
      let a = 1e9,
        b = 1e9,
        c = -1e9,
        d = -1e9;
      for (const p of P) {
        const z = p.length > 2 ? p[2] : p[1];
        a = min(a, p[0]);
        c = max(c, p[0]);
        b = min(b, z);
        d = max(d, z);
      }
      return a < x1 && c > x0 && b < z1 && d > z0;
    };
    this.er = this.roads.filter((e) => e.id !== S.e.id && near(e.p));
    this.np = this.nodes.filter((n) => near(n.poly));
    this.lots = S.lots.filter((b) => {
      const r = (b[3] + b[4]) / 2;
      return b[0] + r > x0 && b[0] - r < x1 && b[1] + r > z0 && b[1] - r < z1;
    });
  }
  /** Is a place with radius r inside another street, a junction or a clearance? */
  blocked(x, z, y, top, r, road = true) {
    if (footClear(this.t.meta, x, z, y + top, r)) return true;
    if (!road) return false;
    for (const e of this.er) {
      const h = e.w / 2 + r,
        p = e.p;
      for (let i = 1; i < p.length; i++) {
        const a = p[i - 1],
          b = p[i],
          dx = b[0] - a[0],
          dz = b[2] - a[2],
          u = max(0, min(1, ((x - a[0]) * dx + (z - a[2]) * dz) / (dx * dx + dz * dz || 1)));
        if (hypot(x - a[0] - dx * u, z - a[2] - dz * u) < h) {
          const n = e.ta > 0 || e.tb > 0;
          void n;
          return true;
        }
      }
    }
    for (const n of this.np) if (inPoly(n.poly, x, z)) return true;
    return false;
  }
  /** Distance to the nearest house. */
  room(x, z, lots = this.lots) {
    let d = 12;
    for (const b of lots) {
      const s = Math.sin(b[2]),
        c = Math.cos(b[2]),
        dx = x - b[0],
        dz = z - b[1],
        u = abs(dx * c - dz * s) - b[3] / 2,
        v = abs(dx * s + dz * c) - b[4] / 2;
      d = min(d, u > 0 && v > 0 ? hypot(u, v) : max(u, v));
    }
    return d;
  }
  emit(id, x, y, z, yaw = 0, scale = 1, seed = 0, bucket = 'city') {
    const { lod } = this;
    if (lod === 0) {
      this.out.inst(id, x, y, z, yaw, scale, seed);
      return;
    }
    const n = DEFS[id]?.tint?.length,
      o = tinted(id, lod, n ? seed % n : 0);
    if (!o) return;
    const mb = bucket === 'city' ? this.mb : this.out.mesh(bucket);
    mb.push().translate(x, y, z).rotateY(yaw);
    if (scale !== 1) mb.scale(scale);
    mb.append(o).pop();
  }
  /** A prop beside the way. s: middle along the street, side, inset: distance of its middle from the edge of the street. o: len (half length), top (height it needs), yaw ('in' towards the middle, 'out', 'along' or a number added to 'in'), solid [w, d, h], door false = may stand before a door, free: extra radius. */
  put(id, s, side, inset, o = {}) {
    const { S } = this,
      len = o.len ?? 0.4,
      top = o.top ?? 2.5;
    if (!S.free(side, s - len, s + len, { top, door: o.door ?? true, pad: o.pad ?? 0.12 })) return false;
    const d = side * (S.h - inset),
      [x, y, z] = S.P(s, d),
      n = S.in(s, side),
      a = Math.atan2(n[0], n[1]),
      yaw = o.yaw === 'out' ? a + PI : o.yaw === 'along' ? a + PI / 2 : a + (typeof o.yaw === 'number' ? o.yaw : 0);
    if (this.blocked(x, z, y, top, min(len, o.r ?? 0.6))) return false;
    S.take(side, s - len, s + len);
    this.emit(id, x, y + (o.dy || 0), z, yaw, o.scale || 1, o.seed || 0);
    if (o.solid && !this.lod)
      this.out.block({ x, z, yaw, w: o.solid[0], d: o.solid[1], y0: y - 0.3, y1: y + o.solid[2] });
    if (probe.on)
      probe.on.push({
        k: 'thing',
        id,
        e: S.e.id,
        s,
        d,
        x,
        y,
        z,
        yaw,
        reach: o.reach ?? 0.4,
        side,
        len,
        scale: o.scale || 1,
      });
    return [x, y, z, yaw];
  }
  /** Something that hangs with its hook at height y over the street. */
  hang(id, s, d, y, yaw = 0, seed = 0) {
    const p = this.S.P(s, d, y);
    if (this.S.clear(s - 0.3, s + 0.3) < y + 0.2) return null;
    this.emit(id, ...p, yaw, 1, seed);
    if (probe.on)
      probe.on.push({
        k: 'hang',
        id,
        e: this.S.e.id,
        s,
        d,
        x: p[0],
        y: p[1],
        z: p[2],
        low: y + (sizeOf(id)?.[1] ?? 0),
      });
    return p;
  }
  /** A tree at (s, d) if there is room for a crown; every lod decides the same. want: prop id, dy: height of its foot. */
  tree(want, s, d, { dy = 0, seed = 0, least = 0.55, scale = 1, top0 = 99 } = {}) {
    const [x, y, z] = this.S.P(s, d, dy);
    return this.treeAt(want, x, y, z, { seed, least, scale, sky: min(top0, this.S.clear(s - 3, s + 3)) });
  }
  treeAt(want, x, y, z, { seed = 0, least = 0.55, scale = 1, sky = 99, lots = this.lots } = {}) {
    if (!want) return false;
    const R = this.room(x, z, lots) + 0.25;
    for (const id of [want, 'tree_round_s']) {
      const c = crownOf(id),
        s = min(scale * (0.92 + (seed % 7) * 0.025), R / c.r, (sky - 0.5) / c.top);
      if (s < (id === 'tree_round_s' ? 0.62 : least)) continue;
      if (this.blocked(x, z, y, c.top * s, 0.5, false) || this.blocked(x, z, y, c.top * s, c.r * s * 0.8, false))
        return false;
      this.emit(id, x, y, z, (seed * 0.7) % 6.28, s, seed, this.lod ? 'foliage' : 'city');
      if (probe.on) probe.on.push({ k: 'tree', id, x, y, z, r: c.r * s });
      return true;
    }
    return false;
  }
  /** Light source for halos and light pools; strings of small lights count as one every 12 m, otherwise their pools add up to white. */
  lamp(x, y, z) {
    if (this.lod) return;
    const L = this.lamps;
    for (let i = 0; i < L.length; i += 3) if (abs(L[i] - x) < 12 && hypot(L[i] - x, L[i + 2] - z) < 12) return;
    L.push(x, y, z);
  }
  done() {
    if (this.lamps.length) this.out.extra('lamps', { d: this.lamps });
  }
}
export const rnd = (S, i, tag = 1) => hash01(hashN(S.e.id, i | 0), tag);
export const pick = (a, r) => a[min(a.length - 1, Math.floor(r * a.length))];
export { recordOf };
