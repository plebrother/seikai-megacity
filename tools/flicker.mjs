// Render-level flicker check on standard views (tools/views.json) or given cameras.
//   node tools/flicker.mjs [--url "index.html?data=data"] [--views bay,cbd_air | --views all] [--cam "x,y,z,yaw,pitch[,fov[,hour]]" ...]
//   [--hour 21: instead of the hour of the views] [--shots dir] (also saves the views) [--map src/a.js=src/a.dev.js ...]
// Flickering pixels are counted in ppm, split in "solid" (inside surfaces: z fighting, broken shadows, noisy patterns; the serious ones) and
// "edge" (thin lines along silhouettes and creases). FAIL: solid jitter > 15, solid glide > 400. Edges only fail when they are really many
// (jitter > 600, glide > 1000), before that they are a remark. A failed glide is repeated with steps of 0.03 m and 6 mm: regular patterns and
// the writing on signs close to the camera alias when they move by whole pixels per frame, that is speed and no shimmer. A test during which tiles arrived is repeated.
import fs from 'node:fs';
import { openPage } from './lib/page.mjs';
const A = process.argv.slice(2),
  o = { url: 'index.html' },
  cams = [],
  map = {};
for (let i = 0; i < A.length; i++)
  if (A[i] === '--cam') cams.push(A[++i]);
  else if (A[i] === '--map') {
    const [a, b] = A[++i].split('=');
    map[a] = b;
  } else if (A[i].startsWith('--')) o[A[i].slice(2)] = A[++i];
const V = JSON.parse(fs.readFileSync(new URL('./views.json', import.meta.url))),
  names = (o.views ?? (cams.length ? '' : 'bay,cbd_air,sakaya,river')).split(',').filter(Boolean),
  list = (names[0] === 'all' ? Object.keys(V) : names).map((n) => [n, V[n]]);
for (const n of names)
  if (n !== 'all' && !V[n]) {
    console.error(`unknown view ${n}, known: ${Object.keys(V).join(' ')}`);
    process.exit(2);
  }
cams.forEach((c, i) =>
  list.push([cams.length > 1 ? `cam${i + 1}` : 'cam', c.split(',').map((v) => (v === '' ? undefined : +v))]),
);
const { page, logs, close } = await openPage(o.url, { w: 1280, h: 720, map, timeout: +(o.timeout || 300) * 1000 });
let bad = 0;
const at = (s) =>
  s
    .slice(0, 5)
    .map((q) => `${q.n} px at screen ${q.px}${q.at ? ` world ${q.at} dist ${q.dist}` : ' sky'}`)
    .join(' | ');
try {
  for (const [n, v] of list) {
    const r = await page.evaluate(
      async ([q, hour]) => {
        const a = window.__app;
        if (!a.params?.get('weather')) a.weather?.set('clear', 0);
        /* petals fly through the picture */ a.setView({
          x: q[0],
          y: q[1],
          z: q[2],
          yaw: q[3],
          pitch: q[4],
          fov: q[5] || 50,
          hour: hour ?? q[6] ?? 12.6,
        });
        /* never the hour of the camera before */ const F = await import('/src/engine/flicker.js'),
          W = (window.__cells ||= { n: 0 });
        let ok = (await a.settle(40000)) || (await a.settle(40000));
        if (!W.on && a.tiles) {
          W.on = true;
          a.tiles.onCell(() => W.n++);
        }
        if (a.pipe.sh) a.pipe.sh.sync = false; // redraw the far shadow maps in slices like the running city
        const run = async (f) => {
          let r;
          for (let k = 0; k < 4; k++) {
            const n = W.n;
            r = f();
            if (W.n === n) return r;
            ok = await a.settle(40000);
          }
          ok = false;
          return r;
        };
        const j = await run(() => F.jitterTest(a));
        let g = await run(() => F.glideTest(a)),
          first = null;
        if (g.solid > 400 || g.edge > 1000) {
          first = g.ppm;
          for (const s of [0.03, 0.006])
            if (g.solid > 400 || g.edge > 1000) g = await run(() => F.glideTest(a, { step: s }));
        }
        return { ok, j, g, first };
      },
      [v, o.hour === undefined ? undefined : +o.hour],
    );
    const { j, g, first } = r,
      f = j.solid > 15 || g.solid > 400 || j.edge > 600 || g.edge > 1000;
    if (f) bad++;
    console.log(
      `${f ? 'FAIL' : 'ok  '} ${n.padEnd(11)} jitter solid ${j.solid} edge ${j.edge}, glide solid ${g.solid} edge ${g.edge} ppm${first !== null ? ` (step ${g.step}, with 0.12: ${first})` : ''}${r.ok ? '' : ' (tiles still loading: not reliable)'}`,
    );
    if (j.solid > 15) console.log('   z-fight:', at(j.spots));
    if (j.edge > 200) console.log('   unsteady edges:', at(j.edgeSpots));
    if (g.solid > 400) console.log('   shimmer:', at(g.spots));
    if (g.edge > 600) console.log('   shimmering edges:', at(g.edgeSpots));
    if (o.shots) {
      fs.mkdirSync(o.shots, { recursive: true });
      await page.screenshot({ path: `${o.shots}/${n}.png` });
    }
  }
} finally {
  for (const l of [...new Set(logs)].slice(0, 10)) console.log(l.slice(0, 600));
  await close();
}
process.exitCode = bad ? 1 : 0;
