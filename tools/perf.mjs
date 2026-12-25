// Performance flight: a fixed path through the city in real time, about one minute.
//   node tools/perf.mjs [--url "index.html?data=data"] [--w 2560 --h 1440] [--q high] [--time 1] [--only low,turn] [--json out.json] [--shots dir]
//                       [--map src/a.js=src/a.dev.js ...]     --time 2: every leg takes twice as long, at half the speed
// Per leg of the path: frame interval (p50 / p95 / p99), main thread time per frame, GPU time, triangles, draw calls, hitches (frames whose main
// thread work exceeds 33 ms, or whose interval exceeds the median by 25 ms), what streaming did and how many frames showed unfinished ground nearby.
// The browser runs at 60 Hz: an interval of 16.7 ms means "fast enough", main thread and GPU time tell how much is left. Other programs on
// the same GPU make all numbers worse: compare runs made one after the other and look at "GPU load by others" below.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { openPage } from './lib/page.mjs';
/** Legs: [name, seconds, from, to], views are [x, y, z, yaw, pitch, fov], a height given as '+25' is above the ground. */
const LEGS = [
  ['arrive', 9, [5200, 1500, 15800, -28, -13, 50], [-800, 260, 9300, -10, -12, 50]], // fast descent from the bay to the centre
  ['centre', 8, [-800, 260, 9300, -10, -12, 50], [-1500, '+120', 5900, 8, -9, 55]], // over the business district
  ['low', 9, [-1500, '+45', 5900, 14, -4, 60], [-1250, '+45', 5350, 26, -3, 60]], // between the towers at 65 m/s
  ['turn', 5, [-1250, '+45', 5350, 26, -3, 60], [-1250, '+45', 5350, 386, -3, 60]], // full turn on the spot
  ['sprint', 7, [-1250, '+90', 5350, -100, -8, 55], [-9450, '+90', 5150, -80, -12, 55]], // 1.2 km/s across the city
  ['dense', 8, [-9450, '+90', 5150, -80, -12, 55], [-9950, '+40', 4850, -20, -8, 55]], // slow flight in the densest quarter
  ['suburb', 7, [18600, '+150', 4600, 0, -16, 50], [19400, '+80', 4100, 40, -14, 50]], // jump to the other end, then slow flight
  ['zoom', 4, [19400, '+400', 4100, -70, -9, 50], [19400, '+400', 4100, -70, -6, 14]], // telephoto
];
const smi = (q) => {
  try {
    return execFileSync('nvidia-smi', ['--query-gpu=' + q, '--format=csv,noheader,nounits'], {
      encoding: 'utf8',
      timeout: 8000,
    })
      .trim()
      .split(',')
      .map(Number);
  } catch {
    return [];
  }
};
/** Flies the path in an open page and prints the table. o: { time, only, shots, json }. */
export async function fly(page, o = {}) {
  const legs = LEGS.filter((l) => !o.only || o.only.split(',').includes(l[0])).map(([n, sec, ...v]) => [
      n,
      sec * +(o.time || 1),
      ...v,
    ]),
    out = [],
    before = smi('utilization.gpu,memory.used');
  const setup = await page.evaluate(() => {
    const a = window.__app,
      sh = a.pipe.sh,
      P = (window.__perf = { on: false });
    a.pipe.timing = true;
    if (sh) sh.sync = false; // 'shot' pages draw complete shadow maps every frame, the city does not
    const T = a.pipe.timer,
      gl = T.gl;
    T.poll = function () {
      while (this.wait.length && gl.getQueryParameter(this.wait[0][1], gl.QUERY_RESULT_AVAILABLE)) {
        const [k, q] = this.wait.shift(),
          ms = gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6;
        this.free.push(q);
        this.ms[k] = ms;
        if (P.on) {
          P.acc = (P.acc || 0) + ms;
          (P.part[k] ||= []).push(ms);
          if (k === 'post') {
            P.gpu.push(P.acc);
            P.acc = 0;
          }
        }
      }
    };
    const f = a.frame.bind(a);
    a.frame = (dt) => {
      const now = performance.now();
      if (P.on) P.step(now);
      const t = performance.now();
      f(dt);
      const c = performance.now() - t;
      if (P.on) {
        if (P.last) P.iv.push(now - P.last);
        P.last = now;
        P.cpu.push(c);
        const r = a.renderer.info.render;
        P.tris.push(r.triangles);
        P.calls.push(r.calls);
        P.bare += P.unfinished() ? 1 : 0;
      }
    };
    /** A tile closer than 250 m that is not shown in its near form. */
    P.unfinished = () => {
      const c = a.camera.position;
      for (const t of a.tiles.t.values()) {
        const dx = Math.max(t.i * 500 - 24000 - c.x, 0, c.x - t.i * 500 + 23500),
          dz = Math.max(t.j * 500 - 24000 - c.z, 0, c.z - t.j * 500 + 23500);
        if (dx * dx + dz * dz < 62500 && c.y - a.ground(c.x, c.z) < 400 && t.mode !== 2) return true;
      }
      return false;
    };
    P.run = (leg) =>
      new Promise((ok) => {
        const [, sec, v0, v1] = leg,
          at = (v) => (typeof v[1] === 'string' ? [v[0], a.ground(v[0], v[2]) + +v[1].slice(1), ...v.slice(2)] : v),
          hts = [typeof v0[1] === 'string', typeof v1[1] === 'string'];
        Object.assign(P, { iv: [], cpu: [], gpu: [], tris: [], calls: [], part: {}, bare: 0, last: 0, acc: 0 });
        const s0 = JSON.parse(JSON.stringify(a.tiles.stats || {}));
        let start = 0;
        let yb = null;
        P.step = (now) => {
          start ||= now;
          const t = Math.min(1, (now - start) / (sec * 1000)),
            k = t * t * (3 - 2 * t),
            A0 = at(v0),
            B0 = at(v1),
            m = A0.map((q, i) => q + (B0[i] - q) * k);
          if (hts[0] && hts[1]) {
            const y = a.ground(m[0], m[2]) + +v0[1].slice(1) + (+v1[1].slice(1) - +v0[1].slice(1)) * k;
            yb = yb === null ? y : yb + (y - yb) * 0.1;
            m[1] = yb;
          }
          a.setView({ x: m[0], y: m[1], z: m[2], yaw: m[3], pitch: m[4], fov: m[5] });
          if (t >= 1) {
            P.on = false;
            a.paused = true;
            ok({
              iv: P.iv,
              cpu: P.cpu,
              gpu: P.gpu,
              tris: P.tris,
              calls: P.calls,
              part: P.part,
              bare: P.bare,
              s0,
              s1: JSON.parse(JSON.stringify(a.tiles.stats || {})),
              waiting: a.tiles.waiting,
              queue: a.pool.pending,
            });
          }
        };
        P.on = true;
        a.paused = false;
      });
    const gi = a.renderer.getContext(),
      e = gi.getExtension('WEBGL_debug_renderer_info');
    return {
      gpu: e ? gi.getParameter(e.UNMASKED_RENDERER_WEBGL) : '?',
      q: a.quality?.level,
      pr: a.settings.pixelRatio,
      buf: [gi.drawingBufferWidth, gi.drawingBufferHeight],
      workers: a.pool.ws?.length,
      timer: !!T.ext,
    };
  });
  console.log(
    `${setup.gpu}\n${setup.buf.join(' x ')} pixels, quality ${setup.q ?? '-'}, ${setup.workers} workers, GPU load by others ${before[0] ?? '?'} %, ${before[1] ?? '?'} MiB used before`,
  );
  const q = (a, p) => {
      if (!a.length) return 0;
      const s = [...a].sort((x, y) => x - y);
      return s[Math.min(s.length - 1, Math.floor(p * s.length))];
    },
    f = (v, n = 1) => v.toFixed(n).padStart(6),
    all = { iv: [], cpu: [], gpu: [], hit: 0, bare: 0 };
  console.log(
    'leg      fps | interval p50   p95   p99 | main p50   p95   max | gpu p50   p95 (shadow scene  post) | Mtris p50  p95 | calls p50  p95 | hitches  bare | MB geometry, built, waiting',
  );
  for (const leg of legs) {
    const r = await page.evaluate((l) => window.__perf.run(l), leg),
      med = q(r.iv, 0.5),
      hit = r.iv.filter((v, i) => v > med + 25 || r.cpu[i + 1] > 33).length,
      S = r.s1;
    all.iv.push(...r.iv);
    all.cpu.push(...r.cpu);
    all.gpu.push(...r.gpu);
    all.hit += hit;
    all.bare += r.bare;
    console.log(
      `${leg[0].padEnd(7)} ${f(
        (1000 * r.iv.length) /
          Math.max(
            1,
            r.iv.reduce((s, v) => s + v, 0),
          ),
        0,
      )}|        ${f(med)}${f(q(r.iv, 0.95))}${f(q(r.iv, 0.99))}|   ${f(q(r.cpu, 0.5))}${f(q(r.cpu, 0.95))}${f(Math.max(...r.cpu))}|  ${f(q(r.gpu, 0.5))}${f(q(r.gpu, 0.95))} (${['shadow', 'scene', 'post'].map((k) => f(q(r.part[k] || [0], 0.5))).join('')}) |   ${f(q(r.tris, 0.5) / 1e6)}${f(q(r.tris, 0.95) / 1e6)}|    ${f(q(r.calls, 0.5), 0)}${f(q(r.calls, 0.95), 0)}|  ${String(hit).padStart(6)}${String(r.bare).padStart(6)} | ${S.bytes ? (S.bytes / 1048576).toFixed(0) : '-'}, ${S.built !== undefined ? S.built - (r.s0.built || 0) : '-'}, ${r.waiting}+${r.queue}`,
    );
    out.push({
      leg: leg[0],
      ...Object.fromEntries(
        ['iv', 'cpu', 'gpu', 'tris', 'calls'].map((k) => [
          k,
          { p50: q(r[k], 0.5), p95: q(r[k], 0.95), p99: q(r[k], 0.99), max: r[k].length ? Math.max(...r[k]) : 0 },
        ]),
      ),
      hitches: hit,
      bare: r.bare,
      stats: S,
    });
    if (o.shots) {
      fs.mkdirSync(o.shots, { recursive: true });
      await page.screenshot({ path: `${o.shots}/${leg[0]}.png` });
    }
  }
  const mem = await page.evaluate(() => ({
      heap: performance.memory?.usedJSHeapSize / 1048576,
      geo: window.__app.renderer.info.memory.geometries,
      tex: window.__app.renderer.info.memory.textures,
      tiles: window.__app.tiles.stats,
      build: window.__app.pool.errors.slice(0, 5).map((e) => (typeof e === 'string' ? e : JSON.stringify(e))),
    })),
    after = smi('utilization.gpu,memory.used');
  console.log(
    `total: ${all.iv.length} frames, interval p50 ${q(all.iv, 0.5).toFixed(1)} p95 ${q(all.iv, 0.95).toFixed(1)} p99 ${q(all.iv, 0.99).toFixed(1)} ms, main p50 ${q(all.cpu, 0.5).toFixed(1)} p95 ${q(all.cpu, 0.95).toFixed(1)} ms, gpu p50 ${q(all.gpu, 0.5).toFixed(1)} p95 ${q(all.gpu, 0.95).toFixed(1)} ms, ${all.hit} hitches, ${all.bare} frames with bare ground nearby`,
  );
  console.log(
    `memory: JS heap ${mem.heap?.toFixed(0)} MB, ${mem.geo} geometries, ${mem.tex} textures, GPU memory of the whole machine ${before[1] ?? '?'} -> ${after[1] ?? '?'} MiB\ntiles: ${JSON.stringify(mem.tiles)}${mem.build.length ? '\nbuild errors: ' + mem.build.join('\n').slice(0, 800) : ''}`,
  );
  if (o.json) fs.writeFileSync(o.json, JSON.stringify({ setup, legs: out, mem }, null, 1));
  return out;
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const A = process.argv.slice(2),
    o = { w: 2560, h: 1440, url: 'index.html', time: 1 },
    map = [];
  for (let i = 0; i < A.length; i++)
    if (A[i] === '--map') map.push(A[++i].split('='));
    else if (A[i].startsWith('--')) o[A[i].slice(2)] = A[++i];
  const url = o.url + (o.q ? `${o.url.includes('?') ? '&' : '?'}q=${o.q}` : ''),
    t0 = Date.now(),
    { page, logs, close } = await openPage(url, { w: +o.w, h: +o.h, timeout: 240000, map: Object.fromEntries(map) });
  console.log(`start-up ${((Date.now() - t0) / 1000).toFixed(1)} s (with the wait for a free slot)`);
  try {
    await fly(page, o);
  } finally {
    for (const l of [...new Set(logs)].slice(0, 12)) console.log(l.slice(0, 500));
    await close();
    console.log(`${((Date.now() - t0) / 1000).toFixed(1)} s`);
  }
}
