// Contact sheets for location scouting: node promo/scout.mjs <spec.json> <out.jpg> [cols] [w] [weather]   spec: [{ n, cam: [x, y, z, yaw, pitch, fov], h }]
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { openPage } from '../tools/lib/page.mjs';
const [spec, out, cols = '4', cw = '480', wx = 'clear'] = process.argv.slice(2),
  S = JSON.parse(fs.readFileSync(spec, 'utf8')),
  dir = `promo/tmp/s_${process.pid}`;
fs.mkdirSync(dir, { recursive: true });
const { page, logs, close } = await openPage(`index.html?data=data&q=${process.env.Q || 'ultra'}&weather=${wx}`, {
  w: 1120,
  h: 630,
  timeout: 100000,
});
try {
  for (const [i, s] of S.entries()) {
    const [x, y, z, yaw, pitch, fov = 50] = s.cam;
    await page.evaluate(
      async (v) => {
        __app.setView(v);
        if (v.tick) for (let k = 0; k < v.tick; k++) __app.tick(1 / 15);
        if (v.ev) await eval(v.ev);
        if (v.T == null) return __app.settle(30000);
        __app.time = v.T - 0.02;
        __app.tick(0.02);
        __app.frozen = true;
        const r = await __app.settle(30000);
        __app.frozen = false;
        return r;
      },
      { ev: s.e, T: s.T ?? null, x, y, z, yaw, pitch, fov, hour: s.h ?? 12.6, tick: s.t || 0 },
    );
    await page.screenshot({ path: `${dir}/${String(i).padStart(3, '0')}.jpg`, type: 'jpeg', quality: 88 });
  }
} finally {
  for (const l of [...new Set(logs)].slice(0, 5)) console.log(l.slice(0, 200));
  await close();
}
fs.writeFileSync(
  `${dir}/names.json`,
  JSON.stringify(S.map((s) => `${s.n ?? ''} ${s.cam.map((v) => Math.round(v * 10) / 10).join(',')} ${s.h ?? 12.6}h`)),
);
execFileSync('py', ['-3.11', 'promo/sheet.py', dir, out, cols, cw], { stdio: 'inherit' });
fs.rmSync(dir, { recursive: true });
process.exit(0);
