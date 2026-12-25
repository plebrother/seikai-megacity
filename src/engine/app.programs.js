// Shader programs without waiting in the middle of a frame. The large ones take 2 to 20 seconds each when the browser has not seen them before. The
// graphics driver builds many at the same time, but only when nobody asks for one before it is finished.
//   prepare(scene, camera)  starts everything the scene needs, returns at once. ready(maxMs, cb) waits for it, cb(share) tells how far it is
//   ANGLE on Direct3D builds the pixel shader once more, for the real set of render targets, at the first draw, and there everything stands still. So
//   touch() makes one tiny draw per program and lets the page breathe between them.
//   afterwards the guard is on: a mesh whose program is new or not finished is left out of the picture until it is, the rest goes on
//   late                    number of programs somebody waits for
import * as THREE from 'three';
import { unpacking } from './tiles.mat.js';
const BIG = 4000; // characters of fragment shader, smaller ones are quick
const kind = (o) => 1 << ((o.isInstancedMesh ? 1 : 0) + (o.instanceColor ? 2 : 0)); // three makes one program for each of these
export class Programs {
  /** target(): render target of the scene, programs depend on it. */
  constructor(renderer, scene, camera, target) {
    this.r = renderer;
    this.scene = scene;
    this.camera = camera;
    this.target = target;
    this.done = new WeakMap();
    this.wait = new Map();
    this.fresh = [];
    this.first = new Map();
    this.stage = new THREE.Scene();
    this.stage.matrixWorldAutoUpdate = false;
    this.guard = false;
    this.inside = false;
    const draw = renderer.renderBufferDirect;
    renderer.renderBufferDirect = (cam, sc, geo, mat, o, group) => {
      const k = kind(o),
        have = this.done.get(mat) | 0;
      if (have & k || !this.guard) return draw.call(renderer, cam, sc, geo, mat, o, group);
      if (!mat.isShaderMaterial || mat.fragmentShader.length < BIG || cam !== this.camera) {
        this.done.set(mat, have | k);
        return draw.call(renderer, cam, sc, geo, mat, o, group);
      }
      const w = this.wait.get(mat);
      if (!w || !w.has(k)) {
        if (!w) this.wait.set(mat, new Map([[k, null]]));
        else w.set(k, null);
        this.fresh.push(o, mat, k);
      }
    };
  }
  get late() {
    return this.wait.size;
  }
  /** Compiles what hangs under o (in the scene or not) and notes every program that is not finished yet. */
  prepare(o = this.scene) {
    const r = this.r,
      t = r.getRenderTarget();
    r.setRenderTarget(this.target());
    try {
      o.traverse((q) => {
        // one by one: a material can have several programs, and three only remembers the last one
        if (!q.isMesh && !q.isPoints && !q.isLine) return;
        const k = kind(q);
        for (const m of Array.isArray(q.material) ? q.material : [q.material]) {
          if (!m || (this.done.get(m) | 0) & k || this.wait.get(m)?.get(k)) continue;
          this.start(q, m, k);
        }
      });
    } finally {
      r.setRenderTarget(t);
    }
  }
  start(o, m, k) {
    if (
      m.isShaderMaterial &&
      !m.unpacks &&
      /\baCol\b/.test(m.vertexShader) &&
      /USE_INSTANCING/.test(m.vertexShader) &&
      !/#\s*define\s+(normal|uv|instance\w+)\b/.test(m.vertexShader)
    )
      unpacking(m); // relatives of the city material: one program for all kinds of meshes
    const kids = o.children,
      mat = o.material;
    o.children = [];
    o.material = m;
    try {
      this.r.compile(o, this.camera, this.scene);
    } catch (e) {
      console.warn('[programs]', e);
    }
    o.children = kids;
    o.material = mat;
    const p = this.r.properties.get(m).currentProgram;
    if (p && !this.guard && !this.first.has(p)) this.first.set(p, [o, m]);
    if (!p || !p.program || p.isReady()) {
      this.done.set(m, this.done.get(m) | 0 | k);
      this.finish(m, k);
      return;
    }
    let w = this.wait.get(m);
    if (!w) this.wait.set(m, (w = new Map()));
    w.set(k, { p, t: performance.now() });
  }
  finish(m, k) {
    const w = this.wait.get(m);
    if (!w) return;
    w.delete(k);
    if (!w.size) this.wait.delete(m);
  }
  /** Looks which programs have arrived. A program that was thrown away meanwhile (its material is gone) or takes two minutes is not waited for. */
  poll() {
    for (const [m, w] of this.wait)
      for (const [k, q] of w)
        if (q && (!q.p.program || q.p.isReady() || performance.now() - q.t > 120000)) {
          this.done.set(m, this.done.get(m) | 0 | k);
          this.finish(m, k);
        }
  }
  /** After every picture: starts the programs of meshes that were left out. */
  after() {
    if (this.fresh.length) {
      const r = this.r,
        t = r.getRenderTarget(),
        F = this.fresh.splice(0);
      r.setRenderTarget(this.target());
      for (let i = 0; i < F.length; i += 3) this.start(F[i], F[i + 1], F[i + 2]);
      r.setRenderTarget(t);
    }
    if (this.wait.size) this.poll();
  }
  async touch(cb) {
    const r = this.r,
      gl = r.getContext(),
      L = [...this.first].filter(([p, [, m]]) => p.program && /location\s*=\s*1/.test(m.fragmentShader || '')),
      S = this.stage,
      wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
    this.first.clear();
    const cost = (q) => q[1][1].fragmentShader.length ** 2,
      all = L.reduce((s, q) => s + cost(q), 0);
    L.sort((a, b) => cost(b) - cost(a));
    let n = 0;
    for (const q of L) {
      const [o, m] = q[1];
      const g = o.geometry,
        k = g.drawRange.count,
        t = r.getRenderTarget(),
        a = r.autoClear,
        c = [o.material, o.visible, o.frustumCulled, o.layers.mask, o.parent, o.children, m.visible, o.count];
      g.drawRange.count = 3;
      o.material = m;
      o.visible = true;
      o.frustumCulled = false;
      o.layers.mask = 1;
      o.children = [];
      m.visible = true;
      if (o.isInstancedMesh && !o.count) o.count = 1;
      S.children = [o];
      r.autoClear = false;
      r.setRenderTarget(this.target());
      try {
        r.render(S, this.camera);
      } catch (e) {
        console.warn('[programs]', e);
      }
      r.setRenderTarget(t);
      r.autoClear = a;
      g.drawRange.count = k;
      [o.material, o.visible, o.frustumCulled, o.layers.mask, , o.children, m.visible] = c;
      if (o.isInstancedMesh) o.count = c[7];
      S.children = [];
      const f = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      for (let i = 0; i < 6000 && f && gl.getSyncParameter(f, gl.SYNC_STATUS) !== gl.SIGNALED; i++) await wait(5);
      gl.deleteSync(f);
      cb?.((n += cost(q)) / all);
    }
  }
  async ready(maxMs, cb) {
    const t0 = performance.now(),
      n = Math.max(1, this.wait.size);
    for (;;) {
      this.poll();
      const k = this.wait.size;
      cb?.(1 - k / Math.max(n, k));
      if (!k) return true;
      if (performance.now() - t0 > maxMs) return false;
      await new Promise((ok) => setTimeout(ok, 25));
    }
  }
}
