// A robot walks through the city with the real walk mode and notes where it gets stuck: along promenades and dikes (both ways, across every seam), along sidewalks, pedestrian streets and stairs.
//   node --max-old-space-size=8000 verify/walkrobot.mjs --kind shore [--share 1] [--threads 20] [--tiles 28_57,...]      kind: shore | street;   share: part of the tiles;   writes build/walk_<kind>.json
import fs from 'node:fs';
import { parallel } from '../gen/lib/parallel.mjs';
const arg = (k, d) => {
    const i = process.argv.indexOf('--' + k);
    return i > 0 ? process.argv[i + 1] : d;
  },
  kind = arg('kind', 'shore'),
  data = arg('data', 'public/data'),
  share = +arg('share', 1),
  t0 = Date.now();
let list =
  arg('tiles')?.split(',') ||
  fs
    .readdirSync(data + '/tiles')
    .filter((f) => f.endsWith('.skt'))
    .map((f) => f.slice(0, -4));
const mix = (k) =>
  (Math.imul(
    [...k].reduce((s, c) => Math.imul(s ^ c.charCodeAt(0), 16777619), 2166136261),
    2654435761,
  ) >>>
    0) /
  4294967296;
if (!arg('tiles')) list = list.filter((k) => mix(k) < share);
const R = (
    await parallel(
      new URL('./lib/walk-kernel.mjs', import.meta.url),
      list.map((k) => ({ i: +k.split('_')[0], j: +k.split('_')[1], kind })),
      { shared: { data }, threads: +arg('threads', 20) },
    )
  ).filter((r) => r && r.n),
  hit = R.flatMap((r) => r.hit.map((h) => ({ ...h, k: r.k }))),
  len = R.reduce((s, r) => s + r.len, 0),
  by = {};
for (const h of hit) {
  const w =
      h.why.split(' ')[0] +
      (/step up|drop/.test(h.why) ? (parseFloat(h.why.split(' ').pop()) > 0.95 ? ' > 0.95' : ' < 0.95') : ''),
    q = (by[w] ||= { n: 0, e: [] });
  q.n++;
  if (q.e.length < 5) q.e.push(`${h.x},${h.y},${h.z} ${h.why} ${h.tag}`);
}
console.log(
  `${kind}: ${list.length} tiles, ${R.reduce((s, r) => s + r.n, 0)} walks, ${(len / 1000).toFixed(1)} km, stuck ${hit.length} times (${(hit.length / (len / 1000)).toFixed(2)} per km), climbed ${R.reduce((s, r) => s + r.hop, 0)} times, ${((Date.now() - t0) / 1000).toFixed(0)} s`,
);
for (const [w, q] of Object.entries(by).sort((a, b) => b[1].n - a[1].n))
  console.log(String(q.n).padStart(6), w.padEnd(16), q.e.join(' | '));
fs.writeFileSync(`build/walk_${kind}.json`, JSON.stringify({ len, hit }));
process.exit(0);
