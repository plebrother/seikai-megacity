// Generates the whole city again and makes it live only when everything went well.
//   node tools/rebuild.mjs [--name _new] [--trial 1] [--threads 12]      build into empty folders build/<name> + public/data<name>, then exchange them with the live world
//   node tools/rebuild.mjs --undo 1                                      the former world comes back (build/_old, public/data-old)
//   Afterwards every tile is looked at for faces in one plane (z fighting); houses that have some get another variant (tools/unflicker.mjs), works are moved by some centimetres (tools/shims.mjs), ground above a road is lowered (tools/unpoke.mjs), the changed tiles are baked and
//              looked at again (about 30 minutes more). --clean 0 leaves that out, for a quick look at a change of the generator.
//              node tools/rebuild.mjs --name <name> --only-clean 1 --trial 1 does only this for a world that exists already
//   --trial 1: do not exchange, look at the result with index.html?data=data<name>, later: node tools/rebuild.mjs --name <name> --swap 1
// Always from the first stage into an empty folder: files of two different runs in one folder give streets, rails and houses of two different worlds.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const arg = (k, d) => {
  const i = process.argv.indexOf('--' + k);
  return i > 0 ? process.argv[i + 1] : d;
};
process.chdir(path.join(path.dirname(fileURLToPath(import.meta.url)), '..'));
const name = arg('name', '_new'),
  B = 'build/' + name,
  D = 'public/data' + name;
if (!/^[\w-]+$/.test(name) || ['_old', '-old', '-v0', 'dev'].includes(name)) {
  console.error('unusable name', name);
  process.exit(2);
}
/** Windows keeps folders busy for a moment after a program has read them. */
const move = (a, b) => {
    for (let i = 0; ; i++)
      try {
        fs.renameSync(a, b);
        return;
      } catch (e) {
        if (i > 200) throw e;
        Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 100);
      }
  },
  clear = (d) => fs.rmSync(d, { recursive: true, force: true, maxRetries: 20, retryDelay: 200 }),
  files = (d) =>
    fs
      .readdirSync(d, { withFileTypes: true })
      .filter((f) => f.isFile() && f.name !== 'rebuild.txt')
      .map((f) => f.name);
/** World in the folders b + d becomes the live one, the live one goes to b2 + d2. */
function exchange(b, d, b2, d2) {
  if (!fs.existsSync(d + '/world.json') || !files(b).includes('net.skt'))
    throw new Error(`no complete world in ${b} + ${d}`);
  clear(b2);
  clear(d2);
  fs.mkdirSync(b2, { recursive: true });
  for (const f of files('build')) move('build/' + f, `${b2}/${f}`);
  for (const f of files(b)) move(`${b}/${f}`, 'build/' + f);
  if (fs.existsSync('public/data')) move('public/data', d2);
  move(d, 'public/data');
}
if (arg('undo')) {
  exchange('build/_old', 'public/data-old', 'build/_undone', 'public/data-undone');
  clear('build/_old');
  clear('build/_undone');
  clear('public/data-undone');
  console.log('the former world is live again');
  process.exit(0);
}
/** No two faces of a house, or of a house and its neighbour, in one plane: found by the lint of all tiles, cured by another seed or a few centimetres (tools/unflicker.mjs). What is left belongs to streets and works: there one of the two faces moves by some centimetres (tools/shims.mjs). Ground that stands above a road is lowered (tools/unpoke.mjs). Lists: build/lint<name>. */
function clean() {
  const node = (a, mb = 8000, env = {}) => {
      const r = spawnSync(process.execPath, [`--max-old-space-size=${mb}`, ...a], {
        encoding: 'utf8',
        env: { HEAVY_FIRST: '1', ...process.env, ...env },
        maxBuffer: 1 << 28,
      });
      if (r.status !== 0 && !(a[0].startsWith('verify') && r.status === 1))
        throw new Error(`${a[0]} stopped with code ${r.status}: ${(r.stderr || '').slice(-400)}`);
      return r.stdout;
    },
    th = arg('lint-threads', String(Math.max(2, Math.round(os.cpus().length * 0.75)))),
    t0 = Date.now(),
    L = `build/lint${name}`;
  clear(L);
  let tiles = null,
    last = null,
    changed = false,
    pokes = 0;
  const lint = (out) => {
      node([
        'verify/tiles-all.mjs',
        '--data',
        D,
        '--out',
        out,
        '--lods',
        '0,1,2',
        '--threads',
        th,
        ...(tiles ? ['--tiles', tiles.join()] : ['--step', arg('lint-step', '1')]),
      ]);
      const f = `${out}/${fs.readdirSync(out).find((q) => q.endsWith('.jsonl'))}`,
        R = fs
          .readFileSync(f, 'utf8')
          .split('\n')
          .filter((l) => l.endsWith('}'))
          .map((l) => JSON.parse(l)),
        bad = R.filter((r) => r.pairs || r.poke),
        two = bad.filter((r) => r.pairs);
      pokes = bad.filter((r) => r.poke).length;
      console.log(
        `${out}: ${R.length} tiles, ${two.reduce((s, r) => s + r.pairs, 0)} pairs of faces in one plane, ${two.reduce((s, r) => s + r.area, 0).toFixed(1)} m2, in ${two.length} tiles; ground above a road in ${pokes} tiles (${((Date.now() - t0) / 60000).toFixed(1)} min)`,
      );
      tiles = bad.map((r) => r.k);
      last = f;
      return bad.length;
    },
    bake = (all) => {
      changed = !all;
      node(['gen/run.mjs', '--only', '90', '--build', B, '--data', D], 14000, all ? {} : { TILES_ONLY: '1' });
    };
  for (let k = 0; lint(`${L}/${k}`) && k < 3; k++) {
    const low = pokes
      ? node(['tools/unpoke.mjs', '--build', B, '--data', D, '--lint', last, '--apply', '1'], 6000)
      : '';
    if (low)
      console.log(
        '  ' +
          low
            .trim()
            .split('\n')
            .filter((l) => /terrain points|follow/.test(l))
            .join('\n  '),
      );
    const u = node(
        ['tools/unflicker.mjs', '--build', B, '--data', D, '--lint', last, '--threads', '10', '--apply', '1'],
        6000,
      ),
      m = /written: (\d+) lots/.exec(u);
    console.log(
      '  ' +
        u
          .trim()
          .split('\n')
          .filter((l) => /lots get|moved:|no clean/.test(l))
          .join('\n  '),
    );
    if ((!m || !+m[1]) && !/written/.test(low)) break;
    bake();
  }
  for (let k = 0; tiles.length && k < 3; k++) {
    const u = node(['tools/shims.mjs', '--build', B, '--data', D, '--lint', last, '--apply', '1'], 6000);
    console.log('  ' + u.trim().split('\n').slice(-2).join('\n  '));
    if (/, 0 shims,/.test(u)) break;
    bake();
    lint(`${L}/works${k}`);
  }
  if (changed) bake(true); // the far city, once
}
if (!arg('swap') && !arg('only-clean')) {
  clear(B);
  clear(D);
  fs.mkdirSync(B, { recursive: true });
  const t0 = Date.now(),
    log = fs.createWriteStream('build/rebuild.txt'),
    mem = Math.min(20000, Math.floor(os.totalmem() / 2 ** 21));
  console.log(`generating into ${B} + ${D}, about 10 to 20 minutes, log: build/rebuild.txt`);
  const code = await new Promise((ok) => {
    const c = spawn(
      process.execPath,
      [`--max-old-space-size=${mem}`, 'gen/run.mjs', '--from', '0', '--to', '99', '--build', B, '--data', D],
      {
        env: {
          GEN_THREADS: arg('threads', String(Math.max(2, Math.min(12, os.cpus().length >> 1)))),
          HEAVY_FIRST: '1',
          ...process.env,
        },
        stdio: ['ignore', 'pipe', 'pipe'],
      },
    );
    for (const s of [c.stdout, c.stderr]) {
      s.setEncoding('utf8');
      let rest = '';
      s.on('data', (t) => {
        log.write(t);
        const l = (rest + t).split('\n');
        rest = l.pop();
        for (const q of l) if (/== |rror|waiting/.test(q)) console.log(q.slice(0, 200));
      });
    }
    c.on('exit', ok);
  });
  log.end();
  if (code !== 0) {
    console.error(
      `stopped with code ${code} after ${((Date.now() - t0) / 60000).toFixed(1)} min; the live world is unchanged. Last lines are in build/rebuild.txt`,
    );
    process.exit(1);
  }
  console.log(`generated in ${((Date.now() - t0) / 60000).toFixed(1)} min`);
}
if (!arg('swap')) {
  if (arg('clean', '1') !== '0' || arg('only-clean')) clean();
  if (arg('trial')) {
    console.log(
      `not exchanged. Look at it with index.html?data=data${name}, make it live with: node tools/rebuild.mjs --name ${name} --swap 1`,
    );
    process.exit(0);
  }
}
exchange(B, D, 'build/_old', 'public/data-old');
clear(B);
console.log(
  'the new world is live; the former one is kept in build/_old and public/data-old (node tools/rebuild.mjs --undo 1 brings it back)',
);
