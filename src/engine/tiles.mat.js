// Materials of the streamed tiles, derived from the shared materials without touching their code:
//  - unpacking(m): lets a material read vertices packed by worker.pack.js as well. `normal` and `uv` are unpacked before main() runs, positions come
//    out right through the matrix of the mesh, so passes that only read `position` (shadow maps) need nothing. One program reads all three
//    layouts, because every variant of the city shader takes seconds to compile: attributes a mesh does not have arrive as (0,0,0,1). For the same reason
//    it also reads plain, instanced and tinted meshes.
//  - Fades: the same material showing only a share of the pixels. in and out are complementary (uFade in common.glsl.js), so an old and a new
//    level of detail never meet in one pixel.
// Derived materials share the uniform objects of their base.
import * as THREE from 'three';
// Three compiles a material up to three times, for plain, instanced and tinted meshes, and the driver needs 5 to 10 seconds for each copy of a large
// shader. Here one program does all: marked as raw, so that three adds nothing of its own, it finds out by itself what the mesh brings along.
/** onUpload callback: the graphics card has its copy. Gives the memory back at once, the garbage collector would take its time with these large blocks. */
export function freeArray() {
  const a = this.array;
  this.array = null;
  if (a && a.byteLength === a.buffer.byteLength && a.buffer.transfer)
    try {
      a.buffer.transfer(0);
    } catch {
      /* in use elsewhere */
    }
}
const HEAD = /* glsl */ `precision highp float; precision highp int;
uniform mat4 modelMatrix,modelViewMatrix,projectionMatrix,viewMatrix; uniform mat3 normalMatrix; uniform vec3 cameraPosition;
in vec3 position,normal; in vec2 uv; in mat4 instanceMatrix; in vec3 instanceColor;
in vec4 skN,skQ; in vec2 skT; vec3 skV; vec2 skU; bool skP; mat4 skI; vec3 skC;
void skRead(){
  skP=instanceMatrix[0].w>.5; skI=skP?mat4(1.):instanceMatrix; skC=instanceColor==vec3(0.)?vec3(1.):instanceColor;
  float c; if(skN.w<.9){ skV=skN.xyz; c=floor(skN.w*3.96875+.5); }
  else if(skQ.w<.999){ float w=floor(skQ.w*65535.+.5); c=floor(w/16384.); w-=c*16384.; float b=floor(w/128.); vec2 o=vec2(w-b*128.,b)/63.-1.;
    skV=vec3(o.x,1.-abs(o.x)-abs(o.y),o.y); float t=max(-skV.y,0.); skV.x+=skV.x<0.?t:-t; skV.z+=skV.z<0.?t:-t; skV=normalize(skV); }
  else { skV=normal; skU=uv; return; }
  vec2 q=floor(skT*32767.+.5); skU=c<.5?q/256.:c<1.5?q/64.:c<2.5?skT:q/64.+modelMatrix[3].xz;
}
#define normal skV
#define uv skU
#define instanceMatrix skI
#define instanceColor skC
#define USE_INSTANCING
#define USE_INSTANCING_COLOR
`,
  FRAG = `precision highp float; precision highp int; uniform mat4 viewMatrix; uniform vec3 cameraPosition;\n`;
const MAIN = /void\s+main\s*\(/,
  usable = (m) => m?.isShaderMaterial && MAIN.test(m.vertexShader);
/** Turns a material into one that can read packed vertices. Returns the same object. */
export function unpacking(m) {
  if (m.unpacks || !usable(m)) return m;
  const v = m.vertexShader,
    end = v.indexOf('{', v.search(MAIN));
  m.vertexShader =
    HEAD + v.slice(0, end + 1) + ' skRead();' + v.slice(end + 1).replace(/\bvIns\s*=\s*fract\(/, 'vIns=skP?0.:fract(');
  m.fragmentShader = FRAG + m.fragmentShader;
  m.isRawShaderMaterial = m.unpacks = true;
  m.needsUpdate = true;
  return m;
}
function derive(base, uniforms) {
  const m = new THREE.ShaderMaterial();
  THREE.Material.prototype.copy.call(m, base);
  Object.assign(m, {
    glslVersion: base.glslVersion,
    defines: { ...base.defines },
    vertexShader: base.vertexShader,
    fragmentShader: base.fragmentShader,
    uniforms,
    wireframe: base.wireframe,
    unpacks: base.unpacks,
  });
  if (base.isRawShaderMaterial) m.isRawShaderMaterial = true;
  for (const k of ['onBeforeRender', 'onBeforeCompile', 'customProgramCacheKey'])
    if (Object.hasOwn(base, k)) m[k] = base[k];
  return m;
}
const KINDS = new WeakMap();
/** Three switches the program whenever one material alternates between plain, instanced and tinted meshes, and that costs more than the draw itself. So
 *  instanced meshes get a copy of the material for each kind. Copies share uniforms and program. */
export function forKind(base, o) {
  if (!o.isInstancedMesh || !usable(base)) return base;
  const k = o.instanceColor ? 'c' : 'i';
  let t = KINDS.get(base);
  if (!t) KINDS.set(base, (t = { base, i: null, c: null }));
  if (t.base !== base) return base;
  if (!t[k]) {
    t[k] = derive(base, base.uniforms);
    KINDS.set(t[k], t);
  }
  t[k].visible = base.visible;
  return t[k];
}
export class Fades {
  constructor() {
    this.m = new Map();
    this.share = { in: { value: 1 }, out: { value: 0 } };
  }
  /** side: 'in' | 'out'. Null when the material has no uFade: such things switch in the middle of the change. */
  get(base, side) {
    let p = this.m.get(base);
    if (!p) this.m.set(base, (p = { in: null, out: null }));
    if (p[side]) return p[side];
    if (!usable(base) || !base.uniforms?.uFade || base.transparent) return null;
    return (p[side] = derive(base, { ...base.uniforms, uFade: this.share[side] }));
  }
  /** a: share of the new level, a multiple of 1/16 (the screen door has 16 steps). */
  setShare(a) {
    this.share.in.value = a;
    this.share.out.value = a - 1;
  }
  /** Owners may switch a base material on and off (glow by day): the derived ones follow. */
  sync() {
    for (const [b, p] of this.m) {
      if (p.in) p.in.visible = b.visible;
      if (p.out) p.out.visible = b.visible;
    }
  }
}

/** Geometry of one packed chunk. keep: leave the arrays readable on the CPU (landmarks), otherwise they are freed after the upload. */
export function chunkGeometry(q, keep = false) {
  const g = new THREE.BufferGeometry(),
    near = !!q.n,
    free = freeArray,
    A = (a, n, norm) => {
      const b = new THREE.BufferAttribute(a, n, norm);
      if (!keep) b.onUpload(free);
      return b;
    };
  const p = A(q.p, near ? 3 : 4, !near);
  g.setAttribute('position', p);
  if (near) g.setAttribute('skN', A(q.n, 4, true));
  else g.setAttribute('skQ', p);
  g.setAttribute('skT', A(q.t, 2, q.t instanceof Int16Array));
  if (q.g && q.g < q.i.length) {
    g.addGroup(0, q.g, 0);
    g.addGroup(q.g, q.i.length - q.g, 1);
  } // ground and the rest: used only with two materials, see dress() in tiles.js
  const c = new THREE.InterleavedBuffer(q.c, 8);
  if (!keep) c.onUpload(free);
  g.setAttribute('aCol', new THREE.InterleavedBufferAttribute(c, 4, 0, true));
  g.setAttribute('aMat', new THREE.InterleavedBufferAttribute(c, 4, 4, false));
  g.setIndex(A(q.i, 1));
  const b = q.box;
  g.boundingBox = new THREE.Box3(new THREE.Vector3(b[0], b[1], b[2]), new THREE.Vector3(b[3], b[4], b[5]));
  g.boundingSphere = g.boundingBox.getBoundingSphere(new THREE.Sphere());
  return g;
}

/** Draws one invisible triangle of every mesh it is given: the buffers go to the card now instead of in the frame that needs them. */
export class Uploader {
  constructor(renderer) {
    this.r = renderer;
    this.scene = new THREE.Scene();
    this.scene.matrixWorldAutoUpdate = false;
    this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.rt = new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false });
    this.keep = [];
    this.m = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      depthTest: false,
      depthWrite: false,
      fragmentShader: 'precision lowp float; out vec4 o; void main(){ o=vec4(0.); }',
      vertexShader: `in vec4 aCol,aMat,skN,skQ; in vec2 skT;
void main(){ vec4 s=vec4(position,1.)+aCol+aMat+skN+skQ+skT.xyxy+normal.xyzx+uv.xyxy;\n#ifdef USE_INSTANCING\ns+=instanceMatrix*s;\n#endif\n#ifdef USE_INSTANCING_COLOR\ns.xyz+=instanceColor;\n#endif\ngl_Position=vec4(s.xy*1e-9+2.,2.,1.); }`,
    });
  }
  run(list) {
    if (!list.length) return;
    const r = this.r,
      K = this.keep,
      S = this.scene;
    K.length = 0;
    for (const o of list) {
      const g = o.geometry;
      K.push(o.material, g.drawRange.count, o.frustumCulled, o.visible, o.layers.mask);
      o.material = this.m;
      g.drawRange.count = 3;
      o.frustumCulled = false;
      o.visible = true;
      o.layers.mask = 1;
    }
    S.children = list;
    const ac = r.autoClear,
      t = r.getRenderTarget();
    r.autoClear = false;
    r.setRenderTarget(this.rt);
    r.render(S, this.cam);
    r.setRenderTarget(t);
    r.autoClear = ac;
    S.children = [];
    for (let i = list.length - 1, k = i * 5; i >= 0; i--, k -= 5) {
      const o = list[i];
      o.material = K[k];
      o.geometry.drawRange.count = K[k + 1];
      o.frustumCulled = K[k + 2];
      o.visible = K[k + 3];
      o.layers.mask = K[k + 4];
    }
  }
}

/** One small object per shader variant of the tiles, to have them compiled ahead of time. */
export function samples(mats) {
  const g = new THREE.Group(),
    box = new THREE.BoxGeometry(),
    n = box.attributes.position.count,
    zero = (k) => new THREE.BufferAttribute(new Uint8Array(n * k), k, true);
  box.setAttribute('aCol', zero(4));
  box.setAttribute('aMat', zero(4));
  for (const k of ['city', 'ground', 'foliage', 'glow', 'water']) {
    const a = mats[k];
    if (!a?.isMaterial) continue;
    g.add(new THREE.Mesh(box, a));
    if (k !== 'city' && k !== 'foliage') continue;
    for (const tint of [false, true]) {
      const o = new THREE.InstancedMesh(box, a, 1);
      if (tint) o.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(3), 3);
      o.material = forKind(a, o);
      g.add(o);
    }
  }
  return g;
}
