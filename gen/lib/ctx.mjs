// Context handed to every generator stage: paths, artifact IO, logging.
import fs from 'node:fs';
import path from 'node:path';
import { HM, LU } from '../../core/constants.js';
import { HeightField, CellGrid } from '../../core/heightfield.js';
import { RoadGraph } from '../../core/graph.js';
import { encodePack, decodePack } from '../../core/pack.js';
/** Rename that waits a moment while another program reads the old file (Windows refuses it then). */
function move(a, b) {
  for (let i = 0; ; i++) {
    try {
      fs.renameSync(a, b);
      return;
    } catch (e) {
      if (i > 60 || !['EPERM', 'EBUSY', 'EACCES'].includes(e.code)) throw e;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50);
    }
  }
}

const TA = {
  f32: Float32Array,
  u8: Uint8Array,
  u16: Uint16Array,
  i16: Int16Array,
  u32: Uint32Array,
  f64: Float64Array,
  i32: Int32Array,
};
/** build = where artifacts are written; base = read from here when an artifact is missing in build (region runs of one district); several folders separated by commas are looked through in order. */
export function makeCtx({ build = 'build', base = null, data = 'public/data', region = null } = {}) {
  fs.mkdirSync(build, { recursive: true });
  fs.mkdirSync(data, { recursive: true });
  const W = (n) => path.join(build, n),
    L = base ? base.split(',') : [],
    B = (n) => {
      const p = W(n);
      if (!L.length || fs.existsSync(p)) return p;
      return L.map((d) => path.join(d, n)).find((q) => fs.existsSync(q)) ?? path.join(L[0], n);
    },
    t0 = performance.now();
  /** Writes to a temp file first, then renames, so readers never see half a file. */
  const put = (file, buf) => {
    const t = file + '.tmp' + process.pid;
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(t, buf);
    move(t, file);
  };
  const ctx = {
    build,
    base,
    data,
    region, // region: {x0,z0,x1,z1} or null. Stages may limit their work to it for quick tests
    log: (...a) => console.log(`[${((performance.now() - t0) / 1000).toFixed(1)}s]`, ...a),
    has: (n) => fs.existsSync(B(n)),
    path: B,
    put,
    /** typed array artifact; the type is the file extension: terrain.f32, zones.u8 ... */
    readArr(n) {
      const b = fs.readFileSync(B(n)),
        T = TA[n.split('.').pop()];
      return new T(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
    },
    writeArr(n, a) {
      put(W(n), Buffer.from(a.buffer, a.byteOffset, a.byteLength));
    },
    readJSON: (n) => JSON.parse(fs.readFileSync(B(n), 'utf8')),
    writeJSON: (n, o) => put(W(n), JSON.stringify(o)),
    readGraph: (n) => RoadGraph.decode(fs.readFileSync(B(n))),
    writeGraph: (n, g) => put(W(n), g.encode()),
    readPack: (n) => decodePack(fs.readFileSync(B(n))),
    writePack: (n, p) => put(W(n), encodePack(p)),
    writeData: (n, buf) => put(path.join(data, n), typeof buf === 'string' ? buf : buf),
    /** Per-tile data for runtime layers: items [{x,z,...}] land in tile.meta[key] of the tile containing (x,z).
     *  Cut long things into pieces of at most ~250 m. No change to the bake is needed. */
    writeExtras(key, items) {
      put(W(`extras_${key}.json`), JSON.stringify(items));
    },
    /** Global JSON for runtime systems: becomes <data>/<name>.json */
    writeGlobal(name, obj) {
      put(W(`global_${name}.json`), JSON.stringify(obj));
    },
    listBuild: () => [...new Set([...L.flatMap((d) => fs.readdirSync(d)), ...fs.readdirSync(build)])],
    /** true when the box touches the region of this run (always true for full runs) */
    inRegion: (x0, z0, x1 = x0, z1 = z0) =>
      !region || (x1 >= region.x0 && x0 <= region.x1 && z1 >= region.z0 && z0 <= region.z1),
    height(n = 'terrain.f32') {
      return new HeightField(ctx.readArr(n), HM.n, HM.res);
    },
    lu(n = 'zones.u8') {
      return new CellGrid(ctx.readArr(n), LU.n, LU.res);
    },
  };
  return ctx;
}
