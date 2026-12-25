// Pictures along the film: node promo/stills.mjs <out.jpg> [every seconds] [part/of] [from] [to] [cols] [width] [ui]. Also reports where the camera comes too close to something solid.
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { openPage } from '../tools/lib/page.mjs';
import { make } from './film.mjs';
const [out, every = '2.5', part = '1/1', from = '0', to = '9999', cols = '8', cw = '300', ui = '0'] =
    process.argv.slice(2),
  [pi, pn] = part.split('/').map(Number),
  f = make(),
  b = f.bake(20),
  L = [];
for (let t = +from; t <= Math.min(+to, f.t); t += +every) L.push(t);
const mine = L.filter((_, i) => Math.floor((i * pn) / L.length) === pi - 1);
const dir = `promo/tmp/s_${process.pid}`;
fs.mkdirSync(dir, { recursive: true });
const { page, logs, close } = await openPage(`index.html?data=data&q=high&weather=clear${ui === '1' ? '&ui=1' : ''}`, {
    w: 960,
    h: 540,
    timeout: 100000,
  }),
  names = [];
try {
  for (const [i, t] of mine.entries()) {
    const k = Math.min(b.n - 1, Math.round(t * 20)),
      P = f.parts.filter((p) => p.t <= t).pop(),
      h = b.hour[k] % 24;
    await page.evaluate(
      (v) => {
        __app.setView(v);
        return __app.settle(9000);
      },
      { x: b.x[k], y: b.y[k], z: b.z[k], yaw: b.yaw[k], pitch: b.pitch[k], fov: b.fov[k], hour: h },
    );
    await page.screenshot({ path: `${dir}/${String(i).padStart(3, '0')}.jpg`, type: 'jpeg', quality: 85 });
    names.push(`${t.toFixed(1)} ${P.name} ${h.toFixed(1)}h`);
  }
} finally {
  for (const l of [...new Set(logs)].slice(0, 4)) console.log(l.slice(0, 200));
  await close();
}
fs.writeFileSync(`${dir}/names.json`, JSON.stringify(names));
execFileSync('py', ['-3.11', 'promo/sheet.py', dir, out, cols, cw], { stdio: 'inherit' });
fs.rmSync(dir, { recursive: true });
process.exit(0);
