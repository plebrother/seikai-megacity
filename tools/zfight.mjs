// Strict test for real z fighting at many places of the city, one page load.
//   node tools/zfight.mjs [--url "index.html?data=data"] [--views all | bay,river] [--cam "x,y,z,yaw,pitch[,fov[,hour]]" ...] [--limit 12] [--shots dir] [--map a=b]
//   node tools/zfight.mjs $(node tools/places.mjs --d all --n 1 --kind street --cams)
// Prints one line per place; FAIL with world positions where two faces share a plane (then: node verify/at.mjs --at x,z names the building).
import fs from 'node:fs';
import { openPage } from './lib/page.mjs';
const A = process.argv.slice(2),
  all = (k) => A.flatMap((v, i) => (A[i - 1] === '--' + k ? [v] : [])),
  g = (k, d) => all(k)[0] ?? d,
  V = JSON.parse(fs.readFileSync(new URL('./views.json', import.meta.url))),
  cams = all('cam'),
  names = g('views', cams.length ? '' : 'all')
    .split(',')
    .filter(Boolean),
  limit = +g('limit', 12),
  maps = all('map');
const list = [
    ...(names[0] === 'all' ? Object.keys(V) : names).map((n) => [n, V[n]]),
    ...cams.map((c) => [c, c.split(',').map(Number)]),
  ].filter((q) => q[1]),
  { page, logs, close } = await openPage(g('url', 'index.html'), {
    w: +g('w', 1280),
    h: +g('h', 720),
    map: maps.length ? Object.fromEntries(maps.map((m) => m.split('='))) : undefined,
  });
let bad = 0,
  sum = 0,
  slow = 0;
const t0 = Date.now();
try {
  for (const [n, v] of list) {
    const r = await page.evaluate(async (q) => {
      const a = window.__app;
      if (a.pipe.samples) a.pipe.setQuality({ samples: 0 });
      /* one sample per pixel: with four, every edge of a painted pattern takes part */ if (!a.params?.get('weather'))
        a.weather?.set('clear', 0);
      /* petals fly through the picture */ a.setView({
        x: q[0],
        y: q[1],
        z: q[2],
        yaw: q[3],
        pitch: q[4],
        fov: q[5] || 50,
        hour: q[6] ?? 12.6,
      });
      const ok = await a.settle(40000),
        F = await import('/src/engine/zfight.js');
      return { ok, ...F.zfight(a) };
    }, v);
    const f = r.ppm > limit;
    bad += f;
    sum += r.ppm;
    slow += !r.ok;
    if (f || list.length < 30)
      console.log(`${f ? 'FAIL' : 'ok  '} ${n}  ${r.ppm} ppm (edges ${r.edges})${r.ok ? '' : ' not settled'}`);
    if (f)
      for (const q of r.spots.slice(0, 4))
        console.log(`     at ${q.at?.join(',') ?? 'sky'}  ${q.dist ?? '-'} m away, pixel ${q.px}, ${q.n} px`);
    if (g('shots') && (f || list.length < 30)) {
      fs.mkdirSync(g('shots'), { recursive: true });
      await page.screenshot({
        path: `${g('shots')}/${String(n)
          .replace(/[^\w.-]+/g, '_')
          .slice(0, 60)}.png`,
      });
    }
  }
  console.log(
    `${list.length} places, ${bad} with z fighting, mean ${(sum / Math.max(1, list.length)).toFixed(2)} ppm, ${slow} not settled, ${((Date.now() - t0) / 1000).toFixed(0)} s`,
  );
} finally {
  for (const l of [...new Set(logs)].slice(0, 6)) console.log(l.slice(0, 400));
  await close();
}
process.exitCode = bad ? 1 : 0;
