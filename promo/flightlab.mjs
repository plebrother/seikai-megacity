// Tools for trying out flights in the running program (tune.mjs: buildings and ground, touch.mjs: everything that is drawn).
import { openPage } from '../tools/lib/page.mjs';
import { BLOCKS } from './film.mjs';
import { Film } from './path.mjs';
export const FPS = 60;
/** The flight with the end of the piece before it and the beginning of the piece after it; pictures of the flight only (and 0.3 s on both sides). */
export const mini = (q, set) => {
  const r = q.build(set),
    pre = q.prev ? Math.min(1.2, q.prev.T) : 0,
    f = new Film(q.a);
  if (pre) {
    const p = (t) => q.prev.f(1 - ((1 - t) * pre) / q.prev.T);
    p.end = q.a;
    f.add('prev', pre, p, { soft: q.prev.soft });
  }
  f.hop('hop', r.T, r.b, r.o);
  const post = r.r ? Math.min(1.5, r.r.T) : 1.2,
    g = r.r ? (t) => r.g((t * post) / r.r.T) : () => r.b;
  g.end = g(1);
  f.add('next', post, g, { soft: r.r ? 0.25 : 0.35 });
  f.hour('hop', 0, 12);
  const b = f.bake(FPS),
    i0 = Math.max(0, Math.round((pre - 0.3) * FPS)),
    i1 = Math.min(b.n - 1, Math.round((pre + r.T + 0.3) * FPS));
  return { b, i0, i1, r };
};
export const rough = (m) => {
  let spin = 0,
    tilt = 0;
  for (let i = m.i0 + 1; i <= m.i1; i++) {
    spin = Math.max(spin, Math.abs(m.b.yaw[i] - m.b.yaw[i - 1]) * FPS);
    tilt = Math.max(tilt, Math.abs(m.b.pitch[i] - m.b.pitch[i - 1]) * FPS);
  }
  return { spin, tilt };
};
export const track = (m, a, z) => {
  const P = [],
    n = m.i1 - m.i0;
  for (let i = m.i0 + Math.floor(a * n); i <= m.i0 + Math.ceil(z * n); i++)
    P.push([+m.b.x[i].toFixed(1), +m.b.y[i].toFixed(1), +m.b.z[i].toFixed(1)]);
  return P;
};
/** Opens the program. test: how often every path touches a building, the ground or one of BLOCKS. near: for every pose the share of the picture that is closer than 1.5 m. */
export async function lab(size = { w: 320, h: 180 }) {
  const { page, close } = await openPage('index.html?data=data&q=low&weather=clear', { ...size, timeout: 100000 });
  await page.evaluate((BLOCKS) => {
    const W = __app.controls.world,
      blocked = (x, y, z) => {
        for (const [a, b, c, d, w, y0, y1] of BLOCKS)
          if (y > y0 && y < y1) {
            const u = c - a,
              v = d - b,
              l = Math.hypot(u, v),
              t = ((x - a) * u + (z - b) * v) / l;
            if (t > -1.2 && t < l + 1.2 && Math.abs((x - a) * v - (z - b) * u) / l < w) return true;
          }
        return false;
      };
    window.__test = async (list) => {
      const seen = new Set();
      for (const P of list)
        for (const p of P)
          if (p[1] < 800) {
            const k = Math.round(p[0] / 120) + ',' + Math.round(p[2] / 120);
            if (!seen.has(k)) {
              seen.add(k);
              await W.need(p[0], p[2], 120);
            }
          }
      return list.map((P) => {
        let n = 0;
        const at = [];
        for (let i = 0; i < P.length; i++) {
          const [x, y, z] = P[i];
          if (y > 800) continue;
          const g = W.floor(x, z),
            m = Math.min(4, 1 + Math.max(0, y - g - 4) * 0.12),
            h = W.inside(x, y, z, m);
          let bad = y < g + 0.9 || h !== null || blocked(x, y, z);
          if (!bad && i + 1 < P.length) {
            const q = P[i + 1],
              d = Math.hypot(q[0] - x, q[1] - y, q[2] - z);
            if (d > 0.3) {
              const r = W.ray({ x, y, z }, { x: (q[0] - x) / d, y: (q[1] - y) / d, z: (q[2] - z) / d }, d);
              bad = r && r.dist < d;
            }
          }
          if (bad) {
            n++;
            at.push([i, Math.round(x), Math.round(y), Math.round(z), h === null ? 0 : Math.round(h - y)]);
          }
        }
        return { n, at: at.slice(0, 3), end: at[at.length - 1] };
      });
    };
  }, BLOCKS);
  const test = async (list) => {
    const R = [];
    for (let i = 0; i < list.length; i += 60)
      R.push(...(await page.evaluate((l) => window.__test(l), list.slice(i, i + 60))));
    return R;
  };
  await page.evaluate(() => {
    const app = __app,
      p = app.pipe,
      u = p.m.ink.uniforms,
      M = new p.m.ink.constructor({
        glslVersion: p.m.ink.glslVersion,
        depthTest: false,
        depthWrite: false,
        vertexShader: p.m.ink.vertexShader,
        uniforms: { tDep: u.tDep, uNear: u.uNear, uFar: u.uFar, uRev: u.uRev },
        fragmentShader: `precision highp float; precision highp sampler2D; layout(location=0) out vec4 oC; in vec2 vUv; uniform sampler2D tDep; uniform float uNear,uFar,uRev;
      float inv(vec2 p){ float d=textureLod(tDep,p,0.).r; return uRev>.5? (d*(uFar-uNear)+uNear)/(uNear*uFar) : (uFar-d*(uFar-uNear))/(uNear*uFar); }
      void main(){ float c=0.; for(int j=0;j<5;j++) for(int i=0;i<5;i++) c+=step(1./1.5,inv(vUv+(vec2(float(i),float(j))-2.)/5./vec2(48.,27.))); oC=vec4(c/25.,0.,0.,1.); }`,
      }),
      T = new p.rt.constructor(48, 27, { depthBuffer: false }),
      B = new Uint8Array(48 * 27 * 4);
    if (app.pedestrians) app.pedestrians.demand = 0;
    window.__near = async (poses) => {
      const R = [];
      for (const v of poses) {
        app.setView({ ...v, hour: 12 });
        await app.settle(4000);
        if (app.pedestrians?.crowd?.fade) app.pedestrians.crowd.fade.fill(0);
        p.render(app.scene, app.camera);
        p.pass(M, T);
        app.renderer.readRenderTargetPixels(T, 0, 0, 48, 27, B);
        app.renderer.setRenderTarget(null);
        let c = 0;
        for (let k = 0; k < B.length; k += 4) c += B[k];
        R.push(+(c / 255 / 48 / 27).toFixed(3));
      }
      return R;
    };
  });
  return { page, close, test, near: (poses) => page.evaluate((l) => window.__near(l), poses) };
}
