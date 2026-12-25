// One picture of the city without the interface, 3840 x 2160: node promo/still.mjs <out.png> <x,y,z,yaw,pitch,fov> <hour> [clear|rain|...]
import fs from 'node:fs';
import { openPage } from '../tools/lib/page.mjs';
const [out, cam, hour, wx = 'clear'] = process.argv.slice(2),
  [x, y, z, yaw, pitch, fov] = cam.split(',').map(Number),
  W = 1600,
  H = 900,
  px = 2.4;
const { page, logs, close } = await openPage(`index.html?data=data&q=ultra&weather=${wx}&pr=${px}`, {
    w: W,
    h: H,
    dpr: px,
    timeout: 120000,
  }),
  cdp = await page.context().newCDPSession(page);
await cdp.send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: px, mobile: false });
try {
  const size = await page.evaluate(
    async (v) => {
      const a = window.__app;
      a.setView(v);
      await a.settle(60000);
      for (let k = 0; k < 40; k++) a.tick(0.05);
      a.setView(v);
      await a.settle(60000);
      a.frozen = true;
      a.pipe.render(a.scene, a.camera);
      return [a.pipe.rt.width, a.pipe.rt.height];
    },
    { x, y, z, yaw, pitch, fov, hour: +hour },
  );
  const r = await cdp.send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(out, Buffer.from(r.data, 'base64'));
  console.log(out, size.join(' x '));
} finally {
  for (const l of [...new Set(logs)].slice(0, 4)) console.log(l.slice(0, 200));
  await close();
}
process.exit(0);
