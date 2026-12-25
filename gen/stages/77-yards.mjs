// Stage 77: land inside the city that no lot, park or square has taken. Finds rectangles of free ground beside streets, tracks and quays (gen/lib/yards-find.mjs) and gives each a use
// (gen/lib/yards-uses.mjs). Written: extras `yards` (drawn by src/layers/yards.js: { x, z, y, a yaw, w, d, p depth of the foundation, r street level at the gate, g gate along x, k archetype,
// s seed, f floors, zn zone, i intensity, o 1 = reached from a street, v 1 = open to walkers }), `yardturn` (turning places at dead ends), rectangles with src 'yards' in `wfkeep` (plants and later
// stages keep off), and grounds of housing estates that were paved become lawns in `ground` (ky keeps the old kind). Can be run again.
import { ZONES as Z } from '../../core/constants.js';
import { inPoly, bbox } from '../../core/geo.js';
import { findYards } from '../lib/yards-find.mjs';
import { assign } from '../lib/yards-uses.mjs';
export async function run(ctx) {
  if (!ctx.has('extras_ground.json') || !ctx.has('buildings.skt')) return ctx.log('yards: no blocks yet');
  const read = (n, f) => {
    try {
      return ctx.has(n) ? ctx.readJSON(n) : f;
    } catch {
      return f;
    }
  };
  const ground = ctx.readJSON('extras_ground.json'),
    keep = read('extras_wfkeep.json', []);
  let old = 0;
  for (const g of ground)
    if (g.ky !== undefined) {
      g.k = g.ky;
      delete g.ky;
      old++;
    }
  const free = keep.filter((q) => q.src !== 'yards');
  if (free.length < keep.length) ctx.writeExtras('wfkeep', free); // gather() reads the file
  const squares = read('superblocks.json', [])
    .flatMap((q) => q.areas || [])
    .filter((a) => Number.isFinite(a.x) && (a.kind === 'station' || a.kind === 'square' || a.role === 'square'))
    .map((a) => [a.x, a.z, 46]);
  const { list, turns: ends, Bl, kind, D } = await findYards(ctx, { ground, squares }),
    zones = D.zones,
    I = ctx.readArr('intensity.u8'),
    cell = (x, z) => Math.floor((z + 24000) / 20) * 2400 + Math.floor((x + 24000) / 20);
  const { out, count, missed } = await assign(list, {
    zoneAt: (x, z) => zones[cell(x, z)],
    intAt: (x, z) => I[cell(x, z)] / 255,
  });
  // turning places keep clear of the yards and of each other
  const N = new Map(),
    key = (x, z) => Math.floor(x / 150) * 1009 + Math.floor(z / 150),
    near = (x, z) => [-1, 0, 1].flatMap((i) => [-1, 0, 1].flatMap((j) => N.get(key(x + i * 150, z + j * 150)) || [])),
    put = (q) => (N.get(key(q.x, q.z)) || N.set(key(q.x, q.z), []).get(key(q.x, q.z))).push(q);
  out.forEach(put);
  const turns = [];
  for (const t of ends) {
    if (
      near(t.x, t.z).some((q) => {
        const c = Math.cos(q.a),
          s = Math.sin(q.a),
          dx = t.x - q.x,
          dz = t.z - q.z;
        return (
          Math.hypot(
            Math.max(0, Math.abs(dx * c - dz * s) - (q.w || 0) / 2),
            Math.max(0, Math.abs(dx * s + dz * c) - (q.d || 0) / 2),
          ) <
          t.r + (q.w ? 0.8 : q.r + 1.5)
        );
      })
    )
      continue;
    turns.push(t);
    put(t);
  }
  // paved estates with much open land become lawns, like the ones beside them
  const at = new Map(ground.map((g) => [`${g.x},${g.z}`, g]));
  let lawns = 0;
  const L = [];
  for (let k = 0; k < kind.length; k++)
    if (Bl.bi[k * 5] === Z.DANCHI && kind[k] < 2) {
      const P = [];
      for (let i = Bl.ro[Bl.bi[k * 5 + 3]]; i < Bl.ro[Bl.bi[k * 5 + 3] + 1]; i++)
        P.push([Bl.P[i * 3], Bl.P[i * 3 + 1]]);
      L.push({ k, P, b: bbox(P), A: Bl.bf[k * 4 + 2], s: 0 });
    }
  const G = new Map();
  L.forEach((q) => {
    for (let i = Math.floor(q.b.x0 / 100); i <= Math.floor(q.b.x1 / 100); i++)
      for (let j = Math.floor(q.b.z0 / 100); j <= Math.floor(q.b.z1 / 100); j++) {
        const e = i * 1009 + j;
        (G.get(e) || G.set(e, []).get(e)).push(q);
      }
  });
  const S = D.lots;
  for (let i = 0; i < S.length; i += 6)
    for (const q of G.get(Math.floor(S[i] / 100) * 1009 + Math.floor(S[i + 1] / 100)) || [])
      if (inPoly(q.P, S[i], S[i + 1])) {
        q.s += S[i + 3] * S[i + 4];
        break;
      }
  for (const q of L) {
    if (!ctx.inRegion(q.b.x0, q.b.z0, q.b.x1, q.b.z1)) continue;
    const g = at.get(`${Bl.gp[Bl.go[q.k]]},${Bl.gp[Bl.go[q.k] + 1]}`);
    if (g && q.s < q.A * 0.62 && q.A - q.s > 700) {
      g.ky = g.k;
      g.k = 4;
      lawns++;
    }
  }
  if (lawns || old) ctx.writeExtras('ground', ground);
  const r2 = (v) => Math.round(v * 100) / 100,
    K = [];
  for (const y of out) {
    const nx = Math.ceil(y.w / 40),
      nz = Math.ceil(y.d / 40),
      c = Math.cos(y.a),
      s = Math.sin(y.a);
    for (let i = 0; i < nx; i++)
      for (let j = 0; j < nz; j++) {
        const u = ((i + 0.5) / nx - 0.5) * y.w,
          v = ((j + 0.5) / nz - 0.5) * y.d;
        K.push({
          x: r2(y.x + u * c + v * s),
          z: r2(y.z - u * s + v * c),
          a: y.a,
          w: r2(y.w / nx + 0.1),
          d: r2(y.d / nz + 0.1),
          src: 'yards',
        });
      }
  }
  for (const t of turns) K.push({ x: r2(t.x), z: r2(t.z), a: 0, w: 15, d: 15, src: 'yards' });
  ctx.writeExtras('yards', out);
  ctx.writeExtras(
    'yardturn',
    turns.map((t) => ({ ...t, x: r2(t.x), z: r2(t.z), a: Math.round(t.a * 1e4) / 1e4 })),
  );
  ctx.writeExtras('wfkeep', [...free, ...K]);
  ctx.log(
    `yards ${out.length}, ${(out.reduce((s, y) => s + y.w * y.d, 0) / 1e6).toFixed(2)} km2, no type for ${missed.length}; turning places ${turns.length}; ${lawns} estates turned green; ${Object.entries(
      count,
    )
      .sort((a, b) => b[1] - a[1])
      .map(([k, n]) => `${k} ${n}`)
      .join(', ')}`,
  );
}
