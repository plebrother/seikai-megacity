// Shadow atlas of the frame pipeline: five stable cascades on spherical shells around the camera, 3 x 2 tiles of shadowSize.
//  - Every map is snapped to its own texels in a light space that is fixed to the world, so shadow edges never crawl.
//  - Cascades 0 to 2 follow the view and are drawn every frame, because cars and people move in them. Cascade 2 is a little larger than
//    needed and rests in every other frame as long as the view stays inside: it takes turns with the slices of the far ones.
//    From the air (the first border beyond 40 m) cascade 1 does the same in the frames between: a car so far away does not show it.
//  - Cascades 3 and 4 are centred on the camera (turning the view costs nothing) and larger than needed, the more the faster it flies. They
//    are redrawn slice by slice, SLICE triangles per frame, into the spare tile of the atlas and swapped in when complete: no frame spikes. They
//    rest while the camera, the sun and the set of casters stay the same. Nothing but a cut of the camera redraws them in one frame.
//  - Things whose shadow is shorter or thinner than a texel are left out, repeated props use their lod 1 shape beyond cascade 1.
//  - An object with `casters` (the group of the streamed tiles: thousands of meshes that never move) is not searched. It hands over
//    { version, cells: Set of { box, shade: [caster, ...] } }, where a caster is what caster(mesh) returns, made once.
import * as THREE from 'three';
import { G } from './globals.js';
// Horizontal and vertical edges, that is nearly all of a city, would run along the texel rows of a low sun and show long stairs.
// Turned by this angle their steps are 2 texels long and vanish in the filter.
const TURN = new THREE.Matrix4().makeRotationZ(0.47);
const SLICE = 700000,
  DRAW = 2500,
  MARGIN = 0.08,
  FAST = 0.3,
  NEAR = 3,
  ORDER = [3, 3, 4]; // DRAW: a draw call costs as much time as so many triangles
const _s = new THREE.Sphere(),
  _b = new THREE.Box3();
/** World size of a mesh, or of the first copy of an instanced one: E = [height, middle extent, largest extent]. */
const E = [0, 0, 0],
  size = (o) => {
    const g = o.geometry;
    if (!g.boundingBox) g.computeBoundingBox();
    const b = g.boundingBox,
      m = o.isInstancedMesh ? o.instanceMatrix.array : o.matrixWorld.elements,
      w = b.max.x - b.min.x,
      h = b.max.y - b.min.y,
      d = b.max.z - b.min.z,
      f = (k) => Math.abs(m[k]) * w + Math.abs(m[k + 4]) * h + Math.abs(m[k + 8]) * d;
    const x = f(0),
      y = f(1),
      z = f(2);
    E[0] = y;
    E[2] = Math.max(x, y, z);
    E[1] = x + y + z - E[2] - Math.min(x, y, z);
    return E;
  };
const tris = (o, g) =>
  ((g.index ? g.index.count : g.attributes.position.count) / 3) * (o.isInstancedMesh ? o.count : 1);
/** What select() needs to know of a mesh. c: record to be used again. */
export const caster = (
  o,
  c = { o: null, h: 0, mid: 0, big: 0, inst: false, dyn: false, all: false, x: 0, y: 0, z: 0, r: 0, n: 0 },
) => {
  size(o);
  c.o = o;
  c.h = E[0];
  c.mid = E[1];
  c.big = E[2];
  c.inst = !!o.isInstancedMesh;
  c.dyn = c.inst && o.instanceMatrix.usage === THREE.DynamicDrawUsage;
  c.all = !o.frustumCulled;
  c.n = tris(o, o.geometry);
  if (o.frustumCulled) {
    let q;
    if (o.boundingSphere !== undefined) {
      if (o.boundingSphere === null) o.computeBoundingSphere();
      q = o.boundingSphere;
    } else {
      if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
      q = o.geometry.boundingSphere;
    }
    _s.copy(q).applyMatrix4(o.matrixWorld);
    c.x = _s.center.x;
    c.y = _s.center.y;
    c.z = _s.center.z;
    c.r = _s.radius;
  }
  return c;
};
const makeCam = () => {
  const c = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  c.matrixAutoUpdate = c.matrixWorldAutoUpdate = false;
  c.layers.set(1);
  return c;
};
const makeMap = (tile) => ({
  tile,
  R: 0,
  tex: 1,
  pos: new THREE.Vector3(),
  rot: new THREE.Matrix4(),
  inv: new THREE.Matrix4(),
  sun: new THREE.Vector3(),
  cam: makeCam(),
  bias: new THREE.Matrix4(),
  ok: false,
  sig: -1,
  age: 0,
});

export class Shadows {
  /** lighter(mesh): optional, returns a simpler geometry for an instanced mesh. groundAt(x, z): optional terrain height. */
  constructor(renderer, rev) {
    this.r = renderer;
    this.rev = rev;
    this.maps = [0, 1, 2, 3, 4].map(makeMap);
    this.spare = makeMap(5);
    this.job = null;
    this.want = [0, 0, 0, 0, 0];
    this.turn = 0;
    this.sig = 0;
    this.sync = false;
    this.near = 0;
    this.turns = true;
    this.lighter = null;
    this.groundAt = null;
    this.mat = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      side: THREE.DoubleSide,
      colorWrite: false,
      vertexShader:
        'void main(){ vec4 p=vec4(position,1.);\n#ifdef USE_INSTANCING\np=instanceMatrix*p;\n#endif\ngl_Position=projectionMatrix*modelViewMatrix*p; }',
      fragmentShader: 'precision highp float; out vec4 o; void main(){ o=vec4(1.); }',
    });
    this.stage = new THREE.Scene();
    this.stage.matrixWorldAutoUpdate = false;
    this.stage.overrideMaterial = this.mat; // holds the slice that is being drawn
    this.list = [];
    this.used = 0;
    this.sources = [];
    this.at = new THREE.Vector3();
    this.speed = 0;
    this.clock = 0;
    this.fast = false;
    this.cut = [];
    this.swapped = [];
    this.sorts = [[], [], []];
    this.cull = [];
    this.frame = 0;
    this.drawn = 0;
    this.M = new THREE.Matrix4();
    this.F = new THREE.Frustum();
    this.p = new THREE.Vector3();
    this.q = new THREE.Vector3();
    this.up = new THREE.Vector3();
    this.rot = new THREE.Matrix4();
    this.inv = new THREE.Matrix4();
  }
  resize(S, D) {
    this.S = S;
    this.D = D;
    this.near = 0;
    this.job = null;
    for (const m of this.maps) m.ok = false;
    if (this.rt?.height === S * 2) return;
    this.rt?.depthTexture?.dispose();
    this.rt?.dispose();
    const N = THREE.NearestFilter;
    this.rt = new THREE.WebGLRenderTarget(S * 3, S * 2, {
      depthTexture: new THREE.DepthTexture(S * 3, S * 2, THREE.FloatType),
      format: THREE.RedFormat,
      minFilter: N,
      magFilter: N,
      generateMipmaps: false,
    });
    this.rt.scissorTest = true;
    G.uShadowMap.value = this.rt.depthTexture;
    G.uShadowRev.value = this.rev ? 1 : 0;
  }
  /**
   * Cascade borders. From the air nothing is close: the higher the camera flies, the farther out the first border moves, which gives
   * the middle distance 2 to 3 times finer shadows. Steps of 1.41 with hysteresis, because every change moves all shadow texels.
   */
  splits(cam) {
    const D = this.D,
      y = this.groundAt?.(cam.position.x, cam.position.z),
      alt = Math.max(0, cam.position.y - Math.max(0, Number.isFinite(y) ? y : 0)),
      want = Math.min(0.12, Math.max(0.0045, (alt * 0.6) / D));
    if (this.near && want < this.near * 1.7 && want > this.near / 1.7) return;
    this.near = 0.0045 * 2 ** (Math.round(2 * Math.log2(want / 0.0045)) / 2);
    const v = G.uShadowSplit.value;
    for (let i = 0; i < 5; i++) this.want[i] = v[i] = D * this.near ** (1 - i / 4);
  }
  /** Points map m at p (light space, will be snapped) with radius R. */
  aim(m, p, R) {
    const S = this.S,
      tex = (m.tex = (2 * R) / S),
      L = m.cam,
      back = R + 1500,
      range = back + R + 120;
    m.R = R;
    m.rot.copy(this.rot);
    m.inv.copy(this.inv);
    m.sun.copy(G.uSunDir.value);
    p = m.pos.set(Math.round(p.x / tex) * tex, Math.round(p.y / tex) * tex, Math.round(p.z / 8) * 8);
    L.left = L.bottom = -R;
    L.right = L.top = R;
    L.near = 0;
    L.far = range;
    L.updateProjectionMatrix();
    L.matrixWorld.copy(m.rot).setPosition(this.q.set(p.x, p.y, p.z + back).applyMatrix4(m.rot));
    L.matrix.copy(L.matrixWorld);
    L.matrixWorldInverse.copy(L.matrixWorld).invert();
    const x = m.tile % 3,
      y = (m.tile / 3) | 0,
      k = S / (2 * R);
    m.bias.set(
      k,
      0,
      0,
      S * (x + 0.5),
      0,
      k,
      0,
      S * (y + 0.5),
      0,
      0,
      (this.rev ? 1 : -1) / range,
      this.rev ? 1 : 0,
      0,
      0,
      0,
      1,
    ); // world of the light -> atlas texels, stored depth
  }
  /** Casters of map m for cascade i, as [mesh, geometry or null, triangles, ...] in `out`. */
  select(m, i, out) {
    const B = this.sorts;
    B[0].length = B[1].length = B[2].length = 0;
    const s = m.sun,
      tan = Math.max(0.05, s.y) / Math.max(1e-3, Math.hypot(s.x, s.z));
    this.tan = tan;
    const L = this.list;
    for (let k = 0; k < this.used; k++) if (!(i >= NEAR && L[k].dyn && L[k].big < 30)) this.test(m, i, L[k], true); // moving things leave no shadow in the far maps: it would lag behind them
    const e = m.cam.matrixWorldInverse.elements,
      R = m.R,
      F = m.cam.far;
    for (const src of this.sources)
      for (const c of src.cells) {
        const b = c.box,
          x = (b.min.x + b.max.x) / 2,
          y = (b.min.y + b.max.y) / 2,
          z = (b.min.z + b.max.z) / 2,
          X = (b.max.x - b.min.x) / 2,
          Y = (b.max.y - b.min.y) / 2,
          Z = (b.max.z - b.min.z) / 2;
        const u = Math.abs(e[0] * x + e[4] * y + e[8] * z + e[12]),
          U = Math.abs(e[0]) * X + Math.abs(e[4]) * Y + Math.abs(e[8]) * Z;
        if (u - U > R) continue;
        const v = Math.abs(e[1] * x + e[5] * y + e[9] * z + e[13]),
          V = Math.abs(e[1]) * X + Math.abs(e[5]) * Y + Math.abs(e[9]) * Z;
        if (v - V > R) continue;
        const w = -(e[2] * x + e[6] * y + e[10] * z + e[14]),
          W = Math.abs(e[2]) * X + Math.abs(e[6]) * Y + Math.abs(e[10]) * Z;
        if (w + W < 0 || w - W > F) continue;
        const partly = u + U > R || v + V > R;
        for (const q of c.shade) this.test(m, i, q, partly);
      }
    out.length = 0;
    for (const l of B) for (let k = 0; k < l.length; k++) out.push(l[k]);
    return out; // plain, instanced, tinted: three changes the program whenever the kind changes
  }
  test(m, i, q, where) {
    const T = m.tex;
    if (q.inst ? q.big > 0 && (q.h * 1.25 < 0.7 * T * this.tan || q.mid < 0.45 * T) : q.h < T * this.tan) return;
    const o = q.o;
    if (!o.visible) return;
    if (where && !q.all) {
      const e = m.cam.matrixWorldInverse.elements,
        R = m.R + q.r;
      if (
        Math.abs(e[0] * q.x + e[4] * q.y + e[8] * q.z + e[12]) > R ||
        Math.abs(e[1] * q.x + e[5] * q.y + e[9] * q.z + e[13]) > R
      )
        return;
      const w = -(e[2] * q.x + e[6] * q.y + e[10] * q.z + e[14]);
      if (w < -q.r || w - q.r > m.cam.far) return;
    }
    let n = q.n,
      l = null;
    if (i > 1 && n > 4000 && q.inst && this.lighter) {
      l = this.lighter(o);
      if (l && l !== o.geometry && l.attributes?.position) n = Math.min(n, tris(o, l));
      else l = null;
    }
    this.sorts[q.inst ? (o.instanceColor ? 2 : 1) : 0].push(o, l, n);
  }
  /** Draws entries k.. of a caster list until `budget` triangles are used up. Returns the next entry. */
  draw(m, L, k, budget, miss) {
    const S = this.S,
      r = this.r,
      x = (m.tile % 3) * S,
      y = ((m.tile / 3) | 0) * S,
      cut = this.cut,
      sw = this.swapped;
    cut.length = sw.length = 0;
    this.rt.viewport.set(x, y, S, S);
    this.rt.scissor.set(x, y, S, S);
    r.setRenderTarget(this.rt);
    if (!k) r.clear(false, true, false);
    for (; k < L.length && budget > 0; k += 3) {
      const o = L[k];
      if (miss && !shown(o)) {
        miss.n++;
        continue;
      }
      budget -= L[k + 2] + DRAW;
      if (L[k + 1]) {
        sw.push(o, o.geometry);
        o.geometry = L[k + 1];
      }
      cut.push(o, o.frustumCulled);
    }
    let n = 0;
    for (let i = 0; i < cut.length; i += 2) {
      const o = cut[i];
      this.cull[n] = cut[i + 1];
      cut[n++] = o;
      o.frustumCulled = false;
    }
    cut.length = n;
    this.drawn += n; // tested already
    const so = r.sortObjects;
    r.sortObjects = false;
    this.stage.children = cut;
    r.render(this.stage, m.cam);
    r.sortObjects = so;
    for (let i = 0; i < n; i++) cut[i].frustumCulled = this.cull[i];
    for (let i = 0; i < sw.length; i += 2) sw[i].geometry = sw[i + 1];
    return k;
  }
  /** May map m stay as it is for this frame? p, r: the ball it has to cover. */
  rests(m, p, r, R) {
    if (this.sync || !m.ok || m.R !== R || m.sig !== this.sig || m.sun.dot(G.uSunDir.value) < 1 - 1e-6) return false;
    const k = m.R - r * (1 + 8 / this.S);
    return Math.abs(p.x - m.pos.x) < k && Math.abs(p.y - m.pos.y) < k && Math.abs(p.z - m.pos.z) < 400;
  }
  gather(o) {
    if (!o.visible) return;
    if (o.casters) {
      this.sources.push(o.casters);
      return;
    }
    if (o.isMesh && o.layers.isEnabled(1) && (!o.isInstancedMesh || o.count > 0)) {
      const c = (this.list[this.used] = caster(o, this.list[this.used]));
      this.used++;
      if (!c.dyn) this.sig = (this.sig * 31 + o.id) | 0;
    }
    const c = o.children;
    for (let i = 0; i < c.length; i++) this.gather(c[i]);
  }
  /** One step of the background redraw of a far cascade. */
  step(cam) {
    let j = this.job;
    if (!j) {
      const i = ORDER[(this.turn = (this.turn + 1) % ORDER.length)],
        m = this.spare,
        o = this.maps[i],
        d = this.p.copy(cam.position).applyMatrix4(o.inv).sub(o.pos);
      if (
        !this.sync &&
        o.sig === this.sig &&
        o.age < 240 &&
        d.length() < o.R * 0.01 &&
        o.R === this.reach(i) &&
        o.sun.dot(G.uSunDir.value) > 1 - 1e-6
      )
        return;
      m.sig = this.sig;
      m.age = 0;
      this.aim(m, this.p.copy(cam.position).applyMatrix4(this.inv), this.reach(i));
      j = this.job = { i, m, k: 0, L: this.select(m, i, (this.farList ||= [])), miss: { n: 0 }, tries: 0 };
    }
    j.k = this.draw(j.m, j.L, j.k, this.sync || j.tries > 1 ? Infinity : SLICE, j.miss);
    if (j.k < j.L.length) return;
    // tiles were exchanged while we were drawing: the old level is gone, the new one is not in the map yet, so do it again
    if (j.miss.n && j.tries++ < 3) {
      j.k = 0;
      j.miss.n = 0;
      this.select(j.m, j.i, j.L);
      return;
    }
    this.spare = this.maps[j.i];
    this.spare.ok = false;
    j.m.ok = true;
    this.maps[j.i] = j.m;
    this.job = null;
    j.L.length = 0;
  }
  /** Radius of far map i. While the camera races the maps are larger and coarser, so that it stays inside until the next one is ready. */
  reach(i) {
    return Math.ceil(this.want[i] * (1 + (this.fast ? FAST : MARGIN)) + 1);
  }
  update(scene, cam) {
    const now = performance.now(),
      way = this.at.distanceTo(cam.position),
      v = way / Math.max(0.004, Math.min(0.25, (now - this.clock) / 1000));
    this.clock = now;
    this.at.copy(cam.position);
    this.speed = way > 400 || this.sync ? 0 : this.speed + (Math.min(v, 3000) - this.speed) * 0.2;
    this.fast = this.speed > (this.fast ? 120 : 220);
    this.drawn = 0;
    this.odd = ++this.frame % 2 === 1;
    this.splits(cam);
    const S = this.S,
      sp = G.uShadowSplit.value,
      sun = G.uSunDir.value,
      p = this.p,
      tan = Math.tan((cam.fov * Math.PI) / 360),
      cos = 1 / Math.sqrt(1 + tan * tan * (1 + cam.aspect * cam.aspect));
    this.up.set(0, 1, 0);
    if (Math.abs(sun.y) > 0.995) this.up.set(1, 0, 0);
    this.rot.lookAt(sun, this.q.set(0, 0, 0), this.up).multiply(TURN);
    this.inv.copy(this.rot).invert();
    this.used = 0;
    this.sources.length = 0;
    this.sig = 0;
    this.gather(scene);
    for (const s of this.sources) this.sig = (this.sig * 31 + s.version) | 0;
    for (const m of this.maps) m.age++;
    {
      const m = this.maps[3],
        d = m.ok ? p.copy(cam.position).applyMatrix4(m.inv).sub(m.pos) : null;
      if (d && this.want[3] > sp[2] * 1.2)
        sp[3] = Math.max(
          sp[2] * 1.2,
          Math.min(this.want[3], m.R - 1 - Math.max(Math.abs(d.x), Math.abs(d.y), Math.abs(d.z))),
        );
      else sp[3] = this.want[3];
    } // what the map in use covers; cascade 4 has the rest
    for (let i = 0; i < 5; i++) {
      const m = this.maps[i],
        n = i ? sp[i - 1] * 0.86 : 0,
        f = sp[i],
        calm = i === 1 && this.turns && sp[0] > 40;
      if (i < NEAR) {
        // smallest ball around the part of the view cone between the distances n and f
        const c = Math.min(f * cos, (n + f) / (2 * cos)),
          r = Math.sqrt(f * f + c * c - 2 * f * c * cos);
        p.set(0, 0, -1).applyQuaternion(cam.quaternion).multiplyScalar(c).add(cam.position).applyMatrix4(this.inv);
        const R = Math.ceil(r * (i === 2 || calm ? 1.06 : 1 + 18 / S) * 8) / 8;
        if ((i === 2 ? this.odd : calm && !this.odd) && this.rests(m, p, r, R)) continue;
        this.aim(m, p, R);
        this.draw(m, this.select(m, i, (this.nearList ||= [])), 0, Infinity);
        m.ok = true;
        m.sig = this.sig;
      } else {
        const d = p.copy(cam.position).applyMatrix4(m.inv).sub(m.pos),
          out = Math.max(Math.abs(d.x), Math.abs(d.y), Math.abs(d.z)) > m.R - f;
        if (!m.ok || out || m.sun.dot(sun) < 0.996) {
          if (this.job?.i === i) this.job = null;
          this.aim(m, p.copy(cam.position).applyMatrix4(this.inv), this.reach(i));
          this.draw(m, this.select(m, i, (this.nearList ||= [])), 0, Infinity);
          m.ok = true;
          m.sig = this.sig;
          m.age = 0;
          this.redrawn = (this.redrawn || 0) + 1;
        }
      }
    }
    if (this.sync || this.odd) this.step(cam);
    for (let i = 0; i < 5; i++) {
      const m = this.maps[i];
      G.uShadowMat.value[i].copy(m.bias).multiply(m.cam.matrixWorldInverse).multiply(cam.matrixWorld);
    }
  }
}
const shown = (o) => {
  while (o) {
    if (!o.visible) return false;
    if (o.isScene) return true;
    o = o.parent;
  }
  return false;
};
