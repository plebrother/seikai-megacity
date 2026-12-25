// Builds the walking network off the main thread: tile files are read again here (the browser has them in its cache).
import { parseTile } from '../engine/build.js';
import { NavBuilder } from './pedestrians-nav.js';
const nav = new NavBuilder(),
  cache = new Map();
let base = '',
  fallback = null,
  present = null,
  chain = Promise.resolve();
const load = async (n) => {
  let r = await fetch(base + n);
  if (!r.ok && fallback) r = await fetch(fallback + n);
  if (!r.ok) throw new Error(n);
  return parseTile(await r.arrayBuffer());
};
function tile(x, z) {
  const k = z * 96 + x;
  if (x < 0 || z < 0 || x > 95 || z > 95 || (present && !present.has(k))) return Promise.resolve(null);
  let p = cache.get(k);
  if (!p) {
    p = load(`tiles/${x}_${z}.skt`).catch(() => null);
    cache.set(k, p);
    if (cache.size > 64) cache.delete(cache.keys().next().value);
  }
  return p;
}
const buffers = (l) => l.map((q) => q.P.buffer),
  slim = (l) =>
    l.map((q) => {
      const { bb, ...o } = q;
      void bb;
      return { ...o, P: q.P.slice() };
    });
async function work(q) {
  const key = q.tz * 96 + q.tx;
  if (q.type === 'tile') {
    const list = [];
    for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) list.push(tile(q.tx + i, q.tz + j));
    const near = (await Promise.all(list)).filter(Boolean),
      t = await tile(q.tx, q.tz);
    const r = t ? nav.tile(key, t, near) : { links: [], joins: [] },
      links = slim(r.links);
    self.postMessage({ type: 'tile', id: q.id, key, links, joins: r.joins }, buffers(links));
  } else if (q.type === 'cell') {
    const t = await tile(q.tx, q.tz);
    if (!t) return self.postMessage({ type: 'cell', id: q.id, key, q: q.q, none: true });
    const lu = t.A.lu;
    q.zone = lu ? lu[Math.floor((q.q & 1 ? 18 : 6) + (q.q & 2 ? 18 : 6) * 25)] : 0;
    const r = nav.cell(key, q);
    if (!r) return self.postMessage({ type: 'cell', id: q.id, key, q: q.q, none: true });
    r.links = slim(r.links);
    self.postMessage({ type: 'cell', id: q.id, key, q: q.q, ...r }, buffers(r.links));
  }
}
self.onmessage = ({ data: q }) => {
  if (q.type === 'init') {
    base = q.base;
    fallback = q.fallback;
    present = q.present;
    return;
  }
  chain = chain
    .then(() => work(q))
    .catch((e) =>
      self.postMessage({
        type: q.type,
        id: q.id,
        key: q.tz * 96 + q.tx,
        q: q.q,
        links: [],
        joins: [],
        none: q.type === 'cell',
        error: String(e.stack || e),
      }),
    );
};
