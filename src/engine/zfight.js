// Finds real z fighting in the page (tools/zfight.mjs). The camera moves by fractions of a millimetre while time stands still. The scene picture BEFORE outlines
// and edge smoothing is compared together with its depth: a patch that changes its colour while the depth stays the same has two faces on one plane. Where the
// depth jumps as well it is only the edge of a thing. Proved with two planted plates: in one plane 11,900 ppm, 2 mm apart 0.
let kit = null;
function pass(app) {
  const T = app.THREE,
    gl = app.renderer.getContext(),
    w = gl.drawingBufferWidth,
    h = gl.drawingBufferHeight;
  if (!kit || kit.w !== w || kit.h !== h) {
    kit?.c.dispose();
    kit?.d.dispose();
    const mk = (fs) =>
      new T.ShaderMaterial({
        glslVersion: T.GLSL3,
        depthTest: false,
        depthWrite: false,
        blending: T.NoBlending,
        uniforms: { t: { value: null } },
        vertexShader: 'void main(){ gl_Position=vec4(position.xy,0.,1.); }',
        fragmentShader: `precision highp float; precision highp sampler2D; uniform sampler2D t; out vec4 o; void main(){ vec4 c=texelFetch(t,ivec2(gl_FragCoord.xy),0); ${fs} }`,
      });
    const quad = new T.Mesh(new T.PlaneGeometry(2, 2)),
      scene = new T.Scene();
    quad.frustumCulled = false;
    scene.add(quad);
    kit = {
      w,
      h,
      quad,
      scene,
      cam: new T.OrthographicCamera(-1, 1, 1, -1, 0, 1),
      mc: mk('o=vec4(pow(clamp(c.rgb/(1.+max(vec3(0.),c.rgb-.8)*.6),0.,1.),vec3(1./2.2)),1.);'),
      md: mk('o=vec4(c.r,0.,0.,1.);'),
      c: new T.WebGLRenderTarget(w, h, { depthBuffer: false }),
      d: new T.WebGLRenderTarget(w, h, { depthBuffer: false, type: T.FloatType, format: T.RedFormat }),
    };
  }
  const r = app.renderer,
    k = kit,
    run = (m, t, src) => {
      m.uniforms.t.value = src;
      k.quad.material = m;
      r.setRenderTarget(t);
      r.render(k.scene, k.cam);
    };
  run(k.mc, k.c, app.pipe.rt.texture);
  run(k.md, k.d, app.pipe.rt.depthTexture);
  const a = new Uint8Array(w * h * 4),
    z = new Float32Array(w * h);
  r.readRenderTargetPixels(k.c, 0, 0, w, h, a);
  r.readRenderTargetPixels(k.d, 0, 0, w, h, z);
  r.setRenderTarget(null);
  const n = app.camera.near,
    f = app.camera.far;
  for (let i = 0; i < z.length; i++) {
    const d = z[i];
    z[i] = app.pipe.rev ? (d <= 0 ? 1e9 : (n * f) / (n + d * (f - n))) : d >= 1 ? 1e9 : (n * f) / (f - d * (f - n));
  }
  return { a, z, w, h };
}
/** World position under a screen pixel (origin top left). */
function pick(app, x, y, S) {
  const z = S.z[(S.h - 1 - y) * S.w + x];
  if (!(z < 1e8)) return {};
  const c = app.camera,
    nx = ((x + 0.5) / S.w) * 2 - 1,
    ny = 1 - ((y + 0.5) / S.h) * 2,
    t = Math.tan((c.fov * Math.PI) / 360),
    v = new app.THREE.Vector3(nx * t * c.aspect * z, ny * t * z, -z).applyMatrix4(c.matrixWorld);
  return { at: [v.x, v.y, v.z].map((q) => +q.toFixed(2)), dist: +z.toFixed(1) };
}
// The camera moves in four sizes, [m, counts for what is farther than ... m]: 0.4 mm shift the edge of a thing one metre away by a quarter of a pixel, which looks like fighting, and
// vanish in the rounding of 32 bit numbers some kilometres away, where fighting would stay hidden.
const MOVES = [
  [0.00005, 1.2],
  [0.0004, 9],
  [0.008, 600],
  [0.06, 5000],
]; // nearer than 1.2 m: the camera stands in a hedge or against a wall; a fault there shows from farther away as well
/** { ppm: pixels in fighting patches, edges: pixels at edges of thin things, spots: [{ px, n, at, dist }] } */
export function zfight(app, { frames = 16, thr = 16 } = {}) {
  const c = app.camera,
    p0 = c.position.clone(),
    was = app.frozen,
    wires = [];
  app.scene.traverse((o) => {
    if (o.name === 'wire' && o.visible) {
      o.visible = false;
      wires.push(o);
    }
  }); // cables write no depth: they would count for what stands behind them
  app.frozen = true;
  app.frame(0);
  const A = pass(app),
    { w, h } = A,
    n = w * h,
    hit = new Uint8Array(n),
    edge = new Uint8Array(n);
  let s = 12345;
  const rnd = () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff) * 2 - 1;
  for (let k = 0; k < frames; k++) {
    const [m, near] = MOVES[k % MOVES.length],
      e = m * Math.min(1, Math.tan((c.fov * Math.PI) / 360) / 0.6);
    /* less for a narrow view */ c.position.set(p0.x + rnd() * e, p0.y + rnd() * e, p0.z + rnd() * e);
    app.frame(0);
    const B = pass(app);
    for (let i = 0; i < n; i++) {
      if (A.z[i] < near || B.z[i] < near || A.z[i] > 1e8) continue;
      /* wires and nets drawn over the bare sky have no depth */ const q = i * 4;
      if (
        Math.max(Math.abs(A.a[q] - B.a[q]), Math.abs(A.a[q + 1] - B.a[q + 1]), Math.abs(A.a[q + 2] - B.a[q + 2])) <= thr
      )
        continue;
      if (Math.abs(A.z[i] - B.z[i]) < 0.012 + Math.min(A.z[i], B.z[i]) * 2e-4) hit[i] = 1;
      else edge[i] = 1;
    }
  }
  c.position.copy(p0);
  app.frame(0);
  const S = pass(app);
  for (const o of wires) o.visible = true;
  const cells = new Map(),
    cw = Math.ceil(w / 40);
  let m = 0;
  app.frozen = was;
  for (let y = 2; y < h - 2; y++)
    for (let x = 2; x < w - 2; x++) {
      if (!hit[y * w + x]) continue;
      let k = 0;
      for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) k += hit[(y + j) * w + x + i];
      if (k < 7) continue;
      m++;
      const q = Math.floor(y / 40) * cw + Math.floor(x / 40),
        o = cells.get(q);
      if (o) {
        o.n++;
        if (k > o.k) Object.assign(o, { k, x, y });
      } else cells.set(q, { n: 1, k, x, y });
    }
  return {
    ppm: +((m / n) * 1e6).toFixed(1),
    edges: +((edge.reduce((a, b) => a + b, 0) / n) * 1e6).toFixed(1),
    spots: [...cells.values()]
      .sort((a, b) => b.n - a.n)
      .slice(0, 8)
      .map((o) => ({ px: [o.x, h - 1 - o.y], n: o.n, ...pick(app, o.x, h - 1 - o.y, S) })),
  };
}
