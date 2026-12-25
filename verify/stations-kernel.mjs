// Worker of verify/checks/stations.mjs: the metro entrances of one tile as src/layers/extras.js places them, measured against streets, junctions, lots and tracks of the tile.
import fs from 'node:fs';
import { loadLayers, parseTile, tileView, buildCell } from '../src/engine/build.js';
import { loadRegistry } from '../src/buildings/index.js';
import { stationEntrances } from '../src/layers/extras.js';
import { inPoly } from '../core/geo.js';
import { toSeg } from './rail-kit.mjs';
let L, reg, world;
export async function init(s) {
  L = (await loadLayers(['extras'])).layers;
  reg = await loadRegistry();
  world = JSON.parse(fs.readFileSync(s.data + '/world.json', 'utf8'));
}
export function job(k, s) {
  const t = parseTile(fs.readFileSync(`${s.data}/tiles/${k}.skt`)),
    v = tileView(t, 0, -1, world.archetypes),
    G = stationEntrances(v),
    E = [...(v.meta.edges || []), ...(v.meta.near?.edges || [])],
    line = (p, x, z) => {
      let d = 1e9;
      for (let i = 1; i < p.length; i++) d = Math.min(d, toSeg(x, z, p[i - 1], p[i]).d);
      return d;
    };
  const c = buildCell(tileView(t, 1, -1, world.archetypes), L, reg),
    made = c.extra.metro || [],
    errors = c.errors; // entrances on plazas are found while the cell is built, so the finished exits are counted there
  return G.map((g) => {
    const items = g.items.filter((i) => i.kind === 'entrance'),
      bad = [];
    for (const i of items) {
      const cs = Math.cos(i.yaw),
        sn = Math.sin(i.yaw);
      for (const [a, b] of [
        [0, 0],
        [1, 1],
        [-1, 1],
        [1, -1],
        [-1, -1],
      ]) {
        const x = i.x + (a * i.w * cs) / 2 + (b * i.l * sn) / 2,
          z = i.z - (a * i.w * sn) / 2 + (b * i.l * cs) / 2;
        let hit = null;
        for (const e of E) {
          if (e.st === 'T' || e.st === 'V' || e.st === 'B') continue;
          const d = line(e.p, x, z);
          if (d < e.w / 2 - 0.05) hit = { what: 'stands on the carriageway', v: +(e.w / 2 - d).toFixed(2), lim: 0 };
        }
        if (!hit)
          for (const n of v.meta.nodes || [])
            if (n.poly?.length > 2 && inPoly(n.poly, x, z)) hit = { what: 'stands in a junction', v: 1, lim: 0 };
        if (!hit)
          for (const o of v.buildings) {
            const dx = x - o.x,
              dz = z - o.z,
              c = Math.cos(o.yaw),
              q = Math.sin(o.yaw);
            if (Math.abs(dx * c - dz * q) < o.w / 2 - 0.1 && Math.abs(dx * q + dz * c) < o.d / 2 - 0.1)
              hit = { what: 'stands in a building', v: o.arch?.id ?? 1, lim: 0 };
          }
        if (hit) {
          bad.push({ ...hit, x, z });
          break;
        }
      }
    }
    return {
      names: [...new Set(g.st.map((q) => q.name))],
      x: g.x,
      z: g.z,
      n: Math.max(
        items.length,
        ...made.filter((m) => m.st.some((i) => g.st.some((q) => q.id === i))).map((m) => m.exits.length),
      ),
      far: g.far?.length || 0,
      bad,
      errors: errors.length,
    };
  });
}
