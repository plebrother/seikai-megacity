// Turns one tile (or a quadrant of it) into meshes and prop instances by running every layer.
// Pure JS: used by the web workers and by the node validators (verify/*).
import { TILE, TILE_HB, CELL, ZONE_LIST, unpackInfo } from '../../core/constants.js';
import { HeightField } from '../../core/heightfield.js';
import { MeshBuilder } from '../../core/meshbuilder.js';
import { Rng, hashN, hashStr } from '../../core/rng.js';
import { decodePack } from '../../core/pack.js';

export const LAYER_FILES = [
  'terrain',
  'roads',
  'blocks',
  'streetscape',
  'roadworks',
  'kerbside',
  'structures',
  'buildings',
  'furniture',
  'signage',
  'tollgates',
  'vegetation',
  'parks',
  'yards',
  'countryside',
  'waterfront',
  'rail',
  'airfield',
  'skywalks',
  'footbridges',
  'night',
  'extras',
];
let L = null;
export function loadLayers(only) {
  return (L ||= (async () => {
    const out = [],
      errors = [];
    const mods = await Promise.allSettled(LAYER_FILES.map((f) => import(`../layers/${f}.js`)));
    mods.forEach((r, i) => {
      if (r.status === 'fulfilled') out.push({ id: LAYER_FILES[i], ...r.value.default });
      else {
        const m = String(r.reason?.message || r.reason);
        if (!/Cannot find module|Failed to fetch|ERR_MODULE_NOT_FOUND|error loading/i.test(m))
          errors.push({ layer: LAYER_FILES[i], error: m });
      }
    });
    return { layers: only ? out.filter((l) => only.includes(l.id)) : out, errors };
  })());
}
/** Parses a tile file once; quadrant views share it. */
export function parseTile(buf) {
  const { meta, arrays: A } = decodePack(buf),
    ox = meta.tx * TILE - 24000,
    oz = meta.tz * TILE - 24000,
    n = TILE_HB,
    h = new Float32Array(n * n);
  for (let i = 0; i < h.length; i++) h[i] = meta.h0 + A.h[i] * meta.hs;
  return {
    meta,
    A,
    ox,
    oz,
    h: new HeightField(h, n, 10, ox - 10, oz - 10),
    edgeById: new Map(meta.edges.map((e) => [e.id, e])),
  };
}
/** q = -1 whole tile, 0..3 quadrant (bit0 = +x half, bit1 = +z half). */
export function tileView(t, lod, q, archNames, env = {}) {
  const x0 = t.ox + (q > 0 && q & 1 ? CELL : 0),
    z0 = t.oz + (q > 0 && q & 2 ? CELL : 0),
    s = q < 0 ? TILE : CELL,
    x1 = x0 + s,
    z1 = z0 + s,
    inC = (x, z) => q < 0 || (x >= x0 && x < x1 && z >= z0 && z < z1);
  const F = t.A.b_f32,
    U = t.A.b_u32,
    buildings = [];
  for (let i = 0; i < U.length / 3; i++) {
    const o = i * 9;
    if (!inC(F[o], F[o + 2])) continue;
    const f = unpackInfo(U[i * 3 + 2]);
    buildings.push({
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
      arch: archNames[U[i * 3]],
      seed: U[i * 3 + 1],
      floors: f.floors,
      zone: ZONE_LIST[f.zone].key,
      int: f.intensity,
      flags: f.flags,
    });
  }
  const mid = (e) => {
    const p = e.p,
      m = p.length >> 1;
    return p.length === 2 ? [(p[0][0] + p[1][0]) / 2, (p[0][2] + p[1][2]) / 2] : [p[m][0], p[m][2]];
  };
  return {
    tx: t.meta.tx,
    tz: t.meta.tz,
    lod,
    q,
    ox: t.ox,
    oz: t.oz,
    x0,
    z0,
    x1,
    z1,
    size: s,
    meta: t.meta,
    h: t.h,
    buildings,
    inCell: inC,
    env,
    edges: t.meta.edges.filter((e) => {
      const m = mid(e);
      return inC(m[0], m[1]);
    }),
    nodes: t.meta.nodes.filter((n) => inC(n.x, n.z)),
    edgeById: t.edgeById,
    zone: (x, z) =>
      t.A.lu[
        Math.max(0, Math.min(24, Math.floor((z - t.oz) / 20))) * 25 +
          Math.max(0, Math.min(24, Math.floor((x - t.ox) / 20)))
      ],
    /** Lots of the tile outside of this quadrant, [x, z, yaw, w, d] each: what stands just across the border. */
    get lots() {
      const r = [];
      if (q >= 0)
        for (let o = 0; o < F.length; o += 9)
          if (!inC(F[o], F[o + 2])) r.push([F[o], F[o + 2], F[o + 3], F[o + 4], F[o + 5]]);
      Object.defineProperty(this, 'lots', { value: r });
      return r;
    },
    rng: (tag) => new Rng(hashN(t.meta.tx, t.meta.tz, q + 1, hashStr(String(tag)))),
  };
}
/** Adds the raw arrays of builder g to those of c. */
const join2 = (c, g) => {
  c._growV(g.nv);
  c._growI(g.ni);
  const n = c.nv,
    m = c.ni;
  for (const [k, w] of [
    ['pos', 3],
    ['nor', 4],
    ['col', 4],
    ['uv', 2],
    ['mat4', 4],
  ])
    c[k].set(g[k].subarray(0, g.nv * w), n * w);
  for (let i = 0; i < g.ni; i++) c.idx[m + i] = g.idx[i] + n;
  c.nv = n + g.nv;
  c.ni = m + g.ni;
};
const fresh = (b) => {
  b.stack.length = 0;
  return b.reset().use(0xffffff, 0).setSeed(0);
};
/**
 * Collects geometry. Layers work in WORLD coordinates; the output is relative to the tile origin.
 * keep: Map bucket -> MeshBuilder used again for the next cell (growing one from nothing costs more than filling it).
 */
export class Out {
  constructor(ox, oz, keep = null) {
    this.ox = ox;
    this.oz = oz;
    this.keep = keep;
    this.m = new Map();
    this.i = new Map();
    this.walks = [];
    this.blocks = [];
    this.ex = {};
  }
  /** MeshBuilder of a bucket: 'city' (default for everything solid), 'ground', 'foliage', 'water', 'glow'. */
  mesh(bucket = 'city') {
    let b = this.m.get(bucket);
    if (!b) {
      const k = this.keep?.get(bucket);
      b = k ? fresh(k) : new MeshBuilder(65536);
      this.keep?.set(bucket, b);
      b.translate(-this.ox, 0, -this.oz);
      this.m.set(bucket, b);
    }
    return b;
  }
  /** Prop instance (src/props). */
  inst(id, x, y, z, yaw = 0, scale = 1, seed = 0) {
    let a = this.i.get(id);
    if (!a) this.i.set(id, (a = []));
    a.push(x - this.ox, y, z - this.oz, yaw, scale, seed);
  }
  /** Walkable convex polygon [[x,y,z]...] above the terrain (bridge decks, stairs, skywalks). */
  walk(poly) {
    this.walks.push(poly);
  }
  /** Solid rectangle for walk mode: {x,z,yaw,w,d,y0,y1}. */
  block(o) {
    this.blocks.push(o);
  }
  /** Plain data for main-thread systems (signal heads, stops...): arrives as data.extra[key] in app.tiles.onCell. */
  extra(key, obj) {
    (this.ex[key] ||= []).push(obj);
  }
  /**
   * pack(bucket, builder, ground): what to send instead of builder.finish(), see worker.js. join: 'ground' goes to the end of 'city', where its first
   * index is `ground` (one draw call instead of two, both have the same shader).
   */
  finish(pack = (k, b) => b.finish(), join = false) {
    const meshes = {},
      inst = {},
      c = this.m.get('city'),
      g = this.m.get('ground');
    let tris = 0,
      ground;
    if (join && c?.ni && g?.ni) {
      ground = c.ni;
      join2(c, g);
    }
    for (const [k, b] of this.m) {
      if (!b.ni || (b === g && ground !== undefined)) continue;
      meshes[k] = pack(k, b, k === 'city' ? ground : undefined);
      tris += b.tris;
    }
    for (const [k, a] of this.i) inst[k] = Float32Array.from(a);
    return { meshes, inst, walks: this.walks, blocks: this.blocks, extra: this.ex, tris };
  }
}
/** opt: { keep, pack, join } of Out. */
export function buildCell(view, layers, reg, opt = {}) {
  const out = new Out(view.ox, view.oz, opt.keep),
    errs = [],
    ms = {};
  view.reg = reg;
  for (const l of layers) {
    if (l.lods && !l.lods.includes(view.lod)) continue;
    const t = performance.now();
    try {
      l.build(view, view.lod, out);
    } catch (e) {
      errs.push(`${l.id}: ${e.stack || e}`);
    }
    ms[l.id] = +(performance.now() - t).toFixed(1);
  }
  const t = performance.now(),
    r = out.finish(opt.pack, opt.join);
  ms.pack = +(performance.now() - t).toFixed(1);
  r.errors = errs;
  r.ms = ms;
  return r;
}
/** Builds one archetype into a MeshBuilder at the current transform (used by the layer, the lab and the lint). */
export function buildArchetype(a, b, mb, lod) {
  const sd = b.seed >>> 0;
  mb.setSeed(sd & 255);
  a.build({ ...b, floorH: a.floorH, seed: sd }, mb, lod, new Rng(sd));
}
/** Far record of a lot: same argument set as buildArchetype. */
export const farArchetype = (a, b) => a.far({ ...b, floorH: a.floorH, seed: b.seed >>> 0 }, new Rng(b.seed >>> 0));
/** Landmark geometry in local coordinates (origin = pad centre). */
export async function buildLandmark(L, lod, opt = {}) {
  const out = new Out(0, 0, opt.keep),
    done = (errors, missing) => ({ ...out.finish(opt.pack), errors, ...(missing ? { missing } : {}) });
  let mod = null;
  try {
    mod = (await import(`../landmarks/${L.id}.js`)).default;
  } catch (e) {
    const m = String(e.message || e);
    if (!/Cannot find module|Failed to fetch|ERR_MODULE_NOT_FOUND|error loading/i.test(m)) return done([m], true);
  }
  if (!mod) {
    if (L.h > 0 && !['rainbow_bridge'].includes(L.id))
      out
        .mesh()
        .use(0xe8ecf2, 1)
        .box(-L.w * 0.3, -2, -L.d * 0.3, L.w * 0.3, L.h, L.d * 0.3);
    return done([], true);
  }
  const errs = [];
  try {
    mod.build(out.mesh('city'), lod, new Rng(hashStr(L.id)), { out, landmark: L });
  } catch (e) {
    errs.push(e.stack || String(e));
  }
  return done(errs);
}
