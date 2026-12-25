// Build worker: loads tile files, runs the layers, packs the meshes for the graphics card. Answers come strictly in the order of the
// requests (pool.js counts on it); the file of a waiting request is fetched meanwhile. A worker needs 200 to 300 MB, so it keeps only a few tiles.
import { loadLayers, parseTile, tileView, buildCell, buildLandmark } from './build.js';
import { packMesh, buffers } from './worker.pack.js';
import { loadProps, buildProp } from './props.js';
import { loadRegistry } from '../buildings/index.js';
const cache = new Map(),
  keep = new Map();
let base = '/public/data/',
  world = null,
  ready = null,
  last = Promise.resolve();
function tile(k) {
  let p = cache.get(k);
  if (p) cache.delete(k);
  else {
    p = fetch(`${base}tiles/${k}.skt`)
      .then((r) => {
        if (!r.ok) throw new Error('tile ' + k);
        return r.arrayBuffer();
      })
      .then(parseTile);
    p.catch(() => cache.delete(k));
  }
  cache.set(k, p);
  if (cache.size > 5) cache.delete(cache.keys().next().value);
  return p;
}
/** City and ground geometry is packed straight from the arrays of the builder, everything else travels as it is. */
const packer = (near, origin) => (bucket, b, ground) =>
  world.pack !== false && (bucket === 'city' || bucket === 'ground')
    ? packMesh(
        { pos: b.pos, nor: b.nor, col: b.col, uv: b.uv, mat: b.mat4, idx: b.idx, nv: b.nv, ni: b.ni },
        near,
        origin,
        ground,
      )
    : b.finish();
function send(id, r) {
  const t = r.h ? [r.h.buffer] : [];
  for (const m of Object.values(r.meshes))
    t.push(
      ...(Array.isArray(m)
        ? buffers(m)
        : [m.pos.buffer, m.nor.buffer, m.col.buffer, m.uv.buffer, m.mat.buffer, m.idx.buffer]),
    );
  for (const a of Object.values(r.inst)) t.push(a.buffer);
  self.postMessage({ id, ...r }, t);
}
/** Landmarks give decks and walls in the coordinates of their pad. The city wants them where they stand. */
function onSite(r, l) {
  const c = Math.cos(l.yaw || 0),
    s = Math.sin(l.yaw || 0),
    X = (x, z) => l.x + x * c + z * s,
    Z = (x, z) => l.z - x * s + z * c,
    y = l.y || 0;
  r.walks = r.walks.map((p) => p.map((v) => [X(v[0], v[2]), v[1] + y, Z(v[0], v[2])]));
  r.blocks = r.blocks.map((b) => ({
    ...b,
    x: X(b.x, b.z),
    z: Z(b.x, b.z),
    yaw: (b.yaw || 0) + (l.yaw || 0),
    y0: b.y0 + y,
    y1: b.y1 + y,
  }));
  r.pad = l.id;
  return r;
}
async function work(q) {
  try {
    const [l, reg] = await ready;
    if (q.type === 'prop') {
      const d = (await loadProps()).defs.get(q.prop),
        m = d ? buildProp(d, q.prop, q.lod) : null;
      return self.postMessage(
        { id: q.id, mesh: m },
        m ? [m.pos.buffer, m.nor.buffer, m.col.buffer, m.uv.buffer, m.mat.buffer, m.idx.buffer] : [],
      );
    }
    if (q.type === 'landmark')
      return send(q.id, onSite(await buildLandmark(q.landmark, q.lod, { keep, pack: packer(true, null) }), q.landmark));
    const t = await tile(`${q.tx}_${q.tz}`);
    if (q.type === 'net') return self.postMessage({ id: q.id, net: { edges: t.meta.edges, nodes: t.meta.nodes } });
    const r = buildCell(tileView(t, q.lod, q.q, world.archetypes, q.env), l.layers, reg, {
      keep,
      pack: packer(q.lod === 0, [t.ox, 0, t.oz]),
      join: q.lod > 0 && world.pack !== false,
    });
    if (q.heights) r.h = t.h.d.slice();
    send(q.id, r);
  } catch (e) {
    self.postMessage({ id: q.id, failed: String(e.stack || e) });
  }
  for (const [k, b] of keep) if (b.capV > 1.2e6) keep.delete(k); // one giant cell must not cost every worker 100 MB for good
}
self.onmessage = async ({ data: q }) => {
  if (q.type === 'init') {
    base = q.base;
    world = q.world;
    ready = Promise.all([loadLayers(q.layers), loadRegistry()]);
    const [l, r] = await ready;
    self.postMessage({ type: 'ready', errors: [...l.errors, ...r.errors] });
    return;
  }
  if (q.type === 'cell' || q.type === 'net') tile(`${q.tx}_${q.tz}`).catch(() => {});
  last = last.then(() => work(q));
};
