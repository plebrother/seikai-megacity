// Worker of verify/skywalks-test.mjs --data: builds the tiles of the walkways at lod 0 with all other layers and lists what reaches into decks, stairs, lifts and columns
// (real vertices and edge middles of meshes and props against the solid part of the sky_clear boxes).
import fs from 'node:fs';
import { loadLayers, parseTile, tileView, buildCell } from '../src/engine/build.js';
import { inPoly } from '../core/geo.js';
import { loadRegistry } from '../src/buildings/index.js';
import { loadProps, buildProp } from '../src/engine/props.js';
let S, reg, defs, G, world;
const geo = new Map(),
  C = 8;
export async function init(shared) {
  S = shared;
  reg = await loadRegistry();
  defs = (await loadProps()).defs;
  world = JSON.parse(fs.readFileSync(S.data + '/world.json', 'utf8'));
  const all = (await loadLayers()).layers;
  G = [
    ['props', all.filter((q) => !['terrain', 'roads', 'blocks'].includes(q.id))],
    ...all
      .filter((q) => !['terrain', 'roads', 'blocks', 'skywalks'].includes(q.id))
      .map((q) => ['mesh of ' + q.id, [q]]),
  ];
}
function shape(id) {
  let g = geo.get(id);
  if (g === undefined) {
    g = null;
    const d = defs.get(id);
    if (d)
      try {
        const m = buildProp(d, id, 0),
          P = [];
        for (let i = 0; i < m.pos.length; i += 3) P.push([m.pos[i], m.pos[i + 1], m.pos[i + 2]]);
        g = P;
      } catch {
        g = null;
      }
    geo.set(id, g);
  }
  return g;
}
export async function job(k) {
  const t = parseTile(fs.readFileSync(`${S.data}/tiles/${k}.skt`)),
    all = t.meta.sky_clear || [],
    doors = t.meta.skydoors || [],
    hits = {};
  if (!all.length) return { k, hits, n: 0 };
  const near = new Map(),
    add = (b) => {
      const w = b.w / 2 - 0.4,
        d = Math.max(0.1, b.d / 2 - 0.32),
        o = {
          x: b.cx,
          z: b.cz,
          w,
          d,
          y0: b.y0 + 0.12,
          y1: b.y1 - 0.47,
          s: Math.sin(b.yaw),
          c: Math.cos(b.yaw),
          q: b.yaw === 0 && b.w === b.d && b.w > 1.5 ? hubs.get(b.cx + '_' + b.cz) : null,
        },
        r = Math.hypot(w, d);
      for (let j = Math.floor((o.z - r) / C); j <= Math.floor((o.z + r) / C); j++)
        for (let i = Math.floor((o.x - r) / C); i <= Math.floor((o.x + r) / C); i++) {
          const q = i * 8192 + j;
          (near.get(q) || near.set(q, []).get(q)).push(o);
        }
    };
  const hubs = new Map((t.meta.skywalks || []).filter((h) => h.k === 'h').map((h) => [h.x + '_' + h.z, h.q]));
  for (const b of all) add(b);
  const inside = (x, y, z) => {
    for (const b of near.get(Math.floor(x / C) * 8192 + Math.floor(z / C)) || []) {
      if (y < b.y0 || y > b.y1) continue;
      const dx = x - b.x,
        dz = z - b.z;
      if (Math.abs(dx * b.s + dz * b.c) < b.d && Math.abs(dx * b.c - dz * b.s) < b.w && (!b.q || inPoly(b.q, x, z)))
        return b;
    }
    return null;
  };
  const note = (key, x, y, z, b) => {
    const h = (hits[key] ||= { n: 0, at: null, deep: 0, c: {} }),
      dx = x - b.x,
      dz = z - b.z,
      deep = Math.min(b.w - Math.abs(dx * b.c - dz * b.s), b.d - Math.abs(dx * b.s + dz * b.c), y - b.y0, b.y1 - y);
    h.n++;
    const g = `${Math.round(x / 5) * 5},${Math.round(z / 5) * 5}`;
    if (!(h.c[g]?.[0] >= deep)) h.c[g] = [+deep.toFixed(2), +y.toFixed(1), +b.y0.toFixed(1)];
    if (deep > h.deep) {
      h.deep = deep;
      h.at = [x, y, z].map((v) => +v.toFixed(1));
    }
  };
  for (const q of [0, 1, 2, 3])
    for (const [name, layers] of G) {
      const v = tileView(t, 0, q, world.archetypes),
        r = buildCell(v, layers, reg),
        alone = name.startsWith('mesh of');
      if (layers.length > 1) r.meshes = {};
      if (alone) r.inst = {}; // props need the layers before them, meshes are blamed on one layer
      for (const [b, m] of Object.entries(r.meshes)) {
        if (b === 'glow') continue;
        const P = m.pos,
          I = m.idx,
          at = (i) => [P[i * 3] + t.ox, P[i * 3 + 1], P[i * 3 + 2] + t.oz],
          one = (p) => {
            const h = inside(p[0], p[1], p[2]);
            if (h && !(name === 'mesh of buildings' && doors.some((d) => Math.hypot(d.x - p[0], d.z - p[2]) < 2.6))) {
              note(name + ' mesh ' + b, p[0], p[1], p[2], h);
              return true;
            }
            return false;
          };
        for (let i = 0; i < I.length; i += 3) {
          const a = at(I[i]),
            c = at(I[i + 1]),
            d = at(I[i + 2]);
          if (Math.max(a[1], c[1], d[1]) < 0) continue;
          for (const [p, s] of [
            [a, c],
            [c, d],
            [d, a],
          ]) {
            const n = Math.min(12, Math.ceil(Math.hypot(p[0] - s[0], p[1] - s[1], p[2] - s[2]) / 1.5));
            for (let e = 0; e < n; e++)
              one([p[0] + ((s[0] - p[0]) * e) / n, p[1] + ((s[1] - p[1]) * e) / n, p[2] + ((s[2] - p[2]) * e) / n]);
          }
        }
      }
      for (const [id, a] of Object.entries(r.inst)) {
        const g = id.startsWith('sky_') || id === 'sign_clear' ? null : shape(id);
        if (!g) continue;
        for (let i = 0; i + 5 < a.length; i += 6) {
          const X = a[i] + t.ox,
            Y = a[i + 1],
            Z = a[i + 2] + t.oz;
          if (
            !near.has(Math.floor(X / C) * 8192 + Math.floor(Z / C)) &&
            ![-1, 0, 1].some((u) =>
              [-1, 0, 1].some((w) => near.has((Math.floor(X / C) + u) * 8192 + Math.floor(Z / C) + w)),
            )
          )
            continue;
          const s = Math.sin(a[i + 3]),
            c = Math.cos(a[i + 3]),
            k2 = a[i + 4];
          let hit = false;
          for (const p of g) {
            const x = X + (p[0] * c + p[2] * s) * k2,
              y = Y + p[1] * k2,
              z = Z + (p[2] * c - p[0] * s) * k2,
              h = inside(x, y, z);
            if (h) {
              if (!hit) {
                note(name + ' ' + id, x, y, z, h);
                hit = true;
              } else {
                const o = hits[name + ' ' + id];
                o.n--;
                note(name + ' ' + id, x, y, z, h);
              }
            }
          }
        }
      }
    }
  return { k, hits, n: all.length };
}
