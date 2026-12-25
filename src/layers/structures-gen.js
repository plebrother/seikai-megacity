// For the generator: what the structures layer must know beyond the edges a tile owns. Pure JS, used by the bake (gen stage 90).
import { cutHoles } from './structures-cut.js';

const TILE = 500,
  CELL = 60,
  REACH = 40,
  tileAt = (v) => Math.max(0, Math.min(95, Math.floor((v + 24000) / TILE)));
/**
 * owned[tile] = edges of that tile (index tz * 96 + tx; edges of the road graph or records of a tile, with pts or p). height(x, z) = graded terrain.
 * Returns per tile undefined or { near, holes }. near: the records of owned[] that belong to other tiles but matter here: edges within 40 m of a bridge,
 * viaduct or trench, bridges, viaducts and trenches within 40 m of an edge (piers keep out of their lanes, twin decks share piers), tunnels whose mouth lies
 * here. holes: terrain cut-outs of all tunnels, trenches and decks below the ground that touch the tile.
 */
export function structureExtras(owned, height) {
  const out = [],
    at = (k) => (out[k] ||= { near: new Map(), holes: [] }),
    high = (e) => e.st === 'V' || e.st === 'B' || e.st === 'U',
    cells = new Map(),
    pts = (e) => e.p || e.pts;
  const visit = (e, pad, fn) => {
    const P = pts(e),
      seen = new Set();
    for (let i = 1; i < P.length; i++)
      for (
        let x = Math.floor((Math.min(P[i - 1][0], P[i][0]) - pad) / CELL);
        x <= Math.floor((Math.max(P[i - 1][0], P[i][0]) + pad) / CELL);
        x++
      )
        for (
          let z = Math.floor((Math.min(P[i - 1][2], P[i][2]) - pad) / CELL);
          z <= Math.floor((Math.max(P[i - 1][2], P[i][2]) + pad) / CELL);
          z++
        ) {
          const k = x * 4096 + z;
          if (!seen.has(k)) {
            seen.add(k);
            fn(k);
          }
        }
  };
  owned.forEach((list, tile) => {
    for (const e of list || [])
      if (high(e))
        visit(e, REACH, (k) => {
          let c = cells.get(k);
          if (!c) cells.set(k, (c = []));
          c.push([e, tile]);
        });
  });
  owned.forEach((list, tile) => {
    for (const e of list || []) {
      if (e.st === 'T') continue;
      visit(e, 0, (k) => {
        for (const [o, t2] of cells.get(k) || [])
          if (t2 !== tile) {
            at(t2).near.set(e.id, e);
            at(tile).near.set(o.id, o);
          }
      });
    }
  });
  owned.forEach((list, tile) => {
    for (const e of list || []) {
      if (e.st === 'G') continue;
      const P = pts(e);
      if (e.st === 'T')
        for (const q of [P[0], P[P.length - 1]]) {
          const k = tileAt(q[2]) * 96 + tileAt(q[0]);
          if (k !== tile) at(k).near.set(e.id, e);
        }
      for (const h of cutHoles({ ...e, p: pts(e) }, height)) {
        const x = h.map((q) => q[0]),
          z = h.map((q) => q[1]),
          H = h.map((q) => q.map((v) => Math.round(v * 1000) / 1000));
        for (let tz = tileAt(Math.min(...z) - 10); tz <= tileAt(Math.max(...z) + 10); tz++)
          for (let tx = tileAt(Math.min(...x) - 10); tx <= tileAt(Math.max(...x) + 10); tx++)
            at(tz * 96 + tx).holes.push(H);
      }
    }
  });
  return out.map((o) => ({ near: [...o.near.values()], holes: o.holes }));
}
