// Read-only: promenades that break off in a step (mostly at bridges), sunken strips between a street and a promenade, dike paths cut by a railway, station exits without a paved way,
// streets that end right beside a road 2 m or more above or below them, without stairs.
//   node --max-old-space-size=8000 verify/wayside.mjs [--data public/data] [--threads 12]      writes build/wayside.json
import fs from 'node:fs';
import { parallel } from '../gen/lib/parallel.mjs';
import { ZONES, ZONE_LIST, ROADS as C } from '../core/constants.js';
import { makeCtx } from '../gen/lib/ctx.mjs';
import { SpatialGrid } from '../core/geo.js';
const arg = (k, d) => {
    const i = process.argv.indexOf('--' + k);
    return i > 0 ? process.argv[i + 1] : d;
  },
  data = arg('data', 'public/data'),
  t0 = Date.now(),
  { hypot, abs, min, max } = Math;
const list = fs
    .readdirSync(data + '/tiles')
    .filter((f) => f.endsWith('.skt'))
    .map((f) => f.slice(0, -4).split('_').map(Number)),
  rail = JSON.parse(fs.readFileSync(data + '/rail.json', 'utf8')),
  Z = fs.readFileSync('build/zones.u8'),
  n = Math.round(Math.sqrt(Z.length)),
  zone = (x, z) =>
    Z[
      min(n - 1, max(0, Math.floor(((z + 24000) / 48000) * n))) * n +
        min(n - 1, max(0, Math.floor(((x + 24000) / 48000) * n)))
    ];
const seen = new Set(),
  exits = [];
for (const l of rail.lines)
  for (const s of l.stations || []) {
    if (s.kind === 'under') continue;
    const k = `${s.name} ${Math.round(s.x / 200)} ${Math.round(s.z / 200)}`;
    if (seen.has(k)) continue;
    seen.add(k);
    for (const e of s.exits || [])
      exits.push({
        exit: 1,
        x: e.x,
        z: e.z,
        name: `${s.name}站 ${e.name}`,
        st: s.name,
        line: l.zh,
        kind: s.kind,
        sx: s.x,
        sz: s.z,
      });
  }
const jobs = [...list.map(([i, j]) => ({ i, j })), ...exits],
  R = await parallel(new URL('./lib/wayside-kernel.mjs', import.meta.url), jobs, {
    shared: { data },
    threads: +arg('threads', 12),
  }),
  tiles = R.slice(0, list.length).filter(Boolean),
  ex = R.slice(list.length).map((r, i) => ({ ...exits[i], ...r }));
// ---- ends of neighbouring pieces: how high is the step between them?
const pairs = (L, r) => {
  const G = new Map(),
    k = (x, z) => `${Math.floor(x / 2)} ${Math.floor(z / 2)}`,
    out = [];
  L.forEach((e, i) => {
    const q = k(e.x, e.z);
    (G.get(q) || G.set(q, []).get(q)).push(i);
  });
  L.forEach((e, i) => {
    for (let a = -1; a < 2; a++)
      for (let b = -1; b < 2; b++)
        for (const j of G.get(k(e.x + a * 2, e.z + b * 2)) || []) {
          const f = L[j];
          if (j <= i || hypot(f.x - e.x, f.z - e.z) > r) continue;
          if (e.dx * f.dx + e.dz * f.dz < 0) out.push([e, f]);
        }
  });
  return out;
};
const ends = tiles.flatMap((t) => t.ends),
  P = pairs(ends, 1.2),
  steps = P.map(([a, b]) => ({
    x: a.x,
    z: a.z,
    h: +abs(a.y - b.y).toFixed(2),
    bridge: a.u !== b.u,
    w: min(a.B, b.B),
  })).filter((s) => s.h > 0.45),
  at = steps.filter((s) => s.bridge),
  q = (L, k) => (L.length ? L.slice().sort((a, b) => a - b)[Math.floor(L.length * k)] : 0);
console.log(
  `promenades ${(tiles.reduce((s, t) => s + t.len, 0) / 1000).toFixed(0)} km; joints ${P.length}, with a step over 0.45 m ${steps.length}: at bridges ${at.length} of ${P.filter(([a, b]) => a.u !== b.u).length} (median ${q(
    at.map((s) => s.h),
    0.5,
  )} m, highest ${q(
    at.map((s) => s.h),
    0.9999,
  )} m), elsewhere ${steps.length - at.length}`,
);
const gap = tiles.flatMap((t) => t.gap),
  gl = tiles.reduce((s, t) => s + t.gapLen, 0),
  groups = [];
for (const g of gap) {
  const o = groups.find((v) => v.some((w) => hypot(w[0] - g[0], w[1] - g[1]) < 6));
  if (o) o.push(g);
  else groups.push([g]);
}
console.log(
  `sunken strips between street and promenade: ${groups.length} places, ${(gl / 1000).toFixed(1)} km, median depth ${q(
    gap.map((g) => g[2]),
    0.5,
  )} m; promenades a walker can get below from behind: ${(tiles.reduce((s, t) => s + t.slip, 0) / 1000).toFixed(1)} km`,
);
// ---- dike paths cut by a railway: two free ends on both sides of the tracks
const dk = tiles.flatMap((t) => t.dike),
  free = dk.filter((e) => e.c && !dk.some((f) => f !== e && hypot(f.x - e.x, f.z - e.z) < 2.5)),
  segs = rail.lines
    .filter((l) => l.kind !== 'metro')
    .flatMap((l) => l.pts.slice(1).map((p, i) => [l.pts[i], p]))
    .map(([a, b]) => {
      const v = (p) => (Array.isArray(p) ? [p[0], p[p.length - 1]] : [p.x, p.z]);
      return [...v(a), ...v(b)];
    }),
  cross = (a, b) =>
    segs.some(([x0, z0, x1, z1]) => {
      const s = (px, pz) => (x1 - x0) * (pz - z0) - (z1 - z0) * (px - x0),
        d = (b.x - a.x) * (z0 - a.z) - (b.z - a.z) * (x0 - a.x),
        e = (b.x - a.x) * (z1 - a.z) - (b.z - a.z) * (x1 - a.x);
      return s(a.x, a.z) * s(b.x, b.z) < 0 && d * e < 0;
    }),
  cut = [];
for (let i = 0; i < free.length; i++)
  for (let j = i + 1; j < free.length; j++) {
    const a = free[i],
      b = free[j],
      d = hypot(a.x - b.x, a.z - b.z);
    if (d < 110 && a.dx * b.dx + a.dz * b.dz < 0 && cross(a, b))
      cut.push({ a: [a.x, a.z], b: [b.x, b.z], d: +d.toFixed(0) });
  }
console.log(`dike paths: ${free.length} free ends, ${cut.length} places cut by a railway`);
const bad = ex.filter((e) => e.d === null || e.d > 6),
  st = new Map();
for (const e of ex) {
  const o = st.get(e.sx + ' ' + e.sz) || {
    st: e.st,
    line: e.line,
    kind: e.kind,
    x: e.sx,
    z: e.sz,
    zone: ZONE_LIST.find((v) => v.id === zone(e.sx, e.sz))?.zh,
    n: 0,
    bad: [],
  };
  o.n++;
  if (bad.includes(e)) o.bad.push(e.name.split(' ')[1]);
  st.set(e.sx + ' ' + e.sz, o);
}
const S = [...st.values()],
  wet = S.filter((s) => [ZONES.RIVERSIDE, ZONES.WATER].includes(zone(s.x, s.z)));
console.log(
  `stations above ground ${S.length}, exits ${ex.length}: without a paved way within 6 m ${bad.length} exits at ${S.filter((s) => s.bad.length).length} stations, all exits so at ${S.filter((s) => s.bad.length === s.n).length}; stations on a flood plain or over water ${wet.length}`,
);
for (const s of wet)
  console.log(
    '  ',
    s.st,
    s.line,
    Math.round(s.x),
    Math.round(s.z),
    s.zone,
    `exits without a way: ${s.bad.join(' ') || '-'} of ${s.n}`,
  );
// ---- dead ends within 6 m of the edge of a road on another level
const net = makeCtx({ build: 'build', base: null })
    .readGraph('net.skt')
    .edges.filter((e) => e?.pts && e.st !== 'T'),
  deg = new Map(),
  G = new SpatialGrid(40),
  below = [];
let dead = 0;
for (const e of net) {
  for (const k of [e.a, e.b]) deg.set(k, (deg.get(k) || 0) + 1);
  if (e.cls > C.RAMP && e.cls !== C.STAIR)
    for (let i = 1; i < e.pts.length; i++) {
      const a = e.pts[i - 1],
        b = e.pts[i];
      G.insert({ e, a, b }, min(a[0], b[0]), min(a[2], b[2]), max(a[0], b[0]), max(a[2], b[2]));
    }
}
for (const e of net) {
  if (e.st !== 'G' || e.cls <= C.RAMP) continue;
  for (const [k, p] of [
    [e.a, e.pts[0]],
    [e.b, e.pts[e.pts.length - 1]],
  ]) {
    if (deg.get(k) !== 1) continue;
    dead++;
    let w = null;
    G.query(p[0] - 20, p[2] - 20, p[0] + 20, p[2] + 20, (s) => {
      if (s.e === e || s.e.a === k || s.e.b === k) return;
      const dx = s.b[0] - s.a[0],
        dz = s.b[2] - s.a[2],
        t = max(0, min(1, ((p[0] - s.a[0]) * dx + (p[2] - s.a[2]) * dz) / (dx * dx + dz * dz || 1))),
        d = hypot(p[0] - s.a[0] - dx * t, p[2] - s.a[2] - dz * t) - s.e.w / 2 - max(s.e.swL || 0, s.e.swR || 0);
      if (d < 6 && (!w || d < w.d)) w = { d, h: s.a[1] + (s.b[1] - s.a[1]) * t - p[1] };
    });
    if (w && abs(w.h) >= 2) below.push({ x: +p[0].toFixed(1), z: +p[2].toFixed(1), h: +w.h.toFixed(2) });
  }
}
console.log(
  `dead ends ${dead}: ${below.length} beside a road 2 m or more above or below, without stairs (median ${q(
    below.map((b) => abs(b.h)),
    0.5,
  )} m)`,
);
fs.writeFileSync(
  'build/wayside.json',
  JSON.stringify({
    steps,
    below,
    gaps: groups.map((g) => ({
      x: g[0][0],
      z: g[0][1],
      n: g.length,
      deep: max(...g.map((v) => v[2])),
      wide: max(...g.map((v) => v[3])),
    })),
    cut,
    stations: S.filter((s) => s.bad.length || wet.includes(s)),
  }),
);
console.log(`${((Date.now() - t0) / 1000).toFixed(0)} s`);
process.exit(0);
