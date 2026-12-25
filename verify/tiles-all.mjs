// The lint of verify/tiles.mjs over EVERY tile of a world (about 7200): coplanar overlaps of all layers, terrain through roads and lots, layer errors.
//   node verify/tiles-all.mjs --data public/data --out build/lint [--lods 0] [--step 1] [--threads 16] [--gpu 0|1]
// Up to 16 threads the search for overlaps runs on the graphics card (WebGPU in a headless Chrome or Edge, verify/lib/gpulint.mjs), without one or with --gpu 0 on the processor: same result. One thread is 1.5 times as fast with the card, five 1.2 times.
// With all threads busy the card saves nothing: two thirds of the work is the code that builds the houses and streets, and that needs the processor (220 tiles on an i9 laptop: 50 s with the card, 49 s without).
// Writes <out>/lod<..>.jsonl while it runs (a second start goes on where the first one stopped; --fresh 1 begins again) and <out>/lod<..>.md with the kinds of pairs, their size and places.
import os from 'node:os';
try {
  os.setPriority(os.constants.priority[process.env.HEAVY_FIRST ? 'PRIORITY_BELOW_NORMAL' : 'PRIORITY_LOW']);
} catch {
  /* keep the normal one */
}
import fs from 'node:fs';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';
// many workers share the helper threads of one process (compiler, memory); the usual four are far too few for them
if (isMainThread && !process.execArgv.some((a) => a.startsWith('--v8-pool-size'))) {
  const { spawnSync } = await import('node:child_process'),
    r = spawnSync(
      process.execPath,
      [
        `--v8-pool-size=${Math.max(4, os.cpus().length - 8)}`,
        ...process.execArgv,
        fileURLToPath(import.meta.url),
        ...process.argv.slice(2),
      ],
      { stdio: 'inherit' },
    );
  process.exit(r.status ?? 1);
}
if (!isMainThread) {
  const K = await import('./tiles-kernel.mjs'),
    search = workerData.gpu ? (await import('./lib/gpulint.mjs')).gpuSearch(parentPort) : undefined;
  await K.init(workerData);
  parentPort.on('message', async (k) => {
    if (typeof k !== 'string') return;
    /* an answer of the graphics card */ let r;
    try {
      r = await K.job(k, workerData, search);
    } catch (e) {
      r = {
        k,
        area: 0,
        pairs: 0,
        worst: [],
        poke: 0,
        lotPoke: 0,
        errors: [
          'thrown: ' +
            String(e.stack || e)
              .split('\n')
              .slice(0, 3)
              .join(' '),
        ],
      };
    }
    parentPort.postMessage(r);
  });
  parentPort.postMessage(null);
} else {
  const arg = (k, d) => {
      const i = process.argv.indexOf('--' + k);
      return i > 0 ? process.argv[i + 1] : d;
    },
    data = arg('data', 'public/data'),
    lods = arg('lods', '0'),
    out = arg('out', 'build/lint'),
    step = +arg('step', 1),
    world = JSON.parse(fs.readFileSync(data + '/world.json', 'utf8')),
    name = `${out}/lod${lods.replace(/,/g, '')}`,
    t0 = Date.now();
  fs.mkdirSync(out, { recursive: true });
  if (arg('fresh')) fs.rmSync(name + '.jsonl', { force: true });
  const had = fs.existsSync(name + '.jsonl')
      ? fs
          .readFileSync(name + '.jsonl', 'utf8')
          .split('\n')
          .filter((l) => l.endsWith('}'))
          .map((l) => JSON.parse(l))
      : [],
    seen = new Set(had.map((o) => o.k));
  // an order that jumps through the city: a run that is cut off is a fair sample of all of it
  const all =
      arg('tiles')?.split(',') ||
      world.tiles
        .map((k) => `${k % 96}_${Math.floor(k / 96)}`)
        .map((k, i) => [(i * 2654435761) % 4294967296, k])
        .sort((a, b) => a[0] - b[0])
        .map((q) => q[1])
        .filter((_, i) => i % step === 0),
    todo = all.filter((k) => !seen.has(k)),
    res = had.slice(),
    f = fs.openSync(name + '.jsonl', 'a');
  let next = 0,
    left = todo.length,
    last = 0;
  const report = () => {
    const K = new Map();
    let P = 0,
      A = 0,
      pk = 0,
      lp = 0,
      T = 0;
    const E = new Map();
    for (const o of res) {
      P += o.pairs;
      A += o.area;
      pk += o.poke;
      lp += o.lotPoke;
      if (o.pairs) T++;
      for (const e of o.errors) {
        const k = e.split('\n').slice(0, 2).join(' ').slice(0, 220);
        (E.get(k) || E.set(k, []).get(k)).push(o.k);
      }
      for (const w of o.worst) {
        if (!w.a) continue;
        const k =
            w.wa || w.wb
              ? [w.wa, w.wb]
                  .map((v) => v || '?')
                  .sort()
                  .join('  AND  ') +
                ` (${w.bucket} ${[w.a, w.b]
                  .map((v) => v.split(' ')[0])
                  .sort()
                  .join(', ')})`
              : `${w.bucket} ${[w.a, w.b].sort().join(' | ')}`,
          q = K.get(k) || { n: 0, a: 0, at: [] };
        q.n++;
        q.a += w.area;
        if (q.at.length < 5) q.at.push(`${o.k} (${w.at.join(', ')}) gap ${w.gap} lod ${w.lod}`);
        K.set(k, q);
      }
    }
    const L = [...K].sort((a, b) => b[1].a - a[1].a),
      txt = [
        `# Lint of ${res.length} of ${world.tiles.length} tiles of ${data}, lods ${lods}`,
        '',
        `${P} pairs, ${A.toFixed(1)} m2, in ${T} tiles; terrain above roads: ${pk} triangles in ${res.filter((o) => o.poke).length} tiles; lots pierced by terrain: ${lp}; kinds of layer errors: ${E.size}`,
        '',
        '## Kinds of pairs, largest area first',
        '',
        ...L.slice(0, 400).map(([k, q]) => `- ${q.n} x, ${q.a.toFixed(2)} m2: ${k}\n  - ${q.at.join('\n  - ')}`),
        '',
        '## Terrain above roads',
        '',
        ...res
          .filter((o) => o.poke)
          .sort((a, b) => b.pokeMax - a.pokeMax)
          .slice(0, 200)
          .map((o) => `- ${o.k}: ${o.poke} triangles, ${o.pokeMax} m at ${o.pokeAt}`),
        '',
        '## Lots pierced',
        '',
        ...res
          .filter((o) => o.lotPoke)
          .slice(0, 200)
          .map((o) => `- ${o.k}: ${o.lotPoke}`),
        '',
        '## Layer errors',
        '',
        ...[...E].map(([k, l]) => `- ${l.length} x ${k} (${l.slice(0, 5).join(', ')})`),
      ];
    fs.writeFileSync(name + '.md', txt.join('\n'));
    return txt[2];
  };
  const gpu =
    arg('gpu', +arg('threads', process.env.GEN_THREADS || 8) <= 16 ? '1' : '0') !== '0' && left
      ? await (await import('./lib/gpulint.mjs')).startGpu().catch((e) => {
          console.log('no graphics card for the search: ' + e.message.split('\n')[0].slice(0, 160));
          return null;
        })
      : null;
  if (gpu) console.log('search for overlaps on the graphics card: ' + gpu.card);
  const done = async () => {
    fs.closeSync(f);
    if (gpu) {
      const s = gpu.stats();
      console.log(
        'graphics card: ' +
          s.sent +
          ' jobs' +
          (s.lost ? ', ' + s.lost + ' sent again' : '') +
          (s.dead ? ', gave up: ' + s.dead : '') +
          (process.env.GPU_NOTE ? ' ' + (await gpu.state().catch((e) => e.message)) : ''),
      );
      await gpu.close();
    }
    if (process.env.GPU_NOTE) {
      const c = process.cpuUsage();
      console.log(
        `processor time ${((c.user + c.system) / 1e6).toFixed(0)} s for ${todo.length} tiles, ${((Date.now() - t0) / 1000).toFixed(0)} s by the clock`,
      );
    }
    console.log(`${res.length} tiles in ${((Date.now() - t0) / 60000).toFixed(1)} min: ${report()}  -> ${name}.md`);
    process.exit(res.some((o) => o.pairs || o.poke || o.lotPoke || o.errors.length) ? 1 : 0);
  };
  if (!left) done();
  console.log(`${todo.length} tiles to do, ${had.length} are done already`);
  const threads = Math.min(+arg('threads', process.env.GEN_THREADS || 8), left);
  for (let t = 0; t < threads; t++) {
    const w = new Worker(fileURLToPath(import.meta.url), {
      workerData: { data, lods: lods.split(',').map(Number), keep: 24, who: 1, gpu: !!gpu },
      resourceLimits: { maxOldGenerationSizeMb: 3000, maxYoungGenerationSizeMb: 256 },
    });
    const mine = new Set();
    gpu?.serve(w);
    w.on('error', (e) => {
      console.error('worker', e.message);
      for (const k of mine) {
        const r = {
          k,
          area: 0,
          pairs: 0,
          worst: [],
          poke: 0,
          pokeMax: 0,
          lotPoke: 0,
          errors: ['worker died: ' + e.message.slice(0, 120)],
          tris: {},
        };
        fs.writeSync(f, JSON.stringify(r) + '\n');
        res.push(r);
        left--;
      }
      mine.clear();
      if (left <= 0) done();
    });
    w.on('message', (r) => {
      if (r?.gpu !== undefined) return;
      if (r) {
        mine.delete(r.k);
        fs.writeSync(f, JSON.stringify(r) + '\n');
        res.push(r);
        left--;
        const p = res.length;
        if (p - last >= 250) {
          last = p;
          console.log(`${p} tiles, ${((Date.now() - t0) / 60000).toFixed(1)} min: ${report()}`);
        }
        if (left === 0) return done();
      }
      if (next < todo.length) {
        mine.add(todo[next]);
        w.postMessage(todo[next++]);
      }
    });
  }
}
