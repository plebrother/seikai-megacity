// Finds camera places in the real city, for pictures, reviews and flicker tests.
//   node tools/places.mjs --d 14 [--n 6] [--kind street,junction,station,bridge,roof,air] [--seed 1] [--hour 21] [--cams]
//     --d   district id (tools/district.mjs lists them), a comma list, or `all` (n places in every district);   --at x,z,r  instead: a circle in metres
//     --cams  prints only  --cam x,y,z,yaw,pitch,fov  for use as  node tools/shot.mjs index.html out.png $(node tools/places.mjs --d 14 --cams)
//             the same works with tools/flicker.mjs
// street: on the left sidewalk at eye height, looking along the road. junction: 14 m in front of a crossing. roof: 30 to 45 m above a street. air: 260 m.
import fs from 'node:fs';
import { makeCtx } from '../gen/lib/ctx.mjs';
import { ROADS as R, ROAD_LIST, ZONE_LIST, LU, NODE_KIND as K } from '../core/constants.js';
import { Rng } from '../core/rng.js';
import * as P from '../plan/masterplan.js';
const A = process.argv,
  arg = (k, d) => {
    const i = A.indexOf('--' + k);
    return i > 0 ? A[i + 1] : d;
  },
  has = (k) => A.includes('--' + k),
  kinds = arg('kind', 'street').split(','),
  n = +arg('n', 6),
  seed = +arg('seed', 1),
  hour = arg('hour'),
  at = arg('at')?.split(',').map(Number);
const ctx = makeCtx({ build: arg('build', 'build') }),
  g = ctx.readGraph('net.skt'),
  rail = ctx.has('rail.json') ? ctx.readJSON('rail.json') : { lines: [] },
  u8 = (f, T) => {
    const b = fs.readFileSync(`build/${f}`);
    return new T(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
  },
  DI = u8('district.u16', Uint16Array),
  ZO = u8('zones.u8', Uint8Array);
const cell = (x, z) =>
    Math.max(0, Math.min(LU.n - 1, Math.floor((z + 24000) / LU.res))) * LU.n +
    Math.max(0, Math.min(LU.n - 1, Math.floor((x + 24000) / LU.res))),
  dOf = (x, z) => DI[cell(x, z)],
  zOf = (x, z) => ZONE_LIST[ZO[cell(x, z)]]?.key ?? '?',
  yaw = (dx, dz) => (Math.atan2(dx, -dz) * 180) / Math.PI,
  cls = Object.fromEntries(Object.entries(R).map(([k, v]) => [v, k]));
const S = at
  ? [['at', null]]
  : (arg('d', 'all') === 'all'
      ? P.DISTRICTS
      : arg('d')
          .split(',')
          .map((i) => P.DISTRICTS.find((d) => d.id === +i))
    )
      .filter(Boolean)
      .map((d) => [d.id, d]);
const inside = (id, x, z) => (at ? Math.hypot(x - at[0], z - at[1]) < at[2] : dOf(x, z) === id);
const plen = (p) => {
    let s = 0;
    for (let i = 1; i < p.length; i++) s += Math.hypot(p[i][0] - p[i - 1][0], p[i][2] - p[i - 1][2]);
    return s;
  },
  on = (p, s) => {
    for (let i = 1; i < p.length; i++) {
      const l = Math.hypot(p[i][0] - p[i - 1][0], p[i][2] - p[i - 1][2]);
      if (s <= l || i === p.length - 1) {
        const t = Math.min(1, s / (l || 1));
        return {
          x: p[i - 1][0] + (p[i][0] - p[i - 1][0]) * t,
          y: p[i - 1][1] + (p[i][1] - p[i - 1][1]) * t,
          z: p[i - 1][2] + (p[i][2] - p[i - 1][2]) * t,
          dx: (p[i][0] - p[i - 1][0]) / (l || 1),
          dz: (p[i][2] - p[i - 1][2]) / (l || 1),
        };
      }
      s -= l;
    }
  };
const E = g.edges.filter((e) => !e.dead && e.pts.length > 1 && e.st !== 'T' && e.cls >= R.TRUNK),
  byD = new Map();
for (const e of E) {
  const m = e.pts[e.pts.length >> 1],
    id = at ? 'at' : dOf(m[0], m[2]);
  if (!inside(id, m[0], m[2])) continue;
  (byD.get(id) || byD.set(id, []).get(id)).push(e);
}
const J = new Map();
for (const q of g.nodes)
  if (q.kind === K.JUNCTION && q.edges.length > 2) {
    const id = at ? 'at' : dOf(q.x, q.z);
    if (inside(id, q.x, q.z)) (J.get(id) || J.set(id, []).get(id)).push(q);
  }
const ST = rail.lines.flatMap((l) => l.stations.map((s) => ({ ...s, line: l.zh || l.id }))),
  f1 = (v) => +v.toFixed(1);
const out = [];
for (const [id, d] of S)
  for (const kind of kinds) {
    const rng = new Rng((seed * 7919 + (d?.id ?? 0) * 131 + kinds.indexOf(kind)) >>> 0),
      L = byD.get(id) || [],
      used = [],
      push = (o) => {
        if (used.some((u) => Math.hypot(u.x - o.x, u.z - o.z) < 60)) return false;
        used.push(o);
        out.push({ d: d ? `${d.id} ${d.zh}` : 'at', kind, zone: zOf(o.x, o.z), ...o });
        return true;
      };
    const pick = (T) => T[Math.min(T.length - 1, Math.floor(rng.f(0, 1) * T.length))];
    for (let k = 0, m = 0; k < 400 && m < n; k++) {
      if (kind === 'street' || kind === 'roof' || kind === 'air') {
        if (!L.length) break;
        const w = pick(L);
        if (w.cls === R.STAIR || (kind === 'street' && (w.cls === R.ALLEY ? rng.f(0, 1) < 0.6 : false))) continue;
        const l = plen(w.pts);
        if (l < 30) continue;
        const q = on(w.pts, l * 0.3),
          o = kind === 'street' ? w.w / 2 + Math.max(0.3, (w.swL || 0) * 0.55) : 0,
          sd = w.swL > 0.8 ? 1 : 0,
          x = q.x + q.dz * o * sd,
          z = q.z - q.dx * o * sd; // left of the direction of travel
        if (
          push({
            x: f1(x),
            y: f1(q.y + (kind === 'street' ? 1.75 : kind === 'roof' ? rng.f(30, 45) : 260)),
            z: f1(z),
            yaw: f1(yaw(q.dx, q.dz)),
            pitch: kind === 'street' ? 4 : kind === 'roof' ? -14 : -22,
            fov: kind === 'street' ? 62 : 52,
            what: `${cls[w.cls]} ${g.names[w.name] || ''}`,
          })
        )
          m++;
      } else if (kind === 'junction') {
        const T = J.get(id) || [];
        if (!T.length) break;
        const q = k < 60 ? pick(T.filter((v) => v.ctrl === 1).length ? T.filter((v) => v.ctrl === 1) : T) : pick(T),
          w = g.edges[q.edges[0]],
          p = w.a === q.id ? w.pts : w.pts.slice().reverse(),
          c = on(p, Math.min(plen(p) * 0.6, 26));
        if (
          push({
            x: f1(c.x),
            y: f1(c.y + 3.2),
            z: f1(c.z),
            yaw: f1(yaw(-c.dx, -c.dz)),
            pitch: -5,
            fov: 64,
            what: `junction of ${q.edges.length} ${q.ctrl === 1 ? 'signals' : ''}${q.ex?.scramble ? ' scramble' : ''}`,
          })
        )
          m++;
      } else if (kind === 'station') {
        const T = ST.filter((s) => inside(id, s.x, s.z));
        if (k >= T.length) break;
        const s = T[k],
          a = rng.f(0, 6.283);
        if (
          push({
            x: f1(s.x + Math.cos(a) * 95),
            y: f1(s.y + 26),
            z: f1(s.z + Math.sin(a) * 95),
            yaw: f1(yaw(-Math.cos(a), -Math.sin(a))),
            pitch: -12,
            fov: 58,
            what: `station ${s.name} (${s.kind}, ${s.line})`,
          })
        )
          m++;
      } else if (kind === 'bridge') {
        const T = L.filter((e) => e.st === 'B' && plen(e.pts) > 40);
        if (!T.length) break;
        const w = pick(T),
          l = plen(w.pts),
          q = on(w.pts, l / 2),
          s = rng.f(0, 1) < 0.5 ? 1 : -1;
        if (
          push({
            x: f1(q.x + (q.dz * 70 - q.dx * 30) * s),
            y: f1(q.y + 9),
            z: f1(q.z + (-q.dx * 70 - q.dz * 30) * s),
            yaw: f1(yaw(-(q.dz * 70 - q.dx * 30) * s, (q.dx * 70 + q.dz * 30) * s)),
            pitch: -7,
            fov: 60,
            what: `bridge ${g.names[w.name] || ''} ${Math.round(l)} m`,
          })
        )
          m++;
      } else {
        console.error('unknown kind', kind);
        process.exit(1);
      }
    }
  }
const cam = (o) => [o.x, o.y, o.z, o.yaw, o.pitch, o.fov, ...(hour ? [hour] : [])].join(',');
if (has('cams')) console.log(out.map((o) => `--cam ${cam(o)}`).join(' '));
else if (has('json')) console.log(JSON.stringify(out));
else for (const o of out) console.log(`--cam ${cam(o)}   # ${o.d}, ${o.kind}, ${o.zone}, ${o.what}`);
void ROAD_LIST;
