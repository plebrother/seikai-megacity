// Streaming of city tiles. A place is drawn by exactly ONE representation: LOD0/LOD1 quadrants, or the LOD2 tile, or the far city + far
// terrain. When it changes, the old and the new one share the pixels for 0.3 s (complementary screen door, tiles.mat.js), so nothing pops, nothing
// is missing and no two levels ever fight for a pixel.
//
//   request -> built and packed in a worker -> meshes made and uploaded in small portions -> announced to the listeners -> fades in
//
//   app.tiles.onCell((ev, cell) => ...)  ev 'show' (before the cell appears: cell.g is complete and may still be changed) | 'hide' (after it is gone)
//        cell = { tx, tz, lod, q, g, data: { net, walks, blocks, extra } }, the same object for as long as the cell is kept
//   app.tiles.scale       factor on all ranges of RANGE, set here from the quality level, the memory in use and the height of the camera
//   app.tiles.setQuality({ scale, near, bytes, upload, fade })
//   app.tiles.swap(a, b)  the same soft change from group a to group b for things outside the tiles (landmarks): a ends invisible, b visible
//   app.tiles.mask / maskData   255 = the streamed tile is shown, far systems leave it out. farTex: the same for farcity.js, with the fade
//   app.tiles.waiting     changes still to come in the picture or within 900 m (shadows); .later: the ones elsewhere
//   app.tiles.heights     '<tx>_<tz>' -> HeightField of the 10 m grid, once the tile was loaded
import * as THREE from 'three';
import { TILE, TILES, CELL, RANGE } from '../../core/constants.js';
import { HeightField } from '../../core/heightfield.js';
import { G } from './globals.js';
import { toGeometry } from '../materials/city.js';
import { buildProp } from './props.js';
import { PropPools } from './props.pool.js';
import { Fades, Uploader, chunkGeometry, forKind, freeArray, unpacking } from './tiles.mat.js';
import { caster } from './pipeline-shadows.js';

const HALF = 24000,
  REGION = 4000,
  FADE = 0.3,
  WAIT = 0,
  HERE = 1,
  READY = 2,
  _m = new THREE.Matrix4(),
  _b = new THREE.Box3(),
  NONE = [];
const dataTexture = (d) => {
  const t = new THREE.DataTexture(d, TILES, TILES, THREE.RedFormat, THREE.UnsignedByteType);
  t.needsUpdate = true;
  return t;
};
const smooth = (a, b, x) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export class TileSystem {
  constructor(app, pool, world, props) {
    this.app = app;
    this.pool = pool;
    this.world = world;
    this.props = props;
    this.present = new Set(world.tiles);
    this.t = new Map();
    this.e = new Map();
    this.enabled = true;
    this.scale = 1;
    this.waiting = 0;
    this.later = 0;
    this.tick = 0;
    this.group = new THREE.Group();
    this.group.name = 'tiles';
    this.group.matrixAutoUpdate = false;
    this.group.updateMatrixWorld = () => {};
    app.scene.add(this.group); // nothing in here moves: matrices are made once per cell
    this.on = new Set();
    this.shade = this.group.casters = { version: 0, cells: new Set() }; // what throws shadows, see pipeline-shadows.js
    this.pools = new PropPools();
    this.pools.mid = (id) => {
      const l = props.defs.get(id)?.mid;
      return l ? this.propGeo(id, l) : null;
    };
    this.pools.group.parent = this.group; // children of the group: set for every picture, see sift()
    this.fades = new Fades();
    unpacking(app.materials.city);
    unpacking(app.materials.ground);
    this.up = new Uploader(app.renderer);
    this.maskData = new Uint8Array(TILES * TILES);
    this.mask = dataTexture(this.maskData);
    G.uTileMask.value = this.mask;
    this.farData = new Uint8Array(TILES * TILES);
    this.farTex = dataTexture(this.farData);
    this.geo = new Map();
    this.heights = new Map();
    this.nets = new Map();
    this.listeners = [];
    this.events = [];
    this.pads = new Map();
    this.work = [];
    this.extra = [];
    this.swaps = [];
    this.fails = new Map();
    this.fade = null;
    this.q = { scale: 1, near: 1, bytes: 1500e6, upload: 5e6, fade: true };
    this.mem = 1;
    this.bytes = 0;
    this.v = new THREE.Vector3();
    this.at = null;
    this.fr = new THREE.Frustum();
    this.last = 0;
    this.stats = {
      tris: 0,
      cells: 0,
      bytes: 0,
      idle: 0,
      built: 0,
      dropped: 0,
      buildMs: 0,
      uploadMs: 0,
      eventMs: 0,
      maxMs: 0,
    };
    for (const [id, d] of props.defs)
      for (const lod of d.mid ? [0, d.mid, 1, 2] : [0, 1, 2])
        pool.request({ type: 'prop', prop: id, lod }, -1).promise.then(
          (r) => {
            const k = id + '|' + lod;
            if (!this.geo.has(k)) this.geo.set(k, r.mesh ? toGeometry(r.mesh) : null);
          },
          () => {},
        );
  }
  /** cb(event, cell), see above. For systems that follow streamed cells (traffic, people...). */
  onCell(cb) {
    this.listeners.push(cb);
  }
  setQuality(q) {
    Object.assign(this.q, q);
  }

  // ------------------------------------------------------------------------------------------------ meshes
  /** Geometry of a prop. The workers make all of them at the start, whoever comes earlier builds it here. */
  propGeo(id, lod) {
    const k = id + '|' + lod;
    let g = this.geo.get(k);
    if (g !== undefined) return g;
    const d = this.props.defs.get(id);
    let m = null;
    if (d)
      try {
        m = buildProp(d, id, lod);
      } catch (e) {
        this.pool.report(`prop ${id}: ${e.stack || e}`);
      }
    else this.pool.report('unknown prop ' + id);
    g = m ? toGeometry(m) : null;
    this.geo.set(k, g);
    return g;
  }
  /** Group with the meshes and props of a worker result (landmarks). Coordinates are those of the module, move the group as you like. */
  toGroup(r, tx, tz, lod) {
    if (r.pad && !lod) this.addPad(r);
    const g = new THREE.Group();
    this.fill(g, r, lod, 0, 0, true);
    g.position.set(tx * TILE, 0, tz * TILE);
    g.userData = { tris: r.tris };
    this.extra.push(...g.children);
    return g;
  }
  /** Decks and walls of a landmark (world coordinates, see worker.js) belong to the lod 0 cells they stand in, so that walkers and people find them there. */
  addPad(r) {
    if (this.pads.has(r.pad)) return;
    const m = new Map(),
      at = (x, z) => {
        const i = Math.floor((x + HALF) / CELL),
          j = Math.floor((z + HALF) / CELL),
          k = ((j >> 1) * TILES + (i >> 1)) * 16 + (i & 1) + 2 * (j & 1);
        let v = m.get(k);
        if (!v) m.set(k, (v = { walks: [], blocks: [] }));
        return v;
      };
    for (const p of r.walks) {
      let x = 0,
        z = 0;
      for (const v of p) {
        x += v[0] / p.length;
        z += v[2] / p.length;
      }
      if (Number.isFinite(x + z)) at(x, z).walks.push(p);
    }
    for (const b of r.blocks) if (Number.isFinite(b.x + b.z)) at(b.x, b.z).blocks.push(b);
    this.pads.set(r.pad, m);
    for (const k of m.keys()) {
      const e = this.e.get(k);
      if (e?.told) {
        this.tell(e, 'hide');
        this.tell(e, 'show');
      }
    } // announced before: once more, now complete
  }
  furnish(e) {
    for (const [id, m] of this.pads) {
      const v = m.get(e.key);
      if (!v || e.pads?.has(id)) continue;
      (e.pads ||= new Set()).add(id);
      e.data.walks.push(...v.walks);
      e.data.blocks.push(...v.blocks);
    }
  }
  /** Makes the meshes of a result. dx, dz: origin of the tile relative to the group. Returns bytes of GPU memory. */
  fill(g, r, lod, dx, dz, keep) {
    const mats = this.app.materials;
    let bytes = 0;
    const put = (o, x, y, z, k) => {
        o.position.set(x, y, z);
        o.scale.setScalar(k);
        o.updateMatrix();
        o.matrixAutoUpdate = false;
        g.add(o);
      },
      free = freeArray;
    for (const [b, m] of Object.entries(r.meshes)) {
      if (b === 'glow' && !mats.glow) continue;
      const mat = mats[b] || mats.city,
        cast = b !== 'water' && b !== 'glow' && b !== 'wire';
      if (Array.isArray(m))
        for (const q of m) {
          const o = new THREE.Mesh(chunkGeometry(q, keep), mat);
          o.name = q.g === q.i.length ? 'ground' : b;
          if (cast) o.layers.enable(1);
          o.userData.bytes = q.bytes;
          bytes += q.bytes;
          put(o, dx + q.o[0], q.o[1], dz + q.o[2], q.k);
        }
      else {
        const h = toGeometry(m),
          o = new THREE.Mesh(h, mat);
        let n = 0;
        for (const a of [...Object.values(h.attributes), h.index]) {
          n += a.array.byteLength;
          if (!keep) a.onUpload(free);
        }
        o.name = b;
        if (cast) o.layers.enable(1);
        o.userData.bytes = n;
        bytes += n;
        put(o, dx, 0, dz, 1);
      }
    }
    for (const [id, a] of Object.entries(r.inst)) {
      const geo = this.propGeo(id, lod);
      if (!geo) continue;
      const n = a.length / 6,
        d = this.props.defs.get(id),
        M = new Float32Array(n * 16),
        C = d.tint?.length ? new Float32Array(n * 3) : null,
        bb = geo.boundingBox;
      let x0 = Infinity,
        y0 = Infinity,
        z0 = Infinity,
        x1 = -Infinity,
        y1 = -Infinity,
        z1 = -Infinity,
        big = 0;
      for (let i = 0; i < n; i++) {
        const k = i * 6,
          j = i * 16,
          s = a[k + 4],
          c = Math.cos(a[k + 3]) * s,
          e = Math.sin(a[k + 3]) * s,
          x = a[k] + dx,
          y = a[k + 1],
          z = a[k + 2] + dz;
        M[j] = c;
        M[j + 2] = -e;
        M[j + 5] = s;
        M[j + 8] = e;
        M[j + 10] = c;
        M[j + 12] = x;
        M[j + 13] = y;
        M[j + 14] = z;
        M[j + 15] = 1;
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
        if (z < z0) z0 = z;
        if (z > z1) z1 = z;
        if (s > big) big = s;
        if (C) {
          const t = d.tint[(a[k + 5] >>> 0) % d.tint.length];
          C[i * 3] = ((t >> 16) & 255) / 255;
          C[i * 3 + 1] = ((t >> 8) & 255) / 255;
          C[i * 3 + 2] = (t & 255) / 255;
        }
      }
      const o = new THREE.InstancedMesh(geo, mats.city, 0);
      o.name = 'prop:' + id;
      o.count = n;
      o.instanceMatrix = new THREE.InstancedBufferAttribute(M, 16);
      if (C) o.instanceColor = new THREE.InstancedBufferAttribute(C, 3);
      o.material = forKind(mats.city, o);
      const R = (geo.boundingSphere.radius + geo.boundingSphere.center.length()) * big;
      o.boundingSphere = new THREE.Sphere(
        new THREE.Vector3((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2),
        Math.hypot(x1 - x0, y1 - y0, z1 - z0) / 2 + R,
      );
      o.boundingBox = new THREE.Box3(
        new THREE.Vector3(x0 - R, y0 - R, z0 - R),
        new THREE.Vector3(x1 + R, y1 + R, z1 + R),
      );
      if (d.cast !== false && (lod === 0 || (lod === 1 && (bb.max.y - bb.min.y) * big > 2.2))) o.layers.enable(1);
      o.userData = { m: M, c: C, bytes: M.byteLength + (C ? C.byteLength : 0) };
      bytes += o.userData.bytes;
      put(o, 0, 0, 0, 1);
    }
    return bytes;
  }

  // ------------------------------------------------------------------------------------------------ cells from request to picture
  /** The cell, asked for if it is not there. pr: smaller is more urgent. */
  want(tx, tz, lod, q, pr) {
    const key = (tz * TILES + tx) * 16 + (lod === 2 ? 8 : lod * 4 + q);
    let e = this.e.get(key);
    if (!e) {
      const rx = Math.floor((tx * TILE) / REGION),
        rz = Math.floor((tz * TILE) / REGION);
      e = {
        key,
        tx,
        tz,
        lod,
        q,
        g: null,
        data: null,
        dead: false,
        failed: false,
        state: WAIT,
        live: false,
        told: false,
        asked: false,
        events: 0,
        used: this.tick,
        seen: this.last,
        pr,
        bytes: 0,
        tris: 0,
        region: rz * 100 + rx,
        rx,
        rz,
        box: new THREE.Box3(),
        props: [],
        parts: [],
        side: null,
        req: null,
        raw: null,
        load: null,
      };
      this.e.set(key, e);
      const s = lod === 2 ? TILE : CELL,
        x = tx * TILE - HALF + (lod < 2 && q & 1 ? CELL : 0),
        z = tz * TILE - HALF + (lod < 2 && q & 2 ? CELL : 0);
      e.box.min.set(x, 0, z);
      e.box.max.set(x + s, 0, z + s);
      e.req = this.pool.request(
        { type: 'cell', tx, tz, lod, q, heights: !this.heights.has(`${tx}_${tz}`) },
        pr,
        key >> 4,
      );
      e.req.promise.then(
        (r) => this.arrive(e, r),
        () => {
          e.failed = true;
          e.seen = this.last;
          this.fails.set(key, (this.fails.get(key) || 0) + 1);
        },
      );
    } else if (e.state === WAIT && Math.abs(e.pr - pr) > 0.03) {
      e.pr = pr;
      e.req.setPriority(pr);
    }
    const k = key >> 4;
    if (lod < 2 && !this.nets.has(k)) {
      this.nets.set(k, null);
      this.pool.request({ type: 'net', tx, tz }, pr - 0.01, k).promise.then(
        (r) => this.nets.set(k, r.net),
        () => this.nets.delete(k),
      );
    }
    e.used = this.tick;
    e.seen = this.last;
    return e;
  }
  arrive(e, r) {
    e.req = null; // its promise holds the whole answer, that is every vertex array of the cell
    if (r.h)
      this.heights.set(
        `${e.tx}_${e.tz}`,
        new HeightField(r.h, 53, 10, e.tx * TILE - HALF - 10, e.tz * TILE - HALF - 10),
      );
    if (e.dead) return;
    e.data = {
      net: undefined,
      walks: r.walks,
      blocks: r.blocks,
      extra: r.extra,
      tris: r.tris,
      ms: r.ms,
      errors: r.errors,
    };
    e.raw = { meshes: r.meshes, inst: r.inst };
    e.tris = r.tris;
    e.state = HERE;
    this.work.push(e);
    this.stats.built++;
    for (const v of Object.values(r.ms || {})) this.stats.buildMs += v;
  }
  make(e) {
    const g = (e.g = new THREE.Group()),
      ox = e.rx * REGION - HALF,
      oz = e.rz * REGION - HALF;
    g.visible = false;
    g.position.set(ox, 0, oz);
    g.matrixAutoUpdate = false;
    g.updateMatrix();
    e.bytes = this.fill(g, e.raw, e.lod, e.tx * TILE - HALF - ox, e.tz * TILE - HALF - oz, false);
    e.raw = null;
    this.bytes += e.bytes;
    g.updateMatrixWorld(true);
    let y0 = Infinity,
      y1 = -Infinity;
    for (const o of g.children) {
      _b.copy(o.boundingBox || o.geometry.boundingBox).applyMatrix4(o.matrixWorld);
      y0 = Math.min(y0, _b.min.y);
      y1 = Math.max(y1, _b.max.y);
      if (o.isInstancedMesh) e.props.push(o);
      else {
        /* parts that reach out of their cell */ e.box.min.x = Math.min(e.box.min.x, _b.min.x);
        e.box.max.x = Math.max(e.box.max.x, _b.max.x);
        e.box.min.z = Math.min(e.box.min.z, _b.min.z);
        e.box.max.z = Math.max(e.box.max.z, _b.max.z);
      }
    }
    if (y0 > y1) y0 = y1 = 0;
    e.box.min.y = y0;
    e.box.max.y = y1;
    e.box.expandByVector(new THREE.Vector3(12, 0, 12));
    e.load = [...g.children];
  }
  /** Makes meshes and sends buffers until the time (ms) or the bytes of this frame are used up. */
  prepare(ms, bytes, all) {
    this.backlog = 0;
    const t0 = performance.now(),
      W = this.work,
      list = [],
      open = () => bytes > 0 && performance.now() - t0 < ms,
      send = () => {
        if (list.length) this.up.run(list);
        list.length = 0;
      };
    if (W.length > 1) W.sort((a, b) => a.pr - b.pr);
    for (let i = 0; i < W.length && open();) {
      const e = W[i];
      if (e.dead) {
        W.splice(i, 1);
        continue;
      }
      if (!all && e.used < this.tick - 30) {
        i++;
        continue;
      }
      if (e.lod < 2 && !(e.data.net = this.nets.get(e.key >> 4) || undefined)) {
        i++;
        continue;
      } // the street network of the tile is still on its way
      if (!e.load) this.make(e);
      while (e.load.length && bytes > 0) {
        const o = e.load.pop();
        list.push(o);
        bytes -= o.userData.bytes || 0;
      }
      send();
      if (!e.load.length) {
        e.load = null;
        e.state = READY;
        W.splice(i, 1);
      }
    }
    for (const e of W) if (e.used >= this.tick - 30) this.backlog++;
    while (this.extra.length && open()) {
      const o = this.extra.shift();
      if (!o.parent) continue;
      list.push(o);
      bytes -= o.userData.bytes || 1e5;
    }
    send();
    this.stats.uploadMs = performance.now() - t0;
  }
  tell(e, ev) {
    e.events++;
    this.events.push([ev, e]);
  }
  /** Listeners do real work with a new cell (lanes, people, tree shadows), so the events of many cells are spread over frames. Order is kept. */
  emit(ms) {
    const t0 = performance.now(),
      Q = this.events;
    let n = 0;
    while (n < Q.length && (!n || performance.now() - t0 < ms)) {
      const [ev, e] = Q[n++];
      e.events--;
      if (ev === 'show') {
        e.g.visible = true;
        if (!e.lod) this.furnish(e);
      }
      for (const l of this.listeners)
        try {
          l(ev, e);
        } catch (x) {
          this.pool.report(`onCell ${ev}: ${x.stack || x}`);
        }
      if (ev === 'show' && !e.told) {
        e.told = true;
        for (const o of e.g.children) o.matrixAutoUpdate = false;
        e.g.updateMatrixWorld(true);
        this.collect(e);
      }
    }
    Q.splice(0, n);
    this.stats.eventMs = performance.now() - t0;
  }
  collect(e) {
    e.kids = [...e.g.children];
    e.parts = e.kids.map((o) => ({
      o,
      base: e.guest ? o.material : forKind(o.material, o),
      mask: o.layers.mask,
      prop: !e.guest && o.isInstancedMesh && o.name.startsWith('prop:'),
      hard: false,
    }));
    if (e.guest) return;
    e.shade = [];
    for (const { o, mask, base } of e.parts) {
      o.material = o.userData.base = base;
      if (o.isInstancedMesh && !o.boundingSphere)
        o.boundingSphere = e.props.find((p) => p.instanceMatrix === o.instanceMatrix)?.boundingSphere || null;
      if (mask & 2) e.shade.push(caster(o));
    }
  }
  swap(a, b) {
    b.visible = false;
    this.swaps.push([a, b]);
  }
  guest(g) {
    const e = { g, guest: true, props: NONE, parts: NONE };
    this.collect(e);
    return e;
  }
  show(e) {
    e.g.parent = this.group;
    this.on.add(e);
  }
  unshow(e) {
    e.g.parent = null;
    this.on.delete(e);
  }
  /** Only cells in the picture are in the scene graph: walking through thousands of meshes behind the camera took as long as drawing the others. */
  sift(cam) {
    const C = this.group.children;
    let n = 0;
    C[n++] = this.pools.group;
    this.fr.setFromProjectionMatrix(
      _m.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse),
      cam.coordinateSystem,
      cam.reversedDepth,
    );
    for (const e of this.on) if (this.fr.intersectsBox(e.box)) C[n++] = e.g;
    C.length = n;
  }
  /** Steady cells keep only what the camera draws in the scene graph: their props come from the pools, the meshes are there for the shadows alone. */
  thin(e, on) {
    if (e.guest) return;
    e.g.children = on ? e.kids.filter((o) => o.layers.mask & 1) : e.kids;
  }
  /** How a cell is drawn: 'in' / 'out' while it changes, null = steady, 'off' = as it was built. solid: the ground does not take part (against the far terrain). */
  dress(e, side, solid) {
    e.side = side;
    for (const p of e.parts) {
      const o = p.o,
        m = side && side !== 'off' && !(solid && o.name === 'ground') ? this.fades.get(p.base, side) : p.base;
      p.hard = !m;
      o.material = !m ? p.base : solid && o.geometry.groups.length === 2 ? [p.base, m] : m;
      let mask = p.mask;
      if (side === 'out') mask &= ~2;
      else if (!side && p.prop) mask &= ~1;
      o.layers.mask = mask;
      o.visible = mask !== 0 && !(p.hard && side === 'in');
    }
    this.thin(e, !side);
  }
  unshade(e) {
    if (this.shade.cells.delete(e)) this.shade.version++;
  }
  drop(e) {
    if (e.dead) return;
    e.dead = true;
    e.req?.cancel();
    this.e.delete(e.key);
    if (!e.g) return;
    this.bytes -= e.bytes;
    this.unshade(e);
    this.on.delete(e);
    for (const o of e.kids || e.g.children)
      if (o.isInstancedMesh) o.dispose();
      else o.geometry.dispose();
    e.g.visible = false;
    e.g = null;
    e.parts = e.props = e.kids = e.shade = NONE;
    this.stats.dropped++;
  }

  // ------------------------------------------------------------------------------------------------ which level where
  select(cam, dt) {
    const c = cam.position,
      app = this.app,
      Q = this.q,
      gy = app.ground(c.x, c.z),
      alt = Math.max(0, c.y - (Number.isFinite(gy) ? gy : 0)),
      tan = Math.tan((cam.fov * Math.PI) / 360);
    // speed, for loading ahead. A jump of more than 1.5 km is a cut
    if (!this.at) this.at = c.clone();
    const jump = this.at.distanceTo(c) > 1500;
    if (jump || dt <= 0) {
      if (jump) this.v.set(0, 0, 0);
    } else this.v.lerp(_m1.copy(c).sub(this.at).divideScalar(dt), Math.min(1, dt * 6));
    this.at.copy(c);
    const speed = this.v.length();
    const lead = Math.min(0.8, 500 / Math.max(1, speed)),
      px = c.x + this.v.x * lead,
      pz = c.z + this.v.z * lead,
      zoom = Math.max(0.85, Math.min(1.9, 0.4663 / tan)),
      tele = zoom > 1.5 ? (1.5 + (zoom - 1.5) * 0.45) / zoom : 1; // tele: through a long lens the finer levels end earlier than the far one, their share of the picture is the most expensive
    this.scale = Q.scale * this.mem;
    const R0 = RANGE.lod0 * this.scale * Q.near,
      R1 = RANGE.lod1 * this.scale,
      R2 = RANGE.lod2 * this.scale * (1 + 0.2 * smooth(120, 900, alt)),
      slow0 = speed * 1.1 < R0,
      slow1 = speed * 1.1 < R1,
      slow2 = speed * 1.1 < R2,
      h = alt * 0.9;
    this.fr.setFromProjectionMatrix(
      _m.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse),
      cam.coordinateSystem,
      cam.reversedDepth,
    );
    const dist = (x, z, s) => Math.hypot(Math.max(x - c.x, 0, c.x - x - s), Math.max(z - c.z, 0, c.z - z - s), h),
      ahead = (x, z, s) => Math.hypot(Math.max(x - px, 0, px - x - s), Math.max(z - pz, 0, pz - z - s), h),
      ready = (e) => e && !e.dead && e.state === READY;
    const seen = (x, z, s, y) => {
      _b.min.set(x - 20, y - 60, z - 20);
      _b.max.set(x + s + 20, y + 260, z + s + 20);
      return this.fr.intersectsBox(_b);
    };
    const r = Math.ceil((R2 * Math.max(1, zoom)) / TILE) + 1,
      cx = Math.floor((c.x + HALF) / TILE),
      cz = Math.floor((c.z + HALF) / TILE);
    let wait = 0,
      later = 0,
      open = 0;
    for (let j = Math.max(0, cz - r); j <= Math.min(TILES - 1, cz + r); j++)
      for (let i = Math.max(0, cx - r); i <= Math.min(TILES - 1, cx + r); i++) {
        const k = j * TILES + i;
        if (!this.present.has(k)) continue;
        const x = i * TILE - HALF,
          z = j * TILE - HALF,
          d0 = dist(x, z, TILE);
        let t = this.t.get(k);
        if (d0 > R2 * 1.1 * Math.max(1, zoom)) continue;
        const y = app.coarse?.at(x + 250, z + 250) ?? 0,
          vis = seen(x, z, TILE, y),
          f = vis ? zoom : Math.min(1, zoom),
          d = d0 / f,
          a = Math.min(d, ahead(x, z, TILE) / f + 30);
        if (Math.min(d, a) > R2 && !(t && t.show.length && d < R2 * 1.1)) continue;
        if (!t)
          this.t.set(
            k,
            (t = {
              i,
              j,
              k,
              mode: 0,
              l2: null,
              q: [null, null, null, null],
              show: NONE,
              goal: NONE,
              next: 0,
              near: false,
              busy: false,
              hot: false,
              tick: 0,
            }),
          );
        t.tick = this.tick;
        t.hot = vis || d0 < 900;
        const far = vis ? 1 : 4,
          miss = () => {
            if (t.hot) wait++;
            else later++;
          };
        t.near = d < R1 * (vis ? tele : 1) * (t.near ? 1.1 : 1);
        const near = t.near && (slow1 || t.mode === 2);
        if (near) {
          let ok = true;
          const G0 = [];
          for (let q = 0; q < 4; q++) {
            const X = x + (q & 1) * CELL,
              Z = z + (q >> 1) * CELL,
              dq = dist(X, Z, CELL),
              sv = vis && seen(X, Z, CELL, y),
              fq = sv ? f : Math.min(1, zoom),
              e = dq / fq,
              back = sv ? 1 : 2.4,
              U = (t.q[q] ||= { 0: null, 1: null, w0: false });
            U.w0 = e < R0 * (sv ? tele : 1) * (U.w0 ? 1.15 : 1);
            const pull = U.w0 || ahead(X, Z, CELL) / fq < R0 * (sv ? tele : 1);
            U[0] = pull && slow0 ? this.want(i, j, 0, q, (0.35 + e / R0) * back) : this.peek(i, j, 0, q);
            const deep = ready(U[0]) && e < R0 * 0.7;
            U[1] = deep ? this.peek(i, j, 1, q) : this.want(i, j, 1, q, (e / R1) * back);
            const s = U.w0 && ready(U[0]) ? U[0] : ready(U[1]) ? U[1] : ready(U[0]) ? U[0] : null;
            if (!s) ok = false;
            G0.push(s);
            for (const w of [U.w0 && slow0 ? U[0] : null, deep ? null : U[1]])
              if (w && w.state !== READY && !w.failed) miss();
          }
          if (ok) {
            if (!same(G0, t.goal)) t.goal = G0;
            t.next = 2;
          } else if (ready(t.l2)) {
            t.goal = [t.l2];
            t.next = 1;
          } else if (t.show.length) {
            t.goal = t.show;
            t.next = t.mode;
          } else {
            t.goal = NONE;
            t.next = 0;
          }
          t.l2 = t.l2 && !t.l2.dead ? t.l2 : this.peek(i, j, 2, -1);
          if (!ok && t.mode !== 2 && !ready(t.l2) && d > R1 * 0.5) t.l2 = this.want(i, j, 2, -1, (0.3 + d / R2) * far);
        } else {
          t.l2 = slow2 || t.mode ? this.want(i, j, 2, -1, (0.2 + d / R2) * far) : this.peek(i, j, 2, -1);
          if (t.l2 && t.l2.state !== READY && !t.l2.failed) miss();
          if (ready(t.l2)) {
            t.goal = [t.l2];
            t.next = 1;
          } else if (t.show.length) {
            t.goal = t.show;
            t.next = t.mode;
          } else {
            t.goal = NONE;
            t.next = 0;
          }
        }
        if (t.mode) open++;
      }
    for (const [k, t] of this.t) {
      if (t.tick !== this.tick) {
        t.goal = NONE;
        t.next = 0;
        t.near = false;
      }
      if (t.next !== 2 && t.mode !== 2 && t.tick !== this.tick) t.q = [null, null, null, null];
      if (!same(t.goal, t.show)) {
        if (t.hot) wait++;
        else later++;
      } else if (!t.goal.length && !t.busy && t.tick !== this.tick) this.t.delete(k);
    }
    this.stats.cells = open;
    this.waiting = wait + this.extra.length + this.swaps.length + (this.fade ? 1 : 0);
    this.later = later;
    return jump;
  }
  peek(tx, tz, lod, q) {
    const e = this.e.get((tz * TILES + tx) * 16 + (lod === 2 ? 8 : lod * 4 + q));
    return e && !e.dead ? e : null;
  }

  // ------------------------------------------------------------------------------------------------ changes
  /** Collects what is ready to change and starts a common fade. Cells that are new to the picture are announced first. */
  begin(now, dur) {
    const list = [];
    for (const t of this.t.values()) {
      if (same(t.goal, t.show)) continue;
      const inner = t.next === 2 && t.mode === 2;
      let ok = true;
      const show = t.goal.slice();
      for (let i = 0; i < show.length; i++) {
        const e = show[i];
        if (t.show.includes(e) || e.told) continue;
        if (!e.asked) {
          e.asked = true;
          this.tell(e, 'show');
        }
        if (inner) show[i] = t.show[i];
        else ok = false;
      } // inside a tile the quadrants change one by one
      if (!ok || same(show, t.show)) continue;
      list.push({
        t,
        show,
        mode: t.next,
        ins: show.filter((e) => !t.show.includes(e)),
        outs: t.show.filter((e) => !show.includes(e)),
      });
    }
    if (!list.length && !this.swaps.length) return;
    this.fade = { t0: now, dur, step: 0, list, half: false };
    let m = false;
    for (const c of list) {
      const { t, ins, outs } = c,
        first = !t.show.length,
        last = !c.show.length;
      c.far = first ? 1 : last ? -1 : 0;
      for (const e of ins) {
        e.live = true;
        this.dress(e, 'in', first);
        this.show(e);
        this.shade.cells.add(e);
        this.shade.version++;
      }
      for (const e of outs) {
        this.pools.remove(e);
        this.dress(e, 'out', last);
        this.unshade(e);
      }
      t.show = c.show;
      t.mode = c.mode;
      t.busy = true;
      if (first) {
        this.maskData[t.k] = 255;
        m = true;
      }
    }
    for (const [a, b] of this.swaps.splice(0)) {
      const c = { outs: [this.guest(a)], ins: [this.guest(b)], far: 0 };
      for (const e of c.ins) {
        this.dress(e, 'in');
        e.g.visible = true;
      }
      for (const e of c.outs) this.dress(e, 'out');
      list.push(c);
    }
    if (m) this.mask.needsUpdate = true;
    this.advance(now);
  }
  advance(now) {
    const F = this.fade;
    if (!F) return;
    const k = F.dur > 0 ? Math.min(16, 1 + Math.floor(((now - F.t0) / F.dur) * 16)) : 16;
    if (k === F.step) return;
    F.step = k;
    this.fades.setShare(k / 16);
    let far = false;
    for (const c of F.list)
      if (c.far) {
        this.farData[c.t.k] = c.far > 0 ? (k < 16 ? k : 255) : k < 16 ? 128 + k : 0;
        far = true;
      }
    if (far) this.farTex.needsUpdate = true;
    if (k >= 8 && !F.half) {
      F.half = true;
      this.shade.version++;
      for (const c of F.list) {
        for (const e of c.ins) for (const p of e.parts) if (p.hard) p.o.visible = p.o.layers.mask !== 0;
        for (const e of c.outs) for (const p of e.parts) if (p.hard) p.o.visible = false;
      }
    }
    if (k < 16) return;
    let m = false;
    for (const c of F.list) {
      if (c.t) c.t.busy = false;
      for (const e of c.outs) {
        this.dress(e, 'off');
        e.g.visible = false;
        if (e.guest) continue;
        this.unshow(e);
        e.live = e.told = e.asked = false;
        this.tell(e, 'hide');
      }
      for (const e of c.ins) {
        this.dress(e, null);
        this.pools.add(e);
      }
      if (c.far < 0) {
        this.maskData[c.t.k] = 0;
        m = true;
      }
    }
    if (m) this.mask.needsUpdate = true;
    this.fade = null;
  }
  /** Frees what nobody needs: queued requests at once, finished cells when the memory is wanted (oldest first) or after two minutes. */
  tidy(dt, hurry) {
    const B = this.q.bytes,
      idle = [];
    let live = 0,
      spare = 0;
    for (const e of this.e.values()) {
      if (e.live) {
        live += e.bytes;
        continue;
      }
      if (e.failed) {
        if (this.last - e.seen > 3000 && (this.fails.get(e.key) || 0) < 3) this.drop(e);
        continue;
      }
      if (e.used >= this.tick - 12) {
        spare += e.bytes;
        continue;
      }
      if (e.told && !e.events) {
        e.told = e.asked = false;
        e.g.visible = false;
        this.tell(e, 'hide');
        continue;
      }
      if (e.events) continue; // announced, but the camera went elsewhere
      if (e.state !== READY) {
        if (e.state === WAIT ? !e.req.started : e.used < this.tick - 600) this.drop(e);
      } else {
        idle.push(e);
        spare += e.bytes;
      }
    }
    if (idle.length) {
      idle.sort((a, b) => a.seen - b.seen);
      for (const e of idle) {
        if (live + spare < B * 0.92 && spare < B * 0.28 && this.last - e.seen < 120000) break;
        spare -= e.bytes;
        this.drop(e);
      }
    }
    const want = hurry ? 1 : live > B ? 0.55 : live < B * 0.8 ? 1 : this.mem;
    if (hurry) this.mem = 1;
    this.mem += Math.max(-0.08 * dt, Math.min(0.03 * dt, want - this.mem));
    this.stats.bytes = this.bytes + this.pools.bytes;
    this.stats.idle = spare;
    if (this.heights.size > 1500)
      for (const k of this.heights.keys()) {
        const [a, b] = k.split('_').map(Number);
        if (!this.t.has(b * TILES + a)) {
          this.heights.delete(k);
          if (this.heights.size <= 1400) break;
        }
      }
    if (this.nets.size > 120)
      for (const k of this.nets.keys())
        if (!this.t.has(k)) {
          this.nets.delete(k);
          if (this.nets.size <= 100) break;
        }
  }
  /** Once per frame. hurry: a picture is being waited for (start, screenshots), no limits per frame. */
  update(cam, hurry = false) {
    if (!this.enabled) return;
    const now = performance.now(),
      dt = Math.min(0.25, (now - this.last) / 1000),
      app = this.app;
    this.last = now;
    if (app.frozen && !hurry) {
      cam.updateMatrixWorld();
      this.pools.update(cam);
      this.sift(cam);
      return;
    } // time stands still: nothing may change by itself
    this.tick++;
    cam.updateMatrixWorld();
    const Q = this.q;
    this.pool.drain(hurry ? 1e3 : 2);
    this.prepare(hurry ? 60 : 2.5, hurry ? 1e9 : Q.upload, hurry);
    this.select(cam, dt);
    this.emit(hurry ? 1e3 : 2.5);
    this.advance(now);
    if (!this.fade) this.begin(now, Q.fade && !hurry ? FADE * 1000 : 0);
    this.fades.sync();
    this.pools.update(cam);
    this.sift(cam);
    if (this.tick % 8 === 0 || hurry) this.tidy(dt * 8, hurry);
    this.pool.hold = this.backlog > 24;
    const ms = performance.now() - now;
    this.stats.maxMs = Math.max(this.stats.maxMs * 0.995, ms);
    this.stats.ms = ms;
  }
  /** Starts loading around the camera before the first frame. Nothing is shown or announced yet, the other systems are still being made. */
  preload(cam) {
    this.last = performance.now();
    this.tick++;
    cam.updateMatrixWorld();
    this.select(cam, 0);
  }
  heightAt(x, z) {
    const f = this.heights.get(`${Math.floor((x + HALF) / TILE)}_${Math.floor((z + HALF) / TILE)}`);
    return f ? f.at(x, z) : null;
  }
}
const _m1 = new THREE.Vector3(),
  same = (a, b) => {
    if (a === b) return true;
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
    return true;
  };
