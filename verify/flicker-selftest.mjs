// Positive and negative control of the two render-level tests (src/engine/flicker.js and zfight.js): planted z fighting must be found near and far, a gap of 12 mm must pass.
import { openPage } from '../tools/lib/page.mjs';
const { page, logs, close } = await openPage('lab.html?family=generic', { w: 1280, h: 720 });
try {
  const r = await page.evaluate(async () => {
    const a = window.__app,
      T = a.THREE,
      F = await import('/src/engine/flicker.js'),
      Z = await import('/src/engine/zfight.js'),
      { MeshBuilder } = await import('/core/meshbuilder.js'),
      { toGeometry } = await import('/src/materials/city.js'),
      out = {},
      C = new T.Vector3(32, 6, 50);
    const put = (gap) => {
      const m = new MeshBuilder();
      m.use(0xff3030).quad([-20, 0, 20], [60, 0, 20], [60, 0, -40], [-20, 0, -40]);
      m.use(0x3030ff).tri([-13, gap, 17], [49, gap, 11], [13, gap, -33]);
      const o = new T.Mesh(toGeometry(m.finish()), a.materials.city);
      o.position.set(20.123, 3.017, 60.77);
      o.rotation.set(0.13, 0.3, 0.07);
      o.frustumCulled = false;
      a.scene.add(o);
      return o;
    };
    /** Red and blue pixels: the plates have to be in the picture, or a test that finds nothing proves nothing. */
    const seen = (o) => {
      a.frozen = true;
      a.frame(0);
      const g = a.renderer.getContext(),
        w = g.drawingBufferWidth,
        h = g.drawingBufferHeight,
        p = new Uint8Array(w * h * 4);
      g.bindFramebuffer(g.FRAMEBUFFER, null);
      g.readPixels(0, 0, w, h, g.RGBA, g.UNSIGNED_BYTE, p);
      a.frozen = false;
      let n = 0;
      for (let i = 0; i < p.length; i += 4)
        if ((p[i] > 170 && p[i + 1] < 110 && p[i + 2] < 110) || (p[i + 2] > 170 && p[i] < 110 && p[i + 1] < 110)) n++;
      void o;
      return +(n / (w * h)).toFixed(3);
    };
    const dir = new T.Vector3(-0.55, 0.42, 0.72).normalize(),
      aim = (d, fov) => {
        a.camera.position.copy(C).addScaledVector(dir, d);
        a.camera.lookAt(C);
        a.camera.fov = fov;
        a.camera.updateProjectionMatrix();
        a.camera.updateMatrixWorld();
      };
    for (const [name, d, fov] of [
      ['d140', 140, 40],
      ['d1500', 1500, 4],
      ['d6000', 6000, 1],
    ]) {
      aim(d, fov);
      const q = (out[name] = { seen: 0 });
      for (const mm of [0, 2, 12]) {
        const o = put(mm / 1000);
        if (!mm) q.seen = seen(o);
        a.pipe.setQuality({ samples: 4 });
        q[`jitter_${mm}mm`] = F.jitterTest(a).ppm;
        a.pipe.setQuality({ samples: 0 });
        q[`zfight_${mm}mm`] = Z.zfight(a).ppm;
        a.scene.remove(o);
      }
    }
    return out;
  });
  for (const [k, v] of Object.entries(r)) console.log(k.padEnd(6), JSON.stringify(v));
  const V = Object.values(r),
    ok =
      V.every((q) => q.seen > 0.05 && q.zfight_0mm > 500 && q.zfight_12mm < 12) &&
      r.d140.jitter_0mm > 500 &&
      V.every((q) => q.jitter_12mm < 15);
  console.log(
    ok
      ? 'both tests verified: they find planted z fighting near and far and pass a gap of 12 mm'
      : 'FLICKER TESTS UNRELIABLE',
  );
  process.exitCode = ok ? 0 : 1;
} finally {
  for (const l of logs) console.log(l.slice(0, 400));
  await close();
}
