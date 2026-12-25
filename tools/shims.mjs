// Faces of two independent works in one plane (z fighting): moves one of them by two centimetres. For everything that tools/unflicker.mjs (houses) leaves over.
//   node verify/tiles-all.mjs --data public/data_new --out build/lint --lods 0,1,2 [--tiles a,b]      first the check, which names the tiles
//   node tools/shims.mjs --build build/_new --data public/data_new --lint build/lint/lod012.jsonl [--apply 1]    writes <build>/extras_shims.json (without --apply only the report)
//   node gen/run.mjs --only 90 --build build/_new --data public/data_new                                  bake again, then the check of the same tiles
// Entries of a former run stay (they are part of the measured world); --fresh 1 begins from nothing and needs a world that was baked without them. See src/layers/structures-shim.js.
import fs from 'node:fs';
import { parseTile, tileView, buildCell, loadLayers } from '../src/engine/build.js';
import { loadRegistry } from '../src/buildings/index.js';
import { coplanar } from '../core/lint.js';
import { moveFace } from '../src/layers/structures-shim.js';
const arg = (k, d) => {
    const i = process.argv.indexOf('--' + k);
    return i > 0 ? process.argv[i + 1] : d;
  },
  build = arg('build', 'build'),
  data = arg('data', 'public/data'),
  file = `${build}/extras_shims.json`,
  STEP = [0.02, -0.02, 0.034, -0.034, 0.05, -0.05];
const { layers } = await loadLayers(),
  reg = await loadRegistry(),
  world = JSON.parse(fs.readFileSync(data + '/world.json', 'utf8')),
  tiles = [
    ...new Set(
      arg('lint')
        .split(',')
        .flatMap((f) =>
          fs
            .readFileSync(f, 'utf8')
            .split('\n')
            .filter((l) => l.endsWith('}'))
            .map((l) => JSON.parse(l))
            .filter((o) => o.pairs)
            .map((o) => o.k),
        ),
    ),
  ],
  made = [];
let was = 0,
  left = 0;
/** The triangles around a point as a mesh of its own; `of` keeps the numbers of the vertices. */
const around = (m, p, r) => {
  const map = new Map(),
    idx = [],
    of = [];
  for (let i = 0; i < m.idx.length; i += 3) {
    let near = true;
    for (let j = 0; j < 3 && near; j++) {
      const u = m.pos[m.idx[i] * 3 + j],
        v = m.pos[m.idx[i + 1] * 3 + j],
        w = m.pos[m.idx[i + 2] * 3 + j];
      near = Math.min(u, v, w) < p[j] + r && Math.max(u, v, w) > p[j] - r;
    }
    if (near)
      for (let j = 0; j < 3; j++) {
        const v = m.idx[i + j];
        if (!map.has(v)) {
          map.set(v, of.length);
          of.push(v);
        }
        idx.push(map.get(v));
      }
  }
  const pick = (a, n) => {
    const o = new a.constructor(of.length * n);
    of.forEach((v, i) => {
      for (let j = 0; j < n; j++) o[i * n + j] = a[v * n + j];
    });
    return o;
  };
  return { pos: pick(m.pos, 3), col: pick(m.col, 4), mat: pick(m.mat, 4), idx: Uint32Array.from(idx), ni: idx.length };
};
for (const k of tiles) {
  const t = parseTile(fs.readFileSync(`${data}/tiles/${k}.skt`));
  for (const lod of [0, 1, 2])
    for (const q of lod < 2 ? [0, 1, 2, 3] : [-1]) {
      const r = buildCell(tileView(t, lod, q, world.archetypes), layers, reg);
      for (const [b, m] of Object.entries(r.meshes)) {
        if (b === 'glow') continue;
        const all = coplanar(m, { minArea: 0.02, max: 400 }).worst;
        was += all.length;
        m.ni = m.idx.length;
        const seen = [];
        for (const w of all) {
          if (seen.some((s) => Math.hypot(...s.map((v, i) => v - w.at[i])) < 0.02)) continue;
          seen.push(w.at);
          const S = around(m, w.at, 6),
            count = () => {
              const c = coplanar(S, { minArea: 0.02 });
              return c.pairs + Math.min(0.9, c.area / 1e3);
            },
            keep = S.pos.slice(),
            n0 = count();
          if (n0 < 1) continue;
          const nrm = (i) => {
            const [a, c, d] = [0, 1, 2].map((j) => {
                const v = m.idx[i * 3 + j] * 3;
                return [m.pos[v], m.pos[v + 1], m.pos[v + 2]];
              }),
              u = c.map((v, j) => v - a[j]),
              v = d.map((e, j) => e - a[j]),
              x = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]],
              l = Math.hypot(...x);
            return {
              n: x.map((e) => +(e / l).toFixed(6)),
              d: (x[0] * (w.at[0] - a[0]) + x[1] * (w.at[1] - a[1]) + x[2] * (w.at[2] - a[2])) / l,
            };
          };
          let best = null;
          for (const s of STEP)
            for (const i of [w.ta, w.tb]) {
              const { n, d } = nrm(i),
                v = m.idx[i * 3] * 4,
                e = {
                  x: 0,
                  z: 0,
                  l: lod,
                  b,
                  p: [
                    +(w.at[0] - n[0] * d + t.ox).toFixed(3),
                    +(w.at[1] - n[1] * d).toFixed(4),
                    +(w.at[2] - n[2] * d + t.oz).toFixed(3),
                  ],
                  n,
                  m: m.mat[v],
                  c: (m.col[v] << 16) | (m.col[v + 1] << 8) | m.col[v + 2],
                  s,
                };
              S.pos.set(keep);
              if (!moveFace(S, e, t.ox, t.oz)) continue;
              const c = count();
              if (c < (best ? best.c : n0) - 1e-6) best = { c, e };
              if (best && best.c < 1) break;
            }
          if (!best) {
            left++;
            console.log(
              'open',
              k,
              lod,
              b,
              w.at.map((v, i) => +(v + [t.ox, 0, t.oz][i]).toFixed(1)).join(),
              w.a,
              '/',
              w.b,
              'gap',
              w.gap,
            );
            continue;
          }
          const e = best.e,
            clamp = (v, o) => Math.min(o + 499.5, Math.max(o + 0.5, v));
          e.x = +clamp(e.p[0], t.ox).toFixed(2);
          e.z = +clamp(e.p[2], t.oz).toFixed(2);
          moveFace(m, e, t.ox, t.oz);
          made.push(e);
        }
        const rest = coplanar(m, { minArea: 0.02 }).pairs;
        if (rest) console.log('rest', k, lod, q, b, rest);
      }
    }
}
console.log(`${tiles.length} tiles, ${was} pairs, ${made.length} shims, ${left} without a solution`);
if (arg('apply')) {
  const old = !arg('fresh') && fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : [];
  fs.writeFileSync(file, JSON.stringify([...old, ...made]));
  console.log(`${file}: ${old.length + made.length} entries`);
} else if (arg('out')) fs.writeFileSync(arg('out'), JSON.stringify(made));
process.exit(0);
