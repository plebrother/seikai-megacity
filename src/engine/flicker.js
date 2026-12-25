// Render-level flicker tests, run in the page by tools/flicker.mjs.
//  jitter: the camera moves by fractions of a millimetre while time stands still. Nothing visible may change;
//          pixels that do are z fighting.
//  glide:  the camera flies slowly; pixels that keep alternating brighter/darker are shimmer (aliasing, z fighting,
//          crawling shadows, popping).
//  stream: the level of detail of everything around is changed while the camera stands still. In the middle of a change no pixel may lose its
//          surface (hole) and no two levels may meet in one pixel (z fighting test with the change stopped half way).
// Flickering pixels are split into two kinds:
//  solid:  inside a surface, or a filled patch: z fighting, broken shadows, noisy patterns. Never acceptable.
//  edge:   lines of one or two pixels along silhouettes and creases, where 4 samples per pixel give four steps of grey.
import { zfight } from './zfight.js';
const GEO = 90; // ink pass, alpha: more than this = silhouette or crease of the geometry (outline ids alone do not count)
function read(app, target) {
  const r = app.renderer,
    gl = r.getContext(),
    w = target ? target.width : gl.drawingBufferWidth,
    h = target ? target.height : gl.drawingBufferHeight,
    a = new Uint8Array(w * h * 4);
  if (target) {
    r.readRenderTargetPixels(target, 0, 0, w, h, a);
    r.setRenderTarget(null);
  } else {
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, a);
  }
  return { a, w, h };
}
/** Marks pixels on or beside (1 px) a geometry edge of the current frame in `out`. */
function markEdges(app, out) {
  const t = app.pipe.ink;
  if (!t) return;
  const { a, w, h } = read(app, t);
  for (let y = 1; y < h - 1; y++)
    for (let x = 1; x < w - 1; x++)
      if (a[(y * w + x) * 4 + 3] > GEO)
        for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) out[(y + j) * w + x + i] = 1;
}
/** Groups flagged pixels (`need` of the 25 around must be flagged) and splits them into solid patches and edge lines. */
function sort(app, flag, geo, w, h, need) {
  const c = 40,
    cw = Math.ceil(w / c),
    S = { n: 0, cells: new Map() },
    E = { n: 0, cells: new Map() };
  for (let y = 3; y < h - 3; y++)
    for (let x = 3; x < w - 3; x++) {
      if (!flag[y * w + x]) continue;
      let k = 0,
        g = 0;
      for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) k += flag[(y + j) * w + x + i];
      if (k < need) continue;
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) g += geo[(y + j) * w + x + i];
      const o = g < 3 || k >= 19 ? S : E,
        q = Math.floor(y / c) * cw + Math.floor(x / c),
        s = o.cells.get(q) || { n: 0, x: 0, y: 0 };
      o.n++;
      s.n++;
      s.x = x;
      s.y = y;
      o.cells.set(q, s); // one flagged pixel of the cell, not its centre
    }
  const list = (o) =>
    [...o.cells.values()]
      .sort((a, b) => b.n - a.n)
      .slice(0, 10)
      .filter((s) => s.n > 6)
      .map((s) => {
        const p = { px: [s.x, h - 1 - s.y], n: s.n };
        return Object.assign(p, pick(app, ...p.px) || {});
      });
  const ppm = (n) => +((n / (w * h)) * 1e6).toFixed(1);
  return { ppm: ppm(S.n + E.n), solid: ppm(S.n), edge: ppm(E.n), spots: list(S), edgeSpots: list(E) };
}
/** What is under a screen pixel: world position from the depth buffer. */
export function pick(app, x, y) {
  const gl = app.renderer.getContext(),
    cam = app.camera,
    z = depthAt(app, x, y);
  if (z === null) return null;
  const nx = (x / gl.drawingBufferWidth) * 2 - 1,
    ny = 1 - (y / gl.drawingBufferHeight) * 2,
    t = Math.tan((cam.fov * Math.PI) / 360),
    v = new app.THREE.Vector3(nx * t * cam.aspect * z, ny * t * z, -z).applyMatrix4(cam.matrixWorld);
  return { at: [v.x, v.y, v.z].map((q) => +q.toFixed(2)), dist: +z.toFixed(1) };
}
let dm = null,
  dr = null,
  ds = null;
function depthAt(app, x, y) {
  const T = app.THREE,
    gl = app.renderer.getContext();
  if (!dm) {
    dm = new T.ShaderMaterial({
      glslVersion: T.GLSL3,
      depthTest: false,
      uniforms: { t: { value: null }, p: { value: new T.Vector2() } },
      vertexShader: 'void main(){ gl_Position=vec4(position.xy,0.,1.); }',
      fragmentShader:
        'precision highp float; uniform highp sampler2D t; uniform vec2 p; out vec4 o; void main(){ o=vec4(texelFetch(t,ivec2(p),0).r,0.,0.,1.); }',
    });
    dr = new T.WebGLRenderTarget(1, 1, { type: T.FloatType });
    ds = new T.Scene();
    const q = new T.Mesh(new T.PlaneGeometry(2, 2), dm);
    q.frustumCulled = false;
    ds.add(q);
  }
  dm.uniforms.t.value = app.pipe.rt.depthTexture;
  dm.uniforms.p.value.set(x, gl.drawingBufferHeight - 1 - y);
  app.renderer.setRenderTarget(dr);
  app.renderer.render(ds, app.pipe.fc);
  const b = new Float32Array(4);
  app.renderer.readRenderTargetPixels(dr, 0, 0, 1, 1, b);
  app.renderer.setRenderTarget(null);
  const n = app.camera.near,
    f = app.camera.far,
    d = b[0];
  if (app.pipe.rev ? d <= 0 : d >= 1) return null;
  return app.pipe.rev ? (n * f) / (n + d * (f - n)) : (n * f) / (f - d * (f - n));
}
export function jitterTest(app, { frames = 10, amp = 0.0004, thr = 22 } = {}) {
  const c = app.camera,
    p0 = c.position.clone();
  app.frozen = true;
  app.frame(0);
  const A = read(app),
    n = A.w * A.h,
    mx = new Uint8Array(n),
    geo = new Uint8Array(n);
  markEdges(app, geo);
  let s = 12345;
  const rnd = () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff) * 2 - 1;
  for (let k = 0; k < frames; k++) {
    c.position.set(p0.x + rnd() * amp, p0.y + rnd() * amp, p0.z + rnd() * amp);
    app.frame(0);
    const B = read(app);
    if (k % 3 === 0) markEdges(app, geo);
    for (let i = 0; i < n; i++) {
      const d = Math.max(
        Math.abs(A.a[i * 4] - B.a[i * 4]),
        Math.abs(A.a[i * 4 + 1] - B.a[i * 4 + 1]),
        Math.abs(A.a[i * 4 + 2] - B.a[i * 4 + 2]),
      );
      if (d > mx[i]) mx[i] = d;
    }
  }
  c.position.copy(p0);
  app.frame(0);
  const flag = new Uint8Array(n);
  for (let i = 0; i < n; i++) flag[i] = mx[i] > thr ? 1 : 0;
  const r = sort(app, flag, geo, A.w, A.h, 7);
  app.frozen = false;
  return { test: 'jitter', ...r };
}
export function glideTest(app, { frames = 14, step = 0.12, thr = 16, alternations = 5 } = {}) {
  const c = app.camera,
    p0 = c.position.clone(),
    f = new app.THREE.Vector3(0, 0, -1).applyQuaternion(c.quaternion),
    side = new app.THREE.Vector3(1, 0, 0).applyQuaternion(c.quaternion);
  app.frozen = true;
  let P = null,
    D = null,
    alt = null,
    geo = null,
    W,
    H;
  const lum = (a, i) => (a[i * 4] * 54 + a[i * 4 + 1] * 183 + a[i * 4 + 2] * 19) >> 8;
  for (let k = 0; k < frames; k++) {
    c.position
      .copy(p0)
      .addScaledVector(f, k * step)
      .addScaledVector(side, k * step * 0.35);
    app.frame(0);
    const B = read(app);
    W = B.w;
    H = B.h;
    const n = W * H,
      L = new Int16Array(n);
    for (let i = 0; i < n; i++) L[i] = lum(B.a, i);
    geo ||= new Uint8Array(n);
    if (k % 4 === 1) markEdges(app, geo);
    if (P) {
      const d = new Int16Array(n);
      alt ||= new Uint8Array(n);
      for (let i = 0; i < n; i++) {
        d[i] = L[i] - P[i];
        if (D && d[i] * D[i] < 0 && Math.abs(d[i]) > thr && Math.abs(D[i]) > thr) alt[i]++;
      }
      D = d;
    }
    P = L;
  }
  c.position.copy(p0);
  app.frame(0);
  const n = W * H,
    flag = new Uint8Array(n);
  for (let i = 0; i < n; i++) flag[i] = alt[i] >= alternations ? 1 : 0;
  const r = sort(app, flag, geo, W, H, 5);
  app.frozen = false;
  return { test: 'glide', step, ...r };
}
let cm = null,
  ct = null,
  cs = null;
/** Per pixel 1 where something was drawn, read from the depth buffer of the last frame. */
function covered(app) {
  const T = app.THREE,
    r = app.renderer,
    gl = r.getContext(),
    w = gl.drawingBufferWidth,
    h = gl.drawingBufferHeight;
  if (!cm) {
    cm = new T.ShaderMaterial({
      glslVersion: T.GLSL3,
      depthTest: false,
      blending: T.NoBlending,
      uniforms: { t: { value: null }, r: { value: 0 } },
      vertexShader: 'void main(){ gl_Position=vec4(position.xy,0.,1.); }',
      fragmentShader:
        'precision highp float; uniform highp sampler2D t; uniform float r; out vec4 o; void main(){ float d=texelFetch(t,ivec2(gl_FragCoord.xy),0).r; o=vec4((r>.5?d>0.:d<1.)?1.:0.); }',
    });
    cs = new T.Scene();
    const q = new T.Mesh(new T.PlaneGeometry(2, 2), cm);
    q.frustumCulled = false;
    cs.add(q);
  }
  if (ct?.width !== w || ct.height !== h) {
    ct?.dispose();
    ct = new T.WebGLRenderTarget(w, h, { depthBuffer: false });
  }
  cm.uniforms.t.value = app.pipe.rt.depthTexture;
  cm.uniforms.r.value = app.pipe.rev ? 1 : 0;
  r.setRenderTarget(ct);
  r.render(cs, app.pipe.fc);
  const { a: b } = read(app, ct),
    a = new Uint8Array(w * h);
  for (let i = 0; i < a.length; i++) a[i] = b[i * 4] ? 1 : 0;
  return a;
}
/** Shrinks all ranges to `factor` and grows them back. Call it on a settled view. stops: how many changes are held and searched for z fighting. */
export async function streamTest(app, { factor = 0.6, stops = 3 } = {}) {
  const T = app.tiles,
    s0 = T.q.scale,
    gl = app.renderer.getContext(),
    w = gl.drawingBufferWidth,
    h = gl.drawingBufferHeight,
    time = app.time,
    holes = [],
    worst = { ppm: 0, spots: [] };
  let fades = 0,
    frames = 0,
    ms = 0,
    tested = 0,
    before = covered(app);
  for (const s of [s0 * factor, s0]) {
    T.setQuality({ scale: s });
    const seen = [];
    let calm = 0,
      last = null;
    for (const t0 = performance.now(); performance.now() - t0 < 25000 && calm < 12;) {
      app.frame(0);
      frames++;
      ms = Math.max(ms, app.cpu);
      const F = T.fade;
      if (F && F !== last && F.step >= 3 && F.step < 14) {
        last = F;
        fades++;
        seen.push(covered(app));
        if (tested < stops && fades % 2) {
          tested++;
          const z = zfight(app, { frames: 5 });
          if (z.ppm > worst.ppm) Object.assign(worst, z);
        }
      }
      calm = T.waiting ? 0 : calm + 1;
      await new Promise((r) => setTimeout(r, 4));
    }
    const after = covered(app); // a pixel that is empty only during the change is a hole, thin edges that move from level to level are not
    for (const c of seen) {
      let n = 0,
        at = -1;
      for (let y = 1; y < h - 1; y++)
        for (let x = 1; x < w - 1; x++) {
          const i = y * w + x;
          if (
            c[i] ||
            !before[i] ||
            !after[i] ||
            !before[i + 1] ||
            !after[i + 1] ||
            !before[i - 1] ||
            !after[i - 1] ||
            !before[i + w] ||
            !after[i + w] ||
            !before[i - w] ||
            !after[i - w]
          )
            continue;
          n++;
          at = i;
        }
      if (n) holes.push({ n, px: [at % w, h - 1 - Math.floor(at / w)] });
    }
    before = after;
  }
  app.time = time;
  return {
    test: 'stream',
    fades,
    frames,
    tested,
    fight: worst.ppm,
    spots: worst.spots.slice(0, 4),
    holes: holes.reduce((a, q) => a + q.n, 0),
    at: holes.slice(0, 4),
    maxFrameMs: +ms.toFixed(1),
  };
}
