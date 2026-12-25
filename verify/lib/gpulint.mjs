// The search for faces in one plane, handed to the graphics card. Main thread: const gpu = await startGpu(); gpu.serve(worker) for every worker thread; gpu.close().
// Worker: job(tile, options, gpuSearch(parentPort)) of verify/tiles-kernel.mjs. Same results as coplanar() of core/lint.js.
import fs from 'node:fs';
import http from 'node:http';
import { chromium } from 'playwright-core';
import { checkPairs, coplanar } from '../../core/lint.js';
const STATE = `JSON.stringify({ fail: window.FAIL, lost: window.LOST, done: window.DONE, note: window.NOTE, asked: window.ASK, got: window.GOT, at: window.AT, now: Math.round(performance.now()), times: Object.fromEntries(Object.entries(window.TIMES || {}).map(([k, v]) => [k, Math.round(v)])) })`;
export async function startGpu({ patience = 60000 } = {}) {
  const queue = [],
    idle = [],
    open = new Map();
  let n = 0,
    dead = null,
    sent = 0,
    lost = 0,
    closing = false,
    heard = 0;
  const give = (r, j) => {
    sent++;
    j.gone = Date.now();
    const parts = j.parts;
    r.on('close', () => {
      if (!r.writableFinished && open.has(j.id) && !dead) {
        lost++;
        j.parts = parts;
        j.gone = 0;
        if (idle.length) give(idle.shift(), j);
        else queue.unshift(j);
      }
    });
    r.writeHead(200, { 'content-type': 'application/octet-stream', 'content-length': j.len });
    for (const p of j.parts) r.write(Buffer.from(p.buffer, p.byteOffset, p.byteLength));
    r.end();
    j.parts = null;
  };
  const s = http.createServer((q, r) => {
    const u = new URL(q.url, 'http://x');
    if (u.pathname === '/') r.writeHead(200, { 'content-type': 'text/html' }).end('<!doctype html><title>lint</title>');
    else if (u.pathname === '/page.js')
      r.writeHead(200, { 'content-type': 'text/javascript' }).end(
        fs.readFileSync(new URL('./gpulint.page.js', import.meta.url)),
      );
    else if (u.pathname === '/job') {
      if (queue.length) give(r, queue.shift());
      else {
        idle.push(r);
        r.on('close', () => {
          const i = idle.indexOf(r);
          if (i >= 0) idle.splice(i, 1);
        });
      }
    } else if (u.pathname === '/done' || u.pathname === '/fail') {
      const L = [];
      q.on('data', (d) => L.push(d));
      q.on('end', () => {
        r.writeHead(200).end();
        const b = Buffer.concat(L);
        if (u.pathname === '/fail') {
          stop(b.toString().slice(0, 300));
          return;
        }
        const j = open.get(+u.searchParams.get('id'));
        if (!j) return;
        heard = Date.now();
        open.delete(j.id);
        j.back(
          u.searchParams.get('ok') === '1'
            ? new Uint32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength))
            : null,
        );
      });
    } else r.writeHead(404).end();
  });
  const stop = async (why) => {
    if (dead) return;
    dead = why;
    const list = [...open.values()]
      .map((j) => `${j.id}${j.gone ? ' given ' + Math.round((Date.now() - j.gone) / 1000) + ' s ago' : ' waits'}`)
      .slice(0, 6)
      .join(', ');
    Promise.race([page.evaluate(STATE), new Promise((ok) => setTimeout(ok, 3000, 'page does not answer'))])
      .catch((e) => e.message.split('\n')[0])
      .then((s) => console.log(`graphics card search stopped (${why}); jobs: ${list}; page: ${s}`));
    for (const j of open.values()) j.back(null);
    open.clear();
    queue.length = 0;
  };
  await new Promise((ok) => s.listen(0, '127.0.0.1', ok));
  const exe = [
      'C:/Program Files/Google/Chrome/Application/chrome.exe',
      'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    ].find((p) => fs.existsSync(p)),
    b = await chromium.launch({
      executablePath: exe,
      headless: true,
      args: [
        '--enable-gpu',
        '--ignore-gpu-blocklist',
        '--force_high_performance_gpu',
        '--enable-unsafe-webgpu',
        '--disable-gpu-watchdog',
      ],
    }),
    page = await b.newPage();
  page.on('crash', () => stop('page crashed'));
  b.on('disconnected', () => {
    if (!closing) stop('browser closed');
  });
  await page.goto(`http://127.0.0.1:${s.address().port}/`);
  const card = await page.evaluate(async () => (await import('/page.js')).start());
  const guard = setInterval(() => {
    const now = Date.now();
    let first = Infinity;
    for (const j of open.values()) first = Math.min(first, j.born);
    if (open.size && now - Math.max(first, heard) > patience) stop('no answer within ' + patience / 1000 + ' s');
  }, 5000);
  guard.unref();
  /** m: what packed() returns -> numbers of the triangles of every candidate pair, null when the card could not do it. */
  const run = (m, minArea, gap) =>
    new Promise((back) => {
      if (dead) {
        back(null);
        return;
      }
      const H = new Uint32Array(8),
        F = new Float32Array(H.buffer),
        id = ++n;
      H[0] = id;
      H[1] = m.first.length;
      H[2] = m.ids.length;
      F[3] = minArea;
      F[4] = gap;
      if (!m.ids.length) {
        back(new Uint32Array(0));
        return;
      }
      const parts = [H, m.pos, m.ids, m.first],
        j = { id, born: Date.now(), parts, len: parts.reduce((t, p) => t + p.byteLength, 0), back };
      open.set(id, j);
      if (idle.length) give(idle.shift(), j);
      else queue.push(j);
    });
  return {
    card,
    run,
    state: () => page.evaluate(STATE),
    stats: () => ({ sent, lost, waiting: queue.length, dead }),
    serve(w) {
      w.on('message', async (q) => {
        if (q?.gpu === undefined) return;
        const p = await run(q, q.minArea, q.gap);
        w.postMessage({ gpu: q.gpu, pairs: p });
      });
    },
    async close() {
      closing = true;
      clearInterval(guard);
      for (const r of idle.splice(0)) r.writeHead(204).end();
      await b.close().catch(() => {});
      s.closeAllConnections?.();
      s.close();
    },
  };
}
/** Collects what the card needs of the meshes of a tile: corners (nine numbers) and colour/material of every triangle that is not smaller than minArea. first = first triangle of each mesh, orig = its number there. The arrays are used again for the next tile. */
export class Pack {
  constructor() {
    this.pos = new Float32Array(9 << 18);
    this.ids = new Uint32Array(1 << 18);
    this.orig = new Uint32Array(1 << 18);
    this.clear();
  }
  clear() {
    this.n = 0;
    this.first = [];
    return this;
  }
  grow(n) {
    if (n <= this.ids.length) return;
    const c = Math.max(n, this.ids.length * 2);
    for (const [k, w] of [
      ['pos', 9],
      ['ids', 1],
      ['orig', 1],
    ]) {
      const a = new this[k].constructor(c * w);
      a.set(this[k].subarray(0, this.n * w));
      this[k] = a;
    }
  }
  add(m, minArea) {
    const P = m.pos,
      I = m.idx,
      C = m.col,
      T = m.mat,
      lim = (1.98 * minArea) ** 2;
    this.grow(this.n + I.length / 3);
    const { pos, ids, orig } = this;
    let n = this.n;
    this.first.push(n);
    for (let i = 0; i < I.length; i += 3) {
      const v = I[i],
        a = v * 3,
        b = I[i + 1] * 3,
        c = I[i + 2] * 3,
        x = P[a],
        y = P[a + 1],
        z = P[a + 2],
        bx = P[b],
        by = P[b + 1],
        bz = P[b + 2],
        cx = P[c],
        cy = P[c + 1],
        cz = P[c + 2],
        x1 = bx - x,
        y1 = by - y,
        z1 = bz - z,
        x2 = cx - x,
        y2 = cy - y,
        z2 = cz - z,
        nx = y1 * z2 - z1 * y2,
        ny = z1 * x2 - x1 * z2,
        nz = x1 * y2 - y1 * x2;
      if (!(nx * nx + ny * ny + nz * nz >= lim)) continue;
      const o = n * 9;
      pos[o] = x;
      pos[o + 1] = y;
      pos[o + 2] = z;
      pos[o + 3] = bx;
      pos[o + 4] = by;
      pos[o + 5] = bz;
      pos[o + 6] = cx;
      pos[o + 7] = cy;
      pos[o + 8] = cz;
      const g = v * 4;
      ids[n] = (T[g] << 24) ^ (C[g] << 16) ^ (C[g + 1] << 8) ^ C[g + 2];
      orig[n++] = i / 3;
    }
    this.n = n;
  }
  job() {
    return { pos: this.pos.slice(0, this.n * 9), ids: this.ids.slice(0, this.n), first: Uint32Array.from(this.first) };
  }
  /** Some of the triangles as a mesh for core/lint.js. */
  mesh(list) {
    const n = list.length,
      pos = new Float32Array(n * 9),
      idx = new Uint32Array(n * 3),
      col = new Uint8Array(n * 12),
      mat = new Uint8Array(n * 12);
    list.forEach((t, i) => {
      pos.set(this.pos.subarray(t * 9, t * 9 + 9), i * 9);
      const c = this.ids[t];
      for (let j = 0; j < 3; j++) {
        const k = i * 3 + j;
        idx[k] = k;
        mat[k * 4] = c >>> 24;
        col[k * 4] = (c >> 16) & 255;
        col[k * 4 + 1] = (c >> 8) & 255;
        col[k * 4 + 2] = c & 255;
      }
    });
    return { pos, idx, col, mat };
  }
  /** Pairs of the card (or null, when it could not answer) -> one result per mesh, the same as coplanar() of core/lint.js for the whole mesh. */
  results(p, o) {
    return this.first.map((a, k) => {
      const b = this.first[k + 1] ?? this.n,
        back = (r, list) => {
          for (const w of r.worst) {
            w.ta = this.orig[list[w.ta]];
            w.tb = this.orig[list[w.tb]];
          }
          return r;
        };
      if (!p) {
        const all = Array.from({ length: b - a }, (_, i) => a + i);
        return back(coplanar(this.mesh(all), o), all);
      }
      const at = new Map(),
        list = [],
        own = [],
        num = (t) => {
          let i = at.get(t);
          if (i === undefined) {
            at.set(t, (i = list.length));
            list.push(t);
          }
          return i;
        };
      for (let e = 0; e < p.length; e += 2) if (p[e] >= a && p[e] < b) own.push(num(p[e]), num(p[e + 1]));
      return back(checkPairs(this.mesh(list), own, o), list);
    });
  }
}
/** Worker side: the search for verify/tiles-kernel.mjs. One tile at a time. */
export function gpuSearch(port) {
  const open = new Map(),
    P = new Pack();
  let n = 0;
  port.on('message', (q) => {
    if (q?.gpu === undefined) return;
    const f = open.get(q.gpu);
    open.delete(q.gpu);
    f(q.pairs);
  });
  return () => {
    let o = null;
    P.clear();
    return {
      take(L, opt) {
        o = opt;
        for (const m of L) P.add(m, opt.minArea);
      },
      async results() {
        if (!P.first.length) return [];
        const m = P.job(),
          id = ++n,
          p = await new Promise((ok) => {
            open.set(id, ok);
            port.postMessage({ gpu: id, ...m, minArea: o.minArea, gap: o.gap ?? 0.008 }, [m.pos.buffer, m.ids.buffer]);
          });
        return P.results(p, o);
      },
    };
  };
}
