// Roads win over the ground: where terrain stands above a carriageway or a sidewalk (a dike that meets a ramp, the corner of a cutting) the terrain points around the spot are lowered below the road.
//   node verify/tiles-all.mjs --data public/data_x --out build/lint_x --lods 0,1,2                     first the check, which names the tiles
//   node tools/unpoke.mjs --build build/_x --data public/data_x --lint build/lint_x/lod012.jsonl [--apply 1]     changes <build>/terrain.f32 (without --apply only the report), list of the changes: <build>/unpoke.json
//   node gen/run.mjs --only 90 --build build/_x --data public/data_x                                bake again, then the check of the same tiles
// More than 2.6 m of ground above a road is the cover of a tunnel mouth and stays.
import fs from 'node:fs';
import { parseTile, tileView, buildCell, loadLayers } from '../src/engine/build.js';
import { loadRegistry } from '../src/buildings/index.js';
import { HeightField } from '../core/heightfield.js';
import { samples, inside } from '../verify/tiles-kernel.mjs';
const arg = (k, d) => {
    const i = process.argv.indexOf('--' + k);
    return i > 0 ? process.argv[i + 1] : d;
  },
  build = arg('build', 'build'),
  data = arg('data', 'public/data'),
  file = `${build}/terrain.f32`,
  raw = fs.readFileSync(file),
  h = new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength)),
  n = Math.round(Math.sqrt(h.length)),
  res = 48000 / (n - 1),
  H = new HeightField(h, n, res),
  H0 = new HeightField(h.slice(), n, res);
const L = (await loadLayers()).layers.filter((l) => l.id === 'roads' || l.id === 'blocks'),
  reg = await loadRegistry(),
  world = JSON.parse(fs.readFileSync(data + '/world.json', 'utf8')),
  tiles = fs
    .readFileSync(arg('lint'), 'utf8')
    .split('\n')
    .filter((l) => l.endsWith('}'))
    .map((l) => JSON.parse(l))
    .filter((o) => o.poke)
    .map((o) => o.k),
  was = new Map();
let spots = 0;
for (const k of tiles) {
  const t = parseTile(fs.readFileSync(`${data}/tiles/${k}.skt`)),
    holes = t.meta.holes || [];
  let c = 0,
    most = -1,
    at = null;
  for (const q of [0, 1, 2, 3]) {
    const m = buildCell(tileView(t, 0, q, world.archetypes), L, reg).meshes.ground;
    if (!m) continue;
    for (let i = 0; i < m.idx.length; i += 3) {
      if (m.nor[m.idx[i] * 4 + 1] < 40) continue;
      const p = [0, 1, 2].map((j) => {
        const v = m.idx[i + j] * 3;
        return [m.pos[v] + t.ox, m.pos[v + 1], m.pos[v + 2] + t.oz];
      });
      for (const [u, w] of samples(p)) {
        const [x, y, z] = [0, 1, 2].map((j) => p[0][j] + (p[1][j] - p[0][j]) * u + (p[2][j] - p[0][j]) * w),
          d = H.at(x, z) - y;
        if (d < -0.03 || d > 2.6 || holes.some((o) => inside(o, x, z))) continue;
        c++;
        if (d > most) {
          most = d;
          at = [x, z];
        }
        const a = Math.floor((x + 24000) / res),
          b = Math.floor((z + 24000) / res);
        for (const v of [b * n + a, b * n + a + 1, (b + 1) * n + a, (b + 1) * n + a + 1])
          if (h[v] > y - 0.12) {
            if (!was.has(v)) was.set(v, h[v]);
            h[v] = y - 0.12;
          }
      }
    }
  }
  if (c) {
    spots++;
    console.log(`${k}: up to ${most.toFixed(2)} m at ${at.map((v) => v.toFixed(0)).join()}`);
  }
}
console.log(
  `${tiles.length} tiles, ${spots} lowered, ${was.size} terrain points, deepest ${Math.max(0, ...[...was].map(([v, y]) => y - h[v])).toFixed(2)} m`,
);
// the path on the crown of a dike (extras_wfront.json, sections of six numbers: x, z, direction, crown, left and right edge) follows the ground
const wf = `${build}/extras_wfront.json`,
  F = was.size && fs.existsSync(wf) ? JSON.parse(fs.readFileSync(wf, 'utf8')) : [],
  P = [...was].map(([v]) => [-24000 + (v % n) * res, -24000 + Math.floor(v / n) * res]),
  near = (x, z, r) => P.some((p) => Math.abs(p[0] - x) < r && Math.abs(p[1] - z) < r),
  sunk = (x, z) => H0.at(x, z) - H.at(x, z);
let paths = 0;
for (const r of F) {
  if (r.t !== 'D' || !r.p) continue;
  const S = [];
  for (let i = 0; i + 5 < r.p.length; i += 6) S.push(r.p.slice(i, i + 6));
  if (!S.some((s) => near(r.x + s[0] / 100, r.z + s[1] / 100, 24))) continue;
  const O = [];
  let moved = false;
  S.forEach((b, i) => {
    const a = S[i - 1],
      l = a ? Math.hypot(b[0] - a[0], b[1] - a[1]) / 100 : 0,
      m =
        a && (near(r.x + a[0] / 100, r.z + a[1] / 100, 24) || near(r.x + b[0] / 100, r.z + b[1] / 100, 24))
          ? Math.max(1, Math.ceil(l / 2.5))
          : 1;
    for (let k = a ? 1 : m; k <= m; k++)
      O.push(k === m ? b.slice() : b.map((v, j) => Math.round(a[j] + (v - a[j]) * (k / m))));
  });
  for (const s of O) {
    const x = r.x + s[0] / 100,
      z = r.z + s[1] / 100,
      c = Math.cos(s[2] / 1000),
      e = Math.sin(s[2] / 1000);
    [
      [3, 0],
      [4, 2.9],
      [5, -2.9],
    ].forEach(([j, d]) => {
      const v = Math.round(sunk(x + c * d, z + e * d) * 100);
      if (v > 0) {
        s[j] -= v;
        moved = true;
      }
    });
  }
  if (moved) {
    r.p = O.flat();
    paths++;
  }
}
if (paths) console.log(`${paths} dike paths follow`);
if (arg('apply') && paths) fs.writeFileSync(wf, JSON.stringify(F));
if (arg('apply') && was.size) {
  fs.writeFileSync(file, Buffer.from(h.buffer));
  const f = `${build}/unpoke.json`,
    old = fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : [];
  fs.writeFileSync(
    f,
    JSON.stringify([...old, ...[...was].map(([v, y]) => [v % n, Math.floor(v / n), +y.toFixed(3), +h[v].toFixed(3)])]),
  );
  console.log(`${file} written`);
}
process.exit(0);
