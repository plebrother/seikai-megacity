// Everything the maps show, loaded once per app: zone raster and picture, streets, main roads, rail, rivers. Missing files are left out.
import { WORLD, TILE, ZONE_LIST } from '../../core/constants.js';
const cache = new WeakMap(),
  S = WORLD.size,
  H = WORLD.half;
const ask = (msg, move = []) =>
  new Promise((ok, no) => {
    const w = new Worker(new URL('./map-worker.js', import.meta.url), { type: 'module' });
    w.onmessage = (e) => {
      w.terminate();
      e.data.error ? no(new Error(e.data.error)) : ok(e.data);
    };
    w.onerror = (e) => {
      w.terminate();
      no(new Error(e.message || 'map worker'));
    };
    w.postMessage(msg, move);
  });
const once = (app, key, f) => {
  let m = cache.get(app);
  if (!m) cache.set(app, (m = {}));
  return (m[key] ||= f());
};
export const hex = (c) => '#' + ((c >>> 0) & 0xffffff).toString(16).padStart(6, '0');
/** JSON of the data set, null when it is missing or broken. */
export const data = (app, name) => once(app, name, () => app.json(name).catch(() => null));

/** { ids, n, pic, at(x, z) } or null. ids: zone id per cell of the n x n raster, cleaned from specks. */
export const zoneMap = (app) =>
  once(app, 'zones', async () => {
    try {
      const png = await (await app.file('minimap.png')).blob(),
        c = app.coarse,
        heights = c?.d ? new Float32Array(c.d) : null,
        r = await ask(
          { type: 'zones', png, heights, hn: c?.n || 0, zones: ZONE_LIST.map((z) => [z.id, z.color]) },
          heights ? [heights.buffer] : [],
        );
      r.at = (x, z) => {
        const i = Math.floor(((x + H) / S) * r.n),
          j = Math.floor(((z + H) / S) * r.n);
        return i < 0 || j < 0 || i >= r.n || j >= r.n ? 0 : r.ids[j * r.n + i];
      };
      return r;
    } catch (e) {
      console.warn('[map] no zone map:', e.message);
      return null;
    }
  });
/** Picture of all streets (white on transparent), or null. Heavy, asked for only when a map needs it. */
export const streetMap = (app) =>
  once(app, 'streets', async () => {
    try {
      return (await ask({ type: 'streets', png: await (await app.file('ground.png')).blob() })).pic;
    } catch {
      return null;
    }
  });

/**
 * Streets as vectors for close views, read tile by tile from the city data in a worker of their own.
 *   get(i, j) -> [Path2D wide, middle, narrow], undefined while not loaded     want([[i, j]...]) loads these, in this order, and forgets older wishes
 *   info(i, j) -> { names, spots } street names and public places of a loaded tile (see map-worker.js)
 *   onload() is called when tiles have arrived
 */
export const streetTiles = (app) =>
  once(app, 'tiles', () => {
    const N = Math.round(S / TILE),
      have = new Map(),
      infos = new Map(),
      busy = new Set(),
      there = Array.isArray(app.world?.tiles) ? new Set(app.world.tiles) : null;
    let queue = [],
      w = null,
      timer = 0,
      told = false;
    const arch = Array.isArray(app.world?.archetypes) ? app.world.archetypes : [],
      api = { info: (i, j) => infos.get(j * N + i), onload: [], get: (i, j) => have.get(j * N + i), want };
    const path = (a) => {
      const p = new Path2D();
      for (let i = 0; i < a.length;) {
        const n = a[i++];
        for (let k = 0; k < n; k++, i += 2) k ? p.lineTo(a[i], a[i + 1]) : p.moveTo(a[i], a[i + 1]);
      }
      return p;
    };
    const tell = () => {
      timer ||= setTimeout(() => {
        timer = 0;
        for (const f of api.onload) f();
      }, 150);
    };
    function done(k, v, info) {
      busy.delete(k);
      have.set(k, v);
      infos.set(k, info);
      if (have.size > 900) {
        const o = have.keys().next().value;
        have.delete(o);
        infos.delete(o);
      }
      tell();
      next();
    }
    function next() {
      if (queue.length && !w) {
        w = new Worker(new URL('./map-worker.js', import.meta.url), { type: 'module' });
        w.onmessage = (e) => {
          if (e.data.lines) done(e.data.key, e.data.lines.map(path), e.data);
        };
        w.onerror = () => {
          queue = [];
        };
      }
      while (busy.size < 6 && queue.length) {
        const k = queue.shift();
        if (have.has(k) || busy.has(k)) continue;
        busy.add(k);
        w.postMessage({
          type: 'tile',
          arch: told ? null : arch,
          key: k,
          url: new URL(`${app.base}tiles/${k % N}_${Math.floor(k / N)}.skt`, location.href).href,
        });
        told = true;
      }
    }
    function want(list) {
      queue = [];
      for (const [i, j] of list) {
        const k = j * N + i;
        if (i < 0 || j < 0 || i >= N || j >= N || have.has(k) || busy.has(k)) continue;
        if (there && !there.has(k)) have.set(k, []);
        else queue.push(k);
      }
      next();
    }
    return api;
  });

const num = Number.isFinite,
  xz = (q) => (Array.isArray(q) ? [q[0], q[q.length - 1]] : [q?.x, q?.z]);
const line = (path, pts) => {
  let on = false;
  for (const q of pts || []) {
    const [x, z] = xz(q);
    if (!num(x) || !num(z)) {
      on = false;
      continue;
    }
    if (on) path.lineTo(x, z);
    else path.moveTo(x, z);
    on = true;
  }
};
/** Vector layers as Path2D in world metres: { express, ramps, roads, bridges, rail: [{ path, color, kind }], water, lakes }. */
export const vectors = (app) =>
  once(app, 'vectors', async () => {
    const [mj, rl, rv] = await Promise.all([
        data(app, 'majors.json'),
        data(app, 'rail.json'),
        data(app, 'rivers.json'),
      ]),
      v = {
        express: new Path2D(),
        ramps: new Path2D(),
        roads: new Path2D(),
        bridges: new Path2D(),
        rail: [],
        water: new Path2D(),
      };
    for (const e of Array.isArray(mj) ? mj : [])
      if (e?.st !== 'T')
        line(e.cls === 0 ? v.express : e.cls === 1 ? v.ramps : e.st === 'B' ? v.bridges : v.roads, e?.p);
    for (const l of Array.isArray(rl?.lines) ? rl.lines : []) {
      const path = new Path2D();
      line(path, l.pts);
      if (l.closed) path.closePath();
      v.rail.push({ path, color: hex(l.color || 0x5a6b82), kind: l.kind || 'main' });
    }
    for (const r of Array.isArray(rv?.rivers) ? rv.rivers : []) {
      // outline from the centre line and the width: crisp at any zoom
      const p = (r.pts || []).filter((q) => num(q?.x) && num(q?.z)),
        L = [],
        R = [];
      for (let i = 0; i < p.length; i += i < p.length - 1 ? Math.min(3, p.length - 1 - i) : 1) {
        const a = p[Math.max(0, i - 1)],
          b = p[Math.min(p.length - 1, i + 1)],
          dx = b.x - a.x,
          dz = b.z - a.z,
          l = Math.hypot(dx, dz) || 1,
          w = (num(p[i].w) ? p[i].w : 20) / 2;
        L.push([p[i].x + (dz / l) * w, p[i].z - (dx / l) * w]);
        R.push([p[i].x - (dz / l) * w, p[i].z + (dx / l) * w]);
      }
      if (L.length > 1) {
        line(v.water, [...L, ...R.reverse()]);
        v.water.closePath();
      }
    }
    for (const l of Array.isArray(rv?.lakes) ? rv.lakes : [])
      if (l?.poly?.length > 2) {
        // holes (land inside a moat) run the other way round than the outline
        const area = (p) => {
            let s = 0;
            for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
              const a = xz(p[j]),
                b = xz(p[i]);
              s += a[0] * b[1] - b[0] * a[1];
            }
            return s;
          },
          sg = Math.sign(area(l.poly)) || 1;
        line(v.water, l.poly);
        v.water.closePath();
        for (const h of l.holes || [])
          if (h?.length > 2) {
            line(v.water, Math.sign(area(h)) === sg ? h.slice().reverse() : h);
            v.water.closePath();
          }
      }
    return v;
  });
