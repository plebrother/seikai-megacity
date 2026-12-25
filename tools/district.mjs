// Builds one district (or rectangle) into directories of its own, for working on street patterns, lots, parks, walkways...
//   node tools/district.mjs <name> --d 14            district id of plan/masterplan.js   (or --rect x0,z0,x1,z1 in metres)
//     [--from 40] [--to 90]  first and last stage   [--size 1400]  longest side in metres, around the densest part   [--keep]  do not clear old artifacts first
// Artifacts go to build/dev/<name>, everything missing there is read from build/. Look at it with
//   node tools/shot.mjs "index.html?data=dev/<name>" shots/<name>.png --cam ...      node tools/map.mjs out.png --build build/dev/<name> --rect ...
//   node verify/tiles.mjs --data public/dev/<name>
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { LU } from '../core/constants.js';
import * as P from '../plan/masterplan.js';
const A = process.argv,
  arg = (k, d) => {
    const i = A.indexOf('--' + k);
    return i > 0 ? A[i + 1] : d;
  },
  name = A[2];
if (!name || !/^[\w-]+$/.test(name)) {
  console.log('usage: node tools/district.mjs <name> --d <district id> | --rect x0,z0,x1,z1');
  process.exit(1);
}
let R = arg('rect')?.split(',').map(Number);
const size = +arg('size', 1400),
  id = +arg('d', 0),
  D = P.DISTRICTS.find((q) => q.id === id);
if (!R) {
  if (!D) {
    console.log('districts:');
    for (const d of P.DISTRICTS) console.log(' ', d.id, d.zh, d.zone, d.pat);
    process.exit(1);
  }
  const b = fs.readFileSync('build/district.u16'),
    u = new Uint16Array(b.buffer, b.byteOffset, b.byteLength / 2),
    n = LU.n;
  let sx = 0,
    sz = 0,
    c = 0,
    x0 = n,
    x1 = 0,
    z0 = n,
    z1 = 0;
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++)
      if (u[j * n + i] === id) {
        sx += i;
        sz += j;
        c++;
        x0 = Math.min(x0, i);
        x1 = Math.max(x1, i);
        z0 = Math.min(z0, j);
        z1 = Math.max(z1, j);
      }
  if (!c) {
    console.log('district', id, 'has no land in build/district.u16');
    process.exit(1);
  }
  const w = (v) => v * LU.res - 24000,
    cut = (a, b, m) => {
      const h = Math.min(size, w(b + 1) - w(a)) / 2,
        k = Math.max(w(a) + h, Math.min(w(b + 1) - h, w(m)));
      return [Math.round(k - h), Math.round(k + h)];
    },
    X = cut(x0, x1, sx / c),
    Z = cut(z0, z1, sz / c);
  R = [X[0], Z[0], X[1], Z[1]];
}
const build = `build/dev/${name}`,
  data = `public/dev/${name}`;
if (!A.includes('--keep'))
  for (const d of [build, data])
    if (
      fs.existsSync(d) &&
      path.resolve(d).startsWith(path.resolve(d.startsWith('build') ? 'build/dev' : 'public/dev') + path.sep)
    )
      fs.rmSync(d, { recursive: true });
console.log(D ? `${D.zh} ${D.zone} ${D.pat}` : 'rectangle', 'region', R.join(','));
const t0 = Date.now(),
  r = spawnSync(
    process.execPath,
    [
      '--max-old-space-size=8000',
      'gen/run.mjs',
      '--from',
      arg('from', '40'),
      '--to',
      arg('to', '90'),
      '--build',
      build,
      '--base',
      'build',
      '--data',
      data,
      '--region',
      R.join(','),
    ],
    { stdio: 'inherit' },
  );
const cx = (R[0] + R[2]) / 2,
  cz = (R[1] + R[3]) / 2;
console.log(
  `${((Date.now() - t0) / 1000).toFixed(0)}s. Data: ${data}. Overview: --cam "${cx},900,${R[3] + 500},0,-45,50"   middle: ${cx},${cz}`,
);
process.exit(r.status ?? 1);
