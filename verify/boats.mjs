// Checks the ship traffic without a browser: node verify/boats.mjs [--data public/data] [--hours 2] [--terrain build/terrain.f32]
// Every point of every route must lie on water, away from low bridges; moored boats must float; simulated vessels must not touch.
import fs from 'node:fs';
import { decodePack } from '../core/pack.js';
import { HeightField } from '../core/heightfield.js';
import { buildWater } from '../src/systems/water-geometry.js';
import { planBoats } from '../src/systems/boats.routes.js';
import { Traffic } from '../src/systems/boats.sim.js';
import { props } from '../src/props/boats.js';
const arg = (k, d) => {
    const i = process.argv.indexOf('--' + k);
    return i < 0 ? d : process.argv[i + 1];
  },
  dir = arg('data', 'public/data'),
  rd = (n) => JSON.parse(fs.readFileSync(`${dir}/${n}`)),
  opt = (n, d) => (fs.existsSync(`${dir}/${n}`) ? rd(n) : d);
const b = fs.readFileSync(`${dir}/height50.skt`),
  p = decodePack(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)),
  H = new Float32Array(p.arrays.h.length);
for (let i = 0; i < H.length; i++) H[i] = p.meta.h0 + p.arrays.h[i] * p.meta.hs;
const ground = new HeightField(H, p.meta.n, p.meta.res),
  rivers = rd('rivers.json'),
  field = buildWater(rivers, ground).field,
  defs = new Map(Object.entries(props));
let t0 = performance.now(),
  long = 0,
  last = t0;
let fine = ground;
if (arg('terrain')) {
  const t = fs.readFileSync(arg('terrain')),
    a = new Float32Array(t.buffer, t.byteOffset, t.length / 4),
    n = Math.sqrt(a.length);
  fine = new HeightField(a, n, 48000 / (n - 1));
}
const G = planBoats({
  field,
  ground,
  rivers,
  majors: [...rd('majors.json'), ...opt('bridges.json', [])],
  rail: rd('rail.json'),
  defs,
  harbour: opt('harbour.json', null),
});
let r,
  k = 0;
const slow = [];
while (!(r = G.next()).done) {
  const n = performance.now();
  if (n - last > 40) slow.push(k + ':' + ((n - last) | 0));
  long = Math.max(long, n - last);
  last = n;
  k++;
}
const P = r.value;
let bad = 0;
const fail = (...a) => {
  if (bad++ < 30) console.log('  FAIL', ...a);
};
const kinds = {};
for (const v of P.vessels) kinds[v.prop] = (kinds[v.prop] || 0) + 1;
console.log(
  `plan ${(performance.now() - t0) | 0} ms, longest step ${long | 0} ms (${slow.join(' ')} of ${k}); moving ${P.vessels.length}, moored ${P.still.length}, fixed ${P.fixed.length}, tug pairs ${P.pairs.length}, basins ${P.basins.length}`,
);
console.log(
  Object.entries(kinds)
    .map((k) => k.join(' '))
    .join(', '),
);
for (const w of P.warnings) console.log('  note:', w);
if (process.argv.includes('--list')) {
  for (const k of P.basins) console.log('basin', k.line, k.x | 0, k.z | 0, 'w', k.w | 0, 'd', k.d | 0);
  for (const f of P.fixed) if (/pontoon|jetty_module|dock/.test(f.id)) console.log(f.id, f.x | 0, f.z | 0);
  for (const s of P.still) if (s.berth || s.anchor) console.log(s.id, s.x | 0, s.z | 0, s.anchor ? 'anchor' : 'berth');
  for (const v of P.vessels) {
    const l = v.legs.find((q) => q.t === 'stay'),
      q = v.legs.find((q) => q.t === 'pose');
    if (v.L > 80) console.log(v.prop, q ? `${q.x | 0} ${q.z | 0}` : '');
  }
}
const dry = (x, z, need) => {
    if (Math.abs(x) > 23800 || z > 23800) return false;
    const l = field.level(x, z);
    return l === null || fine.at(x, z) > l - need;
  },
  o = [0, 0, 0, 0],
  seen = new Set();
for (const v of [...P.vessels, ...P.pairs.flatMap((q) => q.tugs)])
  for (const l of v.out
    ? [
        { t: 'go', track: v.out },
        { t: 'go', track: v.home },
      ]
    : v.legs) {
    if (l.t === 'pose') {
      for (const k of [-0.42, 0, 0.42])
        if (dry(l.x + Math.sin(l.h) * v.L * k, l.z + Math.cos(l.h) * v.L * k, 0.3))
          fail(v.prop, 'berth on land', l.x | 0, l.z | 0);
      continue;
    }
    if (l.t !== 'go') continue;
    const key = v.prop + P.tracks.indexOf(l.track);
    if (seen.has(key)) continue;
    seen.add(key);
    let n = 0,
      w = null,
      turn = 0;
    const s0 = 0;
    for (let s = s0; s <= l.track.len; s += 8) {
      v.on(l.track, s, o);
      for (const k of [-0.42, 0, 0.42])
        if (dry(o[0] + Math.sin(o[3]) * v.L * k, o[1] + Math.cos(o[3]) * v.L * k, Math.min(0.4, v.L * 0.03))) {
          n++;
          w = [o[0] | 0, o[1] | 0, s | 0, l.track.len | 0];
        }
      if (P.nav.low.some((q) => q[4] < defs.get(v.prop).air && Math.hypot(q[0] - o[0], q[1] - o[1]) < 14)) {
        n++;
        w = ['bridge', o[0] | 0, o[1] | 0];
      }
    }
    if (n) fail(v.prop, 'route', n, 'points', ...w);
  }
for (const s of P.still) {
  const L = props[s.id].size[2];
  for (const k of [-0.42, 0, 0.42])
    if (dry(s.x + Math.sin(s.h) * L * k, s.z + Math.cos(s.h) * L * k, 0.05)) {
      fail(s.id, 'moored on land', s.x | 0, s.z | 0, field.level(s.x, s.z), fine.at(s.x, s.z).toFixed(1));
      break;
    }
}
const T = new Traffic(P.vessels),
  hours = +arg('hours', 1),
  dt = 0.5,
  hit = new Map(),
  pts = (v) => [-0.4, 0, 0.4].map((k) => [v.x + Math.sin(v.h) * v.L * k, v.z + Math.cos(v.h) * v.L * k]);
let ms = 0,
  held = 0,
  move = 0;
const S = P.still.map((s) => ({
  prop: s.id,
  x: s.x,
  z: s.z,
  h: s.h,
  L: props[s.id].size[2],
  B: props[s.id].size[0],
  still: 1,
}));
for (let t = 0; t < hours * 3600; t += dt) {
  const a = performance.now();
  T.update(dt);
  for (const q of P.pairs) q.update(dt);
  ms += performance.now() - a;
  if ((t * 2) % 40) continue;
  const all = [...P.vessels.filter((v) => !v.lone), ...P.pairs.flatMap((q) => q.tugs)];
  for (const v of all) {
    if (v.leg?.t === 'go') {
      move++;
      if (v.v < 0.05) held++;
    }
    if (!Number.isFinite(v.x + v.z + v.h)) {
      fail(v.prop, 'NaN');
      break;
    }
  }
  for (let i = 0; i < all.length; i++)
    for (const w of [...all.slice(i + 1), ...S]) {
      const v = all[i];
      if (
        v.z > 30000 ||
        Math.hypot(v.x - w.x, v.z - w.z) > (v.L + w.L) / 2 ||
        (v.tug && w.L > 80) ||
        (w.tug && v.L > 80)
      )
        continue;
      const g = T.gap(v, [v.x, v.z, 0, v.h], w, [w.x, w.z, 0, w.h]);
      if (g < -0.6) {
        const k = v.prop + '+' + w.prop + (w.still ? ' moored' : ''),
          h = hit.get(k) || [0, 0, 0, 0];
        h[0]++;
        if (g < h[1]) {
          h[1] = +g.toFixed(1);
          h[2] = v.x | 0;
          h[3] = v.z | 0;
        }
        hit.set(k, h);
      }
    }
}
for (const [k, h] of hit) fail('contact', k, h[0], 'samples, worst', h[1], 'm at', h[2], h[3]);
console.log(
  `simulated ${hours} h: ${(ms / ((hours * 3600) / dt)).toFixed(3)} ms per step, ${((100 * held) / Math.max(1, move)).toFixed(1)} % of sailing vessels stopped`,
);
console.log(bad ? bad + ' failures' : 'boats ok');
process.exitCode = bad ? 1 : 0;
