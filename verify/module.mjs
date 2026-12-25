// Checks one module in isolation. Run it on your own work before you commit.
//   node verify/module.mjs --family houses | --arch id,id | --props trees | --landmark seikai_tower   [--n 5]
//   --trace  names the source lines that drew both faces of every flicker pair (families and archetypes)
// Fails on: visible coplanar overlap (flicker), geometry outside the lot, NaN, missing foundation,
// triangle budgets, non-deterministic output, invalid far() records.
import os from 'node:os';
try {
  os.setPriority(os.constants.priority[process.env.HEAVY_FIRST ? 'PRIORITY_BELOW_NORMAL' : 'PRIORITY_LOW']);
} catch {
  /* keep the normal one */
}
import { loadRegistry } from '../src/buildings/index.js';
import { loadProps, buildProp } from '../src/engine/props.js';
import { buildArchetype, farArchetype, buildLandmark } from '../src/engine/build.js';
import { MeshBuilder } from '../core/meshbuilder.js';
import { coplanar, sanity } from '../core/lint.js';
import { Rng, hashN, hashStr } from '../core/rng.js';
import { LANDMARKS } from '../plan/masterplan.js';
const arg = (k, d) => {
  const i = process.argv.indexOf('--' + k);
  return i > 0 ? process.argv[i + 1] : d;
};
const n = +arg('n', 5);
let bad = 0;
const say = (ok, s) => {
  if (!ok) bad++;
  console.log((ok ? 'ok   ' : 'FAIL ') + s);
};
const TRACE = process.argv.includes('--trace'),
  LINES = new Map();
Error.stackTraceLimit = 30;
const from = () => {
  const L = new Error().stack
    .split('\n')
    .slice(3)
    .filter((l) => !/meshbuilder\.js/.test(l))
    .map((l) => /([\w-]+\.m?js):(\d+):(\d+)/.exec(l))
    .filter((m) => m && m[1] !== 'module.mjs' && m[1] !== 'build.js');
  return L.slice(0, 4)
    .map((m) => `${m[1]}:${m[2]}:${m[3]}`)
    .join(' < ');
};
class Traced extends MeshBuilder {
  i3(a, b, c) {
    (this.src ||= [])[this.ni / 3] = from();
    super.i3(a, b, c);
  }
}
const traced = (id, mb, c) => {
  for (const w of c.worst) {
    const k = `${mb.src[w.ta]}   AND   ${mb.src[w.tb]}`,
      o = LINES.get(k) || { id, n: 0, area: 0, w };
    o.n++;
    o.area += w.area;
    LINES.set(k, o);
  }
};
const fight = (c) =>
  c.pairs
    ? `${c.pairs} flicker pairs, ${c.area} m2; worst: ` +
      c.worst
        .slice(0, 3)
        .map((w) => `at ${w.at} facing ${w.n} gap ${w.gap} area ${w.area} [${w.a}] vs [${w.b}]`)
        .join(' | ')
    : 'no flicker';
if (arg('family') || arg('arch')) {
  const reg = await loadRegistry();
  for (const e of reg.errors) say(false, `load ${e.family}: ${e.error}`);
  const ids = arg('arch')?.split(','),
    L = reg.list.filter((a) => (ids ? ids.includes(a.id) : a.family === arg('family')));
  if (!L.length) say(false, 'no archetypes found');
  const BUD = [9000, 700, 120]; // average triangles per lod for a 10 floor building; scaled by size below
  for (const a of L)
    for (const lod of [0, 1, 2]) {
      let pairs = null,
        tr = 0,
        out = [],
        nan = 0,
        low = 0,
        nd = false;
      for (let i = 0; i < n; i++) {
        const r = new Rng(hashN(hashStr(a.id), i)),
          q = n > 1 ? i / (n - 1) : 0.5,
          w = a.w[0] + (a.w[1] - a.w[0]) * q,
          d = a.d[0] + (a.d[1] - a.d[0]) * r.next(),
          floors = Math.round(a.floors[0] + (a.floors[1] - a.floors[0]) * r.next()),
          drop = i % 2 ? 3.2 : 0.5;
        const b = {
            w,
            d,
            floors,
            h: floors * a.floorH,
            drop,
            front: i % 2 ? -1.6 : 0,
            seed: r.uint(),
            zone: Object.keys(a.zones)[0],
            int: 0.6,
            flags: i % 4 === 2 ? 17 : i % 4 === 3 ? 33 : 0,
          },
          mb = new (TRACE ? Traced : MeshBuilder)(8192);
        try {
          buildArchetype(a, b, mb, lod);
        } catch (e) {
          say(false, `${a.id} lod${lod}: throws ${e.stack.split('\n').slice(0, 3).join(' ')}`);
          continue;
        }
        const m = mb.finish();
        if (!m) {
          if (lod < 2) say(false, `${a.id} lod${lod}: empty`);
          continue;
        }
        const c = coplanar(m, TRACE ? { max: 60 } : {});
        if (TRACE && c.pairs) traced(`${a.id} lod${lod}`, mb, c);
        if (c.pairs && (!pairs || c.area > pairs.area)) pairs = c;
        tr += m.idx.length / 3;
        nan += sanity(m).nan;
        const tol = 0.75,
          X = Math.max(-m.box[0] - (b.flags & 16 ? 0.25 : 0), m.box[3] - (b.flags & 32 ? 0.25 : 0)) - w / 2,
          Z = /* awnings may stand 1 m over a side street */ Math.max(-m.box[2], m.box[5]) - d / 2;
        if (X > tol || Z > tol) out.push(+Math.max(X, Z).toFixed(2));
        if (m.box[1] > -drop + 0.05) low++;
        const m2 = new MeshBuilder(8192);
        buildArchetype(a, b, m2, lod);
        if (m2.nv !== m.pos.length / 3 || m2.pos[(m2.nv >> 1) * 3] !== m.pos[(m2.nv >> 1) * 3]) nd = true;
        if (lod === 2) {
          const f = farArchetype(a, b);
          if (
            !f ||
            !Number.isFinite(f.color) ||
            !Number.isFinite(f.roof) ||
            (f.boxes || []).some(
              (q2) =>
                q2.length !== 6 || q2.some((v) => !Number.isFinite(v)) || q2[2] <= 0 || q2[3] <= 0 || q2[5] <= q2[4],
            ) ||
            (f.boxes || []).length > 3
          )
            say(false, `${a.id}: invalid far()`);
        }
      }
      const avg = tr / n,
        lim = BUD[lod] * Math.max(1, (a.floors[1] * a.w[1]) / 400) ** 0.6,
        p = [];
      if (pairs) p.push(fight(pairs));
      if (nan) p.push('NaN vertices');
      if (out.length) p.push(`outside the lot by ${Math.max(...out)} m`);
      if (low && lod < 2) p.push('foundation does not reach -drop');
      if (nd) p.push('not deterministic');
      if (avg > lim * 1.05) p.push(`too heavy: ${Math.round(avg)} tris (limit ${Math.round(lim)})`);
      say(!p.length, `${a.id} lod${lod} ${Math.round(avg)} tris ${p.join('; ')}`);
    }
}
if (arg('props') || arg('prop')) {
  const { defs, errors } = await loadProps();
  for (const e of errors) say(false, e);
  const ids = arg('prop')?.split(',');
  for (const [id, d] of defs) {
    if (ids ? !ids.includes(id) : d.file !== arg('props')) continue;
    for (const lod of [0, 1, 2]) {
      const m = buildProp(d, id, lod);
      if (!m) {
        console.log(`     ${id} lod${lod} empty`);
        continue;
      }
      const c = coplanar(m, { minArea: 0.0006, gap: 0.004 }),
        s = sanity(m),
        lim = [2500, 260, 40][lod] * (d.budget || 1);
      say(
        !c.pairs && !s.nan && s.tris <= lim,
        `${id} lod${lod} ${s.tris} tris ${c.pairs ? fight(c) : ''}${s.tris > lim ? ' too heavy, limit ' + lim : ''}`,
      );
    }
  }
}
for (const id of (arg('landmark') || '').split(',').filter(Boolean)) {
  const L = LANDMARKS.find((l) => l.id === id);
  for (const lod of [0, 1]) {
    const r = await buildLandmark(L, lod);
    if (r.missing || r.errors.length) {
      say(false, `${id} lod${lod}: ${r.errors.join(' ') || 'no module'}`);
      continue;
    }
    for (const [k, m] of Object.entries(r.meshes)) {
      const c = coplanar(m, { minArea: 0.01 }),
        s = sanity(m),
        lim = lod ? 9000 : 260000;
      say(
        !c.pairs && !s.nan && s.tris <= lim,
        `${id} lod${lod} ${k} ${s.tris} tris  y ${m.box[1].toFixed(1)}..${m.box[4].toFixed(1)}  ${fight(c)}${s.tris > lim ? ' too heavy, limit ' + lim : ''}`,
      );
    }
  }
}
for (const [k, o] of [...LINES].sort((a, b) => b[1].area - a[1].area))
  console.log(
    `${o.area.toFixed(3)} m2 ${o.n}x ${o.id} at ${o.w.at} facing ${o.w.n} gap ${o.w.gap} ${o.w.a} / ${o.w.b}\n     ${k}`,
  );
console.log(bad ? `\n${bad} problem(s)` : '\nall good');
process.exitCode = bad ? 1 : 0;
