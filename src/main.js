import { App } from './engine/app.js';
import { SYSTEMS } from './systems/index.js';
const START = { x: -2300, y: 400, z: 10700, yaw: -34, pitch: -11.5, fov: 60 };
try {
  const app = new App({ canvas: document.getElementById('c') }),
    P = app.params,
    shot = P.has('shot'),
    v = P.get('view')?.split(',').map(Number),
    view = app.resumed || (v && { x: v[0], y: v[1], z: v[2], yaw: v[3], pitch: v[4], fov: v[5] || 50 });
  window.__app = app;
  await app.initCity();
  app.setView(view || START);
  app.tiles.preload(app.camera);
  await app.addSystems(P.get('systems')?.split(',') || SYSTEMS);
  if (view) app.setView(view);
  const { systems: b0, shaders: b1 } = app.bar;
  app.progress(b0, '正在准备画面', b1, 1500);
  const t0 = performance.now();
  await app.compile(true, 90000, (k) =>
    app.progress(
      b0 + (b1 - b0) * k,
      performance.now() - t0 > 5000 ? '首次启动，正在编译着色器，下次会快得多' : '正在准备画面',
      b0 + (b1 - b0) * Math.min(1, k + 0.15),
      900,
    ),
  );
  app.zones?.warm?.(); // about a minute with an empty shader cache, a second later on
  app.start();
  if (shot) {
    app.paused = true;
    await app.settle();
  } else {
    app.paused = true;
    let most = 1,
      k = 0;
    app.progress(b1, '正在铺开街道', 0.99, 4500);
    await app.settle(6000, (n) => {
      most = Math.max(most, n);
      const v = 1 - n / most;
      if (v > k + 0.02) {
        k = v;
        const at = Math.max(app.step.now || 0, b1 + (0.99 - b1) * k);
        app.progress(at, '正在铺开街道', 0.99, 4500 * (1 - k) + 400);
      }
    });
    app.paused = false;
  } // a first picture with the near streets in it, the rest streams in
  app.progress(1, '欢迎来到霁海都');
  const b = document.getElementById('boot');
  b.style.opacity = 0;
  setTimeout(() => b.remove(), shot ? 0 : 700);
  window.__READY = true;
} catch (e) {
  console.error(e);
  const m = String(e.message || e);
  document.getElementById('bootmsg').textContent =
    '载入失败：' +
    (/webgl|context/i.test(m)
      ? '此浏览器无法启动 WebGL 2，请更新浏览器或开启硬件加速'
      : /^world\.json 404/.test(m)
        ? '没有城市数据，取得办法见 README。No city data in public/data, see “Run from source” in README.en.md.'
        : m);
  window.__FAILED = String(e.stack || e);
}
