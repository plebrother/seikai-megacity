// Does the page keep memory it no longer needs? Jumps through 12 distant places and then visits three of them again (about two minutes).
//   node verify/memory-test.mjs [--url "index.html?data=data"] [--q high] [--time 6] [--limit 3000] [--w 1600 --h 900] [--json out.json] [--map src/a.js=src/a.dev.js ...]
// Per place, after a garbage collection: JS heap and array buffers of the page, memory of the whole renderer process (page and build workers) and of the GPU
// process, geometries and textures in three.js, bytes of the tiles on the card, tiles shown, cells kept, tile requests that are still open.
// The renderer column leaves out what only the test itself costs: DevTools keeps a copy of everything that is fetched, up to 100 MB per worker (`copies`).
// Fails (exit 1) when a second visit needs clearly more than the first one, or when the renderer process ever exceeds --limit MB.
import fs from 'node:fs';
import { execFile } from 'node:child_process';
import { openPage } from '../tools/lib/page.mjs';
const A = process.argv.slice(2),
  o = { url: 'index.html', time: 9, limit: 3000, w: 1600, h: 900 },
  map = {};
for (let i = 0; i < A.length; i++)
  if (A[i] === '--map') {
    const [a, b] = A[++i].split('=');
    map[a] = b;
  } else if (A[i].startsWith('--')) o[A[i].slice(2)] = A[++i];
const PLACES = [
    // x, metres above the ground, z, yaw, pitch
    ['bay', 5200, 900, 15800, -28, -13],
    ['centre', -1250, 60, 5350, 26, -5],
    ['west', -9450, 60, 5150, -30, -12],
    ['tower', 2100, 220, 9000, -60, -14],
    ['danchi', 18600, 150, 4600, 0, -16],
    ['north', 1500, 120, -9000, 20, -14],
    ['port', 10600, 140, 15900, -50, -12],
    ['hills', -14600, 260, -14700, 120, -16],
    ['suburb', 19400, 90, -2800, 10, -14],
    ['river', 900, 90, 4300, -25, -12],
    ['farm', 12600, 120, -14200, 15, -16],
    ['old town', -5200, 60, 1200, 60, -10],
  ],
  again = ['tower', 'danchi', 'west'],
  route = [...PLACES, ...again.map((n) => PLACES.find((p) => p[0] === n))];
/** Private bytes of processes in MB, by id. */
const processes = (ids) =>
  new Promise((ok) =>
    execFile(
      'powershell',
      [
        '-NoProfile',
        '-Command',
        `Get-Process -Id ${ids.join(',')} -ErrorAction SilentlyContinue | ForEach-Object { "$($_.Id) $([int]($_.PrivateMemorySize64/1MB))" }`,
      ],
      { timeout: 20000 },
      (e, s) =>
        ok(
          new Map(
            String(s || '')
              .trim()
              .split(/\r?\n/)
              .map((l) => l.split(' ').map(Number)),
          ),
        ),
    ),
  );
/** Size of the memory pool of the renderer that holds the copies of DevTools, in MB. */
async function copies(all) {
  const ev = [],
    on = (d) => ev.push(...d.value);
  all.on('Tracing.dataCollected', on);
  try {
    await all.send('Tracing.start', {
      transferMode: 'ReportEvents',
      traceConfig: {
        includedCategories: ['disabled-by-default-memory-infra'],
        excludedCategories: ['*'],
        memoryDumpConfig: {},
      },
    });
    await all.send('Tracing.requestMemoryDump', { levelOfDetail: 'detailed' });
    const done = new Promise((r) => all.once('Tracing.tracingComplete', r));
    await all.send('Tracing.end');
    await done;
    return Math.max(
      0,
      ...ev
        .filter((e) => e.ph === 'v')
        .map(
          (e) =>
            parseInt(e.args.dumps?.allocators?.['partition_alloc/partitions/buffer']?.attrs?.size?.value || '0', 16) /
            1048576,
        ),
    );
  } catch {
    return 0;
  } finally {
    all.off('Tracing.dataCollected', on);
  }
}
const t0 = Date.now(),
  { page, logs, close } = await openPage(o.url + (o.q ? `${o.url.includes('?') ? '&' : '?'}q=${o.q}` : ''), {
    w: +o.w,
    h: +o.h,
    timeout: 240000,
    map,
  });
let bad = [];
try {
  const cdp = await page.context().newCDPSession(page),
    all = await page.context().browser().newBrowserCDPSession(),
    rows = [],
    pad = (v, n) => String(v).padStart(n),
    t1 = Date.now();
  await page.evaluate(() => {
    window.__app.paused = false;
  });
  console.log(
    'place       heap  buffers | renderer  +copies   GPU process (MB) | geometries textures | tiles MB  shown  cells  open',
  );
  for (const [i, [name, x, up, z, yaw, pitch]] of route.entries()) {
    await page.evaluate(
      ([x, up, z, yaw, pitch]) => {
        const a = window.__app;
        a.setView({ x, y: Math.max(0, a.ground(x, z)) + up, z, yaw, pitch, fov: 55 });
      },
      [x, up, z, yaw, pitch],
    );
    for (let k = 0, ok = 0; k < +o.time * 2 && ok < 3; k++) {
      await new Promise((r) => setTimeout(r, 500));
      ok = (await page.evaluate(() => window.__app.tiles.waiting)) ? 0 : ok + 1;
    } // until the picture is complete
    await cdp.send('HeapProfiler.collectGarbage');
    const { processInfo } = await all.send('SystemInfo.getProcessInfo'),
      ids = processInfo.filter((p) => p.type === 'renderer' || p.type === 'GPU'),
      [use, mem] = await Promise.all([cdp.send('Runtime.getHeapUsage'), processes(ids.map((p) => p.id))]),
      sum = (t) => ids.filter((p) => p.type === t).reduce((s, p) => s + (mem.get(p.id) || 0), 0);
    const g = await page.evaluate(() => {
      const a = window.__app,
        T = a.tiles;
      return {
        geo: a.renderer.info.memory.geometries,
        tex: a.renderer.info.memory.textures,
        gpu: Math.round((T.stats.bytes || 0) / 1048576),
        shown: T.stats.cells,
        cells: T.e ? T.e.size : T.t.size,
        open: T.waiting + (a.pool.pending || 0),
      };
    });
    const dev = Math.round(await copies(all)),
      r = {
        name,
        visit: i < PLACES.length ? 1 : 2,
        heap: Math.round(use.usedSize / 1048576),
        buffers: Math.round((use.backingStorageSize || 0) / 1048576),
        renderer: sum('renderer') - dev,
        copies: dev,
        gpuProcess: sum('GPU'),
        ...g,
      };
    rows.push(r);
    console.log(
      `${name.padEnd(9)}${pad(r.heap, 7)}${pad(r.buffers, 9)} |${pad(r.renderer, 9)}${pad(r.copies, 9)}${pad(r.gpuProcess, 14)}      |${pad(r.geo, 11)}${pad(r.tex, 9)} |${pad(r.gpu, 9)}${pad(r.shown, 7)}${pad(r.cells, 7)}${pad(r.open, 6)}`,
    );
  }
  for (const b of rows.filter((r) => r.visit === 2)) {
    const a = rows.find((r) => r.visit === 1 && r.name === b.name);
    for (const [k, slack] of [
      ['heap', 60],
      ['buffers', 80],
      ['renderer', 250],
      ['geo', 400],
      ['tex', 12],
    ])
      if (b[k] > a[k] * 1.25 + slack) bad.push(`${b.name}: ${k} ${a[k]} -> ${b[k]} on the second visit`);
  }
  const top = Math.max(...rows.map((r) => r.renderer));
  if (top > +o.limit) bad.push(`renderer process reached ${top} MB, limit ${o.limit}`);
  if (!top) bad.push('no process memory measured');
  console.log(bad.length ? 'FAIL\n  ' + bad.join('\n  ') : `ok: renderer process at most ${top} MB, nothing piles up`);
  console.log(
    `${((Date.now() - t1) / 1000).toFixed(0)} s, start-up ${((t1 - t0) / 1000).toFixed(0)} s with the wait for a free slot`,
  );
  if (o.json) fs.writeFileSync(o.json, JSON.stringify(rows, null, 1));
} finally {
  for (const l of [...new Set(logs)].slice(0, 6)) console.log(l.slice(0, 300));
  await close();
}
process.exitCode = bad.length ? 1 : 0;
