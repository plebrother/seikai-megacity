// Runs the generator stages in order.
//   node gen/run.mjs [--from 40] [--to 60] [--only 90] [--build dir] [--base dir] [--data dir] [--region x0,z0,x1,z1]
// Stage files: gen/stages/NN-name.mjs exporting `async function run(ctx)`. At most four runs at a time on this machine, others wait.
import os from 'node:os';
try {
  os.setPriority(os.constants.priority[process.env.HEAVY_FIRST ? 'PRIORITY_NORMAL' : 'PRIORITY_LOW']);
} catch {
  /* keep the normal one */
}
import fs from 'node:fs';
import path from 'node:path';
import { makeCtx } from './lib/ctx.mjs';
import { slot } from '../tools/lib/slots.mjs';
const arg = (k, d) => {
  const i = process.argv.indexOf('--' + k);
  return i > 0 ? process.argv[i + 1] : d;
};
const only = arg('only'),
  from = +(only ?? arg('from', 0)),
  to = +(only ?? arg('to', 99)),
  reg = arg('region'),
  R = reg ? reg.split(',').map(Number) : null;
await slot('gen', 4, { onWait: () => console.log('waiting for a free generator slot') });
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => process.exit(1));
const ctx = makeCtx({
  build: arg('build', 'build'),
  base: arg('base', null),
  data: arg('data', 'public/data'),
  region: R && { x0: R[0], z0: R[1], x1: R[2], z1: R[3] },
});
for (const f of fs
  .readdirSync(new URL('./stages/', import.meta.url))
  .filter((f) => /^\d\d-.*\.mjs$/.test(f))
  .sort()) {
  const n = +f.slice(0, 2);
  if (n < from || n > to) continue;
  const t = performance.now();
  ctx.log('== stage', f);
  const m = await import(new URL('./stages/' + f, import.meta.url));
  await m.run(ctx);
  ctx.log(`== ${f} done in ${((performance.now() - t) / 1000).toFixed(1)}s`);
}
