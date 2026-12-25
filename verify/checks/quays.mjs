// Big ships at their berths: the hull may never reach over the quay line while a ship arrives with its tugs, lies there or leaves. Uses the real routes and the real simulation.
import fs from 'node:fs';
import { Traffic } from '../../src/systems/boats.sim.js';
import { decodePack } from '../../core/pack.js';
import { HeightField } from '../../core/heightfield.js';
import { buildWater } from '../../src/systems/water-geometry.js';
import { planBoats } from '../../src/systems/boats.routes.js';
import { props } from '../../src/props/boats.js';
export const title = 'Ships: no hull over the quay while it arrives or leaves';
const STEPS = 200,
  LIMIT = -0.3; // m, a hull corner may touch the fenders
/** Everything stage 90 wrote for the boats, as the browser reads it. */
export function plan(dir) {
  const rd = (n) => JSON.parse(fs.readFileSync(`${dir}/${n}`)),
    b = fs.readFileSync(`${dir}/height50.skt`),
    p = decodePack(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)),
    h = new Float32Array(p.arrays.h.length);
  for (let i = 0; i < h.length; i++) h[i] = p.meta.h0 + p.arrays.h[i] * p.meta.hs;
  const ground = new HeightField(h, p.meta.n, p.meta.res),
    rivers = rd('rivers.json'),
    G = planBoats({
      field: buildWater(rivers, ground).field,
      ground,
      rivers,
      majors: rd('majors.json'),
      rail: rd('rail.json'),
      defs: new Map(Object.entries(props)),
    });
  let r;
  while (!(r = G.next()).done);
  return r.value;
}
/** Smallest distance of a hull corner from the line through the side of the berth, m; negative = over the quay. */
export function clearance(v, i) {
  const l = v.legs[i],
    from = i ? v.legs[i - 1] : null,
    berth = l.away ? v.legs[i - 2] : l,
    o = [0, 0, 0, 0];
  if (from?.t === 'go') {
    v.on(from.track, from.track.len, o);
    v.from = [o[0], o[1], o[3], 0];
  } else v.from = [berth.x, berth.z, berth.h, 0];
  const far = l.away ? l : { x: v.from[0], z: v.from[1] },
    D = Math.hypot(far.x - berth.x, far.z - berth.z) || 1,
    nx = (far.x - berth.x) / D,
    nz = (far.z - berth.z) / D;
  let worst = 1e9;
  for (let k = 0; k <= STEPS; k++) {
    v.t = (l.T * k) / STEPS;
    Traffic.prototype.pose.call(null, v, l);
    const s = Math.sin(v.h),
      c = Math.cos(v.h);
    for (const a of [-0.5, 0.5])
      for (const q of [-0.5, 0.5])
        worst = Math.min(
          worst,
          (v.x + s * v.L * a + c * v.B * q - berth.x) * nx + (v.z + c * v.L * a - s * v.B * q - berth.z) * nz + v.B / 2,
        );
  }
  return worst;
}
export async function check({ data }) {
  const failures = [];
  let moves = 0,
    worst = 1e9,
    ships = 0;
  for (const v of plan(data).vessels) {
    if (!v.legs?.some((l) => l.t === 'pose' && l.assist)) continue;
    ships++;
    v.legs.forEach((l, i) => {
      if (l.t !== 'pose' || !l.assist) return;
      const m = clearance(v, i);
      moves++;
      worst = Math.min(worst, m);
      if (m < LIMIT)
        failures.push({
          what: `${v.prop} ${l.away ? 'leaves' : 'arrives'}: hull over the quay`,
          at: [Math.round(l.x), Math.round(l.z)],
          value: +m.toFixed(1),
          limit: LIMIT,
        });
    });
  }
  return { pass: !failures.length && ships > 0, metrics: { ships, moves, closest_m: +worst.toFixed(2) }, failures };
}
