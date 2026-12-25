// Packs the finished city into one folder and one zip file that run on a Windows PC without installing anything (node.exe comes along; the browser of the PC shows the city).
//   node tools/release.mjs [--name SEIKAI-1.0] [--data public/data] [--out release] [--zip 0]
// The folder holds its own copy of the city data: whatever is generated later does not change it.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const arg = (k, d) => {
  const i = process.argv.indexOf('--' + k);
  return i > 0 ? process.argv[i + 1] : d;
};
process.chdir(path.join(path.dirname(fileURLToPath(import.meta.url)), '..'));
const name = arg('name', 'SEIKAI-1.0'),
  out = arg('out', 'release'),
  data = arg('data', 'public/data'),
  D = path.join(out, name),
  A = path.join(D, 'app'),
  t0 = Date.now();
if (!/^[\w.-]+$/.test(name)) throw new Error('unusable name ' + name);
if (fs.existsSync(D)) {
  console.error(`${D} is there already: choose another --name`);
  process.exit(2);
}
const put = (from, to = from) => {
  const f = path.join(A, to);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.cpSync(from, f, { recursive: true, dereference: true });
};
for (const f of [
  'index.html',
  'src',
  'core',
  'plan',
  'tools/serve.mjs',
  'node_modules/three/build/three.module.js',
  'node_modules/three/build/three.core.js',
  'node_modules/three/LICENSE',
])
  put(f);
put(data, 'public/data');
fs.writeFileSync(
  path.join(A, 'package.json'),
  JSON.stringify(
    { name: 'seikai-megacity', version: /\d[\d.]*\d/.exec(name)?.[0] || '1.0', private: true, type: 'module' },
    null,
    1,
  ),
);
fs.mkdirSync(path.join(D, 'runtime'));
fs.copyFileSync(process.execPath, path.join(D, 'runtime', 'node.exe'));
for (const f of fs.readdirSync('tools/release'))
  if (f !== 'node-license.txt') fs.copyFileSync('tools/release/' + f, path.join(D, f));
fs.writeFileSync(
  path.join(D, 'runtime', 'LICENSE.txt'),
  fs.readFileSync('tools/release/node-license.txt', 'utf8').replaceAll('{version}', process.version),
);
fs.copyFileSync('LICENSE', path.join(D, 'LICENSE.txt'));
fs.mkdirSync(path.join(D, 'pictures'));
for (const [d, re] of [
  ['docs/atlas', /\.jpg$/],
  ['shots/gallery', /^sheet_\d+\.jpg$/],
])
  if (fs.existsSync(d))
    for (const f of fs.readdirSync(d))
      if (re.test(f))
        fs.copyFileSync(
          path.join(d, f),
          path.join(D, 'pictures', d === 'docs/atlas' ? 'map_' + f : f.replace('sheet', 'city')),
        );
let n = 0,
  b = 0;
const walk = (d) => {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    const f = path.join(d, e.name);
    if (e.isDirectory()) walk(f);
    else {
      n++;
      b += fs.statSync(f).size;
    }
  }
};
walk(D);
console.log(`${D}: ${n} files, ${(b / 1e9).toFixed(2)} GB, ${((Date.now() - t0) / 1000).toFixed(0)} s`);
if (arg('zip', '1') !== '0') {
  const z = path.join(out, name + '.zip');
  fs.rmSync(z, { force: true });
  const r = spawnSync(
    path.join(process.env.SystemRoot || 'C:/Windows', 'System32/tar.exe'),
    ['-a', '-c', '-f', name + '.zip', name],
    { cwd: out, stdio: 'inherit' },
  );
  if (r.status) process.exit(1);
  console.log(`${z}: ${(fs.statSync(z).size / 1e6).toFixed(0)} MB, ${((Date.now() - t0) / 1000).toFixed(0)} s`);
}
