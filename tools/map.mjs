// Draws the build artifacts as a map, north up.
//   node tools/map.mjs out.png [--rect x0,z0,x1,z1 (metres)] [--px 1500] [--layers relief,zones,intensity,roads,rail,buildings,districts] [--build build] [--base build] [--graph arterials.skt,...] [--water 1]
import os from 'node:os';
try {
  os.setPriority(os.constants.priority.PRIORITY_BELOW_NORMAL);
} catch {
  /* keep the normal one */
}
import { makeCtx } from '../gen/lib/ctx.mjs';
import { Canvas } from './lib/canvas.mjs';
import { ZONE_LIST, LU, HM } from '../core/constants.js';
import { lotCorners } from '../core/geo.js';
const arg = (k, d) => {
  const i = process.argv.indexOf('--' + k);
  return i > 0 ? process.argv[i + 1] : d;
};
const out = process.argv[2] || 'shots/map.png',
  ctx = makeCtx({ build: arg('build', 'build'), base: arg('base', null) });
const [x0, z0, x1, z1] = arg('rect', '-24000,-24000,24000,24000').split(',').map(Number),
  px = +arg('px', 1500),
  py = Math.round((px * (z1 - z0)) / (x1 - x0));
const L = new Set(arg('layers', 'relief,zones,roads,rail').split(',')),
  s = px / (x1 - x0),
  C = new Canvas(px, py);
const H = ctx.height(ctx.has('terrain.f32') && !L.has('raw') ? 'terrain.f32' : 'terrain_raw.f32'),
  W = ctx.readArr('water_mask.u8');
const Zn = L.has('zones') && ctx.has('zones.u8') ? ctx.lu() : null,
  In = L.has('intensity') ? ctx.lu('intensity.u8') : null;
const mix = (a, b, t) => {
  let o = 0;
  for (const k of [16, 8, 0]) o |= Math.round(((a >> k) & 255) * (1 - t) + ((b >> k) & 255) * t) << k;
  return o;
};
const ramp = [
  [0, 0xcfe3b8],
  [40, 0xe3e6b4],
  [120, 0xe0cf9a],
  [300, 0xc9a978],
  [700, 0xa88a70],
  [1300, 0xf4f4f4],
];
const st = Math.max(10, 1 / s);
for (let j = 0; j < py; j++)
  for (let i = 0; i < px; i++) {
    const x = x0 + (i + 0.5) / s,
      z = z0 + (j + 0.5) / s,
      w =
        W[
          Math.min(HM.n - 1, Math.max(0, Math.round((z + 24000) / 10))) * HM.n +
            Math.min(HM.n - 1, Math.max(0, Math.round((x + 24000) / 10)))
        ];
    let c;
    if (w) c = w === 1 ? mix(0x8fcdf0, 0x3d86c6, Math.min(1, -H.at(x, z) / 35)) : w === 2 ? 0x4aa0dc : 0x58b4d8;
    else {
      const y = H.at(x, z);
      c = 0xffffff;
      for (let k = 1; k < ramp.length; k++)
        if (y <= ramp[k][0] || k === ramp.length - 1) {
          c = mix(
            ramp[k - 1][1],
            ramp[k][1],
            Math.min(1, Math.max(0, (y - ramp[k - 1][0]) / (ramp[k][0] - ramp[k - 1][0]))),
          );
          break;
        }
      if (Zn) c = mix(c, ZONE_LIST[Zn.at(x, z)].color, 0.72);
      if (In) c = mix(0xffffff, 0xd02020, In.at(x, z) / 255);
      if (L.has('relief')) {
        const n = H.normal(x, z, st),
          l = Math.max(0, Math.min(1.15, (-n[0] * 0.6 + n[1] * 0.62 - n[2] * 0.5) / 0.62));
        c = mix(0x203048, c, Math.min(1, 0.25 + 0.75 * l));
      }
    }
    C.put(j * px + i, c);
  }
const X = (x) => (x - x0) * s,
  Y = (z) => (z - z0) * s,
  pad = 60 / s;
const vis = (p) => p[0] > x0 - pad * 50 && p[0] < x1 + pad * 50 && p[2] > z0 - pad * 50 && p[2] < z1 + pad * 50;
if (L.has('buildings') && ctx.has('buildings.skt')) {
  const { arrays: A } = ctx.readPack('buildings.skt'),
    f = A.b_f32;
  for (let i = 0; i < f.length; i += 9) {
    if (f[i] < x0 || f[i] > x1 || f[i + 2] < z0 || f[i + 2] > z1) continue;
    C.poly(
      lotCorners(f[i], f[i + 2], f[i + 3], f[i + 4], f[i + 5]).map((p) => [X(p[0]), Y(p[1])]),
      mix(0xf4efe6, 0x3a5f9a, Math.min(1, f[i + 6] / 120)),
    );
  }
}
for (const f of arg('graph') ? arg('graph').split(',') : L.has('roads') ? ['net.skt', 'majors.skt'] : [])
  if (ctx.has(f)) {
    const g = ctx.readGraph(f),
      col = [
        0x2f9e44, 0x51cf66, 0xe8590c, 0xe8590c, 0xf08c00, 0xffffff, 0xffffff, 0xf4f4f4, 0xe4e4e4, 0xc98f4a, 0xd0c8e0,
        0xffc0cb, 0xb08968, 0xdddddd,
      ];
    for (const e of g.edges.slice().sort((a, b) => a.lvl - b.lvl || b.cls - a.cls)) {
      if (!vis(e.pts[0]) && !vis(e.pts[e.pts.length - 1])) continue;
      const w = Math.max(e.cls <= 1 ? 1.4 : e.cls <= 4 ? 1.1 : 0.35, e.w * s);
      for (let i = 1; i < e.pts.length; i++)
        C.line(
          X(e.pts[i - 1][0]),
          Y(e.pts[i - 1][2]),
          X(e.pts[i][0]),
          Y(e.pts[i][2]),
          w,
          e.st === 'T' ? 0x8ab89a : e.st === 'U' ? 0x6a5acd : col[e.cls],
          e.st === 'T' ? 0.5 : 1,
        );
    }
    break;
  }
if (L.has('rail') && ctx.has('rail.json'))
  for (const l of ctx.readJSON('rail.json').lines) {
    for (let i = 1; i < l.pts.length; i++)
      C.line(
        X(l.pts[i - 1][0]),
        Y(l.pts[i - 1][2]),
        X(l.pts[i][0]),
        Y(l.pts[i][2]),
        Math.max(1.2, 4 * s),
        l.color,
        l.st?.[i - 1] === 'T' ? 0.55 : 1,
      );
    for (const q of l.stations)
      if (q.name) {
        C.disc(X(q.x), Y(q.z), 3, 0x222222);
        C.disc(X(q.x), Y(q.z), 2, 0xffffff);
      }
  }
C.save(out);
console.log('saved', out, px + 'x' + py);
