// All checks of a finished world, many processes side by side, one summary.
//   node tools/accept.mjs --build build --data public/data [--jobs 5] [--only tiles,rail] [--skip memory] [--tiles 300] [--list 1]
// Output of every check: <build>/accept/<name>.txt; summary: <build>/accept/summary.txt. Exit code 1 when a check fails.
// Parts of one check (tiles-1, tiles-2 ...) run in their own processes. Pages of the city (zfight, memory) wait for a free page slot by themselves.
import fs from 'node:fs';
import os from 'node:os';
import { spawn } from 'node:child_process';
const arg = (k, d) => {
    const i = process.argv.indexOf('--' + k);
    return i > 0 ? process.argv[i + 1] : d;
  },
  B = arg('build', 'build'),
  D = arg('data', 'public/data'),
  out = B + '/accept',
  only = arg('only')?.split(','),
  skip = arg('skip')?.split(',') || [],
  jobs = +arg('jobs', 5),
  nt = +arg('tiles', 300);
const NODE = ['--max-old-space-size=12000'],
  w = ['--build', B],
  d = ['--data', D],
  wd = [...w, ...d],
  L = [],
  add = (name, file, a = [], o = {}) => L.push({ name, file, a, ...o });
for (const f of fs.readdirSync('verify/checks').filter((f) => f.endsWith('.mjs')))
  add('check-' + f.slice(0, -4), 'verify/run.mjs', ['--only', f.slice(0, -4), ...wd], {
    env: { RUN_OUT: `${out}/check-${f.slice(0, -4)}.json` },
  });
for (const s of ['relief', 'hydro', 'landuse', 'arterial', 'expressway', 'rail', 'street', 'urban'])
  add('stats-' + s, `verify/${s}-stats.mjs`, w);
add('coverage', 'verify/coverage.mjs');
add('water-geometry', 'verify/water-geometry.mjs', [...d, '--fuzz', '0']);
add('road-water', 'verify/road-water.mjs', w);
add('road-overlap', 'verify/road-overlap.mjs', w);
add('junctions', 'verify/junction-test.mjs', ['--n', '4000']);
const parts = Math.max(1, Math.round(nt / 40));
for (let k = 1; k <= parts; k++)
  add('tiles-' + k, 'verify/tiles.mjs', [...d, '--n', '40', '--seed', String(100 + k)], { keep: 6 });
for (let k = 1; k <= 3; k++)
  add('lots-' + k, 'verify/lots.mjs', [...w, '--n', '14', '--part', k + '/3', '--seed', '77'], {
    env: { GEN_THREADS: '5' },
  });
add('traffic-a', 'verify/traffic-test.mjs', [...d, '--at', '-860,4300', '--at', '-9450,4900', '--minutes', '5']);
add('traffic-b', 'verify/traffic-test.mjs', [
  ...d,
  '--at',
  '8200,11500',
  '--at',
  '19400,-3000',
  '--at',
  '11700,-1500',
  '--minutes',
  '5',
]);
add('railops', 'verify/railops-test.mjs', d);
add('boats', 'verify/boats.mjs', [...d, '--terrain', B + '/terrain.f32']);
add('airport-plan', 'verify/airport-plan.mjs');
add('airport-traffic', 'verify/airport-traffic.mjs');
add('skywalks', 'verify/skywalks-test.mjs', w);
add('footbridges', 'verify/footbridges-test.mjs', w);
add('waterfront', 'verify/waterfront-test.mjs', w);
add('parks', 'verify/parks-test.mjs', w);
add('countryside', 'verify/countryside-test.mjs', w);
add('streetscape', 'verify/streetscape-test.mjs', [...d, '--n', '60']);
add('streetlife', 'verify/streetlife-test.mjs', d);
add('piers', 'verify/piers-test.mjs', w);
add('memory', 'verify/memory-test.mjs', ['--url', `index.html?data=${D.replace(/^public\//, '')}`]);
const Q = L.filter(
  (q) =>
    fs.existsSync(q.file) &&
    (!only || only.some((o) => q.name.startsWith(o))) &&
    !skip.some((o) => q.name.startsWith(o)),
);
if (arg('list')) {
  for (const q of Q) console.log(q.name.padEnd(20), 'node', q.file, q.a.join(' '));
  process.exit(0);
}
fs.mkdirSync(out, { recursive: true });
const R = [],
  t0 = Date.now(),
  sec = (t) => ((Date.now() - t) / 1000).toFixed(0);
let i = 0;
console.log(`${Q.length} checks, ${jobs} at a time, results in ${out}`);
const run = (q) =>
  new Promise((ok) => {
    const t = Date.now(),
      f = fs.createWriteStream(`${out}/${q.name}.txt`),
      c = spawn(process.execPath, [...NODE, q.file, ...q.a], { env: { GEN_THREADS: '4', ...process.env, ...q.env } });
    c.stdout.pipe(f, { end: false });
    c.stderr.pipe(f, { end: false });
    const stop = setTimeout(() => c.kill(), 25 * 60000);
    c.on('close', (code) => {
      clearTimeout(stop);
      f.end(() =>
        ok({ name: q.name, code, s: sec(t), text: fs.readFileSync(`${out}/${q.name}.txt`, 'utf8'), keep: q.keep }),
      );
    });
  });
await Promise.all(
  Array.from({ length: Math.min(jobs, os.cpus().length) }, async () => {
    while (i < Q.length) {
      const r = await run(Q[i++]);
      R.push(r);
      const last =
        r.text
          .trim()
          .split('\n')
          .filter((l) => l.trim())
          .slice(-1)[0] || '';
      console.log(`${r.code ? 'FAIL' : 'ok  '} ${r.name.padEnd(20)} ${r.s.padStart(4)} s  ${last.slice(0, 200)}`);
    }
  }),
);
R.sort((a, b) => (a.name < b.name ? -1 : 1));
const bad = R.filter((r) => r.code);
fs.writeFileSync(
  out + '/summary.txt',
  `${R.length - bad.length}/${R.length} pass, ${sec(t0)} s\n\n` +
    R.map(
      (r) =>
        `${r.code ? 'FAIL' : 'ok  '} ${r.name} (${r.s} s)\n     ${r.text
          .trim()
          .split('\n')
          .filter((l) => l.trim())
          .slice(-(r.keep || (r.code ? 5 : 2)))
          .map((l) => l.slice(0, 260))
          .join('\n     ')}`,
    ).join('\n') +
    '\n',
);
console.log(
  `\n${R.length - bad.length}/${R.length} checks pass, ${sec(t0)} s; failed: ${bad.map((r) => r.name).join(', ') || 'none'}`,
);
process.exitCode = bad.length ? 1 : 0;
