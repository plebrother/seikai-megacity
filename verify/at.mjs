// Which building is it? Finds the flicker pairs among the real buildings of real tiles and names archetype and source lines.
//   node verify/at.mjs --tiles 55_47,61_55 [--min 0.02] [--lod 0]      all pairs of these tiles, grouped by the lines that drew both faces
//   node verify/at.mjs --at 3949.5,-435.1                              the lot at a position: archetype, size, floors, seed, flags
import os from 'node:os';
try {
  os.setPriority(os.constants.priority[process.env.HEAVY_FIRST ? 'PRIORITY_BELOW_NORMAL' : 'PRIORITY_LOW']);
} catch {
  /* keep the normal one */
}
import fs from 'node:fs';
import { parseTile, tileView, buildArchetype } from '../src/engine/build.js';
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
Error.stackTraceLimit = 30;
const from = () =>
  new Error().stack
    .split('\n')
    .slice(3)
    .filter((l) => !/meshbuilder\.js/.test(l))
    .map((l) => /([\w-]+\.m?js):(\d+):(\d+)/.exec(l))
    .filter((m) => m && m[1] !== 'at.mjs' && m[1] !== 'build.js')
    .slice(0, +arg('deep', 4))
    .map((m) => `${m[1]}:${m[2]}:${m[3]}`)
    .join(' < ');
class Traced extends MeshBuilder {
  i3(a, b, c) {
    (this.src ||= [])[this.ni / 3] = from();
    super.i3(a, b, c);
  }
}
const load = (k, q = -1) => {
    const f = `${data}/tiles/${k}.skt`;
    return fs.existsSync(f) ? tileView(parseTile(fs.readFileSync(f)), lod, q, world.archetypes) : null;
  },
  reg = await loadRegistry();
await loadProps();
const say = (b) =>
  `${b.arch} ${b.w.toFixed(1)}x${b.d.toFixed(1)} m, ${b.floors} floors, h ${b.h.toFixed(1)}, zone ${b.zone}, int ${(b.int ?? 0).toFixed(2)}, seed ${b.seed}, flags ${b.flags}, at ${b.x.toFixed(1)},${b.y.toFixed(1)},${b.z.toFixed(1)}`;
const place = (mb, b) => {
  mb.push().translate(b.x, b.y, b.z).rotateY(b.yaw);
  buildArchetype(reg.byId.get(b.arch), b, mb, lod);
  mb.pop();
};
if (arg('at')) {
  const [x, z] = arg('at').split(',').map(Number),
    k = `${Math.floor((x + 24000) / 500)}_${Math.floor((z + 24000) / 500)}`,
    t = load(k);
  const L = (t?.buildings || [])
    .map((b) => {
      const X = t.wx === undefined ? b.x : b.x,
        c = Math.cos(b.yaw),
        s = Math.sin(b.yaw),
        dx = x - X,
        dz = z - b.z,
        u = dx * c - dz * s,
        w = dx * s + dz * c;
      return { b, out: Math.max(Math.abs(u) - b.w / 2, Math.abs(w) - b.d / 2) };
    })
    .sort((p, q) => p.out - q.out)
    .slice(0, 3);
  for (const { b, out } of L) console.log(`${out <= 0 ? 'inside ' : out.toFixed(1) + ' m from'} ${say(b)}`);
  process.exit();
}
const groups = new Map();
let N = 0,
  A = 0,
  nb = 0;
for (const k of arg('tiles', '').split(',').filter(Boolean))
  for (const q of lod === 0 ? [0, 1, 2, 3] : [-1]) {
    const t = load(k, q);
    if (!t) continue;
    const mb = new MeshBuilder(1 << 16),
      rg = [],
      L = t.buildings.filter((b) => reg.byId.get(b.arch));
    nb += L.length;
    const cx = L[0]?.x ?? 0,
      cz = L[0]?.z ?? 0;
    mb.push().translate(-cx, 0, -cz);
    for (const b of L) {
      rg.push(mb.ni / 3);
      place(mb, b);
    }
    const m = mb.finish();
    if (!m) continue;
    const c = coplanar(m, { minArea: +arg('min', 0.02), max: 4000 });
    N += c.pairs;
    A += c.area;
    const of = (i) => {
        let a = 0,
          e = rg.length - 1;
        while (a < e) {
          const h = (a + e + 1) >> 1;
          if (rg[h] <= i) a = h;
          else e = h - 1;
        }
        return a;
      },
      src = new Map(),
      line = (i) => {
        const j = of(i);
        if (!src.has(j)) {
          const x = new Traced(8192);
          place(x, L[j]);
          src.set(j, x.src);
        }
        return src.get(j)[i - rg[j]];
      };
    for (const w of c.worst) {
      const a = L[of(w.ta)],
        b = L[of(w.tb)],
        same = a === b,
        key = `${same ? a.arch : [a.arch, b.arch].sort().join(' + ')} | ${[line(w.ta), line(w.tb)].join('  AND  ')}`,
        o = groups.get(key) || { n: 0, area: 0, w, a, b, same, cx, cz, k };
      o.n++;
      o.area += w.area;
      groups.set(key, o);
    }
  }
console.log(`${nb} buildings, ${N} pairs, ${A.toFixed(2)} m2`);
for (const [key, o] of [...groups].sort((p, q) => q[1].area - p[1].area).slice(0, +arg('kinds', 20)))
  console.log(
    `${o.area.toFixed(2)} m2 ${o.n}x ${o.same ? '' : 'NEIGHBOURS '}${key.split(' | ')[0]}  facing ${o.w.n} gap ${o.w.gap}  ${o.w.a} / ${o.w.b}\n     ${key.split(' | ')[1]}\n     e.g. ${say(o.a)}`,
  );
