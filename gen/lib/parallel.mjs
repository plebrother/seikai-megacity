// Data-parallel helper on worker threads.
//   const out = await parallel(new URL('./my-kernel.mjs', import.meta.url), jobs, { shared, threads })
// The kernel module exports `init(shared)` (optional) and `job(item, shared)` (may be async).
// Put big arrays into SharedArrayBuffers (see sharedCopy) and pass them in `shared`, never per job.
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import os from 'node:os';

export function sharedCopy(a) {
  const s = new a.constructor(new SharedArrayBuffer(a.byteLength));
  s.set(a);
  return s;
}
export const sharedArr = (T, n) => new T(new SharedArrayBuffer(n * T.BYTES_PER_ELEMENT));
/** Default thread count: leaves room for other runs and the desktop. */
export const THREADS = Math.max(2, Math.min(+process.env.GEN_THREADS || 6, os.cpus().length - 4));

export function parallel(kernelUrl, jobs, { shared = {}, threads = THREADS } = {}) {
  return new Promise((ok, fail) => {
    const res = new Array(jobs.length);
    let next = 0,
      left = jobs.length;
    if (!left) return ok(res);
    const ws = [];
    const stop = (e) => {
      for (const w of ws) w.terminate();
      e ? fail(e) : ok(res);
    };
    for (let t = 0; t < Math.min(threads, jobs.length); t++) {
      const w = new Worker(new URL(import.meta.url), {
        workerData: { kernel: String(kernelUrl), shared },
        resourceLimits: { maxOldGenerationSizeMb: 6000 },
      });
      ws.push(w);
      const feed = () => {
        if (next < jobs.length) {
          const i = next++;
          w.postMessage({ i, item: jobs[i] });
        }
      };
      w.on('message', (m) => {
        if (m.ready) return feed();
        if (m.err) return stop(new Error(m.err));
        res[m.i] = m.r;
        if (--left === 0) stop();
        else feed();
      });
      w.on('error', stop);
    }
  });
}
if (!isMainThread && workerData?.kernel) {
  const k = await import(workerData.kernel);
  if (k.init) await k.init(workerData.shared);
  parentPort.on('message', async ({ i, item }) => {
    try {
      parentPort.postMessage({ i, r: await k.job(item, workerData.shared) });
    } catch (e) {
      parentPort.postMessage({ err: e.stack || String(e) });
    }
  });
  parentPort.postMessage({ ready: 1 });
}
