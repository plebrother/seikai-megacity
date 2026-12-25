import fs from 'node:fs';
import { loadLayers, parseTile, tileView, buildCell } from '../src/engine/build.js';
import { loadRegistry } from '../src/buildings/index.js';
import { coplanar, sanity } from '../core/lint.js';
import { lotCorners } from '../core/geo.js';
import { M } from '../core/matids.js';
import { MeshBuilder } from '../core/meshbuilder.js';
// who draws a face: the cell is built a second time and only the triangles in `need` note the lines that called for them
const from = () => {
  const n = Error.stackTraceLimit;
  Error.stackTraceLimit = 40;
  const s = new Error().stack;
  Error.stackTraceLimit = n;
  return s
    .split('\n')
    .slice(3)
    .filter((l) => !/meshbuilder\.js|tiles-kernel\.mjs/.test(l))
    .map((l) => /([\w.-]+\.m?js):(\d+):(\d+)/.exec(l))
    .filter((m) => m && m[1] !== 'build.js')
    .slice(0, 3)
    .map((m) => `${m[1]}:${m[2]}:${m[3]}`)
    .join(' < ');
};
let need = null;
const drawn = new Set(),
  i3 = MeshBuilder.prototype.i3;
MeshBuilder.prototype.i3 = function (a, b, c) {
  if (need) {
    drawn.add(this);
    const t = this.ni / 3;
    if (need.has(t))
      (this.src ||= new Map()).set(
        t,
        (this.who ? `${this.who.arch}@${Math.round(this.who.x)},${Math.round(this.who.z)} ` : '') + from(),
      );
  }
  i3.call(this, a, b, c);
};
/** Barycentric sample points: corners pulled in a little, middle, and a net fine enough for the 10 m terrain grid. */
export function samples(p) {
  const l = Math.max(...[0, 1, 2].map((k) => Math.hypot(p[k][0] - p[(k + 1) % 3][0], p[k][2] - p[(k + 1) % 3][2]))),
    n = Math.max(2, Math.min(24, Math.ceil(l / 4))),
    o = [];
  for (let i = 0; i <= n; i++)
    for (let j = 0; i + j <= n; j++) o.push([0.002 + (i / n) * 0.994, 0.002 + (j / n) * 0.994]);
  return o;
}
/** Terrain height, also outside this tile (blocks and roads reach into the neighbours). */
const HT = new Map();
function ground(t, k, x, z, data) {
  const tx = Math.floor((x + 24000) / 500),
    tz = Math.floor((z + 24000) / 500),
    q = `${tx}_${tz}`;
  let T = q === k ? t : HT.get(q);
  if (T === undefined) {
    const f = `${data}/tiles/${q}.skt`;
    T = null;
    if (fs.existsSync(f)) {
      const p = parseTile(fs.readFileSync(f));
      T = { h: p.h, meta: { holes: p.meta.holes } };
    }
    if (HT.size > 60) HT.clear();
    HT.set(q, T);
  }
  /* a road reaches into the next tile: its terrain and its openings count there */ return T &&
    !(T.meta.holes || []).some((o) => inside(o, x, z))
    ? T.h.at(x, z)
    : -99;
}
export const inside = (P, x, z) => {
  let c = false;
  for (let i = 0, j = P.length - 1; i < P.length; j = i++)
    if (P[i][1] > z !== P[j][1] > z && x < ((P[j][0] - P[i][0]) * (z - P[i][1])) / (P[j][1] - P[i][1]) + P[i][0])
      c = !c;
  return c;
};
let L, reg, world;
export async function init(s) {
  L = (await loadLayers(s.layers)).layers;
  reg = await loadRegistry();
  world = JSON.parse(fs.readFileSync(s.data + '/world.json', 'utf8'));
}
/** The search for overlaps: take(meshes, options) after every cell (their arrays are filled again by the next one), results() at the end. This one works on the processor, its twin on the graphics card is in verify/lib/gpulint.mjs. */
export const onProcessor = () => {
  const R = [];
  return {
    take(L, o) {
      for (const m of L) R.push(coplanar(m, o));
    },
    results: async () => R,
  };
};
/** Cells without copies: one set of arrays is used again and again, and what comes back are views of it. */
const view = (k, b) => ({
    pos: b.pos.subarray(0, b.nv * 3),
    nor: b.nor.subarray(0, b.nv * 4),
    col: b.col.subarray(0, b.nv * 4),
    uv: b.uv.subarray(0, b.nv * 2),
    mat: b.mat4.subarray(0, b.nv * 4),
    idx: b.idx.subarray(0, b.ni),
  }),
  OPT = { keep: new Map(), pack: view },
  OPT2 = { keep: new Map(), pack: view };
export async function job(k, s, search = onProcessor) {
  const S = search(),
    t = parseTile(fs.readFileSync(`${s.data}/tiles/${k}.skt`)),
    o = { k, area: 0, pairs: 0, worst: [], poke: 0, pokeMax: 0, pokeAt: null, lotPoke: 0, errors: [], tris: {} };
  const cells = [];
  for (const lod of s.lods)
    for (const q of lod === 0 ? [0, 1, 2, 3] : lod === 1 ? [0, 3] : [-1]) {
      const v = tileView(t, lod, q, world.archetypes),
        r = buildCell(v, L, reg, OPT);
      o.errors.push(...r.errors);
      o.tris['lod' + lod] = (o.tris['lod' + lod] || 0) + r.tris;
      const M = Object.entries(r.meshes).filter(([b]) => b !== 'glow');
      S.take(
        M.map((e) => e[1]),
        { minArea: 0.02 },
      );
      cells.push({ lod, q, M: M.map(([b, m]) => ({ b, ni: m.idx.length, sn: sanity(m) })) });
      if (lod < 2) {
        const m = buildCell(
          v,
          L.filter((l) => l.id === 'roads' || l.id === 'blocks'),
          reg,
          OPT2,
        ).meshes.ground;
        if (m)
          for (let i = 0; i < m.idx.length; i += 3) {
            const a = m.idx[i];
            if (m.nor[a * 4 + 1] < 40) continue;
            const p = [0, 1, 2].map((j) => {
              const q = m.idx[i + j] * 3;
              return [m.pos[q] + t.ox, m.pos[q + 1], m.pos[q + 2] + t.oz];
            });
            let g = -9,
              at = null;
            for (const [u, w] of samples(p)) {
              const x = p[0][0] + (p[1][0] - p[0][0]) * u + (p[2][0] - p[0][0]) * w,
                y = p[0][1] + (p[1][1] - p[0][1]) * u + (p[2][1] - p[0][1]) * w,
                z = p[0][2] + (p[1][2] - p[0][2]) * u + (p[2][2] - p[0][2]) * w,
                d = ground(t, k, x, z, s.data) - y;
              if (d > g) {
                g = d;
                at = [+x.toFixed(1), +z.toFixed(1)];
              }
            }
            if (g > -0.03 && g < 5.6) {
              o.poke++;
              if (g > o.pokeMax) {
                o.pokeMax = +g.toFixed(3);
                o.pokeAt = at;
              }
            }
          }
      }
    }
  const found = await S.results();
  let nr = 0;
  for (const { lod, q, M } of cells) {
    const hits = [];
    for (const { b, ni, sn } of M) {
      const c = found[nr++];
      if (sn.nan) o.errors.push(`${b} lod${lod}: ${sn.nan} NaN`);
      o.area += c.area;
      o.pairs += c.pairs;
      const l = c.worst.slice(0, s.keep || 4).map((w) => ({
        ...w,
        lod,
        bucket: b,
        at: [+(w.at[0] + t.ox).toFixed(1), w.at[1], +(w.at[2] + t.oz).toFixed(1)],
      }));
      o.worst.push(...l);
      if (l.length && s.who) hits.push({ ni, l });
    }
    if (hits.length) {
      need = new Set(hits.flatMap(({ l }) => l.flatMap((w) => [w.ta, w.tb])));
      drawn.clear();
      try {
        buildCell(tileView(t, lod, q, world.archetypes), L, reg);
      } finally {
        need = null;
      }
      for (const { ni, l } of hits) {
        const src = [...drawn].find((b) => b.ni === ni && l.every((w) => b.src?.has(w.ta)))?.src;
        for (const w of l) {
          w.wa = src?.get(w.ta);
          w.wb = src?.get(w.tb);
        }
      }
      drawn.clear();
    }
  }
  for (const b of tileView(t, 0, -1, world.archetypes).buildings)
    for (const c of [...lotCorners(b.x, b.z, b.yaw, b.w, b.d), [b.x, b.z]])
      if (t.h.at(c[0], c[1]) > b.y - 0.02) {
        o.lotPoke++;
        break;
      }
  o.worst.sort((a, b) => b.area - a.area);
  o.worst.length = Math.min(s.keep || 6, o.worst.length);
  return o;
}
