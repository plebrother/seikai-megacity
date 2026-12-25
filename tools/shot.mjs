// Screenshots.
//   node tools/shot.mjs "lab.html?family=houses" shots/houses.png [--w 1600 --h 900]
//   node tools/shot.mjs "index.html" shots/city.png --cam "x,y,z,yaw,pitch[,fov[,hour]]" [--cam ... more views -> city_1.png ...]
//   --map src/a.js=src/a.dev.js   serves another file in place of src/a.js (test a new version of a shared file before replacing it)
//   --eval "js"  run in the page before each shot (window.__app is the App)     --timeout 90 (seconds)
import fs from 'node:fs';
import path from 'node:path';
import { openPage } from './lib/page.mjs';
const A = process.argv.slice(2),
  pos = [],
  cams = [],
  map = [],
  o = { w: 1600, h: 900, timeout: 90 };
for (let i = 0; i < A.length; i++) {
  if (A[i] === '--cam') cams.push(A[++i]);
  else if (A[i] === '--map') map.push(A[++i].split('='));
  else if (A[i].startsWith('--')) o[A[i].slice(2)] = A[++i];
  else pos.push(A[i]);
}
const [url, out = 'shots/shot.png'] = pos;
const t0 = Date.now(),
  { page, logs, close } = await openPage(url, {
    w: +o.w,
    h: +o.h,
    timeout: +o.timeout * 1000,
    map: Object.fromEntries(map),
  });
try {
  fs.mkdirSync(path.dirname(path.resolve(out)), { recursive: true });
  const list = cams.length ? cams : [null];
  for (let i = 0; i < list.length; i++) {
    if (list[i]) {
      const [x, y, z, yaw, pitch, fov, hour] = list[i].split(',').map((v) => (v === '' ? undefined : +v));
      const ok = await page.evaluate(
        async (v) => {
          window.__app.setView(v);
          return window.__app.settle(40000);
        },
        { x, y, z, yaw, pitch, fov, hour },
      );
      if (!ok) logs.push(`[warn] view ${i} did not settle in 40 s`);
    }
    if (o.eval) {
      const r = await page.evaluate(o.eval);
      if (r !== undefined) console.log('eval:', JSON.stringify(r));
      await page.evaluate('window.__app.frame(0.016)');
    }
    const f = list.length > 1 ? out.replace(/(\.\w+)$/, `_${i + 1}$1`) : out;
    await page.screenshot({ path: f });
    console.log('saved', f);
  }
  const st = await page.evaluate(() => {
    const a = window.__app,
      r = a.renderer.info;
    return {
      tris: r.render.triangles,
      calls: r.render.calls,
      reversedDepth: a.pipe.rev,
      info: window.__info,
      build: a.pool?.errors?.slice(0, 10),
      sys: a.errors,
    };
  });
  console.log(JSON.stringify(st, null, 1));
} finally {
  for (const l of [...new Set(logs)].slice(0, 25)) console.log(l.slice(0, 1500));
  await close();
  console.log(`${((Date.now() - t0) / 1000).toFixed(1)}s`);
}
