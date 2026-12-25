// Names the source lines behind overlapping faces of whole tiles, for every layer (verify/at.mjs does it for buildings).
//   node verify/whose.mjs --tiles 88_75,63_53 --layers roads [--data public/data] [--lod 0] [--deep 3] [--min 0.02] [--show 6]
// Every cell is built twice: the first time to find the pairs, the second time to note who draws just these triangles.
import os from 'node:os';
try {
  os.setPriority(os.constants.priority.PRIORITY_LOW);
} catch {
  /* keep the normal one */
}
import fs from 'node:fs';
import { loadLayers, parseTile, tileView, buildCell } from '../src/engine/build.js';
import { loadRegistry } from '../src/buildings/index.js';
import { loadProps } from '../src/engine/props.js';
import { MeshBuilder } from '../core/meshbuilder.js';
import { coplanar } from '../core/lint.js';
const arg = (k, d) => {
    const i = process.argv.indexOf('--' + k);
    return i > 0 ? process.argv[i + 1] : d;
  },
  data = arg('data', 'public/data'),
  lod = +arg('lod', 0),
  world = JSON.parse(fs.readFileSync(data + '/world.json', 'utf8'));
Error.stackTraceLimit = 40;
const from = () =>
  new Error().stack
    .split('\n')
    .slice(3)
    .filter((l) => !/meshbuilder\.js|whose\.mjs/.test(l))
    .map((l) => /([\w.-]+\.m?js):(\d+):(\d+)/.exec(l))
    .filter((m) => m && m[1] !== 'build.js')
    .slice(0, +arg('deep', 3))
    .map((m) => `${m[1]}:${m[2]}:${m[3]}`)
    .join(' < ');
let need = null;
const all = new Set(),
  i3 = MeshBuilder.prototype.i3;
MeshBuilder.prototype.i3 = function (a, b, c) {
  if (need) {
    all.add(this);
    const t = this.ni / 3;
    if (need.has(t)) (this.src ||= new Map()).set(t, from());
  }
  i3.call(this, a, b, c);
};
const { layers } = await loadLayers(arg('layers')?.split(',')),
  reg = await loadRegistry();
await loadProps();
const G = new Map();
let n = 0,
  area = 0;
for (const k of arg('tiles').split(',')) {
  const f = `${data}/tiles/${k}.skt`;
  if (!fs.existsSync(f)) {
    console.log('no tile', k);
    continue;
  }
  const t = parseTile(fs.readFileSync(f));
  for (const q of lod === 0 ? [0, 1, 2, 3] : lod === 1 ? [0, 3] : [-1]) {
    const v = () => tileView(t, lod, q, world.archetypes),
      r = buildCell(v(), layers, reg),
      found = [];
    for (const [name, m] of Object.entries(r.meshes)) {
      if (name === 'glow') continue;
      const c = coplanar(m, { minArea: +arg('min', 0.02), max: 60 });
      if (c.pairs) found.push({ m, c });
      n += c.pairs;
      area += c.area;
    }
    if (!found.length) continue;
    need = new Set(found.flatMap(({ c }) => c.worst.flatMap((w) => [w.ta, w.tb])));
    all.clear();
    buildCell(v(), layers, reg);
    need = null;
    for (const { m, c } of found) {
      const src =
        [...all].find((b) => b.ni === m.idx.length && c.worst.every((w) => b.src?.has(w.ta)))?.src || new Map();
      for (const w of c.worst) {
        const s = [`${w.a}  ${src.get(w.ta) ?? '?'}`, `${w.b}  ${src.get(w.tb) ?? '?'}`].sort().join('\n      '),
          o = G.get(s) || { n: 0, area: 0, at: [], gap: 9 };
        o.n++;
        o.area += w.area;
        o.gap = Math.min(o.gap, w.gap);
        if (o.at.length < 3) o.at.push(`${k} ${(w.at[0] + t.ox).toFixed(1)},${w.at[1]},${(w.at[2] + t.oz).toFixed(1)}`);
        G.set(s, o);
      }
    }
  }
}
console.log(`${n} pairs, ${area.toFixed(2)} m2`);
for (const [s, o] of [...G].sort((a, b) => b[1].area - a[1].area).slice(0, +arg('show', 6)))
  console.log(`${o.n} x ${o.area.toFixed(2)} m2, smallest gap ${o.gap}  at ${o.at.join(' | ')}\n      ${s}`);
