// Vegetation of a tile: street trees and planted medians, cherry rows on river banks, forests, groves, hedgerows, windbreaks, garden and field trees.
// Parks and gardens of landmarks belong to other layers. Positions come from hashes of world coordinates, so all levels of detail agree.
// Trees are prop instances on lod 0. On lod 1 and 2 street and garden trees are merged into the 'foliage' mesh (one draw call per cell); forest trees are
// instances up to lod 1 and join that mesh on lod 2, where a mountain view shows more than a hundred tiles.
import { ZONES as Z, ROADS as R, LAYER, NODE_CTRL } from '../../core/constants.js';
import { M } from '../../core/matids.js';
import { Noise, smooth } from '../../core/noise.js';
import { hashN, hash01, hashStr } from '../../core/rng.js';
import { edgeRibbon } from '../../core/ribbon.js';
import { pointOn } from '../../core/lanes.js';
import { mixHex } from '../../core/plantkit.js';
import { openGround, groundAt } from '../../core/ground.js';
import { Paint, CANOPY, ROCK_KEY } from './terrain.paint.js';
import { DISTRICTS, LANDMARKS } from '../../plan/masterplan.js';
import { buildProp } from '../engine/props.js';
import { props as TREES, FOREST, CEDAR } from '../props/trees.js';
import { props as PLANTS } from '../props/plants.js';
import { skyFit } from './skywalks-clear.js';
import { inPoly } from '../../core/geo.js';
import { streetClear } from './streetscape-geom.js';
import { inPier } from './structures-viaduct-piers.js';
let footClear = () => false;
try {
  footClear = (await import('./footbridges-geom.js')).footClear || footClear;
} catch {
  /* no footbridges */
}
let entrances = null;
try {
  entrances = (await import('./extras.js')).stationEntrances;
} catch {
  /* no metro layer: nothing to keep clear */
}
const DEFS = { ...TREES, ...PLANTS },
  N = new Noise(771),
  P = Math.PI * 2,
  TEMPLES = LANDMARKS.filter((l) => ['unkenji', 'jingu_shrine', 'mountain_temple'].includes(l.id));

// ---------------------------------------------------------------------------------------- forest stands
/** Stand (patch of one kind of wood, 100 to 250 m) at a place: { kind: mixed | cedar | bamboo, id }. y = ground height. Also used by the far forest. */
export function standAt(x, z, y = 100) {
  const wx = x + 40 * N.s2(x / 170, z / 170),
    wz = z + 40 * N.s2(x / 170 + 31, z / 170 - 17),
    c = N.cell(wx / 210, wz / 210),
    r = ((c.id >>> 8) & 1023) / 1024;
  let kind = r < (y > 380 ? 0.42 : 0.27) ? 'cedar' : 'mixed';
  if (y < 260) {
    let near = 0;
    for (const l of TEMPLES) near = Math.max(near, 1 - Math.hypot(x - l.x, z - l.z) / 520);
    if (r > (near > 0 ? 0.6 : 0.955)) kind = 'bamboo';
  }
  return { kind, id: c.id };
}
/** Tint slot of a tree in a stand, r = random number 0..1 of the tree. */
export function standSeed(s, r) {
  if (s.kind === 'cedar') return Math.floor(r * 4);
  if (s.kind === 'bamboo') return Math.floor(r * 4);
  if (r < ((s.id >>> 20) % 5 === 0 ? 0.17 : 0.025)) return r < 0.012 || r > 0.1 ? 9 : 10;
  const a = (s.id >>> 3) % 9,
    k = Math.floor(r * 977) % 5;
  return k < 3 ? a : [11, (a + 3) % 9][k - 3];
}
/** Average vertex colour times tint, for patches seen from far away. */
export const forestTint = (s, r) =>
  s.kind === 'cedar'
    ? mixHex(CEDAR[standSeed(s, r)], 0x4a9068, 0.2)
    : s.kind === 'bamboo'
      ? 0xa5cf78
      : FOREST[standSeed(s, r)];

// ---------------------------------------------------------------------------------------- obstacles
/** Everything plants have to keep away from. Neighbour tiles are known when the tile carries meta.nb = { edges, rail, banks } (stage 90, lots in nbLots as x, z, yaw, w, d),
 *  lots of the other quadrants unless the view has t.lots (same format). */
/** Nodes where a street goes into a tunnel: no tree stands before the mouth. */
const MOUTHS = new WeakMap(),
  mouths = (t) => {
    let s = MOUTHS.get(t.meta);
    if (!s) {
      s = new Set();
      for (const e of t.meta.edges || []) if (e.st === 'T') s.add(e.a).add(e.b);
      MOUTHS.set(t.meta, s);
    }
    return s;
  };
class Field {
  constructor(t) {
    this.t = t;
    this.m = new Map();
    this.near = t.meta.nb
      ? {
          ...t.meta.nb,
          lots: Array.from({ length: ((t.A?.nb_f32?.length || t.nbLots?.length || 0) / 5) | 0 }, (_, i) =>
            Array.from((t.A?.nb_f32 || t.nbLots).subarray(i * 5, i * 5 + 5)),
          ),
        }
      : t.meta.near && !Array.isArray(t.meta.near)
        ? t.meta.near
        : null;
    const X = this.near || {},
      h = t.h,
      seg = (a, b, r, o) => this.add({ ax: a[0], az: a[1], bx: b[0], bz: b[1], r, ...o });
    for (const e of [...(t.meta.edges || []), ...(X.edges || [])]) {
      if (!e.p || e.p.length < 2) continue;
      const c = e.w / 2 + Math.max(e.swL || 0, e.swR || 0),
        up = e.st === 'V' || e.st === 'B',
        deck = up;
      for (let i = 1; i < e.p.length; i++) {
        const a = e.p[i - 1],
          b = e.p[i];
        if (e.st === 'T' && Math.min(h.at(a[0], a[2]) - a[1], h.at(b[0], b[2]) - b[1]) > 9) continue;
        seg([a[0], a[2]], [b[0], b[2]], c, { e, rw: e.w / 2, up, deck, ya: a[1], yb: b[1] });
      }
    }
    for (const q of t.meta.nodes || []) {
      if (q.poly?.length) {
        let r = 0;
        for (const p of q.poly) r = Math.max(r, Math.hypot(p[0] - q.x, p[1] - q.z));
        seg([q.x, q.z], [q.x, q.z], Math.min(r, 28), { node: q.id, rw: r });
      }
      for (const a of q.arms || [])
        if (!t.edgeById?.has(a.e) && a.st !== 'T') {
          const c = a.w / 2 + Math.max(a.swL || 0, a.swR || 0);
          seg([q.x, q.z], [q.x + a.dx * 90, q.z + a.dz * 90], c, { rw: a.w / 2 });
        }
    }
    for (const r of [...(t.meta.rail || []), ...(X.rail || [])])
      if (r.st !== 'T' && r.p)
        for (let i = 1; i < r.p.length; i++)
          seg([r.p[i - 1][0], r.p[i - 1][2]], [r.p[i][0], r.p[i][2]], (r.tracks || 2) * 2.1 + 1.6, {
            up: true,
            deck: r.st === 'V' || r.st === 'B',
            ya: r.p[i - 1][1],
            yb: r.p[i][1],
            rw: (r.tracks || 2) * 2.1 + 1.6,
          });
    for (const s of t.meta.stations || [])
      if (s.kind !== 'under' && Number.isFinite(s.yaw)) {
        const l = (s.len || 160) / 2,
          dx = Math.sin(s.yaw) * l,
          dz = Math.cos(s.yaw) * l,
          r = (s.width || 18) / 2 + 2;
        seg([s.x - dx, s.z - dz], [s.x + dx, s.z + dz], r, { up: true, rw: r });
      }
    for (const b of [...(t.meta.banks || []), ...(X.banks || [])])
      if (b.p)
        for (let i = 1; i < b.p.length; i++)
          seg([b.p[i - 1].x, b.p[i - 1].z], [b.p[i].x, b.p[i].z], Math.max(b.p[i].w, b.p[i - 1].w) / 2, {
            water: true,
            rw: b.p[i].w / 2,
          });
    for (const b of t.buildings || []) this.lot(b.x, b.z, b.yaw, b.w, b.d);
    for (const b of [...(X.lots || []), ...(t.lots || [])]) this.lot(...b);
    for (const c of t.meta.clearings || [])
      for (let i = 0; i < c.p.length; i++) seg(c.p[Math.max(0, i - 1)], c.p[i], c.r, { rw: c.r }); // trails, quarries, cemeteries, pylons
    // walls, quays, dike paths, stairs and pitches of the waterfront
    for (const r of t.meta.wfront || []) {
      if (!r.p || 'LNKBO'.includes(r.t)) continue;
      const n = r.t === 'D' ? 6 : 8;
      let a = null,
        w = 0;
      for (let i = 0; i + n <= r.p.length; i += n) {
        const k = r.p[i + 2] / 1000,
          B = n === 6 ? 0 : Math.max(r.p[i + 6], r.e?.[(i / 8) * 3] ?? 0) / 200,
          b = [r.x + r.p[i] / 100 + Math.cos(k) * B, r.z + r.p[i + 1] / 100 + Math.sin(k) * B],
          v = n === 6 ? 2.6 : B;
        if (a) seg(a, b, Math.max(v, w), { rw: Math.max(v, w) });
        a = b;
        w = v;
      }
    }
    for (const q of t.meta.wfkeep || []) this.lot(q.x, q.z, q.a || 0, q.w, q.d);
    for (const l of LANDMARKS)
      if (l.w && Math.abs(l.x - t.ox - 250) < 1300 && Math.abs(l.z - t.oz - 250) < 1300 && l.id !== 'rainbow_bridge') {
        const m = l.id === 'observatory' ? 50 : 8;
        this.lot(l.x, l.z, l.yaw, l.w + m, l.d + m);
      } // open sky around the domes
  }
  put(o, x0, z0, x1, z1) {
    for (let j = Math.floor(z0 / 32); j <= Math.floor(z1 / 32); j++)
      for (let i = Math.floor(x0 / 32); i <= Math.floor(x1 / 32); i++) {
        const k = i * 100003 + j;
        let a = this.m.get(k);
        if (!a) this.m.set(k, (a = []));
        a.push(o);
      }
  }
  add(s) {
    const r = s.r + 14;
    s.dx = s.bx - s.ax;
    s.dz = s.bz - s.az;
    s.l2 = s.dx * s.dx + s.dz * s.dz || 1;
    this.put(s, Math.min(s.ax, s.bx) - r, Math.min(s.az, s.bz) - r, Math.max(s.ax, s.bx) + r, Math.max(s.az, s.bz) + r);
  }
  lot(x, z, yaw, w, d) {
    const c = Math.cos(yaw),
      s = Math.sin(yaw),
      r = Math.hypot(w, d) / 2 + 14;
    this.put({ lot: true, x, z, c, s, w: w / 2, d: d / 2 }, x - r, z - r, x + r, z + r);
  }
  /** Is the place in a large park, which src/layers/parks.js plants itself? */
  park(x, z) {
    return (this.pk ||= (this.t.meta.park_plan || []).filter((q) => q.kind !== 'water' && q.kind !== 'shut')).some(
      (q) => inPoly(q.poly, x, z),
    );
  }
  /** Free distance to the nearest obstacle (up to 14 m). skip(o) leaves obstacles out, core = measure to the carriageway instead of the whole corridor. */
  gap(x, z, skip, core) {
    if (!skip && this.park(x, z)) return 0;
    let g = 14;
    const a = this.m.get(Math.floor(x / 32) * 100003 + Math.floor(z / 32));
    if (!a) return g;
    for (const o of a) {
      if (skip && skip(o)) continue;
      let d;
      if (o.lot) {
        const u = Math.abs((x - o.x) * o.c - (z - o.z) * o.s) - o.w,
          v = Math.abs((x - o.x) * o.s + (z - o.z) * o.c) - o.d;
        d = u > 0 && v > 0 ? Math.hypot(u, v) : Math.max(u, v);
      } else {
        const k = Math.max(0, Math.min(1, ((x - o.ax) * o.dx + (z - o.az) * o.dz) / o.l2));
        d = Math.hypot(x - o.ax - o.dx * k, z - o.az - o.dz * k) - (core && !o.up ? o.rw : o.r);
      }
      if (d < g) g = d;
    }
    return g;
  }
  /** Largest scale up to s at which a tree of height h and crown radius r (scale 1) on height y stays out of the bridges above and beside it, 0 = no room. */
  fit(x, z, y, h, r, s) {
    for (const o of this.m.get(Math.floor(x / 32) * 100003 + Math.floor(z / 32)) || []) {
      if (!o.deck) continue;
      const k = Math.max(0, Math.min(1, ((x - o.ax) * o.dx + (z - o.az) * o.dz) / o.l2)),
        d = Math.hypot(x - o.ax - o.dx * k, z - o.az - o.dz * k) - o.rw - 0.5,
        Y = o.ya + (o.yb - o.ya) * k;
      if (d >= r * s || Y + 1.5 < y || y + h * s < Y - 2.4) continue;
      s = Math.max(d / r, (Y - 2.4 - y) / h);
      if (s < 0.42) return 0;
    }
    return skyFit(this.t.meta, x, z, y, h, r / 0.85, s); // elevated walkways
  }
  /** Ground of the block at a place (src/layers/blocks.js draws it above the terrain), null outside of blocks. */
  block(x, z) {
    if (!this.g)
      this.g = (this.t.meta.ground || [])
        .filter((it) => it?.p?.length > 8)
        .map((it) => {
          let a = 1e9,
            b = 1e9,
            c = -1e9,
            d = -1e9;
          for (let i = 0; i < it.p.length; i += 3) {
            a = Math.min(a, it.p[i]);
            c = Math.max(c, it.p[i]);
            b = Math.min(b, it.p[i + 1]);
            d = Math.max(d, it.p[i + 1]);
          }
          return { it, x0: it.x + a / 100, z0: it.z + b / 100, x1: it.x + c / 100, z1: it.z + d / 100, G: null };
        });
    for (const q of this.g)
      if (x >= q.x0 && x <= q.x1 && z >= q.z0 && z <= q.z1) {
        const y = groundAt((q.G ||= openGround(q.it)), x, z);
        if (Number.isFinite(y)) return { k: q.it.k, y };
      }
    return null;
  }
  /** Does the terrain show bare rock here (same rule as src/layers/terrain.js)? s = slope. */
  rock(x, z, y, s) {
    if (s < 0.55) return false;
    const t = this.t,
      h = t.h,
      p = (this.p ||= new Paint(t.zone).bounds(t.x0, t.z0, t.x1, t.z1));
    return (
      p.at(x, z, y, (h.at(x + 10, z) - h.at(x - 10, z)) / 20, (h.at(x, z + 10) - h.at(x, z - 10)) / 20, CANOPY).key ===
      ROCK_KEY
    );
  }
  /** Is there soil (and not a yard or paving)? */
  soil(x, z) {
    const b = this.block(x, z);
    return !b || (b.k >= 3 && b.k <= 5);
  }
  /** Height of the visible ground. */
  y(x, z) {
    return this.block(x, z)?.y ?? this.t.h.at(x, z);
  }
  /** Lots of other quadrants and tiles are unknown (see above): is the place at least pad away from the cell border, so that none of them can reach it? Same answer on every lod. */
  known(x, z, pad) {
    const t = this.t,
      u = x - t.ox,
      v = z - t.oz,
      q = Math.min(u, v, 500 - u, 500 - v),
      m = Math.min(Math.abs(u - 250), Math.abs(v - 250));
    return (this.near || q >= pad) && (t.lots || m >= pad);
  }
  /** Dry land within r metres (sea, lakes and ponds have no outline in the tile, only the 20 m zone raster and the terrain height). */
  dry(x, z, r = 5) {
    const t = this.t;
    return (
      t.h.at(x, z) > 0.9 &&
      t.zone(x, z) !== Z.WATER &&
      t.zone(x + r, z) !== Z.WATER &&
      t.zone(x - r, z) !== Z.WATER &&
      t.zone(x, z + r) !== Z.WATER &&
      t.zone(x, z - r) !== Z.WATER
    );
  }
}

// ---------------------------------------------------------------------------------------- output
const tpl = new Map();
function template(id, lod) {
  const k = id + lod;
  let m = tpl.get(k);
  if (m === undefined) tpl.set(k, (m = buildProp(DEFS[id], id, lod)));
  return m;
}
/** Crown radius of a tree at scale 1. */
const radius = (id) => {
  const b = template(id, 0).box;
  return Math.max(-b[0], b[3], -b[2], b[5]);
};
class Planter {
  constructor(t, lod, out, F) {
    this.t = t;
    this.lod = lod;
    this.out = out;
    this.F = F;
    this.rows = [];
    this.signs = out.i instanceof Map ? out.i.get('sign_clear') : null;
  }
  /** Traffic signs and their line of sight (markers of src/layers/signage.js) stay free of stems. */
  clear(x, z) {
    const a = this.signs;
    if (a)
      for (let i = 0; i + 5 < a.length; i += 6) {
        const u = a[i] + this.out.ox - x,
          v = a[i + 2] + this.out.oz - z;
        if (u * u + v * v < 2.25) return false;
      }
    return true;
  }
  /** A tree of a planned row: free standing trees keep their distance from it. */
  row(id, x, y, z, yaw, s, seed) {
    const ok = this.apart(x, z, 2.4) && this.put(id, x, y, z, yaw, s, seed);
    if (ok) this.rows.push([x, z, radius(id) * s]);
    return ok;
  }
  /** Is there room for a crown of radius r beside the planted rows? */
  free(x, z, r) {
    for (const q of this.rows) {
      const u = q[0] - x,
        v = q[1] - z,
        d = (q[2] + r) * 0.8;
      if (u * u + v * v < d * d) return false;
    }
    return true;
  }
  /** Is no planted row tree nearer than r? (sharp bends, streets that meet at a flat angle) */
  apart(x, z, r) {
    for (const q of this.rows) if (Math.abs(q[0] - x) < r && Math.hypot(q[0] - x, q[1] - z) < r) return false;
    return true;
  }
  /** One plant: an instance on lod 0, merged geometry above. False when there is no room for it. */
  put(id, x, y, z, yaw, s, seed) {
    if (streetClear(this.t.meta, x, z, 0.4) || inPier(this.t.meta, x, z, 0.4)) return false;
    if (id.startsWith('tree_')) {
      s = this.F.fit(x, z, y, template(id, 0).box[4], radius(id) * 0.85, s);
      if (!s || !this.clear(x, z)) return false;
    }
    if (this.lod === 0) {
      this.out.inst(id, x, y, z, yaw, s, seed);
      return true;
    }
    const T = template(id, this.lod);
    if (!T) return true;
    const mb = (this.mb ||= this.out.mesh('foliage')),
      n = T.pos.length / 3,
      c = Math.cos(yaw),
      q = Math.sin(yaw),
      tint = DEFS[id].tint?.[seed % DEFS[id].tint.length] ?? 0xffffff,
      r = (tint >> 16) / 255,
      g = ((tint >> 8) & 255) / 255,
      b = (tint & 255) / 255,
      X = x + mb.m[3],
      Y = y + mb.m[7],
      W = z + mb.m[11],
      o = mb.nv,
      sd = hashN(x * 10, z * 10) & 255,
      pink = r > g * 1.04;
    /* leafTint of src/systems/foliage.js */ mb._growV(n);
    mb._growI(T.idx.length);
    for (let i = 0; i < n; i++) {
      const i3 = i * 3,
        i4 = i * 4,
        j3 = (o + i) * 3,
        j4 = (o + i) * 4,
        px = T.pos[i3] * s,
        pz = T.pos[i3 + 2] * s,
        nx = T.nor[i4],
        nz = T.nor[i4 + 2];
      mb.pos[j3] = X + px * c + pz * q;
      mb.pos[j3 + 1] = Y + T.pos[i3 + 1] * s;
      mb.pos[j3 + 2] = W - px * q + pz * c;
      mb.nor[j4] = Math.round(nx * c + nz * q);
      mb.nor[j4 + 1] = T.nor[i4 + 1];
      mb.nor[j4 + 2] = Math.round(-nx * q + nz * c);
      mb.nor[j4 + 3] = 0;
      let cr = T.col[i4],
        cg = T.col[i4 + 1],
        cb = T.col[i4 + 2];
      if (pink && cg > cr && T.mat[i4] === M.LEAVES) {
        const d = cg - cr,
          k = 1 + (d / 255) * 1.7;
        cr = Math.min(255, (cr + d) * k);
        cg = Math.min(255, cg * k);
        cb = Math.min(255, (cb + d * 0.4) * k);
      }
      mb.col[j4] = cr * r;
      mb.col[j4 + 1] = cg * g;
      mb.col[j4 + 2] = cb * b;
      mb.col[j4 + 3] = 255;
      mb.uv[(o + i) * 2] = T.uv[i * 2];
      mb.uv[(o + i) * 2 + 1] = T.uv[i * 2 + 1];
      mb.mat4[j4] = T.mat[i4];
      mb.mat4[j4 + 1] = T.mat[i4 + 1];
      mb.mat4[j4 + 2] = T.mat[i4 + 2];
      mb.mat4[j4 + 3] = sd;
    }
    for (let i = 0; i < T.idx.length; i++) mb.idx[mb.ni++] = o + T.idx[i];
    mb.nv += n;
    return true;
  }
}

// ---------------------------------------------------------------------------------------- streets
const COAST = new Set([Z.WATERFRONT, Z.RESORT, Z.AIRPORT]),
  LINED = new Set([R.TRUNK, R.BOULEVARD, R.AVENUE, R.COLLECTOR, R.INDUSTRIAL]),
  minScale = {
    tree_zelkova: 0.55,
    tree_camphor: 0.6,
    tree_sakura_st: 0.86,
    tree_ginkgo: 0.6,
    tree_palm: 0.8,
    tree_round_s: 0.9,
  };
const GARDENS = new Set([Z.SUBURB, Z.RES_LOW, Z.HILLSIDE, Z.DANCHI, Z.CIVIC, Z.TECH]); // buildings stand back from the pavement, crowns may reach over the fence
/** Key of a street: its name, or for unnamed ones the line it lies on (direction and distance from the origin), which stays the same from block to block. */
export function streetKey(e) {
  if (e.nm) return hashStr(e.nm);
  const a = e.p[0],
    b = e.p[e.p.length - 1];
  let w = Math.atan2(b[2] - a[2], b[0] - a[0]);
  if (w < 0) w += Math.PI;
  const q = Math.round(w / (Math.PI / 9)) % 9,
    f = (q * Math.PI) / 9,
    d = Math.round((-(a[0] + b[0]) * Math.sin(f) + (a[2] + b[2]) * Math.cos(f)) / 2 / 160);
  return hashN(91, e.cls, q, d);
}
/** Species a street was given by the plan (extras of an edge lie on the edge itself in the tiles): prop id, '' = no trees, undefined = free choice. */
const GIVEN = {
    zelkova: 'tree_zelkova',
    ginkgo: 'tree_ginkgo',
    sakura: 'tree_sakura_st',
    camphor: 'tree_camphor',
    palm: 'tree_palm',
    none: '',
  },
  given = (e) => GIVEN[e.tree ?? e.x?.tree];
/** Planting scheme of an edge: { id, step, seed, L: { d, s }, R: { d, s } } with lateral offset d (positive left) and tree scale s per side, or null. Other layers may use it to keep lamps and poles out of the row. */
export function streetScheme(t, e) {
  const own = given(e);
  if (e.st !== 'G' || !(LINED.has(e.cls) || own) || own === '' || !e.p || e.p.length < 2) return null;
  const key = streetKey(e),
    h = (k) => hash01(key, k),
    m = e.p[e.p.length >> 1],
    z = t.zone(m[0], m[2]);
  if (!own) {
    if (
      z === Z.FOREST ||
      z === Z.FARM ||
      e.foot ||
      (e.cls === R.COLLECTOR && h(1) > 0.72) ||
      (e.cls === R.INDUSTRIAL && h(1) > 0.45)
    )
      return null;
  }
  const r = h(2);
  let id =
    own ||
    (COAST.has(z)
      ? 'tree_palm'
      : r < 0.27
        ? 'tree_zelkova'
        : r < 0.43
          ? 'tree_ginkgo'
          : r < 0.82
            ? 'tree_sakura_st'
            : 'tree_camphor');
  const sw = Math.max(e.swL || 0, e.swR || 0),
    off = sw >= 5 ? 1.15 : 0.9,
    over = GARDENS.has(z) ? 1.5 : 0.75,
    fit = (i, w) => Math.min(1.02, (w - off + over) / radius(i));
  if (sw >= 2.2 && fit(id, sw) < minScale[id])
    id = h(3) < 0.25 && fit('tree_ginkgo', sw) >= minScale.tree_ginkgo ? 'tree_ginkgo' : 'tree_round_s';
  const side = (w, k) => {
    if (!(w >= 2.2)) return null;
    return {
      d: k * (e.w / 2 + off),
      s: id === 'tree_round_s' ? Math.min(1.25, (w - off + 0.9) / radius(id)) : fit(id, w),
    };
  };
  return {
    id,
    step: id === 'tree_round_s' ? 8 : 8.2 + 1.8 * h(4),
    seed: Math.floor(h(5) * 64),
    hedge: sw >= 5 && h(6) < 0.6,
    L: side(e.swL, 1),
    R: side(e.swR, -1),
  };
}
/** Things other layers have already put into this cell (lamps, poles, bus stops), in tile coordinates. */
function furniture(out) {
  const m = new Map(),
    big = [];
  if (!(out.i instanceof Map)) return () => 99;
  for (const [id, a] of out.i) {
    if (/^(tree_|bush_|hedge|forest|flower)/.test(id)) continue;
    for (let i = 0; i + 5 < a.length; i += 6) {
      if (id === 'bus_stop') big.push([a[i], a[i + 2]]);
      else {
        const k = Math.floor(a[i] / 8) * 4099 + Math.floor(a[i + 2] / 8);
        (m.get(k) || m.set(k, []).get(k)).push([a[i], a[i + 2]]);
      }
    }
  }
  return (x, z) => {
    const u = x - out.ox,
      v = z - out.oz;
    let d = 99;
    for (const q of big) d = Math.min(d, Math.hypot(u - q[0], v - q[1]) - 8);
    for (let j = -1; j < 2; j++)
      for (let i = -1; i < 2; i++)
        for (const q of m.get((Math.floor(u / 8) + i) * 4099 + Math.floor(v / 8) + j) || [])
          d = Math.min(d, Math.hypot(u - q[0], v - q[1]));
    return d;
  };
}
/** Tree pit in the pavement: granite frame and soil that follow the slope of the street. */
function pit(mb, p, s, d, a, c) {
  const C = (u, v, h) => {
      const q = pointOn(p, s + u, d + v);
      return [q.x, q.y + h, q.z];
    },
    S = LAYER.SIDEWALK,
    top = S + 0.085,
    soil = S + 0.05,
    o = [
      [-a, -c],
      [a, -c],
      [a, c],
      [-a, c],
    ],
    i = o.map(([u, v]) => [u - Math.sign(u) * 0.09, v - Math.sign(v) * 0.09]);
  mb.use(0xd9d8d4, M.STONE);
  for (let k = 0; k < 4; k++) {
    const l = (k + 1) % 4;
    mb.quad(C(...o[k], top), C(...o[l], top), C(...i[l], top), C(...i[k], top));
    mb.quad(C(...o[k], S - 0.05), C(...o[l], S - 0.05), C(...o[l], top), C(...o[k], top));
    mb.quad(C(...i[l], S), C(...i[k], S), C(...i[k], top), C(...i[l], top));
  }
  mb.use(0x8d9a62, M.SOIL).quad(C(...i[0], soil), C(...i[1], soil), C(...i[2], soil), C(...i[3], soil));
}
function streets(t, lod, out, F, pl) {
  const busy = furniture(out),
    doors = [];
  for (const b of t.buildings || []) doors.push([b.x + Math.sin(b.yaw) * (b.d / 2), b.z + Math.cos(b.yaw) * (b.d / 2)]);
  let stairs = [];
  try {
    stairs = (entrances?.(t) || []).flatMap((g) => g.items || []);
  } catch {
    /* odd station data */
  }
  const metro = (q) => {
    for (const i of stairs) if (Math.hypot(q.x - i.x, q.z - i.z) < (i.l || 5) / 2 + 1.7) return true;
    return false;
  };
  const door = (x, z, dx, dz) => {
    for (const q of doors) {
      const u = q[0] - x,
        v = q[1] - z;
      if (Math.abs(u) > 8 || Math.abs(v) > 8) continue;
      const l = u * dx + v * dz;
      if (Math.abs(l) < 1.7) return l;
    }
    return null;
  };
  for (const e of t.edges) {
    const rb = e.p?.length > 1 ? edgeRibbon(e) : null;
    if (!rb) continue;
    const { p, L } = rb,
      K = streetScheme(t, e),
      nd = (id) => (t.meta.nodes || []).find((n) => n.id === id),
      mar = (trim, id) => {
        if (mouths(t).has(id) && e.st !== 'T') return 16;
        if (!(trim > 0)) return 0;
        const q = nd(id);
        return !q ? 22 : q.c === NODE_CTRL.SIGNAL ? 15 : 10;
      } /* the arms of a neighbour's junction are unknown */,
      m0 = mar(e.ta, e.a),
      m1 = mar(e.tb, e.b),
      free = L - m0 - m1;
    const lot = (o) => !o.lot,
      skip = (o) => o.e === e || o.lot || (o.node !== undefined && (o.node === e.a || o.node === e.b));
    const ok = (q, r) =>
      F.gap(q.x, q.z, skip, true) > r &&
      F.gap(q.x, q.z, lot) > 0.35 &&
      busy(q.x, q.z) > 1.7 &&
      !metro(q) &&
      !footClear(t.meta, q.x, q.z, q.y + 6, 1.8);
    if (K && free > 4)
      for (const [sd, k] of [
        [K.L, 1],
        [K.R, -1],
      ]) {
        if (!sd) continue;
        const n = Math.max(1, Math.round(free / K.step)),
          step = free / n;
        let prev = null;
        for (let i = 0; i < n; i++) {
          let s = m0 + (i + 0.5) * step,
            q = pointOn(p, s, sd.d);
          const l = door(q.x, q.z, q.dx, q.dz);
          if (l !== null) {
            s += l > 0 ? l - 2.3 : l + 2.3;
            q = pointOn(p, s, sd.d);
            if (door(q.x, q.z, q.dx, q.dz) !== null) {
              prev = null;
              continue;
            }
          }
          if (s < m0 || s > L - m1) {
            prev = null;
            continue;
          }
          if (!ok(q, 0.7)) {
            const a = pointOn(p, s + 1.9, sd.d),
              b = pointOn(p, s - 1.9, sd.d);
            if (ok(a, 0.7) && s + 1.9 < L - m1) {
              q = a;
              s += 1.9;
            } else if (ok(b, 0.7) && s - 1.9 > m0) {
              q = b;
              s -= 1.9;
            } else {
              prev = null;
              continue;
            }
          }
          const h = hashN(q.x * 4, q.z * 4),
            u = (h & 1023) / 1023,
            y = q.y + LAYER.SIDEWALK;
          const set =
            pl.apart(q.x, q.z, 3.5) &&
            pl.row(
              K.id,
              q.x,
              y,
              q.z,
              u * P,
              sd.s * (0.9 + 0.13 * (((h >>> 10) & 1023) / 1023)),
              K.id === 'tree_sakura_st' ? (K.seed & 3 ? h % 4 : 4 + (h % 3)) : h % 5,
            );
          if (!set) {
            prev = null;
            continue;
          }
          if (lod === 0) pit(out.mesh('ground'), p, s, sd.d, 0.62, Math.min(0.62, Math.abs(sd.d) - e.w / 2 - 0.25));
          if (lod === 0 && u < 0.6)
            out.inst('bush_a', q.x + q.dx * 0.28, y + 0.02, q.z + q.dz * 0.28, u * 9, 0.32 + 0.2 * u, h % 4);
          if (K.hedge && lod < 2 && prev !== null && s - prev > 6.4)
            for (const o of [-0.98, 0.98]) {
              const c = pointOn(p, (s + prev) / 2 + o, sd.d);
              if (door(c.x, c.z, c.dx, c.dz) === null && ok(c, 0.6))
                pl.put('hedge_m', c.x, c.y + LAYER.SIDEWALK, c.z, Math.atan2(-c.dz, c.dx), 0.8, h % 4);
            }
          prev = s;
        }
      }
    if (e.st === 'G' && e.med >= 2.4 && given(e) !== '')
      median(e, p, L, m0 && m0 + 9, m1 && m1 + 9, K, lod, pl, (q) => ok(q, 0.4));
  }
}
/** Planted central reservation: hedge with trees on 3 m, a green strip with a big row, shrubs and flower beds from 6 m. */
function median(e, p, L, m0, m1, K, lod, pl, ok) {
  const free = L - m0 - m1;
  if (free < 8) return;
  const wide = e.med >= 6,
    key = streetKey(e),
    id = wide
      ? K && K.id !== 'tree_round_s'
        ? K.id
        : 'tree_zelkova'
      : K?.id === 'tree_palm'
        ? 'tree_palm'
        : 'tree_ginkgo',
    sc = Math.min(1.05, (e.med / 2 + (wide ? 2.2 : 0.9)) / radius(id)),
    step = wide ? 11 : 15,
    n = Math.max(1, Math.round(free / step)),
    y = LAYER.SIDEWALK;
  for (let i = 0; i < n; i++) {
    const s = m0 + ((i + 0.5) * free) / n,
      q = pointOn(p, s, 0),
      h = hashN(q.x * 4, q.z * 4);
    if (ok(q))
      pl.row(
        id,
        q.x,
        q.y + y,
        q.z,
        (h & 255) / 40,
        sc * (0.92 + ((h >>> 8) & 255) / 2000),
        id === 'tree_sakura_st' ? h % 7 : h % 5,
      );
    if (wide && lod < 2 && i + 1 < n) {
      const c = pointOn(p, s + free / n / 2, 0);
      if (ok(c)) {
        pl.put('flowerbed', c.x, c.y + y, c.z, Math.atan2(-c.dz, c.dx), 1.15, h % 4);
        for (const [u, v] of [
          [-2.6, 0.6],
          [2.6, -0.6],
          [-3.4, -0.9],
          [3.4, 0.9],
        ]) {
          const b = pointOn(p, s + free / n / 2 + u, v);
          pl.put(hash01(key, i, 8) < 0.5 ? 'bush_b' : 'bush_a', b.x, b.y + y, b.z, u, 0.85, h % 4);
        }
      }
    }
  }
  if (!wide && lod < 2) {
    const k = Math.floor(free / 1.96);
    for (let i = 0; i < k; i++) {
      const q = pointOn(p, m0 + (free - k * 1.96) / 2 + (i + 0.5) * 1.96, 0);
      if (ok(q)) pl.put('hedge_m', q.x, q.y + y - 0.05, q.z, Math.atan2(-q.dz, q.dx), 1, 0);
    }
  } else if (lod < 2)
    for (const d of [e.med / 2 - 0.8, 0.8 - e.med / 2]) {
      const k = Math.floor(free / 3.2);
      for (let i = 0; i < k; i++) {
        const q = pointOn(p, m0 + (i + 0.5) * 3.2, d);
        if (ok(q)) pl.put('bush_b', q.x, q.y + y, q.z, i * 1.7, 0.62, i % 4);
      }
    }
}

// ---------------------------------------------------------------------------------------- rivers
/** Rows of cherry trees on the level top of the banks. The terrain decides where that is: first place outwards from the water that is high enough and flat. */
function banks(t, lod, out, F, pl) {
  const inT = (x, z) => x >= t.ox && z >= t.oz && x < t.ox + 500 && z < t.oz + 500,
    dry = (x, z) => t.h.at(x, z) > 1.2;
  for (const b of t.meta.banks || []) {
    const q = b.p;
    if (!q || q.length < 2) continue;
    const i0 = b.pre ? 1 : 0,
      i1 = q.length - 1 - (b.post ? 1 : 0),
      kind = b.kind || 'river',
      hb = hash01(hashStr(String(b.river)), Math.round(b.x), Math.round(b.z)),
      canal = kind === 'canal';
    const species = hb < 0.84 ? 'tree_sakura' : 'tree_zelkova',
      step = canal ? 8.5 : 8.8,
      white = (hb * 7) % 1 < 0.25;
    for (const side of [1, -1])
      for (let row = 0; row < (canal ? 1 : 2); row++) {
        let acc = step * (row ? 0.95 : 0.5),
          prev = null;
        for (let i = i0 + 1; i <= i1; i++) {
          const a = q[i - 1],
            c = q[i],
            dx = c.x - a.x,
            dz = c.z - a.z,
            l = Math.hypot(dx, dz);
          if (l < 0.5) continue;
          const ux = dx / l,
            uz = dz / l;
          for (; acc < l; acc += step) {
            const f = acc / l,
              cx = a.x + dx * f,
              cz = a.z + dz * f,
              w = (a.w + (c.w - a.w) * f) / 2,
              lv = a.level + (c.level - a.level) * f,
              at = (o) => [cx + uz * side * (w + o), cz - ux * side * (w + o)],
              H = (o) => {
                const g = at(o);
                return t.h.at(...g);
              };
            let hit = null;
            const good = (o) => {
              const g = at(o);
              if (!inT(...g)) return false;
              const y = H(o);
              return (
                y > lv + (canal ? 0.9 : 2.1) &&
                Math.abs(H(o + 2.5) - y) < 0.9 &&
                Math.abs(y - H(o - 2)) < 1 &&
                dry(...g) &&
                F.gap(...g) > 1.6 &&
                F.soil(...g)
              );
            };
            const from = row ? 11 : canal ? 3 : 4;
            if (prev !== null) {
              for (const o of [0, 1.2, -1.2, 2.4, -2.4])
                if (prev + o >= from && good(prev + o)) {
                  hit = prev + o;
                  break;
                }
            }
            if (hit === null)
              for (let o = from; o < (canal ? 14 : 46); o += 1.5)
                if (good(o)) {
                  hit = o;
                  break;
                }
            prev = hit;
            if (hit === null) continue;
            const [x, z] = at(hit),
              zo = t.zone(x, z);
            if (
              !t.inCell(x, z) ||
              zo === Z.FOREST ||
              zo === Z.INDUSTRIAL ||
              zo === Z.PORT ||
              zo === Z.AIRPORT ||
              (row && hash01(x * 3, z * 3, 9) < 0.35)
            )
              continue;
            const h = hashN(x * 4, z * 4);
            pl.row(
              species,
              x,
              F.y(x, z) - 0.05,
              z,
              (h & 1023) / 160,
              (canal ? 0.8 : 0.98) * (0.88 + ((h >>> 10) & 255) / 1100),
              species === 'tree_sakura' ? (white !== (h >>> 20) % 6 < 1 ? 4 + (h % 3) : h % 4) : h % 5,
            );
            if (lod < 2 && !row && (h >>> 5) % 3 === 0) {
              const g = at(Math.max(1.5, hit - 2.6));
              if (t.inCell(...g) && F.gap(...g) > 0.8 && t.h.at(...g) > lv + 0.6)
                pl.put(h & 64 ? 'bush_b' : 'bush_a', g[0], F.y(...g) - 0.12, g[1], h % 7, 0.8 + (h % 5) / 10, h % 4);
            }
          }
          acc -= l;
        }
      }
  }
}

// ---------------------------------------------------------------------------------------- woods, groves, open land
const slopeAt = (h, x, z) => Math.hypot(h.at(x + 6, z) - h.at(x - 6, z), h.at(x, z + 6) - h.at(x, z - 6)) / 12;
/** Woodland grows on forest land and on steep slopes nobody has built on. */
function wooded(t, x, z) {
  const zo = t.zone(x, z);
  if (zo === Z.FOREST) return true;
  if (zo === Z.WATER || zo === Z.PARK || zo === Z.AIRPORT || zo === Z.PORT || zo === Z.RAILYARD) return false;
  return slopeAt(t.h, x, z) > 0.4;
}
const CROWN = { mixed: [4.8, 8, 10.4], cedar: [2.8, 4.9, 7.4], bamboo: [3.6, 6.4, 8.3] },
  TALL = { mixed: 11.6, cedar: 16, bamboo: 10 }; // crown radius on each lod: beside roads the trees are smaller
/** Facets of the far crown of a tree: normal and a point of each plane. */
const FACETS = new Map(),
  facets = (id) => {
    let L = FACETS.get(id);
    if (L) return L;
    const m = buildProp(DEFS[id], id, 2);
    L = [];
    for (let k = 0; k < m.idx.length; k += 3) {
      const q = [0, 1, 2].map((j) => Array.from(m.pos.subarray(m.idx[k + j] * 3, m.idx[k + j] * 3 + 3))),
        u = q[1].map((v, i) => v - q[0][i]),
        v = q[2].map((w, i) => w - q[0][i]),
        n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]],
        l = Math.hypot(...n);
      if (l > 1) L.push([...n.map((w) => w / l), ...q[0].map((w, i) => (w + q[1][i] + q[2][i]) / 3)]);
    }
    FACETS.set(id, L);
    return L;
  };
/** Crowns of the far forest stand in one another. Where a facet of a new crown would lie in the plane of a neighbour's facet the tree is turned a little. */
function turned(near, id, I) {
  const all = (T) => {
    const c = Math.cos(T.I[3]),
      s = Math.sin(T.I[3]);
    return facets(T.id).map(([a, b, d, x, y, z]) => [
      a * c + d * s,
      b,
      d * c - a * s,
      T.I[0] + (x * c + z * s) * T.I[4],
      T.I[1] + y * T.I[4],
      T.I[2] + (z * c - x * s) * T.I[4],
    ]);
  };
  const me = { id, I },
    L = near.filter((o) => (o.I[0] - I[0]) ** 2 + (o.I[2] - I[2]) ** 2 < 400);
  for (let k = 0; k < 6; k++) {
    me.f = all(me);
    if (
      !L.some((o) =>
        o.f.some((q) =>
          me.f.some(
            (p) =>
              Math.abs(p[1] - q[1]) < 0.02 &&
              p[0] * q[0] + p[1] * q[1] + p[2] * q[2] > 0.9994 &&
              Math.abs(p[0] * (p[3] - q[3]) + p[1] * (p[4] - q[4]) + p[2] * (p[5] - q[5])) < 0.18,
          ),
        ),
      )
    )
      break;
    I[3] += 0.13;
  }
  near.push(me);
  return I;
}
function forest(t, lod, out, F, pl) {
  const near = new Map(),
    cellOf = (x, z) => {
      const o = [],
        a = Math.floor(x / 20),
        b = Math.floor(z / 20);
      for (let i = -1; i < 2; i++)
        for (let j = -1; j < 2; j++) {
          const l = near.get((a + i) * 8192 + b + j);
          if (l) o.push(...l);
        }
      return o;
    },
    keep = (o) => {
      const k = Math.floor(o.I[0] / 20) * 8192 + Math.floor(o.I[2] / 20),
        l = near.get(k);
      if (l) l.push(o);
      else near.set(k, [o]);
    };
  for (const [kind, id, g] of [
    ['mixed', 'forest_tree', 8],
    ['cedar', 'forest_cedar', 6.2],
    ['bamboo', 'forest_bamboo', 5],
  ]) {
    // one of two trees stays on lod 1, one of four on lod 2, chosen by chance: a regular choice shows up as a grid on far slopes
    const four = (i, j) => hashN(i >> 1, j >> 1, 29) & 3,
      pick =
        lod === 0
          ? () => true
          : lod === 1
            ? (i, j) => {
                const k = four(i, j),
                  m = (i & 1) + (j & 1) * 2;
                return m === k || m === (k ^ 3);
              }
            : (i, j) => (i & 1) + (j & 1) * 2 === four(i, j);
    for (let j = Math.floor(t.z0 / g); j <= t.z1 / g; j++)
      for (let i = Math.floor(t.x0 / g); i <= t.x1 / g; i++) {
        if (!pick(i, j)) continue;
        const h = hashN(i, j, 17),
          jit = kind === 'cedar' ? 0.4 : 0.72,
          x = (i + 0.5 + ((h & 1023) / 1024 - 0.5) * jit) * g,
          z = (j + 0.5 + (((h >>> 10) & 1023) / 1024 - 0.5) * jit) * g;
        if (!t.inCell(x, z) || x < t.x0 || z < t.z0 || x >= t.x1 || z >= t.z1 || !wooded(t, x, z)) continue;
        const y = t.h.at(x, z),
          s = standAt(x, z, y);
        if (s.kind !== kind) continue;
        const sl = slopeAt(t.h, x, z);
        if (sl > 1.5 || !F.dry(x, z, 6) || !pl.clear(x, z) || F.rock(x, z, y, sl)) continue;
        const gap = F.gap(x, z);
        if (gap < (kind === 'mixed' ? 2.9 : 2.3)) continue;
        const R = CROWN[kind][lod];
        const r = ((h >>> 20) & 1023) / 1024,
          room = F.fit(x, z, y, TALL[kind], CROWN[kind][0] * 0.85, 1);
        if (!room || !F.soil(x, z)) continue;
        const I = [
          x,
          F.y(x, z) - sl * 0.3,
          z,
          r * P,
          (0.84 + 0.34 * hash01(i, j, 3)) * Math.max(0.5, Math.min(1, (gap + 1.8) / R)) * room,
          standSeed(s, hash01(i, j, 4)),
        ];
        const bam = lod && kind === 'bamboo';
        if (bam) {
          I[4] *= 0.8;
          I[5] = 8;
        }
        if (lod === 2) {
          const who = bam ? 'forest_tree' : id,
            L = cellOf(x, z);
          turned(L, who, I);
          keep(L[L.length - 1]);
          pl.put(who, ...I);
        } else out.inst(bam ? 'forest_tree' : id, ...I);
      }
  }
}
// share of 13 m squares with a tree, and what grows there
const OPEN = {
  [Z.SUBURB]: [0.3, 'zrrsk'],
  [Z.RES_LOW]: [0.3, 'rrzsp'],
  [Z.RES_MID]: [0.24, 'rzgs'],
  [Z.RES_HIGH]: [0.4, 'zgsk'],
  [Z.DANCHI]: [0.5, 'zzsgk'],
  [Z.OLDTOWN]: [0.16, 'rsgp'],
  [Z.POOR]: [0.12, 'rrz'],
  [Z.MIXED]: [0.16, 'rzg'],
  [Z.CIVIC]: [0.4, 'zgkks'],
  [Z.TECH]: [0.42, 'zgks'],
  [Z.HILLSIDE]: [0.5, 'zksrc'],
  [Z.HERITAGE]: [0.5, 'pkscb'],
  [Z.WATERFRONT]: [0.3, 'aazk'],
  [Z.RESORT]: [0.4, 'aask'],
  [Z.INDUSTRIAL]: [0.1, 'kzr'],
  [Z.PORT]: [0.03, 'k'],
  [Z.FARM]: [0.09, 'zzkpsc'],
  [Z.RIVERSIDE]: [0.07, 'zzs'],
  [Z.NONE]: [0.1, 'zr'],
};
/** Share of the trees that find soil on each kind of block ground (src/layers/blocks.js): none on yards, islands, below viaducts and in neighbourhood parks (layer parks). */
const SOIL = { 0: 0.35, 3: 0.7, 4: 1, 5: 1.6 },
  WIDE = new Set([Z.CIVIC, Z.TECH, Z.RES_HIGH, Z.DANCHI, Z.INDUSTRIAL, Z.PORT, Z.RESORT, Z.WATERFRONT, Z.HERITAGE]); // zones with lots of 60 m and more
const KIND = {
  z: 'tree_zelkova',
  r: 'tree_round_s',
  s: 'tree_sakura',
  g: 'tree_ginkgo',
  k: 'tree_camphor',
  p: 'tree_pine',
  c: 'tree_cedar',
  b: 'tree_bamboo',
  a: 'tree_palm',
};
function open(t, lod, out, F, pl) {
  const g = 13;
  for (let j = Math.floor(t.z0 / g); j <= t.z1 / g; j++)
    for (let i = Math.floor(t.x0 / g); i <= t.x1 / g; i++) {
      const h = hashN(i, j, 23),
        x = (i + 0.5 + ((h & 1023) / 1024 - 0.5) * 0.8) * g,
        z = (j + 0.5 + (((h >>> 10) & 1023) / 1024 - 0.5) * 0.8) * g;
      if (x < t.x0 || z < t.z0 || x >= t.x1 || z >= t.z1 || !F.known(x, z, WIDE.has(t.zone(x, z)) ? 42 : 11)) continue;
      const O = OPEN[t.zone(x, z)];
      if (!O || wooded(t, x, z)) continue;
      const r = hash01(i, j, 5),
        group = smooth(-0.25, 0.55, N.s2(x / 95, z / 95));
      if (r > O[0] * (0.25 + 1.5 * group) * 1.6 || !F.dry(x, z, 6)) continue;
      const B = F.block(x, z);
      if (r > O[0] * (0.25 + 1.5 * group) * (B ? (SOIL[B.k] ?? 0) : 1)) continue;
      const id = KIND[O[1][Math.floor(hash01(i, j, 6) * O[1].length)]],
        s = 0.62 + 0.38 * hash01(i, j, 7),
        gap = F.gap(x, z);
      if (
        gap < radius(id) * s * 0.72 ||
        !pl.free(x, z, radius(id) * s) ||
        (t.zone(x, z) === Z.FARM && gap > 9 && r > 0.006)
      )
        continue; // fields stay open, trees stand at their edges
      pl.put(id, x, (B ? B.y : t.h.at(x, z)) - 0.05, z, (h >>> 20) / 160, s, h % 7);
      if (lod < 2 && (h >>> 6) % 3 === 0) {
        const a = h % 6,
          u = x + Math.cos(a) * 2.4,
          v = z + Math.sin(a) * 2.4;
        if (F.gap(u, v) > 0.8) pl.put(h & 512 ? 'bush_a' : 'bush_b', u, F.y(u, v) - 0.08, v, a, 0.9, h % 4);
      }
    }
  if (lod === 2) return; // shrubs on banks and cuttings, undergrowth where a wood meets a road
  for (let j = Math.floor(t.z0 / 4.5); j <= t.z1 / 4.5; j++)
    for (let i = Math.floor(t.x0 / 4.5); i <= t.x1 / 4.5; i++) {
      const r = hash01(i, j, 31);
      if (r > 0.5) continue;
      const x = (i + 0.2 + 0.6 * hash01(i, j, 32)) * 4.5,
        z = (j + 0.2 + 0.6 * hash01(i, j, 33)) * 4.5;
      if (x < t.x0 + 1 || z < t.z0 + 1 || x >= t.x1 - 1 || z >= t.z1 - 1) continue;
      const w = wooded(t, x, z),
        sl = slopeAt(t.h, x, z);
      const B = !w && r < 0.3 ? F.block(x, z) : null;
      if (B?.k === 5 ? false : w ? r > 0.36 : sl < 0.2 || r > sl || !OPEN[t.zone(x, z)]) continue;
      const gap = F.gap(x, z);
      if (gap < 0.95 || (w && gap > 6) || !F.dry(x, z, 4)) continue;
      if (!F.soil(x, z) || F.rock(x, z, t.h.at(x, z), sl)) continue;
      const b = hash01(i, j, 34);
      pl.put(b < 0.8 ? 'bush_a' : 'bush_b', x, (B ? B.y : F.y(x, z)) - 0.1 - sl * 0.3, z, b * 9, 0.75 + b * 0.8, i & 3);
    }
}
/** Farm country: wind-breaking rows of trees north and west of farmsteads, hedgerows on the verges of some lanes. */
function farms(t, lod, out, F, pl) {
  for (const b of t.buildings || []) {
    if (b.zone !== 'FARM' || b.w * b.d < 150) continue;
    const c = Math.cos(b.yaw),
      s = Math.sin(b.yaw),
      kind = hash01(b.seed, 1) < 0.45 ? 'tree_cedar' : hash01(b.seed, 1) < 0.75 ? 'tree_zelkova' : 'tree_pine',
      step = kind === 'tree_cedar' ? 3.4 : 5.6;
    if (hash01(b.seed, 2) < 0.25) continue;
    for (const [nx, nz, half, dist] of [
      [0, 1, b.w / 2, b.d / 2],
      [0, -1, b.w / 2, b.d / 2],
      [1, 0, b.d / 2, b.w / 2],
      [-1, 0, b.d / 2, b.w / 2],
    ]) {
      const wx = nx * c + nz * s,
        wz = -nx * s + nz * c;
      if (wz * -0.85 + wx * -0.53 < 0.45 || nz > 0) continue;
      for (let u = -half; u <= half; u += step) {
        const lx = nx ? nx * (dist + 2.6) : u,
          lz = nz ? nz * (dist + 2.6) : u,
          x = b.x + lx * c + lz * s,
          z = b.z - lx * s + lz * c,
          h = hashN(x * 4, z * 4);
        if (
          Math.floor(x / 250) !== Math.floor(b.x / 250) ||
          Math.floor(z / 250) !== Math.floor(b.z / 250) ||
          F.gap(x, z) < 1.5 ||
          !F.dry(x, z, 3)
        )
          continue;
        pl.row(
          kind,
          x,
          F.y(x, z) - 0.05,
          z,
          h % 7,
          (kind === 'tree_cedar' ? 0.55 : 0.6) * (0.9 + (h % 20) / 90),
          h % 4,
        );
      }
    }
  }
  for (const e of t.meta.edges || []) {
    if (
      e.st !== 'G' ||
      (e.cls !== R.LANE && e.cls !== R.STREET && e.cls !== R.COLLECTOR && e.cls !== R.MOUNTAIN) ||
      !e.p ||
      e.p.length < 2
    )
      continue;
    const m = e.p[e.p.length >> 1];
    if (t.zone(m[0], m[2]) !== Z.FARM) continue;
    const key = streetKey(e),
      r = hash01(key, 41);
    if (r > 0.42) continue;
    const rb = edgeRibbon(e);
    if (!rb) continue;
    const sd = key & 64 ? 1 : -1,
      d = sd * (e.w / 2 + ((sd > 0 ? e.swL : e.swR) || 0) + 2.1),
      trees = r < 0.16;
    for (let s = 7; s < rb.L - 7; s += trees ? 9 : 2.3) {
      const q = pointOn(rb.p, s, d),
        h = hashN(q.x * 4, q.z * 4);
      if (
        h % 9 === 0 ||
        q.x < t.ox ||
        q.z < t.oz ||
        q.x >= t.ox + 500 ||
        q.z >= t.oz + 500 ||
        !t.inCell(q.x, q.z) ||
        !F.known(q.x, q.z, 6) ||
        F.gap(q.x, q.z, (o) => o.e === e) < 1 ||
        F.gap(q.x, q.z) < 0.9 ||
        !F.dry(q.x, q.z, 3)
      )
        continue;
      const y = F.y(q.x, q.z) - 0.08;
      if (trees) pl.row(key & 128 ? 'tree_sakura' : 'tree_zelkova', q.x, y, q.z, h % 7, 0.6 + (h % 16) / 90, h % 4);
      else if (lod < 2) pl.put('bush_a', q.x, y, q.z, h % 7, 1.05 + (h % 10) / 25, h % 4);
    }
  }
}

/** On the grass verges between blocks of fields (200 x 120 m, turned like the farm district, see terrain.paint.js): cedar windbreaks, rows of field trees,
 *  hedgerows, and here and there a copse in the corner of a block, clear of the farm track beside the verge. */
const FARMS = DISTRICTS.filter((d) => d.zone === 'FARM').map((d, i) => ({
  i,
  x: d.x,
  z: d.z,
  c: Math.cos((d.ang * Math.PI) / 180),
  s: Math.sin((d.ang * Math.PI) / 180),
}));
function fields(t, lod, F, pl) {
  const near = (x, z) => {
      let b = null,
        bd = 1e18;
      for (const q of FARMS) {
        const d = (x - q.x) ** 2 + (z - q.z) ** 2;
        if (d < bd) {
          bd = d;
          b = q;
        }
      }
      return b;
    },
    pad = F.near ? 0 : 7,
    BU = 200,
    BV = 120;
  const free = (x, z, r) =>
    t.inCell(x, z) &&
    x >= t.ox + pad &&
    z >= t.oz + pad &&
    x < t.ox + 500 - pad &&
    z < t.oz + 500 - pad &&
    t.zone(x, z) === Z.FARM &&
    F.gap(x, z) > r &&
    slopeAt(t.h, x, z) < 0.065 &&
    F.dry(x, z, 4);
  for (const f of FARMS) {
    let u0 = 1e9,
      u1 = -1e9,
      v0 = 1e9,
      v1 = -1e9,
      mine = false;
    for (const [x, z] of [
      [t.x0, t.z0],
      [t.x1, t.z0],
      [t.x0, t.z1],
      [t.x1, t.z1],
    ]) {
      const u = (x - f.x) * f.c + (z - f.z) * f.s,
        v = (z - f.z) * f.c - (x - f.x) * f.s;
      u0 = Math.min(u0, u);
      u1 = Math.max(u1, u);
      v0 = Math.min(v0, v);
      v1 = Math.max(v1, v);
      if (near(x, z) === f) mine = true;
    }
    if (!mine) continue;
    const at = (u, v) => [f.x + u * f.c - v * f.s, f.z + u * f.s + v * f.c];
    for (let i = Math.floor(u0 / BU) - 1; i <= u1 / BU; i++)
      for (let j = Math.floor(v0 / BV) - 1; j <= v1 / BV; j++) {
        for (const along of [0, 1]) {
          const r = hash01(i, j, f.i, along, 51),
            len = along ? BV : BU;
          if (r > 0.44) continue;
          const kind = r < 0.15 ? 'tree_cedar' : r < 0.25 ? 'tree_zelkova' : r < 0.29 ? 'tree_sakura' : 'hedge',
            step = kind === 'tree_cedar' ? 3.7 : kind === 'hedge' ? 2.1 : 9,
            a = 4 + hash01(i, j, f.i, along, 52) * len * 0.3,
            b = len - 4 - hash01(i, j, f.i, along, 53) * len * 0.3;
          for (let k = 0, s = a; s < b; s += step, k++) {
            const w = (hash01(i, j, k, along, 54) - 0.5) * (kind === 'hedge' ? 0.7 : 1),
              [x, z] = at(i * BU + (along ? w : s), j * BV + (along ? s : w)),
              tree = kind !== 'hedge' || k % 13 === 6,
              id = kind === 'hedge' ? 'tree_zelkova' : kind;
            if (!free(x, z, tree ? 2.6 : 1.2) || near(x, z) !== f) continue;
            const h = hashN(x * 4, z * 4),
              y = F.y(x, z) - 0.06;
            if (h % 11 === 0) continue; // gaps where a tree has died
            if (tree) {
              const sc = (kind === 'tree_cedar' ? 0.62 : 0.66) * (0.86 + (h % 32) / 110);
              if (pl.free(x, z, kind === 'tree_cedar' ? 0.6 : radius(id) * sc * 0.7))
                pl.row(id, x, y, z, h % 7, sc, h % 4);
            } else if (lod < 2) pl.put(h % 5 ? 'bush_a' : 'bush_b', x, y, z, h % 7, 1.15 + (h % 10) / 18, h % 4);
          }
        }
        if (hash01(i, j, f.i, 55) < 0.085) {
          const n = 9 + Math.floor(hash01(i, j, f.i, 56) * 14),
            r = hash01(i, j, f.i, 57),
            mix =
              r < 0.4
                ? ['tree_camphor', 'tree_cedar', 'tree_zelkova']
                : r < 0.75
                  ? ['tree_zelkova', 'tree_zelkova', 'tree_sakura', 'tree_camphor']
                  : ['tree_cedar', 'tree_bamboo', 'tree_bamboo'],
            cu = i * BU + 21,
            cv = j * BV + 18;
          for (let k = 0; k < n; k++) {
            const p = k * 2.39996,
              q = 4.1 * Math.sqrt(k + 0.4),
              du = Math.cos(p) * q * 1.25,
              dv = Math.sin(p) * q;
            if (du < -15 || dv < -12) continue;
            const [x, z] = at(cu + du, cv + dv),
              id = mix[Math.floor(hash01(i, j, k, 58) * mix.length)],
              sc = 0.62 + 0.3 * hash01(i, j, k, 59);
            if (!free(x, z, radius(id) * sc * 0.8) || near(x, z) !== f) continue;
            pl.row(id, x, F.y(x, z) - 0.08, z, k * 1.7, sc, k % 5);
          }
        }
      }
  }
}

export default {
  lods: [0, 1, 2],
  build(t, lod, out) {
    if (!t.h || !t.meta) return;
    const F = new Field(t),
      pl = new Planter(t, lod, out, F);
    streets(t, lod, out, F, pl);
    banks(t, lod, out, F, pl);
    farms(t, lod, out, F, pl);
    fields(t, lod, F, pl);
    forest(t, lod, out, F, pl);
    open(t, lod, out, F, pl);
  },
};
