// City-wide validation. Each verify/checks/<name>.mjs exports
//   export const title = '...'; export async function check({ build, data, ref, log }) -> { pass, metrics: {..}, failures: [{what, at:[x,z], value, limit}] }
// Every check runs in its own process, up to 5 at a time.   node verify/run.mjs [--only roads,rivers] [--build build] [--data public/data]
import os from 'node:os';
try {
  os.setPriority(os.constants.priority[process.env.HEAVY_FIRST ? 'PRIORITY_BELOW_NORMAL' : 'PRIORITY_LOW']);
} catch {
  /* keep the normal one */
}
import fs from 'node:fs';
import { fork } from 'node:child_process';
import { fileURLToPath } from 'node:url';
if (/^(--help|-h)$/.test(process.argv[2] || '')) {
  console.log(
    fs
      .readFileSync(fileURLToPath(import.meta.url), 'utf8')
      .split('\n')
      .filter((l) => l.startsWith('//'))
      .join('\n') +
      '\n// RUN_OUT=<file> writes the results there instead of build/verification.json; with --only the results of the other checks in that file are kept\n// checks: ' +
      fs
        .readdirSync(new URL('./checks/', import.meta.url))
        .map((f) => f.replace('.mjs', ''))
        .join(' '),
  );
  process.exit(0);
}
const arg = (k, d) => {
    const i = process.argv.indexOf('--' + k);
    return i > 0 ? process.argv[i + 1] : d;
  },
  dir = new URL('./checks/', import.meta.url);
if (process.env.CHECK) {
  const m = await import(new URL(process.env.CHECK, dir));
  const t = performance.now();
  let r;
  try {
    r = await m.check({
      build: arg('build', 'build'),
      data: arg('data', 'public/data'),
      ref: (n) => {
        const f = new URL(`../docs/reference/${n}.json`, import.meta.url);
        return fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : null;
      },
      log: (...a) => console.log(`   [${process.env.CHECK}]`, ...a),
    });
  } catch (e) {
    r = {
      pass: false,
      metrics: {},
      failures: [{ what: 'check crashed: ' + (e.stack || e).toString().split('\n').slice(0, 4).join(' ') }],
    };
  }
  process.send({ ...r, title: m.title, s: +((performance.now() - t) / 1000).toFixed(1) });
  process.exit(0);
}
const only = arg('only')?.split(','),
  L = fs.readdirSync(dir).filter((f) => f.endsWith('.mjs') && (!only || only.includes(f.replace('.mjs', '')))),
  out = {};
let i = 0;
await Promise.all(
  Array.from({ length: 5 }, async () => {
    while (i < L.length) {
      const f = L[i++];
      out[f] = await new Promise((ok) => {
        let r = null;
        const c = fork(fileURLToPath(import.meta.url), process.argv.slice(2), {
          env: { ...process.env, CHECK: f },
          execArgv: ['--max-old-space-size=12000'],
        });
        c.on('message', (m) => {
          r = m;
        });
        c.on('exit', () => ok(r || { pass: false, metrics: {}, failures: [{ what: 'process died' }] }));
      });
    }
  }),
);
let bad = 0;
for (const f of L) {
  const r = out[f];
  if (!r.pass) bad++;
  console.log(
    `${r.pass ? 'PASS' : 'FAIL'} ${f.replace('.mjs', '').padEnd(18)} ${r.s ?? '?'}s ${r.title || ''}\n     ${JSON.stringify(r.metrics)}`,
  );
  for (const q of (r.failures || []).slice(0, 6)) console.log('     -', JSON.stringify(q));
}
{
  const to = process.env.RUN_OUT || 'build/verification.json';
  let all = {};
  if (only)
    try {
      all = JSON.parse(fs.readFileSync(to, 'utf8'));
    } catch {
      /* first run */
    }
  for (const f of L) all[f] = { ...out[f], build: arg('build', 'build') };
  fs.writeFileSync(to, JSON.stringify(all, null, 1));
}
console.log(`\n${L.length - bad}/${L.length} checks pass`);
process.exitCode = bad ? 1 : 0;
