// Stage 74: everything at the edge between land and water. In: rivers.json, extras bars, terrain.f32, zones, net, junctions, ground, buildings, rail, stations, pads.
// Out: extras wfront (walls, quays, flood walls, dike paths, natural banks as stations of whole centimetres), wfitem (single objects), wfdrape (areas laid on the terrain:
// gravel bars, paths, pitches), wfkeep (rectangles { x, z, a: yaw, w, d } that plants and furniture leave free) and the terrain openings behind the walls in extras holes (src 'water'). Drawn by src/layers/waterfront.js.
// Global harbour.json: the long wharves and all small works in the sea, read by src/systems/boats.js.
import { shoreLines } from '../lib/waterfront-shore.mjs';
import { Env } from '../lib/waterfront-env.mjs';
import { makeRuns } from '../lib/waterfront-runs.mjs';
import { things, harbours } from '../lib/waterfront-things.mjs';
import { packRuns, packHoles, packDrapes } from '../lib/waterfront-pack.mjs';
export async function run(ctx) {
  const rv = ctx.readJSON('rivers.json'),
    inR = (a, b, c, d) => ctx.inRegion(a, b, c, d),
    S = shoreLines(rv, (a, b, c, d) => inR(a - 400, b - 400, c + 400, d + 400));
  const C = 64,
    N = 48000 / C,
    M = new Uint8Array(N * N),
    cl = (v) => Math.max(0, Math.min(N - 1, Math.floor((v + 24000) / C))); // cells with a shore within about 40 m
  const mark = (x0, z0, x1, z1, r) => {
    for (let j = cl(z0 - r); j <= cl(z1 + r); j++) for (let i = cl(x0 - r); i <= cl(x1 + r); i++) M[j * N + i] = 1;
  };
  for (const l of S.lines)
    for (let i = 0; i + 1 < l.P.length; i++) {
      const a = l.P[i],
        b = l.P[i + 1],
        n = Math.ceil((b.s - a.s) / 40);
      for (let k = 0; k < n; k++) {
        const x0 = a.x + ((b.x - a.x) * k) / n,
          z0 = a.z + ((b.z - a.z) * k) / n,
          x1 = a.x + ((b.x - a.x) * (k + 1)) / n,
          z1 = a.z + ((b.z - a.z) * (k + 1)) / n,
          r = a.ty === 'L' ? Math.min(200, (a.mg || 60) + 12) : 40;
        if (inR(Math.min(x0, x1) - r, Math.min(z0, z1) - r, Math.max(x0, x1) + r, Math.max(z0, z1) + r))
          mark(Math.min(x0, x1), Math.min(z0, z1), Math.max(x0, x1), Math.max(z0, z1), r);
      }
    }
  const env = new Env(ctx, (x0, z0, x1, z1) => {
    for (let j = cl(z0); j <= cl(z1); j++) for (let i = cl(x0); i <= cl(x1); i++) if (M[j * N + i]) return true;
    return false;
  });
  ctx.log('shore lines', S.lines.length, 'things beside water', env.n);
  const ports = harbours(S, env),
    W = makeRuns(S, env, inR, ctx.log, ports),
    bars = ctx.has('extras_bars.json') ? ctx.readJSON('extras_bars.json') : [],
    X = things({ rv, S, env, W, inR, bars, ports, log: ctx.log });
  const front = packRuns(W, X.crowns);
  ctx.writeExtras('wfront', front);
  ctx.writeExtras('wfitem', X.items);
  ctx.writeExtras('wfkeep', X.keep);
  ctx.writeExtras('wfdrape', packDrapes(X.drapes));
  ctx.writeGlobal('harbour', X.harbour);
  let others = [];
  try {
    others = ctx.readJSON('extras_holes.json').filter((q) => q.src !== 'water');
  } catch {
    /* nobody else opens the terrain */
  }
  ctx.writeExtras('holes', [...others, ...packHoles([...W.holes, ...X.holes])]);
  ctx.log('waterfront pieces', front.length, 'objects', X.items.length, 'areas', X.drapes.length);
}
